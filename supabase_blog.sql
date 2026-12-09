-- ============================================================================
-- TAKASLA BLOG (Sanity yerine Supabase)
-- Supabase Studio -> SQL Editor'de bir kez çalıştırın. Tekrar çalıştırmak güvenlidir.
--
--  * blog_posts tablosu: yazılar admin panelden yazılır, site (takaslapp.com/blog) buradan okur.
--  * Herkes yalnızca YAYINDAKİ yazıları görebilir; taslaklar ve ileri tarihli yazılar gizlidir.
--  * Ekleme / düzenleme / silme yalnızca profiles.role = 'admin' olan hesaplara açıktır.
--  * Görseller Cloudflare R2'de (cdn.takaslapp.com) durur; burada yalnızca adresleri tutulur.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.blog_posts (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug             text NOT NULL UNIQUE,
  title            text NOT NULL,
  excerpt          text NOT NULL DEFAULT '',
  cover_url        text,
  cover_alt        text,
  category         text NOT NULL DEFAULT 'Rehber',
  tags             text[] NOT NULL DEFAULT '{}',
  -- Editörün belge biçimi (TipTap / ProseMirror JSON)
  content          jsonb NOT NULL DEFAULT '{"type":"doc","content":[]}'::jsonb,
  status           text NOT NULL DEFAULT 'draft',
  featured         boolean NOT NULL DEFAULT false,
  published_at     timestamptz,
  seo_title        text,
  seo_description  text,
  reading_minutes  integer,
  author_slug      text NOT NULL DEFAULT 'recep-aydogan',
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT blog_posts_status_check CHECK (status IN ('draft', 'published')),
  CONSTRAINT blog_posts_slug_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  CONSTRAINT blog_posts_published_at_check CHECK (status = 'draft' OR published_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS idx_blog_posts_public
  ON public.blog_posts (status, published_at DESC);

-- updated_at otomatik güncellenir
CREATE OR REPLACE FUNCTION public.blog_posts_touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_blog_posts_updated_at ON public.blog_posts;
CREATE TRIGGER trg_blog_posts_updated_at
  BEFORE UPDATE ON public.blog_posts
  FOR EACH ROW EXECUTE FUNCTION public.blog_posts_touch_updated_at();

-- Yönetici kontrolü
CREATE OR REPLACE FUNCTION public.is_blog_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_blog_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_blog_admin() TO authenticated;

-- Yetkiler
ALTER TABLE public.blog_posts ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.blog_posts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.blog_posts TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.blog_posts TO authenticated;

DROP POLICY IF EXISTS "Yayindaki blog yazilari herkese acik" ON public.blog_posts;
CREATE POLICY "Yayindaki blog yazilari herkese acik"
  ON public.blog_posts FOR SELECT
  TO anon, authenticated
  USING (status = 'published' AND published_at <= now());

DROP POLICY IF EXISTS "Blog yonetimi yalnizca admin" ON public.blog_posts;
CREATE POLICY "Blog yonetimi yalnizca admin"
  ON public.blog_posts FOR ALL
  TO authenticated
  USING (public.is_blog_admin())
  WITH CHECK (public.is_blog_admin());
