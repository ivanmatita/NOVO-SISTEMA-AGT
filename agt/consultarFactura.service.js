import crypto from "crypto";
import { postToAGT } from "./agt.http.js";
import { getAgtSchemaVersion, getSoftwareInfoDetail } from "./agtCompliance.js";
import { generateSoftwareSignature } from "./signatures/softwareSignature.js";
import { generateInvoiceConsultSignature } from "./signatures/invoiceConsultSignature.js";

/**
 * Serviço para Consultar Factura Detalhada na AGT (Schema 2.0) - consultarFactura
 */
export async function consultarFacturaService({
  taxRegistrationNumber,
  invoiceNo,
  schemaVersion = getAgtSchemaVersion(),
  environment
}) {
  if (!taxRegistrationNumber || !invoiceNo) {
    throw new Error("taxRegistrationNumber e invoiceNo são obrigatórios.");
  }

  const submissionUUID = crypto.randomUUID();
  const submissionTimeStamp = new Date().toISOString();
  const jwsSoftwareSignature = await generateSoftwareSignature();
  const jwsSignature = await generateInvoiceConsultSignature(String(taxRegistrationNumber).trim(), String(invoiceNo).trim());

  const payload = {
    schemaVersion,
    submissionUUID,
    taxRegistrationNumber: String(taxRegistrationNumber).trim(),
    submissionTimeStamp,
    softwareInfo: {
      softwareInfoDetail: getSoftwareInfoDetail(),
      jwsSoftwareSignature
    },
    jwsSignature,
    invoiceNo: String(invoiceNo).trim()
  };

  return postToAGT("/consultarFactura", payload, { environment });
}
