import { postToAGT } from "./agt.http.js";
import { getAgtSchemaVersion, getSoftwareInfoDetail } from "./agtCompliance.js";
import { generateSoftwareSignature } from "./signatures/softwareSignature.js";
import { generateSeriesListSignature } from "./signatures/seriesListSignature.js";

/**
 * Serviço para Listar Séries da AGT (Schema 2.0)
 */
export async function listSeriesService({
  taxRegistrationNumber,
  seriesCode = null,
  seriesYear = null,
  seriesStatus = null,
  documentType = null,
  establishmentNumber = "SEDE",
  schemaVersion = getAgtSchemaVersion(),
  environment
}) {
  if (!taxRegistrationNumber) {
    throw new Error("taxRegistrationNumber é obrigatório para listar séries.");
  }

  const cleanNif = String(taxRegistrationNumber).trim();
  const submissionTimeStamp = new Date().toISOString();
  const jwsSoftwareSignature = await generateSoftwareSignature();
  const jwsSignature = await generateSeriesListSignature(cleanNif);

  const payload = {
    schemaVersion,
    taxRegistrationNumber: cleanNif,
    submissionTimeStamp,
    ...(seriesCode ? { seriesCode: String(seriesCode).trim() } : {}),
    ...(seriesYear ? { seriesYear: Number(seriesYear) } : {}),
    ...(seriesStatus ? { seriesStatus: String(seriesStatus).trim() } : {}),
    ...(documentType ? { documentType: String(documentType).trim() } : {}),
    establishmentNumber: String(establishmentNumber || "SEDE").trim(),
    jwsSignature,
    softwareInfo: {
      softwareInfoDetail: getSoftwareInfoDetail(),
      jwsSoftwareSignature
    }
  };

  return postToAGT("/listarSeries", payload, { environment });
}
