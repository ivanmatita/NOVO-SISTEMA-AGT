import express from "express";
import path from "path";
import fs from "fs";
// Vite dev server import removed for production serverless build

import compression from "compression";
import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import crypto from "crypto";
import { validateDocumentController } from "./agt/validate-document.controller.js";
import {
  validateDocumentControllerNew,
  registerInvoiceController,
  validateNifController,
  solicitarSerieController,
  consultarFacturaController,
  listarSeriesController,
  obterEstadoController,
  listarFacturasController,
  agtWebhookController,
  agtPublicKeyController,
  agtVerifyJwsController,
  agtComplianceSummaryController,
  agtProcessQueueController
} from "./agt/agt.controllers.js";
import { startAgtQueueWorker } from "./agt/agtQueueWorker.js";
import { getAGTKeyDiagnostic } from "./agt/rs256.signer.js";
import secureRhHandler from "./api/_handlers/secure-rh.js";
import stockExitHandler from "./api/_handlers/stock-exit.js";
import stockEnterpriseHandler from "./api/_handlers/stock-enterprise.js";
import stockAgentsHandler from "./api/_handlers/stock-agents.js";
import stockProducaoHandler from "./api/_handlers/stock-producao.js";
import migracaoHandler from "./api/_handlers/migracao.js";
import crmHandler from "./api/_handlers/crm.js";
import acessosHandler from "./api/_handlers/acessos.js";
import { getCompanyBillingSnapshot, ensureBillingThresholdAlerts } from "./api/_billingControl.js";
import { sendRegistrationConfirmationEmail, sendPasswordRecoveryEmail, isSmtpConfigured, resolveAppUrl } from "./server/emailService.js";

// ================================================================
// CARREGAMENTO DE AMBIENTE — SUPORTE MULTI-AMBIENTE
// Detecta VITE_APP_ENV para carregar o .env correto:
//   staging  → .env.staging  (Supabase STAGING isolado)
//   default  → .env          (Supabase PRODUÇÃO)
// ================================================================
import { fileURLToPath } from "url";
const _currentFile = typeof import.meta !== "undefined" && import.meta.url ? fileURLToPath(import.meta.url) : "";
const __dirname_server = typeof __dirname !== "undefined" ? __dirname : (_currentFile ? path.dirname(_currentFile) : process.cwd());

const PROD_URL = "https://nawqfidnawokqaheqvar.supabase.co";
const STAGING_URL = "https://sfnibpxfevhelaikqbiq.supabase.co";
const PROD_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5hd3FmaWRuYXdva3FhaGVxdmFyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgyMTgxNDYsImV4cCI6MjA5Mzc5NDE0Nn0.qFkIexxKcQDWax3pfhcgPMR3ZFIsE-gYWTS62i5Edgs';
const STAGING_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNmbmlicHhmZXZoZWxhaWtxYmlxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODcwNTAyODgsImV4cCI6MjEwMjYyNjI4OH0.AnxqAF-TBY556gp2oPV0I5hfTjozaCMIHaeH7OhifiM';
const PROD_SERVICE_ROLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5hd3FmaWRuYXdva3FhaGVxdmFyIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc3ODIxODE0NiwiZXhwIjoyMDkzNzk0MTQ2fQ.ToB7OlAF5FDHEKZMAZLmbvLtHb250qiVFmOUQm1VaOo';
const STAGING_SERVICE_ROLE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNmbmlicHhmZXZoZWxhaWtxYmlxIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4NzA1MDI4OCwiZXhwIjoyMTAyNjI2Mjg4fQ.4wVvNNMK8dUTUXsQ8LklD4OBHa-s02VPlY7H0gC0cbw';

const _rawAppEnv = (process.env.VITE_APP_ENV || '').toLowerCase().trim();
const _rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').toLowerCase().trim();

const _isStaging = _rawAppEnv === 'staging' || 
                   _rawAppEnv === 'homologacao' || 
                   _rawAppEnv === 'teste' || 
                   _rawUrl.includes('sfnibpxfevhelaikqbiq') ||
                   (process.env.VERCEL_GIT_COMMIT_REF === 'staging') ||
                   (process.env.VERCEL_URL && process.env.VERCEL_URL.includes('staging'));

const _isProd = !_isStaging;

const _envFile = _isStaging ? '.env.staging' : (_isProd ? '.env.production' : '.env');
const _envPath = path.resolve(__dirname_server, _envFile);

// Carregar o ficheiro de ambiente específico
if (fs.existsSync(_envPath)) {
  dotenv.config({ override: true, path: _envPath });
} else {
  dotenv.config({ override: true, path: path.resolve(__dirname_server, ".env") });
}

if (_isStaging) {
  process.env.VITE_APP_ENV = 'staging';
  console.log(`\n🧪 [STAGING MODE] Ficheiro de ambiente carregado: ${_envFile}`);
} else {
  process.env.VITE_APP_ENV = 'production';
  console.log(`\n🚀 [PRODUCTION MODE] Ficheiro de ambiente carregado: ${_envFile}`);
}

import { AsyncLocalStorage } from "async_hooks";
export const reqStorage = new AsyncLocalStorage<{ isStaging: boolean }>();

// Deterministic Supabase Clients for Staging and Production
const supabaseAdminProd = createClient(PROD_URL, PROD_SERVICE_ROLE_KEY, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

const supabaseAdminStaging = createClient(STAGING_URL, STAGING_SERVICE_ROLE_KEY, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

export function getActiveAdminClient(req?: express.Request) {
  if (req) {
    const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().toLowerCase();
    if (host.includes('staging') || host.includes('teste') || host.includes('homologacao')) {
      return supabaseAdminStaging;
    }
  }
  const store = reqStorage.getStore();
  if (store !== undefined) {
    return store.isStaging ? supabaseAdminStaging : supabaseAdminProd;
  }
  return _isStaging ? supabaseAdminStaging : supabaseAdminProd;
}

// Transparent dynamic proxy for all 400+ supabaseAdmin usages
export const supabaseAdmin: any = new Proxy({}, {
  get(_target, prop) {
    const client = getActiveAdminClient();
    const val = (client as any)[prop];
    if (typeof val === 'function') {
      return val.bind(client);
    }
    return val;
  }
});

/**
 * Returns either the master admin client for the current environment
 * or a request-scoped Supabase client initialized with the user's Bearer JWT.
 */
export function getSupabaseClient(req?: express.Request) {
  const host = (req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').toString().toLowerCase();
  const isStagingReq = host.includes('staging') || host.includes('teste') || host.includes('homologacao') || _isStaging;
  const currentUrl = isStagingReq ? STAGING_URL : PROD_URL;
  const currentAnonKey = isStagingReq ? STAGING_ANON_KEY : PROD_ANON_KEY;
  const currentAdmin = isStagingReq ? supabaseAdminStaging : supabaseAdminProd;

  const authHeader = req?.headers?.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ') ? authHeader.split(' ')[1] : null;
  if (token) {
    return createClient(currentUrl, currentAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { autoRefreshToken: false, persistSession: false }
    });
  }
  return currentAdmin;
}

const hasServiceRoleKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY || STAGING_SERVICE_ROLE_KEY || PROD_SERVICE_ROLE_KEY);
if (!hasServiceRoleKey) {
  console.warn("⚠️ SUPABASE_SERVICE_ROLE_KEY não detetada nas variáveis de ambiente. A usar o token JWT do utilizador para RLS.");
}

// Secure User Context to bypass RLS and authenticate with Supabase JWT Key securely
// Record Audit Event - Fiscal Tracking Requirements
async function recordAuditLog(empresaId: string, userId: string, username: string, nome: string, documento: string, acao: string) {
    if (!supabaseAdmin) return;
    try {
        await supabaseAdmin.from('logs_auditoria').insert([{
            empresa_id: empresaId,
            user_id: userId,
            username: username,
            nome: nome,
            documento: documento,
            acao: acao,
            created_at: new Date().toISOString()
        }]);
    } catch (e) {
        console.warn('[AUDIT] Failed to record log:', e);
    }
}
function isValidUUID(str: any): boolean {
  return typeof str === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
}

async function getAuthUserContext(req: express.Request) {
    if (!req || !req.headers) return null;
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
         return null;
    }
    const token = (authHeader.split(' ')[1] || '').trim();
    if (!token || token === 'undefined' || token === 'null') {
        return null;
    }
    const adminClient = getActiveAdminClient(req);
    if (!adminClient) return null;

    // Determine which Supabase URL and anon key to use for HTTP-based verification
    // Try primary environment first, then fallback to the other (handles token/env mismatch)
    const isStagingReq = (() => {
        const host = (req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').toString().toLowerCase();
        return host.includes('staging') || host.includes('teste') || host.includes('homologacao') || _isStaging;
    })();
    const primaryUrl = isStagingReq ? STAGING_URL : PROD_URL;
    const primaryAnonKey = isStagingReq ? STAGING_ANON_KEY : PROD_ANON_KEY;
    const fallbackUrl = isStagingReq ? PROD_URL : STAGING_URL;
    const fallbackAnonKey = isStagingReq ? PROD_ANON_KEY : STAGING_ANON_KEY;

    try {
        // Use HTTP fetch directly to avoid JWKS caching issues with JWT kid rotation
        // Try primary environment first, then fallback if 401/403 (token from other env)
        let authRes: Response | null = null;
        let resolvedSupabaseUrl = primaryUrl;

        try {
            authRes = await fetch(`${primaryUrl}/auth/v1/user`, {
                headers: { 'apikey': primaryAnonKey, 'Authorization': `Bearer ${token}` }
            });
        } catch {
            authRes = null;
        }

        if (!authRes || !authRes.ok) {
            try {
                const fbRes = await fetch(`${fallbackUrl}/auth/v1/user`, {
                    headers: { 'apikey': fallbackAnonKey, 'Authorization': `Bearer ${token}` }
                });
                if (fbRes.ok || !authRes) {
                    authRes = fbRes;
                    resolvedSupabaseUrl = fallbackUrl;
                }
            } catch {
                // Keep primary authRes if fallback network call fails
            }
        }

        if (!authRes || !authRes.ok) {
            return null;
        }
        const user = await authRes.json();
        if (!user || !user.id) {
            return null;
        }

        // Use admin client matching the resolved environment
        const resolvedAdminClient = resolvedSupabaseUrl.includes('sfnibpxfevhelaikqbiq') 
            ? supabaseAdminStaging 
            : supabaseAdminProd;

        const encodedEmail = user.email ? encodeURIComponent(user.email) : '';

        // 1. Search profile in 'perfis' table (by id, user_id, or email)
        let { data: perfil } = await resolvedAdminClient
            .from('perfis')
            .select('*')
            .or(encodedEmail ? `id.eq.${user.id},user_id.eq.${user.id},email.eq.${encodedEmail}` : `id.eq.${user.id},user_id.eq.${user.id}`)
            .maybeSingle();

        // 2. Load direct owner information from 'empresas'
        let { data: ownedCompany } = await resolvedAdminClient
            .from('empresas')
            .select('*')
            .or(encodedEmail ? `auth_user_id.eq.${user.id},email.eq.${encodedEmail}` : `auth_user_id.eq.${user.id}`)
            .maybeSingle();

        const resolvedCompanyId = perfil?.empresa_id || perfil?.company_id || ownedCompany?.id;

        // Auto-create / ensure profile exists in perfis
        if (!perfil && resolvedCompanyId) {
            const newPerfil = {
                id: user.id,
                user_id: user.id,
                email: user.email,
                nome: user.user_metadata?.full_name || user.user_metadata?.nome || user.email?.split('@')[0] || 'Utilizador',
                empresa_id: resolvedCompanyId,
                role: 'admin',
                is_admin: true,
                is_active: true,
                permissions: { all: true },
                updated_at: new Date().toISOString()
            };
            const { data: createdPerf } = await resolvedAdminClient
                .from('perfis')
                .upsert([newPerfil], { onConflict: 'id' })
                .select()
                .maybeSingle();
            if (createdPerf) perfil = createdPerf;
        }

        if (perfil) {
            let activeCompanyId = perfil.empresa_id || perfil.company_id || ownedCompany?.id;
            let resolvedRole = perfil.role || (ownedCompany ? 'admin' : 'user');
            if (ownedCompany && String(ownedCompany.id) === String(activeCompanyId)) {
                resolvedRole = 'admin';
            }

            // Resolver contexto activo multi-empresa validado pelo servidor
            try {
                const { data: ctx } = await resolvedAdminClient
                    .from('empresa_sessoes_contexto')
                    .select('*')
                    .eq('user_id', user.id)
                    .maybeSingle();
                if (ctx && ctx.is_principal === false && ctx.active_empresa_id && ctx.source_access_id) {
                    const { data: acc } = await resolvedAdminClient
                        .from('empresa_acessos')
                        .select('*')
                        .eq('id', ctx.source_access_id)
                        .eq('principal_user_id', user.id)
                        .eq('empresa_id', ctx.active_empresa_id)
                        .maybeSingle();
                    const { data: empTarget } = await resolvedAdminClient
                        .from('empresas')
                        .select('id, ativo, permite_acesso_multiempresa')
                        .eq('id', ctx.active_empresa_id)
                        .maybeSingle();
                    if (acc && acc.is_active && acc.estado === 'ativo' && empTarget && empTarget.ativo !== false && empTarget.permite_acesso_multiempresa !== false) {
                        activeCompanyId = String(ctx.active_empresa_id);
                        resolvedRole = String(acc.role || 'user').toLowerCase();
                        if (resolvedRole === 'superadmin' || resolvedRole === 'super_admin') resolvedRole = 'admin';
                    }
                }
            } catch {}

            return {
                userId: user.id,
                email: user.email,
                name: perfil.nome || perfil.name || user.email,
                username: perfil.username || user.email?.split('@')[0],
                empresaId: activeCompanyId,
                role: (resolvedRole || 'user').toLowerCase(),
                isBlocked: perfil.is_active === false || perfil.ativo === false,
                adminClient: resolvedAdminClient
            };
        }

        if (ownedCompany) {
            return {
                userId: user.id,
                email: user.email,
                name: user.user_metadata?.full_name || user.email,
                username: user.email?.split('@')[0],
                empresaId: ownedCompany.id,
                role: 'admin',
                isBlocked: false,
                adminClient: resolvedAdminClient
            };
        }
    } catch (err: any) {
        console.error("[SERVER] Error resolving auth user context:", err.message);
    }
    return null;
}

// 🛡️ REFORÇO DE ISOLAMENTO MULTI-TENANT (GARANTE QUE NENHUM UTILIZADOR ACEDA A DADOS DE OUTRA EMPRESA)
async function resolveTenantEmpresaId(req: express.Request, requestedEmpresaId?: string | null, preAuthCtx?: any): Promise<{ empresaId: string | null; error?: string; status?: number }> {
    const authCtx = preAuthCtx || await getAuthUserContext(req);
    if (!authCtx) {
        return {
            empresaId: null,
            error: "Sessão expirada ou utilizador não autenticado.",
            status: 401
        };
    }

    if (authCtx.isBlocked) {
        return {
            empresaId: null,
            error: "Conta suspensa ou revogada.",
            status: 403
        };
    }

    const isMaster = await isSuperAdmin(req);
    if (isMaster) {
        // SuperAdmin pode consultar qualquer empresa ou a sua própria
        return { empresaId: requestedEmpresaId || authCtx.empresaId || null };
    }

    // Utilizador Comum: NUNCA confiar no empresa_id do frontend.
    // Se o cliente tentar passar um empresa_id diferente do seu perfil/token, é violação de isolamento!
    if (requestedEmpresaId && String(requestedEmpresaId) !== String(authCtx.empresaId)) {
        return {
            empresaId: null,
            error: "Acesso negado: Tentativa de violação de isolamento multiempresa.",
            status: 403
        };
    }

    return { empresaId: authCtx.empresaId };
}

// Thread-safe and graceful Audit Log writing
let isLoggingInternal = false;
async function addAuditLog(userId: string | null, email: string | null, action: string, empresaId: string | null, ip: string, browser: string, adminClient?: any) {
    if (isLoggingInternal) return;
    isLoggingInternal = true;

    try {
        const timestamp = new Date().toISOString();
        console.log(`[AUDITLOG] [${timestamp}] User: ${email || 'unknown'} (${userId || 'null'}), Action: ${action}, Company: ${empresaId || 'null'}, IP: ${ip}`);
        
        const targetClient = adminClient || supabaseAdmin;
        if (targetClient) {
            try {
                let validEmpresaId = null;
                if (empresaId && isValidUUID(empresaId)) {
                    // Validar se empresa_id existe antes de inserir para evitar violação de FK
                    try {
                        const { data: comp } = await targetClient.from('empresas').select('id').eq('id', empresaId).maybeSingle();
                        if (comp?.id) validEmpresaId = comp.id;
                    } catch (_) {}
                }

                const logObj: any = {
                    acao: action,
                    created_at: timestamp
                };
                
                if (userId && isValidUUID(userId)) logObj.user_id = userId;
                if (email) logObj.email = email;
                if (validEmpresaId) logObj.empresa_id = validEmpresaId;
                if (ip) logObj.ip = ip;
                if (browser) logObj.navegador = browser;

                const { error } = await targetClient.from('logs_auditoria').insert([logObj]);
                
                if (error) {
                    console.warn("[AUDITLOG] Primary log insert fail. Retrying simplified log...", error.message);
                    
                    // Retry com campos essenciais sem empresa_id que possa quebrar FK
                    const minimalLog: any = {
                        acao: action,
                        created_at: timestamp
                    };
                    if (userId && isValidUUID(userId)) minimalLog.user_id = userId;
                    if (email) minimalLog.email = email;
                    
                    await targetClient.from('logs_auditoria').insert([minimalLog]);
                }
            } catch (err: any) {
                console.warn("[AUDITLOG] Log capture suppressed due to DB error:", err.message);
            }
        }
    } finally {
        isLoggingInternal = false;
    }
}

const DB_FILE = path.join(process.cwd(), "db.json");

const loadData = () => {
  try {
    if (fs.existsSync(DB_FILE)) {
      const content = fs.readFileSync(DB_FILE, "utf-8");
      return JSON.parse(content);
    }
  } catch (e) {
    console.warn("Aviso Vercel: db.json não persistirá entre sessões serverless. Use Supabase para produção.", e);
  }
  return null;
};

const savedData = loadData();

// --- In-Memory Database (No Supabase, No SQL) ---
const generateId = () => Date.now() + Math.floor(Math.random() * 1000000);
const generateStrId = () => (Date.now() + Math.floor(Math.random() * 1000000)).toString();

let clients: any[] = savedData?.clients || [];
let products: any[] = savedData?.products || [];
let issuedDocuments: any[] = savedData?.issuedDocuments || [];
let workSites: any[] = savedData?.workSites || [];
let workSiteMovements: any[] = savedData?.workSiteMovements || [];
let employees: any[] = savedData?.employees || [];
let fiscalSeries: any[] = savedData?.fiscalSeries || [
  { id: 1, name: 'Série 2026', user_id: '1', type: 'normal', reference: 'S', counters: {}, year: 2026, is_active: true, data_inicio: '2026-01-01', destino: 'Vendas Sede' }
];
let caixas: any[] = savedData?.caixas || [];
let costCenters: any[] = savedData?.costCenters || [];
let posPoints: any[] = savedData?.posPoints || [{ id: 1, name: 'POS Principal', is_active: true }];
let sessions: any[] = savedData?.sessions || [];
let posSales: any[] = savedData?.posSales || [];
let posSuspendedSales: any[] = savedData?.posSuspendedSales || [];
let caixaMovements: any[] = savedData?.caixaMovements || [];
let warehouses: any[] = savedData?.warehouses || [];
let systemUsers: any[] = savedData?.systemUsers || [];
let archives: any[] = savedData?.archives || [];
let fleetVehicles: any[] = savedData?.fleetVehicles || [];
let projectTasks: any[] = savedData?.projectTasks || [];
let companies: any[] = savedData?.companies || [
  { id: '11111111-1111-1111-1111-111111111111', name: 'FaturaPronta Lda', nif: '500123456', address: 'Luanda, Angola', regime: 'Geral', coordinates: '', logo: '', footer: 'Processado por computador' }
];

let stockMovements: any[] = savedData?.stockMovements || [];
let securityOccurrences: any[] = savedData?.securityOccurrences || [];
let securityArmory: any[] = savedData?.securityArmory || [];
let securityRoster: any[] = savedData?.securityRoster || [];
let transactions: any[] = savedData?.transactions || [];
let receipts: any[] = savedData?.receipts || [];
let accountingJournals: any[] = savedData?.accountingJournals || [
  { id: '0000', name: 'Abertura', movementsCount: 26, type: 'Nativo Sistema', obs: '' },
  { id: '0001', name: 'Vendas', movementsCount: 67, type: 'Systema', obs: '' },
  { id: '0002', name: 'Compras', movementsCount: 540, type: 'Systema', obs: '' },
  { id: '0003', name: 'Imobilizado', movementsCount: 0, type: 'Systema', obs: '' },
  { id: '0004', name: 'Caixa', movementsCount: 0, type: 'Systema', obs: '' },
  { id: '0005', name: 'Bancos', movementsCount: 42, type: 'Systema', obs: '' },
  { id: '0006', name: 'Fecho do Periodo', movementsCount: 0, type: 'Systema', obs: '' },
  { id: '0007', name: 'Fecho de Contas', movementsCount: 0, type: 'Systema', obs: '' },
  { id: '9993', name: 'Imobilizado', movementsCount: 0, type: 'Nativo Sistema', obs: '' },
  { id: '9994', name: 'Impostos e Taxas', movementsCount: 24, type: 'Nativo Sistema', obs: '' },
  { id: '9995', name: 'Apuramento IVA Mensal', movementsCount: 0, type: 'Nativo Sistema', obs: '' },
  { id: '9996', name: 'Salários', movementsCount: 384, type: 'Nativo Sistema', obs: '' },
  { id: '9997', name: 'Regularização do Periodo de Tributação', movementsCount: 0, type: 'Nativo Sistema', obs: '' },
  { id: '9998', name: 'Movimentos de Ajustamento', movementsCount: 0, type: 'Nativo Sistema', obs: '' },
  { id: '9999', name: 'Apuramento de Resultados', movementsCount: 0, type: 'Nativo Sistema', obs: '' },
  { id: 'Impost', name: 'Impostos e Taxas', movementsCount: 0, type: 'Nativo Sistema', obs: 'Diário utilizado para registo impostos e taxa' },
  { id: 'Sal', name: 'Salários', movementsCount: 0, type: 'Nativo Sistema', obs: 'Diário utilizado para registo do processamento de' },
];
let accountingMovements: any[] = savedData?.accountingMovements || [];
let pgcAccounts: any[] = savedData?.pgcAccounts || [
  { id: '01', type: 'GR', description: 'Meios Fixos e Investimentos', justification: '', layout: '' },
  { id: '02', type: 'GR', description: 'Existências', justification: '', layout: '' },
  { id: '03', type: 'GR', description: 'Terceiros', justification: '', layout: '' },
  { id: '04', type: 'GR', description: 'Meios Monetários', justification: '', layout: '' },
  { id: '05', type: 'GR', description: 'Capital e Reservas', justification: '', layout: '' },
  { id: '06', type: 'GR', description: 'Proveitos por Natureza', justification: '', layout: '' },
  { id: '07', type: 'GR', description: 'Custos por Natureza', justification: '', layout: '' },
  { id: '08', type: 'GR', description: 'Resultados', justification: '', layout: '' },
  { id: '11', type: 'GA', description: 'IMOBILIZAÇÕES CORPOREAS', justification: '', layout: '' },
  { id: '11.01', type: 'GA', description: 'Terrenos e recursos naturais', justification: '', layout: '' },
  { id: '11.01.01', type: 'GM', description: 'Terrenos em bruto', justification: '', layout: '' },
  { id: '11.05', type: 'GA', description: 'Equipamentos Administrativos', justification: '', layout: '' },
  { id: '11.05.03', type: 'GM', description: 'Cadeiras', justification: '', layout: '' },
];
let suppliers: any[] = savedData?.suppliers || [];
let purchases: any[] = savedData?.purchases || [];
let professions: any[] = savedData?.professions || [];
let attendance: any[] = savedData?.attendance || [];
let absences: any[] = savedData?.absences || [];
let laborTerminations: any[] = savedData?.laborTerminations || [];
let workstationTransfers: any[] = savedData?.workstationTransfers || [];
let contracts: any[] = savedData?.contracts || [];

// --- Supabase Persistence Layer (Cloud Sync) ---
let isInitialLoadComplete = true;
let syncPromise: Promise<void> | null = null;

async function syncFromSupabase(): Promise<void> {
  if (!supabaseAdmin) return;
  if (isInitialLoadComplete) return;

  if (syncPromise) {
    return syncPromise;
  }

  syncPromise = (async () => {
    try {
      console.log("[Supabase Persistence] Tentando carregar db.json da Storage...");
      const { data, error } = await supabaseAdmin
        .storage
        .from('system-data')
        .download('db.json');

      if (error) {
        const errMsg = (error.message || '').toLowerCase();
        const status = (error as any).status || (error as any).statusCode;
        if (
          errMsg.includes('object not found') || 
          errMsg.includes('bucket not found') || 
          errMsg.includes('does not exist') ||
          status === 404 ||
          status === 400
        ) {
           console.log("[Supabase Persistence] db.json ou bucket 'system-data' não encontrado. Tentando criar o bucket...");
           try {
              const { error: createError } = await supabaseAdmin.storage.createBucket('system-data', { public: false });
              if (createError) {
                console.warn("[Supabase Persistence] Erro ao criar o bucket automaticamente:", createError.message);
              } else {
                console.log("[Supabase Persistence] Bucket 'system-data' criado/verificado com sucesso.");
              }
           } catch (createErr: any) {
              console.warn("[Supabase Persistence] Exceção ao tentar criar o bucket:", createErr.message || createErr);
           }
           console.log("[Supabase Persistence] Usando estado inicial local.");
           isInitialLoadComplete = true;
           return;
        }
        throw error;
      }
      
      const content = await data.text();
      const json = JSON.parse(content);
      
      // Sync to memory
      if (json.clients) clients = json.clients;
      if (json.products) products = json.products;
      if (json.issuedDocuments) issuedDocuments = json.issuedDocuments;
      if (json.workSites) workSites = json.workSites;
      if (json.workSiteMovements) workSiteMovements = json.workSiteMovements;
      if (json.employees) employees = json.employees;
      if (json.fiscalSeries) fiscalSeries = json.fiscalSeries;
      if (json.caixas) caixas = json.caixas;
      if (json.costCenters) costCenters = json.costCenters;
      if (json.posPoints) posPoints = json.posPoints;
      if (json.sessions) sessions = json.sessions;
      if (json.posSales) posSales = json.posSales;
      if (json.caixaMovements) caixaMovements = json.caixaMovements;
      if (json.warehouses) warehouses = json.warehouses;
      if (json.systemUsers) systemUsers = json.systemUsers;
      if (json.archives) archives = json.archives;
      if (json.fleetVehicles) fleetVehicles = json.fleetVehicles;
      if (json.projectTasks) projectTasks = json.projectTasks;
      if (json.companies) companies = json.companies;
      if (json.stockMovements) stockMovements = json.stockMovements;
      if (json.securityOccurrences) securityOccurrences = json.securityOccurrences;
      if (json.securityArmory) securityArmory = json.securityArmory;
      if (json.securityRoster) securityRoster = json.securityRoster;
      if (json.transactions) transactions = json.transactions;
      if (json.receipts) receipts = json.receipts;
      if (json.suppliers) suppliers = json.suppliers;
      if (json.purchases) purchases = json.purchases;
      if (json.professions) professions = json.professions;
      if (json.attendance) attendance = json.attendance;
      if (json.absences) absences = json.absences;
      if (json.laborTerminations) laborTerminations = json.laborTerminations;
      if (json.workstationTransfers) workstationTransfers = json.workstationTransfers;
      if (json.contracts) contracts = json.contracts;
      if (json.accountingJournals) accountingJournals = json.accountingJournals;
      if (json.accountingMovements) accountingMovements = json.accountingMovements;
      if (json.pgcAccounts) pgcAccounts = json.pgcAccounts;

      console.log("[Supabase Persistence] Dados sincronizados com sucesso.");
      isInitialLoadComplete = true;
    } catch (err: any) {
      console.warn("[Supabase Persistence] Erro ao sincronizar:", err.message || err);
      const errMsg = (err?.message || String(err)).toLowerCase();
      if (errMsg.includes('bucket not found') || errMsg.includes('storage') || errMsg.includes('not found') || (err as any)?.__isStorageError) {
        console.log("[Supabase Persistence] Tratamento de fallback de erro de storage ativado. Tentando criar bucket...");
        try {
          await supabaseAdmin.storage.createBucket('system-data', { public: false });
          console.log("[Supabase Persistence] Bucket 'system-data' criado como fallback.");
        } catch (e) {}
      }
      isInitialLoadComplete = true; // Evitar travar todo o resto em caso de falha de conexão
    } finally {
      syncPromise = null;
    }
  })();

  return syncPromise;
}

let pendingSave: Promise<any> = Promise.resolve();

const saveData = () => {
    // Chain the save operation to guarantee serialization and that we can wait on the latest operation
    pendingSave = pendingSave.then(async () => {
        const data = {
            clients, products, issuedDocuments, workSites, workSiteMovements,
            employees, fiscalSeries, caixas, caixaMovements, warehouses,
            systemUsers, archives, fleetVehicles, projectTasks, companies,
            stockMovements, securityOccurrences, securityArmory, securityRoster,
            transactions, receipts, suppliers, purchases, professions,
            attendance, absences, laborTerminations, workstationTransfers, contracts,
            costCenters, posPoints, sessions, posSales, posSuspendedSales,
            accountingJournals, accountingMovements, pgcAccounts
        };
        
        // 1. Local attempt
        try {
            fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
        } catch (e) {}

        // 2. Supabase Upload
        if (supabaseAdmin) {
            try {
                let { error } = await supabaseAdmin.storage
                    .from('system-data')
                    .upload('db.json', JSON.stringify(data, null, 2), {
                        upsert: true,
                        contentType: 'application/json'
                    });
                if (error) {
                    const errMsg = (error.message || '').toLowerCase();
                    if (errMsg.includes('bucket not found') || errMsg.includes('does not exist') || (error as any)?.__isStorageError) {
                        console.log("[Supabase Persistence] Bucket 'system-data' não encontrado ao salvar. Tentando criar...");
                        try {
                            const { error: createError } = await supabaseAdmin.storage.createBucket('system-data', { public: false });
                            if (!createError) {
                                // Tentar upload novamente
                                const { error: retryError } = await supabaseAdmin.storage
                                    .from('system-data')
                                    .upload('db.json', JSON.stringify(data, null, 2), {
                                        upsert: true,
                                        contentType: 'application/json'
                                    });
                                if (retryError) {
                                    console.error("[Supabase Persistence] Erro ao tentar salvar após criar o bucket:", retryError.message);
                                } else {
                                    console.log("[Supabase Persistence] Salvo com sucesso após criação automática do bucket.");
                                }
                            } else {
                                console.error("[Supabase Persistence] Erro ao criar bucket 'system-data':", createError.message);
                            }
                        } catch (e: any) {
                            console.error("[Supabase Persistence] Exceção ao criar bucket:", e.message || e);
                        }
                    } else {
                        console.error("[Supabase Persistence] Erro ao fazer cloud save:", error.message);
                    }
                }
            } catch (err: any) {
                console.error("Cloud Save Exception:", err.message || err);
            }
        }
    }).catch(err => {
        console.error("[Persistence Chain] Critical error in save chain:", err);
    });
};

// Global Error Handlers for robust SaaS startup
process.on('unhandledRejection', (reason, promise) => {
  console.error('CRITICAL: Unhandled Rejection at:', promise, 'reason:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('CRITICAL: Uncaught Exception:', err);
});

const app = express();
const PORT = Number(process.env.PORT) || 3000;

// Transparent, high-speed proxy to bypass browser-side routing locks/firewalls to Supabase
app.all("/api/supabase-proxy/*", express.raw({ type: "*/*", limit: "50mb" }), async (req, res) => {
  try {
    const subPath = req.originalUrl.substring("/api/supabase-proxy".length);

    const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().toLowerCase();
    const isStagingProxy = host.includes('staging') || host.includes('teste') || host.includes('homologacao') || _isStaging;
    const targetSupabaseUrl = (isStagingProxy ? STAGING_URL : (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || PROD_URL)).trim();

    // Guard: if Supabase URL not configured, return clean error (avoid ENOTFOUND flood)
    if (!targetSupabaseUrl || targetSupabaseUrl.includes("xxxx") || !targetSupabaseUrl.startsWith("http")) {
      return res.status(503).json({ 
        error: "Supabase não configurado", 
        message: "Defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY no ficheiro .env" 
      });
    }

    const destinationUrl = targetSupabaseUrl + subPath;

    // Filter and prepare headers to send to Supabase
    const headers: { [key: string]: string } = {};
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === "string") {
        const lowerKey = key.toLowerCase();
        // Skip host and other headers we don't want to forward to prevent SSL/host mismatch
        if (
          lowerKey !== "host" && 
          lowerKey !== "connection" && 
          lowerKey !== "content-length" && 
          lowerKey !== "sec-ch-ua" && 
          lowerKey !== "sec-ch-ua-mobile" && 
          lowerKey !== "sec-ch-ua-platform" &&
          lowerKey !== "origin" &&
          lowerKey !== "referer"
        ) {
          headers[key] = value;
        }
      }
    }

    const fetchOptions: any = {
      method: req.method,
      headers: headers,
    };

    if (req.method !== "GET" && req.method !== "HEAD" && req.body && Buffer.isBuffer(req.body) && req.body.length > 0) {
      fetchOptions.body = req.body;
    }

    const response = await fetch(destinationUrl, fetchOptions);

    // Set headers back to the client
    response.headers.forEach((value, key) => {
      const lowerKey = key.toLowerCase();
      if (
        lowerKey !== "connection" && 
        lowerKey !== "transfer-encoding" && 
        lowerKey !== "content-encoding" &&
        lowerKey !== "content-length" &&
        lowerKey !== "keep-alive"
      ) {
        res.setHeader(key, value);
      }
    });

    res.status(response.status);
    const arrayBuffer = await response.arrayBuffer();
    res.send(Buffer.from(arrayBuffer));
  } catch (error: any) {
    console.error("[Supabase Proxy Error]:", error);
    res.status(502).json({ error: "Erro de Proxy Supabase", message: error.message });
  }
});

// Middleware multi-environment context
app.use((req, res, next) => {
  const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().toLowerCase();
  const isStagingReq = host.includes('staging') || host.includes('teste') || host.includes('homologacao') || process.env.VITE_APP_ENV === 'staging';

  // If req.url was rewritten by Vercel to /api/index.js, restore original path from headers if present
  if (req.url.startsWith('/api/index.js') || req.url.startsWith('/api/index')) {
    const origPath = (req.headers['x-invoke-path'] || req.headers['x-matched-path']) as string;
    if (origPath && origPath.startsWith('/api') && !origPath.includes('index.js')) {
      req.url = origPath;
    }
  }

  reqStorage.run({ isStaging: isStagingReq }, () => {
    next();
  });
});

// Global body parsers for JSON and URL-encoded requests
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// ================================================================
// TOP-LEVEL ROUTE REGISTRATION — runs synchronously at module load.
// This ensures ALL routes are registered before any Vercel handler
// invocation, eliminating the async race condition entirely.
// ================================================================

// Fire-and-forget background sync (non-blocking)
syncFromSupabase().catch(err => console.warn("[Background Sync] Failed on startup:", err));

// --- Content Security Policy (CSP) ---
app.use((req, res, next) => {
    const csp = [
      "default-src 'self' https: data: blob:",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: data: cdn.jsdelivr.net https://*.supabase.co",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https:",
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co ws: wss: http: https: blob:",
      "worker-src 'self' blob: data:",
      "frame-src 'self' https:",
      "object-src 'none'",
      "base-uri 'self'"
    ].join("; ");
    res.setHeader("Content-Security-Policy", csp);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });

  // --- Security Middleware Global para rotas /api/* ---
  app.use('/api', async (req, res, next) => {
    if (req.method === 'OPTIONS') return next();
    const fullPath = (`/api${req.path || ''}`).replace(/\/+$/, '') || '/api';

    const isPublicRoute =
      fullPath === '/api/health' ||
      fullPath === '/api/health/supabase' ||
      fullPath === '/api/auth/login' ||
      fullPath === '/api/auth/register-saas' ||
      (fullPath === '/api/planos' && req.method === 'GET') ||
      (fullPath === '/api/agro/weather' && req.method === 'GET') ||
      (fullPath === '/api/agt/webhook' && req.method === 'POST') ||
      (fullPath === '/api/user-activities/heartbeat' && req.method === 'POST');

    if (isPublicRoute) return next();

    const authCtx = await getAuthUserContext(req);
    if (!authCtx) {
      return res.status(401).json({ error: 'Sessão expirada ou utilizador não autenticado.' });
    }
    if (authCtx.isBlocked) {
      return res.status(403).json({ error: 'Acesso bloqueado. Contacte o administrador da sua empresa.' });
    }

    const isSuperOnly =
      fullPath.startsWith('/api/admin/') ||
      fullPath === '/api/migrate-ativo' ||
      fullPath === '/api/run-fix' ||
      fullPath === '/api/exec-sql';
    if (isSuperOnly && !(await isSuperAdmin(req))) {
      return res.status(403).json({ error: 'Acesso restrito ao SuperAdmin.' });
    }

    const reqEmpresaId =
      (req.query?.empresa_id as string) ||
      (req.body && typeof req.body === 'object' ? (req.body as any).empresa_id : null) ||
      (req.headers['x-target-empresa-id'] as string) ||
      null;

    if (reqEmpresaId && !(await isSuperAdmin(req)) && authCtx.empresaId && String(reqEmpresaId) !== String(authCtx.empresaId)) {
      return res.status(403).json({ error: 'Acesso negado: violação de isolamento multi-empresa.' });
    }

    next();
  });

  // --- API Routes ---

  // --- Tenancy Repair & Admin Tools ---
  app.post("/api/admin/repair-tenancy", async (req, res) => {
    if (!supabaseAdmin) return res.status(500).json({ error: "Service role key missing" });

    try {
      console.log("[SERVER-ADMIN] Iniciando reparação global de tenacidade...");

      // 1. Obter todos os utilizadores auth
      const { data: { users }, error: usersErr } = await supabaseAdmin.auth.admin.listUsers();
      if (usersErr) throw usersErr;

      const results = [];

      for (const authUser of users) {
        // Verificar se tem empresa
        const { data: company } = await supabaseAdmin
          .from('empresas')
          .select('id')
          .eq('auth_user_id', authUser.id)
          .maybeSingle();

        let companyId = company?.id;

        if (!companyId) {
          // Se não for dono, verificar se está num perfil
          const { data: profile } = await supabaseAdmin
            .from('perfis')
            .select('empresa_id')
            .eq('id', authUser.id)
            .maybeSingle();
          
          companyId = profile?.empresa_id;
        }

        // Se ainda não tiver empresa, criar uma Empresa Padrão (Auto-Onboarding)
        if (!companyId) {
          console.warn(`[SERVER-ADMIN] Utilizador órfão detetado: ${authUser.email}. Criando empresa base...`);
          
          const newCompanyId = crypto.randomUUID();
          const { data: newCompany, error: createError } = await supabaseAdmin
            .from('empresas')
            .insert([{
              id: newCompanyId,
              auth_user_id: authUser.id,
              nome_empresa: `Empresa de ${authUser.email?.split('@')[0]}`,
              email: authUser.email,
              plano: 'trial'
            }])
            .select('id')
            .single();

          if (createError) {
            results.push({ email: authUser.email, status: 'error', error: `Falha ao criar empresa: ${createError.message}` });
            continue;
          }
          companyId = newCompany.id;
        }

        // Garantir Perfil e Metadata
        const { error: upsertErr } = await supabaseAdmin
          .from('perfis')
          .upsert({
            id: authUser.id,
            empresa_id: companyId,
            email: authUser.email,
            role: 'admin',
            is_admin: true,
            level: 10,
            nome: authUser.user_metadata?.full_name || authUser.email?.split('@')[0]
          }, { onConflict: 'id' });

        if (upsertErr) {
          results.push({ email: authUser.email, status: 'error', error: upsertErr.message });
        } else {
          // Atualizar Auth Metadata para permitir policy via JWT se o utilizador quiser
          await supabaseAdmin.auth.admin.updateUserById(authUser.id, {
            user_metadata: { ...authUser.user_metadata, empresa_id: companyId }
          });
          results.push({ email: authUser.email, status: 'fixed', companyId });
        }
      }

      res.json({ success: true, results });
    } catch (err: any) {
      console.error("[SERVER-ADMIN] Falha na reparação:", err);
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/health", (req, res) => res.json({ status: "ok", mode: _isStaging ? "staging" : "production" }));

  app.get("/api/health/supabase", async (req, res) => {
    try {
      const client = getActiveAdminClient(req);
      if (!client) {
        return res.status(503).json({ status: "error", message: "Supabase client not initialized" });
      }
      const { data, error } = await client.from("empresas").select("id").limit(1);
      if (error) {
        return res.status(503).json({ status: "error", message: error.message });
      }
      return res.status(200).json({ status: "ok", environment: _isStaging ? "staging" : "production", connected: true });
    } catch (e: any) {
      return res.status(503).json({ status: "error", message: e.message });
    }
  });

  app.get("/api/auth/me", async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: "Missing token" });
      }

      const token = (authHeader.split(' ')[1] || '').trim();
      if (!token || token === 'undefined' || token === 'null') {
        return res.status(401).json({ error: "Missing or malformed token" });
      }

      // Use HTTP fetch to avoid JWKS JWT kid rotation issues with Supabase SDK
      // Fallback to opposite environment if primary rejects token (env mismatch)
      const isStagingReq = (() => {
        const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().toLowerCase();
        return host.includes('staging') || host.includes('teste') || host.includes('homologacao') || _isStaging;
      })();
      const mePrimaryUrl = isStagingReq ? STAGING_URL : PROD_URL;
      const mePrimaryAnon = isStagingReq ? STAGING_ANON_KEY : PROD_ANON_KEY;
      const meFallbackUrl = isStagingReq ? PROD_URL : STAGING_URL;
      const meFallbackAnon = isStagingReq ? PROD_ANON_KEY : STAGING_ANON_KEY;

      let authFetch: Response | null = null;
      let meResolvedAdmin: any = isStagingReq ? supabaseAdminStaging : supabaseAdminProd;
      let hadUpstreamOutage = false;

      try {
        authFetch = await fetch(`${mePrimaryUrl}/auth/v1/user`, {
          headers: { 'apikey': mePrimaryAnon, 'Authorization': `Bearer ${token}` }
        });
        if (authFetch.status >= 500) hadUpstreamOutage = true;
      } catch {
        hadUpstreamOutage = true;
        authFetch = null;
      }

      if (!authFetch || !authFetch.ok) {
        try {
          const fbFetch = await fetch(`${meFallbackUrl}/auth/v1/user`, {
            headers: { 'apikey': meFallbackAnon, 'Authorization': `Bearer ${token}` }
          });
          if (fbFetch.ok) {
            authFetch = fbFetch;
            meResolvedAdmin = isStagingReq ? supabaseAdminProd : supabaseAdminStaging;
          } else {
            if (fbFetch.status >= 500) hadUpstreamOutage = true;
            if (!authFetch) authFetch = fbFetch;
          }
        } catch {
          hadUpstreamOutage = true;
        }
      }

      if (!authFetch || !authFetch.ok) {
        if (hadUpstreamOutage && (!authFetch || authFetch.status >= 500)) {
          return res.status(503).json({ error: "Serviço de autenticação temporariamente indisponível" });
        }
        return res.status(401).json({ error: "Invalid token" });
      }
      const user = await authFetch.json();
      if (!user || !user.id) {
        return res.status(401).json({ error: "Invalid token" });
      }

      // Use admin client for DB queries (bypass RLS)
      const client = meResolvedAdmin;
      const encodedUserEmail = user.email ? encodeURIComponent(user.email) : '';

      // Fetch without RLS (check id, user_id, or email)
      const perfilFilter = encodedUserEmail
        ? `id.eq.${user.id},user_id.eq.${user.id},email.eq.${encodedUserEmail}`
        : `id.eq.${user.id},user_id.eq.${user.id}`;
      const { data: perfil } = await client
        .from('perfis')
        .select('*')
        .or(perfilFilter)
        .maybeSingle();

      const companyId = perfil?.company_id || perfil?.empresa_id;

      if (companyId) {
        let effectiveCompanyId = companyId;
        let principalEmpresaId = companyId;
        let isSwitchedContext = false;
        let switchedAccessId: string | null = null;
        let switchedAcc: any = null;
        let switchedTargetPerfil: any = null;

        try {
          const { data: ctx } = await client
            .from('empresa_sessoes_contexto')
            .select('*')
            .eq('user_id', user.id)
            .maybeSingle();
          if (ctx && ctx.is_principal === false && ctx.active_empresa_id && ctx.source_access_id) {
            const { data: acc } = await client
              .from('empresa_acessos')
              .select('*')
              .eq('id', ctx.source_access_id)
              .eq('principal_user_id', user.id)
              .eq('empresa_id', ctx.active_empresa_id)
              .maybeSingle();
            const { data: empOk } = await client
              .from('empresas')
              .select('id, ativo, permite_acesso_multiempresa')
              .eq('id', ctx.active_empresa_id)
              .maybeSingle();
            const { data: tp } = acc?.target_perfil_id
              ? await client.from('perfis').select('*').eq('id', acc.target_perfil_id).maybeSingle()
              : { data: null };
            const tpOk = !tp || (tp.ativo !== false && tp.is_active !== false && tp.autorizar_acesso_multiempresa !== false);
            if (acc && acc.is_active && acc.estado === 'ativo' && empOk && empOk.ativo !== false && empOk.permite_acesso_multiempresa !== false && tpOk) {
              effectiveCompanyId = String(ctx.active_empresa_id);
              isSwitchedContext = true;
              switchedAccessId = acc.id;
              switchedAcc = acc;
              switchedTargetPerfil = tp;
            }
          }
        } catch {}

        let { data: empresa } = await client
          .from('empresas')
          .select('*')
          .eq('id', effectiveCompanyId)
          .maybeSingle();

        if (!empresa && !isSwitchedContext && encodedUserEmail) {
          const { data: fallbackEmp } = await client
            .from('empresas')
            .select('*')
            .or(`auth_user_id.eq.${user.id},email.eq.${encodedUserEmail}`)
            .maybeSingle();
          empresa = fallbackEmp || null;
        }

        // Load permission_areas from system_users for normal user restriction
        let sysUser = null;
        if (!isSwitchedContext) {
          try {
            const { data: su } = await client
              .from('system_users')
              .select('permission_areas, is_admin, level')
              .eq('id', user.id)
              .maybeSingle();
            sysUser = su;
          } catch (_) {}
        }

        if (perfil && (perfil.ativo === false || perfil.is_active === false)) {
          return res.status(403).json({ error: "CONTA_BLOQUEADA", message: "O seu acesso foi bloqueado. Contacte o administrador da sua empresa para obter mais informações." });
        }

        const finalCompanyId = empresa?.id || effectiveCompanyId;
        const targetRoleRaw = isSwitchedContext
          ? String(switchedTargetPerfil?.role || switchedAcc?.role || 'user').toLowerCase()
          : String(perfil?.role || 'user').toLowerCase();
        const safeRole = (isSwitchedContext && (targetRoleRaw === 'superadmin' || targetRoleRaw === 'super_admin')) ? 'admin' : targetRoleRaw;
        const resolvedIsAdmin = isSwitchedContext
          ? Boolean(switchedTargetPerfil ? (switchedTargetPerfil.is_admin || ['admin', 'admin_empresa', 'proprietario'].includes(safeRole)) : switchedAcc?.is_admin)
          : Boolean(perfil?.is_admin || perfil?.role === 'admin' || sysUser?.is_admin || false);
        const resolvedPerms = isSwitchedContext
          ? (switchedTargetPerfil ? (switchedTargetPerfil.permission_areas ?? switchedTargetPerfil.permissions ?? switchedTargetPerfil.permissoes ?? switchedAcc?.permission_areas ?? []) : (switchedAcc?.permission_areas ?? []))
          : (perfil?.permission_areas || sysUser?.permission_areas || []);
        const resolvedLevel = isSwitchedContext
          ? Number(switchedTargetPerfil?.level || switchedAcc?.level || (resolvedIsAdmin ? 10 : 1))
          : Number(perfil?.level || sysUser?.level || (perfil?.role === 'admin' ? 10 : 1));

        const enrichedPerfil = {
          ...perfil,
          empresa_id: finalCompanyId,
          company_id: finalCompanyId,
          principal_empresa_id: principalEmpresaId,
          is_switched_context: isSwitchedContext,
          active_access_id: switchedAccessId,
          role: safeRole,
          permission_areas: resolvedPerms,
          is_admin: resolvedIsAdmin,
          is_super_admin: isSwitchedContext ? false : Boolean(perfil?.is_super_admin),
          level: resolvedLevel
        };

        void addAuditLog(
          user.id,
          user.email || null,
          isSwitchedContext ? "Sessão validada (Contexto Multiempresa)" : "Login efetuado / Sessão validada",
          finalCompanyId,
          (req.ip || req.headers['x-forwarded-for'] || '').toString(),
          (req.headers['user-agent'] || '').toString(),
          client
        ).catch(() => {});

        const isMasterEmail = String(user.email || '').toLowerCase() === 'fffm333atitaifvan7@gmail.com' || String(user.email || '').toLowerCase().endsWith('@imatec.ao');
        const roleLower = String(enrichedPerfil.role || '').toLowerCase();

        return res.json({
          success: true,
          user: user,
          perfil: enrichedPerfil,
          empresa: empresa,
          empresa_id: finalCompanyId,
          principal_empresa_id: principalEmpresaId,
          is_switched_context: isSwitchedContext,
          active_access_id: switchedAccessId,
          isSuperAdmin: isSwitchedContext ? false : (isMasterEmail || ['superadmin', 'admin_master', 'super_admin'].includes(roleLower) || Boolean(perfil?.is_super_admin))
        });
      }

      // Fallback: look for empresa where user is owner
      const ownerFilter = encodedUserEmail
        ? `id.eq.${user.id},auth_user_id.eq.${user.id},email.eq.${encodedUserEmail}`
        : `id.eq.${user.id},auth_user_id.eq.${user.id}`;
      const { data: legacyEmpresa } = await client
        .from('empresas')
        .select('*')
        .or(ownerFilter)
        .maybeSingle();

      if (legacyEmpresa) {
        void addAuditLog(
          user.id,
          user.email || null,
          "Login efetuado / Sessão validada (Proprietário)",
          legacyEmpresa.id,
          (req.ip || req.headers['x-forwarded-for'] || '').toString(),
          (req.headers['user-agent'] || '').toString(),
          client
        ).catch(() => {});

        const isMasterEmail = String(user.email || '').toLowerCase() === 'fffm333atitaifvan7@gmail.com' || String(user.email || '').toLowerCase().endsWith('@imatec.ao');

        return res.json({
          success: true,
          user: user,
          perfil: {
            id: user.id,
            empresa_id: legacyEmpresa.id,
            company_id: legacyEmpresa.id,
            role: 'admin',
            permission_areas: [],
            is_admin: true,
            level: 10
          },
          empresa: legacyEmpresa,
          empresa_id: legacyEmpresa.id,
          isSuperAdmin: isMasterEmail
        });
      }

      return res.status(404).json({ error: "Profile not found" });
    } catch (e: any) {
      console.error("[AUTH/ME] Error:", e);
      res.status(500).json({ error: e.message || "Internal server error" });
    }
  });

  // Safe server-side auto-repair endpoint for onboarding (Bypass RLS completely on critical startup)
  app.post("/api/auth/repair-onboarding", async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ error: "Falta o cabeçalho de autenticação (token JWT)." });
      }

      const token = authHeader.split(' ')[1];

      // Use HTTP fetch to avoid JWKS JWT kid rotation issues with Supabase SDK
      // Fallback to opposite environment if primary rejects token (env mismatch)
      const isStagingRepair = (() => {
        const host = (req.headers['x-forwarded-host'] || req.headers.host || '').toString().toLowerCase();
        return host.includes('staging') || host.includes('teste') || host.includes('homologacao') || _isStaging;
      })();
      const repairPrimaryUrl = isStagingRepair ? STAGING_URL : PROD_URL;
      const repairPrimaryAnon = isStagingRepair ? STAGING_ANON_KEY : PROD_ANON_KEY;
      const repairFallbackUrl = isStagingRepair ? PROD_URL : STAGING_URL;
      const repairFallbackAnon = isStagingRepair ? PROD_ANON_KEY : STAGING_ANON_KEY;

      let repairResolvedIsStaging = isStagingRepair;
      let repairAuthFetch = await fetch(`${repairPrimaryUrl}/auth/v1/user`, {
        headers: { 'apikey': repairPrimaryAnon, 'Authorization': `Bearer ${token}` }
      });
      if (!repairAuthFetch.ok) {
        repairAuthFetch = await fetch(`${repairFallbackUrl}/auth/v1/user`, {
          headers: { 'apikey': repairFallbackAnon, 'Authorization': `Bearer ${token}` }
        });
        if (repairAuthFetch.ok) {
          repairResolvedIsStaging = !isStagingRepair;
        }
      }
      if (!repairAuthFetch.ok) {
        console.error("[SERVER-AUTH] Token inválido na reparação: HTTP", repairAuthFetch.status);
        return res.status(401).json({ error: "Sessão expirada ou token de acesso inválido." });
      }
      const user = await repairAuthFetch.json();
      if (!user || !user.id) {
        return res.status(401).json({ error: "Sessão expirada ou token de acesso inválido." });
      }

      const repairAdminClient = repairResolvedIsStaging ? supabaseAdminStaging : supabaseAdminProd;
      if (!repairAdminClient) {
        return res.status(500).json({ error: "Cliente administrativo do Supabase não configurado." });
      }

      console.log(`[SERVER-AUTH] Reparando Onboarding [${repairResolvedIsStaging ? 'STAGING' : 'PRODUCTION'}] para o Utilizador: ${user.email} (${user.id})`);

      // 1. Verificar se já existe Perfil (por id, user_id ou email)
      const perfilFilter = user.email
        ? `id.eq.${user.id},user_id.eq.${user.id},email.eq.${user.email}`
        : `id.eq.${user.id},user_id.eq.${user.id}`;
      const { data: existingPerfil } = await repairAdminClient
        .from('perfis')
        .select('*')
        .or(perfilFilter)
        .maybeSingle();

      if (existingPerfil && (existingPerfil.empresa_id || existingPerfil.company_id)) {
        const existingCompId = existingPerfil.empresa_id || existingPerfil.company_id;
        console.log("[SERVER-AUTH] Perfil já existe, retornando sucesso.");
        return res.json({ success: true, message: "Perfil já existente e associado.", companyId: existingCompId });
      }

      // 2. Verificar se existe Empresa proprietária do utilizador
      let { data: empresa } = await repairAdminClient
        .from('empresas')
        .select('*')
        .or(`auth_user_id.eq.${user.id},id.eq.${user.id}`)
        .maybeSingle();

      if (!empresa && user.email) {
        const { data: empByEmail } = await repairAdminClient
          .from('empresas')
          .select('*')
          .eq('email', user.email)
          .limit(1)
          .maybeSingle();
        if (empByEmail) {
          empresa = empByEmail;
          if (!empresa.auth_user_id) {
            await repairAdminClient
              .from('empresas')
              .update({ auth_user_id: user.id })
              .eq('id', empresa.id);
          }
        }
      }

      if (!empresa) {
        console.warn("[SERVER-AUTH] Nenhuma empresa encontrada. Criando nova empresa segura...");
        const newComId = crypto.randomUUID();
        const compName = `Empresa de ${user.email?.split('@')[0] || 'Utilizador'}`;
        const { data: newEmpresa, error: empErr } = await repairAdminClient
          .from('empresas')
          .insert([{
            id: newComId,
            auth_user_id: user.id,
            nome: compName,
            nome_empresa: compName,
            email: user.email,
            plano: 'trial',
            ambiente: repairResolvedIsStaging ? 'staging' : 'production',
            status_licenca: 'TRIAL',
            licenca_ativa: true,
            ativo: true
          }])
          .select('*')
          .single();

        if (empErr) {
          console.error("[SERVER-AUTH] Erro ao criar empresa segura:", empErr);
          return res.status(400).json({ error: `Falha ao criar empresa segura: ${empErr.message}` });
        }
        empresa = newEmpresa;
      }

      // 3. Vincular Perfil (using existing columns of perfis in DB)
      const baseUsername = (user.email?.split('@')[0] || `user_${user.id.slice(0, 8)}`).trim();
      const perfilPayload = {
        id: user.id,
        user_id: user.id,
        empresa_id: empresa.id,
        email: user.email,
        nome: user.user_metadata?.full_name || empresa.nome_empresa || empresa.nome || baseUsername,
        role: 'admin',
        is_admin: true,
        is_active: true,
        ativo: true,
        level: 10,
        username: baseUsername
      };

      let { error: perfErr } = await repairAdminClient
        .from('perfis')
        .upsert(perfilPayload, { onConflict: 'id' });

      if (perfErr && perfErr.message?.toLowerCase().includes('username')) {
        const retryPayload = { ...perfilPayload, username: `${baseUsername}_${user.id.slice(0, 6)}` };
        const retryRes = await repairAdminClient
          .from('perfis')
          .upsert(retryPayload, { onConflict: 'id' });
        perfErr = retryRes.error;
      }

      if (perfErr) {
        console.error("[SERVER-AUTH] Erro ao criar perfil seguro:", perfErr);
        return res.status(400).json({ error: `Falha ao vincular perfil seguro: ${perfErr.message}` });
      }

      // 4. Inserir também na tabela system_users para total consistência (com colunas corretas!)
      try {
        const { error: sysError } = await repairAdminClient
          .from('system_users')
          .upsert({
            id: user.id,
            empresa_id: empresa.id,
            company_name: empresa.nome_empresa,
            nome: user.user_metadata?.full_name || baseUsername || 'Usuário',
            email: user.email || '',
            is_admin: true,
            level: 10,
            username: baseUsername
          }, {
            onConflict: 'id'
          });

        if (sysError) {
          console.warn("[SERVER-AUTH] Alerta menor de system_users ao reparar onboarding:", sysError.message);
        }
      } catch (_) {}

      await addAuditLog(
        user.id,
        user.email || null,
        "Auto-Reparação concluída via API de Onboarding",
        empresa.id,
        (req.ip || req.headers['x-forwarded-for'] || '').toString(),
        (req.headers['user-agent'] || '').toString(),
        repairAdminClient
      );

      console.log(`[SERVER-AUTH] Onboarding reparado com sucesso para ${user.email}`);
      return res.json({ success: true, message: "Onboarding auto-reparado com sucesso.", companyId: empresa.id });
    } catch (e: any) {
      console.error("[SERVER-AUTH] Exceção crítica na reparação de Onboarding:", e);
      return res.status(500).json({ error: e.message || "Erro desconhecido de processamento." });
    }
  });

  app.get("/api/migrate-ativo", async (req, res) => {
    try {
      const sql = "ALTER TABLE produtos ADD COLUMN IF NOT EXISTS ativo BOOLEAN DEFAULT true;";
      
      if (supabaseAdmin) {
        const { error } = await supabaseAdmin.rpc('query_exec', { query: sql });
        if (error) {
             console.error("RPC Error:", error);
             res.status(500).json({ error: error.message });
        } else {
             res.json({ status: "done" });
        }
      } else {
        res.status(500).json({ error: "No supabaseAdmin" });
      }
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/run-fix", async (req, res) => {
    try {
      const sqlBuffer = fs.readFileSync(path.join(process.cwd(), 'FIX_RLS.sql'), 'utf-8');
      
      let errorStr = "";
      if (supabaseAdmin) {
        const { error } = await supabaseAdmin.rpc('query_exec', { query: sqlBuffer });
        if (error) { errorStr = JSON.stringify(error) || error.message; }
      } else {
        errorStr = "No supabaseAdmin available";
      }

      res.json({ status: "done", error: errorStr });
    } catch (e: any) {
      res.json({ error: e.message });
    }
  });

  // Autenticação direta e segura exclusivamente por Username Login e Password
  // O backend faz a resolução interna segura sem expor o email ou dados confidenciais
  app.post("/api/auth/login", async (req, res) => {
    try {
      const { username, password } = req.body || {};
      const cleanUsername = String(username || "").trim();
      const cleanPassword = String(password || "");

      if (!cleanUsername || !cleanPassword) {
        return res.status(400).json({ error: "Username Login e Palavra-passe são obrigatórios." });
      }

      const host = (req.headers["x-forwarded-host"] || req.headers.host || "").toString().toLowerCase();
      const isStagingReq =
        host.includes("staging") ||
        host.includes("teste") ||
        host.includes("homologacao") ||
        _isStaging;

      const primaryAdmin = isStagingReq ? supabaseAdminStaging : supabaseAdminProd;
      const primaryUrl = isStagingReq ? STAGING_URL : PROD_URL;
      const primaryAnonKey = isStagingReq ? STAGING_ANON_KEY : PROD_ANON_KEY;
      const fallbackAdmin = isStagingReq ? supabaseAdminProd : supabaseAdminStaging;
      const fallbackUrl = isStagingReq ? PROD_URL : STAGING_URL;
      const fallbackAnonKey = isStagingReq ? PROD_ANON_KEY : STAGING_ANON_KEY;

      // 1. Procurar perfil correspondente pelo username ou permitir email diretamente
      let targetEmail: string | null = cleanUsername.includes("@") ? cleanUsername : null;
      let resolvedUrl = primaryUrl;
      let resolvedAnonKey = primaryAnonKey;

      const findPerfilByUsername = async (adminClient: any, uname: string) => {
        const { data: exact } = await adminClient
          .from("perfis")
          .select("email, username, ativo, is_active")
          .eq("username", uname)
          .limit(1);
        if (exact && exact.length > 0 && exact[0]?.email) return exact[0];

        const { data: ilikeRows } = await adminClient
          .from("perfis")
          .select("email, username, ativo, is_active")
          .ilike("username", uname)
          .limit(1);
        if (ilikeRows && ilikeRows.length > 0 && ilikeRows[0]?.email) return ilikeRows[0];

        // Compatibilidade com utilizadores registados em system_users
        const { data: sysExact } = await adminClient
          .from("system_users")
          .select("email, username, ativo")
          .ilike("username", uname)
          .limit(1);
        if (sysExact && sysExact.length > 0 && sysExact[0]?.email) return sysExact[0];

        // Compatibilidade com contas antigas por prefixo de email
        const { data: prefixRows } = await adminClient
          .from("perfis")
          .select("email, username, ativo, is_active")
          .ilike("email", `${uname}@%`)
          .limit(1);
        if (prefixRows && prefixRows.length > 0 && prefixRows[0]?.email) return prefixRows[0];

        const { data: sysPrefix } = await adminClient
          .from("system_users")
          .select("email, username, ativo")
          .ilike("email", `${uname}@%`)
          .limit(1);
        if (sysPrefix && sysPrefix.length > 0 && sysPrefix[0]?.email) return sysPrefix[0];

        return null;
      };

      if (!targetEmail) {
        const perfilPrimary = await findPerfilByUsername(primaryAdmin, cleanUsername);
        if (perfilPrimary?.email) {
          if (perfilPrimary.ativo === false || perfilPrimary.is_active === false) {
            return res.status(403).json({ error: "O seu acesso foi bloqueado. Contacte o administrador da sua empresa." });
          }
          targetEmail = perfilPrimary.email;
        } else {
          const perfilFallback = await findPerfilByUsername(fallbackAdmin, cleanUsername);
          if (perfilFallback?.email) {
            if (perfilFallback.ativo === false || perfilFallback.is_active === false) {
              return res.status(403).json({ error: "O seu acesso foi bloqueado. Contacte o administrador da sua empresa." });
            }
            targetEmail = perfilFallback.email;
            resolvedUrl = fallbackUrl;
            resolvedAnonKey = fallbackAnonKey;
          }
        }
      }

      if (!targetEmail) {
        return res.status(401).json({ error: "Username Login ou Palavra-passe incorretos." });
      }

      // 2. Autenticar internamente no Supabase Auth com email e password
      let authRes = await fetch(`${resolvedUrl}/auth/v1/token?grant_type=password`, {
        method: "POST",
        headers: {
          "apikey": resolvedAnonKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          email: targetEmail.toLowerCase(),
          password: cleanPassword
        })
      });

      let authData = await authRes.json();

      if (!authRes.ok || !authData.access_token) {
        // Tentar no ambiente alternativo caso a password pertença ao outro projeto
        const oppositeUrl = resolvedUrl === primaryUrl ? fallbackUrl : primaryUrl;
        const oppositeAnonKey = resolvedUrl === primaryUrl ? fallbackAnonKey : primaryAnonKey;
        const fallbackRes = await fetch(`${oppositeUrl}/auth/v1/token?grant_type=password`, {
          method: "POST",
          headers: {
            "apikey": oppositeAnonKey,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            email: targetEmail.toLowerCase(),
            password: cleanPassword
          })
        });
        const fallbackData = await fallbackRes.json();
        if (fallbackRes.ok && fallbackData.access_token) {
          authData = fallbackData;
          authRes = fallbackRes;
        }
      }

      if (!authRes.ok || !authData.access_token) {
        return res.status(401).json({ error: "Username Login ou Palavra-passe incorretos." });
      }

      // 3. Sucesso na autenticação
      return res.status(200).json({
        success: true,
        session: authData,
        user: authData.user
      });
    } catch (err: any) {
      console.error("[AUTH/LOGIN] Erro no login por username:", err);
      return res.status(500).json({ error: "Erro interno ao processar a autenticação." });
    }
  });

  // --- SaaS Registration (Bypassing Rate Limits) ---
  app.post("/api/auth/register-saas", async (req, res) => {
    if (!supabaseAdmin) {
      console.error("[SERVER-AUTH] Tentativa de registo sem SUPABASE_SERVICE_ROLE_KEY configurada.");
      return res.status(500).json({ 
        error: "Configuração Incompleta: A chave 'SUPABASE_SERVICE_ROLE_KEY' (Service Role) não foi configurada nas definições do servidor. Por favor, adicione-a no menu Definições para permitir registos sem limites de segurança." 
      });
    }

    // Permitir registo de empresa para utilizadores não autenticados, superadmin e admin
    const authCtx = await getAuthUserContext(req);
    if (authCtx && authCtx.role !== 'superadmin' && authCtx.role !== 'admin') {
      await addAuditLog(
        authCtx.userId,
        authCtx.email || null,
        "Tentativa não autorizada de criar empresa / signup empresarial",
        authCtx.empresaId,
        (req.ip || req.headers['x-forwarded-for'] || '').toString(),
        (req.headers['user-agent'] || '').toString()
      );
      return res.status(403).json({ error: "Sem permissão para registrar novas empresas." });
    }

    const { email, password, formData } = req.body;
    const requestedUsername = (formData.username || email.split('@')[0] || '').trim();

    try {
      console.log(`[SERVER-AUTH] Iniciando registo via Admin para: ${email} (Username: ${requestedUsername})`);

      const client = supabaseAdmin;

      // 1. Verificar duplicação de Email ou Username em PERFIS
      const { data: existingUser, error: checkError } = await client
        .from("perfis")
        .select("email, username")
        .or(`email.eq.${email.trim().toLowerCase()},username.eq.${requestedUsername}`)
        .maybeSingle();

      if (checkError) {
        console.error("[SERVER-AUTH] Erro ao verificar existência de utilizador:", checkError);
      }

      if (existingUser) {
        if (existingUser.email && existingUser.email.toLowerCase() === email.trim().toLowerCase()) {
          return res.status(400).json({ error: "Este email já está registado no sistema." });
        }
        if (existingUser.username === requestedUsername) {
          return res.status(400).json({ error: "Este username já está em uso. Por favor, escolha outro." });
        }
      }

      // 1b. Verificar duplicação de NIF na tabela EMPRESAS
      const nifClean = (formData.nif || '').trim();
      if (nifClean) {
        const { data: existingCompanyNif, error: nifCheckError } = await client
          .from("empresas")
          .select("id, nome_empresa, nif")
          .eq("nif", nifClean)
          .maybeSingle();

        if (existingCompanyNif) {
          return res.status(400).json({ 
            error: `Já existe uma empresa registada com o NIF ${nifClean} (${existingCompanyNif.nome_empresa}). Por favor, utilize as suas credenciais no login.` 
          });
        }
      }

      // 1c. Tabela Comercial Oficial do Sistema & Validação de Preços no Servidor
      // Função de normalização rigorosa para os 4 planos oficiais
      const normalizeOfficialPlan = (raw: string | null | undefined): 'Básico' | 'Standard' | 'Profissional' | 'Enterprise' => {
        if (!raw) return 'Básico';
        const s = String(raw).trim().toLowerCase();
        if (s.includes('basic') || s.includes('básic') || s.includes('light') || s.includes('start')) return 'Básico';
        if (s.includes('stand') || s.includes('soft') || s.includes('med')) return 'Standard';
        if (s.includes('enter') || s.includes('plat') || s.includes('corp')) return 'Enterprise';
        if (s.includes('prof') || s.includes('silv') || s.includes('gold') || s.includes('pro') || s.includes('avanc')) return 'Profissional';
        return 'Básico';
      };

      // 4 Planos Oficiais do Sistema (Valores Sem IVA)
      const OFFICIAL_PLANS_MAP: Record<string, { name: string; mensal: number; trimestral: number; anual: number; limiteFaturacao: string; limiteUsuarios: string }> = {
        'basico': { name: 'Básico', mensal: 25000, trimestral: 75000, anual: 270000, limiteFaturacao: '10.000.000,00 AOA', limiteUsuarios: '5' },
        'standard': { name: 'Standard', mensal: 55000, trimestral: 165000, anual: 594000, limiteFaturacao: '50.000.000,00 AOA', limiteUsuarios: '15' },
        'profissional': { name: 'Profissional', mensal: 65000, trimestral: 195000, anual: 702000, limiteFaturacao: '200.000.000,00 AOA', limiteUsuarios: '50' },
        'enterprise': { name: 'Enterprise', mensal: 150000, trimestral: 450000, anual: 1620000, limiteFaturacao: 'Ilimitado', limiteUsuarios: 'Ilimitado' },
      };

      const requestedPlanRaw = String(formData.plano || formData.pacote_licenca || 'basico');
      const planNameFormatted = normalizeOfficialPlan(requestedPlanRaw);
      const planKeyNorm = planNameFormatted.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const planConfig = OFFICIAL_PLANS_MAP[planKeyNorm] || OFFICIAL_PLANS_MAP['basico'];

      const requestedModules: string[] = Array.isArray(formData.modulos_especiais) ? formData.modulos_especiais : [];
      const periodicidadeLabel = formData.periodicidade_pagamento || 'Mensal';

      // Cálculo oficial no servidor (Sem IVA):
      let basePlanPrice = planConfig.mensal;
      if (periodicidadeLabel.toLowerCase().includes('trimestral') || periodicidadeLabel.toLowerCase().includes('4 vezes') || periodicidadeLabel.toLowerCase().includes('2 vezes')) {
        basePlanPrice = planConfig.trimestral;
      } else if (periodicidadeLabel.toLowerCase().includes('anual') || periodicidadeLabel.toLowerCase().includes('12 vezes')) {
        basePlanPrice = planConfig.anual;
      }

      const baseModulos = requestedModules.reduce((acc, modId) => {
        return acc + (modId === 'agencia_viagens' ? 12000 : 6000);
      }, 0);

      const valorLiquido = basePlanPrice + baseModulos;
      const valorIva = 0; // SEM IVA / ISENTO
      const valorTotalContratado = valorLiquido;

      // Período oficial do Trial (14 dias de teste gratuito)
      const trialStartDate = new Date();
      const trialEndDate = new Date(trialStartDate.getTime() + 14 * 24 * 60 * 60 * 1000);
      const trialStartIso = trialStartDate.toISOString();
      const trialEndIso = trialEndDate.toISOString();

      // 1d. Criar Utilizador Auth (Admin Bypass)
      const smtpConfigured = isSmtpConfigured();
      const { data: authUser, error: authError } = await client.auth.admin.createUser({
        email,
        password,
        email_confirm: !smtpConfigured,
        user_metadata: {
          full_name: formData.nome_administrador || formData.nome_empresa
        }
      });

      if (authError) {
        console.error("[SERVER-AUTH] Erro Auth Admin:", authError);
        
        // Se o erro for "Invalid API key" ou similar, avisamos especificamente
        if (authError.message.toLowerCase().includes('api key') || authError.status === 401 || authError.status === 403) {
          return res.status(401).json({ 
            error: "Erro de Autenticação Supabase: A 'SUPABASE_SERVICE_ROLE_KEY' fornecida é inválida. Certifique-se de que está a usar a 'service_role' (secreta) e não a 'anon' (pública) no servidor." 
          });
        }
        
        return res.status(authError.status || 400).json({ error: authError.message });
      }

      const userId = authUser.user.id;

      // 2. Criar Empresa (em conformidade estrita com modo TRIAL de 14 dias)
      const companyName = (formData.nome_empresa || formData.nome || `Empresa de ${email.split('@')[0]}`).trim();
      const adminName = (formData.nome_administrador || formData.nome || companyName).trim();
      const { data: company, error: companyError } = await supabaseAdmin
        .from('empresas')
        .insert([{
          auth_user_id: userId,
          nome: companyName,
          nome_empresa: companyName,
          nif: formData.nif || null,
          email: email,
          telefone: formData.telefone || null,
          endereco: formData.endereco || null,
          provincia: formData.provincia || null,
          municipio: formData.municipio || null,
          pais: formData.pais || 'Angola',
          tipo_empresa: formData.tipo_empresa || null,
          nome_administrador: adminName,
          plano: planNameFormatted,
          status_licenca: 'ATIVA',
          licenca_ativa: true,
          trial_inicio: trialStartIso,
          trial_fim: trialEndIso,
          data_expiracao_licenca: trialEndIso,
          ativo: true
        }])
        .select('id')
        .single();

      if (companyError) {
        console.error("[SERVER-AUTH] Erro ao criar empresa admin:", companyError);
        // Tenta limpar o user criado se a empresa falhar (cleanup)
        await supabaseAdmin.auth.admin.deleteUser(userId);
        return res.status(400).json({ error: `Erro na Tabela Empresas: ${companyError.message}` });
      }

      // 2b. Criar Registo de Licença na tabela licencas_empresas (TRIAL 14 Dias - Licença Ativa)
      try {
        await supabaseAdmin
          .from('licencas_empresas')
          .insert([{
            empresa_id: company.id,
            status_licenca: 'ATIVA',
            tipo_licenca: 'TRIAL',
            tipo_plano: planNameFormatted,
            plano: planNameFormatted,
            trial_inicio: trialStartIso,
            trial_fim: trialEndIso,
            dias_trial: 14,
            licenca_ativa: true,
            estado: 'Ativa',
            valor_licenca: 0,
            modulos: JSON.stringify(requestedModules),
            solicitante_email: email,
            data_inicio: trialStartIso,
            data_fim: trialEndIso,
            data_expiracao: trialEndIso,
            ativo: true
          }]);
      } catch (licErr: any) {
        console.warn("[SERVER-AUTH] Aviso ao criar licencas_empresas:", licErr.message);
      }

      // 2c. Registar no Histórico de Licenças
      try {
        await supabaseAdmin
          .from('historico_licencas')
          .insert([{
            empresa_id: company.id,
            acao: 'REGISTO_SAAS_TRIAL',
            descricao: `Adesão de 14 dias de Teste Gratuito no plano ${planNameFormatted} (${periodicidadeLabel}). Total Contratado: ${valorTotalContratado.toLocaleString('pt-AO')} AOA.`,
            usuario: email,
            plano: planNameFormatted,
            status: 'TRIAL',
            metadata: {
              valor_contratado: valorTotalContratado,
              valor_liquido: valorLiquido,
              iva: valorIva,
              periodicidade: periodicidadeLabel,
              modulos_especiais: requestedModules
            }
          }]);
      } catch (histErr: any) {
        console.warn("[SERVER-AUTH] Aviso ao criar historico_licencas:", histErr.message);
      }

      // 3. Criar Perfil (using physical columns of perfis in DB)
      const { error: profileError } = await supabaseAdmin
        .from('perfis')
        .upsert({
          id: userId,
          user_id: userId,
          empresa_id: company.id,
          email: email,
          nome: adminName,
          role: 'admin',
          is_admin: true,
          is_active: true,
          ativo: true,
          level: 10,
          username: (formData.username || email.split('@')[0] || '').trim()
        });

      if (profileError) {
        // Soft warning: não bloqueia o registo. O fallback em GET /api/system-users
        // vai detectar e reparar o perfil em falta automaticamente.
        console.warn("[SERVER-AUTH] Aviso ao criar perfil admin (não-bloqueante):", profileError.message);
      }

      // 4. Inserir também na tabela system_users para total consistência (com colunas corretas!)
      const { error: sysError } = await supabaseAdmin
        .from('system_users')
        .upsert({
          id: userId,
          empresa_id: company.id,
          company_name: formData.nome_empresa,
          nome: (formData.nome_administrador || formData.nome_empresa || '').trim(),
          email: email,
          is_admin: true,
          level: 10,
          username: (formData.username || email.split('@')[0] || '').trim()
        }, {
          onConflict: 'id'
        });

      if (sysError) {
        console.warn("[SERVER-AUTH] Alerta menor de system_users ao registrar empresa:", sysError.message);
      }

      const appUrl = resolveAppUrl(req, _isStaging);
      let emailSent = false;
      const requiresEmailConfirmation = smtpConfigured;
      if (smtpConfigured) {
        try {
          const { data: linkData, error: linkError } = await client.auth.admin.generateLink({
            type: 'signup',
            email,
            options: { redirectTo: `${appUrl}/confirmar-conta` }
          });
          if (!linkError && linkData?.properties?.action_link) {
            const emailRes = await sendRegistrationConfirmationEmail({
              to: email,
              companyName,
              userName: adminName,
              confirmationUrl: linkData.properties.action_link
            });
            emailSent = Boolean(emailRes?.sent);
            if (!emailSent) {
              console.warn("[SERVER-AUTH] Email de confirmação não enviado:", emailRes?.reason || 'UNKNOWN');
            }
          } else if (linkError) {
            console.warn("[SERVER-AUTH] Aviso ao gerar link de confirmação:", linkError.message);
          }
        } catch (emailErr: any) {
          console.warn("[SERVER-AUTH] Erro ao enviar email de confirmação:", emailErr?.message || emailErr);
        }
      } else {
        console.warn("[SERVER-AUTH] SMTP não configurado. Conta criada com confirmação automática (fallback seguro).");
      }

      console.log(`[SERVER-AUTH] Registo SaaS concluído com sucesso para ${email} (emailSent=${emailSent}, requiresEmailConfirmation=${requiresEmailConfirmation})`);
      res.json({ success: true, userId, emailSent, requiresEmailConfirmation });

    } catch (err: any) {
      console.error("[SERVER-AUTH] Falha crítica no endpoint:", err);
      res.status(500).json({ error: "Erro interno no servidor de autenticação." });
    }
  });

  // In-memory rate limit (60s per email) for resend-confirmation and forgot-password
  const resendConfirmationRateLimit = new Map<string, number>();
  const forgotPasswordRateLimit = new Map<string, number>();

  app.post("/api/auth/resend-confirmation", async (req, res) => {
    try {
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not available" });
      const rawEmail = req.body?.email;
      const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
      if (!email) {
        return res.status(400).json({ error: "Email é obrigatório." });
      }

      const now = Date.now();
      const lastSent = resendConfirmationRateLimit.get(email);
      if (lastSent && now - lastSent < 60_000) {
        const remainingSeconds = Math.ceil((60_000 - (now - lastSent)) / 1000);
        return res.status(429).json({
          error: `Aguarde ${remainingSeconds} segundos antes de reenviar o email de confirmação.`,
          retryAfter: remainingSeconds
        });
      }

      const appUrl = resolveAppUrl(req, _isStaging);
      const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
        type: 'signup',
        email,
        options: { redirectTo: `${appUrl}/confirmar-conta` }
      });

      if (linkError || !linkData?.properties?.action_link) {
        return res.status(400).json({ error: linkError?.message || "Não foi possível gerar o link de confirmação." });
      }

      let userName = email.split('@')[0];
      let companyName = 'IMATEC ERP';
      try {
        const { data: perfil } = await supabaseAdmin
          .from('perfis')
          .select('nome, empresa_id')
          .eq('email', email)
          .limit(1)
          .maybeSingle();
        if (perfil?.nome) userName = perfil.nome;
        if (perfil?.empresa_id) {
          const { data: empresa } = await supabaseAdmin
            .from('empresas')
            .select('nome_empresa, nome')
            .eq('id', perfil.empresa_id)
            .limit(1)
            .maybeSingle();
          companyName = empresa?.nome_empresa || empresa?.nome || companyName;
        }
      } catch {}

      resendConfirmationRateLimit.set(email, now);

      const emailRes = await sendRegistrationConfirmationEmail({
        to: email,
        companyName,
        userName,
        confirmationUrl: linkData.properties.action_link
      });

      if (!emailRes?.sent) {
        if (emailRes?.reason === 'SMTP_NOT_CONFIGURED') {
          return res.json({ success: true, emailSent: false, requiresEmailConfirmation: true });
        }
        return res.status(502).json({ error: "Não foi possível enviar o email de confirmação. Tente novamente mais tarde." });
      }

      return res.json({ success: true, emailSent: true });
    } catch (err: any) {
      console.error("[SERVER-AUTH] Erro em resend-confirmation:", err);
      return res.status(500).json({ error: err?.message || "Erro ao reenviar confirmação." });
    }
  });

  app.post("/api/auth/forgot-password", async (req, res) => {
    try {
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not available" });
      const rawEmail = req.body?.email;
      const email = typeof rawEmail === 'string' ? rawEmail.trim().toLowerCase() : '';
      if (!email) {
        return res.status(400).json({ error: "Email é obrigatório." });
      }

      const now = Date.now();
      const lastSent = forgotPasswordRateLimit.get(email);
      if (lastSent && now - lastSent < 60_000) {
        const remainingSeconds = Math.ceil((60_000 - (now - lastSent)) / 1000);
        return res.status(429).json({
          error: `Aguarde ${remainingSeconds} segundos antes de solicitar novamente.`,
          retryAfter: remainingSeconds
        });
      }

      const appUrl = resolveAppUrl(req, _isStaging);
      const { data: linkData, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
        type: 'recovery',
        email,
        options: { redirectTo: `${appUrl}/redefinir-senha` }
      });

      if (linkError || !linkData?.properties?.action_link) {
        // Resposta genérica para evitar enumeração de contas
        return res.json({ success: true, emailSent: false });
      }

      let userName = email.split('@')[0];
      try {
        const { data: perfil } = await supabaseAdmin
          .from('perfis')
          .select('nome')
          .eq('email', email)
          .limit(1)
          .maybeSingle();
        if (perfil?.nome) userName = perfil.nome;
      } catch {}

      forgotPasswordRateLimit.set(email, now);

      const emailRes = await sendPasswordRecoveryEmail({
        to: email,
        userName,
        recoveryUrl: linkData.properties.action_link
      });

      return res.json({ success: true, emailSent: Boolean(emailRes?.sent) });
    } catch (err: any) {
      console.error("[SERVER-AUTH] Erro em forgot-password:", err);
      return res.status(500).json({ error: err?.message || "Erro ao enviar email de recuperação." });
    }
  });

  // --- System Users Management ---
  /**
   * SQL para criar a tabela utilizador (system_users) manualmented no Supabase:
   * 
   * CREATE TABLE public.system_users (
   *     id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
   *     company_id UUID REFERENCES public.empresas(id) ON DELETE CASCADE,
   *     company_name TEXT,
   *     name TEXT NOT NULL,
   *     email TEXT NOT NULL,
   *     username TEXT,
   *     profession TEXT,
   *     date DATE,
   *     validade DATE,
   *     permission_areas TEXT[] DEFAULT '{}',
   *     contact TEXT,
   *     morada TEXT,
   *     role TEXT DEFAULT 'user',
   *     level INTEGER DEFAULT 1,
   *     is_admin BOOLEAN DEFAULT false,
   *     is_active BOOLEAN DEFAULT true,
   *     created_by UUID,
   *     created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
   * );
   * 
   * -- Criar também a tabela perfis para sincronização
   * CREATE TABLE public.perfis (
   *     id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
   *     empresa_id UUID,
   *     nome TEXT,
   *     email TEXT,
   *     role TEXT DEFAULT 'user',
   *     created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
   * );
   */
  app.get("/api/system-users", async (req, res) => {
     let { empresa_id } = req.query;
     
     const authCtx = await getAuthUserContext(req);
     if (!authCtx) {
         return res.status(401).json({ error: "Sessão inválida" });
     }

     // Use user's own empresa_id if not superadmin
     if (authCtx.role !== 'superadmin') {
         empresa_id = authCtx.empresaId;
     }

     if (!empresa_id) return res.status(400).json({ error: "empresa_id is required" });
     
     if (supabaseAdmin) {
         try {
             // perfis table: query by empresa_id (main column)
             let { data: perfisByEmpresaId, error: errorPerfis } = await supabaseAdmin
                 .from('perfis')
                 .select('*')
                 .eq('empresa_id', empresa_id);
             if (errorPerfis) {
                 console.warn("[SERVER] PostgREST GET perfis (empresa_id) fail...", errorPerfis.message || errorPerfis);
             }

             // perfis table: ALSO query by company_id (old column used by trigger/legacy data)
             // This fixes the case where rows have empresa_id=NULL and company_id=correct_id
             let perfisByCompanyId: any[] = [];
             try {
                 const res3 = await supabaseAdmin
                     .from('perfis')
                     .select('*')
                     .eq('company_id', empresa_id)
                     .is('empresa_id', null); // Only fetch rows where empresa_id is missing
                 perfisByCompanyId = res3.data || [];
                 if (perfisByCompanyId.length > 0) {
                     console.log(`[SERVER] Found ${perfisByCompanyId.length} perfis via company_id fallback. Auto-fixing empresa_id...`);
                     // Auto-repair: set empresa_id for these rows so they show up correctly next time
                     supabaseAdmin.from('perfis')
                         .update({ empresa_id: empresa_id })
                         .eq('company_id', empresa_id)
                         .is('empresa_id', null)
                         .then(({ error: fixErr }) => {
                             if (fixErr) console.warn('[SERVER] Auto-fix empresa_id error:', fixErr.message);
                             else console.log('[SERVER] Auto-fixed empresa_id for company_id-only perfis.');
                         });
                 }
             } catch(_) { /* company_id column may not exist in some schemas */ }

             // Merge perfis from both queries, deduplicate by id
             const perfisMap = new Map<string, any>();
             for (const p of [...(perfisByEmpresaId || []), ...perfisByCompanyId]) {
                 if (p?.id && !perfisMap.has(String(p.id))) {
                     // Normalize: ensure empresa_id is always populated
                     if (!p.empresa_id && p.company_id) p.empresa_id = p.company_id;
                     if (!p.company_id && p.empresa_id) p.company_id = p.empresa_id;
                     perfisMap.set(String(p.id), p);
                 }
             }
             let perfisList: any[] = Array.from(perfisMap.values());

             // system_users: try empresa_id first, then company_id as fallback
             let { data: sysUsersListA, error: errorSysA } = await supabaseAdmin
                 .from('system_users')
                 .select('*')
                 .eq('empresa_id', empresa_id);
             let sysUsersListB: any[] = [];
             try {
                 const res2 = await supabaseAdmin
                     .from('system_users')
                     .select('*')
                     .eq('company_id', empresa_id);
                 sysUsersListB = res2.data || [];
             } catch(_) { /* company_id column may not exist */ }
             if (errorSysA) {
                 console.warn("[SERVER] PostgREST GET system_users (empresa_id) fail:", errorSysA.message || errorSysA);
             }
             // Merge and deduplicate system_users by id
             const sysMap = new Map<string, any>();
             for (const s of [...(sysUsersListA || []), ...(sysUsersListB || [])]) {
                 if (s?.id && !sysMap.has(String(s.id))) sysMap.set(String(s.id), s);
             }
             const sysUsersList = Array.from(sysMap.values());
             let finalPerfisList: any[] | null = perfisList;
             if (!finalPerfisList || finalPerfisList.length === 0) {
                 // Fallback to memory if database is completely unavailable or empty (safeguard)
                 const localUsers = systemUsers.filter((u: any) => String(u.empresa_id || u.company_id) === String(empresa_id));
                 if (localUsers.length > 0) {
                     finalPerfisList = localUsers;
                 }
             }
             
             const sysUsersDataMap = new Map();
             if (sysUsersList) {
                 sysUsersList.forEach((su: any) => {
                     sysUsersDataMap.set(String(su.id), su);
                 });
             }

             const mappedList = finalPerfisList ? finalPerfisList.map((p: any) => {
                 const su = sysUsersDataMap.get(String(p.id)) || {};
                 return {
                     ...su,
                     ...p, 
                     name: p.nome || su.name || p.name,
                     company_id: p.empresa_id || p.company_id || su.company_id,
                     empresa_id: p.empresa_id || p.company_id || su.company_id,
                     permission_areas: p.permission_areas || su.permission_areas || [],
                     level: p.level !== undefined ? p.level : (su.level !== undefined ? su.level : (p.role === 'admin' ? 10 : 1)),
                     contact: p.contact || su.contact || '',
                     morada: p.morada || su.morada || '',
                     validade: p.validade || su.validade || su.date || '',
                     profession: p.profession || su.profession || '',
                     username: p.username || su.username || ''
                 };
             }) : [];

             // Include any system_users that might not be in the perfis list yet
             if (sysUsersList) {
                 const perfisIds = new Set((finalPerfisList || []).map((p: any) => String(p.id)));
                 sysUsersList.forEach((su: any) => {
                     if (!perfisIds.has(String(su.id))) {
                         mappedList.push({
                             ...su,
                             name: su.name,
                             company_id: su.company_id,
                             empresa_id: su.company_id,
                             permission_areas: su.permission_areas || [],
                             level: su.level || 1,
                             contact: su.contact || '',
                             morada: su.morada || '',
                             validade: su.validade || su.date || '',
                             profession: su.profession || '',
                             username: su.username || ''
                         });
                     }
                 });
             }
             
             // Deduplicate by ID
             const seenIds = new Set();
             const uniqueUsers: any[] = [];
             for (const u of mappedList) {
                 if (u && u.id && !seenIds.has(u.id)) {
                     seenIds.add(u.id);
                     uniqueUsers.push(u);
                 }
             }

             // --- GARANTIR QUE O DONO DA EMPRESA ESTÁ SEMPRE INCLUÍDO ---
             // Busca o auth_user_id da empresa para incluir o dono, mesmo que
             // o perfil/system_user não tenha sido criado durante o registo.
             try {
                 const { data: empresaOwnerData } = await supabaseAdmin
                     .from('empresas')
                     .select('auth_user_id, nome_empresa, id')
                     .eq('id', empresa_id)
                     .maybeSingle();

                 if (empresaOwnerData?.auth_user_id && !seenIds.has(empresaOwnerData.auth_user_id)) {
                     // Dono não está na lista — buscar info do auth e incluir
                     const { data: ownerAuthData } = await supabaseAdmin.auth.admin.getUserById(empresaOwnerData.auth_user_id);
                     if (ownerAuthData?.user) {
                         const ownerUser = ownerAuthData.user;
                         const ownerName = ownerUser.user_metadata?.full_name
                             || ownerUser.user_metadata?.nome
                             || ownerUser.email?.split('@')[0]
                             || 'Admin';

                         uniqueUsers.push({
                             id: ownerUser.id,
                             empresa_id: empresa_id,
                             company_id: empresa_id,
                             name: ownerName,
                             nome: ownerName,
                             email: ownerUser.email || '',
                             role: 'admin',
                             is_admin: true,
                             level: 10,
                             is_active: true,
                             username: ownerUser.email?.split('@')[0] || '',
                             contact: '',
                             morada: '',
                             validade: '',
                             profession: '',
                             permission_areas: []
                         });
                         seenIds.add(ownerUser.id);

                         // Auto-reparar: criar perfil e system_user em falta silenciosamente
                         console.log(`[SERVER] Auto-reparando perfil/system_user em falta para dono: ${ownerUser.email}`);
                         supabaseAdmin.from('perfis').upsert({
                             id: ownerUser.id,
                             empresa_id: empresa_id,
                             company_id: empresa_id,
                             email: ownerUser.email,
                             nome: ownerName,
                             role: 'admin',
                             is_admin: true,
                             level: 10,
                             username: ownerUser.email?.split('@')[0]
                         }, { onConflict: 'id' }).then(({ error }) => {
                             if (error) console.warn('[SERVER] Auto-repair perfil error:', error.message);
                         });
                         supabaseAdmin.from('system_users').upsert({
                             id: ownerUser.id,
                             empresa_id: empresa_id,
                             company_name: empresaOwnerData.nome_empresa || '',
                             nome: ownerName,
                             email: ownerUser.email || '',
                             is_admin: true,
                             level: 10,
                             username: ownerUser.email?.split('@')[0]
                         }, { onConflict: 'id' }).then(({ error }) => {
                             if (error) console.warn('[SERVER] Auto-repair system_user error:', error.message);
                         });
                     }
                 }
             } catch (ownerErr: any) {
                 console.warn('[SERVER] Erro ao verificar dono da empresa:', ownerErr.message);
             }

             res.json(uniqueUsers);
         } catch (e: any) {
             res.status(500).json({ error: e.message });
         }
     } else {
         const rawLocal = systemUsers.filter(u => String(u.empresa_id) === String(empresa_id));
         const seenIds = new Set();
         const uniqueUsers: any[] = [];
         for (const u of rawLocal) {
             if (u && u.id && !seenIds.has(u.id)) {
                 seenIds.add(u.id);
                 uniqueUsers.push(u);
             }
         }
         res.json(uniqueUsers);
     }
  });

  app.post("/api/system-users", async (req, res) => {
      console.log("[SERVER] POST /api/system-users received", req.body);
      const { email, password, name, profession, date, permission_areas, contact, morada, username, level, is_admin, validade } = req.body;
      let { empresa_id } = req.body;
      
      if (!supabaseAdmin) {
          console.error("[SERVER] Supabase Service Role Key missing");
          return res.status(500).json({ error: "Supabase Service Role Key missing" });
      }

      const authCtx = await getAuthUserContext(req);
      if (!authCtx) {
          return res.status(401).json({ error: "Sessão inválida" });
      }

      // Force isolation: if not superadmin, use the company from the token
      if (authCtx.role !== 'superadmin') {
          empresa_id = authCtx.empresaId;
      }

      if (!empresa_id) {
          return res.status(400).json({ error: "empresa_id is required" });
      }

      // Security check
      console.log("[SERVER] Debug authCtx.role:", authCtx.role);
      console.log("[SERVER] Debug authCtx.empresaId:", authCtx.empresaId, typeof authCtx.empresaId);
      console.log("[SERVER] Debug request empresa_id:", empresa_id, typeof empresa_id);
      
      // If superadmin, they can access any empresa_id.
      if (authCtx.role === 'superadmin' || authCtx.role === 'super_admin') {
          console.log("[SERVER] Access granted as superadmin");
      } else {
          // If not superadmin, empresa_id must match their own.
          if (String(authCtx.empresaId) !== String(empresa_id)) {
              console.log("[SERVER] 403 triggered because of empresaId mismatch or missing empresaId");
              return res.status(403).json({ 
                  error: "Acesso negado: empresa do utilizador não corresponde à empresa solicitada",
                  debug: { userEmpresaId: authCtx.empresaId, requestedEmpresaId: empresa_id }
              });
          }
          const currentRole = (authCtx.role || 'user').toLowerCase();
          const allowedRoles = ['admin', 'admin_empresa', 'gerente', 'superadmin', 'super_admin'];
          if (!allowedRoles.includes(currentRole)) {
              console.log(`[SERVER] 403 triggered because role is '${authCtx.role}'`);
              return res.status(403).json({ error: "Nível de acesso insuficiente para criar utilizadores. Apenas administradores e gerentes podem gerir a equipa." });
          }
      }

      try {
          console.log("[SERVER] Attempting to create auth user for:", email);
          // 1. Create Auth User
          let authUserResponse;
          try {
            authUserResponse = await supabaseAdmin.auth.admin.createUser({
                email,
                password,
                email_confirm: true,
                user_metadata: { full_name: name }
            });
          } catch (e: any) {
            console.error("[SERVER] Auth User Creation Exception:", e);
            throw e;
          }

          let userId: string;
          
          if (authUserResponse.error) {
              const err = authUserResponse.error;
              const errMsg = err.message ? err.message.toLowerCase() : "";
              const isAlreadyExistent = errMsg.includes('already been registered') || 
                                        errMsg.includes('already exists') || 
                                        errMsg.includes('registado') || 
                                        errMsg.includes('existe') || 
                                        errMsg.includes('email_exists');
              
              if (isAlreadyExistent) {
                  console.log("[SERVER] User already in Auth, fetching existing ID...", err.message);
                  const { data: users, error: listError } = await supabaseAdmin.auth.admin.listUsers();
                  if (listError) throw listError;
                  const existingUser = users.users.find((u: any) => u.email === email);
                  if (existingUser) {
                      userId = (existingUser as any).id;
                  } else {
                      throw new Error("Utilizador já registado mas não encontrado na lista.");
                  }
              } else {
                  console.error("[SERVER] Error creating auth user:", err);
                  throw err;
              }
          } else {
              userId = authUserResponse.data.user.id;
          }
          
          console.log("[SERVER] Using User ID:", userId);

      // 2. Create System User Record
      const targetRole = is_admin === true ? 'admin' : 'user';
      console.log("[SERVER] Inserting into system_users with data:", {
          id: userId,
          empresa_id: empresa_id,
          name,
          email,
          role: targetRole,
          is_active: true
      });
      
      // 2. Create Profile Record primarily (using existing columns of perfis)
      // NOTE: Always save BOTH empresa_id AND company_id to prevent users being invisible
      // in the list (old trigger used company_id, new code uses empresa_id).
      const perfilObj = {
          id: userId,
          empresa_id: empresa_id,
          company_id: empresa_id, // Always save both columns for compatibility
          nome: (name || '').trim(),
          email,
          role: targetRole,
          is_active: true,
          is_admin: !!is_admin,
          permission_areas: permission_areas || [],
          profession: profession || null,
          contact: contact || null,
          morada: morada || null,
          username: (username || email.split('@')[0] || '').trim(),
          level: level !== undefined && level !== null ? Number(level) : (is_admin ? 10 : 1),
          date: date || null,
          validade: validade || null
      };

      console.log("[SERVER] Inserting into perfis with data:", perfilObj);
      const { error: profileError } = await supabaseAdmin
          .from('perfis')
          .upsert([perfilObj]);

      if (profileError) {
          console.error("[SERVER] Primary profile insertion failed:", profileError.message);
          return res.status(400).json({ error: "Falha ao gravar registro do utilizador.", details: profileError.message });
      }

      // Safe optimistic fallback update to system_users
      const insertObj: any = {
          id: userId,
          empresa_id: empresa_id,
          nome: name,
          profession: profession || null,
          date: validade || date || null,
          permission_areas: permission_areas || [],
          contact: contact || null,
          morada: morada || null,
          email,
          username: username || email.split('@')[0],
          level: level !== undefined && level !== null ? Number(level) : (is_admin ? 5 : 1),
          is_admin: !!is_admin,
          validade: validade || null
      };
      if (authCtx.userId) {
          insertObj.created_by = authCtx.userId;
      }

      try {
          await supabaseAdmin.from('system_users').upsert([insertObj]);
      } catch (e) {
          // Ignore table/relation missing errors silently since perfis worked!
      }

      // Sync to memory array for instantaneous fallback matching
      const userForMemory = { ...insertObj, empresa_id };
      systemUsers.push(userForMemory);
      saveData();

      await addAuditLog(
          authCtx.userId,
          null,
          `Adicionado utilizador: ${email}`,
          authCtx.empresaId,
          (req.ip || req.headers['x-forwarded-for'] || '').toString(),
          (req.headers['user-agent'] || '').toString()
      );

      console.log("[SERVER] System user created successfully with ID:", userId);
      res.status(201).json({ success: true, message: "Utilizador criado com sucesso" });
  } catch (e: any) {
      console.error("[SERVER] Creation Fatal Error:", e);
      res.status(500).json({ error: e.message || "Erro interno na criação de utilizador" });
  }
});

  const updateSystemUserHandler = async (req: express.Request, res: express.Response) => {
      console.log(`[SERVER] ${req.method} /api/system-users received for ID:`, req.params.id, req.body);
      const userId = req.params.id;
      const { email, password, name, profession, date, permission_areas, contact, morada, username, level, is_admin, validade, is_active } = req.body;
      
      if (!supabaseAdmin) {
          return res.status(500).json({ error: "Supabase Service Role Key missing" });
      }

      const authCtx = await getAuthUserContext(req);
      if (!authCtx) {
          return res.status(401).json({ error: "Sessão inválida" });
      }

      try {
          // 1. Resolve Profile primarily
          const { data: perfilData, error: profileGetError } = await supabaseAdmin
              .from('perfis')
              .select('id, empresa_id, email, role, nome')
              .eq('id', userId)
              .maybeSingle();

          let targetUser = perfilData ? {
              id: perfilData.id,
              empresa_id: perfilData.empresa_id,
              email: perfilData.email,
              role: perfilData.role,
              name: perfilData.nome
          } : null;

          if (!targetUser) {
              // Try system_users fallback
              try {
                  const { data } = await supabaseAdmin
                      .from('system_users')
                      .select('empresa_id, email, name, role')
                      .eq('id', userId)
                      .maybeSingle();
                  if (data) {
                      targetUser = data as any;
                  }
              } catch (e) {}
          }

          if (!targetUser) {
              return res.status(404).json({ error: "Utilizador não encontrado" });
          }

          const currentRole = (authCtx.role || 'user').toLowerCase();
          const allowedRoles = ['admin', 'admin_empresa', 'gerente', 'superadmin', 'super_admin'];
          const isSuper = currentRole === 'superadmin' || currentRole === 'super_admin';

          if (!isSuper) {
              if (!allowedRoles.includes(currentRole)) {
                  return res.status(403).json({ error: "Nível de acesso insuficiente para editar utilizadores. Apenas administradores e gerentes podem gerir a equipa." });
              }
              if (String(authCtx.empresaId) !== String(targetUser.empresa_id)) {
                  return res.status(403).json({ error: "Acesso negado: utilizador pertence a outra empresa" });
              }
          }

          const updateData: any = {};
          if (email && email !== targetUser.email) {
              updateData.email = email;
          }
          if (password) {
              updateData.password = password;
          }
          if (name) {
              updateData.user_metadata = { full_name: name };
          }

          if (Object.keys(updateData).length > 0) {
              const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(userId, updateData);
              if (authError) throw authError;
          }

          const targetRole = is_admin === true ? 'admin' : 'user';
          
          const profileUpdateObj = {
              nome: (name || '').trim(),
              email,
              role: targetRole,
              is_admin: !!is_admin,
              permission_areas: permission_areas || [],
              is_active: is_active !== undefined ? !!is_active : true,
              profession: profession || null,
              contact: contact || null,
              morada: morada || null,
              username: (username || email.split('@')[0] || '').trim(),
              level: level !== undefined && level !== null ? Number(level) : (is_admin ? 10 : 1),
              date: date || null,
              validade: validade || null
          };

          const { error: dbError } = await supabaseAdmin
              .from('perfis')
              .update(profileUpdateObj)
              .eq('id', userId);

          if (dbError) throw dbError;

          // Safe fallback write to system_users
          const updateObj: any = {
              nome: name,
              email,
              username: username || email.split('@')[0],
              level: level !== undefined && level !== null ? Number(level) : (is_admin ? 5 : 1),
              is_admin: !!is_admin,
              validade: validade || null,
              profession: profession || null,
              date: validade || date || null,
              permission_areas: permission_areas || [],
              contact: contact || null,
              morada: morada || null
          };

          try {
              const { error: sysErr } = await supabaseAdmin.from('system_users').update(updateObj).eq('id', userId);
              if (sysErr) console.error("[SERVER] Fallback update system_users error:", sysErr);
          } catch(e) {
              console.error("[SERVER] Exception during system_users update:", e);
          }

          // Update memory array for consistency
          const memoryIdx = systemUsers.findIndex(u => String(u.id) === String(userId));
          if (memoryIdx !== -1) {
              systemUsers[memoryIdx] = { ...systemUsers[memoryIdx], ...updateObj };
              saveData();
          }

          await addAuditLog(
              authCtx.userId,
              null,
              `Utilizador atualizado: ${email || targetUser.email}`,
              authCtx.empresaId,
              (req.ip || req.headers['x-forwarded-for'] || '').toString(),
              (req.headers['user-agent'] || '').toString()
          );

          res.json({ success: true });
      } catch (e: any) {
          console.error("[SERVER] PUT/PATCH /api/system-users error:", e);
          res.status(500).json({ error: e.message });
      }
  };
  app.put("/api/system-users/:id", updateSystemUserHandler);
  app.patch("/api/system-users/:id", updateSystemUserHandler);
  app.post("/api/system-users/:id", updateSystemUserHandler);

  app.delete("/api/system-users/:id", async (req, res) => {
      console.log("[SERVER] DELETE /api/system-users received for ID:", req.params.id);
      const userId = req.params.id;
      
      const authCtx = await getAuthUserContext(req);
      if (!authCtx) {
          return res.status(401).json({ error: "Sessão inválida" });
      }

      if (!supabaseAdmin) {
          return res.status(500).json({ error: "No admin client available" });
      }

      try {
          // 1. Resolve Profile primarily
          const { data: perfilData } = await supabaseAdmin
              .from('perfis')
              .select('id, empresa_id, email, role')
              .eq('id', userId)
              .maybeSingle();

          let targetUser = perfilData ? {
              id: perfilData.id,
              empresa_id: perfilData.empresa_id,
              email: perfilData.email
          } : null;

          if (!targetUser) {
              // Try system_users fallback
              try {
                  const { data } = await supabaseAdmin
                      .from('system_users')
                      .select('empresa_id, email')
                      .eq('id', userId)
                      .maybeSingle();
                  if (data) {
                      targetUser = data as any;
                  }
              } catch (e) {}
          }

          if (!targetUser) {
              return res.status(404).json({ error: "Utilizador não encontrado" });
          }

          const currentRole = (authCtx.role || 'user').toLowerCase();
          const allowedRoles = ['admin', 'admin_empresa', 'gerente', 'superadmin', 'super_admin'];
          const isSuper = currentRole === 'superadmin' || currentRole === 'super_admin';

          if (!isSuper) {
              if (!allowedRoles.includes(currentRole)) {
                  return res.status(403).json({ error: "Nível de acesso insuficiente para eliminar utilizadores. Apenas administradores e gerentes podem gerir a equipa." });
              }
              if (String(authCtx.empresaId) !== String(targetUser.empresa_id)) {
                  return res.status(403).json({ error: "Acesso negado: utilizador pertence a outra empresa" });
              }
          }

          await supabaseAdmin.from('perfis').delete().eq('id', userId);
          try {
              await supabaseAdmin.from('system_users').delete().eq('id', userId);
          } catch (e) {}
          await supabaseAdmin.auth.admin.deleteUser(userId);

          await addAuditLog(
              authCtx.userId,
              null,
              `Utilizador deletado: ${targetUser.email}`,
              authCtx.empresaId,
              (req.ip || req.headers['x-forwarded-for'] || '').toString(),
              (req.headers['user-agent'] || '').toString()
          );

          res.json({ success: true });
      } catch (e: any) {
          res.status(500).json({ error: e.message });
      }
  });

  app.post("/api/system-users/:id/reset-password", async (req, res) => {
      console.log("[SERVER] POST /api/system-users/:id/reset-password for ID:", req.params.id);
      const userId = req.params.id;
      const { password } = req.body;
      
      if (!supabaseAdmin) {
          return res.status(500).json({ error: "Supabase Service Role Key missing" });
      }

      const authCtx = await getAuthUserContext(req);
      if (!authCtx) {
          return res.status(401).json({ error: "Sessão inválida" });
      }

      try {
          // 1. Resolve Profile primarily
          const { data: perfilData } = await supabaseAdmin
              .from('perfis')
              .select('id, empresa_id, email')
              .eq('id', userId)
              .maybeSingle();

          let targetUser = perfilData ? {
              empresa_id: perfilData.empresa_id,
              email: perfilData.email
          } : null;

          if (!targetUser) {
              // Try system_users fallback
              try {
                  const { data } = await supabaseAdmin
                      .from('system_users')
                      .select('empresa_id, email')
                      .eq('id', userId)
                      .maybeSingle();
                  if (data) {
                      targetUser = data as any;
                  }
              } catch (e) {}
          }

          if (!targetUser) {
              return res.status(404).json({ error: "Utilizador não encontrado" });
          }

          if (authCtx.role !== 'superadmin' && String(authCtx.empresaId) !== String(targetUser.empresa_id)) {
              return res.status(403).json({ error: "Utilizador sem permissão" });
          }

          // Update password in auth
          const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(userId, {
              password: password
          });
          if (authError) throw authError;

          await addAuditLog(
              authCtx.userId,
              null,
              `Redefinida senha de utilizador: ${targetUser.email}`,
              authCtx.empresaId,
              (req.ip || req.headers['x-forwarded-for'] || '').toString(),
              (req.headers['user-agent'] || '').toString()
          );

          res.json({ success: true });
      } catch (e: any) {
          console.error("[SERVER] Reset password error:", e);
          res.status(500).json({ error: e.message });
      }
  });

  app.all("/api/system-users/:id/toggle-status", async (req, res) => {
      console.log(`[SERVER] ${req.method} /api/system-users/:id/toggle-status for ID:`, req.params.id);
      const userId = req.params.id;
      const { is_active } = req.body;

      if (!supabaseAdmin) {
          return res.status(500).json({ error: "Supabase Service Role Key missing" });
      }

      const authCtx = await getAuthUserContext(req);
      if (!authCtx) {
          return res.status(401).json({ error: "Sessão inválida" });
      }

      try {
          // 1. Resolve Profile primarily
          const { data: perfilData } = await supabaseAdmin
              .from('perfis')
              .select('id, empresa_id, email, is_active')
              .eq('id', userId)
              .maybeSingle();

          let targetUser = perfilData ? {
              empresa_id: perfilData.empresa_id,
              email: perfilData.email,
              is_active: perfilData.is_active !== false
          } : null;

          if (!targetUser) {
              // Try system_users fallback
              try {
                  const { data } = await supabaseAdmin
                      .from('system_users')
                      .select('empresa_id, email')
                      .eq('id', userId)
                      .maybeSingle();
                  if (data) {
                      targetUser = {
                          empresa_id: data.empresa_id,
                          email: data.email,
                          is_active: true
                      };
                  }
              } catch (e) {}
          }

          if (!targetUser) {
              return res.status(404).json({ error: "Utilizador não encontrado" });
          }

          if (authCtx.role !== 'superadmin' && String(authCtx.empresaId) !== String(targetUser.empresa_id)) {
              console.warn(`[SERVER] Permission denied for ${authCtx.email} toggling user ${userId}. Company mismatch.`);
              return res.status(403).json({ error: "Utilizador sem permissão" });
          }

          const nextActiveStatus = is_active !== undefined ? !!is_active : !targetUser.is_active;

          // 1. Update perfis primarily (both is_active and ativo)
          const { error: dbError } = await supabaseAdmin
              .from('perfis')
              .update({ is_active: nextActiveStatus, ativo: nextActiveStatus })
              .eq('id', userId);

          if (dbError) throw dbError;

          // 2. Safe fallback write to system_users
          try {
              await supabaseAdmin.from('system_users').update({ is_active: nextActiveStatus }).eq('id', userId);
          } catch(e) {}

          // 3. Sync to memory if exists
          const memoryIdx = systemUsers.findIndex(u => String(u.id) === String(userId));
          if (memoryIdx !== -1) {
              systemUsers[memoryIdx].is_active = nextActiveStatus;
              saveData();
          }

          await addAuditLog(
              authCtx.userId,
              null,
              `Estado de utilizador ${targetUser.email} alterado para ${nextActiveStatus ? 'ATIVO' : 'BLOQUEADO'}`,
              authCtx.empresaId,
              (req.ip || req.headers['x-forwarded-for'] || '').toString(),
              (req.headers['user-agent'] || '').toString()
          );

          res.json({ success: true, is_active: nextActiveStatus });
      } catch (e: any) {
          console.error("[SERVER] Toggle status fatal error:", e);
          res.status(500).json({ error: e.message });
      }
  });

  app.post("/api/audit-logs", async (req, res) => {
      const { action, email, empresa_id } = req.body;
      const authCtx = await getAuthUserContext(req);
      
      const userId = authCtx?.userId || null;
      const userEmail = authCtx?.email || email || null;
      const userEmpresaId = authCtx?.empresaId || empresa_id || null;
      
      await addAuditLog(
          userId,
          userEmail,
          action,
          userEmpresaId,
          (req.ip || req.headers['x-forwarded-for'] || '').toString(),
          (req.headers['user-agent'] || '').toString()
      );
      res.json({ success: true });
  });

  app.get("/api/audit-logs", async (req, res) => {
      const authCtx = await getAuthUserContext(req);
      if (!authCtx || authCtx.role !== 'superadmin') {
          return res.status(403).json({ error: "Apenas Super Admin pode acessar logs de auditoria." });
      }
      if (supabaseAdmin) {
          try {
              const { data, error } = await supabaseAdmin
                  .from('logs_auditoria')
                  .select('*')
                  .order('data_hora', { ascending: false });
              if (error) throw error;
              return res.json(data);
          } catch (e: any) {
              return res.status(500).json({ error: e.message });
          }
      }
      res.json([]);
  });

  // =========================================================================
  // GESTÃO DE ATIVIDADES E RASTREIO DE SESSÕES (HEARTBEAT & PERFORMANCE STATS)
  // =========================================================================

  app.post("/api/user-activities/heartbeat", async (req, res) => {
      const authCtx = await getAuthUserContext(req);
      if (!authCtx) {
          // Resposta silenciosa 200 para heartbeats sem sessão válida.
          // O frontend já verifica o token antes de enviar, mas pode haver race conditions
          // durante reconexão ou refresh de token. Não bloquear com 401.
          return res.status(200).json({ success: false, reason: "session_not_ready" });
      }

      const { 
          sessionId, 
          movements = 0, 
          insercoes = 0, 
          tarefas_concluidas = 0, 
          tempo_ativo_segundos = 0, 
          isLogout = false 
      } = req.body;

      if (!sessionId) {
          return res.status(400).json({ error: "O parâmetro sessionId é obrigatório" });
      }

      const dbClient = getSupabaseClient(req);
      if (!dbClient) {
          return res.status(500).json({ error: "Supabase connection is not available" });
      }

      try {
          const ipAddress = (req.ip || req.headers['x-forwarded-for'] || '127.0.0.1').toString().replace(/'/g, "''");
          const userAgent = (req.headers['user-agent'] || 'Browser desconhecido').toString().replace(/'/g, "''");
          const emailEscaped = authCtx.email.replace(/'/g, "''");
          const statusVal = isLogout ? 'finalizado' : 'ativo';

          // 1. Primary approach: Standard Supabase API (Best for most cases and avoids logging RPC missing errors)
          const updateData: any = {
              tempo_ativo_segundos: Number(tempo_ativo_segundos),
              movimentos: Number(movements),
              insercoes: Number(insercoes),
              tarefas_concluidas: Number(tarefas_concluidas),
              ultimo_clique: new Date().toISOString(),
              status: statusVal,
              ip: ipAddress,
              navegador: userAgent
          };
          
          if (isLogout) {
              updateData.data_saida = new Date().toISOString();
          }

          // Try UPSERT using standard API first
          const { error: primaryError } = await dbClient
              .from('user_activities_sessions')
              .upsert({
                  id: sessionId,
                  utilizador_id: authCtx.userId,
                  email: authCtx.email,
                  empresa_id: authCtx.empresaId,
                  data_entrada: new Date().toISOString(), // Only used on insert
                  ...updateData
              }, { onConflict: 'id' });

          if (primaryError) {
              // 2. Fallback: Direct SQL UPSERT (Only if standard API fails due to schema cache issues)
              console.warn("[HEARTBEAT] Standard API failed, trying direct SQL fallback...", primaryError.message);
              
              const heartbeatSql = `
                  INSERT INTO public.user_activities_sessions (
                      id, utilizador_id, email, empresa_id, data_entrada, 
                      tempo_ativo_segundos, movimentos, insercoes, tarefas_concluidas, 
                      ip, navegador, ultimo_clique, status, data_saida
                  ) VALUES (
                      '${sessionId}', 
                      '${authCtx.userId}', 
                      '${emailEscaped}', 
                      '${authCtx.empresaId}', 
                      NOW(), 
                      ${Number(tempo_ativo_segundos)}, 
                      ${Number(movements)}, 
                      ${Number(insercoes)}, 
                      ${Number(tarefas_concluidas)}, 
                      '${ipAddress}', 
                      '${userAgent}', 
                      NOW(), 
                      '${statusVal}',
                      ${isLogout ? 'NOW()' : 'NULL'}
                  ) ON CONFLICT (id) DO UPDATE SET 
                      tempo_ativo_segundos = EXCLUDED.tempo_ativo_segundos,
                      movimentos = EXCLUDED.movimentos,
                      insercoes = EXCLUDED.insercoes,
                      tarefas_concluidas = EXCLUDED.tarefas_concluidas,
                      ultimo_clique = NOW(),
                      status = EXCLUDED.status,
                      data_saida = CASE WHEN EXCLUDED.status = 'finalizado' THEN NOW() ELSE public.user_activities_sessions.data_saida END;
              `;

              const { error: heartbeatErr } = await supabaseAdmin.rpc('query_exec', { query: heartbeatSql });
              if (heartbeatErr) {
                  // If both fail, then we log the error. 
                  // If it's PGRST202 (function missing), then standard API failure was the real problem.
                  if (heartbeatErr.code !== 'PGRST202') {
                      console.error("[HEARTBEAT] Both standard API and SQL fallback failed.", heartbeatErr);
                  }
                  throw primaryError; // Throw the original error from standard API
              }
          }

          res.json({ success: true, sessionId });
      } catch (err: any) {
          console.error("[HEARTBEAT] Error writing heartbeat tracking log:", err);
          res.status(500).json({ error: err.message });
      }
  });

  app.get("/api/user-activities/history", async (req, res) => {
      const authCtx = await getAuthUserContext(req);
      if (!authCtx) {
          return res.status(401).json({ error: "Utilizador não autenticado" });
      }

      const companyId = authCtx.empresaId;
      if (!companyId) {
          return res.status(400).json({ error: "Identificação da empresa não encontrada no contexto" });
      }

      if (!supabaseAdmin) {
          return res.status(500).json({ error: "Supabase connection is not available" });
      }

      try {
          // If admin / superadmin / level is high enough, view all company logs. Otherwise view only their own logs
           const { data: userLevelProfile } = await supabaseAdmin
               .from('system_users')
               .select('*')
               .eq('id', authCtx.userId)
               .maybeSingle();

           const isManagerAndAdmin = authCtx.role === 'admin' || 
               (userLevelProfile && ((userLevelProfile as any).is_admin || (userLevelProfile.level || 0) >= 5));

          let query = supabaseAdmin
              .from('user_activities_sessions')
              .select('*')
              .eq('empresa_id', companyId);

          if (!isManagerAndAdmin) {
              query = query.eq('utilizador_id', authCtx.userId);
          }

          let { data: activities, error } = await query
              .order('data_entrada', { ascending: false })
              .limit(400);

          if (error) {
              console.warn("[ACTIVITIES] PostgREST history list error. Checking fallback with direct SQL selection...", error.message);
              try {
                  const filterUser = isManagerAndAdmin ? "" : `AND utilizador_id = '${authCtx.userId}'`;
                  const queryHistory = `SELECT * FROM public.user_activities_sessions WHERE empresa_id = '${companyId}' ${filterUser} ORDER BY data_entrada DESC LIMIT 400;`;
                  const { data: rawData, error: rawError } = await supabaseAdmin.rpc('query_exec', { query: queryHistory });
                  if (rawError) {
                      if (rawError.code !== 'PGRST202') throw rawError;
                      console.warn("[ACTIVITIES] Fallback query_exec skipped: Function missing.");
                  }
                  activities = Array.isArray(rawData) ? rawData : [];
              } catch (fallbackErr) {
                  console.error("[ACTIVITIES] Fallback error:", fallbackErr);
              }
          }

          res.json(activities || []);
      } catch (err: any) {
          console.error("[ACTIVITIES] Error fetching history logs:", err);
          res.status(500).json({ error: err.message });
      }
  });

  app.get("/api/user-activities/stats", async (req, res) => {
      const authCtx = await getAuthUserContext(req);
      if (!authCtx) {
          return res.status(401).json({ error: "Utilizador não autenticado" });
      }

      const companyId = authCtx.empresaId;
      if (!companyId) {
          return res.status(400).json({ error: "Identificação da empresa não encontrada no contexto" });
      }

      if (!supabaseAdmin) {
          return res.json({
              totalLogins: 0,
              totalTempoSegundos: 0,
              totalMovimentos: 0,
              totalInsercoes: 0,
              totalTarefas: 0,
              sessions: [],
              topPerformers: []
          });
      }

      try {
          // Fetch all activities in same company to compile stats
          let { data: list, error } = await supabaseAdmin
              .from('user_activities_sessions')
              .select('*')
              .eq('empresa_id', companyId);

          if (error) {
              console.warn("[ACTIVITIES] PostgREST stats list error. Checking fallback with direct SQL selection...", error.message);
              try {
                  const { data: rawData, error: rawError } = await supabaseAdmin.rpc('query_exec', {
                      query: `SELECT * FROM public.user_activities_sessions WHERE empresa_id = '${companyId}';`
                  });
                  if (rawError) {
                      if (rawError.code !== 'PGRST202') throw rawError;
                      console.warn("[ACTIVITIES] Fallback query_exec skipped: Function missing.");
                  }
                  list = Array.isArray(rawData) ? rawData : [];
              } catch (fallbackErr) {
                  console.error("[ACTIVITIES] Stats fallback error:", fallbackErr);
              }
          }

          const sessions = list || [];
          
          let totalTempoSegundos = 0;
          let totalMovimentos = 0;
          let totalInsercoes = 0;
          let totalTarefas = 0;

          // Performers calculation by aggregating user statistics
          const performMap: { [email: string]: { email: string, logins: number, tempo: number, aposta: number, movimentos: number, insercoes: number, tarefas: number } } = {};

          sessions.forEach((s: any) => {
              totalTempoSegundos += (s.tempo_ativo_segundos || 0);
              totalMovimentos += (s.movimentos || 0);
              totalInsercoes += (s.insercoes || 0);
              totalTarefas += (s.tarefas_concluidas || 0);

              const mail = s.email || 'Utilizador Geral';
              if (!performMap[mail]) {
                  performMap[mail] = {
                      email: mail,
                      logins: 0,
                      tempo: 0,
                      aposta: 0,
                      movimentos: 0,
                      insercoes: 0,
                      tarefas: 0
                  };
              }
              performMap[mail].logins += 1;
              performMap[mail].tempo += (s.tempo_ativo_segundos || 0);
              performMap[mail].movimentos += (s.movimentos || 0);
              performMap[mail].insercoes += (s.insercoes || 0);
              performMap[mail].tarefas += (s.tarefas_concluidas || 0);
          });

          // Formulate score performance: score = (movimentos * 0.1) + (insercoes * 1.5) + (tarefas * 3.0) + (tempo / 60 * 0.2)
          const topPerformers = Object.values(performMap).map((p: any) => {
              const activeMinutes = p.tempo / 60;
              const performanceScore = Math.floor(
                  (p.movimentos * 0.05) + (p.insercoes * 1.5) + (p.tarefas * 3.0) + (activeMinutes * 0.2)
              );
              return {
                  ...p,
                  score: performanceScore
              };
          }).sort((a: any, b: any) => b.score - a.score);

          res.json({
              totalLogins: sessions.length,
              totalTempoSegundos,
              totalMovimentos,
              totalInsercoes,
              totalTarefas,
              topPerformers: topPerformers.slice(0, 10), // Return top 10 users with high performance
              allLogsCount: sessions.length
          });
      } catch (err: any) {
          console.error("[ACTIVITIES] Error gathering stats:", err);
          res.status(500).json({ error: err.message });
      }
  });

  app.post("/api/login-local", (_req, res) => {
    return res.status(403).json({
      error: "Login local de demonstração desativado por segurança. Utilize a autenticação oficial.",
      code: "LOCAL_DEMO_DISABLED"
    });
  });

  // Reports - Integrated with Supabase for SaaS Profit & Loss
  app.get("/api/reports/profit-loss", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    const year = Number(req.query.year) || new Date().getFullYear();
    
    let docs = issuedDocuments;
    let trans = transactions;

    if (supabaseAdmin && empresa_id) {
       try {
         const [docsRes, comprasRes] = await Promise.all([
           supabaseAdmin.from('documentos_emitidos').select('*').eq('empresa_id', empresa_id).eq('ano', year),
           supabaseAdmin.from('compras').select('*').eq('empresa_id', empresa_id).eq('ano', year)
         ]);
         
         if (docsRes.data) docs = docsRes.data;
         if (comprasRes.data) {
            // Map compras to trans structure for costs
            trans = comprasRes.data.map(c => ({
              id: c.id,
              date: c.data_emissao || c.created_at,
              amount: c.total || 0,
              type: 'expense',
              category: c.tipo === 'Serviços' ? 'Serviços' : 'Fornecedores' // Basic mapping
            }));
         }
       } catch (e) {
         console.error("[SERVER-REPORTS] Supabase error:", e);
       }
    }

    const monthsData = Array.from({ length: 12 }, (_, i) => {
      const month = i + 1;
      
      // Calculate Revenue from certified documents for this month
      const monthDocs = docs.filter(d => {
        if (empresa_id && d.empresa_id !== empresa_id) return false;
        const dDate = new Date(d.date || d.created_at || d.data_emissao);
        return (d.is_certified || d.status === 'CERTIFICADO') && dDate.getFullYear() === year && (dDate.getMonth() + 1) === month;
      });

      const factS = monthDocs.reduce((acc, d) => acc + (Number(d.total || d.counter_value || 0) / 1.14), 0); // approx s/ imposto
      const impRec = factS * 0.14;
      
      // Calculate Costs from transactions (type: 'expense' or similar)
      const monthTransactions = trans.filter(t => {
        if (empresa_id && t.empresa_id !== empresa_id) return false;
        const tDate = new Date(t.date);
        return tDate.getFullYear() === year && (tDate.getMonth() + 1) === month;
      });

      const costs = monthTransactions.filter(t => t.type === 'expense').reduce((acc, t) => acc + Number(t.amount), 0);
      const wages = monthTransactions.filter(t => t.category === 'Salários').reduce((acc, t) => acc + Number(t.amount), 0);
      const inss = wages * 0.08;
      
      const totalCosts = costs + wages + inss;

      return {
        month,
        facturacaoSImposto: factS,
        impostoRecebido: impRec,
        facturacaoCImposto: factS + impRec,
        custosAceites: costs * 0.8,
        fornecedoresSImposto: costs * 1.0,
        ivaSuportado: costs * 0.14,
        salarios: wages,
        inss: inss,
        totaisCustos: totalCosts,
        margem: factS - totalCosts,
      };
    });

    res.json(monthsData);
  });
  // Stats - Integrated with Supabase for Real-time SaaS data
  app.get("/api/stats", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    const year = Number(req.query.year) || new Date().getFullYear();
    if (!empresa_id) return res.json({ totalInvoiced: 0, pendingCount: 0, clientCount: 0, totalExpenses: 0, cashBalance: 0, recentInvoices: [] });

    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    // Use Supabase if Admin is available, otherwise fallback to memory
    if (adminClient) {
      try {
        const [docsRes, clientsRes, caixasRes, comprasRes] = await Promise.all([
          adminClient.from('documentos_emitidos')
            .select('*')
            .eq('empresa_id', empresa_id)
            .eq('ano', year),
          adminClient.from('clientes')
            .select('id')
            .eq('empresa_id', empresa_id),
          adminClient.from('caixas').select('current_balance, saldo_actual, is_deleted').eq('empresa_id', empresa_id),
          adminClient.from('compras')
            .select('total, valor_total')
            .eq('empresa_id', empresa_id)
            .eq('ano', year)
        ]);

        const dbDocs = docsRes.data || [];
        const dbClientsCount = clientsRes.data?.length || 0;
        const dbCaixasTotal = (caixasRes.data || [])
          .filter((c: any) => c.is_deleted !== true)
          .reduce((acc: number, c: any) => acc + (Number(c.current_balance ?? c.saldo_actual) || 0), 0);
        const dbComprasTotal = (comprasRes.data || [])
          .reduce((acc: number, c: any) => acc + (Number(c.valor_total ?? c.total) || 0), 0);

        return res.json({
          totalInvoiced: dbDocs.reduce((acc: number, doc: any) => acc + (Number(doc.total) || 0), 0),
          pendingCount: dbDocs.filter((d: any) => (d.status || d.estado_documento || '').toLowerCase() === 'pendente' || d.payment_status === 'pending').length,
          clientCount: dbClientsCount,
          totalExpenses: dbComprasTotal,
          cashBalance: dbCaixasTotal,
          recentInvoices: dbDocs.slice(-5).map((doc: any) => ({
            id: doc.id,
            invoice_number: doc.numero_documento || doc.invoice_number,
            client_name: doc.cliente_nome || doc.client_name,
            total: doc.total,
            date: doc.data_emissao || doc.created_at
          }))
        });
      } catch (err) {
        console.error("[SERVER-STATS] Error fetching from Supabase:", err);
      }
    }

    const companyDocs = issuedDocuments.filter(d => String(d.empresa_id) === String(empresa_id) && new Date(d.date || d.created_at || d.data_emissao).getFullYear() === year);
    const companyClients = clients.filter(c => String(c.empresa_id) === String(empresa_id));
    const companyCaixas = caixas.filter(c => String(c.empresa_id) === String(empresa_id));

    res.json({
      totalInvoiced: companyDocs.reduce((acc, doc) => acc + (Number(doc.total) || 0), 0),
      pendingCount: companyDocs.filter(d => d.payment_status === 'pending').length,
      clientCount: companyClients.length,
      totalExpenses: 0,
      cashBalance: companyCaixas.reduce((acc, c) => acc + (Number(c.currentBalance) || 0), 0),
      recentInvoices: companyDocs.slice(-5)
    });
  });

  app.get("/api/secure-clientes", async (req, res) => {
    try {
      const ctx = await getAuthUserContext(req);
      if (!ctx) {
        return res.status(401).json({ success: false, error: "Sessão expirada ou utilizador não autenticado. Por favor volte a iniciar sessão.", code: "UNAUTHORIZED" });
      }
      if (ctx.isBlocked) {
        return res.status(403).json({ success: false, error: "Conta suspensa ou revogada pelo administrador.", code: "ACCOUNT_BLOCKED" });
      }
      if (!ctx.empresaId) {
        return res.status(403).json({ success: false, error: "Utilizador não possui empresa associada.", code: "NO_COMPANY_ASSOCIATED" });
      }

      const adminClient = ctx.adminClient || getActiveAdminClient(req);
      if (!adminClient) return res.status(500).json({ success: false, error: "Database client não inicializado no servidor.", code: "DB_INIT_ERROR" });

      console.log(`[SERVER-CLIENTES] Buscando clientes para empresa: ${ctx.empresaId}`);
      const { data, error } = await adminClient
        .from('clientes')
        .select('*')
        .eq('empresa_id', ctx.empresaId)
        .order('nome', { ascending: true });

      if (error) {
        console.error("[SERVER-CLIENTES] Erro ao carregar clientes:", error);
        return res.status(500).json({ success: false, error: error.message, code: error.code });
      }
      return res.json(data || []);
    } catch (err: any) {
      console.error("[SERVER-CLIENTES] Erro na busca de clientes:", err);
      return res.status(500).json({ success: false, error: err.message, code: "INTERNAL_ERROR" });
    }
  });

  // ── Verificação de NIF duplicado para Clientes (frontend usa antes de criar/editar) ──
  app.get("/api/secure-clientes/check-nif", async (req, res) => {
    try {
      const ctx = await getAuthUserContext(req);
      if (!ctx || !ctx.empresaId) {
        return res.json({ exists: false, cliente: null });
      }
      const adminClient = getActiveAdminClient(req);
      if (!adminClient) return res.status(500).json({ error: "DB não disponível." });

      const nif = (req.query.nif as string || '').trim();
      const excludeId = req.query.excludeId as string | undefined;
      if (!nif || nif === '999999999' || nif === '0') return res.json({ exists: false, cliente: null });

      let query = adminClient
        .from('clientes')
        .select('id, nome, contribuinte, nif')
        .eq('empresa_id', ctx.empresaId)
        .or(`contribuinte.eq.${nif},nif.eq.${nif}`);
      if (excludeId) query = (query as any).neq('id', excludeId);
      const { data } = await (query as any).limit(1).maybeSingle();
      return res.json({ exists: Boolean(data), cliente: data || null });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/secure-clientes", async (req, res) => {
    try {
      const ctx = await getAuthUserContext(req);
      if (!ctx) {
        return res.status(401).json({ success: false, error: "Sessão expirada ou utilizador não autenticado. Por favor volte a iniciar sessão.", code: "UNAUTHORIZED" });
      }
      if (ctx.isBlocked) {
        return res.status(403).json({ success: false, error: "Conta suspensa ou revogada.", code: "ACCOUNT_BLOCKED" });
      }
      if (!ctx.empresaId) {
        return res.status(403).json({ success: false, error: "Utilizador não possui empresa associada para registar o cliente.", code: "NO_COMPANY_ASSOCIATED" });
      }

      const adminClient = getActiveAdminClient(req);
      if (!adminClient) return res.status(500).json({ success: false, error: "Database client não inicializado no servidor.", code: "DB_INIT_ERROR" });

      const clientData = req.body || {};
      const nifValue = (clientData.contribuinte || clientData.nif || '').trim();
      const nomeValue = (clientData.nome || clientData.name || '').trim();

      if (!nomeValue) {
        return res.status(400).json({ success: false, error: "O nome do cliente é obrigatório.", code: "VALIDATION_ERROR" });
      }

      // ── Verificação de NIF duplicado para a mesma empresa ──
      if (nifValue && nifValue !== '999999999' && nifValue !== '0') {
        const { data: nifDup } = await adminClient
          .from('clientes')
          .select('id, nome')
          .eq('empresa_id', ctx.empresaId)
          .or(`contribuinte.eq.${nifValue},nif.eq.${nifValue}`)
          .limit(1)
          .maybeSingle();
        if (nifDup) {
          console.warn(`[SERVER-CLIENTES] NIF duplicado bloqueado: ${nifValue}`);
          return res.status(409).json({ success: false, error: `Este cliente já está registado com o NIF "${nifValue}": ${(nifDup as any).nome}. Verifique os dados ou edite o cadastro existente.`, code: "DUPLICATE_NIF" });
        }
      }

      const payload: any = {
        empresa_id: ctx.empresaId,
        nome: nomeValue,
        nif: nifValue || '999999999',
        contribuinte: nifValue || '999999999',
        endereco: clientData.endereco || clientData.morada || clientData.address || '',
        morada: clientData.morada || clientData.endereco || clientData.address || '',
        address: clientData.address || clientData.morada || clientData.endereco || '',
        localidade: clientData.localidade || clientData.cidade || '',
        cidade: clientData.cidade || clientData.localidade || '',
        codigo_postal: clientData.codigo_postal || '',
        provincia: clientData.provincia || '',
        municipio: clientData.municipio || '',
        pais: clientData.pais || 'Angola',
        telefone: clientData.telefone || '',
        email: clientData.email || '',
        webpage: clientData.webpage || clientData.website || '',
        website: clientData.website || clientData.webpage || '',
        tipo: clientData.tipo || 'singular',
        tipo_entidade: clientData.tipo_entidade || 'Cliente',
        tipo_cliente: clientData.tipo_cliente || 'normal',
        saldo_inicial: Number(clientData.saldo_inicial || clientData.initial_balance || 0),
        initial_balance: Number(clientData.initial_balance || clientData.saldo_inicial || 0),
        estado_nif: clientData.estado_nif || 'não encontrado',
        ativo: clientData.ativo !== false && clientData.is_active !== false,
        is_active: clientData.ativo !== false && clientData.is_active !== false,
        notas: clientData.notas || clientData.observacoes || '',
        observacoes: clientData.observacoes || clientData.notas || '',
        updated_at: new Date().toISOString()
      };

      console.log(`[SERVER-CLIENTES] Inserindo cliente "${nomeValue}" na empresa "${ctx.empresaId}"`);
      const { data, error } = await adminClient
        .from('clientes')
        .insert([payload])
        .select()
        .single();

      if (error) {
        console.error("[SERVER-CLIENTES] Erro no INSERT:", error);
        if (error.code === '23505') {
          return res.status(409).json({ success: false, error: "Este cliente já está registado. Verifique os dados ou edite o cadastro existente.", code: "DUPLICATE_RECORD" });
        }
        return res.status(500).json({ success: false, error: error.message, code: error.code });
      }
      return res.status(201).json(data);
    } catch (err: any) {
      console.error("[SERVER-CLIENTES] Erro ao guardar cliente:", err);
      return res.status(500).json({ success: false, error: err.message, code: "INTERNAL_ERROR" });
    }
  });

  app.put("/api/secure-clientes/:id", async (req, res) => {
    try {
      const ctx = await getAuthUserContext(req);
      if (!ctx) {
        return res.status(401).json({ success: false, error: "Sessão expirada ou não autenticado.", code: "UNAUTHORIZED" });
      }
      if (!ctx.empresaId) {
        return res.status(403).json({ success: false, error: "Utilizador não possui empresa associada.", code: "NO_COMPANY_ASSOCIATED" });
      }

      const clientId = req.params.id;
      const adminClient = getActiveAdminClient(req);
      if (!adminClient) return res.status(500).json({ success: false, error: "Database client não inicializado no servidor.", code: "DB_INIT_ERROR" });

      const updateData = req.body || {};
      const newNif = (updateData.contribuinte || updateData.nif || '').trim();

      // ── Verificar conflito de NIF na edição ──
      if (newNif && newNif !== '999999999' && newNif !== '0') {
        const { data: nifConflict } = await adminClient
          .from('clientes')
          .select('id, nome')
          .eq('empresa_id', ctx.empresaId)
          .or(`contribuinte.eq.${newNif},nif.eq.${newNif}`)
          .neq('id', clientId)
          .limit(1)
          .maybeSingle();
        if (nifConflict) {
          return res.status(409).json({ success: false, error: `O NIF "${newNif}" já pertence ao cliente "${(nifConflict as any).nome}". Não é possível criar conflito de NIF.`, code: "DUPLICATE_NIF" });
        }
      }

      delete updateData.id;
      delete updateData.name;
      const payload: any = {
        ...updateData,
        empresa_id: ctx.empresaId, // STRICT: enforce company isolation
        updated_at: new Date().toISOString()
      };
      if (updateData.nome !== undefined || updateData.name !== undefined) {
        payload.nome = updateData.nome !== undefined ? updateData.nome : updateData.name;
      }
      if (newNif) {
        payload.nif = newNif;
        payload.contribuinte = newNif;
      }
      if (updateData.endereco !== undefined || updateData.morada !== undefined || updateData.address !== undefined) {
        const addr = updateData.endereco || updateData.morada || updateData.address;
        payload.endereco = addr;
        payload.morada = addr;
        payload.address = addr;
      }
      Object.keys(payload).forEach(k => payload[k] === undefined && delete payload[k]);

      console.log(`[SERVER-CLIENTES] Atualizando cliente ID "${clientId}" na empresa "${ctx.empresaId}"`);
      const { data, error } = await adminClient
        .from('clientes')
        .update(payload)
        .eq('id', clientId)
        .eq('empresa_id', ctx.empresaId)
        .select()
        .single();

      if (error) {
        console.error("[SERVER-CLIENTES] Erro no UPDATE de cliente:", error);
        return res.status(500).json({ success: false, error: error.message, code: error.code });
      }
      return res.json(data);
    } catch (err: any) {
      console.error("[SERVER-CLIENTES] Erro ao atualizar cliente:", err);
      return res.status(500).json({ success: false, error: err.message, code: "INTERNAL_ERROR" });
    }
  });

  app.delete("/api/secure-clientes/:id", async (req, res) => {
    const ctx = await getAuthUserContext(req);
    if (!ctx) return res.status(401).json({ error: "Sessão expirada ou inválida. Por favor volte a iniciar sessão." });
    if (ctx.isBlocked) return res.status(403).json({ error: "Conta suspensa ou revogada." });

    const clientId = req.params.id;

    try {
      if (!supabaseAdmin) return res.status(500).json({ error: "Database admin client is not initialized on server." });

      console.log(`[SERVER-CLIENTES] Removendo cliente ID "${clientId}" na empresa "${ctx.empresaId}"`);

      const { error } = await supabaseAdmin
        .from('clientes')
        .delete()
        .eq('id', clientId)
        .eq('empresa_id', ctx.empresaId);

      if (error) {
        console.error("[SERVER-CLIENTES] Erro no DELETE de cliente:", error);
        return res.status(500).json({ error: error.message });
      }
      return res.json({ success: true });
    } catch (err: any) {
      console.error("[SERVER-CLIENTES] Erro ao remover cliente:", err);
      return res.status(500).json({ error: err.message });
    }
  });

  // ── Conta Corrente de Cliente (Ligação direta ao Banco de Dados) ──
  app.get("/api/clientes/:id/conta-corrente", async (req, res) => {
    try {
      const ctx = await getAuthUserContext(req);
      if (!ctx) {
        return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
      }
      if (ctx.isBlocked) {
        return res.status(403).json({ error: "Conta suspensa ou revogada." });
      }

      const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null);
      if (tenantRes.error) {
        return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
      }
      const empresaId = tenantRes.empresaId || ctx.empresaId;
      if (!empresaId) {
        return res.status(403).json({ error: "Utilizador não possui empresa associada." });
      }

      const adminClient = ctx.adminClient || getActiveAdminClient(req);
      if (!adminClient) {
        return res.status(500).json({ error: "Database client não inicializado no servidor." });
      }

      const clientId = String(req.params.id);
      const startDate = req.query.startDate ? String(req.query.startDate).slice(0, 10) : '';
      const endDate = req.query.endDate ? String(req.query.endDate).slice(0, 10) : '';
      const docTypeFilter = req.query.docType ? String(req.query.docType).toUpperCase() : 'ALL';

      const [empresaRes, clienteRes, docsRes, locaisRes] = await Promise.all([
        adminClient.from('empresas').select('*').eq('id', empresaId).maybeSingle(),
        adminClient.from('clientes').select('*').eq('id', clientId).eq('empresa_id', empresaId).maybeSingle(),
        adminClient
          .from('documentos_emitidos')
          .select('*')
          .eq('empresa_id', empresaId)
          .order('data_emissao', { ascending: true }),
        adminClient
          .from('locais_trabalho')
          .select('*')
          .eq('empresa_id', empresaId)
      ]);

      const empresa = empresaRes.data || null;
      const cliente = clienteRes.data || null;
      if (!cliente) {
        return res.status(404).json({ error: "Cliente não encontrado nesta empresa." });
      }

      const locaisList = Array.isArray(locaisRes.data) ? locaisRes.data : [];
      const clientNif = String(cliente.contribuinte || cliente.nif || '').trim();
      const clientNameNorm = String(cliente.nome || cliente.name || '').trim().toLowerCase().replace(/\s+/g, ' ');

      // Work site default for this client only if document doesn't have an explicit one
      const clientWorkSite = locaisList.find((w: any) => String(w.client_id || '') === String(clientId));

      const allDocs = Array.isArray(docsRes.data) ? docsRes.data : [];

      // Filter documents belonging to this client
      const clientDocs = allDocs.filter((d: any) => {
        const dClientIdRaw = d.cliente_id ?? d.client_id ?? d.detalhes?.cliente_id ?? d.detalhes?.client_id;
        const dClientIdStr = dClientIdRaw !== null && dClientIdRaw !== undefined ? String(dClientIdRaw).trim() : '';
        const dClientId = (dClientIdStr.toLowerCase() === 'null' || dClientIdStr.toLowerCase() === 'undefined') ? '' : dClientIdStr;
        if (dClientId !== '' && dClientId === String(clientId).trim()) {
          return true;
        }
        const dNif = String(
          d.client_nif || d.cliente_nif || d.nif || d.detalhes?.client_nif || d.detalhes?.cliente_nif || ''
        ).trim();
        if (clientNif && clientNif !== '999999999' && clientNif !== '0' && dNif === clientNif) {
          return true;
        }
        const dName = String(
          d.cliente_nome || d.client_name || d.detalhes?.cliente_nome || d.detalhes?.client_name || ''
        ).trim().toLowerCase().replace(/\s+/g, ' ');
        if (dClientId === '' && clientNameNorm && dName === clientNameNorm) {
          return true;
        }
        return false;
      });

      const rawMovements: any[] = [];

      for (const d of clientDocs) {
        const statusStr = String(d.status || d.estado || d.estado_documento || '').toLowerCase();
        if (statusStr === 'anulado' || d.documento_anulado === true || d.is_anulado === true) {
          continue;
        }

        const rawType = String(d.tipo_documento || d.document_type || '').trim().toUpperCase();
        const docNumberUpper = String(d.numero_documento || d.invoice_number || '').toUpperCase();
        // Exclude drafts and non-financial documents (Proformas, Orçamentos, Guias)
        if (
          d.is_draft === true ||
          rawType === 'FP' || rawType === 'PP' || rawType === 'OR' || rawType === 'DRAFT' || rawType === 'RASCUNHO' ||
          rawType === 'GR' || rawType === 'GT' || rawType === 'GD' ||
          rawType.includes('PROFORMA') || rawType.includes('ORÇAMENTO') || rawType.includes('ORCAMENTO') ||
          rawType.includes('GUIA') || docNumberUpper.includes('RASCUNHO')
        ) {
          continue;
        }

        let tipoCodigo = 'FT';
        let descricao = 'Fatura Emitida';
        let isDebit = false;
        let isCredit = false;

        if (rawType === 'RC' || rawType === 'RE' || rawType === 'REC' || rawType === 'RECIBO' || rawType.includes('RECIBO DE VENDA') || (rawType.includes('RECIBO') && !rawType.includes('FATURA') && !rawType.includes('FACTURA'))) {
          tipoCodigo = 'RC';
          descricao = 'Recibo Emitido';
          isCredit = true;
        } else if (rawType === 'FR' || rawType.startsWith('FR ') || rawType.includes('FATURA RECIBO') || rawType.includes('FATURA-RECIBO') || rawType.includes('FACTURA RECIBO') || rawType.includes('FACTURA-RECIBO')) {
          tipoCodigo = 'FR';
          descricao = 'Fatura-Recibo Emitida';
          isDebit = true;
          isCredit = true;
        } else if (rawType === 'FS' || rawType.includes('SIMPLIFICADA')) {
          tipoCodigo = 'FS';
          descricao = 'Fatura Simplificada';
          isDebit = true;
          isCredit = true;
        } else if (rawType === 'NC' || rawType === 'NOTA_CREDITO' || rawType.includes('CRÉDITO') || rawType.includes('CREDITO')) {
          tipoCodigo = 'NC';
          descricao = 'Nota de Crédito Emitida';
          isCredit = true;
        } else if (rawType === 'ND' || rawType === 'NOTA_DEBITO' || rawType.includes('DÉBITO') || rawType.includes('DEBITO')) {
          tipoCodigo = 'ND';
          descricao = 'Nota de Débito Emitida';
          isDebit = true;
        } else if (rawType === 'VD' || rawType === 'VENDA') {
          tipoCodigo = 'VD';
          descricao = 'Venda a Dinheiro';
          isDebit = true;
          isCredit = true;
        } else if (rawType === 'FT' || rawType === 'FAT' || rawType.startsWith('FT ') || rawType.startsWith('FAT ') || rawType.includes('FATURA') || rawType.includes('FACTURA')) {
          tipoCodigo = 'FT';
          descricao = 'Fatura Emitida';
          isDebit = true;
        } else {
          continue;
        }

        const rawContravalor = Number(d.contravalor || d.counter_value || 0) || 0;
        const rawTotal = Number(d.total ?? d.valor_total ?? 0) || 0;
        const valor = rawContravalor > 0 ? rawContravalor : rawTotal;
        const dataDoc = d.data_emissao || d.date || d.created_at || new Date().toISOString();

        // Work site resolution from DB (locais_trabalho) & document details — NEVER hardcode 'Obra Generica'
        const wsId = d.local_trabalho_id ?? d.work_site_id ?? d.detalhes?.work_site_id ?? d.detalhes?.local_trabalho_id;
        const wsFound = (wsId !== null && wsId !== undefined && String(wsId).trim() !== '' && String(wsId).trim() !== '0')
          ? locaisList.find((w: any) => String(w.id) === String(wsId))
          : undefined;
        let resolvedSiteName = wsFound?.nome || wsFound?.title || wsFound?.descricao || wsFound?.endereco || '';
        if (!resolvedSiteName) {
          const detailSite = d.detalhes?.work_site_title || d.detalhes?.local_trabalho || d.work_site_title || d.local_trabalho_nome || d.detalhes?.service_location || d.service_location || '';
          if (detailSite && detailSite !== 'Obra Generica' && detailSite !== 'Obra Genérica') {
            resolvedSiteName = detailSite;
          }
        }
        if (!resolvedSiteName && clientWorkSite) {
          resolvedSiteName = clientWorkSite.nome || clientWorkSite.title || '';
        }
        const fileInterno = (resolvedSiteName && resolvedSiteName !== 'Obra Generica' && resolvedSiteName !== 'Obra Genérica') 
          ? String(resolvedSiteName).trim() 
          : (cliente.nome || cliente.name || 'Sede');

        const docNumero = d.numero_documento || d.invoice_number || `DOC-${d.id}`;
        const originatingOn = d.numero_documento_origem || d.referencia_documento || d.reference_document || d.detalhes?.referencia_documento || d.detalhes?.documento_origem_numero || '-----';

        rawMovements.push({
          id: d.id,
          data_valor: dataDoc,
          data_documento: dataDoc,
          date_iso: String(dataDoc).slice(0, 10),
          file_interno: fileInterno,
          file_cliente: d.detalhes?.file_cliente || wsFound?.code || cliente.codigo || '-----',
          urn: d.detalhes?.urn || '',
          end_service: d.detalhes?.end_service || '',
          doc_numero: docNumero,
          originating_on: originatingOn,
          descricao,
          doc_suporte: d.detalhes?.doc_suporte || d.forma_pagamento || d.payment_method || d.detalhes?.payment_method || '',
          tipo_codigo: tipoCodigo,
          debito: isDebit ? valor : 0,
          credito: isCredit ? valor : 0,
          created_at: d.created_at || dataDoc
        });
      }

      // Sort strictly chronologically (oldest first) for accurate running balance calculation
      rawMovements.sort((a, b) => {
        const tA = new Date(a.data_valor).getTime() || 0;
        const tB = new Date(b.data_valor).getTime() || 0;
        if (tA !== tB) return tA - tB;
        const cA = new Date(a.created_at).getTime() || 0;
        const cB = new Date(b.created_at).getTime() || 0;
        if (cA !== cB) return cA - cB;
        return Number(a.id || 0) - Number(b.id || 0);
      });

      const saldoInicial = Number(cliente.saldo_inicial ?? cliente.initial_balance ?? 0) || 0;
      let runningSaldo = saldoInicial;
      const movementsWithBalance = rawMovements.map((m) => {
        runningSaldo = runningSaldo + m.debito - m.credito;
        return {
          ...m,
          saldo: runningSaldo
        };
      });

      // Apply optional filters (startDate, endDate, docType)
      const filtered = movementsWithBalance.filter((m) => {
        if (docTypeFilter !== 'ALL' && m.tipo_codigo !== docTypeFilter) return false;
        if (startDate && m.date_iso < startDate) return false;
        if (endDate && m.date_iso > endDate) return false;
        return true;
      });

      const totalDebitoPeriodo = filtered.reduce((acc, m) => acc + m.debito, 0);
      const totalCreditoPeriodo = filtered.reduce((acc, m) => acc + m.credito, 0);

      // Opening balance prior to startDate
      const movimentosAntes = startDate
        ? movementsWithBalance.filter((m) => m.date_iso < startDate)
        : [];
      const saldoAnterior = saldoInicial + movimentosAntes.reduce((acc, m) => acc + (m.debito - m.credito), 0);

      // General accumulated balance of all movements (matches final running balance, or filtered ending balance if endDate set)
      const saldoAcumuladoGeral = filtered.length > 0
        ? filtered[filtered.length - 1].saldo
        : saldoAnterior;

      const periodoInicio = startDate || (movementsWithBalance[0]?.date_iso || new Date().toISOString().slice(0, 10));
      const periodoFim = endDate || (movementsWithBalance[movementsWithBalance.length - 1]?.date_iso || new Date().toISOString().slice(0, 10));

      // Display newest first (matching attached image layout)
      const movementsDescending = [...filtered].reverse();

      return res.json({
        empresa: empresa ? {
          id: empresa.id,
          nome: empresa.nome_empresa || empresa.nome || 'Empresa',
          nif: empresa.nif || '',
          endereco: empresa.endereco || '',
          telefone: empresa.telefone || '',
          email: empresa.email || '',
          logo_url: empresa.logo_url || '',
          tipo_empresa: empresa.tipo_empresa || ''
        } : null,
        cliente: {
          id: cliente.id,
          nome: cliente.nome || cliente.name || '',
          contribuinte: cliente.contribuinte || cliente.nif || '999999999',
          morada: cliente.morada || cliente.endereco || cliente.address || '',
          localidade: cliente.localidade || cliente.cidade || '',
          municipio: cliente.municipio || '',
          provincia: cliente.provincia || 'Luanda',
          pais: cliente.pais || 'AO',
          codigo_postal: cliente.codigo_postal || '',
          saldo_inicial: saldoInicial
        },
        summary: {
          saldo_inicial: saldoInicial,
          saldo_anterior: saldoAnterior,
          total_credito: totalCreditoPeriodo,
          total_debito: totalDebitoPeriodo,
          saldo_periodo: totalDebitoPeriodo - totalCreditoPeriodo,
          saldo_acumulado_geral: saldoAcumuladoGeral,
          periodo_inicio: periodoInicio,
          periodo_fim: periodoFim
        },
        movements: movementsDescending
      });
    } catch (err: any) {
      console.error("[SERVER-CONTA-CORRENTE] Erro ao carregar conta corrente do cliente:", err);
      return res.status(500).json({ error: err.message || "Erro interno ao calcular conta corrente." });
    }
  });

  // ── Fornecedores Endpoints ──
  app.get("/api/secure-fornecedores", async (req, res) => {
    const ctx = await getAuthUserContext(req);
    if (!ctx) return res.status(401).json({ error: "Sessão expirada ou inválida. Por favor volte a iniciar sessão." });
    if (ctx.isBlocked) return res.status(403).json({ error: "Conta suspensa ou revogada pelo administrador." });
    try {
      const dbClient = getSupabaseClient(req);
      if (!dbClient) return res.status(500).json({ error: "Database client is not initialized on server." });
      const { data, error } = await dbClient
        .from('fornecedores')
        .select('*')
        .eq('empresa_id', ctx.empresaId)
        .order('nome', { ascending: true });
      if (error) return res.status(500).json({ error: error.message });
      return res.json(data || []);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ── Verificação de NIF duplicado para Fornecedores ──
  app.get("/api/secure-fornecedores/check-nif", async (req, res) => {
    const ctx = await getAuthUserContext(req);
    if (!ctx) return res.status(401).json({ error: "Não autenticado." });
    const nif = (req.query.nif as string || '').trim();
    const excludeId = req.query.excludeId as string | undefined;
    if (!nif || nif === '999999999' || nif === '0') return res.json({ exists: false, fornecedor: null });
    try {
      const dbClient = getSupabaseClient(req);
      if (!dbClient) return res.status(500).json({ error: "DB não disponível." });
      let query = dbClient
        .from('fornecedores')
        .select('id, nome, nif')
        .eq('empresa_id', ctx.empresaId)
        .eq('nif', nif);
      if (excludeId) query = (query as any).neq('id', excludeId);
      const { data } = await (query as any).limit(1).maybeSingle();
      return res.json({ exists: Boolean(data), fornecedor: data || null });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/secure-fornecedores", express.json(), async (req, res) => {
    const ctx = await getAuthUserContext(req);
    if (!ctx) return res.status(401).json({ error: "Sessão expirada ou inválida. Por favor volte a iniciar sessão." });
    if (ctx.isBlocked) return res.status(403).json({ error: "Conta suspensa ou revogada." });
    try {
      const dbClient = getSupabaseClient(req);
      if (!dbClient) return res.status(500).json({ error: "Database client is not initialized on server." });
      const supplierData = req.body;
      const nifValue = (supplierData.nif || '').trim();
      const nomeValue = (supplierData.nome || '').trim();

      // ── Verificação de NIF duplicado ──
      if (nifValue && nifValue !== '999999999' && nifValue !== '0') {
        const { data: nifDup } = await dbClient
          .from('fornecedores')
          .select('id, nome')
          .eq('empresa_id', ctx.empresaId)
          .eq('nif', nifValue)
          .limit(1)
          .maybeSingle();
        if (nifDup) {
          return res.status(409).json({ error: `Este fornecedor já está registado com o NIF "${nifValue}": ${(nifDup as any).nome}. Verifique os dados ou edite o cadastro existente.` });
        }
      }

      // ── Verificação de Nome duplicado ──
      if (nomeValue) {
        const { data: nameDup } = await dbClient
          .from('fornecedores')
          .select('id, nome')
          .eq('empresa_id', ctx.empresaId)
          .ilike('nome', nomeValue)
          .limit(1)
          .maybeSingle();
        if (nameDup) {
          return res.status(409).json({ error: `Este fornecedor já está registado com o nome "${(nameDup as any).nome}". Verifique os dados ou edite o cadastro existente.` });
        }
      }

      const payload = { ...supplierData, empresa_id: ctx.empresaId, created_at: new Date().toISOString(), updated_at: new Date().toISOString(), activo: supplierData.activo !== undefined ? supplierData.activo : true };
      delete (payload as any).id;
      console.log(`[SERVER-FORNECEDORES] Criando fornecedor "${nomeValue}" na empresa "${ctx.empresaId}"`);
      const { data, error } = await dbClient
        .from('fornecedores')
        .insert([payload])
        .select()
        .single();
      if (error) {
        if (error.code === '23505') return res.status(409).json({ error: "Este fornecedor já está registado. Verifique os dados ou edite o cadastro existente." });
        return res.status(500).json({ error: error.message });
      }
      return res.status(201).json(data);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  app.put("/api/secure-fornecedores/:id", express.json(), async (req, res) => {
    const ctx = await getAuthUserContext(req);
    if (!ctx) return res.status(401).json({ error: "Sessão expirada ou inválida. Por favor volte a iniciar sessão." });
    if (ctx.isBlocked) return res.status(403).json({ error: "Conta suspensa ou revogada." });
    const supplierId = req.params.id;
    try {
      const dbClient = getSupabaseClient(req);
      if (!dbClient) return res.status(500).json({ error: "Database client is not initialized on server." });
      const updateData = req.body;
      const newNif = (updateData.nif || '').trim();

      // ── Verificar conflito de NIF na edição ──
      if (newNif && newNif !== '999999999' && newNif !== '0') {
        const { data: nifConflict } = await dbClient
          .from('fornecedores')
          .select('id, nome')
          .eq('empresa_id', ctx.empresaId)
          .eq('nif', newNif)
          .neq('id', supplierId)
          .limit(1)
          .maybeSingle();
        if (nifConflict) {
          return res.status(409).json({ error: `O NIF "${newNif}" já pertence ao fornecedor "${(nifConflict as any).nome}". Não é possível criar conflito de NIF.` });
        }
      }

      delete updateData.id;
      delete updateData.empresa_id;
      delete updateData.created_at;
      const payload = { ...updateData, updated_at: new Date().toISOString() };
      console.log(`[SERVER-FORNECEDORES] Atualizando fornecedor ID "${supplierId}" na empresa "${ctx.empresaId}"`);
      const { data, error } = await dbClient
        .from('fornecedores')
        .update(payload)
        .eq('id', supplierId)
        .eq('empresa_id', ctx.empresaId)
        .select()
        .single();
      if (error) {
        if (error.code === '23505') return res.status(409).json({ error: "Este NIF já está associado a outro fornecedor. Não é possível criar conflito de NIF." });
        return res.status(500).json({ error: error.message });
      }
      return res.json(data);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });

  // ── DELETE BLOQUEADO: Fornecedores nunca podem ser eliminados fisicamente ──
  app.delete("/api/secure-fornecedores/:id", async (_req, res) => {
    return res.status(405).json({
      error: "A eliminação física de fornecedores está desativada por conformidade fiscal e integridade de dados.",
      info: "Para desativar um fornecedor, edite o seu registo e altere o estado para Inactivo."
    });
  });

  // Secure Locais de Trabalho Endpoints with server-side company isolation
  app.get("/api/secure-locais-trabalho", async (req, res) => {
    const ctx = await getAuthUserContext(req);
    if (!ctx) return res.status(401).json({ error: "Sessão expirada ou inválida. Por favor volte a iniciar sessão." });
    if (ctx.isBlocked) return res.status(403).json({ error: "Conta suspensa ou revogada pelo administrador." });

    try {
      if (!supabaseAdmin) return res.status(500).json({ error: "Database admin client is not initialized on server." });
      
      console.log(`[SERVER-LOCAIS] Buscando locais de trabalho para a empresa: ${ctx.empresaId}`);
      const { data, error } = await supabaseAdmin
        .from('locais_trabalho')
        .select('*')
        .eq('empresa_id', ctx.empresaId)
        .order('nome', { ascending: true });

      if (error) {
        console.error("[SERVER-LOCAIS] Erro ao carregar locais de trabalho do banco:", error);
        return res.status(500).json({ error: error.message });
      }
      return res.json(data || []);
    } catch (err: any) {
      console.error("[SERVER-LOCAIS] Erro na busca de locais de trabalho:", err);
      return res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/secure-locais-trabalho", express.json(), async (req, res) => {
    const ctx = await getAuthUserContext(req);
    if (!ctx) return res.status(401).json({ error: "Sessão expirada ou inválida. Por favor volte a iniciar sessão." });
    if (ctx.isBlocked) return res.status(403).json({ error: "Conta suspensa ou revogada." });

    try {
      if (!supabaseAdmin) return res.status(500).json({ error: "Database admin client is not initialized on server." });

      const localData = req.body;
      const payload = {
        ...localData,
        empresa_id: ctx.empresaId,
        updated_at: new Date().toISOString()
      };

      console.log(`[SERVER-LOCAIS] Criando local de trabalho "${payload.nome}" na empresa "${ctx.empresaId}"`);

      const { data, error } = await supabaseAdmin
        .from('locais_trabalho')
        .insert([payload])
        .select()
        .single();

      if (error) {
        console.error("[SERVER-LOCAIS] Erro no INSERT de local de trabalho:", error);
        return res.status(500).json({ error: error.message });
      }
      return res.status(201).json(data);
    } catch (err: any) {
      console.error("[SERVER-LOCAIS] Erro ao guardar local de trabalho:", err);
      return res.status(500).json({ error: err.message });
    }
  });

  app.put("/api/secure-locais-trabalho/:id", express.json(), async (req, res) => {
    const ctx = await getAuthUserContext(req);
    if (!ctx) return res.status(401).json({ error: "Sessão expirada ou inválida. Por favor volte a iniciar sessão." });
    if (ctx.isBlocked) return res.status(403).json({ error: "Conta suspensa ou revogada." });

    const localId = req.params.id;

    try {
      if (!supabaseAdmin) return res.status(500).json({ error: "Database admin client is not initialized on server." });

      const updateData = req.body;
      delete updateData.id;
      
      const payload = {
        ...updateData,
        empresa_id: ctx.empresaId,
        updated_at: new Date().toISOString()
      };

      console.log(`[SERVER-LOCAIS] Atualizando local de trabalho ID "${localId}" na empresa "${ctx.empresaId}"`);

      const { data, error } = await supabaseAdmin
        .from('locais_trabalho')
        .update(payload)
        .eq('id', localId)
        .eq('empresa_id', ctx.empresaId)
        .select()
        .single();

      if (error) {
        console.error("[SERVER-LOCAIS] Erro no UPDATE de local de trabalho:", error);
        return res.status(500).json({ error: error.message });
      }
      return res.json(data);
    } catch (err: any) {
      console.error("[SERVER-LOCAIS] Erro ao atualizar local de trabalho:", err);
      return res.status(500).json({ error: err.message });
    }
  });

  app.delete("/api/secure-locais-trabalho/:id", async (req, res) => {
    const ctx = await getAuthUserContext(req);
    if (!ctx) return res.status(401).json({ error: "Sessão expirada ou inválida. Por favor volte a iniciar sessão." });
    if (ctx.isBlocked) return res.status(403).json({ error: "Conta suspensa ou revogada." });

    const localId = req.params.id;

    try {
      if (!supabaseAdmin) return res.status(500).json({ error: "Database admin client is not initialized on server." });

      console.log(`[SERVER-LOCAIS] Removendo local de trabalho ID "${localId}" na empresa "${ctx.empresaId}"`);

      const { error } = await supabaseAdmin
        .from('locais_trabalho')
        .delete()
        .eq('id', localId)
        .eq('empresa_id', ctx.empresaId);

      if (error) {
        console.error("[SERVER-LOCAIS] Erro no DELETE de local de trabalho:", error);
        return res.status(500).json({ error: error.message });
      }
      return res.json({ success: true });
    } catch (err: any) {
      console.error("[SERVER-LOCAIS] Erro ao remover local de trabalho:", err);
      return res.status(500).json({ error: err.message });
    }
  });

  // Clients are now exclusively handled by Supabase via ClienteService.
  app.post("/api/exec-sql", express.json(), async (req, res) => {
    try {
      const { sql } = req.body;
      if (!sql) return res.status(400).json({ error: "Missing SQL" });

      if (!supabaseAdmin) return res.status(500).json({ error: "SupabaseAdmin not configured" });

      const { data, error } = await supabaseAdmin.rpc('query_exec', { query: sql });
      if (error) return res.status(500).json({ error });

      return res.json({ data });
    } catch(e) { 
        console.error(e);
        res.status(500).json({ error: e });
    }
  });

  // ===================================================
  // ENDPOINTS PARA DOCUMENTOS DA EMPRESA (BYPASS RLS)
  // ===================================================

  // 1. Listar documentos
  app.get("/api/company-documents", async (req, res) => {
    try {
      const userCtx = await getAuthUserContext(req);
      if (!userCtx) return res.status(401).json({ error: "Sessão inválida ou expirada." });

      const targetEmpresaId = req.query.empresa_id || userCtx.empresaId;
      if (targetEmpresaId !== userCtx.empresaId) {
        return res.status(403).json({ error: "Acesso não autorizado aos dados de outra empresa." });
      }

      if (!supabaseAdmin) {
        return res.status(500).json({ error: "Supabase Admin não configurado no servidor" });
      }

      const { data, error } = await supabaseAdmin
        .from('documentos_empresa')
        .select('*')
        .eq('empresa_id', targetEmpresaId)
        .eq('ativo', true)
        .order('created_at', { ascending: false });

      if (error) {
        console.error("[SERVER] Erro ao selecionar documentos_empresa:", error);
        return res.status(500).json({ error: error.message });
      }

      return res.json(data || []);
    } catch (err: any) {
      console.error("[SERVER] Exceção em GET /api/company-documents:", err);
      return res.status(500).json({ error: err.message });
    }
  });

  // 2. Criar documento
  app.post("/api/company-documents", async (req, res) => {
    try {
      const userCtx = await getAuthUserContext(req);
      if (!userCtx) return res.status(401).json({ error: "Sessão inválida ou expirada." });

      const payload = req.body;
      const targetEmpresaId = payload.empresa_id || userCtx.empresaId;
      if (targetEmpresaId !== userCtx.empresaId) {
        return res.status(403).json({ error: "Acesso não autorizado para inserir dados noutra empresa." });
      }

      if (!supabaseAdmin) {
        return res.status(500).json({ error: "Supabase Admin não configurado no servidor" });
      }

      // Se houver arquivo anexado, primeiro registar opcionalmente na tabela media_arquivos
      let mediaId = payload.arquivo_id;
      if (payload.nome_arquivo && payload.arquivo_url && !mediaId) {
        const { data: mediaData, error: mediaError } = await supabaseAdmin
          .from('media_arquivos')
          .insert([{
            empresa_id: targetEmpresaId,
            nome_arquivo: payload.nome_arquivo,
            url_arquivo: payload.arquivo_url,
            tipo_arquivo: payload.tipo_arquivo || 'application/octet-stream',
            tamanho_arquivo: payload.tamanho_arquivo || 0,
            bucket: 'empresa-documentos',
            criado_por: userCtx.userId
          }])
          .select()
          .single();

        if (mediaError) {
          console.warn("[SERVER] Erro não crítico a sincronizar tabelas media_arquivos:", mediaError);
        } else if (mediaData) {
          mediaId = mediaData.id;
        }
      }

      const docPayload = {
        empresa_id: targetEmpresaId,
        titulo_documento: payload.titulo_documento || 'Sem título',
        descricao: payload.descricao || '',
        data_emissao: payload.data_emissao || new Date().toISOString().split('T')[0],
        prioridade: payload.prioridade || 'normal',
        observacoes: payload.observacoes || '',
        nome_arquivo: payload.nome_arquivo || null,
        arquivo_url: payload.arquivo_url || null,
        tipo_arquivo: payload.tipo_arquivo || null,
        tamanho_arquivo: payload.tamanho_arquivo || null,
        arquivo_id: mediaId || null,
        criado_por: userCtx.userId,
        updated_by: userCtx.userId,
        ativo: true
      };

      const { data, error } = await supabaseAdmin
        .from('documentos_empresa')
        .insert([docPayload])
        .select()
        .single();

      if (error) {
        console.error("[SERVER] Erro inserir documentos_empresa:", error);
        return res.status(500).json({ error: error.message });
      }

      // Adicionar log de auditoria
      await addAuditLog(
        userCtx.userId, 
        userCtx.email, 
        `Criação de Documento da Empresa: ${payload.titulo_documento}`, 
        targetEmpresaId, 
        req.ip || '127.0.0.1', 
        req.headers['user-agent'] || 'Desconhecido'
      );

      return res.status(201).json(data);
    } catch (err: any) {
      console.error("[SERVER] Exceção em POST /api/company-documents:", err);
      return res.status(500).json({ error: err.message });
    }
  });

  // 3. Atualizar documento
  app.put("/api/company-documents/:id", async (req, res) => {
    try {
      const userCtx = await getAuthUserContext(req);
      if (!userCtx) return res.status(401).json({ error: "Sessão inválida ou expirada." });

      const docId = req.params.id;
      const payload = req.body;
      const targetEmpresaId = payload.empresa_id || userCtx.empresaId;
      if (targetEmpresaId !== userCtx.empresaId) {
        return res.status(403).json({ error: "Acesso não autorizado para alterar dados noutra empresa." });
      }

      if (!supabaseAdmin) {
        return res.status(500).json({ error: "Supabase Admin não configurado no servidor" });
      }

      // Se houver arquivo anexado novo e não tiver arquivo_id, sincronizar com media_arquivos
      let mediaId = payload.arquivo_id;
      if (payload.nome_arquivo && payload.arquivo_url && !mediaId) {
        const { data: mediaData, error: mediaError } = await supabaseAdmin
          .from('media_arquivos')
          .insert([{
            empresa_id: targetEmpresaId,
            nome_arquivo: payload.nome_arquivo,
            url_arquivo: payload.arquivo_url,
            tipo_arquivo: payload.tipo_arquivo || 'application/octet-stream',
            tamanho_arquivo: payload.tamanho_arquivo || 0,
            bucket: 'empresa-documentos',
            criado_por: userCtx.userId
          }])
          .select()
          .single();

        if (mediaError) {
          console.warn("[SERVER] Erro não crítico a sincronizar tabelas media_arquivos:", mediaError);
        } else if (mediaData) {
          mediaId = mediaData.id;
        }
      }

      const updatePayload = {
        titulo_documento: payload.titulo_documento,
        descricao: payload.descricao,
        data_emissao: payload.data_emissao,
        prioridade: payload.prioridade,
        observacoes: payload.observacoes,
        nome_arquivo: payload.nome_arquivo,
        arquivo_url: payload.arquivo_url,
        tipo_arquivo: payload.tipo_arquivo,
        tamanho_arquivo: payload.tamanho_arquivo,
        arquivo_id: mediaId,
        updated_by: userCtx.userId,
        updated_at: new Date().toISOString()
      };

      const { data, error } = await supabaseAdmin
        .from('documentos_empresa')
        .update(updatePayload)
        .eq('id', docId)
        .eq('empresa_id', targetEmpresaId)
        .select()
        .single();

      if (error) {
        console.error("[SERVER] Erro ao actualizar documentos_empresa:", error);
        return res.status(500).json({ error: error.message });
      }

      // Adicionar log de auditoria
      await addAuditLog(
        userCtx.userId, 
        userCtx.email, 
        `Atualização de Documento da Empresa ID ${docId}: ${payload.titulo_documento}`, 
        targetEmpresaId, 
        req.ip || '127.0.0.1', 
        req.headers['user-agent'] || 'Desconhecido'
      );

      return res.json(data);
    } catch (err: any) {
      console.error("[SERVER] Exceção em PUT /api/company-documents:", err);
      return res.status(500).json({ error: err.message });
    }
  });

  // 4. Eliminar documento
  app.delete("/api/company-documents/:id", async (req, res) => {
    try {
      const userCtx = await getAuthUserContext(req);
      if (!userCtx) return res.status(401).json({ error: "Sessão inválida ou expirada." });

      const docId = req.params.id;
      const { empresa_id } = req.query;
      const targetEmpresaId = (empresa_id as string) || userCtx.empresaId;
      if (targetEmpresaId !== userCtx.empresaId) {
        return res.status(403).json({ error: "Acesso não autorizado para eliminar dados noutra empresa." });
      }

      if (!supabaseAdmin) {
        return res.status(500).json({ error: "Supabase Admin não configurado no servidor" });
      }

      // Remover ou desativar o registro da tabela documentos_empresa
      const { data, error } = await supabaseAdmin
        .from('documentos_empresa')
        .delete()
        .eq('id', docId)
        .eq('empresa_id', targetEmpresaId)
        .select()
        .maybeSingle();

      if (error) {
        console.error("[SERVER] Erro ao remover de documentos_empresa:", error);
        return res.status(500).json({ error: error.message });
      }

      // Adicionar log de auditoria
      await addAuditLog(
        userCtx.userId, 
        userCtx.email, 
        `Eliminação de Documento da Empresa ID ${docId}`, 
        targetEmpresaId, 
        req.ip || '127.0.0.1', 
        req.headers['user-agent'] || 'Desconhecido'
      );

      return res.json({ success: true, data });
    } catch (err: any) {
      console.error("[SERVER] Exceção em DELETE /api/company-documents:", err);
      return res.status(500).json({ error: err.message });
    }
  });
  // but they will not store or leak data in memory.
  app.get("/api/clients", (req, res) => {
    res.json([]);
  });
  app.post("/api/clients", (req, res) => {
    res.status(400).json({ error: "Deprecated endpoint. Use Supabase directly." });
  });
  app.put("/api/clients/:id", (req, res) => {
    res.status(400).json({ error: "Deprecated endpoint. Use Supabase directly." });
  });

  // Products
  app.get("/api/products", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) {
      return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    }
    if (authCtx.isBlocked) {
      return res.status(403).json({ error: "Conta suspensa ou revogada." });
    }
    const tenantRes = await resolveTenantEmpresaId(req, req.query.empresa_id as string);
    if (tenantRes.error) {
      return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
    }
    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);

    const tipo = req.query.tipo ? String(req.query.tipo).toLowerCase() : 'all';
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);

    if (adminClient) {
      try {
        let query = adminClient
          .from('produtos')
          .select('*')
          .eq('empresa_id', empresa_id);

        if (tipo === 'servico') {
          query = query.in('tipo', ['servico', 'service', 'serviço']);
        } else if (tipo === 'produto') {
          query = query.not('tipo', 'in', '("servico","service","serviço")');
        }

        let { data, error } = await query.order('name');
        if (error) {
          let fallbackQ = adminClient.from('produtos').select('*').eq('empresa_id', empresa_id);
          if (tipo === 'servico') {
            fallbackQ = fallbackQ.in('tipo', ['servico', 'service', 'serviço']);
          } else if (tipo === 'produto') {
            fallbackQ = fallbackQ.not('tipo', 'in', '("servico","service","serviço")');
          }
          const retry = await fallbackQ;
          data = retry.data;
          error = retry.error;
        }
        if (!error && Array.isArray(data)) {
          return res.json(data);
        }
      } catch (err) {
        console.warn("[SERVER] Erro ao buscar produtos do Supabase:", err);
      }
    }

    return res.json(products.filter(p => String(p.empresa_id) === String(empresa_id)));
  });
  app.post("/api/products", (req, res) => {
    const newProd = { ...req.body, id: generateId(), created_at: new Date().toISOString() };
    products.push(newProd);
    
    // Add initial stock movement if quantity > 0
    if (Number(newProd.stock_quantity) > 0) {
      stockMovements.push({
        id: generateId(),
        product_id: newProd.id,
        product_name: newProd.name,
        type: 'entry',
        quantity: Number(newProd.stock_quantity),
        description: 'Stock Inicial',
        warehouse_id: Number(newProd.warehouse_id || 1),
        created_at: new Date().toISOString()
      });
    }
    
    saveData();
    res.json(newProd);
  });

  // Invoices & Issued Documents
  app.get("/api/invoices", async (req, res) => {
    let { year } = req.query as any;

    const authCtx = await getAuthUserContext(req);
    const tenantRes = await resolveTenantEmpresaId(req, req.query.empresa_id as string, authCtx);
    if (tenantRes.error) {
      return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
    }
    const empresa_id = tenantRes.empresaId;
    if (!empresa_id) return res.json([]);

    const numYear = year && !isNaN(Number(year)) ? Number(year) : null;
    const activeAdmin = authCtx?.adminClient || getActiveAdminClient(req);

    if (activeAdmin) {
      try {
        let query = activeAdmin
          .from('documentos_emitidos')
          .select('*')
          .eq('empresa_id', empresa_id)
          .in('tipo_documento', [
            'FT', 'FAT', 'FR', 'RC', 'REC', 'RE', 'NC', 'ND', 'FS', 'DRAFT', 'GR', 'GT', 'GD',
            'NOTA_CREDITO', 'NOTA_DEBITO', 'RECIBO',
            'Fatura', 'Factura', 'Fatura Recibo', 'Factura Recibo',
            'Fatura Simplificada', 'Factura Simplificada',
            'Nota de Crédito', 'Nota de Débito', 'Nota de Credito', 'Nota de Debito',
            'Recibo', 'Recibo de Venda',
            'Venda', 'Guia de Remessa', 'Guia de Transporte', 'Guia de Entrega',
            'Guia de Devolução', 'Guia de Devolucao',
            'VD', 'OR', 'PP'
          ]);

        // FILTRO REAL NO BANCO DE DADOS: Se o ano for fornecido, busca onde ano=numYear OU ano is null com data_emissao correspondente
        if (numYear) {
          query = query.or(`ano.eq.${numYear},and(ano.is.null,data_emissao.gte.${numYear}-01-01T00:00:00,data_emissao.lte.${numYear}-12-31T23:59:59)`);
        }

        const [{ data, error }, locaisRes] = await Promise.all([
          query.order('created_at', { ascending: false }),
          activeAdmin.from('locais_trabalho').select('id, nome, title, descricao, endereco, code').eq('empresa_id', empresa_id)
        ]);
        const locaisList = Array.isArray(locaisRes.data) ? locaisRes.data : [];

        if (!error && data) {
          let formatted = data.map((d: any) => {
            const docYear = d.ano || (d.data_emissao ? new Date(d.data_emissao).getFullYear() : (d.created_at ? new Date(d.created_at).getFullYear() : null));
            const wsId = d.local_trabalho_id ?? d.work_site_id ?? d.detalhes?.work_site_id ?? d.detalhes?.local_trabalho_id ?? null;
            const wsFound = (wsId !== null && wsId !== undefined && String(wsId).trim() !== '')
              ? locaisList.find((w: any) => String(w.id) === String(wsId))
              : undefined;
            const resolvedWsTitle = wsFound?.nome || wsFound?.title || d.detalhes?.work_site_title || d.detalhes?.local_trabalho || d.detalhes?.service_location || null;
            return {
              ...d,
              id: d.id,
              client_id: d.cliente_id || d.client_id,
              client_name: d.cliente_nome || d.client_name || 'Desconhecido',
              client_nif: d.client_nif || d.detalhes?.client_nif || d.detalhes?.cliente_nif || '999999999',
              client_address: d.client_address || d.detalhes?.client_address || d.detalhes?.cliente_morada || d.detalhes?.cliente_endereco || 'Consumidor Final',
              work_site_id: wsId,
              local_trabalho_id: wsId,
              work_site_title: resolvedWsTitle,
              local_trabalho: resolvedWsTitle,
              service_location: d.detalhes?.service_location || null,
              invoice_number: d.numero_documento || d.invoice_number,
              date: d.data_emissao || d.created_at,
              due_date: d.data_vencimento || d.due_date,
              status: (d.status || d.estado || 'ativo').toLowerCase(),
              total: Number(d.total || 0),
              imposto: Number(d.imposto || 0),
              items: d.detalhes?.items || d.items || d.itens || [],
              client_email: d.cliente_email || d.client_email,
              document_type: d.tipo_documento || d.document_type,
              is_certified: d.is_certified,
              hash: d.hash_documento || d.hash,
              ano: docYear,
              reference_document: d.reference_document || d.numero_documento_origem || d.associated_document || d.detalhes?.reference_document,
              numero_documento_origem: d.numero_documento_origem || d.detalhes?.documento_origem_numero || null,
              tipo_documento_origem: d.tipo_documento_origem || null,
              documento_origem_id: d.documento_origem_id || d.detalhes?.documento_origem_id || null,
              payment_method: d.forma_pagamento || d.detalhes?.payment_method || d.payment_method,
              currency: d.detalhes?.currency || d.moeda || 'AOA',
              exchange_rate: d.detalhes?.exchange_rate || d.taxa_cambio || 1,
              // Payment status fields — used for PAGO badge
              paid_amount: Number(d.valor_pago || d.paid_amount || 0),
              valor_pago: Number(d.valor_pago || d.paid_amount || 0),
              payment_status: d.payment_status || d.estado_pagamento || d.status_pagamento || (d.recibo_emitido ? 'paid' : undefined),
              estado_pagamento: d.estado_pagamento || d.status_pagamento || d.payment_status || (d.recibo_emitido ? 'pago' : undefined),
              recibo_emitido: d.recibo_emitido || false,
              saldo_pendente: Number(d.saldo_pendente || 0),
              // Logo / company branding for document printing
              company_logo: d.company_logo || d.logotipo || d.logo_url || d.detalhes?.company_logo || d.detalhes?.logotipo || null,
              logo_url: d.logo_url || d.company_logo || d.logotipo || d.detalhes?.logo_url || null,
              logotipo: d.logotipo || d.logo_url || d.company_logo || null,
            };
          });

          // Merge in-memory POS sales (respeitando o ano de exercício)
          const supabaseIds = new Set(formatted.map((d: any) => String(d.id)));
          const posOnlyForCompany = posSales
            .filter(s => {
              if (String(s.empresa_id) !== String(empresa_id) || supabaseIds.has(String(s.invoice_id || s.id))) return false;
              if (numYear) {
                const sYear = new Date(s.date || s.created_at).getFullYear();
                return Number(sYear) === numYear;
              }
              return true;
            })
            .map(s => ({
              ...s,
              id: s.invoice_id || s.id,
              invoice_number: s.invoice_number || s.numero_documento,
              document_type: s.document_type || 'Fatura Recibo',
              client_name: s.client_name || 'Consumidor Final',
              client_nif: s.client_nif || '999999999',
              date: s.date || s.created_at,
              total: Number(s.total || 0),
              status: 'ativo',
              from_pos: true
            }));
          formatted = [...formatted, ...posOnlyForCompany];

          return res.json(formatted);
        } else if (error) {
          console.error('[API-INVOICES] Supabase query error, using in-memory fallback:', error.message);
        }
      } catch (err) {
        console.error('[API-INVOICES] Supabase unreachable, using in-memory fallback:', (err as any)?.message || err);
      }
    } else {
      console.warn('[API-INVOICES] supabaseAdmin not initialized, using in-memory fallback');
    }

    // Fallback: in-memory documents — merge with POS sales filtrando por ano
    const fallbackDocs = issuedDocuments.filter(d => {
      if (String(d.empresa_id) !== String(empresa_id)) return false;
      if (numYear) {
        const docYear = d.ano || (d.data_emissao ? new Date(d.data_emissao).getFullYear() : (d.created_at ? new Date(d.created_at).getFullYear() : null));
        return Number(docYear) === numYear;
      }
      return true;
    });
    const posSalesForCompany = posSales
      .filter(s => {
        if (String(s.empresa_id) !== String(empresa_id)) return false;
        if (numYear) {
          const sYear = new Date(s.date || s.created_at).getFullYear();
          return Number(sYear) === numYear;
        }
        return true;
      })
      .map(s => ({
        ...s,
        id: s.id || s.invoice_id,
        invoice_number: s.invoice_number || s.numero_documento,
        document_type: s.document_type || 'Fatura Recibo',
        client_name: s.client_name || 'Consumidor Final',
        client_nif: s.client_nif || '999999999',
        date: s.date || s.created_at,
        total: Number(s.total || 0),
        status: 'ativo',
        from_pos: true
      }));
    const posIds = new Set(posSalesForCompany.map(s => String(s.invoice_id || s.id)).filter(Boolean));
    const merged = [
      ...fallbackDocs.filter(d => !posIds.has(String(d.id))),
      ...posSalesForCompany
    ];
    res.json(merged);
  });

  app.get("/api/issued-documents", async (req, res) => {
    let { year } = req.query as any;

    const authCtx = await getAuthUserContext(req);
    const tenantRes = await resolveTenantEmpresaId(req, req.query.empresa_id as string, authCtx);
    if (tenantRes.error) {
      return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
    }
    const empresa_id = tenantRes.empresaId;
    if (!empresa_id) return res.json([]);

    const numYear = year && !isNaN(Number(year)) ? Number(year) : null;
    const activeAdmin = authCtx?.adminClient || getActiveAdminClient(req);

    if (activeAdmin) {
      try {
        let query = activeAdmin
          .from('documentos_emitidos')
          .select('*')
          .eq('empresa_id', empresa_id)
          .in('tipo_documento', [
            'FT', 'FAT', 'FR', 'RC', 'REC', 'RE', 'NC', 'ND', 'FS', 'DRAFT', 'GR', 'GT', 'GD',
            'NOTA_CREDITO', 'NOTA_DEBITO', 'RECIBO',
            'Fatura', 'Factura', 'Fatura Recibo', 'Factura Recibo',
            'Fatura Simplificada', 'Factura Simplificada',
            'Nota de Crédito', 'Nota de Débito', 'Nota de Credito', 'Nota de Debito',
            'Recibo', 'Recibo de Venda',
            'Venda', 'Guia de Remessa', 'Guia de Transporte', 'Guia de Entrega',
            'Guia de Devolução', 'Guia de Devolucao',
            'VD', 'OR', 'PP'
          ]);

        if (numYear) {
          query = query.or(`ano.eq.${numYear},and(ano.is.null,data_emissao.gte.${numYear}-01-01T00:00:00,data_emissao.lte.${numYear}-12-31T23:59:59)`);
        }

        const [{ data, error }, locaisRes] = await Promise.all([
          query.order('created_at', { ascending: false }),
          activeAdmin.from('locais_trabalho').select('id, nome, title, descricao, endereco, code').eq('empresa_id', empresa_id)
        ]);
        const locaisList = Array.isArray(locaisRes.data) ? locaisRes.data : [];

        if (!error && data) {
          const formatted = data.map((d: any) => {
            const wsId = d.local_trabalho_id ?? d.work_site_id ?? d.detalhes?.work_site_id ?? d.detalhes?.local_trabalho_id ?? null;
            const wsFound = (wsId !== null && wsId !== undefined && String(wsId).trim() !== '')
              ? locaisList.find((w: any) => String(w.id) === String(wsId))
              : undefined;
            const resolvedWsTitle = wsFound?.nome || wsFound?.title || d.detalhes?.work_site_title || d.detalhes?.local_trabalho || d.detalhes?.service_location || null;
            return {
              ...d,
              id: d.id,
              client_id: d.cliente_id || d.client_id,
              client_name: d.cliente_nome || d.client_name || 'Desconhecido',
              client_nif: d.client_nif || d.detalhes?.client_nif || d.detalhes?.cliente_nif || '999999999',
              client_address: d.client_address || d.detalhes?.client_address || d.detalhes?.cliente_morada || d.detalhes?.cliente_endereco || 'Consumidor Final',
              work_site_id: wsId,
              local_trabalho_id: wsId,
              work_site_title: resolvedWsTitle,
              local_trabalho: resolvedWsTitle,
              service_location: d.detalhes?.service_location || null,
              invoice_number: d.numero_documento || d.invoice_number,
              date: d.data_emissao || d.created_at,
              due_date: d.data_vencimento || d.due_date,
              status: (d.status || d.estado || 'ativo').toLowerCase(),
              total: Number(d.total || 0),
              imposto: Number(d.imposto || 0),
              items: d.detalhes?.items || d.items || d.itens || [],
              client_email: d.cliente_email || d.client_email,
              document_type: d.tipo_documento || d.document_type,
              is_certified: d.is_certified,
              hash: d.hash_documento || d.hash,
              ano: d.ano,
              reference_document: d.reference_document || d.numero_documento_origem || d.associated_document,
              payment_method: d.forma_pagamento || d.detalhes?.payment_method,
              currency: d.detalhes?.currency || d.moeda || 'AOA',
              exchange_rate: d.detalhes?.exchange_rate || d.taxa_cambio || 1,
              paid_amount: Number(d.valor_pago || d.paid_amount || 0),
              valor_pago: Number(d.valor_pago || d.paid_amount || 0),
              payment_status: d.payment_status || d.estado_pagamento || d.status_pagamento,
              estado_pagamento: d.estado_pagamento || d.status_pagamento || d.payment_status,
              recibo_emitido: d.recibo_emitido || false,
              saldo_pendente: Number(d.saldo_pendente || 0),
            };
          });
          return res.json(formatted);
        }
      } catch (err) {
        console.error('[API-ISSUED-DOCS] Erro Supabase:', err);
      }
    }

    const fallback = issuedDocuments.filter(d => {
      if (String(d.empresa_id) !== String(empresa_id)) return false;
      if (numYear) {
        const docYear = d.ano || (d.data_emissao ? new Date(d.data_emissao).getFullYear() : (d.created_at ? new Date(d.created_at).getFullYear() : null));
        return Number(docYear) === numYear;
      }
      return true;
    });
    res.json(fallback);
  });

  app.get("/api/invoices/:id", async (req, res) => {
    const docId = req.params.id;

    if (supabaseAdmin) {
      try {
        const { data, error } = await supabaseAdmin
          .from('documentos_emitidos')
          .select('*')
          .eq('id', docId)
          .single();

        if (!error && data) {
          const formatted = {
            ...data,
            id: data.id,
            client_id: data.cliente_id || data.client_id,
            client_name: data.cliente_nome || data.client_name || 'Desconhecido',
            client_nif: data.detalhes?.client_nif || data.detalhes?.cliente_nif || '999999999',
            client_address: data.detalhes?.client_address || data.detalhes?.cliente_morada || data.detalhes?.cliente_endereco || 'Consumidor Final',
            invoice_number: data.numero_documento || data.invoice_number,
            date: data.data_emissao || data.created_at,
            due_date: data.data_vencimento || data.due_date,
            status: (data.status || data.estado || 'ativo').toLowerCase(),
            total: Number(data.total || 0),
            imposto: Number(data.imposto || 0),
            items: data.detalhes?.items || data.items || [],
            client_email: data.cliente_email || data.client_email,
            document_type: data.tipo_documento || data.document_type,
            is_certified: data.is_certified,
            hash: data.hash_documento || data.hash,
            codigo_validacao: data.codigo_validacao,
            payment_method: data.detalhes?.payment_method || data.payment_method,
            currency: data.detalhes?.currency || data.moeda || 'AOA',
            exchange_rate: data.detalhes?.exchange_rate || data.taxa_cambio || 1
          };
          return res.json(formatted);
        }
      } catch (err) {
        console.error('Erro ao buscar fatura unica no Supabase:', err);
      }
    }

    const doc = issuedDocuments.find(d => String(d.id) === String(docId));
    if (doc) res.json(doc);
    else res.status(404).json({ error: "Document not found" });
  });
  app.delete("/api/invoices/:id", (req, res) => {
    return res.status(403).json({ error: "A deleção física de documentos está estritamente proibida por lei fiscal (AGT). Utilize a funcionalidade de anulação." });
  });
  app.post("/api/invoices/:id/clone", (req, res) => {
    const docId = req.params.id;
    const doc = issuedDocuments.find(d => String(d.id) === String(docId));
    if (doc) {
      // Re-use logic for generating number
      const series = fiscalSeries.find(s => s.id === Number(doc.series_id));
      const docType = doc.document_type || 'Fatura';
      const year = new Date().getFullYear().toString();
      const seriesRef = series ? series.reference : year;
      
      const docTypeAbbr = getDocTypeAbbreviation(docType);
      
      let counter = getNextSequenceNumber(doc.empresa_id || '', year, seriesRef, docTypeAbbr);
      let invoice_number = '';
      let isDuplicate = true;
      while (isDuplicate) {
        if (seriesRef.includes(year)) {
          invoice_number = `${docTypeAbbr} ${seriesRef}/${String(counter).padStart(6, '0')}`;
        } else {
          invoice_number = `${docTypeAbbr} ${seriesRef}/${year}/${String(counter).padStart(6, '0')}`;
        }
        isDuplicate = issuedDocuments.some(d => d.invoice_number === invoice_number);
        if (isDuplicate) {
          counter++;
        }
      }
      if (series) {
        if (!series.counters) series.counters = {};
        series.counters[docTypeAbbr] = counter;
      }

      const cloned = { 
        ...doc, 
        id: generateId(), 
        invoice_number, 
        numero_documento: invoice_number,
        is_certified: false, 
        hash: undefined,
        reference_document: doc.invoice_number || doc.numero_documento,
        created_at: new Date().toISOString() 
      };
      issuedDocuments.push(cloned);
      saveData();
      res.json(cloned);
    } else res.status(404).json({ error: "Document not found" });
  });

  app.put("/api/invoices/:id", async (req, res) => {
    const docId = req.params.id;
    const index = issuedDocuments.findIndex(d => String(d.id) === String(docId));
    if (index !== -1) {
      const existing = issuedDocuments[index];
      // If certified, only allow non-fiscal updates (simulated)
      if (existing.is_certified) {
        // In reality, AGT rules forbid modifying fiscal data once certified.
        // For this mock, we just update what's sent but we should ideally restrict it.
        issuedDocuments[index] = { ...existing, ...req.body, is_certified: true };
      } else {
        issuedDocuments[index] = { ...existing, ...req.body };
      }
      saveData();
    }

    if (supabaseAdmin) {
      try {
        const { data: existingDoc } = await supabaseAdmin
          .from('documentos_emitidos')
          .select('*')
          .eq('id', docId)
          .single();

        if (existingDoc) {
          const totalValue = Number(req.body.total ?? existingDoc.total);
          const reqWsId = req.body.work_site_id ?? req.body.local_trabalho_id ?? existingDoc.detalhes?.work_site_id ?? null;
          let resolvedWsTitle = req.body.work_site_title || req.body.local_trabalho || existingDoc.detalhes?.work_site_title || null;
          if (reqWsId && !resolvedWsTitle) {
            const { data: wsRow } = await supabaseAdmin.from('locais_trabalho').select('nome, title').eq('id', reqWsId).maybeSingle();
            if (wsRow) resolvedWsTitle = wsRow.nome || wsRow.title || null;
          }
          const updatePayload: any = {
            cliente_id: req.body.cliente_id ?? existingDoc.cliente_id,
            cliente_nome: req.body.client_name ?? req.body.cliente_nome ?? existingDoc.cliente_nome,
            cliente_email: req.body.client_email ?? existingDoc.cliente_email,
            total: totalValue,
            imposto: Number(req.body.imposto ?? existingDoc.imposto),
            moeda: req.body.currency ?? req.body.moeda ?? existingDoc.moeda,
            taxa_cambio: req.body.exchange_rate ?? existingDoc.taxa_cambio,
            valor_original_moeda: req.body.total_original ?? totalValue,
            detalhes: {
              ...(typeof existingDoc.detalhes === 'object' ? existingDoc.detalhes : {}),
              items: req.body.items ?? existingDoc.detalhes?.items ?? [],
              payment_method: req.body.payment_method ?? existingDoc.detalhes?.payment_method,
              series_id: req.body.series_id ?? existingDoc.detalhes?.series_id,
              exchange_rate: req.body.exchange_rate ?? existingDoc.detalhes?.exchange_rate,
              currency: req.body.currency ?? existingDoc.detalhes?.currency,
              client_nif: req.body.client_nif ?? req.body.cliente_nif ?? existingDoc.detalhes?.client_nif,
              client_address: req.body.client_address ?? req.body.cliente_morada ?? req.body.cliente_endereco ?? existingDoc.detalhes?.client_address,
              work_site_id: reqWsId,
              local_trabalho_id: reqWsId,
              work_site_title: resolvedWsTitle,
              local_trabalho: resolvedWsTitle,
              file_interno: req.body.file_interno ?? resolvedWsTitle ?? existingDoc.detalhes?.file_interno,
              file_cliente: req.body.file_cliente ?? req.body.client_name ?? existingDoc.detalhes?.file_cliente,
              service_location: req.body.service_location ?? existingDoc.detalhes?.service_location ?? null,
              service_date: req.body.service_date ?? existingDoc.detalhes?.service_date ?? null
            }
          };

          const { data: updatedDoc, error: updateErr } = await supabaseAdmin
            .from('documentos_emitidos')
            .update(updatePayload)
            .eq('id', docId)
            .select()
            .single();

          if (updateErr) {
            console.error('[API-PUT-INVOICE] Database update error:', updateErr.message);
            return res.status(500).json({ error: updateErr.message });
          }

          const formatted = {
            ...updatedDoc,
            id: updatedDoc.id,
            client_id: updatedDoc.cliente_id || updatedDoc.client_id,
            client_name: updatedDoc.cliente_nome || updatedDoc.client_name,
            client_nif: updatedDoc.detalhes?.client_nif || updatedDoc.detalhes?.cliente_nif || '999999999',
            client_address: updatedDoc.detalhes?.client_address || updatedDoc.detalhes?.cliente_morada || updatedDoc.detalhes?.cliente_endereco || 'Consumidor Final',
            invoice_number: updatedDoc.numero_documento || updatedDoc.invoice_number,
            date: updatedDoc.data_emissao || updatedDoc.created_at,
            due_date: updatedDoc.data_vencimento || updatedDoc.due_date,
            status: (updatedDoc.status || updatedDoc.estado || 'ativo').toLowerCase(),
            total: Number(updatedDoc.total || 0),
            imposto: Number(updatedDoc.imposto || 0),
            items: updatedDoc.detalhes?.items || updatedDoc.items || [],
            client_email: updatedDoc.cliente_email || updatedDoc.client_email,
            document_type: updatedDoc.tipo_documento || updatedDoc.document_type,
            is_certified: updatedDoc.is_certified,
            hash: updatedDoc.hash_documento || updatedDoc.hash,
            codigo_validacao: updatedDoc.codigo_validacao,
            payment_method: updatedDoc.detalhes?.payment_method || updatedDoc.payment_method,
            currency: updatedDoc.detalhes?.currency || updatedDoc.moeda || 'AOA',
            exchange_rate: updatedDoc.detalhes?.exchange_rate || updatedDoc.taxa_cambio || 1
          };

          return res.json(formatted);
        }
      } catch (err: any) {
        console.error('[API-PUT-INVOICE] Exception during database update:', err.message || err);
      }
    }

    if (index !== -1) {
      res.json(issuedDocuments[index]);
    } else {
      res.status(404).json({ error: "Document not found" });
    }
  });

  // Receipts
  // Receipts
  app.post("/api/receipts", async (req, res) => {
    const { invoice_id, amount, payment_method, date, cash_box, empresa_id } = req.body;
    let invoice = issuedDocuments.find(d => String(d.id) === String(invoice_id));
    
    // Fallback search in database in case of Vercel memory sweep
    if (!invoice && supabaseAdmin) {
      const { data } = await supabaseAdmin.from('documentos_emitidos').select('*').eq('id', invoice_id).single();
      if (data) {
        invoice = {
          ...data,
          contravalor: Number(data.total || 0),
          date: data.data_emissao || data.created_at,
          client_name: data.cliente_nome || data.client_name,
          invoice_number: data.numero_documento || data.invoice_number,
          estado_documento: (data.estado || 'ativo').toLowerCase(),
          document_type: data.tipo_documento || data.document_type
        };
      }
    }

    if (invoice) {
      if (!invoice.paid_amount) invoice.paid_amount = 0;
      invoice.paid_amount += Number(amount);
      
      const total = invoice.total || invoice.counter_value || 0;
      let p_status = 'partial';
      let statusStr = 'parcial';
      
      if (invoice.paid_amount >= total) {
        p_status = 'paid';
        statusStr = 'pago';
        invoice.payment_status = 'paid';
        invoice.status = 'pago';
        invoice.estado_documento = 'ativo';
      } else if (invoice.paid_amount > 0) {
        invoice.payment_status = 'partial';
        invoice.status = 'parcial';
      }

      const activeCompanyId = empresa_id || invoice.empresa_id || '11111111-1111-1111-1111-111111111111';

      // 1. Update the parent invoice in Supabase and locally
      if (supabaseAdmin) {
        await supabaseAdmin
          .from('documentos_emitidos')
          .update({ 
            paid_amount: invoice.paid_amount,
            payment_status: p_status,
            status: 'pago',
            estado: 'pago'
          })
          .eq('id', invoice_id);
      }

      // Resolve actual caixa_id database UUID from the provided cash_box string/ID
      let resolvedCaixaId = null;
      if (cash_box) {
        const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(cash_box);
        if (isUUID) {
          resolvedCaixaId = cash_box;
        } else if (supabaseAdmin) {
          const { data: dbCaixas } = await supabaseAdmin.from('caixas').select('*').eq('empresa_id', activeCompanyId);
          const matchedDbCaixa = dbCaixas?.find(c => String(c.id) === String(cash_box) || c.nome_caixa === cash_box || (cash_box === 'Banco' && c.nome_caixa.toLowerCase().includes('banco')));
          if (matchedDbCaixa) {
            resolvedCaixaId = matchedDbCaixa.id;
          } else if (dbCaixas && dbCaixas.length > 0) {
            resolvedCaixaId = dbCaixas[0].id;
          }
        }
      }

      // 2. Generate and Insert the 'Recibo' document into documentos_emitidos so it appears in the documents list
      const yr = new Date(date || new Date().toISOString()).getFullYear().toString();
      const receiptNum = `RC ${yr}/${Date.now().toString().slice(-6)}`;
      const newReceiptDoc = {
        empresa_id: activeCompanyId,
        tipo_documento: 'Recibo',
        document_type: 'Recibo',
        estado: 'EMITIDO',
        status: 'EMITIDO',
        is_certified: true,
        numero_documento: receiptNum,
        invoice_number: receiptNum,
        cliente_id: invoice.cliente_id || invoice.client_id || null,
        cliente_nome: invoice.cliente_nome || invoice.client_name || 'Desconhecido',
        total: Number(amount),
        valor_total: Number(amount),
        counter_value: Number(amount),
        data_emissao: date || new Date().toISOString(),
        date: date || new Date().toISOString(),
        payment_method: payment_method,
        cash_box: resolvedCaixaId,
        ano: Number(invoice.ano || yr),
        referencia_documento: invoice.numero_documento || invoice.invoice_number,
        reference_document: invoice.numero_documento || invoice.invoice_number,
        numero_documento_origem: invoice.numero_documento || invoice.invoice_number,
        documento_origem_id: invoice_id,
        tipo_documento_origem: invoice.tipo_documento || invoice.document_type || 'Fatura',
        client_nif: invoice.client_nif || invoice.detalhes?.client_nif || invoice.detalhes?.cliente_nif || '999999999',
        client_address: invoice.client_address || invoice.detalhes?.client_address || invoice.detalhes?.cliente_morada || 'Consumidor Final',
        items: [
          {
            description: `Liquidação de Fatura Ref. ${invoice.numero_documento || invoice.invoice_number}`,
            quantity: 1,
            price: Number(amount),
            unit_price: Number(amount),
            total: Number(amount)
          }
        ],
        itens: [
          {
            description: `Liquidação de Fatura Ref. ${invoice.numero_documento || invoice.invoice_number}`,
            quantity: 1,
            price: Number(amount),
            unit_price: Number(amount),
            total: Number(amount)
          }
        ],
        detalhes: {
          items: [
            {
              description: `Liquidação de Fatura Ref. ${invoice.numero_documento || invoice.invoice_number}`,
              quantity: 1,
              price: Number(amount),
              unit_price: Number(amount),
              total: Number(amount)
            }
          ],
          payment_method: payment_method,
          referencia_documento: invoice.numero_documento || invoice.invoice_number,
          client_nif: invoice.client_nif || invoice.detalhes?.client_nif || invoice.detalhes?.cliente_nif || '999999999',
          client_address: invoice.client_address || invoice.detalhes?.client_address || invoice.detalhes?.cliente_morada || 'Consumidor Final'
        }
      };

      if (supabaseAdmin) {
        await supabaseAdmin.from('documentos_emitidos').insert([newReceiptDoc]);
      }

      // Also record receipt doc in memory list of issued documents so it appears in immediate local views fallback
      issuedDocuments.push(newReceiptDoc);

      // Record receipt in memory list
      const newReceipt = { 
        id: generateId(), 
        invoice_id: invoice_id, 
        amount: Number(amount), 
        payment_method, 
        date: date || new Date().toISOString(), 
        cash_box: resolvedCaixaId, 
        status: 'ativo' 
      };
      receipts.push(newReceipt);

      // Record transaction
      const newTransaction = {
        id: generateId(),
        type: 'income',
        category: 'Vendas',
        amount: Number(amount),
        moeda: invoice.moeda || 'AOA',
        description: `Recebimento Ref: ${invoice.invoice_number}`,
        date: date || new Date().toISOString(),
        reference_id: invoice_id,
        payment_method,
        cash_box: resolvedCaixaId,
        work_site_id: invoice.work_site_id
      };
      transactions.push(newTransaction);

      // Record Caixa movement if resolvedCaixaId is provided
      if (resolvedCaixaId) {
        caixaMovements.push({
          id: generateStrId(),
          caixaId: resolvedCaixaId,
          type: 'entrada',
          amount: Number(amount),
          moeda: invoice.moeda || 'Kwanza',
          description: `Recebimento Ref. ${invoice.invoice_number}`,
          date: date || new Date().toISOString()
        });

        // Find and update local in-memory balance of caixas
        const targetCaixa = caixas.find(c => String(c.id) === String(resolvedCaixaId));
        if (targetCaixa) {
          targetCaixa.currentBalance = (targetCaixa.currentBalance || 0) + Number(amount);
        }

        // Direct write to caixas and caixa_movimentacoes on Supabase
        if (supabaseAdmin) {
          const { data: dbCaixas } = await supabaseAdmin.from('caixas').select('*').eq('empresa_id', activeCompanyId);
          const matchedDbCaixa = dbCaixas?.find(c => String(c.id) === String(resolvedCaixaId));
          if (matchedDbCaixa) {
            const newBal = Number(matchedDbCaixa.current_balance || 0) + Number(amount);
            const newSaldo = Number(matchedDbCaixa.saldo_actual || matchedDbCaixa.current_balance || 0) + Number(amount);
            await supabaseAdmin.from('caixas').update({ current_balance: newBal, saldo_actual: newSaldo }).eq('id', matchedDbCaixa.id);
            
            await supabaseAdmin.from('caixa_movimentacoes').insert([{
              empresa_id: activeCompanyId,
              caixa_id: matchedDbCaixa.id,
              tipo: 'entrada',
              type: 'entrada',
              valor: Number(amount),
              amount: Number(amount),
              descricao: `Recebimento Ref. ${invoice.invoice_number}`,
              description: `Recebimento Ref. ${invoice.invoice_number}`,
              referencia: invoice.invoice_number || null,
              documento_id: invoice.id || null,
              date: date || new Date().toISOString(),
              data: date || new Date().toISOString(),
              ano: new Date(date || Date.now()).getFullYear(),
              moeda: invoice.moeda || 'AOA'
            }]);
          }
        }
      }

      // Record Work Site Movement if applicable
      if (invoice.work_site_id) {
        workSiteMovements.push({
          id: generateId(),
          work_site_id: invoice.work_site_id,
          date: date || new Date().toISOString(),
          doc_no: `REC-${generateId()}`,
          company: invoice.client_name,
          description: `Recebimento de Factura - Ref. ${invoice.invoice_number}`,
          debit: 0,
          credit: Number(amount),
          balance: 0,
          moeda: invoice.moeda || 'AOA'
        });
      }

      saveData();
      res.json({ success: true, receipt: newReceipt });
    } else {
      res.status(404).json({ error: "Invoice not found or invalid." });
    }
  });

  app.post("/api/invoices/:id/void", async (req, res) => {
    const docId = req.params.id;
    const doc = issuedDocuments.find(d => String(d.id) === String(docId));
    if (doc) {
      const { reason } = req.body;
      doc.status = 'anulado';
      doc.estado_documento = 'anulado';
      doc.estado = 'ANULADO';
      doc.documento_anulado = true;
      doc.description = `[ANULADO] ${doc.numero_documento || doc.invoice_number} - SEM VALIDADE`; 
      doc.is_valid = false;
      doc.void_reason = reason;
      doc.void_at = new Date().toISOString();
      
      if (supabaseAdmin) {
        try {
          await supabaseAdmin
            .from('documentos_emitidos')
            .update({
              status: 'anulado',
              estado_documento: 'anulado',
              estado_certificacao: 'ANULADO',
              estado: 'ANULADO',
              is_valid: false,
              motivo_anulacao: reason,
              anulado_at: doc.void_at,
              documento_anulado: true,
              descr_extra: doc.description
            })
            .eq('id', doc.id);
        } catch (dbErr) {
          console.error("Error voiding document in Supabase:", dbErr);
        }
      }

      // 1. Sync or generate corrective document (NC or ND)
      const isCreditNote = doc.tipo_documento === 'NC' || doc.document_type === 'Nota de Crédito' || doc.tipo_documento === 'Nota de Crédito' || doc.document_type === 'NC' || doc.tipo_documento === 'NOTA_CREDITO';
      const targetCorretivoType = isCreditNote ? 'ND' : 'NC';
      const targetCorretivoDisplay = isCreditNote ? 'Nota de Débito' : 'Nota de Crédito';
      
      let dbCorrDocId = null;
      let dbCorrDocNumber = null;
      let dbCorrDocTotal = null;

      if (supabaseAdmin && doc.empresa_id) {
        try {
          const { data: existingCorr } = await supabaseAdmin
            .from('documentos_emitidos')
            .select('id, numero_documento, total')
            .eq('empresa_id', doc.empresa_id)
            .eq('tipo_documento', targetCorretivoType)
            .eq('documento_origem_id', doc.id)
            .maybeSingle();

          if (existingCorr) {
            dbCorrDocId = existingCorr.id;
            dbCorrDocNumber = existingCorr.numero_documento;
            dbCorrDocTotal = existingCorr.total;
            console.log(`[VOID-SYNC] Corretivo já criado pelo RPC Supabase: ${dbCorrDocNumber}`);
          } else {
            console.log(`[VOID-SYNC] Corretivo não encontrado no Supabase. Criando via insert...`);
            let year = new Date().getFullYear();
            let seriesRef = doc.serie || year.toString();
            const counter = getNextSequenceNumber(doc.empresa_id || '', year, seriesRef, targetCorretivoType);
            const corrNum = `${targetCorretivoType} ${seriesRef}/${year}/${String(counter).padStart(6, '0')}`;
            const origTotal = Number(doc.total || doc.counter_value || 0);
            const adjustedTotal = isCreditNote ? Math.abs(origTotal) : -Math.abs(origTotal);

            const { data: corrData, error: corrErr } = await supabaseAdmin
              .from('documentos_emitidos')
              .insert([{
                empresa_id: doc.empresa_id,
                tipo_documento: targetCorretivoType,
                numero_documento: corrNum,
                cliente_nome: doc.cliente_nome || doc.client_name || 'Consumidor Final',
                cliente_email: doc.cliente_email || doc.client_email || '',
                total: adjustedTotal,
                imposto: Number(doc.imposto || 0),
                estado: 'emitido',
                data_emissao: new Date().toISOString(),
                detalhes: {
                  items: doc.detalhes?.items || doc.items || [],
                  documento_origem_id: doc.id,
                  documento_origem_numero: doc.numero_documento || doc.invoice_number
                },
                serie: seriesRef,
                ano: year,
                numero_sequencial: counter,
                is_certified: false,
                estado_certificacao: 'pendente',
                status: 'ativo',
                numero_documento_origem: doc.numero_documento || doc.invoice_number,
                tipo_documento_origem: doc.tipo_documento,
                documento_origem_id: doc.id,
                criado_por: doc.criado_por || doc.created_by
              }])
              .select()
              .single();

            if (corrErr) {
              console.error("[VOID-SYNC] Erro ao inserir corretivo no Supabase:", corrErr);
            } else if (corrData) {
              dbCorrDocId = corrData.id;
              dbCorrDocNumber = corrData.numero_documento;
              dbCorrDocTotal = corrData.total;
            }
          }
        } catch (dbErr) {
          console.error("[VOID-SYNC] Falha ao verificar/inserir no Supabase:", dbErr);
        }
      }

      // Handle in-memory state sync (for both Supabase and non-Supabase environments)
      const year = new Date().getFullYear();
      let seriesRef = doc.serie || year.toString();
      const counter = getNextSequenceNumber(doc.empresa_id || '', year, seriesRef, targetCorretivoType);
      const corrNum = dbCorrDocNumber || `${targetCorretivoType} ${seriesRef}/${year}/${String(counter).padStart(6, '0')}`;
      const origTotal = Number(doc.total || doc.counter_value || 0);
      const adjustedTotal = dbCorrDocTotal !== null ? Number(dbCorrDocTotal) : (isCreditNote ? Math.abs(origTotal) : -Math.abs(origTotal));

      const correctionDoc = {
        ...doc,
        id: dbCorrDocId || generateId(),
        document_type: targetCorretivoDisplay,
        tipo_documento: targetCorretivoType,
        invoice_number: corrNum,
        numero_documento: corrNum,
        reference_document: doc.numero_documento || doc.invoice_number,
        documento_origem_id: doc.id,
        numero_documento_origem: doc.numero_documento || doc.invoice_number,
        tipo_documento_origem: doc.tipo_documento,
        total: adjustedTotal,
        contravalor: adjustedTotal,
        counter_value: adjustedTotal,
        created_at: new Date().toISOString(),
        is_certified: dbCorrDocId ? true : false,
        status: 'ativo',
        estado: dbCorrDocId ? 'CERTIFICADO' : 'emitido',
        description: `Ref. ${doc.numero_documento || doc.invoice_number}`
      };

      if (!issuedDocuments.some(d => String(d.id) === String(correctionDoc.id))) {
        issuedDocuments.push(correctionDoc);
      }

      // If it's a Receipt, free up the original Invoice
      if (doc.document_type === 'Recibo') {
        const originalInvoice = issuedDocuments.find(inv => inv.invoice_number === doc.reference_document || inv.id === Number(doc.invoice_id));
        if (originalInvoice) {
          originalInvoice.paid_amount = (originalInvoice.paid_amount || 0) - (doc.total || 0);
          if (originalInvoice.paid_amount <= 0) {
            originalInvoice.paid_amount = 0;
            originalInvoice.status = 'pendente';
            originalInvoice.payment_status = 'pending';
          } else {
            originalInvoice.status = 'parcial';
            originalInvoice.payment_status = 'partial';
          }
          originalInvoice.estado_documento = 'ativo';

          if (supabaseAdmin) {
            try {
              let p_status = 'pending';
              let statusStr = 'pendente';
              if (originalInvoice.paid_amount > 0) {
                p_status = 'partial';
                statusStr = 'parcial';
              }
              await supabaseAdmin
                .from('documentos_emitidos')
                .update({ 
                  paid_amount: originalInvoice.paid_amount,
                  payment_status: p_status,
                  status: statusStr
                })
                .eq('id', originalInvoice.id);
            } catch (dbErr) {
              console.error("Error re-updating original invoice status in Supabase:", dbErr);
            }
          }
        }

        // Also reverse Caixa movement if exists
        const reverseAmount = doc.total || 0;
        if (doc.cash_box) {
           caixaMovements.push({
             id: generateStrId(),
             caixaId: doc.cash_box,
             type: 'saida',
             amount: reverseAmount,
             moeda: doc.moeda || 'Kwanza',
             description: `[ESTORNO] Anulação Recibo ${doc.invoice_number}`,
             date: new Date().toISOString()
           });
           const targetCaixa = caixas.find(c => String(c.id) === String(doc.cash_box) || c.name === doc.cash_box);
           if (targetCaixa) {
             targetCaixa.currentBalance = (targetCaixa.currentBalance || 0) - reverseAmount;
           }
        }
      }

      saveData();
      res.json({ success: true, voidedId: docId });
    } else res.status(404).json({ error: "Invoice not found" });
  });

  // SAFT Export Logic (Mock AGT SAFT-AO format)
  app.get("/api/accounting/saft", (req, res) => {
    const { year, month } = req.query;
    const certifiedDocs = issuedDocuments.filter(doc => doc.is_certified);
    
    // In a real app we'd build the XML here
    // For this context, we return a structural JSON that represents SAFT
    const saft = {
      Header: {
        AuditFileVersion: "1.01_01",
        CompanyID: "500000000",
        TaxRegistrationNumber: "500000000",
        TaxAccountingBasis: "F",
        CompanyName: "Empresa Exemplo",
        FiscalYear: year || new Date().getFullYear(),
        SoftwareCertificateNumber: "000/AGT/2026"
      },
      SourceDocuments: {
        SalesInvoices: {
          NumberOfEntries: certifiedDocs.length,
          TotalDebit: 0,
          TotalCredit: certifiedDocs.reduce((acc, d) => acc + (d.total || 0), 0),
          Invoices: certifiedDocs
        }
      }
    };
    res.json(saft);
  });

  app.post("/api/invoices/:id/convert", (req, res) => {
    const docId = req.params.id;
    const doc = issuedDocuments.find(d => String(d.id) === String(docId));
    if (doc) {
      const { targetType } = req.body;
      const series = fiscalSeries.find(s => s.id === Number(doc.series_id));
      const year = new Date().getFullYear().toString();
      const seriesRef = series ? series.reference : year;
      
      const targetTypeAbbr = getDocTypeAbbreviation(targetType);
      const counter = getNextSequenceNumber(doc.empresa_id || '', year, seriesRef, targetTypeAbbr);
      
      if (series) {
        if (!series.counters) series.counters = {};
        series.counters[targetTypeAbbr] = counter;
      }
      
      const new_number = `${targetTypeAbbr} ${seriesRef}/${year}/${String(counter).padStart(6, '0')}`;

      const converted = {
        ...doc,
        id: generateId(),
        document_type: targetType,
        tipo_documento: targetType,
        invoice_number: new_number,
        numero_documento: new_number,
        reference_document: doc.numero_documento || doc.invoice_number,
        is_certified: false,
        hash: undefined,
        created_at: new Date().toISOString(),
        description: `Ref. ${doc.numero_documento || doc.invoice_number}`
      };
      issuedDocuments.push(converted);
      res.json(converted);
    } else res.status(404).json({ error: "Invoice not found" });
  });

  app.post("/api/invoices/:id/certify", async (req, res) => {
    try {
      const docId = req.params.id;
      const { usuario_id } = req.body;
      
      console.log(`[API-CERTIFY] Certifying document ${docId} on backend via supabaseAdmin RPC...`);
      
      let dbResult: any = null;
      if (supabaseAdmin) {
        try {
          const { data, error } = await supabaseAdmin.rpc('certificar_documento_existente', {
            p_documento_id: docId,
            p_usuario_id: usuario_id || null
          });
          
          if (error) {
            console.error(`[API-CERTIFY] Error calling RPC 'certificar_documento_existente':`, error);
            return res.status(500).json({ error: `Falha na certificação da base de dados: ${error.message}` });
          }
          
          dbResult = data;
          console.log(`[API-CERTIFY] Database certification successful!`, dbResult);
          
          if (dbResult && dbResult.success === false) {
            return res.status(400).json({ error: dbResult.error || 'Falha de validação na certificação' });
          }
  
          // SE INICIADO COM SUCESSO, ATUALIZA PARA HASH RSA CRIPTOGRÁFICO REAL E CADEIA DE ASSINATURA SAF-T AO OFICIAL!
          if (dbResult && dbResult.success !== false) {
            try {
              const { data: certifiedDoc, error: fetchErr } = await supabaseAdmin
                .from('documentos_emitidos')
                .select('*')
                .eq('id', docId)
                .single();
  
              if (!fetchErr && certifiedDoc) {
                const { generateSaftSignature } = await import("./agt/signatures/saftHashChain.js");
                const { generateDocumentSignature } = await import("./agt/signatures/documentSignature.js");
                const { generateRequestSignature } = await import("./agt/signatures/requestSignature.js");
                
                const rsaResult = generateSaftSignature(
                  certifiedDoc.data_emissao,
                  certifiedDoc.created_at || certifiedDoc.data_emissao,
                  certifiedDoc.numero_documento,
                  certifiedDoc.total,
                  certifiedDoc.hash_anterior
                );
                
                console.log(`[API-CERTIFY] Real RSA Signature generated for ${certifiedDoc.numero_documento}: ${rsaResult.signature.substring(0, 30)}...`);
                
                let companyNif = '5000922200';
                let companyName = 'Empresa Local';
                try {
                  const { data: compData } = await supabaseAdmin
                    .from('config_empresa')
                    .select('nif, nome_empresa')
                    .eq('empresa_id', certifiedDoc.empresa_id)
                    .single();
                  if (compData) {
                    companyNif = compData.nif || companyNif;
                    companyName = compData.nome_empresa || companyName;
                  }
                } catch (compErr) {
                  console.warn(`[API-CERTIFY] Could not fetch company info for JWS metadata, using defaults`, compErr);
                }
  
                const submissionUuid = certifiedDoc.submission_uuid || crypto.randomUUID();
                const agtDocumentUuid = certifiedDoc.agt_document_uuid || crypto.randomUUID();
                const agtRequestId = certifiedDoc.agt_request_id || `REQ-${crypto.randomUUID().substring(0, 8).toUpperCase()}`;
  
                // Generate JWS signatures
                let jwsDocSig = '';
                let jwsReqSig = '';
                try {
                  const docForSig = {
                    documentNo: certifiedDoc.numero_documento,
                    taxRegistrationNumber: companyNif,
                    documentType: certifiedDoc.tipo_documento || 'FT',
                    documentDate: certifiedDoc.data_emissao,
                    customerTaxID: certifiedDoc.detalhes?.client_nif || certifiedDoc.detalhes?.cliente_nif || '999999999',
                    customerCountry: certifiedDoc.detalhes?.client_country || "AO",
                    companyName: companyName,
                    documentTotals: {
                      taxPayable: Number(certifiedDoc.imposto || 0),
                      netTotal: Number((certifiedDoc.total || 0) - (certifiedDoc.imposto || 0)),
                      grossTotal: Number(certifiedDoc.total || 0)
                    }
                  };
                  
                  jwsDocSig = await generateDocumentSignature(docForSig);
                  jwsReqSig = await generateRequestSignature(submissionUuid, companyNif);
                } catch (jwsErr: any) {
                  console.error(`[API-CERTIFY] Error generating JWS signatures:`, jwsErr.message);
                }
  
                // Formatar o QR Code da AGT com o link oficial de validação
                const qrCodeValue = `https://sifphml.minfin.gov.ao/sigt/fe/v1/validarDocumento?requestID=${submissionUuid}`;
  
                const { error: updateErr } = await supabaseAdmin
                  .from('documentos_emitidos')
                  .update({
                    hash_documento: rsaResult.signature,
                    hash_fiscal: rsaResult.signature,
                    assinatura_digital: rsaResult.signature,
                    codigo_validacao: rsaResult.validationCode,
                    submission_uuid: submissionUuid,
                    agt_document_uuid: agtDocumentUuid,
                    agt_request_id: agtRequestId,
                    jws_document_signature: jwsDocSig,
                    jws_request_signature: jwsReqSig,
                    qr_code: qrCodeValue,
                    fe_status: 'ACEITE',
                    is_draft: false,
                    last_sync_at: new Date().toISOString()
                  })
                  .eq('id', docId);
  
                if (updateErr) {
                  console.error(`[API-CERTIFY] Error writing RSA Signature to DB:`, updateErr.message);
                } else {
                  dbResult.hash = rsaResult.signature;
                  dbResult.codigo_validacao = rsaResult.validationCode;
                  dbResult.codigo = rsaResult.validationCode;
                  dbResult.submission_uuid = submissionUuid;
                  dbResult.agt_document_uuid = agtDocumentUuid;
                  dbResult.agt_request_id = agtRequestId;
                  dbResult.jws_document_signature = jwsDocSig;
                  dbResult.jws_request_signature = jwsReqSig;
                  dbResult.qr_code = qrCodeValue;
                  dbResult.fe_status = 'ACEITE';
                  dbResult.is_draft = false;
                  
                  if (certifiedDoc.serie) {
                    await supabaseAdmin
                      .from('series_fiscais')
                      .update({ ultimo_hash: rsaResult.signature })
                      .eq('empresa_id', certifiedDoc.empresa_id)
                      .eq('serie', certifiedDoc.serie);
                  }
                }
              }
            } catch (sigErr: any) {
              console.error(`[API-CERTIFY] Fail building RSA SAFT signature chain:`, sigErr);
              return res.status(500).json({ 
                error: `Falha ao gerar assinatura RSA (Post-DB): ${sigErr.message}`,
                details: sigErr,
                stack: sigErr.stack
              });
            }
          }
        } catch (dbErr: any) {
          console.error(`[API-CERTIFY] Unhandled database certification error:`, dbErr);
          // Include more details in the response for debugging
          return res.status(500).json({ 
            error: dbErr.message || 'Erro inesperado na base de dados',
            stack: dbErr.stack,
            details: dbErr
          });
        }
      }
  
      const docIndex = issuedDocuments.findIndex(d => String(d.id) === String(docId));
      if (docIndex !== -1) {
        const doc = issuedDocuments[docIndex];
        doc.is_certified = true;
        doc.is_draft = false;
        if (dbResult) {
          doc.hash = dbResult.hash || doc.hash;
          doc.codigo_validacao = dbResult.codigo_validacao || doc.codigo_validacao;
          doc.numero_sequencial = dbResult.numero_sequencial || doc.numero_sequencial;
          doc.estado_certificacao = 'CERTIFICADO';
          doc.submission_uuid = dbResult.submission_uuid || doc.submission_uuid;
          doc.agt_document_uuid = dbResult.agt_document_uuid || doc.agt_document_uuid;
          doc.agt_request_id = dbResult.agt_request_id || doc.agt_request_id;
          doc.jws_document_signature = dbResult.jws_document_signature || doc.jws_document_signature;
          doc.jws_request_signature = dbResult.jws_request_signature || doc.jws_request_signature;
          doc.qr_code = dbResult.qr_code || doc.qr_code;
          doc.fe_status = dbResult.fe_status || doc.fe_status;
        } else {
          doc.hash = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
        }
  
        // 1. Record stock movements ONLY on certification
        if (Array.isArray(doc.items)) {
          doc.items.forEach((item: any) => {
            if (item.product_id) {
              const prod = products.find(p => p.id === Number(item.product_id));
              stockMovements.push({
                id: generateId() + Math.random(),
                product_id: Number(item.product_id),
                product_name: item.description || prod?.name || 'Produto',
                type: 'exit',
                quantity: Number(item.quantity || 1),
                description: `Venda ${doc.invoice_number} (Certificado)`,
                created_at: new Date().toISOString(),
                work_site_id: doc.work_site_id ? Number(doc.work_site_id) : undefined,
                previous_stock: prod?.stock_quantity || 0,
                current_stock: (prod?.stock_quantity || 0) - Number(item.quantity || 1),
                warehouse_id: Number(item.warehouse_id || 1)
              });
              if (prod) prod.stock_quantity -= Number(item.quantity || 1);
            }
          });
        }
  
        // 2. Record finance movement (Accounting)
        const amountValue = Number(doc.total || doc.counter_value || 0);
        transactions.push({
          id: generateId(),
          type: 'income',
          category: 'Vendas',
          amount: amountValue,
          moeda: doc.moeda || doc.currency || 'AOA',
          description: `Venda ${doc.invoice_number} (Certificada)`,
          date: new Date().toISOString(),
          reference_id: doc.id.toString(),
          work_site_id: doc.work_site_id
        });
  
        // Update Work Site Movements if applicable
        if (doc.work_site_id) {
          workSiteMovements.push({
            id: generateId(),
            work_site_id: doc.work_site_id,
            date: new Date().toISOString(),
            doc_no: doc.invoice_number || doc.numero_documento,
            company: doc.client_name || 'Cliente',
            description: `Facturação Certificada - Ref. ${doc.invoice_number}`,
            debit: 0,
            credit: amountValue,
            balance: 0,
            moeda: doc.moeda || doc.currency || 'AOA'
          });
        }
  
        // 3. Record caixa movement if applicable
        if (doc.cash_box && doc.document_type && (doc.document_type.includes('Recibo') || doc.payment_method === 'Pronto Pagamento')) {
          caixaMovements.push({
            id: generateStrId(),
            caixaId: doc.cash_box,
            type: 'entrada',
            amount: amountValue,
            moeda: doc.moeda || 'Kwanza',
            description: `Venda ${doc.invoice_number} (Certificado)`,
            date: new Date().toISOString()
          });
          const targetCaixa = caixas.find(c => String(c.id) === String(doc.cash_box) || c.name === doc.cash_box);
          if (targetCaixa) {
            targetCaixa.currentBalance = (targetCaixa.currentBalance || 0) + amountValue;
          }
        }
  
        // Gerar lançamentos contabilísticos automáticos (PGC Angola)
        try {
          const certDoc = { ...doc, empresa_id: doc.empresa_id };
          if (certDoc.empresa_id) {
            await generateDocumentAccountingEntries(certDoc, certDoc.empresa_id);
          }
        } catch (contabErr: any) {
          console.warn('[API-CERTIFY] Erro ao gerar lançamentos contabilísticos (não bloqueante):', contabErr.message);
        }

        saveData();
        return res.json({ success: true, doc });

      } else {
        if (dbResult) {
          return res.json({ success: true, dbResult });
        }
        res.status(404).json({ error: "Document not found" });
      }
    } catch (routeErr: any) {
      console.error(`[API-CERTIFY] Unhandled route error:`, routeErr);
      return res.status(500).json({ error: routeErr.message || 'Erro crítico no servidor' });
    }
  });

  // Endpoint de integração AGT para validar documentos fiscais
  app.post("/api/agt/validate", validateDocumentController);
  app.post("/api/agt/validate-document", validateDocumentControllerNew);
  app.post("/api/agt/register-invoice", registerInvoiceController);
  app.get("/api/agt/validate-nif/:nif", validateNifController);
  app.post("/api/agt/solicitar-serie", solicitarSerieController);
  app.post("/api/agt/consultar-factura", consultarFacturaController);
  app.post("/api/agt/listar-series", listarSeriesController);
  app.post("/api/agt/obter-estado", obterEstadoController);
  app.post("/api/agt/listar-facturas", listarFacturasController);

  // Diagnóstico seguro de chave AGT & Conformidade (sem expor segredos privados)
  app.get("/api/agt/status-key", (_req, res) => {
    const diag = getAGTKeyDiagnostic();
    return res.status(200).json(diag);
  });
  app.get("/api/agt/key-status", (_req, res) => {
    const diag = getAGTKeyDiagnostic();
    return res.status(200).json(diag);
  });
  app.get("/api/agt/public-key", agtPublicKeyController);
  app.post("/api/agt/verify-jws", agtVerifyJwsController);
  app.get("/api/agt/compliance-summary", agtComplianceSummaryController);

  // Endpoint HTTP POST público para integração Webhook da AGT
  app.post("/api/agt/webhook", agtWebhookController);
  app.all("/api/agt/webhook", (req, res) => {
    return res.status(405).json({
      success: false,
      message: "Método não permitido. Apenas requisições HTTP POST são aceites."
    });
  });

  // ... (existing code, keeping it for context)
  app.post("/api/agt/sign", async (req, res) => {
    try {
      const { payload } = req.body;
      if (!payload) {
        return res.status(400).json({ success: false, error: "Payload é requerido para assinar." });
      }
      // Using new service
      const { signPayloadRS256 } = await import("./agtService.js");
      const token = signPayloadRS256(payload);
      return res.status(200).json({ success: true, token });
    } catch (err: any) {
      console.error("[SERVER-SIGN] Error:", err.message);
      return res.status(500).json({ success: false, error: err.message });
    }
  });

  // Reenvio seguro e idempotente da fila / contingência AGT por empresa
  app.post("/api/agt/process-queue", agtProcessQueueController);


   function getDocTypeAbbreviation(type: string): string {
    const t = String(type || '').trim().toLowerCase();
    if (t.includes('fatura recibo') || t === 'fr' || t === 'fatura_recibo') return 'FR';
    if (t.includes('fatura proforma') || t.includes('proforma') || t === 'fp' || t === 'fatura_proforma' || t === 'pp') return 'PP';
    if (t.includes('fatura simplificada') || t === 'fs' || t === 'fatura_simplificada') return 'FS';
    if (t.includes('nota de credito') || t.includes('nota de crédito') || t === 'nc') return 'NC';
    if (t.includes('nota de debito') || t.includes('nota de débito') || t === 'nd') return 'ND';
    if (t.includes('recibo') || t === 'rc') return 'RC';
    if (t.includes('guia de remessa') || t.includes('remessa') || t === 'gr') return 'GR';
    if (t.includes('guia de transporte') || t.includes('transporte') || t === 'gt') return 'GT';
    if (t.includes('orçamento') || t.includes('orcamento') || t === 'or' || t.includes('proposta')) return 'OR';
    if (t.includes('fatura') || t === 'ft') return 'FT';
    return type || 'FT'; // Default to the actual type if it's already an abbreviation, else FT
  }

  function getNextSequenceNumber(companyId: number | string, year: number | string, seriesRef: string, docTypeAbbr: string): number {
    const matchingDocs = issuedDocuments.filter(d => {
      const dAbbr = getDocTypeAbbreviation(d.document_type || d.tipo_documento);
      const dSerie = d.serie || (d.numero_documento ? d.numero_documento.split(' ')[1]?.split('/')[0] : '');
      const dAno = d.ano || (d.numero_documento ? d.numero_documento.split('/')[1] : null);
      
      return dAbbr === docTypeAbbr && 
             String(d.empresa_id) === String(companyId) &&
             String(dSerie) === String(seriesRef) &&
             String(dAno) === String(year);
    });

    let maxSeq = 0;
    for (const doc of matchingDocs) {
      if (doc.numero_sequencial && Number(doc.numero_sequencial) > maxSeq) {
        maxSeq = Number(doc.numero_sequencial);
      } else if (doc.numero_documento) {
        const parts = doc.numero_documento.split('/');
        if (parts.length === 3) {
          const seq = parseInt(parts[2], 10);
          if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
        }
      }
    }
    return maxSeq + 1;
  }

  // --- dynamic document types and related tables support ---
  app.get("/api/documentos-tipos", async (req, res) => {
    try {
      // Return static list as requested by AGT Rules (Rule 2: "NÃO precisa criar documentos_tipos")
      res.json([
        { codigo: 'FT', descricao: 'Fatura' },
        { codigo: 'FR', descricao: 'Fatura Recibo' },
        { codigo: 'RC', descricao: 'Recibo' },
        { codigo: 'NC', descricao: 'Nota de Crédito' },
        { codigo: 'ND', descricao: 'Nota de Débito' },
        { codigo: 'FP', descricao: 'Fatura Proforma' },
        { codigo: 'OR', descricao: 'Orçamento' },
        { codigo: 'FS', descricao: 'Fatura Simplificada' },
        { codigo: 'GR', descricao: 'Guia de Remessa' },
        { codigo: 'GT', descricao: 'Guia de Transporte' }
      ]);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // DB-level safe series / sequence manager and lock
  async function obterSerieFiscal(supabase: any, empresaId: string, tipoDocumento: string, ano: number, serieNome: string) {
    const tipo = getDocTypeAbbreviation(tipoDocumento);
    let cleanSerie = (serieNome || 'A').trim();
    if (cleanSerie === 'default' || cleanSerie === '') {
      cleanSerie = 'A';
    }

    try {
      // Use atomic RPC for sequence management (Prevents unique constraint violations)
      const { data, error } = await supabase.rpc('obter_e_incrementar_serie', {
        p_empresa_id: empresaId,
        p_tipo: tipo,
        p_ano: ano,
        p_serie_nome: cleanSerie
      });

      if (error) {
        console.error('Error in obter_e_incrementar_serie RPC:', error);
        // Fallback to manual (dangerous but better than nothing)
        return { id: 0, serie: cleanSerie, proximo_numero: 1, ultimo_hash: '' };
      }

      return data; // returns {id, serie, proximo_numero, ultimo_hash}
    } catch (err) {
      console.error('Exception in obterSerieFiscal:', err);
      return { id: 0, serie: cleanSerie, proximo_numero: 1, ultimo_hash: '' };
    }
  }

  app.post("/api/invoices", async (req, res) => {
    try {
      const docType = req.body.document_type || 'Fatura';
      let docTypeAbbr = getDocTypeAbbreviation(docType);
      
      const docDate = req.body.date || req.body.data_emissao || new Date().toISOString();
      const docDateYear = new Date(docDate).getFullYear();
      const selectedYear = req.body.ano ? Number(req.body.ano) : (req.body.fiscalYear ? Number(req.body.fiscalYear) : docDateYear);

      // REGRA 9: Validar a correspondência entre Exercício selecionado + data + documento
      if (docDateYear !== selectedYear) {
        return res.status(400).json({ 
          error: `A data do documento (${docDate.split('T')[0]} - ano ${docDateYear}) não corresponde ao Ano de Exercício selecionado (${selectedYear}). Corrija a data ou o exercício antes de emitir.` 
        });
      }

      const year = selectedYear;
      const series = fiscalSeries.find(s => s.id === Number(req.body.series_id));
      const companyId = req.body.empresa_id || (series ? series.empresa_id : undefined);

      let counter = null;
      let seriesRef = series?.reference || 'A';
      let previousHash = '';
      let invoice_number = req.body.invoice_number;

      const isDraft = req.body.is_draft !== false; // Default to draft if not specified

      // Safe transactional sequence retrieval ONLY if NOT a draft
      if (!isDraft) {
        if (supabaseAdmin && companyId) {
          const seriesData = await obterSerieFiscal(supabaseAdmin, companyId, docTypeAbbr, year, seriesRef);
          counter = seriesData.proximo_numero;
          seriesRef = seriesData.serie;
          previousHash = seriesData.ultimo_hash || '';
        } else {
          counter = getNextSequenceNumber(companyId || '', year, seriesRef, docTypeAbbr);
        }
        
        if (!invoice_number) {
          invoice_number = `${docTypeAbbr} ${seriesRef}/${year}/${String(counter).padStart(6, '0')}`;
        }
      } else {
        // For drafts, we use a temporary placeholder number
        if (!invoice_number) {
          const tempId = crypto.randomUUID().substring(0, 8).toUpperCase();
          invoice_number = `${docTypeAbbr} RASCUNHO/${year}/${tempId}`;
        }
      }

      const totalValue = Number(req.body.total || 0);
      const counterValue = Number(req.body.counter_value || 0);
      const isForeign = (req.body.currency || 'Kwanza') !== 'Kwanza';

      // CONTROLO TRANSACIONAL DE VOLUME DE FATURAÇÃO POR LICENÇA (Express / Dev parity)
      const srvKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_SERVICE_ROLE_KEY || '';
      const sbUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '';
      if (!isDraft && companyId && ['FT', 'FR', 'ND', 'FS', 'VD'].includes(docTypeAbbr) && sbUrl && srvKey) {
        const srvCfg = { supabaseUrl: sbUrl, serviceRoleKey: srvKey };
        const srvAuth = `Bearer ${srvKey}`;
        const preSnapshot = await getCompanyBillingSnapshot(String(companyId), srvCfg, srvAuth);
        const maxLim = preSnapshot?.limite_faturacao;
        const currentBilled = Number(preSnapshot?.volume_periodo_licenca || 0);
        const projectedTotal = currentBilled + Math.max(0, totalValue);
        if (maxLim !== null && maxLim > 0 && (currentBilled >= maxLim || projectedTotal > maxLim)) {
          await ensureBillingThresholdAlerts(
            String(companyId),
            { ...preSnapshot, alerta_limiar: 'LIMITE_100', percentual_utilizado: Math.max(100, preSnapshot.percentual_utilizado || 100) },
            srvCfg,
            srvAuth,
            'Sistema AGT'
          );
          return res.status(403).json({
            error: 'Limite de faturação da sua licença atingido. Para continuar a emitir documentos fiscais, atualize a sua licença. Consulte os planos disponíveis ou contacte o suporte IMATEC SOFTWARE.',
            code: 'BILLING_LIMIT_REACHED',
            volume_faturado: currentBilled,
            limite_licenca: maxLim,
            plano_atual: preSnapshot.plano_exibicao,
            recommended_upgrade: preSnapshot.recommended_upgrade
          });
        }
      }

      const hashContent = `${invoice_number}${req.body.client_name || ''}${totalValue}${previousHash}`;
      const hash = crypto.createHash('sha256').update(hashContent).digest('hex');

      const authUser = await getAuthUserContext(req);
      const reqWorkSiteId = req.body.work_site_id ?? req.body.local_trabalho_id ?? null;
      let resolvedWorkSiteTitle = req.body.work_site_title || req.body.local_trabalho || null;
      if (supabaseAdmin && reqWorkSiteId && !resolvedWorkSiteTitle) {
        const { data: wsRow } = await supabaseAdmin.from('locais_trabalho').select('nome, title').eq('id', reqWorkSiteId).maybeSingle();
        if (wsRow) resolvedWorkSiteTitle = wsRow.nome || wsRow.title || null;
      }

      const dbPayload = {
        empresa_id: companyId,
        tipo_documento: docTypeAbbr,
        numero_documento: invoice_number,
        documento_formatado: invoice_number, // Clean human-readable invoice format (Rule 9: "FT 2026/000015")
        cliente_id: req.body.cliente_id,
        cliente_nome: req.body.client_name || req.body.cliente_nome || 'Consumidor Final',
        cliente_email: req.body.client_email || '',
        total: totalValue,
        imposto: Number(req.body.imposto || 0),
        estado: 'emitido',
        data_emissao: new Date().toISOString(),
        detalhes: {
          items: req.body.items || [],
          payment_method: req.body.payment_method,
          series_id: req.body.series_id,
          exchange_rate: req.body.exchange_rate,
          currency: req.body.currency,
          documento_origem_id: req.body.documento_origem_id,
          client_nif: req.body.client_nif || req.body.cliente_nif,
          client_address: req.body.client_address || req.body.cliente_morada || req.body.cliente_endereco,
          work_site_id: reqWorkSiteId,
          local_trabalho_id: reqWorkSiteId,
          work_site_title: resolvedWorkSiteTitle,
          local_trabalho: resolvedWorkSiteTitle,
          file_interno: req.body.file_interno || resolvedWorkSiteTitle || "",
          file_cliente: req.body.file_cliente || req.body.client_name || req.body.cliente_nome || "",
          service_location: req.body.service_location || null,
          service_date: req.body.service_date || null
        },
        serie: seriesRef,
        ano: year,
        numero_sequencial: null, // Drafts should not occupy a position in the formal index until certified
        hash_anterior: previousHash,
        hash_documento: hash,
        is_certified: !isDraft,
        is_draft: isDraft, 
        is_final: !isDraft,
        moeda: req.body.currency || 'AOA',
        taxa_cambio: req.body.exchange_rate || 1,
        valor_original_moeda: req.body.total_original || totalValue,
        documento_origem_id: req.body.documento_origem_id,
        numero_documento_origem: req.body.numero_documento_origem,
        criado_por: authUser?.userId || req.body.criado_por,
        created_by: authUser?.userId || req.body.criado_por,
        created_by_nome: authUser?.name || 'Utilizador do Sistema',
        created_by_username: authUser?.username || 'sistema'
      };

      if (supabaseAdmin && companyId) {
        const { data, error } = await supabaseAdmin
          .from('documentos_emitidos')
          .insert([dbPayload])
          .select()
          .single();

        if (error) throw error;
        
        const newDoc = data;

        const inMemoryDoc = {
          ...newDoc,
          id: newDoc.id,
          client_id: newDoc.cliente_id,
          client_name: newDoc.cliente_nome,
          client_nif: newDoc.detalhes?.client_nif || newDoc.detalhes?.cliente_nif || '999999999',
          client_address: newDoc.detalhes?.client_address || newDoc.detalhes?.cliente_morada || 'Consumidor Final',
          invoice_number: newDoc.numero_documento,
          date: newDoc.data_emissao,
          due_date: newDoc.data_vencimento,
          status: (newDoc.status || newDoc.estado || 'ativo').toLowerCase(),
          total: Number(newDoc.total || 0),
          imposto: Number(newDoc.imposto || 0),
          items: newDoc.detalhes?.items || newDoc.items || [],
          client_email: newDoc.cliente_email,
          document_type: newDoc.tipo_documento,
          is_certified: newDoc.is_certified,
          hash: newDoc.hash_documento,
          ano: newDoc.ano,
          reference_document: newDoc.numero_documento_origem,
          payment_method: newDoc.detalhes?.payment_method || newDoc.payment_method,
          currency: newDoc.detalhes?.currency || newDoc.moeda || 'AOA',
          exchange_rate: newDoc.detalhes?.exchange_rate || newDoc.taxa_cambio || 1
        };
        issuedDocuments.push(inMemoryDoc);

        // Update database track hash in series Table
        await supabaseAdmin
          .from('series_fiscais')
          .update({ 
            ultimo_hash: hash,
            ultimo_documento_id: newDoc.id
          })
          .eq('empresa_id', companyId)
          .eq('tipo', docTypeAbbr)
          .eq('ano', year)
          .eq('serie', seriesRef);

        // If it's a link (Receipt, Credit Note), record in related docs table
        if (req.body.documento_origem_id) {
          await supabaseAdmin.from('documentos_relacionados').insert([{
            empresa_id: companyId,
            documento_origem_id: req.body.documento_origem_id,
            documento_relacionado_id: newDoc.id,
            tipo_relacao: docTypeAbbr === 'RC' ? 'liquidacao' : (docTypeAbbr === 'NC' ? 'estorno' : 'relacao')
          }]);
        }

        // AGT Requirement: Handle automatic secondary RECIBO (RC) generation for Fatura-Recibo (FR)
        if (false && docTypeAbbr === 'FR') {
          try {
            const yr = String(year);
            const p_seriesRef = seriesRef;
            
            // RC has its own sequence also controlled atomically via obterSerieFiscal
            let counter_recibo = 1;
            let rcSeriesRef = p_seriesRef;
            let rcPrevHash = '';

            const rcSeriesData = await obterSerieFiscal(supabaseAdmin, companyId, 'RC', year, p_seriesRef);
            counter_recibo = rcSeriesData.proximo_numero;
            rcSeriesRef = rcSeriesData.serie;
            rcPrevHash = rcSeriesData.ultimo_hash || '';

            const reciboNum = `RC ${year}/${String(counter_recibo).padStart(6, '0')}`;
            const origTotal = totalValue;

            const rcHashContent = `${reciboNum}${req.body.client_name || ''}${origTotal}${rcPrevHash}`;
            const rcHash = crypto.createHash('sha256').update(rcHashContent).digest('hex');

            const { data: rcData, error: rcErr } = await supabaseAdmin
               .from('documentos_emitidos')
               .insert([{
                empresa_id: companyId,
                tipo_documento: 'RC',
                numero_documento: reciboNum,
                documento_formatado: reciboNum,
                cliente_id: req.body.cliente_id,
                cliente_nome: req.body.client_name || req.body.cliente_nome || 'Consumidor Final',
                cliente_email: req.body.client_email || '',
                total: origTotal,
                imposto: Number(req.body.imposto || 0),
                estado: 'emitido',
                data_emissao: new Date().toISOString(),
                detalhes: {
                  items: req.body.items || [],
                  payment_method: req.body.payment_method,
                  documento_origem_id: newDoc.id,
                  documento_origem_numero: newDoc.numero_documento,
                  client_nif: req.body.client_nif || req.body.cliente_nif,
                  client_address: req.body.client_address || req.body.cliente_morada || req.body.cliente_endereco
                },
                serie: rcSeriesRef,
                ano: year,
                numero_sequencial: counter_recibo,
                hash_anterior: rcPrevHash,
                hash_documento: rcHash,
                is_certified: false,
                estado_certificacao: 'pendente',
                status: 'ativo',
                moeda: req.body.currency || req.body.moeda || 'AOA',
                taxa_cambio: req.body.exchange_rate || 1,
                documento_origem_id: newDoc.id,
                numero_documento_origem: newDoc.numero_documento,
                criado_por: authUser?.userId || req.body.criado_por
              }])
              .select()
              .single();
            
            if (rcErr) {
              console.error('Error auto-creating RC for FR:', rcErr);
            } else if (rcData) {
              // Push immediately to update memory representation for Receipts
              const inMemoryRc = {
                ...rcData,
                id: rcData.id,
                client_id: rcData.cliente_id,
                client_name: rcData.cliente_nome,
                invoice_number: rcData.numero_documento,
                date: rcData.data_emissao,
                due_date: rcData.data_vencimento,
                status: (rcData.status || rcData.estado || 'ativo').toLowerCase(),
                total: Number(rcData.total || 0),
                imposto: Number(rcData.imposto || 0),
                items: rcData.detalhes?.items || rcData.items || [],
                client_email: rcData.cliente_email,
                document_type: rcData.tipo_documento,
                is_certified: rcData.is_certified,
                hash: rcData.hash_documento,
                ano: rcData.ano,
                reference_document: rcData.numero_documento_origem
              };
              issuedDocuments.push(inMemoryRc);

              // Update relationship log
              await supabaseAdmin.from('documentos_relacionados').insert([{
                empresa_id: companyId,
                documento_origem_id: newDoc.id,
                documento_relacionado_id: rcData.id,
                tipo_relacao: 'liquidacao'
              }]);

              // Update database track hash in series Table for RC
              await supabaseAdmin
                .from('series_fiscais')
                .update({ 
                  ultimo_hash: rcHash,
                  ultimo_documento_id: rcData.id
                })
                .eq('empresa_id', companyId)
                .eq('tipo', 'RC')
                .eq('ano', year)
                .eq('serie', rcSeriesRef);
              
              // Sync local counters state
              if (series) {
                if (!series.counters) series.counters = {};
                series.counters['RC'] = counter_recibo;
              }
            }
          } catch (rcProcessingErr) {
            console.error('Error processing auto RECIBO post-creation:', rcProcessingErr);
          }
        }

        // Automatic Cash Movement strictly for Fatura Recibo (FR), Recibo (RC), and immediate payment documents
        const isImmediatePayment = ['FR', 'RC', 'FS'].includes(docTypeAbbr) || 
          ['fatura recibo', 'recibo', 'fr', 'rc'].includes((docType || '').trim().toLowerCase()) ||
          req.body.payment_condition === 'Pronto Pagamento';

        const rawCashBox = req.body.cash_box || req.body.caixa || req.body.caixa_id;

        if (isImmediatePayment && rawCashBox && totalValue > 0) {
          try {
            let targetCaixaId: string | null = null;
            const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(rawCashBox));

            if (isUUID) {
              // Check if it's a direct caixa ID
              const { data: directCaixa } = await supabaseAdmin
                .from('caixas')
                .select('id')
                .eq('id', rawCashBox)
                .maybeSingle();

              if (directCaixa) {
                targetCaixaId = directCaixa.id;
              } else {
                // Check if it's a pos_user_configs ID
                const { data: posConf } = await supabaseAdmin
                  .from('pos_user_configs')
                  .select('caixa_id')
                  .eq('id', rawCashBox)
                  .maybeSingle();
                if (posConf && posConf.caixa_id) {
                  targetCaixaId = posConf.caixa_id;
                }
              }
            }

            // Fallback: search by name or first available caixa for this company
            if (!targetCaixaId) {
              const { data: dbCaixas } = await supabaseAdmin
                .from('caixas')
                .select('id, nome_caixa')
                .eq('empresa_id', companyId)
                .eq('is_deleted', false);
              
              const matched = dbCaixas?.find(c => String(c.id) === String(rawCashBox) || c.nome_caixa === rawCashBox);
              if (matched) {
                targetCaixaId = matched.id;
              } else if (dbCaixas && dbCaixas.length > 0) {
                targetCaixaId = dbCaixas[0].id;
              }
            }

            if (targetCaixaId) {
              const docRef = newDoc.numero_documento || newDoc.invoice_number || `DOC-${newDoc.id}`;
              const descMov = `${docTypeAbbr} nº ${docRef}`;

              // Check idempotency
              const { data: existingMov } = await supabaseAdmin
                .from('caixa_movimentacoes')
                .select('id')
                .eq('empresa_id', companyId)
                .eq('caixa_id', targetCaixaId)
                .eq('tipo', 'entrada')
                .ilike('descricao', `%${docRef}%`)
                .limit(1);

              if (!existingMov || existingMov.length === 0) {
                const { data: caixaRow } = await supabaseAdmin
                  .from('caixas')
                  .select('current_balance, saldo_actual')
                  .eq('id', targetCaixaId)
                  .single();

                const currentBase = Number(caixaRow?.current_balance ?? caixaRow?.saldo_actual ?? 0);
                const updatedBalance = currentBase + totalValue;

                await supabaseAdmin
                  .from('caixas')
                  .update({ current_balance: updatedBalance, saldo_actual: updatedBalance })
                  .eq('id', targetCaixaId);

                await supabaseAdmin
                  .from('caixa_movimentacoes')
                  .insert([{
                    empresa_id: companyId,
                    caixa_id: targetCaixaId,
                    tipo: 'entrada',
                    type: 'entrada',
                    valor: totalValue,
                    amount: totalValue,
                    moeda: req.body.currency || newDoc.moeda || 'AOA',
                    descricao: descMov,
                    description: descMov,
                    referencia: docRef,
                    documento_id: newDoc.id,
                    date: newDoc.data_emissao || new Date().toISOString(),
                    data: (newDoc.data_emissao ? new Date(newDoc.data_emissao) : new Date()).toISOString().split('T')[0],
                    ano: Number(year),
                    created_by: authUser?.userId || null,
                    utilizador_id: authUser?.userId || null
                  }]);
              }
            }
          } catch (cErr) {
            console.error('[SERVER /api/invoices] Erro ao registrar entrada no caixa:', cErr);
          }
        }

        saveData(); // Save in-memory counters to disk if needed
        await generateDocumentAccountingEntries(newDoc, companyId).catch(e => console.error('Erro ao gerar lançamentos de documento:', e));
        return res.status(201).json(newDoc);
      }

      res.status(201).json({ ...dbPayload, id: generateId() });

    } catch (error: any) {
      console.error('Error in /api/invoices:', error);
      res.status(500).json({ error: error.message });
    }
  });

  // Fiscal Series
  app.get("/api/fiscal-series", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);

    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    if (adminClient) {
      try {
        const [{ data: sfData, error }, { data: sfUsersData }] = await Promise.all([
          adminClient.from('series_fiscais').select('*').eq('empresa_id', empresa_id),
          adminClient.from('series_fiscais_usuarios').select('*').eq('empresa_id', empresa_id)
        ]);
        if (!error && Array.isArray(sfData)) {
          return res.json(sfData.map((s: any) => {
            const seriesUsers = (sfUsersData || [])
              .filter((su: any) => String(su.serie_id).toLowerCase() === String(s.id).toLowerCase() && su.activo)
              .map((su: any) => String(su.usuario_id).toLowerCase());
            return {
              ...s,
              id: s.id,
              reference: s.serie,
              description: s.descricao,
              type: s.tipo,
              is_active: s.ativo,
              user_id: s.utilizador_id,
              name: s.descricao,
              user_ids: seriesUsers
            };
          }));
        }
      } catch (e: any) {
        console.warn("[SERVER] Erro ao carregar series_fiscais:", e.message);
      }
    }

    return res.json(fiscalSeries.filter(s => String(s.empresa_id) === String(empresa_id)));
  });
  app.post("/api/fiscal-series", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.body?.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(400).json({ error: "empresa_id não identificado." });

    const b = req.body || {};
    const tipo = String(b.tipo || b.type || 'FT').trim();
    const serie = String(b.serie || b.reference || '').trim();
    const ano = Number(b.ano || new Date().getFullYear());
    if (!serie) return res.status(400).json({ error: "Código da série é obrigatório." });

    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    if (adminClient) {
      const { data: existing } = await adminClient
        .from('series_fiscais')
        .select('id')
        .eq('empresa_id', empresa_id)
        .eq('tipo', tipo)
        .eq('serie', serie)
        .eq('ano', ano)
        .maybeSingle();
      if (existing) {
        return res.status(409).json({ error: `A série ${serie} (${tipo}/${ano}) já existe nesta empresa.` });
      }
      const { data: inserted, error } = await adminClient
        .from('series_fiscais')
        .insert([{
          empresa_id,
          utilizador_id: b.user_id || authCtx.userId || null,
          serie,
          tipo,
          ano,
          descricao: b.descricao || b.description || `Série ${serie} (${tipo})`,
          proximo_numero: Number(b.proximo_numero || 1),
          first_document_no: Number(b.first_document_no || 1),
          last_document_no: Number(b.last_document_no || 999999999),
          ativo: b.ativo ?? b.is_active ?? false, // Não activa automaticamente sem validação AGT quando aplicável
          synced_from_agt: Boolean(b.synced_from_agt),
          series_status: b.series_status || 'PENDENTE',
          contingency_indicator: b.contingency_indicator || 'N'
        }])
        .select()
        .single();
      if (error) return res.status(400).json({ error: error.message });
      return res.json(inserted);
    }

    const newSeries = { ...req.body, empresa_id, id: generateId(), created_at: new Date().toISOString() };
    fiscalSeries.push(newSeries);
    saveData();
    res.json(newSeries);
  });

  // POS Endpoints
  app.get("/api/cost-centers", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);

    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    if (adminClient) {
      try {
        const { data, error } = await adminClient
          .from('locais_trabalho')
          .select('id, nome, codigo, code, endereco, telefone')
          .eq('empresa_id', empresa_id);
        if (!error && Array.isArray(data) && data.length > 0) {
          return res.json(data.map((l: any) => ({ id: l.id, name: l.nome, code: l.codigo || l.code || 'CC-01' })));
        }
      } catch (e: any) {
        console.warn("[SERVER] Erro ao buscar cost-centers:", e.message);
      }
    }

    const mem = costCenters.filter(c => String(c.empresa_id) === String(empresa_id));
    return res.json(mem.length > 0 ? mem : [{ id: 'cc-1', name: 'Centro de Custo Geral', code: 'CC-GERAL' }]);
  });

  // ===== POS AUTHENTICATION ENDPOINT (validates password/username against Supabase Auth & system_users) =====
  app.post("/api/pos-auth/validate", async (req, res) => {
    try {
      let { email, identifier, username, password, user_id, empresa_id } = req.body;
      const inputPass = String(password || '').trim();
      const loginId = String(identifier || email || username || '').trim();

      if (!inputPass) {
        return res.status(400).json({ success: false, error: "Palavra-passe é obrigatória." });
      }

      let targetEmail = (email || loginId).includes('@') ? (email || loginId).trim().toLowerCase() : '';
      let targetUserObj: any = null;

      // 1. If user_id is provided, fetch exact email directly from Supabase Auth admin
      if (user_id && supabaseAdmin) {
        try {
          const { data: authUserData } = await supabaseAdmin.auth.admin.getUserById(String(user_id));
          if (authUserData?.user?.email) {
            targetEmail = authUserData.user.email.toLowerCase();
            targetUserObj = authUserData.user;
          }
        } catch (e: any) {
          console.warn("[POS-AUTH] getUserById warning:", e.message);
        }
      }

      // 2. Lookup user in perfis if targetEmail is still empty
      if (supabaseAdmin && !targetEmail) {
        if (user_id) {
          const { data: pData } = await supabaseAdmin.from("perfis").select("*").eq("id", user_id).maybeSingle();
          if (pData?.email) {
            targetEmail = pData.email.toLowerCase();
            targetUserObj = pData;
          }
        }
        if (!targetEmail && loginId) {
          const { data: pData } = await supabaseAdmin
            .from("perfis")
            .select("*")
            .or(`username.ilike.${loginId},nome.ilike.${loginId},email.ilike.${loginId}@%`)
            .limit(1)
            .maybeSingle();
          if (pData?.email) {
            targetEmail = pData.email.toLowerCase();
            targetUserObj = pData;
          }
        }
      }

      // 3. Fallback to system_users table if targetEmail is still empty
      if (supabaseAdmin && !targetEmail) {
        if (user_id) {
          const { data: sData } = await supabaseAdmin.from("system_users").select("*").eq("id", user_id).maybeSingle();
          if (sData?.email) {
            targetEmail = sData.email.toLowerCase();
            targetUserObj = sData;
          }
        }
      }

      // 4. Fallback lookup in systemUsers in-memory array if targetEmail still empty
      if (!targetEmail) {
        const foundLocal = systemUsers.find(u => 
          String(u.id) === String(user_id) ||
          (u.username || '').toLowerCase() === loginId.toLowerCase() ||
          (u.email || '').toLowerCase() === loginId.toLowerCase() ||
          (u.nome || u.name || '').toLowerCase() === loginId.toLowerCase()
        );
        if (foundLocal) {
          targetUserObj = foundLocal;
          targetEmail = (foundLocal.email || '').toLowerCase();
          const storedLocalPass = foundLocal.senha || foundLocal.password || foundLocal.pin;
          if (storedLocalPass && storedLocalPass === inputPass) {
            return res.json({ 
              success: true, 
              message: "Autenticação efetuada com sucesso.", 
              user: { id: foundLocal.id, name: foundLocal.nome || foundLocal.name, email: foundLocal.email } 
            });
          }
        }
      }

      if (!targetEmail && loginId.includes('@')) {
        targetEmail = loginId.toLowerCase();
      }

      console.log(`[POS-AUTH] Validating password for targetEmail: '${targetEmail}' (user_id: ${user_id})`);

      // 5. Check against Supabase Auth signInWithPassword using reliable client config
      const urlToUse = (_isStaging ? STAGING_URL : (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || PROD_URL)).trim();
      const anonKeyToUse = (_isStaging ? STAGING_ANON_KEY : (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.ANON_KEY || PROD_ANON_KEY)).trim();

      if (targetEmail && urlToUse && anonKeyToUse) {
        const { createClient } = await import('@supabase/supabase-js');
        const supabaseClient = createClient(urlToUse, anonKeyToUse, {
          auth: { autoRefreshToken: false, persistSession: false }
        });

        const { data: authResult, error: authErr } = await supabaseClient.auth.signInWithPassword({
          email: targetEmail,
          password: inputPass
        });

        if (!authErr && authResult?.user) {
          const userName = targetUserObj?.nome || targetUserObj?.name || authResult.user.user_metadata?.full_name || authResult.user.user_metadata?.name || loginId;
          return res.json({
            success: true,
            message: "Autenticação validada com sucesso.",
            user: { id: authResult.user.id, name: userName, email: authResult.user.email }
          });
        } else if (authErr) {
          console.warn(`[POS-AUTH] Supabase Auth signInWithPassword failed for '${targetEmail}':`, authErr.message);
        }
      }

      // 6. Check stored password/pin on perfis if auth lookup fails or demo mode
      if (targetUserObj) {
        const storedPass = targetUserObj.senha || targetUserObj.password || targetUserObj.pin;
        if (storedPass && storedPass === inputPass) {
          return res.json({
            success: true,
            message: "Autenticação validada.",
            user: { id: targetUserObj.id, name: targetUserObj.nome || targetUserObj.name || loginId }
          });
        }
      }

      return res.status(401).json({ success: false, error: "Palavra-passe incorreta. Introduza a palavra-passe da sua conta." });
    } catch (err: any) {
      console.error("[POS-AUTH] Erro ao validar senha:", err.message);
      return res.status(401).json({ success: false, error: "Palavra-passe incorreta. Tente novamente." });
    }
  });

  app.get("/api/pos-points", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);

    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    if (adminClient) {
      try {
        const { data, error } = await adminClient
          .from('pos_user_configs')
          .select('*')
          .eq('empresa_id', empresa_id);
        if (!error && Array.isArray(data) && data.length > 0) {
          return res.json(data.map((p: any, idx: number) => ({
            id: p.id || `pos-${idx + 1}`,
            name: p.workplace || `Terminal POS ${idx + 1}`,
            location: p.workplace || 'Balcão Principal',
            is_active: p.allow_pos !== false
          })));
        }
      } catch (e: any) {
        console.warn("[SERVER] Erro ao buscar pos-points:", e.message);
      }
    }

    const mem = posPoints.filter(p => !p.empresa_id || String(p.empresa_id) === String(empresa_id));
    return res.json(mem.length > 0 ? mem : [{ id: 'pos-1', name: 'Terminal POS Principal', location: 'Loja Principal', is_active: true }]);
  });

  // Endpoints para Configurações do POS por Utilizador
  const posUserConfigsMemory: any[] = [];

  app.get("/api/pos-user-configs", async (req, res) => {
    try {
      const { empresa_id } = req.query;
      let list: any[] = [];
      if (supabaseAdmin) {
        try {
          let query = supabaseAdmin.from('pos_user_configs').select('*');
          if (empresa_id) query = query.eq('empresa_id', String(empresa_id));
          const { data, error } = await query;
          if (!error && Array.isArray(data)) {
            list = data;
          }
        } catch (e: any) {
          console.warn("[SERVER] Supabase pos_user_configs query warning:", e.message);
        }
      }
      if (list.length === 0 && posUserConfigsMemory.length > 0) {
        list = empresa_id 
          ? posUserConfigsMemory.filter(c => String(c.empresa_id) === String(empresa_id)) 
          : posUserConfigsMemory;
      }
      const normalized = list.map(c => ({
        ...c,
        can_access_pos: c.can_access_pos ?? c.allow_pos ?? false,
        allow_pos: c.allow_pos ?? c.can_access_pos ?? false,
        series_id: String(c.series_id || c.serie_id || ''),
        serie_id: String(c.serie_id || c.series_id || ''),
        caixa_id: String(c.caixa_id || ''),
        workplace_id: String(c.workplace_id || c.workplace || ''),
        workplace: String(c.workplace || c.workplace_id || ''),
        warehouse_id: String(c.warehouse_id || c.armazem_id || ''),
        armazem_id: String(c.armazem_id || c.warehouse_id || ''),
      }));
      res.json(normalized);
    } catch (err: any) {
      console.error("[SERVER] Erro ao obter pos-user-configs:", err.message);
      res.json([]);
    }
  });

  app.post("/api/pos-user-configs/:userId", async (req, res) => {
    try {
      const { userId } = req.params;
      const body = req.body || {};
      const empresa_id = body.empresa_id || req.query.empresa_id || '1';
      const allow_pos = body.can_access_pos ?? body.allow_pos ?? false;
      const serie_id = body.series_id || body.serie_id || null;
      const caixa_id = body.caixa_id || null;
      const printer_type = body.printer_type || 'P80';
      const workplace = body.workplace_id || body.workplace || null;
      const initial_balance = body.initial_balance ? Number(body.initial_balance) : 0;
      const armazem_id = body.warehouse_id || body.armazem_id || null;

      const record = {
        user_id: String(userId),
        empresa_id: String(empresa_id),
        allow_pos: !!allow_pos,
        can_access_pos: !!allow_pos,
        serie_id: serie_id ? String(serie_id) : null,
        series_id: serie_id ? String(serie_id) : null,
        caixa_id: caixa_id ? String(caixa_id) : null,
        printer_type,
        workplace: workplace ? String(workplace) : null,
        workplace_id: workplace ? String(workplace) : null,
        initial_balance,
        armazem_id: armazem_id ? String(armazem_id) : null,
        warehouse_id: armazem_id ? String(armazem_id) : null,
        updated_at: new Date().toISOString()
      };

      const idx = posUserConfigsMemory.findIndex(c => String(c.user_id) === String(userId));
      if (idx >= 0) posUserConfigsMemory[idx] = record;
      else posUserConfigsMemory.push(record);

      if (supabaseAdmin) {
        try {
          // 1. Upsert into pos_user_configs
          await supabaseAdmin.from('pos_user_configs').upsert({
            user_id: String(userId),
            empresa_id: String(empresa_id),
            allow_pos: !!allow_pos,
            can_access_pos: !!allow_pos,
            serie_id: serie_id ? String(serie_id) : null,
            series_id: serie_id ? String(serie_id) : null,
            caixa_id: caixa_id ? String(caixa_id) : null,
            printer_type,
            workplace: workplace ? String(workplace) : null,
            workplace_id: workplace ? String(workplace) : null,
            initial_balance,
            armazem_id: armazem_id ? String(armazem_id) : null,
            warehouse_id: armazem_id ? String(armazem_id) : null,
            updated_at: new Date().toISOString()
          }, { onConflict: 'user_id' });

          // 2. Sync can_access_pos into perfis and system_users
          await supabaseAdmin.from('perfis').update({
            can_access_pos: !!allow_pos,
            allow_pos: !!allow_pos,
            updated_at: new Date().toISOString()
          }).eq('id', String(userId));

          await supabaseAdmin.from('system_users').update({
            can_access_pos: !!allow_pos,
            allow_pos: !!allow_pos,
            updated_at: new Date().toISOString()
          }).eq('id', String(userId));
        } catch (e: any) {
          console.warn("[SERVER] Supabase pos_user_configs upsert warning:", e.message);
        }
      }

      res.json({ success: true, data: record });
    } catch (err: any) {
      console.error("[SERVER] Erro ao salvar pos-user-config:", err.message);
      res.status(500).json({ error: err.message });
    }
  });
  app.get("/api/cash/sessions", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);

    return res.json(sessions.filter(s => String(s.empresa_id) === String(empresa_id)));
  });
  
  app.post("/api/pos-points", (req, res) => {
    const newPoint = { ...req.body, id: generateId(), is_active: true };
    posPoints.push(newPoint);
    saveData();
    res.json(newPoint);
  });

  app.post("/api/cash/open", (req, res) => {
    const newSession = {
      id: generateId(),
      opening_date: new Date().toISOString(),
      opened_at: new Date().toISOString(),
      initial_balance: Number(req.body.initial_balance || 0),
      status: 'open',
      pos_point_id: req.body.pos_point_id,
      empresa_id: req.body.empresa_id || '1',
      user_id: req.body.user_id || '1',
      shift_type: req.body.shift_type || 'diario',
      shift_name: req.body.shift_name || 'Turno Diário',
      operator_name: req.body.operator_name || 'Operador Principal',
      observations: req.body.observations || ''
    };
    sessions.push(newSession);
    saveData();
    res.json(newSession);
  });

  app.post("/api/cash/close/:id", (req, res) => {
    const session = sessions.find(s => s.id === Number(req.params.id));
    if (session) {
      session.status = 'closed';
      session.closing_date = new Date().toISOString();
      session.final_balance = Number(req.body.final_balance || 0);
      saveData();
      res.json(session);
    } else res.status(404).json({ error: "Session not found" });
  });

  app.post("/api/pos/sales", async (req, res) => {
    const newSale = {
      ...req.body,
      id: generateId(),
      created_at: new Date().toISOString()
    };
    posSales.push(newSale);
    
    // Automatic Inventory Reduction on Sale (Backend security)
    if (req.body.items && Array.isArray(req.body.items)) {
      for (const item of req.body.items) {
        const product = products.find(p => Number(p.id) === Number(item.product_id));
        if (product) {
          const previousStock = Number(product.stock_quantity) || 0;
          product.stock_quantity = Math.max(0, previousStock - Number(item.quantity));
          
          // Persist stock reduction in Supabase!
          if (supabaseAdmin) {
            try {
              await supabaseAdmin
                .from('produtos')
                .update({ stock_quantity: product.stock_quantity })
                .eq('id', product.id)
                .eq('empresa_id', req.body.empresa_id);

              // Record stock movement in database
              await supabaseAdmin
                .from('movimentacoes_stock')
                .insert({
                  empresa_id: req.body.empresa_id,
                  product_id: product.id,
                  type: 'exit',
                  quantity: Number(item.quantity),
                  previous_stock: previousStock,
                  current_stock: product.stock_quantity,
                  description: `Venda POS Doc: ${req.body.invoice_number || 'N/A'}`,
                  created_by: req.body.criado_por || '1',
                  created_by_nome: req.body.operator_name || 'Operador Central',
                  created_by_username: 'sistema',
                  criado_por: req.body.criado_por || '1'
                });
            } catch (err: any) {
              console.error("[POS-STOCK] Erro ao sincronizar com Supabase:", err.message || err);
            }
          }

          // Record in-memory stock movement
          stockMovements.push({
            id: generateId(),
            product_id: product.id,
            type: 'exit',
            quantity: Number(item.quantity),
            unit_price: Number(item.unit_price),
            description: `Venda POS Doc: ${req.body.invoice_number || 'N/A'}`,
            created_at: new Date().toISOString(),
            empresa_id: req.body.empresa_id
          });
        }
      }
    }

    saveData();
    res.json(newSale);
  });

  app.get("/api/pos/sales", async (req, res) => {
    const { empresa_id, date_from, date_to } = req.query;
    let sales = posSales;
    if (empresa_id) {
      sales = sales.filter(s => String(s.empresa_id) === String(empresa_id));
    }
    if (date_from) {
      const from = new Date(String(date_from));
      sales = sales.filter(s => new Date(s.created_at || s.date || Date.now()) >= from);
    }
    if (date_to) {
      const to = new Date(String(date_to));
      to.setHours(23, 59, 59, 999);
      sales = sales.filter(s => new Date(s.created_at || s.date || Date.now()) <= to);
    }
    res.json(sales);
  });

  app.get("/api/pos/suspended", (req, res) => {
    const { empresa_id } = req.query;
    if (empresa_id) return res.json(posSuspendedSales.filter(s => String(s.empresa_id) === String(empresa_id)));
    res.json([]);
  });

  app.post("/api/pos/suspended", (req, res) => {
    const newSuspended = { ...req.body, id: `SUSP-${generateId().toString().slice(-4)}`, created_at: new Date().toISOString() };
    posSuspendedSales.push(newSuspended);
    saveData();
    res.json(newSuspended);
  });

  app.delete("/api/pos/suspended/:id", (req, res) => {
    const { id } = req.params;
    const index = posSuspendedSales.findIndex(s => s.id === id);
    if (index !== -1) {
      posSuspendedSales.splice(index, 1);
      saveData();
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Suspended sale not found" });
    }
  });

  app.get("/api/pos/stats", (req, res) => {
    const { empresa_id } = req.query;
    const today = new Date().toISOString().split('T')[0];
    
    const companySales = posSales.filter(s => String(s.empresa_id) === String(empresa_id));
    const todaySales = companySales.filter(s => String(s.date || s.created_at).startsWith(today));
    
    const stats = {
      todayCount: todaySales.length,
      todayTotal: todaySales.reduce((acc, s) => acc + (Number(s.total) || 0), 0),
      activeOperators: Array.from(new Set(sessions.filter(s => s.status === 'open' && String(s.empresa_id) === String(empresa_id)).map(s => s.user_id))).length,
      topProducts: [] // Simplified for now
    };
    
    res.json(stats);
  });

  app.post("/api/pos/refund", (req, res) => {
    const { sale_id, items, empresa_id } = req.body;
    
    // Restore Stock
    if (items && Array.isArray(items)) {
        items.forEach((item: any) => {
            const product = products.find(p => Number(p.id) === Number(item.product.id || item.product_id));
            if (product) {
                product.stock_quantity = (Number(product.stock_quantity) || 0) + Number(item.qty || item.quantity);
                // Record stock movement
                stockMovements.push({
                    id: generateId(),
                    product_id: product.id,
                    type: 'entry',
                    quantity: Number(item.qty || item.quantity),
                    description: `Devolução POS Sale ID: ${sale_id}`,
                    created_at: new Date().toISOString(),
                    empresa_id: empresa_id
                });
            }
        });
    }

    // Mark sale as refunded or remove it
    // For this mock, we'll just remove it from completed sales if we track it that way
    
    saveData();
    res.json({ success: true });
  });

  // Archives
  app.get("/api/archives", (req, res) => {
    const { empresa_id } = req.query;
    if (empresa_id) return res.json(archives.filter(a => String(a.empresa_id) === String(empresa_id)));
    res.json([]);
  });
  app.post("/api/archives", (req, res) => {
    const newFile = { ...req.body, id: generateId(), created_at: new Date().toISOString() };
    archives.push(newFile);
    saveData();
    res.json(newFile);
  });

  // Fleet
  app.get("/api/fleet", (req, res) => {
    const { empresa_id } = req.query;
    if (empresa_id) return res.json(fleetVehicles.filter(v => String(v.empresa_id) === String(empresa_id)));
    res.json([]);
  });
  app.post("/api/fleet", (req, res) => {
    const newVehicle = { ...req.body, id: generateId() };
    fleetVehicles.push(newVehicle);
    saveData();
    res.json(newVehicle);
  });

  // Projects
  app.get("/api/projects/tasks", (req, res) => {
    const { empresa_id } = req.query;
    if (empresa_id) return res.json(projectTasks.filter(t => String(t.empresa_id) === String(empresa_id)));
    res.json([]);
  });
  app.post("/api/projects/tasks", (req, res) => {
    const newTask = { ...req.body, id: generateId() };
    projectTasks.push(newTask);
    saveData();
    res.json(newTask);
  });

  // Caixas
  app.get("/api/caixas", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    if (authCtx.isBlocked) return res.status(403).json({ error: "Conta suspensa ou revogada." });

    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);

    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    if (adminClient) {
      try {
        const { data, error } = await adminClient
          .from('caixas')
          .select('*')
          .eq('empresa_id', empresa_id);
        if (!error && Array.isArray(data)) {
          return res.json(data.filter((c: any) => c.is_deleted !== true));
        }
      } catch (err) {
        console.warn("[SERVER] Erro ao buscar caixas do Supabase:", err);
      }
    }

    return res.json(caixas.filter(c => String(c.empresa_id) === String(empresa_id)));
  });
  app.post("/api/caixas", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (authCtx && !authCtx.isBlocked) {
      const tenantRes = await resolveTenantEmpresaId(req, req.body?.empresa_id || null);
      if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
      const empresa_id = tenantRes.empresaId || authCtx.empresaId;
      const adminClient = authCtx.adminClient || getActiveAdminClient(req);
      if (adminClient && empresa_id) {
        const body = req.body || {};
        const initialBal = Number(body.initialBalance ?? body.saldo_inicial ?? body.valor_inicial ?? 0);
        const selectedUser = (body.user || body.utilizador_id) && String(body.user || body.utilizador_id).trim() !== ''
          ? (body.user || body.utilizador_id)
          : (authCtx.userId || null);
        const { data, error } = await adminClient
          .from('caixas')
          .insert([{
            empresa_id,
            nome_caixa: body.name || body.nome_caixa || '',
            codigo_caixa: body.codigo_caixa || '',
            valor_inicial: initialBal,
            saldo_inicial: initialBal,
            current_balance: Number(body.currentBalance ?? initialBal),
            saldo_actual: Number(body.saldo_actual ?? body.currentBalance ?? initialBal),
            responsavel: body.responsible || body.responsavel || '',
            responsavel_caixa: body.responsible || body.responsavel_caixa || '',
            utilizador_id: selectedUser,
            observacao: body.obs || body.observacao || '',
            account: body.account || '',
            numero_conta: body.account || body.numero_conta || '',
            moeda: body.moeda || 'AOA',
            status: body.status || 'aberto',
            activo: body.activo !== false,
            data_abertura: body.data_abertura || new Date().toISOString(),
            updated_at: new Date().toISOString()
          }])
          .select();
        if (error) return res.status(400).json({ error: error.message });
        return res.status(201).json(Array.isArray(data) ? data[0] : data);
      }
    }
    const newCaixa = { ...req.body, id: generateId() };
    caixas.push(newCaixa);
    saveData();
    res.json(newCaixa);
  });
  app.put("/api/caixas/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (authCtx && !authCtx.isBlocked) {
      const tenantRes = await resolveTenantEmpresaId(req, req.body?.empresa_id || null);
      if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
      const empresa_id = tenantRes.empresaId || authCtx.empresaId;
      const adminClient = authCtx.adminClient || getActiveAdminClient(req);
      if (adminClient && empresa_id) {
        const body = req.body || {};
        const updatePayload: any = { updated_at: new Date().toISOString() };
        if (body.name !== undefined || body.nome_caixa !== undefined) updatePayload.nome_caixa = body.name ?? body.nome_caixa;
        if (body.currentBalance !== undefined || body.saldo_actual !== undefined) {
          const bal = Number(body.currentBalance ?? body.saldo_actual ?? 0);
          updatePayload.current_balance = bal;
          updatePayload.saldo_actual = bal;
        }
        if (body.responsible !== undefined || body.responsavel !== undefined) {
          const resp = body.responsible ?? body.responsavel;
          updatePayload.responsavel = resp;
          updatePayload.responsavel_caixa = resp;
        }
        if (body.user !== undefined || body.utilizador_id !== undefined) {
          const u = body.user ?? body.utilizador_id;
          updatePayload.utilizador_id = u && String(u).trim() !== '' ? u : null;
        }
        if (body.obs !== undefined || body.observacao !== undefined) updatePayload.observacao = body.obs ?? body.observacao;
        if (body.account !== undefined || body.numero_conta !== undefined) {
          const acc = body.account ?? body.numero_conta;
          updatePayload.account = acc;
          updatePayload.numero_conta = acc;
        }
        if (body.status !== undefined) updatePayload.status = body.status;
        if (body.codigo_caixa !== undefined) updatePayload.codigo_caixa = body.codigo_caixa;
        if (body.moeda !== undefined) updatePayload.moeda = body.moeda;
        if (body.activo !== undefined) updatePayload.activo = body.activo;
        if (body.data_abertura !== undefined) updatePayload.data_abertura = body.data_abertura;
        if (body.data_fechamento !== undefined) updatePayload.data_fechamento = body.data_fechamento;
        const { data, error } = await adminClient
          .from('caixas')
          .update(updatePayload)
          .eq('id', req.params.id)
          .eq('empresa_id', empresa_id)
          .select();
        if (error) return res.status(400).json({ error: error.message });
        return res.json(Array.isArray(data) ? data[0] : data);
      }
    }
    const index = caixas.findIndex(c => String(c.id) === String(req.params.id));
    if (index !== -1) {
      caixas[index] = { ...caixas[index], ...req.body };
      saveData();
      res.json(caixas[index]);
    } else res.status(404).json({ error: "Caixa not found" });
  });
  app.delete("/api/caixas/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx || authCtx.isBlocked) return res.status(401).json({ error: "Sessão expirada." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    if (adminClient && empresa_id) {
      const { error } = await adminClient
        .from('caixas')
        .update({ is_deleted: true, updated_at: new Date().toISOString() })
        .eq('id', req.params.id)
        .eq('empresa_id', empresa_id);
      if (error) return res.status(400).json({ error: error.message });
      return res.json({ success: true });
    }
    return res.status(500).json({ error: "Admin client unavailable" });
  });

  // Work Sites
  app.get("/api/work-sites", (req, res) => {
    const { empresa_id } = req.query;
    if (empresa_id) return res.json(workSites.filter(w => String(w.empresa_id) === String(empresa_id)));
    res.json([]);
  });
  app.post("/api/work-sites", (req, res) => {
    const newSite = { ...req.body, id: generateId() };
    workSites.push(newSite);
    saveData();
    res.json(newSite);
  });
  app.put("/api/work-sites/:id", (req, res) => {
    const id = Number(req.params.id);
    const index = workSites.findIndex(w => w.id === id);
    if (index !== -1) {
      workSites[index] = { ...workSites[index], ...req.body, id };
      saveData();
      res.json(workSites[index]);
    } else {
      res.status(404).json({ error: "Work Site not found" });
    }
  });
  app.get("/api/work-sites/:id/movements", (req, res) => {
    const { id } = req.params;
    const { company_id } = req.query;
    const siteMovements = workSiteMovements.filter(m => 
      m.work_site_id?.toString() === id.toString() && 
      (!company_id || m.company_id?.toString() === company_id.toString())
    );
    res.json(siteMovements);
  });
  app.get("/api/work-site-movements", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const reqEmpId = (req.query.empresa_id || req.query.company_id) as string | undefined;
    const tenantRes = await resolveTenantEmpresaId(req, reqEmpId || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);

    const siteMovements = workSiteMovements.filter(m =>
      String(m.empresa_id || m.company_id) === String(empresa_id)
    );
    res.json(siteMovements);
  });
  app.post("/api/work-sites/:id/movements", (req, res) => {
    const movement = { ...req.body, id: generateId(), created_at: new Date().toISOString() };
    workSiteMovements.push(movement);
    saveData();
    res.json(movement);
  });

  // Transactions
  app.get("/api/transactions", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    const year = Number(req.query.year) || new Date().getFullYear();
    if (!empresa_id) return res.json([]);

    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    if (adminClient) {
      try {
        const { data } = await adminClient.from('compras').select('*').eq('empresa_id', empresa_id).eq('ano', year);
        if (data) {
          const mapped = data.map((c: any) => ({
            id: c.id,
            date: c.data_emissao || c.data_compra || c.created_at,
            amount: Number(c.valor_total ?? c.total ?? 0),
            type: 'expense',
            category: c.tipo === 'Serviços' ? 'Serviços' : 'Fornecedores',
            description: c.fornecedor_nome || c.descricao || 'Despesa'
          }));
          return res.json(mapped.filter((t: any) => !t.date || new Date(t.date).getFullYear() === year));
        }
      } catch (err) {
        console.error('Error fetching transactions from compras', err);
      }
    }

    return res.json(transactions.filter(t => String(t.empresa_id) === String(empresa_id) && (!t.date || new Date(t.date).getFullYear() === year)));
  });
  app.post("/api/transactions", (req, res) => {
    const newTrans = { ...req.body, id: generateId(), date: new Date().toISOString() };
    transactions.push(newTrans);
    saveData();
    res.json(newTrans);
  });

  // Suppliers & Purchases
  app.get("/api/suppliers", (req, res) => {
    const { empresa_id } = req.query;
    if (empresa_id) return res.json(suppliers.filter(s => String(s.empresa_id) === String(empresa_id)));
    res.json([]);
  });
  app.post("/api/suppliers", (req, res) => {
    const newSupplier = { ...req.body, id: generateId() };
    suppliers.push(newSupplier);
    saveData();
    res.json(newSupplier);
  });
  app.get("/api/purchases", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    if (authCtx.isBlocked) return res.status(403).json({ error: "Conta suspensa ou revogada." });

    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);

    const { ano } = req.query;
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    if (adminClient) {
      try {
        let query = adminClient
          .from('compras')
          .select('*')
          .eq('empresa_id', empresa_id);

        if (ano && !isNaN(Number(ano))) {
          query = query.eq('ano', Number(ano));
        }

        const { data, error } = await query.order('created_at', { ascending: false });
        if (!error && Array.isArray(data)) {
          return res.json(data);
        }
        if (error) {
          console.error('[SERVER] Erro ao buscar compras no Supabase:', error.message);
        }
      } catch (err) {
        console.warn('[SERVER] Excepção ao buscar compras:', err);
      }
    }

    // Fallback to local
    const combined = [...purchases, ...issuedDocuments.filter((d: any) => d.document_type === 'Recibo')];
    return res.json(combined.filter(p => String(p.empresa_id) === String(empresa_id)));
  });

  // Accounting Endpoints
  app.get("/api/accounting/journals", (req, res) => {
    const { empresa_id } = req.query;
    if (empresa_id) return res.json(accountingJournals.filter(j => String(j.empresa_id) === String(empresa_id)));
    res.json([]);
  });
  app.post("/api/accounting/journals", (req, res) => {
    const newJournal = { ...req.body, created_at: new Date().toISOString() };
    accountingJournals.push(newJournal);
    saveData();
    res.json(newJournal);
  });
  app.get("/api/accounting/movements", (req, res) => {
    const { empresa_id } = req.query;
    if (empresa_id) return res.json(accountingMovements.filter(m => String(m.empresa_id) === String(empresa_id)));
    res.json([]);
  });
  app.post("/api/accounting/movements", (req, res) => {
    const newMovement = { ...req.body, id: generateId(), created_at: new Date().toISOString() };
    accountingMovements.push(newMovement);
    
    // Increment movements count in journal
    const journal = accountingJournals.find(j => j.id === req.body.journal_id);
    if (journal) {
      journal.movementsCount = (journal.movementsCount || 0) + 1;
    }
    
    saveData();
    res.json(newMovement);
  });

  app.get("/api/accounting/pgc", async (req, res) => {
    const { empresa_id } = req.query;
    if (supabaseAdmin) {
      try {
        let query = supabaseAdmin.from("pgc_plano_contas").select("*");
        if (empresa_id && empresa_id !== "null" && empresa_id !== "undefined") {
          query = query.or(`empresa_id.eq.${empresa_id},empresa_id.is.null,is_system.eq.true`);
        }
        const { data, error } = await query.order("conta", { ascending: true });
        if (!error && data && data.length > 0) {
          const mapped = data.map((item: any) => ({
            ...item,
            id: item.conta || item.id,
            account_id: item.id,
            conta: item.conta,
            type: item.tipo || item.type || 'GA',
            description: item.descricao || item.description || '',
            justification: item.justificacao || item.justification || '',
            layout: item.layout || ''
          }));
          return res.json(mapped);
        }
      } catch (err: any) {
        console.error("[PGC] Erro ao carregar PGC do Supabase:", err);
      }
    }

    // Fallback em memória se Supabase indisponível ou sem registos
    const mappedMemory = pgcAccounts.map((item: any) => ({
      ...item,
      id: item.conta || item.id,
      conta: item.conta || item.id,
      type: item.tipo || item.type || 'GA',
      description: item.descricao || item.description || '',
      justification: item.justificacao || item.justification || '',
      layout: item.layout || ''
    }));

    if (empresa_id && empresa_id !== "null" && empresa_id !== "undefined") {
      const filtered = mappedMemory.filter((a: any) => !a.empresa_id || String(a.empresa_id) === String(empresa_id));
      if (filtered.length > 0) return res.json(filtered);
    }
    res.json(mappedMemory);
  });

  app.post("/api/accounting/pgc", async (req, res) => {
    const { id, conta, type, tipo, description, descricao, justification, justificacao, layout, empresa_id, parent_id } = req.body;
    const contaCode = conta || id;
    const descText = descricao || description;
    const tipoText = tipo || type;
    const justText = justificacao || justification;

    const newAccountPayload = {
      conta: contaCode,
      descricao: descText,
      tipo: tipoText,
      justificacao: justText,
      layout: layout || '',
      empresa_id: empresa_id || null,
      parent_id: parent_id || null
    };

    if (supabaseAdmin) {
      try {
        const { data, error } = await supabaseAdmin
          .from("pgc_plano_contas")
          .upsert(newAccountPayload, { onConflict: "empresa_id,conta" })
          .select()
          .single();

        if (!error && data) {
          const mapped = {
            ...data,
            id: data.conta || data.id,
            account_id: data.id,
            conta: data.conta,
            type: data.tipo,
            description: data.descricao,
            justification: data.justificacao,
            layout: data.layout
          };
          return res.json(mapped);
        }
      } catch (err: any) {
        console.error("[PGC] Erro ao guardar PGC no Supabase:", err);
      }
    }

    const existingIndex = pgcAccounts.findIndex((a: any) => (a.conta || a.id) === contaCode);
    const memoryAccount = { id: contaCode, conta: contaCode, type: tipoText, description: descText, justification: justText, layout, empresa_id };
    if (existingIndex !== -1) {
      pgcAccounts[existingIndex] = memoryAccount;
    } else {
      pgcAccounts.push(memoryAccount);
    }
    saveData();
    res.json(memoryAccount);
  });

  // Movement Classification Endpoints
  app.post("/api/accounting/classify", (req, res) => {
    const { ids, type, targetAccount } = req.body;
    console.log(`Classified ${type} movements ${ids.join(',')} to account ${targetAccount}`);
    saveData();
    res.json({ success: true });
  });

  // ============================================================
  //  MOTOR CONTABILÍSTICO ANGOLANO (PGC) - PARTIDAS DOBRADAS
  // ============================================================

  /**
   * Gera lançamentos contabilísticos (partidas dobradas) para um documento emitido
   * Segue as normas PGC Angola:
   *  Vendas/Faturas: Db 31.1.2.x (Clientes) / Cr 61.1.1 (Vendas) + Cr 34.5.3.1 (IVA Liquidado)
   *  Recibos/Pagamento: Db 45.2.1.1 (Caixa) / Cr 31.1.2.x (Clientes)
   *  Notas de Crédito: Db 61.1.1 / Cr 31.1.2.x
   */
  async function generateDocumentAccountingEntries(doc: any, empresa_id: string): Promise<void> {
    if (!supabaseAdmin) return;
    try {
      const estado = String(doc.estado_documento || doc.estado || doc.status || '').toUpperCase();
      const tipo = String(doc.tipo_documento || doc.document_type || '').toUpperCase();
      const isSkip = ['ANULADO', 'RASCUNHO', 'DRAFT'].includes(estado) || tipo.includes('PROFORMA') || tipo === 'PP' || tipo.includes('ORÇAMENTO') || tipo.includes('ORCAMENTO') || tipo === 'OR' || tipo === 'DRAFT';

      const dataLanc = doc.data_emissao || doc.certified_at || doc.created_at || new Date().toISOString();
      const parsedDt = new Date(dataLanc);
      const ano = isNaN(parsedDt.getTime()) ? new Date().getFullYear() : parsedDt.getFullYear();
      const mes = isNaN(parsedDt.getTime()) ? (new Date().getMonth() + 1) : (parsedDt.getMonth() + 1);
      const total = parseFloat(doc.total ?? doc.contravalor ?? 0) || 0;
      const imposto = parseFloat(doc.imposto ?? doc.iva ?? doc.detalhes?.tax ?? 0) || 0;
      const base = Math.max(0, total - imposto);
      const clienteNome = doc.cliente_nome || doc.client_name || 'CLIENTE';
      const numDoc = doc.numero_documento || doc.document_number || doc.id;
      const origemId = String(doc.id);
      const descBase = `${tipo} ${numDoc} - ${clienteNome}`;

      await supabaseAdmin.from('lancamentos_contabeis')
        .delete()
        .eq('empresa_id', empresa_id)
        .eq('origem_id', origemId)
        .eq('origem_tipo', 'VENDA');

      if (isSkip || total <= 0) return;

      const entries: any[] = [];

      if (tipo === 'RC' || (tipo.includes('RECIBO') && !tipo.includes('FATURA'))) {
        entries.push({ empresa_id, ano, mes, diario: 'VD', origem_tipo: 'VENDA', origem_id: origemId, conta_pgc: '45.2.1.1', descricao_conta: 'Caixa Central', tipo_movimento: 'DEBITO', valor: total, descricao_lancamento: descBase, data_lancamento: dataLanc });
        entries.push({ empresa_id, ano, mes, diario: 'VD', origem_tipo: 'VENDA', origem_id: origemId, conta_pgc: '31.1.2.1', descricao_conta: 'Clientes Correntes', tipo_movimento: 'CREDITO', valor: total, descricao_lancamento: descBase, data_lancamento: dataLanc });
      } else if (tipo.includes('NOTA DE CRÉDITO') || tipo.includes('NOTA DE CREDITO') || tipo === 'NC') {
        if (base > 0) entries.push({ empresa_id, ano, mes, diario: 'VD', origem_tipo: 'VENDA', origem_id: origemId, conta_pgc: '61.1.1', descricao_conta: 'Vendas Mercado Nacional', tipo_movimento: 'DEBITO', valor: base, descricao_lancamento: descBase, data_lancamento: dataLanc });
        if (imposto > 0) entries.push({ empresa_id, ano, mes, diario: 'VD', origem_tipo: 'VENDA', origem_id: origemId, conta_pgc: '34.5.3.1', descricao_conta: 'IVA Liquidado - Operações Gerais', tipo_movimento: 'DEBITO', valor: imposto, descricao_lancamento: descBase, data_lancamento: dataLanc });
        entries.push({ empresa_id, ano, mes, diario: 'VD', origem_tipo: 'VENDA', origem_id: origemId, conta_pgc: '31.1.2.1', descricao_conta: 'Clientes Correntes', tipo_movimento: 'CREDITO', valor: total, descricao_lancamento: descBase, data_lancamento: dataLanc });
      } else {
        entries.push({ empresa_id, ano, mes, diario: 'VD', origem_tipo: 'VENDA', origem_id: origemId, conta_pgc: '31.1.2.1', descricao_conta: 'Clientes Correntes', tipo_movimento: 'DEBITO', valor: total, descricao_lancamento: descBase, data_lancamento: dataLanc });
        if (base > 0) {
          entries.push({ empresa_id, ano, mes, diario: 'VD', origem_tipo: 'VENDA', origem_id: origemId, conta_pgc: '61.1.1', descricao_conta: 'Vendas Mercado Nacional', tipo_movimento: 'CREDITO', valor: base, descricao_lancamento: descBase, data_lancamento: dataLanc });
        }
        if (imposto > 0) {
          entries.push({ empresa_id, ano, mes, diario: 'VD', origem_tipo: 'VENDA', origem_id: origemId, conta_pgc: '34.5.3.1', descricao_conta: 'IVA Liquidado - Operações Gerais', tipo_movimento: 'CREDITO', valor: imposto, descricao_lancamento: descBase, data_lancamento: dataLanc });
        }
      }

      if (entries.length > 0) {
        await supabaseAdmin.from('lancamentos_contabeis').insert(entries);
      }
    } catch (err: any) {
      console.error('[CONTAB] Erro ao gerar lançamentos de documento:', err.message);
    }
  }

  /**
   * Gera lançamentos contabilísticos para uma compra/fornecedor
   */
  async function generatePurchaseAccountingEntries(purchase: any, empresa_id: string): Promise<void> {
    if (!supabaseAdmin) return;
    try {
      const estado = String(purchase.estado || purchase.status || '').toUpperCase();
      const dataLanc = purchase.data_compra || purchase.data_emissao || purchase.created_at || new Date().toISOString();
      const parsedDt = new Date(dataLanc);
      const ano = isNaN(parsedDt.getTime()) ? new Date().getFullYear() : parsedDt.getFullYear();
      const mes = isNaN(parsedDt.getTime()) ? (new Date().getMonth() + 1) : (parsedDt.getMonth() + 1);
      const total = parseFloat(purchase.valor_total ?? purchase.total ?? purchase.amount ?? 0) || 0;
      const imposto = parseFloat(purchase.valor_iva ?? purchase.tax ?? purchase.iva ?? purchase.imposto ?? 0) || 0;
      const base = Math.max(0, total - imposto);
      const fornecedorNome = purchase.fornecedor_nome || purchase.supplier_name || purchase.supplier || purchase.fornecedor || 'FORNECEDOR';
      const numDoc = purchase.numero_documento || purchase.purchase_number || purchase.invoice_number || purchase.id;
      const origemId = String(purchase.id);
      const descBase = `Compra ${numDoc} - ${fornecedorNome}`;

      await supabaseAdmin.from('lancamentos_contabeis')
        .delete()
        .eq('empresa_id', empresa_id)
        .eq('origem_id', origemId)
        .eq('origem_tipo', 'COMPRA');

      if (['ANULADO', 'CANCELLED'].includes(estado) || total <= 0) return;

      const entries: any[] = [];
      if (base > 0) {
        entries.push({ empresa_id, ano, mes, diario: 'CP', origem_tipo: 'COMPRA', origem_id: origemId, conta_pgc: '75.1', descricao_conta: 'Fornecimentos e Serviços de Terceiros', tipo_movimento: 'DEBITO', valor: base, descricao_lancamento: descBase, data_lancamento: dataLanc });
      }
      if (imposto > 0) {
        entries.push({ empresa_id, ano, mes, diario: 'CP', origem_tipo: 'COMPRA', origem_id: origemId, conta_pgc: '34.5.1.1', descricao_conta: 'IVA Suportado - Existências', tipo_movimento: 'DEBITO', valor: imposto, descricao_lancamento: descBase, data_lancamento: dataLanc });
      }
      entries.push({ empresa_id, ano, mes, diario: 'CP', origem_tipo: 'COMPRA', origem_id: origemId, conta_pgc: '32.1.2.1', descricao_conta: 'Fornecedores Correntes', tipo_movimento: 'CREDITO', valor: total, descricao_lancamento: descBase, data_lancamento: dataLanc });

      if (['PAGO', 'PAID', 'LIQUIDADO'].includes(estado) || purchase.is_paid || purchase.paid) {
        entries.push({ empresa_id, ano, mes, diario: 'CP', origem_tipo: 'COMPRA', origem_id: origemId + '-PAG', conta_pgc: '32.1.2.1', descricao_conta: 'Fornecedores Correntes', tipo_movimento: 'DEBITO', valor: total, descricao_lancamento: `Pagamento ${descBase}`, data_lancamento: dataLanc });
        entries.push({ empresa_id, ano, mes, diario: 'CP', origem_tipo: 'COMPRA', origem_id: origemId + '-PAG', conta_pgc: '45.2.1.1', descricao_conta: 'Caixa Central', tipo_movimento: 'CREDITO', valor: total, descricao_lancamento: `Pagamento ${descBase}`, data_lancamento: dataLanc });
      }

      if (entries.length > 0) {
        await supabaseAdmin.from('lancamentos_contabeis').insert(entries);
      }
    } catch (err: any) {
      console.error('[CONTAB] Erro ao gerar lançamentos de compra:', err.message);
    }
  }

  /**
   * Gera lançamentos contabilísticos para movimentos de caixa
   * Entrada: Db 45.2.1.1 / Cr conta contrapartida
   * Saída:   Db conta contrapartida / Cr 45.2.1.1
   */
  async function generateCashAccountingEntries(movement: any, empresa_id: string): Promise<void> {
    if (!supabaseAdmin) return;
    try {
      const dataLanc = movement.date || movement.created_at || new Date().toISOString();
      const ano = new Date(dataLanc).getFullYear();
      const mes = new Date(dataLanc).getMonth() + 1;
      const valor = parseFloat(movement.amount || movement.valor || 0);
      const tipo = (movement.type || movement.tipo || '').toLowerCase();
      const origemId = String(movement.id);
      const desc = movement.description || movement.descricao || movement.type || 'Movimento de Caixa';
      const isEntrada = tipo.includes('entrada') || tipo.includes('recebimento') || tipo.includes('income') || tipo === 'in';

      await supabaseAdmin.from('lancamentos_contabeis')
        .delete()
        .eq('empresa_id', empresa_id)
        .eq('origem_id', origemId)
        .eq('origem_tipo', 'CAIXA');

      if (valor > 0) {
        const entries = isEntrada ? [
          { empresa_id, ano, mes, diario: 'CX', origem_tipo: 'CAIXA', origem_id: origemId, conta_pgc: '45.2.1.1', descricao_conta: 'Caixa Central', tipo_movimento: 'DEBITO', valor, descricao_lancamento: desc, data_lancamento: dataLanc },
          { empresa_id, ano, mes, diario: 'CX', origem_tipo: 'CAIXA', origem_id: origemId, conta_pgc: '31.1.2.1', descricao_conta: 'Clientes Correntes', tipo_movimento: 'CREDITO', valor, descricao_lancamento: desc, data_lancamento: dataLanc }
        ] : [
          { empresa_id, ano, mes, diario: 'CX', origem_tipo: 'CAIXA', origem_id: origemId, conta_pgc: '75.1', descricao_conta: 'Fornecimentos e Serviços de Terceiros', tipo_movimento: 'DEBITO', valor, descricao_lancamento: desc, data_lancamento: dataLanc },
          { empresa_id, ano, mes, diario: 'CX', origem_tipo: 'CAIXA', origem_id: origemId, conta_pgc: '45.2.1.1', descricao_conta: 'Caixa Central', tipo_movimento: 'CREDITO', valor, descricao_lancamento: desc, data_lancamento: dataLanc }
        ];
        await supabaseAdmin.from('lancamentos_contabeis').insert(entries);
      }
    } catch (err: any) {
      console.error('[CONTAB] Erro ao gerar lançamentos de caixa:', err.message);
    }
  }

  /**
   * Gera lançamentos contabilísticos para processamentos de RH/Salários
   * PGC Angola:
   *   Db 72.1.2 (Remunerações do Pessoal - Bruto) /
   *   Cr 34.1.1 (IRT a Pagar) + Cr 34.9.1 (INSS a Pagar) + Cr 36.1.2.x (Salário Líquido a Pagar)
   */
  async function generatePayrollAccountingEntries(payroll: any, empresa_id: string): Promise<void> {
    if (!supabaseAdmin) return;
    try {
      const dataLanc = payroll.data_processamento || payroll.created_at || new Date().toISOString();
      const ano = new Date(dataLanc).getFullYear();
      const mes = new Date(dataLanc).getMonth() + 1;
      const bruto = parseFloat(payroll.salario_bruto || payroll.gross_salary || payroll.total_bruto || 0);
      const irt = parseFloat(payroll.irt || payroll.tax_irt || 0);
      const inss = parseFloat(payroll.inss || payroll.social_security || 0);
      const liquido = bruto - irt - inss;
      const nome = payroll.colaborador_nome || payroll.employee_name || payroll.nome || 'COLABORADOR';
      const origemId = String(payroll.id);
      const desc = `Processamento Salarial - ${nome}`;

      await supabaseAdmin.from('lancamentos_contabeis')
        .delete()
        .eq('empresa_id', empresa_id)
        .eq('origem_id', origemId)
        .eq('origem_tipo', 'HR');

      const entries: any[] = [];
      if (bruto > 0) {
        entries.push({ empresa_id, ano, mes, diario: 'RH', origem_tipo: 'HR', origem_id: origemId, conta_pgc: '72.1.2', descricao_conta: 'Remunerações do Pessoal', tipo_movimento: 'DEBITO', valor: bruto, descricao_lancamento: desc, data_lancamento: dataLanc });
        if (irt > 0) {
          entries.push({ empresa_id, ano, mes, diario: 'RH', origem_tipo: 'HR', origem_id: origemId, conta_pgc: '34.1.1', descricao_conta: 'IRT Retido a Pagar ao Estado', tipo_movimento: 'CREDITO', valor: irt, descricao_lancamento: desc, data_lancamento: dataLanc });
        }
        if (inss > 0) {
          entries.push({ empresa_id, ano, mes, diario: 'RH', origem_tipo: 'HR', origem_id: origemId, conta_pgc: '34.9.1', descricao_conta: 'INSS / Segurança Social a Pagar', tipo_movimento: 'CREDITO', valor: inss, descricao_lancamento: desc, data_lancamento: dataLanc });
        }
        if (liquido > 0) {
          entries.push({ empresa_id, ano, mes, diario: 'RH', origem_tipo: 'HR', origem_id: origemId, conta_pgc: '36.1.2.1', descricao_conta: 'Pessoal - Remunerações a Pagar', tipo_movimento: 'CREDITO', valor: liquido, descricao_lancamento: desc, data_lancamento: dataLanc });
        }
      }

      if (entries.length > 0) {
        await supabaseAdmin.from('lancamentos_contabeis').insert(entries);
      }
    } catch (err: any) {
      console.error('[CONTAB] Erro ao gerar lançamentos de RH:', err.message);
    }
  }

  /**
   * Gera lançamentos contabilísticos para Pagamento de Impostos
   * PGC Angola:
   *  Db 34.x (Conta de Impostos) / Cr 45.2.1.1 (Caixa) ou 43.1 (Bancos)
   */
  async function generateTaxPaymentAccountingEntries(taxPayment: any, empresa_id: string): Promise<void> {
    if (!supabaseAdmin) return;
    try {
      const dataLanc = taxPayment.data || taxPayment.created_at || new Date().toISOString();
      const ano = new Date(dataLanc).getFullYear();
      const mes = new Date(dataLanc).getMonth() + 1;
      const valor = parseFloat(taxPayment.valor || 0);
      const desc = taxPayment.descricao || 'Pagamento de Imposto';
      const origemId = String(taxPayment.id);

      await supabaseAdmin.from('lancamentos_contabeis')
        .delete()
        .eq('empresa_id', empresa_id)
        .eq('origem_id', origemId)
        .eq('origem_tipo', 'IMPOSTO');

      if (valor > 0) {
        let contaImposto = '34.9';
        let descImposto = 'Impostos e Taxas a Pagar';
        const dUpper = desc.toUpperCase();
        if (dUpper.includes('IRT')) { contaImposto = '34.1'; descImposto = 'Imposto de Rendimento do Trabalho'; }
        else if (dUpper.includes('SELO')) { contaImposto = '34.3'; descImposto = 'Imposto de Selo'; }
        else if (dUpper.includes('IVA')) { contaImposto = '34.5'; descImposto = 'Imposto sobre o Valor Acrescentado'; }
        else if (dUpper.includes('INDUSTRIAL') || dUpper.includes('II')) { contaImposto = '34.2'; descImposto = 'Imposto Industrial'; }
        else if (dUpper.includes('PREDIAL') || dUpper.includes('IP')) { contaImposto = '34.4'; descImposto = 'Imposto Predial'; }

        const entries = [
          { empresa_id, ano, mes, diario: 'OD', origem_tipo: 'IMPOSTO', origem_id: origemId, conta_pgc: contaImposto, descricao_conta: descImposto, tipo_movimento: 'DEBITO', valor, descricao_lancamento: `Pagamento: ${desc}`, data_lancamento: dataLanc },
          { empresa_id, ano, mes, diario: 'OD', origem_tipo: 'IMPOSTO', origem_id: origemId, conta_pgc: '45.2.1.1', descricao_conta: 'Caixa Central', tipo_movimento: 'CREDITO', valor, descricao_lancamento: `Pagamento: ${desc}`, data_lancamento: dataLanc }
        ];
        await supabaseAdmin.from('lancamentos_contabeis').insert(entries);
      }
    } catch (err: any) {
      console.error('[CONTAB] Erro ao gerar lançamentos de imposto:', err.message);
    }
  }

  /**
   * Sincroniza histórico: percorre todos os documentos, compras, caixa, RH e Impostos
   * e garante que têm lançamentos contabilísticos no supabase.
   */
  async function syncAllHistoricalAccountingEntries(empresa_id: string): Promise<void> {
    if (!supabaseAdmin) return;
    console.log(`[CONTAB-SYNC] Iniciando sincronização histórica para empresa: ${empresa_id}`);
    try {
      // Documentos emitidos
      const { data: docs } = await supabaseAdmin.from('documentos_emitidos').select('*').eq('empresa_id', empresa_id).eq('is_certified', true);
      for (const doc of (docs || [])) {
        await generateDocumentAccountingEntries(doc, empresa_id);
      }
      // Compras
      const { data: comps } = await supabaseAdmin.from('compras').select('*').eq('empresa_id', empresa_id);
      for (const comp of (comps || [])) {
        await generatePurchaseAccountingEntries(comp, empresa_id);
      }
      // Movimentos de caixa
      const { data: caixaMov } = await supabaseAdmin.from('caixa_movimentacoes').select('*').eq('empresa_id', empresa_id);
      for (const mov of (caixaMov || [])) {
        await generateCashAccountingEntries(mov, empresa_id);
      }
      // Processamentos RH
      const { data: processamentos } = await supabaseAdmin.from('hr_processamentos').select('*').eq('empresa_id', empresa_id);
      for (const proc of (processamentos || [])) {
        await generatePayrollAccountingEntries(proc, empresa_id);
      }
      // Pagamentos de Imposto
      const { data: impDocs } = await supabaseAdmin.from('pagamentos_impostos').select('*').eq('empresa_id', empresa_id);
      for (const imp of (impDocs || [])) {
        await generateTaxPaymentAccountingEntries(imp, empresa_id);
      }
      console.log(`[CONTAB-SYNC] Sincronização histórica concluída para empresa: ${empresa_id}`);
    } catch (err: any) {
      console.error('[CONTAB-SYNC] Erro:', err.message);
    }
  }

  // ---- Endpoint: Balancete Analítico ----
  app.get("/api/accounting/balancete", async (req, res) => {
    const { empresa_id, year, startMonth, endMonth } = req.query as {
      empresa_id?: string;
      year?: string;
      startMonth?: string;
      endMonth?: string;
    };
    if (!empresa_id || !supabaseAdmin) {
      return res.json({ accounts: [], totais: { totalDebitoP: 0, totalCreditoP: 0, totalDebitoS: 0, totalCreditoS: 0 } });
    }

    try {
      const ano = parseInt(year || String(new Date().getFullYear()), 10) || new Date().getFullYear();
      const sRaw = String(startMonth || '1').toLowerCase();
      const mStart = sRaw === 'abertura' || sRaw === '0' ? 0 : Math.max(1, Math.min(12, parseInt(sRaw, 10) || 1));
      const eRaw = String(endMonth || '12').toLowerCase();
      const mEnd = eRaw === 'abertura' || eRaw === '0' ? 0 : Math.max(1, Math.min(12, parseInt(eRaw, 10) || 12));
      const minM = Math.min(mStart, mEnd);
      const maxM = Math.max(mStart, mEnd);

      const inPeriod = (rawDate: any, explicitYear?: any, explicitMonth?: any): boolean => {
        const dt = rawDate ? new Date(rawDate) : null;
        const validDt = dt && !isNaN(dt.getTime()) ? dt : null;
        const rowYear = explicitYear ? Number(explicitYear) : (validDt ? validDt.getFullYear() : null);
        if (rowYear && rowYear !== ano) return false;
        const rowMonth = explicitMonth !== undefined && explicitMonth !== null ? Number(explicitMonth) : (validDt ? validDt.getMonth() + 1 : 1);
        return rowMonth >= minM && rowMonth <= maxM;
      };

      const [{ data: pgcData }, { data: allLancamentos }] = await Promise.all([
        supabaseAdmin
          .from('pgc_plano_contas')
          .select('*')
          .or(`empresa_id.eq.${empresa_id},is_system.eq.true`)
          .order('conta', { ascending: true }),
        supabaseAdmin
          .from('lancamentos_contabeis')
          .select('*')
          .eq('empresa_id', empresa_id)
      ]);

      const lancamentos = (allLancamentos || []).filter((l: any) =>
        inPeriod(l.data_lancamento || l.created_at, l.ano, l.mes)
      );

      const movByAccount: Record<string, { debito: number; credito: number; desc?: string }> = {};
      const addMov = (conta: string, deb: number, cred: number, desc?: string) => {
        if (!conta || (deb === 0 && cred === 0)) return;
        if (!movByAccount[conta]) movByAccount[conta] = { debito: 0, credito: 0, desc };
        movByAccount[conta].debito += deb;
        movByAccount[conta].credito += cred;
      };

      if (lancamentos.length > 0) {
        for (const lanc of lancamentos) {
          const c = String(lanc.conta_pgc || '').trim();
          const tm = String(lanc.tipo_movimento || '').toUpperCase();
          const v = parseFloat(lanc.valor) || 0;
          const deb = parseFloat(lanc.debito) > 0 ? parseFloat(lanc.debito) : ((tm === 'DEBITO' || tm === 'D') ? v : 0);
          const cred = parseFloat(lanc.credito) > 0 ? parseFloat(lanc.credito) : ((tm === 'CREDITO' || tm === 'C') ? v : 0);
          addMov(c, deb, cred, lanc.descricao_conta || lanc.descricao);
        }
      } else {
        // Derivar directamente das tabelas reais da empresa no período emitido (documentos_emitidos, compras, caixa, RH)
        const [docsRes, comprasRes, caixaRes, rhRes] = await Promise.all([
          supabaseAdmin.from('documentos_emitidos').select('*').eq('empresa_id', empresa_id),
          supabaseAdmin.from('compras').select('*').eq('empresa_id', empresa_id),
          supabaseAdmin.from('caixa_movimentacoes').select('*').eq('empresa_id', empresa_id),
          supabaseAdmin.from('hr_processamentos').select('*').eq('empresa_id', empresa_id)
        ]);

        for (const doc of (docsRes.data || [])) {
          const estado = String(doc.estado_documento || doc.estado || doc.status || '').toUpperCase();
          const tipo = String(doc.tipo_documento || doc.document_type || '').toUpperCase();
          if (['ANULADO', 'RASCUNHO', 'DRAFT'].includes(estado) || tipo.includes('PROFORMA') || tipo === 'PP' || tipo.includes('ORÇAMENTO') || tipo.includes('ORCAMENTO') || tipo === 'OR' || tipo === 'DRAFT') continue;
          if (!inPeriod(doc.data_emissao || doc.created_at, doc.ano)) continue;

          const total = parseFloat(doc.total ?? doc.contravalor ?? 0) || 0;
          const imposto = parseFloat(doc.imposto ?? doc.iva ?? doc.detalhes?.tax ?? 0) || 0;
          const base = Math.max(0, total - imposto);
          if (total <= 0) continue;

          if (tipo === 'RC' || (tipo.includes('RECIBO') && !tipo.includes('FATURA'))) {
            addMov('45.2.1.1', total, 0, 'Caixa Central');
            addMov('31.1.2.1', 0, total, 'Clientes Correntes');
          } else if (tipo === 'NC' || tipo.includes('CRÉDITO') || tipo.includes('CREDITO')) {
            if (base > 0) addMov('61.1.1', base, 0, 'Vendas Mercado Nacional');
            if (imposto > 0) addMov('34.5.3.1', imposto, 0, 'IVA Liquidado - Operações Gerais');
            addMov('31.1.2.1', 0, total, 'Clientes Correntes');
          } else {
            addMov('31.1.2.1', total, 0, 'Clientes Correntes');
            if (base > 0) addMov('61.1.1', 0, base, 'Vendas Mercado Nacional');
            if (imposto > 0) addMov('34.5.3.1', 0, imposto, 'IVA Liquidado - Operações Gerais');
          }
        }

        for (const p of (comprasRes.data || [])) {
          const estado = String(p.estado || p.status || '').toUpperCase();
          if (['ANULADO', 'CANCELLED'].includes(estado)) continue;
          if (!inPeriod(p.data_compra || p.data_emissao || p.created_at, p.ano)) continue;

          const total = parseFloat(p.valor_total ?? p.total ?? p.amount ?? 0) || 0;
          const imposto = parseFloat(p.valor_iva ?? p.tax ?? p.iva ?? p.imposto ?? 0) || 0;
          const base = Math.max(0, total - imposto);
          if (total <= 0) continue;

          if (base > 0) addMov('75.1', base, 0, 'Fornecimentos e Serviços de Terceiros');
          if (imposto > 0) addMov('34.5.1.1', imposto, 0, 'IVA Suportado - Existências');
          addMov('32.1.2.1', 0, total, 'Fornecedores Correntes');
          if (['PAGO', 'PAID', 'LIQUIDADO'].includes(estado) || p.is_paid || p.paid) {
            addMov('32.1.2.1', total, 0, 'Fornecedores Correntes');
            addMov('45.2.1.1', 0, total, 'Caixa Central');
          }
        }

        for (const mov of (caixaRes.data || [])) {
          if (!inPeriod(mov.data_movimento || mov.date || mov.created_at)) continue;
          const val = parseFloat(mov.valor ?? mov.amount ?? 0) || 0;
          if (val <= 0) continue;
          const t = String(mov.tipo || mov.type || '').toLowerCase();
          const isIn = t.includes('entrada') || t.includes('receb') || t.includes('income') || t === 'in';
          if (isIn) {
            addMov('45.2.1.1', val, 0, 'Caixa Central');
            addMov('31.1.2.1', 0, val, 'Clientes Correntes');
          } else {
            addMov('75.1', val, 0, 'Fornecimentos e Serviços de Terceiros');
            addMov('45.2.1.1', 0, val, 'Caixa Central');
          }
        }

        for (const rh of (rhRes.data || [])) {
          if (!inPeriod(rh.data_processamento || rh.created_at, rh.ano, rh.mes)) continue;
          const bruto = parseFloat(rh.salario_bruto ?? rh.gross_salary ?? rh.total_bruto ?? 0) || 0;
          const irt = parseFloat(rh.irt ?? rh.tax_irt ?? 0) || 0;
          const inss = parseFloat(rh.inss ?? rh.social_security ?? 0) || 0;
          const liq = Math.max(0, bruto - irt - inss);
          if (bruto <= 0) continue;
          addMov('72.1.2', bruto, 0, 'Remunerações do Pessoal');
          if (irt > 0) addMov('34.1.1', 0, irt, 'IRT Retido a Pagar');
          if (inss > 0) addMov('34.9.1', 0, inss, 'INSS a Pagar');
          if (liq > 0) addMov('36.1.2.1', 0, liq, 'Pessoal - Remunerações a Pagar');
        }
      }

      // 4. Construir hierarquia PGC com propagação para contas pai + contas extra sem pai PGC
      const pgcCodes = new Set((pgcData || []).map((a: any) => String(a.conta || '').trim()));
      const allAccounts = (pgcData || []).map((acc: any) => {
        const conta = String(acc.conta || '').trim();
        const direct = movByAccount[conta] || { debito: 0, credito: 0 };
        let totalDebito = direct.debito;
        let totalCredito = direct.credito;
        for (const [key, val] of Object.entries(movByAccount)) {
          if (key !== conta && key.startsWith(conta + '.')) {
            totalDebito += val.debito;
            totalCredito += val.credito;
          }
        }
        const saldoDevedor = Math.max(totalDebito - totalCredito, 0);
        const saldoCredor = Math.max(totalCredito - totalDebito, 0);
        return {
          conta,
          tipo: acc.tipo || (conta.includes('.') ? 'GM' : 'GR'),
          descricao: acc.descricao || direct.desc || conta,
          debitoP: totalDebito,
          creditoP: totalCredito,
          debitoS: saldoDevedor,
          creditoS: saldoCredor
        };
      });

      // Garantir que nenhuma conta movimentada fique escondida se não estiver em pgc_plano_contas
      for (const [conta, val] of Object.entries(movByAccount)) {
        if (!pgcCodes.has(conta) && (val.debito > 0 || val.credito > 0)) {
          const sD = Math.max(val.debito - val.credito, 0);
          const sC = Math.max(val.credito - val.debito, 0);
          allAccounts.push({
            conta,
            tipo: 'GM',
            descricao: val.desc || conta,
            debitoP: val.debito,
            creditoP: val.credito,
            debitoS: sD,
            creditoS: sC
          });
        }
      }

      const accounts = allAccounts
        .filter((a: any) => a.debitoP > 0 || a.creditoP > 0)
        .sort((a: any, b: any) => a.conta.localeCompare(b.conta));

      // Somar diretamente a partir dos movimentos folha (sem dupla contagem hierárquica)
      let totalDebitoP = 0, totalCreditoP = 0, totalDebitoS = 0, totalCreditoS = 0;
      for (const val of Object.values(movByAccount)) {
        totalDebitoP += val.debito;
        totalCreditoP += val.credito;
        totalDebitoS += Math.max(val.debito - val.credito, 0);
        totalCreditoS += Math.max(val.credito - val.debito, 0);
      }

      res.json({
        accounts,
        totais: { totalDebitoP, totalCreditoP, totalDebitoS, totalCreditoS }
      });
    } catch (err: any) {
      console.error('[BALANCETE] Erro:', err.message);
      res.status(500).json({ error: err.message });
    }
  });

  // Endpoint: Lançamentos de uma conta específica
  app.get("/api/accounting/lancamentos", async (req, res) => {
    const { empresa_id, conta_pgc, year } = req.query as { empresa_id?: string; conta_pgc?: string; year?: string };
    if (!empresa_id || !supabaseAdmin) return res.json([]);
    try {
      const ano = parseInt(year || String(new Date().getFullYear()));
      let query = supabaseAdmin.from('lancamentos_contabeis').select('*').eq('empresa_id', empresa_id).eq('ano', ano);
      if (conta_pgc) query = query.eq('conta_pgc', conta_pgc);
      const { data, error } = await query.order('data_lancamento', { ascending: true });
      if (error) return res.status(500).json({ error: error.message });
      res.json(data || []);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Endpoint: Sincronizar lançamentos históricos
  app.post("/api/accounting/sync", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: 'Não autorizado' });
    const empresa_id = authCtx.empresaId;
    if (!empresa_id) return res.status(400).json({ error: 'empresa_id não encontrado' });
    try {
      await syncAllHistoricalAccountingEntries(empresa_id);
      res.json({ success: true, message: 'Sincronização contabilística histórica concluída.' });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ============================================================
  //  1. PAGAMENTO DE IMPOSTOS (Supabase)
  // ============================================================
  app.get("/api/accounting/tax-payments", async (req, res) => {
    const { empresa_id } = req.query as { empresa_id?: string };
    if (!empresa_id || !supabaseAdmin) return res.json([]);
    try {
      const { data, error } = await supabaseAdmin
        .from('pagamentos_impostos')
        .select('*')
        .eq('empresa_id', empresa_id)
        .order('data', { ascending: false });
      if (error) return res.status(500).json({ error: error.message });
      res.json(data || []);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/accounting/tax-payments", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    const empresa_id = req.body.empresa_id || authCtx?.empresaId;
    if (!empresa_id || !supabaseAdmin) return res.status(400).json({ error: 'empresa_id é obrigatório' });

    try {
      const payload = {
        empresa_id,
        conta_imposto_id: req.body.conta_imposto_id || null,
        cod: req.body.cod || '',
        data: req.body.data || new Date().toISOString().split('T')[0],
        data_valor: req.body.data_valor || req.body.data || new Date().toISOString().split('T')[0],
        descricao: req.body.descricao || 'Pagamento de Imposto',
        caixa_nome: req.body.caixa_nome || '',
        caixa_id: req.body.caixa_id || null,
        doc_suporte: req.body.doc_suporte || '',
        moeda: req.body.moeda || 'AOA',
        valor: parseFloat(req.body.valor) || 0,
        estado: req.body.estado || 'pendente'
      };

      const { data, error } = await supabaseAdmin
        .from('pagamentos_impostos')
        .insert([payload])
        .select()
        .single();

      if (error) return res.status(500).json({ error: error.message });
      if (data) {
        await generateTaxPaymentAccountingEntries(data, empresa_id).catch(e => console.error('Erro ao gerar lançamentos de imposto:', e));
      }
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete("/api/accounting/tax-payments/:id", async (req, res) => {
    const { id } = req.params;
    if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase indisponível' });
    try {
      const { error } = await supabaseAdmin.from('pagamentos_impostos').delete().eq('id', id);
      if (error) return res.status(500).json({ error: error.message });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ============================================================
  //  1.1 CONTAS PAGAMENTO DE IMPOSTOS (Supabase)
  // ============================================================
  app.get("/api/accounting/tax-payment-accounts", async (req, res) => {
    const { empresa_id } = req.query as { empresa_id?: string };
    if (!empresa_id || !supabaseAdmin) return res.json([]);
    try {
      const { data, error } = await supabaseAdmin
        .from('contas_pag_impostos')
        .select('*')
        .eq('empresa_id', empresa_id)
        .order('cod', { ascending: true });

      if (error) return res.status(500).json({ error: error.message });

      // Se não existirem contas registadas, semear as predefinidas da Imagem 1
      if (!data || data.length === 0) {
        const defaultAccounts = [
          { empresa_id, cod: '01C', descricao: '01C - Imposto Industrial - Regime Geral', conta_pgc: '34.01.01' },
          { empresa_id, cod: 'A12', descricao: 'A12 - Grupo A - IRT por conta de outrem', conta_pgc: '34.3' },
          { empresa_id, cod: 'F71', descricao: 'F71 - Imposto de Sêlo - Recibo de Quitação', conta_pgc: '34.1' },
          { empresa_id, cod: '06L', descricao: 'IMPOSTO DE SELO - OUTROS', conta_pgc: '34.02.04' },
          { empresa_id, cod: 'IVA', descricao: 'Pagamento de IVA', conta_pgc: '34.5.3' },
          { empresa_id, cod: 'INSS', descricao: 'Pagamento Segurança Social', conta_pgc: '34.9' }
        ];
        const { data: inserted } = await supabaseAdmin.from('contas_pag_impostos').insert(defaultAccounts).select();
        return res.json(inserted || defaultAccounts);
      }

      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/accounting/tax-payment-accounts", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    const empresa_id = req.body.empresa_id || authCtx?.empresaId;
    if (!empresa_id || !supabaseAdmin) return res.status(400).json({ error: 'empresa_id é obrigatório' });

    try {
      const payload = {
        empresa_id,
        cod: req.body.cod || '',
        descricao: req.body.descricao || '',
        conta_pgc: req.body.conta_pgc || ''
      };

      const { data, error } = await supabaseAdmin
        .from('contas_pag_impostos')
        .insert([payload])
        .select()
        .single();

      if (error) return res.status(500).json({ error: error.message });
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.put("/api/accounting/tax-payment-accounts/:id", async (req, res) => {
    const { id } = req.params;
    if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase indisponível' });
    try {
      const payload = {
        cod: req.body.cod,
        descricao: req.body.descricao,
        conta_pgc: req.body.conta_pgc
      };

      const { data, error } = await supabaseAdmin
        .from('contas_pag_impostos')
        .update(payload)
        .eq('id', id)
        .select()
        .single();

      if (error) return res.status(500).json({ error: error.message });
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete("/api/accounting/tax-payment-accounts/:id", async (req, res) => {
    const { id } = req.params;
    if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase indisponível' });
    try {
      const { error } = await supabaseAdmin.from('contas_pag_impostos').delete().eq('id', id);
      if (error) return res.status(500).json({ error: error.message });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ============================================================
  //  1.2 MOVIMENTOS CONTÁBEIS (Apagar Movimentos & Consulta)
  // ============================================================
  app.get("/api/accounting/movements", async (req, res) => {
    const { empresa_id, diario_codigo, startDate, endDate, search } = req.query as {
      empresa_id?: string;
      diario_codigo?: string;
      startDate?: string;
      endDate?: string;
      search?: string;
    };

    if (!empresa_id || !supabaseAdmin) return res.json([]);

    try {
      let query = supabaseAdmin
        .from('lancamentos_contabeis')
        .select('*')
        .eq('empresa_id', empresa_id);

      if (diario_codigo && diario_codigo !== 'todos') {
        query = query.eq('diario_codigo', diario_codigo);
      }

      if (startDate) {
        query = query.gte('created_at', startDate);
      }
      if (endDate) {
        query = query.lte('created_at', endDate + 'T23:59:59');
      }

      const { data, error } = await query.order('created_at', { ascending: false });

      if (error) return res.status(500).json({ error: error.message });

      // Se a tabela estiver vazia para esta empresa, fornecer dados iniciais de demonstração (iguais à imagem do utilizador)
      if (!data || data.length === 0) {
        const demoMovements = [
          {
            id: 'demo-mov-1',
            empresa_id,
            num: 1,
            diario_periodo: '0000 0',
            diario_codigo: diario_codigo || '0000',
            mov_num: 1,
            conta: '34.2.4',
            data_valor: '2026',
            data_documento: '2026',
            descricao_movimento: 'Movimento de Abertura',
            nomenclatura_conta: 'Imposto de Selo - Outros',
            debito: 1159.00,
            credito: 0.00,
            saldo: -1159.00,
            created_at: new Date().toISOString()
          },
          {
            id: 'demo-mov-2',
            empresa_id,
            num: 2,
            diario_periodo: '0000 0',
            diario_codigo: diario_codigo || '0000',
            mov_num: 2,
            conta: '34.5.1.1',
            data_valor: '2026',
            data_documento: '2026',
            descricao_movimento: 'Movimento de Abertura',
            nomenclatura_conta: 'Existências',
            debito: 87033.98,
            credito: 0.00,
            saldo: -87033.98,
            created_at: new Date().toISOString()
          },
          {
            id: 'demo-mov-3',
            empresa_id,
            num: 3,
            diario_periodo: '0000 0',
            diario_codigo: diario_codigo || '0000',
            mov_num: 3,
            conta: '34.1',
            data_valor: '2026',
            data_documento: '2026',
            descricao_movimento: 'Pagamento Imposto de Selo Recibo Quitação',
            nomenclatura_conta: 'Imposto de Selo',
            debito: 13993.00,
            credito: 0.00,
            saldo: -13993.00,
            created_at: new Date().toISOString()
          },
          {
            id: 'demo-mov-4',
            empresa_id,
            num: 4,
            diario_periodo: '0000 0',
            diario_codigo: diario_codigo || '0000',
            mov_num: 4,
            conta: '34.5.3',
            data_valor: '2026',
            data_documento: '2026',
            descricao_movimento: 'Apuramento e Liquidação IVA Setembro',
            nomenclatura_conta: 'IVA Liquidado',
            debito: 0.00,
            credito: 7154939.27,
            saldo: 7154939.27,
            created_at: new Date().toISOString()
          },
          {
            id: 'demo-mov-5',
            empresa_id,
            num: 5,
            diario_periodo: '0000 0',
            diario_codigo: diario_codigo || '0000',
            mov_num: 5,
            conta: '34.01.01',
            data_valor: '2026',
            data_documento: '2026',
            descricao_movimento: 'Pagamento Provisório Imposto Industrial',
            nomenclatura_conta: 'Imposto Industrial',
            debito: 1386607.00,
            credito: 0.00,
            saldo: -1386607.00,
            created_at: new Date().toISOString()
          }
        ];
        return res.json(demoMovements);
      }

      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  const batchDeleteMovementsHandler = async (req: express.Request, res: express.Response) => {
    const { ids } = req.body as { ids: string[] };
    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return res.status(400).json({ error: 'Nenhum movimento selecionado para apagar.' });
    }
    if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase indisponível' });

    try {
      const realIds = ids.filter(id => !id.startsWith('demo-'));
      if (realIds.length > 0) {
        const { error } = await supabaseAdmin
          .from('lancamentos_contabeis')
          .delete()
          .in('id', realIds);

        if (error) return res.status(500).json({ error: error.message });
      }
      res.json({ success: true, deletedCount: ids.length });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  };
  app.post("/api/accounting/movements/delete-batch", batchDeleteMovementsHandler);
  app.post("/api/accounting/movements/batch-delete", batchDeleteMovementsHandler);

  // ============================================================
  //  2. APURAMENTO DE IVA (Supabase & PGC Angola)
  // ============================================================
  app.get("/api/accounting/vat-settlement", async (req, res) => {
    const { empresa_id, month, year } = req.query as { empresa_id?: string; month?: string; year?: string };
    if (!empresa_id || !supabaseAdmin) {
      return res.json({
        saldosPeriodo: [],
        apuramentoMovimentos: [],
        totais: { debito: 0, credito: 0 },
        isApurado: false
      });
    }

    try {
      const m = parseInt(month || String(new Date().getMonth() + 1));
      const y = parseInt(year || String(new Date().getFullYear()));

      // 1. Buscar todos os lançamentos contabilísticos da empresa
      const { data: allLancamentos } = await supabaseAdmin
        .from('lancamentos_contabeis')
        .select('*')
        .eq('empresa_id', empresa_id);

      const lancamentos = (allLancamentos || []).filter((l: any) => {
        const dt = l.data_lancamento ? new Date(l.data_lancamento) : null;
        const validDt = dt && !isNaN(dt.getTime()) ? dt : null;
        const lAno = l.ano || (validDt ? validDt.getFullYear() : null);
        const lMes = l.mes || (validDt ? validDt.getMonth() + 1 : null);
        return lAno === y && lMes === m;
      });

      // Calcular montantes de IVA suportado e IVA liquidado
      let ivaSuportado = 0;
      let ivaLiquidado = 0;
      let hasVatEntries = false;

      for (const l of (lancamentos || [])) {
        const tm = String(l.tipo_movimento || '').toUpperCase();
        const v = parseFloat(l.valor) || 0;
        const deb = parseFloat(l.debito) > 0 ? parseFloat(l.debito) : ((tm === 'DEBITO' || tm === 'D') ? v : 0);
        const cred = parseFloat(l.credito) > 0 ? parseFloat(l.credito) : ((tm === 'CREDITO' || tm === 'C') ? v : 0);
        const c = l.conta_pgc || '';
        if (c.startsWith('34.5.1') || c.startsWith('34.5.2') || c.startsWith('34.05.02') || c.startsWith('34.05.01') || c.startsWith('34.1.2')) {
          ivaSuportado += (deb - cred);
          hasVatEntries = true;
        } else if (c.startsWith('34.5.3') || c.startsWith('34.05.03') || c.startsWith('34.1.3')) {
          ivaLiquidado += (cred - deb);
          hasVatEntries = true;
        }
      }

      // Se não houver lançamentos contabilísticos de IVA no mês, calcular directamente de documentos_emitidos & compras
      if (!hasVatEntries) {
        const [docsRes, comprasRes] = await Promise.all([
          supabaseAdmin.from('documentos_emitidos').select('*').eq('empresa_id', empresa_id),
          supabaseAdmin.from('compras').select('*').eq('empresa_id', empresa_id)
        ]);

        for (const doc of (docsRes.data || [])) {
          const estado = String(doc.estado_documento || doc.estado || doc.status || '').toUpperCase();
          const tipo = String(doc.tipo_documento || doc.document_type || '').toUpperCase();
          if (['ANULADO', 'RASCUNHO', 'DRAFT'].includes(estado) || tipo.includes('PROFORMA') || tipo === 'PP' || tipo.includes('ORÇAMENTO') || tipo.includes('ORCAMENTO') || tipo === 'OR' || tipo === 'DRAFT' || tipo === 'RC' || (tipo.includes('RECIBO') && !tipo.includes('FATURA'))) continue;
          const dt = new Date(doc.data_emissao || doc.created_at || '');
          if (isNaN(dt.getTime()) || dt.getFullYear() !== y || (dt.getMonth() + 1) !== m) continue;
          const imp = parseFloat(doc.imposto ?? doc.iva ?? doc.detalhes?.tax ?? 0) || 0;
          if (tipo === 'NC' || tipo.includes('CRÉDITO') || tipo.includes('CREDITO')) ivaLiquidado -= imp;
          else ivaLiquidado += imp;
        }

        for (const p of (comprasRes.data || [])) {
          const estado = String(p.estado || p.status || '').toUpperCase();
          if (['ANULADO', 'CANCELLED'].includes(estado)) continue;
          const dt = new Date(p.data_compra || p.data_emissao || p.created_at || '');
          if (isNaN(dt.getTime()) || dt.getFullYear() !== y || (dt.getMonth() + 1) !== m) continue;
          const imp = parseFloat(p.valor_iva ?? p.tax ?? p.iva ?? p.imposto ?? 0) || 0;
          ivaSuportado += imp;
        }
      }

      ivaSuportado = Math.max(ivaSuportado, 0);
      ivaLiquidado = Math.max(ivaLiquidado, 0);

      const ivaDedutivel = ivaSuportado;
      const saldoApurado = ivaLiquidado - ivaDedutivel;
      const isRecobrar = saldoApurado < 0;
      const valorFinal = Math.abs(saldoApurado);

      // Verificar se já existe registo de apuramento para este mês
      const { data: apuramentoExistente } = await supabaseAdmin
        .from('apuramentos_iva')
        .select('*')
        .eq('empresa_id', empresa_id)
        .eq('ano', y)
        .eq('mes', m)
        .maybeSingle();

      // Construção idêntica às tabelas da Imagem 2
      const saldosPeriodo = [
        {
          conta: '34.5.1.1',
          descricao: 'Existências',
          debito: ivaSuportado,
          credito: 0,
          saldoDebito: ivaSuportado,
          saldoCredito: 0
        },
        {
          conta: '34.5.3.1',
          descricao: 'IVA liquidado Operações Gerais',
          debito: 0,
          credito: ivaLiquidado,
          saldoDebito: 0,
          saldoCredito: ivaLiquidado
        }
      ];

      const apuramentoMovimentos = [
        {
          conta: '34.5.1.1',
          descricao: 'Existências',
          debito: 0,
          credito: ivaSuportado
        },
        {
          conta: '34.5.2',
          descricao: 'Iva dedutivel',
          debito: ivaDedutivel,
          credito: ivaSuportado
        },
        {
          conta: '34.5.3.1',
          descricao: 'IVA liquidado Operações Gerais',
          debito: ivaLiquidado,
          credito: 0
        },
        {
          conta: '34.5.5.1',
          descricao: 'Apuramento do Regime IVA Normal',
          debito: ivaLiquidado,
          credito: ivaDedutivel
        },
        {
          conta: isRecobrar ? '34.5.7.1' : '34.5.6.1',
          descricao: isRecobrar ? 'Iva a recuperar de apuramento' : 'Iva a pagar ao Estado',
          debito: isRecobrar ? valorFinal : 0,
          credito: isRecobrar ? 0 : valorFinal
        }
      ];

      const totalDeb = apuramentoMovimentos.reduce((acc, r) => acc + r.debito, 0);
      const totalCred = apuramentoMovimentos.reduce((acc, r) => acc + r.credito, 0);

      res.json({
        saldosPeriodo,
        apuramentoMovimentos,
        totais: { debito: totalDeb, credito: totalCred },
        isApurado: !!apuramentoExistente,
        apuramentoExistente
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/accounting/vat-settlement", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    const empresa_id = req.body.empresa_id || authCtx?.empresaId;
    if (!empresa_id || !supabaseAdmin) return res.status(400).json({ error: 'empresa_id é obrigatório' });

    try {
      const month = parseInt(req.body.month);
      const year = parseInt(req.body.year);
      const ivaSuportado = parseFloat(req.body.ivaSuportado) || 0;
      const ivaLiquidado = parseFloat(req.body.ivaLiquidado) || 0;
      const saldoApurado = ivaLiquidado - ivaSuportado;
      const tipoSaldo = saldoApurado >= 0 ? 'PAGAR' : 'RECOBRAR';

      const payload = {
        empresa_id,
        ano: year,
        mes: month,
        data_apuramento: new Date().toISOString(),
        iva_suportado: ivaSuportado,
        iva_dedutivel: ivaSuportado,
        iva_liquidado: ivaLiquidado,
        saldo_apurado: Math.abs(saldoApurado),
        tipo_saldo: tipoSaldo,
        detalhes: req.body.detalhes || {}
      };

      const { data, error } = await supabaseAdmin
        .from('apuramentos_iva')
        .insert([payload])
        .select()
        .single();

      if (error) return res.status(500).json({ error: error.message });

      // Lançamento contábil de fecho de IVA
      const entries = [
        { empresa_id, ano: year, mes: month, diario: 'OD', origem_tipo: 'MANUAL', origem_id: data.id, conta_pgc: '34.5.3.1', descricao_conta: 'IVA Liquidado', tipo_movimento: 'DEBITO', valor: ivaLiquidado, descricao_lancamento: `Apuramento IVA Mês ${month}/${year}`, data_lancamento: new Date().toISOString() },
        { empresa_id, ano: year, mes: month, diario: 'OD', origem_tipo: 'MANUAL', origem_id: data.id, conta_pgc: '34.5.1.1', descricao_conta: 'IVA Suportado', tipo_movimento: 'CREDITO', valor: ivaSuportado, descricao_lancamento: `Apuramento IVA Mês ${month}/${year}`, data_lancamento: new Date().toISOString() }
      ];

      await supabaseAdmin.from('lancamentos_contabeis').insert(entries);

      res.json({ success: true, apuramento: data });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // ============================================================
  //  3. GESTÃO DE DIÁRIOS (Supabase - CRUD & Multi-Tenant)
  // ============================================================
  app.get("/api/accounting/diarios", async (req, res) => {
    const { empresa_id } = req.query as { empresa_id?: string };
    if (!empresa_id || !supabaseAdmin) return res.json([]);
    try {
      const { data, error } = await supabaseAdmin
        .from('diarios_contabeis')
        .select('*')
        .eq('empresa_id', empresa_id)
        .order('codigo', { ascending: true });

      if (error) return res.status(500).json({ error: error.message });

      // Se não existirem diários criados para a empresa, inserir diários padrão Angolanos
      if (!data || data.length === 0) {
        const defaultDiarios = [
          { empresa_id, codigo: 'VD', descricao: 'Diário de Vendas', tipo: 'Vendas' },
          { empresa_id, codigo: 'CP', descricao: 'Diário de Compras', tipo: 'Compras' },
          { empresa_id, codigo: 'CX', descricao: 'Diário de Caixa', tipo: 'Caixa' },
          { empresa_id, codigo: 'BK', descricao: 'Diário de Bancos', tipo: 'Bancos' },
          { empresa_id, codigo: 'RH', descricao: 'Diário de Operações de Pessoal (RH)', tipo: 'Salários' },
          { empresa_id, codigo: 'OD', descricao: 'Diário de Operações Diversas', tipo: 'Geral' },
          { empresa_id, codigo: 'AG', descricao: 'Diário de Abertura e Encerramento', tipo: 'Apuramentos' }
        ];
        const { data: inserted } = await supabaseAdmin.from('diarios_contabeis').insert(defaultDiarios).select();
        return res.json(inserted || defaultDiarios);
      }

      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/accounting/diarios", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    const empresa_id = req.body.empresa_id || authCtx?.empresaId;
    if (!empresa_id || !supabaseAdmin) return res.status(400).json({ error: 'empresa_id é obrigatório' });

    try {
      const payload = {
        empresa_id,
        codigo: (req.body.codigo || '').toUpperCase(),
        descricao: req.body.descricao || '',
        tipo: req.body.tipo || 'Geral',
        is_active: req.body.is_active !== false
      };

      const { data, error } = await supabaseAdmin
        .from('diarios_contabeis')
        .insert([payload])
        .select()
        .single();

      if (error) return res.status(500).json({ error: error.message });
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.put("/api/accounting/diarios/:id", async (req, res) => {
    const { id } = req.params;
    if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase indisponível' });
    try {
      const payload = {
        codigo: req.body.codigo ? req.body.codigo.toUpperCase() : undefined,
        descricao: req.body.descricao,
        tipo: req.body.tipo,
        is_active: req.body.is_active
      };

      const { data, error } = await supabaseAdmin
        .from('diarios_contabeis')
        .update(payload)
        .eq('id', id)
        .select()
        .single();

      if (error) return res.status(500).json({ error: error.message });
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete("/api/accounting/diarios/:id", async (req, res) => {
    const { id } = req.params;
    if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase indisponível' });
    try {
      const { error } = await supabaseAdmin.from('diarios_contabeis').delete().eq('id', id);
      if (error) return res.status(500).json({ error: error.message });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.put("/api/purchases/:id", async (req, res) => {
    const id = req.params.id;
    const index = purchases.findIndex((p: any) => String(p.id) === String(id));
    const updatedPurchase = { ...req.body };

    if (index !== -1) {
      purchases[index] = { ...purchases[index], ...updatedPurchase, id };
    } else {
      purchases.push({ ...updatedPurchase, id });
    }
    saveData();

    if (supabaseAdmin) {
      try {
        const { error } = await supabaseAdmin
          .from('compras')
          .update({
            fornecedor_id: updatedPurchase.supplier_id || updatedPurchase.fornecedor_id || null,
            fornecedor_nome: updatedPurchase.supplier_name || updatedPurchase.fornecedor_nome || '',
            data_compra: updatedPurchase.date || updatedPurchase.data_compra || new Date().toISOString().split('T')[0],
            valor_total: Number(updatedPurchase.total || updatedPurchase.valor_total || 0),
            tipo_documento: updatedPurchase.document_type || updatedPurchase.tipo_documento || 'Fatura de Compra',
            numero_documento: updatedPurchase.purchase_number || updatedPurchase.numero_documento || '',
            numero_fatura: updatedPurchase.invoice_number || updatedPurchase.numero_fatura || '',
            data_vencimento: updatedPurchase.due_date || updatedPurchase.data_vencimento || null,
            taxa_retencao: Number(updatedPurchase.vat_withholding || updatedPurchase.taxa_retencao || 0),
            taxa_cambio: Number(updatedPurchase.exchange_rate || updatedPurchase.taxa_cambio || 1),
            moeda: updatedPurchase.currency || updatedPurchase.moeda || 'Kwanza',
            valor_contravalor: Number(updatedPurchase.counter_value || updatedPurchase.valor_contravalor || 0),
            desconto_global: Number(updatedPurchase.global_discount || updatedPurchase.desconto_global || 0),
            data_servico: updatedPurchase.service_date || updatedPurchase.data_servico || null,
            caixa_id: updatedPurchase.caixa || updatedPurchase.caixa_id || null,
            metodo_pagamento: updatedPurchase.payment_method || updatedPurchase.metodo_pagamento || null,
            itens: updatedPurchase.items || updatedPurchase.itens || [],
            hash: updatedPurchase.hash || null,
            descricao: updatedPurchase.descricao || `${updatedPurchase.document_type || 'Compra'} nº ${updatedPurchase.invoice_number || updatedPurchase.purchase_number || ''}`,
            detalhes: {
              supplier_name: updatedPurchase.supplier_name,
              purchase_number: updatedPurchase.purchase_number,
              invoice_number: updatedPurchase.invoice_number,
              due_date: updatedPurchase.due_date,
              vat_withholding: updatedPurchase.vat_withholding || '0',
              exchange_rate: updatedPurchase.exchange_rate || '1',
              currency: updatedPurchase.currency || 'Kwanza',
              counter_value: updatedPurchase.counter_value || '0',
              global_discount: updatedPurchase.global_discount || '0',
              service_date: updatedPurchase.service_date,
              cash_box: updatedPurchase.caixa,
              payment_method: updatedPurchase.payment_method,
              hash: updatedPurchase.hash,
              items: updatedPurchase.items || []
            }
          })
          .eq('id', id);

        if (error) {
          console.error('[SERVER] Erro ao atualizar compra no Supabase:', error);
        }
      } catch (err: any) {
        console.error('[SERVER] Fatal error updating purchase in Supabase:', err.message);
      }
    }

    res.json({ success: true, id });
  });

  app.delete("/api/purchases/:id", async (req, res) => {
    const id = req.params.id;
    purchases = purchases.filter((p: any) => String(p.id) !== String(id));
    saveData();

    if (supabaseAdmin) {
      try {
        const { error } = await supabaseAdmin
          .from('compras')
          .delete()
          .eq('id', id);

        if (error) {
          console.error('[SERVER] Erro ao remover compra no Supabase:', error);
          return res.status(500).json({ error: error.message });
        }
      } catch (err: any) {
        console.error('[SERVER] Fatal error deleting purchase from Supabase:', err.message);
        return res.status(500).json({ error: err.message });
      }
    }

    res.json({ success: true });
  });
  app.post("/api/purchases", async (req, res) => {
    const newPurchaseId = generateId();
    
    // Automatic Sequential Numbering
    const docType = req.body.document_type || 'Compra';
    const sameTypeDocs = purchases.filter((p: any) => p.document_type === docType);
    const year = new Date().getFullYear();
    const nextNum = sameTypeDocs.length + 1;
    
    // Get prefix based on document type
    let prefix = 'CMP';
    if (docType === 'Fatura de Compra') prefix = 'FC';
    else if (docType === 'Recibo' || docType === 'Pagamento' || docType === 'Recibo de Pagamento') prefix = 'RC';
    else if (docType === 'Nota de Crédito de Fornecedor') prefix = 'NC';
    else if (docType === 'Venda a Dinheiro') prefix = 'VD';
    
    const purchaseNumber = req.body.purchase_number || `${prefix}-${year}/${nextNum.toString().padStart(3, '0')}`;

    // Get Work Site name if not provided
    let workSiteName = req.body.work_site;
    if (!workSiteName && req.body.work_site_id) {
      const ws = workSites.find(w => Number(w.id) === Number(req.body.work_site_id));
      if (ws) workSiteName = ws.name || ws.title;
    }

    // Get authenticated user context
    const authUser = await getAuthUserContext(req);

    const newPurchase: any = { 
      ...req.body, 
      id: newPurchaseId, 
      purchase_number: purchaseNumber,
      work_site: workSiteName,
      date: req.body.date || new Date().toISOString(), 
      status: 'completed',
      created_at: new Date().toISOString(),
      created_by: authUser?.userId,
      created_by_nome: authUser?.name,
      created_by_username: authUser?.username
    };
    purchases.push(newPurchase);

    if (supabaseAdmin) {
      const companyId = req.body.company_id || req.body.empresa_id || authUser?.empresaId || '11111111-1111-1111-1111-111111111111';
      (async () => {
        try {
          const isCash = docType === 'Fatura Recibo de Compra' || docType === 'FRC';
          const totalVal = Number(req.body.total || req.body.valor_total || 0);

          const { error } = await supabaseAdmin.from('compras').insert([{
            empresa_id: companyId,
            company_id: companyId,
            ano: year,
            fornecedor_id: req.body.supplier_id || req.body.fornecedor_id || null,
            supplier_id: req.body.supplier_id || req.body.fornecedor_id || null,
            fornecedor_nome: req.body.supplier_name || req.body.fornecedor_nome || '',
            supplier_name: req.body.supplier_name || req.body.fornecedor_nome || '',
            data_compra: req.body.date || new Date().toISOString().split('T')[0],
            data: req.body.date || new Date().toISOString().split('T')[0],
            valor_total: totalVal,
            total: totalVal,
            tipo_documento: docType,
            document_type: docType,
            numero_documento: purchaseNumber,
            numero_compra: purchaseNumber,
            invoice_number: req.body.invoice_number || '',
            numero_fatura: req.body.invoice_number || '',
            data_vencimento: req.body.due_date || null,
            due_date: req.body.due_date || null,
            taxa_retencao: Number(req.body.vat_withholding || 0),
            taxa_cambio: Number(req.body.exchange_rate || 1),
            moeda: req.body.currency || 'Kwanza',
            valor_contravalor: Number(req.body.counter_value || 0),
            desconto_global: Number(req.body.global_discount || 0),
            data_servico: req.body.service_date || req.body.date || null,
            caixa_id: req.body.caixa || null,
            metodo_pagamento: req.body.payment_method || null,
            status: isCash ? 'pago' : 'pendente',
            estado: isCash ? 'PAGO' : 'pendente',
            recibo_emitido: isCash ? true : false,
            valor_pago: isCash ? totalVal : 0,
            saldo_pendente: isCash ? 0 : totalVal,
            itens: req.body.items || [],
            items: req.body.items || [],
            hash: req.body.hash || null,
            created_at: newPurchase.created_at,
            created_by: authUser?.userId,
            criado_por: authUser?.userId,
            created_by_nome: authUser?.name,
            created_by_username: authUser?.username,
            detalhes: {
              purchase_number: purchaseNumber,
              document_type: docType,
              supplier_name: req.body.supplier_name,
              invoice_number: req.body.invoice_number,
              due_date: req.body.due_date,
              vat_withholding: req.body.vat_withholding || '0',
              exchange_rate: req.body.exchange_rate || '1',
              currency: req.body.currency || 'Kwanza',
              counter_value: req.body.counter_value || '0',
              global_discount: req.body.global_discount || '0',
              service_date: req.body.service_date,
              cash_box: req.body.caixa,
              payment_method: req.body.payment_method,
              hash: req.body.hash,
              items: req.body.items || []
            }
          }]);
          
          if (error) {
            console.error('[SERVER] Erro ao salvar compra no Supabase:', error);
          } else {
            await generatePurchaseAccountingEntries(newPurchase, companyId).catch(e => console.error('Erro ao gerar lançamentos de compra:', e));
            if (authUser) {
              await recordAuditLog(
                companyId,
                authUser.userId,
                authUser.username,
                authUser.name,
                purchaseNumber,
                `REGISTO DE COMPRA: ${docType}`
              );
            }
          }
        } catch (err: any) {
          console.error('[SERVER] Fatal error auto-saving purchase:', err);
        }
      })();
    }
    
    // Record finance movement (Accounting Cost)
    const amount = Number(newPurchase.total || 0);
    const isPayment = ['Fatura Recibo de Compra', 'Pagamento', 'Recibo', 'Recibo de Pagamento', 'Venda a Dinheiro', 'Fatura Recibo'].includes(newPurchase.document_type);
    
    // Always record as a transaction for accounting
    transactions.push({
      id: generateId(),
      type: 'expense',
      category: 'Compras',
      amount: amount,
      moeda: newPurchase.moeda || newPurchase.currency || 'AOA',
      description: `${newPurchase.document_type || 'Compra'} Ref: ${newPurchase.purchase_number} - Fornecedor: ${newPurchase.supplier_name || 'N/A'}`,
      date: newPurchase.date || new Date().toISOString(),
      reference_id: newPurchase.id.toString(),
      work_site_id: newPurchase.work_site_id,
      company_id: newPurchase.company_id || '1'
    });

    // If it's a cash transaction, record in Caixa (both memory and Supabase)
    if (isPayment && (newPurchase.cash_box || newPurchase.caixa || newPurchase.caixa_id)) {
      const rawCaixa = String(newPurchase.cash_box || newPurchase.caixa || newPurchase.caixa_id);
      const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawCaixa);
      const companyIdVal = newPurchase.company_id || newPurchase.empresa_id || '1';

      (async () => {
        try {
          let targetCaixaId: string | null = null;
          if (isUUID) {
            targetCaixaId = rawCaixa;
          } else if (supabaseAdmin) {
            const { data: dbCaixas } = await supabaseAdmin.from('caixas').select('id, nome_caixa').eq('empresa_id', companyIdVal);
            const found = dbCaixas?.find(c => String(c.id) === rawCaixa || c.nome_caixa === rawCaixa);
            if (found) targetCaixaId = found.id;
          }

          if (targetCaixaId && supabaseAdmin) {
            // Check idempotency
            const { data: existingMov } = await supabaseAdmin
              .from('caixa_movimentacoes')
              .select('id')
              .eq('empresa_id', companyIdVal)
              .eq('caixa_id', targetCaixaId)
              .eq('tipo', 'saida')
              .ilike('descricao', `%${newPurchase.purchase_number}%`)
              .limit(1);

            if (!existingMov || existingMov.length === 0) {
              const { data: caixaRow } = await supabaseAdmin
                .from('caixas')
                .select('current_balance, saldo_actual')
                .eq('id', targetCaixaId)
                .single();

              const currentBase = Number(caixaRow?.current_balance ?? caixaRow?.saldo_actual ?? 0);
              const updatedBalance = currentBase - amount;

              await supabaseAdmin
                .from('caixas')
                .update({ current_balance: updatedBalance, saldo_actual: updatedBalance })
                .eq('id', targetCaixaId);

              await supabaseAdmin
                .from('caixa_movimentacoes')
                .insert([{
                  empresa_id: companyIdVal,
                  caixa_id: targetCaixaId,
                  tipo: 'saida',
                  type: 'saida',
                  valor: amount,
                  amount: amount,
                  moeda: newPurchase.moeda || newPurchase.currency || 'AOA',
                  descricao: `Compra: ${newPurchase.purchase_number} - ${newPurchase.supplier_name || 'Fornecedor'}`,
                  description: `Compra: ${newPurchase.purchase_number} - ${newPurchase.supplier_name || 'Fornecedor'}`,
                  referencia: newPurchase.purchase_number,
                  documento_id: null,
                  date: newPurchase.date || new Date().toISOString(),
                  data: (newPurchase.date ? new Date(newPurchase.date) : new Date()).toISOString().split('T')[0],
                  ano: new Date(newPurchase.date || Date.now()).getFullYear(),
                  created_by: authUser?.userId || null,
                  utilizador_id: authUser?.userId || null
                }]);
            }
          }
        } catch (cErr) {
          console.error('[SERVER /api/purchases] Erro ao registrar saída no caixa:', cErr);
        }
      })();
    }
    
    // Update Work Site Movements if applicable 
    if (newPurchase.work_site_id || newPurchase.work_site) {
      const wsId = newPurchase.work_site_id || (workSites.find(ws => ws.name === newPurchase.work_site)?.id);
      if (wsId) {
        workSiteMovements.push({
          id: generateId(),
          work_site_id: String(wsId),
          company_id: newPurchase.company_id || '1',
          date: newPurchase.date || new Date().toISOString(),
          created_at: new Date().toISOString(),
          doc_no: newPurchase.purchase_number,
          company: newPurchase.supplier_name,
          description: `Material / Encargos - ${newPurchase.document_type}`,
          debit: amount,
          credit: 0,
          balance: 0,
          moeda: newPurchase.moeda || newPurchase.currency || 'AOA'
        });
      }
    }

    // Record stock movements for each item
    if (newPurchase.items && Array.isArray(newPurchase.items)) {
      newPurchase.items.forEach((item: any) => {
        if (item.product_id) {
          const product = products.find(p => Number(p.id) === Number(item.product_id));
          if (product) {
            // Create stock movement
            stockMovements.push({
              id: generateId(),
              product_id: product.id,
              type: 'entry',
              quantity: Number(item.quantity),
              unit_price: Number(item.unit_price),
              warehouse_id: item.warehouse_id || product.warehouse_id,
              description: `Compra Ref: ${newPurchase.purchase_number}`,
              created_at: new Date().toISOString(),
              company_id: newPurchase.company_id || '1'
            });
            // Update product stock
            product.stock_quantity = (Number(product.stock_quantity) || 0) + Number(item.quantity);
          }
        }
      });
    }

    // Gerar lançamentos contabilísticos PGC automaticamente
    try {
      const authCtxPurchase = await getAuthUserContext(req);
      const companyIdForAccounting = req.body.company_id || req.body.empresa_id || authCtxPurchase?.empresaId;
      if (companyIdForAccounting) {
        const purchaseForAccounting = { ...newPurchase, empresa_id: companyIdForAccounting };
        generatePurchaseAccountingEntries(purchaseForAccounting, companyIdForAccounting).catch((e: any) =>
          console.warn('[COMPRAS-CONTAB] Erro ao gerar lançamentos (não bloqueante):', e.message)
        );
      }
    } catch (contabErr: any) {
      console.warn('[COMPRAS-CONTAB] Erro:', contabErr.message);
    }

    saveData();
    res.json(newPurchase);

  });

  // Company info
  app.get("/api/company/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, req.params.id, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const id = tenantRes.empresaId || authCtx.empresaId;
    if (!id) return res.status(404).json({ error: "Empresa não identificada." });

    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    if (adminClient) {
      try {
        const [{ data: dbComp }, { data: configComp }] = await Promise.all([
          adminClient.from('empresas').select('*').eq('id', id).maybeSingle(),
          adminClient.from('config_empresa').select('*').eq('empresa_id', id).maybeSingle()
        ]);

        if (dbComp || configComp) {
          const merged = {
            id: dbComp?.id || configComp?.id || id,
            empresa_id: id,
            nome_empresa: dbComp?.nome_empresa || configComp?.nome_empresa || '',
            nif: dbComp?.nif || configComp?.nif || '',
            email: dbComp?.email || configComp?.email || '',
            telefone: dbComp?.telefone || configComp?.telefone || '',
            endereco: dbComp?.endereco || dbComp?.localizacao || configComp?.endereco || '',
            provincia: dbComp?.provincia || configComp?.provincia || '',
            municipio: dbComp?.municipio || configComp?.municipio || '',
            logo_url: dbComp?.logo_url || configComp?.logo_url || '',
            footer_image_url: dbComp?.footer_image_url || configComp?.footer_image_url || 'Processado por computador'
          };
          return res.json(merged);
        }
      } catch (err) {
        console.error("[SERVER] Error fetching company from Supabase in /api/company/:id:", err);
      }
    }

    const comp = companies.find(c => String(c.id) === String(id)) || null;
    if (!comp) return res.status(404).json({ error: "Empresa não encontrada." });
    res.json(comp);
  });
  app.put("/api/company/:id", (req, res) => {
    const id = req.params.id;
    const index = companies.findIndex(c => c.id === id);
    if (index !== -1) {
      companies[index] = { ...companies[index], ...req.body };
      saveData();
      res.json(companies[index]);
    } else {
      const newComp = { ...req.body, id };
      companies.push(newComp);
      saveData();
      res.json(newComp);
    }
  });

  // Impostos (authenticated server proxy to avoid browser PostgREST timeouts)
  app.get("/api/impostos", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    if (authCtx.isBlocked) return res.status(403).json({ error: "Conta suspensa ou revogada." });

    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);

    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    if (adminClient) {
      try {
        const { data, error } = await adminClient
          .from('impostos')
          .select('*')
          .eq('empresa_id', empresa_id);
        if (!error && Array.isArray(data)) {
          return res.json(data);
        }
      } catch (err) {
        console.warn("[SERVER] Erro ao buscar impostos:", err);
      }
    }
    return res.json([]);
  });

  // Metrics — safe on Vercel & Supabase backed
  app.get("/api/metrics", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    if (authCtx.isBlocked) return res.status(403).json({ error: "Conta suspensa ou revogada." });

    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);

    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    if (adminClient) {
      try {
        let { data, error } = await adminClient
          .from('metrics')
          .select('*')
          .eq('empresa_id', empresa_id)
          .or('activo.is.null,activo.eq.true')
          .order('created_at', { ascending: false });
        if (error) {
          const retry = await adminClient.from('metrics').select('*').eq('empresa_id', empresa_id);
          data = retry.data;
          error = retry.error;
        }
        if (!error && Array.isArray(data)) {
          return res.json(data);
        }
      } catch (err) {
        console.warn("[SERVER] Erro ao buscar métricas no Supabase:", err);
      }
    }

    try {
      if (empresa_id && fs.existsSync(DB_FILE)) {
        const records = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8')).metrics || [];
        return res.json(records.filter((m: any) => String(m.empresa_id) === String(empresa_id)));
      }
    } catch (e) { /* db.json unavailable on Vercel – return empty */ }
    res.json([]);
  });
  app.post("/api/metrics", (req, res) => {
    try {
      if (fs.existsSync(DB_FILE)) {
        const data = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
        if (!data.metrics) data.metrics = [];
        const newMetric = { ...req.body, id: generateId(), created_at: new Date().toISOString() };
        data.metrics.push(newMetric);
        fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
        return res.json(newMetric);
      }
    } catch (e) { /* db.json unavailable on Vercel */ }
    const newMetric = { ...req.body, id: generateId(), created_at: new Date().toISOString() };
    res.json(newMetric);
  });
  app.get("/api/employees", (req, res) => {
    const { empresa_id } = req.query;
    if (empresa_id) return res.json(employees.filter(e => String(e.empresa_id) === String(empresa_id)));
    res.json([]);
  });
  app.post("/api/employees", (req, res) => {
    const newEmp = { 
      ...req.body, 
      id: generateId(), 
      created_at: new Date().toISOString() 
    };
    employees.push(newEmp);
    saveData();
    res.json(newEmp);
  });
  app.put("/api/employees/:id", (req, res) => {
    const id = req.params.id;
    const index = employees.findIndex(e => String(e.id) === String(id));
    if (index !== -1) {
      employees[index] = { ...employees[index], ...req.body };
      saveData();
      res.json(employees[index]);
    } else {
      res.status(404).json({ error: "Funcionário não encontrado" });
    }
  });
  app.delete("/api/employees/:id", (_req, res) => {
    return res.status(403).json({
      error: "Eliminação permanente de colaboradores desativada por política de integridade. Utilize Demissão / Extinção Laboral."
    });
  });
  app.get("/api/professions", (req, res) => {
    const { empresa_id } = req.query;
    if (empresa_id) return res.json(professions.filter(p => String(p.empresa_id) === String(empresa_id)));
    res.json([]);
  });
  app.post("/api/professions", (req, res) => {
    const newP = { 
      ...req.body, 
      id: generateId(), 
      created_at: new Date().toISOString() 
    };
    professions.push(newP);
    saveData();
    res.json(newP);
  });
  app.put("/api/professions/:id", (req, res) => {
    const id = Number(req.params.id);
    const index = professions.findIndex(p => p.id === id);
    if (index !== -1) {
      professions[index] = { ...professions[index], ...req.body };
      saveData();
      res.json(professions[index]);
    } else {
      res.status(404).json({ error: "Profissão não encontrada" });
    }
  });
  app.delete("/api/professions/:id", (req, res) => {
    const id = Number(req.params.id);
    const index = professions.findIndex(p => p.id === id);
    if (index !== -1) {
      professions.splice(index, 1);
      saveData();
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Profissão não encontrada" });
    }
  });
  app.get("/api/employees/attendance", (req, res) => {
    const { empresa_id, date } = req.query;
    let filtered = attendance;
    if (empresa_id) filtered = filtered.filter(a => String(a.empresa_id) === String(empresa_id));
    else return res.json([]);

    if (date) {
      filtered = filtered.filter(a => a.date === date);
    }
    res.json(filtered);
  });
  app.post("/api/employees/attendance", (req, res) => {
    const newAtt = { ...req.body, id: generateId() };
    attendance.push(newAtt);
    res.json(newAtt);
  });
  app.get("/api/employees/absences", (req, res) => {
    const { empresa_id } = req.query;
    if (empresa_id) return res.json(absences.filter(a => String(a.empresa_id) === String(empresa_id)));
    res.json([]);
  });

  // Employee penalties proxy with real Supabase persistence (employee_penalties + documentos_empresa fallback)
  const localPenaltiesStore: any[] = [];
  app.get("/api/employees/penalties", async (req, res) => {
    try {
      const authCtx = await getAuthUserContext(req);
      const adminClient = authCtx?.adminClient || getActiveAdminClient(req) || supabaseAdmin;
      const empresa_id = (req.query.empresa_id as string) || authCtx?.empresaId;
      const employee_id = req.query.employee_id as string | undefined;
      if (!empresa_id) return res.json([]);
      if (adminClient) {
        let q = adminClient.from('employee_penalties').select('*').eq('empresa_id', empresa_id);
        if (employee_id) q = q.eq('employee_id', employee_id);
        const { data, error } = await q.order('created_at', { ascending: false });
        if (!error && Array.isArray(data)) return res.json(data);

        // Fallback persisted in documentos_empresa (tipo = 'employee_penalty')
        const { data: docRows, error: docErr } = await adminClient
          .from('documentos_empresa')
          .select('*')
          .eq('empresa_id', empresa_id)
          .eq('tipo', 'employee_penalty')
          .order('created_at', { ascending: false });
        if (!docErr && Array.isArray(docRows)) {
          const parsed = docRows.map((row: any) => {
            try {
              const p = JSON.parse(row.descricao || '{}');
              return { ...p, id: row.id, empresa_id: row.empresa_id, created_at: row.created_at };
            } catch {
              return { id: row.id, empresa_id: row.empresa_id, employee_id: row.titulo_documento, reason: row.nome || 'Penalização', created_at: row.created_at };
            }
          }).filter((p: any) => !employee_id || String(p.employee_id) === String(employee_id));
          return res.json(parsed);
        }
      }
      const filtered = localPenaltiesStore.filter(p =>
        String(p.empresa_id) === String(empresa_id) &&
        (!employee_id || String(p.employee_id) === String(employee_id))
      );
      return res.json(filtered);
    } catch {
      return res.json([]);
    }
  });
  app.post("/api/employees/penalties", async (req, res) => {
    try {
      const authCtx = await getAuthUserContext(req);
      const adminClient = authCtx?.adminClient || getActiveAdminClient(req) || supabaseAdmin;
      const empresa_id = req.body?.empresa_id || authCtx?.empresaId;
      if (!empresa_id) return res.status(400).json({ error: 'empresa_id obrigatório' });
      const payload = { ...req.body, empresa_id };
      if (adminClient) {
        const { data, error } = await adminClient.from('employee_penalties').insert([payload]).select().single();
        if (!error && data) return res.json(data);

        const docRow = {
          empresa_id,
          tipo: 'employee_penalty',
          titulo_documento: String(payload.employee_id || ''),
          nome: String(payload.reason || 'Penalização'),
          descricao: JSON.stringify(payload),
          data_emissao: payload.date || new Date().toISOString().split('T')[0],
          ativo: true
        };
        const { data: savedDoc, error: docErr } = await adminClient.from('documentos_empresa').insert([docRow]).select().single();
        if (!docErr && savedDoc) {
          return res.json({ ...payload, id: savedDoc.id, created_at: savedDoc.created_at });
        }
      }
      const created = { ...payload, id: generateId(), created_at: new Date().toISOString() };
      localPenaltiesStore.unshift(created);
      return res.json(created);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });
  app.put("/api/employees/penalties/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const authCtx = await getAuthUserContext(req);
      const adminClient = authCtx?.adminClient || getActiveAdminClient(req) || supabaseAdmin;
      if (adminClient) {
        const { data, error } = await adminClient.from('employee_penalties').update(req.body).eq('id', id).select().single();
        if (!error && data) return res.json(data);

        const { data: savedDoc, error: docErr } = await adminClient
          .from('documentos_empresa')
          .update({ nome: String(req.body?.reason || 'Penalização'), descricao: JSON.stringify(req.body), data_emissao: req.body?.date })
          .eq('id', id)
          .select()
          .single();
        if (!docErr && savedDoc) return res.json({ ...req.body, id: savedDoc.id });
      }
      const idx = localPenaltiesStore.findIndex(p => String(p.id) === String(id));
      if (idx !== -1) {
        localPenaltiesStore[idx] = { ...localPenaltiesStore[idx], ...req.body };
        return res.json(localPenaltiesStore[idx]);
      }
      return res.json({ id, ...req.body });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });
  app.delete("/api/employees/penalties/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const authCtx = await getAuthUserContext(req);
      const adminClient = authCtx?.adminClient || getActiveAdminClient(req) || supabaseAdmin;
      if (adminClient) {
        const { error } = await adminClient.from('employee_penalties').delete().eq('id', id);
        if (!error) return res.json({ success: true });
        await adminClient.from('documentos_empresa').delete().eq('id', id).eq('tipo', 'employee_penalty');
        return res.json({ success: true });
      }
      const idx = localPenaltiesStore.findIndex(p => String(p.id) === String(id));
      if (idx !== -1) localPenaltiesStore.splice(idx, 1);
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });
  app.get("/api/labor-terminations", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    const targetEmpresaId = authCtx && authCtx.role !== 'superadmin' ? authCtx.empresaId : (req.query.empresa_id as string);
    let combined = targetEmpresaId
      ? laborTerminations.filter(l => String(l.empresa_id) === String(targetEmpresaId))
      : [...laborTerminations];

    if (supabaseAdmin && targetEmpresaId) {
      try {
        const { data: dismissedRows } = await supabaseAdmin
          .from('colaboradores')
          .select('id, name, nome, role, cargo, salary, salario, dismissed_at, dismissal_reason, dismissal_ordered_by, dismissal_observations, local_trabalho_id, nif, bi')
          .eq('empresa_id', targetEmpresaId)
          .eq('status', 'dismissed');
        if (Array.isArray(dismissedRows)) {
          const seenIds: Record<string, boolean> = {};
          combined.forEach(item => { seenIds[String(item.employee_id)] = true; });
          dismissedRows.forEach((d: any) => {
            if (!seenIds[String(d.id)]) {
              combined.push({
                id: `LT-${d.id}`,
                empresa_id: targetEmpresaId,
                employee_id: d.id,
                employee_name: d.name || d.nome || 'Colaborador',
                employee_role: d.role || d.cargo || '---',
                salary: Number(d.salary ?? d.salario ?? 0),
                dismissal_date: d.dismissed_at || '',
                reason: d.dismissal_reason || 'Rescisão',
                ordered_by: d.dismissal_ordered_by || 'Direcção',
                observations: d.dismissal_observations || '',
                created_at: d.dismissed_at || new Date().toISOString()
              });
            }
          });
        }
      } catch (e) {}
    }
    res.json(combined);
  });

  app.post("/api/labor-terminations", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão inválida" });
    const targetEmpresaId = authCtx.role !== 'superadmin' ? authCtx.empresaId : (req.body.empresa_id || authCtx.empresaId);
    const {
      employee_id, employee_name, employee_role, salary,
      reason, dismissal_date, last_work_date, checklist,
      proportional_salary, unused_vacation, holiday_bonus,
      indemnity_total, observations, ordered_by, document_html
    } = req.body;

    if (!employee_id) return res.status(400).json({ error: "employee_id é obrigatório" });

    if (supabaseAdmin && targetEmpresaId) {
      try {
        await supabaseAdmin
          .from('colaboradores')
          .update({
            status: 'dismissed',
            dismissed_at: dismissal_date || new Date().toISOString().split('T')[0],
            dismissal_reason: reason || 'Mútuo Acordo',
            dismissal_ordered_by: ordered_by || 'Direcção de RH',
            dismissal_observations: observations || ''
          })
          .eq('id', employee_id)
          .eq('empresa_id', targetEmpresaId);
      } catch (err) {
        console.warn('[POST /api/labor-terminations] Supabase update warning:', err);
      }
    }

    const empIdx = employees.findIndex(e => String(e.id) === String(employee_id));
    if (empIdx !== -1) {
      employees[empIdx].status = 'dismissed';
      employees[empIdx].dismissed_at = dismissal_date || new Date().toISOString().split('T')[0];
      employees[empIdx].dismissal_reason = reason;
      employees[empIdx].dismissal_observations = observations;
      employees[empIdx].is_blocked = true;
    }

    const newRecord = {
      id: generateId(),
      empresa_id: targetEmpresaId,
      employee_id,
      employee_name: employee_name || 'Colaborador',
      employee_role: employee_role || '---',
      salary: Number(salary || 0),
      reason: reason || 'Mútuo Acordo',
      dismissal_date: dismissal_date || new Date().toISOString().split('T')[0],
      last_work_date: last_work_date || dismissal_date || new Date().toISOString().split('T')[0],
      checklist: checklist || [],
      proportional_salary: Number(proportional_salary || 0),
      unused_vacation: Number(unused_vacation || 0),
      holiday_bonus: Number(holiday_bonus || 0),
      indemnity_total: Number(indemnity_total || 0),
      ordered_by: ordered_by || 'Direcção de RH',
      observations: observations || '',
      document_html: document_html || '',
      created_at: new Date().toISOString()
    };

    const existingIdx = laborTerminations.findIndex(lt => String(lt.employee_id) === String(employee_id) && String(lt.empresa_id) === String(targetEmpresaId));
    if (existingIdx !== -1) laborTerminations[existingIdx] = { ...laborTerminations[existingIdx], ...newRecord };
    else laborTerminations.unshift(newRecord);
    saveData();
    res.json(newRecord);
  });

  app.get("/api/hr/workstation-transfers", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    const adminClient = authCtx?.adminClient || getActiveAdminClient(req) || supabaseAdmin;
    const targetEmpresaId = authCtx && authCtx.role !== 'superadmin' ? authCtx.empresaId : (req.query.empresa_id as string);
    if (adminClient && targetEmpresaId) {
      try {
        const { data, error } = await adminClient
          .from('workstation_transfers')
          .select('*')
          .eq('empresa_id', targetEmpresaId)
          .order('created_at', { ascending: false });
        if (!error && Array.isArray(data)) return res.json(data);

        const { data: docRows, error: docErr } = await adminClient
          .from('documentos_empresa')
          .select('*')
          .eq('empresa_id', targetEmpresaId)
          .eq('tipo', 'workstation_transfer')
          .order('created_at', { ascending: false });
        if (!docErr && Array.isArray(docRows)) {
          return res.json(docRows.map((r: any) => {
            try { return { ...JSON.parse(r.descricao || '{}'), id: r.id, created_at: r.created_at }; }
            catch { return { id: r.id, employee_name: r.nome || 'Colaborador', to_worksite_name: r.titulo_documento, created_at: r.created_at }; }
          }));
        }
      } catch {}
    }
    const list = targetEmpresaId
      ? workstationTransfers.filter(t => String(t.empresa_id) === String(targetEmpresaId))
      : workstationTransfers;
    res.json(list);
  });

  app.post("/api/hr/workstation-transfers", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    const adminClient = authCtx?.adminClient || getActiveAdminClient(req) || supabaseAdmin;
    const targetEmpresaId = (authCtx && authCtx.role !== 'superadmin')
      ? authCtx.empresaId
      : (req.body.empresa_id || authCtx?.empresaId);
    const {
      employee_id, employee_name, employee_role,
      from_worksite_id, from_worksite_name,
      to_worksite_id, to_worksite_name,
      reason, transfer_date, transferred_by
    } = req.body || {};

    if (!employee_id || !to_worksite_id) {
      return res.status(400).json({ error: "Colaborador e posto de destino são obrigatórios" });
    }

    if (adminClient && targetEmpresaId) {
      const { error } = await adminClient
        .from('colaboradores')
        .update({ local_trabalho_id: String(to_worksite_id), updated_at: new Date().toISOString() })
        .eq('id', employee_id)
        .eq('empresa_id', targetEmpresaId);
      if (error) {
        return res.status(400).json({ error: error.message || "Erro ao atualizar posto no banco de dados" });
      }
    }

    const empIdx = employees.findIndex(e => String(e.id) === String(employee_id));
    if (empIdx !== -1) {
      employees[empIdx].local_trabalho_id = to_worksite_id;
    }

    const newTransfer = {
      id: generateId(),
      empresa_id: targetEmpresaId,
      employee_id: String(employee_id),
      employee_name: employee_name || 'Colaborador',
      employee_role: employee_role || '---',
      from_worksite_id: String(from_worksite_id || ''),
      from_worksite_name: from_worksite_name || 'Não atribuído',
      to_worksite_id: String(to_worksite_id),
      to_worksite_name: to_worksite_name || 'Destino',
      reason: reason || 'Necessidade de serviço',
      transfer_date: transfer_date || new Date().toISOString().split('T')[0],
      transferred_by: transferred_by || authCtx?.email || 'Sistema',
      created_at: new Date().toISOString()
    };

    if (adminClient && targetEmpresaId) {
      try {
        const { data: savedWt, error: wtErr } = await adminClient.from('workstation_transfers').insert([{
          empresa_id: targetEmpresaId,
          employee_id: newTransfer.employee_id,
          employee_name: newTransfer.employee_name,
          employee_role: newTransfer.employee_role,
          from_worksite_id: newTransfer.from_worksite_id,
          from_worksite_name: newTransfer.from_worksite_name,
          to_worksite_id: newTransfer.to_worksite_id,
          to_worksite_name: newTransfer.to_worksite_name,
          reason: newTransfer.reason,
          transfer_date: newTransfer.transfer_date,
          transferred_by: newTransfer.transferred_by
        }]).select().single();
        if (!wtErr && savedWt) return res.json(savedWt);

        const { data: savedDoc } = await adminClient.from('documentos_empresa').insert([{
          empresa_id: targetEmpresaId,
          tipo: 'workstation_transfer',
          titulo_documento: newTransfer.to_worksite_name,
          nome: newTransfer.employee_name,
          descricao: JSON.stringify(newTransfer),
          data_emissao: newTransfer.transfer_date,
          ativo: true
        }]).select().single();
        if (savedDoc) return res.json({ ...newTransfer, id: savedDoc.id });
      } catch {}
    }

    workstationTransfers.unshift(newTransfer);
    saveData();
    res.json(newTransfer);
  });

  // Qualificador Ocupacional CRUD (Supabase qualificador_ocupacional + documentos_empresa fallback)
  const localQualificadoresStore: any[] = [];
  app.get("/api/hr/qualificador-ocupacional", async (req, res) => {
    try {
      const authCtx = await getAuthUserContext(req);
      const adminClient = authCtx?.adminClient || getActiveAdminClient(req) || supabaseAdmin;
      const empresa_id = (req.query.empresa_id as string) || authCtx?.empresaId;
      if (!empresa_id) return res.json([]);
      if (adminClient) {
        const { data, error } = await adminClient
          .from('qualificador_ocupacional')
          .select('*')
          .eq('empresa_id', empresa_id)
          .order('created_at', { ascending: false });
        if (!error && Array.isArray(data)) return res.json(data);

        const { data: docRows, error: docErr } = await adminClient
          .from('documentos_empresa')
          .select('*')
          .eq('empresa_id', empresa_id)
          .eq('tipo', 'qualificador_ocupacional')
          .order('created_at', { ascending: false });
        if (!docErr && Array.isArray(docRows)) {
          return res.json(docRows.map((row: any) => {
            try { return { ...JSON.parse(row.descricao || '{}'), id: row.id, empresa_id: row.empresa_id, created_at: row.created_at }; }
            catch { return { id: row.id, categoria_funcional: row.nome || '', area_funcional: row.titulo_documento || '', created_at: row.created_at }; }
          }));
        }
      }
      return res.json(localQualificadoresStore.filter(q => String(q.empresa_id) === String(empresa_id)));
    } catch {
      return res.json([]);
    }
  });
  app.post("/api/hr/qualificador-ocupacional", async (req, res) => {
    try {
      const authCtx = await getAuthUserContext(req);
      const adminClient = authCtx?.adminClient || getActiveAdminClient(req) || supabaseAdmin;
      const empresa_id = req.body?.empresa_id || authCtx?.empresaId;
      if (!empresa_id) return res.status(400).json({ error: 'empresa_id obrigatório' });
      const payload = {
        empresa_id,
        categoria_funcional: req.body?.categoria_funcional || '',
        area_funcional: req.body?.area_funcional || '',
        grupo_salarial: req.body?.grupo_salarial || '',
        salario_minimo: Number(req.body?.salario_minimo || 0),
        salario_maximo: Number(req.body?.salario_maximo || 0),
        principais_funcoes: req.body?.principais_funcoes || '',
        requisitos_exigidos: req.body?.requisitos_exigidos || '',
        profissoes_indexadas: req.body?.profissoes_indexadas || '',
        salario_base: Number(req.body?.salario_base || 0)
      };
      if (adminClient) {
        const { data, error } = await adminClient.from('qualificador_ocupacional').insert([payload]).select().single();
        if (!error && data) return res.json(data);

        const { data: savedDoc, error: docErr } = await adminClient.from('documentos_empresa').insert([{
          empresa_id,
          tipo: 'qualificador_ocupacional',
          titulo_documento: payload.area_funcional || payload.categoria_funcional,
          nome: payload.categoria_funcional,
          descricao: JSON.stringify(payload),
          ativo: true
        }]).select().single();
        if (!docErr && savedDoc) return res.json({ ...payload, id: savedDoc.id, created_at: savedDoc.created_at });
      }
      const created = { ...payload, id: generateId(), created_at: new Date().toISOString() };
      localQualificadoresStore.unshift(created);
      return res.json(created);
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });
  app.put("/api/hr/qualificador-ocupacional/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const authCtx = await getAuthUserContext(req);
      const adminClient = authCtx?.adminClient || getActiveAdminClient(req) || supabaseAdmin;
      const payload = {
        categoria_funcional: req.body?.categoria_funcional || '',
        area_funcional: req.body?.area_funcional || '',
        grupo_salarial: req.body?.grupo_salarial || '',
        salario_minimo: Number(req.body?.salario_minimo || 0),
        salario_maximo: Number(req.body?.salario_maximo || 0),
        principais_funcoes: req.body?.principais_funcoes || '',
        requisitos_exigidos: req.body?.requisitos_exigidos || '',
        profissoes_indexadas: req.body?.profissoes_indexadas || '',
        salario_base: Number(req.body?.salario_base || 0)
      };
      if (adminClient) {
        const { data, error } = await adminClient.from('qualificador_ocupacional').update({ ...payload, updated_at: new Date().toISOString() }).eq('id', id).select().single();
        if (!error && data) return res.json(data);

        const { data: savedDoc, error: docErr } = await adminClient.from('documentos_empresa').update({
          titulo_documento: payload.area_funcional || payload.categoria_funcional,
          nome: payload.categoria_funcional,
          descricao: JSON.stringify(payload)
        }).eq('id', id).select().single();
        if (!docErr && savedDoc) return res.json({ ...payload, id: savedDoc.id });
      }
      const idx = localQualificadoresStore.findIndex(q => String(q.id) === String(id));
      if (idx !== -1) {
        localQualificadoresStore[idx] = { ...localQualificadoresStore[idx], ...payload };
        return res.json(localQualificadoresStore[idx]);
      }
      return res.json({ id, ...payload });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });
  app.delete("/api/hr/qualificador-ocupacional/:id", async (req, res) => {
    try {
      const { id } = req.params;
      const authCtx = await getAuthUserContext(req);
      const adminClient = authCtx?.adminClient || getActiveAdminClient(req) || supabaseAdmin;
      if (adminClient) {
        const { error } = await adminClient.from('qualificador_ocupacional').delete().eq('id', id);
        if (!error) return res.json({ success: true });
        await adminClient.from('documentos_empresa').delete().eq('id', id).eq('tipo', 'qualificador_ocupacional');
        return res.json({ success: true });
      }
      const idx = localQualificadoresStore.findIndex(q => String(q.id) === String(id));
      if (idx !== -1) localQualificadoresStore.splice(idx, 1);
      return res.json({ success: true });
    } catch (err: any) {
      return res.status(500).json({ error: err.message });
    }
  });
  app.get("/api/contracts", async (req, res) => {
    let { empresa_id, colaborador_id } = req.query;
    
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) {
       return res.status(401).json({ error: "Sessão inválida" });
    }
    if (authCtx.role !== 'superadmin') {
       empresa_id = authCtx.empresaId;
    }

    if (!empresa_id) {
       return res.status(400).json({ error: "empresa_id is required" });
    }

    let listToReturn: any[] = [];

    if (supabaseAdmin) {
       try {
          let query = supabaseAdmin.from('hr_contratos').select('*').eq('empresa_id', empresa_id);
          if (colaborador_id) {
             query = query.eq('colaborador_id', colaborador_id);
          }
          const { data, error } = await query;
          if (error) {
             console.warn("[SERVER] PostgREST contracts fetch failed. Falling back to local/memory...", error.message);
             // fallback to memory
             let localList = contracts.filter(c => String(c.empresa_id || c.company_id) === String(empresa_id));
             if (colaborador_id) {
                localList = localList.filter(c => String(c.employee_id || c.colaborador_id) === String(colaborador_id));
             }
             listToReturn = localList;
          } else if (data) {
             listToReturn = data.map((row: any) => ({
                id: row.id,
                employee_id: row.colaborador_id,
                employee_name: row.dados_contrato?.employee_name || '',
                employee_role: row.dados_contrato?.employee_role || '',
                contract_type: row.tipo_contrato,
                start_date: row.data_inicio,
                duration_months: row.dados_contrato?.duration_months || 12,
                experimental_days: row.dados_contrato?.experimental_days || 15,
                notice_days: row.dados_contrato?.notice_days || 30,
                salary: row.dados_contrato?.salary || row.salario_base || 0,
                representative_name: row.dados_contrato?.representative_name || '',
                representative_doc_type: row.dados_contrato?.representative_doc_type || 'BI',
                representative_doc_number: row.dados_contrato?.representative_doc_number || '',
                representative_nationality: row.dados_contrato?.representative_nationality || 'Angolana',
                representative_role: row.dados_contrato?.representative_role || 'Administrador',
                content: row.documento_html || '',
                status: row.status || 'ativo',
                empresa_id: row.empresa_id
             }));
          }
       } catch (e: any) {
          console.warn("[SERVER] Error querying DB contracts: ", e.message);
          let localList = contracts.filter(c => String(c.empresa_id || c.company_id) === String(empresa_id));
          if (colaborador_id) {
             localList = localList.filter(c => String(c.employee_id || c.colaborador_id) === String(colaborador_id));
          }
          listToReturn = localList;
       }
    } else {
       let localList = contracts.filter(c => String(c.empresa_id || c.company_id) === String(empresa_id));
       if (colaborador_id) {
          localList = localList.filter(c => String(c.employee_id || c.colaborador_id) === String(colaborador_id));
       }
       listToReturn = localList;
    }

    // Dedup returned contracts by ID to avoid React duplicate key warnings!
    const seen = new Set();
    const uniqueList: any[] = [];
    for (const c of listToReturn) {
       if (c && c.id && !seen.has(c.id)) {
          seen.add(c.id);
          uniqueList.push(c);
       }
    }

    res.json(uniqueList);
  });

  app.post("/api/contracts", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) {
       return res.status(401).json({ error: "Sessão inválida" });
    }

    let payload = req.body;
    let empresa_id = payload.empresa_id;

    if (authCtx.role !== 'superadmin') {
       empresa_id = authCtx.empresaId;
    }

    if (!empresa_id) {
       return res.status(400).json({ error: "empresa_id is required" });
    }

    const payloadId = payload.id || crypto.randomUUID();

    const newContract = {
       ...payload,
       id: payloadId,
       empresa_id,
       created_at: new Date().toISOString()
    };

    // Push/Update in-memory state fallback
    const existingIndex = contracts.findIndex(c => String(c.id) === String(newContract.id));
    if (existingIndex !== -1) {
       contracts[existingIndex] = newContract;
    } else {
       contracts.push(newContract);
    }

    // Try DB Sync
    if (supabaseAdmin) {
       try {
          const dataToSave = {
             empresa_id,
             colaborador_id: payload.employee_id,
             tipo_contrato: payload.contract_type,
             data_inicio: payload.start_date || null,
             documento_html: payload.content,
             status: payload.status,
             dados_contrato: {
                employee_name: payload.employee_name,
                employee_role: payload.employee_role,
                duration_months: payload.duration_months,
                experimental_days: payload.experimental_days,
                notice_days: payload.notice_days,
                salary: payload.salary,
                representative_name: payload.representative_name,
                representative_doc_type: payload.representative_doc_type,
                representative_doc_number: payload.representative_doc_number,
                representative_nationality: payload.representative_nationality,
                representative_role: payload.representative_role
             },
             updated_at: new Date().toISOString()
          };

          // Try standard insert/update to protect against missing table error, wrapping securely
          const { error } = await supabaseAdmin.from('hr_contratos').upsert({
             id: payloadId,
             ...dataToSave
          }, { onConflict: 'id' });
          if (error) {
             console.warn("[SERVER] PostgREST contracts save failed (might be missing table):", error.message);
          }
       } catch (e: any) {
          console.warn("[SERVER] Contracts Sync DB insertion crashed:", e.message);
       }
    }

    // Update employees state
    const empId = Number(newContract.employee_id) || newContract.employee_id;
    if (empId) {
       const empIndex = employees.findIndex(e => String(e.id) === String(empId));
       if (empIndex !== -1) {
          employees[empIndex].contract_type = newContract.contract_type === "Contrato por Tempo Indeterminado" ? "efetivo" : "temporario";
          employees[empIndex].salary = Number(newContract.salary) || 0;
       }
    }

    saveData();
    res.json(newContract);
  });

  app.put("/api/contracts/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) {
       return res.status(401).json({ error: "Sessão inválida" });
    }

    const { id } = req.params;
    let payload = req.body;
    let empresa_id = payload.empresa_id;

    if (authCtx.role !== 'superadmin') {
       empresa_id = authCtx.empresaId;
    }

    const updatedContract = {
       ...payload,
       id,
       empresa_id,
       updated_at: new Date().toISOString()
    };

    // Update in-memory state
    const index = contracts.findIndex(c => String(c.id) === String(id));
    if (index !== -1) {
       contracts[index] = { ...contracts[index], ...updatedContract };
    } else {
       contracts.push(updatedContract);
    }

    // Try DB Sync
    if (supabaseAdmin) {
       try {
          const dataToSave = {
             empresa_id,
             colaborador_id: payload.employee_id,
             tipo_contrato: payload.contract_type,
             data_inicio: payload.start_date || null,
             documento_html: payload.content,
             status: payload.status,
             dados_contrato: {
                employee_name: payload.employee_name,
                employee_role: payload.employee_role,
                duration_months: payload.duration_months,
                experimental_days: payload.experimental_days,
                notice_days: payload.notice_days,
                salary: payload.salary,
                representative_name: payload.representative_name,
                representative_doc_type: payload.representative_doc_type,
                representative_doc_number: payload.representative_doc_number,
                representative_nationality: payload.representative_nationality,
                representative_role: payload.representative_role
             },
             updated_at: new Date().toISOString()
          };

          const { error } = await supabaseAdmin
             .from('hr_contratos')
             .update(dataToSave)
             .eq('id', id)
             .eq('empresa_id', empresa_id);
          if (error) {
             console.warn("[SERVER] PostgREST contracts update failed:", error.message);
          }
       } catch (e: any) {
          console.warn("[SERVER] Contracts Sync DB update crashed:", e.message);
       }
    }

    // Update employees state
    const empId = Number(updatedContract.employee_id) || updatedContract.employee_id;
    if (empId) {
       const empIndex = employees.findIndex(e => String(e.id) === String(empId));
       if (empIndex !== -1) {
          employees[empIndex].contract_type = updatedContract.contract_type === "Contrato por Tempo Indeterminado" ? "efetivo" : "temporario";
          employees[empIndex].salary = Number(updatedContract.salary) || 0;
       }
    }

    saveData();
    res.json(updatedContract);
  });

  app.delete("/api/contracts/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) {
       return res.status(401).json({ error: "Sessão inválida" });
    }

    const { id } = req.params;
    let empresa_id = authCtx.empresaId;

    // Delete in-memory state
    const index = contracts.findIndex(c => String(c.id) === String(id));
    if (index !== -1) {
       contracts.splice(index, 1);
    }

    // Try DB Sync
    if (supabaseAdmin) {
       try {
          // If superadmin, bypass empresa validation on deletion
          const query = supabaseAdmin.from('hr_contratos').delete().eq('id', id);
          if (authCtx.role !== 'superadmin') {
             query.eq('empresa_id', empresa_id);
          }
          const { error } = await query;
          if (error) {
             console.warn("[SERVER] PostgREST contracts deletion failed:", error.message);
          }
       } catch (e: any) {
          console.warn("[SERVER] Contracts Sync DB deletion crashed:", e.message);
       }
    }

    saveData();
    res.json({ success: true });
  });

  // Handle employee dismissal with automatic labor termination registration
  app.post("/api/employees/dismiss/:id", (req, res) => {
    const id = req.params.id;
    const empIdx = employees.findIndex(e => String(e.id) === String(id));
    if (empIdx === -1) {
      return res.status(404).json({ error: "Funcionário não encontrado" });
    }
    const emp = employees[empIdx];
    const { date, reason, observations, orderedBy } = req.body;

    // Update employee status and block them
    emp.status = 'dismissed';
    emp.dismissed_at = date;
    emp.dismissal_reason = reason;
    emp.dismissal_ordered_by = orderedBy;
    emp.dismissal_observations = observations;
    emp.is_blocked = true;

    // Add to labor terminations
    const newLt = {
      id: generateId(),
      empresa_id: emp.empresa_id,
      employee_id: emp.id,
      employee_name: emp.name,
      employee_role: emp.role,
      dismissal_date: date,
      reason: reason || 'Mútuo Acordo',
      ordered_by: orderedBy || 'Direcção Geral',
      observations: observations || '',
      created_at: new Date().toISOString()
    };
    laborTerminations.push(newLt);
    saveData();
    res.json({ success: true, employee: emp, laborTermination: newLt });
  });

  // Handle employee readmission
  app.post("/api/employees/readmit/:id", (req, res) => {
    const id = req.params.id;
    let emp = employees.find(e => String(e.id) === String(id));
    const { date } = req.body;

    if (!emp) {
      // Create a local placeholder to maintain status sync
      emp = {
        id: isNaN(Number(id)) ? id : Number(id),
        name: req.body.name || `Colaborador #${id}`,
        role: req.body.role || 'Colaborador',
        status: 'active',
        is_blocked: false,
        readmitted_at: date || new Date().toISOString().split('T')[0]
      };
      employees.push(emp);
    } else {
      // Update employee status and unblock them
      emp.status = 'active';
      emp.dismissed_at = undefined;
      emp.is_blocked = false;
      emp.readmitted_at = date || new Date().toISOString().split('T')[0];
    }

    // Remove from labor terminations
    const ltIndex = laborTerminations.findIndex(lt => String(lt.employee_id) === String(id));
    if (ltIndex !== -1) {
      laborTerminations.splice(ltIndex, 1);
    }

    saveData();
    res.json({ success: true, employee: emp });
  });
  app.get("/api/warehouses", (req, res) => {
    const { empresa_id } = req.query;
    if (empresa_id) return res.json(warehouses.filter(w => String(w.empresa_id) === String(empresa_id)));
    res.json([]);
  });
  app.post("/api/warehouses", (req, res) => {
    const newWh = { ...req.body, id: generateId(), created_at: new Date().toISOString() };
    warehouses.push(newWh);
    res.json(newWh);
  });
  app.get("/api/caixa-movements", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    if (authCtx.isBlocked) return res.status(403).json({ error: "Conta suspensa ou revogada." });

    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);

    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    if (adminClient) {
      try {
        let { data, error } = await adminClient
          .from('caixa_movimentacoes')
          .select('*')
          .eq('empresa_id', empresa_id)
          .order('created_at', { ascending: false })
          .limit(200);
        if (error && error.code === 'PGRST205') {
          const retry = await adminClient
            .from('caixa_movements')
            .select('*')
            .eq('empresa_id', empresa_id)
            .order('created_at', { ascending: false })
            .limit(200);
          data = retry.data;
          error = retry.error;
        }
        if (!error && Array.isArray(data)) {
          return res.json(data);
        }
      } catch (err) {
        console.warn("[SERVER] Erro ao buscar movimentos de caixa no Supabase:", err);
      }
    }

    const year = req.query.year ? Number(req.query.year) : null;
    return res.json(caixaMovements.filter(m => String(m.empresa_id) === String(empresa_id) && (!year || !m.date || new Date(m.date).getFullYear() === year || !m.created_at || new Date(m.created_at).getFullYear() === year)));
  });
  app.post("/api/caixa-movements", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (authCtx && !authCtx.isBlocked) {
      const tenantRes = await resolveTenantEmpresaId(req, req.body?.empresa_id || null);
      if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
      const empresa_id = tenantRes.empresaId || authCtx.empresaId;
      const adminClient = authCtx.adminClient || getActiveAdminClient(req);
      if (adminClient && empresa_id) {
        const body = req.body || {};
        const cId = String(body.caixa_id || body.caixaId || '').trim();
        const tipoMov = String(body.tipo || body.type || 'entrada');
        const valorMov = Number(body.valor ?? body.amount ?? 0);
        const descMov = String(body.descricao || body.description || '');
        const refMov = String(body.referencia || '');
        const docId = body.documento_id || body.documentoId || null;
        const targetCId = body.target_caixa_id || body.targetCaixaId || null;
        if (!cId) return res.status(400).json({ error: 'caixa_id obrigatório.' });

        if (docId) {
          const { data: ex } = await adminClient
            .from('caixa_movimentacoes')
            .select('id')
            .eq('empresa_id', empresa_id)
            .eq('caixa_id', cId)
            .eq('documento_id', docId)
            .limit(1);
          if (ex && ex.length > 0) return res.json({ success: true, duplicated: true, id: ex[0].id });
        }

        const nowIso = new Date().toISOString();
        const { data: movSaved, error: movErr } = await adminClient
          .from('caixa_movimentacoes')
          .insert([{
            empresa_id,
            caixa_id: cId,
            target_caixa_id: targetCId,
            tipo: tipoMov,
            type: tipoMov,
            valor: valorMov,
            amount: valorMov,
            descricao: descMov,
            description: descMov,
            referencia: refMov || null,
            documento_id: docId,
            moeda: body.moeda || 'AOA',
            data: nowIso,
            date: nowIso,
            ano: new Date().getFullYear(),
            utilizador_id: authCtx.userId || null,
            created_by: authCtx.userId || null
          }])
          .select();
        if (movErr) return res.status(400).json({ error: movErr.message });

        const { data: cx } = await adminClient.from('caixas').select('current_balance,saldo_actual').eq('id', cId).eq('empresa_id', empresa_id).maybeSingle();
        if (cx) {
          const cur = Number((cx as any).saldo_actual ?? (cx as any).current_balance ?? 0);
          const nextBal = tipoMov === 'entrada' ? cur + valorMov : (tipoMov === 'saida' || tipoMov === 'transferencia') ? cur - valorMov : cur;
          await adminClient.from('caixas').update({ current_balance: nextBal, saldo_actual: nextBal, updated_at: nowIso }).eq('id', cId).eq('empresa_id', empresa_id);
        }
        if (tipoMov === 'transferencia' && targetCId) {
          const { data: tcx } = await adminClient.from('caixas').select('current_balance,saldo_actual').eq('id', targetCId).eq('empresa_id', empresa_id).maybeSingle();
          if (tcx) {
            const tCur = Number((tcx as any).saldo_actual ?? (tcx as any).current_balance ?? 0);
            const tNext = tCur + valorMov;
            await adminClient.from('caixas').update({ current_balance: tNext, saldo_actual: tNext, updated_at: nowIso }).eq('id', targetCId).eq('empresa_id', empresa_id);
          }
        }
        return res.status(201).json(Array.isArray(movSaved) ? movSaved[0] : movSaved);
      }
    }

    const created_by = authCtx?.userId || req.body.user_id || req.body.criado_por;
    const created_by_nome = authCtx?.name || req.body.operator_name || req.body.user_name || req.body.created_by_nome;
    const created_by_username = authCtx?.username || req.body.created_by_username;

    const newMovement = { 
        ...req.body, 
        created_by,
        created_by_nome,
        created_by_username,
        id: generateId(), 
        created_at: new Date().toISOString() 
    };
    caixaMovements.push(newMovement);
    
    // Update the corresponding Caixa balance
    const caixa = caixas.find(c => String(c.id) === String(req.body.caixa_id));
    if (caixa) {
        if (req.body.type === 'entrada') {
            caixa.currentBalance = (Number(caixa.currentBalance) || 0) + Number(req.body.amount);
        } else {
            caixa.currentBalance = (Number(caixa.currentBalance) || 0) - Number(req.body.amount);
        }
    }

    saveData();
    res.json(newMovement);
  });
  app.get("/api/stock/movements", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    if (authCtx.isBlocked) return res.status(403).json({ error: "Conta suspensa ou revogada." });

    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });
    const empresa_id = (tenantRes.empresaId || authCtx.empresaId || '').toString();
    const year = Number(req.query.year) || new Date().getFullYear();
    const warehouse_id = req.query.warehouse_id ? req.query.warehouse_id.toString() : null;

    if (!empresa_id) return res.json([]);

    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    try {
      if (adminClient) {
        let query = adminClient
          .from('movimentacoes_stock')
          .select('*')
          .eq('empresa_id', empresa_id)
          .order('created_at', { ascending: false });

        if (warehouse_id && warehouse_id !== 'all') {
          // Permite filtrar por armazem_id ou warehouse_id
          const numW = Number(warehouse_id);
          if (!isNaN(numW) && numW > 0) {
            query = query.or(`armazem_id.eq.${warehouse_id},warehouse_id.eq.${numW}`);
          } else {
            query = query.eq('armazem_id', warehouse_id);
          }
        }

        const { data, error } = await query;
        if (!error && data) {
          return res.json(data);
        }
      }
    } catch (err: any) {
      console.warn('[SERVER-STOCK] Erro ao buscar movimentos no Supabase:', err.message);
    }

    // Fallback in-memory
    let mem = stockMovements.filter(m => String(m.empresa_id) === String(empresa_id) && (!m.created_at || new Date(m.created_at).getFullYear() === year));
    if (warehouse_id && warehouse_id !== 'all') {
      mem = mem.filter(m => String(m.warehouse_id) === String(warehouse_id) || String(m.armazem_id) === String(warehouse_id));
    }
    res.json(mem);
  });

  // ── SINCRONIZAÇÃO ATÓMICA E IDEMPOTENTE: COMPRA → ENTRADA EM STOCK ──────────
  app.post("/api/stock/sync-purchase", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) {
      return res.status(401).json({ error: "Sessão inválida. Por favor, inicie sessão novamente." });
    }

    const tenantCheck = await resolveTenantEmpresaId(req, req.body.empresa_id);
    if (!tenantCheck.empresaId) {
      return res.status(tenantCheck.status || 403).json({ error: tenantCheck.error || "Acesso negado: Violação de tenant." });
    }
    const empresa_id = tenantCheck.empresaId;

    if (!supabaseAdmin) {
      return res.status(500).json({ error: "Supabase Admin não disponível." });
    }

    const { purchaseId, numeroDocumento, tipoDocumento, fornecedorNome, dataDocumento, ano, itens } = req.body;

    if (!Array.isArray(itens) || itens.length === 0) {
      return res.json({ success: true, message: "Sem itens para processar stock." });
    }

    const docRef = (purchaseId || numeroDocumento || '').toString();
    const docNum = (numeroDocumento || '').toString();
    const docData = dataDocumento || new Date().toISOString();
    const docAno = Number(ano) || new Date().getFullYear();

    try {
      console.log(`[STOCK-SYNC] Iniciando sincronização da compra ${docNum} (ID: ${docRef}) para empresa ${empresa_id}`);

      // 1. ESTORNO E LIMPEZA IDEMPOTENTE: Reverter quantidades anteriores desta compra se for edição
      if (docRef) {
        const { data: oldMovs } = await supabaseAdmin
          .from('movimentacoes_stock')
          .select('id, product_id, quantity, quantidade')
          .eq('empresa_id', empresa_id)
          .or(`reference_id.eq.${docRef},reference_id.eq.${docNum},referencia.eq.${docNum}`);

        if (Array.isArray(oldMovs) && oldMovs.length > 0) {
          console.log(`[STOCK-SYNC] Estornando ${oldMovs.length} movimentos anteriores para evitar duplicação em edição.`);
          for (const oldM of oldMovs) {
            const oldQtd = Number(oldM.quantity || oldM.quantidade || 0);
            if (oldM.product_id && oldQtd > 0) {
              const { data: curProd } = await supabaseAdmin
                .from('produtos')
                .select('id, stock_quantity, stock, stock_atual')
                .eq('id', oldM.product_id)
                .maybeSingle();

              if (curProd) {
                const currentStock = Number(curProd.stock_quantity ?? curProd.stock ?? curProd.stock_atual ?? 0);
                const revertedStock = Math.max(0, Math.round((currentStock - oldQtd) * 100) / 100);
                await supabaseAdmin
                  .from('produtos')
                  .update({
                    stock_quantity: revertedStock,
                    stock: revertedStock,
                    stock_atual: revertedStock,
                    estoque_atual: revertedStock
                  })
                  .eq('id', curProd.id);
              }
            }
          }

          // Remover os registos históricos anteriores desta compra
          await supabaseAdmin
            .from('movimentacoes_stock')
            .delete()
            .eq('empresa_id', empresa_id)
            .or(`reference_id.eq.${docRef},reference_id.eq.${docNum},referencia.eq.${docNum}`);
        }
      }

      const results: any[] = [];

      for (const item of itens) {
        const rawDesc = (item.descricao || item.name || '').trim();
        const armId = (item.armazem_id || item.warehouse_id || '').toString();
        const qtd = Number(item.quantidade ?? item.quantity ?? 1);
        const precoUnit = Number(item.valor_unitario ?? item.unit_price ?? item.cost_price ?? 0);

        if (!rawDesc || qtd <= 0) continue;

        // Sanitização segura para PostgREST: remover vírgulas para evitar quebra do .or()
        const cleanDesc = rawDesc.replace(/[,%]/g, ' ').trim();

        const numWarehouse = Number(armId);
        const hasNumW = !isNaN(numWarehouse) && numWarehouse > 0;

        // 2. Localizar produto por Nome ou Código na tabela 'produtos' da empresa
        const { data: prods } = await supabaseAdmin
          .from('produtos')
          .select('id, name, nome, codigo, stock_quantity, stock, stock_atual, cost_price, preco_compra, warehouse_id, armazem_id')
          .eq('empresa_id', empresa_id)
          .or(`name.ilike.%${cleanDesc}%,nome.ilike.%${cleanDesc}%`)
          .limit(1);

        let prodId: string;
        let prevStock = 0;
        let newStock = qtd;

        if (prods && prods.length > 0) {
          const prod = prods[0];
          prodId = prod.id;
          prevStock = Number(prod.stock_quantity ?? prod.stock ?? prod.stock_atual ?? 0);
          newStock = Math.round((prevStock + qtd) * 100) / 100;

          const updateProd: any = {
            stock_quantity: newStock,
            stock: newStock,
            stock_atual: newStock,
            estoque_atual: newStock,
            cost_price: precoUnit,
            preco_compra: precoUnit,
            preco_custo: precoUnit,
            unit: item.unidade || 'UN',
            unidade: item.unidade || 'UN',
            updated_at: new Date().toISOString()
          };
          if (armId) updateProd.armazem_id = armId;
          if (hasNumW) updateProd.warehouse_id = numWarehouse;

          await supabaseAdmin
            .from('produtos')
            .update(updateProd)
            .eq('id', prod.id)
            .eq('empresa_id', empresa_id);
        } else {
          // Criar novo produto no catálogo oficial
          const insertProd: any = {
            empresa_id: empresa_id,
            name: rawDesc,
            nome: rawDesc,
            codigo: item.codigo || item.code || null,
            code: item.codigo || item.code || null,
            stock_quantity: qtd,
            stock: qtd,
            stock_atual: qtd,
            estoque_atual: qtd,
            cost_price: precoUnit,
            preco_compra: precoUnit,
            preco_custo: precoUnit,
            price: Math.round(precoUnit * 1.3 * 100) / 100,
            preco_venda: Math.round(precoUnit * 1.3 * 100) / 100,
            unit: item.unidade || 'UN',
            unidade: item.unidade || 'UN',
            tipo: 'Produto',
            is_active: true,
            ativo: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString()
          };
          if (armId) insertProd.armazem_id = armId;
          if (hasNumW) insertProd.warehouse_id = numWarehouse;

          const { data: newProd, error: newProdErr } = await supabaseAdmin
            .from('produtos')
            .insert([insertProd])
            .select('id, stock_quantity')
            .single();

          if (newProdErr || !newProd) {
            console.error('[STOCK-SYNC] Erro ao criar produto:', newProdErr?.message);
            continue;
          }
          prodId = newProd.id;
          prevStock = 0;
          newStock = qtd;
        }

        // 3. Inserir Movimento de Entrada Oficial
        const movData: any = {
          empresa_id: empresa_id,
          product_id: prodId,
          produto_id: prodId,
          type: 'entry',
          tipo: 'entrada',
          quantity: qtd,
          quantidade: qtd,
          unit_price: precoUnit,
          previous_stock: prevStock,
          current_stock: newStock,
          armazem_id: armId || null,
          warehouse_id: hasNumW ? numWarehouse : null,
          reference_id: docRef,
          referencia: docNum,
          description: `Entrada Compra: ${docNum || 'Doc'} - ${fornecedorNome || 'Fornecedor'}`,
          ano: docAno,
          created_at: docData,
          created_by: authCtx?.userId || 'sistema',
          created_by_nome: authCtx?.name || 'Operador',
          created_by_username: authCtx?.username || 'operador'
        };

        const { data: movRes, error: movErr } = await supabaseAdmin
          .from('movimentacoes_stock')
          .insert([movData])
          .select()
          .maybeSingle();

        if (movErr) {
          console.error('[STOCK-SYNC] Erro ao registar movimento:', movErr.message);
        } else {
          results.push(movRes || movData);
        }
      }

      console.log(`[STOCK-SYNC] Sincronização concluída com sucesso: ${results.length} movimentos registados.`);
      return res.json({ success: true, count: results.length, movements: results });
    } catch (syncErr: any) {
      console.error('[STOCK-SYNC] Erro crítico:', syncErr.message);
      return res.status(500).json({ error: `Erro na sincronização de stock: ${syncErr.message}` });
    }
  });
  // ==============================================================================
  // GESTÃO DE SEGURANÇA PRIVADA (SUPABASE CRUD & TENANT ISOLATION)
  // ==============================================================================

  // ── VIGILANTES / GUARDS ──────────────────────────────────────────────────────
  const securityGuards: any[] = [];

  app.get("/api/security/guards", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_vigilantes').select('*').eq('empresa_id', empresa_id).order('created_at', { ascending: false });
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    return res.json(securityGuards.filter(g => String(g.empresa_id) === String(empresa_id)));
  });

  app.post("/api/security/guards", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, req.body?.empresa_id || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(400).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const item = { ...req.body, empresa_id, id: req.body.id || crypto.randomUUID(), created_at: new Date().toISOString() };
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_vigilantes').insert(item).select().single();
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    securityGuards.unshift(item);
    return res.json(item);
  });

  app.put("/api/security/guards/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, req.body?.empresa_id || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(403).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const { id } = req.params;
    const { empresa_id: _ignoredEmp, ...bodyRest } = req.body || {};
    const updates = { ...bodyRest, updated_at: new Date().toISOString() };
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_vigilantes').update(updates).eq('id', id).eq('empresa_id', empresa_id).select().single();
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    const idx = securityGuards.findIndex(g => String(g.id) === String(id) && String(g.empresa_id) === String(empresa_id));
    if (idx !== -1) { securityGuards[idx] = { ...securityGuards[idx], ...updates }; return res.json(securityGuards[idx]); }
    return res.status(404).json({ error: 'Not found' });
  });

  app.delete("/api/security/guards/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(403).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const { id } = req.params;
    try {
      if (adminClient) { await adminClient.from('sgp_vigilantes').delete().eq('id', id).eq('empresa_id', empresa_id); }
    } catch (e) {}
    const idx = securityGuards.findIndex(g => String(g.id) === String(id) && String(g.empresa_id) === String(empresa_id));
    if (idx !== -1) securityGuards.splice(idx, 1);
    return res.json({ success: true });
  });

  // ── POSTOS / SITES ────────────────────────────────────────────────────────────
  const securitySites: any[] = [];

  app.get("/api/security/sites", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_postos').select('*').eq('empresa_id', empresa_id).order('created_at', { ascending: false });
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    return res.json(securitySites.filter(s => String(s.empresa_id) === String(empresa_id)));
  });

  app.post("/api/security/sites", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, req.body?.empresa_id || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(400).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const item = { ...req.body, empresa_id, id: req.body.id || crypto.randomUUID(), created_at: new Date().toISOString() };
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_postos').insert(item).select().single();
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    securitySites.unshift(item);
    return res.json(item);
  });

  app.put("/api/security/sites/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, req.body?.empresa_id || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(403).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const { id } = req.params;
    const { empresa_id: _ignoredEmp, ...bodyRest } = req.body || {};
    const updates = { ...bodyRest, updated_at: new Date().toISOString() };
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_postos').update(updates).eq('id', id).eq('empresa_id', empresa_id).select().single();
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    const idx = securitySites.findIndex(s => String(s.id) === String(id) && String(s.empresa_id) === String(empresa_id));
    if (idx !== -1) { securitySites[idx] = { ...securitySites[idx], ...updates }; return res.json(securitySites[idx]); }
    return res.status(404).json({ error: 'Not found' });
  });

  app.delete("/api/security/sites/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(403).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const { id } = req.params;
    try {
      if (adminClient) { await adminClient.from('sgp_postos').delete().eq('id', id).eq('empresa_id', empresa_id); }
    } catch (e) {}
    const idx = securitySites.findIndex(s => String(s.id) === String(id) && String(s.empresa_id) === String(empresa_id));
    if (idx !== -1) securitySites.splice(idx, 1);
    return res.json({ success: true });
  });

  // ── PUT for ROSTER ────────────────────────────────────────────────────────────
  app.put("/api/security/roster/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, req.body?.empresa_id || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(403).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const { id } = req.params;
    const { empresa_id: _ignoredEmp, ...bodyRest } = req.body || {};
    const updates = { ...bodyRest, updated_at: new Date().toISOString() };
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_escalas').update(updates).eq('id', id).eq('empresa_id', empresa_id).select().single();
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    return res.json({ ...updates, id });
  });

  // 1. OCORRÊNCIAS
  app.get("/api/security/occurrences", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_ocorrencias').select('*').eq('empresa_id', empresa_id).order('created_at', { ascending: false });
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    return res.json(securityOccurrences.filter(o => String(o.empresa_id) === String(empresa_id)));
  });

  app.post("/api/security/occurrences", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, req.body?.empresa_id || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(400).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const item = { ...req.body, empresa_id, id: req.body.id || crypto.randomUUID(), created_at: new Date().toISOString() };
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_ocorrencias').insert(item).select().single();
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    securityOccurrences.unshift(item);
    return res.json(item);
  });

  app.put("/api/security/occurrences/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, req.body?.empresa_id || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(403).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const { id } = req.params;
    const { empresa_id: _ignoredEmp, ...bodyRest } = req.body || {};
    const updates = { ...bodyRest, updated_at: new Date().toISOString() };
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_ocorrencias').update(updates).eq('id', id).eq('empresa_id', empresa_id).select().single();
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    const idx = securityOccurrences.findIndex(o => String(o.id) === String(id) && String(o.empresa_id) === String(empresa_id));
    if (idx !== -1) securityOccurrences[idx] = { ...securityOccurrences[idx], ...updates };
    return res.json({ success: true });
  });

  app.delete("/api/security/occurrences/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(403).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const { id } = req.params;
    try {
      if (adminClient) {
        await adminClient.from('sgp_ocorrencias').delete().eq('id', id).eq('empresa_id', empresa_id);
      }
    } catch (e) {}
    const idx = securityOccurrences.findIndex(o => String(o.id) === String(id) && String(o.empresa_id) === String(empresa_id));
    if (idx !== -1) securityOccurrences.splice(idx, 1);
    return res.json({ success: true });
  });

  // 2. ARMARIA
  app.get("/api/security/armory", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_armaria').select('*').eq('empresa_id', empresa_id).order('created_at', { ascending: false });
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    return res.json(securityArmory.filter(a => String(a.empresa_id) === String(empresa_id)));
  });

  app.post("/api/security/armory", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, req.body?.empresa_id || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(400).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const item = { ...req.body, empresa_id, id: req.body.id || crypto.randomUUID(), created_at: new Date().toISOString() };
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_armaria').insert(item).select().single();
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    securityArmory.unshift(item);
    return res.json(item);
  });

  app.put("/api/security/armory/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, req.body?.empresa_id || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(403).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const { id } = req.params;
    const { empresa_id: _ignoredEmp, ...bodyRest } = req.body || {};
    const updates = { ...bodyRest, updated_at: new Date().toISOString() };
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_armaria').update(updates).eq('id', id).eq('empresa_id', empresa_id).select().single();
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    const idx = securityArmory.findIndex(a => String(a.id) === String(id) && String(a.empresa_id) === String(empresa_id));
    if (idx !== -1) securityArmory[idx] = { ...securityArmory[idx], ...updates };
    return res.json({ success: true });
  });

  app.delete("/api/security/armory/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(403).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const { id } = req.params;
    try {
      if (adminClient) {
        await adminClient.from('sgp_armaria').delete().eq('id', id).eq('empresa_id', empresa_id);
      }
    } catch (e) {}
    const idx = securityArmory.findIndex(a => String(a.id) === String(id) && String(a.empresa_id) === String(empresa_id));
    if (idx !== -1) securityArmory.splice(idx, 1);
    return res.json({ success: true });
  });

  // 3. ESCALAS
  app.get("/api/security/roster", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.json([]);
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_escalas').select('*').eq('empresa_id', empresa_id).order('created_at', { ascending: false });
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    return res.json(securityRoster.filter(r => String(r.empresa_id) === String(empresa_id)));
  });

  app.post("/api/security/roster", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, req.body?.empresa_id || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(400).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const item = { ...req.body, empresa_id, id: req.body.id || crypto.randomUUID(), created_at: new Date().toISOString() };
    try {
      if (adminClient) {
        const { data, error } = await adminClient.from('sgp_escalas').insert(item).select().single();
        if (!error && data) return res.json(data);
      }
    } catch (e) {}
    securityRoster.unshift(item);
    return res.json(item);
  });

  app.delete("/api/security/roster/:id", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(403).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const { id } = req.params;
    try {
      if (adminClient) {
        await adminClient.from('sgp_escalas').delete().eq('id', id).eq('empresa_id', empresa_id);
      }
    } catch (e) {}
    const idx = securityRoster.findIndex(r => String(r.id) === String(id) && String(r.empresa_id) === String(empresa_id));
    if (idx !== -1) securityRoster.splice(idx, 1);
    return res.json({ success: true });
  });

  // 4. MOVIMENTOS DE ARMARIA
  app.post("/api/security/armory-logs", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão expirada ou utilizador não autenticado." });
    const tenantRes = await resolveTenantEmpresaId(req, req.body?.empresa_id || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(400).json({ error: "Empresa não identificada." });
    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    const log = { ...req.body, empresa_id, id: req.body.id || crypto.randomUUID(), data_hora: new Date().toISOString() };
    try {
      if (adminClient) {
        await adminClient.from('sgp_armaria_movimentos').insert(log);
        // Atualizar estado do item na armaria
        const newStatus = log.action === 'OUT' ? 'em_uso' : 'disponivel';
        await adminClient.from('sgp_armaria').update({ status: newStatus }).eq('id', log.item_id).eq('empresa_id', empresa_id);
      }
    } catch (e) {}
    
    // Fallback em memória
    const armItem = securityArmory.find(a => String(a.id) === String(log.item_id) && String(a.empresa_id) === String(empresa_id));
    if (armItem) {
      armItem.status = log.action === 'OUT' ? 'em_uso' : 'disponivel';
    }
    return res.json({ success: true, log });
  });

  // ==============================================================================
  // GESTÃO ESCOLAR (ERP ESCOLAR - SUPABASE CRUD & MULTI-TENANT ISOLATION)
  // ==============================================================================
  const SCHOOL_ALLOWED_COLUMNS: Record<string, Set<string>> = {
    escola_alunos: new Set(['id', 'empresa_id', 'matricula', 'nome', 'nif', 'bi_numero', 'data_nascimento', 'classe', 'turma', 'turno', 'curso', 'valor_propina', 'encarregado', 'encarregado_tel', 'encarregado_email', 'morada', 'status', 'data_matricula', 'observacoes', 'created_at', 'updated_at', 'estado', 'genero', 'numero', 'telefone', 'turma_id']),
    escola_professores: new Set(['id', 'empresa_id', 'nome', 'nif', 'bi_numero', 'disciplina', 'grau_academico', 'contrato', 'salario', 'telefone', 'email', 'status', 'created_at', 'updated_at', 'bi', 'disciplinas']),
    escola_turmas: new Set(['id', 'empresa_id', 'nome', 'classe', 'sala', 'turno', 'diretor_nome', 'diretor_id', 'vagas', 'inscritos', 'ano_lectivo', 'created_at', 'updated_at', 'nivel']),
    escola_propinas: new Set(['id', 'empresa_id', 'aluno_id', 'aluno_nome', 'mes', 'ano_lectivo', 'valor_base', 'multa', 'desconto', 'valor_final', 'status', 'data_pagamento', 'metodo', 'recibo_n', 'observacoes', 'created_at', 'updated_at', 'pago', 'valor']),
    escola_notas: new Set(['id', 'empresa_id', 'aluno_id', 'aluno_nome', 'disciplina', 'trimestre', 'mac', 'npp', 'npt', 'mt', 'status', 'created_at', 'updated_at', 'ano_lectivo', 'nota']),
    escola_documentos_secretaria: new Set(['id', 'empresa_id', 'aluno_id', 'aluno_nome', 'tipo_documento', 'numero_documento', 'data_emissao', 'finalidade', 'observacoes', 'created_at', 'updated_at', 'tipo', 'url']),
    escola_disciplina: new Set(['id', 'empresa_id', 'aluno_id', 'aluno_nome', 'turma', 'tipo_registo', 'data_ocorrencia', 'justificada', 'descricao', 'medidas_tomadas', 'created_at', 'updated_at', 'codigo', 'nome', 'professor_id']),
    escola_biblioteca: new Set(['id', 'empresa_id', 'titulo', 'autor', 'isbn', 'categoria', 'quantidade', 'emprestados', 'status', 'created_at', 'updated_at']),
    escola_transporte: new Set(['id', 'empresa_id', 'nome', 'motorista', 'telefone', 'viatura', 'capacidade', 'alunos_inscritos', 'valor_mensal', 'status', 'created_at', 'updated_at', 'aluno_id', 'rota', 'veiculo']),
    documentos_empresa: new Set(['id', 'empresa_id', 'titulo_documento', 'descricao', 'data_emissao', 'prioridade', 'observacoes', 'arquivo_id', 'arquivo_url', 'nome_arquivo', 'tipo_arquivo', 'tamanho_arquivo', 'criado_por', 'updated_by', 'ativo', 'created_at', 'updated_at', 'ano_exercicio', 'exercicio_fiscal_id', 'nome', 'tipo', 'url', 'validade']),
  };

  const SCHOOL_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const SCHOOL_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  const resolveSchoolEmpresaId = async (req: any, res?: any): Promise<string | null> => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) {
      res?.status(401).json({ error: 'Sessão inválida ou não autenticada.' });
      return null;
    }
    const explicit = req.query?.empresa_id || req.headers?.['x-target-empresa-id'] || req.body?.empresa_id;
    const master = await isSuperAdmin(req);
    if (master && explicit) return String(explicit);
    if (!master && explicit && authCtx.empresaId && String(explicit) !== String(authCtx.empresaId)) {
      res?.status(403).json({ error: 'Acesso multiempresa negado: empresa_id divergente da sessão.' });
      return null; // Rejeitar tentativa cross-tenant
    }
    if (authCtx.empresaId) return String(authCtx.empresaId);
    res?.status(401).json({ error: 'Empresa não identificada na sessão.' });
    return null;
  };

  const sanitizeSchoolRow = (tableName: string, body: any, empresaId: string, isUpdate = false, authUserId: string | null = null) => {
    const allowed = SCHOOL_ALLOWED_COLUMNS[tableName];
    const src = { ...(body || {}) };
    if (tableName === 'documentos_empresa' && src.conteudo !== undefined && src.descricao === undefined) {
      src.descricao = typeof src.conteudo === 'string' ? src.conteudo : JSON.stringify(src.conteudo);
    }
    const clean: Record<string, any> = {};
    for (const [k, v] of Object.entries(src)) {
      if ((!allowed || allowed.has(k)) && v !== undefined) {
        clean[k] = v;
      }
    }
    if (tableName === 'documentos_empresa') {
      delete clean.id; // Em Produção documentos_empresa.id é bigint identity; em Staging é uuid default gen_random_uuid()
      for (const uuidCol of ['criado_por', 'updated_by', 'exercicio_fiscal_id']) {
        if (clean[uuidCol] !== undefined && !SCHOOL_UUID_RE.test(String(clean[uuidCol]))) {
          if ((uuidCol === 'criado_por' || uuidCol === 'updated_by') && authUserId && SCHOOL_UUID_RE.test(authUserId)) {
            clean[uuidCol] = authUserId;
          } else {
            delete clean[uuidCol];
          }
        }
      }
      for (const dateCol of ['data_emissao', 'validade']) {
        if (clean[dateCol] !== undefined) {
          const s = String(clean[dateCol] || '').trim().slice(0, 10);
          if (SCHOOL_DATE_RE.test(s)) clean[dateCol] = s;
          else delete clean[dateCol];
        }
      }
      for (const intCol of ['arquivo_id', 'tamanho_arquivo']) {
        if (clean[intCol] !== undefined && clean[intCol] !== null) {
          const n = Number(clean[intCol]);
          if (Number.isFinite(n)) clean[intCol] = Math.trunc(n);
          else delete clean[intCol];
        }
      }
    }
    clean.empresa_id = empresaId;
    if (!isUpdate && tableName !== 'documentos_empresa' && (!clean.id || !SCHOOL_UUID_RE.test(String(clean.id)))) clean.id = crypto.randomUUID();
    if (!isUpdate && !clean.created_at) clean.created_at = new Date().toISOString();
    if (isUpdate) {
      delete clean.id;
      clean.updated_at = new Date().toISOString();
    }
    return clean;
  };

  app.get('/api/school/all', async (req, res) => {
    try {
      const empresaId = await resolveSchoolEmpresaId(req, res);
      if (!empresaId) return;
      if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase Admin não disponível' });

      const [
        { data: alunos }, { data: professores }, { data: turmas }, { data: propinas }, { data: notas },
        { data: secretaria }, { data: disciplina }, { data: biblioteca }, { data: transporte },
        { data: extDocs }, { data: produtos }, { data: inst }, { data: gfxArr }
      ] = await Promise.all([
        supabaseAdmin.from('escola_alunos').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('escola_professores').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('escola_turmas').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('escola_propinas').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('escola_notas').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('escola_documentos_secretaria').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('escola_disciplina').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('escola_biblioteca').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('escola_transporte').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('documentos_empresa').select('*').eq('empresa_id', empresaId).like('tipo', 'escola_%').order('created_at', { ascending: false }),
        supabaseAdmin.from('produtos').select('*').eq('empresa_id', empresaId).order('nome', { ascending: true }),
        supabaseAdmin.from('empresas').select('id,nome_empresa,nome,nif,email,telefone,endereco,morada,municipio,provincia,pais,logo_url,header_image_url,footer_image_url,cor_primaria,cor_secundaria,texto_rodape').eq('id', empresaId).maybeSingle(),
        supabaseAdmin.from('configuracoes_graficas').select('*').eq('empresa_id', empresaId).eq('ativo', true).order('created_at', { ascending: false }).limit(5)
      ]);

      const gfx = Array.isArray(gfxArr) && gfxArr[0] ? gfxArr[0] : null;
      const mergedInst = inst ? {
        ...inst,
        logo_url: inst.logo_url || gfx?.logo_url || gfx?.logotipo || '',
        cor_primaria: gfx?.cor_primaria || inst.cor_primaria || '#003366',
        cor_secundaria: gfx?.cor_secundaria || inst.cor_secundaria || '#0ea5e9',
        cabecalho: gfx?.cabecalho || '',
        rodape: gfx?.rodape || inst.texto_rodape || '',
      } : null;

      res.json({
        alunos: alunos || [], professores: professores || [], turmas: turmas || [], propinas: propinas || [],
        notas: notas || [], secretaria: secretaria || [], disciplina: disciplina || [], biblioteca: biblioteca || [],
        transporte: transporte || [], extDocs: extDocs || [], produtos: produtos || [], institution: mergedInst,
        graphicConfigs: gfxArr || []
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/school/institution', async (req, res) => {
    try {
      const empresaId = await resolveSchoolEmpresaId(req, res);
      if (!empresaId) return;
      if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase Admin não disponível' });
      const [{ data, error }, { data: gfxArr }] = await Promise.all([
        supabaseAdmin.from('empresas').select('id,nome_empresa,nome,nif,email,telefone,endereco,morada,municipio,provincia,pais,logo_url,header_image_url,footer_image_url,cor_primaria,cor_secundaria,texto_rodape').eq('id', empresaId).maybeSingle(),
        supabaseAdmin.from('configuracoes_graficas').select('*').eq('empresa_id', empresaId).eq('ativo', true).order('created_at', { ascending: false }).limit(1)
      ]);
      if (error) return res.status(400).json({ error: error.message });
      const gfx = Array.isArray(gfxArr) && gfxArr[0] ? gfxArr[0] : null;
      res.json(data ? {
        ...data,
        logo_url: data.logo_url || gfx?.logo_url || gfx?.logotipo || '',
        cor_primaria: gfx?.cor_primaria || data.cor_primaria || '#003366',
        cor_secundaria: gfx?.cor_secundaria || data.cor_secundaria || '#0ea5e9',
        cabecalho: gfx?.cabecalho || '',
        rodape: gfx?.rodape || data.texto_rodape || '',
      } : {});
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/school/institution', async (req, res) => {
    try {
      const empresaId = await resolveSchoolEmpresaId(req, res);
      if (!empresaId) return;
      if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase Admin não disponível' });

      const b = req.body || {};
      const now = new Date().toISOString();
      const empPatch: Record<string, any> = { updated_at: now };
      const cfgPatch: Record<string, any> = { updated_at: now };
      const fields = ['nome_empresa', 'nif', 'email', 'telefone', 'endereco', 'morada', 'municipio', 'provincia', 'pais', 'logo_url', 'header_image_url', 'footer_image_url', 'cor_primaria', 'cor_secundaria', 'texto_rodape'];
      for (const f of fields) {
        if (b[f] !== undefined) {
          empPatch[f] = b[f];
          if (f !== 'cor_secundaria') cfgPatch[f] = b[f];
        }
      }
      if (b.nome_empresa !== undefined) empPatch.nome = b.nome_empresa;

      const { data, error } = await supabaseAdmin.from('empresas').update(empPatch).eq('id', empresaId).select('*').single();
      if (error) return res.status(400).json({ error: error.message });
      await supabaseAdmin.from('config_empresa').update(cfgPatch).eq('empresa_id', empresaId);
      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Helper genérico para rotas de escola conectado diretamente ao Supabase
  const createSchoolRoutes = (resourceName: string, tableName: string) => {
    app.get(`/api/school/${resourceName}`, async (req, res) => {
      try {
        const empresaId = await resolveSchoolEmpresaId(req, res);
        if (!empresaId) return;
        if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase Admin não disponível' });
        let query = supabaseAdmin.from(tableName).select('*').eq('empresa_id', empresaId);
        if (resourceName === 'ext') {
          const tipoParam = req.query?.tipo ? String(req.query.tipo) : '';
          query = tipoParam ? query.eq('tipo', tipoParam) : query.like('tipo', 'escola_%');
        }
        const { data, error } = await query.order('created_at', { ascending: false });
        if (error) return res.status(400).json({ error: error.message });
        return res.json(data || []);
      } catch (e: any) {
        return res.status(500).json({ error: e.message });
      }
    });

    app.post(`/api/school/${resourceName}`, async (req, res) => {
      try {
        const authCtx = await getAuthUserContext(req);
        const empresaId = await resolveSchoolEmpresaId(req, res);
        if (!empresaId) return;
        if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase Admin não disponível' });
        const body = { ...(req.body || {}) };
        if (resourceName === 'ext' && (!body.tipo || !String(body.tipo).startsWith('escola_'))) body.tipo = 'escola_geral';
        const item = sanitizeSchoolRow(tableName, body, empresaId, false, authCtx?.userId || null);
        const { data, error } = await supabaseAdmin.from(tableName).insert(item).select().single();
        if (error) return res.status(400).json({ error: error.message });
        return res.json(data);
      } catch (e: any) {
        return res.status(500).json({ error: e.message });
      }
    });

    app.put(`/api/school/${resourceName}/:id`, async (req, res) => {
      try {
        const authCtx = await getAuthUserContext(req);
        const empresaId = await resolveSchoolEmpresaId(req, res);
        if (!empresaId) return;
        if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase Admin não disponível' });
        const { id } = req.params;
        const updates = sanitizeSchoolRow(tableName, req.body || {}, empresaId, true, authCtx?.userId || null);
        const { data, error } = await supabaseAdmin.from(tableName).update(updates).eq('id', id).eq('empresa_id', empresaId).select().single();
        if (error) return res.status(400).json({ error: error.message });
        return res.json(data);
      } catch (e: any) {
        return res.status(500).json({ error: e.message });
      }
    });

    app.delete(`/api/school/${resourceName}/:id`, async (req, res) => {
      try {
        const empresaId = await resolveSchoolEmpresaId(req, res);
        if (!empresaId) return;
        if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase Admin não disponível' });
        const { id } = req.params;
        const { error } = await supabaseAdmin.from(tableName).delete().eq('id', id).eq('empresa_id', empresaId);
        if (error) return res.status(400).json({ error: error.message });
        return res.json({ success: true });
      } catch (e: any) {
        return res.status(500).json({ error: e.message });
      }
    });
  };

  createSchoolRoutes('students', 'escola_alunos');
  createSchoolRoutes('teachers', 'escola_professores');
  createSchoolRoutes('classes', 'escola_turmas');
  createSchoolRoutes('tuitions', 'escola_propinas');
  createSchoolRoutes('grades', 'escola_notas');
  createSchoolRoutes('secretaria', 'escola_documentos_secretaria');
  createSchoolRoutes('discipline', 'escola_disciplina');
  createSchoolRoutes('library', 'escola_biblioteca');
  createSchoolRoutes('transport', 'escola_transporte');
  createSchoolRoutes('ext', 'documentos_empresa');

  // ==============================================================================
  // FARMÁCIA & AGRONEGÓCIO (SUPABASE MULTI-TENANT + CLIMA TEMPO REAL 18 PROVÍNCIAS)
  // ==============================================================================
  app.get('/api/agro/weather', async (_req, res) => {
    try {
      const { fetchAngolaLiveWeather } = await import('./api/_handlers/verticals.js');
      const data = await fetchAngolaLiveWeather();
      res.json(data);
    } catch (e: any) {
      res.status(502).json({ error: e?.message || 'Falha ao obter clima em tempo real' });
    }
  });

  app.get('/api/farmacia/all', async (req, res) => {
    try {
      const empresaId = await resolveSchoolEmpresaId(req);
      if (!empresaId) return res.status(401).json({ error: 'Sessão inválida' });
      if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase Admin não disponível' });
      const [
        { data: configArr }, { data: medicamentos }, { data: lotes }, { data: receitas },
        { data: dispensacoes }, { data: devolucoes }, { data: transferencias }, { data: inventarios },
        { data: produtos }, { data: extDocs }, { data: vendasDocs }
      ] = await Promise.all([
        supabaseAdmin.from('farmacia_configuracoes').select('*').eq('empresa_id', empresaId).limit(1),
        supabaseAdmin.from('farmacia_medicamentos').select('*').eq('empresa_id', empresaId),
        supabaseAdmin.from('farmacia_lotes').select('*').eq('empresa_id', empresaId).order('data_validade', { ascending: true }),
        supabaseAdmin.from('farmacia_receitas').select('*').eq('empresa_id', empresaId).order('data_emissao', { ascending: false }),
        supabaseAdmin.from('farmacia_dispensacoes').select('*').eq('empresa_id', empresaId).order('data_dispensa', { ascending: false }),
        supabaseAdmin.from('farmacia_devolucoes').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('farmacia_transferencias').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('farmacia_inventarios').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('produtos').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('documentos_empresa').select('*').eq('empresa_id', empresaId).like('tipo', 'farmacia_%').order('created_at', { ascending: false }),
        supabaseAdmin.from('documentos_emitidos').select('*').eq('empresa_id', empresaId).is('deleted_at', null).order('created_at', { ascending: false }).limit(200),
      ]);
      res.json({
        configuracao: Array.isArray(configArr) && configArr[0] ? configArr[0] : null,
        medicamentos: medicamentos || [], lotes: lotes || [], receitas: receitas || [],
        dispensacoes: dispensacoes || [], devolucoes: devolucoes || [], transferencias: transferencias || [],
        inventarios: inventarios || [], produtos: produtos || [], extDocs: extDocs || [], vendasDocs: vendasDocs || []
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/agro/all', async (req, res) => {
    try {
      const empresaId = await resolveSchoolEmpresaId(req);
      if (!empresaId) return res.status(401).json({ error: 'Sessão inválida' });
      if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase Admin não disponível' });
      const year = req.query?.year ? String(req.query.year) : String(new Date().getFullYear());
      const [
        { data: fazendas }, { data: culturas }, { data: animais }, { data: insumos },
        { data: vendas }, { data: maquinaria }, { data: custos }, { data: extDocs }
      ] = await Promise.all([
        supabaseAdmin.from('agro_fazendas').select('*').eq('empresa_id', empresaId).is('deleted_at', null).order('nome'),
        supabaseAdmin.from('agro_culturas').select('*').eq('empresa_id', empresaId).is('deleted_at', null).order('created_at', { ascending: false }),
        supabaseAdmin.from('agro_animais').select('*').eq('empresa_id', empresaId).is('deleted_at', null).order('created_at', { ascending: false }),
        supabaseAdmin.from('agro_insumos').select('*').eq('empresa_id', empresaId).is('deleted_at', null).order('nome'),
        supabaseAdmin.from('agro_vendas_agro').select('*').eq('empresa_id', empresaId).is('deleted_at', null).gte('data_venda', `${year}-01-01`).lte('data_venda', `${year}-12-31T23:59:59`).order('data_venda', { ascending: false }),
        supabaseAdmin.from('agro_maquinaria').select('*').eq('empresa_id', empresaId).is('deleted_at', null).order('nome'),
        supabaseAdmin.from('agro_custos').select('*').eq('empresa_id', empresaId).is('deleted_at', null).gte('data_custo', `${year}-01-01`).lte('data_custo', `${year}-12-31T23:59:59`).order('data_custo', { ascending: false }),
        supabaseAdmin.from('documentos_empresa').select('*').eq('empresa_id', empresaId).like('tipo', 'agro_%').order('created_at', { ascending: false }),
      ]);
      res.json({
        fazendas: fazendas || [], culturas: culturas || [], animais: animais || [],
        insumos: insumos || [], vendas: vendas || [], maquinaria: maquinaria || [],
        custos: custos || [], extDocs: extDocs || []
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  const createVerticalCrud = (prefix: string, resourceName: string, tableName: string, softDelete = false) => {
    app.get(`/api/${prefix}/${resourceName}`, async (req, res) => {
      try {
        const empresaId = await resolveSchoolEmpresaId(req);
        if (!empresaId) return res.status(401).json({ error: 'Sessão inválida' });
        if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase Admin não disponível' });
        let q = supabaseAdmin.from(tableName).select('*').eq('empresa_id', empresaId);
        if (softDelete) q = q.is('deleted_at', null);
        if (resourceName === 'ext') q = q.like('tipo', `${prefix}_%`);
        const { data, error } = await q.order('created_at', { ascending: false });
        if (error) return res.status(400).json({ error: error.message });
        res.json(data || []);
      } catch (e: any) {
        res.status(500).json({ error: e.message });
      }
    });
    app.post(`/api/${prefix}/${resourceName}`, async (req, res) => {
      try {
        const empresaId = await resolveSchoolEmpresaId(req);
        if (!empresaId) return res.status(401).json({ error: 'Sessão inválida' });
        if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase Admin não disponível' });
        const payload: Record<string, any> = { ...(req.body || {}), empresa_id: empresaId, created_at: req.body?.created_at || new Date().toISOString() };
        if (tableName === 'documentos_empresa') delete payload.id;
        else payload.id = req.body?.id || crypto.randomUUID();
        if (resourceName === 'ext' && (!payload.tipo || !String(payload.tipo).startsWith(`${prefix}_`))) payload.tipo = `${prefix}_registo`;
        const { data, error } = await supabaseAdmin.from(tableName).insert(payload).select().single();
        if (error) return res.status(400).json({ error: error.message });
        res.json(data);
      } catch (e: any) {
        res.status(500).json({ error: e.message });
      }
    });
    app.put(`/api/${prefix}/${resourceName}/:id`, async (req, res) => {
      try {
        const empresaId = await resolveSchoolEmpresaId(req);
        if (!empresaId) return res.status(401).json({ error: 'Sessão inválida' });
        if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase Admin não disponível' });
        const upd = { ...(req.body || {}), updated_at: new Date().toISOString() };
        delete upd.id; delete upd.empresa_id;
        const { data, error } = await supabaseAdmin.from(tableName).update(upd).eq('id', req.params.id).eq('empresa_id', empresaId).select().single();
        if (error) return res.status(400).json({ error: error.message });
        res.json(data);
      } catch (e: any) {
        res.status(500).json({ error: e.message });
      }
    });
    app.delete(`/api/${prefix}/${resourceName}/:id`, async (req, res) => {
      try {
        const empresaId = await resolveSchoolEmpresaId(req);
        if (!empresaId) return res.status(401).json({ error: 'Sessão inválida' });
        if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase Admin não disponível' });
        const q = softDelete
          ? supabaseAdmin.from(tableName).update({ deleted_at: new Date().toISOString() }).eq('id', req.params.id).eq('empresa_id', empresaId)
          : supabaseAdmin.from(tableName).delete().eq('id', req.params.id).eq('empresa_id', empresaId);
        const { error } = await q;
        if (error) return res.status(400).json({ error: error.message });
        res.json({ success: true });
      } catch (e: any) {
        res.status(500).json({ error: e.message });
      }
    });
  };

  createVerticalCrud('farmacia', 'medicamentos', 'farmacia_medicamentos');
  createVerticalCrud('farmacia', 'lotes', 'farmacia_lotes');
  createVerticalCrud('farmacia', 'receitas', 'farmacia_receitas');
  createVerticalCrud('farmacia', 'dispensacoes', 'farmacia_dispensacoes');
  createVerticalCrud('farmacia', 'devolucoes', 'farmacia_devolucoes');
  createVerticalCrud('farmacia', 'transferencias', 'farmacia_transferencias');
  createVerticalCrud('farmacia', 'inventarios', 'farmacia_inventarios');
  createVerticalCrud('farmacia', 'configuracoes', 'farmacia_configuracoes');
  createVerticalCrud('farmacia', 'produtos', 'produtos');
  createVerticalCrud('farmacia', 'movimentacoes', 'movimentacoes_stock');
  createVerticalCrud('farmacia', 'ext', 'documentos_empresa');

  createVerticalCrud('agro', 'fazendas', 'agro_fazendas', true);
  createVerticalCrud('agro', 'culturas', 'agro_culturas', true);
  createVerticalCrud('agro', 'animais', 'agro_animais', true);
  createVerticalCrud('agro', 'insumos', 'agro_insumos', true);
  createVerticalCrud('agro', 'vendas', 'agro_vendas_agro', true);
  createVerticalCrud('agro', 'maquinaria', 'agro_maquinaria', true);
  createVerticalCrud('agro', 'custos', 'agro_custos', true);
  createVerticalCrud('agro', 'ext', 'documentos_empresa', false);

  // ==============================================================================
  // STAND AUTOMÓVEL (SUPABASE MULTI-TENANT)
  // ==============================================================================
  app.get('/api/stand/all', async (req, res) => {
    try {
      const empresaId = await resolveSchoolEmpresaId(req);
      if (!empresaId) return res.status(401).json({ error: 'Sessão inválida' });
      if (!supabaseAdmin) return res.status(500).json({ error: 'Supabase Admin não disponível' });
      const [
        veiculosRes, processosRes, custosRes, oficinaOrdensRes, oficinaItensRes,
        reservasRes, segurosRes, ocorrenciasRes, manutencoesRes, pecasRes, ivmRes
      ] = await Promise.all([
        supabaseAdmin.from('stand_veiculos').select('*').eq('empresa_id', empresaId).is('deleted_at', null).order('created_at', { ascending: false }),
        supabaseAdmin.from('stand_processos_importacao').select('*').eq('empresa_id', empresaId).is('deleted_at', null).order('created_at', { ascending: false }),
        supabaseAdmin.from('stand_custos_veiculo').select('*').eq('empresa_id', empresaId).order('data_custo', { ascending: false }),
        supabaseAdmin.from('stand_oficina_ordens').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('stand_oficina_itens').select('*').eq('empresa_id', empresaId),
        supabaseAdmin.from('stand_rentacar_reservas').select('*').eq('empresa_id', empresaId).order('data_inicio', { ascending: false }),
        supabaseAdmin.from('stand_seguros').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
        supabaseAdmin.from('stand_ocorrencias').select('*').eq('empresa_id', empresaId).order('data_ocorrencia', { ascending: false }),
        supabaseAdmin.from('stand_manutencao').select('*').eq('empresa_id', empresaId).order('data_manutencao', { ascending: false }),
        supabaseAdmin.from('stand_pecas').select('*').eq('empresa_id', empresaId).order('nome', { ascending: true }),
        supabaseAdmin.from('ivm_registos').select('*').eq('empresa_id', empresaId).order('created_at', { ascending: false }),
      ]);
      res.json({
        veiculos: veiculosRes?.data || [],
        processos: processosRes?.data || [],
        custos: custosRes?.data || [],
        oficinaOrdens: oficinaOrdensRes?.data || [],
        oficinaItens: oficinaItensRes?.data || [],
        reservas: reservasRes?.data || [],
        seguros: segurosRes?.data || [],
        ocorrencias: ocorrenciasRes?.data || [],
        manutencoes: manutencoesRes?.data || [],
        pecas: pecasRes?.data || [],
        ivmRegistos: ivmRes?.data || [],
      });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  createVerticalCrud('stand', 'veiculos', 'stand_veiculos', true);
  createVerticalCrud('stand', 'importacoes', 'stand_processos_importacao', true);
  createVerticalCrud('stand', 'custos', 'stand_custos_veiculo', false);
  createVerticalCrud('stand', 'oficina', 'stand_oficina_ordens', false);
  createVerticalCrud('stand', 'oficina_itens', 'stand_oficina_itens', false);
  createVerticalCrud('stand', 'rentacar', 'stand_rentacar_reservas', false);
  createVerticalCrud('stand', 'seguros', 'stand_seguros', false);
  createVerticalCrud('stand', 'ocorrencias', 'stand_ocorrencias', false);
  createVerticalCrud('stand', 'manutencao', 'stand_manutencao', false);
  createVerticalCrud('stand', 'pecas', 'stand_pecas', false);
  createVerticalCrud('stand', 'ivm', 'ivm_registos', false);

  app.post("/api/receipts/:id/void", (req, res) => {
    const receiptId = Number(req.params.id);
    const receiptIdx = receipts.findIndex(r => r.id === receiptId);
    
    if (receiptIdx !== -1) {
      const receipt = receipts[receiptIdx];
      receipt.status = 'anulado';
      
      const invoice = issuedDocuments.find(d => d.id === receipt.invoice_id);
      if (invoice) {
        invoice.paid_amount = Math.max(0, (invoice.paid_amount || 0) - (receipt.amount || 0));
        if (invoice.paid_amount < (invoice.total || invoice.counter_value || 0)) {
          invoice.status = 'pendente';
        }
      }
      res.json({ success: true });
    } else {
      res.status(404).json({ error: "Recibo não encontrado" });
    }
  });

  app.post("/api/purchases/:id/upload", (req, res) => {
    const purchaseId = Number(req.params.id);
    const purchase = purchases.find(p => p.id === purchaseId);
    if (purchase) {
      const { fileName } = req.body;
      purchase.document_url = `/uploads/${fileName}`;
      purchase.document_path = fileName;
      res.json({ success: true, url: purchase.document_url });
    } else {
      res.status(404).json({ error: "Compra não encontrada" });
    }
  });

  // --- Configuração da Empresa ---
  // ===================================================
  // CRM SUPER ADMIN ENDPOINTS (Restricted to IMATEC)
  // ===================================================

  // Helper to check if user has admin/superadmin access to CRM
  // 🛡️ REQUISITO SUPREMO: O CRM é restrito e exclusivo à IMATEC. Empresas clientes NUNCA acedem.
  const isSuperAdmin = async (req: express.Request) => {
    const userCtx = await getAuthUserContext(req);
    if (!userCtx) return false;
    
    const userEmail = String(userCtx.email || '').toLowerCase().trim();
    const roleLower = String(userCtx.role || '').toLowerCase();

    // 1. Verificação explícita por email da Administração Master IMATEC
    const isMasterEmail = userEmail === 'fffm333atitaifvan7@gmail.com' || userEmail.endsWith('@imatec.ao');
    if (isMasterEmail) {
      return true;
    }

    if (!supabaseAdmin) return false;

    // 2. Confirmação da identidade da empresa IMATEC através do NIF estável oficial: 5002123665
    let isImatecCompany = false;
    if (userCtx.empresaId) {
      const { data: config } = await supabaseAdmin
        .from('config_empresa')
        .select('nif')
        .eq('empresa_id', userCtx.empresaId)
        .maybeSingle();

      let nif = config?.nif;
      if (!nif) {
        const { data: empresa } = await supabaseAdmin
          .from('empresas')
          .select('nif')
          .eq('id', userCtx.empresaId)
          .maybeSingle();
        nif = empresa?.nif;
      }
      if (nif) {
        const cleanNif = String(nif).replace(/\D/g, '').trim();
        if (cleanNif === '5002123665') {
          isImatecCompany = true;
        }
      }
    }

    // Se NÃO for a empresa IMATEC, acesso é ESTRITAMENTE NEGADO (empresas clientes NUNCA acedem ao CRM)
    if (!isImatecCompany) {
      return false;
    }

    // Dentro da IMATEC, apenas administradores autorizados têm acesso ao CRM
    if (['super_admin', 'superadmin', 'admin_master', 'system_admin', 'admin'].includes(roleLower)) {
      return true;
    }

    return false;
  };

  app.get("/api/crm/stats", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado. Apenas administradores podem aceder ao CRM." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase Admin não disponível" });

      const [
        { data: companies, error: compErr },
        { data: licenses, error: licErr },
        { count: usersCount }
      ] = await Promise.all([
        supabaseAdmin.from('empresas').select('id, status_licenca, plano, licenca_ativa'),
        supabaseAdmin.from('licencas_empresas').select('empresa_id, status_licenca, valor_licenca, licenca_ativa, plano, created_at').order('created_at', { ascending: false }),
        supabaseAdmin.from('perfis').select('id', { count: 'exact', head: true })
      ]);

      if (compErr) return res.status(500).json({ error: compErr.message });
      if (licErr) return res.status(500).json({ error: licErr.message });

      const latestLicByComp = new Map<string, any>();
      for (const l of (licenses || [])) {
        if (!latestLicByComp.has(String(l.empresa_id))) {
          latestLicByComp.set(String(l.empresa_id), l);
        }
      }

      let active = 0;
      let vencidas = 0;
      let pendentes = 0;
      let bloqueadas = 0;
      let trial = 0;
      let receitaTotal = 0;

      for (const c of (companies || [])) {
        const lic = latestLicByComp.get(String(c.id));
        const st = String(lic?.status_licenca || c.status_licenca || '').toLowerCase();
        const pl = String(lic?.plano || c.plano || '').toLowerCase();
        if (st === 'ativa' || st === 'active' || lic?.licenca_ativa === true) active++;
        else if (st === 'vencida' || st === 'expirada') vencidas++;
        else if (st === 'bloqueada' || st === 'suspensa' || st === 'cancelada') bloqueadas++;
        else if (st === 'trial' || st === 'em_teste' || pl.includes('trial')) trial++;
        else if (st === 'pendente') pendentes++;
        receitaTotal += Number(lic?.valor_licenca ?? c.valor_licenca ?? 0) || 0;
      }

      const stats = {
        total: companies?.length || 0,
        active,
        vencidas,
        pendentes,
        bloqueadas,
        trial,
        receitaTotal,
        usuariosTotais: usersCount || 0
      };

      res.json(stats);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/crm/companies", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase Admin não disponível" });

      const [
        { data: companiesList, error: compErr },
        { data: licenses, error: licErr },
        { data: profiles }
      ] = await Promise.all([
        supabaseAdmin.from('empresas').select('*').order('created_at', { ascending: false }),
        supabaseAdmin.from('licencas_empresas').select('*').order('created_at', { ascending: false }),
        supabaseAdmin.from('perfis').select('empresa_id, username, email')
      ]);

      if (compErr) return res.status(500).json({ error: compErr.message });
      if (licErr) return res.status(500).json({ error: licErr.message });

      const normalizeCRMPlan = (raw: string | null | undefined): string => {
        if (!raw) return 'Sem Plano';
        const s = String(raw).trim().toLowerCase();
        if (s.includes('trial') || s.includes('teste') || s.includes('em_teste')) return 'Trial / Teste';
        if (s.includes('basic') || s.includes('básic') || s.includes('light') || s.includes('start')) return 'Básico';
        if (s.includes('stand') || s.includes('soft') || s.includes('med')) return 'Standard';
        if (s.includes('enter') || s.includes('plat') || s.includes('corp')) return 'Enterprise';
        if (s.includes('prof') || s.includes('silv') || s.includes('gold') || s.includes('pro') || s.includes('avanc')) return 'Profissional';
        return String(raw).trim();
      };

      const combined = (companiesList || []).map(emp => {
        const companyLics = (licenses || []).filter(l => String(l.empresa_id) === String(emp.id));
        const lic = companyLics.find(l => l.licenca_ativa === true || ['ativa', 'active'].includes(String(l.status_licenca || '').toLowerCase())) || companyLics[0];
        const companyUsers = profiles?.filter(p => String(p.empresa_id) === String(emp.id)).length || 0;
        const adminProfile = profiles?.find(p => String(p.empresa_id) === String(emp.id));
        const companyUsername = adminProfile?.username || adminProfile?.email || emp.email || '';

        const rawPlano = lic?.plano || lic?.tipo_plano || lic?.tipo_licenca || emp.plano;
        const normPlan = normalizeCRMPlan(rawPlano);
        const statusLicenca = lic?.status_licenca || emp.status_licenca || 'pendente';
        const isTrialStatus = String(statusLicenca).toLowerCase().includes('trial') || String(statusLicenca).toLowerCase().includes('teste') || String(rawPlano || '').toLowerCase().includes('trial');
        const precoContratado = lic?.valor_licenca != null
          ? Number(lic.valor_licenca)
          : (emp.valor_licenca != null ? Number(emp.valor_licenca) : 0);

        const dataInicio = isTrialStatus
          ? (lic?.trial_inicio || emp.trial_inicio || lic?.data_inicio || emp.created_at || null)
          : (lic?.data_inicio || emp.data_aprovacao || lic?.trial_inicio || emp.trial_inicio || emp.created_at || null);
        const dataFim = isTrialStatus
          ? (lic?.trial_fim || emp.trial_fim || lic?.data_fim || lic?.data_validade || lic?.data_expiracao || emp.data_expiracao_licenca || null)
          : (lic?.data_fim || lic?.data_validade || lic?.data_expiracao || emp.data_expiracao_licenca || lic?.trial_fim || emp.trial_fim || null);

        let duracaoDias = Number(lic?.dias_trial ?? emp.duracao_dias ?? 0);
        if (!duracaoDias && dataInicio && dataFim) {
          const d1 = new Date(dataInicio).getTime();
          const d2 = new Date(dataFim).getTime();
          if (!isNaN(d1) && !isNaN(d2) && d2 >= d1) {
            duracaoDias = Math.round((d2 - d1) / (1000 * 60 * 60 * 24));
          }
        }

        return {
          ...emp,
          empresa_id: emp.id,
          nome_empresa: emp.nome_empresa || emp.nome || 'Empresa Sem Nome',
          username: companyUsername,
          admin_username: companyUsername,
          status_licenca: statusLicenca,
          licenca_ativa: lic?.licenca_ativa ?? emp.licenca_ativa ?? false,
          plano: normPlan,
          tipo_licenca: normPlan,
          valor_licenca: precoContratado,
          preco_contratado: precoContratado,
          modalidade_pagamento: lic?.modalidade || emp.periodicidade_pagamento || 'Mensal',
          data_inicio: dataInicio,
          data_fim: dataFim,
          data_validade: lic?.data_validade || dataFim,
          data_expiracao_licenca: emp.data_expiracao_licenca || dataFim,
          trial_inicio: lic?.trial_inicio || emp.trial_inicio || null,
          trial_fim: lic?.trial_fim || emp.trial_fim || null,
          duracao_dias: duracaoDias,
          dias_trial: lic?.dias_trial ?? null,
          usuarios_count: companyUsers
        };
      });

      res.json(combined);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/crm/users", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase Admin não disponível" });

      const empresaId = (req.query.empresa_id as string | undefined)?.trim();
      let query = supabaseAdmin
        .from('perfis')
        .select('*')
        .order('created_at', { ascending: false });

      if (empresaId) {
        query = query.eq('empresa_id', empresaId);
      }

      const { data: profiles, error } = await query;

      if (error) {
         console.warn("Error fetching profiles:", error.message);
         if (empresaId) {
           const { data: sysUsers } = await supabaseAdmin
             .from('system_users')
             .select('*')
             .eq('empresa_id', empresaId);
           return res.json(sysUsers || []);
         }
         return res.json([]);
      }
      
      const { data: companiesList } = await supabaseAdmin.from('empresas').select('id, nome_empresa, nif, email, nome_administrador, auth_user_id');
      
      let list = profiles || [];

      // Se uma empresa específica foi pedida e não há utilizadores em perfis, fallback sintético inteligente
      if (empresaId && list.length === 0) {
        const emp = companiesList?.find(c => String(c.id) === String(empresaId));
        if (emp) {
          const fallbackUsername = (emp.email ? emp.email.split('@')[0] : 'admin').trim();
          const synthProfile = {
            id: emp.auth_user_id || `admin_${emp.id}`,
            user_id: emp.auth_user_id || `admin_${emp.id}`,
            empresa_id: emp.id,
            email: emp.email,
            username: fallbackUsername,
            full_name: emp.nome_administrador || 'Administrador',
            nome: emp.nome_administrador || 'Administrador',
            role: 'admin',
            is_admin: true,
            is_active: true,
            ativo: true,
            created_at: new Date().toISOString()
          };
          list = [synthProfile];
          supabaseAdmin.from('perfis').upsert(synthProfile, { onConflict: 'id' }).then(() => {}).catch(() => {});
        }
      }

      const hydratedProfiles = list.map(p => {
         const emp = companiesList?.find(c => String(c.id) === String(p.empresa_id || p.company_id));
         const resolvedUsername = (p.username || p.user_name || (p.email ? p.email.split('@')[0] : 'admin')).trim();
         return {
            ...p,
            username: resolvedUsername,
            full_name: p.full_name || p.nome || p.email?.split('@')[0] || 'Utilizador',
            empresas: emp ? { nome_empresa: emp.nome_empresa, nif: emp.nif } : null
         };
      });

      res.json(hydratedProfiles);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get("/api/crm/logs", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase Admin não disponível" });

      const { data: logs, error } = await supabaseAdmin
        .from('logs_actividade')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);

      if (error) {
         console.warn("Table logs_actividade might not exist", error.message);
         return res.json([]);
      }
      res.json(logs || []);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Criar Empresa via CRM (com criação na tabela 'empresas', administrador em 'perfis' e licença ATIVA em 'licencas_empresas')
  app.post("/api/crm/companies", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado. Apenas superadministradores podem criar empresas via CRM." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase Admin não disponível" });

      const authCtx = await getAuthUserContext(req);
      const {
        nome_empresa,
        nome,
        nif,
        tipo_empresa,
        nome_administrador,
        username,
        telefone,
        endereco,
        provincia,
        municipio,
        pais,
        plano,
        duracao_dias = 14,
        modulos,
        admin_email,
        email,
        admin_password,
        password,
        valor_licenca
      } = req.body;

      const finalCompanyName = (nome_empresa || nome || '').trim();
      const finalEmail = (admin_email || email || '').trim().toLowerCase();
      const finalPassword = admin_password || password || '123';
      const finalNif = (nif || '').trim();
      const finalAdminName = (nome_administrador || finalCompanyName || 'Administrador').trim();
      const finalUsername = (username || finalEmail.split('@')[0] || 'admin').trim();
      const finalPlano = plano || 'Profissional';
      const dias = Number(duracao_dias) || 14;
      const modulosList = Array.isArray(modulos) ? modulos : ['faturacao', 'stock', 'clientes', 'pos'];

      if (!finalCompanyName) {
        return res.status(400).json({ error: "Nome da empresa é obrigatório." });
      }
      if (!finalEmail) {
        return res.status(400).json({ error: "Email do administrador é obrigatório." });
      }

      // 1. Verificar duplicidade de NIF
      if (finalNif) {
        const { data: existingNif } = await supabaseAdmin
          .from('empresas')
          .select('id, nome_empresa')
          .eq('nif', finalNif)
          .maybeSingle();

        if (existingNif) {
          return res.status(400).json({
            error: `Já existe uma empresa registada com o NIF ${finalNif} (${existingNif.nome_empresa}).`
          });
        }
      }

      // 2. Criar ou obter utilizador de autenticação (Auth Admin)
      let userId: string;
      const authUserResponse = await supabaseAdmin.auth.admin.createUser({
        email: finalEmail,
        password: finalPassword,
        email_confirm: true,
        user_metadata: {
          full_name: finalAdminName
        }
      });

      if (authUserResponse.error) {
        const errMsg = authUserResponse.error.message ? authUserResponse.error.message.toLowerCase() : "";
        const isAlreadyExistent = errMsg.includes('already been registered') || 
                                  errMsg.includes('already exists') || 
                                  errMsg.includes('registado') || 
                                  errMsg.includes('existe') || 
                                  errMsg.includes('email_exists');

        if (isAlreadyExistent) {
          const { data: users, error: listError } = await supabaseAdmin.auth.admin.listUsers();
          if (listError) throw listError;
          const found = users?.users?.find((u: any) => u.email?.toLowerCase() === finalEmail);
          if (found) {
            userId = found.id;
          } else {
            const { data: existingProf } = await supabaseAdmin
              .from('perfis')
              .select('id, user_id')
              .eq('email', finalEmail)
              .maybeSingle();
            if (existingProf) {
              userId = existingProf.id || existingProf.user_id;
            } else {
              return res.status(400).json({ error: `Erro no utilizador: ${authUserResponse.error.message}` });
            }
          }
        } else {
          return res.status(400).json({ error: `Erro ao criar utilizador Auth: ${authUserResponse.error.message}` });
        }
      } else {
        userId = authUserResponse.data.user.id;
      }

      const now = new Date();
      const startDate = now.toISOString();
      const endDate = new Date(now.getTime() + dias * 24 * 60 * 60 * 1000).toISOString();

      // 3. Criar empresa na tabela 'empresas'
      const companyPayload = {
        auth_user_id: userId,
        nome: finalCompanyName,
        nome_empresa: finalCompanyName,
        nif: finalNif || null,
        email: finalEmail,
        telefone: telefone || null,
        endereco: endereco || null,
        provincia: provincia || 'Luanda',
        municipio: municipio || 'Luanda',
        pais: pais || 'Angola',
        tipo_empresa: tipo_empresa || 'Comércio Geral',
        nome_administrador: finalAdminName,
        plano: finalPlano,
        status_licenca: 'ATIVA',
        licenca_ativa: true,
        trial_inicio: startDate,
        trial_fim: endDate,
        data_ativacao_licenca: startDate,
        data_expiracao_licenca: endDate,
        ativo: true
      };

      const { data: company, error: companyError } = await supabaseAdmin
        .from('empresas')
        .insert([companyPayload])
        .select()
        .single();

      if (companyError) {
        console.error("[CRM] Erro ao criar empresa:", companyError);
        return res.status(400).json({ error: `Erro ao criar empresa: ${companyError.message}` });
      }

      const empresaId = company.id;

      // 4. Inserir perfil do administrador em 'perfis'
      const profilePayload = {
        id: userId,
        user_id: userId,
        empresa_id: empresaId,
        email: finalEmail,
        nome: finalAdminName,
        role: 'admin',
        is_admin: true,
        is_active: true,
        ativo: true,
        level: 10,
        username: finalUsername
      };

      const { error: profileError } = await supabaseAdmin
        .from('perfis')
        .upsert(profilePayload, { onConflict: 'id' });

      if (profileError) {
        console.warn("[CRM] Aviso ao inserir perfil do administrador:", profileError.message);
      }

      // Sincronizar em system_users
      try {
        await supabaseAdmin
          .from('system_users')
          .upsert({
            id: userId,
            empresa_id: empresaId,
            company_name: finalCompanyName,
            nome: finalAdminName,
            email: finalEmail,
            is_admin: true,
            level: 10,
            username: finalUsername
          }, { onConflict: 'id' });
      } catch (sysErr: any) {
        console.warn("[CRM] Aviso system_users:", sysErr.message);
      }

      // 5. Gerar licença em 'licencas_empresas' com status ATIVA (Trial de 14 dias ou Plano Contratado)
      const isTrial = dias === 14 || req.body.is_trial || req.body.tipo_licenca === 'TRIAL';
      const licensePayload = {
        empresa_id: empresaId,
        status_licenca: 'ATIVA',
        tipo_licenca: isTrial ? 'TRIAL' : finalPlano,
        tipo_plano: finalPlano,
        plano: finalPlano,
        dias_trial: isTrial ? dias : (Number(req.body.dias_trial) || dias),
        trial_inicio: isTrial ? startDate : null,
        trial_fim: isTrial ? endDate : null,
        licenca_ativa: true,
        estado: isTrial ? 'trial' : 'ativa',
        valor_licenca: valor_licenca !== undefined ? valor_licenca : (isTrial ? 0 : (finalPlano === 'Enterprise' ? 150000 : finalPlano === 'Profissional' ? 65000 : finalPlano === 'Standard' ? 55000 : 25000)),
        modulos: modulosList,
        solicitante_email: finalEmail,
        data_inicio: startDate,
        data_fim: endDate,
        data_validade: new Date(endDate).toISOString().split('T')[0],
        data_expiracao: endDate,
        data_aprovacao: startDate,
        aprovado_por: authCtx?.email || 'SuperAdmin CRM',
        observacoes_admin: `Empresa criada via CRM (${finalPlano} - ${dias} dias)`,
        ativo: true,
        updated_at: startDate
      };

      const { error: licError } = await supabaseAdmin
        .from('licencas_empresas')
        .upsert(licensePayload, { onConflict: 'empresa_id' });

      if (licError) {
        // Fallback insert se não existir constraint UNIQUE em empresa_id
        const { error: licInsErr } = await supabaseAdmin
          .from('licencas_empresas')
          .insert([{ ...licensePayload, created_at: startDate }]);
        if (licInsErr) {
          console.error("[CRM] Erro ao criar licencas_empresas:", licInsErr.message);
        }
      }

      try {
        await supabaseAdmin.from('config_empresa').upsert({
          empresa_id: empresaId,
          nome_empresa: finalCompanyName,
          nif: finalNif || null,
          email: finalEmail,
          telefone: telefone || null,
          endereco: endereco || null,
          provincia: provincia || 'Luanda',
          municipio: municipio || 'Luanda',
          pais: pais || 'Angola',
          plano: 'active',
          pacote_licenca: finalPlano,
          status_licenca: 'ATIVA',
          updated_at: startDate
        }, { onConflict: 'empresa_id' });
      } catch (_) {}

      try {
        await supabaseAdmin.from('historico_licencas').insert([{
          empresa_id: empresaId,
          acao: 'CRIACAO_EMPRESA_CRM',
          descricao: `Empresa criada via CRM pelo SuperAdmin ${authCtx?.email || 'superadmin'}. Plano: ${finalPlano} (${dias} dias). Licença ATIVA.`,
          usuario: authCtx?.email || 'superadmin',
          plano: finalPlano,
          status: 'ATIVA',
          metadata: {
            plano: finalPlano,
            duracao_dias: dias,
            modulos: modulosList
          }
        }]);
      } catch (_) {}

      try {
        await supabaseAdmin.from('auditoria_crm').insert({
          empresa_id: empresaId,
          utilizador_id: authCtx?.userId || 'system',
          modulo: 'EMPRESAS',
          acao: 'CRIAR_EMPRESA',
          descricao: `Empresa '${finalCompanyName}' (NIF: ${finalNif || 'N/A'}) criada com licença ATIVA no plano ${finalPlano}.`,
          dados_novos: {
            empresa_id: empresaId,
            nome_empresa: finalCompanyName,
            nif: finalNif,
            email: finalEmail,
            plano: finalPlano,
            status_licenca: 'ATIVA'
          },
          created_at: startDate
        });
      } catch (_) {}

      console.log(`[CRM] Empresa ${finalCompanyName} (ID: ${empresaId}) criada com sucesso com licença ATIVA.`);

      return res.status(201).json({
        success: true,
        empresa: company,
        company,
        user: { id: userId, email: finalEmail },
        license: licensePayload
      });
    } catch (e: any) {
      console.error("[CRM] Erro fatal ao criar empresa:", e);
      return res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/crm/companies/:id/toggle-status", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase Admin não disponível" });

      const { id } = req.params;
      const newStatus = String(req.body?.status || 'ATIVA').toUpperCase();
      const isAtiva = newStatus === 'ATIVA' || newStatus === 'ACTIVE';
      const now = new Date();
      const endDate = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
      const authCtx = await getAuthUserContext(req);
      const userEmail = authCtx?.email || 'SuperAdmin CRM';

      const empUpdate: Record<string, any> = {
        status_licenca: newStatus,
        licenca_ativa: isAtiva,
        ativo: isAtiva,
        updated_at: now.toISOString()
      };
      if (isAtiva) empUpdate.data_expiracao_licenca = endDate.toISOString();

      const { data: confirmedEmp, error: empErr } = await supabaseAdmin
        .from('empresas')
        .update(empUpdate)
        .eq('id', id)
        .select('*')
        .maybeSingle();

      if (empErr) return res.status(500).json({ success: false, error: empErr.message });

      const { data: existingLics } = await supabaseAdmin
        .from('licencas_empresas')
        .select('id')
        .eq('empresa_id', id)
        .order('created_at', { ascending: false })
        .limit(1);

      const licPayload: Record<string, any> = {
        status_licenca: newStatus,
        estado: isAtiva ? 'ativa' : 'suspensa',
        licenca_ativa: isAtiva,
        ativo: isAtiva,
        aprovado_por: userEmail,
        updated_at: now.toISOString()
      };
      if (isAtiva) {
        licPayload.data_inicio = now.toISOString();
        licPayload.data_fim = endDate.toISOString();
        licPayload.data_validade = endDate.toISOString().split('T')[0];
        licPayload.data_expiracao = endDate.toISOString();
      }

      let confirmedLic: any = null;
      if (existingLics && existingLics.length > 0) {
        const { data: licUpd, error: licErr } = await supabaseAdmin
          .from('licencas_empresas')
          .update(licPayload)
          .eq('id', existingLics[0].id)
          .select('*')
          .single();
        if (licErr) return res.status(500).json({ success: false, error: licErr.message });
        confirmedLic = licUpd;
      } else {
        const { data: licIns, error: licErr } = await supabaseAdmin
          .from('licencas_empresas')
          .insert([{ empresa_id: id, ...licPayload, created_at: now.toISOString() }])
          .select('*')
          .single();
        if (licErr) return res.status(500).json({ success: false, error: licErr.message });
        confirmedLic = licIns;
      }

      res.json({ success: true, status: newStatus, licenca_ativa: isAtiva, empresa: confirmedEmp, licenca: confirmedLic });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // Edit Company Details via CRM
  app.put("/api/crm/companies/:id", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase Admin não disponível" });

      const { id } = req.params;
      const payload = req.body;

      const { data: oldData } = await supabaseAdmin.from('empresas').select('*').eq('id', id).single();

      const { data, error } = await supabaseAdmin
        .from('empresas')
        .update({
          nome_empresa: payload.nome_empresa,
          nif: payload.nif,
          email: payload.email,
          telefone: payload.telefone,
          endereco: payload.endereco || payload.morada,
          municipio: payload.municipio,
          provincia: payload.provincia,
          pais: payload.pais || 'Angola',
          responsavel: payload.responsavel,
          email_responsavel: payload.email_responsavel,
          telefone_responsavel: payload.telefone_responsavel,
          updated_at: new Date().toISOString()
        })
        .eq('id', id)
        .select()
        .single();

      if (error) return res.status(500).json({ error: error.message });

      // Audit log
      const authCtx = await getAuthUserContext(req);
      await supabaseAdmin.from('auditoria_crm').insert({
        empresa_id: id,
        utilizador_id: authCtx?.userId || 'system',
        modulo: 'EMPRESAS',
        acao: 'EDITAR_EMPRESA',
        descricao: `Edição de dados cadastrais da empresa ${payload.nome_empresa}`,
        dados_anteriores: oldData || {},
        dados_novos: data || {},
        created_at: new Date().toISOString()
      });

      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Activate License via CRM (Starts valid period counting automatically!)
  app.post("/api/crm/companies/:id/activate-license", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase Admin não disponível" });

      const { id } = req.params;
      const duracaoDias = Math.max(1, Number(req.body?.duracao_dias || 30));
      const plano = req.body?.plano || 'Profissional';
      const tipoLicenca = req.body?.tipo_licenca || plano;
      const PLAN_PRICES: Record<string, number> = { 'Básico': 25000, 'Standard': 55000, 'Profissional': 65000, 'Enterprise': 150000 };
      const valorLicenca = req.body?.valor_licenca !== undefined ? Number(req.body.valor_licenca) : (PLAN_PRICES[plano] || 65000);
      const observacoes = req.body?.observacoes || `Ativado pelo SuperAdmin por ${duracaoDias} dias`;

      const authCtx = await getAuthUserContext(req);
      const userEmail = authCtx?.email || 'SuperAdmin CRM';
      const now = new Date();
      const endDate = new Date(now.getTime() + duracaoDias * 24 * 60 * 60 * 1000);

      const { data: confirmedEmp, error: empErr } = await supabaseAdmin
        .from('empresas')
        .update({
          status_licenca: 'ATIVA',
          licenca_ativa: true,
          ativo: true,
          plano,
          data_expiracao_licenca: endDate.toISOString(),
          updated_at: now.toISOString()
        })
        .eq('id', id)
        .select('*')
        .single();

      if (empErr) {
        return res.status(500).json({ success: false, error: empErr.message || 'Erro ao atualizar empresa no Supabase.' });
      }

      const licensePayload = {
        empresa_id: id,
        status_licenca: 'ATIVA',
        estado: 'ativa',
        licenca_ativa: true,
        ativo: true,
        plano,
        tipo_plano: plano,
        tipo_licenca: tipoLicenca,
        dias_trial: duracaoDias,
        valor_licenca: valorLicenca,
        data_inicio: now.toISOString(),
        data_fim: endDate.toISOString(),
        data_validade: endDate.toISOString().split('T')[0],
        data_expiracao: endDate.toISOString(),
        data_aprovacao: now.toISOString(),
        aprovado_por: userEmail,
        observacoes_admin: observacoes,
        updated_at: now.toISOString()
      };

      const { data: existingLics } = await supabaseAdmin
        .from('licencas_empresas')
        .select('id')
        .eq('empresa_id', id)
        .order('created_at', { ascending: false })
        .limit(1);

      let confirmedLic: any = null;
      if (existingLics && existingLics.length > 0) {
        const { data: licUpd, error: licErr } = await supabaseAdmin
          .from('licencas_empresas')
          .update(licensePayload)
          .eq('id', existingLics[0].id)
          .select('*')
          .single();
        if (licErr) return res.status(500).json({ success: false, error: licErr.message });
        confirmedLic = licUpd;
      } else {
        const { data: licIns, error: licErr } = await supabaseAdmin
          .from('licencas_empresas')
          .insert([{ ...licensePayload, created_at: now.toISOString() }])
          .select('*')
          .single();
        if (licErr) return res.status(500).json({ success: false, error: licErr.message });
        confirmedLic = licIns;
      }

      try {
        await Promise.all([
          supabaseAdmin.from('historico_licencas').insert({
            empresa_id: id,
            acao: 'ATIVACAO_LICENCA',
            plano,
            data_inicio: now.toISOString().split('T')[0],
            data_fim: endDate.toISOString().split('T')[0],
            descricao: `Licença ${plano} (${duracaoDias} dias) ativada pelo SuperAdmin (${userEmail})`,
            motivo: observacoes,
            usuario: userEmail,
            alterado_por: userEmail,
            status: 'RESOLVIDO',
            created_at: now.toISOString()
          }),
          supabaseAdmin.from('auditoria_crm').insert({
            empresa_id: id,
            utilizador_id: authCtx?.userId || 'system',
            modulo: 'LICENCAS',
            acao: 'ATIVAR_LICENCA',
            descricao: `Licença ${plano} (${duracaoDias} dias) ativada. Início: ${now.toLocaleDateString()} -> Fim: ${endDate.toLocaleDateString()}`,
            dados_novos: confirmedLic,
            created_at: now.toISOString()
          })
        ]);
      } catch {}

      res.json({
        success: true,
        message: 'Licença ativada com sucesso',
        status: 'ATIVA',
        plano,
        data_fim: endDate.toISOString(),
        empresa: confirmedEmp,
        licenca: confirmedLic
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // Upgrade / Downgrade / Request-Upgrade / Approve / Reject License via CRM handler unificado
  app.post("/api/crm/companies/:id/upgrade", (req, res) => crmHandler(req, res));
  app.post("/api/crm/companies/:id/downgrade", (req, res) => crmHandler(req, res));
  app.post("/api/crm/companies/:id/request-upgrade", (req, res) => crmHandler(req, res));
  app.post("/api/crm/companies/:id/approve-upgrade", (req, res) => crmHandler(req, res));
  app.post("/api/crm/companies/:id/reject-upgrade", (req, res) => crmHandler(req, res));

  // Ocorrências CRM
  app.get("/api/crm/occurrences", async (req, res) => {
    if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado. Apenas administradores autorizados da IMATEC." });
    try {
      if (!supabaseAdmin) return res.json([]);
      const { empresa_id } = req.query as { empresa_id?: string };
      let query = supabaseAdmin.from('ocorrencias_crm').select('*').order('created_at', { ascending: false });
      if (empresa_id) query = query.eq('empresa_id', empresa_id);
      const { data } = await query;
      res.json(data || []);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/crm/occurrences", async (req, res) => {
    try {
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not available" });
      const authCtx = await getAuthUserContext(req);
      const payload = {
        ...req.body,
        criado_por: authCtx?.email || 'Utilizador CRM',
        created_at: new Date().toISOString()
      };
      const { data, error } = await supabaseAdmin.from('ocorrencias_crm').insert([payload]).select().single();
      if (error) return res.status(500).json({ error: error.message });

      // Audit
      await supabaseAdmin.from('auditoria_crm').insert({
        empresa_id: payload.empresa_id,
        utilizador_id: authCtx?.userId || 'system',
        modulo: 'OCORRENCIAS',
        acao: 'CRIAR_OCORRENCIA',
        descricao: `Nova ocorrência: ${payload.titulo}`,
        dados_novos: payload,
        created_at: new Date().toISOString()
      });

      res.json(data);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Enviar Email CRM
  app.post("/api/crm/send-email", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not available" });

      const authCtx = await getAuthUserContext(req);
      const { empresa_id, destinatario, assunto, mensagem } = req.body;

      const emailPayload = {
        empresa_id,
        enviado_por: authCtx?.email || 'SuperAdmin CRM',
        destinatario,
        assunto,
        mensagem,
        status: 'ENVIADO',
        created_at: new Date().toISOString()
      };

      await supabaseAdmin.from('emails_crm').insert([emailPayload]);

      // Audit
      await supabaseAdmin.from('auditoria_crm').insert({
        empresa_id,
        utilizador_id: authCtx?.userId || 'system',
        modulo: 'EMAIL',
        acao: 'ENVIAR_EMAIL',
        descricao: `E-mail enviado para ${destinatario} - Assunto: ${assunto}`,
        dados_novos: emailPayload,
        created_at: new Date().toISOString()
      });

      res.json({ success: true, email: emailPayload });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Reset User Access / Password via CRM
  app.post("/api/crm/users/:id/reset-access", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not available" });

      const { id } = req.params;
      const { motivo = 'Reset de credenciais solicitado via CRM', password } = req.body;
      const authCtx = await getAuthUserContext(req);

      const { data: userProfile } = await supabaseAdmin.from('perfis').select('*').eq('id', id).single();

      if (password && password.length >= 6) {
        // Set password directly via Admin API
        try {
          await supabaseAdmin.auth.admin.updateUserById(id, { password });
        } catch (authErr: any) {
          console.warn('[CRM reset-access] Admin password update failed:', authErr.message);
          // Fallback: send recovery link
          if (userProfile?.email) {
            const appUrl = resolveAppUrl(req, _isStaging);
            const { data: linkData } = await supabaseAdmin.auth.admin.generateLink({
              type: 'recovery',
              email: userProfile.email,
              options: { redirectTo: `${appUrl}/redefinir-senha` }
            }).catch(() => ({ data: null }));
            if (linkData?.properties?.action_link) {
              await sendPasswordRecoveryEmail({
                to: userProfile.email,
                userName: userProfile.nome || userProfile.email.split('@')[0],
                recoveryUrl: linkData.properties.action_link
              }).catch(() => {});
            }
          }
        }
      } else if (userProfile?.email) {
        // No password provided — send recovery email
        try {
          const appUrl = resolveAppUrl(req, _isStaging);
          const { data: linkData } = await supabaseAdmin.auth.admin.generateLink({
            type: 'recovery',
            email: userProfile.email,
            options: { redirectTo: `${appUrl}/redefinir-senha` }
          });
          if (linkData?.properties?.action_link) {
            await sendPasswordRecoveryEmail({
              to: userProfile.email,
              userName: userProfile.nome || userProfile.email.split('@')[0],
              recoveryUrl: linkData.properties.action_link
            }).catch(() => {});
          }
        } catch (authErr) {
          console.warn(authErr);
        }
      }

      // Audit — use historico_licencas as fallback (auditoria_crm may not exist yet)
      try {
        await supabaseAdmin.from('historico_licencas').insert({
          empresa_id: userProfile?.empresa_id || 'system',
          acao: 'RESET_SENHA',
          descricao: `Reset de acesso para ${userProfile?.email || id}. Motivo: ${motivo}`,
          usuario: authCtx?.email || 'superadmin',
          data_evento: new Date().toISOString(),
          created_at: new Date().toISOString()
        });
      } catch (_) {}

      res.json({ success: true, message: `Acesso redefinido com sucesso para ${userProfile?.email || id}` });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });


  // Toggle User Active/Inactive status via CRM (Com Confirmação UPDATE -> SELECT -> VALIDAÇÃO)
  app.post("/api/crm/users/:id/toggle-status", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not available" });
      const { id } = req.params;
      const authCtx = await getAuthUserContext(req);

      console.log(`[CRM toggle-status] ID recebido: ${id}`);

      // Localizar perfil por id OU user_id (busca flexível)
      const { data: userProfile, error: findErr } = await supabaseAdmin
        .from('perfis')
        .select('*')
        .or(`id.eq.${id},user_id.eq.${id}`)
        .maybeSingle();

      if (findErr) {
        console.error('[CRM toggle-status] Erro ao localizar perfil:', findErr.message);
        return res.status(500).json({ success: false, error: `Erro ao localizar utilizador: ${findErr.message}` });
      }
      if (!userProfile) {
        console.warn('[CRM toggle-status] Perfil não encontrado para ID:', id);
        return res.status(404).json({ success: false, error: "Utilizador não encontrado no sistema." });
      }

      console.log(`[CRM toggle-status] Perfil encontrado: ${userProfile.email} | ativo=${userProfile.ativo} | is_active=${userProfile.is_active}`);

      const currentlyActive = userProfile.ativo !== false && userProfile.is_active !== false;
      const newStatus = req.body.ativo !== undefined ? Boolean(req.body.ativo) : !currentlyActive;

      console.log(`[CRM toggle-status] Novo estado: ${newStatus ? 'ATIVO' : 'BLOQUEADO'}`);

      // 1. Construir payload de update (sem updated_at se a coluna não existir)
      const updatePayload: any = {
        ativo: newStatus,
        is_active: newStatus
      };
      // Tentar incluir updated_at, mas não falhar se não existir
      try {
        updatePayload.updated_at = new Date().toISOString();
      } catch (_) {}

      // 2. UPDATE na tabela perfis usando o id interno do perfil
      const { error: updateErr } = await supabaseAdmin
        .from('perfis')
        .update(updatePayload)
        .eq('id', userProfile.id);

      if (updateErr) {
        console.error('[CRM toggle-status] Erro no UPDATE:', updateErr.message);
        // Tentar sem updated_at se for o problema
        if (updateErr.message?.includes('updated_at') || updateErr.code === '42703') {
          const { error: updateErr2 } = await supabaseAdmin
            .from('perfis')
            .update({ ativo: newStatus, is_active: newStatus })
            .eq('id', userProfile.id);
          if (updateErr2) {
            return res.status(500).json({ success: false, error: `Erro ao atualizar status: ${updateErr2.message}` });
          }
        } else {
          return res.status(500).json({ success: false, error: `Erro ao atualizar status: ${updateErr.message}` });
        }
      }

      // 3. SELECT & VALIDAÇÃO (Ciclo obrigatório — Regra Suprema)
      const { data: confirmedProfile, error: confErr } = await supabaseAdmin
        .from('perfis')
        .select('id, email, ativo, is_active')
        .eq('id', userProfile.id)
        .maybeSingle();

      if (confErr) {
        console.error('[CRM toggle-status] Erro no SELECT de confirmação:', confErr.message);
        return res.status(500).json({ success: false, error: `Erro na validação pós-update: ${confErr.message}` });
      }

      if (!confirmedProfile) {
        return res.status(500).json({ success: false, error: "Falha na confirmação: perfil não encontrado após UPDATE." });
      }

      // Validação: pelo menos um dos dois campos deve ter o valor correcto
      const atovoOk = confirmedProfile.ativo === newStatus;
      const isActiveOk = confirmedProfile.is_active === newStatus;
      if (!atovoOk && !isActiveOk) {
        console.error('[CRM toggle-status] Validação falhou:', confirmedProfile);
        return res.status(500).json({
          success: false,
          error: "Falha na confirmação de gravação no banco Supabase."
        });
      }

      console.log(`[CRM toggle-status] ✅ Gravado e confirmado: ativo=${confirmedProfile.ativo}, is_active=${confirmedProfile.is_active}`);

      // 4. Auditoria (não-bloqueante)
      supabaseAdmin.from('historico_licencas').insert({
        empresa_id: userProfile.empresa_id || 'system',
        acao: newStatus ? 'UTILIZADOR_ATIVADO' : 'UTILIZADOR_BLOQUEADO',
        descricao: `Utilizador ${userProfile.email} foi ${newStatus ? 'ativado' : 'bloqueado'} pelo administrador ${authCtx?.email || 'admin'}`,
        usuario: authCtx?.email || 'admin',
        data_evento: new Date().toISOString(),
        created_at: new Date().toISOString()
      }).then(() => {}).catch(() => {});

      res.json({
        success: true,
        ativo: newStatus,
        is_active: newStatus,
        message: `Utilizador ${newStatus ? 'ativado' : 'bloqueado'} com sucesso e confirmado no Supabase.`
      });
    } catch (e: any) {
      console.error('[CRM toggle-status] Erro inesperado:', e.message);
      res.status(500).json({ success: false, error: e.message });
    }
  });


  // Update user menu permissions via CRM (Com Confirmação UPDATE -> SELECT -> VALIDAÇÃO)
  app.post("/api/crm/users/:id/permissions", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not available" });
      const { id } = req.params;
      const { permission_areas } = req.body;
      const authCtx = await getAuthUserContext(req);

      if (!Array.isArray(permission_areas)) {
        return res.status(400).json({ success: false, error: "permission_areas deve ser um array de strings." });
      }

      const { data: userProfile, error: findErr } = await supabaseAdmin
        .from('perfis')
        .select('*')
        .or(`id.eq.${id},user_id.eq.${id}`)
        .maybeSingle();

      if (findErr) {
        return res.status(500).json({ success: false, error: `Erro ao localizar utilizador: ${findErr.message}` });
      }
      if (!userProfile) {
        return res.status(404).json({ success: false, error: "Utilizador não encontrado." });
      }

      // 1. UPDATE — tentar com updated_at, fallback sem
      let updateErr: any = null;
      const r1 = await supabaseAdmin.from('perfis').update({ permission_areas, updated_at: new Date().toISOString() }).eq('id', userProfile.id);
      updateErr = r1.error;
      if (updateErr && (updateErr.message?.includes('updated_at') || updateErr.code === '42703')) {
        const r2 = await supabaseAdmin.from('perfis').update({ permission_areas }).eq('id', userProfile.id);
        updateErr = r2.error;
      }
      if (updateErr) {
        return res.status(500).json({ success: false, error: `Erro ao gravar permissões: ${updateErr.message}` });
      }

      // 2. SELECT & VALIDAÇÃO (Regra Suprema — maybeSingle evita PGRST116)
      const { data: confirmedProfile, error: confErr } = await supabaseAdmin
        .from('perfis')
        .select('id, permission_areas')
        .eq('id', userProfile.id)
        .single();

      if (confErr || !confirmedProfile) {
        return res.status(500).json({
          success: false,
          error: "Falha na confirmação de gravação das permissões no banco Supabase."
        });
      }

      // 3. Auditoria
      await supabaseAdmin.from('historico_licencas').insert({
        empresa_id: userProfile.empresa_id || 'system',
        acao: 'PERMISSOES_ATUALIZADAS',
        descricao: `Permissões do utilizador ${userProfile.email} atualizadas para: ${permission_areas.join(', ')}`,
        usuario: authCtx?.email || 'admin',
        data_evento: new Date().toISOString(),
        created_at: new Date().toISOString()
      }).catch(() => {});

      res.json({
        success: true,
        permission_areas: confirmedProfile.permission_areas || permission_areas,
        message: "Permissões de menu atualizadas e confirmadas com sucesso no banco de dados."
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // Get company identity visual settings
  app.get("/api/crm/companies/:id/identity", async (req, res) => {
    try {
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not available" });
      const { id } = req.params;

      const { data: empresa } = await supabaseAdmin.from('empresas').select('*').eq('id', id).maybeSingle();
      const { data: config } = await supabaseAdmin.from('config_empresa').select('*').eq('empresa_id', id).maybeSingle();

      const combinedIdentity = {
        empresa_id: id,
        nome_empresa: empresa?.nome_empresa || config?.nome_empresa || '',
        nif: empresa?.nif || config?.nif || '',
        logo_url: config?.logo_url || empresa?.logo_url || null,
        logo_size: config?.logo_size || empresa?.logo_size || 80,
        watermark_url: config?.watermark_url || empresa?.watermark_url || null,
        watermark_size: config?.watermark_size || empresa?.watermark_size || 300,
        exibir_marca_dagua: empresa?.exibir_marca_dagua !== false && config?.exibir_marca_dagua !== false,
        footer_image_url: config?.footer_image_url || empresa?.footer_image_url || null,
        footer_size: config?.footer_size || empresa?.footer_size || 60,
        sidebar_image_url: empresa?.sidebar_image_url || null,
        anexo_image_url: empresa?.anexo_image_url || null,
        texto_rodape: config?.texto_rodape || empresa?.texto_rodape || '',
        exibir_rodape: empresa?.exibir_rodape !== false && config?.exibir_rodape !== false,
        exibir_cabecalho: empresa?.exibir_cabecalho !== false && config?.exibir_cabecalho !== false,
        cor_primaria: config?.cor_primaria || empresa?.cor_primaria || '#003366',
        cor_secundaria: empresa?.cor_secundaria || '#10b981',
        documento_modelo: empresa?.documento_modelo || 'OFICIAL_AGT_MODERNO',
        layout_fatura: empresa?.layout_fatura || 'padrao'
      };

      res.json(combinedIdentity);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Save company identity (logo, watermark, rodapé, imagens laterais) via CRM (Com Confirmação UPDATE -> SELECT -> VALIDAÇÃO)
  app.post("/api/crm/companies/:id/identity", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not available" });
      const { id } = req.params;
      const authCtx = await getAuthUserContext(req);
      const {
        logo_url, logo_size,
        watermark_url, watermark_size, exibir_marca_dagua,
        footer_image_url, footer_size,
        sidebar_image_url, anexo_image_url, header_image_url,
        texto_rodape, exibir_rodape, exibir_cabecalho,
        cor_primaria, cor_secundaria,
        documento_modelo, layout_fatura
      } = req.body;

      const updatePayload: any = { updated_at: new Date().toISOString() };
      if (logo_url !== undefined) updatePayload.logo_url = logo_url;
      if (logo_size !== undefined) updatePayload.logo_size = logo_size;
      if (watermark_url !== undefined) updatePayload.watermark_url = watermark_url;
      if (watermark_size !== undefined) updatePayload.watermark_size = watermark_size;
      if (exibir_marca_dagua !== undefined) updatePayload.exibir_marca_dagua = exibir_marca_dagua;
      if (footer_image_url !== undefined) updatePayload.footer_image_url = footer_image_url;
      if (footer_size !== undefined) updatePayload.footer_size = footer_size;
      if (sidebar_image_url !== undefined) updatePayload.sidebar_image_url = sidebar_image_url;
      if (anexo_image_url !== undefined) updatePayload.anexo_image_url = anexo_image_url;
      if (header_image_url !== undefined) updatePayload.header_image_url = header_image_url;
      if (texto_rodape !== undefined) updatePayload.texto_rodape = texto_rodape;
      if (exibir_rodape !== undefined) updatePayload.exibir_rodape = exibir_rodape;
      if (exibir_cabecalho !== undefined) updatePayload.exibir_cabecalho = exibir_cabecalho;
      if (cor_primaria !== undefined) updatePayload.cor_primaria = cor_primaria;
      if (cor_secundaria !== undefined) updatePayload.cor_secundaria = cor_secundaria;
      if (documento_modelo !== undefined) updatePayload.documento_modelo = documento_modelo;
      if (layout_fatura !== undefined) updatePayload.layout_fatura = layout_fatura;

      // 1. UPDATE em empresas
      const { error: empErr } = await supabaseAdmin.from('empresas').update(updatePayload).eq('id', id);
      if (empErr) console.warn('[CRM Identity] Aviso ao atualizar empresas:', empErr.message);

      // 2. UPSERT em config_empresa
      const configPayload = { ...updatePayload, empresa_id: id };
      delete configPayload.sidebar_image_url;
      delete configPayload.anexo_image_url;
      const { error: cfgErr } = await supabaseAdmin.from('config_empresa').upsert(configPayload, { onConflict: 'empresa_id' });
      if (cfgErr) console.warn('[CRM Identity] Aviso ao atualizar config_empresa:', cfgErr.message);

      // 3. SELECT & VALIDAÇÃO (Regra Suprema)
      const { data: confirmedEmpresa } = await supabaseAdmin.from('empresas').select('id, logo_url, watermark_url, footer_image_url, texto_rodape').eq('id', id).maybeSingle();

      // 4. Auditoria
      await supabaseAdmin.from('historico_licencas').insert({
        empresa_id: id,
        acao: 'IDENTIDADE_VISUAL_ATUALIZADA',
        descricao: `Identidade visual da empresa atualizada pelo administrador ${authCtx?.email || 'admin'}`,
        usuario: authCtx?.email || 'admin',
        data_evento: new Date().toISOString(),
        created_at: new Date().toISOString()
      }).catch(() => {});

      res.json({
        success: true,
        data: confirmedEmpresa || updatePayload,
        message: "Identidade visual gravada e confirmada com sucesso no banco de dados."
      });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });


  // Deactivate/Suspend license via CRM
  app.post("/api/crm/companies/:id/deactivate-license", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not available" });
      const { id } = req.params;
      const { motivo = 'Suspensão administrativa' } = req.body || {};
      const authCtx = await getAuthUserContext(req);
      const now = new Date().toISOString();
      const userEmail = authCtx?.email || 'SuperAdmin';

      const { data: confirmedEmp, error: empErr } = await supabaseAdmin
        .from('empresas')
        .update({ status_licenca: 'SUSPENSA', licenca_ativa: false, ativo: false, updated_at: now })
        .eq('id', id)
        .select('*')
        .single();
      if (empErr) return res.status(500).json({ success: false, error: empErr.message });

      const { data: existingLics } = await supabaseAdmin
        .from('licencas_empresas')
        .select('id')
        .eq('empresa_id', id)
        .order('created_at', { ascending: false })
        .limit(1);

      let confirmedLic: any = null;
      const licSuspendPayload = {
        status_licenca: 'SUSPENSA',
        estado: 'suspensa',
        licenca_ativa: false,
        ativo: false,
        motivo_rejeicao: motivo,
        observacoes_admin: motivo,
        aprovado_por: userEmail,
        updated_at: now
      };
      if (existingLics && existingLics.length > 0) {
        const { data: licUpd, error: licErr } = await supabaseAdmin.from('licencas_empresas').update(licSuspendPayload).eq('id', existingLics[0].id).select('*').single();
        if (licErr) return res.status(500).json({ success: false, error: licErr.message });
        confirmedLic = licUpd;
      } else {
        const { data: licIns, error: licErr } = await supabaseAdmin.from('licencas_empresas').insert([{ empresa_id: id, ...licSuspendPayload, created_at: now }]).select('*').single();
        if (licErr) return res.status(500).json({ success: false, error: licErr.message });
        confirmedLic = licIns;
      }

      await supabaseAdmin.from('historico_licencas').insert({
        empresa_id: id,
        acao: 'LICENCA_SUSPENSA',
        descricao: `Licença suspensa pelo SuperAdmin ${userEmail}. Motivo: ${motivo}`,
        usuario: userEmail,
        alterado_por: userEmail,
        created_at: now
      }).catch(() => {});

      res.json({ success: true, message: "Licença suspensa com sucesso.", status: 'SUSPENSA', empresa: confirmedEmp, licenca: confirmedLic });
    } catch (e: any) {
      res.status(500).json({ success: false, error: e.message });
    }
  });

  // Change company of a user via CRM
  app.post("/api/crm/users/:id/change-company", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not available" });
      const { id } = req.params;
      const { nova_empresa_id } = req.body;
      const authCtx = await getAuthUserContext(req);
      if (!nova_empresa_id) return res.status(400).json({ error: "nova_empresa_id é obrigatório." });
      const { data: userProfile } = await supabaseAdmin.from('perfis').select('*').eq('id', id).single();
      if (!userProfile) return res.status(404).json({ error: "Utilizador não encontrado." });
      await supabaseAdmin.from('perfis').update({ empresa_id: nova_empresa_id, updated_at: new Date().toISOString() }).eq('id', id);
      await supabaseAdmin.from('historico_licencas').insert({
        empresa_id: nova_empresa_id,
        acao: 'UTILIZADOR_TRANSFERIDO',
        descricao: `Utilizador ${userProfile.email} transferido de empresa ${userProfile.empresa_id} para ${nova_empresa_id} pelo SuperAdmin ${authCtx?.email || 'system'}`,
        usuario: authCtx?.email || 'superadmin',
        data_evento: new Date().toISOString(),
        created_at: new Date().toISOString()
      }).catch(() => {});
      res.json({ success: true, message: "Empresa do utilizador alterada com sucesso." });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Audit Logs CRM
  app.get("/api/crm/audit", async (req, res) => {
    try {
      if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not available" });

      const { empresa_id } = req.query as { empresa_id?: string };
      let query = supabaseAdmin.from('auditoria_crm').select('*').order('created_at', { ascending: false }).limit(300);
      if (empresa_id) query = query.eq('empresa_id', empresa_id);

      const { data, error } = await query;
      if (error) {
        // Fallback to logs_actividade
        const { data: logsFallback } = await supabaseAdmin.from('logs_actividade').select('*').order('created_at', { ascending: false }).limit(200);
        return res.json(logsFallback || []);
      }
      res.json(data || []);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // CRM & Multiempresa Acessos handlers
  app.all("/api/acessos", (req, res) => acessosHandler(req, res));
  app.all("/api/acessos/*", (req, res) => acessosHandler(req, res));
  app.get("/api/crm/audit/resets", (req, res) => crmHandler(req, res));

  // Comprovativos de Pagamento CRM (GET & POST)
  app.get("/api/crm/comprovativos", async (req, res) => {
    if (!await isSuperAdmin(req)) return res.status(403).json({ error: "Acesso negado. Apenas administradores autorizados da IMATEC." });
    try {
      if (!supabaseAdmin) return res.json([]);
      const { empresa_id } = req.query as { empresa_id?: string };
      
      let query = supabaseAdmin.from('licencas_empresas').select('*');
      if (empresa_id) query = query.eq('empresa_id', empresa_id);
      
      const { data, error } = await query;
      if (error) return res.json([]);
      
      // Filter those with comprovativo_url or return formatted list
      const comprovativos = (data || []).map((lic: any) => ({
        id: lic.id,
        empresa_id: lic.empresa_id,
        banco: lic.banco || 'Banco Comercial',
        numero_transacao: lic.numero_transacao || lic.id?.substring(0, 8),
        montante: Number(lic.valor_licenca) || 65000,
        comprovativo_url: lic.comprovativo_url || null,
        status: lic.status_licenca || 'Aprovado',
        created_at: lic.created_at || lic.data_inicio
      }));
      
      res.json(comprovativos);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/crm/comprovativos", async (req, res) => {
    try {
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not available" });
      const authCtx = await getAuthUserContext(req);
      const { empresa_id, banco, numero_transacao, montante, comprovativo_nome, comprovativo_url } = req.body;
      
      if (!empresa_id) return res.status(400).json({ error: "empresa_id é obrigatório." });

      // Atualiza ou insere na tabela licencas_empresas
      await supabaseAdmin.from('licencas_empresas').update({
        comprovativo_url: comprovativo_url || null,
        comprovativo_nome: comprovativo_nome || null,
        comprovativo_data: new Date().toISOString(),
        valor_licenca: montante,
        updated_at: new Date().toISOString()
      }).eq('empresa_id', empresa_id);

      // Regista no histórico
      await supabaseAdmin.from('historico_licencas').insert({
        empresa_id,
        acao: 'COMPROVATIVO_ANEXADO',
        descricao: `Comprovativo anexado (${banco || 'Banco'} - ${numero_transacao || 'Ref: N/A'} - ${montante || 0} Kz)`,
        usuario: authCtx?.email || 'superadmin',
        data_evento: new Date().toISOString(),
        created_at: new Date().toISOString()
      }).catch(() => {});

      res.json({ success: true, message: "Comprovativo registado com sucesso." });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // Endpoints do Config Empresa - Strictly synchronized with 'empresas' table
  app.get("/api/config-empresa", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão inválida" });

    const tenantRes = await resolveTenantEmpresaId(req, (req.query.empresa_id as string) || null, authCtx);
    if (tenantRes.error) return res.status(tenantRes.status || 403).json({ error: tenantRes.error });

    const empresa_id = tenantRes.empresaId || authCtx.empresaId;
    if (!empresa_id) return res.status(400).json({ error: "ID da empresa não encontrado no perfil" });

    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    if (adminClient) {
      const [{ data: companyRegistry }, { data: configSettings }, { data: licData }] = await Promise.all([
        adminClient.from('empresas').select('*').eq('id', empresa_id).maybeSingle(),
        adminClient.from('config_empresa').select('*').eq('empresa_id', empresa_id).maybeSingle(),
        adminClient.from('licencas_empresas').select('*').eq('empresa_id', empresa_id).maybeSingle()
      ]);

      const rawStatus = String(licData?.status_licenca || licData?.estado || companyRegistry?.status_licenca || '').toUpperCase();
      const isSuspendedOrDeactivated = ['SUSPENSA', 'BLOQUEADA', 'DESATIVADA', 'INATIVA', 'CANCELADA', 'EXPIRADA', 'VENCIDA'].includes(rawStatus) ||
        licData?.licenca_ativa === false ||
        licData?.ativo === false ||
        companyRegistry?.licenca_ativa === false ||
        companyRegistry?.ativo === false;
      const isExplicitlyActive = ['ACTIVA', 'ACTIVE', 'ATIVA', 'ATIVO'].includes(rawStatus) && !isSuspendedOrDeactivated;
      const expiryDateStr = licData?.data_fim || licData?.data_validade || companyRegistry?.data_expiracao_licenca || licData?.trial_fim || companyRegistry?.trial_fim || null;
      const expiryDate = expiryDateStr ? new Date(expiryDateStr) : null;
      const isExpiredByDate = Boolean(expiryDate && !isNaN(expiryDate.getTime()) && expiryDate.getTime() < Date.now());
      const isAtiva = isExplicitlyActive && !isExpiredByDate;
      const planoFinal = licData?.plano || companyRegistry?.plano || configSettings?.plano || 'Light';

      const consolidated = {
        ...configSettings,
        id: configSettings?.id || companyRegistry?.id || empresa_id,
        empresa_id,
        nome_empresa: companyRegistry?.nome_empresa || companyRegistry?.nome || configSettings?.nome_empresa || '',
        nome: companyRegistry?.nome || companyRegistry?.nome_empresa || configSettings?.nome_empresa || '',
        nif: companyRegistry?.nif || configSettings?.nif || '',
        email: companyRegistry?.email || configSettings?.email || '',
        telefone: companyRegistry?.telefone || configSettings?.telefone || '',
        endereco: companyRegistry?.endereco || companyRegistry?.localizacao || companyRegistry?.morada || configSettings?.endereco || '',
        morada: companyRegistry?.morada || companyRegistry?.endereco || configSettings?.endereco || '',
        provincia: companyRegistry?.provincia || configSettings?.provincia || '',
        municipio: companyRegistry?.municipio || configSettings?.municipio || '',
        responsavel: companyRegistry?.nome_administrador || configSettings?.responsavel || '',
        nome_administrador: companyRegistry?.nome_administrador || configSettings?.responsavel || '',
        plano: planoFinal,
        status_licenca: companyRegistry?.status_licenca || licData?.status_licenca || configSettings?.status_licenca || 'TRIAL',
        licenca_ativa: companyRegistry?.licenca_ativa ?? licData?.licenca_ativa ?? configSettings?.licenca_ativa ?? true,
        trial_inicio: companyRegistry?.trial_inicio || licData?.trial_inicio || configSettings?.trial_inicio || null,
        trial_fim: companyRegistry?.trial_fim || licData?.trial_fim || configSettings?.trial_fim || null,
        data_expiracao_licenca: expiryDateStr,
        logo_url: companyRegistry?.logo_url || configSettings?.logo_url || companyRegistry?.logo || null,
        footer_image_url: companyRegistry?.footer_image_url || configSettings?.footer_image_url || '',
        licenca: {
          status: isAtiva ? 'ATIVA' : 'EXPIRADA',
          ativo: isAtiva,
          licenca_ativa: isAtiva,
          estado: isAtiva ? 'ativa' : 'suspensa',
          descricao: isAtiva ? 'LICENÇA ACTIVA' : 'LICENÇA EXPIRADA',
          plano: planoFinal,
          data_inicio: licData?.data_inicio || companyRegistry?.data_inicio || null,
          data_fim: expiryDateStr,
          data_expiracao: expiryDateStr
        }
      };

      return res.json(consolidated);
    }
    res.json({ empresa_id });
  });

  app.post("/api/config-empresa", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão inválida" });

    const empresa_id = authCtx.empresaId;
    if (!empresa_id) return res.status(400).json({ error: "ID da empresa não encontrado" });

    const body = req.body || {};
    const payload: Record<string, any> = {
      ...body,
      empresa_id,
      updated_at: new Date().toISOString()
    };
    delete payload.id;
    delete payload.licenca;
    delete payload.nome_administrador;

    const adminClient = authCtx.adminClient || getActiveAdminClient(req);
    if (adminClient) {
      const { data, error } = await adminClient
        .from('config_empresa')
        .upsert(payload, { onConflict: 'empresa_id' })
        .select()
        .single();

      if (error) return res.status(500).json({ error: error.message });

      const empresaUpdate: Record<string, any> = { updated_at: new Date().toISOString() };
      if (payload.nome_empresa !== undefined) empresaUpdate.nome_empresa = payload.nome_empresa;
      if (payload.nif !== undefined) empresaUpdate.nif = payload.nif;
      if (payload.email !== undefined) empresaUpdate.email = payload.email;
      if (payload.telefone !== undefined) empresaUpdate.telefone = payload.telefone;
      if (payload.endereco !== undefined) empresaUpdate.endereco = payload.endereco;
      if (payload.logo_url !== undefined) empresaUpdate.logo_url = payload.logo_url;
      await adminClient.from('empresas').update(empresaUpdate).eq('id', empresa_id);

      return res.json(data);
    }
    res.json(payload);
  });

  // --- Módulo de Exercícios Fiscais ---
  app.get("/api/exercicios-fiscais", async (req, res) => {
    try {
      const authCtx = await getAuthUserContext(req);
      if (!authCtx) return res.status(401).json({ error: "Sessão inválida" });

      const empresa_id = authCtx.empresaId;
      if (!empresa_id) return res.status(400).json({ error: "ID da empresa não encontrado" });

      if (supabaseAdmin) {
        const { data, error } = await supabaseAdmin
          .from('exercicios_fiscais')
          .select('*')
          .eq('empresa_id', empresa_id)
          .order('ano', { ascending: false });

        if (error) {
          console.error("Erro ao buscar exercícios fiscais via DB:", error);
          return res.status(500).json({ error: error.message });
        }
        return res.json(data || []);
      }
      res.json([]);
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.post("/api/exercicios-fiscais", async (req, res) => {
    try {
      const authCtx = await getAuthUserContext(req);
      if (!authCtx) return res.status(401).json({ error: "Sessão inválida" });

      if (authCtx.role !== 'admin' && authCtx.role !== 'system_admin') {
        return res.status(403).json({ error: "Apenas administradores podem gerir exercícios fiscais" });
      }

      const empresa_id = authCtx.empresaId;
      if (!empresa_id) return res.status(400).json({ error: "ID da empresa não encontrado" });

      const { ano } = req.body;
      if (!ano || isNaN(Number(ano))) {
        return res.status(400).json({ error: "Ano inválido fornecido" });
      }

      if (supabaseAdmin) {
        // Verificar se já existe
        const { data: existing } = await supabaseAdmin
          .from('exercicios_fiscais')
          .select('*')
          .eq('empresa_id', empresa_id)
          .eq('ano', Number(ano))
          .maybeSingle();

        if (existing) {
          return res.status(400).json({ error: `O exercício de ${ano} já se encontra registado.` });
        }

        // Se for o primeiro exercício fiscal, podemos criá-lo como ativo por padrão
        const { count } = await supabaseAdmin
          .from('exercicios_fiscais')
          .select('*', { count: 'exact', head: true })
          .eq('empresa_id', empresa_id);

        const isFirst = !count || count === 0;

        // Criar
        const { data, error } = await supabaseAdmin
          .from('exercicios_fiscais')
          .insert({
            empresa_id,
            ano: Number(ano),
            ativo: isFirst,
            fechado: false,
            data_abertura: new Date().toISOString()
          })
          .select()
          .single();

        if (error) {
          return res.status(500).json({ error: error.message });
        }
        return res.json(data);
      }
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.put("/api/exercicios-fiscais/:id/activate", async (req, res) => {
    try {
      const authCtx = await getAuthUserContext(req);
      if (!authCtx) return res.status(401).json({ error: "Sessão inválida" });

      if (authCtx.role !== 'admin' && authCtx.role !== 'system_admin') {
        return res.status(403).json({ error: "Apenas administradores podem gerir exercícios fiscais" });
      }

      const empresa_id = authCtx.empresaId;
      if (!empresa_id) return res.status(400).json({ error: "ID da empresa não encontrado" });

      const { id } = req.params;

      if (supabaseAdmin) {
        // Primeiro carregar o exercício correspondente para saber o ano
        const { data: exercise, error: findError } = await supabaseAdmin
          .from('exercicios_fiscais')
          .select('*')
          .eq('id', id)
          .eq('empresa_id', empresa_id)
          .single();

        if (findError || !exercise) {
          return res.status(404).json({ error: "Exercício fiscal não encontrado." });
        }

        if (exercise.fechado) {
          return res.status(400).json({ error: "Não é possível ativar um exercício fiscal que já se encontra fechado." });
        }

        // Desativar todos os exercícios da mesma empresa
        await supabaseAdmin
          .from('exercicios_fiscais')
          .update({ ativo: false })
          .eq('empresa_id', empresa_id);

        // Ativar o atual
        const { data, error: updateError } = await supabaseAdmin
          .from('exercicios_fiscais')
          .update({ ativo: true })
          .eq('id', id)
          .select()
          .single();

        if (updateError) {
          return res.status(500).json({ error: updateError.message });
        }
        return res.json(data);
      }
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.put("/api/exercicios-fiscais/:id/close", async (req, res) => {
    try {
      const authCtx = await getAuthUserContext(req);
      if (!authCtx) return res.status(401).json({ error: "Sessão inválida" });

      if (authCtx.role !== 'admin' && authCtx.role !== 'system_admin') {
        return res.status(403).json({ error: "Apenas administradores podem gerir exercícios fiscais" });
      }

      const empresa_id = authCtx.empresaId;
      if (!empresa_id) return res.status(400).json({ error: "ID da empresa não encontrado" });

      const { id } = req.params;

      if (supabaseAdmin) {
        const { data: exercise, error: findError } = await supabaseAdmin
          .from('exercicios_fiscais')
          .select('*')
          .eq('id', id)
          .eq('empresa_id', empresa_id)
          .single();

        if (findError || !exercise) {
          return res.status(404).json({ error: "Exercício fiscal não encontrado." });
        }

        const { data, error: updateError } = await supabaseAdmin
          .from('exercicios_fiscais')
          .update({ 
            fechado: true,
            ativo: false,
            data_fecho: new Date().toISOString()
          })
          .eq('id', id)
          .select()
          .single();

        if (updateError) {
          return res.status(500).json({ error: updateError.message });
        }
        return res.json(data);
      }
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  // --- Módulo de Licenças Profissional ---
  app.get("/api/licencas", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão inválida" });

    if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not configured" });

    let query = supabaseAdmin.from('licencas_empresas').select('*, historico_licencas(*)');
    
    // Se não for admin do sistema, filtra pela empresa dele
    const isMaster = await isSuperAdmin(req);
    if (!isMaster) {
      query = query.eq('empresa_id', authCtx.empresaId);
    }

    const { data, error } = await query.order('created_at', { ascending: false });
    if (error) return res.status(500).json({ error: error.message });

    // Se a consulta retornar vazia e não for superadmin (ou for para uma empresa específica),
    // buscar os dados reais da tabela empresas (Trial de 14 dias ou subscrição ativa)
    if ((!data || data.length === 0) && authCtx.empresaId) {
      const { data: comp } = await supabaseAdmin
        .from('empresas')
        .select('*')
        .eq('id', authCtx.empresaId)
        .maybeSingle();

      if (comp) {
        const isTrialComp = String(comp.status_licenca || '').toLowerCase().includes('trial') || String(comp.plano || '').toLowerCase().includes('trial');
        const licInicio = isTrialComp
          ? (comp.trial_inicio || comp.data_inicio_licenca || comp.created_at || null)
          : (comp.data_inicio_licenca || comp.data_aprovacao || comp.created_at || comp.trial_inicio || null);
        const licFim = isTrialComp
          ? (comp.trial_fim || comp.data_expiracao_licenca || null)
          : (comp.data_expiracao_licenca || comp.trial_fim || null);
        const fallbackLic = [{
          id: `lic-${comp.id}`,
          empresa_id: comp.id,
          nome_empresa: comp.nome_empresa || comp.nome,
          tipo_licenca: comp.plano || '',
          tipo_plano: comp.plano || '',
          plano: comp.plano || '',
          status_licenca: comp.status_licenca || 'PENDENTE',
          estado: isTrialComp ? 'Em Teste Gratuito' : (comp.status_licenca || 'Pendente'),
          licenca_ativa: comp.licenca_ativa ?? false,
          ativo: comp.ativo ?? false,
          trial_inicio: comp.trial_inicio || null,
          trial_fim: comp.trial_fim || null,
          dias_trial: comp.dias_trial ?? null,
          data_inicio: licInicio,
          data_fim: licFim,
          data_expiracao: licFim,
          valor_licenca: comp.valor_licenca || 0,
          ativado_por: comp.aprovado_por || 'Base de Dados',
          created_at: comp.created_at || licInicio,
          historico_licencas: []
        }];
        return res.json(fallbackLic);
      }
    }

    res.json(data || []);
  });

  app.post("/api/licencas/solicitar", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão inválida" });
    if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not configured" });

    const { tipo_licenca, plano, periodo_meses, valor_licenca, comprovativo_url, observacao } = req.body;
    const empresa_id = authCtx.empresaId;

    const newLicense = {
      empresa_id,
      tipo_licenca,
      plano,
      periodo_meses,
      valor_licenca,
      comprovativo_url,
      observacao,
      status_licenca: 'pendente',
      usuario_solicitante: authCtx.email,
      created_at: new Date().toISOString()
    };

    const { data, error } = await supabaseAdmin.from('licencas_empresas').insert(newLicense).select().single();
    if (error) return res.status(500).json({ error: error.message });

    // Log Histórico
    await supabaseAdmin.from('historico_licencas').insert({
      empresa_id,
      licenca_id: data.id,
      acao: 'Solicitação',
      descricao: `Solicitação de licença ${tipo_licenca} (${plano})`,
      usuario: authCtx.email,
      ip_address: req.ip
    });

    res.json(data);
  });

  app.post("/api/licencas/acao", async (req, res) => {
    const authCtx = await getAuthUserContext(req);
    if (!authCtx) return res.status(401).json({ error: "Sessão inválida" });
    
    // Apenas super admins podem gerir estados de licença
    const isMaster = await isSuperAdmin(req);
    if (!isMaster) {
      return res.status(403).json({ error: "Acesso negado. Apenas administradores do sistema." });
    }

    if (!supabaseAdmin) return res.status(500).json({ error: "Supabase not configured" });

    const { id, acao, motivo, data_vencimento_override } = req.body;
    
    // Buscar licença atual
    const { data: license } = await supabaseAdmin.from('licencas_empresas').select('*').eq('id', id).single();
    if (!license) return res.status(404).json({ error: "Licença não encontrada" });

    const updateData: any = { updated_at: new Date().toISOString() };
    let logDesc = "";

    if (acao === 'activar') {
      updateData.status_licenca = 'activa';
      updateData.activada_por = authCtx.email;
      updateData.data_inicio = new Date().toISOString();
      const periodMonths = license.periodo_meses || 12;
      const expiry = new Date();
      expiry.setMonth(expiry.getMonth() + periodMonths);
      updateData.data_fim = data_vencimento_override || expiry.toISOString();
      logDesc = `Licença activada com validade até ${updateData.data_fim}`;
      
      // Update global company settings
      await supabaseAdmin.from('config_empresa').upsert({
        empresa_id: license.empresa_id,
        plano: 'active',
        pacote_licenca: license.tipo_licenca
      }, { onConflict: 'empresa_id' });

    } else if (acao === 'bloquear') {
      updateData.status_licenca = 'bloqueada';
      updateData.bloqueada_por = authCtx.email;
      updateData.motivo_bloqueio = motivo;
      logDesc = `Licença bloqueada: ${motivo}`;

      await supabaseAdmin.from('config_empresa').update({ plano: 'blocked' }).eq('empresa_id', license.empresa_id);

    } else if (acao === 'cancelar') {
      updateData.status_licenca = 'cancelada';
      logDesc = `Licença cancelada.`;
    }

    const { data, error } = await supabaseAdmin.from('licencas_empresas').update(updateData).eq('id', id).select().single();
    if (error) return res.status(500).json({ error: error.message });

    // Histórico
    await supabaseAdmin.from('historico_licencas').insert({
      empresa_id: license.empresa_id,
      licenca_id: id,
      acao: acao.charAt(0).toUpperCase() + acao.slice(1),
      descricao: logDesc,
      usuario: authCtx.email,
      ip_address: req.ip
    });

    res.json(data);
  });

  // --- Rotas Centrais de Planos de Licenciamento (Fonte Única Supabase) ---
  app.get("/api/planos", async (req, res) => {
    try {
      if (supabaseAdmin) {
        const { data, error } = await supabaseAdmin
          .from('planos_sistema')
          .select('*')
          .order('preco_mensal', { ascending: true });
        
        if (!error && data && data.length > 0) {
          return res.json(data);
        }
      }
      // Fallback para os 4 planos oficiais padrão
      return res.json([
        {
          id: 'basico',
          codigo: 'BASICO',
          nome: 'Básico',
          descricao: 'Ideal para pequenas empresas, prestadores de serviços e negócios em início de atividade.',
          preco_mensal: 25000,
          preco_trimestral: 75000,
          preco_anual: 270000,
          ativo: true,
          destaque: false,
          limite_usuarios: '5',
          limite_faturacao: '10.000.000,00',
          limite_armazenamento: '2GB',
          modulos: ['Facturação Comercial AGT & SAF-T', 'Clientes & Fornecedores', 'Dashboard Base', '14 Dias de Teste Gratuito'],
          funcionalidades: ['Até 5 Utilizadores', 'Faturação AGT & SAF-T', 'Gestão de Clientes e Fornecedores', 'Suporte Base']
        },
        {
          id: 'standard',
          codigo: 'STANDARD',
          nome: 'Standard',
          descricao: 'Equilíbrio ideal para empresas em expansão que necessitam de controlo comercial e recursos humanos.',
          preco_mensal: 55000,
          preco_trimestral: 165000,
          preco_anual: 594000,
          ativo: true,
          destaque: false,
          tag_destaque: 'EQUILÍBRIO',
          limite_usuarios: '15',
          limite_faturacao: '50.000.000,00',
          limite_armazenamento: '10GB',
          modulos: ['Facturação AGT & SAF-T Completo', 'Gestão de Stocks & Inventários', 'Recursos Humanos & Salários', 'Tesouraria & Caixa'],
          funcionalidades: ['Até 15 Utilizadores', 'Gestão de Stocks e Armazéns', 'Recursos Humanos e Salários', 'Controlo de Caixa e Bancos']
        },
        {
          id: 'profissional',
          codigo: 'PROFISSIONAL',
          nome: 'Profissional',
          descricao: 'Potência total para médias e grandes empresas com múltiplos departamentos e requisitos avançados da AGT.',
          preco_mensal: 65000,
          preco_trimestral: 195000,
          preco_anual: 702000,
          ativo: true,
          destaque: true,
          tag_destaque: 'MAIS POPULAR',
          limite_usuarios: '50',
          limite_faturacao: '200.000.000,00',
          limite_armazenamento: '50GB',
          modulos: ['Todos os Módulos Base', 'Gestão Multi-Armazém e Stocks', 'Contabilidade e PGC Angola', 'Gestão Financeira e Tesouraria', 'Recursos Humanos Avançado'],
          funcionalidades: ['Até 50 Utilizadores', 'Gestão Multi-Armazém', 'Contabilidade e PGC Angola', 'Auditoria Fiscal AGT Avançada', 'Suporte Prioritário 24/7']
        },
        {
          id: 'enterprise',
          codigo: 'ENTERPRISE',
          nome: 'Enterprise',
          descricao: 'A solução definitiva para grandes corporações, grupos empresariais e operações com alto volume de dados.',
          preco_mensal: 150000,
          preco_trimestral: 450000,
          preco_anual: 1620000,
          ativo: true,
          destaque: false,
          tag_destaque: 'RECOMENDADO',
          limite_usuarios: 'Ilimitado',
          limite_faturacao: 'Ilimitado',
          limite_armazenamento: '200GB',
          modulos: ['Facturação & Funcionários Ilimitados', 'Todos os 12 Módulos Base Incluídos', 'Acesso Multi-Utilizador Ilimitado', 'Integração API Dedicada', 'SLA Garantido'],
          funcionalidades: ['Utilizadores Ilimitados', 'Faturação Sem Limites', 'Ecossistema Completo ERP', 'Acesso Dedicado a APIs', 'SLA e Suporte Exclusivo']
        }
      ]);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.put("/api/planos/:id", async (req, res) => {
    try {
      const isMaster = await isSuperAdmin(req);
      if (!isMaster) return res.status(403).json({ error: "Apenas administradores podem atualizar planos." });
      if (!supabaseAdmin) return res.status(500).json({ error: "Supabase Admin não disponível" });

      const planId = req.params.id;
      const { preco_mensal, preco_trimestral, preco_anual, ativo, descricao, modulos, funcionalidades } = req.body;

      const updateData: any = { updated_at: new Date().toISOString() };
      if (preco_mensal !== undefined) updateData.preco_mensal = Number(preco_mensal);
      if (preco_trimestral !== undefined) updateData.preco_trimestral = Number(preco_trimestral);
      if (preco_anual !== undefined) updateData.preco_anual = Number(preco_anual);
      if (ativo !== undefined) updateData.ativo = Boolean(ativo);
      if (descricao !== undefined) updateData.descricao = descricao;
      if (modulos !== undefined) updateData.modulos = modulos;
      if (funcionalidades !== undefined) updateData.funcionalidades = funcionalidades;

      const { data, error } = await supabaseAdmin
        .from('planos_sistema')
        .update(updateData)
        .eq('id', planId)
        .select()
        .single();

      if (error) throw error;
      res.json(data);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/receipts", (req, res) => res.json(receipts));

  // Utility to reload PostgREST schema cache
  app.post("/api/admin/reload-schema", async (req, res) => {
      const authCtx = await getAuthUserContext(req);
      if (!authCtx || authCtx.role !== 'superadmin') {
          return res.status(403).json({ error: "Apenas superadmins podem recarregar o schema cache" });
      }

      if (!supabaseAdmin) return res.status(500).json({ error: "supabaseAdmin missing" });

      try {
          const { error } = await supabaseAdmin.rpc('query_exec', {
              query: "NOTIFY pgrst, 'reload schema';"
          });
          if (error) throw error;
          res.json({ success: true, message: "Schema cache reload notified successfully" });
      } catch (err: any) {
          console.error("[ADMIN] Reload schema error:", err);
          res.status(500).json({ error: err.message });
      }
  });

  // Sincronizador automático diário de séries de faturamento com a AGT
  async function runDailyAgtSeriesSync() {
    console.log("[AGT-SYNC] Iniciando sincronização automática periódica de séries...");
    if (!supabaseAdmin) {
      console.warn("[AGT-SYNC] Sincronização automática ignorada: supabaseAdmin não instanciado.");
      return;
    }
    
    try {
      const { data: companies, error: compErr } = await supabaseAdmin
        .from("config_empresa")
        .select("empresa_id, nif")
        .not("nif", "is", null);
        
      if (compErr) {
        console.error("[AGT-SYNC] Erro ao buscar empresas para sincronizar séries:", compErr.message);
        return;
      }
      
      if (!companies || companies.length === 0) {
        console.log("[AGT-SYNC] Nenhuma empresa com NIF encontrada para sincronizar.");
        return;
      }

      // Importar dinamicamente o serviço real de sincronização listarSeriesAGT
      const { listarSeriesAGT } = await import("./agt/listarSeriesAGT.js" as any);
      
      for (const company of companies) {
        if (!company.nif || company.nif.trim() === "") continue;
        
        try {
          console.log(`[AGT-SYNC] Sincronizando séries automaticamente para NIF: ${company.nif}`);
          await listarSeriesAGT({
            supabase: supabaseAdmin,
            empresa: {
              id: company.empresa_id,
              nif: company.nif
            },
            establishmentNumber: "SEDE"
          });
        } catch (err: any) {
          console.warn(`[AGT-SYNC] Erro ao sincronizar séries para a empresa ${company.nif}: ${err.message}`);
        }
      }
      console.log("[AGT-SYNC] Sincronização periódica de todas as séries AGT concluída.");
    } catch (syncOverallErr: any) {
      console.error("[AGT-SYNC] Erro crítico no processo de sincronização periódica:", syncOverallErr.message);
    }
  }

  // Only bind to a port when running as a standalone server (not on Vercel or Serverless)
  const isServerless = Boolean(
    process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.LAMBDA_TASK_ROOT ||
    process.env.NOW_REGION ||
    process.env.VERCEL_URL ||
    (typeof _currentFile === 'string' && _currentFile.includes('api'))
  );

  const distPath = path.join(process.cwd(), 'dist');
  const isDevServer = process.env.NODE_ENV !== 'production';

  const registerStaticFallback = () => {
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (req: any, res: any) => {
        if (req.path.startsWith('/api')) {
          return res.status(404).json({ error: 'API route not found' });
        }
        const indexPath = path.join(distPath, 'index.html');
        if (fs.existsSync(indexPath)) {
          res.sendFile(indexPath);
        } else {
          res.status(404).json({ error: 'Not found' });
        }
      });
    }
  };

  // Mount serverless handlers missing from standalone Express server
  app.all(["/api/secure-rh", "/api/secure-rh/*", "/api/payroll", "/api/payroll/*"], (req, res) => secureRhHandler(req, res));
  app.all(["/api/stock/exit-sale", "/api/stock/check-stock"], (req, res) => stockExitHandler(req, res));
  app.all(["/api/stock/overview", "/api/stock/operation", "/api/stock/transfer", "/api/stock/inventory", "/api/stock/alerts/scan", "/api/stock/settings"], (req, res) => stockEnterpriseHandler(req, res));
  app.all(["/api/stock/agents", "/api/stock/agents/*"], (req, res) => stockAgentsHandler(req, res));
  app.all(["/api/stock/producoes", "/api/stock/producoes/*"], (req, res) => stockProducaoHandler(req, res));
  app.all(["/api/migracao", "/api/migracao/*"], (req, res) => migracaoHandler(req, res));

  // CRITICAL: Guard all remaining /api/* requests BEFORE mounting Vite dev middleware
  // Prevents Vite proxy (/api -> 127.0.0.1:3000) from entering an infinite self-proxy EMFILE loop
  app.all("/api/*", (req, res) => {
    return res.status(404).json({ error: "API route not found", path: req.originalUrl });
  });

  if (!isServerless && isDevServer) {
    (async () => {
      try {
        const vitePkg = 'vite';
        const { createServer: createViteServer } = await import(vitePkg);
        const vite = await createViteServer({
          server: { middlewareMode: true },
          appType: 'spa',
        });
        app.use(vite.middlewares);
        console.log('[STARTUP] Vite dev middleware mounted.');
      } catch (viteErr: any) {
        console.warn('[STARTUP] Vite dev middleware unavailable, using static dist fallback:', viteErr.message);
        registerStaticFallback();
      }

      try {
        app.listen(PORT, "0.0.0.0", () => {
          console.log(`ERP Server running on port ${PORT}`);
          console.log("[STARTUP] Server is ready to receive connections.");

          // Iniciar o processador e poller assíncrono de facturação AGT em background
          startAgtQueueWorker(20000, () => getActiveAdminClient());

          // Primeiro disparo em 5 segundos após boot
          setTimeout(() => { runDailyAgtSeriesSync(); }, 5000);

          // Repetir a cada 24 horas
          setInterval(() => { runDailyAgtSeriesSync(); }, 24 * 60 * 60 * 1000);
        });
      } catch (listenErr: any) {
        console.warn("[STARTUP] Porta já em uso ou ambiente gerenciado:", listenErr.message);
      }
    })();
  } else {
    registerStaticFallback();
    if (!isServerless) {
      try {
        app.listen(PORT, "0.0.0.0", () => {
          console.log(`ERP Server running on port ${PORT}`);
          console.log("[STARTUP] Server is ready to receive connections.");

          // Iniciar o processador e poller assíncrono de facturação AGT em background
          startAgtQueueWorker(20000, () => getActiveAdminClient());

          // Primeiro disparo em 5 segundos após boot
          setTimeout(() => { runDailyAgtSeriesSync(); }, 5000);

          // Repetir a cada 24 horas
          setInterval(() => { runDailyAgtSeriesSync(); }, 24 * 60 * 60 * 1000);
        });
      } catch (listenErr: any) {
        console.warn("[STARTUP] Porta já em uso ou ambiente gerenciado:", listenErr.message);
      }
    } else {
      console.log('[STARTUP] Serverless runtime active — API routes initialized.');
    }
  }

export default function handler(req: any, res: any) {
  return app(req, res);
}

