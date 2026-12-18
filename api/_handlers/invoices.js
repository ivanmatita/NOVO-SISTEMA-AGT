/**
 * api/invoices.js
 * Handler Serverless Unificado para Emissão, Consulta e Gestão de Documentos Fiscais.
 * 100% Compatível com a tabela 'documentos_emitidos' no Supabase com isolamento de tenant.
 */

import { getEnvConfig, setCORS } from '../_env.js';
import { authenticateRequest, validateCompanyLicense } from '../_auth.js';
import {
  getCompanyBillingSnapshot,
  ensureBillingThresholdAlerts
} from '../_billingControl.js';

function getDocTypeAbbr(type) {
  if (!type) return 'FT';
  const t = type.toUpperCase().trim();
  if (t === 'FATURA' || t === 'FT') return 'FT';
  if (t === 'FATURA RECIBO' || t === 'FATURA-RECIBO' || t === 'FR') return 'FR';
  if (t === 'FATURA PROFORMA' || t === 'FATURA-PROFORMA' || t === 'FP' || t === 'PROFORMA' || t === 'PP') return 'FP';
  if (t === 'RECIBO' || t === 'RC') return 'RC';
  if (t === 'NOTA DE CRÉDITO' || t === 'NOTA DE CREDITO' || t === 'NC') return 'NC';
  if (t === 'NOTA DE DÉBITO' || t === 'NOTA DE DEBITO' || t === 'ND') return 'ND';
  if (t === 'GUIA DE TRANSPORTE' || t === 'GT') return 'GT';
  if (t === 'GUIA DE REMESSA' || t === 'GR') return 'GR';
  if (t === 'ORÇAMENTO' || t === 'ORCAMENTO' || t === 'OR') return 'OR';
  if (t === 'PROPOSTA COMERCIAL' || t === 'PC') return 'PC';
  if (t === 'CONSULTA DE MESA' || t === 'CM') return 'CM';
  return type.substring(0, 3).toUpperCase();
}

export default async function handler(req, res) {
  setCORS(res);
  if (req.method === 'OPTIONS') return res.status(200).end();

  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated) {
      return res.status(401).json({ error: 'Não autenticado' });
    }

    const config = getEnvConfig(req);
    const authHeader = `Bearer ${config.serviceRoleKey}`;

    // Extrair ID da rota (ex: /api/invoices/uuid ou /api/invoices/uuid/void)
    let pathname = '';
    let queryEmpresaId = req.query?.empresa_id || '';
    let queryYear = req.query?.year || req.query?.ano || '';

    try {
      const parsedUrl = new URL(req.url || '', `http://${req.headers?.host || 'localhost'}`);
      pathname = parsedUrl.pathname;
      if (!queryEmpresaId) queryEmpresaId = parsedUrl.searchParams.get('empresa_id') || '';
      if (!queryYear) queryYear = parsedUrl.searchParams.get('year') || parsedUrl.searchParams.get('ano') || '';
    } catch (e) {
      pathname = req.url || '';
    }

    const pathParts = pathname.split('/').filter(Boolean);
    // pathParts: ['api', 'invoices'] ou ['api', 'invoices', ':id'] ou ['api', 'invoices', ':id', 'void']
    const docId = pathParts.length >= 3 && pathParts[2] !== 'invoices' ? pathParts[2] : null;
    const subAction = pathParts.length >= 4 ? pathParts[3] : null;

    // ISOLAMENTO TENANT ABSOLUTO: empresa_id SEMPRE da sessão autenticada, em TODAS as empresas
    // incluindo Imatec Angola — cada empresa vê APENAS os seus próprios documentos emitidos
    const targetEmpresaId = auth.empresa_id;

    if (!targetEmpresaId) {
      return res.status(400).json({ error: 'Empresa não identificada na sessão' });
    }

    // VALIDAÇÃO DE LICENÇA ATIVA PARA OPERAÇÕES DE ESCRITA (MODO SOMENTE LEITURA)
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const licValidation = await validateCompanyLicense(targetEmpresaId, config);
      if (!licValidation.valid && !auth.isSuperAdmin) {
        return res.status(403).json({
          error: licValidation.message || 'Operação de escrita bloqueada: A licença da sua empresa não está ativa. O sistema está em Modo Somente Leitura.',
          code: 'LICENSE_READ_ONLY',
          status_licenca: licValidation.status,
          readOnly: true
        });
      }
    }

    // 1. GET (Listar documentos ou Obter um documento específico)
    if (req.method === 'GET') {
      if (docId) {
        let url = `${config.supabaseUrl}/rest/v1/documentos_emitidos?id=eq.${docId}&empresa_id=eq.${targetEmpresaId}&select=*&limit=1`;
        const response = await fetch(url, {
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': authHeader,
            'Content-Type': 'application/json'
          }
        });
        const list = await response.json();
        if (Array.isArray(list) && list.length > 0) {
          return res.status(200).json(list[0]);
        }
        return res.status(404).json({ error: 'Documento não encontrado' });
      }

      // Listar todos os documentos da empresa
      // BLINDAGEM DE EXERCÍCIO: filtro ESTRITO por campo 'ano' — NÃO usar ano.is.null
      let url = `${config.supabaseUrl}/rest/v1/documentos_emitidos?empresa_id=eq.${targetEmpresaId}&select=*&order=created_at.desc`;
      if (queryYear) {
        const yearNum = parseInt(queryYear, 10);
        if (!isNaN(yearNum) && yearNum >= 2020 && yearNum <= 2050) {
          // Filtrar pelo campo 'ano' (coluna dedicada) — garante isolamento estrito de exercício
          url += `&ano=eq.${yearNum}`;
        }
      }

      const response = await fetch(url, {
        headers: {
          'apikey': config.serviceRoleKey,
          'Authorization': authHeader,
          'Content-Type': 'application/json'
        }
      });
      const data = await response.json();
      return res.status(200).json(Array.isArray(data) ? data : []);
    }

    // 2. POST /api/invoices (Emitir novo documento ou acções sub-rotas)
    if (req.method === 'POST') {
      // Sub-rota: Anular documento (/api/invoices/:id/void)
      // SEGURANÇA: empresa_id=targetEmpresaId garante que só o dono do documento o pode anular
      if (docId && (subAction === 'void' || subAction === 'anular')) {
        const motivo = req.body?.reason || req.body?.motivo_anulacao || 'Anulado pelo operador';
        const patchRes = await fetch(`${config.supabaseUrl}/rest/v1/documentos_emitidos?id=eq.${docId}&empresa_id=eq.${targetEmpresaId}`, {
          method: 'PATCH',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': authHeader,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          },
          body: JSON.stringify({
            estado: 'anulado',
            status: 'anulado',
            documento_anulado: true,
            motivo_anulacao: motivo,
            anulado_por: auth.user?.id || null,
            anulado_at: new Date().toISOString(),
            data_anulacao: new Date().toISOString(),
            updated_at: new Date().toISOString()
          })
        });
        const updated = await patchRes.json();
        if (!Array.isArray(updated) || updated.length === 0) {
          return res.status(404).json({ error: 'Documento não encontrado ou sem permissão para anular' });
        }
        return res.status(200).json(updated[0]);
      }

      // Sub-rota: Certificar documento (/api/invoices/:id/certify)
      // SEGURANÇA: empresa_id=targetEmpresaId garante isolamento de tenant
      if (docId && (subAction === 'certify' || subAction === 'certificar')) {
        const patchRes = await fetch(`${config.supabaseUrl}/rest/v1/documentos_emitidos?id=eq.${docId}&empresa_id=eq.${targetEmpresaId}`, {
          method: 'PATCH',
          headers: {
            'apikey': config.serviceRoleKey,
            'Authorization': authHeader,
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
          },
          body: JSON.stringify({
            is_certified: true,
            estado_certificacao: 'certificado',
            certified_at: new Date().toISOString(),
            certificado_por: auth.user?.id || null,
            updated_at: new Date().toISOString()
          })
        });
        const updated = await patchRes.json();
        if (!Array.isArray(updated) || updated.length === 0) {
          return res.status(404).json({ error: 'Documento não encontrado ou sem permissão para certificar' });
        }
        return res.status(200).json(updated[0]);
      }

      // Emissão de Novo Documento
      const body = req.body || {};
      // SEGURANÇA: empresa_id SEMPRE da sessão — nunca aceitar do body (parameter tampering)
      const companyId = targetEmpresaId;
      if (!companyId) {
        return res.status(400).json({ error: 'empresa_id não identificado na emissão do documento' });
      }

      // Tipo de documento — abreviação normalizada (FT, FR, FP, RC, NC, ND, GT, GR, OR, PC, CM…)
      const docTypeAbbr = getDocTypeAbbr(body.type || body.document_type || body.tipo_documento || body.doc_type);

      const rawDate = body.date || body.data_emissao || Date.now();
      const docDate = new Date(rawDate);
      const docYear = isNaN(docDate.getTime()) ? new Date().getFullYear() : docDate.getFullYear();

      // Exercício activo determinado pela sessão/requisição:
      // query ?year= ou ?ano=, header x-exercise-year, body.exercise_year, body.ano, ou ano corrente
      const activeExerciseYearRaw = queryYear || 
                                   req.headers?.['x-exercise-year'] || 
                                   body.exercise_year || 
                                   body.ano_exercicio || 
                                   body.ano || 
                                   new Date().getFullYear();
      const activeExerciseYear = parseInt(activeExerciseYearRaw, 10) || new Date().getFullYear();

      // VALIDAÇÃO BACKEND OBRIGATÓRIA: A data do documento DEVE pertencer ao exercício activo
      if (docYear !== activeExerciseYear) {
        return res.status(400).json({
          error: `Emissão rejeitada: A data seleccionada para o documento (${body.date || body.data_emissao || docYear}) pertence ao ano ${docYear}, mas o exercício activo é ${activeExerciseYear}. A data do documento deve pertencer obrigatoriamente ao exercício activo.`,
          code: 'EXERCISE_YEAR_MISMATCH',
          requested_year: docYear,
          active_year: activeExerciseYear
        });
      }

      const year = activeExerciseYear;

      let seriesRef = (body.series_reference || body.serie || '').trim().toUpperCase();

      // Se for emissão via POS ou se tiver series_id/serie_id, obter e validar a série real do banco
      const isPos = Boolean(body.is_pos || body.origem === 'POS' || body.source === 'pos');
      if (isPos || body.series_id || body.serie_id) {
        try {
          // Se tiver series_id explícito
          const sId = body.series_id || body.serie_id;
          if (sId) {
            const sRes = await fetch(`${config.supabaseUrl}/rest/v1/series_fiscais?id=eq.${sId}&empresa_id=eq.${companyId}&select=serie,codigo&limit=1`, {
              headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
            });
            const sData = await sRes.json();
            if (Array.isArray(sData) && sData.length > 0 && (sData[0].serie || sData[0].codigo)) {
              seriesRef = (sData[0].serie || sData[0].codigo).trim().toUpperCase();
            }
          } else if (auth.user?.id) {
            // Consultar a série configurada para o operador em pos_user_configs
            const uConfRes = await fetch(`${config.supabaseUrl}/rest/v1/pos_user_configs?user_id=eq.${auth.user.id}&empresa_id=eq.${companyId}&select=serie_id,series_id&limit=1`, {
              headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
            });
            const uConfList = await uConfRes.json();
            const configuredSerieId = uConfList?.[0]?.serie_id || uConfList?.[0]?.series_id;
            if (configuredSerieId) {
              const sfRes = await fetch(`${config.supabaseUrl}/rest/v1/series_fiscais?id=eq.${configuredSerieId}&empresa_id=eq.${companyId}&select=serie,codigo&limit=1`, {
                headers: { 'apikey': config.serviceRoleKey, 'Authorization': authHeader }
              });
              const sfData = await sfRes.json();
              if (Array.isArray(sfData) && sfData.length > 0 && (sfData[0].serie || sfData[0].codigo)) {
                seriesRef = (sfData[0].serie || sfData[0].codigo).trim().toUpperCase();
              }
            }
          }
        } catch (sErr) {
          console.warn('[API-INVOICES] Aviso ao resolver série de POS:', sErr);
        }
      }

      if (!seriesRef) seriesRef = 'A';

      // Gerar ou utilizar número de documento fornecido
      let invoiceNumber = body.invoice_number || body.numero_documento || '';
      if (!invoiceNumber) {
        // Obter próximo número sequencial da tabela documentos_emitidos
        const countRes = await fetch(
          `${config.supabaseUrl}/rest/v1/documentos_emitidos?empresa_id=eq.${companyId}&tipo_documento=eq.${docTypeAbbr}&select=id`,
          {
            headers: {
              'apikey': config.serviceRoleKey,
              'Authorization': authHeader
            }
          }
        );
        const prevList = await countRes.json();
        const nextSeq = (Array.isArray(prevList) ? prevList.length : 0) + 1;
        invoiceNumber = `${docTypeAbbr} ${seriesRef}${year}/${nextSeq}`;
      }

      const totalVal = Number(body.total || body.valor_total || 0);
      const impostoVal = Number(body.imposto || body.vat_withholding || body.iva_total || 0);
      const clientName = (body.client_name || body.cliente_nome || 'Consumidor Final').trim();
      const clientNif = (body.client_nif || body.cliente_nif || body.nif || '999999999').trim();

      // CONTROLO TRANSACIONAL DE VOLUME DE FATURAÇÃO POR LICENÇA (FT, FR, ND, FS, VD)
      // Rascunhos (is_draft === true), Notas de Crédito (NC), Recibos (RC) e Proformas (FP) não são bloqueados pelo teto de emissão positiva.
      const isPositiveBillingDoc = ['FT', 'FR', 'ND', 'FS', 'VD'].includes(docTypeAbbr) && body.is_draft !== true;
      if (isPositiveBillingDoc) {
        const preSnapshot = await getCompanyBillingSnapshot(companyId, config, authHeader);
        const maxLim = preSnapshot?.limite_faturacao;
        const currentBilled = Number(preSnapshot?.volume_periodo_licenca || 0);
        const projectedTotal = currentBilled + Math.max(0, totalVal);
        if (maxLim !== null && maxLim > 0 && (currentBilled >= maxLim || projectedTotal > maxLim)) {
          await ensureBillingThresholdAlerts(
            companyId,
            {
              ...preSnapshot,
              alerta_limiar: 'LIMITE_100',
              percentual_utilizado: Math.max(100, preSnapshot.percentual_utilizado || 100)
            },
            config,
            authHeader,
            auth.user?.email || 'Sistema AGT'
          );
          const fmtAOA = (v) => `${Number(v || 0).toLocaleString('pt-AO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} AOA`;
          return res.status(403).json({
            error: `Limite de faturação da sua licença atingido. Para continuar a emitir documentos fiscais, atualize a sua licença. Consulte os planos disponíveis ou contacte o suporte IMATEC SOFTWARE. (Faturado no período: ${fmtAOA(currentBilled)} / Limite ${preSnapshot.plano_exibicao}: ${fmtAOA(maxLim)})`,
            code: 'BILLING_LIMIT_REACHED',
            volume_faturado: currentBilled,
            limite_licenca: maxLim,
            saldo_disponivel: preSnapshot.saldo_disponivel ?? 0,
            plano_atual: preSnapshot.plano_exibicao,
            billing: preSnapshot,
            recommended_upgrade: preSnapshot.recommended_upgrade,
            available_upgrades: preSnapshot.available_upgrades || [],
            can_consult_history: true
          });
        }
      }

      const newDocId = body.id || crypto.randomUUID();
      const nowIso = new Date().toISOString();
      const isValidUuid = (val) => typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);

      const payload = {
        id: newDocId,
        empresa_id: companyId,
        tipo_documento: docTypeAbbr,
        document_type: docTypeAbbr,
        numero_documento: invoiceNumber,
        documento_formatado: invoiceNumber,
        invoice_number: invoiceNumber,
        cliente_id: body.cliente_id ? Number(body.cliente_id) || null : null,
        cliente_nome: clientName,
        client_name: clientName,
        cliente_nif: clientNif,
        client_nif: clientNif,
        cliente_email: body.client_email || body.cliente_email || null,
        total: totalVal,
        valor_total: totalVal,
        subtotal: Number(body.counter_value || totalVal - impostoVal),
        imposto: impostoVal,
        iva_total: impostoVal,
        estado: 'emitido',
        status: 'emitido',
        data_emissao: body.date || body.data_emissao || nowIso,
        data_vencimento: body.due_date || body.data_vencimento || null,
        serie: seriesRef,
        ano: year,
        forma_pagamento: body.payment_method || 'Pronto Pagamento',
        payment_method: body.payment_method || 'Pronto Pagamento',
        moeda: body.currency || body.moeda || 'AOA',
        cash_box: isValidUuid(body.cash_box) ? body.cash_box : null,
        serie_id: isValidUuid(body.series_id || body.serie_id) ? (body.series_id || body.serie_id) : null,
        documento_origem_id: isValidUuid(body.documento_origem_id) ? body.documento_origem_id : null,
        numero_documento_origem: body.numero_documento_origem || null,
        valor_extenso: body.total_in_words || null,
        detalhes: {
          items: body.items || [],
          payment_method: body.payment_method,
          series_id: body.series_id,
          raw_cash_box: body.cash_box || null,
          work_site_id: body.work_site_id || body.local_trabalho_id || null,
          local_trabalho_id: body.local_trabalho_id || body.work_site_id || null,
          work_site_title: body.work_site_title || body.local_trabalho || null,
          local_trabalho: body.local_trabalho || body.work_site_title || null,
          global_discount: body.global_discount,
          retencao_fonte_total: body.retencao_fonte_total,
          service_location: body.service_location
        },
        items: body.items || [],
        itens: body.items || [],
        criado_por: isValidUuid(auth.user?.id) ? auth.user.id : (isValidUuid(body.criado_por) ? body.criado_por : null),
        created_by: isValidUuid(auth.user?.id) ? auth.user.id : null,
        created_at: nowIso,
        updated_at: nowIso,
        is_certified: false,
        is_draft: false,
        is_final: true,
        documento_anulado: false
      };

      const insertRes = await fetch(`${config.supabaseUrl}/rest/v1/documentos_emitidos`, {
        method: 'POST',
        headers: {
          'apikey': config.serviceRoleKey,
          'Authorization': authHeader,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        },
        body: JSON.stringify([payload])
      });

      const inserted = await insertRes.json();
      if (!insertRes.ok) {
        console.error('[API-INVOICES] Erro ao inserir documento:', inserted);
        return res.status(400).json({ error: inserted.message || 'Erro ao emitir documento fiscal' });
      }

      const resultDoc = Array.isArray(inserted) ? inserted[0] : inserted;

      // Atualizar verificação e alertas antecipados (80% / 90% / 100%) após cada emissão
      if (['FT', 'FR', 'ND', 'FS', 'VD', 'NC'].includes(docTypeAbbr)) {
        getCompanyBillingSnapshot(companyId, config, authHeader)
          .then(snap => {
            if (snap && snap.alerta_limiar !== 'NORMAL') {
              return ensureBillingThresholdAlerts(companyId, snap, config, authHeader, auth.user?.email || 'Emissão Faturação');
            }
          })
          .catch(() => {});
      }

      return res.status(200).json(resultDoc);
    }

    // 3. PUT /api/invoices/:id (Atualizar documento)
    if (req.method === 'PUT') {
      const targetId = docId || req.body?.id;
      if (!targetId) return res.status(400).json({ error: 'ID do documento obrigatório para atualização' });

      const body = req.body || {};
      // SEGURANÇA: Whitelist explícita de campos permitidos — nunca spread body completo
      // Impede injeção de empresa_id, user_id, ou outros campos críticos via PUT
      const updatePayload = {
        updated_at: new Date().toISOString()
      };
      // Apenas campos de estado de pagamento e metadados são editáveis via PUT
      if (body.payment_status !== undefined) updatePayload.payment_status = body.payment_status;
      if (body.estado_pagamento !== undefined) updatePayload.estado_pagamento = body.estado_pagamento;
      if (body.status_pagamento !== undefined) updatePayload.status_pagamento = body.status_pagamento;
      if (body.recibo_emitido !== undefined) updatePayload.recibo_emitido = Boolean(body.recibo_emitido);
      if (body.valor_pago !== undefined) updatePayload.valor_pago = Number(body.valor_pago || 0);
      if (body.paid_amount !== undefined) updatePayload.paid_amount = Number(body.paid_amount || 0);
      if (body.saldo_pendente !== undefined) updatePayload.saldo_pendente = Number(body.saldo_pendente || 0);
      if (body.notas !== undefined) updatePayload.notas = body.notas;
      if (body.observacoes !== undefined) updatePayload.observacoes = body.observacoes;
      if (body.pdf_gerado !== undefined) updatePayload.pdf_gerado = Boolean(body.pdf_gerado);
      if (body.ultima_exportacao_pdf_em !== undefined) updatePayload.ultima_exportacao_pdf_em = body.ultima_exportacao_pdf_em;
      if (body.data_vencimento !== undefined) updatePayload.data_vencimento = body.data_vencimento;
      if (body.forma_pagamento !== undefined) updatePayload.forma_pagamento = body.forma_pagamento;
      if (body.payment_method !== undefined) updatePayload.payment_method = body.payment_method;

      let patchUrl = `${config.supabaseUrl}/rest/v1/documentos_emitidos?id=eq.${targetId}&empresa_id=eq.${targetEmpresaId}`;

      const patchRes = await fetch(patchUrl, {
        method: 'PATCH',
        headers: {
          'apikey': config.serviceRoleKey,
          'Authorization': authHeader,
          'Content-Type': 'application/json',
          'Prefer': 'return=representation'
        },
        body: JSON.stringify(updatePayload)
      });
      const updated = await patchRes.json();
      return res.status(200).json(Array.isArray(updated) ? updated[0] : updated);
    }

    // 4. DELETE /api/invoices/:id
    if (req.method === 'DELETE') {
      if (!docId) return res.status(400).json({ error: 'ID do documento obrigatório' });
      
      let deleteUrl = `${config.supabaseUrl}/rest/v1/documentos_emitidos?id=eq.${docId}&empresa_id=eq.${targetEmpresaId}`;

      // Documentos fiscais são anulados, não deletados fisicamente
      await fetch(deleteUrl, {
        method: 'PATCH',
        headers: {
          'apikey': config.serviceRoleKey,
          'Authorization': authHeader,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ estado: 'anulado', documento_anulado: true, updated_at: new Date().toISOString() })
      });
      return res.status(200).json({ success: true, message: 'Documento anulado com sucesso' });
    }

    return res.status(405).json({ error: 'Método não permitido' });
  } catch (err) {
    console.error('[API-INVOICES] Erro inesperado:', err);
    return res.status(500).json({ error: err.message });
  }
}
