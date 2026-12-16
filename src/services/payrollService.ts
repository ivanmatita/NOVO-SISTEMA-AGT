import { supabase } from '../lib/supabase';
import { authService } from './authService';
import { v5 as uuidv5 } from 'uuid';

const NAMESPACE_UUID = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

function toDbColabId(id: string | number): string | number {
  const str = String(id ?? '').trim();
  if (/^\d+$/.test(str)) {
    return parseInt(str, 10);
  }
  return str;
}

function getColabIdCandidates(id: string | number): string[] {
  const raw = String(id ?? '').trim();
  if (!raw) return [];
  const candidates = new Set<string>([raw]);
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(raw)) {
    candidates.add(uuidv5(raw, NAMESPACE_UUID));
  }
  return Array.from(candidates);
}

async function getAuthHeaders(includeJson = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (includeJson) headers['Content-Type'] = 'application/json';
  try {
    const session = await authService.getSessionSafe();
    if (session?.access_token) headers['Authorization'] = `Bearer ${session.access_token}`;
  } catch (_) {}
  return headers;
}

export const payrollService = {
  async getProcessedPayroll(empresa_id: string, mes_referencia?: string) {
    if (!empresa_id) return [];

    const normalizeRows = (rows: any[]) =>
      (Array.isArray(rows) ? rows : []).map((item: any): Record<string, any> => ({
        ...item,
        id: item.id,
        colaborador_id: String(item.dados_processamento?.employee?.id ?? item.colaborador_id ?? ''),
        raw_colaborador_id: item.colaborador_id,
        mes_referencia: item.mes_referencia || item.dados_processamento?.period,
        dados_processamento: item.dados_processamento,
        is_processed: item.is_processed !== false
      }));

    try {
      let query = supabase.from('hr_processamentos').select('*').eq('empresa_id', empresa_id);
      if (mes_referencia) {
        query = query.eq('mes_referencia', mes_referencia);
      }

      const { data, error } = await query;

      if (!error && Array.isArray(data) && data.length > 0) {
        return normalizeRows(data);
      }

      const url = mes_referencia
        ? `/api/secure-rh/payroll?mes_referencia=${encodeURIComponent(mes_referencia)}&empresa_id=${encodeURIComponent(empresa_id)}`
        : `/api/secure-rh/payroll?empresa_id=${encodeURIComponent(empresa_id)}`;
      const headers = await getAuthHeaders();
      const res = await fetch(url, { headers });
      if (res.ok) {
        const apiData = await res.json();
        return normalizeRows(apiData);
      }
      return data ? normalizeRows(data) : [];
    } catch (err) {
      console.error('[PayrollService] Falha ao carregar processamentos:', err);
      try {
        const url = mes_referencia
          ? `/api/secure-rh/payroll?mes_referencia=${encodeURIComponent(mes_referencia)}&empresa_id=${encodeURIComponent(empresa_id)}`
          : `/api/secure-rh/payroll?empresa_id=${encodeURIComponent(empresa_id)}`;
        const headers = await getAuthHeaders();
        const res = await fetch(url, { headers });
        if (res.ok) {
          const apiData = await res.json();
          return normalizeRows(apiData);
        }
      } catch (_) {}
      return [];
    }
  },

  async savePayroll(empresa_id: string, colaborador_id: string | number, mes_referencia: string, dados_processamento: any) {
    if (!empresa_id || !colaborador_id || !mes_referencia) {
      throw new Error('Dados obrigatórios em falta para gravar o processamento salarial.');
    }

    const dbColabId = toDbColabId(colaborador_id);

    try {
      const headers = await getAuthHeaders(true);
      const res = await fetch('/api/secure-rh/payroll', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          empresa_id,
          colaborador_id: dbColabId,
          raw_colaborador_id: String(colaborador_id),
          mes_referencia,
          dados_processamento,
          is_processed: true
        })
      });
      if (res.ok) {
        return await res.json();
      }
      if (res.status >= 400 && res.status < 500 && res.status !== 404) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Erro ao validar processamento salarial no servidor.');
      }
    } catch (apiErr: any) {
      if (apiErr?.message && !String(apiErr.message).includes('fetch') && !String(apiErr.message).includes('Network')) {
        throw apiErr;
      }
      console.warn('[PayrollService] API /api/secure-rh/payroll indisponível, usando Supabase direto:', apiErr);
    }

    const { data, error } = await supabase
      .from('hr_processamentos')
      .upsert(
        {
          empresa_id,
          colaborador_id: dbColabId,
          mes_referencia,
          dados_processamento,
          is_processed: true,
          updated_at: new Date().toISOString()
        },
        {
          onConflict: 'empresa_id,colaborador_id,mes_referencia'
        }
      )
      .select();

    if (error) {
      throw new Error(error.message || 'Erro ao guardar processamento salarial no banco de dados.');
    }
    return Array.isArray(data) ? data[0] : data;
  },

  async desprocessarPayroll(empresa_id: string, colaborador_id: string | number, mes_referencia: string) {
    if (!empresa_id || !colaborador_id || !mes_referencia) {
      throw new Error('Identificação do colaborador e período obrigatórios para desprocessar.');
    }

    const dbColabId = toDbColabId(colaborador_id);
    const candidates = getColabIdCandidates(colaborador_id);
    let apiSuccess = false;

    try {
      const headers = await getAuthHeaders(true);
      const res = await fetch(
        `/api/secure-rh/payroll?colaborador_id=${encodeURIComponent(String(dbColabId))}&mes_referencia=${encodeURIComponent(mes_referencia)}&empresa_id=${encodeURIComponent(empresa_id)}`,
        {
          method: 'DELETE',
          headers,
          body: JSON.stringify({
            empresa_id,
            colaborador_id: dbColabId,
            raw_colaborador_id: String(colaborador_id),
            mes_referencia
          })
        }
      );
      if (res.ok) {
        apiSuccess = true;
      } else if (res.status >= 400 && res.status < 500 && res.status !== 404) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Não é possível desprocessar este salário.');
      } else {
        const errBody = await res.json().catch(() => ({}));
        console.warn('[PayrollService] API DELETE respondeu erro:', res.status, errBody);
      }
    } catch (apiErr: any) {
      if (apiErr?.message && !String(apiErr.message).includes('fetch') && !String(apiErr.message).includes('Network')) {
        throw apiErr;
      }
      console.warn('[PayrollService] Erro ao chamar API DELETE:', apiErr);
    }

    // Fallback & double-check direct Supabase delete matching raw or legacy UUIDv5 rows
    try {
      const [{ data: ordens }, { data: rows }] = await Promise.all([
        supabase.from('hr_ordens_transferencia').select('id,ordem_ref,dados_ordem').eq('empresa_id', empresa_id).eq('mes_referencia', mes_referencia),
        supabase.from('hr_processamentos').select('id,colaborador_id,dados_processamento').eq('empresa_id', empresa_id).eq('mes_referencia', mes_referencia)
      ]);

      const linkedOrder = (ordens || []).find((o: any) =>
        Array.isArray(o?.dados_ordem?.employees) && o.dados_ordem.employees.some((e: any) => candidates.includes(String(e?.id ?? '')))
      );
      if (!apiSuccess && linkedOrder) {
        throw new Error(`Salário já associado à Ordem de Transferência (${linkedOrder.ordem_ref || linkedOrder.id}). Apague primeiro a transferência de salário.`);
      }

      const matchingRows = (rows || []).filter((row: any) => {
        const rowColab = String(row.colaborador_id ?? '');
        const embeddedId = String(row.dados_processamento?.employee?.id ?? row.dados_processamento?.employee_id ?? '');
        return candidates.includes(rowColab) || candidates.includes(embeddedId);
      });

      if (!apiSuccess && matchingRows.some((r: any) => ['paid', 'transferido'].includes(String(r.dados_processamento?.status || '').toLowerCase()))) {
        throw new Error('Não é possível desprocessar este salário porque já foi transferido/pago. Apague primeiro a transferência de salário.');
      }

      const matchingIds = matchingRows.map((row: any) => row.id).filter(Boolean);

      if (matchingIds.length > 0) {
        const { error: delErr } = await supabase
          .from('hr_processamentos')
          .delete()
          .in('id', matchingIds)
          .eq('empresa_id', empresa_id);
        if (delErr && !apiSuccess) {
          throw new Error(delErr.message || 'Erro ao desprocessar registo no banco de dados.');
        }
      } else if (!apiSuccess) {
        // Direct candidate delete in case SELECT RLS hid or returned 0 rows
        const { error: eqErr } = await supabase
          .from('hr_processamentos')
          .delete()
          .eq('empresa_id', empresa_id)
          .eq('mes_referencia', mes_referencia)
          .eq('colaborador_id', dbColabId);
        if (eqErr) {
          throw new Error(eqErr.message || 'Erro ao desprocessar folha salarial.');
        }
      }
      return true;
    } catch (err: any) {
      if (apiSuccess) return true;
      throw err;
    }
  },

  async savePayrollInputs(empresa_id: string, employee_id: string | number, month: string, inputs: Record<string, any>) {
    if (!empresa_id || !employee_id || !month) return null;
    try {
      const headers = await getAuthHeaders(true);
      const res = await fetch('/api/payroll/save-inputs', {
        method: 'POST',
        headers,
        body: JSON.stringify({ empresa_id, employee_id, month, inputs })
      });
      if (res.ok) {
        return await res.json();
      }
    } catch (_) {}

    const key = `${employee_id}::${month}`;
    const { data: existing } = await supabase
      .from('documentos_empresa')
      .select('id')
      .eq('empresa_id', empresa_id)
      .eq('tipo', 'rh_payroll_inputs')
      .eq('titulo_documento', key)
      .maybeSingle();

    if (existing?.id) {
      const { data, error } = await supabase
        .from('documentos_empresa')
        .update({
          descricao: JSON.stringify(inputs),
          data_emissao: new Date().toISOString().split('T')[0],
          ativo: true
        })
        .eq('id', existing.id)
        .select();
      if (error) throw error;
      return Array.isArray(data) ? data[0] : data;
    }

    const { data, error } = await supabase
      .from('documentos_empresa')
      .insert({
        empresa_id,
        tipo: 'rh_payroll_inputs',
        titulo_documento: key,
        nome: `Inputs Salariais (${month})`,
        descricao: JSON.stringify(inputs),
        data_emissao: new Date().toISOString().split('T')[0],
        ativo: true
      })
      .select();
    if (error) throw error;
    return Array.isArray(data) ? data[0] : data;
  },

  async getPayrollInputs(empresa_id: string, month?: string): Promise<Record<string, any>> {
    if (!empresa_id) return {};
    try {
      const headers = await getAuthHeaders();
      const url = `/api/payroll/save-inputs?empresa_id=${encodeURIComponent(empresa_id)}${month ? `&month=${encodeURIComponent(month)}` : ''}`;
      const res = await fetch(url, { headers });
      if (res.ok) {
        const data = await res.json();
        if (data && typeof data === 'object' && !Array.isArray(data)) {
          return data;
        }
      }
    } catch (_) {}

    try {
      const { data, error } = await supabase
        .from('documentos_empresa')
        .select('titulo_documento,descricao')
        .eq('empresa_id', empresa_id)
        .eq('tipo', 'rh_payroll_inputs')
        .eq('ativo', true);
      if (error || !Array.isArray(data)) return {};
      const out: Record<string, any> = {};
      for (const row of data) {
        const [empId, rowMonth] = String(row.titulo_documento || '').split('::');
        if (!empId || !rowMonth) continue;
        if (month && rowMonth !== month) continue;
        try {
          out[`${empId}_${rowMonth}`] = JSON.parse(row.descricao || '{}');
        } catch {}
      }
      return out;
    } catch {
      return {};
    }
  }
};
