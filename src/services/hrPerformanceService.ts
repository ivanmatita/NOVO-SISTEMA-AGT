import { supabase } from '../lib/supabase';
import { authService } from './authService';

export interface PerformanceEvaluation {
  id: string;
  empresa_id: string;
  employee_id: string;
  employee_name: string;
  employee_role: string;
  worksite_name?: string;
  period: string;
  evaluator: string;
  eval_date: string;
  score_assiduidade: number;
  score_pontualidade: number;
  score_metas: number;
  score_comportamento: number;
  score_qualidade: number;
  nota_final: number;
  classificacao: 'Excelente' | 'Bom' | 'Satisfatório' | 'Em Melhoria';
  comportamento_desc: string;
  observacoes: string;
  plano_acao: string;
  created_at?: string;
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

export function computeClassification(avg: number): PerformanceEvaluation['classificacao'] {
  if (avg >= 4.3) return 'Excelente';
  if (avg >= 3.5) return 'Bom';
  if (avg >= 2.5) return 'Satisfatório';
  return 'Em Melhoria';
}

function normalizeEvalRow(row: any): PerformanceEvaluation {
  let parsed: any = {};
  try {
    parsed = typeof row.descricao === 'string' ? JSON.parse(row.descricao) : (row.descricao || row);
  } catch {
    parsed = row || {};
  }
  const scores = [
    Number(parsed.score_assiduidade ?? 4),
    Number(parsed.score_pontualidade ?? 4),
    Number(parsed.score_metas ?? 4),
    Number(parsed.score_comportamento ?? 4),
    Number(parsed.score_qualidade ?? 4),
  ];
  const avg = Number(parsed.nota_final ?? (scores.reduce((a, b) => a + b, 0) / 5).toFixed(2));
  return {
    id: String(row.id || parsed.id || ''),
    empresa_id: String(row.empresa_id || parsed.empresa_id || ''),
    employee_id: String(parsed.employee_id || String(row.titulo_documento || '').split('::')[0] || ''),
    employee_name: String(parsed.employee_name || row.nome || 'Colaborador'),
    employee_role: String(parsed.employee_role || 'Colaborador'),
    worksite_name: String(parsed.worksite_name || 'Sede'),
    period: String(parsed.period || String(row.titulo_documento || '').split('::')[1] || '2026'),
    evaluator: String(parsed.evaluator || 'Direcção / RH'),
    eval_date: String(parsed.eval_date || row.data_emissao || new Date().toISOString().split('T')[0]),
    score_assiduidade: scores[0],
    score_pontualidade: scores[1],
    score_metas: scores[2],
    score_comportamento: scores[3],
    score_qualidade: scores[4],
    nota_final: avg,
    classificacao: parsed.classificacao || computeClassification(avg),
    comportamento_desc: String(parsed.comportamento_desc || ''),
    observacoes: String(parsed.observacoes || ''),
    plano_acao: String(parsed.plano_acao || ''),
    created_at: row.created_at || parsed.created_at,
  };
}

export const hrPerformanceService = {
  async getEvaluations(empresa_id: string): Promise<PerformanceEvaluation[]> {
    if (!empresa_id) return [];
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/secure-rh/performance?empresa_id=${encodeURIComponent(empresa_id)}`, { headers });
      if (res.ok) {
        const rows = await res.json();
        return (Array.isArray(rows) ? rows : []).map(normalizeEvalRow);
      }
    } catch (_) {}

    try {
      const { data, error } = await supabase
        .from('documentos_empresa')
        .select('*')
        .eq('empresa_id', empresa_id)
        .eq('tipo', 'rh_desempenho_avaliacao')
        .eq('ativo', true)
        .order('created_at', { ascending: false });
      if (error || !Array.isArray(data)) return [];
      return data.map(normalizeEvalRow);
    } catch {
      return [];
    }
  },

  async saveEvaluation(empresa_id: string, payload: Omit<PerformanceEvaluation, 'id' | 'empresa_id' | 'nota_final' | 'classificacao'> & { id?: string }): Promise<PerformanceEvaluation> {
    if (!empresa_id || !payload.employee_id) {
      throw new Error('Empresa e colaborador são obrigatórios para gravar avaliação.');
    }
    const avg = Number((
      (Number(payload.score_assiduidade || 0) +
        Number(payload.score_pontualidade || 0) +
        Number(payload.score_metas || 0) +
        Number(payload.score_comportamento || 0) +
        Number(payload.score_qualidade || 0)) / 5
    ).toFixed(2));
    const fullData = {
      ...payload,
      empresa_id,
      nota_final: avg,
      classificacao: computeClassification(avg),
      updated_at: new Date().toISOString()
    };

    try {
      const headers = await getAuthHeaders(true);
      const res = await fetch('/api/secure-rh/performance', {
        method: 'POST',
        headers,
        body: JSON.stringify(fullData)
      });
      if (res.ok) {
        const saved = await res.json();
        return normalizeEvalRow(saved);
      }
      if (res.status >= 400 && res.status < 500 && res.status !== 404) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Erro ao gravar avaliação de desempenho.');
      }
    } catch (apiErr: any) {
      if (apiErr?.message && !String(apiErr.message).includes('fetch')) throw apiErr;
    }

    const docKey = `${payload.employee_id}::${payload.period}`;
    if (payload.id) {
      const { data, error } = await supabase
        .from('documentos_empresa')
        .update({
          titulo_documento: docKey,
          nome: payload.employee_name,
          descricao: JSON.stringify(fullData),
          data_emissao: payload.eval_date,
          ativo: true
        })
        .eq('id', payload.id)
        .eq('empresa_id', empresa_id)
        .select()
        .single();
      if (error) throw new Error(error.message || 'Erro ao atualizar avaliação.');
      return normalizeEvalRow(data);
    }

    const { data, error } = await supabase
      .from('documentos_empresa')
      .insert({
        empresa_id,
        tipo: 'rh_desempenho_avaliacao',
        titulo_documento: docKey,
        nome: payload.employee_name,
        descricao: JSON.stringify(fullData),
        data_emissao: payload.eval_date,
        ativo: true
      })
      .select()
      .single();
    if (error) throw new Error(error.message || 'Erro ao criar avaliação.');
    return normalizeEvalRow(data);
  },

  async deleteEvaluation(empresa_id: string, id: string): Promise<boolean> {
    if (!empresa_id || !id) return false;
    try {
      const headers = await getAuthHeaders();
      const res = await fetch(`/api/secure-rh/performance?id=${encodeURIComponent(id)}&empresa_id=${encodeURIComponent(empresa_id)}`, {
        method: 'DELETE',
        headers
      });
      if (res.ok) return true;
    } catch (_) {}

    const { error } = await supabase
      .from('documentos_empresa')
      .delete()
      .eq('id', id)
      .eq('empresa_id', empresa_id);
    if (error) throw new Error(error.message || 'Erro ao eliminar avaliação.');
    return true;
  }
};
