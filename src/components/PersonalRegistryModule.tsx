import React, { useState, useEffect, useCallback } from 'react';
import {
  Search, Printer, ArrowLeft, Edit, User as UserIcon, Briefcase,
  CreditCard, Clock, AlertTriangle, FileText, Upload, Shield,
  DollarSign, CheckCircle2, Lock, Plus, Building2, MapPin,
  ChevronDown, ChevronRight, X, Paperclip
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { contractService } from '../services/contractService';
import { toast } from 'react-hot-toast';
import { Employee, WorkSite } from '../types';

const CADASTRO_PERSONAL_DOCS = [
  'Bilhete de Identidade',
  'Cartão INSS',
  'Cartão Contribuinte',
  'Atestado Médico',
  'Registo Criminal',
  'DRM - Situação Militar',
  'Carta de Condução',
  'Curriculum',
  'Certificado de Habilitações',
  'Comprovativo Bancário',
  'Ficha Assinada',
  'Contrato',
  'Parecer da Polícia Nacional',
  'Outros'
];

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
  defaultView?: 'dossier' | 'cadastro_geral';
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
  onRefreshHRData,
  defaultView = 'dossier'
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'dismissed'>('all');
  const [sectionTab, setSectionTab] = useState<'geral' | 'cadastro_geral' | 'salarios' | 'assiduidade' | 'comportamento' | 'contratos'>(
    defaultView === 'cadastro_geral' ? 'cadastro_geral' : 'geral'
  );

  useEffect(() => {
    setSectionTab(defaultView === 'cadastro_geral' ? 'cadastro_geral' : 'geral');
  }, [defaultView]);

  const [dbContracts, setDbContracts] = useState<any[]>([]);
  const [dbPayrolls, setDbPayrolls] = useState<any[]>([]);
  const [dbAttendances, setDbAttendances] = useState<any[]>([]);
  const [dbOccurrences, setDbOccurrences] = useState<any[]>([]);
  const [dbLaborDocs, setDbLaborDocs] = useState<any[]>([]);
  const [dbCadastroEntries, setDbCadastroEntries] = useState<Record<string, any[]>>({
    acertos: [],
    multas: [],
    abonos: [],
    complementares: [],
    equipamentos: []
  });
  const [loadingRealtime, setLoadingRealtime] = useState(false);

  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const toggleCadastroSection = (key: string) =>
    setCollapsedSections(prev => ({ ...prev, [key]: !prev[key] }));

  const [attMonthFilter, setAttMonthFilter] = useState<string>(() => {
    const now = new Date();
    return `${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
  });

  const [cadastroModal, setCadastroModal] = useState<{
    category: 'ocorrencia' | 'acerto' | 'multa' | 'abono' | 'complementar' | 'equipamento';
    title: string;
  } | null>(null);
  const [cadDate, setCadDate] = useState(new Date().toISOString().split('T')[0]);
  const [cadDesc, setCadDesc] = useState('');
  const [cadValor, setCadValor] = useState('');
  const [cadDocNo, setCadDocNo] = useState('');
  const [cadQty, setCadQty] = useState('1');
  const [cadUn, setCadUn] = useState('UN');
  const [cadMandante, setCadMandante] = useState('');
  const [savingCad, setSavingCad] = useState(false);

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
          .in('tipo', [
            'rh_ocorrencia_comportamental',
            'labor_registration_doc',
            'labor_registration_info',
            'rh_acerto_gratificacao',
            'rh_multa_penalizacao',
            'rh_abono_adiantamento',
            'rh_doc_complementar',
            'rh_equipamento_entregue'
          ])
          .eq('ativo', true)
          .order('created_at', { ascending: false })
      ]);

      setDbContracts(Array.isArray(contractsRes) ? contractsRes : []);

      const payRows = Array.isArray(payrollRes.data)
        ? payrollRes.data.filter((r: any) =>
            String(r.colaborador_id || '') === empIdStr ||
            String(r.employee_id || '') === empIdStr ||
            String(r.dados_processamento?.employee?.id || '') === empIdStr ||
            String(r.dados_processamento?.employee_id || '') === empIdStr
          )
        : [];
      setDbPayrolls(payRows);

      const attRows = Array.isArray(attRes.data)
        ? attRes.data.filter((a: any) =>
            String(a.colaborador_id || '') === empIdStr ||
            String(a.employee_id || '') === empIdStr
          )
        : [];
      setDbAttendances(attRows);

      const allDocs = Array.isArray(docsRes.data) ? docsRes.data : [];
      const occs: any[] = [];
      const lDocs: any[] = [];
      const cadMap: Record<string, any[]> = {
        acertos: [],
        multas: [],
        abonos: [],
        complementares: [],
        equipamentos: []
      };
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
        } else if (
          [
            'rh_acerto_gratificacao',
            'rh_multa_penalizacao',
            'rh_abono_adiantamento',
            'rh_doc_complementar',
            'rh_equipamento_entregue'
          ].includes(d.tipo)
        ) {
          try {
            const parsed = JSON.parse(d.descricao || '{}');
            if (String(parsed.employee_id || d.titulo_documento) === empIdStr) {
              const row = { ...parsed, id: d.id, created_at: d.created_at };
              if (d.tipo === 'rh_acerto_gratificacao') cadMap.acertos.push(row);
              else if (d.tipo === 'rh_multa_penalizacao') cadMap.multas.push(row);
              else if (d.tipo === 'rh_abono_adiantamento') cadMap.abonos.push(row);
              else if (d.tipo === 'rh_doc_complementar') cadMap.complementares.push(row);
              else if (d.tipo === 'rh_equipamento_entregue') cadMap.equipamentos.push(row);
            }
          } catch {}
        }
      }
      setDbOccurrences(occs);
      setDbLaborDocs(lDocs);
      setDbCadastroEntries(cadMap);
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
              <h3 className="text-sm font-bold text-[#003366] uppercase tracking-wider">
                {defaultView === 'cadastro_geral' ? 'Cadastro Geral de Funcionários' : 'Cadastro Pessoal de Colaboradores'}
              </h3>
              <p className="text-[11px] text-zinc-500">
                {defaultView === 'cadastro_geral'
                  ? `Seleccione um colaborador para abrir a Ficha Oficial de Cadastro Geral em tempo real (${employees.length} colaboradores)`
                  : `Dossier individual completo conectado em tempo real à base de dados (${employees.length} colaboradores)`}
              </p>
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
                    setSectionTab(defaultView === 'cadastro_geral' ? 'cadastro_geral' : 'geral');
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
        const realBase = pd.calculations?.base ?? item.salario_base ?? selectedEmployee.salary ?? 0;
        const realGross = pd.calculations?.totalGross ?? item.salario_bruto ?? item.total_bruto ?? realBase;
        const realInss = pd.calculations?.inss_worker ?? item.inss_trabalhador ?? item.inss_colaborador ?? 0;
        const realIrt = pd.calculations?.irt ?? item.irt ?? 0;
        const realNet = pd.calculations?.totalNet ?? item.salario_liquido ?? item.liquido ?? item.total_liquido ?? 0;
        const isPaid = Boolean(item.pago || pd.status === 'paid' || String(item.status || item.estado || '').toLowerCase() === 'paid' || String(item.status || item.estado || '').toLowerCase() === 'pago');
        return {
          ...pd,
          id: pd.id || item.id,
          period: pd.period || item.mes_referencia || item.mes_ano || item.periodo || (item.mes && item.ano ? `${String(item.mes).padStart(2, '0')}/${item.ano}` : '---'),
          employee: pd.employee || selectedEmployee,
          calculations: {
            ...(pd.calculations || {}),
            base: Number(realBase || 0),
            totalGross: Number(realGross || 0),
            inss_worker: Number(realInss || 0),
            irt: Number(realIrt || 0),
            totalDeductions: Number(pd.calculations?.totalDeductions ?? (Number(realInss || 0) + Number(realIrt || 0) + Number(item.desconto_faltas || 0) + Number(item.outros_descontos || 0))),
            totalNet: Number(realNet || 0),
          },
          status: isPaid ? 'paid' : (pd.status || item.status || item.estado || 'processed'),
          paymentDate: item.data_pagamento || pd.paymentDate || item.created_at || item.updated_at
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

  const handleSaveCadastroEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cadastroModal || !selectedEmployee || isDismissed) return;
    if (!cadDesc.trim() || savingCad) return;
    setSavingCad(true);
    const tipoMap: Record<string, string> = {
      ocorrencia: 'rh_ocorrencia_comportamental',
      acerto: 'rh_acerto_gratificacao',
      multa: 'rh_multa_penalizacao',
      abono: 'rh_abono_adiantamento',
      complementar: 'rh_doc_complementar',
      equipamento: 'rh_equipamento_entregue'
    };
    try {
      const payload = {
        employee_id: String(selectedEmployee.id),
        employee_name: selectedEmployee.name,
        type: cadastroModal.title,
        date: cadDate,
        description: cadDesc.trim(),
        valor: Number(cadValor || 0),
        doc_no: cadDocNo.trim() || undefined,
        qtd: Number(cadQty || 1),
        un: cadUn.trim() || 'UN',
        responsible: cadMandante.trim() || currentUserEmail || 'Direcção / RH'
      };
      const { error } = await supabase.from('documentos_empresa').insert([{
        empresa_id: empresaId,
        tipo: tipoMap[cadastroModal.category],
        titulo_documento: String(selectedEmployee.id),
        nome: `${cadastroModal.title} - ${selectedEmployee.name}`,
        descricao: JSON.stringify(payload),
        data_emissao: cadDate,
        ativo: true
      }]);
      if (error) throw error;
      toast.success(`${cadastroModal.title} registado no banco de dados!`);
      setCadDesc('');
      setCadValor('');
      setCadDocNo('');
      setCadMandante('');
      setCadastroModal(null);
      await loadEmployeeRealtimeDB(selectedEmployee);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao guardar registo no Cadastro Geral.');
    } finally {
      setSavingCad(false);
    }
  };

  const handleQuickPersonalDocUpload = async (docCategory: string, file: File) => {
    if (!selectedEmployee || !empresaId || isDismissed) return;
    try {
      const reader = new FileReader();
      reader.onloadend = async () => {
        const dataUrl = typeof reader.result === 'string' ? reader.result : '';
        const payload = {
          employee_id: String(selectedEmployee.id),
          doc_category: docCategory,
          file_name: file.name,
          file_url: dataUrl,
          uploaded_by: currentUserEmail || 'RH'
        };
        const { error } = await supabase.from('documentos_empresa').insert([{
          empresa_id: empresaId,
          tipo: 'labor_registration_doc',
          titulo_documento: String(selectedEmployee.id),
          nome: `${docCategory} - ${selectedEmployee.name}`,
          descricao: JSON.stringify(payload),
          data_emissao: new Date().toISOString().split('T')[0],
          ativo: true
        }]);
        if (error) throw error;
        toast.success(`Documento "${docCategory}" anexado ao cadastro!`);
        await loadEmployeeRealtimeDB(selectedEmployee);
      };
      reader.readAsDataURL(file);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao anexar documento.');
    }
  };

  const personalDocMatches = (categoryName: string) => {
    const norm = categoryName.toLowerCase();
    const docHit = dbLaborDocs.find((d: any) =>
      String(d.doc_category || '').toLowerCase().includes(norm) ||
      norm.includes(String(d.doc_category || '').toLowerCase())
    );
    if (docHit) return { present: true, url: docHit.file_url || '', label: docHit.file_name || 'Anexo' };
    if (norm === 'bilhete de identidade' && selectedEmployee.bi) return { present: true, url: '', label: selectedEmployee.bi };
    if (norm === 'cartão inss' && selectedEmployee.inss_number) return { present: true, url: '', label: selectedEmployee.inss_number };
    if (norm === 'cartão contribuinte' && selectedEmployee.nif) return { present: true, url: '', label: selectedEmployee.nif };
    if (norm === 'comprovativo bancário' && (selectedEmployee.iban || selectedEmployee.bank_account)) return { present: true, url: '', label: selectedEmployee.iban || selectedEmployee.bank_account };
    if (norm === 'contrato' && (dbContracts.length > 0 || selectedEmployee.contract_type)) return { present: true, url: '', label: dbContracts[0]?.contract_type || selectedEmployee.contract_type };
    return { present: false, url: '', label: '' };
  };

  const handlePrintCadastroGeralOnly = () => {
    const win = window.open('', '_blank');
    if (!win) return;
    const docsCount = CADASTRO_PERSONAL_DOCS.filter(d => personalDocMatches(d).present).length;
    const docsRows = CADASTRO_PERSONAL_DOCS.map(d => {
      const m = personalDocMatches(d);
      return `<tr><td style="text-align:center;color:${m.present ? '#059669' : '#dc2626'};font-weight:bold;">${m.present ? '✓' : 'X'}</td><td>${d} ${m.label ? `<span style="color:#666">(${m.label})</span>` : ''}</td></tr>`;
    }).join('');
    const sitRows = [
      selectedEmployee.hired_at ? `<tr><td>${fmtDate(selectedEmployee.hired_at)}</td><td>Admitido ao serviço com a categoria profissional de ${selectedEmployee.role || 'COLABORADOR'}, vencimento ${fmtCurrency(selectedEmployee.salary)}.</td><td>Chef. R.H</td></tr>` : '',
      selectedEmployee.inss_number ? `<tr><td>${fmtDate(selectedEmployee.hired_at)}</td><td>Segurança Social: ACTIVADO (Nº INSS ${selectedEmployee.inss_number})</td><td>Sistema RH</td></tr>` : '',
      ...empTransfers.map(t => `<tr><td>${fmtDate(t.date || t.created_at)}</td><td>Alocação permanente no posto ${t.to_worksite || empWsName}</td><td>Direcção</td></tr>`),
    ].join('');
    const salRows = mergedReceipts.map(r => `
      <tr>
        <td>${fmtDate(r.paymentDate)}</td>
        <td>${r.period}</td>
        <td style="text-align:right;">${fmtCurrency(r.calculations?.totalNet ?? 0)}</td>
        <td>${r.status === 'paid' ? fmtDate(r.paymentDate) : '<span style="color:#dc2626">Por quitar</span>'}</td>
        <td>${r.id ? String(r.id).slice(0, 8) : '---'}</td>
      </tr>
    `).join('');

    win.document.write(`
      <html><head><title>CADASTRO FUNCIONÁRIO - ${selectedEmployee.name}</title>
      <style>
        @page { size: A4 portrait; margin: 12mm; }
        body { font-family: Arial, sans-serif; color: #111; font-size: 10px; line-height: 1.35; }
        .top { display:flex; justify-content:space-between; border-bottom: 1.5px solid #111; padding-bottom: 6px; margin-bottom: 8px; }
        .sec { margin-top: 8px; }
        .sec-title { font-weight: bold; font-size: 10.5px; border-bottom: 1px solid #333; padding: 2px 4px; display:flex; justify-content:space-between; background:#f4f4f5; }
        table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
        th { text-align:left; background:#e4e4e7; padding: 3px 5px; border-bottom: 1px solid #999; }
        td { padding: 3px 5px; border-bottom: 1px solid #e4e4e7; }
      </style></head>
      <body onload="window.print();">
        <div class="top">
          <div>
            <div style="font-size:15px;font-weight:bold;">CADASTRO FUNCIONÁRIO</div>
            <div><strong>NOME:</strong> ${selectedEmployee.name}</div>
            <div><strong>PROFISSÃO:</strong> ${selectedEmployee.role || selectedEmployee.profession_name || '---'}</div>
            <div><strong>Data Admissão:</strong> ${fmtDate(selectedEmployee.hired_at)}</div>
            <div style="font-size:12px;font-weight:bold;margin-top:4px;">ID.Nº ${selectedEmployee.agente_no || String(selectedEmployee.id).slice(0, 6)}</div>
          </div>
          <div style="text-align:right;">
            <div>Elaborado: Contrato geral e prestação de serviço</div>
            <div style="margin-top:4px;font-size:9px;color:#555;">Cadastro emitido em ${new Date().toLocaleDateString('pt-PT')}</div>
          </div>
        </div>
        <div class="sec"><div class="sec-title"><span>Documentos Pessoais</span><span>${docsCount}/${CADASTRO_PERSONAL_DOCS.length}</span></div><table><tbody>${docsRows}</tbody></table></div>
        <div class="sec"><div class="sec-title"><span>Situação Profissional</span><span>${dbContracts.length + 1}</span></div><table><thead><tr><th>Data</th><th>Descrição</th><th>Responsável</th></tr></thead><tbody>${sitRows}</tbody></table></div>
        <div class="sec"><div class="sec-title"><span>Histórico de Vencimentos</span><span>${mergedReceipts.length}</span></div><table><thead><tr><th>Data Process.</th><th>Mês Vencimento</th><th style="text-align:right;">Valor</th><th>Data</th><th>Doc Nº</th></tr></thead><tbody>${salRows || '<tr><td colspan="5">Sem vencimentos processados.</td></tr>'}</tbody></table></div>
      </body></html>
    `);
    win.document.close();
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
            { id: 'cadastro_geral', label: 'Cadastro Geral', icon: <Shield size={12} /> },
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
      {sectionTab === 'cadastro_geral' && (() => {
        const docsCompletedCount = CADASTRO_PERSONAL_DOCS.filter(d => personalDocMatches(d).present).length;
        const allOccRows = [...dbOccurrences];

        const sitProfRows: { date?: string; description: string; responsible: string }[] = [];
        if (selectedEmployee.hired_at) {
          const roleTxt = selectedEmployee.role || selectedEmployee.profession_name;
          const wsReal = (workSites || []).find(w => String(w.id) === String(selectedEmployee.local_trabalho_id))?.title || selectedEmployee.department;
          sitProfRows.push({
            date: selectedEmployee.hired_at,
            description: `Admissão${roleTxt ? ` — Categoria: ${roleTxt}` : ''}${wsReal ? ` — Posto: ${wsReal}` : ''}${Number(selectedEmployee.salary || 0) > 0 ? ` — Vencimento Base: ${fmtCurrency(selectedEmployee.salary)}` : ''}`,
            responsible: selectedEmployee.solicitante_admissao || 'RH'
          });
        }
        dbContracts.forEach((c: any) => {
          const cType = c.contract_type || c.tipo_contrato || c.tipo || 'Contrato';
          const cRole = c.role || c.cargo || c.funcao || selectedEmployee.role || '';
          const cSal = Number(c.salary || c.salario_base || c.salario || 0);
          sitProfRows.push({
            date: c.start_date || c.data_inicio || c.created_at,
            description: `${cType}${cRole ? ` — ${cRole}` : ''}${cSal > 0 ? ` — ${fmtCurrency(cSal)}` : ''}${c.status || c.estado ? ` (${c.status || c.estado})` : ''}`,
            responsible: c.representative_name || 'RH'
          });
        });
        empTransfers.forEach((t: any) => {
          sitProfRows.push({
            date: t.date || t.created_at,
            description: `Transferência de posto: ${t.from_worksite || '---'} → ${t.to_worksite || '---'}${t.reason ? ` (${t.reason})` : ''}`,
            responsible: t.approved_by || 'RH'
          });
        });
        if (selectedEmployee.inss_number) {
          sitProfRows.push({
            date: selectedEmployee.hired_at || (selectedEmployee as any).created_at,
            description: `Segurança Social — Nº INSS: ${selectedEmployee.inss_number}${selectedEmployee.inss_number_antigo ? ` (Antigo: ${selectedEmployee.inss_number_antigo})` : ''}`,
            responsible: 'INSS / RH'
          });
        }
        if (isDismissed && (selectedEmployee.dismissed_at || (selectedEmployee as any).dismissal_reason)) {
          sitProfRows.push({
            date: selectedEmployee.dismissed_at,
            description: `Extinção de Vínculo Laboral${(selectedEmployee as any).dismissal_reason ? `: ${(selectedEmployee as any).dismissal_reason}` : ''}`,
            responsible: (selectedEmployee as any).dismissal_ordered_by || 'Direcção'
          });
        }

        const allMultas = [
          ...empPenalties.map((p: any, i: number) => ({
            reg: i + 1,
            date: p.date || p.created_at,
            description: p.reason || p.observation || 'Penalização',
            valor: Number(p.amount || 0),
            mandante: p.ordered_by || 'RH'
          })),
          ...dbCadastroEntries.multas.map((m: any, i: number) => ({
            reg: empPenalties.length + i + 1,
            date: m.date,
            description: m.description,
            valor: Number(m.valor || 0),
            mandante: m.responsible || 'RH'
          }))
        ];

        const [filterMM, filterYYYY] = attMonthFilter.split('/');
        const activeAttendanceRow = mergedAttendances.find((a: any) => {
          const ref = String(a.mes_referencia || '').trim();
          if (ref === attMonthFilter) return true;
          if (a.mes && a.ano && String(a.mes).padStart(2, '0') === filterMM && String(a.ano) === filterYYYY) return true;
          return false;
        }) || null;
        const attMap = activeAttendanceRow?.mapa || {};

        return (
          <div className="bg-white border border-slate-300 shadow-xs p-5 space-y-3 text-[11px] text-zinc-900">
            {/* Botão Imprimir centralizado no topo igual à imagem */}
            <div className="flex items-center justify-between gap-2 no-print">
              <div className="text-[10px] text-slate-500">
                Ficha oficial ligada em tempo real ao banco de dados •{' '}
                <select
                  value={String(selectedEmployee.id)}
                  onChange={(e) => {
                    const next = employees.find(emp => String(emp.id) === e.target.value);
                    if (next) onSelectEmployee(next);
                  }}
                  className="border border-slate-200 rounded-none px-2 py-0.5 text-[11px] font-bold text-[#003366] bg-slate-50"
                >
                  {employees.map(emp => (
                    <option key={emp.id} value={String(emp.id)}>{emp.name}</option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handlePrintCadastroGeralOnly}
                className="px-5 py-1.5 rounded-none bg-zinc-100 hover:bg-zinc-200 border border-zinc-400 text-zinc-800 text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer"
              >
                <Printer size={12} /> Imprimir
              </button>
            </div>

            {/* Cabeçalho CADASTRO FUNCIONÁRIO */}
            <div className="flex flex-wrap justify-between items-start gap-4 border-b border-zinc-300 pb-3">
              <div className="space-y-1">
                <div className="text-base sm:text-lg font-black tracking-tight text-zinc-900 uppercase">
                  CADASTRO FUNCIONÁRIO
                </div>
                <div className="grid grid-cols-[95px_1fr] gap-y-0.5 text-[11px]">
                  <span className="text-zinc-500 font-semibold">NOME:</span>
                  <span className="font-bold uppercase text-zinc-900">{selectedEmployee.name}</span>
                  <span className="text-zinc-500 font-semibold">PROFISSÃO:</span>
                  <span className="font-semibold uppercase text-zinc-800">{selectedEmployee.role || selectedEmployee.profession_name || '---'}</span>
                  <span className="text-zinc-500 font-semibold">Data Admissão:</span>
                  <span className="font-mono">{fmtDate(selectedEmployee.hired_at)}</span>
                </div>
                <div className="pt-1 flex items-baseline gap-4">
                  <span className="text-sm font-black text-zinc-900">
                    ID.Nº {selectedEmployee.agente_no || String(selectedEmployee.id).slice(0, 6)}
                  </span>
                  <span className="text-[10px] text-zinc-500">
                    Cadastro emitido em {new Date().toLocaleDateString('pt-PT')}
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-end gap-2">
                <div className="text-[10.5px] font-semibold text-zinc-600">
                  Elaborado: Contrato geral e prestação de serviço
                </div>
                <label
                  title={isDismissed ? 'Colaborador demitido' : 'Clique para carregar fotografia'}
                  className={`relative w-24 h-24 border border-zinc-300 bg-zinc-50 flex items-center justify-center overflow-hidden ${isDismissed ? '' : 'cursor-pointer hover:border-[#003366]'}`}
                >
                  {empPhoto ? (
                    <img referrerPolicy="no-referrer" src={empPhoto} alt={selectedEmployee.name} className="w-full h-full object-cover" />
                  ) : (
                    <span className="text-[11px] font-semibold text-zinc-500 -rotate-25 text-center leading-tight px-1 select-none">
                      Imagem Indisponível
                    </span>
                  )}
                  {!isDismissed && (
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onQuickPhotoUpload(selectedEmployee, f);
                      }}
                    />
                  )}
                </label>
              </div>
            </div>

            {/* 1. Documentos Pessoais (0/14 ... 14/14) */}
            <div className="border-b border-zinc-300">
              <button
                type="button"
                onClick={() => toggleCadastroSection('docs')}
                className="w-full flex items-center justify-between py-1.5 text-left font-bold text-xs text-zinc-900 hover:bg-zinc-50 cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  {collapsedSections.docs ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  <span>Documentos Pessoais</span>
                </span>
                <span className="font-mono text-xs">{docsCompletedCount}/{CADASTRO_PERSONAL_DOCS.length}</span>
              </button>
              {!collapsedSections.docs && (
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-zinc-200/80 text-zinc-800 border-y border-zinc-400">
                      <th className="py-1 px-2 w-14 text-center font-bold">Status</th>
                      <th className="py-1 px-2 font-bold">Descrição</th>
                      <th className="py-1 px-2 w-20 text-right font-bold no-print">Anexo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {CADASTRO_PERSONAL_DOCS.map((docLabel, i) => {
                      const match = personalDocMatches(docLabel);
                      return (
                        <tr key={docLabel} className={i % 2 === 1 ? 'bg-zinc-100/70' : 'bg-white'}>
                          <td className="py-1 px-2 text-center font-black">
                            {match.present ? (
                              <span className="text-emerald-600">✓</span>
                            ) : (
                              <span className="text-red-600">✕</span>
                            )}
                          </td>
                          <td className="py-1 px-2 font-medium text-zinc-800">
                            {docLabel}
                            {match.label && (
                              <span className="ml-2 text-[10px] text-zinc-500 font-mono">({match.label})</span>
                            )}
                          </td>
                          <td className="py-1 px-2 text-right no-print">
                            <div className="inline-flex items-center gap-1.5">
                              {match.url && (
                                <a
                                  href={match.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-[10px] text-[#003366] hover:underline font-bold"
                                  title="Visualizar anexo"
                                >
                                  Ver
                                </a>
                              )}
                              {!isDismissed && (
                                <label className="text-zinc-500 hover:text-[#003366] cursor-pointer" title={`Anexar ${docLabel}`}>
                                  <Paperclip size={12} />
                                  <input
                                    type="file"
                                    className="hidden"
                                    onChange={(e) => {
                                      const f = e.target.files?.[0];
                                      if (f) handleQuickPersonalDocUpload(docLabel, f);
                                    }}
                                  />
                                </label>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* 2. Ocorrências */}
            <div className="border-b border-zinc-300">
              <div className="flex items-center justify-between py-1.5">
                <button
                  type="button"
                  onClick={() => toggleCadastroSection('ocorrencias')}
                  className="flex items-center gap-1.5 font-bold text-xs text-zinc-900 cursor-pointer"
                >
                  {collapsedSections.ocorrencias ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  <span>Ocorrências</span>
                </button>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold">{allOccRows.length}</span>
                  {!isDismissed && (
                    <button
                      type="button"
                      onClick={() => setCadastroModal({ category: 'ocorrencia', title: 'Ocorrência' })}
                      className="w-5 h-5 rounded bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center no-print cursor-pointer"
                      title="Registar Ocorrência"
                    >
                      <Plus size={12} />
                    </button>
                  )}
                </div>
              </div>
              {!collapsedSections.ocorrencias && (
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-zinc-200/80 text-zinc-800 border-y border-zinc-400">
                      <th className="py-1 px-2 w-24 font-bold">Data</th>
                      <th className="py-1 px-2 font-bold">Descrição</th>
                      <th className="py-1 px-2 w-36 text-right font-bold">Responsável</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allOccRows.length === 0 ? (
                      <tr><td colSpan={3} className="py-2 px-2 text-zinc-400 italic">Sem ocorrências registadas.</td></tr>
                    ) : allOccRows.map((o, i) => (
                      <tr key={o.id || i} className={i % 2 === 1 ? 'bg-zinc-100/70' : 'bg-white'}>
                        <td className="py-1 px-2 font-mono">{fmtDate(o.date)}</td>
                        <td className="py-1 px-2">{o.description}</td>
                        <td className="py-1 px-2 text-right">{o.responsible}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* 3. Situação Profissional */}
            <div className="border-b border-zinc-300">
              <button
                type="button"
                onClick={() => toggleCadastroSection('situacao')}
                className="w-full flex items-center justify-between py-1.5 text-left font-bold text-xs text-zinc-900 cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  {collapsedSections.situacao ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  <span>Situação Profissional</span>
                </span>
                <span className="font-mono text-xs">{sitProfRows.length}</span>
              </button>
              {!collapsedSections.situacao && (
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-zinc-200/80 text-zinc-800 border-y border-zinc-400">
                      <th className="py-1 px-2 w-24 font-bold">Data</th>
                      <th className="py-1 px-2 font-bold">Descrição</th>
                      <th className="py-1 px-2 w-36 text-right font-bold">Responsável</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sitProfRows.map((s, i) => (
                      <tr key={i} className={i % 2 === 1 ? 'bg-zinc-100/70' : 'bg-white'}>
                        <td className="py-1 px-2 font-mono align-top">{fmtDate(s.date)}</td>
                        <td className="py-1 px-2">{s.description}</td>
                        <td className="py-1 px-2 text-right align-top">{s.responsible}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* 4. Histórico de Vencimentos */}
            <div className="border-b border-zinc-300">
              <div className="flex items-center justify-between py-1.5">
                <button
                  type="button"
                  onClick={() => toggleCadastroSection('vencimentos')}
                  className="flex items-center gap-1.5 font-bold text-xs text-zinc-900 cursor-pointer"
                >
                  {collapsedSections.vencimentos ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  <span>Histórico de Vencimentos</span>
                </button>
                <span className="font-mono text-xs font-bold">{mergedReceipts.length}</span>
              </div>
              {!collapsedSections.vencimentos && (
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-zinc-200/80 text-zinc-800 border-y border-zinc-400">
                      <th className="py-1 px-2 font-bold">Data Process.</th>
                      <th className="py-1 px-2 font-bold">Mês Vencimento</th>
                      <th className="py-1 px-2 text-right font-bold">Valor</th>
                      <th className="py-1 px-2 font-bold">Data</th>
                      <th className="py-1 px-2 font-bold">Doc Nº</th>
                      <th className="py-1 px-2 font-bold">Caixa</th>
                      <th className="py-1 px-2 font-bold">Titular</th>
                      <th className="py-1 px-2 w-8 no-print"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {mergedReceipts.length === 0 ? (
                      <tr><td colSpan={8} className="py-2 px-2 text-zinc-400 italic">Nenhum processamento salarial registado.</td></tr>
                    ) : mergedReceipts.map((r, i) => {
                      const transferMatch = empPayTransfers.find(o => o.month === r.period) || empPayTransfers[0];
                      return (
                        <tr key={r.id || i} className={i % 2 === 1 ? 'bg-zinc-100/70' : 'bg-white'}>
                          <td className="py-1 px-2 font-mono">{fmtDate(r.paymentDate)}</td>
                          <td className="py-1 px-2 font-semibold">{r.period}</td>
                          <td className="py-1 px-2 text-right font-mono font-bold">{fmtCurrency(r.calculations?.totalNet ?? 0)}</td>
                          <td className="py-1 px-2">
                            {r.status === 'paid' ? (
                              <span className="font-mono text-emerald-700">{fmtDate(r.paymentDate)}</span>
                            ) : (
                              <span className="text-red-600 font-semibold">Por quitar</span>
                            )}
                          </td>
                          <td className="py-1 px-2 font-mono">{transferMatch?.id || (r.id ? String(r.id).slice(0, 6) : '---')}</td>
                          <td className="py-1 px-2">{transferMatch?.caixaName || '---'}</td>
                          <td className="py-1 px-2 truncate max-w-[140px]">{selectedEmployee.name}</td>
                          <td className="py-1 px-2 text-right no-print">
                            {onOpenOfficialReceipt && (
                              <button
                                type="button"
                                onClick={() => onOpenOfficialReceipt(r)}
                                className="text-[#003366] hover:text-blue-800 cursor-pointer"
                                title="Abrir Recibo Oficial"
                              >
                                <Printer size={12} />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* 5. Acertos e Gratificações | 6. Multas | 7. Abonos */}
            {[
              {
                key: 'acertos',
                title: 'Acertos e Gratificações',
                category: 'acerto' as const,
                rows: dbCadastroEntries.acertos.map((a, idx) => ({
                  reg: idx + 1,
                  date: a.date,
                  description: a.description,
                  valor: Number(a.valor || 0),
                  mandante: a.responsible || 'Direcção'
                }))
              },
              {
                key: 'multas',
                title: 'Multas e Penalizações',
                category: 'multa' as const,
                rows: allMultas
              },
              {
                key: 'abonos',
                title: 'Abonos e Adiantamentos',
                category: 'abono' as const,
                rows: dbCadastroEntries.abonos.map((a, idx) => ({
                  reg: idx + 1,
                  date: a.date,
                  description: a.description,
                  valor: Number(a.valor || 0),
                  mandante: a.responsible || 'Direcção'
                }))
              }
            ].map(sec => (
              <div key={sec.key} className="border-b border-zinc-300">
                <div className="flex items-center justify-between py-1.5">
                  <button
                    type="button"
                    onClick={() => toggleCadastroSection(sec.key)}
                    className="flex items-center gap-1.5 font-bold text-xs text-zinc-900 cursor-pointer"
                  >
                    {collapsedSections[sec.key] ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                    <span>{sec.title}</span>
                  </button>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold">{sec.rows.length}</span>
                    {!isDismissed && (
                      <button
                        type="button"
                        onClick={() => setCadastroModal({ category: sec.category, title: sec.title })}
                        className="w-5 h-5 rounded bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center no-print cursor-pointer"
                        title={`Adicionar em ${sec.title}`}
                      >
                        <Plus size={12} />
                      </button>
                    )}
                  </div>
                </div>
                {!collapsedSections[sec.key] && (
                  <table className="w-full border-collapse text-[11px]">
                    <thead>
                      <tr className="bg-zinc-200/80 text-zinc-800 border-y border-zinc-400">
                        <th className="py-1 px-2 w-12 font-bold">Reg</th>
                        <th className="py-1 px-2 w-24 font-bold">Data</th>
                        <th className="py-1 px-2 font-bold">Descrição</th>
                        <th className="py-1 px-2 w-28 text-right font-bold">Valor</th>
                        <th className="py-1 px-2 w-36 text-right font-bold">Mandante</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sec.rows.length === 0 ? (
                        <tr><td colSpan={5} className="py-1.5 px-2 text-zinc-400 italic">Sem registos.</td></tr>
                      ) : sec.rows.map((r, i) => (
                        <tr key={i} className={i % 2 === 1 ? 'bg-zinc-100/70' : 'bg-white'}>
                          <td className="py-1 px-2 font-mono">{r.reg}</td>
                          <td className="py-1 px-2 font-mono">{fmtDate(r.date)}</td>
                          <td className="py-1 px-2">{r.description}</td>
                          <td className="py-1 px-2 text-right font-mono font-semibold">{fmtCurrency(r.valor)}</td>
                          <td className="py-1 px-2 text-right">{r.mandante}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            ))}

            {/* 8. Documentos Complementares */}
            <div className="border-b border-zinc-300">
              <div className="flex items-center justify-between py-1.5">
                <button
                  type="button"
                  onClick={() => toggleCadastroSection('complementares')}
                  className="flex items-center gap-1.5 font-bold text-xs text-zinc-900 cursor-pointer"
                >
                  {collapsedSections.complementares ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  <span>Documentos Complementares</span>
                </button>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold">{dbCadastroEntries.complementares.length}</span>
                  {!isDismissed && (
                    <button
                      type="button"
                      onClick={() => setCadastroModal({ category: 'complementar', title: 'Documento Complementar' })}
                      className="w-5 h-5 rounded bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center no-print cursor-pointer"
                      title="Adicionar Documento Complementar"
                    >
                      <Plus size={12} />
                    </button>
                  )}
                </div>
              </div>
              {!collapsedSections.complementares && (
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-zinc-200/80 text-zinc-800 border-y border-zinc-400">
                      <th className="py-1 px-2 w-24 font-bold">Data</th>
                      <th className="py-1 px-2 font-bold">Descrição</th>
                      <th className="py-1 px-2 w-36 text-right font-bold">Mandante</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dbCadastroEntries.complementares.length === 0 ? (
                      <tr><td colSpan={3} className="py-1.5 px-2 text-zinc-400 italic">Sem documentos complementares registados.</td></tr>
                    ) : dbCadastroEntries.complementares.map((d, i) => (
                      <tr key={d.id || i} className={i % 2 === 1 ? 'bg-zinc-100/70' : 'bg-white'}>
                        <td className="py-1 px-2 font-mono">{fmtDate(d.date)}</td>
                        <td className="py-1 px-2">{d.description}</td>
                        <td className="py-1 px-2 text-right">{d.responsible}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* 9. Equipamento Entregue */}
            <div className="border-b border-zinc-300">
              <div className="flex items-center justify-between py-1.5">
                <button
                  type="button"
                  onClick={() => toggleCadastroSection('equipamentos')}
                  className="flex items-center gap-1.5 font-bold text-xs text-zinc-900 cursor-pointer"
                >
                  {collapsedSections.equipamentos ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  <span>Equipamento Entregue</span>
                </button>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold">{dbCadastroEntries.equipamentos.length}</span>
                  {!isDismissed && (
                    <button
                      type="button"
                      onClick={() => setCadastroModal({ category: 'equipamento', title: 'Equipamento Entregue' })}
                      className="w-5 h-5 rounded bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center no-print cursor-pointer"
                      title="Registar Equipamento Entregue"
                    >
                      <Plus size={12} />
                    </button>
                  )}
                </div>
              </div>
              {!collapsedSections.equipamentos && (
                <table className="w-full border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-zinc-200/80 text-zinc-800 border-y border-zinc-400">
                      <th className="py-1 px-2 w-24 font-bold">Data</th>
                      <th className="py-1 px-2 w-20 font-bold">Doc. Nº</th>
                      <th className="py-1 px-2 w-12 font-bold">Qtd</th>
                      <th className="py-1 px-2 w-12 font-bold">Un</th>
                      <th className="py-1 px-2 font-bold">Descrição</th>
                      <th className="py-1 px-2 w-24 text-right font-bold">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dbCadastroEntries.equipamentos.length === 0 ? (
                      <tr><td colSpan={6} className="py-1.5 px-2 text-zinc-400 italic">Sem equipamento entregue registado.</td></tr>
                    ) : dbCadastroEntries.equipamentos.map((eq, i) => (
                      <tr key={eq.id || i} className={i % 2 === 1 ? 'bg-zinc-100/70' : 'bg-white'}>
                        <td className="py-1 px-2 font-mono">{fmtDate(eq.date)}</td>
                        <td className="py-1 px-2 font-mono">{eq.doc_no || '---'}</td>
                        <td className="py-1 px-2 font-mono">{eq.qtd || 1}</td>
                        <td className="py-1 px-2">{eq.un || 'UN'}</td>
                        <td className="py-1 px-2">{eq.description}</td>
                        <td className="py-1 px-2 text-right font-mono">{fmtCurrency(eq.valor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* 10. Assiduidade Mensal (01..31 + Legenda) */}
            <div className="pt-2 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs text-zinc-900">Assiduidade: {attMonthFilter}</span>
                <input
                  type="text"
                  value={attMonthFilter}
                  onChange={(e) => setAttMonthFilter(e.target.value)}
                  className="border border-zinc-300 px-2 py-0.5 text-[10px] font-mono w-20 text-center no-print"
                  placeholder="MM/YYYY"
                />
              </div>
              <div className="overflow-x-auto">
                <div className="grid grid-cols-[repeat(31,minmax(20px,1fr))] border border-zinc-300 text-center text-[9.5px] font-mono">
                  {Array.from({ length: 31 }, (_, i) => i + 1).map(day => {
                    const st = attMap[String(day)] || attMap[String(day).padStart(2, '0')] || '';
                    return (
                      <div key={day} className="border-r border-zinc-200 last:border-r-0">
                        <div className="bg-zinc-100 border-b border-zinc-200 py-0.5 font-bold text-zinc-700">
                          {String(day).padStart(2, '0')}
                        </div>
                        <div className="py-1 font-bold text-[#003366]">
                          {st || '-'}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 text-[10px] text-zinc-600 pt-1 border-t border-zinc-200">
                <div className="flex flex-wrap gap-4">
                  <span><strong>S</strong> - Serviço</span>
                  <span><strong>F</strong> - Falta injustificada</span>
                  <span><strong>J</strong> - Falta justificada</span>
                  <span><strong>D</strong> - Folga</span>
                  <span><strong>G</strong> - Férias</span>
                </div>
                <span className="text-zinc-400 italic">Fim da Listagem</span>
              </div>
            </div>

            {/* Modal para adicionar registo no Cadastro Geral conectado ao Supabase */}
            {cadastroModal && (
              <div className="fixed inset-0 z-[260] bg-black/45 flex items-center justify-center p-4 no-print">
                <form onSubmit={handleSaveCadastroEntry} className="bg-white border border-zinc-300 rounded-none w-full max-w-md shadow-2xl overflow-hidden">
                  <div className="bg-[#003366] text-white px-4 py-3 flex justify-between items-center">
                    <span className="text-xs font-bold uppercase">{cadastroModal.title} — {selectedEmployee.name}</span>
                    <button type="button" onClick={() => setCadastroModal(null)} className="text-white/80 hover:text-white cursor-pointer">
                      <X size={16} />
                    </button>
                  </div>
                  <div className="p-4 space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">Data</label>
                        <input type="date" required value={cadDate} onChange={(e) => setCadDate(e.target.value)} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">Mandante / Responsável</label>
                        <input type="text" value={cadMandante} onChange={(e) => setCadMandante(e.target.value)} placeholder="Direcção / RH" className="w-full border border-zinc-300 px-2.5 py-1.5" />
                      </div>
                    </div>

                    {['acerto', 'multa', 'abono', 'equipamento'].includes(cadastroModal.category) && (
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">Valor (AOA)</label>
                          <input type="number" step="0.01" value={cadValor} onChange={(e) => setCadValor(e.target.value)} placeholder="0.00" className="w-full border border-zinc-300 px-2.5 py-1.5" />
                        </div>
                        {cadastroModal.category === 'equipamento' && (
                          <>
                            <div>
                              <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">Qtd</label>
                              <input type="number" min="1" value={cadQty} onChange={(e) => setCadQty(e.target.value)} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">Doc. Nº</label>
                              <input type="text" value={cadDocNo} onChange={(e) => setCadDocNo(e.target.value)} placeholder="EPI-001" className="w-full border border-zinc-300 px-2.5 py-1.5" />
                            </div>
                          </>
                        )}
                      </div>
                    )}

                    <div>
                      <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">Descrição</label>
                      <textarea required rows={3} value={cadDesc} onChange={(e) => setCadDesc(e.target.value)} placeholder="Descreva os detalhes do registo..." className="w-full border border-zinc-300 px-2.5 py-1.5" />
                    </div>
                  </div>
                  <div className="px-4 py-3 bg-zinc-50 border-t border-zinc-200 flex justify-end gap-2">
                    <button type="button" onClick={() => setCadastroModal(null)} className="px-3 py-1.5 border border-zinc-300 text-xs font-bold cursor-pointer">Cancelar</button>
                    <button type="submit" disabled={savingCad} className="px-4 py-1.5 bg-[#003366] text-white text-xs font-bold uppercase cursor-pointer">
                      {savingCad ? 'A guardar...' : 'Guardar na BD'}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        );
      })()}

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
