import React, { useMemo, useState } from 'react';
import { v5 as uuidv5 } from 'uuid';
import { ArrowLeft, Calendar, CheckCircle2, ClipboardList, Lock, Printer, RefreshCw, Search, Trash2, Users } from 'lucide-react';
import { Employee, CompanyData } from '../types';

const RH_NS_UUID = '6ba7b810-9dad-11d1-80b4-00c04fd430c8';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function matchesColabId(empId: string | number | undefined, colabId: string | number | undefined): boolean {
  const e = String(empId ?? '').trim();
  const c = String(colabId ?? '').trim();
  if (!e || !c) return false;
  if (e === c) return true;
  if (!UUID_RE.test(e) && uuidv5(e, RH_NS_UUID) === c) return true;
  if (!UUID_RE.test(c) && uuidv5(c, RH_NS_UUID) === e) return true;
  return false;
}

export interface ProcessedAttendanceRecord {
  id?: string | number;
  colaborador_id: string | number;
  mes_referencia: string;
  mapa?: Record<string, any>;
  is_processed?: boolean;
  updated_at?: string;
}

interface ProcessedAttendanceListViewProps {
  records: ProcessedAttendanceRecord[];
  employees: Employee[];
  workSites: any[];
  processedReceipts: any[];
  transferOrders: any[];
  companyData?: CompanyData | null;
  companyName: string;
  companyNif: string;
  loading?: boolean;
  onRefresh: () => Promise<void> | void;
  onDeleteAttendance: (empId: string, mesRef: string) => Promise<void>;
  onBack: () => void;
}

const MONTH_MAP: Record<string, number> = {
  Janeiro: 0, Fevereiro: 1, Março: 2, Marco: 2, Abril: 3, Maio: 4, Junho: 5,
  Julho: 6, Agosto: 7, Setembro: 8, Outubro: 9, Novembro: 10, Dezembro: 11
};

function computeMapSummary(mapa: Record<string, any> = {}, mesRef: string) {
  const parts = String(mesRef || '').split('/');
  const mName = (parts[0] || '').replace('MarÃ§o', 'Março').trim();
  const yr = Number(parts[1]?.trim() || new Date().getFullYear());
  const mIdx = MONTH_MAP[mName] !== undefined ? MONTH_MAP[mName] : 0;
  const days = new Date(yr, mIdx + 1, 0).getDate() || 30;
  let p = 0, d = 0, fj = 0, fi = 0, fe = 0, he = 0, hp = 0;
  for (let i = 1; i <= days; i++) {
    const st = mapa[i];
    if (st === 'P') p++;
    else if (st === 'D') d++;
    else if (st === 'FJ') fj++;
    else if (st === 'FI') fi++;
    else if (st === 'FE') fe++;
    he += Number(mapa[`${i}_he`] || 0);
    hp += Number(mapa[`${i}_hp`] || 0);
  }
  return { p, d, fj, fi, fe, he, hp, totalDias: p + d + fj + fi + fe };
}

export const ProcessedAttendanceListView: React.FC<ProcessedAttendanceListViewProps> = ({
  records,
  employees,
  workSites,
  processedReceipts,
  transferOrders,
  companyData,
  companyName,
  companyNif,
  loading = false,
  onRefresh,
  onDeleteAttendance,
  onBack,
}) => {
  const [search, setSearch] = useState('');
  const [monthFilter, setMonthFilter] = useState('');
  const [deletingKey, setDeletingKey] = useState<string | null>(null);

  const enriched = useMemo(() => {
    return (Array.isArray(records) ? records : []).map((rec) => {
      const colabRawId = String(rec.colaborador_id ?? '');
      const matchedEmp = employees.find((e) => matchesColabId(e.id, colabRawId))
        || processedReceipts.find((r) => matchesColabId(r?.employee?.id, colabRawId))?.employee;

      const resolvedEmpId = String(matchedEmp?.id ?? colabRawId);
      const ws = workSites.find((w) => String(w.id) === String(matchedEmp?.local_trabalho_id));
      const summary = computeMapSummary(rec.mapa || {}, rec.mes_referencia);

      const payrollRec = processedReceipts.find(
        (r) => (matchesColabId(r?.employee?.id ?? r?.employee_id, resolvedEmpId) || matchesColabId(r?.colaborador_id, colabRawId)) &&
          r.period === rec.mes_referencia
      );
      const isTransferred =
        payrollRec?.status === 'paid' ||
        transferOrders.some(
          (ord) =>
            ord.month === rec.mes_referencia &&
            Array.isArray(ord.employees) &&
            ord.employees.some((oe: any) => matchesColabId(oe.id, resolvedEmpId) || matchesColabId(oe.id, colabRawId))
        );

      return {
        key: `${resolvedEmpId}__${rec.mes_referencia}`,
        empId: resolvedEmpId,
        rawColabId: colabRawId,
        name: matchedEmp?.name || `Colaborador #${colabRawId.slice(0, 8)}`,
        agenteNo: (matchedEmp as any)?.agente_no || `#${resolvedEmpId.slice(0, 6)}`,
        role: matchedEmp?.role || (matchedEmp as any)?.profession_name || '---',
        biOrNif: matchedEmp?.bi || matchedEmp?.nif || '---',
        worksite: ws?.title || ws?.name || (matchedEmp as any)?.local_trabalho_nome || 'Sede',
        mesRef: String(rec.mes_referencia || '').replace('MarÃ§o', 'Março'),
        updatedAt: rec.updated_at ? String(rec.updated_at).split('T')[0] : '---',
        summary,
        hasPayroll: !!payrollRec,
        isTransferred,
      };
    });
  }, [records, employees, workSites, processedReceipts, transferOrders]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    enriched.forEach((r) => { if (r.mesRef) set.add(r.mesRef); });
    return Array.from(set);
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    return enriched.filter((row) => {
      if (monthFilter && row.mesRef !== monthFilter) return false;
      if (!q) return true;
      return (
        row.name.toLowerCase().includes(q) ||
        row.agenteNo.toLowerCase().includes(q) ||
        row.role.toLowerCase().includes(q) ||
        row.worksite.toLowerCase().includes(q) ||
        row.mesRef.toLowerCase().includes(q) ||
        row.biOrNif.toLowerCase().includes(q)
      );
    });
  }, [enriched, search, monthFilter]);

  const resolvedLogo = (companyData as any)?.logo_url || (companyData as any)?.logo || '';
  const resolvedCompanyName = (companyData as any)?.nome_empresa || companyData?.name || companyName || 'Empresa';
  const resolvedCompanyNif = companyData?.nif || companyNif || '---';

  const handlePrintListOnly = () => {
    const win = window.open('', '_blank');
    if (!win) return;
    const rowsHtml = filtered
      .map(
        (r, i) => `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td><strong>${r.name}</strong><div style="font-size:9px;color:#52525b;">${r.agenteNo} • BI/NIF: ${r.biOrNif}</div></td>
        <td>${r.role}</td>
        <td>${r.worksite}</td>
        <td><strong>${r.mesRef}</strong></td>
        <td style="text-align:center;">${r.summary.p}</td>
        <td style="text-align:center;">${r.summary.d}</td>
        <td style="text-align:center;">${r.summary.fe}</td>
        <td style="text-align:center;">${r.summary.fj}</td>
        <td style="text-align:center;color:${r.summary.fi > 0 ? '#dc2626' : '#18181b'};font-weight:bold;">${r.summary.fi}</td>
        <td style="text-align:center;">${r.summary.he}h / ${r.summary.hp}h</td>
        <td style="text-align:center;">${r.isTransferred ? 'Salário Transferido' : r.hasPayroll ? 'Salário Processado' : 'Assiduidade Processada'}</td>
      </tr>
    `
      )
      .join('');

    win.document.write(`
      <html>
        <head>
          <title>Lista de Assiduidades Processadas - ${resolvedCompanyName}</title>
          <style>
            @page { size: A4 landscape; margin: 12mm; }
            body { font-family: Arial, sans-serif; color: #18181b; margin: 0; font-size: 10.5px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .hdr { border-bottom: 2px solid #003366; padding-bottom: 10px; margin-bottom: 14px; display: flex; justify-content: space-between; align-items: center; }
            table { width: 100%; border-collapse: collapse; }
            th { background: #003366; color: #ffffff; padding: 6px 8px; font-size: 9px; text-transform: uppercase; text-align: left; }
            td { border-bottom: 1px solid #e4e4e7; padding: 6px 8px; font-size: 10px; }
            tr:nth-child(even) td { background: #f8fafc; }
          </style>
        </head>
        <body onload="window.print(); window.close();">
          <div class="hdr">
            <div style="display:flex;align-items:center;gap:12px;">
              ${resolvedLogo ? `<img src="${resolvedLogo}" style="height:40px;object-fit:contain;" />` : ''}
              <div>
                <div style="font-size:14px;font-weight:bold;color:#003366;text-transform:uppercase;">LISTA DE ASSIDUIDADES PROCESSADAS</div>
                <div style="font-size:10px;color:#52525b;">${resolvedCompanyName} • NIF: ${resolvedCompanyNif}</div>
              </div>
            </div>
            <div style="text-align:right;font-size:10px;">
              <div><strong>Filtro Período:</strong> ${monthFilter || 'Todos os Meses'}</div>
              <div><strong>Total Registos:</strong> ${filtered.length} • Emitido em ${new Date().toLocaleDateString('pt-AO')}</div>
            </div>
          </div>
          <table>
            <thead>
              <tr>
                <th style="text-align:center;">Nº</th>
                <th>Colaborador</th>
                <th>Cargo</th>
                <th>Posto Base</th>
                <th>Mês / Ano</th>
                <th style="text-align:center;">Serviço</th>
                <th style="text-align:center;">Folga</th>
                <th style="text-align:center;">Férias</th>
                <th style="text-align:center;">F. Just</th>
                <th style="text-align:center;">F. Inj</th>
                <th style="text-align:center;">H.Ext / Perd</th>
                <th style="text-align:center;">Cadeia</th>
              </tr>
            </thead>
            <tbody>
              ${rowsHtml || '<tr><td colspan="12" style="text-align:center;padding:20px;">Nenhuma assiduidade processada encontrada.</td></tr>'}
            </tbody>
          </table>
        </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-zinc-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-100 hover:bg-[#003366] text-[#003366] hover:text-white text-[10px] font-bold uppercase tracking-wider border border-zinc-300 transition-colors cursor-pointer"
          >
            <ArrowLeft size={13} /> Voltar à Assiduidade
          </button>
          <div>
            <h3 className="text-sm font-bold text-[#003366] uppercase tracking-wider flex items-center gap-2">
              <ClipboardList size={16} /> Lista de Assiduidades Processadas ({filtered.length})
            </h3>
            <p className="text-[11px] text-zinc-500">
              Registo consolidado de todos os meses com dados do colaborador e validação de cadeia salarial no Supabase
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onRefresh}
            disabled={loading}
            className="px-3 py-1.5 border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-700 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={12} className={loading ? 'animate-spin' : ''} /> Atualizar
          </button>
          <button
            onClick={handlePrintListOnly}
            className="px-3.5 py-1.5 bg-[#003366] hover:bg-[#002244] text-white text-[10px] font-bold uppercase flex items-center gap-1.5 cursor-pointer"
          >
            <Printer size={13} /> Imprimir Lista Assiduidade
          </button>
        </div>
      </div>

      {/* Filters & Info Strip */}
      <div className="bg-white border border-zinc-200 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <div className="relative flex-1 min-w-[230px] max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={14} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar por colaborador, cargo, posto, BI/NIF ou mês..."
              className="w-full pl-9 pr-3 py-1.5 border border-zinc-300 text-xs focus:outline-none focus:border-[#003366]"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <Calendar size={14} className="text-[#003366]" />
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="border border-zinc-300 px-2.5 py-1.5 text-xs font-semibold text-[#003366] bg-zinc-50 focus:outline-none focus:border-[#003366]"
            >
              <option value="">Todos os Meses ({enriched.length})</option>
              {availableMonths.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-zinc-600">
          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
            <Users size={12} /> {filtered.length} Registo(s)
          </span>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white border border-zinc-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="bg-[#003366] text-white text-[9.5px] uppercase tracking-wider font-bold">
                <th className="px-3 py-2.5 text-center w-10">Nº</th>
                <th className="px-3 py-2.5">Colaborador</th>
                <th className="px-3 py-2.5">Cargo / Profissão</th>
                <th className="px-3 py-2.5">Posto Base</th>
                <th className="px-3 py-2.5">Mês / Ano</th>
                <th className="px-2 py-2.5 text-center">Serviço</th>
                <th className="px-2 py-2.5 text-center">Folga</th>
                <th className="px-2 py-2.5 text-center">Férias</th>
                <th className="px-2 py-2.5 text-center">F. Just</th>
                <th className="px-2 py-2.5 text-center">F. Inj</th>
                <th className="px-2 py-2.5 text-center">H.Ext / Perd</th>
                <th className="px-3 py-2.5 text-center">Estado / Cadeia</th>
                <th className="px-3 py-2.5 text-center">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {loading && filtered.length === 0 ? (
                <tr>
                  <td colSpan={13} className="px-4 py-10 text-center text-zinc-400">
                    A carregar assiduidades processadas...
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={13} className="px-4 py-10 text-center text-zinc-400">
                    Nenhuma assiduidade processada encontrada no banco de dados.
                  </td>
                </tr>
              ) : (
                filtered.map((row, idx) => (
                  <tr key={row.key} className={`${idx % 2 === 1 ? 'bg-zinc-50/80' : 'bg-white'} hover:bg-[#003366]/5 transition-colors`}>
                    <td className="px-3 py-2 text-center font-mono text-zinc-500">{idx + 1}</td>
                    <td className="px-3 py-2">
                      <div className="font-bold text-[#003366]">{row.name}</div>
                      <div className="text-[10px] text-zinc-500 font-mono">{row.agenteNo} • BI/NIF: {row.biOrNif}</div>
                    </td>
                    <td className="px-3 py-2 text-zinc-700">{row.role}</td>
                    <td className="px-3 py-2 text-zinc-600">{row.worksite}</td>
                    <td className="px-3 py-2">
                      <span className="px-2 py-0.5 bg-zinc-100 border border-zinc-200 font-mono text-[10px] font-bold text-[#003366]">
                        {row.mesRef}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-center font-bold text-blue-700 tabular-nums">{row.summary.p}</td>
                    <td className="px-2 py-2 text-center font-semibold text-emerald-700 tabular-nums">{row.summary.d}</td>
                    <td className="px-2 py-2 text-center font-semibold text-amber-700 tabular-nums">{row.summary.fe}</td>
                    <td className="px-2 py-2 text-center font-semibold text-purple-700 tabular-nums">{row.summary.fj}</td>
                    <td className={`px-2 py-2 text-center font-bold tabular-nums ${row.summary.fi > 0 ? 'text-red-600' : 'text-zinc-500'}`}>
                      {row.summary.fi}
                    </td>
                    <td className="px-2 py-2 text-center font-mono text-[10px] text-zinc-700">
                      <span className="text-blue-700 font-bold">{row.summary.he}hE</span> / <span className="text-red-600">{row.summary.hp}hP</span>
                    </td>
                    <td className="px-3 py-2 text-center">
                      {row.isTransferred ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-indigo-50 text-indigo-700 border border-indigo-200 text-[9.5px] font-bold uppercase">
                          <Lock size={10} /> Salário Transferido
                        </span>
                      ) : row.hasPayroll ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 text-[9.5px] font-bold uppercase">
                          <Lock size={10} /> Salário Processado
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[9.5px] font-bold uppercase">
                          <CheckCircle2 size={10} /> Processada
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-center">
                      <button
                        disabled={deletingKey === row.key}
                        onClick={async () => {
                          setDeletingKey(row.key);
                          try {
                            await onDeleteAttendance(row.empId || row.rawColabId, row.mesRef);
                          } finally {
                            setDeletingKey(null);
                          }
                        }}
                        title={
                          row.isTransferred
                            ? 'Bloqueado: apague primeiro a transferência e desprocesse o salário'
                            : row.hasPayroll
                              ? 'Bloqueado: desprocesse primeiro o salário deste mês'
                              : 'Apagar assiduidade processada'
                        }
                        className={`px-2.5 py-1 text-[10px] font-bold uppercase inline-flex items-center gap-1 border transition-colors cursor-pointer ${
                          row.isTransferred || row.hasPayroll
                            ? 'bg-zinc-100 text-zinc-500 border-zinc-200 hover:bg-amber-50 hover:text-amber-700 hover:border-amber-200'
                            : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-600 hover:text-white'
                        }`}
                      >
                        <Trash2 size={11} /> {deletingKey === row.key ? 'A apagar...' : 'Apagar Assiduidade'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default ProcessedAttendanceListView;
