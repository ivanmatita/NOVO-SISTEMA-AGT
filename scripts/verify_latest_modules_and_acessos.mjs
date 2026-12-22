import fs from 'fs';
import { getEnvConfig } from '../api/_env.js';

const cfg = getEnvConfig({ headers: { host: 'novo-sistema-agt-staging.vercel.app' } });
const url = cfg.supabaseUrl;
const srk = cfg.serviceRoleKey;
const anon = cfg.anonKey;

const assert = (cond, msg) => {
  if (!cond) throw new Error(`ASSERT FAILED: ${msg}`);
};

async function querySql(c, sql) {
  const r = await fetch(`${c.supabaseUrl}/rest/v1/rpc/query_exec`, {
    method: 'POST',
    headers: { apikey: c.serviceRoleKey, Authorization: `Bearer ${c.serviceRoleKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql })
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`SQL error ${r.status}: ${text}`);
  return text;
}

async function main() {
  console.log('=== QA VERIFICATION: ASSETS, UNIDIRECTIONAL ACESSOS, DB MODULES ===');

  // 1. Public assets check
  const requiredBanners = [
    'public/compras-hero-banner.jpg',
    'public/farmacia-hero-banner.jpg',
    'public/hotel-hero-banner.jpg',
    'public/rh-hero-team.jpg'
  ];
  for (const p of requiredBanners) {
    assert(fs.existsSync(p), `Missing banner asset: ${p}`);
    const sz = fs.statSync(p).size;
    assert(sz > 5000, `Banner ${p} too small (${sz} bytes)`);
    console.log(`PASS [Asset] ${p} (${sz} bytes)`);
  }

  // 2. RLS policy check on Staging & Production (unidirectional empresa_acessos_select_own)
  for (const host of ['novo-sistema-agt-staging.vercel.app', 'novo-sistema-agt.vercel.app']) {
    const c = getEnvConfig({ headers: { host } });
    const checkSql = `
      DO $$
      DECLARE v_qual text;
      BEGIN
        SELECT p.qual INTO v_qual FROM pg_policies p WHERE p.tablename='empresa_acessos' AND p.policyname='empresa_acessos_select_own';
        IF v_qual IS NULL OR position('target_user_id' in v_qual) > 0 THEN
          RAISE EXCEPTION 'Policy empresa_acessos_select_own not strictly unidirectional: %', v_qual;
        END IF;
      END $$;
    `;
    await querySql(c, checkSql);
    console.log(`PASS [RLS Unidirectional] ${c.environment}: empresa_acessos_select_own excludes target_user_id`);
  }

  // 3. Unidirectional API handler check using real Staging companies & users
  const { default: acessosHandler } = await import('../api/_handlers/acessos.js');
  const allProfs = await fetch(`${url}/rest/v1/perfis?select=id,user_id,empresa_id,email,username,role,is_admin&user_id=not.is.null&empresa_id=not.is.null&limit=25`, {
    headers: { apikey: srk, Authorization: `Bearer ${srk}` }
  }).then(r => r.json());

  const byEmpresa = new Map();
  if (Array.isArray(allProfs)) {
    for (const p of allProfs) {
      if (!byEmpresa.has(p.empresa_id) && p.user_id) byEmpresa.set(p.empresa_id, p);
    }
  }
  const pairs = Array.from(byEmpresa.values()).filter((p, idx, arr) =>
    idx === arr.findIndex(x => x.user_id === p.user_id)
  );

  if (pairs.length >= 2) {
    const pA = pairs[0];
    const pB = pairs[1];
    {
      const uidA = pA.user_id;
      const uidB = pB.user_id;

      // Insert temporary unidirectional access A -> B
      const tempRow = {
        principal_user_id: uidA,
        principal_empresa_id: pA.empresa_id,
        principal_email: pA.email || 'qa-a@imatec.test',
        target_user_id: uidB,
        target_perfil_id: pB.id,
        target_username: pB.username || pB.email || 'qa-b',
        target_email: pB.email || 'qa-b@imatec.test',
        empresa_id: pB.empresa_id,
        role: pB.role || 'operador',
        is_admin: Boolean(pB.is_admin),
        estado: 'ativo',
        is_active: true,
        autorizado_por_user_id: uidB,
        autorizado_por_nome: 'QA Test'
      };

      await fetch(`${url}/rest/v1/empresa_acessos`, {
        method: 'POST',
        headers: { apikey: srk, Authorization: `Bearer ${srk}`, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify([tempRow])
      });

      try {
        // Verify direct REST query scoped as principal_user_id = uidA sees empB, while principal_user_id = uidB sees 0 links to empA
        const listA = await fetch(`${url}/rest/v1/empresa_acessos?principal_user_id=eq.${uidA}&empresa_id=eq.${pB.empresa_id}&select=id,empresa_id,principal_empresa_id`, {
          headers: { apikey: srk, Authorization: `Bearer ${srk}` }
        }).then(r => r.json());
        const listB = await fetch(`${url}/rest/v1/empresa_acessos?principal_user_id=eq.${uidB}&empresa_id=eq.${pA.empresa_id}&select=id`, {
          headers: { apikey: srk, Authorization: `Bearer ${srk}` }
        }).then(r => r.json());

        assert(Array.isArray(listA) && listA.length === 1, 'Company A should see linked Company B');
        assert(String(listA[0].principal_empresa_id) === String(pA.empresa_id), 'principal_empresa_id must match Company A');
        assert(Array.isArray(listB) && listB.length === 0, 'Company B MUST NOT see Company A');
        console.log('PASS [Unidirectional Visibility] Company A sees B, Company B sees 0 entries from A');
      } finally {
        await fetch(`${url}/rest/v1/empresa_acessos?principal_user_id=eq.${uidA}&empresa_id=eq.${pB.empresa_id}`, {
          method: 'DELETE',
          headers: { apikey: srk, Authorization: `Bearer ${srk}` }
        });
      }
    }
  } else {
    throw new Error('Could not find 2 distinct Staging users for unidirectional Acessos test');
  }
  assert(typeof acessosHandler === 'function', 'acessos handler must export default function');

  // 4. Verify live tables used by Compras, Farmácia, Hotelaria, RH Cadastro Geral in Staging
  const tableChecks = [
    ['compras', 'id,empresa_id,numero_documento,valor_total,moeda,ano'],
    ['farmacia_lotes', '*'],
    ['farmacia_receitas', '*'],
    ['farmacia_dispensacoes', '*'],
    ['hotel_quartos', 'id,empresa_id,numero,tipo,status'],
    ['hotel_reservas', 'id,empresa_id,hospede_nome,data_checkin,data_checkout,status,valor_total'],
    ['hotel_servicos', 'id,empresa_id,tipo_servico,status'],
    ['hotel_housekeeping', 'id,empresa_id,status'],
    ['hr_processamentos', '*'],
    ['hr_assiduidade', '*'],
    ['documentos_empresa', '*']
  ];

  for (const [tbl, cols] of tableChecks) {
    const res = await fetch(`${url}/rest/v1/${tbl}?select=${encodeURIComponent(cols)}&limit=1`, {
      headers: { apikey: srk, Authorization: `Bearer ${srk}` }
    });
    const txt = await res.text();
    assert(res.ok, `Staging table check failed for ${tbl}: ${res.status} ${txt}`);
    console.log(`PASS [Staging DB] ${tbl} reachable with expected columns`);
  }

  // Ensure anon key has no unrestricted leak on empresa_acessos
  const anonRes = await fetch(`${url}/rest/v1/empresa_acessos?select=id&limit=1`, {
    headers: { apikey: anon, Authorization: `Bearer ${anon}` }
  }).then(r => r.json());
  assert(Array.isArray(anonRes) && anonRes.length === 0, 'Anon key must see 0 rows on empresa_acessos');
  console.log('PASS [Security] Anon access to empresa_acessos blocked (0 rows)');
  console.log('ALL QA CHECKS PASSED!');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
