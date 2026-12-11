import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import crypto from "crypto";
import { postToAGT } from "./agt.http.js";
import { precheckValidateDocument } from "./agt-precheck.js";
import { getAgtSchemaVersion, getSoftwareInfoDetail, getSupabaseEnvForRequest } from "./agtCompliance.js";
import { generateSoftwareSignature } from "./signatures/softwareSignature.js";
import { generateRequestSignature } from "./signatures/requestSignature.js";

dotenv.config();

function getSupabaseAdmin(req = null) {
  const cfg = getSupabaseEnvForRequest(req);
  if (!cfg.url || !cfg.serviceRoleKey) return null;
  return createClient(cfg.url, cfg.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

/**
 * Valida documento na AGT (Confirmar/Rejeitar - Schema 2.0) e persiste logs multiempresa
 */
export async function validateDocumentService(params, req = null) {
  const {
    empresa_id = null,
    taxRegistrationNumber,
    documentNo,
    action,
    deductibleVATPercentage,
    nonDeductibleAmount,
    documentStatusCode,
    environment
  } = params;

  const supabaseAdmin = getSupabaseAdmin(req);
  const precheck = await precheckValidateDocument(params, documentStatusCode || params.document_status_code);
  if (!precheck.isValid) {
    const errorMsg = precheck.errors.map(e => `[${e.code}] ${e.message}`).join(" | ");
    if (supabaseAdmin) {
      try {
        await supabaseAdmin.from("agt_logs").insert([{
          ...(empresa_id ? { empresa_id } : {}),
          document_no: documentNo || "DESCONHECIDO",
          action: action || "UNKNOWN",
          request_id: null,
          status: "BLOCKED_PRECHECK",
          response: { precheckErrors: precheck.errors },
          error: errorMsg,
          created_at: new Date().toISOString()
        }]);
      } catch {}
    }

    return {
      success: false,
      status: "BLOCKED_PRECHECK",
      response: { precheckErrors: precheck.errors },
      error: `Pré-validação falhou: ${errorMsg}`,
      payloadSent: null
    };
  }

  const schemaVersion = params.schemaVersion || getAgtSchemaVersion();
  const submissionTimeStamp = new Date().toISOString();
  const requestID = params.requestID || crypto.randomUUID();

  const jwsSoftwareSignature = generateSoftwareSignature();
  const jwsSignature = generateRequestSignature(requestID, taxRegistrationNumber);

  const payload = {
    schemaVersion,
    submissionTimeStamp,
    taxRegistrationNumber: String(taxRegistrationNumber).trim(),
    requestID,
    softwareInfo: {
      softwareInfoDetail: getSoftwareInfoDetail(),
      jwsSoftwareSignature
    },
    jwsSignature,
    documentNo: String(documentNo).trim(),
    action
  };

  if (deductibleVATPercentage !== undefined && deductibleVATPercentage !== null) {
    payload.deductibleVATPercentage = Number(deductibleVATPercentage);
  }
  if (nonDeductibleAmount !== undefined && nonDeductibleAmount !== null) {
    payload.nonDeductibleAmount = Number(nonDeductibleAmount);
  }

  const agtResult = await postToAGT("/validarDocumento", payload, { environment });

  let status = "FALHA_CONEXAO";
  const errorMsg = agtResult.error || null;
  const responseData = agtResult.data || null;

  if (agtResult.pendingCredentials) {
    status = "PENDENTE_CREDENCIAIS_AGT";
  } else if (agtResult.success && responseData) {
    const actionResultCode = responseData.actionResultCode || "";
    status = actionResultCode.endsWith("_OK") || responseData.resultCode === 1 ? "VALIDADO_AGT" : "REJEITADO_AGT";
  } else if (!agtResult.success && [400, 422].includes(agtResult.status)) {
    status = "REJEITADO_AGT";
  }

  if (supabaseAdmin) {
    try {
      await supabaseAdmin.from("agt_logs").insert([{
        ...(empresa_id ? { empresa_id } : {}),
        document_no: payload.documentNo,
        action,
        request_id: responseData?.request_id || responseData?.requestId || requestID,
        status,
        response: responseData || { error: errorMsg },
        error: errorMsg || (status === "REJEITADO_AGT" ? JSON.stringify(responseData?.errorList) : null),
        created_at: new Date().toISOString()
      }]);
    } catch {}
  }

  return {
    success: status === "VALIDADO_AGT",
    pendingCredentials: Boolean(agtResult.pendingCredentials),
    status,
    response: responseData,
    error: status === "VALIDADO_AGT" ? null : errorMsg,
    payloadSent: payload
  };
}
