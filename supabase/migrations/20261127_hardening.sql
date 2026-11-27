-- ==============================================================================
-- عدسة: تقوية قاعدة البيانات حسب Supabase Advisors (آمن لإعادة التشغيل، لا يمسّ البيانات)
-- ==============================================================================

-- 1) دوال التريغر لا يجب أن تكون قابلة للاستدعاء عبر /rest/v1/rpc
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;

-- 2) search_path ثابت لدالة updated_at
ALTER FUNCTION public.update_updated_at_column() SET search_path = '';

-- 3) الزوّار غير المسجلين لا يحتاجون أي وصول للجداول (RLS يمنعهم أصلاً — طبقة إضافية)
--    و TRUNCATE يتجاوز RLS، فلا داعي له لأي دور من أدوار الـ API
REVOKE ALL ON public.profiles, public.foods, public.food_logs, public.weight_logs,
  public.water_logs, public.workouts, public.saved_meals, public.scan_usage FROM anon;
REVOKE TRUNCATE, TRIGGER, REFERENCES ON public.profiles, public.foods, public.food_logs,
  public.weight_logs, public.water_logs, public.workouts, public.saved_meals,
  public.scan_usage FROM authenticated;

-- 4) سياسات RLS: (select auth.uid()) تُحسب مرة واحدة بدل كل صف، ومحصورة بـ authenticated
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile" ON public.profiles
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles
  FOR UPDATE TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can manage own foods" ON public.foods;
CREATE POLICY "Users can manage own foods" ON public.foods
  FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can manage own food logs" ON public.food_logs;
CREATE POLICY "Users can manage own food logs" ON public.food_logs
  FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can manage own weight logs" ON public.weight_logs;
CREATE POLICY "Users can manage own weight logs" ON public.weight_logs
  FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can manage own water logs" ON public.water_logs;
CREATE POLICY "Users can manage own water logs" ON public.water_logs
  FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can manage own workouts" ON public.workouts;
CREATE POLICY "Users can manage own workouts" ON public.workouts
  FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can manage own saved meals" ON public.saved_meals;
CREATE POLICY "Users can manage own saved meals" ON public.saved_meals
  FOR ALL TO authenticated USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);
DROP POLICY IF EXISTS "Users can view own scan usage" ON public.scan_usage;
CREATE POLICY "Users can view own scan usage" ON public.scan_usage
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

-- 5) فهارس: FK بدون فهرس، وفهرس مكرر (unique_user_day_scan يغطي نفس الأعمدة)
CREATE INDEX IF NOT EXISTS idx_food_logs_food_id ON public.food_logs(food_id);
DROP INDEX IF EXISTS public.idx_scan_usage_user_day;
