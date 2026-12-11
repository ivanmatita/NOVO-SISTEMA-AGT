import crypto from "crypto";
import { postToAGT } from "./agt.http.js";
import { getAgtSchemaVersion, getSoftwareInfoDetail } from "./agtCompliance.js";
import { generateSoftwareSignature } from "./signatures/softwareSignature.js";
import { generateInvoiceListSignature } from "./signatures/invoiceListSignature.js";

/**
 * Serviço para Listar Facturas Electrónicas na AGT (Schema 2.0) - listarFacturas
 */
export async function listarFacturasService({
  taxRegistrationNumber,
  queryStartDate,
  queryEndDate,
  schemaVersion = getAgtSchemaVersion(),
  environment
}) {
  if (!taxRegistrationNumber || !queryStartDate || !queryEndDate) {
    throw new Error("Os campos taxRegistrationNumber, queryStartDate e queryEndDate são obrigatórios.");
  }

  const cleanNif = String(taxRegistrationNumber).trim();
  const submissionUUID = crypto.randomUUID();
  const submissionTimeStamp = new Date().toISOString();
  const jwsSoftwareSignature = await generateSoftwareSignature();
  const jwsSignature = await generateInvoiceListSignature(cleanNif, queryStartDate, queryEndDate);

  const payload = {
    schemaVersion,
    submissionUUID,
    taxRegistrationNumber: cleanNif,
    submissionTimeStamp,
    softwareInfo: {
      softwareInfoDetail: getSoftwareInfoDetail(),
      jwsSoftwareSignature
    },
    jwsSignature,
    queryStartDate,
    queryEndDate
  };

  return postToAGT("/listarFacturas", payload, { environment });
}
