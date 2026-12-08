-- =========================================================================
-- TAKASPARA v2: PANELİ UYGULAMANIN GERÇEK BAKİYESİNE BAĞLAR
-- Supabase SQL Editor'de çalıştırın. Tekrar çalıştırmak güvenlidir.
--
-- Uygulama bakiyeyi profiles.available_balance sütununda tutar;
-- güvenceye alınmış (bekleyen teklif) tutar profiles.locked_balance'tadır.
-- wallet_transactions yalnızca geçmiş listesidir, bakiyeyi değiştirmez.
--
-- Bu dosya:
--   1) Paneli available_balance ve locked_balance'a bağlar
--   2) Yönetici yalnızca TP EKLEYEBİLİR. Hareket "topup" türüyle yazılır
--      (uygulama bu türü zaten "yükleme" olarak gösteriyor).
--      Düşme kapalıdır: uygulamada eksi tutarı doğru gösterecek bir tür yok.
--   3) İlk sürümün yazdığı hatalı "admin_adjustment" satırını siler
--      (bakiyeye hiç dokunmamıştı; uygulamada yanlışlıkla "TakasPara yüklendi" görünüyordu).
-- =========================================================================

-- Bakiye sütunu: önce uygulamanın kullandığı available_balance
CREATE OR REPLACE FUNCTION public.admin_wallet_balance_column()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.column_name::text
  FROM information_schema.columns c
  WHERE c.table_schema = 'public'
    AND c.table_name = 'profiles'
    AND c.column_name = 'available_balance'
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.admin_wallet_balance_column() FROM PUBLIC, anon, authenticated;

-- Dönüş tipi değiştiği için önce kaldırılır
DROP FUNCTION IF EXISTS public.admin_wallet_overview();

CREATE FUNCTION public.admin_wallet_overview()
RETURNS TABLE (
  user_id uuid,
  full_name text,
  username text,
  avatar_url text,
  balance numeric,
  locked_balance numeric,
  ledger_sum numeric,
  purchased_total numeric,
  purchase_count integer,
  last_purchase_at timestamptz,
  last_activity_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.admin_wallet_assert_admin();
  RETURN QUERY
    WITH tx AS (
      SELECT
        t.user_id AS uid,
        SUM(t.amount) AS tx_sum,
        SUM(t.amount) FILTER (WHERE t.amount > 0 AND t.revenuecat_transaction_id IS NOT NULL) AS purchased,
        COUNT(*) FILTER (WHERE t.revenuecat_transaction_id IS NOT NULL) AS pcount,
        MAX(t.created_at) FILTER (WHERE t.revenuecat_transaction_id IS NOT NULL) AS lastp,
        MAX(t.created_at) AS lasta
      FROM public.wallet_transactions t
      GROUP BY t.user_id
    )
    SELECT
      p.id,
      p.full_name::text,
      p.username::text,
      p.avatar_url::text,
      COALESCE(p.available_balance, 0)::numeric,
      COALESCE(p.locked_balance, 0)::numeric,
      COALESCE(tx.tx_sum, 0)::numeric,
      COALESCE(tx.purchased, 0)::numeric,
      COALESCE(tx.pcount, 0)::integer,
      tx.lastp,
      tx.lasta
    FROM public.profiles p
    LEFT JOIN tx ON tx.uid = p.id;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_wallet_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_wallet_overview() TO authenticated;

-- Satın alım = mağaza işlem numarası olan hareket
CREATE OR REPLACE FUNCTION public.admin_wallet_transactions(
  p_user_id uuid DEFAULT NULL,
  p_purchases_only boolean DEFAULT false,
  p_limit integer DEFAULT 200,
  p_offset integer DEFAULT 0
)
RETURNS TABLE (
  id uuid,
  user_id uuid,
  full_name text,
  username text,
  title text,
  amount numeric,
  type text,
  description text,
  created_at timestamptz,
  is_purchase boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.admin_wallet_assert_admin();
  RETURN QUERY
    SELECT
      t.id,
      t.user_id,
      p.full_name::text,
      p.username::text,
      t.title::text,
      t.amount::numeric,
      t.type::text,
      t.description::text,
      t.created_at,
      (t.revenuecat_transaction_id IS NOT NULL) AS is_purchase
    FROM public.wallet_transactions t
    LEFT JOIN public.profiles p ON p.id = t.user_id
    WHERE (p_user_id IS NULL OR t.user_id = p_user_id)
      AND (NOT p_purchases_only OR t.revenuecat_transaction_id IS NOT NULL)
    ORDER BY t.created_at DESC, t.id
    LIMIT LEAST(GREATEST(p_limit, 1), 1000)
    OFFSET GREATEST(p_offset, 0);
END;
$$;

-- Yönetici TP ekler: available_balance artar + geçmişe "topup" satırı yazılır (tek işlem)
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
DECLARE
  v_before numeric;
  v_after numeric;
  v_tx_id uuid;
BEGIN
  PERFORM public.admin_wallet_assert_admin();

  IF p_user_id IS NULL OR p_amount IS NULL OR p_amount <> trunc(p_amount) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_amount');
  END IF;
  IF p_amount <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'only_add');
  END IF;
  IF p_amount > 10000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'amount_too_large');
  END IF;
  IF p_reason IS NULL OR length(trim(p_reason)) < 3 THEN
    RETURN jsonb_build_object('success', false, 'error', 'reason_required');
  END IF;

  SELECT COALESCE(available_balance, 0) INTO v_before
  FROM public.profiles
  WHERE id = p_user_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
  END IF;

  UPDATE public.profiles
  SET available_balance = COALESCE(available_balance, 0) + p_amount
  WHERE id = p_user_id
  RETURNING available_balance INTO v_after;

  INSERT INTO public.wallet_transactions (user_id, title, amount, type, description)
  VALUES (
    p_user_id,
    COALESCE(NULLIF(trim(p_title), ''), 'Takasla hediyesi'),
    p_amount,
    'topup',
    trim(p_reason)
  )
  RETURNING wallet_transactions.id INTO v_tx_id;

  RETURN jsonb_build_object(
    'success', true,
    'transaction_id', v_tx_id,
    'balance_before', v_before,
    'balance_after', v_after
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_wallet_adjust(uuid, numeric, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_wallet_adjust(uuid, numeric, text, text) TO authenticated;

-- İlk sürümün yazdığı hatalı satır (bakiyeye dokunmamıştı)
DELETE FROM public.wallet_transactions WHERE type = 'admin_adjustment';

NOTIFY pgrst, 'reload schema';
