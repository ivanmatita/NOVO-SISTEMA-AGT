/**
 * api/_billingControl.js
 * Motor unificado e transacional de cálculo de volume de faturação por licença,
 * verificação de limites oficiais e registo idempotente de alertas (80%, 90%, 100%).
 */

export const OFFICIAL_PLAN_CATALOG = [
  {
    id: 'basico',
    codigo: 'BASICO',
    nome: 'Básico',
    ordem: 1,
    preco_mensal: 25000,
    preco_trimestral: 75000,
    preco_anual: 270000,
    limite_usuarios: 5,
    limite_faturacao_num: 10000000,
    limite_faturacao: '10.000.000,00',
    descricao: 'Ideal para pequenas empresas e serviços em início de atividade.',
    condicoes: 'Até 5 utilizadores • Volume máximo de faturação: 10.000.000,00 AOA no período contratado.'
  },
  {
    id: 'standard',
    codigo: 'STANDARD',
    nome: 'Standard',
    ordem: 2,
    preco_mensal: 55000,
    preco_trimestral: 165000,
    preco_anual: 594000,
    limite_usuarios: 15,
    limite_faturacao_num: 50000000,
    limite_faturacao: '50.000.000,00',
    descricao: 'Equilíbrio para empresas em expansão com controlo comercial e RH.',
    condicoes: 'Até 15 utilizadores • Volume máximo de faturação: 50.000.000,00 AOA no período contratado.'
  },
  {
    id: 'profissional',
    codigo: 'PROFISSIONAL',
    nome: 'Profissional',
    ordem: 3,
    preco_mensal: 65000,
    preco_trimestral: 195000,
    preco_anual: 702000,
    limite_usuarios: 50,
    limite_faturacao_num: 200000000,
    limite_faturacao: '200.000.000,00',
    descricao: 'Potência total para médias e grandes empresas com requisitos avançados AGT.',
    condicoes: 'Até 50 utilizadores • Volume máximo de faturação: 200.000.000,00 AOA no período contratado.'
  },
  {
    id: 'enterprise',
    codigo: 'ENTERPRISE',
    nome: 'Enterprise',
    ordem: 4,
    preco_mensal: 150000,
    preco_trimestral: 450000,
    preco_anual: 1620000,
    limite_usuarios: null,
    limite_faturacao_num: null,
    limite_faturacao: 'Ilimitado',
    descricao: 'Solução definitiva para grupos empresariais e alto volume de operações.',
    condicoes: 'Utilizadores e volume de faturação ilimitados no período.'
  }
];

export function normalizeOfficialPlanName(raw) {
  if (!raw) return 'Sem Plano';
  const s = String(raw).trim().toLowerCase();
  if (s.includes('trial') || s.includes('teste') || s.includes('em_teste')) return 'Trial / Teste';
  if (s.includes('basic') || s.includes('básic') || s.includes('light') || s.includes('start')) return 'Básico';
  if (s.includes('stand') || s.includes('soft') || s.includes('med')) return 'Standard';
  if (s.includes('enter') || s.includes('plat') || s.includes('corp')) return 'Enterprise';
  if (s.includes('prof') || s.includes('silv') || s.includes('gold') || s.includes('pro') || s.includes('avanc')) return 'Profissional';
  return String(raw).trim();
}

export function parseBillingLimit(rawLimit) {
  if (rawLimit === null || rawLimit === undefined || rawLimit === '') return null;
  if (typeof rawLimit === 'number') return Number.isFinite(rawLimit) && rawLimit > 0 ? rawLimit : null;
  const s = String(rawLimit).trim().toLowerCase();
  if (!s || s.includes('ilimit') || s.includes('unlimit') || s === '0' || s === 'null') return null;
  // Formatos: "10.000.000,00" ou "10000000" ou "10,000,000.00"
  let cleaned = s.replace(/\s+/g, '').replace(/[^0-9.,]/g, '');
  if (!cleaned) return null;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    // Decide separador decimal pelo último sinal
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    const parts = cleaned.split(',');
    cleaned = parts[parts.length - 1].length === 2 ? cleaned.replace(',', '.') : cleaned.replace(/,/g, '');
  } else if ((cleaned.match(/\./g) || []).length > 1) {
    cleaned = cleaned.replace(/\./g, '');
  }
  const num = Number(cleaned);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export function mergeOfficialCatalog(dbPlans = []) {
  const byName = new Map(OFFICIAL_PLAN_CATALOG.map(p => [p.nome.toLowerCase(), { ...p }]));
  for (const row of (Array.isArray(dbPlans) ? dbPlans : [])) {
    const normName = normalizeOfficialPlanName(row.nome || row.codigo || row.id);
    const key = normName.toLowerCase();
    const base = byName.get(key);
    if (base) {
      const parsedDbLimit = parseBillingLimit(row.limite_faturacao);
      const dbIsUnlimited = String(row.limite_faturacao || '').toLowerCase().includes('ilimit');
      byName.set(key, {
        ...base,
        preco_mensal: Number(row.preco_mensal ?? base.preco_mensal),
        preco_trimestral: Number(row.preco_trimestral ?? base.preco_trimestral),
        preco_anual: Number(row.preco_anual ?? base.preco_anual),
        limite_faturacao_num: dbIsUnlimited ? null : (parsedDbLimit ?? base.limite_faturacao_num),
        limite_faturacao: row.limite_faturacao || base.limite_faturacao,
        limite_usuarios: row.limite_usuarios === 'Ilimitado' ? null : (Number(row.limite_usuarios) || base.limite_usuarios),
        descricao: row.descricao || base.descricao
      });
    }
  }
  return Array.from(byName.values()).sort((a, b) => a.ordem - b.ordem);
}

export function resolvePlanSpec(rawPlanName, rawStatusLicenca, catalog = OFFICIAL_PLAN_CATALOG) {
  const norm = normalizeOfficialPlanName(rawPlanName);
  const stLower = String(rawStatusLicenca || '').toLowerCase();
  const isTrial = norm === 'Trial / Teste' || stLower.includes('trial') || stLower.includes('teste');
  if (isTrial) {
    const basico = catalog.find(p => p.id === 'basico') || OFFICIAL_PLAN_CATALOG[0];
    return {
      ...basico,
      nome_exibicao: 'Trial / Teste (Limite Básico)',
      is_trial: true,
      ordem: 0
    };
  }
  const found = catalog.find(p => p.nome.toLowerCase() === norm.toLowerCase());
  if (found) return { ...found, nome_exibicao: found.nome, is_trial: false };
  const prof = catalog.find(p => p.id === 'profissional') || OFFICIAL_PLAN_CATALOG[2];
  return { ...prof, nome_exibicao: norm || prof.nome, is_trial: false };
}

export function getHigherPlansFor(rawPlanName, rawStatusLicenca, catalog = OFFICIAL_PLAN_CATALOG) {
  const current = resolvePlanSpec(rawPlanName, rawStatusLicenca, catalog);
  return catalog.filter(p => p.ordem > (current.ordem ?? 0));
}

export function resolvePlanPrice(planSpec, modalidade = 'Mensal') {
  if (!planSpec) return 0;
  const mod = String(modalidade || 'Mensal').toLowerCase();
  if (mod.includes('anual')) return Number(planSpec.preco_anual || 0);
  if (mod.includes('trimes')) return Number(planSpec.preco_trimestral || 0);
  return Number(planSpec.preco_mensal || 0);
}

export function normalizeDocTypeCode(doc) {
  const raw = String(doc?.tipo_documento || doc?.document_type || doc?.type || doc?.doc_type || '').trim().toUpperCase();
  if (raw === 'FATURA' || raw === 'FT') return 'FT';
  if (raw === 'FATURA RECIBO' || raw === 'FATURA-RECIBO' || raw === 'FR') return 'FR';
  if (raw === 'FATURA SIMPLIFICADA' || raw === 'FS') return 'FS';
  if (raw === 'VENDA A DINHEIRO' || raw === 'VD') return 'VD';
  if (raw === 'NOTA DE CRÉDITO' || raw === 'NOTA DE CREDITO' || raw === 'NC') return 'NC';
  if (raw === 'NOTA DE DÉBITO' || raw === 'NOTA DE DEBITO' || raw === 'ND') return 'ND';
  if (raw === 'FATURA PROFORMA' || raw === 'FATURA-PROFORMA' || raw === 'PROFORMA' || raw === 'FP' || raw === 'PP') return 'FP';
  if (raw === 'RECIBO' || raw === 'RC') return 'RC';
  if (raw === 'ORÇAMENTO' || raw === 'ORCAMENTO' || raw === 'OR') return 'OR';
  if (raw === 'PROPOSTA COMERCIAL' || raw === 'PC') return 'PC';
  if (raw === 'GUIA DE TRANSPORTE' || raw === 'GT') return 'GT';
  if (raw === 'GUIA DE REMESSA' || raw === 'GR') return 'GR';
  if (raw === 'CONSULTA DE MESA' || raw === 'CM') return 'CM';
  return raw;
}

const INCLUDED_BILLING_TYPES = new Set(['FT', 'FR', 'ND', 'FS', 'VD']);
const CREDIT_NOTE_TYPES = new Set(['NC']);

export function isBillingDocumentIncluded(doc) {
  if (!doc) return false;
  if (doc.is_draft === true) return false;
  const est = String(doc.estado || doc.status || '').trim().toLowerCase();
  if (est === 'anulado' || est === 'anulled' || est === 'cancelado' || est === 'rascunho' || doc.documento_anulado === true) {
    return false;
  }
  const abbr = normalizeDocTypeCode(doc);
  return INCLUDED_BILLING_TYPES.has(abbr) || CREDIT_NOTE_TYPES.has(abbr);
}

export function resolveLicensePeriodBounds(companyRow, licenseRow) {
  const st = String(licenseRow?.status_licenca || licenseRow?.estado || companyRow?.status_licenca || '').toLowerCase();
  const rawPlano = licenseRow?.plano || licenseRow?.tipo_plano || companyRow?.plano || '';
  const isTrial = st.includes('trial') || st.includes('teste') || String(rawPlano).toLowerCase().includes('trial');

  const rawStart = isTrial
    ? (licenseRow?.trial_inicio || companyRow?.trial_inicio || licenseRow?.data_inicio || companyRow?.created_at || null)
    : (licenseRow?.data_inicio || companyRow?.data_aprovacao || licenseRow?.trial_inicio || companyRow?.created_at || null);
  const rawEnd = isTrial
    ? (licenseRow?.trial_fim || companyRow?.trial_fim || licenseRow?.data_fim || licenseRow?.data_validade || companyRow?.data_expiracao_licenca || null)
    : (licenseRow?.data_fim || licenseRow?.data_validade || licenseRow?.data_expiracao || companyRow?.data_expiracao_licenca || null);

  const now = new Date();
  let start = rawStart ? new Date(rawStart) : new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
  if (isNaN(start.getTime())) start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);

  let end = rawEnd ? new Date(rawEnd) : null;
  if (end && isNaN(end.getTime())) end = null;
  if (end) {
    end = new Date(end.getFullYear(), end.getMonth(), end.getDate(), 23, 59, 59, 999);
  }

  return {
    start,
    end,
    periodKey: start.toISOString().slice(0, 10)
  };
}

export function calculateCompanyBillingFromDocs({
  companyRow = null,
  licenseRow = null,
  docs = [],
  catalog = OFFICIAL_PLAN_CATALOG,
  now = new Date(),
  pendingDocumentTotal = 0
}) {
  const planRaw = licenseRow?.plano || licenseRow?.tipo_plano || licenseRow?.tipo_licenca || companyRow?.plano;
  const statusRaw = licenseRow?.status_licenca || licenseRow?.estado || companyRow?.status_licenca || 'pendente';
  const planSpec = resolvePlanSpec(planRaw, statusRaw, catalog);
  const { start: periodStart, end: periodEnd, periodKey } = resolveLicensePeriodBounds(companyRow, licenseRow);

  const curYear = now.getFullYear();
  const curMonth = now.getMonth();
  const thirtyDaysAgoMs = now.getTime() - 30 * 24 * 60 * 60 * 1000;

  let monthRaw = 0;
  let yearRaw = 0;
  let periodRaw = 0;
  let validCount = 0;
  let creditNotesCount = 0;
  let voidedCount = 0;
  let recent30DaysCount = 0;
  let lastEmissionDate = null;

  const seenKeys = new Set();

  for (const d of (Array.isArray(docs) ? docs : [])) {
    if (!d) continue;
    const dedupeKey = d.id
      ? `id:${d.id}`
      : (d.numero_documento ? `num:${normalizeDocTypeCode(d)}:${d.numero_documento}` : null);
    if (dedupeKey) {
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
    }

    const est = String(d.estado || d.status || '').trim().toLowerCase();
    if (est === 'anulado' || est === 'anulled' || est === 'cancelado' || d.documento_anulado === true) {
      voidedCount++;
      continue;
    }
    if (d.is_draft === true || est === 'rascunho') continue;

    const abbr = normalizeDocTypeCode(d);
    const isPositive = INCLUDED_BILLING_TYPES.has(abbr);
    const isNC = CREDIT_NOTE_TYPES.has(abbr);
    if (!isPositive && !isNC) continue;

    const rawAmount = Math.abs(Number(d.total ?? d.valor_total ?? d.total_geral ?? 0) || 0);
    const signedAmount = isNC ? -rawAmount : rawAmount;

    const dt = new Date(d.data_emissao || d.created_at || now.toISOString());
    if (isNaN(dt.getTime())) continue;

    if (isNC) creditNotesCount++;
    else {
      validCount++;
      if (!lastEmissionDate || dt.getTime() > lastEmissionDate.getTime()) {
        lastEmissionDate = dt;
      }
      if (dt.getTime() >= thirtyDaysAgoMs) {
        recent30DaysCount++;
      }
    }

    if (dt.getFullYear() === curYear) {
      yearRaw += signedAmount;
      if (dt.getMonth() === curMonth) {
        monthRaw += signedAmount;
      }
    }

    if (dt.getTime() >= periodStart.getTime() && (!periodEnd || dt.getTime() <= periodEnd.getTime())) {
      periodRaw += signedAmount;
    }
  }

  const volumeMesAtual = Math.max(0, Math.round(monthRaw * 100) / 100);
  const volumeAnoAtual = Math.max(0, Math.round(yearRaw * 100) / 100);
  const volumePeriodoLicenca = Math.max(0, Math.round((periodRaw + Number(pendingDocumentTotal || 0)) * 100) / 100);

  const limiteMax = planSpec.limite_faturacao_num;
  const isUnlimited = limiteMax === null;

  const percentualExato = !isUnlimited && limiteMax > 0
    ? Math.round((volumePeriodoLicenca / limiteMax) * 1000) / 10
    : 0;
  const percentualBarra = Math.min(100, Math.max(0, percentualExato));
  const saldoDisponivel = isUnlimited ? null : Math.max(0, Math.round((limiteMax - volumePeriodoLicenca) * 100) / 100);

  const statusUpper = String(statusRaw || '').toUpperCase();
  const isSuspendedOrExpired = ['SUSPENSA', 'BLOQUEADA', 'DESATIVADA', 'INATIVA', 'CANCELADA', 'EXPIRADA', 'VENCIDA'].includes(statusUpper) ||
    companyRow?.ativo === false || licenseRow?.ativo === false;
  const isPendingLic = statusUpper === 'PENDENTE' || statusUpper === 'REJEITADA';
  const isLicenseValid = !isSuspendedOrExpired && !isPendingLic && (!periodEnd || periodEnd.getTime() >= now.getTime());

  let estadoFaturacao = 'ATIVA';
  let alertaLimiar = 'NORMAL';

  if (isSuspendedOrExpired || !isLicenseValid) {
    estadoFaturacao = isSuspendedOrExpired && ['SUSPENSA', 'BLOQUEADA', 'DESATIVADA', 'INATIVA', 'CANCELADA'].includes(statusUpper)
      ? 'LICENCA_SUSPENSA'
      : 'LICENCA_INATIVA';
  } else if (!isUnlimited && percentualExato >= 100) {
    estadoFaturacao = 'LIMITE_ATINGIDO';
    alertaLimiar = 'LIMITE_100';
  } else if (!isUnlimited && percentualExato >= 90) {
    estadoFaturacao = 'PROXIMA_DO_LIMITE';
    alertaLimiar = 'CRITICO_90';
  } else if (!isUnlimited && percentualExato >= 80) {
    estadoFaturacao = 'PROXIMA_DO_LIMITE';
    alertaLimiar = 'ALERTA_80';
  }

  const limitReached = !isUnlimited && volumePeriodoLicenca >= limiteMax;
  const podeEmitir = isLicenseValid && !limitReached;

  let motivoBloqueio = null;
  if (!isLicenseValid) {
    motivoBloqueio = 'Licença suspensa, expirada ou pendente de ativação.';
  } else if (limitReached) {
    motivoBloqueio = `Limite máximo de faturação do plano ${planSpec.nome_exibicao} atingido (${limiteMax.toLocaleString('pt-AO')} AOA).`;
  }

  const higherPlans = getHigherPlansFor(planRaw, statusRaw, catalog);
  const recommendedUpgrade = higherPlans[0] || null;
  const estadoEmissao = recent30DaysCount > 0 || volumeMesAtual > 0 ? 'EMITINDO_FATURAS' : 'SEM_EMISSAO';

  return {
    empresa_id: companyRow?.id || licenseRow?.empresa_id || null,
    plano_atual: planSpec.nome,
    plano_exibicao: planSpec.nome_exibicao,
    is_trial: planSpec.is_trial,
    licenca_ilimitada: isUnlimited,
    limite_faturacao: limiteMax,
    limite_faturacao_formatado: isUnlimited ? 'Ilimitado' : `${Number(limiteMax).toLocaleString('pt-AO', { minimumFractionDigits: 2 })} AOA`,
    periodo_inicio: periodStart.toISOString(),
    periodo_fim: periodEnd ? periodEnd.toISOString() : null,
    period_key: periodKey,
    volume_mes_atual: volumeMesAtual,
    volume_ano_atual: volumeAnoAtual,
    volume_periodo_licenca: volumePeriodoLicenca,
    percentual_utilizado: percentualExato,
    percentual_barra: percentualBarra,
    saldo_disponivel: saldoDisponivel,
    estado_faturacao: estadoFaturacao,
    alerta_limiar: alertaLimiar,
    estado_emissao: estadoEmissao,
    esta_a_emitir_faturas: estadoEmissao === 'EMITINDO_FATURAS',
    pode_emitir: podeEmitir,
    motivo_bloqueio_emissao: motivoBloqueio,
    ultima_emissao_em: lastEmissionDate ? lastEmissionDate.toISOString() : null,
    total_documentos_validos: validCount,
    total_notas_credito: creditNotesCount,
    total_anulados: voidedCount,
    recent_30d_docs: recent30DaysCount,
    necessita_upgrade: alertaLimiar !== 'NORMAL' || isSuspendedOrExpired,
    recommended_upgrade: recommendedUpgrade,
    available_upgrades: higherPlans
  };
}

export async function fetchOfficialPlansCatalog(config, authHeader) {
  try {
    const res = await fetch(`${config.supabaseUrl}/rest/v1/planos_sistema?select=*&order=preco_mensal.asc`, {
      headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
    });
    if (res.ok) {
      const rows = await res.json().catch(() => []);
      return mergeOfficialCatalog(rows);
    }
  } catch {}
  return OFFICIAL_PLAN_CATALOG;
}

export async function getCompanyBillingSnapshot(empresaId, config, authHeader, options = {}) {
  const [empRes, licRes, docsRes, catalog] = await Promise.all([
    options.companyRow
      ? Promise.resolve([options.companyRow])
      : fetch(`${config.supabaseUrl}/rest/v1/empresas?id=eq.${encodeURIComponent(empresaId)}&select=*&limit=1`, {
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        }).then(r => r.ok ? r.json() : []).catch(() => []),
    options.licenseRow
      ? Promise.resolve([options.licenseRow])
      : fetch(`${config.supabaseUrl}/rest/v1/licencas_empresas?empresa_id=eq.${encodeURIComponent(empresaId)}&select=*&order=created_at.desc&limit=5`, {
          headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
        }).then(r => r.ok ? r.json() : []).catch(() => []),
    fetch(
      `${config.supabaseUrl}/rest/v1/documentos_emitidos?empresa_id=eq.${encodeURIComponent(empresaId)}&select=id,empresa_id,tipo_documento,document_type,numero_documento,total,valor_total,estado,status,documento_anulado,is_draft,data_emissao,created_at&limit=5000`,
      { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
    ).then(r => r.ok ? r.json() : []).catch(() => []),
    options.catalog ? Promise.resolve(options.catalog) : fetchOfficialPlansCatalog(config, authHeader)
  ]);

  const companyRow = Array.isArray(empRes) ? empRes[0] : empRes;
  const licList = Array.isArray(licRes) ? licRes : [];
  const licenseRow = licList.find(l => l?.licenca_ativa === true || ['ativa', 'active'].includes(String(l?.status_licenca || '').toLowerCase())) || licList[0] || null;
  const docs = Array.isArray(docsRes) ? docsRes : [];

  return calculateCompanyBillingFromDocs({
    companyRow,
    licenseRow,
    docs,
    catalog,
    pendingDocumentTotal: options.pendingDocumentTotal || 0
  });
}

export async function ensureBillingThresholdAlerts(empresaId, metrics, config, authHeader, actorEmail = 'Sistema IMATEC') {
  if (!empresaId || !metrics || metrics.licenca_ilimitada || metrics.alerta_limiar === 'NORMAL') {
    return { triggered: false, threshold: null };
  }

  const thresholdMap = {
    ALERTA_80: { pct: 80, acao: 'ALERTA_FATURACAO_80', label: 'Aviso Antecipado (80% do limite de faturação)' },
    CRITICO_90: { pct: 90, acao: 'ALERTA_FATURACAO_90', label: 'Alerta Crítico de Proximidade (90% do limite de faturação)' },
    LIMITE_100: { pct: 100, acao: 'LIMITE_FATURACAO_ATINGIDO', label: 'LIMITE DE FATURAÇÃO ATINGIDO (100%)' }
  };
  const meta = thresholdMap[metrics.alerta_limiar];
  if (!meta) return { triggered: false, threshold: null };

  const marker = `[BILLING_LIMIT_${meta.pct}:${empresaId}:${metrics.period_key}]`;

  try {
    const checkRes = await fetch(
      `${config.supabaseUrl}/rest/v1/historico_licencas?empresa_id=eq.${encodeURIComponent(empresaId)}&acao=eq.${encodeURIComponent(meta.acao)}&select=id,descricao,created_at&order=created_at.desc&limit=20`,
      { headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader } }
    );
    const existingAlerts = checkRes.ok ? await checkRes.json().catch(() => []) : [];
    const alreadyLogged = (Array.isArray(existingAlerts) ? existingAlerts : []).some(a =>
      String(a?.descricao || '').includes(marker)
    );
    if (alreadyLogged) {
      return { triggered: false, alreadyLogged: true, threshold: meta.pct };
    }

    const fmtVal = (v) => Number(v || 0).toLocaleString('pt-AO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const recPlan = metrics.recommended_upgrade ? ` Plano recomendado: ${metrics.recommended_upgrade.nome} (Limite: ${metrics.recommended_upgrade.limite_faturacao}).` : '';
    const desc = `${marker} ${meta.label} — Faturado no período: ${fmtVal(metrics.volume_periodo_licenca)} AOA / Limite (${metrics.plano_exibicao}): ${fmtVal(metrics.limite_faturacao)} AOA (${metrics.percentual_utilizado}%). Disponível: ${fmtVal(metrics.saldo_disponivel)} AOA.${recPlan}`;
    const nowIso = new Date().toISOString();

    await Promise.all([
      fetch(`${config.supabaseUrl}/rest/v1/historico_licencas`, {
        method: 'POST',
        headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json' },
        body: JSON.stringify([{
          empresa_id: empresaId,
          plano: metrics.plano_atual,
          acao: meta.acao,
          descricao: desc,
          motivo: meta.label,
          usuario: actorEmail,
          alterado_por: actorEmail,
          metadata: {
            marker,
            threshold_pct: meta.pct,
            volume_periodo_licenca: metrics.volume_periodo_licenca,
            limite_faturacao: metrics.limite_faturacao,
            saldo_disponivel: metrics.saldo_disponivel,
            recommended_plan: metrics.recommended_upgrade?.nome || null
          },
          created_at: nowIso
        }])
      }).catch(() => {}),
      fetch(`${config.supabaseUrl}/rest/v1/logs_auditoria`, {
        method: 'POST',
        headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader, 'Content-Type': 'application/json' },
        body: JSON.stringify([{
          empresa_id: empresaId,
          user_email: actorEmail,
          action: meta.acao,
          acao: meta.acao,
          modulo: 'CRM / Controlo de Faturação',
          detalhes: desc,
          created_at: nowIso
        }])
      }).catch(() => {})
    ]);

    return { triggered: true, threshold: meta.pct, acao: meta.acao };
  } catch (err) {
    console.warn('[BillingControl] Aviso ao registar alerta de limite:', err?.message);
    return { triggered: false, error: err?.message };
  }
}
