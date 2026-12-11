import { postToAGT } from "./agt.http.js";
import { getAgtSchemaVersion, getSoftwareInfoDetail } from "./agtCompliance.js";
import { generateSoftwareSignature } from "./signatures/softwareSignature.js";
import { generateRequestSignature } from "./signatures/requestSignature.js";

/**
 * Serviço para Consultar o Estado da Submissão na AGT (Schema 2.0) - obterEstado
 */
export async function obterEstadoService({
  taxRegistrationNumber,
  requestID,
  schemaVersion = getAgtSchemaVersion(),
  environment
}) {
  if (!taxRegistrationNumber || !requestID) {
    throw new Error("taxRegistrationNumber e requestID são obrigatórios.");
  }

  const submissionTimeStamp = new Date().toISOString();
  const jwsSoftwareSignature = await generateSoftwareSignature();
  const jwsSignature = await generateRequestSignature(requestID, taxRegistrationNumber);

  const payload = {
    schemaVersion,
    taxRegistrationNumber: String(taxRegistrationNumber).trim(),
    submissionTimeStamp,
    softwareInfo: {
      softwareInfoDetail: getSoftwareInfoDetail(),
      jwsSoftwareSignature
    },
    requestID,
    jwsSignature
  };

  return postToAGT("/obterEstado", payload, { environment });
}
