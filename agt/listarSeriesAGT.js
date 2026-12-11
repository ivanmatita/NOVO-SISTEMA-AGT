import crypto from "crypto";
import { generateSeriesListSignature } from "./signatures/seriesListSignature.js";
import { generateSoftwareSignature } from "./signatures/softwareSignature.js";
import { postToAGT } from "./agt.http.js";
import { getAgtBaseUrl, getAgtSchemaVersion, getSoftwareInfoDetail, resolveAgtEnvironment } from "./agtCompliance.js";

/**
 * Sincroniza as séries autorizadas da tabela agt_series (por empresa) para series_fiscais
 */
export async function sincronizarSeriesAGT(supabase, empresaId = null) {
  let q = supabase.from("agt_series").select("*");
  if (empresaId) q = q.eq("empresa_id", empresaId);
  const { data: agtSeries, error: fetchErr } = await q;

  if (fetchErr || !agtSeries || agtSeries.length === 0) {
    return;
  }

  for (const agt of agtSeries) {
    if (!agt.series_code || !agt.empresa_id) continue;

    const { data: local, error: checkErr } = await supabase
      .from("series_fiscais")
      .select("*")
      .eq("empresa_id", agt.empresa_id)
      .eq("serie", agt.series_code)
      .maybeSingle();

    if (checkErr) continue;

    const firstDocNo = agt.first_document_no ? Number(agt.first_document_no) : 1;
    const lastDocNo = agt.last_document_no ? Number(agt.last_document_no) : 999999;
    const isClosed = agt.series_status === "F" || agt.series_status === "FECHADA";
    const isApproved = ["A", "ATIVA", "APROVADA"].includes(String(agt.series_status || "").toUpperCase());

    if (local) {
      await supabase
        .from("series_fiscais")
        .update({
          series_status: agt.series_status,
          synced_from_agt: isApproved || isClosed,
          ativo: isClosed ? false : isApproved ? local.ativo : local.ativo,
          tax_registration_number: agt.tax_registration_number,
          establishment_number: agt.establishment_number,
          authorized_quantity: agt.authorized_quantity ? Number(agt.authorized_quantity) : null,
          first_document_no: firstDocNo,
          last_document_no: lastDocNo,
          contingency_indicator: agt.contingency_indicator,
          updated_at: new Date().toISOString()
        })
        .eq("id", local.id)
        .eq("empresa_id", agt.empresa_id);
    } else if (isApproved) {
      await supabase
        .from("series_fiscais")
        .insert({
          empresa_id: agt.empresa_id,
          serie: agt.series_code,
          tipo: agt.document_type || "FT",
          ano: agt.series_year || new Date().getFullYear(),
          descricao: `Série oficial AGT (${agt.series_status})`,
          proximo_numero: firstDocNo,
          ativo: !isClosed,
          synced_from_agt: true,
          series_status: agt.series_status,
          tax_registration_number: agt.tax_registration_number,
          establishment_number: agt.establishment_number,
          authorized_quantity: agt.authorized_quantity ? Number(agt.authorized_quantity) : null,
          first_document_no: firstDocNo,
          last_document_no: lastDocNo,
          contingency_indicator: agt.contingency_indicator,
          utilizador_id: agt.utilizador_id || null
        });
    }
  }
}

/**
 * Serviço Principal de Listar Séries na AGT (Schema 2.0)
 */
export async function listarSeriesAGT({
  supabase,
  empresa,
  establishmentNumber = "SEDE",
  seriesYear = null,
  seriesStatus = null,
  documentType = null,
  environment
}) {
  if (!empresa?.id) {
    throw new Error("empresa_id é obrigatório para sincronizar séries com isolamento multiempresa.");
  }
  const nif = empresa.nif || empresa.tax_registration_number;
  if (!nif) {
    throw new Error("NIF da empresa é obrigatório para consultar séries na AGT.");
  }

  const env = resolveAgtEnvironment(environment);
  const schemaVersion = getAgtSchemaVersion();
  const submissionTimeStamp = new Date().toISOString();
  const jwsSignature = generateSeriesListSignature(nif);
  const jwsSoftwareSignature = generateSoftwareSignature();

  const payload = {
    schemaVersion,
    taxRegistrationNumber: String(nif).trim(),
    submissionTimeStamp,
    jwsSignature,
    softwareInfo: {
      softwareInfoDetail: getSoftwareInfoDetail(),
      jwsSoftwareSignature
    }
  };

  if (seriesYear) payload.seriesYear = Number(seriesYear);
  if (seriesStatus) payload.seriesStatus = seriesStatus;
  if (documentType) payload.documentType = documentType;
  if (establishmentNumber) payload.establishmentNumber = String(establishmentNumber);

  const url = process.env.AGT_LISTAR_SERIES_URL || `${getAgtBaseUrl(env)}/listarSeries`;
  const response = await postToAGT(url, payload, { environment: env });

  if (!response.success || !response.data || !response.data.seriesInfo) {
    const err = new Error(response.error || "Resposta inválida da AGT ao listar séries.");
    err.pendingCredentials = Boolean(response.pendingCredentials);
    err.status = response.status || 400;
    throw err;
  }

  const result = response.data;

  for (const serie of result.seriesInfo) {
    const { data: existente } = await supabase
      .from("agt_series")
      .select("*")
      .eq("empresa_id", empresa.id)
      .eq("series_code", serie.seriesCode)
      .maybeSingle();

    if (existente) {
      await supabase
        .from("agt_series")
        .update({
          series_status: serie.seriesStatus,
          first_document_no: String(serie.firstDocumentApproved || ""),
          last_document_no: String(serie.lastDocumentApproved || ""),
          first_document_created: String(serie.firstDocumentCreated || ""),
          last_document_created: String(serie.lastDocumentCreated || ""),
          invoicing_method: serie.invoicingMethod,
          synced_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq("id", existente.id)
        .eq("empresa_id", empresa.id);
    } else {
      await supabase
        .from("agt_series")
        .insert({
          empresa_id: empresa.id,
          tax_registration_number: payload.taxRegistrationNumber,
          series_code: serie.seriesCode,
          document_type: serie.documentType,
          series_year: Number(serie.seriesYear),
          series_status: serie.seriesStatus,
          series_creation_date: serie.seriesCreationDate,
          first_document_no: String(serie.firstDocumentApproved || ""),
          last_document_no: String(serie.lastDocumentApproved || ""),
          first_document_created: String(serie.firstDocumentCreated || ""),
          last_document_created: String(serie.lastDocumentCreated || ""),
          invoicing_method: serie.invoicingMethod,
          contingency_indicator: serie.seriesContingencyIndicator || "N",
          synced_at: new Date().toISOString(),
          status: "APROVADA",
          active: true
        });
    }
  }

  await sincronizarSeriesAGT(supabase, empresa.id);
  return result;
}
