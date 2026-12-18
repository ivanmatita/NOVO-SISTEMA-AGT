import { getEnvConfig, setCORS } from '../_env.js';
import { authenticateRequest } from '../_auth.js';

async function getTenantTableCount(table, empresaId, config) {
  try {
    const filter = table === 'empresas' ? `id=eq.${empresaId}` : `empresa_id=eq.${empresaId}`;
    const res = await fetch(`${config.supabaseUrl}/rest/v1/${table}?${filter}&select=id`, {
      method: 'HEAD',
      headers: {
        'apikey': config.serviceRoleKey,
        'Authorization': `Bearer ${config.serviceRoleKey}`,
        'Prefer': 'count=exact'
      }
    });
    const range = res.headers.get('content-range');
    if (range && range.includes('/')) {
      return parseInt(range.split('/')[1], 10) || 0;
    }
    return 0;
  } catch (e) {
    return 0;
  }
}

export default async function handler(req, res) {
  setCORS(res);
  if (req.method === 'OPTIONS') return res.status(200).end();

  const config = getEnvConfig(req);
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);

  if (urlObj.pathname.includes('/stats')) {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated) {
      return res.status(auth.blocked ? 403 : 401).json({ error: auth.message || 'Não autenticado' });
    }
    const requestedEmpresaId = urlObj.searchParams.get('empresa_id') || null;
    if (requestedEmpresaId && !auth.isSuperAdmin && auth.empresa_id && String(requestedEmpresaId) !== String(auth.empresa_id)) {
      return res.status(403).json({ error: 'Acesso negado: violação de isolamento multi-empresa.' });
    }
    const targetEmpresaId = (auth.isSuperAdmin && requestedEmpresaId) ? requestedEmpresaId : auth.empresa_id;
    const activeCfg = auth.resolvedConfig || config;

    if (!targetEmpresaId) {
      return res.status(200).json({
        totalClientes: 0,
        totalProdutos: 0,
        totalEmpresas: 0,
        systemStatus: 'healthy',
        mode: config.environment,
        timestamp: new Date().toISOString()
      });
    }

    try {
      const [clientes, produtos] = await Promise.all([
        getTenantTableCount('clientes', targetEmpresaId, activeCfg),
        getTenantTableCount('produtos', targetEmpresaId, activeCfg)
      ]);

      return res.status(200).json({
        totalClientes: clientes,
        totalProdutos: produtos,
        totalEmpresas: 1,
        systemStatus: 'healthy',
        mode: config.environment,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      return res.status(200).json({
        totalClientes: 0,
        totalProdutos: 0,
        totalEmpresas: 0,
        systemStatus: 'healthy'
      });
    }
  }

  return res.status(200).json({
    status: 'ok',
    mode: config.environment,
    live: true,
    supabaseConfigured: !!config.supabaseUrl,
    timestamp: new Date().toISOString()
  });
}
