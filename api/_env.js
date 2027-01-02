/**
 * api/_env.js
 * Utilitário seguro e dinâmico de configuração de ambiente (Staging vs Produção).
 */

const PROD_URL = "https://nawqfidnawokqaheqvar.supabase.co";
const PROD_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.PROD_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
const PROD_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.PROD_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || "";

const STAGING_URL = "https://sfnibpxfevhelaikqbiq.supabase.co";
const STAGING_ANON_KEY = process.env.STAGING_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
const STAGING_SERVICE_ROLE_KEY = process.env.STAGING_SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY || "";

export function getEnvConfig(req) {
  const host = (
    req?.headers?.['x-forwarded-host'] || 
    req?.headers?.host || 
    ''
  ).toLowerCase();

  const envVar = (process.env.VITE_APP_ENV || process.env.VERCEL_GIT_COMMIT_REF || process.env.NODE_ENV || '').toLowerCase();
  const supabaseUrlEnv = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').toLowerCase();

  const isStaging = host.includes('staging') || 
                    host.includes('teste') || 
                    host.includes('homologacao') || 
                    envVar.includes('staging') || 
                    envVar.includes('teste') || 
                    envVar.includes('homologacao') || 
                    supabaseUrlEnv.includes('sfnibpxfevhelaikqbiq');

  return {
    environment: isStaging ? 'staging' : 'production',
    isStaging,
    supabaseUrl: isStaging ? STAGING_URL : PROD_URL,
    anonKey: isStaging ? STAGING_ANON_KEY : PROD_ANON_KEY,
    serviceRoleKey: isStaging ? STAGING_SERVICE_ROLE_KEY : PROD_SERVICE_ROLE_KEY
  };
}

export function setCORS(res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,PATCH,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
}
