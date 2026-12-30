-- Migration: Reforço e correcção RLS para caixas, movimentos de caixa e assiduidade RH
-- Data: 2026-12-30
-- Garante que utilizadores autenticados (por id, user_id, email confirmado ou auth_user_id na empresa)
-- resolvem corretamente public.auth_empresa_id(), mantendo isolamento estrito entre empresas.

CREATE OR REPLACE FUNCTION public.auth_empresa_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT p.empresa_id
      FROM public.perfis p
      WHERE (
        p.id = auth.uid()
        OR (to_jsonb(p)->>'user_id') = auth.uid()::text
        OR (
          auth.email() IS NOT NULL
          AND lower(COALESCE(p.email, '')) = lower(auth.email())
        )
      )
        AND COALESCE((to_jsonb(p)->>'ativo')::boolean, true) = true
        AND COALESCE((to_jsonb(p)->>'is_active')::boolean, true) = true
      ORDER BY
        CASE
          WHEN p.id = auth.uid() THEN 0
          WHEN (to_jsonb(p)->>'user_id') = auth.uid()::text THEN 1
          ELSE 2
        END
      LIMIT 1
    ),
    (
      SELECT id
      FROM public.empresas
      WHERE auth_user_id = auth.uid()
         OR (auth.email() IS NOT NULL AND lower(COALESCE(email, '')) = lower(auth.email()))
      ORDER BY CASE WHEN auth_user_id = auth.uid() THEN 0 ELSE 1 END
      LIMIT 1
    )
  );
$$;

GRANT EXECUTE ON FUNCTION public.auth_empresa_id() TO authenticated, anon;

DO $$
DECLARE
  tbl text;
  rls_tables text[] := ARRAY['caixas', 'caixa_movimentacoes', 'caixas_utilizadores', 'hr_assiduidade', 'produtos', 'movimentacoes_stock'];
BEGIN
  FOREACH tbl IN ARRAY rls_tables LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = tbl AND column_name = 'empresa_id'
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'strict_tenant_isolation_' || tbl, tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (empresa_id::text = public.auth_empresa_id()::text) WITH CHECK (empresa_id::text = public.auth_empresa_id()::text)',
        'strict_tenant_isolation_' || tbl,
        tbl
      );
    END IF;
  END LOOP;
END $$;
