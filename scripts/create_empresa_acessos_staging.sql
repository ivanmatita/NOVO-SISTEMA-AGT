-- =============================================================================
-- IMATEC SOFTWARE — GESTÃO DE ACESSOS A MÚLTIPLAS EMPRESAS (STAGING / DB)
-- Preserva 100% das tabelas e políticas existentes. Não apaga dados.
-- =============================================================================

-- 1. Colunas de autorização explícita opcionais (não destrutivas)
ALTER TABLE public.empresas ADD COLUMN IF NOT EXISTS permite_acesso_multiempresa boolean DEFAULT true;
ALTER TABLE public.perfis ADD COLUMN IF NOT EXISTS autorizar_acesso_multiempresa boolean;

-- 2. Tabela principal de associações autorizadas entre utilizadores e empresas
CREATE TABLE IF NOT EXISTS public.empresa_acessos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  principal_user_id uuid NOT NULL,
  principal_empresa_id uuid,
  principal_email text,
  target_user_id uuid NOT NULL,
  target_perfil_id uuid,
  target_username text NOT NULL,
  target_email text,
  empresa_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'operador',
  permission_areas jsonb,
  is_admin boolean NOT NULL DEFAULT false,
  level integer NOT NULL DEFAULT 1,
  estado text NOT NULL DEFAULT 'ativo' CHECK (estado IN ('ativo', 'inativo', 'revogado')),
  is_active boolean NOT NULL DEFAULT true,
  autorizado_por_user_id uuid,
  autorizado_por_nome text,
  autorizado_em timestamptz DEFAULT now(),
  criado_em timestamptz DEFAULT now(),
  atualizado_em timestamptz DEFAULT now(),
  ultimo_acesso_em timestamptz,
  metadata jsonb DEFAULT '{}'::jsonb,
  CONSTRAINT empresa_acessos_principal_empresa_unique UNIQUE (principal_user_id, empresa_id)
);

ALTER TABLE public.empresa_acessos ADD COLUMN IF NOT EXISTS principal_empresa_id uuid;
CREATE INDEX IF NOT EXISTS idx_empresa_acessos_principal ON public.empresa_acessos(principal_user_id);
CREATE INDEX IF NOT EXISTS idx_empresa_acessos_principal_empresa ON public.empresa_acessos(principal_empresa_id);
CREATE INDEX IF NOT EXISTS idx_empresa_acessos_empresa ON public.empresa_acessos(empresa_id);
CREATE INDEX IF NOT EXISTS idx_empresa_acessos_target ON public.empresa_acessos(target_user_id);

-- 3. Tabela de contexto ativo validado no servidor (nunca apenas localStorage)
CREATE TABLE IF NOT EXISTS public.empresa_sessoes_contexto (
  user_id uuid PRIMARY KEY,
  active_empresa_id uuid NOT NULL,
  source_access_id uuid REFERENCES public.empresa_acessos(id) ON DELETE SET NULL,
  is_principal boolean NOT NULL DEFAULT true,
  switched_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

-- 4. Tabela de auditoria de acessos multiempresa
CREATE TABLE IF NOT EXISTS public.empresa_acessos_auditoria (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  principal_user_id uuid NOT NULL,
  target_user_id uuid,
  empresa_id uuid,
  acao text NOT NULL,
  detalhes text,
  autorizado_por text,
  ip_address text,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_empresa_acessos_auditoria_principal ON public.empresa_acessos_auditoria(principal_user_id, created_at DESC);

-- 5. Políticas RLS rigorosas (impedem consulta/manipulação de terceiros)
ALTER TABLE public.empresa_acessos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.empresa_sessoes_contexto ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.empresa_acessos_auditoria ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "empresa_acessos_select_own" ON public.empresa_acessos;
CREATE POLICY "empresa_acessos_select_own" ON public.empresa_acessos
  FOR SELECT TO authenticated
  USING (principal_user_id = auth.uid());

DROP POLICY IF EXISTS "empresa_acessos_service_role" ON public.empresa_acessos;
CREATE POLICY "empresa_acessos_service_role" ON public.empresa_acessos
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "empresa_sessoes_contexto_select_own" ON public.empresa_sessoes_contexto;
CREATE POLICY "empresa_sessoes_contexto_select_own" ON public.empresa_sessoes_contexto
  FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "empresa_sessoes_contexto_service_role" ON public.empresa_sessoes_contexto;
CREATE POLICY "empresa_sessoes_contexto_service_role" ON public.empresa_sessoes_contexto
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "empresa_acessos_auditoria_select_own" ON public.empresa_acessos_auditoria;
CREATE POLICY "empresa_acessos_auditoria_select_own" ON public.empresa_acessos_auditoria
  FOR SELECT TO authenticated
  USING (principal_user_id = auth.uid() OR target_user_id = auth.uid());

DROP POLICY IF EXISTS "empresa_acessos_auditoria_service_role" ON public.empresa_acessos_auditoria;
CREATE POLICY "empresa_acessos_auditoria_service_role" ON public.empresa_acessos_auditoria
  FOR ALL TO service_role
  USING (true)
  WITH CHECK (true);

GRANT SELECT ON public.empresa_acessos TO authenticated;
GRANT SELECT ON public.empresa_sessoes_contexto TO authenticated;
GRANT SELECT ON public.empresa_acessos_auditoria TO authenticated;
GRANT ALL ON public.empresa_acessos, public.empresa_sessoes_contexto, public.empresa_acessos_auditoria TO service_role;

-- 6. Atualizar funções RLS de empresa ativa para validar troca de contexto autorizada na base de dados
CREATE OR REPLACE FUNCTION public.get_user_company_id()
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_company_id uuid;
  v_uid uuid := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RETURN NULL;
  END IF;

  -- 0. Se houver contexto ativo trocado validado pelo servidor em empresa_sessoes_contexto,
  -- confirmar em tempo real que a associação em empresa_acessos e a empresa destino estão activas.
  BEGIN
    SELECT sc.active_empresa_id INTO v_company_id
    FROM public.empresa_sessoes_contexto sc
    JOIN public.empresa_acessos ea ON ea.id = sc.source_access_id
    JOIN public.empresas emp ON emp.id = ea.empresa_id
    WHERE sc.user_id = v_uid
      AND sc.is_principal = false
      AND ea.principal_user_id = v_uid
      AND ea.empresa_id = sc.active_empresa_id
      AND ea.is_active = true
      AND ea.estado = 'ativo'
      AND COALESCE(emp.ativo, true) = true
      AND COALESCE(emp.permite_acesso_multiempresa, true) = true
    LIMIT 1;

    IF v_company_id IS NOT NULL THEN
      RETURN v_company_id;
    END IF;
  EXCEPTION WHEN OTHERS THEN
  END;

  -- 1. Try JWT user_metadata first (Fast, no table lookup)
  BEGIN
    v_company_id := (auth.jwt() -> 'user_metadata' ->> 'empresa_id')::uuid;
    IF v_company_id IS NOT NULL THEN
      RETURN v_company_id;
    END IF;
  EXCEPTION WHEN OTHERS THEN
  END;

  -- 2. Try app_metadata
  BEGIN
    v_company_id := (auth.jwt() -> 'app_metadata' ->> 'empresa_id')::uuid;
    IF v_company_id IS NOT NULL THEN
      RETURN v_company_id;
    END IF;
  EXCEPTION WHEN OTHERS THEN
  END;

  -- 3. Query perfis (SECURITY DEFINER bypasses RLS)
  SELECT empresa_id INTO v_company_id
  FROM public.perfis
  WHERE (id = v_uid OR user_id = v_uid) AND empresa_id IS NOT NULL
  LIMIT 1;

  IF v_company_id IS NOT NULL THEN
    RETURN v_company_id;
  END IF;

  -- 4. Query system_users
  SELECT empresa_id INTO v_company_id
  FROM public.system_users
  WHERE (id = v_uid OR user_id = v_uid) AND empresa_id IS NOT NULL
  LIMIT 1;

  IF v_company_id IS NOT NULL THEN
    RETURN v_company_id;
  END IF;

  -- 5. Query empresas directly (where user is the creator/owner)
  SELECT id INTO v_company_id
  FROM public.empresas
  WHERE auth_user_id = v_uid
  LIMIT 1;

  RETURN v_company_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.auth_empresa_id()
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT public.get_user_company_id();
$function$;

CREATE OR REPLACE FUNCTION public.get_user_empresa_id()
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT public.get_user_company_id();
$function$;

CREATE OR REPLACE FUNCTION public.is_system_admin()
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_role text;
  v_email text;
  v_switched boolean := false;
BEGIN
  IF v_uid IS NULL THEN
    RETURN false;
  END IF;

  -- Em contexto multiempresa alternado, nunca conceder bypass global de SuperAdmin
  BEGIN
    SELECT true INTO v_switched
    FROM public.empresa_sessoes_contexto sc
    JOIN public.empresa_acessos ea ON ea.id = sc.source_access_id
    WHERE sc.user_id = v_uid
      AND sc.is_principal = false
      AND ea.is_active = true
      AND ea.estado = 'ativo'
    LIMIT 1;
    IF v_switched THEN
      RETURN false;
    END IF;
  EXCEPTION WHEN OTHERS THEN
  END;

  -- 1. Check user_metadata / app_metadata / JWT email
  BEGIN
    v_email := lower(coalesce(auth.jwt() ->> 'email', ''));
    IF v_email = 'fffm333atitaifvan7@gmail.com' OR v_email LIKE '%@imatec.ao' THEN
      RETURN true;
    END IF;
    v_role := lower(coalesce(auth.jwt() -> 'user_metadata' ->> 'role', ''));
    IF v_role IN ('super_admin', 'superadmin', 'admin_master', 'suporte_tecnico') THEN
      RETURN true;
    END IF;
    v_role := lower(coalesce(auth.jwt() -> 'app_metadata' ->> 'role', ''));
    IF v_role IN ('super_admin', 'superadmin', 'admin_master', 'suporte_tecnico') THEN
      RETURN true;
    END IF;
  EXCEPTION WHEN OTHERS THEN
  END;

  -- 2. Check perfis table ONLY for global superadmin (NEVER per-company is_admin)
  SELECT lower(coalesce(role, '')), lower(coalesce(email, '')) INTO v_role, v_email
  FROM public.perfis
  WHERE (id = v_uid OR user_id = v_uid)
  LIMIT 1;

  IF v_role IN ('super_admin', 'superadmin', 'admin_master', 'suporte_tecnico')
     OR v_email = 'fffm333atitaifvan7@gmail.com'
     OR v_email LIKE '%@imatec.ao' THEN
    RETURN true;
  END IF;

  RETURN false;
END;
$function$;

NOTIFY pgrst, 'reload schema';
