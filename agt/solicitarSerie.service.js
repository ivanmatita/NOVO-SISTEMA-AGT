import crypto from "crypto";
import { postToAGT } from "./agt.http.js";
import { getAgtBaseUrl, getAgtSchemaVersion, getSoftwareInfoDetail, resolveAgtEnvironment } from "./agtCompliance.js";
import { generateSoftwareSignature } from "./signatures/softwareSignature.js";
import { generateSerieSignature } from "./signatures/serieSignature.js";

/**
 * Solicita uma nova série fiscal oficial à AGT (solicitarSerie - Schema 2.0)
 * Nunca inventa aprovação automática se a AGT não responder positivamente.
 */
export async function solicitarSerieService(params) {
  const {
    taxRegistrationNumber,
    seriesYear,
    documentType,
    establishmentNumber = "SEDE",
    seriesContingencyIndicator = "N",
    environment
  } = params;

  if (!taxRegistrationNumber || !documentType || !seriesYear) {
    return {
      success: false,
      error: "Dados incompletos para solicitação de série (NIF, Tipo de Documento e Ano são obrigatórios).",
      retorno: null
    };
  }

  const env = resolveAgtEnvironment(environment);
  const schemaVersion = params.schemaVersion || getAgtSchemaVersion();
  const submissionUUID = params.submissionUUID || crypto.randomUUID();
  const submissionTimeStamp = new Date().toISOString();

  const jwsSoftwareSignature = generateSoftwareSignature();
  const jwsSignature = generateSerieSignature({
    taxRegistrationNumber,
    seriesYear,
    documentType,
    establishmentNumber,
    seriesContingencyIndicator
  });

  const payload = {
    schemaVersion,
    submissionUUID,
    taxRegistrationNumber: String(taxRegistrationNumber).trim(),
    submissionTimeStamp,
    softwareInfo: {
      softwareInfoDetail: getSoftwareInfoDetail(),
      jwsSoftwareSignature
    },
    seriesYear: Number(seriesYear),
    documentType: String(documentType).trim().toUpperCase(),
    establishmentNumber: String(establishmentNumber || "SEDE").trim(),
    seriesContingencyIndicator: String(seriesContingencyIndicator || "N").toUpperCase(),
    jwsSignature
  };

  const baseUrl = getAgtBaseUrl(env);
  const url = process.env.AGT_SERIE_URL || process.env.AGT_ADHESION_URL || `${baseUrl}/solicitarSerie`;

  const result = await postToAGT(payload, url, { environment: env });

  if (!result.success) {
    return {
      success: false,
      pendingCredentials: Boolean(result.pendingCredentials),
      transient: Boolean(result.transient),
      status: result.pendingCredentials ? "PENDENTE_CREDENCIAIS_AGT" : "FALHA_COMUNICACAO",
      error: result.error || "Falha na comunicação com a AGT",
      retorno: result.data?.retorno || null,
      fullResponse: result.data || null,
      submissionUUID,
      jwsSoftwareSignature,
      jwsSignature
    };
  }

  const agtData = result.data || {};
  const retornoObj = agtData?.retorno || null;
  const seriesResult = agtData.seriesFEResult || retornoObj?.dados || agtData.data || null;

  const isSuccess =
    Boolean(seriesResult && seriesResult.seriesCode) &&
    (agtData.resultCode === 1 ||
      (retornoObj && (retornoObj.codigo === 200 || retornoObj.codigo === 0 || retornoObj.estado === "SUCESSO")) ||
      Boolean(agtData.seriesFEResult));

  if (isSuccess) {
    return {
      success: true,
      status: "APROVADA",
      data: seriesResult,
      retorno: retornoObj,
      fullResponse: agtData,
      submissionUUID,
      jwsSoftwareSignature,
      jwsSignature
    };
  }

  const errorList = agtData.errorList || (retornoObj && Array.isArray(retornoObj.erros) ? retornoObj.erros : []);
  const errorMsg =
    errorList.length > 0
      ? errorList.map(e => `[${e.idError || e.codigo || "ERR"}] ${e.descriptionError || e.mensagem || "Erro desconhecido"}`).join(" | ")
      : retornoObj?.mensagem || agtData.mensagem || "Pedido de série não autorizado pela AGT";

  return {
    success: false,
    status: "REJEITADA",
    error: errorMsg,
    errorList,
    retorno: retornoObj,
    fullResponse: agtData,
    submissionUUID,
    jwsSoftwareSignature,
    jwsSignature
  };
}
