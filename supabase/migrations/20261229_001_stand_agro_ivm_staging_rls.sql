-- Migration: Criação segura de ivm_registos + Índices e RLS Multiempresa para Stand Automóvel e Agronegócio
-- Ambiente alvo inicial: STAGING (idempotente, aditiva, zero perda de dados)

-- 1. Criar tabela ivm_registos caso ainda não exista (IVMModule.tsx)
CREATE TABLE IF NOT EXISTS public.ivm_registos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id uuid NOT NULL,
  matricula text NOT NULL,
  marca text NOT NULL,
  modelo text NOT NULL,
  ano_fabrico integer NOT NULL DEFAULT EXTRACT(YEAR FROM NOW())::integer,
  cilindrada_cc integer NOT NULL DEFAULT 1600,
  tipo_combustivel text NOT NULL DEFAULT 'Gasolina',
  categoria text NOT NULL DEFAULT 'A',
  tipo_veiculo text NOT NULL DEFAULT 'automovel',
  uso text NOT NULL DEFAULT 'particular',
  valor_comercial numeric NOT NULL DEFAULT 0,
  peso_bruto_kg numeric,
  lugares integer,
  potencia_kw numeric,
  cor text,
  chassis text,
  motor_num text,
  proprietario_nome text,
  proprietario_nif text,
  data_registo date NOT NULL DEFAULT CURRENT_DATE,
  ivm_calculado numeric NOT NULL DEFAULT 0,
  ivm_pago boolean NOT NULL DEFAULT false,
  data_pagamento date,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Permitir cliente_id opcional em reservas Rent-a-Car de condutores ocasionais
ALTER TABLE IF EXISTS public.stand_rentacar_reservas ALTER COLUMN cliente_id DROP NOT NULL;

-- 2. Índices aditivos em empresa_id e políticas estritas de isolamento multiempresa (RLS)
DO $$
DECLARE
  tbl text;
  pol record;
  vertical_tables text[] := ARRAY[
    'stand_veiculos',
    'stand_processos_importacao',
    'stand_custos_veiculo',
    'stand_oficina_ordens',
    'stand_oficina_itens',
    'stand_rentacar_reservas',
    'stand_seguros',
    'stand_ocorrencias',
    'stand_manutencao',
    'stand_pecas',
    'ivm_registos',
    'agro_fazendas',
    'agro_culturas',
    'agro_animais',
    'agro_insumos',
    'agro_vendas_agro',
    'agro_maquinaria',
    'agro_custos'
  ];
BEGIN
  FOREACH tbl IN ARRAY vertical_tables LOOP
    IF EXISTS (
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = tbl
        AND column_name = 'empresa_id'
    ) THEN
      -- Índice em empresa_id para consultas multiempresa rápidas
      EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (empresa_id)', 'idx_' || tbl || '_empresa_id', tbl);

      -- Ativar RLS
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);

      -- Remover políticas permissivas antigas (qual = 'true' ou para anon/public) sem apagar dados
      FOR pol IN
        SELECT policyname, roles, qual, with_check
        FROM pg_policies
        WHERE schemaname = 'public' AND tablename = tbl
      LOOP
        IF (
          pol.policyname <> ('strict_tenant_isolation_' || tbl)
          AND (
            COALESCE(pol.qual, '') = 'true'
            OR COALESCE(pol.with_check, '') = 'true'
            OR 'anon' = ANY(pol.roles)
            OR 'public' = ANY(pol.roles)
          )
        ) THEN
          EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, tbl);
        END IF;
      END LOOP;

      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'strict_tenant_isolation_' || tbl, tbl);
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (empresa_id::text = public.auth_empresa_id()::text) WITH CHECK (empresa_id::text = public.auth_empresa_id()::text)',
        'strict_tenant_isolation_' || tbl,
        tbl
      );
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
