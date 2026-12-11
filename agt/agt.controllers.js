import { createClient } from "@supabase/supabase-js";
import crypto from "crypto";
import { authenticateRequest } from "../api/_auth.js";
import { buildComplianceStatusSnapshot, getSupabaseEnvForRequest, resolveAgtEnvironment } from "./agtCompliance.js";
import { getAGTKeyDiagnostic, getAGTPublicKeyInfo, verifyRS256 } from "./rs256.signer.js";
import { validateDocumentService } from "./validateDocument.service.js";
import { registerInvoiceService } from "./registerInvoice.service.js";
import { consultarFacturaService } from "./consultarFactura.service.js";
import { validateNif } from "./agt.http.js";
import { solicitarSerieService } from "./solicitarSerie.service.js";
import { listarSeriesAGT, sincronizarSeriesAGT } from "./listarSeriesAGT.js";
import { obterEstadoService } from "./obterEstado.service.js";
import { listarFacturasService } from "./listarFacturas.service.js";
import { agtWebhookController } from "./agtWebhook.controller.js";

export { agtWebhookController };

function getReqSupabase(req) {
  const cfg = getSupabaseEnvForRequest(req);
  if (!cfg.url || !cfg.serviceRoleKey) {
    throw new Error("Supabase não configurado para o ambiente atual.");
  }
  return createClient(cfg.url, cfg.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

async function resolveEmpresaContext(req, res, allowAnonymousWebhook = false) {
  if (allowAnonymousWebhook) return { authenticated: false, empresaId: null, isGlobalSuperAdmin: false };
  const auth = await authenticateRequest(req);
  if (!auth.authenticated) {
    res.status(401).json({ success: false, error: auth.message || "Sessão expirada ou utilizador não autenticado." });
    return null;
  }
  const authEmpresaId = auth.empresa_id || auth.empresaId || null;
  const requestedEmpresaId = req.body?.empresa_id || req.query?.empresa_id || req.headers?.["x-target-empresa-id"] || null;
  if (requestedEmpresaId && !auth.isGlobalSuperAdmin && authEmpresaId && String(requestedEmpresaId) !== String(authEmpresaId)) {
    res.status(403).json({ success: false, error: "Acesso negado: empresa_id não pertence à conta autenticada." });
    return null;
  }
  const empresaId = (auth.isGlobalSuperAdmin && requestedEmpresaId) ? String(requestedEmpresaId) : authEmpresaId;
  if (!empresaId) {
    res.status(400).json({ success: false, error: "empresa_id não identificado na sessão." });
    return null;
  }
  return { ...auth, empresaId };
}

/**
 * Controller para solicitar série fiscal (/api/agt/solicitar-serie)
 * Nunca ativa/aprova série localmente sem confirmação oficial da AGT.
 */
export async function solicitarSerieController(req, res) {
  try {
    const authCtx = await resolveEmpresaContext(req, res);
    if (!authCtx) return;

    const supabase = getReqSupabase(req);
    const params = { ...(req.body || {}), empresa_id: authCtx.empresaId };
    const submissionUUID = crypto.randomUUID();
    params.submissionUUID = submissionUUID;

    // 1. Registar pedido inicial em agt_series como PENDENTE
    let agtSeriesId = null;
    try {
      const { data: agtSeriesData } = await supabase
        .from("agt_series")
        .insert([{
          empresa_id: authCtx.empresaId,
          tax_registration_number: String(params.taxRegistrationNumber || "").trim() || null,
          series_year: Number(params.seriesYear || new Date().getFullYear()),
          document_type: String(params.documentType || "FT").toUpperCase(),
          establishment_number: String(params.establishmentNumber || "SEDE"),
          contingency_indicator: params.seriesContingencyIndicator || "N",
          series_status: "PENDENTE",
          submission_uuid: submissionUUID,
          authorized_quantity: 0
        }])
        .select()
        .single();
      if (agtSeriesData?.id) agtSeriesId = agtSeriesData.id;
    } catch {}

    // 2. Enviar para a API oficial da AGT (ou recusar simulação se sem credenciais)
    const result = await solicitarSerieService(params);

    if (result.success) {
      const agtResult = result.data;
      if (agtSeriesId) {
        await supabase
          .from("agt_series")
          .update({
            series_code: agtResult.seriesCode,
            series_status: "APROVADA",
            authorized_quantity: Number(agtResult.authorizedQuantity || 0),
            first_document_no: String(agtResult.firstDocumentNo || 1),
            last_document_no: String(agtResult.lastDocumentNo || 999999999),
            first_approved: String(agtResult.firstDocumentNo || 1),
            last_approved: String(agtResult.lastDocumentNo || 999999999),
            jws_software_signature: result.jwsSoftwareSignature || null,
            jws_signature: result.jwsSignature || null,
            agt_result: agtResult,
            updated_at: new Date().toISOString()
          })
          .eq("id", agtSeriesId)
          .eq("empresa_id", authCtx.empresaId);
      }

      const { data, error } = await supabase
        .from("series_fiscais")
        .insert([{
          empresa_id: authCtx.empresaId,
          utilizador_id: params.utilizador_id || authCtx.user?.id || null,
          serie: agtResult.seriesCode,
          tipo: String(params.documentType || "FT").toUpperCase(),
          ano: Number(params.seriesYear || new Date().getFullYear()),
          tax_registration_number: params.taxRegistrationNumber,
          establishment_number: String(params.establishmentNumber || "SEDE"),
          authorized_quantity: Number(agtResult.authorizedQuantity || 0),
          first_document_no: Number(agtResult.firstDocumentNo || 1),
          last_document_no: Number(agtResult.lastDocumentNo || 999999999),
          proximo_numero: Number(agtResult.firstDocumentNo || 1),
          contingency_indicator: params.seriesContingencyIndicator || "N",
          synced_from_agt: true,
          series_status: "A",
          ativo: true,
          descricao: `Série oficial autorizada pela AGT em ${new Date().toISOString().slice(0, 10)}`
        }])
        .select();

      try { await sincronizarSeriesAGT(supabase, authCtx.empresaId); } catch {}

      try {
        await supabase.from("agt_audit_log").insert([{
          empresa_id: authCtx.empresaId,
          user_id: authCtx.user?.id || null,
          acao: "AGT_SOLICITAR_SERIE_APROVADA",
          action: "AGT_SOLICITAR_SERIE_APROVADA",
          entity_id: agtSeriesId,
          after_state: agtResult,
          detalhes: { seriesCode: agtResult.seriesCode, submissionUUID }
        }]);
      } catch {}

      return res.status(200).json({
        success: true,
        data: agtResult,
        local_db: data?.[0] || null,
        ...(error ? { warning: "Série autorizada na AGT, mas falhou espelhamento imediato em series_fiscais." } : {})
      });
    }

    if (agtSeriesId) {
      try {
        await supabase
          .from("agt_series")
          .update({
            series_status: result.pendingCredentials ? "PENDENTE_CREDENCIAIS_AGT" : "REJEITADA",
            error_code: result.status || "AGT_ERROR",
            error_message: result.error || "Pedido não autorizado pela AGT",
            updated_at: new Date().toISOString()
          })
          .eq("id", agtSeriesId)
          .eq("empresa_id", authCtx.empresaId);
      } catch {}
    }

    return res.status(result.pendingCredentials ? 503 : 400).json(result);
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

export async function validateNifController(req, res) {
  try {
    const authCtx = await resolveEmpresaContext(req, res);
    if (!authCtx) return;

    const nif = req.params?.nif || String(req.url || "").split("/").pop()?.split("?")[0];
    if (!nif) {
      return res.status(400).json({ success: false, error: "NIF não providenciado" });
    }
    const result = await validateNif(nif, { environment: req.query?.environment });
    return res.status(result.pendingCredentials ? 503 : 200).json({
      success: result.valido,
      ...result
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

export async function validateDocumentControllerNew(req, res) {
  try {
    const authCtx = await resolveEmpresaContext(req, res);
    if (!authCtx) return;

    const body = req.body || {};
    const result = await validateDocumentService({
      ...body,
      empresa_id: authCtx.empresaId,
      documentStatusCode: body.documentStatusCode || body.document_status_code
    }, req);
    return res.status(result.pendingCredentials ? 503 : result.success ? 200 : 400).json(result);
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
}

export async function registerInvoiceController(req, res) {
  try {
    const authCtx = await resolveEmpresaContext(req, res);
    if (!authCtx) return;

    const body = req.body || {};
    const result = await registerInvoiceService({
      ...body,
      empresa_id: authCtx.empresaId,
      documentStatusCode: body.documentStatusCode || body.document_status_code
    }, req);
    const status = result.pendingCredentials ? 503 : (result.status === "BLOCKED_PRECHECK" || result.status === "REJEITADO_AGT") ? 400 : 200;
    return res.status(status).json(result);
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
}

export async function consultarFacturaController(req, res) {
  try {
    const authCtx = await resolveEmpresaContext(req, res);
    if (!authCtx) return;

    const { taxRegistrationNumber, invoiceNo, schemaVersion, environment } = req.body || {};
    if (!taxRegistrationNumber || !invoiceNo) {
      return res.status(400).json({ success: false, error: "taxRegistrationNumber e invoiceNo são obrigatórios." });
    }
    const result = await consultarFacturaService({ taxRegistrationNumber, invoiceNo, schemaVersion, environment });
    const status = result.pendingCredentials ? 503 : (result.status === "BLOCKED_PRECHECK" || result.status === "REJEITADO_AGT") ? 400 : 200;
    return res.status(status).json(result);
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
}

export async function listarSeriesController(req, res) {
  try {
    const authCtx = await resolveEmpresaContext(req, res);
    if (!authCtx) return;

    const supabase = getReqSupabase(req);
    const { taxRegistrationNumber, establishmentNumber = "SEDE", seriesYear, seriesStatus, documentType, environment } = req.body || {};

    let nif = taxRegistrationNumber;
    if (!nif) {
      const { data: emp } = await supabase
        .from("empresas")
        .select("nif")
        .eq("id", authCtx.empresaId)
        .maybeSingle();
      nif = emp?.nif;
    }
    if (!nif) {
      return res.status(400).json({ success: false, error: "taxRegistrationNumber da empresa é obrigatório." });
    }

    const result = await listarSeriesAGT({
      supabase,
      empresa: { id: authCtx.empresaId, nif },
      establishmentNumber,
      seriesYear,
      seriesStatus,
      documentType,
      environment
    });

    return res.status(200).json({
      success: true,
      message: "Séries oficiais listadas e sincronizadas com sucesso.",
      data: result
    });
  } catch (err) {
    return res.status(err.pendingCredentials ? 503 : 500).json({
      success: false,
      pendingCredentials: Boolean(err.pendingCredentials),
      error: err.message
    });
  }
}

export async function obterEstadoController(req, res) {
  try {
    const authCtx = await resolveEmpresaContext(req, res);
    if (!authCtx) return;

    const { taxRegistrationNumber, requestID, schemaVersion, environment } = req.body || {};
    if (!taxRegistrationNumber || !requestID) {
      return res.status(400).json({ success: false, error: "taxRegistrationNumber e requestID são obrigatórios." });
    }
    const result = await obterEstadoService({ taxRegistrationNumber, requestID, schemaVersion, environment });
    const status = result.pendingCredentials ? 503 : (result.status === "BLOCKED_PRECHECK" || result.status === "REJEITADO_AGT") ? 400 : 200;
    return res.status(status).json(result);
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

export async function listarFacturasController(req, res) {
  try {
    const authCtx = await resolveEmpresaContext(req, res);
    if (!authCtx) return;

    const { taxRegistrationNumber, queryStartDate, queryEndDate, schemaVersion, environment } = req.body || {};
    if (!taxRegistrationNumber || !queryStartDate || !queryEndDate) {
      return res.status(400).json({ success: false, error: "taxRegistrationNumber, queryStartDate e queryEndDate são obrigatórios." });
    }
    const result = await listarFacturasService({ taxRegistrationNumber, queryStartDate, queryEndDate, schemaVersion, environment });
    const status = result.pendingCredentials ? 503 : (result.status === "BLOCKED_PRECHECK" || result.status === "REJEITADO_AGT") ? 400 : 200;
    return res.status(status).json(result);
  } catch (err) {
    return res.status(400).json({ success: false, error: err.message });
  }
}

export async function agtPublicKeyController(req, res) {
  try {
    const authCtx = await resolveEmpresaContext(req, res);
    if (!authCtx) return;
    const pubInfo = getAGTPublicKeyInfo();
    return res.status(200).json({ success: true, ...pubInfo });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

export async function agtVerifyJwsController(req, res) {
  try {
    const authCtx = await resolveEmpresaContext(req, res);
    if (!authCtx) return;
    const { token, publicKeyPem } = req.body || {};
    if (!token) return res.status(400).json({ success: false, error: "Token JWS é obrigatório." });
    const out = verifyRS256(token, publicKeyPem || null);
    return res.status(out.valid ? 200 : 400).json({ success: out.valid, ...out });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * Painel de Conformidade, Séries, Estados de Documentos e Contingência por empresa
 */
export async function agtComplianceSummaryController(req, res) {
  try {
    const authCtx = await resolveEmpresaContext(req, res);
    if (!authCtx) return;

    const supabase = getReqSupabase(req);
    const keyDiag = getAGTKeyDiagnostic();
    const compliance = buildComplianceStatusSnapshot(keyDiag);
    const empresaId = authCtx.empresaId;

    const [empRes, seriesRes, agtSeriesRes, docsRes, queueRes, logsRes] = await Promise.all([
      supabase.from("empresas").select("id, nome_empresa, nome, nif, plano").eq("id", empresaId).maybeSingle(),
      supabase.from("series_fiscais").select("id, serie, tipo, ano, proximo_numero, ativo, synced_from_agt, series_status, contingency_indicator, first_document_no, last_document_no").eq("empresa_id", empresaId),
      supabase.from("agt_series").select("id, series_code, document_type, series_year, series_status, contingency_indicator, error_message, created_at").eq("empresa_id", empresaId).order("created_at", { ascending: false }).limit(50),
      supabase.from("documentos_emitidos").select("id, numero_documento, tipo_documento, estado, status, is_draft, documento_anulado, data_emissao, total, assinatura_digital").eq("empresa_id", empresaId).order("created_at", { ascending: false }).limit(200),
      supabase.from("agt_queue").select("id, document_id, status, attempts, last_error, next_retry_at, created_at").eq("empresa_id", empresaId).order("created_at", { ascending: false }).limit(50),
      supabase.from("agt_logs").select("id, document_no, action, status, request_id, error, created_at").eq("empresa_id", empresaId).order("created_at", { ascending: false }).limit(50),
    ]);

    const docs = Array.isArray(docsRes.data) ? docsRes.data : [];
    const estadoCounts = {
      total: docs.length,
      rascunho: docs.filter(d => d.is_draft).length,
      emitido: docs.filter(d => !d.is_draft && !d.documento_anulado).length,
      pendente_transmissao: 0,
      transmitido: 0,
      validado_agt: 0,
      rejeitado_agt: 0,
      em_contingencia: 0,
    };

    for (const d of docs) {
      const st = String(d.estado || d.status || "").toUpperCase();
      if (st.includes("CONTING")) estadoCounts.em_contingencia++;
      else if (st.includes("REJEIT")) estadoCounts.rejeitado_agt++;
      else if (st === "VALIDADO" || st === "VALIDADO_AGT" || st === "CONFIRMADO" || st === "S_C" || st === "S_V") estadoCounts.validado_agt++;
      else if (st === "TRANSMITIDO" || st === "REGISTO_ACEITE" || st === "POLLING" || st === "EM_PROCESSAMENTO") estadoCounts.transmitido++;
      else if (st.includes("PEND") || st === "PENDING_AGT") estadoCounts.pendente_transmissao++;
    }

    const queue = Array.isArray(queueRes.data) ? queueRes.data : [];
    const logs = Array.isArray(logsRes.data) ? logsRes.data : [];

    return res.status(200).json({
      success: true,
      empresa: empRes.data || { id: empresaId },
      compliance: {
        ...compliance,
        environment: resolveAgtEnvironment(req.query?.environment),
        lastCommunicationAt: logs[0]?.created_at || null,
      },
      series: {
        locais: Array.isArray(seriesRes.data) ? seriesRes.data : [],
        agt: Array.isArray(agtSeriesRes.data) ? agtSeriesRes.data : [],
      },
      documentStates: estadoCounts,
      queue,
      recentLogs: logs,
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}

/**
 * Reenvio seguro e idempotente de documentos pendentes / contingência (sem inventar aprovação)
 */
export async function agtProcessQueueController(req, res) {
  try {
    const authCtx = await resolveEmpresaContext(req, res);
    if (!authCtx) return;

    const supabase = getReqSupabase(req);
    const { data: items, error } = await supabase
      .from("agt_queue")
      .select("*")
      .eq("empresa_id", authCtx.empresaId)
      .in("status", ["PENDING", "EM_CONTINGENCIA", "PENDENTE_CREDENCIAIS_AGT", "ERROR"])
      .order("created_at", { ascending: true })
      .limit(10);

    if (error) return res.status(400).json({ success: false, error: error.message });
    if (!items || items.length === 0) {
      return res.status(200).json({ success: true, processed: 0, message: "Nenhum documento pendente na fila desta empresa." });
    }

    const results = [];
    for (const item of items) {
      const payload = item.payload || {};
      const out = await registerInvoiceService({
        ...payload,
        empresa_id: authCtx.empresaId,
        submissionUUID: payload.submissionUUID || item.id
      }, req);

      await supabase
        .from("agt_queue")
        .update({
          status: out.success ? "TRANSMITIDO" : out.pendingCredentials ? "PENDENTE_CREDENCIAIS_AGT" : out.contingency ? "EM_CONTINGENCIA" : "REJEITADO_AGT",
          attempts: Number(item.attempts || 0) + 1,
          last_error: out.error || null,
          processed_at: new Date().toISOString()
        })
        .eq("id", item.id)
        .eq("empresa_id", authCtx.empresaId);

      results.push({ id: item.id, status: out.status, error: out.error || null });
    }

    return res.status(200).json({
      success: results.some(r => r.status === "TRANSMITIDO"),
      processed: results.length,
      results
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
}
