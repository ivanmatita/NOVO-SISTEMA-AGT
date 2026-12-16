import { supabase } from '../lib/supabase';
import { authService } from './authService';
import { v5 as uuidv5 } from 'uuid';

const NAMESPACE_UUID = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';

function ensureValidUUID(id: string | number): string {
  if (!id) return uuidv5('default-collab', NAMESPACE_UUID);
  const strId = String(id);
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (uuidRegex.test(strId)) {
    return strId;
  }
  return uuidv5(strId, NAMESPACE_UUID);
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

export const attendanceService = {
  async getAttendance(empresa_id: string, mes_referencia: string) {
    if (!empresa_id || !mes_referencia) return null;
    
    try {
      const { data, error } = await supabase
        .from('hr_assiduidade')
        .select('*')
        .eq('empresa_id', empresa_id)
        .eq('mes_referencia', mes_referencia);

      if (error) {
        console.warn('[AttendanceService] Erro ao buscar assiduidade via Supabase, tentando API segura...', error.message);
        const headers = await getAuthHeaders();
        const res = await fetch(`/api/secure-rh/attendance?mes_referencia=${encodeURIComponent(mes_referencia)}`, { headers });
        if (res.ok) {
          const apiData = await res.json();
          if (Array.isArray(apiData)) {
            const result: Record<string, any> = {};
            apiData.forEach(item => {
              result[String(item.colaborador_id)] = {
                mapa: item.mapa || {},
                is_processed: !!item.is_processed
              };
            });
            return result;
          }
        }
        return null;
      }
      
      const result: Record<string, any> = {};
      (data || []).forEach(item => {
        result[String(item.colaborador_id)] = {
          mapa: item.mapa || {},
          is_processed: !!item.is_processed
        };
      });
      
      return result;
    } catch (err) {
      console.error('[AttendanceService] Falha crítica ao buscar assiduidade:', err);
      try {
        const headers = await getAuthHeaders();
        const res = await fetch(`/api/secure-rh/attendance?mes_referencia=${encodeURIComponent(mes_referencia)}`, { headers });
        if (res.ok) {
          const apiData = await res.json();
          if (Array.isArray(apiData)) {
            const result: Record<string, any> = {};
            apiData.forEach(item => {
              result[String(item.colaborador_id)] = {
                mapa: item.mapa || {},
                is_processed: !!item.is_processed
              };
            });
            return result;
          }
        }
      } catch (_) {}
      return null;
    }
  },

  async getAllProcessedAttendance(empresa_id: string) {
    if (!empresa_id) return [];
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/secure-rh/attendance?processed_only=1&empresa_id=${encodeURIComponent(empresa_id)}`, { headers });
      if (res.ok) {
        const apiData = await res.json();
        if (Array.isArray(apiData)) {
          return apiData.filter((r: any) => r.is_processed !== false);
        }
      }
    } catch (_) {}

    try {
      const { data, error } = await supabase
        .from('hr_assiduidade')
        .select('*')
        .eq('empresa_id', empresa_id)
        .eq('is_processed', true)
        .order('updated_at', { ascending: false });
      if (!error && Array.isArray(data)) {
        return data;
      }
    } catch (err) {
      console.error('[AttendanceService] Erro ao listar assiduidades processadas:', err);
    }
    return [];
  },

  async saveAttendanceMap(empresa_id: string, colaborador_id: string | number, mes_referencia: string, mapa: any) {
    if (!empresa_id || !colaborador_id || !mes_referencia) return;
    const safeColabId = ensureValidUUID(colaborador_id);

    try {
      const { data, error } = await supabase
        .from('hr_assiduidade')
        .upsert({
          empresa_id,
          colaborador_id: safeColabId,
          mes_referencia,
          mapa,
          updated_at: new Date().toISOString()
        }, {
          onConflict: 'colaborador_id,mes_referencia'
        });

      if (error) {
        console.warn('[AttendanceService] Erro no upsert Supabase, tentando API segura...', error.message);
        const headers = await getAuthHeaders(true);
        const res = await fetch('/api/secure-rh/attendance', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            colaborador_id: safeColabId,
            mes_referencia,
            mapa
          })
        });
        if (res.ok) return await res.json();
        throw error;
      }
      return data;
    } catch (err) {
      console.error('[AttendanceService] Erro ao salvar assiduidade:', err);
      try {
        const headers = await getAuthHeaders(true);
        const res = await fetch('/api/secure-rh/attendance', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            colaborador_id: safeColabId,
            mes_referencia,
            mapa
          })
        });
        if (res.ok) return await res.json();
      } catch (_) {}
      throw err;
    }
  },

  async setAttendanceProcessed(empresa_id: string, colaborador_id: string | number, mes_referencia: string, is_processed: boolean) {
    if (!empresa_id || !colaborador_id || !mes_referencia) return;
    const safeColabId = ensureValidUUID(colaborador_id);

    try {
      const headers = await getAuthHeaders(true);
      const res = await fetch('/api/secure-rh/attendance', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          colaborador_id: safeColabId,
          raw_colaborador_id: String(colaborador_id),
          mes_referencia,
          is_processed
        })
      });
      if (res.ok) return await res.json();
      if (res.status >= 400 && res.status < 500 && res.status !== 404) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Operação bloqueada pelas regras de assiduidade.');
      }
    } catch (apiErr: any) {
      if (apiErr?.message && !String(apiErr.message).includes('fetch') && !String(apiErr.message).includes('Network')) {
        throw apiErr;
      }
    }

    // Fallback Supabase check + update
    const { data: existingRows } = await supabase
      .from('hr_assiduidade')
      .select('id,is_processed')
      .eq('empresa_id', empresa_id)
      .eq('colaborador_id', safeColabId)
      .eq('mes_referencia', mes_referencia);

    const alreadyProcessed = Array.isArray(existingRows) && existingRows.some(r => r.is_processed === true);
    if (alreadyProcessed && is_processed === true) {
      throw new Error(`A assiduidade deste colaborador para ${mes_referencia} já foi processada e não pode ser processada novamente.`);
    }
    if (alreadyProcessed && is_processed === false) {
      const { data: payrollRows } = await supabase
        .from('hr_processamentos')
        .select('id,colaborador_id,dados_processamento')
        .eq('empresa_id', empresa_id)
        .eq('mes_referencia', mes_referencia);
      const hasPayroll = (payrollRows || []).some((r: any) =>
        [String(colaborador_id), safeColabId].includes(String(r.colaborador_id ?? '')) ||
        [String(colaborador_id), safeColabId].includes(String(r.dados_processamento?.employee?.id ?? ''))
      );
      if (hasPayroll) {
        throw new Error('Não é possível desprocessar a assiduidade sem desprocessar primeiro o salário deste colaborador neste mês.');
      }
    }

    const { data, error } = await supabase
      .from('hr_assiduidade')
      .upsert({
        empresa_id,
        colaborador_id: safeColabId,
        mes_referencia,
        is_processed,
        updated_at: new Date().toISOString()
      }, {
        onConflict: 'colaborador_id,mes_referencia'
      });

    if (error) throw new Error(error.message || 'Erro ao atualizar estado de assiduidade.');
    return data;
  },

  async deleteAttendance(empresa_id: string, colaborador_id: string | number, mes_referencia: string) {
    if (!empresa_id || !colaborador_id || !mes_referencia) {
      throw new Error('Dados insuficientes para apagar assiduidade.');
    }
    const safeColabId = ensureValidUUID(colaborador_id);

    try {
      const headers = await getAuthHeaders();
      const res = await fetch(
        `/api/secure-rh/attendance?colaborador_id=${encodeURIComponent(safeColabId)}&raw_colaborador_id=${encodeURIComponent(String(colaborador_id))}&mes_referencia=${encodeURIComponent(mes_referencia)}&empresa_id=${encodeURIComponent(empresa_id)}`,
        { method: 'DELETE', headers }
      );
      if (res.ok) return true;
      if (res.status >= 400 && res.status < 500 && res.status !== 404) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || 'Não é possível apagar esta assiduidade.');
      }
    } catch (apiErr: any) {
      if (apiErr?.message && !String(apiErr.message).includes('fetch') && !String(apiErr.message).includes('Network')) {
        throw apiErr;
      }
    }

    // Fallback chain verification
    const [{ data: ordens }, { data: payrollRows }] = await Promise.all([
      supabase.from('hr_ordens_transferencia').select('id,ordem_ref,dados_ordem').eq('empresa_id', empresa_id).eq('mes_referencia', mes_referencia),
      supabase.from('hr_processamentos').select('id,colaborador_id,dados_processamento').eq('empresa_id', empresa_id).eq('mes_referencia', mes_referencia)
    ]);
    const matchSet = new Set([String(colaborador_id), safeColabId]);
    const hasTransfer = (ordens || []).some((o: any) =>
      Array.isArray(o?.dados_ordem?.employees) && o.dados_ordem.employees.some((e: any) => matchSet.has(String(e?.id ?? '')))
    );
    if (hasTransfer) {
      throw new Error('Salário já transferido. Apague primeiro a transferência de salário e desprocesse o salário antes de apagar a assiduidade.');
    }
    const hasPayroll = (payrollRows || []).some((r: any) =>
      matchSet.has(String(r.colaborador_id ?? '')) || matchSet.has(String(r.dados_processamento?.employee?.id ?? ''))
    );
    if (hasPayroll) {
      throw new Error('Não é possível apagar a assiduidade sem desprocessar primeiro o salário deste colaborador neste mês.');
    }

    const { error } = await supabase
      .from('hr_assiduidade')
      .delete()
      .eq('empresa_id', empresa_id)
      .eq('mes_referencia', mes_referencia)
      .in('colaborador_id', Array.from(matchSet));

    if (error) throw new Error(error.message || 'Erro ao apagar assiduidade no banco de dados.');
    return true;
  },

  async clearAttendance(empresa_id: string, colaborador_id: string | number, mes_referencia: string) {
    if (!empresa_id || !colaborador_id || !mes_referencia) return;
    const safeColabId = ensureValidUUID(colaborador_id);

    try {
       const { error } = await supabase
        .from('hr_assiduidade')
        .delete()
        .eq('empresa_id', empresa_id)
        .eq('colaborador_id', safeColabId)
        .eq('mes_referencia', mes_referencia)
        .eq('is_processed', false);

       if (error) {
         console.warn('[AttendanceService] Erro ao deletar no Supabase, tentando API segura...', error.message);
         const headers = await getAuthHeaders();
         const res = await fetch(`/api/secure-rh/attendance?colaborador_id=${safeColabId}&mes_referencia=${encodeURIComponent(mes_referencia)}`, {
           method: 'DELETE',
           headers
         });
         if (res.ok) return true;
         throw error;
       }
       return true;
    } catch(err) {
       console.error('[AttendanceService] Erro ao apagar assiduidade:', err);
       try {
         const headers = await getAuthHeaders();
         const res = await fetch(`/api/secure-rh/attendance?colaborador_id=${safeColabId}&mes_referencia=${encodeURIComponent(mes_referencia)}`, {
           method: 'DELETE',
           headers
         });
         if (res.ok) return true;
       } catch (_) {}
       throw err;
    }
  }
};
