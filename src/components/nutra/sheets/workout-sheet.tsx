"use client";

import React, { useMemo, useState } from "react";
import { Check, ChevronRight, Dumbbell, History, Plus, Search, Trash2, X } from "lucide-react";
import { useI18n } from "@/lib/i18n";
import { useAppStore } from "@/lib/store";
import {
  useWorkouts,
  useAddWorkout,
  useUpdateWorkout,
  useDeleteWorkout,
  useExerciseHistory,
  localDayStr,
  type ExerciseHistoryItem,
} from "@/lib/api";
import {
  MUSCLE_GROUPS,
  MUSCLE_REGIONS,
  type MuscleGroup,
  type Workout,
  type WorkoutSet,
} from "@/lib/types";
import { EXERCISE_LIBRARY, normName } from "@/lib/exercises";
import { SheetShell } from "./sheet-shell";
import { groupColor, groupLabelKey, groupTextColor } from "../screens/workouts";
import { NumInput } from "../num-input";
import { MicButton, appendText } from "../mic-button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const PRESETS: { key: string; groups: MuscleGroup[] }[] = [
  { key: "preset_chest_tri", groups: ["chest", "triceps"] },
  { key: "preset_back_bi", groups: ["back", "biceps"] },
  { key: "preset_shoulders_arms", groups: ["shoulders", "biceps", "triceps"] },
  { key: "preset_push", groups: ["chest", "shoulders", "triceps"] },
  { key: "preset_pull", groups: ["back", "biceps", "traps"] },
  { key: "preset_legs", groups: ["quads", "hamstrings", "glutes", "calves"] },
  { key: "preset_upper", groups: ["chest", "back", "shoulders", "biceps", "triceps"] },
  { key: "preset_full", groups: ["chest", "back", "shoulders", "quads", "hamstrings", "abs"] },
];

interface DraftSet {
  key: string;
  reps: number | "";
  kg: number | "";
}
interface DraftExercise {
  key: string;
  name: string;
  muscle: string;
  sets: DraftSet[];
  last?: { date: string; sets: WorkoutSet[] };
}

let _k = 0;
const uid = () => `k${++_k}`;
const toDraftSets = (sets: WorkoutSet[]): DraftSet[] =>
  sets.map((s) => ({ key: uid(), reps: s.reps ?? "", kg: s.kg ?? "" }));

export function WorkoutSheet() {
  const { t } = useI18n();
  const sheet = useAppStore((s) => s.sheet);
  const closeSheet = useAppStore((s) => s.closeSheet);
  const workoutDate = useAppStore((s) => s.workoutDate);

  const date = workoutDate ?? localDayStr();
  const monthKey = date.slice(0, 7);
  const { data } = useWorkouts(monthKey);
  const existing = data?.workouts?.find((w) => w.date === date) ?? null;

  return (
    <SheetShell
      open={sheet === "workout"}
      onOpenChange={(o) => !o && closeSheet()}
      title={t("add_or_edit_day")}
    >
      {sheet === "workout" && (
        <WorkoutForm key={`${date}|${existing?.id ?? "new"}`} date={date} existing={existing} />
      )}
    </SheetShell>
  );
}

/** "3 × 10 · 60 kg" style summary of a set list */
function useSetsSummary() {
  const { t, nf } = useI18n();
  return (sets: WorkoutSet[]) => {
    if (!sets.length) return "";
    const top = sets.reduce((a, s) => ((s.kg ?? 0) > (a.kg ?? 0) ? s : a), sets[0]);
    const parts = [`${nf(sets.length)} × ${top.reps != null ? nf(top.reps) : "–"}`];
    if (top.kg != null) parts.push(`${nf(top.kg, top.kg % 1 ? 1 : 0)} ${t("kg_short")}`);
    return parts.join(" · ");
  };
}

function WorkoutForm({ date, existing }: { date: string; existing: Workout | null }) {
  const { t, df } = useI18n();
  const closeSheet = useAppStore((s) => s.closeSheet);

  const [groups, setGroups] = useState<string[]>(existing?.muscleGroups ?? []);
  const [exercises, setExercises] = useState<DraftExercise[]>(() =>
    (existing?.exercises ?? []).map((e) => ({
      key: uid(),
      name: e.name,
      muscle: e.muscle,
      sets: e.sets.length ? toDraftSets(e.sets) : [{ key: uid(), reps: "", kg: "" }],
    }))
  );
  const [duration, setDuration] = useState<number | "">(existing?.durationMin ?? "");
  const [note, setNote] = useState(existing?.note ?? "");
  const [picking, setPicking] = useState(false);

  const history = useExerciseHistory();

  // muscles implied by the exercises are always on (the server merges them anyway)
  const implied = useMemo(() => new Set(exercises.map((e) => e.muscle)), [exercises]);
  const activeGroups = useMemo(() => [...new Set([...groups, ...implied])], [groups, implied]);

  const toggle = (g: MuscleGroup) => {
    if (implied.has(g)) return;
    setGroups((gs) => (gs.includes(g) ? gs.filter((x) => x !== g) : [...gs, g]));
  };

  const addExercise = (name: string, muscle: string) => {
    const hist = history.data?.find((h) => normName(h.name) === normName(name));
    const sets: DraftSet[] = hist?.lastSets?.length
      ? toDraftSets(hist.lastSets)
      : [{ key: uid(), reps: "", kg: "" }];
    setExercises((xs) => [
      ...xs,
      {
        key: uid(),
        name,
        muscle,
        sets,
        last: hist ? { date: hist.lastDate, sets: hist.lastSets } : undefined,
      },
    ]);
    setPicking(false);
  };

  const patchEx = (key: string, fn: (e: DraftExercise) => DraftExercise) =>
    setExercises((xs) => xs.map((e) => (e.key === key ? fn(e) : e)));

  const addW = useAddWorkout();
  const updateW = useUpdateWorkout();
  const deleteW = useDeleteWorkout();

  const save = () => {
    if (!activeGroups.length) {
      toast.error(t("pick_muscle_or_exercise"));
      return;
    }
    const body = {
      date,
      muscleGroups: activeGroups,
      exercises: exercises.map((e) => ({
        name: e.name,
        muscle: e.muscle,
        sets: e.sets
          .map((s) => ({ reps: s.reps === "" ? null : s.reps, kg: s.kg === "" ? null : s.kg }))
          .filter((s) => s.reps != null || s.kg != null),
      })),
      durationMin: duration === "" ? null : duration,
      note: note.trim() || null,
    };
    const done = {
      onSuccess: () => {
        toast.success(t("workout_saved"));
        closeSheet();
      },
      onError: () => toast.error(t("error_toast")),
    };
    if (existing) updateW.mutate({ id: existing.id, ...body }, done);
    else addW.mutate(body, done);
  };

  if (picking) {
    return (
      <ExercisePicker
        history={history.data ?? []}
        focusGroups={activeGroups}
        taken={exercises.map((e) => normName(e.name))}
        onPick={addExercise}
        onBack={() => setPicking(false)}
      />
    );
  }

  return (
    <div className="flex flex-col">
      <p className="text-center text-xs text-muted-foreground -mt-2 mb-4">
        {df(new Date(date + "T00:00:00"), { weekday: "long", day: "numeric", month: "long" })}
      </p>

      {/* presets */}
      <div className="flex gap-2 mb-4 overflow-x-auto nutra-scroll -mx-5 px-5 pb-1">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setGroups(p.groups)}
            className="nutra-chip h-9 px-3.5 shrink-0 bg-accent text-accent-foreground hover:brightness-95 transition-all text-[12px] whitespace-nowrap"
          >
            ⚡ {t(p.key as "preset_push")}
          </button>
        ))}
      </div>

      {/* muscles — grouped by body region */}
      <p className="text-xs font-semibold text-muted-foreground mb-2">{t("muscle_groups")}</p>
      <div className="flex flex-col gap-2.5 mb-5">
        {MUSCLE_REGIONS.map((r) => (
          <div key={r.key} className="flex items-start gap-2">
            <span className="w-16 shrink-0 pt-2.5 text-[11px] font-semibold text-muted-foreground leading-tight">
              {t(r.key as "region_upper")}
            </span>
            <div className="flex flex-wrap gap-1.5 flex-1">
              {r.groups.map((g) => {
                const active = activeGroups.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => toggle(g)}
                    aria-pressed={active}
                    className={cn(
                      "h-9 px-3 rounded-full text-xs font-bold flex items-center gap-1 transition-all active:scale-95",
                      !active && "bg-secondary text-muted-foreground"
                    )}
                    style={active ? { background: groupColor(g), color: groupTextColor(g) } : undefined}
                  >
                    {active && <Check className="size-3.5" strokeWidth={3} />}
                    {t(groupLabelKey(g) as "chest")}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        {/* legacy values from older entries ("ذراعين"/"أرجل") stay removable */}
        {groups.filter((g) => !MUSCLE_GROUPS.includes(g as MuscleGroup)).length > 0 && (
          <div className="flex flex-wrap gap-1.5 ps-[72px]">
            {groups
              .filter((g) => !MUSCLE_GROUPS.includes(g as MuscleGroup))
              .map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGroups((gs) => gs.filter((x) => x !== g))}
                  className="h-9 px-3 rounded-full text-xs font-bold flex items-center gap-1"
                  style={{ background: groupColor(g), color: groupTextColor(g) }}
                >
                  {t(groupLabelKey(g) as "chest")}
                  <X className="size-3.5" />
                </button>
              ))}
          </div>
        )}
      </div>

      {/* exercises */}
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold text-muted-foreground">{t("exercises")}</p>
      </div>
      {exercises.length === 0 && (
        <p className="text-xs text-muted-foreground mb-3 leading-relaxed">{t("no_exercises_yet")}</p>
      )}
      <div className="flex flex-col gap-3 mb-3">
        {exercises.map((e) => (
          <ExerciseCard
            key={e.key}
            ex={e}
            onChange={(fn) => patchEx(e.key, fn)}
            onRemove={() => setExercises((xs) => xs.filter((x) => x.key !== e.key))}
          />
        ))}
      </div>
      <button
        type="button"
        onClick={() => setPicking(true)}
        className="h-12 rounded-full border-2 border-dashed border-primary/40 text-primary text-sm font-bold flex items-center justify-center gap-2 mb-5 active:scale-[0.98] transition-transform"
      >
        <Plus className="size-4" />
        {t("add_exercise")}
      </button>

      {/* duration + note */}
      <NumInput
        value={duration}
        onChange={setDuration}
        allowEmpty
        min={1}
        max={599}
        inputMode="numeric"
        placeholder={t("duration_min")}
        ariaLabel={t("duration_min")}
        className="w-full h-12 rounded-full bg-secondary px-5 text-base font-semibold tabular mb-3 focus:outline-none focus:ring-2 focus:ring-primary/40"
      />
      <div className="flex items-center gap-2 mb-5">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("workout_note")}
          aria-label={t("workout_note")}
          maxLength={300}
          className="flex-1 min-w-0 h-12 rounded-full bg-secondary px-5 text-base font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
        <MicButton hint="workout" onText={(txt) => setNote((n) => appendText(n, txt))} />
      </div>

      <div className="flex gap-2">
        {existing && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <button
                type="button"
                aria-label={t("delete")}
                className="size-14 rounded-full bg-negative/10 text-negative grid place-items-center active:scale-95 transition-transform shrink-0"
              >
                <Trash2 className="size-5" />
              </button>
            </AlertDialogTrigger>
            <AlertDialogContent className="rounded-[28px] max-w-sm">
              <AlertDialogHeader>
                <AlertDialogTitle className="text-start">{t("delete_workout_q")}</AlertDialogTitle>
                <AlertDialogDescription className="text-start leading-relaxed">
                  {t("delete_workout_desc")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter className="flex-row gap-2 justify-end mt-2">
                <AlertDialogCancel className="rounded-full h-11 px-5 font-bold text-xs mt-0">
                  {t("cancel")}
                </AlertDialogCancel>
                <AlertDialogAction
                  onClick={() =>
                    deleteW.mutate(existing.id, {
                      onSuccess: () => {
                        toast.success(t("deleted_toast"));
                        closeSheet();
                      },
                      onError: () => toast.error(t("error_toast")),
                    })
                  }
                  className="rounded-full h-11 px-5 font-bold text-xs bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {t("delete")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
        <button
          type="button"
          onClick={save}
          disabled={addW.isPending || updateW.isPending}
          className="flex-1 h-14 rounded-full bg-primary text-primary-foreground font-bold text-sm active:scale-[0.97] transition-transform disabled:opacity-60"
        >
          {t("save")}
        </button>
      </div>
    </div>
  );
}

function ExerciseCard({
  ex,
  onChange,
  onRemove,
}: {
  ex: DraftExercise;
  onChange: (fn: (e: DraftExercise) => DraftExercise) => void;
  onRemove: () => void;
}) {
  const { t, nf, df } = useI18n();
  const summary = useSetsSummary();
  const inputCls =
    "w-full h-10 rounded-[12px] bg-card px-2 text-center text-base font-bold tabular focus:outline-none focus:ring-2 focus:ring-primary/40";

  return (
    <div className="rounded-[20px] bg-secondary p-3">
      <div className="flex items-start gap-2 mb-2">
        <span
          className="mt-1 size-2.5 rounded-full shrink-0"
          style={{ background: groupColor(ex.muscle) }}
          aria-hidden
        />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-bold leading-snug">{ex.name}</p>
          <p className="text-[11px] text-muted-foreground leading-normal">
            {t(groupLabelKey(ex.muscle) as "chest")}
            {ex.last && ex.last.sets.length > 0 && (
              <>
                {" · "}
                <History className="inline size-3 -mt-0.5" /> {t("last_time")}{" "}
                {df(new Date(ex.last.date + "T00:00:00"), { day: "numeric", month: "short" })}:{" "}
                <span className="tabular">{summary(ex.last.sets)}</span>
              </>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onRemove}
          aria-label={t("remove_exercise")}
          className="size-9 -m-1 grid place-items-center rounded-full text-muted-foreground hover:text-negative hover:bg-negative/10 transition-colors"
        >
          <Trash2 className="size-4" />
        </button>
      </div>

      <div className="grid grid-cols-[28px_1fr_1fr_32px] gap-x-2 gap-y-1.5 items-center">
        <span />
        <span className="text-[11px] font-semibold text-muted-foreground text-center">{t("reps")}</span>
        <span className="text-[11px] font-semibold text-muted-foreground text-center">{t("kg_short")}</span>
        <span />
        {ex.sets.map((s, i) => (
          <React.Fragment key={s.key}>
            <span className="text-xs font-bold text-muted-foreground tabular text-center">{nf(i + 1)}</span>
            <NumInput
              value={s.reps}
              onChange={(v) =>
                onChange((e) => ({ ...e, sets: e.sets.map((x) => (x.key === s.key ? { ...x, reps: v } : x)) }))
              }
              allowEmpty
              max={1000}
              inputMode="numeric"
              placeholder="–"
              ariaLabel={`${t("set_n")} ${i + 1} — ${t("reps")}`}
              className={inputCls}
            />
            <NumInput
              value={s.kg}
              onChange={(v) =>
                onChange((e) => ({ ...e, sets: e.sets.map((x) => (x.key === s.key ? { ...x, kg: v } : x)) }))
              }
              allowEmpty
              max={1000}
              decimals={2}
              placeholder="–"
              ariaLabel={`${t("set_n")} ${i + 1} — ${t("kg_short")}`}
              className={inputCls}
            />
            <button
              type="button"
              onClick={() => onChange((e) => ({ ...e, sets: e.sets.filter((x) => x.key !== s.key) }))}
              disabled={ex.sets.length === 1}
              aria-label={`${t("remove_set")} ${i + 1}`}
              className="size-8 grid place-items-center rounded-full text-muted-foreground hover:bg-card disabled:opacity-30"
            >
              <X className="size-3.5" />
            </button>
          </React.Fragment>
        ))}
      </div>

      <button
        type="button"
        onClick={() =>
          onChange((e) => {
            const last = e.sets[e.sets.length - 1];
            return { ...e, sets: [...e.sets, { key: uid(), reps: last?.reps ?? "", kg: last?.kg ?? "" }] };
          })
        }
        disabled={ex.sets.length >= 20}
        className="mt-2 h-9 w-full rounded-full bg-card text-xs font-bold text-primary flex items-center justify-center gap-1 active:scale-[0.98] transition-transform disabled:opacity-40"
      >
        <Plus className="size-3.5" />
        {t("add_set")}
      </button>
    </div>
  );
}

function ExercisePicker({
  history,
  focusGroups,
  taken,
  onPick,
  onBack,
}: {
  history: ExerciseHistoryItem[];
  focusGroups: string[];
  taken: string[];
  onPick: (name: string, muscle: string) => void;
  onBack: () => void;
}) {
  const { t, lang } = useI18n();
  const summary = useSetsSummary();
  const [q, setQ] = useState("");
  const [customMuscle, setCustomMuscle] = useState<string>(focusGroups[0] ?? "other");

  const nq = normName(q);
  const takenSet = new Set(taken);
  const focus = new Set(focusGroups);
  const rank = (m: string) => (focus.size === 0 || focus.has(m) ? 0 : 1);

  const mine = history
    .filter((h) => !takenSet.has(normName(h.name)))
    .filter((h) => !nq || normName(h.name).includes(nq))
    .sort((a, b) => rank(a.muscle) - rank(b.muscle));
  const mineNames = new Set(history.map((h) => normName(h.name)));

  const libName = (e: (typeof EXERCISE_LIBRARY)[number]) => (lang === "en" ? e.en : e.ar);
  const lib = EXERCISE_LIBRARY.filter((e) => !mineNames.has(normName(libName(e))))
    .filter((e) => !takenSet.has(normName(libName(e))))
    .filter((e) => !nq || normName(e.ar).includes(nq) || normName(e.en).includes(nq))
    .sort((a, b) => rank(a.muscle) - rank(b.muscle));

  const exact =
    !!nq &&
    (history.some((h) => normName(h.name) === nq) ||
      EXERCISE_LIBRARY.some((e) => normName(e.ar) === nq || normName(e.en) === nq));

  const row = (key: string, name: string, muscle: string, sub?: string) => (
    <li key={key}>
      <button
        type="button"
        onClick={() => onPick(name, muscle)}
        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-[16px] hover:bg-secondary active:scale-[0.99] transition-all text-start"
      >
        <span className="size-2.5 rounded-full shrink-0" style={{ background: groupColor(muscle) }} aria-hidden />
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-semibold truncate">{name}</span>
          {sub && <span className="block text-[11px] text-muted-foreground tabular">{sub}</span>}
        </span>
        <span className="text-[11px] font-semibold text-muted-foreground shrink-0">
          {t(groupLabelKey(muscle) as "chest")}
        </span>
      </button>
    </li>
  );

  return (
    <div className="flex flex-col">
      <button
        type="button"
        onClick={onBack}
        className="self-start -mt-2 mb-3 h-9 px-3 rounded-full text-xs font-bold text-muted-foreground hover:bg-secondary flex items-center gap-1"
      >
        <ChevronRight className="size-4 ltr:rotate-180" />
        {t("back_btn")}
      </button>

      <div className="flex items-center gap-2 mb-3">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute start-4 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("search_exercise")}
            aria-label={t("search_exercise")}
            maxLength={60}
            className="w-full h-12 rounded-full bg-secondary ps-11 pe-4 text-base font-medium focus:outline-none focus:ring-2 focus:ring-primary/40"
          />
        </div>
        <MicButton hint="workout" onText={(txt) => setQ(txt.replace(/[.،,!?]+$/g, ""))} />
      </div>

      {/* custom exercise — saved into "my exercises" once the workout is saved */}
      {nq && !exact && (
        <div className="rounded-[20px] bg-primary/8 p-3 mb-3">
          <p className="text-[11px] font-semibold text-muted-foreground mb-2">{t("custom_exercise_muscle")}</p>
          <div className="flex flex-wrap gap-1.5 mb-3">
            {MUSCLE_GROUPS.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setCustomMuscle(g)}
                aria-pressed={customMuscle === g}
                className={cn(
                  "h-8 px-2.5 rounded-full text-[11px] font-bold transition-all",
                  customMuscle !== g && "bg-card text-muted-foreground"
                )}
                style={customMuscle === g ? { background: groupColor(g), color: groupTextColor(g) } : undefined}
              >
                {t(groupLabelKey(g) as "chest")}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onPick(q.trim().slice(0, 60), customMuscle)}
            className="w-full h-11 rounded-full bg-primary text-primary-foreground text-sm font-bold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
          >
            <Plus className="size-4" />
            {t("add_custom_exercise").replace("{name}", q.trim())}
          </button>
        </div>
      )}

      {mine.length > 0 && (
        <>
          <p className="text-xs font-semibold text-muted-foreground px-1 mb-1 flex items-center gap-1">
            <History className="size-3.5" /> {t("my_exercises")}
          </p>
          <ul className="flex flex-col mb-3">
            {mine.slice(0, 30).map((h) => row(`m-${h.name}`, h.name, h.muscle, summary(h.lastSets)))}
          </ul>
        </>
      )}
      {lib.length > 0 && (
        <>
          <p className="text-xs font-semibold text-muted-foreground px-1 mb-1 flex items-center gap-1">
            <Dumbbell className="size-3.5" /> {t("library_exercises")}
          </p>
          <ul className="flex flex-col">{lib.map((e) => row(`l-${e.en}`, libName(e), e.muscle))}</ul>
        </>
      )}
    </div>
  );
}
