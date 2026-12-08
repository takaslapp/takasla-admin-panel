-- =========================================================================
-- TAKASPARA: BAKİYE DÜZENLEMEYİ KAPAT + TEŞHİS
-- Supabase SQL Editor'de çalıştırın. Hiçbir veriyi silmez veya değiştirmez;
-- yalnızca panelden bakiye düzenlemeyi kapatır ve bir rapor tablosu döndürür.
-- Çıkan tablonun tamamını kopyalayıp Claude'a yapıştırın.
-- =========================================================================

-- 1) Panelden bakiye ekleme/düşme geçici olarak kapalı
CREATE OR REPLACE FUNCTION public.admin_wallet_adjust(
  p_user_id uuid,
  p_amount numeric,
  p_reason text,
  p_title text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.admin_wallet_assert_admin();
  RETURN jsonb_build_object('success', false, 'error', 'disabled');
END;
$$;

-- 2) Teşhis raporu
WITH me AS (
  SELECT id FROM public.profiles WHERE username = 'recepaydogan' LIMIT 1
)
SELECT * FROM (
  SELECT 1 AS sira, 'panelin bulduğu sütun' AS bolum, COALESCE(public.admin_wallet_balance_column(), '(yok, işlem toplamı)') AS bilgi
  UNION ALL
  SELECT 2, 'profil sayısal alanları', (
    SELECT string_agg(key || '=' || value::text, ', ')
    FROM public.profiles p, me, jsonb_each(to_jsonb(p))
    WHERE p.id = me.id AND jsonb_typeof(value) = 'number'
  )
  UNION ALL
  SELECT 3, 'bakiye olabilecek sütunlar', c.table_schema || '.' || c.table_name || '.' || c.column_name || ' (' || c.data_type || ')'
  FROM information_schema.columns c
  WHERE c.table_schema IN ('public', 'auth')
    AND (c.column_name ILIKE '%balance%' OR c.column_name ILIKE '%bakiye%' OR c.column_name ILIKE '%coin%'
      OR c.column_name ILIKE '%para%' OR c.column_name ILIKE '%credit%' OR c.column_name ILIKE '%point%'
      OR c.column_name ILIKE '%wallet%' OR c.column_name ILIKE '%tp%')
  UNION ALL
  SELECT 4, 'tetikleyici', t.event_object_table || ': ' || t.trigger_name || ' -> ' || t.action_statement
  FROM information_schema.triggers t
  WHERE t.event_object_schema = 'public' AND t.event_object_table IN ('wallet_transactions', 'profiles', 'swap_offers')
  UNION ALL
  SELECT 5, 'ilgili fonksiyon', p.proname
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND (p.proname ILIKE '%wallet%' OR p.proname ILIKE '%balance%' OR p.proname ILIKE '%coin%'
      OR p.proname ILIKE '%para%' OR p.proname ILIKE '%purchase%' OR p.proname ILIKE '%credit%')
  UNION ALL
  SELECT 6, 'cüzdan hareketlerim', to_char(w.created_at, 'YYYY-MM-DD HH24:MI') || ' | ' || w.amount || ' | ' || COALESCE(w.type, '-')
    || ' | ' || COALESCE(w.title, '') || ' | ' || COALESCE(w.description, '') || ' | rc:' || COALESCE(w.revenuecat_transaction_id, '-')
  FROM public.wallet_transactions w, me
  WHERE w.user_id = me.id
  UNION ALL
  SELECT 7, 'hareket türleri (tüm kullanıcılar)', COALESCE(w.type, '-') || ': ' || count(*) || ' adet, toplam ' || sum(w.amount)
  FROM public.wallet_transactions w
  GROUP BY w.type
) r
ORDER BY sira, bilgi;
