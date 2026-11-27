-- ==============================================================================
-- عدسة: قفل عداد المسح اليومي (scan_usage)
-- قبل: سياسة FOR ALL تسمح للمستخدم بحذف/تصفير عداده بنفسه بمفتاح anon.
-- بعد: المستخدم يقرأ فقط، والزيادة/الإرجاع تتم عبر دوال ذرّية SECURITY DEFINER.
-- شغّل هذا الملف مرة واحدة في SQL Editor (آمن لإعادة التشغيل).
-- ==============================================================================

DROP POLICY IF EXISTS "Users can manage own scan usage" ON public.scan_usage;
DROP POLICY IF EXISTS "Users can view own scan usage" ON public.scan_usage;
CREATE POLICY "Users can view own scan usage"
ON public.scan_usage FOR SELECT USING (auth.uid() = user_id);

-- يحجز مسحة واحدة إن كان العدد أقل من الحد. يرجع true عند النجاح.
CREATE OR REPLACE FUNCTION public.reserve_scan(p_day DATE, p_limit INTEGER)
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

  INSERT INTO public.scan_usage AS su (user_id, day_date, count)
  VALUES (v_uid, p_day, 1)
  ON CONFLICT (user_id, day_date)
  DO UPDATE SET count = su.count + 1
  WHERE su.count < p_limit
  RETURNING su.count INTO v_count;

  -- no row returned = the WHERE blocked the update = limit reached
  RETURN v_count IS NOT NULL AND v_count <= p_limit;
END;
$$;

-- يرجع مسحة عند فشل مزود الذكاء الاصطناعي.
CREATE OR REPLACE FUNCTION public.release_scan(p_day DATE)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.scan_usage
  SET count = GREATEST(count - 1, 0)
  WHERE user_id = auth.uid() AND day_date = p_day;
$$;

REVOKE ALL ON FUNCTION public.reserve_scan(DATE, INTEGER) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.release_scan(DATE) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reserve_scan(DATE, INTEGER) TO authenticated;
GRANT EXECUTE ON FUNCTION public.release_scan(DATE) TO authenticated;
