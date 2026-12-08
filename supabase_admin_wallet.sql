-- =========================================================================
-- TAKASLA ADMIN: TAKASPARA (CÜZDAN) YÖNETİMİ
-- Supabase Studio -> SQL Editor alanına yapıştırıp "Run" ile çalıştırın.
-- Tekrar çalıştırmak güvenlidir (CREATE OR REPLACE).
--
-- Ne ekler:
--   admin_wallet_info()          bakiyenin hangi sütundan okunduğunu söyler
--   admin_wallet_overview()      her kullanıcının bakiyesi ve satın alım özeti
--   admin_wallet_transactions()  cüzdan hareketleri (tek kullanıcı ya da tüm satın alımlar)
--   admin_wallet_adjust()        yöneticinin bakiye eklemesi / düşmesi (kayıtlı ve gerekçeli)
--
-- Hepsi yalnızca profiles.role = 'admin' olan hesaplarla çalışır.
--
-- BAKİYE SÜTUNU: Uygulamanın bakiyeyi tuttuğu sütun aşağıdaki aday listesinden
-- otomatik bulunur. Panel, TakasPara sayfasında hangi sütunun kullanıldığını gösterir.
-- Sütun bulunamazsa bakiye wallet_transactions toplamından hesaplanır.
-- Sütununuzun adı listede yoksa ARRAY[...] içine ekleyip dosyayı yeniden çalıştırın.
-- Sütunları görmek için:
--   SELECT column_name, data_type FROM information_schema.columns
--   WHERE table_schema = 'public' AND table_name = 'profiles';
-- =========================================================================

CREATE OR REPLACE FUNCTION public.admin_wallet_balance_column()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH candidates AS (
    SELECT name, ord
    FROM unnest(ARRAY[
      'takas_para', 'takaspara', 'takas_parasi', 'tp_balance', 'takas_para_balance',
      'wallet_balance', 'coin_balance', 'coins', 'balance', 'credits', 'credit_balance', 'points'
    ]) WITH ORDINALITY AS c(name, ord)
  )
  SELECT c.column_name::text
  FROM information_schema.columns c
  JOIN candidates k ON k.name = c.column_name
  WHERE c.table_schema = 'public'
    AND c.table_name = 'profiles'
    AND c.data_type IN ('integer', 'bigint', 'smallint', 'numeric', 'real', 'double precision')
  ORDER BY k.ord
  LIMIT 1;
$$;

REVOKE ALL ON FUNCTION public.admin_wallet_balance_column() FROM PUBLIC, anon, authenticated;

-- Yönetici kontrolü
CREATE OR REPLACE FUNCTION public.admin_wallet_assert_admin()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'unauthorized';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin') THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_wallet_assert_admin() FROM PUBLIC, anon, authenticated;

-- -------------------------------------------------------------------------
-- Bakiye kaynağı
-- -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_wallet_info()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_col text;
BEGIN
  PERFORM public.admin_wallet_assert_admin();
  v_col := public.admin_wallet_balance_column();
  RETURN jsonb_build_object(
    'balance_column', v_col,
    'source', CASE WHEN v_col IS NULL THEN 'ledger' ELSE 'column' END
  );
END;
$$;

-- -------------------------------------------------------------------------
-- Kullanıcı başına bakiye ve satın alım özeti
-- -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_wallet_overview()
RETURNS TABLE (
  user_id uuid,
  full_name text,
  username text,
  avatar_url text,
  balance numeric,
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
DECLARE
  v_col text;
  v_balance_expr text;
BEGIN
  PERFORM public.admin_wallet_assert_admin();
  v_col := public.admin_wallet_balance_column();
  v_balance_expr := CASE
    WHEN v_col IS NULL THEN 'COALESCE(tx.tx_sum, 0)'
    ELSE format('COALESCE(p.%I, 0)::numeric', v_col)
  END;

  RETURN QUERY EXECUTE format($q$
    WITH tx AS (
      SELECT
        t.user_id,
        SUM(t.amount) AS tx_sum,
        SUM(t.amount) FILTER (WHERE t.amount > 0 AND (t.revenuecat_transaction_id IS NOT NULL OR t.type IN ('purchase', 'iap', 'satin_alma'))) AS purchased,
        COUNT(*) FILTER (WHERE t.revenuecat_transaction_id IS NOT NULL OR t.type IN ('purchase', 'iap', 'satin_alma')) AS pcount,
        MAX(t.created_at) FILTER (WHERE t.revenuecat_transaction_id IS NOT NULL OR t.type IN ('purchase', 'iap', 'satin_alma')) AS lastp,
        MAX(t.created_at) AS lasta
      FROM public.wallet_transactions t
      GROUP BY t.user_id
    )
    SELECT
      p.id,
      p.full_name::text,
      p.username::text,
      p.avatar_url::text,
      %s AS balance,
      COALESCE(tx.tx_sum, 0)::numeric,
      COALESCE(tx.purchased, 0)::numeric,
      COALESCE(tx.pcount, 0)::integer,
      tx.lastp,
      tx.lasta
    FROM public.profiles p
    LEFT JOIN tx ON tx.user_id = p.id
  $q$, v_balance_expr);
END;
$$;

-- -------------------------------------------------------------------------
-- Cüzdan hareketleri
--   p_user_id dolu: o kullanıcının tüm hareketleri
--   p_purchases_only = true: yalnızca Google Play / App Store satın alımları
-- -------------------------------------------------------------------------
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
      (t.revenuecat_transaction_id IS NOT NULL OR t.type IN ('purchase', 'iap', 'satin_alma')) AS is_purchase
    FROM public.wallet_transactions t
    LEFT JOIN public.profiles p ON p.id = t.user_id
    WHERE (p_user_id IS NULL OR t.user_id = p_user_id)
      AND (NOT p_purchases_only OR t.revenuecat_transaction_id IS NOT NULL OR t.type IN ('purchase', 'iap', 'satin_alma'))
    ORDER BY t.created_at DESC, t.id
    LIMIT LEAST(GREATEST(p_limit, 1), 1000)
    OFFSET GREATEST(p_offset, 0);
END;
$$;

-- -------------------------------------------------------------------------
-- Yöneticinin bakiye eklemesi / düşmesi
--   p_amount > 0 ekler, < 0 düşer. Bakiye eksiye düşürülemez.
--   Her işlem wallet_transactions'a "admin_adjustment" olarak yazılır (kullanıcı da görür).
--   wallet_transactions üzerinde bakiyeyi kendisi güncelleyen bir tetikleyici varsa
--   çift ekleme yapılmaz.
-- -------------------------------------------------------------------------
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
  v_col text;
  v_before numeric;
  v_after numeric;
  v_type text := 'admin_adjustment';
  v_title text;
  v_tx_id uuid;
BEGIN
  PERFORM public.admin_wallet_assert_admin();

  IF p_user_id IS NULL OR p_amount IS NULL OR p_amount = 0 OR p_amount <> trunc(p_amount) THEN
    RETURN jsonb_build_object('success', false, 'error', 'invalid_amount');
  END IF;
  IF abs(p_amount) > 100000 THEN
    RETURN jsonb_build_object('success', false, 'error', 'amount_too_large');
  END IF;
  IF p_reason IS NULL OR length(trim(p_reason)) < 3 THEN
    RETURN jsonb_build_object('success', false, 'error', 'reason_required');
  END IF;

  -- Aynı kullanıcıya eşzamanlı işlemleri sıraya sok
  PERFORM 1 FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'user_not_found');
  END IF;

  v_col := public.admin_wallet_balance_column();

  IF v_col IS NULL THEN
    SELECT COALESCE(SUM(amount), 0) INTO v_before FROM public.wallet_transactions WHERE user_id = p_user_id;
  ELSE
    EXECUTE format('SELECT COALESCE(%I, 0)::numeric FROM public.profiles WHERE id = $1', v_col)
      INTO v_before USING p_user_id;
  END IF;

  IF v_before + p_amount < 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'insufficient_balance', 'balance', v_before);
  END IF;

  v_title := COALESCE(
    NULLIF(trim(p_title), ''),
    CASE WHEN p_amount > 0 THEN 'Takasla hediyesi' ELSE 'Bakiye düzeltmesi' END
  );

  BEGIN
    INSERT INTO public.wallet_transactions (user_id, title, amount, type, description)
    VALUES (p_user_id, v_title, p_amount, v_type, trim(p_reason))
    RETURNING wallet_transactions.id INTO v_tx_id;
  EXCEPTION WHEN check_violation THEN
    -- "type" sütununda izinli değerler kısıtlıysa aynı yöndeki en yaygın türü kullan
    SELECT t.type INTO v_type
    FROM public.wallet_transactions t
    WHERE sign(t.amount) = sign(p_amount)
    GROUP BY t.type
    ORDER BY count(*) DESC
    LIMIT 1;
    IF v_type IS NULL THEN
      RAISE;
    END IF;
    INSERT INTO public.wallet_transactions (user_id, title, amount, type, description)
    VALUES (p_user_id, v_title, p_amount, v_type, trim(p_reason))
    RETURNING wallet_transactions.id INTO v_tx_id;
  END;

  IF v_col IS NULL THEN
    v_after := v_before + p_amount;
  ELSE
    EXECUTE format('SELECT COALESCE(%I, 0)::numeric FROM public.profiles WHERE id = $1', v_col)
      INTO v_after USING p_user_id;
    -- Tetikleyici bakiyeyi güncellemediyse kendimiz güncelleyelim
    IF v_after = v_before THEN
      EXECUTE format('UPDATE public.profiles SET %1$I = COALESCE(%1$I, 0) + $1 WHERE id = $2 RETURNING %1$I::numeric', v_col)
        INTO v_after USING p_amount, p_user_id;
    END IF;
  END IF;

  IF v_after < 0 THEN
    RAISE EXCEPTION 'insufficient_balance';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'transaction_id', v_tx_id,
    'balance_before', v_before,
    'balance_after', v_after
  );
END;
$$;

-- Yalnızca giriş yapmış hesaplar çağırabilir (içeride ayrıca admin kontrolü var)
REVOKE ALL ON FUNCTION public.admin_wallet_info() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_wallet_overview() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_wallet_transactions(uuid, boolean, integer, integer) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.admin_wallet_adjust(uuid, numeric, text, text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.admin_wallet_info() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_wallet_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_wallet_transactions(uuid, boolean, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_wallet_adjust(uuid, numeric, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
