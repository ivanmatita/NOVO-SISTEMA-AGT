import { getEnvConfig } from '../api/_env.js';

const c = getEnvConfig({ headers: { host: 'novo-sistema-agt-staging.vercel.app' } });

async function query(sql) {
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
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${txt}`);
  return txt;
}

async function run() {
  // Check query_exec behavior by running a DO block raising NOTICE or writing to a temp inspect? Wait: let's see what query_exec returns on SELECT vs DDL!
  console.log('Testing query_exec...');
  const { createClient } = await import('@supabase/supabase-js');
  // Actually let's check via REST or pg_meta / information_schema if query_exec returns rows or status
  console.log('SELECT test:', await query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' LIMIT 5"));
}
run().catch(console.error);
