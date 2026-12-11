import { createClient } from "@supabase/supabase-js";
import dotenv from "dotenv";
import crypto from "crypto";
import { postToAGT } from "./agt.http.js";
import { precheckRegisterInvoice } from "./agt-precheck.js";
import { getAgtSchemaVersion, getSoftwareInfoDetail, getSupabaseEnvForRequest, round10, round2 } from "./agtCompliance.js";
import { generateSoftwareSignature } from "./signatures/softwareSignature.js";
import { generateDocumentSignature } from "./signatures/documentSignature.js";

dotenv.config();

function getSupabaseAdmin(req = null) {
  const cfg = getSupabaseEnvForRequest(req);
  if (!cfg.url || !cfg.serviceRoleKey) return null;
  return createClient(cfg.url, cfg.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

/**
 * Registar Factura junto da AGT (Schema 2.0) e guardar rasto multiempresa no Supabase
 */
export async function registerInvoiceService(params, req = null) {
  const {
    empresa_id = null,
    documentNo,
    taxRegistrationNumber,
    documentType,
    documentDate,
    customerTaxID,
    customerCountry,
    companyName,
    documentTotals,
    invoiceDetails,
    documentStatusCode,
    eacCode = "00000",
    withholdingTaxList = [],
    environment
  } = params;

  const supabaseAdmin = getSupabaseAdmin(req);

  // --- PRE-CHECK VALIDATION ---
  const precheck = await precheckRegisterInvoice(params, documentStatusCode || params.document_status_code);
  if (!precheck.isValid) {
    const errorMsg = precheck.errors.map(e => `[${e.code}] ${e.message}`).join(" | ");
    if (supabaseAdmin) {
      try {
        await supabaseAdmin.from("agt_logs").insert([{
          ...(empresa_id ? { empresa_id } : {}),
          document_no: documentNo || "DESCONHECIDO",
          action: `REGISTO_${documentType || "DESCONHECIDO"}`,
          status: "BLOCKED_PRECHECK",
          response: { precheckErrors: precheck.errors },
          error: errorMsg,
          created_at: new Date().toISOString()
        }]);
      } catch {}
    }
    return { success: false, status: "BLOCKED_PRECHECK", error: `Pré-validação: ${errorMsg}` };
  }

  const required = { documentNo, taxRegistrationNumber, documentType, documentDate, customerTaxID, companyName, documentTotals };
  for (const [key, val] of Object.entries(required)) {
    if (!val) throw new Error(`Campo obrigatório ausente: ${key}`);
  }

  const schemaVersion = params.schemaVersion || getAgtSchemaVersion();
  const submissionTimeStamp = new Date().toISOString();
  const systemEntryDate = new Date().toISOString();
  const submissionUUID = params.submissionUUID || crypto.randomUUID();

  const taxPayableVal = round10(documentTotals.taxPayable ?? documentTotals.taxTotal ?? 0);
  const netTotalVal = round10(documentTotals.netTotal ?? 0);
  const grossTotalVal = round10(documentTotals.grossTotal ?? (netTotalVal + taxPayableVal));

  // --- GERAR ASSINATURAS JWS RS256 ---
  const jwsSoftwareSignature = await generateSoftwareSignature();
  const jwsDocumentSignature = await generateDocumentSignature({
    documentNo,
    taxRegistrationNumber,
    documentType,
    documentDate,
    customerTaxID,
    customerCountry: customerCountry || "AO",
    companyName,
    documentTotals: {
      taxPayable: taxPayableVal,
      netTotal: netTotalVal,
      grossTotal: grossTotalVal
    }
  });

  // --- CONSTRUÇÃO DO PAYLOAD OFICIAL AGT SCHEMA 2.0 ---
  const docEntry = {
    documentNo: String(documentNo).trim(),
    documentStatus: params.documentStatus || "N",
    ...(params.rejectedDocumentNo ? { rejectedDocumentNo: params.rejectedDocumentNo } : {}),
    jwsDocumentSignature,
    documentDate,
    documentType: String(documentType).trim().toUpperCase(),
    eacCode,
    systemEntryDate,
    customerTaxID: String(customerTaxID).trim(),
    customerCountry: customerCountry || "AO",
    companyName: String(companyName).trim(),
    documentTotals: {
      taxPayable: round2(taxPayableVal),
      netTotal: round10(netTotalVal),
      grossTotal: round2(grossTotalVal)
    },
    ...(Array.isArray(withholdingTaxList) && withholdingTaxList.length > 0 ? { withholdingTaxList } : {})
  };

  if (!['AR', 'RC', 'RG'].includes(docEntry.documentType)) {
    docEntry.lines = (invoiceDetails || []).map((line, idx) => {
      const qty = round10(line.quantity ?? 1);
      const uBase = round10(line.unitPriceBase ?? line.unit_price ?? 0);
      const uPrice = round10(line.unitPrice ?? line.unit_price ?? 0);
      const amt = round10(line.creditAmount ?? line.debitAmount ?? line.total ?? (qty * uPrice));
      const cleanLine = {
        lineNumber: idx + 1,
        operationType: line.operationType || "SG",
        ...(line.operationDate ? { operationDate: line.operationDate } : {}),
        productCode: String(line.productCode || line.code || "SOFT"),
        productDescription: String(line.productDescription || line.description || "Serviço"),
        quantity: qty,
        unitOfMeasure: line.unitOfMeasure || "UN",
        unitPriceBase: uBase,
        unitPrice: uPrice,
        ...(docEntry.documentType !== 'NC' ? { creditAmount: amt } : { debitAmount: amt }),
        taxes: (line.taxes || []).map(t => {
          const cleanTax = {
            taxType: t.taxType || "IVA",
            taxCountryRegion: t.taxCountryRegion || "AO",
            taxCode: t.taxCode || "NOR",
            taxPercentage: round10(t.taxPercentage ?? 14),
            taxContribution: round10(t.taxContribution ?? 0)
          };
          if (t.taxAmount !== undefined) cleanTax.taxAmount = round10(t.taxAmount);
          if (t.taxExemptionCode) cleanTax.taxExemptionCode = t.taxExemptionCode;
          return cleanTax;
        }),
        settlementAmount: round10(line.settlementAmount ?? 0)
      };
      if (docEntry.documentType === 'NC' && line.reference) {
        cleanLine.referenceInfo = {
          reference: line.reference,
          reason: line.reason || "Devolução / Retificação"
        };
      }
      return cleanLine;
    });
  } else {
    docEntry.paymentReceipt = {
      sourceDocuments: (params.sourceDocuments || []).map((sd, idx) => ({
        lineNo: idx + 1,
        sourceDocumentID: {
          OriginatingON: sd.originatingON || sd.OriginatingON,
          documentDate: sd.documentDate
        },
        creditAmount: round10(sd.creditAmount || 0),
        debitAmount: round10(sd.debitAmount || 0)
      }))
    };
  }

  const payload = {
    schemaVersion,
    submissionUUID,
    taxRegistrationNumber: String(taxRegistrationNumber).trim(),
    submissionTimeStamp,
    softwareInfo: {
      softwareInfoDetail: getSoftwareInfoDetail(),
      jwsSoftwareSignature
    },
    numberOfEntries: 1,
    documents: [docEntry]
  };

  const agtResult = await postToAGT("/registarFactura", payload, { environment });

  let status = "EM_CONTINGENCIA";
  const responseData = agtResult.data || null;
  const errorMsg = agtResult.error || null;
  const reqId = responseData?.requestID || responseData?.requestId || null;

  if (agtResult.pendingCredentials) {
    status = "PENDENTE_CREDENCIAIS_AGT";
  } else if (agtResult.success && responseData && reqId) {
    status = "TRANSMITIDO"; // AGT recebeu submission e devolveu requestID; validação final exige consultar obterEstado
  } else if (responseData && Array.isArray(responseData.errorList) && responseData.errorList.length > 0) {
    status = "REJEITADO_AGT";
  } else if (!agtResult.success && [400, 401, 403, 422].includes(agtResult.status)) {
    status = "REJEITADO_AGT";
  }

  if (supabaseAdmin) {
    try {
      await supabaseAdmin.from("agt_logs").insert([{
        ...(empresa_id ? { empresa_id } : {}),
        document_no: docEntry.documentNo,
        action: `REGISTO_${docEntry.documentType}`,
        request_id: reqId,
        status,
        response: responseData || { error: errorMsg, pendingCredentials: Boolean(agtResult.pendingCredentials) },
        error: errorMsg || (status === "REJEITADO_AGT" ? JSON.stringify(responseData?.errorList) : null),
        created_at: new Date().toISOString()
      }]);

      if (empresa_id) {
        try {
          await supabaseAdmin.from("agt_requests").insert([{
            empresa_id,
            endpoint: "/registarFactura",
            request_uuid: submissionUUID,
            payload,
            response: responseData || { error: errorMsg },
            status_code: agtResult.status || (agtResult.success ? 200 : 503),
            http_status: agtResult.status || (agtResult.success ? 200 : 503),
            result_code: String(responseData?.resultCode ?? status),
            error_list: responseData?.errorList || null,
            status
          }]);
        } catch {}
      }
    } catch (dbErr) {
      console.error("[AGT-REGISTER-INVOICE] Erro ao persistir log:", dbErr.message);
    }
  }

  return {
    success: status === "TRANSMITIDO",
    pendingCredentials: Boolean(agtResult.pendingCredentials),
    contingency: status === "EM_CONTINGENCIA",
    schemaVersion,
    submissionUUID,
    status,
    requestID: reqId,
    jwsDocumentSignature,
    jwsSoftwareSignature,
    response: responseData || { error: errorMsg },
    error: status === "TRANSMITIDO" ? null : errorMsg,
    payloadSent: payload
  };
}
