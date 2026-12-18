import { supabase } from '../lib/supabase';
import { authService } from './authService';
import { Profession } from '../types';

const normalizeProfession = (item: any): Profession => {
  if (!item) return item;
  const pName = item.name || item.nome || 'Profissão';
  const bSalary = Number(item.base_salary !== undefined ? item.base_salary : (item.salario_base || 0));
  const aSalarial = Number(item.acerto_salarial || 0);

  return {
    ...item,
    id: item.id,
    name: pName,
    nome: pName,
    inss_profession: item.inss_profession || '',
    base_salary: bSalary,
    salario_base: bSalary,
    acerto_salarial: aSalarial,
    descricao: item.descricao || '',
    empresa_id: item.empresa_id,
    created_at: item.created_at
  };
};

const normProfText = (val?: string | null) =>
  String(val || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export const professionService = {
  async getProfessions(empresa_id: string): Promise<Profession[]> {
    if (!empresa_id) return [];
    
    // 1. Tentar leitura direta via Supabase
    try {
      const { data, error } = await supabase
        .from('professions')
        .select('*')
        .eq('empresa_id', empresa_id)
        .order('created_at', { ascending: false });

      if (!error && Array.isArray(data) && data.length > 0) {
        return data.map(normalizeProfession);
      }
    } catch (err) {
      console.warn('[ProfessionService] Falha na consulta direta ao Supabase:', err);
    }

    // 2. Fallback resiliente para a API serverless segura com service_role
    try {
      const session = await authService.getSessionSafe();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }

      const res = await fetch(`/api/secure-rh/professions?empresa_id=${empresa_id}`, { headers });
      if (res.ok) {
        const apiData = await res.json();
        if (Array.isArray(apiData) && apiData.length > 0) {
          return apiData.map(normalizeProfession);
        }
      }
    } catch (fallbackErr) {
      console.error('[ProfessionService] Erro no fallback API de profissões:', fallbackErr);
    }

    return [];
  },

  async saveProfession(empresa_id: string, payload: Partial<Profession>): Promise<any> {
    if (!empresa_id || !payload) return null;
    const pName = (payload.name || payload.nome || '').trim();
    if (!pName) {
      throw new Error('O nome da profissão é obrigatório.');
    }
    const bSalary = Number(payload.base_salary !== undefined ? payload.base_salary : (payload.salario_base || 0));
    const aSalarial = Number(payload.acerto_salarial || 0);

    const { id, ...dataToSave } = payload;

    // Verificação anti-duplicação dentro da empresa
    try {
      const { data: existingList } = await supabase
        .from('professions')
        .select('id, name, nome')
        .eq('empresa_id', empresa_id);
      const dup = (existingList || []).find(
        (p: any) =>
          (!id || String(p.id) !== String(id)) &&
          normProfText(p.name || p.nome) === normProfText(pName)
      );
      if (dup) {
        throw new Error(`Registo duplicado: a profissão "${dup.name || dup.nome}" já está registada nesta empresa.`);
      }
    } catch (dupCheckErr: any) {
      if (dupCheckErr?.message?.startsWith('Registo duplicado:')) {
        throw dupCheckErr;
      }
    }

    const finalPayload = {
      ...dataToSave,
      empresa_id,
      name: pName,
      nome: pName,
      base_salary: bSalary,
      salario_base: bSalary,
      acerto_salarial: aSalarial,
      inss_profession: payload.inss_profession || null,
      descricao: payload.descricao || null
    };

    try {
      // 1. Tentar gravação direta via Supabase
      if (id) {
        // UPDATE
        const { data, error } = await supabase
          .from('professions')
          .update(finalPayload)
          .eq('id', id)
          .eq('empresa_id', empresa_id)
          .select()
          .single();
        
        if (!error && data) {
          return normalizeProfession(data);
        }
        throw error || new Error('Erro no update Supabase');
      } else {
        // INSERT
        const { data, error } = await supabase
          .from('professions')
          .insert([finalPayload])
          .select()
          .single();
        
        if (!error && data) {
          return normalizeProfession(data);
        }
        throw error || new Error('Erro no insert Supabase');
      }
    } catch (err) {
      console.warn('[ProfessionService] Falha na gravação direta, usando fallback serverless seguro:', err);
      try {
        const session = await authService.getSessionSafe();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (session?.access_token) {
          headers['Authorization'] = `Bearer ${session.access_token}`;
        }

        const endpoint = id ? `/api/secure-rh/professions/${id}` : '/api/secure-rh/professions';
        const method = id ? 'PUT' : 'POST';

        const res = await fetch(endpoint, {
          method,
          headers,
          body: JSON.stringify({ ...finalPayload, id })
        });

        if (res.ok) {
          const apiSaved = await res.json();
          return normalizeProfession(apiSaved);
        }
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Falha ao salvar profissão via API segura');
      } catch (apiErr) {
        console.error('[ProfessionService] Erro final ao salvar profissão:', apiErr);
        throw apiErr;
      }
    }
  },

  async deleteProfession(empresa_id: string, id: string): Promise<boolean> {
    if (!empresa_id || !id) return false;

    // Bloquear eliminação se houver funcionários vinculados ou com salários já processados (histórico salarial)
    const { data: targetProf } = await supabase
      .from('professions')
      .select('id, name, nome')
      .eq('id', id)
      .eq('empresa_id', empresa_id)
      .maybeSingle();
    const targetNameNorm = normProfText(targetProf?.name || targetProf?.nome);

    const { data: linkedEmps } = await supabase
      .from('colaboradores')
      .select('id, profession_id, profession_name, role, cargo')
      .eq('empresa_id', empresa_id);

    const matchingEmpIds = new Set(
      (linkedEmps || [])
        .filter((e: any) =>
          String(e.profession_id || '') === String(id) ||
          (targetNameNorm && (
            normProfText(e.profession_name) === targetNameNorm ||
            normProfText(e.role) === targetNameNorm ||
            normProfText(e.cargo) === targetNameNorm
          ))
        )
        .map((e: any) => String(e.id))
    );

    const { data: payrollRows } = await supabase
      .from('hr_processamentos')
      .select('id, colaborador_id, dados_processamento')
      .eq('empresa_id', empresa_id);

    const hasPayrollHistory = (payrollRows || []).some((pr: any) => {
      const cid = String(pr.colaborador_id ?? pr.dados_processamento?.employee?.id ?? '');
      const procProfId = String(pr.dados_processamento?.employee?.profession_id ?? '');
      const procProfNorm = normProfText(
        pr.dados_processamento?.employee?.profession_name ||
        pr.dados_processamento?.employee?.role
      );
      return matchingEmpIds.has(cid) || procProfId === String(id) || (targetNameNorm && procProfNorm === targetNameNorm);
    });

    if (hasPayrollHistory) {
      throw new Error('Não é possível apagar esta profissão porque existem funcionários com salários já processados (histórico salarial registado).');
    }

    if (matchingEmpIds.size > 0) {
      throw new Error('Não é possível apagar esta profissão porque existem colaboradores vinculados à mesma.');
    }

    try {
      // 1. Tentar exclusão direta via Supabase
      const { error } = await supabase
        .from('professions')
        .delete()
        .eq('id', id)
        .eq('empresa_id', empresa_id);

      if (!error) return true;
      throw error;
    } catch (err: any) {
      console.warn('[ProfessionService] Falha na exclusão direta, usando fallback API segura:', err);
      const session = await authService.getSessionSafe();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (session?.access_token) {
        headers['Authorization'] = `Bearer ${session.access_token}`;
      }

      const res = await fetch(`/api/secure-rh/professions/${id}`, {
        method: 'DELETE',
        headers
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || 'Erro ao apagar profissão.');
      }
      return true;
    }
  }
};

