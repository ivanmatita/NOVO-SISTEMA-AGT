-- Migration: Reforço aditivo de isolamento multiempresa via RLS no Supabase
-- Data: 2026-12-17
-- Regra: NUNCA apagar tabelas, colunas ou dados existentes. Idempotente e seguro.

-- 1. Atualizar helpers Security Definer para suportar sub-utilizadores (user_id = auth.uid())
--    e bloquear utilizadores desactivados/inactivos ao nível de base de dados.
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
      WHERE (p.id = auth.uid() OR (to_jsonb(p)->>'user_id') = auth.uid()::text)
        AND COALESCE((to_jsonb(p)->>'ativo')::boolean, true) = true
        AND COALESCE((to_jsonb(p)->>'is_active')::boolean, true) = true
      ORDER BY CASE WHEN p.id = auth.uid() THEN 0 ELSE 1 END
      LIMIT 1
    ),
    (
      SELECT id
      FROM public.empresas
      WHERE auth_user_id = auth.uid()
      LIMIT 1
    )
  );
$$;

CREATE OR REPLACE FUNCTION public.auth_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (
      SELECT p.role
      FROM public.perfis p
      WHERE (p.id = auth.uid() OR (to_jsonb(p)->>'user_id') = auth.uid()::text)
        AND COALESCE((to_jsonb(p)->>'ativo')::boolean, true) = true
        AND COALESCE((to_jsonb(p)->>'is_active')::boolean, true) = true
      ORDER BY CASE WHEN p.id = auth.uid() THEN 0 ELSE 1 END
      LIMIT 1
    ),
    'user'
  );
$$;

GRANT EXECUTE ON FUNCTION public.auth_empresa_id() TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.auth_role() TO authenticated, anon;

-- 2. Garantir RLS activo e políticas estritas por empresa_id em todas as tabelas multiempresa existentes
DO $$
DECLARE
  tbl text;
  tenant_tables text[] := ARRAY[
    'clientes',
    'fornecedores',
    'produtos',
    'documentos_emitidos',
    'compras',
    'caixas',
    'caixa_movimentacoes',
    'armazens',
    'movimentacoes_stock',
    'locais_trabalho',
    'series_fiscais',
    'series_fiscais_usuarios',
    'colaboradores',
    'hr_processamentos',
    'hr_assiduidade',
    'hr_ordens_transferencia',
    'hr_contratos',
    'documentos_empresa',
    'alertas_tarefas',
    'alertas',
    'config_empresa',
    'exercicios_fiscais',
    'pos_user_configs',
    'media_arquivos',
    'lancamentos_contabeis',
    'pagamentos_impostos',
    'contas_pag_impostos',
    'user_activities_sessions',
    'licencas_empresas',
    'employee_penalties',
    'qualificador_ocupacional',
    'workstation_transfers',
    'crm_deals',
    'crm_atividades',
    'crm_oportunidades',
    'crm_projetos',
    'crm_tarefas',
    'crm_vendas_crm',
    'crm_interacoes',
    'crm_reclamacoes'
  ];
BEGIN
  -- Remover políticas permissivas antigas USING (true) conhecidas sem afectar dados
  DROP POLICY IF EXISTS tenant_all_employee_penalties ON public.employee_penalties;
  DROP POLICY IF EXISTS tenant_all_qualificador_ocupacional ON public.qualificador_ocupacional;
  DROP POLICY IF EXISTS tenant_all_workstation_transfers ON public.workstation_transfers;

  FOREACH tbl IN ARRAY tenant_tables LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = tbl
        AND column_name = 'empresa_id'
    ) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'strict_tenant_isolation_' || tbl, tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (empresa_id = public.auth_empresa_id()) WITH CHECK (empresa_id = public.auth_empresa_id())',
        'strict_tenant_isolation_' || tbl,
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- 3. Proteger tabelas estruturais principais: empresas e perfis
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'empresas') THEN
    ALTER TABLE public.empresas ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS strict_tenant_isolation_empresas ON public.empresas;
    CREATE POLICY strict_tenant_isolation_empresas
      ON public.empresas
      FOR ALL
      TO authenticated
      USING (id = public.auth_empresa_id() OR auth_user_id = auth.uid())
      WITH CHECK (id = public.auth_empresa_id() OR auth_user_id = auth.uid());
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'perfis') THEN
    ALTER TABLE public.perfis ENABLE ROW LEVEL SECURITY;
    DROP POLICY IF EXISTS strict_tenant_isolation_perfis ON public.perfis;
    CREATE POLICY strict_tenant_isolation_perfis
      ON public.perfis
      FOR ALL
      TO authenticated
      USING (id = auth.uid() OR user_id = auth.uid() OR empresa_id = public.auth_empresa_id())
      WITH CHECK (id = auth.uid() OR user_id = auth.uid() OR empresa_id = public.auth_empresa_id());
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
