-- ==============================================================================
-- عدسة: تمارين وأوزان داخل يوم التمرين + عدّاد إملاء صوتي منفصل
-- إضافة فقط — لا يُحذف أو يتغير أي بيان موجود. آمن لإعادة التشغيل.
-- ==============================================================================

-- (1) تمارين اليوم: [{ name, muscle, sets: [{ reps, kg }] }]
ALTER TABLE public.workouts
  ADD COLUMN IF NOT EXISTS exercises JSONB NOT NULL DEFAULT '[]'::jsonb;

-- (2) عدّاد الإملاء الصوتي — منفصل عن حصة المسح/التخمين
ALTER TABLE public.scan_usage
  ADD COLUMN IF NOT EXISTS dictation_count INTEGER NOT NULL DEFAULT 0 CHECK (dictation_count >= 0);

-- يحجز إملاءً واحداً إن كان العدد أقل من الحد. لا يلمس عدّاد المسح.
CREATE OR REPLACE FUNCTION public.reserve_dictation(p_day DATE, p_limit INTEGER)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  INSERT INTO public.scan_usage AS su (user_id, day_date, count, dictation_count)
  VALUES (v_uid, p_day, 0, 1)
  ON CONFLICT (user_id, day_date)
  DO UPDATE SET dictation_count = su.dictation_count + 1
  WHERE su.dictation_count < p_limit
  RETURNING su.dictation_count INTO v_count;

  RETURN v_count IS NOT NULL AND v_count <= p_limit;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_dictation(DATE, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reserve_dictation(DATE, INTEGER) TO authenticated;
