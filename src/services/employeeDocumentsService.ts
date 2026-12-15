import { supabase } from '../lib/supabase';

export const IDENTIFICATION_DOC_TYPES = [
  'Bilhete de Identidade',
  'DRM - Situação Militar',
  'Cartão da INSS',
  'Comprovativo Bancario',
  'Cartão Constribuinte',
  'Parecer da Policia Nacional',
  'Atestado Médico',
  'Curriculum',
  'Registo Criminal',
  'Certificado Habilitações',
  'Ficha Assinada',
  'Contrato',
] as const;

export interface UnifiedEmployeeDoc {
  id: string | number;
  employee_id: string | number;
  empresa_id?: string;
  nome: string;
  file_name?: string;
  tipo: string;
  type?: string;
  url: string;
  file_url?: string;
  description?: string;
  path?: string;
  tamanho?: number;
  created_at?: string;
  source?: 'documentos_empresa' | 'employee_documents';
}

const safeFileName = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_');

export const employeeDocumentsService = {
  async uploadFile(empresaId: string, employeeId: string | number, file: File): Promise<{ url: string; path: string }> {
    const filePath = `${empresaId}/employee_${employeeId}/${Date.now()}_${safeFileName(file.name)}`;
    const primary = await supabase.storage.from('employee-docs').upload(filePath, file, { upsert: false });
    if (!primary.error) {
      const { data } = supabase.storage.from('employee-docs').getPublicUrl(filePath);
      return { url: data?.publicUrl || '', path: filePath };
    }
    const fallback = await supabase.storage.from('media').upload(filePath, file, { upsert: false });
    if (fallback.error) throw fallback.error;
    const { data } = supabase.storage.from('media').getPublicUrl(filePath);
    return { url: data?.publicUrl || '', path: filePath };
  },

  async listEmployeeDocuments(empresaId: string | undefined, employeeId: string | number): Promise<UnifiedEmployeeDoc[]> {
    const empIdStr = String(employeeId);
    const results: UnifiedEmployeeDoc[] = [];
    const seenKeys = new Set<string>();

    // 1. Primary multi-environment storage: documentos_empresa (exists in BOTH PROD and STAGING)
    try {
      let q = supabase
        .from('documentos_empresa')
        .select('*')
        .eq('tipo', 'employee_document')
        .eq('titulo_documento', empIdStr)
        .eq('ativo', true)
        .order('created_at', { ascending: false });
      if (empresaId) q = q.eq('empresa_id', empresaId);

      const { data, error } = await q;
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          let meta: any = {};
          try {
            meta = row.descricao ? JSON.parse(row.descricao) : {};
          } catch {}
          const docType = meta.tipo || meta.type || 'Outro Documento';
          const fileName = meta.file_name || meta.nome || row.nome || 'Documento';
          const fileUrl = row.arquivo_url || meta.file_url || meta.url || '';
          const dedupKey = `${docType}::${fileName}::${fileUrl}`;
          if (!seenKeys.has(dedupKey)) {
            seenKeys.add(dedupKey);
            results.push({
              id: row.id,
              employee_id: employeeId,
              empresa_id: row.empresa_id,
              nome: fileName,
              file_name: fileName,
              tipo: docType,
              type: docType,
              url: fileUrl,
              file_url: fileUrl,
              description: meta.description || '',
              path: meta.path || '',
              tamanho: Number(meta.tamanho || 0),
              created_at: row.created_at,
              source: 'documentos_empresa'
            });
          }
        }
      }
    } catch {}

    // 2. Legacy/Staging table: employee_documents (optional if table exists in schema)
    try {
      let q2 = supabase
        .from('employee_documents')
        .select('*')
        .eq('employee_id', employeeId)
        .order('created_at', { ascending: false });
      if (empresaId) q2 = q2.eq('empresa_id', empresaId);

      const { data: edData, error: edErr } = await q2;
      if (!edErr && Array.isArray(edData)) {
        for (const row of edData) {
          const docType = row.tipo || row.type || 'Outro Documento';
          const fileName = row.nome || row.file_name || 'Documento';
          const fileUrl = row.url || row.file_url || '';
          const dedupKey = `${docType}::${fileName}::${fileUrl}`;
          if (!seenKeys.has(dedupKey)) {
            seenKeys.add(dedupKey);
            results.push({
              id: row.id,
              employee_id: row.employee_id,
              empresa_id: row.empresa_id,
              nome: fileName,
              file_name: fileName,
              tipo: docType,
              type: docType,
              url: fileUrl,
              file_url: fileUrl,
              description: row.description || '',
              path: row.path || '',
              tamanho: Number(row.tamanho || 0),
              created_at: row.created_at,
              source: 'employee_documents'
            });
          }
        }
      }
    } catch {}

    return results;
  },

  async saveEmployeeDocument(params: {
    id?: string | number;
    empresaId: string;
    employeeId: string | number;
    tipo: string;
    fileName: string;
    url: string;
    path?: string;
    tamanho?: number;
    description?: string;
  }) {
    const { id, empresaId, employeeId, tipo, fileName, url, path, tamanho, description } = params;
    const metaJson = JSON.stringify({
      employee_id: employeeId,
      tipo,
      type: tipo,
      nome: fileName,
      file_name: fileName,
      url,
      file_url: url,
      path: path || url,
      tamanho: tamanho || 0,
      description: description || ''
    });

    if (id) {
      const { error } = await supabase
        .from('documentos_empresa')
        .update({
          nome: `${tipo} - ${fileName}`,
          descricao: metaJson,
          arquivo_url: url,
          data_emissao: new Date().toISOString().split('T')[0],
          ativo: true
        })
        .eq('id', id)
        .eq('empresa_id', empresaId);
      if (error) throw error;
    } else {
      const { error } = await supabase.from('documentos_empresa').insert([
        {
          empresa_id: empresaId,
          tipo: 'employee_document',
          titulo_documento: String(employeeId),
          nome: `${tipo} - ${fileName}`,
          descricao: metaJson,
          arquivo_url: url,
          data_emissao: new Date().toISOString().split('T')[0],
          ativo: true
        }
      ]);
      if (error) throw error;
    }

    // Dual-write silently to employee_documents on environments where that table exists (STAGING)
    try {
      await supabase.from('employee_documents').insert([
        {
          empresa_id: empresaId,
          employee_id: employeeId,
          nome: fileName,
          tipo,
          url,
          path: path || url,
          tamanho: tamanho || 0
        }
      ]);
    } catch {}
  },

  async deleteEmployeeDocument(doc: UnifiedEmployeeDoc, empresaId?: string) {
    if (doc.source === 'employee_documents') {
      let q = supabase.from('employee_documents').delete().eq('id', doc.id);
      if (empresaId) q = q.eq('empresa_id', empresaId);
      const { error } = await q;
      if (error) throw error;
      return;
    }
    let q = supabase.from('documentos_empresa').delete().eq('id', doc.id);
    if (empresaId) q = q.eq('empresa_id', empresaId);
    const { error } = await q;
    if (error) throw error;
  }
};
