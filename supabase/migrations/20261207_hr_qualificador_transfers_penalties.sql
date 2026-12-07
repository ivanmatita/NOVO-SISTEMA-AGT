-- HR Missing Tables: employee_penalties, qualificador_ocupacional, workstation_transfers
-- Safe idempotent migration for staging and production

CREATE TABLE IF NOT EXISTS public.employee_penalties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  employee_id TEXT NOT NULL,
  type TEXT DEFAULT 'multa',
  date TEXT,
  reason TEXT NOT NULL,
  observation TEXT,
  ordered_by TEXT,
  amount NUMERIC(14,2) DEFAULT 0,
  month TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.qualificador_ocupacional (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  categoria_funcional TEXT NOT NULL,
  area_funcional TEXT NOT NULL,
  grupo_salarial TEXT NOT NULL,
  salario_minimo NUMERIC(14,2) DEFAULT 0,
  salario_maximo NUMERIC(14,2) DEFAULT 0,
  principais_funcoes TEXT,
  requisitos_exigidos TEXT,
  profissoes_indexadas TEXT,
  salario_base NUMERIC(14,2) DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.workstation_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  empresa_id UUID NOT NULL,
  employee_id TEXT NOT NULL,
  employee_name TEXT,
  employee_role TEXT,
  from_worksite_id TEXT,
  from_worksite_name TEXT,
  to_worksite_id TEXT NOT NULL,
  to_worksite_name TEXT,
  reason TEXT,
  transfer_date TEXT,
  transferred_by TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.employee_penalties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.qualificador_ocupacional ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workstation_transfers ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'employee_penalties' AND policyname = 'tenant_all_employee_penalties') THEN
    CREATE POLICY tenant_all_employee_penalties ON public.employee_penalties USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'qualificador_ocupacional' AND policyname = 'tenant_all_qualificador_ocupacional') THEN
    CREATE POLICY tenant_all_qualificador_ocupacional ON public.qualificador_ocupacional USING (true) WITH CHECK (true);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'workstation_transfers' AND policyname = 'tenant_all_workstation_transfers') THEN
    CREATE POLICY tenant_all_workstation_transfers ON public.workstation_transfers USING (true) WITH CHECK (true);
  END IF;
END $$;
