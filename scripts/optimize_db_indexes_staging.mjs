import { getEnvConfig } from '../api/_env.js';

const c = getEnvConfig({ headers: { host: 'novo-sistema-agt-staging.vercel.app' } });

async function execSql(sql) {
  const r = await fetch(`${c.supabaseUrl}/rest/v1/rpc/query_exec`, {
    method: 'POST',
    headers: {
      apikey: c.serviceRoleKey,
      Authorization: `Bearer ${c.serviceRoleKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ query: sql })
  });
  const txt = await r.text();
  return { status: r.status, body: txt };
}

// Safely create high-value indexes on existing Staging tables & columns ONLY (never drops or deletes anything)
const sql = `
DO $$
DECLARE
  rec RECORD;
  idx_name text;
BEGIN
  -- 1. Ensure (empresa_id) btree index exists on every public table that has empresa_id
  FOR rec IN
    SELECT DISTINCT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name AND t.table_type = 'BASE TABLE'
    WHERE c.table_schema = 'public' AND c.column_name = 'empresa_id'
  LOOP
    idx_name := 'idx_' || left(rec.table_name, 42) || '_empresa_id';
    IF NOT EXISTS (
      SELECT 1 FROM pg_indexes i
      WHERE i.schemaname = 'public' AND i.tablename = rec.table_name AND i.indexdef ILIKE '%(empresa_id%'
    ) THEN
      EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (empresa_id)', idx_name, rec.table_name);
    END IF;
  END LOOP;

  -- 2. Composite (empresa_id, created_at DESC) for fast ordered listings without filesort
  FOR rec IN
    SELECT c1.table_name
    FROM information_schema.columns c1
    JOIN information_schema.columns c2
      ON c1.table_schema = c2.table_schema AND c1.table_name = c2.table_name
    JOIN information_schema.tables t
      ON t.table_schema = c1.table_schema AND t.table_name = c1.table_name AND t.table_type = 'BASE TABLE'
    WHERE c1.table_schema = 'public' AND c1.column_name = 'empresa_id' AND c2.column_name = 'created_at'
  LOOP
    idx_name := 'idx_' || left(rec.table_name, 38) || '_emp_created';
    EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I (empresa_id, created_at DESC)', idx_name, rec.table_name);
  END LOOP;

  -- 3. Targeted composite indexes for hot ERP queries
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='compras' AND column_name='ano') THEN
    CREATE INDEX IF NOT EXISTS idx_compras_empresa_ano_created ON public.compras (empresa_id, ano, created_at DESC);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='documentos_emitidos' AND column_name='data_emissao') THEN
    CREATE INDEX IF NOT EXISTS idx_docs_emitidos_emp_data ON public.documentos_emitidos (empresa_id, data_emissao DESC);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='documentos_empresa' AND column_name='tipo') THEN
    CREATE INDEX IF NOT EXISTS idx_docs_empresa_emp_tipo_ativo ON public.documentos_empresa (empresa_id, tipo, ativo);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='movimentacoes_stock' AND column_name='produto_id') THEN
    CREATE INDEX IF NOT EXISTS idx_mov_stock_emp_prod_created ON public.movimentacoes_stock (empresa_id, produto_id, created_at DESC);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='produtos' AND column_name='barcode') THEN
    CREATE INDEX IF NOT EXISTS idx_produtos_emp_barcode ON public.produtos (empresa_id, barcode);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='perfis' AND column_name='user_id') THEN
    CREATE INDEX IF NOT EXISTS idx_perfis_user_id ON public.perfis (user_id);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='hr_processamentos' AND column_name='colaborador_id') THEN
    CREATE INDEX IF NOT EXISTS idx_hr_proc_emp_colab ON public.hr_processamentos (empresa_id, colaborador_id);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='hr_assiduidade' AND column_name='colaborador_id') THEN
    CREATE INDEX IF NOT EXISTS idx_hr_assid_emp_colab ON public.hr_assiduidade (empresa_id, colaborador_id);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='hr_contratos' AND column_name='colaborador_id') THEN
    CREATE INDEX IF NOT EXISTS idx_hr_contratos_emp_colab ON public.hr_contratos (empresa_id, colaborador_id);
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='media_arquivos' AND column_name='tipo') THEN
    CREATE INDEX IF NOT EXISTS idx_media_arquivos_emp_tipo ON public.media_arquivos (empresa_id, tipo, created_at DESC);
  END IF;
END $$;
`;

const res = await execSql(sql);
console.log('Staging optimize_db_indexes result:', res.status, res.body);
if (res.status !== 200 || res.body.includes('"error"')) {
  process.exit(1);
}
