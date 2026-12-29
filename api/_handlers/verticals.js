/**
 * api/_handlers/verticals.js
 * Handler Serverless Unificado para Farmácia e Agronegócio (Multi-tenant + Clima Real 18 Províncias Angola).
 */

import crypto from 'node:crypto';
import { getEnvConfig, setCORS } from '../_env.js';
import { authenticateRequest } from '../_auth.js';

export const ANGOLA_PROVINCES_COORDS = [
  { nome: 'Bengo', capital: 'Caxito', lat: -8.5785, lon: 13.6642, zona: 'Litoral Norte / Sub-Húmido' },
  { nome: 'Benguela', capital: 'Benguela', lat: -12.5763, lon: 13.4055, zona: 'Litoral Centro / Semi-Árido' },
  { nome: 'Bié', capital: 'Cuito', lat: -12.3833, lon: 16.9333, zona: 'Planalto Central / Húmido' },
  { nome: 'Cabinda', capital: 'Cabinda', lat: -5.5500, lon: 12.2000, zona: 'Tropical Húmido Equatorial' },
  { nome: 'Cuando Cubango', capital: 'Menongue', lat: -14.6585, lon: 17.6910, zona: 'Sudeste / Savana Seca' },
  { nome: 'Cuanza Norte', capital: 'Ndalatando', lat: -9.2978, lon: 14.9116, zona: 'Sub-Planalto / Café' },
  { nome: 'Cuanza Sul', capital: 'Sumbe', lat: -11.2061, lon: 13.8437, zona: 'Litoral & Encosta Centro' },
  { nome: 'Cunene', capital: 'Ondjiva', lat: -17.0667, lon: 15.7333, zona: 'Sul / Semi-Árido Pastoril' },
  { nome: 'Huambo', capital: 'Huambo', lat: -12.7761, lon: 15.7392, zona: 'Planalto Central / Cereais' },
  { nome: 'Huíla', capital: 'Lubango', lat: -14.9172, lon: 13.4925, zona: 'Planalto Sul / Hortofrutícola' },
  { nome: 'Luanda', capital: 'Luanda', lat: -8.8390, lon: 13.2894, zona: 'Litoral / Metropolitano' },
  { nome: 'Lunda Norte', capital: 'Dundo', lat: -7.3800, lon: 20.8347, zona: 'Nordeste / Tropical Húmido' },
  { nome: 'Lunda Sul', capital: 'Saurimo', lat: -9.6608, lon: 20.3916, zona: 'Leste / Savana Húmida' },
  { nome: 'Malanje', capital: 'Malanje', lat: -9.5402, lon: 16.3410, zona: 'Planalto Norte / Mandioca & Milho' },
  { nome: 'Moxico', capital: 'Luena', lat: -11.7833, lon: 19.9167, zona: 'Leste / Bacia Zambeze' },
  { nome: 'Namibe', capital: 'Moçâmedes', lat: -15.1961, lon: 12.1522, zona: 'Litoral Desértico / Oásis' },
  { nome: 'Uíge', capital: 'Uíge', lat: -7.6087, lon: 15.0613, zona: 'Norte / Tropical Café & Cacao' },
  { nome: 'Zaire', capital: 'Mbanza Kongo', lat: -6.2670, lon: 14.2401, zona: 'Norte / Sub-Equatorial' },
];

let weatherCache = { ts: 0, data: null };

export async function fetchAngolaLiveWeather() {
  const now = Date.now();
  if (weatherCache.data && now - weatherCache.ts < 10 * 60 * 1000) {
    return weatherCache.data;
  }

  const lats = ANGOLA_PROVINCES_COORDS.map(p => p.lat).join(',');
  const lons = ANGOLA_PROVINCES_COORDS.map(p => p.lon).join(',');
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,rain,weather_code,cloud_cover,surface_pressure,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,uv_index_max&forecast_days=3&timezone=Africa%2FLuanda`;

  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) {
    throw new Error(`Open-Meteo HTTP ${r.status}`);
  }
  const raw = await r.json();
  const list = Array.isArray(raw) ? raw : [raw];

  const mapped = ANGOLA_PROVINCES_COORDS.map((prov, idx) => {
    const item = list[idx] || {};
    const cur = item.current || {};
    const daily = item.daily || {};
    return {
      provincia: prov.nome,
      capital: prov.capital,
      zona: prov.zona,
      latitude: prov.lat,
      longitude: prov.lon,
      temperatura_c: cur.temperature_2m ?? null,
      sensacao_c: cur.apparent_temperature ?? null,
      humidade_pct: cur.relative_humidity_2m ?? null,
      precipitacao_mm: cur.precipitation ?? 0,
      chuva_mm: cur.rain ?? 0,
      nuvens_pct: cur.cloud_cover ?? null,
      pressao_hpa: cur.surface_pressure ?? null,
      vento_kmh: cur.wind_speed_10m ?? null,
      weather_code: cur.weather_code ?? 0,
      temp_max_c: Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max[0] : null,
      temp_min_c: Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min[0] : null,
      chuva_prev_3dias_mm: Array.isArray(daily.precipitation_sum)
        ? Math.round(daily.precipitation_sum.reduce((s, v) => s + Number(v || 0), 0) * 10) / 10
        : 0,
      uv_max: Array.isArray(daily.uv_index_max) ? daily.uv_index_max[0] : null,
      atualizado_em: cur.time || new Date().toISOString(),
      fonte: 'Open-Meteo Live'
    };
  });

  const payload = { updatedAt: new Date().toISOString(), source: 'Open-Meteo Live', provinces: mapped };
  weatherCache = { ts: now, data: payload };
  return payload;
}

const FARMACIA_TABLES = {
  medicamentos: 'farmacia_medicamentos',
  lotes: 'farmacia_lotes',
  receitas: 'farmacia_receitas',
  dispensacoes: 'farmacia_dispensacoes',
  devolucoes: 'farmacia_devolucoes',
  transferencias: 'farmacia_transferencias',
  inventarios: 'farmacia_inventarios',
  configuracoes: 'farmacia_configuracoes',
  produtos: 'produtos',
  movimentacoes: 'movimentacoes_stock',
  ext: 'documentos_empresa',
};

const AGRO_TABLES = {
  fazendas: 'agro_fazendas',
  culturas: 'agro_culturas',
  animais: 'agro_animais',
  insumos: 'agro_insumos',
  vendas: 'agro_vendas_agro',
  maquinaria: 'agro_maquinaria',
  custos: 'agro_custos',
  ext: 'documentos_empresa',
};

const STAND_TABLES = {
  veiculos: 'stand_veiculos',
  importacoes: 'stand_processos_importacao',
  custos: 'stand_custos_veiculo',
  oficina: 'stand_oficina_ordens',
  oficina_itens: 'stand_oficina_itens',
  rentacar: 'stand_rentacar_reservas',
  seguros: 'stand_seguros',
  ocorrencias: 'stand_ocorrencias',
  manutencao: 'stand_manutencao',
  pecas: 'stand_pecas',
  ivm: 'ivm_registos',
};

const STAND_SOFT_DELETE = new Set(['veiculos', 'importacoes']);

export default async function handler(req, res) {
  setCORS(res);
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const config = getEnvConfig(req);
    const parsedUrl = new URL(req.url || '', `http://${req.headers?.host || 'localhost'}`);
    const pathname = parsedUrl.pathname;

    // Clima em tempo real das 18 províncias de Angola (não altera banco; leitura pública meteorológica ou autenticada)
    if (pathname === '/api/agro/weather' && req.method === 'GET') {
      try {
        const weather = await fetchAngolaLiveWeather();
        return res.status(200).json(weather);
      } catch (wErr) {
        return res.status(502).json({ error: wErr?.message || 'Falha ao consultar serviço meteorológico' });
      }
    }

    const auth = await authenticateRequest(req);
    if (!auth.authenticated) {
      return res.status(401).json({ error: auth.message || 'Não autenticado' });
    }

    const explicitEid = parsedUrl.searchParams.get('empresa_id') || req.headers?.['x-target-empresa-id'] || req.body?.empresa_id;
    if (!auth.isSuperAdmin && explicitEid && auth.empresa_id && String(explicitEid) !== String(auth.empresa_id)) {
      return res.status(403).json({ error: 'Acesso negado: violação de isolamento multi-empresa.' });
    }
    let empresaId = auth.isSuperAdmin && explicitEid ? String(explicitEid) : (auth.empresa_id ? String(auth.empresa_id) : '');

    if (!empresaId && auth.user?.id) {
      const empLookup = await fetch(
        `${config.supabaseUrl}/rest/v1/empresas?auth_user_id=eq.${auth.user.id}&select=id&limit=1`,
        { headers: { apikey: config.serviceRoleKey, Authorization: `Bearer ${config.serviceRoleKey}` } }
      );
      const emps = await empLookup.json().catch(() => []);
      if (Array.isArray(emps) && emps[0]?.id) empresaId = String(emps[0].id);
    }

    if (!empresaId) {
      return res.status(400).json({ error: 'empresa_id não identificado.' });
    }

    const headers = {
      apikey: config.serviceRoleKey,
      Authorization: `Bearer ${config.serviceRoleKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation'
    };

    const sbFetch = async (url, init = {}) => {
      const r = await fetch(url, { ...init, headers: { ...headers, ...(init.headers || {}) } });
      const data = await r.json().catch(() => null);
      if (!r.ok) throw new Error(data?.message || data?.error || `Erro Supabase HTTP ${r.status}`);
      return data;
    };

    // ─── FARMÁCIA ──────────────────────────────────────────────────────────
    if (pathname.startsWith('/api/farmacia')) {
      const sub = pathname.replace(/^\/api\/farmacia\/?/, '');
      const parts = sub.split('/').filter(Boolean);
      const resource = parts[0] || '';
      const recordId = parts[1] || '';

      if (resource === 'all' && req.method === 'GET') {
        const [
          configData, medicamentos, lotes, receitas, dispensacoes,
          devolucoes, transferencias, inventarios, produtos, extDocs, vendasDocs
        ] = await Promise.all([
          sbFetch(`${config.supabaseUrl}/rest/v1/farmacia_configuracoes?empresa_id=eq.${empresaId}&limit=1`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/farmacia_medicamentos?empresa_id=eq.${empresaId}`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/farmacia_lotes?empresa_id=eq.${empresaId}&order=data_validade.asc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/farmacia_receitas?empresa_id=eq.${empresaId}&order=data_emissao.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/farmacia_dispensacoes?empresa_id=eq.${empresaId}&order=data_dispensa.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/farmacia_devolucoes?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/farmacia_transferencias?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/farmacia_inventarios?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/produtos?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${empresaId}&tipo=like.farmacia_*&order=created_at.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/documentos_emitidos?empresa_id=eq.${empresaId}&deleted_at=is.null&order=created_at.desc&limit=200`).catch(() => []),
        ]);
        return res.status(200).json({
          configuracao: Array.isArray(configData) && configData[0] ? configData[0] : null,
          medicamentos: Array.isArray(medicamentos) ? medicamentos : [],
          lotes: Array.isArray(lotes) ? lotes : [],
          receitas: Array.isArray(receitas) ? receitas : [],
          dispensacoes: Array.isArray(dispensacoes) ? dispensacoes : [],
          devolucoes: Array.isArray(devolucoes) ? devolucoes : [],
          transferencias: Array.isArray(transferencias) ? transferencias : [],
          inventarios: Array.isArray(inventarios) ? inventarios : [],
          produtos: Array.isArray(produtos) ? produtos : [],
          extDocs: Array.isArray(extDocs) ? extDocs : [],
          vendasDocs: Array.isArray(vendasDocs) ? vendasDocs : [],
        });
      }

      const tableName = FARMACIA_TABLES[resource];
      if (!tableName) return res.status(404).json({ error: `Recurso farmácia desconhecido: ${resource}` });

      if (req.method === 'GET') {
        const extra = resource === 'ext' ? '&tipo=like.farmacia_*' : '';
        const rows = await sbFetch(`${config.supabaseUrl}/rest/v1/${tableName}?empresa_id=eq.${empresaId}${extra}&order=created_at.desc`);
        return res.status(200).json(Array.isArray(rows) ? rows : []);
      }
      if (req.method === 'POST') {
        const body = { ...(req.body || {}), empresa_id: empresaId };
        if (resource === 'ext' && (!body.tipo || !String(body.tipo).startsWith('farmacia_'))) body.tipo = 'farmacia_registo';
        if (resource !== 'ext' && !body.id) body.id = crypto.randomUUID();
        if (!body.created_at) body.created_at = new Date().toISOString();
        const ins = await sbFetch(`${config.supabaseUrl}/rest/v1/${tableName}`, { method: 'POST', body: JSON.stringify(body) });
        return res.status(200).json(Array.isArray(ins) ? ins[0] : ins);
      }
      if (req.method === 'PUT' || req.method === 'PATCH') {
        if (!recordId) return res.status(400).json({ error: 'ID obrigatório' });
        const body = { ...(req.body || {}), updated_at: new Date().toISOString() };
        delete body.id;
        delete body.empresa_id;
        const upd = await sbFetch(`${config.supabaseUrl}/rest/v1/${tableName}?id=eq.${encodeURIComponent(recordId)}&empresa_id=eq.${empresaId}`, { method: 'PATCH', body: JSON.stringify(body) });
        return res.status(200).json(Array.isArray(upd) && upd[0] ? upd[0] : { id: recordId, ...body });
      }
      if (req.method === 'DELETE') {
        if (!recordId) return res.status(400).json({ error: 'ID obrigatório' });
        await sbFetch(`${config.supabaseUrl}/rest/v1/${tableName}?id=eq.${encodeURIComponent(recordId)}&empresa_id=eq.${empresaId}`, { method: 'DELETE' });
        return res.status(200).json({ success: true });
      }
    }

    // ─── AGRONEGÓCIO ───────────────────────────────────────────────────────
    if (pathname.startsWith('/api/agro')) {
      const sub = pathname.replace(/^\/api\/agro\/?/, '');
      const parts = sub.split('/').filter(Boolean);
      const resource = parts[0] || '';
      const recordId = parts[1] || '';

      if (resource === 'all' && req.method === 'GET') {
        const year = parsedUrl.searchParams.get('year') || String(new Date().getFullYear());
        const [fazendas, culturas, animais, insumos, vendas, maquinaria, custos, extDocs] = await Promise.all([
          sbFetch(`${config.supabaseUrl}/rest/v1/agro_fazendas?empresa_id=eq.${empresaId}&deleted_at=is.null&order=nome.asc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/agro_culturas?empresa_id=eq.${empresaId}&deleted_at=is.null&order=created_at.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/agro_animais?empresa_id=eq.${empresaId}&deleted_at=is.null&order=created_at.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/agro_insumos?empresa_id=eq.${empresaId}&deleted_at=is.null&order=nome.asc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/agro_vendas_agro?empresa_id=eq.${empresaId}&deleted_at=is.null&data_venda=gte.${year}-01-01&data_venda=lte.${year}-12-31T23:59:59&order=data_venda.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/agro_maquinaria?empresa_id=eq.${empresaId}&deleted_at=is.null&order=nome.asc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/agro_custos?empresa_id=eq.${empresaId}&deleted_at=is.null&data_custo=gte.${year}-01-01&data_custo=lte.${year}-12-31T23:59:59&order=data_custo.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/documentos_empresa?empresa_id=eq.${empresaId}&tipo=like.agro_*&order=created_at.desc`).catch(() => []),
        ]);
        return res.status(200).json({
          fazendas: Array.isArray(fazendas) ? fazendas : [],
          culturas: Array.isArray(culturas) ? culturas : [],
          animais: Array.isArray(animais) ? animais : [],
          insumos: Array.isArray(insumos) ? insumos : [],
          vendas: Array.isArray(vendas) ? vendas : [],
          maquinaria: Array.isArray(maquinaria) ? maquinaria : [],
          custos: Array.isArray(custos) ? custos : [],
          extDocs: Array.isArray(extDocs) ? extDocs : [],
        });
      }

      const tableName = AGRO_TABLES[resource];
      if (!tableName) return res.status(404).json({ error: `Recurso agro desconhecido: ${resource}` });

      if (req.method === 'GET') {
        const extra = resource === 'ext' ? '&tipo=like.agro_*' : '&deleted_at=is.null';
        const rows = await sbFetch(`${config.supabaseUrl}/rest/v1/${tableName}?empresa_id=eq.${empresaId}${extra}&order=created_at.desc`);
        return res.status(200).json(Array.isArray(rows) ? rows : []);
      }
      if (req.method === 'POST') {
        const body = { ...(req.body || {}), empresa_id: empresaId };
        if (resource === 'ext' && (!body.tipo || !String(body.tipo).startsWith('agro_'))) body.tipo = 'agro_registo';
        if (resource !== 'ext' && !body.id) body.id = crypto.randomUUID();
        if (!body.created_at) body.created_at = new Date().toISOString();
        const ins = await sbFetch(`${config.supabaseUrl}/rest/v1/${tableName}`, { method: 'POST', body: JSON.stringify(body) });
        return res.status(200).json(Array.isArray(ins) ? ins[0] : ins);
      }
      if (req.method === 'PUT' || req.method === 'PATCH') {
        if (!recordId) return res.status(400).json({ error: 'ID obrigatório' });
        const body = { ...(req.body || {}), updated_at: new Date().toISOString() };
        delete body.id;
        delete body.empresa_id;
        const upd = await sbFetch(`${config.supabaseUrl}/rest/v1/${tableName}?id=eq.${encodeURIComponent(recordId)}&empresa_id=eq.${empresaId}`, { method: 'PATCH', body: JSON.stringify(body) });
        return res.status(200).json(Array.isArray(upd) && upd[0] ? upd[0] : { id: recordId, ...body });
      }
      if (req.method === 'DELETE') {
        if (!recordId) return res.status(400).json({ error: 'ID obrigatório' });
        if (resource === 'ext') {
          await sbFetch(`${config.supabaseUrl}/rest/v1/${tableName}?id=eq.${encodeURIComponent(recordId)}&empresa_id=eq.${empresaId}`, { method: 'DELETE' });
        } else {
          await sbFetch(`${config.supabaseUrl}/rest/v1/${tableName}?id=eq.${encodeURIComponent(recordId)}&empresa_id=eq.${empresaId}`, { method: 'PATCH', body: JSON.stringify({ deleted_at: new Date().toISOString() }) });
        }
        return res.status(200).json({ success: true });
      }
    }

    // ─── STAND AUTOMÓVEL ───────────────────────────────────────────────────
    if (pathname.startsWith('/api/stand')) {
      const sub = pathname.replace(/^\/api\/stand\/?/, '');
      const parts = sub.split('/').filter(Boolean);
      const resource = parts[0] || '';
      const recordId = parts[1] || '';

      if (resource === 'all' && req.method === 'GET') {
        const [
          veiculos, processos, custos, oficinaOrdens, oficinaItens,
          reservas, seguros, ocorrencias, manutencoes, pecas, ivmRegistos
        ] = await Promise.all([
          sbFetch(`${config.supabaseUrl}/rest/v1/stand_veiculos?empresa_id=eq.${empresaId}&deleted_at=is.null&order=created_at.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/stand_processos_importacao?empresa_id=eq.${empresaId}&deleted_at=is.null&order=created_at.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/stand_custos_veiculo?empresa_id=eq.${empresaId}&order=data_custo.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/stand_oficina_ordens?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/stand_oficina_itens?empresa_id=eq.${empresaId}`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/stand_rentacar_reservas?empresa_id=eq.${empresaId}&order=data_inicio.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/stand_seguros?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/stand_ocorrencias?empresa_id=eq.${empresaId}&order=data_ocorrencia.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/stand_manutencao?empresa_id=eq.${empresaId}&order=data_manutencao.desc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/stand_pecas?empresa_id=eq.${empresaId}&order=nome.asc`).catch(() => []),
          sbFetch(`${config.supabaseUrl}/rest/v1/ivm_registos?empresa_id=eq.${empresaId}&order=created_at.desc`).catch(() => []),
        ]);
        return res.status(200).json({
          veiculos: Array.isArray(veiculos) ? veiculos : [],
          processos: Array.isArray(processos) ? processos : [],
          custos: Array.isArray(custos) ? custos : [],
          oficinaOrdens: Array.isArray(oficinaOrdens) ? oficinaOrdens : [],
          oficinaItens: Array.isArray(oficinaItens) ? oficinaItens : [],
          reservas: Array.isArray(reservas) ? reservas : [],
          seguros: Array.isArray(seguros) ? seguros : [],
          ocorrencias: Array.isArray(ocorrencias) ? ocorrencias : [],
          manutencoes: Array.isArray(manutencoes) ? manutencoes : [],
          pecas: Array.isArray(pecas) ? pecas : [],
          ivmRegistos: Array.isArray(ivmRegistos) ? ivmRegistos : [],
        });
      }

      const tableName = STAND_TABLES[resource];
      if (!tableName) return res.status(404).json({ error: `Recurso stand desconhecido: ${resource}` });

      if (req.method === 'GET') {
        const extra = STAND_SOFT_DELETE.has(resource) ? '&deleted_at=is.null' : '';
        const rows = await sbFetch(`${config.supabaseUrl}/rest/v1/${tableName}?empresa_id=eq.${empresaId}${extra}&order=created_at.desc`);
        return res.status(200).json(Array.isArray(rows) ? rows : []);
      }
      if (req.method === 'POST') {
        const body = { ...(req.body || {}), empresa_id: empresaId };
        if (!body.id) body.id = crypto.randomUUID();
        if (!body.created_at) body.created_at = new Date().toISOString();
        const ins = await sbFetch(`${config.supabaseUrl}/rest/v1/${tableName}`, { method: 'POST', body: JSON.stringify(body) });
        return res.status(200).json(Array.isArray(ins) ? ins[0] : ins);
      }
      if (req.method === 'PUT' || req.method === 'PATCH') {
        if (!recordId) return res.status(400).json({ error: 'ID obrigatório' });
        const body = { ...(req.body || {}) };
        delete body.id;
        delete body.empresa_id;
        const upd = await sbFetch(`${config.supabaseUrl}/rest/v1/${tableName}?id=eq.${encodeURIComponent(recordId)}&empresa_id=eq.${empresaId}`, { method: 'PATCH', body: JSON.stringify(body) });
        return res.status(200).json(Array.isArray(upd) && upd[0] ? upd[0] : { id: recordId, ...body });
      }
      if (req.method === 'DELETE') {
        if (!recordId) return res.status(400).json({ error: 'ID obrigatório' });
        if (STAND_SOFT_DELETE.has(resource)) {
          await sbFetch(`${config.supabaseUrl}/rest/v1/${tableName}?id=eq.${encodeURIComponent(recordId)}&empresa_id=eq.${empresaId}`, { method: 'PATCH', body: JSON.stringify({ deleted_at: new Date().toISOString() }) });
        } else {
          await sbFetch(`${config.supabaseUrl}/rest/v1/${tableName}?id=eq.${encodeURIComponent(recordId)}&empresa_id=eq.${empresaId}`, { method: 'DELETE' });
        }
        return res.status(200).json({ success: true });
      }
    }

    return res.status(404).json({ error: 'Rota não encontrada' });
  } catch (err) {
    console.error('[api/verticals] Erro:', err);
    return res.status(500).json({ error: err?.message || 'Erro interno no servidor' });
  }
}
