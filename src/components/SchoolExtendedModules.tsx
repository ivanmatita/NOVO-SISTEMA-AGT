import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  UserPlus, CheckCircle2, BookOpen, Calendar, FileText, ShieldCheck,
  Utensils, Package, Monitor, FolderOpen, Upload, AlertTriangle,
  MessageSquare, Bell, Wallet, Printer, Download, Plus, Trash2,
  Edit2, Search, Award, Clock, Check, X, Eye, Send, Phone,
  Users, GraduationCap, RefreshCw
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { fetchJson } from '../lib/fetchWithAuth';
import { toast } from 'react-hot-toast';
import { compressImageToDataUrl } from '../utils/schoolExport';

export type ExtendedSchoolTabId =
  | 'candidaturas'
  | 'pedagogica'
  | 'portal_encarregados'
  | 'cantina'
  | 'elearning'
  | 'gestao_documental'
  | 'comunicacao';

interface SchoolExtendedModulesProps {
  activeTab: ExtendedSchoolTabId;
  eid: string;
  companyData?: any;
  activeUser?: any;
  alunos: any[];
  setAlunos: React.Dispatch<React.SetStateAction<any[]>>;
  professores: any[];
  turmas: any[];
  propinas: any[];
  notas: any[];
  disciplina: any[];
  onRedirectToTab?: (tab: any) => void;
}

const fmtAOA = (v: number) =>
  Number(v || 0).toLocaleString('pt-AO', { style: 'currency', currency: 'AOA', minimumFractionDigits: 0 });

function parseExtDoc(row: any) {
  let parsed: any = {};
  if (typeof row?.descricao === 'string' && row.descricao.trim().startsWith('{')) {
    try {
      parsed = JSON.parse(row.descricao);
    } catch {
      parsed = {};
    }
  }
  return {
    ...parsed,
    id: row.id,
    empresa_id: row.empresa_id,
    _tipo: row.tipo,
    _titulo: row.titulo_documento || '',
    _nome: row.nome || '',
    _url: row.arquivo_url || row.url || parsed.url || '',
    _data: row.data_emissao || parsed.data || '',
    created_at: row.created_at
  };
}

export const SchoolExtendedModules: React.FC<SchoolExtendedModulesProps> = ({
  activeTab,
  eid,
  companyData,
  activeUser,
  alunos,
  setAlunos,
  professores,
  turmas,
  propinas,
  notas,
  disciplina,
  onRedirectToTab
}) => {
  const [extRows, setExtRows] = useState<any[]>([]);
  const [stockProducts, setStockProducts] = useState<any[]>([]);
  const [loadingExt, setLoadingExt] = useState(false);
  const [savingExt, setSavingExt] = useState(false);
  const [searchQ, setSearchQ] = useState('');

  // Candidaturas state
  const [showCandForm, setShowCandForm] = useState(false);
  const [candForm, setCandForm] = useState({
    nome: '',
    data_nascimento: '',
    bi: '',
    classe_pretendida: '10ª Classe',
    curso: 'Ensino Geral',
    encarregado: '',
    telefone: '',
    nota_teste: '',
    fase: 'Candidatura',
    observacoes: ''
  });
  const [candFilter, setCandFilter] = useState('Todos');

  // Gestão Pedagógica state
  const [pedagSubTab, setPedagSubTab] = useState<'curriculos' | 'planos_aula' | 'calendario' | 'exames'>('curriculos');
  const [showPedagForm, setShowPedagForm] = useState(false);
  const [pedagForm, setPedagForm] = useState({
    categoria: 'curriculos',
    titulo: '',
    disciplina: '',
    classe: '10ª Classe',
    professor: '',
    data_inicio: new Date().toISOString().split('T')[0],
    data_fim: '',
    conteudos: '',
    estado: 'Ativo'
  });

  // Portal Encarregados state
  const [selectedPortalAlunoId, setSelectedPortalAlunoId] = useState<string>('');
  const [portalFilterPhone, setPortalFilterPhone] = useState('');

  // Cantina & Alimentação state
  const [cantinaSubTab, setCantinaSubTab] = useState<'refeicoes' | 'planos' | 'vendas' | 'stock'>('refeicoes');
  const [showMealForm, setShowMealForm] = useState(false);
  const [mealForm, setMealForm] = useState({
    nome: '',
    categoria: 'Almoço',
    preco: '1500',
    produto_stock_id: '',
    plano_tipo: 'Diário',
    descricao: ''
  });
  const [saleForm, setSaleForm] = useState({
    meal_id: '',
    aluno_id: '',
    quantidade: '1',
    metodo: 'Numerário',
    pago: true
  });

  // E-learning state
  const [elearningSubTab, setElearningSubTab] = useState<'salas' | 'materiais' | 'atividades' | 'testes'>('salas');
  const [showElearningForm, setShowElearningForm] = useState(false);
  const [elearnForm, setElearnForm] = useState({
    categoria: 'salas',
    titulo: '',
    turma: '',
    disciplina: '',
    professor: '',
    link_ou_conteudo: '',
    data_entrega: '',
    pontuacao_max: '20'
  });

  // Gestão Documental state
  const [docForm, setDocForm] = useState({
    aluno_id: '',
    tipo_doc: 'BI / Cédula',
    numero_ref: '',
    observacao: '',
    file: null as File | null
  });
  const [uploadingDoc, setUploadingDoc] = useState(false);

  // Comunicação & Notificações state
  const [comSubTab, setComSubTab] = useState<'comunicados' | 'propinas_atraso' | 'reunioes' | 'mensagens'>('comunicados');
  const [comForm, setComForm] = useState({
    categoria: 'comunicados',
    titulo: '',
    destinatario: 'Todos os Encarregados',
    canal: 'Sistema / Portal',
    data_evento: new Date().toISOString().split('T')[0],
    mensagem: ''
  });

  const resolvedCompanyName = companyData?.nome_empresa || companyData?.name || 'Instituição Escolar';
  const resolvedCompanyNif = companyData?.nif || '---';
  const resolvedLogo = companyData?.logo_url || companyData?.logotipo || companyData?.logo || '';

  const loadExtendedData = useCallback(async () => {
    if (!eid) {
      setExtRows([]);
      return;
    }
    setLoadingExt(true);
    try {
      const [{ data: docsData, error: dErr }, { data: prodsData }] = await Promise.all([
        supabase
          .from('documentos_empresa')
          .select('*')
          .eq('empresa_id', eid)
          .like('tipo', 'escola_%')
          .order('created_at', { ascending: false }),
        supabase
          .from('produtos')
          .select('*')
          .eq('empresa_id', eid)
          .order('nome', { ascending: true })
      ]);
      if (!dErr && Array.isArray(docsData)) {
        setExtRows(docsData.map(parseExtDoc));
      } else {
        const apiDocs = await fetchJson(`/api/school/ext?empresa_id=${encodeURIComponent(eid)}`).catch(() => []);
        if (Array.isArray(apiDocs)) setExtRows(apiDocs.map(parseExtDoc));
      }
      if (Array.isArray(prodsData)) {
        setStockProducts(prodsData);
      } else {
        const allRes = await fetchJson(`/api/school/all?empresa_id=${encodeURIComponent(eid)}`).catch(() => null);
        if (Array.isArray(allRes?.produtos)) setStockProducts(allRes.produtos);
      }
    } catch (err) {
      console.error('[SchoolExtendedModules] Erro ao carregar dados:', err);
      const apiDocs = await fetchJson(`/api/school/ext?empresa_id=${encodeURIComponent(eid)}`).catch(() => []);
      if (Array.isArray(apiDocs)) setExtRows(apiDocs.map(parseExtDoc));
    } finally {
      setLoadingExt(false);
    }
  }, [eid]);

  useEffect(() => {
    loadExtendedData();
  }, [loadExtendedData]);

  const saveExtRecord = async (
    tipo: string,
    payload: Record<string, any>,
    titulo: string,
    nome: string,
    extraColumns: Record<string, any> = {}
  ) => {
    if (!eid) {
      toast.error('Empresa não identificada.');
      return null;
    }
    setSavingExt(true);
    try {
      const uid = activeUser?.id || activeUser?.user_id || '';
      const isUuid = typeof uid === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid.trim());
      const rowToInsert: Record<string, any> = {
        id: crypto.randomUUID(),
        empresa_id: eid,
        tipo,
        titulo_documento: titulo || nome,
        nome: nome || titulo,
        descricao: JSON.stringify(payload),
        data_emissao: String(payload.data || new Date().toISOString().split('T')[0]).slice(0, 10),
        ...(isUuid ? { criado_por: uid.trim() } : {}),
        ativo: true,
        ...extraColumns
      };
      const { data, error } = await supabase
        .from('documentos_empresa')
        .insert([rowToInsert])
        .select()
        .single();
      let savedRow = data;
      if (error || !savedRow) {
        savedRow = await fetchJson('/api/school/ext', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(rowToInsert)
        });
      }
      const hydrated = parseExtDoc(savedRow);
      setExtRows(prev => [hydrated, ...prev]);
      toast.success('Guardado no banco de dados Supabase!');
      return hydrated;
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao gravar no Supabase.');
      return null;
    } finally {
      setSavingExt(false);
    }
  };

  const updateExtRecord = async (id: string, payload: Record<string, any>, titulo: string, nome: string) => {
    if (!eid) return false;
    setSavingExt(true);
    try {
      const updatePayload = {
        titulo_documento: titulo || nome,
        nome: nome || titulo,
        descricao: JSON.stringify(payload),
        updated_at: new Date().toISOString()
      };
      const { data, error } = await supabase
        .from('documentos_empresa')
        .update(updatePayload)
        .eq('id', id)
        .eq('empresa_id', eid)
        .select()
        .single();
      let savedRow = data;
      if (error || !savedRow) {
        savedRow = await fetchJson(`/api/school/ext/${id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updatePayload)
        });
      }
      const hydrated = parseExtDoc(savedRow);
      setExtRows(prev => prev.map(x => x.id === id ? hydrated : x));
      toast.success('Registo atualizado no Supabase!');
      return true;
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao atualizar registo.');
      return false;
    } finally {
      setSavingExt(false);
    }
  };

  const deleteExtRecord = async (id: string, label: string) => {
    if (!eid) return;
    if (!window.confirm(`Remover "${label}" do banco de dados?`)) return;
    try {
      const { error } = await supabase
        .from('documentos_empresa')
        .delete()
        .eq('id', id)
        .eq('empresa_id', eid);
      if (error) {
        await fetchJson(`/api/school/ext/${id}`, { method: 'DELETE' });
      }
      setExtRows(prev => prev.filter(x => x.id !== id));
      toast.success('Registo removido.');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao remover.');
    }
  };

  const byType = (tipo: string) => extRows.filter(r => r._tipo === tipo);

  const renderSectionBanner = (title: string, subtitle: string, icon: React.ReactNode, actions?: React.ReactNode) => (
    <div className="bg-white border border-zinc-200 px-4 py-3 flex flex-wrap justify-between items-center gap-3">
      <div className="flex items-center gap-3">
        {resolvedLogo ? (
          <img src={resolvedLogo} alt="Logo" className="h-9 w-auto object-contain border border-zinc-200 p-0.5 bg-white" />
        ) : (
          <div className="w-9 h-9 bg-[#003366] text-white flex items-center justify-center shrink-0">{icon}</div>
        )}
        <div>
          <h3 className="text-sm font-bold text-[#003366] uppercase tracking-wider">{title}</h3>
          <p className="text-[11px] text-zinc-500">{resolvedCompanyName} • NIF: {resolvedCompanyNif} • {subtitle}</p>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 no-print">
        <button onClick={loadExtendedData} className="p-1.5 border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-600" title="Atualizar do Supabase">
          <RefreshCw size={13} className={loadingExt ? 'animate-spin' : ''} />
        </button>
        <button onClick={() => window.print()} className="px-3 py-1.5 bg-[#003366] text-white text-[10px] font-bold uppercase flex items-center gap-1">
          <Printer size={12} /> Imprimir
        </button>
        {actions}
      </div>
    </div>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // 1. CANDIDATURAS & ADMISSÕES
  // ═══════════════════════════════════════════════════════════════════════════
  if (activeTab === 'candidaturas') {
    const candidaturas = byType('escola_candidatura');
    const filteredCands = candidaturas.filter(c => {
      const matchFase = candFilter === 'Todos' || c.fase === candFilter;
      const q = searchQ.toLowerCase().trim();
      const matchQ = !q || (c.nome || '').toLowerCase().includes(q) || (c.bi || '').toLowerCase().includes(q) || (c.encarregado || '').toLowerCase().includes(q);
      return matchFase && matchQ;
    });

    const handleCreateCandidatura = async (e: React.FormEvent) => {
      e.preventDefault();
      const notaNum = Number(candForm.nota_teste || 0);
      const faseAuto = candForm.nota_teste !== '' ? (notaNum >= 10 ? 'Aprovado' : 'Em Seleção') : candForm.fase;
      const saved = await saveExtRecord('escola_candidatura', { ...candForm, fase: faseAuto }, candForm.classe_pretendida, candForm.nome);
      if (saved) {
        setShowCandForm(false);
        setCandForm({ nome: '', data_nascimento: '', bi: '', classe_pretendida: '10ª Classe', curso: 'Ensino Geral', encarregado: '', telefone: '', nota_teste: '', fase: 'Candidatura', observacoes: '' });
      }
    };

    const handleConvertToStudent = async (cand: any) => {
      if (cand.fase === 'Matriculado') return;
      if (!window.confirm(`Converter o candidato aprovado "${cand.nome}" em Aluno Matriculado na turma/classe ${cand.classe_pretendida}?`)) return;
      try {
        const matCode = `MAT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;
        const alunoPayload = {
          id: crypto.randomUUID(),
          empresa_id: eid,
          matricula: matCode,
          numero: matCode,
          nome: cand.nome,
          bi_numero: cand.bi || null,
          data_nascimento: cand.data_nascimento || null,
          classe: cand.classe_pretendida || '10ª Classe',
          curso: cand.curso || 'Ensino Geral',
          encarregado: cand.encarregado || null,
          encarregado_tel: cand.telefone || null,
          telefone: cand.telefone || null,
          status: 'ativo',
          estado: 'ativo',
          data_matricula: new Date().toISOString().split('T')[0],
          valor_propina: 0
        };
        const { data: sbCreated, error } = await supabase.from('escola_alunos').insert(alunoPayload).select().single();
        let createdAluno = sbCreated;
        if (error || !createdAluno) {
          createdAluno = await fetchJson('/api/school/students', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(alunoPayload)
          });
        }
        setAlunos(prev => [createdAluno, ...prev]);
        await updateExtRecord(cand.id, { ...cand, fase: 'Matriculado', aluno_id: createdAluno.id, matricula_gerada: matCode }, cand.classe_pretendida, cand.nome);
        toast.success(`Candidato matriculado com sucesso (${matCode})!`);
      } catch (err: any) {
        toast.error(err?.message || 'Erro ao matricular candidato.');
      }
    };

    return (
      <div className="space-y-4">
        {renderSectionBanner(
          'Candidaturas & Admissões',
          'Candidaturas, seleção, testes de admissão, lista de aprovados e matrícula automática',
          <UserPlus size={18} />,
          <button onClick={() => setShowCandForm(true)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold uppercase flex items-center gap-1">
            <Plus size={12} /> Nova Candidatura
          </button>
        )}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-white border border-zinc-200 p-3"><div className="text-[10px] font-bold uppercase text-zinc-500">Total Candidatos</div><div className="text-xl font-bold text-[#003366]">{candidaturas.length}</div></div>
          <div className="bg-white border border-zinc-200 p-3"><div className="text-[10px] font-bold uppercase text-zinc-500">Em Seleção / Teste</div><div className="text-xl font-bold text-amber-700">{candidaturas.filter(c => c.fase === 'Candidatura' || c.fase === 'Em Seleção').length}</div></div>
          <div className="bg-white border border-zinc-200 p-3"><div className="text-[10px] font-bold uppercase text-zinc-500">Aprovados</div><div className="text-xl font-bold text-emerald-700">{candidaturas.filter(c => c.fase === 'Aprovado').length}</div></div>
          <div className="bg-white border border-zinc-200 p-3"><div className="text-[10px] font-bold uppercase text-zinc-500">Convertidos em Alunos</div><div className="text-xl font-bold text-[#003366]">{candidaturas.filter(c => c.fase === 'Matriculado').length}</div></div>
        </div>

        <div className="bg-white border border-zinc-200 p-3 flex flex-wrap justify-between items-center gap-3 no-print">
          <div className="flex flex-wrap gap-1.5">
            {['Todos', 'Candidatura', 'Em Seleção', 'Aprovado', 'Matriculado'].map(f => (
              <button key={f} onClick={() => setCandFilter(f)} className={`px-3 py-1 text-[10px] font-bold uppercase ${candFilter === f ? 'bg-[#003366] text-white' : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'}`}>{f}</button>
            ))}
          </div>
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Pesquisar candidato..." className="pl-7 pr-3 py-1.5 border border-zinc-300 text-xs w-56 focus:outline-none focus:border-[#003366]" />
          </div>
        </div>

        <div className="bg-white border border-zinc-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#003366] text-white text-[10px] uppercase font-bold">
                <th className="px-3 py-2.5">Candidato</th>
                <th className="px-3 py-2.5">BI / Documento</th>
                <th className="px-3 py-2.5">Classe / Curso</th>
                <th className="px-3 py-2.5">Encarregado / Tel</th>
                <th className="px-3 py-2.5 text-center">Nota Teste</th>
                <th className="px-3 py-2.5 text-center">Fase</th>
                <th className="px-3 py-2.5 text-center no-print">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {filteredCands.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-zinc-400">Nenhuma candidatura registada nesta fase.</td></tr>
              ) : filteredCands.map((c, i) => (
                <tr key={c.id} className={i % 2 === 1 ? 'bg-zinc-50' : 'bg-white'}>
                  <td className="px-3 py-2.5 font-bold text-[#003366]">{c.nome}</td>
                  <td className="px-3 py-2.5 font-mono text-zinc-600">{c.bi || '---'}</td>
                  <td className="px-3 py-2.5">{c.classe_pretendida} • {c.curso}</td>
                  <td className="px-3 py-2.5">{c.encarregado || '---'} <span className="text-zinc-500">({c.telefone || '---'})</span></td>
                  <td className="px-3 py-2.5 text-center font-mono font-bold">
                    <input
                      type="number"
                      min="0"
                      max="20"
                      step="0.5"
                      defaultValue={c.nota_teste || ''}
                      onBlur={(e) => {
                        const v = e.target.value;
                        if (v !== String(c.nota_teste || '') && c.fase !== 'Matriculado') {
                          const newFase = Number(v) >= 10 ? 'Aprovado' : 'Em Seleção';
                          updateExtRecord(c.id, { ...c, nota_teste: v, fase: newFase }, c.classe_pretendida, c.nome);
                        }
                      }}
                      disabled={c.fase === 'Matriculado'}
                      placeholder="--"
                      className="w-14 border border-zinc-300 px-1.5 py-0.5 text-center text-xs bg-white"
                    />
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <span className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                      c.fase === 'Matriculado' ? 'bg-blue-100 text-[#003366]' :
                      c.fase === 'Aprovado' ? 'bg-emerald-100 text-emerald-800' :
                      'bg-amber-100 text-amber-800'
                    }`}>{c.fase}</span>
                  </td>
                  <td className="px-3 py-2.5 text-center no-print">
                    <div className="flex items-center justify-center gap-1.5">
                      {c.fase !== 'Matriculado' && (
                        <>
                          {c.fase !== 'Aprovado' && (
                            <button
                              onClick={() => updateExtRecord(c.id, { ...c, fase: 'Aprovado' }, c.classe_pretendida, c.nome)}
                              className="px-2 py-1 bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-600 hover:text-white text-[10px] font-bold uppercase"
                            >
                              Aprovar
                            </button>
                          )}
                          <button
                            onClick={() => handleConvertToStudent(c)}
                            className="px-2 py-1 bg-[#003366] hover:bg-[#002244] text-white text-[10px] font-bold uppercase flex items-center gap-1"
                          >
                            <CheckCircle2 size={11} /> Matricular
                          </button>
                        </>
                      )}
                      {c.fase === 'Matriculado' && <span className="text-[10px] font-mono text-emerald-700 font-bold">{c.matricula_gerada || 'Matriculado'}</span>}
                      <button onClick={() => deleteExtRecord(c.id, c.nome)} className="p-1 text-red-600 hover:bg-red-50"><Trash2 size={13} /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {showCandForm && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
            <form onSubmit={handleCreateCandidatura} className="bg-white border border-zinc-300 w-full max-w-lg shadow-2xl overflow-hidden">
              <div className="bg-[#003366] text-white px-4 py-3 flex justify-between items-center">
                <span className="text-xs font-bold uppercase">Registar Nova Candidatura</span>
                <button type="button" onClick={() => setShowCandForm(false)}><X size={16} /></button>
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Nome do Candidato *</label>
                  <input required value={candForm.nome} onChange={e => setCandForm(f => ({ ...f, nome: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">BI / Documento</label>
                  <input value={candForm.bi} onChange={e => setCandForm(f => ({ ...f, bi: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Data Nascimento</label>
                  <input type="date" value={candForm.data_nascimento} onChange={e => setCandForm(f => ({ ...f, data_nascimento: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Classe Pretendida</label>
                  <input value={candForm.classe_pretendida} onChange={e => setCandForm(f => ({ ...f, classe_pretendida: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Curso / Área</label>
                  <input value={candForm.curso} onChange={e => setCandForm(f => ({ ...f, curso: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Encarregado</label>
                  <input value={candForm.encarregado} onChange={e => setCandForm(f => ({ ...f, encarregado: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Telefone Contacto</label>
                  <input value={candForm.telefone} onChange={e => setCandForm(f => ({ ...f, telefone: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Nota Teste Admissão (0-20)</label>
                  <input type="number" min="0" max="20" step="0.5" value={candForm.nota_teste} onChange={e => setCandForm(f => ({ ...f, nota_teste: e.target.value }))} placeholder="Opcional" className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Fase</label>
                  <select value={candForm.fase} onChange={e => setCandForm(f => ({ ...f, fase: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                    <option value="Candidatura">Candidatura</option>
                    <option value="Em Seleção">Em Seleção</option>
                    <option value="Aprovado">Aprovado</option>
                  </select>
                </div>
              </div>
              <div className="px-4 py-3 bg-zinc-50 border-t border-zinc-200 flex justify-end gap-2">
                <button type="button" onClick={() => setShowCandForm(false)} className="px-3 py-1.5 border border-zinc-300 text-xs">Cancelar</button>
                <button type="submit" disabled={savingExt} className="px-4 py-1.5 bg-[#003366] text-white text-xs font-bold uppercase">Guardar no Supabase</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. GESTÃO PEDAGÓGICA
  // ═══════════════════════════════════════════════════════════════════════════
  if (activeTab === 'pedagogica') {
    const pedags = byType('escola_pedagogia').filter(p => p.categoria === pedagSubTab);
    const subLabels: Record<string, string> = {
      curriculos: 'Planos Curriculares & Programas',
      planos_aula: 'Planos de Aulas & Conteúdos Programáticos',
      calendario: 'Calendário Académico',
      exames: 'Gestão de Exames e Recuperações'
    };

    const handleSavePedag = async (e: React.FormEvent) => {
      e.preventDefault();
      const ok = await saveExtRecord('escola_pedagogia', { ...pedagForm, categoria: pedagSubTab }, pedagForm.disciplina || pedagForm.classe, pedagForm.titulo);
      if (ok) {
        setShowPedagForm(false);
        setPedagForm({ categoria: pedagSubTab, titulo: '', disciplina: '', classe: '10ª Classe', professor: '', data_inicio: new Date().toISOString().split('T')[0], data_fim: '', conteudos: '', estado: 'Ativo' });
      }
    };

    return (
      <div className="space-y-4">
        {renderSectionBanner(
          'Gestão Pedagógica',
          'Planos curriculares, programas de disciplinas, planos de aula, calendário e exames',
          <BookOpen size={18} />,
          <button onClick={() => { setPedagForm(f => ({ ...f, categoria: pedagSubTab })); setShowPedagForm(true); }} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold uppercase flex items-center gap-1">
            <Plus size={12} /> Novo Registo
          </button>
        )}

        <div className="bg-white border border-zinc-200 p-2 flex flex-wrap gap-1.5 no-print">
          {Object.entries(subLabels).map(([k, lbl]) => (
            <button
              key={k}
              onClick={() => setPedagSubTab(k as any)}
              className={`px-3 py-1.5 text-[10px] font-bold uppercase ${pedagSubTab === k ? 'bg-[#003366] text-white' : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'}`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="bg-white border border-zinc-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#003366] text-white text-[10px] uppercase font-bold">
                <th className="px-3 py-2.5">Título / Programa</th>
                <th className="px-3 py-2.5">Disciplina</th>
                <th className="px-3 py-2.5">Classe</th>
                <th className="px-3 py-2.5">Professor Responsável</th>
                <th className="px-3 py-2.5">Período / Data</th>
                <th className="px-3 py-2.5">Conteúdos Programáticos</th>
                <th className="px-3 py-2.5 text-center">Estado</th>
                <th className="px-3 py-2.5 text-center no-print">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {pedags.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-zinc-400">Nenhum registo em {subLabels[pedagSubTab]}.</td></tr>
              ) : pedags.map((p, i) => (
                <tr key={p.id} className={i % 2 === 1 ? 'bg-zinc-50' : 'bg-white'}>
                  <td className="px-3 py-2.5 font-bold text-[#003366]">{p.titulo}</td>
                  <td className="px-3 py-2.5">{p.disciplina || '---'}</td>
                  <td className="px-3 py-2.5">{p.classe || '---'}</td>
                  <td className="px-3 py-2.5">{p.professor || '---'}</td>
                  <td className="px-3 py-2.5 font-mono text-[11px]">{p.data_inicio}{p.data_fim ? ` → ${p.data_fim}` : ''}</td>
                  <td className="px-3 py-2.5 text-zinc-600 max-w-xs truncate" title={p.conteudos}>{p.conteudos || '---'}</td>
                  <td className="px-3 py-2.5 text-center"><span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">{p.estado || 'Ativo'}</span></td>
                  <td className="px-3 py-2.5 text-center no-print">
                    <button onClick={() => deleteExtRecord(p.id, p.titulo)} className="p-1 text-red-600 hover:bg-red-50"><Trash2 size={13} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {showPedagForm && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
            <form onSubmit={handleSavePedag} className="bg-white border border-zinc-300 w-full max-w-lg shadow-2xl overflow-hidden">
              <div className="bg-[#003366] text-white px-4 py-3 flex justify-between items-center">
                <span className="text-xs font-bold uppercase">{subLabels[pedagSubTab]}</span>
                <button type="button" onClick={() => setShowPedagForm(false)}><X size={16} /></button>
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Título *</label>
                  <input required value={pedagForm.titulo} onChange={e => setPedagForm(f => ({ ...f, titulo: e.target.value }))} placeholder="Ex: Plano Anual de Matemática" className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Disciplina</label>
                  <input value={pedagForm.disciplina} onChange={e => setPedagForm(f => ({ ...f, disciplina: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Classe</label>
                  <input value={pedagForm.classe} onChange={e => setPedagForm(f => ({ ...f, classe: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Professor</label>
                  <select value={pedagForm.professor} onChange={e => setPedagForm(f => ({ ...f, professor: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                    <option value="">Selecionar Professor...</option>
                    {professores.map(pr => <option key={pr.id} value={pr.nome}>{pr.nome} ({pr.disciplina})</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Estado</label>
                  <select value={pedagForm.estado} onChange={e => setPedagForm(f => ({ ...f, estado: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                    <option value="Ativo">Ativo</option>
                    <option value="Agendado">Agendado</option>
                    <option value="Concluído">Concluído</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Data Início</label>
                  <input type="date" value={pedagForm.data_inicio} onChange={e => setPedagForm(f => ({ ...f, data_inicio: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Data Fim / Exame</label>
                  <input type="date" value={pedagForm.data_fim} onChange={e => setPedagForm(f => ({ ...f, data_fim: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Conteúdos Programáticos / Detalhes</label>
                  <textarea rows={3} value={pedagForm.conteudos} onChange={e => setPedagForm(f => ({ ...f, conteudos: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
              </div>
              <div className="px-4 py-3 bg-zinc-50 border-t border-zinc-200 flex justify-end gap-2">
                <button type="button" onClick={() => setShowPedagForm(false)} className="px-3 py-1.5 border border-zinc-300 text-xs">Cancelar</button>
                <button type="submit" disabled={savingExt} className="px-4 py-1.5 bg-[#003366] text-white text-xs font-bold uppercase">Guardar no Supabase</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. PORTAL DOS ENCARREGADOS DE EDUCAÇÃO
  // ═══════════════════════════════════════════════════════════════════════════
  if (activeTab === 'portal_encarregados') {
    const filteredPortalAlunos = alunos.filter(a => {
      const q = portalFilterPhone.toLowerCase().trim();
      if (!q) return true;
      return (a.nome || '').toLowerCase().includes(q) || (a.encarregado || '').toLowerCase().includes(q) || (a.encarregado_tel || '').toLowerCase().includes(q) || (a.matricula || '').toLowerCase().includes(q);
    });
    const currentAluno = alunos.find(a => String(a.id) === String(selectedPortalAlunoId)) || filteredPortalAlunos[0] || null;
    const alunoNotas = currentAluno ? notas.filter(n => n.aluno_id === currentAluno.id || (n.aluno_nome || '').toLowerCase() === (currentAluno.nome || '').toLowerCase()) : [];
    const alunoOcorrencias = currentAluno ? disciplina.filter(d => d.aluno_id === currentAluno.id || (d.aluno_nome || '').toLowerCase() === (currentAluno.nome || '').toLowerCase()) : [];
    const alunoPropinas = currentAluno ? propinas.filter(p => p.aluno_id === currentAluno.id || (p.aluno_nome || '').toLowerCase() === (currentAluno.nome || '').toLowerCase()) : [];
    const comunicados = byType('escola_comunicacao');
    const avgNota = alunoNotas.length > 0 ? Math.round((alunoNotas.reduce((s, n) => s + Number(n.mt || 0), 0) / alunoNotas.length) * 10) / 10 : 0;
    const dividaTotal = alunoPropinas.filter(p => p.status !== 'pago').reduce((s, p) => s + Number(p.valor_final || 0), 0);

    const handleDownloadReceipt = (prop: any) => {
      const win = window.open('', '_blank');
      if (!win) return;
      win.document.write(`
        <html><head><title>Recibo Propina - ${currentAluno?.nome}</title>
        <style>@page{size:A4 portrait;margin:18mm;}body{font-family:Arial,sans-serif;font-size:12px;}.box{border:2px solid #003366;padding:20px;}</style>
        </head><body onload="window.print();window.close();">
          <div class="box">
            <div style="border-bottom:2px solid #003366;padding-bottom:10px;margin-bottom:15px;">
              <h2 style="margin:0;color:#003366;">${resolvedCompanyName}</h2>
              <div>NIF: ${resolvedCompanyNif} • Comprovativo / Fatura de Propina Escolar</div>
            </div>
            <p><strong>Aluno:</strong> ${currentAluno?.nome} (${currentAluno?.matricula})</p>
            <p><strong>Encarregado:</strong> ${currentAluno?.encarregado || '---'} (${currentAluno?.encarregado_tel || '---'})</p>
            <p><strong>Referência Mês:</strong> ${prop.mes} / ${prop.ano_lectivo || ''}</p>
            <p><strong>Estado:</strong> ${prop.status === 'pago' ? 'LIQUIDADO / PAGO' : 'PENDENTE / EM DÍVIDA'}</p>
            <p style="font-size:16px;color:#003366;"><strong>Valor: ${fmtAOA(prop.valor_final || 0)}</strong></p>
          </div>
        </body></html>
      `);
      win.document.close();
    };

    return (
      <div className="space-y-4">
        {renderSectionBanner(
          'Portal dos Encarregados de Educação',
          'Consulta de notas, faltas, dívidas/propinas, recibos, comunicados e desempenho escolar',
          <Users size={18} />
        )}

        <div className="bg-white border border-zinc-200 p-3 flex flex-wrap items-center gap-3 no-print">
          <div className="relative flex-1 min-w-[220px]">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input value={portalFilterPhone} onChange={e => setPortalFilterPhone(e.target.value)} placeholder="Pesquisar por Encarregado, Telefone ou Educando..." className="w-full pl-7 pr-3 py-1.5 border border-zinc-300 text-xs focus:outline-none focus:border-[#003366]" />
          </div>
          <select
            value={currentAluno?.id || ''}
            onChange={e => setSelectedPortalAlunoId(e.target.value)}
            className="border border-zinc-300 px-3 py-1.5 text-xs font-bold text-[#003366] min-w-[260px]"
          >
            {filteredPortalAlunos.map(a => (
              <option key={a.id} value={a.id}>{a.nome} — Enc: {a.encarregado || 'N/D'} ({a.classe})</option>
            ))}
          </select>
        </div>

        {currentAluno ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <div className="bg-white border border-zinc-200 p-3">
                <div className="text-[10px] font-bold uppercase text-zinc-500">Educando & Classe</div>
                <div className="text-sm font-bold text-[#003366] truncate">{currentAluno.nome}</div>
                <div className="text-[10px] text-zinc-500">{currentAluno.classe} • Enc: {currentAluno.encarregado || '---'}</div>
              </div>
              <div className="bg-white border border-zinc-200 p-3">
                <div className="text-[10px] font-bold uppercase text-zinc-500">Média Geral Desempenho</div>
                <div className="text-xl font-bold text-[#003366]">{avgNota} / 20</div>
                <div className="text-[10px] text-emerald-700 font-semibold">{avgNota >= 10 ? 'Bom Desempenho' : 'Necessita Acompanhamento'}</div>
              </div>
              <div className="bg-white border border-zinc-200 p-3">
                <div className="text-[10px] font-bold uppercase text-zinc-500">Faltas / Ocorrências</div>
                <div className="text-xl font-bold text-amber-700">{alunoOcorrencias.length}</div>
              </div>
              <div className="bg-white border border-zinc-200 p-3">
                <div className="text-[10px] font-bold uppercase text-zinc-500">Dívidas de Propinas</div>
                <div className={`text-lg font-bold ${dividaTotal > 0 ? 'text-red-600' : 'text-emerald-700'}`}>{fmtAOA(dividaTotal)}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Notas */}
              <div className="bg-white border border-zinc-200 overflow-hidden">
                <div className="px-3 py-2 bg-[#003366] text-white text-[10px] font-bold uppercase">Notas & Avaliações ({alunoNotas.length})</div>
                <table className="w-full text-left text-xs">
                  <thead><tr className="bg-zinc-50 border-b text-[10px] text-zinc-500 uppercase"><th className="p-2">Disciplina</th><th className="p-2">Trimestre</th><th className="p-2 text-center">Média</th><th className="p-2 text-center">Situação</th></tr></thead>
                  <tbody className="divide-y divide-zinc-200">
                    {alunoNotas.length === 0 ? <tr><td colSpan={4} className="p-4 text-center text-zinc-400">Sem notas lançadas.</td></tr> : alunoNotas.map((n, i) => (
                      <tr key={n.id || i}><td className="p-2 font-semibold">{n.disciplina}</td><td className="p-2">{n.trimestre}</td><td className="p-2 text-center font-bold text-[#003366]">{n.mt}</td><td className="p-2 text-center"><span className={`px-2 py-0.5 text-[10px] font-bold uppercase ${Number(n.mt) >= 10 ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>{n.status}</span></td></tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Propinas & Faturas */}
              <div className="bg-white border border-zinc-200 overflow-hidden">
                <div className="px-3 py-2 bg-[#003366] text-white text-[10px] font-bold uppercase">Propinas, Dívidas & Recibos ({alunoPropinas.length})</div>
                <table className="w-full text-left text-xs">
                  <thead><tr className="bg-zinc-50 border-b text-[10px] text-zinc-500 uppercase"><th className="p-2">Mês</th><th className="p-2 text-right">Valor</th><th className="p-2 text-center">Estado</th><th className="p-2 text-center no-print">Recibo/Fatura</th></tr></thead>
                  <tbody className="divide-y divide-zinc-200">
                    {alunoPropinas.length === 0 ? <tr><td colSpan={4} className="p-4 text-center text-zinc-400">Sem registos financeiros.</td></tr> : alunoPropinas.map((p, i) => (
                      <tr key={p.id || i}>
                        <td className="p-2 font-semibold">{p.mes}</td>
                        <td className="p-2 text-right font-mono">{fmtAOA(p.valor_final)}</td>
                        <td className="p-2 text-center"><span className={`px-2 py-0.5 text-[10px] font-bold uppercase ${p.status === 'pago' ? 'bg-emerald-100 text-emerald-700' : 'bg-red-100 text-red-700'}`}>{p.status === 'pago' ? 'Pago' : 'Em Dívida'}</span></td>
                        <td className="p-2 text-center no-print"><button onClick={() => handleDownloadReceipt(p)} className="text-[#003366] hover:underline font-bold text-[10px] inline-flex items-center gap-1"><Download size={11} /> Descarregar</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Faltas e Ocorrências */}
              <div className="bg-white border border-zinc-200 overflow-hidden">
                <div className="px-3 py-2 bg-[#003366] text-white text-[10px] font-bold uppercase">Faltas & Ocorrências ({alunoOcorrencias.length})</div>
                <div className="divide-y divide-zinc-200 text-xs max-h-56 overflow-y-auto">
                  {alunoOcorrencias.length === 0 ? <div className="p-4 text-center text-zinc-400">Sem ocorrências disciplinares ou faltas.</div> : alunoOcorrencias.map((oc, i) => (
                    <div key={oc.id || i} className="p-2.5 flex justify-between items-start gap-2">
                      <div><span className="font-bold text-[#003366]">{oc.tipo_registo}:</span> {oc.descricao}</div>
                      <span className="text-[10px] font-mono text-zinc-500 shrink-0">{oc.data_ocorrencia}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Comunicados */}
              <div className="bg-white border border-zinc-200 overflow-hidden">
                <div className="px-3 py-2 bg-[#003366] text-white text-[10px] font-bold uppercase">Comunicados Recebidos ({comunicados.length})</div>
                <div className="divide-y divide-zinc-200 text-xs max-h-56 overflow-y-auto">
                  {comunicados.length === 0 ? <div className="p-4 text-center text-zinc-400">Sem comunicados escolares.</div> : comunicados.slice(0, 6).map((cm, i) => (
                    <div key={cm.id || i} className="p-2.5">
                      <div className="font-bold text-[#003366]">{cm.titulo} <span className="text-[10px] font-normal text-zinc-400">• {cm.data_evento}</span></div>
                      <div className="text-zinc-600 mt-0.5">{cm.mensagem}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-zinc-200 p-8 text-center text-zinc-400 text-xs">Nenhum educando matriculado encontrado.</div>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 4. CANTINA & ALIMENTAÇÃO (INTEGRADA COM STOCK EXISTENTE)
  // ═══════════════════════════════════════════════════════════════════════════
  if (activeTab === 'cantina') {
    const meals = byType('escola_cantina_item');
    const vendas = byType('escola_cantina_venda');
    const totalVendasPagas = vendas.filter(v => v.pago).reduce((s, v) => s + Number(v.total || 0), 0);

    const handleSaveMeal = async (e: React.FormEvent) => {
      e.preventDefault();
      const linkedProd = stockProducts.find(p => String(p.id) === String(mealForm.produto_stock_id));
      const ok = await saveExtRecord('escola_cantina_item', {
        ...mealForm,
        preco: Number(mealForm.preco || 0),
        produto_stock_nome: linkedProd ? (linkedProd.nome || linkedProd.name) : ''
      }, mealForm.categoria, mealForm.nome);
      if (ok) {
        setShowMealForm(false);
        setMealForm({ nome: '', categoria: 'Almoço', preco: '1500', produto_stock_id: '', plano_tipo: 'Diário', descricao: '' });
      }
    };

    const handleRegisterMealSale = async (e: React.FormEvent) => {
      e.preventDefault();
      const meal = meals.find(m => String(m.id) === String(saleForm.meal_id));
      if (!meal) return toast.error('Selecione a refeição.');
      const aluno = alunos.find(a => String(a.id) === String(saleForm.aluno_id));
      const qty = Math.max(1, Number(saleForm.quantidade || 1));
      const total = qty * Number(meal.preco || 0);

      // Stock deduction integration using existing `produtos` + `movimentacoes_stock`
      if (meal.produto_stock_id) {
        const prod = stockProducts.find(p => String(p.id) === String(meal.produto_stock_id));
        if (prod) {
          const prevQty = Number(prod.stock_atual ?? prod.stock ?? prod.stock_quantity ?? 0);
          const nextQty = Math.max(0, prevQty - qty);
          await supabase.from('produtos').update({
            stock_atual: nextQty,
            stock: nextQty,
            stock_quantity: nextQty,
            updated_at: new Date().toISOString()
          }).eq('id', prod.id).eq('empresa_id', eid);

          await supabase.from('movimentacoes_stock').insert({
            empresa_id: eid,
            product_id: prod.id,
            produto_id: prod.id,
            product_name: prod.nome || prod.name,
            type: 'saida',
            tipo: 'saida',
            quantity: qty,
            quantidade: qty,
            unit_price: Number(meal.preco || 0),
            previous_stock: prevQty,
            current_stock: nextQty,
            description: `Consumo Cantina Escolar: ${meal.nome}${aluno ? ` (${aluno.nome})` : ''}`,
            origem: 'Cantina Escolar'
          }).then(() => null, () => null);

          setStockProducts(prev => prev.map(p => String(p.id) === String(prod.id) ? { ...p, stock_atual: nextQty, stock: nextQty, stock_quantity: nextQty } : p));
        }
      }

      const saved = await saveExtRecord('escola_cantina_venda', {
        meal_id: meal.id,
        meal_nome: meal.nome,
        aluno_id: aluno?.id || '',
        aluno_nome: aluno?.nome || 'Consumidor Balcão',
        quantidade: qty,
        preco_unitario: Number(meal.preco || 0),
        total,
        metodo: saleForm.metodo,
        pago: saleForm.pago,
        produto_stock_id: meal.produto_stock_id || ''
      }, meal.nome, aluno?.nome || 'Consumo Cantina');
      if (saved) {
        toast.success(`Consumo/Venda registado (${fmtAOA(total)})!`);
      }
    };

    return (
      <div className="space-y-4">
        {renderSectionBanner(
          'Cantina & Alimentação (Integrada com Stock)',
          'Cadastro de refeições, planos alimentares, consumo/vendas, pagamentos e baixa automática de Stock',
          <Utensils size={18} />,
          <button onClick={() => setShowMealForm(true)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold uppercase flex items-center gap-1">
            <Plus size={12} /> Cadastrar Refeição / Plano
          </button>
        )}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-white border border-zinc-200 p-3"><div className="text-[10px] font-bold uppercase text-zinc-500">Refeições / Planos</div><div className="text-xl font-bold text-[#003366]">{meals.length}</div></div>
          <div className="bg-white border border-zinc-200 p-3"><div className="text-[10px] font-bold uppercase text-zinc-500">Consumos / Vendas</div><div className="text-xl font-bold text-[#003366]">{vendas.length}</div></div>
          <div className="bg-white border border-zinc-200 p-3"><div className="text-[10px] font-bold uppercase text-zinc-500">Receita Pagamentos</div><div className="text-lg font-bold text-emerald-700">{fmtAOA(totalVendasPagas)}</div></div>
          <div className="bg-white border border-zinc-200 p-3"><div className="text-[10px] font-bold uppercase text-zinc-500">Artigos em Stock Ligados</div><div className="text-xl font-bold text-[#003366]">{stockProducts.length}</div></div>
        </div>

        <div className="bg-white border border-zinc-200 p-2 flex flex-wrap gap-1.5 no-print">
          {[
            { id: 'refeicoes', label: 'Refeições & Planos Alimentares' },
            { id: 'vendas', label: 'Controlo de Consumo, Vendas & Pagamentos' },
            { id: 'stock', label: 'Stock Existente Ligado à Cantina' }
          ].map(t => (
            <button key={t.id} onClick={() => setCantinaSubTab(t.id as any)} className={`px-3 py-1.5 text-[10px] font-bold uppercase ${cantinaSubTab === t.id ? 'bg-[#003366] text-white' : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'}`}>{t.label}</button>
          ))}
        </div>

        {cantinaSubTab === 'refeicoes' && (
          <div className="bg-white border border-zinc-200 overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead><tr className="bg-[#003366] text-white text-[10px] uppercase font-bold"><th className="p-2.5">Refeição</th><th className="p-2.5">Categoria</th><th className="p-2.5">Plano</th><th className="p-2.5">Artigo Stock Integrado</th><th className="p-2.5 text-right">Preço</th><th className="p-2.5 text-center no-print">Ações</th></tr></thead>
              <tbody className="divide-y divide-zinc-200">
                {meals.length === 0 ? <tr><td colSpan={6} className="p-6 text-center text-zinc-400">Nenhuma refeição cadastrada.</td></tr> : meals.map((m, i) => (
                  <tr key={m.id} className={i % 2 === 1 ? 'bg-zinc-50' : 'bg-white'}>
                    <td className="p-2.5 font-bold text-[#003366]">{m.nome}</td>
                    <td className="p-2.5">{m.categoria}</td>
                    <td className="p-2.5">{m.plano_tipo || 'Diário'}</td>
                    <td className="p-2.5 text-zinc-600">{m.produto_stock_nome || 'Sem vínculo stock'}</td>
                    <td className="p-2.5 text-right font-mono font-bold text-emerald-700">{fmtAOA(m.preco)}</td>
                    <td className="p-2.5 text-center no-print"><button onClick={() => deleteExtRecord(m.id, m.nome)} className="text-red-600 hover:underline"><Trash2 size={13} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {cantinaSubTab === 'vendas' && (
          <div className="space-y-4">
            <form onSubmit={handleRegisterMealSale} className="bg-white border border-zinc-200 p-4 grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end text-xs no-print">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Refeição / Item *</label>
                <select required value={saleForm.meal_id} onChange={e => setSaleForm(f => ({ ...f, meal_id: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                  <option value="">Selecionar...</option>
                  {meals.map(m => <option key={m.id} value={m.id}>{m.nome} ({fmtAOA(m.preco)})</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Aluno (Opcional)</label>
                <select value={saleForm.aluno_id} onChange={e => setSaleForm(f => ({ ...f, aluno_id: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                  <option value="">Balcão / Geral</option>
                  {alunos.map(a => <option key={a.id} value={a.id}>{a.nome}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Qtd</label>
                <input type="number" min="1" value={saleForm.quantidade} onChange={e => setSaleForm(f => ({ ...f, quantidade: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Pagamento</label>
                <select value={saleForm.pago ? 'pago' : 'pendente'} onChange={e => setSaleForm(f => ({ ...f, pago: e.target.value === 'pago' }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                  <option value="pago">Pago ({saleForm.metodo})</option>
                  <option value="pendente">Conta / Pendente</option>
                </select>
              </div>
              <button type="submit" disabled={savingExt} className="bg-[#003366] text-white px-3 py-1.5 font-bold uppercase text-[10px] h-[34px]">Registar Venda</button>
            </form>

            <div className="bg-white border border-zinc-200 overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead><tr className="bg-[#003366] text-white text-[10px] uppercase font-bold"><th className="p-2.5">Data</th><th className="p-2.5">Aluno / Cliente</th><th className="p-2.5">Refeição</th><th className="p-2.5 text-center">Qtd</th><th className="p-2.5 text-right">Total</th><th className="p-2.5 text-center">Pagamento</th><th className="p-2.5 text-center no-print">Ação</th></tr></thead>
                <tbody className="divide-y divide-zinc-200">
                  {vendas.length === 0 ? <tr><td colSpan={7} className="p-6 text-center text-zinc-400">Sem vendas/consumos registados.</td></tr> : vendas.map((v, i) => (
                    <tr key={v.id} className={i % 2 === 1 ? 'bg-zinc-50' : 'bg-white'}>
                      <td className="p-2.5 font-mono text-[11px]">{String(v.created_at || '').split('T')[0]}</td>
                      <td className="p-2.5 font-bold text-[#003366]">{v.aluno_nome}</td>
                      <td className="p-2.5">{v.meal_nome}</td>
                      <td className="p-2.5 text-center font-mono">{v.quantidade}</td>
                      <td className="p-2.5 text-right font-mono font-bold">{fmtAOA(v.total)}</td>
                      <td className="p-2.5 text-center"><span className={`px-2 py-0.5 text-[10px] font-bold uppercase ${v.pago ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{v.pago ? 'Pago' : 'Pendente'}</span></td>
                      <td className="p-2.5 text-center no-print">
                        {!v.pago && (
                          <button onClick={() => updateExtRecord(v.id, { ...v, pago: true }, v.meal_nome, v.aluno_nome)} className="text-[10px] font-bold text-emerald-700 hover:underline mr-2">Marcar Pago</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {cantinaSubTab === 'stock' && (
          <div className="bg-white border border-zinc-200 overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead><tr className="bg-[#003366] text-white text-[10px] uppercase font-bold"><th className="p-2.5">Código</th><th className="p-2.5">Artigo (Tabela Produtos / Stock)</th><th className="p-2.5">Categoria</th><th className="p-2.5 text-right">Qtd Disponível</th><th className="p-2.5 text-right">Preço Sistema</th></tr></thead>
              <tbody className="divide-y divide-zinc-200">
                {stockProducts.length === 0 ? <tr><td colSpan={5} className="p-6 text-center text-zinc-400">Nenhum produto cadastrado no módulo de Stock do sistema.</td></tr> : stockProducts.map((p, i) => (
                  <tr key={p.id} className={i % 2 === 1 ? 'bg-zinc-50' : 'bg-white'}>
                    <td className="p-2.5 font-mono text-zinc-500">{p.codigo || p.code || '---'}</td>
                    <td className="p-2.5 font-bold text-[#003366]">{p.nome || p.name}</td>
                    <td className="p-2.5">{p.categoria || p.category || 'Geral'}</td>
                    <td className="p-2.5 text-right font-mono font-bold">{Number(p.stock_atual ?? p.stock ?? p.stock_quantity ?? 0)}</td>
                    <td className="p-2.5 text-right font-mono">{fmtAOA(p.preco_venda ?? p.preco ?? p.price ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {showMealForm && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
            <form onSubmit={handleSaveMeal} className="bg-white border border-zinc-300 w-full max-w-md shadow-2xl overflow-hidden">
              <div className="bg-[#003366] text-white px-4 py-3 flex justify-between items-center">
                <span className="text-xs font-bold uppercase">Cadastrar Refeição / Plano Alimentar</span>
                <button type="button" onClick={() => setShowMealForm(false)}><X size={16} /></button>
              </div>
              <div className="p-4 space-y-3 text-xs">
                <div><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Nome da Refeição *</label><input required value={mealForm.nome} onChange={e => setMealForm(f => ({ ...f, nome: e.target.value }))} placeholder="Ex: Lanche Escolar / Almoço Completo" className="w-full border border-zinc-300 px-2.5 py-1.5" /></div>
                <div className="grid grid-cols-2 gap-2">
                  <div><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Categoria</label><select value={mealForm.categoria} onChange={e => setMealForm(f => ({ ...f, categoria: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5"><option>Pequeno-Almoço</option><option>Almoço</option><option>Lanche</option><option>Bebida</option></select></div>
                  <div><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Plano</label><select value={mealForm.plano_tipo} onChange={e => setMealForm(f => ({ ...f, plano_tipo: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5"><option>Diário</option><option>Semanal</option><option>Mensal</option></select></div>
                </div>
                <div><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Preço (AOA) *</label><input type="number" required value={mealForm.preco} onChange={e => setMealForm(f => ({ ...f, preco: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" /></div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Vincular Produto do Stock do Sistema (Opcional)</label>
                  <select value={mealForm.produto_stock_id} onChange={e => setMealForm(f => ({ ...f, produto_stock_id: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                    <option value="">Sem vínculo direto com Stock</option>
                    {stockProducts.map(p => <option key={p.id} value={p.id}>{p.nome || p.name} (Stock: {Number(p.stock_atual ?? p.stock ?? p.stock_quantity ?? 0)})</option>)}
                  </select>
                </div>
              </div>
              <div className="px-4 py-3 bg-zinc-50 border-t border-zinc-200 flex justify-end gap-2">
                <button type="button" onClick={() => setShowMealForm(false)} className="px-3 py-1.5 border border-zinc-300 text-xs">Cancelar</button>
                <button type="submit" disabled={savingExt} className="px-4 py-1.5 bg-[#003366] text-white text-xs font-bold uppercase">Guardar no Supabase</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 5. ENSINO DIGITAL (E-LEARNING)
  // ═══════════════════════════════════════════════════════════════════════════
  if (activeTab === 'elearning') {
    const items = byType('escola_elearning').filter(x => x.categoria === elearningSubTab);
    const tabsEl: Record<string, string> = {
      salas: 'Salas Virtuais & Aulas Digitais',
      materiais: 'Materiais de Estudo',
      atividades: 'Trabalhos & Atividades',
      testes: 'Testes Online & Aprendizagem'
    };

    const handleSaveElearn = async (e: React.FormEvent) => {
      e.preventDefault();
      const ok = await saveExtRecord('escola_elearning', { ...elearnForm, categoria: elearningSubTab }, elearnForm.disciplina || elearnForm.turma, elearnForm.titulo);
      if (ok) {
        setShowElearningForm(false);
        setElearnForm({ categoria: elearningSubTab, titulo: '', turma: '', disciplina: '', professor: '', link_ou_conteudo: '', data_entrega: '', pontuacao_max: '20' });
      }
    };

    return (
      <div className="space-y-4">
        {renderSectionBanner(
          'Ensino Digital (E-learning)',
          'Salas virtuais, materiais de estudo, trabalhos, testes online e acompanhamento',
          <Monitor size={18} />,
          <button onClick={() => { setElearnForm(f => ({ ...f, categoria: elearningSubTab })); setShowElearningForm(true); }} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold uppercase flex items-center gap-1">
            <Plus size={12} /> Novo Conteúdo Digital
          </button>
        )}

        <div className="bg-white border border-zinc-200 p-2 flex flex-wrap gap-1.5 no-print">
          {Object.entries(tabsEl).map(([k, lbl]) => (
            <button key={k} onClick={() => setElearningSubTab(k as any)} className={`px-3 py-1.5 text-[10px] font-bold uppercase ${elearningSubTab === k ? 'bg-[#003366] text-white' : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'}`}>{lbl}</button>
          ))}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.length === 0 ? (
            <div className="md:col-span-3 bg-white border border-zinc-200 p-8 text-center text-zinc-400 text-xs">Nenhum conteúdo publicado em {tabsEl[elearningSubTab]}.</div>
          ) : items.map(it => (
            <div key={it.id} className="bg-white border border-zinc-200 p-4 space-y-2">
              <div className="flex justify-between items-start gap-2">
                <h4 className="font-bold text-[#003366] text-xs uppercase">{it.titulo}</h4>
                <button onClick={() => deleteExtRecord(it.id, it.titulo)} className="text-red-500 hover:text-red-700 no-print"><Trash2 size={13} /></button>
              </div>
              <div className="text-[11px] text-zinc-500">{it.disciplina || 'Geral'} • Turma: {it.turma || 'Todas'}</div>
              <div className="text-xs text-zinc-700 bg-zinc-50 p-2 border border-zinc-100 break-words">{it.link_ou_conteudo || 'Sem descrição adicional'}</div>
              <div className="flex justify-between items-center text-[10px] text-zinc-500 pt-1">
                <span>Prof: {it.professor || '---'}</span>
                {it.data_entrega && <span className="font-mono">Prazo: {it.data_entrega}</span>}
              </div>
            </div>
          ))}
        </div>

        {showElearningForm && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 no-print">
            <form onSubmit={handleSaveElearn} className="bg-white border border-zinc-300 w-full max-w-lg shadow-2xl overflow-hidden">
              <div className="bg-[#003366] text-white px-4 py-3 flex justify-between items-center">
                <span className="text-xs font-bold uppercase">{tabsEl[elearningSubTab]}</span>
                <button type="button" onClick={() => setShowElearningForm(false)}><X size={16} /></button>
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="sm:col-span-2"><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Título *</label><input required value={elearnForm.titulo} onChange={e => setElearnForm(f => ({ ...f, titulo: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" /></div>
                <div><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Turma</label><select value={elearnForm.turma} onChange={e => setElearnForm(f => ({ ...f, turma: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5"><option value="">Todas</option>{turmas.map(t => <option key={t.id} value={t.nome}>{t.nome}</option>)}</select></div>
                <div><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Disciplina</label><input value={elearnForm.disciplina} onChange={e => setElearnForm(f => ({ ...f, disciplina: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" /></div>
                <div><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Professor</label><select value={elearnForm.professor} onChange={e => setElearnForm(f => ({ ...f, professor: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5"><option value="">Selecionar...</option>{professores.map(p => <option key={p.id} value={p.nome}>{p.nome}</option>)}</select></div>
                <div><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Data Entrega / Aula</label><input type="date" value={elearnForm.data_entrega} onChange={e => setElearnForm(f => ({ ...f, data_entrega: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" /></div>
                <div className="sm:col-span-2"><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Link Sala Virtual / Conteúdo / Perguntas</label><textarea rows={3} value={elearnForm.link_ou_conteudo} onChange={e => setElearnForm(f => ({ ...f, link_ou_conteudo: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" /></div>
              </div>
              <div className="px-4 py-3 bg-zinc-50 border-t border-zinc-200 flex justify-end gap-2">
                <button type="button" onClick={() => setShowElearningForm(false)} className="px-3 py-1.5 border border-zinc-300 text-xs">Cancelar</button>
                <button type="submit" disabled={savingExt} className="px-4 py-1.5 bg-[#003366] text-white text-xs font-bold uppercase">Guardar no Supabase</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 6. GESTÃO DOCUMENTAL (ARQUIVO DIGITAL DE ALUNOS & ALERTAS DE DOCUMENTOS)
  // ═══════════════════════════════════════════════════════════════════════════
  if (activeTab === 'gestao_documental') {
    const alunoDocs = byType('escola_documento_aluno');
    const missingAlerts = alunos.map(a => {
      const docsOfA = alunoDocs.filter(d => String(d.aluno_id) === String(a.id));
      const missing: string[] = [];
      if (!a.bi_numero && !docsOfA.some(d => d.tipo_doc.includes('BI'))) missing.push('BI / Cédula');
      if (!docsOfA.some(d => d.tipo_doc === 'Fotografia')) missing.push('Fotografia');
      if (!docsOfA.some(d => d.tipo_doc === 'Certificado / Declaração')) missing.push('Certificado Anterior');
      return { aluno: a, missing };
    }).filter(x => x.missing.length > 0);

    const handleUploadStudentDoc = async (e: React.FormEvent) => {
      e.preventDefault();
      if (!docForm.aluno_id) return toast.error('Selecione o aluno.');
      const aluno = alunos.find(a => String(a.id) === String(docForm.aluno_id));
      setUploadingDoc(true);
      let fileUrl = '';
      try {
        if (docForm.file) {
          const path = `${eid}/escola-doc-${docForm.aluno_id}-${Date.now()}-${docForm.file.name.replace(/\s+/g, '_')}`;
          const { error: upErr } = await supabase.storage.from('media').upload(path, docForm.file, { upsert: true });
          if (!upErr) {
            const { data: uData } = supabase.storage.from('media').getPublicUrl(path);
            fileUrl = uData?.publicUrl || '';
          }
          if (!fileUrl) {
            if (docForm.file.type.startsWith('image/')) {
              fileUrl = await compressImageToDataUrl(docForm.file, 420);
            } else if (docForm.file.size <= 1200000) {
              fileUrl = await compressImageToDataUrl(docForm.file, 800);
            }
          }
        }
      } catch {}
      await saveExtRecord('escola_documento_aluno', {
        aluno_id: docForm.aluno_id,
        aluno_nome: aluno?.nome || '',
        tipo_doc: docForm.tipo_doc,
        numero_ref: docForm.numero_ref,
        observacao: docForm.observacao,
        url: fileUrl
      }, docForm.tipo_doc, aluno?.nome || 'Aluno', { arquivo_url: fileUrl, url: fileUrl });
      setUploadingDoc(false);
      setDocForm({ aluno_id: '', tipo_doc: 'BI / Cédula', numero_ref: '', observacao: '', file: null });
    };

    return (
      <div className="space-y-4">
        {renderSectionBanner(
          'Gestão Documental Escolar',
          'Arquivo digital de alunos, BIs, fotografias, processos individuais, histórico e alertas',
          <FolderOpen size={18} />
        )}

        {/* Alertas de Documentos em Falta */}
        {missingAlerts.length > 0 && (
          <div className="bg-amber-50 border border-amber-300 p-3 text-xs">
            <div className="font-bold text-amber-900 uppercase flex items-center gap-1.5 mb-1.5">
              <AlertTriangle size={14} /> Alertas de Documentos em Falta ({missingAlerts.length} aluno(s))
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {missingAlerts.slice(0, 6).map(({ aluno, missing }) => (
                <div key={aluno.id} className="bg-white border border-amber-200 px-2.5 py-1.5 flex justify-between items-center">
                  <span className="font-bold text-[#003366] truncate">{aluno.nome}</span>
                  <span className="text-[10px] text-red-700 font-semibold ml-2 shrink-0">Falta: {missing.join(', ')}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <form onSubmit={handleUploadStudentDoc} className="bg-white border border-zinc-200 p-4 grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end text-xs no-print">
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Aluno *</label>
            <select required value={docForm.aluno_id} onChange={e => setDocForm(f => ({ ...f, aluno_id: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
              <option value="">Selecionar Aluno...</option>
              {alunos.map(a => <option key={a.id} value={a.id}>{a.nome} ({a.matricula})</option>)}
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Tipo Documento</label>
            <select value={docForm.tipo_doc} onChange={e => setDocForm(f => ({ ...f, tipo_doc: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
              <option>BI / Cédula</option>
              <option>Fotografia</option>
              <option>Certificado / Declaração</option>
              <option>Histórico Académico</option>
              <option>Processo Individual</option>
            </select>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Nº Referência / Obs</label>
            <input value={docForm.numero_ref} onChange={e => setDocForm(f => ({ ...f, numero_ref: e.target.value }))} placeholder="Ex: 006110723LA041" className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Anexo Digital (Foto/PDF)</label>
            <input type="file" onChange={e => setDocForm(f => ({ ...f, file: e.target.files?.[0] || null }))} className="w-full text-[11px] border border-zinc-300 px-2 py-1" />
          </div>
          <button type="submit" disabled={uploadingDoc || savingExt} className="bg-[#003366] text-white px-3 py-2 text-[10px] font-bold uppercase flex items-center justify-center gap-1">
            <Upload size={12} /> {uploadingDoc ? 'A carregar...' : 'Arquivar Documento'}
          </button>
        </form>

        <div className="bg-white border border-zinc-200 overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead><tr className="bg-[#003366] text-white text-[10px] uppercase font-bold"><th className="p-2.5">Aluno</th><th className="p-2.5">Tipo de Documento</th><th className="p-2.5">Referência</th><th className="p-2.5">Arquivo Digital</th><th className="p-2.5 text-center no-print">Ações</th></tr></thead>
            <tbody className="divide-y divide-zinc-200">
              {alunoDocs.length === 0 ? <tr><td colSpan={5} className="p-6 text-center text-zinc-400">Nenhum documento digital arquivado.</td></tr> : alunoDocs.map((d, i) => (
                <tr key={d.id} className={i % 2 === 1 ? 'bg-zinc-50' : 'bg-white'}>
                  <td className="p-2.5 font-bold text-[#003366]">{d.aluno_nome}</td>
                  <td className="p-2.5">{d.tipo_doc}</td>
                  <td className="p-2.5 font-mono">{d.numero_ref || '---'}</td>
                  <td className="p-2.5">{d._url ? <a href={d._url} target="_blank" rel="noreferrer" className="text-[#003366] underline font-semibold">Abrir Anexo</a> : <span className="text-zinc-400">Registo sem ficheiro</span>}</td>
                  <td className="p-2.5 text-center no-print"><button onClick={() => deleteExtRecord(d.id, d.tipo_doc)} className="text-red-600"><Trash2 size={13} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 7. COMUNICAÇÃO & NOTIFICAÇÕES
  // ═══════════════════════════════════════════════════════════════════════════
  const comunicacoes = byType('escola_comunicacao').filter(c => c.categoria === comSubTab);
  const propinasEmAtraso = propinas.filter(p => p.status !== 'pago');

  const handleSendComunicado = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await saveExtRecord('escola_comunicacao', { ...comForm, categoria: comSubTab }, comForm.destinatario, comForm.titulo);
    if (ok) {
      setComForm({ categoria: comSubTab, titulo: '', destinatario: 'Todos os Encarregados', canal: 'Sistema / Portal', data_evento: new Date().toISOString().split('T')[0], mensagem: '' });
    }
  };

  return (
    <div className="space-y-4">
      {renderSectionBanner(
        'Comunicação & Notificações',
        'Comunicados escolares, notificações a encarregados, avisos de propinas, reuniões e canal SMS/WhatsApp',
        <MessageSquare size={18} />
      )}

      <div className="bg-white border border-zinc-200 p-2 flex flex-wrap gap-1.5 no-print">
        {[
          { id: 'comunicados', label: 'Comunicados & Notificações' },
          { id: 'reunioes', label: 'Avisos de Reuniões' },
          { id: 'mensagens', label: 'Mensagens Professores / Alunos' },
          { id: 'propinas_atraso', label: `Propinas em Atraso (${propinasEmAtraso.length})` }
        ].map(t => (
          <button key={t.id} onClick={() => setComSubTab(t.id as any)} className={`px-3 py-1.5 text-[10px] font-bold uppercase ${comSubTab === t.id ? 'bg-[#003366] text-white' : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'}`}>{t.label}</button>
        ))}
      </div>

      {comSubTab === 'propinas_atraso' ? (
        <div className="bg-white border border-zinc-200 overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead><tr className="bg-[#003366] text-white text-[10px] uppercase font-bold"><th className="p-2.5">Aluno</th><th className="p-2.5">Mês em Atraso</th><th className="p-2.5 text-right">Valor em Dívida</th><th className="p-2.5">Contacto Encarregado</th><th className="p-2.5 text-center no-print">Notificar</th></tr></thead>
            <tbody className="divide-y divide-zinc-200">
              {propinasEmAtraso.length === 0 ? <tr><td colSpan={5} className="p-6 text-center text-zinc-400">Nenhuma propina em atraso no sistema.</td></tr> : propinasEmAtraso.map((p, i) => {
                const al = alunos.find(a => a.id === p.aluno_id || (a.nome || '').toLowerCase() === (p.aluno_nome || '').toLowerCase());
                return (
                  <tr key={p.id || i} className={i % 2 === 1 ? 'bg-zinc-50' : 'bg-white'}>
                    <td className="p-2.5 font-bold text-[#003366]">{p.aluno_nome}</td>
                    <td className="p-2.5">{p.mes}</td>
                    <td className="p-2.5 text-right font-mono font-bold text-red-600">{fmtAOA(p.valor_final)}</td>
                    <td className="p-2.5 font-mono">{al?.encarregado_tel || 'Sem telefone'}</td>
                    <td className="p-2.5 text-center no-print">
                      <button
                        onClick={async () => {
                          await saveExtRecord('escola_comunicacao', {
                            categoria: 'comunicados',
                            titulo: `Aviso de Propina em Atraso - ${p.mes}`,
                            destinatario: al?.encarregado || p.aluno_nome,
                            canal: 'Portal / Preparado SMS-WhatsApp',
                            data_evento: new Date().toISOString().split('T')[0],
                            mensagem: `Estimado encarregado de ${p.aluno_nome}, lembramos que a propina de ${p.mes} no valor de ${fmtAOA(p.valor_final)} encontra-se pendente.`
                          }, p.aluno_nome, `Aviso Propina ${p.mes}`);
                        }}
                        className="px-2.5 py-1 bg-[#003366] text-white text-[10px] font-bold uppercase inline-flex items-center gap-1"
                      >
                        <Send size={11} /> Emitir Aviso
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="space-y-4">
          <form onSubmit={handleSendComunicado} className="bg-white border border-zinc-200 p-4 space-y-3 text-xs no-print">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Assunto / Título *</label><input required value={comForm.titulo} onChange={e => setComForm(f => ({ ...f, titulo: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" /></div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Destinatários</label>
                <select value={comForm.destinatario} onChange={e => setComForm(f => ({ ...f, destinatario: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                  <option>Todos os Encarregados</option>
                  <option>Todos os Professores</option>
                  <option>Todos os Alunos</option>
                  <option>Conselho Pedagógico</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Canal (SMS / WhatsApp Ready)</label>
                <select value={comForm.canal} onChange={e => setComForm(f => ({ ...f, canal: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                  <option>Sistema / Portal Encarregados</option>
                  <option>WhatsApp (Integração Futura)</option>
                  <option>SMS (Integração Futura)</option>
                </select>
              </div>
            </div>
            <div className="flex gap-2 items-end">
              <div className="flex-1"><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Mensagem / Comunicado *</label><input required value={comForm.mensagem} onChange={e => setComForm(f => ({ ...f, mensagem: e.target.value }))} placeholder="Escreva o comunicado..." className="w-full border border-zinc-300 px-2.5 py-1.5" /></div>
              <button type="submit" disabled={savingExt} className="bg-[#003366] text-white px-4 py-1.5 font-bold uppercase text-[10px] h-[34px] flex items-center gap-1"><Send size={12} /> Enviar & Gravar</button>
            </div>
          </form>

          <div className="bg-white border border-zinc-200 divide-y divide-zinc-200">
            {comunicacoes.length === 0 ? (
              <div className="p-8 text-center text-zinc-400 text-xs">Nenhum comunicado registado nesta secção.</div>
            ) : comunicacoes.map(cm => (
              <div key={cm.id} className="p-3.5 flex justify-between items-start gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-[#003366] text-xs uppercase">{cm.titulo}</span>
                    <span className="px-2 py-0.5 bg-zinc-100 text-zinc-600 text-[9.5px] font-bold uppercase">{cm.destinatario}</span>
                    <span className="px-2 py-0.5 bg-blue-50 text-[#003366] text-[9.5px] font-semibold">{cm.canal}</span>
                  </div>
                  <p className="text-xs text-zinc-700">{cm.mensagem}</p>
                  <div className="text-[10px] text-zinc-400 font-mono">{cm.data_evento || String(cm.created_at || '').split('T')[0]}</div>
                </div>
                <button onClick={() => deleteExtRecord(cm.id, cm.titulo)} className="text-red-600 hover:bg-red-50 p-1 no-print"><Trash2 size={13} /></button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
