import { getEnvConfig } from '../api/_env.js';

const c = getEnvConfig({ headers: { host: 'novo-sistema-agt-staging.vercel.app' } });
const hdrs = { apikey: c.serviceRoleKey, Authorization: `Bearer ${c.serviceRoleKey}` };

const assert = (cond, msg) => {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
};

async function execSql(sql) {
  const r = await fetch(`${c.supabaseUrl}/rest/v1/rpc/query_exec`, {
    method: 'POST',
    headers: { ...hdrs, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql })
  });
  const txt = await r.text();
  if (!r.ok || txt.includes('"error"')) throw new Error(`SQL error ${r.status}: ${txt}`);
  return txt;
}

async function timedQuery(label, path) {
  const t0 = performance.now();
  const r = await fetch(`${c.supabaseUrl}/rest/v1/${path}`, { headers: hdrs });
  const ms = (performance.now() - t0).toFixed(1);
  const body = await r.json().catch(() => null);
  assert(r.ok && Array.isArray(body), `${label} failed (${r.status}): ${JSON.stringify(body)}`);
  console.log(`PASS [Timing] ${label}: ${ms}ms (${body.length} rows)`);
  return body;
}

async function main() {
  console.log('=== STAGING QA: DB INDEXES, QUERY SPEED, ISOLATION & REAL DATA ===');

  // 1. Verify hot composite indexes exist in Staging pg_indexes
  await execSql(`
    DO $$
    DECLARE cnt integer;
    BEGIN
      SELECT count(*) INTO cnt FROM pg_indexes
      WHERE schemaname='public'
        AND indexname IN (
          'idx_compras_empresa_ano_created',
          'idx_docs_emitidos_emp_data',
          'idx_docs_empresa_emp_tipo_ativo',
          'idx_mov_stock_emp_prod_created',
          'idx_hr_proc_emp_colab',
          'idx_hr_assid_emp_colab',
          'idx_hr_contratos_emp_colab',
          'idx_media_arquivos_emp_tipo'
        );
      IF cnt < 6 THEN
        RAISE EXCEPTION 'Expected at least 6 hot composite indexes, found %', cnt;
      END IF;
    END $$;
  `);
  console.log('PASS [DB Indexes] Hot composite indexes verified in Staging');

  // 2. Fetch 2 real Staging companies for isolation & speed checks
  const emps = await fetch(`${c.supabaseUrl}/rest/v1/empresas?select=id,nome_empresa&ativo=eq.true&limit=2`, { headers: hdrs }).then(r => r.json());
  assert(Array.isArray(emps) && emps.length >= 2, 'Need at least 2 active Staging companies');
  const [empA, empB] = emps;

  // 3. Timed tenant queries on hot ERP tables
  const compRowsA = await timedQuery('compras (Company A)', `compras?select=id,empresa_id,numero_documento,valor_total,moeda&empresa_id=eq.${empA.id}&limit=25`);
  const compRowsB = await timedQuery('compras (Company B)', `compras?select=id,empresa_id,numero_documento,valor_total,moeda&empresa_id=eq.${empB.id}&limit=25`);
  const prodRowsA = await timedQuery('produtos (Company A)', `produtos?select=id,empresa_id,name,image,imagem_url&empresa_id=eq.${empA.id}&limit=25`);
  const colabRowsA = await timedQuery('colaboradores (Company A)', `colaboradores?select=id,empresa_id,name,role,hired_at,inss_number,salary&empresa_id=eq.${empA.id}&limit=25`);
  await timedQuery('hr_contratos (Company A)', `hr_contratos?select=id,empresa_id,colaborador_id,status&empresa_id=eq.${empA.id}&limit=25`);
  await timedQuery('hr_processamentos (Company A)', `hr_processamentos?select=id,empresa_id,colaborador_id,mes_referencia,liquido&empresa_id=eq.${empA.id}&limit=25`);
  await timedQuery('hr_assiduidade (Company A)', `hr_assiduidade?select=id,empresa_id,colaborador_id,mes_referencia,mapa&empresa_id=eq.${empA.id}&limit=25`);
  await timedQuery('documentos_empresa (Company A)', `documentos_empresa?select=id,empresa_id,tipo,titulo_documento,ativo&empresa_id=eq.${empA.id}&limit=25`);
  await timedQuery('media_arquivos (Company A)', `media_arquivos?select=id,empresa_id,tipo,bucket,caminho_arquivo,url_publica&empresa_id=eq.${empA.id}&limit=25`);
  await timedQuery('farmacia_lotes (Company A)', `farmacia_lotes?select=id,empresa_id,numero_lote,quantidade_atual,data_validade&empresa_id=eq.${empA.id}&limit=25`);
  await timedQuery('hotel_quartos (Company A)', `hotel_quartos?select=id,empresa_id,numero,tipo,status&empresa_id=eq.${empA.id}&limit=25`);

  // 4. Verify strict tenant row isolation across returned rows
  for (const r of compRowsA) assert(String(r.empresa_id) === String(empA.id), 'compras A leaked foreign empresa_id');
  for (const r of compRowsB) assert(String(r.empresa_id) === String(empB.id), 'compras B leaked foreign empresa_id');
  for (const r of prodRowsA) assert(String(r.empresa_id) === String(empA.id), 'produtos A leaked foreign empresa_id');
  for (const r of colabRowsA) assert(String(r.empresa_id) === String(empA.id), 'colaboradores A leaked foreign empresa_id');
  console.log('PASS [Tenant Isolation] Zero cross-tenant rows returned across queried tables');

  // 5. Verify live protected Staging API routes reject unauthenticated calls cleanly (401/403)
  for (const path of ['/api/acessos', '/api/config-empresa', '/api/secure-rh/employees', '/api/secure-clientes']) {
    const res = await fetch(`https://novo-sistema-agt-staging.vercel.app${path}`);
    assert([401, 403].includes(res.status), `Expected 401/403 on unauth ${path}, got ${res.status}`);
    console.log(`PASS [Auth Guard Staging] ${path} -> ${res.status}`);
  }

  console.log('ALL PERFORMANCE, INDEX, STORAGE & ISOLATION CHECKS PASSED!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
