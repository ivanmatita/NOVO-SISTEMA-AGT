import React, { useState, useEffect, useCallback } from 'react';
import {
  Search, Printer, ArrowLeft, Edit, User as UserIcon, Briefcase,
  CreditCard, Clock, AlertTriangle, FileText, Upload, Shield,
  DollarSign, CheckCircle2, Lock, Plus, Building2, MapPin
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { contractService } from '../services/contractService';
import { toast } from 'react-hot-toast';
import { Employee, WorkSite } from '../types';

interface PersonalRegistryModuleProps {
  empresaId: string;
  companyData?: any;
  companyName?: string;
  companyNif?: string;
  currentUserEmail?: string;
  employees: Employee[];
  workSites: WorkSite[];
  processedReceipts: any[];
  allProcessedAttendances: any[];
  absences: any[];
  penalties: any[];
  transferOrders: any[];
  workstationTransfers: any[];
  selectedEmployee: Employee | null;
  onSelectEmployee: (emp: Employee | null) => void;
  onEditEmployee: (emp: Employee) => void;
  onQuickPhotoUpload: (emp: Employee, file: File) => void;
  uploadingPhotoEmpId: string | number | null;
  onOpenOfficialReceipt?: (receipt: any) => void;
  onRefreshHRData?: () => void;
}

const fmtCurrency = (val: number | string | undefined) =>
  Number(val || 0).toLocaleString('pt-AO', { style: 'currency', currency: 'AOA' });

const fmtDate = (iso?: string | null) => {
  if (!iso) return '---';
  const clean = String(iso).split('T')[0];
  const p = clean.split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : clean;
};

export const PersonalRegistryModule: React.FC<PersonalRegistryModuleProps> = ({
  empresaId,
  companyData,
  companyName,
  companyNif,
  currentUserEmail,
  employees,
  workSites,
  processedReceipts,
  allProcessedAttendances,
  absences,
  penalties,
  transferOrders,
  workstationTransfers,
  selectedEmployee,
  onSelectEmployee,
  onEditEmployee,
  onQuickPhotoUpload,
  uploadingPhotoEmpId,
  onOpenOfficialReceipt,
  onRefreshHRData
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'dismissed'>('all');
  const [sectionTab, setSectionTab] = useState<'geral' | 'salarios' | 'assiduidade' | 'comportamento' | 'contratos'>('geral');

  const [dbContracts, setDbContracts] = useState<any[]>([]);
  const [dbPayrolls, setDbPayrolls] = useState<any[]>([]);
  const [dbAttendances, setDbAttendances] = useState<any[]>([]);
  const [dbOccurrences, setDbOccurrences] = useState<any[]>([]);
  const [dbLaborDocs, setDbLaborDocs] = useState<any[]>([]);
  const [loadingRealtime, setLoadingRealtime] = useState(false);

  const [showOccForm, setShowOccForm] = useState(false);
  const [occType, setOccType] = useState<'Elogio' | 'Mérito' | 'Advertência Verbal' | 'Advertência Escrita' | 'Ocorrência'>('Ocorrência');
  const [occDate, setOccDate] = useState(new Date().toISOString().split('T')[0]);
  const [occDesc, setOccDesc] = useState('');
  const [savingOcc, setSavingOcc] = useState(false);

  const resolvedCompany = companyData?.nome_empresa || companyData?.name || companyName || 'Empresa';
  const resolvedNif = companyData?.nif || companyNif || '---';
  const resolvedLogo = companyData?.logo_url || companyData?.logotipo || companyData?.logo || '';

  const filteredEmployees = (employees || []).filter(emp => {
    const isDis = emp.status === 'dismissed' || emp.status === 'inactive';
    if (statusFilter === 'active' && isDis) return false;
    if (statusFilter === 'dismissed' && !isDis) return false;
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      (emp.name || '').toLowerCase().includes(q) ||
      (emp.role || '').toLowerCase().includes(q) ||
      (emp.nif || '').toLowerCase().includes(q) ||
      (emp.bi || '').toLowerCase().includes(q) ||
      String(emp.agente_no || '').toLowerCase().includes(q)
    );
  });

  const loadEmployeeRealtimeDB = useCallback(async (emp: Employee | null) => {
    if (!emp || !empresaId) {
      setDbContracts([]);
      setDbPayrolls([]);
      setDbAttendances([]);
      setDbOccurrences([]);
      setDbLaborDocs([]);
      return;
    }

    setLoadingRealtime(true);
    try {
      const empIdStr = String(emp.id);

      const [contractsRes, payrollRes, attRes, docsRes] = await Promise.all([
        contractService.getContracts(empresaId, empIdStr).catch(() => []),
        supabase
          .from('hr_processamentos')
          .select('*')
          .eq('empresa_id', empresaId)
          .order('created_at', { ascending: false }),
        supabase
          .from('hr_assiduidade')
          .select('*')
          .eq('empresa_id', empresaId)
          .order('updated_at', { ascending: false }),
        supabase
          .from('documentos_empresa')
          .select('*')
          .eq('empresa_id', empresaId)
          .in('tipo', ['rh_ocorrencia_comportamental', 'labor_registration_doc', 'labor_registration_info'])
          .eq('ativo', true)
          .order('created_at', { ascending: false })
      ]);

      setDbContracts(Array.isArray(contractsRes) ? contractsRes : []);

      const payRows = Array.isArray(payrollRes.data)
        ? payrollRes.data.filter((r: any) =>
            String(r.colaborador_id) === empIdStr ||
            String(r.dados_processamento?.employee?.id) === empIdStr ||
            String(r.dados_processamento?.employee_id) === empIdStr
          )
        : [];
      setDbPayrolls(payRows);

      const attRows = Array.isArray(attRes.data)
        ? attRes.data.filter((a: any) => String(a.colaborador_id) === empIdStr)
        : [];
      setDbAttendances(attRows);

      const allDocs = Array.isArray(docsRes.data) ? docsRes.data : [];
      const occs: any[] = [];
      const lDocs: any[] = [];
      for (const d of allDocs) {
        if (d.tipo === 'rh_ocorrencia_comportamental') {
          try {
            const parsed = JSON.parse(d.descricao || '{}');
            if (String(parsed.employee_id || d.titulo_documento) === empIdStr) {
              occs.push({
                id: d.id,
                type: parsed.type || 'Ocorrência',
                date: parsed.date || d.data_emissao,
                description: parsed.description || d.nome || '',
                responsible: parsed.responsible || 'Direcção / RH',
                source: 'db'
              });
            }
          } catch {}
        } else if (d.tipo === 'labor_registration_doc') {
          try {
            const parsed = JSON.parse(d.descricao || '{}');
            if (String(parsed.employee_id || d.titulo_documento) === empIdStr) {
              lDocs.push({ ...parsed, id: d.id, created_at: d.created_at });
            }
          } catch {}
        }
      }
      setDbOccurrences(occs);
      setDbLaborDocs(lDocs);
    } catch (err) {
      console.error('[PersonalRegistry] Erro ao sincronizar dados em tempo real:', err);
    } finally {
      setLoadingRealtime(false);
    }
  }, [empresaId]);

  useEffect(() => {
    loadEmployeeRealtimeDB(selectedEmployee);
  }, [selectedEmployee, loadEmployeeRealtimeDB]);

  // Subscrição em tempo real para alterações do colaborador na BD
  useEffect(() => {
    if (!selectedEmployee || !empresaId) return;
    const channel = supabase
      .channel(`personal-registry-${empresaId}-${selectedEmployee.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hr_processamentos', filter: `empresa_id=eq.${empresaId}` }, () => loadEmployeeRealtimeDB(selectedEmployee))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hr_contratos', filter: `empresa_id=eq.${empresaId}` }, () => loadEmployeeRealtimeDB(selectedEmployee))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'hr_assiduidade', filter: `empresa_id=eq.${empresaId}` }, () => loadEmployeeRealtimeDB(selectedEmployee))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'documentos_empresa', filter: `empresa_id=eq.${empresaId}` }, () => loadEmployeeRealtimeDB(selectedEmployee))
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedEmployee, empresaId, loadEmployeeRealtimeDB]);

  if (!selectedEmployee) {
    return (
      <div className="bg-white border border-zinc-200 p-5 space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-3 border-b border-zinc-200 pb-3.5">
          <div className="flex items-center gap-3">
            {resolvedLogo && <img src={resolvedLogo} alt="Logo" className="h-9 w-auto object-contain border border-zinc-200 p-0.5 bg-white" />}
            <div>
              <h3 className="text-sm font-bold text-[#003366] uppercase tracking-wider">Cadastro Pessoal de Colaboradores</h3>
              <p className="text-[11px] text-zinc-500">Dossier individual completo conectado em tempo real à base de dados ({employees.length} colaboradores)</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex border border-zinc-200 bg-zinc-50 text-[10px] font-bold uppercase">
              {(['all', 'active', 'dismissed'] as const).map(st => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1.5 cursor-pointer transition-colors ${
                    statusFilter === st ? 'bg-[#003366] text-white' : 'text-zinc-600 hover:bg-zinc-100'
                  }`}
                >
                  {st === 'all' ? 'Todos' : st === 'active' ? 'Activos' : 'Demitidos'}
                </button>
              ))}
            </div>
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" size={13} />
              <input
                type="text"
                placeholder="Pesquisar por nome, BI, NIF, agente..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 pr-3 py-1.5 border border-zinc-300 text-xs w-64 focus:outline-none focus:border-[#003366]"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {filteredEmployees.length === 0 ? (
            <div className="col-span-full py-10 text-center text-xs text-zinc-400">
              Nenhum colaborador encontrado para os critérios de pesquisa.
            </div>
          ) : (
            filteredEmployees.map(emp => {
              const ph = emp.image_url || (emp as any).photo_url || (emp as any).avatar_url || '';
              const isDis = emp.status === 'dismissed' || emp.status === 'inactive';
              const wsTitle = (workSites || []).find(w => String(w.id) === String(emp.local_trabalho_id))?.title || emp.department || 'Geral';
              return (
                <button
                  key={emp.id}
                  onClick={() => {
                    setSectionTab('geral');
                    onSelectEmployee(emp);
                  }}
                  className={`border p-3.5 flex items-center gap-3 text-left transition-all cursor-pointer ${
                    isDis
                      ? 'bg-red-50/30 border-red-200 hover:border-red-400'
                      : 'bg-zinc-50/60 border-zinc-200 hover:border-[#003366] hover:bg-white'
                  }`}
                >
                  <div className="w-11 h-11 bg-zinc-200 rounded-full flex items-center justify-center overflow-hidden shrink-0 border border-zinc-300">
                    {ph ? <img referrerPolicy="no-referrer" src={ph} alt={emp.name} className="w-full h-full object-cover" /> : <UserIcon size={18} className="text-[#003366]" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <p className={`font-bold text-xs truncate ${isDis ? 'text-red-700' : 'text-[#003366]'}`}>{emp.name}</p>
                      {isDis && <Lock size={11} className="text-red-500 shrink-0" />}
                    </div>
                    <p className="text-[10.5px] text-zinc-600 truncate">{emp.role || emp.profession_name || 'Sem cargo'}</p>
                    <p className="text-[9.5px] text-zinc-400 truncate mt-0.5">{wsTitle} • {fmtCurrency(emp.salary)}</p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    );
  }

  const isDismissed = selectedEmployee.status === 'dismissed' || selectedEmployee.status === 'inactive';
  const empPhoto = selectedEmployee.image_url || (selectedEmployee as any).photo_url || (selectedEmployee as any).avatar_url || '';
  const empWsName = (workSites || []).find(w => String(w.id) === String(selectedEmployee.local_trabalho_id))?.title || selectedEmployee.department || '---';

  const mergedReceipts = dbPayrolls.length > 0
    ? dbPayrolls.map(item => {
        const pd = item.dados_processamento || {};
        return {
          ...pd,
          id: pd.id || item.id,
          period: pd.period || item.mes_referencia || item.periodo || '---',
          employee: pd.employee || selectedEmployee,
          calculations: pd.calculations || {
            totalGross: Number(item.total_bruto || selectedEmployee.salary || 0),
            totalDeductions: Number(item.total_descontos || 0),
            totalNet: Number(item.total_liquido || selectedEmployee.salary || 0),
          },
          status: pd.status || item.status || 'processed',
          paymentDate: pd.paymentDate || item.updated_at
        };
      })
    : (processedReceipts || []).filter(r => String(r?.employee?.id ?? r?.employee_id ?? r?.id) === String(selectedEmployee.id));

  const mergedAttendances = dbAttendances.length > 0
    ? dbAttendances
    : (allProcessedAttendances || []).filter(a => String(a.colaborador_id) === String(selectedEmployee.id));

  const empAbsences = (absences || []).filter(a => String(a.employee_id || a.colaborador_id) === String(selectedEmployee.id));
  const empPenalties = (penalties || []).filter(p => String(p.employee_id || p.colaborador_id) === String(selectedEmployee.id));
  const empTransfers = (workstationTransfers || []).filter(t => String(t.employee_id) === String(selectedEmployee.id));
  const empPayTransfers = (transferOrders || []).filter(o =>
    Array.isArray(o.employees) && o.employees.some((oe: any) => String(oe.id) === String(selectedEmployee.id))
  );

  const handleSaveOccurrence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDismissed) {
      toast.error('Colaborador demitido: modo somente leitura.');
      return;
    }
    if (!occDesc.trim() || savingOcc) return;
    setSavingOcc(true);
    try {
      const payload = {
        employee_id: String(selectedEmployee.id),
        employee_name: selectedEmployee.name,
        type: occType,
        date: occDate,
        description: occDesc.trim(),
        responsible: currentUserEmail || 'Direcção / RH'
      };
      const { error } = await supabase.from('documentos_empresa').insert([{
        empresa_id: empresaId,
        tipo: 'rh_ocorrencia_comportamental',
        titulo_documento: String(selectedEmployee.id),
        nome: `${occType} - ${selectedEmployee.name}`,
        descricao: JSON.stringify(payload),
        data_emissao: occDate,
        ativo: true
      }]);
      if (error) throw error;
      toast.success('Ocorrência comportamental registada no banco de dados!');
      setOccDesc('');
      setShowOccForm(false);
      await loadEmployeeRealtimeDB(selectedEmployee);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao registar ocorrência comportamental.');
    } finally {
      setSavingOcc(false);
    }
  };

  const handlePrintDossierOnly = () => {
    const win = window.open('', '_blank');
    if (!win) return;
    const payHtml = mergedReceipts.map(r => `
      <tr>
        <td>${r.period}</td>
        <td style="text-align:right;">${fmtCurrency(r.calculations?.base ?? selectedEmployee.salary)}</td>
        <td style="text-align:right;">${fmtCurrency(r.calculations?.inss_worker ?? 0)}</td>
        <td style="text-align:right;">${fmtCurrency(r.calculations?.irt ?? 0)}</td>
        <td style="text-align:right;font-weight:bold;">${fmtCurrency(r.calculations?.totalNet ?? 0)}</td>
        <td>${r.status === 'paid' ? 'Pago' : 'Processado'}</td>
      </tr>
    `).join('');
    const occHtml = [
      ...empPenalties.map(p => `<tr><td>${fmtDate(p.date)}</td><td>Multa/Penalização</td><td>${p.reason || p.observation || '---'}</td><td style="text-align:right;">-${fmtCurrency(p.amount)}</td></tr>`),
      ...dbOccurrences.map(o => `<tr><td>${fmtDate(o.date)}</td><td>${o.type}</td><td>${o.description}</td><td style="text-align:right;">---</td></tr>`)
    ].join('');

    win.document.write(`
      <html><head><title>Cadastro Pessoal - ${selectedEmployee.name}</title>
      <style>
        @page { size: A4 portrait; margin: 14mm; }
        body { font-family: Arial, sans-serif; color: #18181b; font-size: 10.5px; line-height: 1.45; }
        .hdr { border-bottom: 2px solid #003366; padding-bottom: 8px; margin-bottom: 12px; display:flex; justify-content:space-between; align-items:center; }
        h2 { color: #003366; margin: 0 0 2px 0; font-size: 15px; }
        h3 { color: #003366; font-size: 11px; text-transform: uppercase; border-bottom: 1px solid #d4d4d8; padding-bottom: 3px; margin: 14px 0 6px 0; }
        .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .box { background: #fafafa; border: 1px solid #e4e4e7; padding: 8px; }
        table { width: 100%; border-collapse: collapse; margin-top: 4px; font-size: 10px; }
        th { background: #003366; color: #fff; padding: 5px; text-align: left; }
        td { border-bottom: 1px solid #e4e4e7; padding: 5px; }
      </style></head>
      <body onload="window.print();">
        <div class="hdr">
          <div>
            <h2>DOSSIER DE CADASTRO PESSOAL</h2>
            <div>${resolvedCompany} • NIF: ${resolvedNif}</div>
          </div>
          <div style="text-align:right;">
            <strong>${selectedEmployee.name}</strong><br/>
            Agente Nº: ${selectedEmployee.agente_no || selectedEmployee.id} • ${isDismissed ? 'DEMITIDO' : 'ACTIVO'}
          </div>
        </div>
        <div class="grid">
          <div class="box">
            <strong>Identificação & Contacto</strong><br/>
            Cargo: ${selectedEmployee.role || '---'}<br/>
            Documento (${selectedEmployee.document_type || 'BI'}): ${selectedEmployee.bi || '---'}<br/>
            NIF: ${selectedEmployee.nif || '---'} | INSS: ${selectedEmployee.inss_number || '---'}<br/>
            Telefone: ${selectedEmployee.phone || '---'} | Email: ${selectedEmployee.email || '---'}<br/>
            Morada: ${selectedEmployee.address || '---'}
          </div>
          <div class="box">
            <strong>Vínculo & Dados Bancários</strong><br/>
            Posto: ${empWsName}<br/>
            Admissão: ${fmtDate(selectedEmployee.hired_at)} ${isDismissed ? `| Saída: ${fmtDate(selectedEmployee.dismissed_at)}` : ''}<br/>
            Contrato: ${selectedEmployee.contract_type || 'Efetivo'}<br/>
            Salário Base: ${fmtCurrency(selectedEmployee.salary)}<br/>
            Banco: ${selectedEmployee.bank_name || '---'} • IBAN: ${selectedEmployee.iban || '---'}
          </div>
        </div>
        <h3>Histórico Salarial (${mergedReceipts.length})</h3>
        <table><thead><tr><th>Período</th><th style="text-align:right;">Base</th><th style="text-align:right;">INSS</th><th style="text-align:right;">IRT</th><th style="text-align:right;">Líquido</th><th>Estado</th></tr></thead>
        <tbody>${payHtml || '<tr><td colspan="6" style="text-align:center;">Sem processamentos registados.</td></tr>'}</tbody></table>
        <h3>Situação Comportamental & Ocorrências (${empPenalties.length + dbOccurrences.length})</h3>
        <table><thead><tr><th>Data</th><th>Tipo</th><th>Descrição</th><th style="text-align:right;">Impacto</th></tr></thead>
        <tbody>${occHtml || '<tr><td colspan="4" style="text-align:center;">Sem ocorrências registadas.</td></tr>'}</tbody></table>
      </body></html>
    `);
    win.document.close();
  };

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="bg-white border border-zinc-200 px-4 py-2.5 flex flex-wrap justify-between items-center gap-2 no-print">
        <button
          onClick={() => onSelectEmployee(null)}
          className="flex items-center gap-1.5 text-zinc-600 hover:text-[#003366] text-xs font-bold uppercase cursor-pointer"
        >
          <ArrowLeft size={14} /> Lista de Colaboradores
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {loadingRealtime && <span className="text-[10px] text-zinc-400">A sincronizar DB...</span>}
          {!isDismissed ? (
            <button
              onClick={() => onEditEmployee(selectedEmployee)}
              className="px-3 py-1.5 border border-[#003366] text-[#003366] hover:bg-[#003366]/5 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
            >
              <Edit size={12} /> Editar Dados
            </button>
          ) : (
            <span className="px-3 py-1.5 bg-red-50 border border-red-200 text-red-700 text-[10px] font-bold uppercase flex items-center gap-1">
              <Lock size={11} /> Modo Somente Leitura
            </span>
          )}
          <button
            onClick={handlePrintDossierOnly}
            className="px-3 py-1.5 bg-[#003366] hover:bg-[#002244] text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
          >
            <Printer size={12} /> Imprimir Dossier Completo
          </button>
        </div>
      </div>

      {/* Employee Header Summary Card */}
      <div className="bg-white border border-zinc-200 p-5">
        <div className="flex flex-wrap justify-between items-center gap-4 border-b border-zinc-200 pb-4">
          <div className="flex items-center gap-4">
            <div className="relative group">
              <div className="w-16 h-16 bg-zinc-100 border border-zinc-300 overflow-hidden flex items-center justify-center shrink-0">
                {empPhoto ? (
                  <img referrerPolicy="no-referrer" src={empPhoto} alt={selectedEmployee.name} className="w-full h-full object-cover" />
                ) : (
                  <UserIcon size={28} className="text-zinc-300" />
                )}
              </div>
              {!isDismissed && (
                <label
                  title="Atualizar Fotografia"
                  className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 text-white flex items-center justify-center cursor-pointer transition-opacity text-[9px] font-bold uppercase no-print"
                >
                  <Upload size={14} />
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    disabled={uploadingPhotoEmpId === selectedEmployee.id}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onQuickPhotoUpload(selectedEmployee, f);
                    }}
                  />
                </label>
              )}
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#003366] uppercase">{selectedEmployee.name}</h2>
              <p className="text-xs font-semibold text-zinc-600">
                {selectedEmployee.role || selectedEmployee.profession_name || 'Cargo não definido'} • Agente Nº {selectedEmployee.agente_no || String(selectedEmployee.id).slice(0, 8)}
              </p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                {empWsName} • Admissão: {fmtDate(selectedEmployee.hired_at)} {isDismissed ? `• Demitido em ${fmtDate(selectedEmployee.dismissed_at)}` : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="text-right">
              <div className="text-[10px] text-zinc-500 uppercase font-bold">Salário Base</div>
              <div className="text-sm font-bold font-mono text-[#003366]">{fmtCurrency(selectedEmployee.salary)}</div>
            </div>
            <span className={`px-3 py-1 text-[10px] font-bold uppercase border ${
              isDismissed
                ? 'bg-red-50 text-red-700 border-red-200'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }`}>
              {isDismissed ? 'Demitido (Leitura)' : 'Activo no Quadro'}
            </span>
          </div>
        </div>

        {/* Sub-Navigation Pills */}
        <div className="flex flex-wrap gap-1.5 pt-3 no-print">
          {[
            { id: 'geral', label: 'Dados Pessoais & Fiscais', icon: <UserIcon size={12} /> },
            { id: 'salarios', label: `Salários & Transferências (${mergedReceipts.length})`, icon: <DollarSign size={12} /> },
            { id: 'assiduidade', label: `Assiduidade, Faltas & Posto (${mergedAttendances.length})`, icon: <Clock size={12} /> },
            { id: 'comportamento', label: `Comportamento & Ocorrências (${empPenalties.length + dbOccurrences.length})`, icon: <AlertTriangle size={12} /> },
            { id: 'contratos', label: `Contratos & Documentos (${dbContracts.length + dbLaborDocs.length})`, icon: <FileText size={12} /> }
          ].map(t => (
            <button
              key={t.id}
              onClick={() => setSectionTab(t.id as any)}
              className={`px-3 py-1.5 text-[10.5px] font-bold uppercase flex items-center gap-1.5 border transition-colors cursor-pointer ${
                sectionTab === t.id
                  ? 'bg-[#003366] text-white border-[#003366]'
                  : 'bg-zinc-50 text-zinc-600 border-zinc-200 hover:bg-zinc-100'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Section Content */}
      {sectionTab === 'geral' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="bg-white border border-zinc-200 p-4 space-y-2">
            <div className="text-[10.5px] font-bold text-[#003366] uppercase border-b border-zinc-200 pb-1.5 flex items-center gap-1.5">
              <UserIcon size={13} /> Identificação & Filiação
            </div>
            <div className="flex justify-between"><span className="text-zinc-500">Data Nascimento:</span><span className="font-mono font-semibold">{fmtDate(selectedEmployee.birth_date)}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">Sexo / Estado Civil:</span><span className="font-semibold">{selectedEmployee.gender || '---'} / {selectedEmployee.marital_status || '---'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">{selectedEmployee.document_type || 'BI / Passaporte'}:</span><span className="font-mono font-semibold">{selectedEmployee.bi || '---'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">Nacionalidade:</span><span className="font-semibold">{selectedEmployee.nacionalidade || 'Angolana'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">Pai:</span><span className="font-semibold truncate max-w-[160px]">{selectedEmployee.nome_pai || '---'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">Mãe:</span><span className="font-semibold truncate max-w-[160px]">{selectedEmployee.nome_mae || '---'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">Habilitações:</span><span className="font-semibold">{selectedEmployee.academic_level || '---'}</span></div>
          </div>

          <div className="bg-white border border-zinc-200 p-4 space-y-2">
            <div className="text-[10.5px] font-bold text-[#003366] uppercase border-b border-zinc-200 pb-1.5 flex items-center gap-1.5">
              <CreditCard size={13} /> Fiscal, INSS & Dados Bancários
            </div>
            <div className="flex justify-between"><span className="text-zinc-500">NIF:</span><span className="font-mono font-semibold">{selectedEmployee.nif || '---'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">Nº INSS / Antigo:</span><span className="font-mono font-semibold">{selectedEmployee.inss_number || '---'} / {selectedEmployee.inss_number_antigo || '---'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">Regime Fiscal:</span><span className="font-semibold">{selectedEmployee.subject_to_irt !== false ? 'Sujeito IRT' : 'Isento IRT'} • {selectedEmployee.subject_to_inss !== false ? 'INSS' : 'N/Sujeito'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">Banco:</span><span className="font-semibold">{selectedEmployee.bank_name || '---'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">Conta Bancária:</span><span className="font-mono font-semibold">{selectedEmployee.bank_account || '---'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">IBAN:</span><span className="font-mono font-semibold text-[11px]">{selectedEmployee.iban || '---'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">Contacto:</span><span className="font-semibold">{selectedEmployee.phone || '---'} • {selectedEmployee.email || '---'}</span></div>
          </div>

          <div className="bg-white border border-zinc-200 p-4 space-y-2">
            <div className="text-[10.5px] font-bold text-[#003366] uppercase border-b border-zinc-200 pb-1.5 flex items-center gap-1.5">
              <Briefcase size={13} /> Vínculo Laboral & Localização
            </div>
            <div className="flex justify-between"><span className="text-zinc-500">Posto de Trabalho:</span><span className="font-semibold text-[#003366]">{empWsName}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">Tipo de Contrato:</span><span className="font-semibold uppercase">{selectedEmployee.contract_type || 'Efetivo'}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">Complemento Sal.:</span><span className="font-mono font-semibold">{fmtCurrency(selectedEmployee.complemento_salarial || 0)}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">Admissão:</span><span className="font-mono font-semibold">{fmtDate(selectedEmployee.hired_at)}</span></div>
            <div className="flex justify-between"><span className="text-zinc-500">Morada:</span><span className="font-semibold text-right max-w-[170px] truncate">{selectedEmployee.address || `${selectedEmployee.municipio_morada || ''} ${selectedEmployee.provincia_morada || ''}`.trim() || '---'}</span></div>
            {isDismissed && (
              <div className="mt-2 p-2 bg-red-50 border border-red-200 text-[10.5px] text-red-700">
                <strong>Motivo Extinção:</strong> {(selectedEmployee as any).dismissal_reason || 'Rescisão'} ({fmtDate(selectedEmployee.dismissed_at)})
              </div>
            )}
          </div>
        </div>
      )}

      {sectionTab === 'salarios' && (
        <div className="space-y-4">
          <div className="bg-white border border-zinc-200 overflow-x-auto">
            <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 flex justify-between items-center">
              <span className="text-xs font-bold text-[#003366] uppercase">Processamentos Salariais (Tempo Real DB)</span>
              <span className="text-[11px] text-zinc-500">{mergedReceipts.length} registo(s)</span>
            </div>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#003366] text-white text-[10px] uppercase font-bold">
                  <th className="px-3 py-2">Período</th>
                  <th className="px-3 py-2 text-right">Salário Base</th>
                  <th className="px-3 py-2 text-right">Subsídios / Extras</th>
                  <th className="px-3 py-2 text-right">INSS (3%)</th>
                  <th className="px-3 py-2 text-right">IRT</th>
                  <th className="px-3 py-2 text-right">Líquido</th>
                  <th className="px-3 py-2 text-center">Estado</th>
                  <th className="px-3 py-2 text-center no-print">Recibo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {mergedReceipts.length === 0 ? (
                  <tr><td colSpan={8} className="py-8 text-center text-zinc-400">Nenhum processamento salarial registado no banco de dados para este colaborador.</td></tr>
                ) : mergedReceipts.map((r, i) => {
                  const c = r.calculations || {};
                  const subs = Number(c.subsidioAlimentacao || 0) + Number(c.subsidioTransporte || 0) + Number(c.subsidioFerias || 0) + Number(c.subsidioNatal || 0) + Number(c.alojamento || 0) + Number(c.outros || 0);
                  return (
                    <tr key={r.id || i} className={i % 2 === 1 ? 'bg-zinc-50/50' : 'bg-white'}>
                      <td className="px-3 py-2 font-bold text-[#003366]">{r.period}</td>
                      <td className="px-3 py-2 text-right font-mono">{fmtCurrency(c.base ?? selectedEmployee.salary)}</td>
                      <td className="px-3 py-2 text-right font-mono text-emerald-700">{fmtCurrency(subs)}</td>
                      <td className="px-3 py-2 text-right font-mono text-red-600">{fmtCurrency(c.inss_worker ?? 0)}</td>
                      <td className="px-3 py-2 text-right font-mono text-red-600">{fmtCurrency(c.irt ?? 0)}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-[#003366]">{fmtCurrency(c.totalNet ?? 0)}</td>
                      <td className="px-3 py-2 text-center">
                        <span className={`px-2 py-0.5 text-[10px] font-bold uppercase ${r.status === 'paid' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                          {r.status === 'paid' ? 'Liquidado' : 'Processado'}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-center no-print">
                        {onOpenOfficialReceipt && (
                          <button
                            onClick={() => onOpenOfficialReceipt(r)}
                            className="text-[10px] font-bold text-[#003366] hover:underline cursor-pointer"
                          >
                            Abrir Recibo
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {empPayTransfers.length > 0 && (
            <div className="bg-white border border-zinc-200 overflow-x-auto">
              <div className="px-4 py-2 bg-zinc-50 border-b border-zinc-200 text-xs font-bold text-[#003366] uppercase">
                Ordens de Transferência Associadas ({empPayTransfers.length})
              </div>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-zinc-100 text-zinc-600 text-[10px] uppercase font-bold">
                    <th className="px-3 py-2">Nº Ordem</th>
                    <th className="px-3 py-2">Mês Referência</th>
                    <th className="px-3 py-2">Caixa Pagador</th>
                    <th className="px-3 py-2">Data</th>
                    <th className="px-3 py-2 text-right">Valor Transferido</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {empPayTransfers.map((o, idx) => {
                    const line = (o.employees || []).find((oe: any) => String(oe.id) === String(selectedEmployee.id));
                    return (
                      <tr key={o.id || idx}>
                        <td className="px-3 py-2 font-mono font-bold text-[#003366]">{o.id}</td>
                        <td className="px-3 py-2">{o.month}</td>
                        <td className="px-3 py-2">{o.caixaName || '---'}</td>
                        <td className="px-3 py-2 font-mono">{fmtDate(o.date)}</td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700">{fmtCurrency(line?.net ?? 0)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {sectionTab === 'assiduidade' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-zinc-200 overflow-x-auto">
            <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 text-xs font-bold text-[#003366] uppercase">
              Assiduidade Mensal & Faltas ({mergedAttendances.length})
            </div>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#003366] text-white text-[10px] uppercase font-bold">
                  <th className="px-3 py-2">Período</th>
                  <th className="px-3 py-2 text-center">Presenças</th>
                  <th className="px-3 py-2 text-center">F. Just.</th>
                  <th className="px-3 py-2 text-center">F. Injust.</th>
                  <th className="px-3 py-2 text-center">Férias</th>
                  <th className="px-3 py-2 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {mergedAttendances.length === 0 ? (
                  <tr><td colSpan={6} className="py-8 text-center text-zinc-400">Sem mapas de assiduidade registados.</td></tr>
                ) : mergedAttendances.map((a, idx) => {
                  const vals = Object.entries(a.mapa || {}).filter(([k]) => /^\d+$/.test(k)).map(([, v]) => v);
                  const p = vals.filter(v => v === 'P').length;
                  const fj = vals.filter(v => v === 'FJ').length;
                  const fi = vals.filter(v => v === 'FI').length;
                  const fe = vals.filter(v => v === 'FE').length;
                  return (
                    <tr key={a.id || idx}>
                      <td className="px-3 py-2 font-bold text-[#003366]">{a.mes_referencia}</td>
                      <td className="px-3 py-2 text-center font-mono text-emerald-700 font-bold">{p}</td>
                      <td className="px-3 py-2 text-center font-mono">{fj}</td>
                      <td className="px-3 py-2 text-center font-mono text-red-600 font-bold">{fi}</td>
                      <td className="px-3 py-2 text-center font-mono text-amber-700">{fe}</td>
                      <td className="px-3 py-2 text-center">
                        <span className={`px-2 py-0.5 text-[10px] font-bold uppercase ${a.is_processed ? 'bg-emerald-100 text-emerald-800' : 'bg-zinc-100 text-zinc-600'}`}>
                          {a.is_processed ? 'Processada' : 'Em Curso'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-zinc-200 overflow-x-auto">
            <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 text-xs font-bold text-[#003366] uppercase">
              Movimentos de Posto & Ausências Registadas ({empTransfers.length + empAbsences.length})
            </div>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#003366] text-white text-[10px] uppercase font-bold">
                  <th className="px-3 py-2">Data</th>
                  <th className="px-3 py-2">Movimento / Tipo</th>
                  <th className="px-3 py-2">Descrição / Detalhe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {empTransfers.length === 0 && empAbsences.length === 0 ? (
                  <tr><td colSpan={3} className="py-8 text-center text-zinc-400">Sem transferências de posto ou ausências registadas.</td></tr>
                ) : (
                  <>
                    {empTransfers.map((t, i) => (
                      <tr key={`tr-${t.id || i}`}>
                        <td className="px-3 py-2 font-mono">{fmtDate(t.transfer_date || t.created_at)}</td>
                        <td className="px-3 py-2 font-bold text-[#003366]">Transferência de Posto</td>
                        <td className="px-3 py-2">{t.from_worksite_name} → {t.to_worksite_name} ({t.reason})</td>
                      </tr>
                    ))}
                    {empAbsences.map((ab, i) => (
                      <tr key={`ab-${ab.id || i}`}>
                        <td className="px-3 py-2 font-mono">{fmtDate(ab.start_date)}</td>
                        <td className="px-3 py-2 font-bold text-amber-700">Ausência / Falta</td>
                        <td className="px-3 py-2">{ab.reason || '---'} (até {fmtDate(ab.end_date)})</td>
                      </tr>
                    ))}
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {sectionTab === 'comportamento' && (
        <div className="bg-white border border-zinc-200 p-4 space-y-4">
          <div className="flex flex-wrap justify-between items-center gap-2 border-b border-zinc-200 pb-3">
            <div>
              <h4 className="text-xs font-bold text-[#003366] uppercase">Situação Comportamental, Ocorrências & Penalizações</h4>
              <p className="text-[11px] text-zinc-500">Registo histórico disciplinar e de méritos conectado ao banco de dados</p>
            </div>
            {!isDismissed && (
              <button
                onClick={() => setShowOccForm(v => !v)}
                className="bg-[#003366] hover:bg-[#002244] text-white px-3 py-1.5 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
              >
                <Plus size={12} /> Registar Ocorrência
              </button>
            )}
          </div>

          {showOccForm && !isDismissed && (
            <form onSubmit={handleSaveOccurrence} className="bg-zinc-50 border border-zinc-200 p-4 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Tipo</label>
                <select value={occType} onChange={e => setOccType(e.target.value as any)} className="w-full border border-zinc-300 px-2.5 py-1.5 bg-white">
                  <option value="Ocorrência">Ocorrência</option>
                  <option value="Elogio">Elogio</option>
                  <option value="Mérito">Mérito</option>
                  <option value="Advertência Verbal">Advertência Verbal</option>
                  <option value="Advertência Escrita">Advertência Escrita</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Data</label>
                <input type="date" value={occDate} onChange={e => setOccDate(e.target.value)} className="w-full border border-zinc-300 px-2.5 py-1.5 bg-white" required />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Descrição da Ocorrência</label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={occDesc}
                    onChange={e => setOccDesc(e.target.value)}
                    placeholder="Descreva os factos..."
                    className="flex-1 border border-zinc-300 px-2.5 py-1.5 bg-white"
                    required
                  />
                  <button type="submit" disabled={savingOcc} className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold uppercase text-[10px] cursor-pointer">
                    {savingOcc ? 'A gravar...' : 'Gravar'}
                  </button>
                </div>
              </div>
            </form>
          )}

          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-[#003366] text-white text-[10px] uppercase font-bold">
                <th className="px-3 py-2">Data</th>
                <th className="px-3 py-2">Classificação</th>
                <th className="px-3 py-2">Descrição / Motivo</th>
                <th className="px-3 py-2">Responsável</th>
                <th className="px-3 py-2 text-right">Multa / Valor</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {empPenalties.length === 0 && dbOccurrences.length === 0 ? (
                <tr><td colSpan={5} className="py-8 text-center text-zinc-400">Sem ocorrências ou penalizações registadas para este colaborador.</td></tr>
              ) : (
                <>
                  {dbOccurrences.map((o, i) => (
                    <tr key={`occ-${o.id || i}`}>
                      <td className="px-3 py-2 font-mono">{fmtDate(o.date)}</td>
                      <td className="px-3 py-2">
                        <span className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                          o.type === 'Elogio' || o.type === 'Mérito'
                            ? 'bg-emerald-100 text-emerald-800'
                            : o.type.includes('Advertência')
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-zinc-100 text-zinc-700'
                        }`}>{o.type}</span>
                      </td>
                      <td className="px-3 py-2 text-zinc-700">{o.description}</td>
                      <td className="px-3 py-2 text-zinc-500">{o.responsible}</td>
                      <td className="px-3 py-2 text-right font-mono text-zinc-400">---</td>
                    </tr>
                  ))}
                  {empPenalties.map((p, i) => (
                    <tr key={`pen-${p.id || i}`}>
                      <td className="px-3 py-2 font-mono">{fmtDate(p.date || p.created_at)}</td>
                      <td className="px-3 py-2"><span className="px-2 py-0.5 text-[10px] font-bold uppercase bg-red-100 text-red-700">Multa / Penalização</span></td>
                      <td className="px-3 py-2 text-zinc-700">{p.reason || p.observation || 'Penalização disciplinar'}</td>
                      <td className="px-3 py-2 text-zinc-500">{p.ordered_by || 'RH'}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-red-600">-{fmtCurrency(p.amount)}</td>
                    </tr>
                  ))}
                </>
              )}
            </tbody>
          </table>
        </div>
      )}

      {sectionTab === 'contratos' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-white border border-zinc-200 overflow-x-auto">
            <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 text-xs font-bold text-[#003366] uppercase">
              Contratos Registados ({dbContracts.length})
            </div>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#003366] text-white text-[10px] uppercase font-bold">
                  <th className="px-3 py-2">Tipo de Contrato</th>
                  <th className="px-3 py-2">Início</th>
                  <th className="px-3 py-2 text-right">Salário</th>
                  <th className="px-3 py-2 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {dbContracts.length === 0 ? (
                  <tr><td colSpan={4} className="py-8 text-center text-zinc-400">Nenhum contrato registado no banco de dados.</td></tr>
                ) : dbContracts.map((c, idx) => (
                  <tr key={c.id || idx}>
                    <td className="px-3 py-2 font-bold text-[#003366]">{c.contract_type}</td>
                    <td className="px-3 py-2 font-mono">{fmtDate(c.start_date || c.created_at)}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold">{fmtCurrency(c.salary)}</td>
                    <td className="px-3 py-2 text-center">
                      <span className="px-2 py-0.5 text-[10px] font-bold uppercase bg-emerald-50 text-emerald-700 border border-emerald-200">{c.status || 'Activo'}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="bg-white border border-zinc-200 overflow-x-auto">
            <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 text-xs font-bold text-[#003366] uppercase">
              Documentos de Inscrição Laboral ({dbLaborDocs.length})
            </div>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#003366] text-white text-[10px] uppercase font-bold">
                  <th className="px-3 py-2">Documento</th>
                  <th className="px-3 py-2">Ficheiro</th>
                  <th className="px-3 py-2 text-center">Acção</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {dbLaborDocs.length === 0 ? (
                  <tr><td colSpan={3} className="py-8 text-center text-zinc-400">Sem documentos carregados para este colaborador.</td></tr>
                ) : dbLaborDocs.map((doc, idx) => (
                  <tr key={doc.id || idx}>
                    <td className="px-3 py-2 font-bold text-[#003366]">{doc.doc_category || 'Documento'}</td>
                    <td className="px-3 py-2 text-zinc-600 truncate max-w-[180px]">{doc.file_name || 'Anexo'}</td>
                    <td className="px-3 py-2 text-center">
                      {doc.file_url ? (
                        <a href={doc.file_url} target="_blank" rel="noreferrer" className="text-[10px] font-bold text-[#003366] hover:underline">Abrir</a>
                      ) : '---'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
