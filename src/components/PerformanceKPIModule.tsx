import React, { useEffect, useMemo, useState } from 'react';
import { v5 as uuidv5 } from 'uuid';
import {
  AlertTriangle, Award, BarChart3, CheckCircle2, Clock, Edit, Plus,
  Printer, Search, Star, Trash2, TrendingUp, Users, X
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { Employee, CompanyData } from '../types';
import { hrPerformanceService, PerformanceEvaluation, computeClassification } from '../services/hrPerformanceService';
import { ProcessedAttendanceRecord } from './ProcessedAttendanceListView';

const RH_NS_UUID = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function matchesColabId(a: string | number | undefined, b: string | number | undefined): boolean {
  const s1 = String(a ?? '').trim();
  const s2 = String(b ?? '').trim();
  if (!s1 || !s2) return false;
  if (s1 === s2) return true;
  if (!UUID_RE.test(s1) && uuidv5(s1, RH_NS_UUID) === s2) return true;
  if (!UUID_RE.test(s2) && uuidv5(s2, RH_NS_UUID) === s1) return true;
  return false;
}

interface PerformanceKPIModuleProps {
  empresaId?: string;
  employees: Employee[];
  workSites: any[];
  processedAttendances: ProcessedAttendanceRecord[];
  penalties: any[];
  companyData?: CompanyData | null;
  companyName: string;
  companyNif: string;
  currentUserEmail?: string;
}

const PERIOD_OPTIONS = [
  'Trimestre 1 - 2026',
  'Trimestre 2 - 2026',
  'Trimestre 3 - 2026',
  'Trimestre 4 - 2026',
  'Anual 2026'
];

export const PerformanceKPIModule: React.FC<PerformanceKPIModuleProps> = ({
  empresaId,
  employees,
  workSites,
  processedAttendances,
  penalties,
  companyData,
  companyName,
  companyNif,
  currentUserEmail = 'Direcção / RH',
}) => {
  const [evaluations, setEvaluations] = useState<PerformanceEvaluation[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState<string>('Todos');
  const [selectedWorksite, setSelectedWorksite] = useState<string>('');
  const [showModal, setShowModal] = useState(false);
  const [editingEval, setEditingEval] = useState<PerformanceEvaluation | null>(null);
  const [detailEval, setDetailEval] = useState<PerformanceEvaluation | null>(null);

  const activeEmployees = useMemo(
    () => (Array.isArray(employees) ? employees : []).filter((e) => e.status !== 'dismissed' && e.status !== 'inactive'),
    [employees]
  );

  const [formState, setFormState] = useState({
    employee_id: '',
    period: 'Trimestre 1 - 2026',
    evaluator: currentUserEmail,
    eval_date: new Date().toISOString().split('T')[0],
    score_assiduidade: 5,
    score_pontualidade: 4,
    score_metas: 4,
    score_comportamento: 5,
    score_qualidade: 4,
    comportamento_desc: 'Postura colaborativa, respeito às normas internas e cumprimento dos procedimentos.',
    observacoes: '',
    plano_acao: '',
  });

  const loadEvaluations = async () => {
    if (!empresaId) return;
    setLoading(true);
    try {
      const data = await hrPerformanceService.getEvaluations(empresaId);
      setEvaluations(data);
    } catch {
      toast.error('Erro ao carregar avaliações de desempenho.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEvaluations();
  }, [empresaId]);

  // Compute real behavioral + attendance metrics per employee from Supabase data
  const employeeStats = useMemo(() => {
    return activeEmployees.map((emp) => {
      const empIdStr = String(emp.id);
      const ws = workSites.find((w) => String(w.id) === String(emp.local_trabalho_id));
      const empAtts = processedAttendances.filter((a) => matchesColabId(a.colaborador_id, empIdStr));
      let totalP = 0, totalFI = 0, totalFJ = 0, totalHE = 0, totalHP = 0;
      empAtts.forEach((a) => {
        const mp = a.mapa || {};
        for (let d = 1; d <= 31; d++) {
          if (mp[d] === 'P') totalP++;
          else if (mp[d] === 'FI') totalFI++;
          else if (mp[d] === 'FJ') totalFJ++;
          totalHE += Number(mp[`${d}_he`] || 0);
          totalHP += Number(mp[`${d}_hp`] || 0);
        }
      });
      const totalDaysEvaluated = totalP + totalFI + totalFJ;
      const attendanceRate = totalDaysEvaluated > 0 ? Math.round(((totalDaysEvaluated - totalFI) / totalDaysEvaluated) * 100) : null;
      const empPenalties = (penalties || []).filter((p) => String(p.employee_id ?? p.colaborador_id) === empIdStr);
      const empEvals = evaluations.filter((ev) => String(ev.employee_id) === empIdStr);
      const latestEval = empEvals[0] || null;
      const avgScore = empEvals.length > 0
        ? Number((empEvals.reduce((s, e) => s + Number(e.nota_final || 0), 0) / empEvals.length).toFixed(2))
        : null;

      return {
        emp,
        worksite: ws?.title || ws?.name || 'Sede',
        attendanceMonths: empAtts.length,
        attendanceRate,
        totalFI,
        totalFJ,
        totalHE,
        totalHP,
        penaltyCount: empPenalties.length,
        latestEval,
        avgScore,
      };
    });
  }, [activeEmployees, workSites, processedAttendances, penalties, evaluations]);

  const filteredStats = useMemo(() => {
    const q = search.toLowerCase().trim();
    return employeeStats.filter((item) => {
      if (selectedWorksite && String(item.emp.local_trabalho_id) !== String(selectedWorksite)) return false;
      if (!q) return true;
      return (
        (item.emp.name || '').toLowerCase().includes(q) ||
        (item.emp.role || '').toLowerCase().includes(q) ||
        item.worksite.toLowerCase().includes(q)
      );
    });
  }, [employeeStats, search, selectedWorksite]);

  const filteredEvaluations = useMemo(() => {
    const q = search.toLowerCase().trim();
    return evaluations.filter((ev) => {
      if (selectedPeriod !== 'Todos' && ev.period !== selectedPeriod) return false;
      if (q && !(ev.employee_name.toLowerCase().includes(q) || ev.employee_role.toLowerCase().includes(q) || ev.comportamento_desc.toLowerCase().includes(q))) {
        return false;
      }
      return true;
    });
  }, [evaluations, selectedPeriod, search]);

  // Global KPI aggregates computed directly from real records
  const globalKPI = useMemo(() => {
    const ratedStats = employeeStats.filter((s) => s.attendanceRate !== null);
    const avgAtt = ratedStats.length > 0
      ? Math.round(ratedStats.reduce((sum, s) => sum + (s.attendanceRate || 0), 0) / ratedStats.length)
      : 100;
    const avgEval = filteredEvaluations.length > 0
      ? (filteredEvaluations.reduce((s, e) => s + Number(e.nota_final || 0), 0) / filteredEvaluations.length).toFixed(1)
      : '---';
    const avgBehavior = filteredEvaluations.length > 0
      ? (filteredEvaluations.reduce((s, e) => s + Number(e.score_comportamento || 0), 0) / filteredEvaluations.length).toFixed(1)
      : '---';
    const totalPenaltiesCount = employeeStats.reduce((s, x) => s + x.penaltyCount, 0);
    return { avgAtt, avgEval, avgBehavior, totalPenaltiesCount };
  }, [employeeStats, filteredEvaluations]);

  const openNewEvaluation = (preselectedEmp?: Employee) => {
    const targetEmp = preselectedEmp || activeEmployees[0];
    setEditingEval(null);
    setFormState({
      employee_id: targetEmp ? String(targetEmp.id) : '',
      period: selectedPeriod !== 'Todos' ? selectedPeriod : PERIOD_OPTIONS[0],
      evaluator: currentUserEmail,
      eval_date: new Date().toISOString().split('T')[0],
      score_assiduidade: 5,
      score_pontualidade: 4,
      score_metas: 4,
      score_comportamento: 5,
      score_qualidade: 4,
      comportamento_desc: 'Postura profissional, pontualidade e alinhamento com as metas da equipa.',
      observacoes: '',
      plano_acao: '',
    });
    setShowModal(true);
  };

  const openEditEvaluation = (ev: PerformanceEvaluation) => {
    setEditingEval(ev);
    setFormState({
      employee_id: ev.employee_id,
      period: ev.period,
      evaluator: ev.evaluator,
      eval_date: ev.eval_date,
      score_assiduidade: ev.score_assiduidade,
      score_pontualidade: ev.score_pontualidade,
      score_metas: ev.score_metas,
      score_comportamento: ev.score_comportamento,
      score_qualidade: ev.score_qualidade,
      comportamento_desc: ev.comportamento_desc,
      observacoes: ev.observacoes,
      plano_acao: ev.plano_acao,
    });
    setShowModal(true);
  };

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empresaId) return toast.error('Empresa não identificada.');
    if (!formState.employee_id) return toast.error('Selecione o colaborador.');
    const emp = activeEmployees.find((em) => String(em.id) === String(formState.employee_id));
    const ws = workSites.find((w) => String(w.id) === String(emp?.local_trabalho_id));
    try {
      await hrPerformanceService.saveEvaluation(empresaId, {
        id: editingEval?.id,
        employee_id: String(formState.employee_id),
        employee_name: emp?.name || editingEval?.employee_name || 'Colaborador',
        employee_role: emp?.role || (emp as any)?.profession_name || 'Colaborador',
        worksite_name: ws?.title || ws?.name || 'Sede',
        period: formState.period,
        evaluator: formState.evaluator,
        eval_date: formState.eval_date,
        score_assiduidade: Number(formState.score_assiduidade),
        score_pontualidade: Number(formState.score_pontualidade),
        score_metas: Number(formState.score_metas),
        score_comportamento: Number(formState.score_comportamento),
        score_qualidade: Number(formState.score_qualidade),
        comportamento_desc: formState.comportamento_desc,
        observacoes: formState.observacoes,
        plano_acao: formState.plano_acao,
      });
      toast.success(editingEval ? 'Avaliação atualizada no Supabase!' : 'Avaliação registada no Supabase!');
      setShowModal(false);
      await loadEvaluations();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao guardar avaliação.');
    }
  };

  const handleDeleteEvaluation = async (ev: PerformanceEvaluation) => {
    if (!empresaId || !ev.id) return;
    if (!confirm(`Eliminar avaliação de ${ev.employee_name} (${ev.period})?`)) return;
    try {
      await hrPerformanceService.deleteEvaluation(empresaId, ev.id);
      toast.success('Avaliação eliminada.');
      await loadEvaluations();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao eliminar avaliação.');
    }
  };

  const handlePrintKPIReport = () => {
    const resolvedLogo = (companyData as any)?.logo_url || (companyData as any)?.logo || '';
    const resolvedName = (companyData as any)?.nome_empresa || companyData?.name || companyName;
    const resolvedNif = companyData?.nif || companyNif || '---';
    const win = window.open('', '_blank');
    if (!win) return;

    const rowsHtml = filteredStats
      .map(
        (s, idx) => `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td><strong>${s.emp.name}</strong><div style="font-size:9px;color:#52525b;">${s.emp.role || '---'} • ${s.worksite}</div></td>
        <td style="text-align:center;">${s.attendanceRate !== null ? `${s.attendanceRate}%` : 'S/ Dados'}</td>
        <td style="text-align:center;">${s.totalFI} / ${s.totalFJ}</td>
        <td style="text-align:center;">${s.totalHE}h / ${s.totalHP}h</td>
        <td style="text-align:center;color:${s.penaltyCount > 0 ? '#dc2626' : '#18181b'};">${s.penaltyCount}</td>
        <td style="text-align:center;"><strong>${s.avgScore !== null ? `${s.avgScore}/5` : 'Pendente'}</strong></td>
        <td>${s.latestEval ? s.latestEval.comportamento_desc : 'Sem avaliação comportamental registada'}</td>
      </tr>
    `
      )
      .join('');

    win.document.write(`
      <html>
        <head>
          <title>Relatório de Desempenho, Comportamento e KPI - ${resolvedName}</title>
          <style>
            @page { size: A4 landscape; margin: 12mm; }
            body { font-family: Arial, sans-serif; color: #18181b; margin: 0; font-size: 10.5px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .hdr { border-bottom: 2px solid #003366; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; }
            table { width: 100%; border-collapse: collapse; }
            th { background: #003366; color: #fff; padding: 6px 8px; font-size: 9px; text-transform: uppercase; text-align: left; }
            td { border-bottom: 1px solid #e4e4e7; padding: 6px 8px; font-size: 10px; vertical-align: top; }
            tr:nth-child(even) td { background: #f8fafc; }
          </style>
        </head>
        <body onload="window.print(); window.close();">
          <div class="hdr">
            <div style="display:flex;align-items:center;gap:10px;">
              ${resolvedLogo ? `<img src="${resolvedLogo}" style="height:40px;object-fit:contain;" />` : ''}
              <div>
                <div style="font-size:14px;font-weight:bold;color:#003366;text-transform:uppercase;">RELATÓRIO DE DESEMPENHO, COMPORTAMENTO & KPI</div>
                <div style="font-size:10px;color:#52525b;">${resolvedName} • NIF: ${resolvedNif}</div>
              </div>
            </div>
            <div style="text-align:right;font-size:10px;">
              <div><strong>Período:</strong> ${selectedPeriod}</div>
              <div><strong>Colaboradores:</strong> ${filteredStats.length} • ${new Date().toLocaleDateString('pt-AO')}</div>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th style="text-align:center;">Nº</th>
                <th>Colaborador / Posto</th>
                <th style="text-align:center;">Assiduidade</th>
                <th style="text-align:center;">F. Inj / Just</th>
                <th style="text-align:center;">H.Ext / Perd</th>
                <th style="text-align:center;">Multas</th>
                <th style="text-align:center;">Nota Média</th>
                <th>Comportamento Observado</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white border border-zinc-200 px-5 py-4 shadow-xs flex flex-wrap justify-between items-center gap-3">
        <div>
          <h2 className="text-base font-black text-[#003366] uppercase tracking-tight flex items-center gap-2">
            <TrendingUp size={18} className="text-indigo-600" /> Análise de Desempenho, Comportamento & KPI
          </h2>
          <p className="text-[11px] text-zinc-500 mt-0.5">
            Indicadores reais de assiduidade, ocorrências, comportamento laboral e avaliações ligadas ao Supabase
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => openNewEvaluation()}
            className="px-3.5 py-1.5 bg-[#003366] hover:bg-[#002244] text-white text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={13} /> Nova Avaliação
          </button>
          <button
            onClick={handlePrintKPIReport}
            className="px-3.5 py-1.5 border border-[#003366] text-[#003366] hover:bg-[#003366]/5 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
          >
            <Printer size={13} /> Imprimir Relatório
          </button>
        </div>
      </div>

      {/* 4 Light Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-zinc-200 border-l-4 border-l-emerald-600 p-3.5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase text-zinc-400">Assiduidade Média Real</span>
            <div className="text-xl font-black text-emerald-700 mt-0.5">{globalKPI.avgAtt}%</div>
            <span className="text-[10px] text-zinc-500">{processedAttendances.length} mapas processados</span>
          </div>
          <div className="p-2.5 bg-emerald-50 text-emerald-600"><Clock size={18} /></div>
        </div>

        <div className="bg-white border border-zinc-200 border-l-4 border-l-indigo-600 p-3.5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase text-zinc-400">Índice Médio KPI</span>
            <div className="text-xl font-black text-indigo-700 mt-0.5">{globalKPI.avgEval}{globalKPI.avgEval !== '---' ? '/5' : ''}</div>
            <span className="text-[10px] text-zinc-500">{filteredEvaluations.length} avaliação(ões) no BD</span>
          </div>
          <div className="p-2.5 bg-indigo-50 text-indigo-600"><Star size={18} /></div>
        </div>

        <div className="bg-white border border-zinc-200 border-l-4 border-l-sky-600 p-3.5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase text-zinc-400">Comportamento & Disciplina</span>
            <div className="text-xl font-black text-sky-700 mt-0.5">{globalKPI.avgBehavior}{globalKPI.avgBehavior !== '---' ? '/5' : ''}</div>
            <span className="text-[10px] text-zinc-500">Conduta & postura laboral</span>
          </div>
          <div className="p-2.5 bg-sky-50 text-sky-600"><Award size={18} /></div>
        </div>

        <div className="bg-white border border-zinc-200 border-l-4 border-l-amber-500 p-3.5 shadow-xs flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase text-zinc-400">Ocorrências / Multas</span>
            <div className="text-xl font-black text-amber-700 mt-0.5">{globalKPI.totalPenaltiesCount}</div>
            <span className="text-[10px] text-zinc-500">{activeEmployees.length} colaboradores activos</span>
          </div>
          <div className="p-2.5 bg-amber-50 text-amber-600"><AlertTriangle size={18} /></div>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-zinc-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative min-w-[220px] flex-1 max-w-sm">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar colaborador, cargo ou comportamento..."
              className="w-full pl-8 pr-3 py-1.5 border border-zinc-300 text-xs focus:outline-none focus:border-[#003366]"
            />
          </div>
          <select
            value={selectedPeriod}
            onChange={(e) => setSelectedPeriod(e.target.value)}
            className="border border-zinc-300 px-2.5 py-1.5 text-xs font-semibold text-[#003366] bg-zinc-50"
          >
            <option value="Todos">Todos os Períodos</option>
            {PERIOD_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
          <select
            value={selectedWorksite}
            onChange={(e) => setSelectedWorksite(e.target.value)}
            className="border border-zinc-300 px-2.5 py-1.5 text-xs font-semibold text-zinc-700 bg-zinc-50"
          >
            <option value="">Todos os Postos</option>
            {workSites.map((w) => <option key={w.id} value={String(w.id)}>{w.title}</option>)}
          </select>
        </div>
      </div>

      {/* Visual Chart + Behavioral Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Visual Bar Chart per Employee */}
        <div className="lg:col-span-5 bg-white border border-zinc-200 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
            <h4 className="text-xs font-black text-[#003366] uppercase flex items-center gap-1.5">
              <BarChart3 size={14} className="text-indigo-600" /> Desempenho Visual por Colaborador
            </h4>
            <span className="text-[10px] text-zinc-400 font-semibold">Escala 0–100%</span>
          </div>
          <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
            {filteredStats.slice(0, 12).map((item) => {
              const evalPct = item.avgScore ? Math.round((item.avgScore / 5) * 100) : (item.attendanceRate ?? 0);
              const barColor = evalPct >= 85 ? 'bg-emerald-500' : evalPct >= 65 ? 'bg-indigo-500' : 'bg-amber-500';
              return (
                <div key={item.emp.id} className="space-y-1">
                  <div className="flex justify-between text-[11px]">
                    <span className="font-bold text-zinc-800 truncate max-w-[190px]">{item.emp.name}</span>
                    <span className="font-mono font-semibold text-[#003366]">
                      {item.avgScore ? `${item.avgScore}/5 (${evalPct}%)` : item.attendanceRate !== null ? `Assid. ${item.attendanceRate}%` : 'Sem registo'}
                    </span>
                  </div>
                  <div className="w-full h-2.5 bg-zinc-100 border border-zinc-200 overflow-hidden">
                    <div className={`h-full transition-all duration-300 ${barColor}`} style={{ width: `${Math.min(100, Math.max(4, evalPct))}%` }} />
                  </div>
                </div>
              );
            })}
            {filteredStats.length === 0 && (
              <div className="text-center text-xs text-zinc-400 py-8">Sem colaboradores correspondentes.</div>
            )}
          </div>
        </div>

        {/* Right: Comportamento & Avaliações Recentes no BD */}
        <div className="lg:col-span-7 bg-white border border-zinc-200 p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
            <h4 className="text-xs font-black text-[#003366] uppercase flex items-center gap-1.5">
              <CheckCircle2 size={14} className="text-emerald-600" /> Avaliações & Comportamento Registados ({filteredEvaluations.length})
            </h4>
            {loading && <span className="text-[10px] text-zinc-400">A sincronizar...</span>}
          </div>
          <div className="space-y-2.5 max-h-[300px] overflow-y-auto pr-1">
            {filteredEvaluations.length === 0 ? (
              <div className="p-6 text-center text-zinc-400 text-xs border border-dashed border-zinc-200">
                Nenhuma avaliação registada neste filtro. Clique em "Nova Avaliação" para registar comportamento e KPI no Supabase.
              </div>
            ) : (
              filteredEvaluations.map((ev) => (
                <div key={ev.id} className="border border-zinc-200 bg-zinc-50/60 p-3 flex flex-wrap justify-between items-start gap-2">
                  <div className="space-y-1 flex-1 min-w-[220px]">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-[#003366]">{ev.employee_name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold">
                        {ev.nota_final}/5 • {ev.classificacao}
                      </span>
                      <span className="text-[10px] text-zinc-500 font-mono">{ev.period}</span>
                    </div>
                    <p className="text-[11px] text-zinc-700 italic">"{ev.comportamento_desc || 'Sem notas de comportamento.'}"</p>
                    <div className="text-[10px] text-zinc-500 flex flex-wrap gap-3">
                      <span>Supervisor: <strong>{ev.evaluator}</strong></span>
                      <span>Data: {ev.eval_date}</span>
                      <span>Comportamento: <strong>{ev.score_comportamento}/5</strong> • Metas: <strong>{ev.score_metas}/5</strong></span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => openEditEvaluation(ev)}
                      className="p-1.5 text-[#003366] hover:bg-[#003366]/10 cursor-pointer"
                      title="Editar Avaliação"
                    >
                      <Edit size={13} />
                    </button>
                    <button
                      onClick={() => handleDeleteEvaluation(ev)}
                      className="p-1.5 text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Eliminar Avaliação"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Lista Completa de Desempenho & Comportamento dos Colaboradores */}
      <div className="bg-white border border-zinc-200 shadow-xs overflow-hidden">
        <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 flex justify-between items-center">
          <span className="text-xs font-bold text-[#003366] uppercase flex items-center gap-1.5">
            <Users size={14} /> Lista de Comportamento & Indicadores dos Colaboradores ({filteredStats.length})
          </span>
          <span className="text-[10px] text-zinc-500">Conectado à Assiduidade, Multas e Avaliações no Supabase</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-[#003366] text-white text-[9.5px] uppercase tracking-wider font-bold">
                <th className="px-3 py-2.5">Colaborador</th>
                <th className="px-3 py-2.5">Posto</th>
                <th className="px-2 py-2.5 text-center">Meses Assid.</th>
                <th className="px-2 py-2.5 text-center">Taxa Assid.</th>
                <th className="px-2 py-2.5 text-center">Faltas (FI/FJ)</th>
                <th className="px-2 py-2.5 text-center">Multas</th>
                <th className="px-2 py-2.5 text-center">Nota KPI</th>
                <th className="px-3 py-2.5">Comportamento Recente</th>
                <th className="px-3 py-2.5 text-center">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {filteredStats.map((s, idx) => (
                <tr key={s.emp.id} className={`${idx % 2 === 1 ? 'bg-zinc-50/70' : 'bg-white'} hover:bg-[#003366]/5`}>
                  <td className="px-3 py-2">
                    <div className="font-bold text-[#003366]">{s.emp.name}</div>
                    <div className="text-[10px] text-zinc-500">{s.emp.role || 'Colaborador'}</div>
                  </td>
                  <td className="px-3 py-2 text-zinc-600">{s.worksite}</td>
                  <td className="px-2 py-2 text-center font-mono">{s.attendanceMonths}</td>
                  <td className="px-2 py-2 text-center">
                    {s.attendanceRate !== null ? (
                      <span className={`px-1.5 py-0.5 text-[10px] font-bold ${s.attendanceRate >= 90 ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                        {s.attendanceRate}%
                      </span>
                    ) : (
                      <span className="text-zinc-400">---</span>
                    )}
                  </td>
                  <td className="px-2 py-2 text-center font-mono">
                    <span className={s.totalFI > 0 ? 'text-red-600 font-bold' : 'text-zinc-600'}>{s.totalFI}FI</span> / {s.totalFJ}FJ
                  </td>
                  <td className="px-2 py-2 text-center font-bold">
                    <span className={s.penaltyCount > 0 ? 'text-red-600' : 'text-zinc-500'}>{s.penaltyCount}</span>
                  </td>
                  <td className="px-2 py-2 text-center">
                    {s.avgScore !== null ? (
                      <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold text-[10px]">
                        {s.avgScore}/5
                      </span>
                    ) : (
                      <span className="text-zinc-400 text-[10px]">Pendente</span>
                    )}
                  </td>
                  <td className="px-3 py-2 max-w-[260px] truncate text-zinc-600" title={s.latestEval?.comportamento_desc || ''}>
                    {s.latestEval?.comportamento_desc || 'Sem avaliação comportamental registada'}
                  </td>
                  <td className="px-3 py-2 text-center">
                    <button
                      onClick={() => openNewEvaluation(s.emp)}
                      className="px-2.5 py-1 bg-[#003366]/10 hover:bg-[#003366] text-[#003366] hover:text-white text-[10px] font-bold uppercase cursor-pointer transition-colors"
                    >
                      Avaliar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Registar / Editar Avaliação */}
      {showModal && (
        <div className="fixed inset-0 z-[260] bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEvaluation} className="bg-white border border-zinc-300 w-full max-w-2xl shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-zinc-200 pb-2">
              <h3 className="text-xs font-black text-[#003366] uppercase">
                {editingEval ? 'Editar Avaliação de Desempenho & Comportamento' : 'Registar Avaliação de Desempenho & Comportamento'}
              </h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-zinc-400 hover:text-zinc-700"><X size={16} /></button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Colaborador</label>
                <select
                  value={formState.employee_id}
                  onChange={(e) => setFormState({ ...formState, employee_id: e.target.value })}
                  disabled={!!editingEval}
                  className="w-full border border-zinc-300 px-2.5 py-1.5 text-xs font-semibold text-[#003366] bg-white"
                  required
                >
                  <option value="">Selecionar Colaborador...</option>
                  {activeEmployees.map((emp) => (
                    <option key={emp.id} value={String(emp.id)}>{emp.name} ({emp.role})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Período</label>
                <select
                  value={formState.period}
                  onChange={(e) => setFormState({ ...formState, period: e.target.value })}
                  className="w-full border border-zinc-300 px-2.5 py-1.5 text-xs font-semibold text-zinc-700 bg-white"
                >
                  {PERIOD_OPTIONS.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Supervisor / Avaliador</label>
                <input
                  type="text"
                  value={formState.evaluator}
                  onChange={(e) => setFormState({ ...formState, evaluator: e.target.value })}
                  className="w-full border border-zinc-300 px-2.5 py-1.5 text-xs"
                  required
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Data Avaliação</label>
                <input
                  type="date"
                  value={formState.eval_date}
                  onChange={(e) => setFormState({ ...formState, eval_date: e.target.value })}
                  className="w-full border border-zinc-300 px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 bg-zinc-50 p-3 border border-zinc-200">
              {[
                { key: 'score_assiduidade', label: 'Assiduidade' },
                { key: 'score_pontualidade', label: 'Pontualidade' },
                { key: 'score_metas', label: 'Metas / KPI' },
                { key: 'score_comportamento', label: 'Comportamento' },
                { key: 'score_qualidade', label: 'Qualidade' },
              ].map((item) => (
                <div key={item.key}>
                  <label className="block text-[9.5px] font-bold uppercase text-zinc-500 mb-1">{item.label} (1-5)</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    step={0.5}
                    value={(formState as any)[item.key]}
                    onChange={(e) => setFormState({ ...formState, [item.key]: Math.min(5, Math.max(1, Number(e.target.value || 1))) })}
                    className="w-full border border-zinc-300 px-2 py-1 text-xs font-bold text-[#003366] text-center bg-white"
                  />
                </div>
              ))}
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Comportamento & Postura Laboral</label>
              <textarea
                rows={2}
                value={formState.comportamento_desc}
                onChange={(e) => setFormState({ ...formState, comportamento_desc: e.target.value })}
                className="w-full border border-zinc-300 px-2.5 py-1.5 text-xs"
                placeholder="Descreva o comportamento, disciplina e relação com colegas/clientes..."
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Observações Gerais</label>
                <textarea
                  rows={2}
                  value={formState.observacoes}
                  onChange={(e) => setFormState({ ...formState, observacoes: e.target.value })}
                  className="w-full border border-zinc-300 px-2.5 py-1.5 text-xs"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Plano de Ação / Recomendações</label>
                <textarea
                  rows={2}
                  value={formState.plano_acao}
                  onChange={(e) => setFormState({ ...formState, plano_acao: e.target.value })}
                  className="w-full border border-zinc-300 px-2.5 py-1.5 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-zinc-200">
              <button type="button" onClick={() => setShowModal(false)} className="px-3.5 py-1.5 border border-zinc-300 text-xs text-zinc-600 cursor-pointer">Cancelar</button>
              <button type="submit" className="px-4 py-1.5 bg-[#003366] text-white text-xs font-bold uppercase cursor-pointer">
                Guardar Avaliação ({computeClassification(
                  (Number(formState.score_assiduidade) + Number(formState.score_pontualidade) + Number(formState.score_metas) + Number(formState.score_comportamento) + Number(formState.score_qualidade)) / 5
                )})
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default PerformanceKPIModule;
