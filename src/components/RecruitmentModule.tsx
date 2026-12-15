import React, { useEffect, useMemo, useState } from 'react';
import {
  Briefcase, UserPlus, Calendar, Award, Users, ArrowRightLeft,
  FolderArchive, Search, Plus, Edit, CheckCircle2, XCircle,
  Eye, FileDown, Upload, Sparkles, Clock, ChevronLeft, ChevronRight,
  Building2, Check, FileText, ShieldCheck, X
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { Employee, Profession, WorkSite } from '../types';
import { employeeService } from '../services/employeeService';
import { fetchWithAuth } from '../lib/fetchWithAuth';
import { toast } from 'react-hot-toast';

interface RecruitmentModuleProps {
  empresaId: string;
  userEmail?: string;
  userId?: string;
  companyName?: string;
  employees: Employee[];
  professions: Profession[];
  workSites: WorkSite[];
  onRefreshHRData: () => Promise<void> | void;
  onSelectEmployee?: (emp: Employee) => void;
  onNavigateTab?: (tab: string) => void;
}

type SubTab =
  | 'vagas'
  | 'candidatos'
  | 'entrevistas'
  | 'avaliacoes'
  | 'talentos'
  | 'movimentacoes'
  | 'arquivo';

interface DocRecord<T = any> {
  id: string | number;
  empresa_id: string;
  tipo: string;
  titulo_documento: string;
  nome: string;
  data_emissao?: string;
  arquivo_url?: string;
  created_at?: string;
  payload: T;
}

const parseDocRow = <T,>(row: any): DocRecord<T> => {
  let payload: any = {};
  try {
    payload = row.descricao ? JSON.parse(row.descricao) : {};
  } catch {
    payload = {};
  }
  return {
    id: row.id,
    empresa_id: row.empresa_id,
    tipo: row.tipo,
    titulo_documento: row.titulo_documento || '',
    nome: row.nome || '',
    data_emissao: row.data_emissao,
    arquivo_url: row.arquivo_url,
    created_at: row.created_at,
    payload
  };
};

const safeFilename = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_');

export const RecruitmentModule: React.FC<RecruitmentModuleProps> = ({
  empresaId,
  userEmail,
  userId,
  companyName,
  employees,
  professions,
  workSites,
  onRefreshHRData,
  onSelectEmployee,
  onNavigateTab
}) => {
  const [subTab, setSubTab] = useState<SubTab>('vagas');
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('todos');
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  // Data collections persisted in Supabase (documentos_empresa with rh_* types scoped strictly by empresa_id)
  const [vagas, setVagas] = useState<DocRecord[]>([]);
  const [candidatos, setCandidatos] = useState<DocRecord[]>([]);
  const [entrevistas, setEntrevistas] = useState<DocRecord[]>([]);
  const [avaliacoes, setAvaliacoes] = useState<DocRecord[]>([]);
  const [movimentacoes, setMovimentacoes] = useState<DocRecord[]>([]);

  // Digital Archive (employee_documents)
  const [archiveEmpId, setArchiveEmpId] = useState<string>('');
  const [empDocs, setEmpDocs] = useState<any[]>([]);
  const [uploadingEmpDoc, setUploadingEmpDoc] = useState(false);
  const [empDocType, setEmpDocType] = useState('Bilhete de Identidade');
  const [empDocFile, setEmpDocFile] = useState<File | null>(null);

  // Modals / Forms
  const [showVagaModal, setShowVagaModal] = useState(false);
  const [editingVaga, setEditingVaga] = useState<DocRecord | null>(null);
  const [vagaForm, setVagaForm] = useState({
    titulo: '',
    departamento: '',
    local_trabalho_id: '',
    regime: 'Tempo Integral',
    tipo_contrato: 'efetivo',
    salario_oferecido: '',
    numero_vagas: '1',
    estado: 'aberta',
    data_limite: '',
    requisitos: '',
    descricao: ''
  });

  const [showCandModal, setShowCandModal] = useState(false);
  const [editingCand, setEditingCand] = useState<DocRecord | null>(null);
  const [candForm, setCandForm] = useState({
    nome: '',
    email: '',
    telefone: '',
    bi: '',
    nif: '',
    inss_number: '',
    genero: 'Masculino',
    estado_civil: 'Solteiro(a)',
    data_nascimento: '',
    naturalidade: '',
    nacionalidade: 'Angolana',
    nivel_academico: 'Licenciatura',
    morada: '',
    iban: '',
    bank_name: '',
    vaga_id: '',
    vaga_titulo: '',
    pretensao_salarial: '',
    origem: 'Externo',
    fase: 'triagem',
    observacoes: '',
    documentos: [] as Array<{ nome: string; tipo: string; url: string; path?: string; tamanho?: number; uploaded_at: string }>
  });
  const [uploadingCandDoc, setUploadingCandDoc] = useState(false);

  const [showEntModal, setShowEntModal] = useState(false);
  const [entForm, setEntForm] = useState({
    candidato_id: '',
    candidato_nome: '',
    vaga_titulo: '',
    data_hora: new Date().toISOString().slice(0, 16),
    tipo: 'Presencial',
    entrevistador: userEmail || '',
    local_ou_link: '',
    estado: 'agendada',
    notas: ''
  });

  const [showAvalModal, setShowAvalModal] = useState(false);
  const [avalForm, setAvalForm] = useState({
    candidato_id: '',
    candidato_nome: '',
    nota_tecnica: '8',
    nota_comportamental: '8',
    nota_experiencia: '8',
    recomendacao: 'Aprovado',
    parecer: ''
  });

  const [showMovModal, setShowMovModal] = useState(false);
  const [movForm, setMovForm] = useState({
    employee_id: '',
    tipo_movimento: 'promocao',
    novo_cargo: '',
    novo_salario: '',
    novo_local_trabalho_id: '',
    data_efeito: new Date().toISOString().split('T')[0],
    motivo: '',
    aprovado_por: userEmail || ''
  });

  const [convertingId, setConvertingId] = useState<string | number | null>(null);
  const [viewingCand, setViewingCand] = useState<DocRecord | null>(null);

  const loadRecruitmentData = async () => {
    if (!empresaId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('documentos_empresa')
        .select('*')
        .eq('empresa_id', empresaId)
        .in('tipo', ['rh_vaga', 'rh_candidato', 'rh_entrevista', 'rh_avaliacao', 'rh_movimentacao'])
        .eq('ativo', true)
        .order('created_at', { ascending: false });

      if (error) throw error;
      const rows = (data || []).map(parseDocRow);
      setVagas(rows.filter(r => r.tipo === 'rh_vaga'));
      setCandidatos(rows.filter(r => r.tipo === 'rh_candidato'));
      setEntrevistas(rows.filter(r => r.tipo === 'rh_entrevista'));
      setAvaliacoes(rows.filter(r => r.tipo === 'rh_avaliacao'));
      setMovimentacoes(rows.filter(r => r.tipo === 'rh_movimentacao'));
    } catch (err: any) {
      console.error('[RecruitmentModule] Erro ao carregar dados:', err);
      toast.error(err?.message || 'Erro ao carregar dados de Recrutamento & Seleção.');
    } finally {
      setLoading(false);
    }
  };

  const loadEmployeeArchive = async (empId: string) => {
    if (!empresaId || !empId) {
      setEmpDocs([]);
      return;
    }
    try {
      const { data, error } = await supabase
        .from('employee_documents')
        .select('*')
        .eq('empresa_id', empresaId)
        .eq('employee_id', empId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      setEmpDocs(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('[RecruitmentModule] Erro ao listar arquivo do colaborador:', err);
      setEmpDocs([]);
    }
  };

  useEffect(() => {
    loadRecruitmentData();
  }, [empresaId]);

  useEffect(() => {
    if (!archiveEmpId && employees.length > 0) {
      setArchiveEmpId(String(employees[0].id));
    }
  }, [employees]);

  useEffect(() => {
    if (subTab === 'arquivo' && archiveEmpId) {
      loadEmployeeArchive(archiveEmpId);
    }
  }, [subTab, archiveEmpId, empresaId]);

  useEffect(() => {
    setPage(1);
    setSearch('');
    setStatusFilter('todos');
  }, [subTab]);

  // Helper to insert/update record into documentos_empresa (WITHOUT passing `id` on insert so PROD bigint & STAGING uuid both work)
  const upsertRecruitmentDoc = async (
    tipo: string,
    titulo: string,
    nome: string,
    payloadObj: any,
    existingId?: string | number | null,
    arquivoUrl?: string
  ) => {
    const cleanPayload = {
      empresa_id: empresaId,
      tipo,
      titulo_documento: titulo,
      nome,
      descricao: JSON.stringify(payloadObj),
      data_emissao: new Date().toISOString().split('T')[0],
      arquivo_url: arquivoUrl || null,
      ativo: true
    };
    if (existingId) {
      const { data, error } = await supabase
        .from('documentos_empresa')
        .update(cleanPayload)
        .eq('id', existingId)
        .eq('empresa_id', empresaId)
        .select()
        .single();
      if (error) throw error;
      return data;
    } else {
      const { data, error } = await supabase
        .from('documentos_empresa')
        .insert([cleanPayload])
        .select()
        .single();
      if (error) throw error;
      return data;
    }
  };

  // Upload file strictly inside empresa_id path for tenant isolation
  const uploadToEmpresaStorage = async (folder: string, file: File, bucket = 'media') => {
    const path = `${empresaId}/${folder}/${Date.now()}_${safeFilename(file.name)}`;
    const { error: upErr } = await supabase.storage.from(bucket).upload(path, file, { upsert: false });
    if (upErr) {
      if (bucket !== 'media') {
        const fallbackPath = `${empresaId}/${folder}/${Date.now()}_${safeFilename(file.name)}`;
        const { error: fbErr } = await supabase.storage.from('media').upload(fallbackPath, file, { upsert: false });
        if (fbErr) throw fbErr;
        const { data: fbUrl } = supabase.storage.from('media').getPublicUrl(fallbackPath);
        return { url: fbUrl?.publicUrl || '', path: fallbackPath, bucket: 'media' };
      }
      throw upErr;
    }
    const { data: urlData } = supabase.storage.from(bucket).getPublicUrl(path);
    return { url: urlData?.publicUrl || '', path, bucket };
  };

  // Save Vaga
  const handleSaveVaga = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vagaForm.titulo.trim()) {
      toast.error('Informe o título da vaga.');
      return;
    }
    try {
      const ws = workSites.find(w => String(w.id) === String(vagaForm.local_trabalho_id));
      const payload = {
        ...vagaForm,
        salario_oferecido: Number(vagaForm.salario_oferecido || 0),
        numero_vagas: Math.max(1, Number(vagaForm.numero_vagas || 1)),
        local_trabalho_nome: ws?.title || ws?.name || '',
        updated_at: new Date().toISOString()
      };
      await upsertRecruitmentDoc('rh_vaga', vagaForm.titulo.trim(), vagaForm.departamento || 'Geral', payload, editingVaga?.id);
      toast.success(editingVaga ? 'Vaga atualizada com sucesso!' : 'Vaga publicada com sucesso!');
      setShowVagaModal(false);
      setEditingVaga(null);
      await loadRecruitmentData();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao gravar vaga no Supabase.');
    }
  };

  // Upload candidate CV/document
  const handleUploadCandidateDoc = async (file: File, docLabel = 'Currículo / CV') => {
    try {
      setUploadingCandDoc(true);
      const uploaded = await uploadToEmpresaStorage('recrutamento/candidatos', file, 'media');
      setCandForm(prev => ({
        ...prev,
        documentos: [
          ...prev.documentos,
          {
            nome: file.name,
            tipo: docLabel,
            url: uploaded.url,
            path: uploaded.path,
            tamanho: file.size,
            uploaded_at: new Date().toISOString()
          }
        ]
      }));
      toast.success(`Documento "${file.name}" anexado com sucesso!`);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao carregar documento do candidato.');
    } finally {
      setUploadingCandDoc(false);
    }
  };

  // Save Candidato
  const handleSaveCandidato = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!candForm.nome.trim()) {
      toast.error('Informe o nome do candidato.');
      return;
    }
    try {
      const selectedVaga = vagas.find(v => String(v.id) === String(candForm.vaga_id));
      const payload = {
        ...candForm,
        vaga_titulo: selectedVaga?.titulo_documento || candForm.vaga_titulo || '',
        pretensao_salarial: Number(candForm.pretensao_salarial || 0),
        converted_employee_id: editingCand?.payload?.converted_employee_id || null,
        updated_at: new Date().toISOString()
      };
      await upsertRecruitmentDoc(
        'rh_candidato',
        candForm.nome.trim(),
        payload.vaga_titulo || candForm.fase,
        payload,
        editingCand?.id,
        candForm.documentos?.[0]?.url
      );
      toast.success(editingCand ? 'Candidato atualizado!' : 'Candidato registado no banco de dados!');
      setShowCandModal(false);
      setEditingCand(null);
      await loadRecruitmentData();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao gravar candidato.');
    }
  };

  // Update candidate phase (seleção, aprovação, banco de talentos, rejeição)
  const handleUpdateCandidatePhase = async (cand: DocRecord, fase: string) => {
    try {
      const nextPayload = { ...cand.payload, fase, updated_at: new Date().toISOString() };
      await upsertRecruitmentDoc('rh_candidato', cand.titulo_documento, nextPayload.vaga_titulo || fase, nextPayload, cand.id, cand.arquivo_url);
      toast.success(`Estado do candidato alterado para "${fase.toUpperCase()}".`);
      await loadRecruitmentData();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao alterar estado do candidato.');
    }
  };

  // AUTOMATIC CONVERSION: Aprovado -> Colaborador + Documents WITHOUT DUPLICATION
  const handleConvertCandidateToEmployee = async (cand: DocRecord) => {
    const p = cand.payload || {};
    if (p.converted_employee_id || p.fase === 'contratado') {
      toast('Este candidato já foi convertido em funcionário.');
      return;
    }
    // Duplicate detection in colaboradores of the SAME company by BI, NIF, Email, or exact normalized Name
    const norm = (s?: string) => String(s || '').trim().toLowerCase();
    const existingEmp = employees.find(emp => {
      if (p.bi && emp.bi && norm(emp.bi) === norm(p.bi)) return true;
      if (p.nif && emp.nif && norm(emp.nif) === norm(p.nif)) return true;
      if (p.email && emp.email && norm(emp.email) === norm(p.email)) return true;
      if (norm(emp.name) === norm(p.nome || cand.titulo_documento) && p.telefone && emp.phone && norm(emp.phone) === norm(p.telefone)) return true;
      return false;
    });

    if (existingEmp) {
      const linkExisting = window.confirm(
        `Já existe um colaborador registado com dados equivalentes (${existingEmp.name}, ID: ${existingEmp.id}). Deseja associar o candidato a este colaborador existente sem criar duplicação?`
      );
      if (!linkExisting) return;
      try {
        setConvertingId(cand.id);
        await syncCandidateDocsToEmployee(existingEmp.id, p.documentos || []);
        await upsertRecruitmentDoc(
          'rh_candidato',
          cand.titulo_documento,
          p.vaga_titulo || 'contratado',
          { ...p, fase: 'contratado', converted_employee_id: existingEmp.id, converted_at: new Date().toISOString() },
          cand.id,
          cand.arquivo_url
        );
        toast.success(`Candidato associado ao colaborador ${existingEmp.name} sem duplicação!`);
        await loadRecruitmentData();
      } catch (err: any) {
        toast.error(err?.message || 'Erro ao associar candidato.');
      } finally {
        setConvertingId(null);
      }
      return;
    }

    if (!window.confirm(`Converter "${p.nome || cand.titulo_documento}" em Funcionário oficial da empresa e transferir documentos?`)) {
      return;
    }

    try {
      setConvertingId(cand.id);
      const vaga = vagas.find(v => String(v.id) === String(p.vaga_id))?.payload || {};
      const salaryVal = Number(p.pretensao_salarial || vaga.salario_oferecido || 0);
      const roleVal = vaga.titulo || p.vaga_titulo || 'Colaborador';

      const createdEmp = await employeeService.createEmployee({
        empresa_id: empresaId,
        name: p.nome || cand.titulo_documento,
        role: roleVal,
        department: vaga.departamento || '',
        local_trabalho_id: vaga.local_trabalho_id || undefined,
        salary: salaryVal,
        email: p.email || '',
        phone: p.telefone || '',
        bi: p.bi || '',
        nif: p.nif || p.bi || '',
        inss_number: p.inss_number || '',
        gender: p.genero || 'Masculino',
        marital_status: p.estado_civil || 'Solteiro(a)',
        birth_date: p.data_nascimento || undefined,
        naturalidade: p.naturalidade || '',
        nacionalidade: p.nacionalidade || 'Angolana',
        academic_level: p.nivel_academico || 'Ensino Médio',
        address: p.morada || '',
        iban: p.iban || '',
        bank_name: p.bank_name || '',
        contract_type: vaga.tipo_contrato || 'efetivo',
        hired_at: new Date().toISOString().split('T')[0],
        subject_to_irt: true,
        subject_to_inss: true,
        status: 'active',
        motivo_admissao: `Conversão de Recrutamento (${p.vaga_titulo || 'Seleção'})`
      } as any);

      // Copy recruitment documents into employee_documents without duplication
      await syncCandidateDocsToEmployee(createdEmp.id, p.documentos || []);

      await upsertRecruitmentDoc(
        'rh_candidato',
        cand.titulo_documento,
        roleVal,
        {
          ...p,
          fase: 'contratado',
          converted_employee_id: createdEmp.id,
          converted_at: new Date().toISOString()
        },
        cand.id,
        cand.arquivo_url
      );

      await onRefreshHRData();
      await loadRecruitmentData();
      toast.success(`"${createdEmp.name}" convertido em Funcionário e documentos transferidos com sucesso!`);
    } catch (err: any) {
      console.error('[RecruitmentModule] Erro na conversão para colaborador:', err);
      toast.error(err?.message || 'Erro ao converter candidato em funcionário.');
    } finally {
      setConvertingId(null);
    }
  };

  const syncCandidateDocsToEmployee = async (employeeId: string | number, docs: any[]) => {
    if (!Array.isArray(docs) || docs.length === 0) return;
    const { data: existingDocs } = await supabase
      .from('employee_documents')
      .select('nome,url')
      .eq('empresa_id', empresaId)
      .eq('employee_id', employeeId);
    const existingSet = new Set((existingDocs || []).map((d: any) => `${d.nome}::${d.url}`));

    const toInsert = docs
      .filter(d => d?.url && !existingSet.has(`${d.nome}::${d.url}`))
      .map(d => ({
        empresa_id: empresaId,
        employee_id: employeeId,
        nome: d.nome || 'Documento de Candidatura',
        tipo: d.tipo || 'Recrutamento',
        url: d.url,
        path: d.path || d.url,
        tamanho: d.tamanho || 0
      }));

    if (toInsert.length > 0) {
      await supabase.from('employee_documents').insert(toInsert);
    }
  };

  // Save Entrevista
  const handleSaveEntrevista = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entForm.candidato_id) {
      toast.error('Selecione o candidato.');
      return;
    }
    try {
      const cand = candidatos.find(c => String(c.id) === String(entForm.candidato_id));
      const payload = {
        ...entForm,
        candidato_nome: cand?.titulo_documento || entForm.candidato_nome,
        vaga_titulo: cand?.payload?.vaga_titulo || entForm.vaga_titulo
      };
      await upsertRecruitmentDoc('rh_entrevista', payload.candidato_nome, payload.vaga_titulo || payload.tipo, payload);
      toast.success('Entrevista agendada com sucesso!');
      setShowEntModal(false);
      await loadRecruitmentData();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao agendar entrevista.');
    }
  };

  // Save Avaliação
  const handleSaveAvaliacao = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!avalForm.candidato_id) {
      toast.error('Selecione o candidato.');
      return;
    }
    try {
      const cand = candidatos.find(c => String(c.id) === String(avalForm.candidato_id));
      const media = (
        (Number(avalForm.nota_tecnica || 0) +
          Number(avalForm.nota_comportamental || 0) +
          Number(avalForm.nota_experiencia || 0)) / 3
      ).toFixed(1);
      const payload = {
        ...avalForm,
        candidato_nome: cand?.titulo_documento || avalForm.candidato_nome,
        media: Number(media)
      };
      await upsertRecruitmentDoc('rh_avaliacao', payload.candidato_nome, avalForm.recomendacao, payload);
      if (cand) {
        const nextFase =
          avalForm.recomendacao === 'Aprovado'
            ? 'aprovado'
            : avalForm.recomendacao === 'Banco de Talentos'
            ? 'banco_talentos'
            : 'rejeitado';
        await upsertRecruitmentDoc(
          'rh_candidato',
          cand.titulo_documento,
          cand.payload?.vaga_titulo || nextFase,
          { ...cand.payload, fase: nextFase, ultima_media: Number(media) },
          cand.id,
          cand.arquivo_url
        );
      }
      toast.success('Avaliação registada e fase do candidato atualizada!');
      setShowAvalModal(false);
      await loadRecruitmentData();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao registar avaliação.');
    }
  };

  // Internal Recruitment / Mobility (Promoção, Transferência, Mudança de Função) preserving employee history
  const handleSaveMovimentacao = async (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find(x => String(x.id) === String(movForm.employee_id));
    if (!emp) {
      toast.error('Selecione o colaborador.');
      return;
    }
    try {
      const targetWs = workSites.find(w => String(w.id) === String(movForm.novo_local_trabalho_id));
      const nextRole = movForm.novo_cargo.trim() || emp.role;
      const nextSalary = movForm.novo_salario ? Number(movForm.novo_salario) : Number(emp.salary || 0);
      const nextWsId = movForm.novo_local_trabalho_id || emp.local_trabalho_id;

      await employeeService.updateEmployee(emp.id, {
        empresa_id: empresaId,
        role: nextRole,
        cargo: nextRole,
        salary: nextSalary,
        salario: nextSalary,
        salario_base: nextSalary,
        local_trabalho_id: nextWsId ? String(nextWsId) : undefined,
        department: targetWs?.title || emp.department
      } as any);

      const payload = {
        ...movForm,
        employee_name: emp.name,
        cargo_anterior: emp.role,
        salario_anterior: emp.salary,
        novo_cargo: nextRole,
        novo_salario: nextSalary,
        novo_posto_nome: targetWs?.title || emp.department || 'Mantido'
      };
      await upsertRecruitmentDoc('rh_movimentacao', emp.name, movForm.tipo_movimento.toUpperCase(), payload);

      toast.success('Movimentação interna aplicada e registada no histórico!');
      setShowMovModal(false);
      await onRefreshHRData();
      await loadRecruitmentData();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao processar movimentação interna.');
    }
  };

  // Digital Archive upload directly for selected employee
  const handleUploadArchiveDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!archiveEmpId || !empDocFile) {
      toast.error('Selecione o colaborador e o ficheiro.');
      return;
    }
    try {
      setUploadingEmpDoc(true);
      const uploaded = await uploadToEmpresaStorage(`employee_${archiveEmpId}`, empDocFile, 'employee-docs');
      const { error } = await supabase.from('employee_documents').insert({
        empresa_id: empresaId,
        employee_id: archiveEmpId,
        nome: empDocFile.name,
        tipo: empDocType,
        url: uploaded.url,
        path: uploaded.path,
        tamanho: empDocFile.size
      });
      if (error) throw error;
      setEmpDocFile(null);
      toast.success('Documento arquivado com sucesso no dossier do colaborador!');
      await loadEmployeeArchive(archiveEmpId);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao carregar documento para o arquivo digital.');
    } finally {
      setUploadingEmpDoc(false);
    }
  };

  // Filtered + Paginated data per subTab
  const currentDataset = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matchText = (...fields: any[]) =>
      !q || fields.some(f => String(f || '').toLowerCase().includes(q));

    if (subTab === 'vagas') {
      return vagas.filter(v =>
        (statusFilter === 'todos' || v.payload?.estado === statusFilter) &&
        matchText(v.titulo_documento, v.payload?.departamento, v.payload?.requisitos)
      );
    }
    if (subTab === 'candidatos') {
      return candidatos.filter(c =>
        c.payload?.fase !== 'banco_talentos' &&
        (statusFilter === 'todos' || c.payload?.fase === statusFilter) &&
        matchText(c.titulo_documento, c.payload?.vaga_titulo, c.payload?.email, c.payload?.bi)
      );
    }
    if (subTab === 'talentos') {
      return candidatos.filter(c =>
        c.payload?.fase === 'banco_talentos' &&
        matchText(c.titulo_documento, c.payload?.vaga_titulo, c.payload?.nivel_academico)
      );
    }
    if (subTab === 'entrevistas') {
      return entrevistas.filter(e =>
        (statusFilter === 'todos' || e.payload?.estado === statusFilter) &&
        matchText(e.payload?.candidato_nome, e.payload?.vaga_titulo, e.payload?.entrevistador)
      );
    }
    if (subTab === 'avaliacoes') {
      return avaliacoes.filter(a =>
        matchText(a.payload?.candidato_nome, a.payload?.recomendacao, a.payload?.parecer)
      );
    }
    if (subTab === 'movimentacoes') {
      return movimentacoes.filter(m =>
        matchText(m.payload?.employee_name, m.payload?.novo_cargo, m.payload?.tipo_movimento)
      );
    }
    return empDocs.filter(d => matchText(d.nome, d.tipo));
  }, [subTab, vagas, candidatos, entrevistas, avaliacoes, movimentacoes, empDocs, search, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(currentDataset.length / PAGE_SIZE));
  const pagedData = currentDataset.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const subTabs: Array<{ id: SubTab; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'vagas', label: 'Vagas', icon: <Briefcase size={13} />, count: vagas.filter(v => v.payload?.estado === 'aberta').length },
    { id: 'candidatos', label: 'Candidatos & Seleção', icon: <UserPlus size={13} />, count: candidatos.filter(c => c.payload?.fase !== 'banco_talentos').length },
    { id: 'entrevistas', label: 'Entrevistas', icon: <Calendar size={13} />, count: entrevistas.length },
    { id: 'avaliacoes', label: 'Avaliações', icon: <Award size={13} />, count: avaliacoes.length },
    { id: 'talentos', label: 'Banco de Talentos', icon: <Sparkles size={13} />, count: candidatos.filter(c => c.payload?.fase === 'banco_talentos').length },
    { id: 'movimentacoes', label: 'Recrutamento Interno', icon: <ArrowRightLeft size={13} />, count: movimentacoes.length },
    { id: 'arquivo', label: 'Arquivo Digital RH', icon: <FolderArchive size={13} />, count: empDocs.length }
  ];

  const badgeClass = (st?: string) => {
    const s = String(st || '').toLowerCase();
    if (['aberta', 'aprovado', 'contratado', 'concluida', 'promocao'].includes(s)) return 'bg-emerald-100 text-emerald-800 border-emerald-200';
    if (['entrevista', 'avaliacao', 'agendada', 'transferencia', 'banco_talentos'].includes(s)) return 'bg-sky-100 text-sky-800 border-sky-200';
    if (['rejeitado', 'fechada', 'cancelada'].includes(s)) return 'bg-red-100 text-red-700 border-red-200';
    return 'bg-amber-100 text-amber-800 border-amber-200';
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white border border-zinc-200 p-4 flex flex-wrap justify-between items-center gap-3 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <Briefcase size={16} className="text-[#003366]" />
            <h3 className="text-xs font-black uppercase tracking-wider text-[#003366]">
              Recrutamento, Seleção, Mobilidade Interna & Arquivo Digital
            </h3>
            <span className="text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 flex items-center gap-1">
              <ShieldCheck size={11} /> Isolamento Empresa Ativo
            </span>
          </div>
          <p className="text-[10px] text-zinc-500 mt-0.5">
            {companyName || 'Empresa Autenticada'} • Dados persistidos no Supabase • Conversão automática para Funcionários sem duplicação
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => {
              setEditingVaga(null);
              setVagaForm({
                titulo: '', departamento: '', local_trabalho_id: '', regime: 'Tempo Integral',
                tipo_contrato: 'efetivo', salario_oferecido: '', numero_vagas: '1', estado: 'aberta',
                data_limite: '', requisitos: '', descricao: ''
              });
              setShowVagaModal(true);
            }}
            className="bg-[#003366] hover:bg-[#002244] text-white px-3 py-1.5 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
          >
            <Plus size={12} /> Nova Vaga
          </button>
          <button
            onClick={() => {
              setEditingCand(null);
              setCandForm({
                nome: '', email: '', telefone: '', bi: '', nif: '', inss_number: '',
                genero: 'Masculino', estado_civil: 'Solteiro(a)', data_nascimento: '', naturalidade: '',
                nacionalidade: 'Angolana', nivel_academico: 'Licenciatura', morada: '', iban: '', bank_name: '',
                vaga_id: vagas[0]?.id ? String(vagas[0].id) : '', vaga_titulo: vagas[0]?.titulo_documento || '',
                pretensao_salarial: '', origem: 'Externo', fase: 'triagem', observacoes: '', documentos: []
              });
              setShowCandModal(true);
            }}
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
          >
            <UserPlus size={12} /> Novo Candidato
          </button>
          <button
            onClick={() => setShowEntModal(true)}
            className="bg-sky-700 hover:bg-sky-800 text-white px-3 py-1.5 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
          >
            <Calendar size={12} /> Agendar Entrevista
          </button>
          <button
            onClick={() => setShowAvalModal(true)}
            className="bg-indigo-700 hover:bg-indigo-800 text-white px-3 py-1.5 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
          >
            <Award size={12} /> Avaliar
          </button>
          <button
            onClick={() => setShowMovModal(true)}
            className="bg-[#F27D26] hover:bg-[#d96a1a] text-white px-3 py-1.5 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
          >
            <ArrowRightLeft size={12} /> Promoção / Transferência
          </button>
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-zinc-200 pb-2">
        {subTabs.map(t => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id)}
            className={`px-3 py-1.5 text-[10px] font-bold uppercase flex items-center gap-1.5 border transition-colors cursor-pointer ${
              subTab === t.id
                ? 'bg-[#003366] text-white border-[#003366]'
                : 'bg-white text-zinc-700 border-zinc-200 hover:border-[#003366]'
            }`}
          >
            {t.icon}
            <span>{t.label}</span>
            {typeof t.count === 'number' && (
              <span className={`px-1.5 py-0.2 rounded-full text-[9px] ${subTab === t.id ? 'bg-white/20 text-white' : 'bg-zinc-100 text-zinc-600'}`}>
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-zinc-200 p-3 flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-2 flex-1 min-w-[240px]">
          <div className="relative flex-1 max-w-sm">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              placeholder="Pesquisar neste separador..."
              className="w-full pl-8 pr-3 py-1.5 border border-zinc-300 text-xs focus:outline-none focus:border-[#003366]"
            />
          </div>
          {subTab === 'candidatos' && (
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="border border-zinc-300 px-2.5 py-1.5 text-xs bg-zinc-50"
            >
              <option value="todos">Todas as Fases</option>
              <option value="triagem">Triagem</option>
              <option value="entrevista">Entrevista</option>
              <option value="avaliacao">Avaliação</option>
              <option value="aprovado">Aprovado</option>
              <option value="contratado">Contratado (Convertido)</option>
              <option value="rejeitado">Rejeitado</option>
            </select>
          )}
          {subTab === 'vagas' && (
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="border border-zinc-300 px-2.5 py-1.5 text-xs bg-zinc-50"
            >
              <option value="todos">Todos Estados</option>
              <option value="aberta">Abertas</option>
              <option value="pausada">Pausadas</option>
              <option value="fechada">Fechadas</option>
            </select>
          )}
          {subTab === 'arquivo' && (
            <select
              value={archiveEmpId}
              onChange={(e) => setArchiveEmpId(e.target.value)}
              className="border border-zinc-300 px-2.5 py-1.5 text-xs font-bold text-[#003366] bg-zinc-50 min-w-[220px]"
            >
              {employees.map(emp => (
                <option key={emp.id} value={String(emp.id)}>
                  {emp.name} ({emp.role || 'Funcionário'})
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="text-[10px] font-bold text-zinc-500 uppercase">
          {loading ? 'A sincronizar...' : `${currentDataset.length} registo(s)`}
        </div>
      </div>

      {/* Main Content per SubTab */}
      {subTab === 'vagas' && (
        <div className="bg-white border border-zinc-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#003366] text-white text-[10px] uppercase tracking-wider">
                <th className="px-3 py-2.5">Vaga / Cargo</th>
                <th className="px-3 py-2.5">Departamento / Posto</th>
                <th className="px-3 py-2.5">Contrato</th>
                <th className="px-3 py-2.5 text-right">Salário Ref.</th>
                <th className="px-3 py-2.5 text-center">Vagas</th>
                <th className="px-3 py-2.5 text-center">Estado</th>
                <th className="px-3 py-2.5 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {pagedData.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-zinc-400">Nenhuma vaga registada nesta empresa.</td></tr>
              ) : pagedData.map((v: DocRecord) => (
                <tr key={v.id} className="hover:bg-zinc-50">
                  <td className="px-3 py-2 font-bold text-[#003366]">{v.titulo_documento}</td>
                  <td className="px-3 py-2 text-zinc-600">{v.payload?.departamento || v.payload?.local_trabalho_nome || '—'}</td>
                  <td className="px-3 py-2 uppercase text-[10px]">{v.payload?.tipo_contrato || 'efetivo'}</td>
                  <td className="px-3 py-2 text-right font-mono">{Number(v.payload?.salario_oferecido || 0).toLocaleString('pt-AO', { minimumFractionDigits: 2 })} AKZ</td>
                  <td className="px-3 py-2 text-center font-bold">{v.payload?.numero_vagas || 1}</td>
                  <td className="px-3 py-2 text-center">
                    <span className={`px-2 py-0.5 text-[10px] font-bold uppercase border ${badgeClass(v.payload?.estado)}`}>
                      {v.payload?.estado || 'aberta'}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-center">
                    <div className="flex justify-center gap-1.5">
                      <button
                        onClick={() => {
                          setEditingVaga(v);
                          setVagaForm({
                            titulo: v.titulo_documento,
                            departamento: v.payload?.departamento || '',
                            local_trabalho_id: String(v.payload?.local_trabalho_id || ''),
                            regime: v.payload?.regime || 'Tempo Integral',
                            tipo_contrato: v.payload?.tipo_contrato || 'efetivo',
                            salario_oferecido: String(v.payload?.salario_oferecido || ''),
                            numero_vagas: String(v.payload?.numero_vagas || '1'),
                            estado: v.payload?.estado || 'aberta',
                            data_limite: v.payload?.data_limite || '',
                            requisitos: v.payload?.requisitos || '',
                            descricao: v.payload?.descricao || ''
                          });
                          setShowVagaModal(true);
                        }}
                        className="p-1 text-[#003366] hover:bg-zinc-100"
                        title="Editar Vaga"
                      >
                        <Edit size={13} />
                      </button>
                      <button
                        onClick={() => {
                          setEditingCand(null);
                          setCandForm(prev => ({ ...prev, vaga_id: String(v.id), vaga_titulo: v.titulo_documento }));
                          setShowCandModal(true);
                        }}
                        className="px-2 py-0.5 bg-emerald-600 text-white text-[10px] font-bold uppercase cursor-pointer"
                      >
                        + Candidatar
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {(subTab === 'candidatos' || subTab === 'talentos') && (
        <div className="bg-white border border-zinc-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#003366] text-white text-[10px] uppercase tracking-wider">
                <th className="px-3 py-2.5">Candidato</th>
                <th className="px-3 py-2.5">Vaga Pretendida</th>
                <th className="px-3 py-2.5">Contacto / BI</th>
                <th className="px-3 py-2.5 text-center">Anexos</th>
                <th className="px-3 py-2.5 text-center">Fase / Seleção</th>
                <th className="px-3 py-2.5 text-center">Ações & Conversão</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {pagedData.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-zinc-400">Nenhum candidato encontrado nesta vista.</td></tr>
              ) : pagedData.map((c: DocRecord) => {
                const p = c.payload || {};
                const docsCount = Array.isArray(p.documentos) ? p.documentos.length : 0;
                return (
                  <tr key={c.id} className="hover:bg-zinc-50">
                    <td className="px-3 py-2">
                      <div className="font-bold text-[#003366]">{c.titulo_documento}</div>
                      <div className="text-[10px] text-zinc-500">{p.nivel_academico || '—'} • {p.origem || 'Externo'}</div>
                    </td>
                    <td className="px-3 py-2 font-medium text-zinc-700">{p.vaga_titulo || 'Candidatura Espontânea'}</td>
                    <td className="px-3 py-2 text-[11px]">
                      <div>{p.telefone || p.email || '—'}</div>
                      <div className="text-[10px] font-mono text-zinc-500">{p.bi || ''}</div>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span className="px-2 py-0.5 bg-zinc-100 border border-zinc-200 text-[10px] font-bold">
                        {docsCount} ficheiro(s)
                      </span>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span className={`px-2 py-0.5 text-[10px] font-bold uppercase border ${badgeClass(p.fase)}`}>
                        {p.fase || 'triagem'}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap justify-center gap-1">
                        <button
                          onClick={() => setViewingCand(c)}
                          className="p-1 text-[#003366] hover:bg-zinc-100 border border-zinc-200"
                          title="Consultar Dossier & Documentos"
                        >
                          <Eye size={13} />
                        </button>
                        <button
                          onClick={() => {
                            setEditingCand(c);
                            setCandForm({
                              nome: c.titulo_documento,
                              email: p.email || '', telefone: p.telefone || '', bi: p.bi || '', nif: p.nif || '',
                              inss_number: p.inss_number || '', genero: p.genero || 'Masculino',
                              estado_civil: p.estado_civil || 'Solteiro(a)', data_nascimento: p.data_nascimento || '',
                              naturalidade: p.naturalidade || '', nacionalidade: p.nacionalidade || 'Angolana',
                              nivel_academico: p.nivel_academico || 'Licenciatura', morada: p.morada || '',
                              iban: p.iban || '', bank_name: p.bank_name || '',
                              vaga_id: String(p.vaga_id || ''), vaga_titulo: p.vaga_titulo || '',
                              pretensao_salarial: String(p.pretensao_salarial || ''),
                              origem: p.origem || 'Externo', fase: p.fase || 'triagem',
                              observacoes: p.observacoes || '', documentos: p.documentos || []
                            });
                            setShowCandModal(true);
                          }}
                          className="p-1 text-zinc-700 hover:bg-zinc-100 border border-zinc-200"
                          title="Editar Candidato"
                        >
                          <Edit size={13} />
                        </button>
                        {p.fase !== 'aprovado' && p.fase !== 'contratado' && (
                          <button
                            onClick={() => handleUpdateCandidatePhase(c, 'aprovado')}
                            className="px-1.5 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold uppercase cursor-pointer"
                            title="Aprovar Candidato"
                          >
                            Aprovar
                          </button>
                        )}
                        {p.fase !== 'banco_talentos' && p.fase !== 'contratado' && (
                          <button
                            onClick={() => handleUpdateCandidatePhase(c, 'banco_talentos')}
                            className="px-1.5 py-0.5 bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold uppercase cursor-pointer"
                            title="Mover para Banco de Talentos"
                          >
                            Talentos
                          </button>
                        )}
                        {p.fase !== 'rejeitado' && p.fase !== 'contratado' && (
                          <button
                            onClick={() => handleUpdateCandidatePhase(c, 'rejeitado')}
                            className="px-1.5 py-0.5 bg-red-50 text-red-700 border border-red-200 text-[10px] font-bold uppercase cursor-pointer"
                            title="Rejeitar Candidato"
                          >
                            Rejeitar
                          </button>
                        )}
                        {p.fase === 'aprovado' && !p.converted_employee_id && (
                          <button
                            disabled={convertingId === c.id}
                            onClick={() => handleConvertCandidateToEmployee(c)}
                            className="px-2 py-0.5 bg-[#003366] hover:bg-[#002244] text-white text-[10px] font-bold uppercase cursor-pointer"
                          >
                            {convertingId === c.id ? 'A converter...' : 'Converter em Funcionário'}
                          </button>
                        )}
                        {p.converted_employee_id && (
                          <button
                            onClick={() => {
                              const emp = employees.find(e => String(e.id) === String(p.converted_employee_id));
                              if (emp && onSelectEmployee && onNavigateTab) {
                                onSelectEmployee(emp);
                                onNavigateTab('employee_situation');
                              }
                            }}
                            className="px-2 py-0.5 bg-emerald-700 text-white text-[10px] font-bold uppercase cursor-pointer"
                          >
                            Ver Funcionário
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'entrevistas' && (
        <div className="bg-white border border-zinc-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#003366] text-white text-[10px] uppercase tracking-wider">
                <th className="px-3 py-2.5">Candidato</th>
                <th className="px-3 py-2.5">Vaga</th>
                <th className="px-3 py-2.5">Data / Hora</th>
                <th className="px-3 py-2.5">Tipo / Local</th>
                <th className="px-3 py-2.5">Entrevistador</th>
                <th className="px-3 py-2.5 text-center">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {pagedData.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-zinc-400">Nenhuma entrevista agendada.</td></tr>
              ) : pagedData.map((e: DocRecord) => (
                <tr key={e.id} className="hover:bg-zinc-50">
                  <td className="px-3 py-2 font-bold text-[#003366]">{e.payload?.candidato_nome || e.titulo_documento}</td>
                  <td className="px-3 py-2">{e.payload?.vaga_titulo || '—'}</td>
                  <td className="px-3 py-2 font-mono">{String(e.payload?.data_hora || '').replace('T', ' ')}</td>
                  <td className="px-3 py-2">{e.payload?.tipo} {e.payload?.local_ou_link ? `• ${e.payload.local_ou_link}` : ''}</td>
                  <td className="px-3 py-2 text-zinc-600">{e.payload?.entrevistador || '—'}</td>
                  <td className="px-3 py-2 text-center">
                    <span className={`px-2 py-0.5 text-[10px] font-bold uppercase border ${badgeClass(e.payload?.estado)}`}>
                      {e.payload?.estado || 'agendada'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'avaliacoes' && (
        <div className="bg-white border border-zinc-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#003366] text-white text-[10px] uppercase tracking-wider">
                <th className="px-3 py-2.5">Candidato</th>
                <th className="px-3 py-2.5 text-center">Técnica</th>
                <th className="px-3 py-2.5 text-center">Comportamental</th>
                <th className="px-3 py-2.5 text-center">Experiência</th>
                <th className="px-3 py-2.5 text-center">Média</th>
                <th className="px-3 py-2.5 text-center">Recomendação</th>
                <th className="px-3 py-2.5">Parecer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {pagedData.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-8 text-center text-zinc-400">Nenhuma avaliação registada.</td></tr>
              ) : pagedData.map((a: DocRecord) => (
                <tr key={a.id} className="hover:bg-zinc-50">
                  <td className="px-3 py-2 font-bold text-[#003366]">{a.payload?.candidato_nome || a.titulo_documento}</td>
                  <td className="px-3 py-2 text-center font-mono">{a.payload?.nota_tecnica}/10</td>
                  <td className="px-3 py-2 text-center font-mono">{a.payload?.nota_comportamental}/10</td>
                  <td className="px-3 py-2 text-center font-mono">{a.payload?.nota_experiencia}/10</td>
                  <td className="px-3 py-2 text-center font-black text-[#003366]">{a.payload?.media}/10</td>
                  <td className="px-3 py-2 text-center">
                    <span className={`px-2 py-0.5 text-[10px] font-bold uppercase border ${badgeClass(a.payload?.recomendacao)}`}>
                      {a.payload?.recomendacao}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-zinc-600">{a.payload?.parecer || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'movimentacoes' && (
        <div className="bg-white border border-zinc-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#003366] text-white text-[10px] uppercase tracking-wider">
                <th className="px-3 py-2.5">Colaborador</th>
                <th className="px-3 py-2.5">Tipo</th>
                <th className="px-3 py-2.5">Cargo Anterior → Novo</th>
                <th className="px-3 py-2.5 text-right">Salário Anterior → Novo</th>
                <th className="px-3 py-2.5">Posto</th>
                <th className="px-3 py-2.5">Data</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {pagedData.length === 0 ? (
                <tr><td colSpan={6} className="px-4 py-8 text-center text-zinc-400">Nenhuma promoção ou transferência interna registada.</td></tr>
              ) : pagedData.map((m: DocRecord) => (
                <tr key={m.id} className="hover:bg-zinc-50">
                  <td className="px-3 py-2 font-bold text-[#003366]">{m.payload?.employee_name || m.titulo_documento}</td>
                  <td className="px-3 py-2 uppercase font-bold text-[10px]">{m.payload?.tipo_movimento}</td>
                  <td className="px-3 py-2">{m.payload?.cargo_anterior || '—'} → <span className="font-bold text-[#003366]">{m.payload?.novo_cargo}</span></td>
                  <td className="px-3 py-2 text-right font-mono">
                    {Number(m.payload?.salario_anterior || 0).toLocaleString('pt-AO')} →{' '}
                    <span className="font-bold text-emerald-700">{Number(m.payload?.novo_salario || 0).toLocaleString('pt-AO')} AKZ</span>
                  </td>
                  <td className="px-3 py-2">{m.payload?.novo_posto_nome || '—'}</td>
                  <td className="px-3 py-2 font-mono">{m.payload?.data_efeito}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subTab === 'arquivo' && (
        <div className="space-y-4">
          <form onSubmit={handleUploadArchiveDoc} className="bg-zinc-50 border border-zinc-200 p-4 grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Tipo de Documento</label>
              <select
                value={empDocType}
                onChange={(e) => setEmpDocType(e.target.value)}
                className="w-full border border-zinc-300 px-2.5 py-1.5 text-xs bg-white"
              >
                <option>Bilhete de Identidade</option>
                <option>Currículo / CV</option>
                <option>Cartão do INSS</option>
                <option>Cartão de Contribuinte (NIF)</option>
                <option>Contrato de Trabalho</option>
                <option>Certificado de Habilitações</option>
                <option>Registo Criminal</option>
                <option>Atestado Médico</option>
                <option>Comprovativo Bancário / IBAN</option>
                <option>Outro Documento RH</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Carregar Ficheiro (PDF, Imagem, Word)</label>
              <input
                type="file"
                onChange={(e) => setEmpDocFile(e.target.files?.[0] || null)}
                className="w-full border border-zinc-300 px-2.5 py-1 text-xs bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={uploadingEmpDoc}
              className="bg-[#003366] hover:bg-[#002244] text-white px-4 py-2 text-xs font-bold uppercase flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Upload size={13} /> {uploadingEmpDoc ? 'A carregar...' : 'Arquivar Documento'}
            </button>
          </form>

          <div className="bg-white border border-zinc-200 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#003366] text-white text-[10px] uppercase tracking-wider">
                  <th className="px-3 py-2.5">Documento</th>
                  <th className="px-3 py-2.5">Categoria</th>
                  <th className="px-3 py-2.5">Tamanho</th>
                  <th className="px-3 py-2.5">Data</th>
                  <th className="px-3 py-2.5 text-center">Visualizar / Descarregar</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {pagedData.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-8 text-center text-zinc-400">Sem documentos arquivados para este colaborador.</td></tr>
                ) : pagedData.map((d: any) => (
                  <tr key={d.id} className="hover:bg-zinc-50">
                    <td className="px-3 py-2 font-bold text-[#003366] flex items-center gap-2">
                      <FileText size={13} /> {d.nome}
                    </td>
                    <td className="px-3 py-2">{d.tipo}</td>
                    <td className="px-3 py-2 font-mono">{d.tamanho ? `${(Number(d.tamanho) / 1024).toFixed(1)} KB` : '—'}</td>
                    <td className="px-3 py-2 font-mono">{d.created_at ? String(d.created_at).split('T')[0] : '—'}</td>
                    <td className="px-3 py-2 text-center">
                      <div className="flex justify-center gap-2">
                        <a href={d.url} target="_blank" rel="noreferrer" className="px-2 py-0.5 bg-zinc-100 border border-zinc-300 text-[#003366] text-[10px] font-bold uppercase inline-flex items-center gap-1">
                          <Eye size={11} /> Ver
                        </a>
                        <a href={d.url} download={d.nome} className="px-2 py-0.5 bg-[#003366] text-white text-[10px] font-bold uppercase inline-flex items-center gap-1">
                          <FileDown size={11} /> Baixar
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex justify-between items-center bg-white border border-zinc-200 px-4 py-2 text-xs">
          <span>Página {page} de {totalPages}</span>
          <div className="flex gap-1.5">
            <button disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))} className="px-2.5 py-1 border border-zinc-300 disabled:opacity-40 flex items-center gap-1">
              <ChevronLeft size={12} /> Anterior
            </button>
            <button disabled={page >= totalPages} onClick={() => setPage(p => Math.min(totalPages, p + 1))} className="px-2.5 py-1 border border-zinc-300 disabled:opacity-40 flex items-center gap-1">
              Seguinte <ChevronRight size={12} />
            </button>
          </div>
        </div>
      )}

      {/* Modal Nova/Editar Vaga */}
      {showVagaModal && (
        <div className="fixed inset-0 z-[270] bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveVaga} className="bg-white border border-zinc-300 w-full max-w-xl shadow-2xl overflow-hidden">
            <div className="bg-[#003366] text-white px-4 py-3 flex justify-between items-center">
              <span className="text-xs font-bold uppercase">{editingVaga ? 'Editar Vaga' : 'Nova Vaga de Recrutamento'}</span>
              <button type="button" onClick={() => setShowVagaModal(false)}><X size={16} /></button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs max-h-[75vh] overflow-y-auto">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Título / Cargo da Vaga *</label>
                <input required value={vagaForm.titulo} onChange={e => setVagaForm(p => ({ ...p, titulo: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" placeholder="Ex: Contabilista Sénior" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Departamento</label>
                <input value={vagaForm.departamento} onChange={e => setVagaForm(p => ({ ...p, departamento: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Posto de Trabalho</label>
                <select value={vagaForm.local_trabalho_id} onChange={e => setVagaForm(p => ({ ...p, local_trabalho_id: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 bg-white">
                  <option value="">Sede / Geral</option>
                  {workSites.map(ws => <option key={ws.id} value={String(ws.id)}>{ws.title || ws.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Salário Oferecido (AKZ)</label>
                <input type="number" value={vagaForm.salario_oferecido} onChange={e => setVagaForm(p => ({ ...p, salario_oferecido: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Estado</label>
                <select value={vagaForm.estado} onChange={e => setVagaForm(p => ({ ...p, estado: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 bg-white">
                  <option value="aberta">Aberta</option>
                  <option value="pausada">Pausada</option>
                  <option value="fechada">Fechada</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Requisitos & Descrição</label>
                <textarea rows={3} value={vagaForm.requisitos} onChange={e => setVagaForm(p => ({ ...p, requisitos: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
              </div>
            </div>
            <div className="px-5 py-3 bg-zinc-50 border-t flex justify-end gap-2">
              <button type="button" onClick={() => setShowVagaModal(false)} className="px-3 py-1.5 border border-zinc-300 text-xs font-bold uppercase">Cancelar</button>
              <button type="submit" className="px-4 py-1.5 bg-[#003366] text-white text-xs font-bold uppercase">Guardar Vaga</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Cadastro Candidato + Upload Currículo */}
      {showCandModal && (
        <div className="fixed inset-0 z-[270] bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveCandidato} className="bg-white border border-zinc-300 w-full max-w-2xl shadow-2xl overflow-hidden">
            <div className="bg-[#003366] text-white px-4 py-3 flex justify-between items-center">
              <span className="text-xs font-bold uppercase">{editingCand ? 'Editar Candidato' : 'Registar Candidato'}</span>
              <button type="button" onClick={() => setShowCandModal(false)}><X size={16} /></button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs max-h-[75vh] overflow-y-auto">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Nome Completo *</label>
                <input required value={candForm.nome} onChange={e => setCandForm(p => ({ ...p, nome: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Vaga</label>
                <select value={candForm.vaga_id} onChange={e => {
                  const v = vagas.find(x => String(x.id) === e.target.value);
                  setCandForm(p => ({ ...p, vaga_id: e.target.value, vaga_titulo: v?.titulo_documento || '' }));
                }} className="w-full border border-zinc-300 px-2.5 py-1.5 bg-white">
                  <option value="">Espontânea</option>
                  {vagas.map(v => <option key={v.id} value={String(v.id)}>{v.titulo_documento}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Telefone</label>
                <input value={candForm.telefone} onChange={e => setCandForm(p => ({ ...p, telefone: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">E-mail</label>
                <input type="email" value={candForm.email} onChange={e => setCandForm(p => ({ ...p, email: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Bilhete de Identidade (BI)</label>
                <input value={candForm.bi} onChange={e => setCandForm(p => ({ ...p, bi: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">NIF</label>
                <input value={candForm.nif} onChange={e => setCandForm(p => ({ ...p, nif: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Pretensão Salarial (AKZ)</label>
                <input type="number" value={candForm.pretensao_salarial} onChange={e => setCandForm(p => ({ ...p, pretensao_salarial: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Nível Académico</label>
                <input value={candForm.nivel_academico} onChange={e => setCandForm(p => ({ ...p, nivel_academico: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
              </div>
              <div className="sm:col-span-3 border border-zinc-200 bg-zinc-50 p-3">
                <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
                  <span className="text-[10px] font-bold uppercase text-[#003366]">Currículo & Documentos Anexados ({candForm.documentos.length})</span>
                  <label className="bg-[#003366] text-white px-2.5 py-1 text-[10px] font-bold uppercase cursor-pointer inline-flex items-center gap-1">
                    <Upload size={11} /> {uploadingCandDoc ? 'A carregar...' : 'Anexar CV / Documento'}
                    <input type="file" className="hidden" onChange={e => { const f = e.target.files?.[0]; if (f) handleUploadCandidateDoc(f); e.target.value = ''; }} />
                  </label>
                </div>
                {candForm.documentos.length > 0 && (
                  <div className="space-y-1">
                    {candForm.documentos.map((d, i) => (
                      <div key={i} className="flex justify-between items-center bg-white border border-zinc-200 px-2 py-1 text-[11px]">
                        <span>{d.nome} ({d.tipo})</span>
                        <a href={d.url} target="_blank" rel="noreferrer" className="text-[#003366] font-bold underline">Abrir</a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="px-5 py-3 bg-zinc-50 border-t flex justify-end gap-2">
              <button type="button" onClick={() => setShowCandModal(false)} className="px-3 py-1.5 border border-zinc-300 text-xs font-bold uppercase">Cancelar</button>
              <button type="submit" className="px-4 py-1.5 bg-emerald-600 text-white text-xs font-bold uppercase">Guardar Candidato</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Agendar Entrevista */}
      {showEntModal && (
        <div className="fixed inset-0 z-[270] bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveEntrevista} className="bg-white border border-zinc-300 w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="bg-[#003366] text-white px-4 py-3 flex justify-between items-center">
              <span className="text-xs font-bold uppercase">Agendar Entrevista</span>
              <button type="button" onClick={() => setShowEntModal(false)}><X size={16} /></button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Candidato *</label>
                <select required value={entForm.candidato_id} onChange={e => setEntForm(p => ({ ...p, candidato_id: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 bg-white">
                  <option value="">Selecionar candidato...</option>
                  {candidatos.map(c => <option key={c.id} value={String(c.id)}>{c.titulo_documento} ({c.payload?.vaga_titulo || 'Geral'})</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Data e Hora</label>
                <input type="datetime-local" value={entForm.data_hora} onChange={e => setEntForm(p => ({ ...p, data_hora: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Tipo</label>
                <select value={entForm.tipo} onChange={e => setEntForm(p => ({ ...p, tipo: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 bg-white">
                  <option>Presencial</option>
                  <option>Online / Vídeo</option>
                  <option>Telefónica</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Local ou Link</label>
                <input value={entForm.local_ou_link} onChange={e => setEntForm(p => ({ ...p, local_ou_link: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
              </div>
            </div>
            <div className="px-5 py-3 bg-zinc-50 border-t flex justify-end gap-2">
              <button type="button" onClick={() => setShowEntModal(false)} className="px-3 py-1.5 border border-zinc-300 text-xs font-bold uppercase">Cancelar</button>
              <button type="submit" className="px-4 py-1.5 bg-[#003366] text-white text-xs font-bold uppercase">Agendar</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Avaliação Técnica & Comportamental */}
      {showAvalModal && (
        <div className="fixed inset-0 z-[270] bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveAvaliacao} className="bg-white border border-zinc-300 w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="bg-[#003366] text-white px-4 py-3 flex justify-between items-center">
              <span className="text-xs font-bold uppercase">Avaliação Técnica e Comportamental</span>
              <button type="button" onClick={() => setShowAvalModal(false)}><X size={16} /></button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Candidato *</label>
                <select required value={avalForm.candidato_id} onChange={e => setAvalForm(p => ({ ...p, candidato_id: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 bg-white">
                  <option value="">Selecionar candidato...</option>
                  {candidatos.map(c => <option key={c.id} value={String(c.id)}>{c.titulo_documento}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Técnica (0-10)</label>
                <input type="number" min="0" max="10" value={avalForm.nota_tecnica} onChange={e => setAvalForm(p => ({ ...p, nota_tecnica: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Comportamental</label>
                <input type="number" min="0" max="10" value={avalForm.nota_comportamental} onChange={e => setAvalForm(p => ({ ...p, nota_comportamental: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Experiência</label>
                <input type="number" min="0" max="10" value={avalForm.nota_experiencia} onChange={e => setAvalForm(p => ({ ...p, nota_experiencia: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Recomendação Final</label>
                <select value={avalForm.recomendacao} onChange={e => setAvalForm(p => ({ ...p, recomendacao: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 bg-white">
                  <option value="Aprovado">Aprovado para Contratação</option>
                  <option value="Banco de Talentos">Banco de Talentos</option>
                  <option value="Rejeitado">Rejeitado</option>
                </select>
              </div>
              <div className="sm:col-span-3">
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Parecer</label>
                <textarea rows={2} value={avalForm.parecer} onChange={e => setAvalForm(p => ({ ...p, parecer: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
              </div>
            </div>
            <div className="px-5 py-3 bg-zinc-50 border-t flex justify-end gap-2">
              <button type="button" onClick={() => setShowAvalModal(false)} className="px-3 py-1.5 border border-zinc-300 text-xs font-bold uppercase">Cancelar</button>
              <button type="submit" className="px-4 py-1.5 bg-[#003366] text-white text-xs font-bold uppercase">Gravar Avaliação</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Recrutamento Interno (Promoções, Transferências, Mudança de Função) */}
      {showMovModal && (
        <div className="fixed inset-0 z-[270] bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleSaveMovimentacao} className="bg-white border border-zinc-300 w-full max-w-lg shadow-2xl overflow-hidden">
            <div className="bg-[#003366] text-white px-4 py-3 flex justify-between items-center">
              <span className="text-xs font-bold uppercase">Recrutamento Interno: Promoção / Transferência</span>
              <button type="button" onClick={() => setShowMovModal(false)}><X size={16} /></button>
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Colaborador *</label>
                <select required value={movForm.employee_id} onChange={e => {
                  const emp = employees.find(x => String(x.id) === e.target.value);
                  setMovForm(p => ({
                    ...p,
                    employee_id: e.target.value,
                    novo_cargo: emp?.role || '',
                    novo_salario: String(emp?.salary || ''),
                    novo_local_trabalho_id: String(emp?.local_trabalho_id || '')
                  }));
                }} className="w-full border border-zinc-300 px-2.5 py-1.5 bg-white">
                  <option value="">Selecionar colaborador...</option>
                  {employees.map(emp => <option key={emp.id} value={String(emp.id)}>{emp.name} ({emp.role})</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Tipo</label>
                <select value={movForm.tipo_movimento} onChange={e => setMovForm(p => ({ ...p, tipo_movimento: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 bg-white">
                  <option value="promocao">Promoção</option>
                  <option value="transferencia">Transferência de Posto</option>
                  <option value="mudanca_funcao">Mudança de Função</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Data de Efeito</label>
                <input type="date" value={movForm.data_efeito} onChange={e => setMovForm(p => ({ ...p, data_efeito: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Novo Cargo / Função</label>
                <input value={movForm.novo_cargo} onChange={e => setMovForm(p => ({ ...p, novo_cargo: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Novo Salário Base (AKZ)</label>
                <input type="number" value={movForm.novo_salario} onChange={e => setMovForm(p => ({ ...p, novo_salario: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Novo Posto / Local de Trabalho</label>
                <select value={movForm.novo_local_trabalho_id} onChange={e => setMovForm(p => ({ ...p, novo_local_trabalho_id: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 bg-white">
                  <option value="">Manter Posto Atual</option>
                  {workSites.map(ws => <option key={ws.id} value={String(ws.id)}>{ws.title || ws.name}</option>)}
                </select>
              </div>
            </div>
            <div className="px-5 py-3 bg-zinc-50 border-t flex justify-end gap-2">
              <button type="button" onClick={() => setShowMovModal(false)} className="px-3 py-1.5 border border-zinc-300 text-xs font-bold uppercase">Cancelar</button>
              <button type="submit" className="px-4 py-1.5 bg-[#003366] text-white text-xs font-bold uppercase">Aplicar Movimentação</button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Consulta Dossier Candidato */}
      {viewingCand && (
        <div className="fixed inset-0 z-[270] bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-300 w-full max-w-lg shadow-2xl overflow-hidden text-xs">
            <div className="bg-[#003366] text-white px-4 py-3 flex justify-between items-center">
              <span className="font-bold uppercase">Dossier do Candidato — {viewingCand.titulo_documento}</span>
              <button onClick={() => setViewingCand(null)}><X size={16} /></button>
            </div>
            <div className="p-5 space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <div><strong>Vaga:</strong> {viewingCand.payload?.vaga_titulo || '—'}</div>
                <div><strong>Fase:</strong> {viewingCand.payload?.fase || '—'}</div>
                <div><strong>BI:</strong> {viewingCand.payload?.bi || '—'}</div>
                <div><strong>NIF:</strong> {viewingCand.payload?.nif || '—'}</div>
                <div><strong>Telefone:</strong> {viewingCand.payload?.telefone || '—'}</div>
                <div><strong>Email:</strong> {viewingCand.payload?.email || '—'}</div>
              </div>
              <div className="border-t pt-2">
                <strong className="uppercase text-[10px] text-[#003366]">Documentos Anexados</strong>
                {(viewingCand.payload?.documentos || []).length === 0 ? (
                  <p className="text-zinc-400 mt-1">Sem anexos.</p>
                ) : (
                  <div className="space-y-1 mt-1">
                    {(viewingCand.payload?.documentos || []).map((d: any, idx: number) => (
                      <div key={idx} className="flex justify-between items-center bg-zinc-50 px-2.5 py-1.5 border">
                        <span>{d.nome}</span>
                        <a href={d.url} target="_blank" rel="noreferrer" className="text-[#003366] font-bold underline">Descarregar / Ver</a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
