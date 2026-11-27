-- release_scan كان قابلاً للاستدعاء من المستخدم مباشرة عبر /rest/v1/rpc،
-- فيستطيع إرجاع مسحاته وتجاوز الحد. أُزيل: فشل المزوّد يُحتسب الآن من الحد.
DROP FUNCTION IF EXISTS public.release_scan(DATE);

-- المشغّل الذي ينشئ الملف الشخصي يُستدعى من خدمة Auth
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO supabase_auth_admin;
