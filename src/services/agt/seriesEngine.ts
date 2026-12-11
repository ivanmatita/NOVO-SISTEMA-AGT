import { supabase } from "../../lib/supabase";

/**
 * =====================================================
 * MOTOR OFICIAL DE SÉRIES FE (TRANSACCIONAL COM LOCK OPTIMISTA)
 * Impede duplicação de números sequenciais em concorrência.
 * =====================================================
 */
export async function gerarNumeroFiscal(params: any) {
  const { empresa_id, tipo_documento } = params;
  if (!empresa_id) {
    throw new Error("empresa_id é obrigatório para geração sequencial de série.");
  }

  const docTypeMap: Record<string, string> = {
    'Fatura': 'FT',
    'Factura': 'FT',
    'Fatura Recibo': 'FR',
    'Factura Recibo': 'FR',
    'Factura Simplificada': 'FS',
    'Fatura Simplificada': 'FS',
    'Nota de Crédito': 'NC',
    'Nota de Débito': 'ND',
    'Recibo': 'RC',
    'Orçamento': 'OR',
    'Fatura Proforma': 'PP',
    'Guia de Remessa': 'GR',
    'Guia de Transporte': 'GT'
  };
  const prefix = docTypeMap[tipo_documento] || tipo_documento || 'FT';

  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const { data: serie, error } = await supabase
      .from("series_fiscais")
      .select("*")
      .eq("empresa_id", empresa_id)
      .eq("tipo", tipo_documento)
      .eq("ativo", true)
      .single();

    if (error || !serie) {
      throw new Error(`Série fiscal não encontrada para ${tipo_documento}`);
    }

    if (serie.series_status === "F" || serie.series_status === "FECHADA") {
      throw new Error("Série AGT fechada — não permite novas emissões.");
    }

    if (!serie.synced_from_agt) {
      throw new Error("Série não autorizada/sincronizada pela AGT.");
    }

    const currentNumber = Number(serie.proximo_numero || serie.first_document_no || 1);
    if (serie.last_document_no && currentNumber > Number(serie.last_document_no)) {
      throw new Error("Limite autorizado da série AGT atingido.");
    }

    // Lock optimista (CAS): actualiza apenas se proximo_numero ainda for igual a currentNumber
    const { data: updated, error: updateError } = await supabase
      .from("series_fiscais")
      .update({
        proximo_numero: currentNumber + 1,
        ultimo_numero: currentNumber,
        updated_at: new Date().toISOString()
      })
      .eq("id", serie.id)
      .eq("empresa_id", empresa_id)
      .eq("proximo_numero", currentNumber)
      .select("id, proximo_numero")
      .maybeSingle();

    if (updateError) {
      throw new Error(`Erro ao reservar número sequencial: ${updateError.message}`);
    }

    if (updated) {
      let serieClean = serie.serie || 'S1';
      const yr = serie.ano || new Date().getFullYear();
      if (serieClean === String(yr) || serieClean === 'default') {
        serieClean = 'S1';
      }
      if (serieClean.includes('/')) {
        return `${prefix} ${serieClean}/${String(currentNumber).padStart(6, '0')}`;
      }
      return `${prefix} ${serieClean}/${yr}/${String(currentNumber).padStart(6, '0')}`;
    }

    // Colisão concorrente detectada: aguardar breve backoff e repetir com novo próximo número
    await new Promise(resolve => setTimeout(resolve, 40 * attempt));
  }

  throw new Error("Conflito concorrente persistente ao atribuir numeração sequencial da série fiscal.");
}
