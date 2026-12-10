import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Users, BookOpen, GraduationCap, Calendar, DollarSign, LayoutDashboard,
  Search, Plus, MapPin, BarChart3, Clock, CheckCircle, FileText, Settings,
  BookCopy, Wallet, Library, Truck, SearchCode, Printer, Download, RefreshCw,
  Edit2, Trash2, X, Eye, Phone, Mail, Award, AlertCircle, ChevronDown, CheckCircle2,
  TrendingUp, Activity, ShieldCheck, ShieldAlert, FileCheck, QrCode, AlertTriangle,
  FileSpreadsheet, Filter, ArrowRight, ArrowLeft, ExternalLink, UserPlus, FilePlus,
  Utensils, Monitor, FolderOpen, MessageSquare, UserCheck, Shield, FolderKanban,
  Building2, Camera, Upload, Star
} from 'lucide-react';
import { SchoolExtendedModules, ExtendedSchoolTabId } from './SchoolExtendedModules';
import { SchoolExtraTabs, ExtraSchoolTabId } from './SchoolExtraTabs';
import { motion, AnimatePresence } from 'motion/react';
import { QRCodeSVG } from 'qrcode.react';
import { supabase } from '../lib/supabase';
import { fetchJson } from '../lib/fetchWithAuth';
import { useAuth } from '../contexts/AuthContext';
import { toast } from 'react-hot-toast';
import {
  compressImageToDataUrl,
  exportSchoolExcel,
  exportSchoolPDF,
  printSchoolReportList,
  printSchoolCardFromElement,
  SchoolInstitutionInfo
} from '../utils/schoolExport';

// ─────────────────────────────────────────────────────────────────────────────
// HELPERS DE SERIALIZAÇÃO / HIDRATAÇÃO SUPABASE (GARANTE COMPATIBILIDADE DE SCHEMA)
// ─────────────────────────────────────────────────────────────────────────────
function hydrateAluno(row: any) {
  let extras: any = {};
  if (typeof row?.observacoes === 'string' && row.observacoes.trim().startsWith('{')) {
    try { extras = JSON.parse(row.observacoes); } catch { extras = {}; }
  }
  return {
    ...row,
    foto_url: row?.foto_url || extras.foto_url || '',
    genero: row?.genero || extras.genero || 'M',
    naturalidade: row?.naturalidade || extras.naturalidade || '',
    nacionalidade: row?.nacionalidade || extras.nacionalidade || 'Angolana',
    morada: row?.morada || extras.morada || '',
    grupo_sanguineo: row?.grupo_sanguineo || extras.grupo_sanguineo || 'O+',
    encarregado_nif: row?.encarregado_nif || extras.encarregado_nif || '',
    encarregado_email: row?.encarregado_email || extras.encarregado_email || '',
    encarregado_parentesco: row?.encarregado_parentesco || extras.encarregado_parentesco || 'Pai / Mãe',
    encarregado_profissao: row?.encarregado_profissao || extras.encarregado_profissao || '',
    doc_bi_url: extras.doc_bi_url || '',
    doc_certificado_url: extras.doc_certificado_url || '',
    historico_medico: row?.historico_medico ?? extras.historico_medico ?? (typeof row?.observacoes === 'string' && !row.observacoes.trim().startsWith('{') ? row.observacoes : ''),
    status: row?.status || row?.estado || 'ativo',
    valor_propina: Number(row?.valor_propina || 0)
  };
}

function hydrateProfessor(row: any) {
  const arr: string[] = Array.isArray(row?.disciplinas) ? row.disciplinas : [];
  const ibanTag = arr.find(x => typeof x === 'string' && x.startsWith('IBAN:'));
  const chTag = arr.find(x => typeof x === 'string' && x.startsWith('CH:'));
  const fotoTag = arr.find(x => typeof x === 'string' && x.startsWith('FOTO:'));
  return {
    ...row,
    bi_numero: row?.bi_numero || row?.bi || '',
    iban: row?.iban || (ibanTag ? ibanTag.slice(5) : ''),
    carga_horaria: row?.carga_horaria !== undefined ? Number(row.carga_horaria) : (chTag ? Number(chTag.slice(3)) : 0),
    foto_url: row?.foto_url || (fotoTag ? fotoTag.slice(5) : ''),
    salario: Number(row?.salario || 0)
  };
}

function hydrateNota(row: any) {
  const mac = Number(row?.mac || 0);
  const npp = Number(row?.npp || 0);
  const npt = Number(row?.npt || 0);
  const mt = row?.mt !== undefined && row?.mt !== null ? Number(row.mt) : (row?.nota !== undefined && row?.nota !== null ? Number(row.nota) : Math.round(((mac + npp + npt) / 3) * 10) / 10);
  const autoStatus = mt >= 10 ? 'Aprovado' : mt >= 7 ? 'Recurso' : 'Reprovado';
  return { ...row, mac, npp, npt, mt, status: row?.status || autoStatus };
}

function hydratePropina(row: any) {
  const valorBase = Number(row?.valor_base ?? row?.valor ?? 0);
  const multa = Number(row?.multa || 0);
  const desconto = Number(row?.desconto || 0);
  const valorFinal = Number(row?.valor_final ?? row?.valor ?? Math.max(0, valorBase + multa - desconto));
  return { ...row, valor_base: valorBase, multa, desconto, valor_final: valorFinal, status: row?.status || (row?.pago ? 'pago' : 'pendente') };
}

function sanitizeEscolaPayload(tableName: string, item: any, eid: string, alunosList: any[], turmasList: any[]) {
  const alunoId = item.aluno_id || alunosList.find(a => (a.nome || '').toLowerCase() === (item.aluno_nome || '').toLowerCase())?.id || null;
  const base = { id: item.id, empresa_id: eid };

  switch (tableName) {
    case 'escola_alunos': {
      const turmaMatch = turmasList.find(t => (t.nome || '').toLowerCase() === (item.turma || '').toLowerCase());
      return {
        ...base,
        matricula: item.matricula,
        numero: item.matricula,
        nome: item.nome,
        nif: item.nif || null,
        bi_numero: item.bi_numero || null,
        data_nascimento: item.data_nascimento || null,
        classe: item.classe,
        turma: item.turma || null,
        turma_id: turmaMatch?.id || item.turma_id || null,
        turno: item.turno || 'Manhã',
        curso: item.curso || 'Ensino Geral',
        valor_propina: Number(item.valor_propina || 0),
        encarregado: item.encarregado || null,
        encarregado_tel: item.encarregado_tel || null,
        encarregado_email: item.encarregado_email || null,
        morada: item.morada || null,
        genero: item.genero || 'M',
        telefone: item.encarregado_tel || null,
        status: item.status || 'ativo',
        estado: item.status || 'ativo',
        data_matricula: item.data_matricula || null,
        observacoes: JSON.stringify({
          foto_url: item.foto_url || '',
          naturalidade: item.naturalidade || '',
          nacionalidade: item.nacionalidade || 'Angolana',
          historico_medico: item.historico_medico || '',
          grupo_sanguineo: item.grupo_sanguineo || 'O+',
          encarregado_nif: item.encarregado_nif || '',
          encarregado_email: item.encarregado_email || '',
          encarregado_parentesco: item.encarregado_parentesco || 'Pai / Mãe',
          encarregado_profissao: item.encarregado_profissao || '',
          doc_bi_url: item.doc_bi_url || '',
          doc_certificado_url: item.doc_certificado_url || ''
        })
      };
    }
    case 'escola_professores':
      return {
        ...base,
        nome: item.nome,
        nif: item.nif || null,
        bi_numero: item.bi_numero || null,
        bi: item.bi_numero || null,
        disciplina: item.disciplina,
        disciplinas: [
          item.disciplina,
          item.iban ? `IBAN:${item.iban}` : '',
          item.carga_horaria ? `CH:${item.carga_horaria}` : '',
          item.foto_url ? `FOTO:${item.foto_url}` : ''
        ].filter(Boolean),
        grau_academico: item.grau_academico || 'Licenciado',
        contrato: item.contrato || 'Efetivo',
        salario: Number(item.salario || 0),
        telefone: item.telefone || null,
        email: item.email || null,
        status: item.status || 'ativo'
      };
    case 'escola_turmas':
      return {
        ...base,
        nome: item.nome,
        classe: item.classe,
        nivel: item.classe,
        sala: item.sala || null,
        turno: item.turno || 'Manhã',
        diretor_nome: item.diretor_nome || null,
        vagas: Number(item.vagas || 40),
        inscritos: Number(item.inscritos || 0),
        ano_lectivo: item.ano_lectivo || String(new Date().getFullYear())
      };
    case 'escola_propinas':
      return {
        ...base,
        aluno_id: alunoId,
        aluno_nome: item.aluno_nome,
        mes: item.mes,
        ano_lectivo: item.ano_lectivo || String(new Date().getFullYear()),
        valor_base: Number(item.valor_base || 0),
        multa: Number(item.multa || 0),
        desconto: Number(item.desconto || 0),
        valor_final: Number(item.valor_final || 0),
        valor: Number(item.valor_final || 0),
        pago: item.status === 'pago',
        status: item.status || 'pago',
        data_pagamento: item.data_pagamento || null,
        metodo: item.metodo || null,
        recibo_n: item.recibo_n || null
      };
    case 'escola_notas':
      return {
        ...base,
        aluno_id: alunoId,
        aluno_nome: item.aluno_nome,
        disciplina: item.disciplina,
        trimestre: item.trimestre,
        ano_lectivo: item.ano_lectivo || String(new Date().getFullYear()),
        mac: Number(item.mac || 0),
        npp: Number(item.npp || 0),
        npt: Number(item.npt || 0),
        mt: Number(item.mt || 0),
        nota: Number(item.mt || 0),
        status: item.status || (Number(item.mt || 0) >= 10 ? 'Aprovado' : 'Recurso')
      };
    case 'escola_documentos_secretaria':
      return {
        ...base,
        aluno_id: alunoId,
        aluno_nome: item.aluno_nome,
        tipo_documento: item.tipo_documento,
        tipo: item.tipo_documento,
        numero_documento: item.numero_documento,
        data_emissao: item.data_emissao || null,
        finalidade: item.finalidade || null
      };
    case 'escola_disciplina':
      return {
        ...base,
        aluno_id: alunoId,
        aluno_nome: item.aluno_nome,
        turma: item.turma,
        nome: item.tipo_registo || item.aluno_nome,
        tipo_registo: item.tipo_registo,
        data_ocorrencia: item.data_ocorrencia || null,
        justificada: Boolean(item.justificada),
        descricao: item.descricao,
        medidas_tomadas: item.medidas_tomadas || null
      };
    case 'escola_biblioteca':
      return {
        ...base,
        titulo: item.titulo,
        autor: item.autor,
        isbn: item.isbn || null,
        categoria: item.categoria || 'Didático',
        quantidade: Number(item.quantidade || 1),
        emprestados: Number(item.emprestados || 0),
        status: item.status || 'Disponível'
      };
    case 'escola_transporte':
      return {
        ...base,
        nome: item.nome,
        rota: item.nome,
        motorista: item.motorista,
        telefone: item.telefone || null,
        viatura: item.viatura,
        veiculo: item.viatura,
        capacidade: Number(item.capacidade || 30),
        alunos_inscritos: Number(item.alunos_inscritos || 0),
        valor_mensal: Number(item.valor_mensal || 0),
        status: item.status || 'Em Rota'
      };
    default:
      return { ...item, empresa_id: eid };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// TIPOS E HELPER DE MOEDA
// ─────────────────────────────────────────────────────────────────────────────
export interface SchoolInvoiceRequest {
  alunoId?: string;
  alunoNome: string;
  matricula?: string;
  encarregadoNome: string;
  encarregadoNif: string;
  encarregadoTel?: string;
  propinaIds: string[];
  items: Array<{
    description: string;
    quantity: number;
    unit_price: number;
    total: number;
    propinaId?: string;
  }>;
  totalValor: number;
}

interface SchoolModuleProps {
  empresaId?: string;
  user?: any;
  companyData?: any;
  onNavigate?: (tab: string) => void;
  onEmitirFatura?: (payload?: SchoolInvoiceRequest) => void;
  onPaymentRecorded?: () => void;
  caixas?: any[];
  issuedDocuments?: any[];
}

const fmtAOA = (v: number) => (v || 0).toLocaleString('pt-AO', { style: 'currency', currency: 'AOA', minimumFractionDigits: 0 });

// Helper de requisições REST API Autenticadas (Fallback multi-tenant com Service Role)
async function apiFetch(url: string) { return fetchJson(url); }
async function apiPost(url: string, body: any) {
  return fetchJson(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
async function apiPut(url: string, body: any) {
  return fetchJson(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}
async function apiDelete(url: string) {
  return fetchJson(url, { method: 'DELETE' });
}

type TabType =
  | 'dashboard'
  | 'alunos'
  | 'professores'
  | 'turmas'
  | 'propinas'
  | 'notas'
  | 'secretaria'
  | 'disciplina'
  | 'biblioteca'
  | 'transporte'
  | 'relatorios'
  | ExtendedSchoolTabId
  | ExtraSchoolTabId;

const TABS: {
  id: TabType;
  label: string;
  icon: any;
  description: string;
  iconBoxClass: string;
  cardClass: string;
}[] = [
  { id: 'dashboard', label: 'Resumo Geral', icon: LayoutDashboard, description: 'Visão geral e painéis da instituição', iconBoxClass: 'bg-blue-100 text-blue-700', cardClass: 'border-blue-100 hover:border-blue-400 hover:bg-blue-50/40' },
  { id: 'candidaturas', label: 'Candidaturas & Admissões', icon: UserPlus, description: 'Seleção, testes e matrícula de candidatos', iconBoxClass: 'bg-indigo-100 text-indigo-700', cardClass: 'border-indigo-100 hover:border-indigo-400 hover:bg-indigo-50/40' },
  { id: 'alunos', label: 'Alunos / Matrículas', icon: Users, description: 'Ficha completa, fotos e cartões escolares', iconBoxClass: 'bg-blue-100 text-blue-700', cardClass: 'border-blue-100 hover:border-blue-400 hover:bg-blue-50/40' },
  { id: 'portal_encarregados', label: 'Portal Encarregados', icon: UserCheck, description: 'Notas, faltas, propinas e recibos', iconBoxClass: 'bg-teal-100 text-teal-700', cardClass: 'border-teal-100 hover:border-teal-400 hover:bg-teal-50/40' },
  { id: 'gestao_documental', label: 'Gestão Documental', icon: FolderOpen, description: 'Arquivo digital, fotos e docs em falta', iconBoxClass: 'bg-amber-100 text-amber-700', cardClass: 'border-amber-100 hover:border-amber-400 hover:bg-amber-50/40' },
  { id: 'pedagogica', label: 'Gestão Pedagógica', icon: BookCopy, description: 'Currículos, planos de aula, datas e exames', iconBoxClass: 'bg-violet-100 text-violet-700', cardClass: 'border-violet-100 hover:border-violet-400 hover:bg-violet-50/40' },
  { id: 'turmas', label: 'Turmas & Horários', icon: Calendar, description: 'Salas de aula, turnos e vagas', iconBoxClass: 'bg-purple-100 text-purple-700', cardClass: 'border-purple-100 hover:border-purple-400 hover:bg-purple-50/40' },
  { id: 'professores', label: 'Professores & Desempenho', icon: BookOpen, description: 'Corpo docente, avaliações e desempenho', iconBoxClass: 'bg-orange-100 text-orange-700', cardClass: 'border-orange-100 hover:border-orange-400 hover:bg-orange-50/40' },
  { id: 'notas', label: 'Pautas, Provas & Avaliações', icon: FileText, description: 'Aprovados, reprovados, recurso e datas', iconBoxClass: 'bg-cyan-100 text-cyan-700', cardClass: 'border-cyan-100 hover:border-cyan-400 hover:bg-cyan-50/40' },
  { id: 'elearning', label: 'Ensino Digital (E-learning)', icon: Monitor, description: 'Salas virtuais, materiais e testes online', iconBoxClass: 'bg-sky-100 text-sky-700', cardClass: 'border-sky-100 hover:border-sky-400 hover:bg-sky-50/40' },
  { id: 'projetos', label: 'Projetos & Atividades', icon: FolderKanban, description: 'Projetos escolares, feiras e eventos', iconBoxClass: 'bg-fuchsia-100 text-fuchsia-700', cardClass: 'border-fuchsia-100 hover:border-fuchsia-400 hover:bg-fuchsia-50/40' },
  { id: 'disciplina', label: 'Comportamento & Faltas', icon: ShieldAlert, description: 'Faltas justificadas/injustificadas e conduta', iconBoxClass: 'bg-rose-100 text-rose-700', cardClass: 'border-rose-100 hover:border-rose-400 hover:bg-rose-50/40' },
  { id: 'propinas', label: 'Tesouraria & Propinas', icon: Wallet, description: 'Cobrança de mensalidades e recibos', iconBoxClass: 'bg-emerald-100 text-emerald-700', cardClass: 'border-emerald-100 hover:border-emerald-400 hover:bg-emerald-50/40' },
  { id: 'cantina', label: 'Cantina & Alimentação', icon: Utensils, description: 'Refeições, planos e integração com Stock', iconBoxClass: 'bg-lime-100 text-lime-700', cardClass: 'border-lime-100 hover:border-lime-400 hover:bg-lime-50/40' },
  { id: 'relatorios', label: 'Mapas & Relatórios (Excel/PDF)', icon: Printer, description: 'Aprovados, professores, faltas e impressão A4', iconBoxClass: 'bg-indigo-100 text-indigo-700', cardClass: 'border-indigo-100 hover:border-indigo-400 hover:bg-indigo-50/40' },
  { id: 'secretaria', label: 'Secretaria Digital', icon: FileCheck, description: 'Declarações, certificados e transferências', iconBoxClass: 'bg-slate-100 text-slate-700', cardClass: 'border-slate-200 hover:border-slate-400 hover:bg-slate-50/60' },
  { id: 'comunicacao', label: 'Anúncios & Notificações', icon: MessageSquare, description: 'Anúncios, comunicados e notificações', iconBoxClass: 'bg-pink-100 text-pink-700', cardClass: 'border-pink-100 hover:border-pink-400 hover:bg-pink-50/40' },
  { id: 'seguranca', label: 'Seguranças & Portaria', icon: Shield, description: 'Registo de seguranças, turnos e rondas', iconBoxClass: 'bg-slate-200 text-slate-800', cardClass: 'border-slate-200 hover:border-slate-400 hover:bg-slate-50/60' },
  { id: 'administracao', label: 'Administração & Logotipo', icon: Building2, description: 'Área administrativa, logotipo e património', iconBoxClass: 'bg-sky-100 text-sky-800', cardClass: 'border-sky-200 hover:border-sky-400 hover:bg-sky-50/40' },
  { id: 'biblioteca', label: 'Biblioteca', icon: Library, description: 'Acervo bibliográfico e empréstimos', iconBoxClass: 'bg-yellow-100 text-yellow-700', cardClass: 'border-yellow-100 hover:border-yellow-400 hover:bg-yellow-50/40' },
  { id: 'transporte', label: 'Transporte & Frota', icon: Truck, description: 'Rotas escolares, viaturas e mensalidades', iconBoxClass: 'bg-red-100 text-red-700', cardClass: 'border-red-100 hover:border-red-400 hover:bg-red-50/40' },
];

const Field = ({ label, children, half }: { label: string; children: React.ReactNode; half?: boolean }) => (
  <div className={half ? 'col-span-1' : 'col-span-2'}>
    <label className="block text-[10px] font-black text-zinc-500 uppercase tracking-wider mb-1.5">{label}</label>
    {children}
  </div>
);

const Input = (props: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input {...props} className="w-full border border-zinc-300 bg-white p-2.5 text-xs font-bold focus:outline-none focus:border-blue-900 focus:ring-1 focus:ring-blue-900 transition-all rounded-xs" />
);

const Select = ({ children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { children: React.ReactNode }) => (
  <select {...props} className="w-full border border-zinc-300 bg-white p-2.5 text-xs font-bold focus:outline-none focus:border-blue-900 focus:ring-1 focus:ring-blue-900 transition-all rounded-xs">
    {children}
  </select>
);

// ─────────────────────────────────────────────────────────────────────────────
// COMPONENTE PRINCIPAL
// ─────────────────────────────────────────────────────────────────────────────
export default function SchoolModule({ empresaId, user, companyData, onNavigate, onEmitirFatura, onPaymentRecorded, caixas = [], issuedDocuments = [] }: SchoolModuleProps) {
  const { user: authUser } = useAuth();
  const activeUser = user || authUser;
  const [activeTab, setActiveTab] = useState<TabType>('dashboard');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [supabaseConnected, setSupabaseConnected] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const eid = empresaId || companyData?.id || activeUser?.empresa_id || activeUser?.company_id || '';

  // MODAIS DE CADASTRO
  const [showAlunoModal, setShowAlunoModal] = useState(false);
  const [showProfessorModal, setShowProfessorModal] = useState(false);
  const [showTurmaModal, setShowTurmaModal] = useState(false);
  const [showPropinaModal, setShowPropinaModal] = useState(false);
  const [showNotaModal, setShowNotaModal] = useState(false);
  const [showSecretariaModal, setShowSecretariaModal] = useState(false);
  const [showDisciplinaModal, setShowDisciplinaModal] = useState(false);
  const [showLivroModal, setShowLivroModal] = useState(false);
  const [showRotaModal, setShowRotaModal] = useState(false);

  // FLUXO DE FATURAÇÃO ESCOLAR & FICHA FINANCEIRA + RECIBO
  const [fichaFinanceira, setFichaFinanceira] = useState<any[]>([]);
  const [showEmitirFaturaModal, setShowEmitirFaturaModal] = useState(false);
  const [faturaTargetAlunoId, setFaturaTargetAlunoId] = useState<string>('');
  const [faturaEncarregadoNome, setFaturaEncarregadoNome] = useState('');
  const [faturaEncarregadoNif, setFaturaEncarregadoNif] = useState('');
  const [faturaEncarregadoTel, setFaturaEncarregadoTel] = useState('');
  const [faturaServices, setFaturaServices] = useState<Array<{ key: string; label: string; quantity: number; unit_price: number; selected: boolean; propinaId?: string }>>([]);
  const [customServiceDesc, setCustomServiceDesc] = useState('');
  const [customServicePrice, setCustomServicePrice] = useState('');
  const [fichaFinanceiraAluno, setFichaFinanceiraAluno] = useState<any | null>(null);
  const [reciboModalData, setReciboModalData] = useState<any | null>(null);
  const [propinaSelectedAlunoNome, setPropinaSelectedAlunoNome] = useState<string>('');
  const [propinaLinkedFaturaRef, setPropinaLinkedFaturaRef] = useState<string>('');

  // ITEM EM EDIÇÃO (NULO INDICA NOVO CADASTRO EM BRANCO)
  const [editingItem, setEditingItem] = useState<any>(null);

  // PÁGINA DE RELATÓRIO INTERATIVO E FILTROS
  const [activeReportModal, setActiveReportModal] = useState<string | null>(null);
  const [reportTurmaFilter, setReportTurmaFilter] = useState<string>('Todas');
  const [reportMesFilter, setReportMesFilter] = useState<string>('Todos');
  const [reportTrimestreFilter, setReportTrimestreFilter] = useState<string>('Todos');
  const [reportSituacaoFilter, setReportSituacaoFilter] = useState<string>('Todos');
  const [reportDisciplinaFilter, setReportDisciplinaFilter] = useState<string>('Todas');
  const [selectedReportAlunoNome, setSelectedReportAlunoNome] = useState<string>('');
  const [cartaoEstudanteAluno, setCartaoEstudanteAluno] = useState<any>(null);

  // ESTADOS EXTRAS (REGISTOS ESTENDIDOS, IDENTIDADE INSTITUCIONAL, FOTOS & DESEMPENHO DOCENTE)
  const [extRows, setExtRows] = useState<any[]>([]);
  const [institutionOverride, setInstitutionOverride] = useState<SchoolInstitutionInfo | null>(null);
  const [alunoPhotoPreview, setAlunoPhotoPreview] = useState<string>('');
  const [alunoDocBiFile, setAlunoDocBiFile] = useState<File | null>(null);
  const [alunoDocCertFile, setAlunoDocCertFile] = useState<File | null>(null);
  const [showProfEvalModal, setShowProfEvalModal] = useState<any | null>(null);
  const [profEvalForm, setProfEvalForm] = useState({
    periodo: '2026 - 1º Trimestre',
    pontualidade: '16',
    dominio_pedagogico: '16',
    cumprimento_planos: '16',
    relacionamento: '17',
    observacoes: ''
  });

  // ESTADOS REAIS CARREGADOS DO SUPABASE (SEM REGISTOS FICTÍCIOS)
  const [alunos, setAlunos] = useState<any[]>([]);
  const [professores, setProfessores] = useState<any[]>([]);
  const [turmas, setTurmas] = useState<any[]>([]);
  const [propinas, setPropinas] = useState<any[]>([]);
  const [notas, setNotas] = useState<any[]>([]);
  const [documentos, setDocumentos] = useState<any[]>([]);
  const [disciplina, setDisciplina] = useState<any[]>([]);
  const [livros, setLivros] = useState<any[]>([]);
  const [rotas, setRotas] = useState<any[]>([]);

  const parseSchoolExtRow = (row: any) => {
    let parsed: any = {};
    if (typeof row?.descricao === 'string' && row.descricao.trim().startsWith('{')) {
      try { parsed = JSON.parse(row.descricao); } catch { parsed = {}; }
    }
    return {
      ...parsed,
      id: row.id,
      empresa_id: row.empresa_id,
      _tipo: row.tipo,
      _titulo: row.titulo_documento || '',
      _nome: row.nome || '',
      _url: row.arquivo_url || row.url || parsed.foto_url || parsed.imagem_url || parsed.url || '',
      created_at: row.created_at
    };
  };

  const institutionInfo: SchoolInstitutionInfo = useMemo(() => {
    // Isolamento total: nunca utilizar logotipo/configuração de outra empresa ou cache global
    return {
      nome: institutionOverride?.nome || companyData?.nome_empresa || companyData?.name || activeUser?.empresa_nome || 'INSTITUIÇÃO ESCOLAR',
      nif: institutionOverride?.nif || companyData?.nif || activeUser?.empresa_nif || '—',
      endereco: institutionOverride?.endereco || (companyData?.endereco || companyData?.morada) || (companyData?.municipio ? `${companyData.municipio}, ${companyData?.provincia || 'Angola'}` : (companyData?.provincia || 'Angola')),
      telefone: institutionOverride?.telefone || companyData?.telefone || '',
      email: institutionOverride?.email || companyData?.email || '',
      logo_url: institutionOverride?.logo_url || companyData?.logo_url || companyData?.logotipo || companyData?.logo || '',
      cor_primaria: institutionOverride?.cor_primaria || companyData?.cor_primaria || '#003366',
      cor_secundaria: institutionOverride?.cor_secundaria || companyData?.cor_secundaria || '#0ea5e9',
      cabecalho: institutionOverride?.cabecalho || '',
      rodape: institutionOverride?.rodape || companyData?.texto_rodape || '',
      mostrar_logo: institutionOverride?.mostrar_logo !== false,
      mostrar_cabecalho: institutionOverride?.mostrar_cabecalho !== false,
      mostrar_rodape: institutionOverride?.mostrar_rodape !== false,
    };
  }, [institutionOverride, companyData, activeUser]);

  // Limpar estados escolares quando troca a empresa autenticada
  useEffect(() => {
    setInstitutionOverride(null);
    setExtRows([]);
    setAlunos([]);
    setProfessores([]);
    setTurmas([]);
    setPropinas([]);
    setNotas([]);
    setDocumentos([]);
    setDisciplina([]);
    setLivros([]);
    setRotas([]);
    setFichaFinanceira([]);
    setCartaoEstudanteAluno(null);
  }, [eid]);

  // ─────────────────────────────────────────────────────────────────────────
  // FETCH DE SUPABASE E REST API BACKEND (/api/school/all)
  // ─────────────────────────────────────────────────────────────────────────
  const fetchAllData = useCallback(async () => {
    if (!eid) {
      setSupabaseConnected(false);
      return;
    }
    setLoading(true);
    setDbError(null);
    let sbSuccess = false;
    const errorsFound: string[] = [];

    try {
      if (supabase && (supabase as any).from) {
        const [
          { data: sbAlunos, error: e1 },
          { data: sbProfs, error: e2 },
          { data: sbTurmas, error: e3 },
          { data: sbPropinas, error: e4 },
          { data: sbNotas, error: e5 },
          { data: sbDocs, error: e6 },
          { data: sbDisc, error: e7 },
          { data: sbLivros, error: e8 },
          { data: sbRotas, error: e9 },
          { data: sbFichas, error: e10 },
          { data: sbExt, error: e11 },
          { data: sbInst },
          { data: sbGfx }
        ] = await Promise.all([
          supabase.from('escola_alunos').select('*').eq('empresa_id', eid).order('created_at', { ascending: false }),
          supabase.from('escola_professores').select('*').eq('empresa_id', eid).order('created_at', { ascending: false }),
          supabase.from('escola_turmas').select('*').eq('empresa_id', eid).order('created_at', { ascending: false }),
          supabase.from('escola_propinas').select('*').eq('empresa_id', eid).order('created_at', { ascending: false }),
          supabase.from('escola_notas').select('*').eq('empresa_id', eid).order('created_at', { ascending: false }),
          supabase.from('escola_documentos_secretaria').select('*').eq('empresa_id', eid).order('created_at', { ascending: false }),
          supabase.from('escola_disciplina').select('*').eq('empresa_id', eid).order('created_at', { ascending: false }),
          supabase.from('escola_biblioteca').select('*').eq('empresa_id', eid).order('created_at', { ascending: false }),
          supabase.from('escola_transporte').select('*').eq('empresa_id', eid).order('created_at', { ascending: false }),
          supabase.from('documentos_empresa').select('*').eq('empresa_id', eid).eq('tipo', 'escola_ficha_financeira').order('created_at', { ascending: false }),
          supabase.from('documentos_empresa').select('*').eq('empresa_id', eid).like('tipo', 'escola_%').order('created_at', { ascending: false }),
          supabase.from('empresas').select('id,nome_empresa,nome,nif,email,telefone,endereco,morada,municipio,provincia,pais,logo_url,header_image_url,footer_image_url,cor_primaria,cor_secundaria,texto_rodape').eq('id', eid).maybeSingle(),
          supabase.from('configuracoes_graficas').select('*').eq('empresa_id', eid).eq('ativo', true).order('created_at', { ascending: false }).limit(1)
        ]);

        if (!e1 && sbAlunos) { setAlunos(sbAlunos.map(hydrateAluno)); sbSuccess = true; } else if (e1) errorsFound.push(`Alunos: ${e1.message}`);
        if (!e2 && sbProfs) { setProfessores(sbProfs.map(hydrateProfessor)); sbSuccess = true; } else if (e2) errorsFound.push(`Professores: ${e2.message}`);
        if (!e3 && sbTurmas) { setTurmas(sbTurmas); sbSuccess = true; } else if (e3) errorsFound.push(`Turmas: ${e3.message}`);
        if (!e4 && sbPropinas) { setPropinas(sbPropinas.map(hydratePropina)); sbSuccess = true; } else if (e4) errorsFound.push(`Propinas: ${e4.message}`);
        if (!e5 && sbNotas) { setNotas(sbNotas.map(hydrateNota)); sbSuccess = true; } else if (e5) errorsFound.push(`Notas: ${e5.message}`);
        if (!e6 && sbDocs) { setDocumentos(sbDocs); sbSuccess = true; } else if (e6) errorsFound.push(`Secretaria: ${e6.message}`);
        if (!e7 && sbDisc) { setDisciplina(sbDisc); sbSuccess = true; } else if (e7) errorsFound.push(`Disciplina: ${e7.message}`);
        if (!e8 && sbLivros) { setLivros(sbLivros); sbSuccess = true; } else if (e8) errorsFound.push(`Biblioteca: ${e8.message}`);
        if (!e9 && sbRotas) { setRotas(sbRotas); sbSuccess = true; } else if (e9) errorsFound.push(`Transporte: ${e9.message}`);
        if (!e10 && sbFichas) {
          setFichaFinanceira(sbFichas.map((row: any) => {
            let meta: any = {};
            try {
              const rawStr = typeof row.descricao === 'string' ? row.descricao : '';
              if (rawStr.trim().startsWith('{')) meta = JSON.parse(rawStr);
            } catch {}
            return { ...row, ...meta, db_id: row.id };
          }));
        }
        if (!e11 && sbExt) setExtRows(sbExt.map(parseSchoolExtRow));
        const gfxRow = Array.isArray(sbGfx) && sbGfx[0] ? sbGfx[0] : null;
        if (sbInst || gfxRow) {
          setInstitutionOverride({
            nome: sbInst?.nome_empresa || sbInst?.nome || undefined,
            nif: sbInst?.nif || undefined,
            email: sbInst?.email || undefined,
            telefone: sbInst?.telefone || undefined,
            endereco: sbInst?.endereco || sbInst?.morada || undefined,
            logo_url: sbInst?.logo_url || gfxRow?.logo_url || gfxRow?.logotipo || undefined,
            cor_primaria: gfxRow?.cor_primaria || sbInst?.cor_primaria || undefined,
            cor_secundaria: gfxRow?.cor_secundaria || sbInst?.cor_secundaria || undefined,
            cabecalho: gfxRow?.cabecalho || undefined,
            rodape: gfxRow?.rodape || sbInst?.texto_rodape || undefined,
            mostrar_logo: gfxRow?.mostrar_logo !== undefined ? Boolean(gfxRow.mostrar_logo) : true,
            mostrar_cabecalho: gfxRow?.mostrar_cabecalho !== undefined ? Boolean(gfxRow.mostrar_cabecalho) : true,
            mostrar_rodape: gfxRow?.mostrar_rodape !== undefined ? Boolean(gfxRow.mostrar_rodape) : true,
          });
        }
      }
    } catch (e: any) {
      errorsFound.push(e?.message || 'Erro de ligação Supabase');
    }

    // Se qualquer tabela falhou via RLS no cliente, buscar via /api/school/all (Service Role Autenticado)
    if (!sbSuccess || errorsFound.length > 0) {
      try {
        const batch = await apiFetch(`/api/school/all?empresa_id=${encodeURIComponent(eid)}`);
        if (batch && typeof batch === 'object' && !batch.error) {
          if (Array.isArray(batch.alunos)) setAlunos(batch.alunos.map(hydrateAluno));
          if (Array.isArray(batch.professores)) setProfessores(batch.professores.map(hydrateProfessor));
          if (Array.isArray(batch.turmas)) setTurmas(batch.turmas);
          if (Array.isArray(batch.propinas)) setPropinas(batch.propinas.map(hydratePropina));
          if (Array.isArray(batch.notas)) setNotas(batch.notas.map(hydrateNota));
          if (Array.isArray(batch.secretaria)) setDocumentos(batch.secretaria);
          if (Array.isArray(batch.disciplina)) setDisciplina(batch.disciplina);
          if (Array.isArray(batch.biblioteca)) setLivros(batch.biblioteca);
          if (Array.isArray(batch.transporte)) setRotas(batch.transporte);
          if (Array.isArray(batch.extDocs)) {
            setExtRows(batch.extDocs.map(parseSchoolExtRow));
            const fichasOnly = batch.extDocs.filter((d: any) => d.tipo === 'escola_ficha_financeira');
            setFichaFinanceira(fichasOnly.map((row: any) => {
              let meta: any = {};
              try {
                const rawStr = typeof row.descricao === 'string' ? row.descricao : '';
                if (rawStr.trim().startsWith('{')) meta = JSON.parse(rawStr);
              } catch {}
              return { ...row, ...meta, db_id: row.id };
            }));
          }
          if (batch.institution) {
            setInstitutionOverride({
              nome: batch.institution.nome_empresa || batch.institution.nome || undefined,
              nif: batch.institution.nif || undefined,
              email: batch.institution.email || undefined,
              telefone: batch.institution.telefone || undefined,
              endereco: batch.institution.endereco || batch.institution.morada || undefined,
              logo_url: batch.institution.logo_url || undefined,
              cor_primaria: batch.institution.cor_primaria || undefined,
              cor_secundaria: batch.institution.cor_secundaria || undefined,
              cabecalho: batch.institution.cabecalho || undefined,
              rodape: batch.institution.rodape || undefined,
              mostrar_logo: batch.institution.mostrar_logo !== undefined ? Boolean(batch.institution.mostrar_logo) : true,
              mostrar_cabecalho: batch.institution.mostrar_cabecalho !== undefined ? Boolean(batch.institution.mostrar_cabecalho) : true,
              mostrar_rodape: batch.institution.mostrar_rodape !== undefined ? Boolean(batch.institution.mostrar_rodape) : true,
            });
          }
          sbSuccess = true;
          errorsFound.length = 0;
        }
      } catch (apiErr: any) {
        if (errorsFound.length === 0) errorsFound.push(apiErr?.message || 'Falha API Escolar');
      }
    }

    if (errorsFound.length > 0) {
      console.error('[SchoolModule] Erros Supabase:', errorsFound);
      setDbError(errorsFound[0]);
    }
    setSupabaseConnected(sbSuccess && errorsFound.length === 0);
    setLoading(false);
  }, [eid]);

  useEffect(() => {
    fetchAllData();
  }, [fetchAllData]);

  const hydrateRowByTable = (tableName: string, row: any) => {
    if (tableName === 'escola_alunos') return hydrateAluno(row);
    if (tableName === 'escola_professores') return hydrateProfessor(row);
    if (tableName === 'escola_propinas') return hydratePropina(row);
    if (tableName === 'escola_notas') return hydrateNota(row);
    return row;
  };

  // SAVE E DELETE UNIFICADOS COM SUPABASE + VERIFICAÇÃO ESTRITA DE ERROS
  const handleSave = async (tableName: string, endpoint: string, item: any, setFn: React.Dispatch<React.SetStateAction<any[]>>): Promise<any | null> => {
    if (!eid) {
      toast.error('Empresa não identificada na sessão. Faça login novamente.');
      return null;
    }

    const isEdit = Boolean(editingItem?.id);
    const dbPayload = sanitizeEscolaPayload(tableName, item, eid, alunos, turmas);
    setSaving(true);

    try {
      let savedRow: any = null;
      let sbErr: any = null;

      if (supabase && (supabase as any).from) {
        const res = isEdit
          ? await supabase.from(tableName).update(dbPayload).eq('id', editingItem.id).eq('empresa_id', eid).select().single()
          : await supabase.from(tableName).insert(dbPayload).select().single();
        savedRow = res.data;
        sbErr = res.error;
      }

      if (sbErr || !savedRow) {
        try {
          const apiRow = isEdit
            ? await apiPut(`/api/school/${endpoint}/${editingItem.id}`, dbPayload)
            : await apiPost(`/api/school/${endpoint}`, dbPayload);
          savedRow = apiRow;
        } catch (apiErr: any) {
          const msg = sbErr?.message || apiErr?.message || 'Falha ao guardar registo na base de dados';
          console.error(`[SchoolModule] Erro ao guardar em ${tableName}:`, sbErr || apiErr);
          toast.error(`Erro ao guardar: ${msg}`);
          return null;
        }
      }

      const finalRow = hydrateRowByTable(tableName, { ...item, ...savedRow });
      setFn(prev => isEdit ? prev.map(x => x.id === editingItem.id ? finalRow : x) : [finalRow, ...prev]);
      setEditingItem(null);
      setSupabaseConnected(true);
      toast.success(isEdit ? 'Registo actualizado no Supabase!' : 'Guardado com sucesso no Supabase!');
      return finalRow;
    } catch (err: any) {
      console.error(`[SchoolModule] Excepção ao guardar em ${tableName}:`, err);
      toast.error(err?.message || 'Erro inesperado ao guardar no Supabase.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (tableName: string, endpoint: string, id: string, label: string, setFn: React.Dispatch<React.SetStateAction<any[]>>) => {
    if (!eid) {
      toast.error('Empresa não identificada.');
      return;
    }
    if (!window.confirm(`Confirma a eliminação permanente de "${label}"?`)) return;

    try {
      let sbErr: any = null;
      if (supabase && (supabase as any).from) {
        const { error } = await supabase.from(tableName).delete().eq('id', id).eq('empresa_id', eid);
        sbErr = error;
      }
      if (sbErr) {
        try {
          await apiDelete(`/api/school/${endpoint}/${id}`);
        } catch (apiErr: any) {
          toast.error(`Erro ao eliminar no Supabase: ${sbErr.message}`);
          return;
        }
      }
      setFn(prev => prev.filter(x => x.id !== id));
      toast.success(`"${label}" eliminado da base de dados.`);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao eliminar registo.');
    }
  };

  // EXPORTAR EXCEL CSV
  const handleExportCSV = (filename: string, rows: any[]) => {
    if (!rows || rows.length === 0) return alert('Sem dados para exportar.');
    const headers = Object.keys(rows[0]).join(';');
    const csvContent = [headers, ...rows.map(r => Object.values(r).map(v => `"${String(v).replace(/"/g, '""')}"`).join(';'))].join('\n');
    const blob = new Blob(["\ufeff" + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `${filename}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // AÇÕES DE REDIRECIONAMENTO E NAVEGAÇÃO RÁPIDA ENTRE ABAS
  const handleRedirectToPropinas = (alunoNome: string) => {
    setSearchTerm(alunoNome);
    setActiveTab('propinas');
  };
  const handleRedirectToNotas = (alunoNome: string) => {
    setSearchTerm(alunoNome);
    setActiveTab('notas');
  };
  const handleRedirectToSecretaria = (alunoNome: string) => {
    setSearchTerm(alunoNome);
    setActiveTab('secretaria');
  };

  // PASSO 1 & 2 DO FLUXO DE FATURAÇÃO ESCOLAR: LOCALIZAR ALUNO/ENCARREGADO E SELECIONAR SERVIÇOS
  const populateServicesForAluno = (aluno: any, propinaFocus?: any) => {
    const aName = (aluno?.nome || '').toLowerCase();
    const pendingPropinas = propinas.filter(p => (p.aluno_nome || '').toLowerCase() === aName && p.status !== 'pago');
    const itemsList: Array<{ key: string; label: string; quantity: number; unit_price: number; selected: boolean; propinaId?: string }> = [];

    pendingPropinas.forEach((p) => {
      const price = Number(p.valor_final ?? p.valor_base ?? aluno?.valor_propina ?? 0);
      itemsList.push({
        key: `propina-${p.id}`,
        label: `Propina Escolar — ${p.mes}/${p.ano_lectivo} (${aluno?.nome || p.aluno_nome})`,
        quantity: 1,
        unit_price: price,
        selected: propinaFocus ? propinaFocus.id === p.id : itemsList.length === 0,
        propinaId: p.id,
      });
    });

    if (propinaFocus && propinaFocus.status === 'pago') {
      itemsList.push({
        key: `propina-focus-${propinaFocus.id}`,
        label: `Propina Escolar — ${propinaFocus.mes}/${propinaFocus.ano_lectivo} (${aluno?.nome || propinaFocus.aluno_nome})`,
        quantity: 1,
        unit_price: Number(propinaFocus.valor_final ?? propinaFocus.valor_base ?? 0),
        selected: true,
        propinaId: propinaFocus.id,
      });
    }

    const basePropina = Number(aluno?.valor_propina || 35000);
    const curMes = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'][new Date().getMonth()];
    itemsList.push(
      {
        key: 'srv-propina-mensal',
        label: `Propina Mensal (${curMes}/${new Date().getFullYear()}) — ${aluno?.classe || 'Ensino Geral'}`,
        quantity: 1,
        unit_price: basePropina,
        selected: pendingPropinas.length === 0 && !propinaFocus,
      },
      {
        key: 'srv-matricula',
        label: `Matrícula / Confirmação de Inscrição — ${aluno?.nome || 'Aluno'}`,
        quantity: 1,
        unit_price: 15000,
        selected: false,
      },
      {
        key: 'srv-cartao',
        label: `Emissão de Cartão Digital de Estudante (${aluno?.matricula || 'QR'})`,
        quantity: 1,
        unit_price: 5000,
        selected: false,
      },
      {
        key: 'srv-declaracao',
        label: `Declaração Escolar / Certificado Académico`,
        quantity: 1,
        unit_price: 7500,
        selected: false,
      },
      {
        key: 'srv-transporte',
        label: `Mensalidade de Transporte Escolar`,
        quantity: 1,
        unit_price: Number(rotas[0]?.valor_mensal || 25000),
        selected: false,
      }
    );
    setFaturaServices(itemsList);
  };

  const openEmitirFaturaModal = (alunoOpt?: any, propinaOpt?: any) => {
    const targetAluno =
      alunoOpt ||
      (propinaOpt ? alunos.find(a => (a.nome || '').toLowerCase() === (propinaOpt.aluno_nome || '').toLowerCase()) : null) ||
      alunos[0] ||
      null;

    if (!targetAluno) {
      toast.error('Cadastre pelo menos um aluno antes de emitir uma fatura escolar.');
      return;
    }

    setFaturaTargetAlunoId(targetAluno.id);
    setFaturaEncarregadoNome(targetAluno.encarregado || targetAluno.nome || '');
    setFaturaEncarregadoNif(targetAluno.encarregado_nif || targetAluno.nif || '999999999');
    setFaturaEncarregadoTel(targetAluno.encarregado_tel || '');
    setCustomServiceDesc('');
    setCustomServicePrice('');
    populateServicesForAluno(targetAluno, propinaOpt);
    setShowEmitirFaturaModal(true);
  };

  const openPagamentoPropinaModal = (propinaRow?: any, alunoOpt?: any) => {
    if (propinaRow) {
      setEditingItem(propinaRow);
      setPropinaSelectedAlunoNome(propinaRow.aluno_nome || '');
      setPropinaLinkedFaturaRef(propinaRow.recibo_n && String(propinaRow.recibo_n).startsWith('FT') ? propinaRow.recibo_n : '');
    } else {
      const targetAlunoName = alunoOpt?.nome || alunos[0]?.nome || '';
      setEditingItem(null);
      setPropinaSelectedAlunoNome(targetAlunoName);
      setPropinaLinkedFaturaRef('');
    }
    setShowPropinaModal(true);
  };

  // CÁLCULO DE SALDO EM DÍVIDA E FICHA FINANCEIRA POR ALUNO
  const getAlunoFinancialSummary = useCallback((alunoNome: string) => {
    const norm = (alunoNome || '').trim().toLowerCase();
    const alunoProps = propinas.filter(p => (p.aluno_nome || '').trim().toLowerCase() === norm);
    const alunoFichas = fichaFinanceira.filter(f => (f.aluno_nome || '').trim().toLowerCase() === norm);
    const totalPagoPropinas = alunoProps.filter(p => p.status === 'pago').reduce((s, p) => s + Number(p.valor_final || 0), 0);
    const totalDividaPropinas = alunoProps.filter(p => p.status !== 'pago').reduce((s, p) => s + Number(p.valor_final || 0), 0);
    const totalDividaFichas = alunoFichas.filter(f => f.status !== 'pago').reduce((s, f) => s + Number(f.saldo_em_divida ?? f.total ?? 0), 0);
    return {
      propinas: alunoProps,
      fichas: alunoFichas,
      totalPago: totalPagoPropinas,
      saldoDivida: totalDividaPropinas > 0 ? totalDividaPropinas : totalDividaFichas,
    };
  }, [propinas, fichaFinanceira]);

  // CÁLCULOS REAIS DO DASHBOARD
  const totalAlunos = alunos.length;
  const alunosAtivos = alunos.filter(a => (a.status || 'ativo') === 'ativo').length;
  const alunosInativos = alunos.filter(a => a.status === 'inativo' || a.status === 'suspenso').length;
  const alunosTransferidos = alunos.filter(a => a.status === 'transferido').length;
  const totalProfessores = professores.length;
  const totalTurmas = turmas.length;
  const propinasPagas = propinas.filter(p => p.status === 'pago').reduce((s, p) => s + (Number(p.valor_final) || 0), 0);
  const propinasPendentes = propinas.filter(p => p.status !== 'pago').reduce((s, p) => s + (Number(p.valor_final) || 0), 0);

  return (
    <div className="space-y-0 min-h-screen bg-zinc-50/80 font-sans text-zinc-900">
      {dbError && (
        <div className="bg-amber-50 border-b border-amber-200 px-6 py-2.5 flex items-center justify-between text-xs text-amber-900">
          <span className="font-bold flex items-center gap-2"><AlertTriangle size={14} className="text-amber-600" /> Aviso de Ligação Supabase: {dbError}</span>
          <button type="button" onClick={fetchAllData} className="px-3 py-1 bg-amber-600 text-white font-black uppercase text-[10px] rounded-xs">Tentar Novamente</button>
        </div>
      )}
      {/* CABEÇALHO LEVE & BANNER ILUSTRATIVO */}
      <header className="bg-white px-6 py-4 border-b border-zinc-200 flex flex-col lg:flex-row justify-between items-stretch lg:items-center gap-4 no-print">
        <div className="flex items-center gap-3 shrink-0">
          {institutionInfo.logo_url ? (
            <img
              src={institutionInfo.logo_url}
              alt="Logo"
              className="h-10 w-auto object-contain border border-zinc-200 p-0.5 bg-white"
            />
          ) : (
            <div className="w-10 h-10 bg-[#003366] flex items-center justify-center shrink-0">
              <GraduationCap size={22} className="text-white" />
            </div>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-[#003366] tracking-tight">Gestão Escolar</h2>
              <span className={`px-2 py-0.5 text-[9px] font-bold uppercase flex items-center gap-1 ${supabaseConnected ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-700 border border-amber-200'}`}>
                {supabaseConnected ? <ShieldCheck size={11} /> : <ShieldAlert size={11} />}
                {supabaseConnected ? 'Supabase Conectado' : 'Modo API'}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500">{institutionInfo.nome} • NIF: {institutionInfo.nif} • Plataforma Académica Integrada</p>
          </div>
        </div>

        {activeTab === 'dashboard' ? (
          <div className="w-full lg:w-[560px] xl:w-[660px] h-[76px] overflow-hidden border border-[#003366]/20 shadow-xs bg-[#003366] shrink-0">
            <img
              src="/images/school-banner.svg"
              alt="Gestão Escolar - Educação e Organização Académica"
              className="w-full h-full object-cover object-center"
            />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <button onClick={fetchAllData} className="p-2 border border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 cursor-pointer" title="Recarregar dados">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            </button>
            <button onClick={() => openEmitirFaturaModal()} className="bg-emerald-600 text-white px-3 py-1.5 text-[10px] font-bold uppercase flex items-center gap-1.5 hover:bg-emerald-700 cursor-pointer">
              <FileText size={13} /> Emitir Fatura
            </button>
            <button onClick={() => { setActiveTab('relatorios'); }} className="bg-white border border-zinc-300 text-zinc-700 px-3 py-1.5 text-[10px] font-bold uppercase flex items-center gap-1.5 hover:bg-zinc-50 cursor-pointer">
              <Printer size={13} /> Relatórios
            </button>
            <button onClick={() => { setEditingItem(null); setAlunoPhotoPreview(''); setAlunoDocBiFile(null); setAlunoDocCertFile(null); setShowAlunoModal(true); }} className="bg-[#003366] text-white px-3.5 py-1.5 text-[10px] font-bold uppercase flex items-center gap-1.5 hover:bg-[#002244] cursor-pointer">
              <UserPlus size={13} /> Nova Matrícula
            </button>
          </div>
        )}
      </header>

      {/* NAVEGAÇÃO LEVE (IGUAL AO PAINEL DE RH - BOTÃO VOLTAR AO RESUMO GERAL) */}
      {activeTab !== 'dashboard' && (
        <div className="px-6 pt-3 flex items-center justify-between gap-3 no-print">
          <button
            onClick={() => setActiveTab('dashboard')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white hover:bg-[#003366] text-[#003366] hover:text-white text-[10px] font-bold uppercase tracking-wider border border-zinc-300 transition-colors"
          >
            <ArrowLeft size={12} /> Resumo Geral Gestão Escolar
          </button>
          <span className="text-[11px] font-bold uppercase text-[#003366]">
            {TABS.find(t => t.id === activeTab)?.label}
          </span>
        </div>
      )}

      {/* CONTEÚDO DAS ABAS */}
      <div className="p-6 space-y-5">
        <AnimatePresence mode="wait">
          <motion.div key={activeTab} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.15 }}>
            
            {/* 1. RESUMO GERAL LEVE, COM ESTILO, SEM GRÁFICO E CORES DIFERENTES POR SECÇÃO/BOTÃO */}
            {activeTab === 'dashboard' && (() => {
              const groups: {
                title: string;
                borderClass: string;
                headerTextClass: string;
                badgeClass: string;
                badgeLabel: string;
                ids: TabType[];
              }[] = [
                {
                  title: 'Admissões, Alunos & Encarregados',
                  borderClass: 'border-t-2 border-t-blue-600',
                  headerTextClass: 'text-blue-900',
                  badgeClass: 'bg-blue-50 text-blue-700 border-blue-200',
                  badgeLabel: 'Matrículas & Famílias',
                  ids: ['candidaturas', 'alunos', 'portal_encarregados', 'gestao_documental']
                },
                {
                  title: 'Gestão Pedagógica & Ensino Digital',
                  borderClass: 'border-t-2 border-t-violet-600',
                  headerTextClass: 'text-violet-900',
                  badgeClass: 'bg-violet-50 text-violet-700 border-violet-200',
                  badgeLabel: 'Académico & Projetos',
                  ids: ['pedagogica', 'turmas', 'professores', 'notas', 'elearning', 'projetos', 'disciplina']
                },
                {
                  title: 'Tesouraria, Cantina & Mapas',
                  borderClass: 'border-t-2 border-t-emerald-600',
                  headerTextClass: 'text-emerald-900',
                  badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                  badgeLabel: 'Financeiro & Relatórios',
                  ids: ['propinas', 'cantina', 'relatorios']
                },
                {
                  title: 'Secretaria, Administração & Segurança',
                  borderClass: 'border-t-2 border-t-amber-500',
                  headerTextClass: 'text-amber-900',
                  badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
                  badgeLabel: 'Institucional & Serviços',
                  ids: ['administracao', 'secretaria', 'comunicacao', 'seguranca', 'biblioteca', 'transporte']
                },
              ];

              const quickActions = [
                { label: 'Nova Matrícula', desc: 'Registar aluno', icon: UserPlus, iconCls: 'bg-indigo-100 text-indigo-700', btnCls: 'border-indigo-200/80 hover:border-indigo-400 hover:bg-indigo-50/50', action: () => { setEditingItem(null); setShowAlunoModal(true); } },
                { label: 'Emitir Fatura', desc: 'Faturar propina/serviço', icon: FileText, iconCls: 'bg-sky-100 text-sky-700', btnCls: 'border-sky-200/80 hover:border-sky-400 hover:bg-sky-50/50', action: () => openEmitirFaturaModal() },
                { label: 'Liquidar Propina', desc: 'Registar pagamento', icon: Wallet, iconCls: 'bg-emerald-100 text-emerald-700', btnCls: 'border-emerald-200/80 hover:border-emerald-400 hover:bg-emerald-50/50', action: () => openPagamentoPropinaModal() },
                { label: 'Emitir Documento', desc: 'Declaração / Certificado', icon: FileCheck, iconCls: 'bg-violet-100 text-violet-700', btnCls: 'border-violet-200/80 hover:border-violet-400 hover:bg-violet-50/50', action: () => { setEditingItem(null); setShowSecretariaModal(true); } },
                { label: 'Registar Falta', desc: 'Controlo disciplinar', icon: ShieldAlert, iconCls: 'bg-rose-100 text-rose-700', btnCls: 'border-rose-200/80 hover:border-rose-400 hover:bg-rose-50/50', action: () => { setEditingItem(null); setShowDisciplinaModal(true); } },
                { label: 'Recarregar Dados', desc: 'Sincronizar Supabase', icon: RefreshCw, iconCls: 'bg-amber-100 text-amber-700', btnCls: 'border-amber-200/80 hover:border-amber-400 hover:bg-amber-50/50', action: fetchAllData }
              ];

              return (
                <div className="space-y-4">
                  {/* KPIs Leves */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="bg-white border border-slate-200/90 rounded-xl p-4 flex items-center justify-between shadow-2xs">
                      <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Alunos Inscritos</p>
                        <h3 className="text-xl font-bold text-[#003366] mt-0.5">{totalAlunos}</h3>
                        <p className="text-[11px] text-blue-600 font-medium">{alunosAtivos} ativos</p>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                        <Users size={20} />
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200/90 rounded-xl p-4 flex items-center justify-between shadow-2xs">
                      <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Propinas Arrecadadas</p>
                        <h3 className="text-lg font-bold text-emerald-700 mt-0.5">{fmtAOA(propinasPagas)}</h3>
                        <p className="text-[11px] text-rose-600 font-medium">Dívida: {fmtAOA(propinasPendentes)}</p>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                        <Wallet size={20} />
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200/90 rounded-xl p-4 flex items-center justify-between shadow-2xs">
                      <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Corpo Docente</p>
                        <h3 className="text-xl font-bold text-amber-700 mt-0.5">{totalProfessores}</h3>
                        <p className="text-[11px] text-slate-500">Professores ativos</p>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                        <BookOpen size={20} />
                      </div>
                    </div>
                    <div className="bg-white border border-slate-200/90 rounded-xl p-4 flex items-center justify-between shadow-2xs">
                      <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Turmas & Faturas</p>
                        <h3 className="text-xl font-bold text-violet-700 mt-0.5">{totalTurmas} <span className="text-xs font-medium text-slate-400">turmas</span></h3>
                        <p className="text-[11px] text-violet-600 font-medium">{fichaFinanceira.length} faturas ligadas</p>
                      </div>
                      <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
                        <Calendar size={20} />
                      </div>
                    </div>
                  </div>

                  {/* Barra Leve de Ações Rápidas (Sem Gráfico) */}
                  <div className="bg-white border border-slate-200/90 rounded-xl p-4 shadow-2xs">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-2">
                        <Activity size={15} className="text-[#003366]" /> Ações Rápidas da Secretaria & Tesouraria
                      </h3>
                      <span className="text-[10px] text-slate-400 font-medium">Acesso direto</span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                      {quickActions.map((a, i) => (
                        <button
                          key={i}
                          type="button"
                          onClick={a.action}
                          className={`p-2.5 rounded-xl border bg-white ${a.btnCls} flex items-center gap-2.5 text-left transition-all cursor-pointer shadow-2xs`}
                        >
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${a.iconCls}`}>
                            <a.icon size={15} />
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] font-bold text-slate-800 truncate">{a.label}</div>
                            <div className="text-[10px] text-slate-400 truncate">{a.desc}</div>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* SECÇÕES COM CORES DISTINTAS POR SECÇÃO E BOTÃO COM ÍCONE */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {groups.map(grp => (
                      <div key={grp.title} className={`bg-white border border-slate-200/90 ${grp.borderClass} rounded-xl p-4 space-y-3 shadow-2xs`}>
                        <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                          <span className={`text-xs font-bold uppercase tracking-wide ${grp.headerTextClass}`}>{grp.title}</span>
                          <span className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full border ${grp.badgeClass}`}>{grp.badgeLabel}</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {TABS.filter(t => grp.ids.includes(t.id)).map(tab => (
                            <button
                              key={tab.id}
                              type="button"
                              onClick={() => setActiveTab(tab.id)}
                              className={`flex items-center gap-3 p-3 rounded-xl border bg-white ${tab.cardClass} transition-all text-left group cursor-pointer`}
                            >
                              <div className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-transform group-hover:scale-105 ${tab.iconBoxClass}`}>
                                <tab.icon size={17} />
                              </div>
                              <div className="min-w-0">
                                <div className="text-[11px] font-bold text-slate-800 truncate">{tab.label}</div>
                                <div className="text-[10px] text-slate-500 truncate">{tab.description}</div>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* 2. ALUNOS */}
            {activeTab === 'alunos' && (() => {
              const filteredAlunos = alunos.filter(a =>
                (a.nome || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                (a.matricula || '').toLowerCase().includes(searchTerm.toLowerCase())
              );
              const alCols = ['Matrícula', 'Nome Completo', 'BI / NIF', 'Classe & Turma', 'Turno', 'Curso', 'Encarregado', 'Telefone', 'Propina Base (AOA)', 'Estado'];
              const alRows = filteredAlunos.map(a => [
                a.matricula, a.nome, a.bi_numero || a.nif || '—', `${a.classe || ''} - ${a.turma || ''}`, a.turno || 'Manhã', a.curso || 'Ensino Geral', a.encarregado || '—', a.encarregado_tel || '—', Number(a.valor_propina || 0).toLocaleString('pt-AO'), (a.status || 'ativo').toUpperCase()
              ]);
              return (
              <div className="space-y-4">
                <div className="bg-white border border-zinc-200 p-4 flex flex-wrap justify-between items-center gap-3 rounded-xs shadow-xs">
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                    <input
                      type="text"
                      placeholder="Pesquisar aluno por nome ou matrícula..."
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      className="pl-9 pr-4 py-2 border border-zinc-300 text-xs font-medium focus:outline-none focus:border-blue-900 w-72 rounded-xs"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => exportSchoolExcel('lista_alunos', 'Alunos', alCols, alRows)} className="px-3 py-2 bg-emerald-600 text-white text-[10px] font-black uppercase flex items-center gap-1 rounded-xs cursor-pointer"><FileSpreadsheet size={13} /> Excel</button>
                    <button type="button" onClick={() => exportSchoolPDF({ filename: 'lista_alunos', title: 'Lista Oficial de Alunos Matriculados', institution: institutionInfo, columns: alCols, rows: alRows })} className="px-3 py-2 bg-rose-600 text-white text-[10px] font-black uppercase flex items-center gap-1 rounded-xs cursor-pointer"><FileText size={13} /> PDF</button>
                    <button type="button" onClick={() => printSchoolReportList({ filename: 'lista_alunos', title: 'Lista de Alunos Matriculados', institution: institutionInfo, columns: alCols, rows: alRows })} className="px-3 py-2 bg-zinc-800 text-white text-[10px] font-black uppercase flex items-center gap-1 rounded-xs cursor-pointer"><Printer size={13} /> Imprimir Lista</button>
                    <button onClick={() => { setEditingItem(null); setAlunoPhotoPreview(''); setAlunoDocBiFile(null); setAlunoDocCertFile(null); setShowAlunoModal(true); }} className="bg-blue-900 text-white px-4 py-2 text-[10px] font-black uppercase flex items-center gap-2 shadow hover:bg-blue-950 transition-all rounded-xs cursor-pointer">
                      <UserPlus size={14} /> Nova Matrícula
                    </button>
                  </div>
                </div>

                <div className="bg-white border border-zinc-200 shadow-xs rounded-xs overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-zinc-100 text-[10px] font-black text-zinc-500 uppercase border-b border-zinc-200 tracking-wider">
                        <th className="px-4 py-3">Matrícula</th>
                        <th className="px-4 py-3">Aluno</th>
                        <th className="px-4 py-3">Classe & Turma</th>
                        <th className="px-4 py-3">Curso</th>
                        <th className="px-4 py-3">Propina Base</th>
                        <th className="px-4 py-3">Encarregado / Tel</th>
                        <th className="px-4 py-3 text-center">Cartão QR</th>
                        <th className="px-4 py-3 text-center">Ações Rápidas</th>
                        <th className="px-4 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {filteredAlunos.map(a => (
                        <tr key={a.id} className="hover:bg-blue-50/30 transition-colors">
                          <td className="px-4 py-3 font-mono font-bold text-blue-900">{a.matricula}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2.5">
                              {a.foto_url ? (
                                <img src={a.foto_url} alt={a.nome} className="w-8 h-8 rounded-full object-cover border border-blue-200 shrink-0" />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-blue-50 text-blue-900 font-black text-[10px] flex items-center justify-center border border-blue-200 shrink-0">
                                  {(a.nome || 'AL').slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div>
                                <div className="font-bold text-zinc-900">{a.nome}</div>
                                <div className="text-[10px] text-zinc-400 font-mono">{a.bi_numero || a.nif || ''}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-zinc-600">{a.classe} - {a.turma} ({a.turno})</td>
                          <td className="px-4 py-3 text-zinc-600">{a.curso || 'Ensino Geral'}</td>
                          <td className="px-4 py-3 font-bold text-emerald-700">{fmtAOA(a.valor_propina || 0)}</td>
                          <td className="px-4 py-3 text-zinc-500">{a.encarregado || '—'} ({a.encarregado_tel || '—'})</td>
                          <td className="px-4 py-3 text-center">
                            <button onClick={() => setCartaoEstudanteAluno(a)} className="bg-blue-50 hover:bg-blue-900 hover:text-white text-blue-900 px-2.5 py-1 text-[9px] font-black uppercase inline-flex items-center gap-1 rounded-xs border border-blue-200 cursor-pointer transition-colors">
                              <QrCode size={12} /> Cartão
                            </button>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                              <button onClick={() => setFichaFinanceiraAluno(a)} className="text-[9px] font-black text-violet-700 hover:underline cursor-pointer">Ficha Fin.</button>
                              <span className="text-zinc-300">|</span>
                              <button onClick={() => openEmitirFaturaModal(a)} className="text-[9px] font-black text-sky-700 hover:underline cursor-pointer">Faturar</button>
                              <span className="text-zinc-300">|</span>
                              <button onClick={() => handleRedirectToPropinas(a.nome)} className="text-[9px] font-black text-emerald-700 hover:underline cursor-pointer">Propinas</button>
                              <span className="text-zinc-300">|</span>
                              <button onClick={() => handleRedirectToNotas(a.nome)} className="text-[9px] font-black text-blue-900 hover:underline cursor-pointer">Pauta</button>
                              <span className="text-zinc-300">|</span>
                              <button onClick={() => { setSelectedReportAlunoNome(a.nome); setActiveReportModal('ficha_aluno'); setActiveTab('relatorios'); }} className="text-[9px] font-black text-indigo-900 hover:underline cursor-pointer">Ficha Completa</button>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right flex justify-end gap-1">
                            <button onClick={() => { setEditingItem(a); setAlunoPhotoPreview(a.foto_url || ''); setAlunoDocBiFile(null); setAlunoDocCertFile(null); setShowAlunoModal(true); }} className="p-1.5 text-zinc-400 hover:text-blue-900 hover:bg-blue-50 transition-all rounded-xs cursor-pointer"><Edit2 size={13} /></button>
                            <button onClick={() => handleDelete('escola_alunos', 'students', a.id, a.nome, setAlunos)} className="p-1.5 text-zinc-400 hover:text-red-600 hover:bg-red-50 transition-all rounded-xs cursor-pointer"><Trash2 size={13} /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              );
            })()}

            {/* 3. PROFESSORES & DESEMPENHO DOCENTE */}
            {activeTab === 'professores' && (() => {
              const evals = extRows.filter(r => r._tipo === 'escola_prof_avaliacao');
              const profMetrics = professores.map(p => {
                const discLower = (p.disciplina || '').toLowerCase().trim();
                const notasDisc = discLower ? notas.filter(n => (n.disciplina || '').toLowerCase().includes(discLower)) : [];
                const aprov = notasDisc.filter(n => Number(n.mt || 0) >= 10).length;
                const taxaAprov = notasDisc.length > 0 ? Math.round((aprov / notasDisc.length) * 100) : 0;
                const mediaAlunos = notasDisc.length > 0 ? (notasDisc.reduce((s, n) => s + Number(n.mt || 0), 0) / notasDisc.length).toFixed(1) : '—';
                const latestEval = evals.find(ev => String(ev.professor_id) === String(p.id) || (ev.professor_nome || '').toLowerCase() === (p.nome || '').toLowerCase());
                return { ...p, totalAvaliacoes: notasDisc.length, taxaAprov, mediaAlunos, latestEval };
              });
              const profCols = ['Docente', 'Disciplina', 'Grau', 'Contrato', 'Carga (h)', 'Avaliações Alunos', 'Média Alunos', '% Aprovação', 'Nota Desempenho', 'Salário (AOA)'];
              const profRows = profMetrics.map(p => [
                p.nome, p.disciplina, p.grau_academico, p.contrato || 'Efetivo', p.carga_horaria || 0, p.totalAvaliacoes, p.mediaAlunos, `${p.taxaAprov}%`, p.latestEval ? `${p.latestEval.nota_global}/20` : 'Sem avaliação', Number(p.salario || 0).toLocaleString('pt-AO')
              ]);
              return (
              <div className="space-y-4">
                <div className="bg-white border border-zinc-200 p-4 flex flex-wrap justify-between items-center gap-3 rounded-xs shadow-xs">
                  <div>
                    <h3 className="text-xs font-black text-zinc-800 uppercase tracking-wider">Corpo Docente, Professores & Desempenho</h3>
                    <p className="text-[10px] text-zinc-500">Avaliação pedagógica de professores, aproveitamento das turmas e folha docente no Supabase</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => exportSchoolExcel('desempenho_professores', 'Professores', profCols, profRows)} className="px-3 py-1.5 bg-emerald-600 text-white text-[10px] font-black uppercase flex items-center gap-1 rounded-xs cursor-pointer"><FileSpreadsheet size={12} /> Excel</button>
                    <button type="button" onClick={() => exportSchoolPDF({ filename: 'desempenho_professores', title: 'Relatório de Desempenho dos Professores', institution: institutionInfo, columns: profCols, rows: profRows })} className="px-3 py-1.5 bg-rose-600 text-white text-[10px] font-black uppercase flex items-center gap-1 rounded-xs cursor-pointer"><FileText size={12} /> PDF</button>
                    <button type="button" onClick={() => printSchoolReportList({ filename: 'desempenho_professores', title: 'Relatório de Corpo Docente & Desempenho', institution: institutionInfo, columns: profCols, rows: profRows })} className="px-3 py-1.5 bg-zinc-800 text-white text-[10px] font-black uppercase flex items-center gap-1 rounded-xs cursor-pointer"><Printer size={12} /> Imprimir Lista</button>
                    <button type="button" onClick={() => { setActiveReportModal('corpo_docente'); setActiveTab('relatorios'); }} className="px-3 py-1.5 bg-[#003366] text-white text-[10px] font-black uppercase flex items-center gap-1 rounded-xs cursor-pointer"><BarChart3 size={12} /> Relatório Completo</button>
                    <button onClick={() => { setEditingItem(null); setShowProfessorModal(true); }} className="bg-amber-800 text-white px-4 py-1.5 text-[10px] font-black uppercase flex items-center gap-1.5 shadow hover:bg-amber-900 transition-all rounded-xs cursor-pointer">
                      <Plus size={13} /> Novo Professor
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {profMetrics.map(p => (
                    <div key={p.id} className="bg-white border border-zinc-200 p-5 hover:border-amber-800 transition-all shadow-xs rounded-xs space-y-2.5">
                      <div className="flex justify-between items-start gap-2">
                        <div>
                          <h4 className="font-black text-zinc-900 uppercase text-sm">{p.nome}</h4>
                          <p className="text-[10px] text-amber-800 font-bold uppercase mt-0.5">{p.disciplina} • {p.grau_academico}</p>
                        </div>
                        <span className="px-2 py-0.5 text-[9px] font-black uppercase bg-emerald-100 text-emerald-800 rounded-xs">{p.contrato || 'Efetivo'}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 bg-zinc-50 border border-zinc-100 p-2 text-center">
                        <div><div className="text-[9px] text-zinc-400 uppercase font-bold">Média Alunos</div><div className="text-xs font-black text-blue-900">{p.mediaAlunos}</div></div>
                        <div><div className="text-[9px] text-zinc-400 uppercase font-bold">Aprovação</div><div className="text-xs font-black text-emerald-700">{p.taxaAprov}%</div></div>
                        <div><div className="text-[9px] text-zinc-400 uppercase font-bold">Desempenho</div><div className="text-xs font-black text-amber-700">{p.latestEval ? `${p.latestEval.nota_global}/20` : 'N/A'}</div></div>
                      </div>
                      <p className="text-xs text-zinc-500 flex items-center gap-1"><Phone size={12} /> {p.telefone || '—'} • <Mail size={12} /> {p.email || '—'}</p>
                      <p className="text-zinc-500 font-mono text-[10px]">IBAN: {p.iban || 'Não Registado'} • Carga: {p.carga_horaria || 0}h/sem</p>
                      <div className="border-t border-zinc-100 pt-3 flex justify-between items-center">
                        <span className="text-xs font-bold text-zinc-800">{fmtAOA(p.salario || 0)}/mês</span>
                        <div className="flex items-center gap-1">
                          <button type="button" onClick={() => { setShowProfEvalModal(p); }} className="px-2 py-1 bg-amber-50 border border-amber-200 text-amber-900 text-[9px] font-black uppercase flex items-center gap-1 hover:bg-amber-800 hover:text-white cursor-pointer transition-colors" title="Avaliar Desempenho do Professor">
                            <Star size={11} /> Avaliar
                          </button>
                          <button onClick={() => { setEditingItem(p); setShowProfessorModal(true); }} className="p-1 text-zinc-400 hover:text-blue-900 cursor-pointer"><Edit2 size={13} /></button>
                          <button onClick={() => handleDelete('escola_professores', 'teachers', p.id, p.nome, setProfessores)} className="p-1 text-zinc-400 hover:text-red-600 cursor-pointer"><Trash2 size={13} /></button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              );
            })()}

            {/* 4. TURMAS */}
            {activeTab === 'turmas' && (
              <div className="space-y-4">
                <div className="bg-white border border-zinc-200 p-4 flex justify-between items-center rounded-xs shadow-xs">
                  <h3 className="text-xs font-black text-zinc-800 uppercase tracking-wider">Gestão de Turmas & Salas de Aula</h3>
                  <button onClick={() => { setEditingItem(null); setShowTurmaModal(true); }} className="bg-purple-900 text-white px-4 py-2 text-[10px] font-black uppercase flex items-center gap-2 shadow hover:bg-purple-950 transition-all rounded-xs">
                    <Plus size={14} /> Nova Turma
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {turmas.map(t => (
                    <div key={t.id} className="bg-white border border-zinc-200 p-5 shadow-xs rounded-xs">
                      <div className="flex justify-between items-start mb-2">
                        <h4 className="font-black text-purple-950 uppercase text-base">{t.nome}</h4>
                        <span className="px-2 py-0.5 text-[9px] font-black uppercase bg-purple-100 text-purple-900 rounded-xs">{t.turno}</span>
                      </div>
                      <p className="text-xs text-zinc-500 font-semibold mb-1">Sala: <span className="text-zinc-800 font-bold">{t.sala}</span></p>
                      <p className="text-xs text-zinc-500 font-semibold mb-3">Diretor: <span className="text-zinc-800 font-bold">{t.diretor_nome}</span></p>
                      <div className="border-t border-zinc-100 pt-3 flex justify-between items-center">
                        <span className="text-xs font-bold text-zinc-700">{t.inscritos || 0} / {t.vagas} Alunos</span>
                        <div className="flex gap-1">
                          <button onClick={() => { setEditingItem(t); setShowTurmaModal(true); }} className="p-1 text-zinc-400 hover:text-purple-900"><Edit2 size={13} /></button>
                          <button onClick={() => handleDelete('escola_turmas', 'classes', t.id, t.nome, setTurmas)} className="p-1 text-zinc-400 hover:text-red-600"><Trash2 size={13} /></button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 5. PROPINAS & TESOURARIA ESCOLAR */}
            {activeTab === 'propinas' && (
              <div className="space-y-4">
                <div className="bg-white border border-slate-200 p-4 flex flex-wrap justify-between items-center gap-3 rounded-xl shadow-2xs">
                  <div className="relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                    <input
                      type="text"
                      placeholder="Filtrar por nome do aluno ou nº fatura..."
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                      className="pl-9 pr-4 py-2 border border-slate-200 text-xs font-medium focus:outline-none focus:border-blue-900 w-72 rounded-lg"
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button onClick={() => openEmitirFaturaModal()} className="bg-[#003366] text-white px-4 py-2 text-[10px] font-black uppercase flex items-center gap-1.5 shadow-xs hover:bg-[#002244] transition-all rounded-lg cursor-pointer">
                      <FileText size={14} /> Emitir Fatura
                    </button>
                    <button onClick={() => openPagamentoPropinaModal()} className="bg-emerald-700 text-white px-4 py-2 text-[10px] font-black uppercase flex items-center gap-1.5 shadow-xs hover:bg-emerald-800 transition-all rounded-lg cursor-pointer">
                      <Plus size={14} /> Registar Pagamento
                    </button>
                  </div>
                </div>

                {/* RESUMO DE SALDOS E FATURAS LIGADAS */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400">Total Recebido</span>
                      <div className="text-base font-black text-emerald-700 mt-0.5">{fmtAOA(propinasPagas)}</div>
                    </div>
                    <CheckCircle2 size={18} className="text-emerald-600" />
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400">Saldo em Dívida</span>
                      <div className="text-base font-black text-rose-700 mt-0.5">{fmtAOA(propinasPendentes)}</div>
                    </div>
                    <AlertCircle size={18} className="text-rose-600" />
                  </div>
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-bold uppercase text-slate-400">Faturas na Ficha Financeira</span>
                      <div className="text-base font-black text-[#003366] mt-0.5">{fichaFinanceira.length} registos</div>
                    </div>
                    <FileCheck size={18} className="text-[#003366]" />
                  </div>
                </div>

                <div className="bg-white border border-slate-200 shadow-2xs rounded-xl overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-slate-50 text-[10px] font-bold text-slate-500 uppercase border-b border-slate-200 tracking-wider">
                        <th className="px-4 py-3">Mês Ref.</th>
                        <th className="px-4 py-3">Aluno</th>
                        <th className="px-4 py-3">Fatura / Recibo Ref.</th>
                        <th className="px-4 py-3">Valor Base</th>
                        <th className="px-4 py-3">Multa</th>
                        <th className="px-4 py-3 font-black">Valor Final</th>
                        <th className="px-4 py-3">Data / Método</th>
                        <th className="px-4 py-3 text-center">Status</th>
                        <th className="px-4 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {propinas.filter(p =>
                        (p.aluno_nome || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                        (p.recibo_n || '').toLowerCase().includes(searchTerm.toLowerCase())
                      ).map(p => {
                        const matchedAluno = alunos.find(a => (a.nome || '').toLowerCase() === (p.aluno_nome || '').toLowerCase());
                        return (
                        <tr key={p.id} className="hover:bg-emerald-50/20 transition-colors">
                          <td className="px-4 py-3 font-bold text-zinc-900">{p.mes} / {p.ano_lectivo}</td>
                          <td className="px-4 py-3 font-semibold text-zinc-800">
                            <button type="button" onClick={() => matchedAluno && setFichaFinanceiraAluno(matchedAluno)} className="hover:underline text-left font-semibold text-[#003366] cursor-pointer">
                              {p.aluno_nome}
                            </button>
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] font-bold text-[#003366]">{p.recibo_n || '—'}</td>
                          <td className="px-4 py-3 text-zinc-600">{fmtAOA(p.valor_base)}</td>
                          <td className="px-4 py-3 text-red-600 font-mono">{p.multa ? `+${fmtAOA(p.multa)}` : '—'}</td>
                          <td className="px-4 py-3 font-black text-emerald-800 text-sm">{fmtAOA(p.valor_final)}</td>
                          <td className="px-4 py-3 text-zinc-500">{p.status === 'pago' ? `${p.data_pagamento} (${p.metodo})` : '—'}</td>
                          <td className="px-4 py-3 text-center">
                            <span className={`px-2 py-0.5 text-[9px] font-black uppercase rounded ${p.status === 'pago' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'}`}>
                              {p.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex justify-end items-center gap-1">
                              {p.status !== 'pago' && (
                                <>
                                  <button onClick={() => openPagamentoPropinaModal(p)} className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[9px] font-bold uppercase rounded cursor-pointer" title="Registar Pagamento">Pagar</button>
                                  <button onClick={() => openEmitirFaturaModal(matchedAluno, p)} className="px-2 py-1 bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-[9px] font-bold uppercase rounded cursor-pointer" title="Emitir Fatura">Fatura</button>
                                </>
                              )}
                              {p.status === 'pago' && (
                                <button onClick={() => setReciboModalData(p)} className="px-2 py-1 bg-slate-100 hover:bg-[#003366] hover:text-white text-slate-700 text-[9px] font-bold uppercase rounded cursor-pointer flex items-center gap-1" title="Ver/Imprimir Recibo">
                                  <Printer size={11} /> Recibo
                                </button>
                              )}
                              <button onClick={() => openPagamentoPropinaModal(p)} className="p-1.5 text-zinc-400 hover:text-emerald-700 cursor-pointer" title="Editar"><Edit2 size={13} /></button>
                              <button onClick={() => handleDelete('escola_propinas', 'tuitions', p.id, `Propina ${p.mes}`, setPropinas)} className="p-1.5 text-zinc-400 hover:text-red-600 cursor-pointer" title="Eliminar"><Trash2 size={13} /></button>
                            </div>
                          </td>
                        </tr>
                      );})}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 6. NOTAS, PROVAS & AVALIAÇÕES (APROVADOS / REPROVADOS / RECURSO) */}
            {activeTab === 'notas' && (() => {
              const notaMetaMap = new Map<string, any>();
              extRows.filter(r => r._tipo === 'escola_nota_meta').forEach(r => {
                if (r.nota_id) notaMetaMap.set(String(r.nota_id), r);
              });
              const enrichedNotas = notas.map(n => {
                const meta = notaMetaMap.get(String(n.id));
                const sit = n.status || (Number(n.mt || 0) >= 10 ? 'Aprovado' : Number(n.mt || 0) >= 7 ? 'Recurso' : 'Reprovado');
                return {
                  ...n,
                  situacao: sit,
                  tipo_avaliacao: meta?.tipo_avaliacao || 'Prova Trimestral',
                  data_avaliacao: meta?.data_avaliacao || String(n.created_at || '').split('T')[0] || '—',
                };
              });
              const filteredNotas = enrichedNotas.filter(n => {
                const qOk = (n.aluno_nome || '').toLowerCase().includes(searchTerm.toLowerCase()) || (n.disciplina || '').toLowerCase().includes(searchTerm.toLowerCase());
                const sitOk = reportSituacaoFilter === 'Todos' || n.situacao.toLowerCase() === reportSituacaoFilter.toLowerCase();
                return qOk && sitOk;
              });
              const nCols = ['Aluno', 'Disciplina', 'Tipo / Prova', 'Data', 'Trimestre', 'MAC', 'NPP', 'NPT', 'Média (MT)', 'Situação'];
              const nRows = filteredNotas.map(n => [n.aluno_nome, n.disciplina, n.tipo_avaliacao, n.data_avaliacao, n.trimestre, n.mac, n.npp, n.npt, n.mt, n.situacao.toUpperCase()]);
              return (
              <div className="space-y-4">
                <div className="bg-white border border-zinc-200 p-4 flex flex-wrap justify-between items-center gap-3 rounded-xs shadow-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                      <input
                        type="text"
                        placeholder="Filtrar pauta por aluno ou disciplina..."
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                        className="pl-9 pr-4 py-2 border border-zinc-300 text-xs font-medium focus:outline-none focus:border-blue-900 w-64 rounded-xs"
                      />
                    </div>
                    <select value={reportSituacaoFilter} onChange={e => setReportSituacaoFilter(e.target.value)} className="border border-zinc-300 px-3 py-2 text-xs font-bold rounded-xs">
                      <option value="Todos">Todos Estados</option>
                      <option value="Aprovado">Aprovados</option>
                      <option value="Recurso">Em Recurso</option>
                      <option value="Reprovado">Reprovados</option>
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => exportSchoolExcel('pauta_avaliacoes', 'Notas', nCols, nRows)} className="px-3 py-2 bg-emerald-600 text-white text-[10px] font-black uppercase flex items-center gap-1 rounded-xs cursor-pointer"><FileSpreadsheet size={12} /> Excel</button>
                    <button type="button" onClick={() => exportSchoolPDF({ filename: 'pauta_avaliacoes', title: 'Pauta de Provas, Avaliações e Notas', institution: institutionInfo, columns: nCols, rows: nRows })} className="px-3 py-2 bg-rose-600 text-white text-[10px] font-black uppercase flex items-center gap-1 rounded-xs cursor-pointer"><FileText size={12} /> PDF</button>
                    <button type="button" onClick={() => printSchoolReportList({ filename: 'pauta_avaliacoes', title: 'Pauta de Provas & Avaliações', institution: institutionInfo, columns: nCols, rows: nRows })} className="px-3 py-2 bg-zinc-800 text-white text-[10px] font-black uppercase flex items-center gap-1 rounded-xs cursor-pointer"><Printer size={12} /> Imprimir Lista</button>
                    <button onClick={() => { setEditingItem(null); setShowNotaModal(true); }} className="bg-blue-900 text-white px-4 py-2 text-[10px] font-black uppercase flex items-center gap-2 shadow hover:bg-blue-950 transition-all rounded-xs cursor-pointer">
                      <Plus size={14} /> Lançar Prova / Nota
                    </button>
                  </div>
                </div>

                <div className="bg-white border border-zinc-200 shadow-xs rounded-xs overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-zinc-100 text-[10px] font-black text-zinc-500 uppercase border-b border-zinc-200 tracking-wider">
                        <th className="px-4 py-3">Aluno</th>
                        <th className="px-4 py-3">Disciplina</th>
                        <th className="px-4 py-3">Tipo & Data</th>
                        <th className="px-4 py-3">Trimestre</th>
                        <th className="px-4 py-3 text-center">MAC</th>
                        <th className="px-4 py-3 text-center">NPP</th>
                        <th className="px-4 py-3 text-center">NPT</th>
                        <th className="px-4 py-3 text-center font-black">Média Trim. (MT)</th>
                        <th className="px-4 py-3 text-center">Situação</th>
                        <th className="px-4 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 font-mono">
                      {filteredNotas.map(n => (
                        <tr key={n.id} className="hover:bg-blue-50/20">
                          <td className="px-4 py-3 font-sans font-bold text-zinc-900">{n.aluno_nome}</td>
                          <td className="px-4 py-3 font-sans text-zinc-700">{n.disciplina}</td>
                          <td className="px-4 py-3 font-sans text-zinc-500 text-[11px]">{n.tipo_avaliacao} • <span className="font-mono">{n.data_avaliacao}</span></td>
                          <td className="px-4 py-3 font-sans text-zinc-500">{n.trimestre}</td>
                          <td className="px-4 py-3 text-center text-zinc-700">{n.mac}</td>
                          <td className="px-4 py-3 text-center text-zinc-700">{n.npp}</td>
                          <td className="px-4 py-3 text-center text-zinc-700">{n.npt}</td>
                          <td className="px-4 py-3 text-center font-black text-blue-900 text-sm">{n.mt}</td>
                          <td className="px-4 py-3 text-center font-sans">
                            <span className={`px-2 py-0.5 text-[9px] font-black uppercase rounded-xs ${
                              n.situacao === 'Aprovado' ? 'bg-emerald-100 text-emerald-800' :
                              n.situacao === 'Recurso' ? 'bg-amber-100 text-amber-800' :
                              'bg-red-100 text-red-800'
                            }`}>
                              {n.situacao}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right font-sans">
                            <div className="flex justify-end gap-1">
                              <button onClick={() => { setEditingItem(n); setShowNotaModal(true); }} className="p-1 text-zinc-400 hover:text-blue-900 cursor-pointer"><Edit2 size={13} /></button>
                              <button onClick={() => handleDelete('escola_notas', 'grades', n.id, `${n.aluno_nome} - ${n.disciplina}`, setNotas)} className="p-1 text-zinc-400 hover:text-red-600 cursor-pointer"><Trash2 size={13} /></button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              );
            })()}

            {/* 7. SECRETARIA DIGITAL */}
            {activeTab === 'secretaria' && (
              <div className="space-y-4">
                <div className="bg-white border border-zinc-200 p-4 flex justify-between items-center rounded-xs shadow-xs">
                  <div>
                    <h3 className="text-xs font-black text-zinc-800 uppercase tracking-wider">Secretaria Digital & Documentos Oficiais</h3>
                    <p className="text-[10px] text-zinc-500">Emissão de Declarações de Matrícula, Certificados de Habilitações e Guias</p>
                  </div>
                  <button onClick={() => { setEditingItem(null); setShowSecretariaModal(true); }} className="bg-indigo-900 text-white px-4 py-2 text-[10px] font-black uppercase flex items-center gap-2 shadow hover:bg-indigo-950 transition-all rounded-xs">
                    <FilePlus size={14} /> Emitir Documento
                  </button>
                </div>

                <div className="bg-white border border-zinc-200 shadow-xs rounded-xs overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-zinc-100 text-[10px] font-black text-zinc-500 uppercase border-b border-zinc-200 tracking-wider">
                        <th className="px-4 py-3">Nº Documento</th>
                        <th className="px-4 py-3">Tipo de Documento</th>
                        <th className="px-4 py-3">Aluno</th>
                        <th className="px-4 py-3">Data Emissão</th>
                        <th className="px-4 py-3">Finalidade</th>
                        <th className="px-4 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {documentos.map(d => (
                        <tr key={d.id} className="hover:bg-indigo-50/20">
                          <td className="px-4 py-3 font-mono font-bold text-indigo-900">{d.numero_documento}</td>
                          <td className="px-4 py-3 font-bold text-zinc-800">
                            {d.tipo_documento === 'DeclaracaoMatricula' ? 'Declaração de Matrícula' :
                             d.tipo_documento === 'CertificadoHabilitacoes' ? 'Certificado de Habilitações' :
                             'Guia de Transferência'}
                          </td>
                          <td className="px-4 py-3 text-zinc-700">{d.aluno_nome}</td>
                          <td className="px-4 py-3 text-zinc-500">{d.data_emissao}</td>
                          <td className="px-4 py-3 text-zinc-500">{d.finalidade || '—'}</td>
                          <td className="px-4 py-3 text-right flex justify-end gap-1">
                            <button onClick={() => window.print()} className="p-1 text-zinc-600 hover:text-indigo-900" title="Imprimir Documento"><Printer size={13} /></button>
                            <button onClick={() => handleDelete('escola_documentos_secretaria', 'secretaria', d.id, d.numero_documento, setDocumentos)} className="p-1 text-zinc-400 hover:text-red-600"><Trash2 size={13} /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 8. COMPORTAMENTO, DISCIPLINA & FALTAS (JUSTIFICADAS / INJUSTIFICADAS) */}
            {activeTab === 'disciplina' && (() => {
              const faltasJust = disciplina.filter(d => (d.tipo_registo || '').toLowerCase().includes('falta') && d.justificada).length;
              const faltasInjust = disciplina.filter(d => (d.tipo_registo || '').toLowerCase().includes('falta') && !d.justificada).length;
              const elogiosCount = disciplina.filter(d => d.tipo_registo === 'Elogio').length;
              const sancoesCount = disciplina.filter(d => d.tipo_registo !== 'Falta' && d.tipo_registo !== 'Elogio').length;
              const dCols = ['Data', 'Aluno', 'Turma', 'Tipo', 'Descrição / Comportamento', 'Justificação', 'Medidas Tomadas'];
              const dRows = disciplina.map(dc => [dc.data_ocorrencia, dc.aluno_nome, dc.turma, dc.tipo_registo, dc.descricao, (dc.tipo_registo || '').toLowerCase().includes('falta') ? (dc.justificada ? 'Falta Justificada' : 'Falta Injustificada') : (dc.justificada ? 'Sim' : 'N/A'), dc.medidas_tomadas || '—']);
              return (
              <div className="space-y-4">
                <div className="bg-white border border-zinc-200 p-4 flex flex-wrap justify-between items-center gap-3 rounded-xs shadow-xs">
                  <div>
                    <h3 className="text-xs font-black text-zinc-800 uppercase tracking-wider">Comportamento, Disciplina & Faltas</h3>
                    <p className="text-[10px] text-zinc-500">Controlo completo de Faltas Justificadas, Faltas Injustificadas, Advertências e Elogios</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => exportSchoolExcel('comportamento_faltas', 'Disciplina', dCols, dRows)} className="px-3 py-1.5 bg-emerald-600 text-white text-[10px] font-black uppercase flex items-center gap-1 rounded-xs cursor-pointer"><FileSpreadsheet size={12} /> Excel</button>
                    <button type="button" onClick={() => exportSchoolPDF({ filename: 'comportamento_faltas', title: 'Mapa de Comportamento, Disciplina & Faltas', institution: institutionInfo, columns: dCols, rows: dRows })} className="px-3 py-1.5 bg-rose-600 text-white text-[10px] font-black uppercase flex items-center gap-1 rounded-xs cursor-pointer"><FileText size={12} /> PDF</button>
                    <button type="button" onClick={() => printSchoolReportList({ filename: 'comportamento_faltas', title: 'Mapa de Comportamento, Disciplina & Faltas', institution: institutionInfo, columns: dCols, rows: dRows })} className="px-3 py-1.5 bg-zinc-800 text-white text-[10px] font-black uppercase flex items-center gap-1 rounded-xs cursor-pointer"><Printer size={12} /> Imprimir Lista</button>
                    <button onClick={() => { setEditingItem(null); setShowDisciplinaModal(true); }} className="bg-amber-800 text-white px-4 py-1.5 text-[10px] font-black uppercase flex items-center gap-1.5 shadow hover:bg-amber-900 transition-all rounded-xs cursor-pointer">
                      <Plus size={13} /> Novo Registo
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="bg-white border border-zinc-200 p-3 rounded-xs"><div className="text-[10px] font-bold uppercase text-zinc-500">Faltas Justificadas</div><div className="text-xl font-black text-emerald-700">{faltasJust}</div></div>
                  <div className="bg-white border border-zinc-200 p-3 rounded-xs"><div className="text-[10px] font-bold uppercase text-zinc-500">Faltas Injustificadas</div><div className="text-xl font-black text-rose-700">{faltasInjust}</div></div>
                  <div className="bg-white border border-zinc-200 p-3 rounded-xs"><div className="text-[10px] font-bold uppercase text-zinc-500">Advertências / Sanções</div><div className="text-xl font-black text-amber-800">{sancoesCount}</div></div>
                  <div className="bg-white border border-zinc-200 p-3 rounded-xs"><div className="text-[10px] font-bold uppercase text-zinc-500">Elogios / Mérito</div><div className="text-xl font-black text-blue-900">{elogiosCount}</div></div>
                </div>

                <div className="bg-white border border-zinc-200 shadow-xs rounded-xs overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-zinc-100 text-[10px] font-black text-zinc-500 uppercase border-b border-zinc-200 tracking-wider">
                        <th className="px-4 py-3">Aluno</th>
                        <th className="px-4 py-3">Turma</th>
                        <th className="px-4 py-3">Tipo Registo</th>
                        <th className="px-4 py-3">Data</th>
                        <th className="px-4 py-3">Descrição / Comportamento</th>
                        <th className="px-4 py-3 text-center">Justificada / Estado</th>
                        <th className="px-4 py-3">Medidas Tomadas</th>
                        <th className="px-4 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {disciplina.map(dc => (
                        <tr key={dc.id} className="hover:bg-amber-50/20">
                          <td className="px-4 py-3 font-bold text-zinc-900">{dc.aluno_nome}</td>
                          <td className="px-4 py-3 text-zinc-600">{dc.turma}</td>
                          <td className="px-4 py-3">
                            <span className={`px-2 py-0.5 text-[9px] font-black uppercase rounded-xs ${
                              dc.tipo_registo === 'Elogio' ? 'bg-emerald-100 text-emerald-800' :
                              dc.tipo_registo === 'Falta' ? 'bg-amber-100 text-amber-800' :
                              'bg-red-100 text-red-800'
                            }`}>
                              {dc.tipo_registo}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-zinc-500 font-mono">{dc.data_ocorrencia}</td>
                          <td className="px-4 py-3 text-zinc-700">{dc.descricao}</td>
                          <td className="px-4 py-3 text-center">
                            <span className={`px-2 py-0.5 text-[9px] font-black uppercase rounded-xs ${dc.justificada ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'}`}>
                              {dc.justificada ? 'Justificada' : 'Injustificada'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-zinc-600">{dc.medidas_tomadas || '—'}</td>
                          <td className="px-4 py-3 text-right flex justify-end gap-1">
                            <button onClick={() => handleDelete('escola_disciplina', 'discipline', dc.id, `Registo ${dc.tipo_registo}`, setDisciplina)} className="p-1 text-zinc-400 hover:text-red-600 cursor-pointer"><Trash2 size={13} /></button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              );
            })()}

            {/* 9. BIBLIOTECA */}
            {activeTab === 'biblioteca' && (
              <div className="space-y-4">
                <div className="bg-white border border-zinc-200 p-4 flex justify-between items-center rounded-xs shadow-xs">
                  <h3 className="text-xs font-black text-zinc-800 uppercase tracking-wider">Acervo Bibliográfico & Empréstimos</h3>
                  <button onClick={() => { setEditingItem(null); setShowLivroModal(true); }} className="bg-blue-900 text-white px-4 py-2 text-[10px] font-black uppercase flex items-center gap-2 shadow hover:bg-blue-950 transition-all rounded-xs">
                    <Plus size={14} /> Novo Livro
                  </button>
                </div>

                <div className="bg-white border border-zinc-200 shadow-xs rounded-xs overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-zinc-100 text-[10px] font-black text-zinc-500 uppercase border-b border-zinc-200 tracking-wider">
                        <th className="px-4 py-3">ISBN</th>
                        <th className="px-4 py-3">Título</th>
                        <th className="px-4 py-3">Autor</th>
                        <th className="px-4 py-3">Categoria</th>
                        <th className="px-4 py-3 text-center">Qtd. Total / Emprestados</th>
                        <th className="px-4 py-3 text-center">Status</th>
                        <th className="px-4 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {livros.map(l => (
                        <tr key={l.id} className="hover:bg-blue-50/20">
                          <td className="px-4 py-3 font-mono text-zinc-500">{l.isbn}</td>
                          <td className="px-4 py-3 font-bold text-zinc-900">{l.titulo}</td>
                          <td className="px-4 py-3 text-zinc-600">{l.autor}</td>
                          <td className="px-4 py-3 text-zinc-600">{l.categoria}</td>
                          <td className="px-4 py-3 text-center font-bold text-zinc-800">{l.quantidade} / {l.emprestados}</td>
                          <td className="px-4 py-3 text-center">
                            <span className={`px-2 py-0.5 text-[9px] font-black uppercase rounded-xs ${l.status === 'Disponível' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                              {l.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="flex justify-end gap-1">
                              <button onClick={() => { setEditingItem(l); setShowLivroModal(true); }} className="p-1 text-zinc-400 hover:text-blue-900"><Edit2 size={13} /></button>
                              <button onClick={() => handleDelete('escola_biblioteca', 'library', l.id, l.titulo, setLivros)} className="p-1 text-zinc-400 hover:text-red-600"><Trash2 size={13} /></button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 10. TRANSPORTE */}
            {activeTab === 'transporte' && (
              <div className="space-y-4">
                <div className="bg-white border border-zinc-200 p-4 flex justify-between items-center rounded-xs shadow-xs">
                  <h3 className="text-xs font-black text-zinc-800 uppercase tracking-wider">Transporte Escolar & Rotas de Autocarro</h3>
                  <button onClick={() => { setEditingItem(null); setShowRotaModal(true); }} className="bg-blue-900 text-white px-4 py-2 text-[10px] font-black uppercase flex items-center gap-2 shadow hover:bg-blue-950 transition-all rounded-xs">
                    <Plus size={14} /> Nova Rota
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {rotas.map(r => (
                    <div key={r.id} className="bg-white border border-zinc-200 p-5 shadow-xs rounded-xs flex justify-between items-start">
                      <div>
                        <h4 className="font-black text-blue-950 uppercase text-base">{r.nome}</h4>
                        <p className="text-xs text-zinc-500 font-bold mt-1">Motorista: <span className="text-zinc-800">{r.motorista} ({r.telefone})</span></p>
                        <p className="text-xs text-zinc-500 font-semibold">Viatura: <span className="text-zinc-800">{r.viatura}</span></p>
                        <p className="text-xs font-bold text-emerald-700 mt-2">Mensalidade: {fmtAOA(r.valor_mensal)}</p>
                      </div>
                      <div className="text-right">
                        <span className={`px-2 py-0.5 text-[9px] font-black uppercase rounded-xs ${r.status === 'Em Rota' ? 'bg-blue-100 text-blue-900' : 'bg-zinc-100 text-zinc-600'}`}>{r.status}</span>
                        <p className="text-xs font-bold text-zinc-700 mt-3">{r.alunos_inscritos} / {r.capacidade} Alunos</p>
                        <div className="flex justify-end gap-1 mt-2">
                          <button onClick={() => { setEditingItem(r); setShowRotaModal(true); }} className="p-1 text-zinc-400 hover:text-blue-900"><Edit2 size={13} /></button>
                          <button onClick={() => handleDelete('escola_transporte', 'transport', r.id, r.nome, setRotas)} className="p-1 text-zinc-400 hover:text-red-600"><Trash2 size={13} /></button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 11. RELATÓRIOS INTERATIVOS E MAPAS */}
            {activeTab === 'relatorios' && (() => {
              const MESES_LIST = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
              const normTurma = (s: string) => (s || '').toLowerCase().replace(/classe|turma|-|\s+/g, '');
              const findAlunoByNome = (nome?: string) => alunos.find(a => (a.nome || '').toLowerCase() === (nome || '').toLowerCase());
              const matchesTurmaFilter = (obj: { turma?: string; classe?: string } | undefined) => {
                if (!reportTurmaFilter || reportTurmaFilter === 'Todas') return true;
                if (!obj) return false;
                const f = normTurma(reportTurmaFilter);
                const t = normTurma(obj.turma || '');
                const combined = normTurma(`${obj.classe || ''}${obj.turma || ''}`);
                return t === f || combined === f || (t.length > 0 && (t.includes(f) || f.includes(t)));
              };
              const matchesMesFilter = (mesOrDate?: string) => {
                if (!reportMesFilter || reportMesFilter === 'Todos') return true;
                if (!mesOrDate) return false;
                if (mesOrDate.toLowerCase().includes(reportMesFilter.toLowerCase())) return true;
                const monthIdx = MESES_LIST.findIndex(m => m.toLowerCase() === reportMesFilter.toLowerCase());
                if (monthIdx >= 0 && /^\d{4}-\d{2}/.test(mesOrDate)) {
                  return Number(mesOrDate.slice(5, 7)) === monthIdx + 1;
                }
                return false;
              };

              const REPORT_CATALOG = [
                { id: 'pauta_geral', title: 'Aprovados, Reprovados & Recurso', desc: 'Pauta completa com MAC, NPP, NPT, MT, provas, datas e situação (Aprovado / Recurso / Reprovado)', icon: FileText, color: 'border-blue-900 text-blue-900' },
                { id: 'provas_anuncios', title: 'Provas, Avaliações, Datas & Anúncios', desc: 'Agenda de provas/exames, avaliações lançadas, datas académicas e anúncios escolares', icon: Calendar, color: 'border-cyan-800 text-cyan-800' },
                { id: 'assiduidade', title: 'Comportamento, Disciplina & Faltas', desc: 'Faltas justificadas, faltas injustificadas, comportamento, advertências e elogios', icon: ShieldAlert, color: 'border-red-700 text-red-700' },
                { id: 'ficha_aluno', title: 'Ficha de Cadastro do Estudante', desc: 'Ficha completa com foto, documentos, encarregado, notas, faltas, finanças e cartão escolar', icon: Users, color: 'border-indigo-900 text-indigo-900' },
                { id: 'corpo_docente', title: 'Desempenho dos Professores', desc: 'Relatório de desempenho docente, médias das turmas, % aprovação, carga horária e folha', icon: BookOpen, color: 'border-amber-800 text-amber-800' },
                { id: 'inadimplencia', title: 'Relatório de Inadimplência', desc: 'Alunos devedores, valor base, multas acumuladas e saldo total por mês', icon: Wallet, color: 'border-emerald-700 text-emerald-700' },
                { id: 'seguranca_projetos', title: 'Seguranças, Projetos & Atividades', desc: 'Mapa de vigilantes/portaria, projetos escolares, eventos e atividades extracurriculares', icon: Shield, color: 'border-slate-800 text-slate-800' },
                { id: 'transporte', title: 'Mapa de Transporte Escolar', desc: 'Lotação de viaturas, taxa de ocupação, mensalidades e receita por rota', icon: Truck, color: 'border-purple-800 text-purple-800' },
              ];

              const notaMetaMap = new Map<string, any>();
              extRows.filter(r => r._tipo === 'escola_nota_meta').forEach(r => {
                if (r.nota_id) notaMetaMap.set(String(r.nota_id), r);
              });

              // 1. Dados computados: Aprovados, Reprovados & Recurso (Pauta Geral)
              const pautaRows = notas
                .map(n => {
                  const alunoMatch = findAlunoByNome(n.aluno_nome);
                  const meta = notaMetaMap.get(String(n.id));
                  const mac = Number(n.mac || 0);
                  const npp = Number(n.npp || 0);
                  const npt = Number(n.npt || 0);
                  const mt = n.mt !== undefined && n.mt !== null && n.mt !== '' ? Number(n.mt) : Math.round(((mac + npp + npt) / 3) * 10) / 10;
                  const sitRaw = n.status || (mt >= 10 ? 'Aprovado' : mt >= 7 ? 'Recurso' : 'Reprovado');
                  return {
                    ...n,
                    matricula: alunoMatch?.matricula || '—',
                    turma: n.turma || alunoMatch?.turma || '—',
                    classe: alunoMatch?.classe || '',
                    encarregado: alunoMatch?.encarregado || '—',
                    encarregado_tel: alunoMatch?.encarregado_tel || '—',
                    tipo_avaliacao: meta?.tipo_avaliacao || 'Prova Trimestral',
                    data_avaliacao: meta?.data_avaliacao || String(n.created_at || '').split('T')[0] || '—',
                    mac, npp, npt, mt,
                    situacao: String(sitRaw).toUpperCase()
                  };
                })
                .filter(r =>
                  matchesTurmaFilter({ turma: r.turma, classe: r.classe }) &&
                  (reportTrimestreFilter === 'Todos' || r.trimestre === reportTrimestreFilter) &&
                  (reportSituacaoFilter === 'Todos' || r.situacao === reportSituacaoFilter.toUpperCase()) &&
                  (reportDisciplinaFilter === 'Todas' || (r.disciplina || '').toLowerCase() === reportDisciplinaFilter.toLowerCase())
                );

              const pautaAprovados = pautaRows.filter(r => r.situacao === 'APROVADO').length;
              const pautaRecurso = pautaRows.filter(r => r.situacao === 'RECURSO').length;
              const pautaReprovados = pautaRows.filter(r => r.situacao === 'REPROVADO').length;
              const pautaTaxaAprov = pautaRows.length > 0 ? Math.round((pautaAprovados / pautaRows.length) * 100) : 0;
              const pautaMediaGeral = pautaRows.length > 0 ? (pautaRows.reduce((s, r) => s + r.mt, 0) / pautaRows.length).toFixed(1) : '0.0';

              // 1B. Provas, Avaliações, Datas & Anúncios
              const pedagsExamesCalendario = extRows.filter(r => r._tipo === 'escola_pedagogia' && (r.categoria === 'exames' || r.categoria === 'calendario'));
              const anunciosList = extRows.filter(r => r._tipo === 'escola_comunicacao');
              const provasAnunciosRows = [
                ...pedagsExamesCalendario.map(p => ({
                  origem: p.categoria === 'exames' ? 'Exame / Prova' : 'Calendário Académico',
                  titulo: p.titulo || p.disciplina || 'Evento Académico',
                  detalhe: `${p.disciplina || 'Geral'} • ${p.classe || ''} ${p.professor ? `• Prof: ${p.professor}` : ''} ${p.conteudos ? `— ${p.conteudos}` : ''}`,
                  data: p.data_inicio || p.data_fim || String(p.created_at || '').split('T')[0],
                  estado: p.estado || 'Agendado'
                })),
                ...anunciosList.map(cm => ({
                  origem: 'Anúncio / Comunicado',
                  titulo: cm.titulo || 'Comunicado',
                  detalhe: `${cm.destinatario || 'Geral'}: ${cm.mensagem || ''}`,
                  data: cm.data_evento || String(cm.created_at || '').split('T')[0],
                  estado: 'Publicado'
                }))
              ].filter(r => matchesMesFilter(r.data));

              // 2. Dados computados: Inadimplência
              const inadimplenciaRows = propinas
                .filter(p => p.status !== 'pago')
                .map(p => {
                  const alunoMatch = findAlunoByNome(p.aluno_nome);
                  const valorBase = Number(p.valor_base || 0);
                  const multa = Number(p.multa || 0);
                  const desconto = Number(p.desconto || 0);
                  const valorFinal = p.valor_final !== undefined && p.valor_final !== null ? Number(p.valor_final) : Math.max(0, valorBase + multa - desconto);
                  return {
                    ...p,
                    turma: alunoMatch?.turma || '—',
                    classe: alunoMatch?.classe || '',
                    encarregado: alunoMatch?.encarregado || '—',
                    encarregado_tel: alunoMatch?.encarregado_tel || '—',
                    valorBase, multa, desconto, valorFinal
                  };
                })
                .filter(r => matchesTurmaFilter({ turma: r.turma, classe: r.classe }) && matchesMesFilter(r.mes));

              const inadTotalBase = inadimplenciaRows.reduce((s, r) => s + r.valorBase, 0);
              const inadTotalMulta = inadimplenciaRows.reduce((s, r) => s + r.multa, 0);
              const inadTotalDesconto = inadimplenciaRows.reduce((s, r) => s + r.desconto, 0);
              const inadTotalFinal = inadimplenciaRows.reduce((s, r) => s + r.valorFinal, 0);

              // 3. Dados computados: Ficha Biográfica Completa do Aluno
              const alunosFiltradosFicha = alunos.filter(a => matchesTurmaFilter({ turma: a.turma, classe: a.classe }));
              const fichaAlunoAtual = alunosFiltradosFicha.find(a => a.nome === selectedReportAlunoNome) || alunosFiltradosFicha[0] || null;
              const fichaNotas = fichaAlunoAtual ? notas.filter(n => (n.aluno_nome || '').toLowerCase() === (fichaAlunoAtual.nome || '').toLowerCase()) : [];
              const fichaMedia = fichaNotas.length > 0 ? (fichaNotas.reduce((s, n) => s + Number(n.mt ?? ((Number(n.mac || 0) + Number(n.npp || 0) + Number(n.npt || 0)) / 3)), 0) / fichaNotas.length).toFixed(1) : '—';
              const fichaPropinas = fichaAlunoAtual ? propinas.filter(p => (p.aluno_nome || '').toLowerCase() === (fichaAlunoAtual.nome || '').toLowerCase()) : [];
              const fichaTotalPago = fichaPropinas.filter(p => p.status === 'pago').reduce((s, p) => s + Number(p.valor_final || p.valor_base || 0), 0);
              const fichaTotalDivida = fichaPropinas.filter(p => p.status !== 'pago').reduce((s, p) => s + Number(p.valor_final || p.valor_base || 0), 0);
              const fichaDisciplina = fichaAlunoAtual ? disciplina.filter(d => (d.aluno_nome || '').toLowerCase() === (fichaAlunoAtual.nome || '').toLowerCase()) : [];
              const fichaDocsAluno = fichaAlunoAtual ? extRows.filter(d => d._tipo === 'escola_documento_aluno' && String(d.aluno_id) === String(fichaAlunoAtual.id)) : [];
              const fichaFaltasJust = fichaDisciplina.filter(d => (d.tipo_registo || '').toLowerCase().includes('falta') && d.justificada).length;
              const fichaFaltasInjust = fichaDisciplina.filter(d => (d.tipo_registo || '').toLowerCase().includes('falta') && !d.justificada).length;

              // 4. Dados computados: Corpo Docente & Desempenho dos Professores
              const profEvalsList = extRows.filter(r => r._tipo === 'escola_prof_avaliacao');
              const docentesRows = professores.map(p => {
                const discLower = (p.disciplina || '').toLowerCase().trim();
                const notasDisc = discLower ? notas.filter(n => (n.disciplina || '').toLowerCase().includes(discLower)) : [];
                const aprov = notasDisc.filter(n => Number(n.mt || 0) >= 10).length;
                const taxaAprov = notasDisc.length > 0 ? Math.round((aprov / notasDisc.length) * 100) : 0;
                const mediaTurmas = notasDisc.length > 0 ? (notasDisc.reduce((s, n) => s + Number(n.mt || 0), 0) / notasDisc.length).toFixed(1) : '—';
                const ev = profEvalsList.find(x => String(x.professor_id) === String(p.id) || (x.professor_nome || '').toLowerCase() === (p.nome || '').toLowerCase());
                return {
                  ...p,
                  salarioNum: Number(p.salario || 0),
                  cargaNum: Number(p.carga_horaria || 0),
                  totalAvaliacoes: notasDisc.length,
                  taxaAprov,
                  mediaTurmas,
                  notaDesempenho: ev ? `${ev.nota_global}/20` : 'Sem avaliação',
                  obsDesempenho: ev?.observacoes || '—'
                };
              });
              const docenteTotalSalario = docentesRows.reduce((s, p) => s + p.salarioNum, 0);
              const docenteTotalCarga = docentesRows.reduce((s, p) => s + p.cargaNum, 0);
              const docenteMediaSalario = docentesRows.length > 0 ? docenteTotalSalario / docentesRows.length : 0;

              // 5. Dados computados: Comportamento, Disciplina & Faltas (Justificadas vs Injustificadas)
              const assiduidadeRows = disciplina
                .map(dc => {
                  const alunoMatch = findAlunoByNome(dc.aluno_nome);
                  return {
                    ...dc,
                    turmaReal: dc.turma || alunoMatch?.turma || '—',
                    classe: alunoMatch?.classe || '',
                    encarregado: alunoMatch?.encarregado || '—'
                  };
                })
                .filter(r => matchesTurmaFilter({ turma: r.turmaReal, classe: r.classe }) && matchesMesFilter(r.data_ocorrencia));

              const faltasJustificadas = assiduidadeRows.filter(d => (d.tipo_registo || '').toLowerCase().includes('falta') && d.justificada).length;
              const faltasInjustificadas = assiduidadeRows.filter(d => (d.tipo_registo || '').toLowerCase().includes('falta') && !d.justificada).length;
              const totalElogios = assiduidadeRows.filter(d => (d.tipo_registo || '').toLowerCase().includes('elogio')).length;
              const totalAdvertencias = assiduidadeRows.filter(d => !(d.tipo_registo || '').toLowerCase().includes('falta') && !(d.tipo_registo || '').toLowerCase().includes('elogio')).length;

              // 6. Seguranças, Projetos & Atividades
              const segurancasList = extRows.filter(r => r._tipo === 'escola_seguranca');
              const projetosList = extRows.filter(r => r._tipo === 'escola_projeto');

              // 7. Dados computados: Transporte Escolar
              const transporteRows = rotas.map(r => {
                const cap = Number(r.capacidade || 0);
                const ins = Number(r.alunos_inscritos || 0);
                const mensal = Number(r.valor_mensal || 0);
                const ocupacaoPct = cap > 0 ? Math.round((ins / cap) * 100) : 0;
                const receitaMensal = ins * mensal;
                return { ...r, cap, ins, mensal, ocupacaoPct, vagasLivres: Math.max(0, cap - ins), receitaMensal };
              });
              const transpCapTotal = transporteRows.reduce((s, r) => s + r.cap, 0);
              const transpInsTotal = transporteRows.reduce((s, r) => s + r.ins, 0);
              const transpOcupMedia = transpCapTotal > 0 ? Math.round((transpInsTotal / transpCapTotal) * 100) : 0;
              const transpReceitaTotal = transporteRows.reduce((s, r) => s + r.receitaMensal, 0);

              const buildActiveReportSpec = () => {
                const filtersText = `Turma: ${reportTurmaFilter} • Mês: ${reportMesFilter} • Trimestre: ${reportTrimestreFilter}`;
                if (activeReportModal === 'pauta_geral') {
                  return {
                    filename: 'mapa_aprovados_reprovados_recurso',
                    title: 'Relatório de Alunos Aprovados, Reprovados & Recurso',
                    subtitle: 'Avaliações, Provas, Médias e Situação Académica',
                    filtersText,
                    institution: institutionInfo,
                    summaryCards: [
                      { label: 'Total Avaliações', value: String(pautaRows.length) },
                      { label: 'Aprovados', value: `${pautaAprovados} (${pautaTaxaAprov}%)` },
                      { label: 'Em Recurso', value: String(pautaRecurso) },
                      { label: 'Reprovados', value: String(pautaReprovados) }
                    ],
                    columns: ['Nº', 'Matrícula', 'Aluno', 'Turma', 'Disciplina', 'Prova / Data', 'Trim.', 'MAC', 'NPP', 'NPT', 'MT', 'Situação'],
                    rows: pautaRows.map((r, i) => [i + 1, r.matricula, r.aluno_nome, r.turma, r.disciplina, `${r.tipo_avaliacao} (${r.data_avaliacao})`, r.trimestre || '1º Trim.', r.mac, r.npp, r.npt, r.mt, r.situacao]),
                    orientation: 'landscape' as const
                  };
                }
                if (activeReportModal === 'provas_anuncios') {
                  return {
                    filename: 'mapa_provas_datas_anuncios',
                    title: 'Provas, Avaliações, Datas & Anúncios Escolares',
                    subtitle: 'Calendário de Provas, Exames e Comunicados',
                    filtersText,
                    institution: institutionInfo,
                    summaryCards: [
                      { label: 'Provas / Datas', value: String(pedagsExamesCalendario.length) },
                      { label: 'Anúncios', value: String(anunciosList.length) },
                      { label: 'Avaliações Lançadas', value: String(notas.length) }
                    ],
                    columns: ['Nº', 'Tipo / Origem', 'Título / Assunto', 'Detalhes / Turma', 'Data', 'Estado'],
                    rows: provasAnunciosRows.map((x, i) => [i + 1, x.origem, x.titulo, x.detalhe, x.data, x.estado]),
                    orientation: 'landscape' as const
                  };
                }
                if (activeReportModal === 'inadimplencia') {
                  return {
                    filename: 'mapa_inadimplencia',
                    title: 'Relatório de Inadimplência Escolar',
                    filtersText,
                    institution: institutionInfo,
                    summaryCards: [
                      { label: 'Pendentes', value: String(inadimplenciaRows.length) },
                      { label: 'Total em Dívida', value: fmtAOA(inadTotalFinal) }
                    ],
                    columns: ['Nº', 'Aluno', 'Turma', 'Encarregado', 'Telefone', 'Mês Ref.', 'Valor Base', 'Multa', 'Desconto', 'Total Dívida'],
                    rows: inadimplenciaRows.map((r, i) => [i + 1, r.aluno_nome, r.turma, r.encarregado, r.encarregado_tel, `${r.mes}/${r.ano_lectivo}`, fmtAOA(r.valorBase), fmtAOA(r.multa), fmtAOA(r.desconto), fmtAOA(r.valorFinal)]),
                    orientation: 'landscape' as const
                  };
                }
                if (activeReportModal === 'ficha_aluno' && fichaAlunoAtual) {
                  return {
                    filename: `ficha_cadastro_${fichaAlunoAtual.matricula || fichaAlunoAtual.nome}`,
                    title: `Ficha Completa de Cadastro — ${fichaAlunoAtual.nome}`,
                    subtitle: `Matrícula: ${fichaAlunoAtual.matricula} • ${fichaAlunoAtual.classe} (${fichaAlunoAtual.turma})`,
                    institution: institutionInfo,
                    summaryCards: [
                      { label: 'Média Geral', value: `${fichaMedia} val.` },
                      { label: 'Faltas Just./Injust.', value: `${fichaFaltasJust} / ${fichaFaltasInjust}` },
                      { label: 'Pago', value: fmtAOA(fichaTotalPago) },
                      { label: 'Dívida', value: fmtAOA(fichaTotalDivida) }
                    ],
                    columns: ['Campo / Secção', 'Informação Registada'],
                    rows: [
                      ['Nome Completo', fichaAlunoAtual.nome],
                      ['Matrícula / B.I. / NIF', `${fichaAlunoAtual.matricula} | BI: ${fichaAlunoAtual.bi_numero || '—'} | NIF: ${fichaAlunoAtual.nif || '—'}`],
                      ['Nascimento / Género / G. Sanguíneo', `${fichaAlunoAtual.data_nascimento || '—'} | ${fichaAlunoAtual.genero || 'M'} | ${fichaAlunoAtual.grupo_sanguineo || 'O+'}`],
                      ['Morada / Naturalidade', `${fichaAlunoAtual.morada || '—'} | ${fichaAlunoAtual.naturalidade || '—'} (${fichaAlunoAtual.nacionalidade || 'Angolana'})`],
                      ['Classe / Turma / Turno / Curso', `${fichaAlunoAtual.classe} • ${fichaAlunoAtual.turma} • ${fichaAlunoAtual.turno} • ${fichaAlunoAtual.curso}`],
                      ['Encarregado / Parentesco / Contacto', `${fichaAlunoAtual.encarregado || '—'} (${fichaAlunoAtual.encarregado_parentesco || '—'}) • Tel: ${fichaAlunoAtual.encarregado_tel || '—'} • Email: ${fichaAlunoAtual.encarregado_email || '—'}`],
                      ['Histórico Médico', fichaAlunoAtual.historico_medico || 'Sem observações'],
                      ['Avaliações Académicas', `${fichaNotas.length} disciplinas lançadas • Média: ${fichaMedia}`],
                      ['Assiduidade & Disciplina', `${fichaFaltasJust} Faltas Justificadas, ${fichaFaltasInjust} Faltas Injustificadas, ${fichaDisciplina.length} ocorrências totais`],
                      ['Situação Financeira', `Pago: ${fmtAOA(fichaTotalPago)} | Em Dívida: ${fmtAOA(fichaTotalDivida)}`]
                    ],
                    orientation: 'portrait' as const
                  };
                }
                if (activeReportModal === 'corpo_docente') {
                  return {
                    filename: 'relatorio_desempenho_professores',
                    title: 'Relatório de Desempenho dos Professores & Corpo Docente',
                    filtersText,
                    institution: institutionInfo,
                    summaryCards: [
                      { label: 'Total Docentes', value: String(docentesRows.length) },
                      { label: 'Carga Semanal', value: `${docenteTotalCarga}h` },
                      { label: 'Folha Mensal', value: fmtAOA(docenteTotalSalario) }
                    ],
                    columns: ['Nº', 'Docente', 'Disciplina', 'Grau', 'Contrato', 'Carga (h)', 'Avaliações', 'Média Alunos', '% Aprovação', 'Desempenho', 'Observações', 'Salário'],
                    rows: docentesRows.map((p, i) => [i + 1, p.nome, p.disciplina, p.grau_academico, p.contrato || 'Efetivo', `${p.cargaNum}h`, p.totalAvaliacoes, p.mediaTurmas, `${p.taxaAprov}%`, p.notaDesempenho, p.obsDesempenho, fmtAOA(p.salarioNum)]),
                    orientation: 'landscape' as const
                  };
                }
                if (activeReportModal === 'assiduidade') {
                  return {
                    filename: 'mapa_comportamento_disciplina_faltas',
                    title: 'Relatório de Comportamento, Disciplina & Faltas',
                    subtitle: 'Faltas Justificadas, Faltas Injustificadas e Registos Disciplinares',
                    filtersText,
                    institution: institutionInfo,
                    summaryCards: [
                      { label: 'Faltas Justificadas', value: String(faltasJustificadas) },
                      { label: 'Faltas Injustificadas', value: String(faltasInjustificadas) },
                      { label: 'Advertências / Sanções', value: String(totalAdvertencias) },
                      { label: 'Elogios', value: String(totalElogios) }
                    ],
                    columns: ['Nº', 'Data', 'Aluno', 'Turma', 'Encarregado', 'Tipo', 'Descrição', 'Situação Falta / Justificada', 'Medidas Tomadas'],
                    rows: assiduidadeRows.map((d, i) => [i + 1, d.data_ocorrencia, d.aluno_nome, d.turmaReal, d.encarregado, d.tipo_registo, d.descricao, d.justificada ? 'JUSTIFICADA' : 'INJUSTIFICADA', d.medidas_tomadas || '—']),
                    orientation: 'landscape' as const
                  };
                }
                if (activeReportModal === 'seguranca_projetos') {
                  return {
                    filename: 'mapa_seguranca_projetos_escola',
                    title: 'Relatório de Seguranças, Projetos Escolares & Atividades',
                    institution: institutionInfo,
                    summaryCards: [
                      { label: 'Seguranças Ativos', value: String(segurancasList.length) },
                      { label: 'Projetos / Atividades', value: String(projetosList.length) }
                    ],
                    columns: ['Área', 'Nome / Título', 'Função / Categoria', 'Turno / Responsável', 'Data / Posto', 'Estado'],
                    rows: [
                      ...segurancasList.map(s => ['Segurança', s.nome, s.posto || 'Portaria', s.turno || 'Diurno', s.telefone || '—', s.estado || 'Ativo']),
                      ...projetosList.map(p => ['Projeto / Atividade', p.titulo, p.categoria, p.responsavel || '—', `${p.data_inicio || '—'}`, p.estado || 'Em Curso'])
                    ],
                    orientation: 'landscape' as const
                  };
                }
                return {
                  filename: 'mapa_transporte_escolar',
                  title: 'Mapa de Transporte & Frota Escolar',
                  institution: institutionInfo,
                  summaryCards: [
                    { label: 'Rotas Activas', value: String(transporteRows.length) },
                    { label: 'Ocupação', value: `${transpOcupMedia}%` },
                    { label: 'Receita Estimada', value: fmtAOA(transpReceitaTotal) }
                  ],
                  columns: ['Nº', 'Rota', 'Motorista', 'Telefone', 'Viatura', 'Inscritos', 'Capacidade', 'Ocupação', 'Mensalidade', 'Receita Mensal', 'Status'],
                  rows: transporteRows.map((r, i) => [i + 1, r.nome, r.motorista, r.telefone || '—', r.viatura, r.ins, r.cap, `${r.ocupacaoPct}%`, fmtAOA(r.mensal), fmtAOA(r.receitaMensal), r.status]),
                  orientation: 'landscape' as const
                };
              };

              const exportCurrentExcel = () => {
                const spec = buildActiveReportSpec();
                exportSchoolExcel(spec.filename, spec.title, spec.columns, spec.rows);
              };
              const exportCurrentPDF = () => {
                const spec = buildActiveReportSpec();
                exportSchoolPDF(spec);
              };
              const printCurrentListOnly = () => {
                const spec = buildActiveReportSpec();
                printSchoolReportList(spec);
              };

              // SE UM MAPA FOI SELECIONADO: ABRE NA PRÓPRIA PÁGINA DEDICADA (NUNCA MODAL EM FRENTE À PÁGINA)
              if (activeReportModal) {
                const currentMeta = REPORT_CATALOG.find(c => c.id === activeReportModal);
                return (
                  <div className="space-y-5">
                    {/* BARRA DE NAVEGAÇÃO DA PÁGINA DO MAPA */}
                    <div className="bg-white border border-zinc-200 p-4 shadow-xs rounded-xs flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 no-print">
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => setActiveReportModal(null)}
                          className="bg-blue-900 hover:bg-blue-950 text-white px-4 py-2 text-xs font-black uppercase tracking-wider flex items-center gap-2 rounded-xs shadow-xs cursor-pointer transition-all"
                        >
                          <ArrowLeft size={14} /> Voltar aos Mapas
                        </button>
                        <div>
                          <h3 className="text-sm font-black text-blue-950 uppercase tracking-wider">{currentMeta?.title}</h3>
                          <p className="text-[11px] text-zinc-500">{currentMeta?.desc}</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {(activeReportModal === 'pauta_geral' || activeReportModal === 'inadimplencia' || activeReportModal === 'ficha_aluno' || activeReportModal === 'assiduidade') && (
                          <div className="flex items-center gap-1.5 bg-zinc-50 px-2.5 py-1.5 border border-zinc-200 rounded-xs">
                            <Filter size={13} className="text-blue-900" />
                            <select value={reportTurmaFilter} onChange={e => setReportTurmaFilter(e.target.value)} className="bg-transparent text-xs font-bold text-zinc-800 focus:outline-none">
                              <option value="Todas">Todas as Turmas</option>
                              {turmas.map(t => <option key={t.id} value={t.nome}>{t.nome}</option>)}
                            </select>
                          </div>
                        )}

                        {activeReportModal === 'pauta_geral' && (
                          <>
                            <div className="flex items-center gap-1.5 bg-zinc-50 px-2.5 py-1.5 border border-zinc-200 rounded-xs">
                              <select value={reportTrimestreFilter} onChange={e => setReportTrimestreFilter(e.target.value)} className="bg-transparent text-xs font-bold text-zinc-800 focus:outline-none">
                                <option value="Todos">Todos Trimestres</option>
                                <option value="1º Trimestre">1º Trimestre</option>
                                <option value="2º Trimestre">2º Trimestre</option>
                                <option value="3º Trimestre">3º Trimestre</option>
                              </select>
                            </div>
                            <div className="flex items-center gap-1.5 bg-zinc-50 px-2.5 py-1.5 border border-zinc-200 rounded-xs">
                              <select value={reportSituacaoFilter} onChange={e => setReportSituacaoFilter(e.target.value)} className="bg-transparent text-xs font-bold text-zinc-800 focus:outline-none">
                                <option value="Todos">Aprov. / Rec. / Reprov.</option>
                                <option value="Aprovado">Somente Aprovados</option>
                                <option value="Recurso">Somente Recurso</option>
                                <option value="Reprovado">Somente Reprovados</option>
                              </select>
                            </div>
                          </>
                        )}

                        {(activeReportModal === 'inadimplencia' || activeReportModal === 'assiduidade' || activeReportModal === 'provas_anuncios') && (
                          <div className="flex items-center gap-1.5 bg-zinc-50 px-2.5 py-1.5 border border-zinc-200 rounded-xs">
                            <select value={reportMesFilter} onChange={e => setReportMesFilter(e.target.value)} className="bg-transparent text-xs font-bold text-zinc-800 focus:outline-none">
                              <option value="Todos">Todos os Meses</option>
                              {MESES_LIST.map(m => <option key={m} value={m}>{m}</option>)}
                            </select>
                          </div>
                        )}

                        {activeReportModal === 'ficha_aluno' && (
                          <div className="flex items-center gap-1.5 bg-zinc-50 px-2.5 py-1.5 border border-zinc-200 rounded-xs">
                            <Users size={13} className="text-blue-900" />
                            <select
                              value={fichaAlunoAtual?.nome || ''}
                              onChange={e => setSelectedReportAlunoNome(e.target.value)}
                              className="bg-transparent text-xs font-bold text-zinc-800 focus:outline-none max-w-[220px]"
                            >
                              {alunosFiltradosFicha.map(a => (
                                <option key={a.id} value={a.nome}>{a.nome} ({a.matricula})</option>
                              ))}
                            </select>
                          </div>
                        )}

                        <button type="button" onClick={printCurrentListOnly} className="bg-blue-900 hover:bg-blue-950 text-white px-3.5 py-2 text-xs font-black uppercase flex items-center gap-1.5 rounded-xs cursor-pointer" title="Imprimir somente a lista do relatório">
                          <Printer size={14} /> Imprimir Lista
                        </button>
                        <button type="button" onClick={exportCurrentPDF} className="bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 text-xs font-black uppercase flex items-center gap-1.5 rounded-xs cursor-pointer">
                          <FileText size={14} /> Baixar PDF
                        </button>
                        <button type="button" onClick={exportCurrentExcel} className="bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-black uppercase flex items-center gap-1.5 rounded-xs cursor-pointer">
                          <FileSpreadsheet size={14} /> Baixar Excel
                        </button>
                      </div>
                    </div>

                    {/* ATALHOS RÁPIDOS PARA ALTERNAR ENTRE MAPAS NA PRÓPRIA PÁGINA */}
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-print">
                      {REPORT_CATALOG.map(cat => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setActiveReportModal(cat.id)}
                          className={`flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider rounded-xs border whitespace-nowrap transition-all cursor-pointer ${
                            activeReportModal === cat.id
                              ? 'bg-blue-900 text-white border-blue-900 shadow-xs'
                              : 'bg-white text-zinc-600 border-zinc-200 hover:border-blue-900 hover:text-blue-900'
                          }`}
                        >
                          <cat.icon size={13} />
                          {cat.title}
                        </button>
                      ))}
                    </div>

                    {/* CORPO DA PÁGINA DEDICADA DO MAPA */}
                    <div className="bg-white border border-zinc-200 p-6 md:p-8 shadow-xs rounded-xs space-y-6 font-sans text-xs">
                      {/* TIMBRE ESCOLAR COM LOGOTIPO CONFIGURADO */}
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b-2 border-blue-900 pb-4">
                        <div className="flex items-center gap-3">
                          {institutionInfo.logo_url && (
                            <img src={institutionInfo.logo_url} alt="Logo" className="h-12 w-auto object-contain border border-zinc-200 p-0.5 bg-white" />
                          )}
                          <div>
                            <h2 className="text-base font-black text-blue-950 uppercase">{institutionInfo.nome}</h2>
                            <h3 className="text-xs font-bold text-zinc-600 uppercase">MINISTÉRIO DA EDUCAÇÃO • GESTÃO ESCOLAR</h3>
                            <p className="text-[10px] text-zinc-500 font-mono mt-0.5">NIF: {institutionInfo.nif} • {institutionInfo.endereco}</p>
                          </div>
                        </div>
                        <div className="sm:text-right">
                          <span className="text-[10px] font-black text-blue-900 uppercase block">{currentMeta?.title}</span>
                          <span className="text-[10px] text-zinc-500 uppercase block mt-0.5">
                            Filtros: Turma: {reportTurmaFilter} • Mês: {reportMesFilter}
                          </span>
                          <span className="font-mono font-bold text-zinc-900 text-xs mt-0.5 block">Emitido em: {new Date().toLocaleDateString('pt-AO')}</span>
                        </div>
                      </div>

                      {/* 1. PAUTA GERAL — APROVADOS, REPROVADOS & RECURSO */}
                      {activeReportModal === 'pauta_geral' && (
                        <div className="space-y-5">
                          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                            <div className="bg-blue-50/60 border border-blue-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-blue-900 uppercase">Total Avaliações</span>
                              <p className="text-xl font-black text-blue-950 mt-1">{pautaRows.length}</p>
                            </div>
                            <div className="bg-emerald-50/70 border border-emerald-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-emerald-800 uppercase">Aprovados (MT ≥ 10)</span>
                              <p className="text-xl font-black text-emerald-700 mt-1">{pautaAprovados} <span className="text-xs font-bold">({pautaTaxaAprov}%)</span></p>
                            </div>
                            <div className="bg-amber-50/70 border border-amber-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-amber-800 uppercase">Em Recurso</span>
                              <p className="text-xl font-black text-amber-700 mt-1">{pautaRecurso}</p>
                            </div>
                            <div className="bg-rose-50/70 border border-rose-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-rose-800 uppercase">Reprovados</span>
                              <p className="text-xl font-black text-rose-700 mt-1">{pautaReprovados}</p>
                            </div>
                            <div className="bg-zinc-50 border border-zinc-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-zinc-600 uppercase">Média Geral</span>
                              <p className="text-xl font-black text-blue-900 mt-1">{pautaMediaGeral} val.</p>
                            </div>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead>
                                <tr className="bg-blue-900 text-white text-[10px] font-black uppercase tracking-wider">
                                  <th className="p-2.5 text-center w-10">Nº</th>
                                  <th className="p-2.5">Matrícula</th>
                                  <th className="p-2.5">Aluno</th>
                                  <th className="p-2.5">Turma</th>
                                  <th className="p-2.5">Disciplina</th>
                                  <th className="p-2.5">Prova / Data</th>
                                  <th className="p-2.5">Trimestre</th>
                                  <th className="p-2.5 text-center">MAC</th>
                                  <th className="p-2.5 text-center">NPP</th>
                                  <th className="p-2.5 text-center">NPT</th>
                                  <th className="p-2.5 text-center">Média (MT)</th>
                                  <th className="p-2.5 text-center">Situação</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-200 font-mono">
                                {pautaRows.length === 0 ? (
                                  <tr><td colSpan={12} className="p-8 text-center font-sans text-zinc-400 italic">Sem avaliações encontradas para os filtros seleccionados.</td></tr>
                                ) : pautaRows.map((n, idx) => (
                                  <tr key={n.id || idx} className="hover:bg-blue-50/30">
                                    <td className="p-2.5 text-center text-zinc-500">{idx + 1}</td>
                                    <td className="p-2.5 text-zinc-600">{n.matricula}</td>
                                    <td className="p-2.5 font-sans font-bold text-zinc-900">{n.aluno_nome}</td>
                                    <td className="p-2.5 font-sans text-zinc-700">{n.turma}</td>
                                    <td className="p-2.5 font-sans text-zinc-700">{n.disciplina}</td>
                                    <td className="p-2.5 font-sans text-zinc-500 text-[11px]">{n.tipo_avaliacao} • <span className="font-mono">{n.data_avaliacao}</span></td>
                                    <td className="p-2.5 font-sans text-zinc-500">{n.trimestre || '1º Trimestre'}</td>
                                    <td className="p-2.5 text-center">{n.mac}</td>
                                    <td className="p-2.5 text-center">{n.npp}</td>
                                    <td className="p-2.5 text-center">{n.npt}</td>
                                    <td className="p-2.5 text-center font-black text-blue-900">{n.mt}</td>
                                    <td className="p-2.5 text-center font-sans font-bold">
                                      <span className={`px-2 py-0.5 text-[10px] font-black rounded-xs ${
                                        n.situacao === 'APROVADO' ? 'bg-emerald-100 text-emerald-800' :
                                        n.situacao === 'RECURSO' ? 'bg-amber-100 text-amber-800' :
                                        'bg-red-100 text-red-700'
                                      }`}>
                                        {n.situacao}
                                      </span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* 1B. PROVAS, AVALIAÇÕES, DATAS & ANÚNCIOS */}
                      {activeReportModal === 'provas_anuncios' && (
                        <div className="space-y-5">
                          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                            <div className="bg-cyan-50/70 border border-cyan-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-cyan-900 uppercase">Provas & Calendário</span>
                              <p className="text-xl font-black text-cyan-950 mt-1">{pedagsExamesCalendario.length}</p>
                            </div>
                            <div className="bg-pink-50/70 border border-pink-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-pink-900 uppercase">Anúncios Publicados</span>
                              <p className="text-xl font-black text-pink-800 mt-1">{anunciosList.length}</p>
                            </div>
                            <div className="bg-blue-50/70 border border-blue-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-blue-900 uppercase">Avaliações Registadas</span>
                              <p className="text-xl font-black text-blue-950 mt-1">{notas.length}</p>
                            </div>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead>
                                <tr className="bg-blue-900 text-white text-[10px] font-black uppercase tracking-wider">
                                  <th className="p-2.5 text-center w-10">Nº</th>
                                  <th className="p-2.5">Categoria</th>
                                  <th className="p-2.5">Título / Assunto</th>
                                  <th className="p-2.5">Detalhes / Turma / Destinatário</th>
                                  <th className="p-2.5">Data</th>
                                  <th className="p-2.5 text-center">Estado</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-200">
                                {provasAnunciosRows.length === 0 ? (
                                  <tr><td colSpan={6} className="p-8 text-center text-zinc-400 italic">Nenhuma prova, exame, data académica ou anúncio registado.</td></tr>
                                ) : provasAnunciosRows.map((it, idx) => (
                                  <tr key={idx} className="hover:bg-cyan-50/20">
                                    <td className="p-2.5 text-center font-mono text-zinc-500">{idx + 1}</td>
                                    <td className="p-2.5"><span className="px-2 py-0.5 text-[10px] font-black uppercase bg-cyan-50 text-cyan-900">{it.origem}</span></td>
                                    <td className="p-2.5 font-bold text-zinc-900">{it.titulo}</td>
                                    <td className="p-2.5 text-zinc-700">{it.detalhe}</td>
                                    <td className="p-2.5 font-mono text-zinc-600">{it.data}</td>
                                    <td className="p-2.5 text-center"><span className="px-2 py-0.5 text-[10px] font-black uppercase bg-emerald-100 text-emerald-800">{it.estado}</span></td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* 2. INADIMPLÊNCIA */}
                      {activeReportModal === 'inadimplencia' && (
                        <div className="space-y-5">
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                            <div className="bg-zinc-50 border border-zinc-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-zinc-600 uppercase">Registos Pendentes</span>
                              <p className="text-xl font-black text-zinc-900 mt-1">{inadimplenciaRows.length}</p>
                            </div>
                            <div className="bg-blue-50/60 border border-blue-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-blue-900 uppercase">Valor Base em Aberto</span>
                              <p className="text-xl font-black text-blue-950 mt-1">{fmtAOA(inadTotalBase)}</p>
                            </div>
                            <div className="bg-amber-50 border border-amber-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-amber-800 uppercase">Multas Acumuladas</span>
                              <p className="text-xl font-black text-amber-700 mt-1">{fmtAOA(inadTotalMulta)}</p>
                            </div>
                            <div className="bg-rose-50 border border-rose-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-rose-800 uppercase">Total em Dívida</span>
                              <p className="text-xl font-black text-rose-700 mt-1">{fmtAOA(inadTotalFinal)}</p>
                            </div>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead>
                                <tr className="bg-blue-900 text-white text-[10px] font-black uppercase tracking-wider">
                                  <th className="p-2.5 text-center w-10">Nº</th>
                                  <th className="p-2.5">Aluno</th>
                                  <th className="p-2.5">Turma</th>
                                  <th className="p-2.5">Encarregado / Tel.</th>
                                  <th className="p-2.5">Mês Ref.</th>
                                  <th className="p-2.5 text-right">Valor Base</th>
                                  <th className="p-2.5 text-right">Multa Atraso</th>
                                  <th className="p-2.5 text-right">Desconto</th>
                                  <th className="p-2.5 text-right">Total Devedor</th>
                                  <th className="p-2.5 text-center">Estado</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-200">
                                {inadimplenciaRows.length === 0 ? (
                                  <tr><td colSpan={10} className="p-8 text-center text-zinc-400 italic">Nenhuma propina em atraso encontrada para os filtros aplicados.</td></tr>
                                ) : inadimplenciaRows.map((p, idx) => (
                                  <tr key={p.id || idx} className="hover:bg-rose-50/20">
                                    <td className="p-2.5 text-center text-zinc-500 font-mono">{idx + 1}</td>
                                    <td className="p-2.5 font-bold text-zinc-900">{p.aluno_nome}</td>
                                    <td className="p-2.5 text-zinc-600">{p.turma}</td>
                                    <td className="p-2.5 text-zinc-600">{p.encarregado} <span className="font-mono text-[10px] text-zinc-400 block">{p.encarregado_tel}</span></td>
                                    <td className="p-2.5 text-zinc-700">{p.mes} / {p.ano_lectivo}</td>
                                    <td className="p-2.5 text-right font-mono text-zinc-700">{fmtAOA(p.valorBase)}</td>
                                    <td className="p-2.5 text-right font-mono text-red-600">+{fmtAOA(p.multa)}</td>
                                    <td className="p-2.5 text-right font-mono text-emerald-700">-{fmtAOA(p.desconto)}</td>
                                    <td className="p-2.5 text-right font-mono font-black text-red-700">{fmtAOA(p.valorFinal)}</td>
                                    <td className="p-2.5 text-center">
                                      <span className="px-2 py-0.5 text-[9px] font-black uppercase bg-red-100 text-red-800 rounded-xs">PENDENTE</span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                              <tfoot>
                                <tr className="bg-zinc-100 font-black text-xs border-t-2 border-blue-900">
                                  <td colSpan={5} className="p-2.5 text-blue-950 uppercase">TOTAIS CONSOLIDADOS</td>
                                  <td className="p-2.5 text-right font-mono">{fmtAOA(inadTotalBase)}</td>
                                  <td className="p-2.5 text-right font-mono text-red-600">+{fmtAOA(inadTotalMulta)}</td>
                                  <td className="p-2.5 text-right font-mono text-emerald-700">-{fmtAOA(inadTotalDesconto)}</td>
                                  <td className="p-2.5 text-right font-mono text-red-700">{fmtAOA(inadTotalFinal)}</td>
                                  <td />
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* 3. FICHA BIOGRÁFICA DO ALUNO */}
                      {activeReportModal === 'ficha_aluno' && (
                        <div className="space-y-6">
                          {!fichaAlunoAtual ? (
                            <div className="p-8 text-center text-zinc-400 italic border border-zinc-200">Nenhum aluno encontrado para a turma selecionada.</div>
                          ) : (
                            <>
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-blue-50/40 border border-blue-200 p-5 rounded-xs">
                                <div className="space-y-1.5">
                                  <span className="text-[10px] font-black text-blue-900 uppercase tracking-wider">Identificação & Foto do Aluno</span>
                                  <div className="flex items-center gap-3 pt-1">
                                    {fichaAlunoAtual.foto_url ? (
                                      <img src={fichaAlunoAtual.foto_url} alt={fichaAlunoAtual.nome} className="w-16 h-16 rounded-md object-cover border-2 border-blue-900 shrink-0" />
                                    ) : (
                                      <div className="w-16 h-16 rounded-md bg-blue-100 text-blue-900 flex items-center justify-center font-black text-lg border-2 border-blue-900 shrink-0">{(fichaAlunoAtual.nome || 'AL').slice(0, 2).toUpperCase()}</div>
                                    )}
                                    <div>
                                      <h4 className="text-base font-black text-blue-950 uppercase">{fichaAlunoAtual.nome}</h4>
                                      <p className="text-xs text-zinc-700"><strong>Matrícula:</strong> <span className="font-mono text-blue-900">{fichaAlunoAtual.matricula}</span></p>
                                      <p className="text-xs text-zinc-700"><strong>B.I. / NIF:</strong> <span className="font-mono">{fichaAlunoAtual.bi_numero || fichaAlunoAtual.nif || '—'}</span></p>
                                    </div>
                                  </div>
                                  <p className="text-xs text-zinc-700"><strong>Nascimento / Género:</strong> {fichaAlunoAtual.data_nascimento || '—'} ({fichaAlunoAtual.genero || 'M'}) • <strong>G. Sang.:</strong> {fichaAlunoAtual.grupo_sanguineo || '—'}</p>
                                  <p className="text-xs text-zinc-700"><strong>Morada:</strong> {fichaAlunoAtual.morada || '—'}</p>
                                </div>
                                <div className="space-y-1.5">
                                  <span className="text-[10px] font-black text-blue-900 uppercase tracking-wider">Enquadramento Académico</span>
                                  <p className="text-xs text-zinc-700"><strong>Classe / Turma:</strong> {fichaAlunoAtual.classe} • {fichaAlunoAtual.turma}</p>
                                  <p className="text-xs text-zinc-700"><strong>Curso:</strong> {fichaAlunoAtual.curso || 'Ensino Geral'}</p>
                                  <p className="text-xs text-zinc-700"><strong>Turno:</strong> {fichaAlunoAtual.turno || 'Manhã'} • <strong>Data Matrícula:</strong> {fichaAlunoAtual.data_matricula || '—'}</p>
                                  <p className="text-xs text-zinc-700"><strong>Propina Mensal Base:</strong> <span className="font-bold text-blue-950">{fmtAOA(fichaAlunoAtual.valor_propina || 0)}</span></p>
                                  <button type="button" onClick={() => setCartaoEstudanteAluno(fichaAlunoAtual)} className="mt-2 px-3 py-1.5 bg-[#003366] text-white text-[10px] font-black uppercase inline-flex items-center gap-1.5 cursor-pointer rounded-xs">
                                    <QrCode size={12} /> Gerar Cartão Escolar
                                  </button>
                                </div>
                                <div className="space-y-1.5">
                                  <span className="text-[10px] font-black text-blue-900 uppercase tracking-wider">Encarregado, Saúde & Docs</span>
                                  <p className="text-xs text-zinc-700"><strong>Encarregado:</strong> {fichaAlunoAtual.encarregado || '—'} ({fichaAlunoAtual.encarregado_parentesco || 'Responsável'})</p>
                                  <p className="text-xs text-zinc-700"><strong>Telefone / Email:</strong> <span className="font-mono">{fichaAlunoAtual.encarregado_tel || '—'}</span> • {fichaAlunoAtual.encarregado_email || '—'}</p>
                                  <p className="text-xs text-zinc-700"><strong>NIF / Profissão:</strong> <span className="font-mono">{fichaAlunoAtual.encarregado_nif || '—'}</span> • {fichaAlunoAtual.encarregado_profissao || '—'}</p>
                                  <p className="text-xs text-zinc-700"><strong>Registo Médico:</strong> {fichaAlunoAtual.historico_medico || 'Sem observações'}</p>
                                  <p className="text-xs text-zinc-700"><strong>Documentos Anexos:</strong> {fichaDocsAluno.length} registo(s) digitais</p>
                                </div>
                              </div>

                              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                                <div className="bg-white border border-zinc-200 p-3 rounded-xs">
                                  <span className="text-[10px] font-black text-zinc-500 uppercase">Média Académica</span>
                                  <p className="text-xl font-black text-blue-900 mt-1">{fichaMedia} val.</p>
                                </div>
                                <div className="bg-white border border-zinc-200 p-3 rounded-xs">
                                  <span className="text-[10px] font-black text-zinc-500 uppercase">Disciplinas Avaliadas</span>
                                  <p className="text-xl font-black text-zinc-900 mt-1">{fichaNotas.length}</p>
                                </div>
                                <div className="bg-emerald-50/60 border border-emerald-200 p-3 rounded-xs">
                                  <span className="text-[10px] font-black text-emerald-800 uppercase">Total Propinas Pagas</span>
                                  <p className="text-xl font-black text-emerald-700 mt-1">{fmtAOA(fichaTotalPago)}</p>
                                </div>
                                <div className="bg-rose-50/60 border border-rose-200 p-3 rounded-xs">
                                  <span className="text-[10px] font-black text-rose-800 uppercase">Dívida em Aberto</span>
                                  <p className="text-xl font-black text-rose-700 mt-1">{fmtAOA(fichaTotalDivida)}</p>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                                <div className="space-y-2">
                                  <h4 className="text-xs font-black text-blue-950 uppercase border-b border-zinc-200 pb-1">Histórico de Avaliações ({fichaNotas.length})</h4>
                                  <table className="w-full text-left text-xs border-collapse">
                                    <thead>
                                      <tr className="bg-zinc-100 text-[10px] font-black text-zinc-600 uppercase">
                                        <th className="p-2">Disciplina</th>
                                        <th className="p-2">Trim.</th>
                                        <th className="p-2 text-center">MAC</th>
                                        <th className="p-2 text-center">NPP</th>
                                        <th className="p-2 text-center">NPT</th>
                                        <th className="p-2 text-center">MT</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-zinc-200 font-mono">
                                      {fichaNotas.length === 0 ? (
                                        <tr><td colSpan={6} className="p-4 text-center font-sans text-zinc-400 italic">Sem notas registadas.</td></tr>
                                      ) : fichaNotas.map((n, i) => (
                                        <tr key={n.id || i}>
                                          <td className="p-2 font-sans font-bold text-zinc-800">{n.disciplina}</td>
                                          <td className="p-2 font-sans text-zinc-500">{n.trimestre}</td>
                                          <td className="p-2 text-center">{n.mac}</td>
                                          <td className="p-2 text-center">{n.npp}</td>
                                          <td className="p-2 text-center">{n.npt}</td>
                                          <td className="p-2 text-center font-black text-blue-900">{n.mt}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>

                                <div className="space-y-2">
                                  <h4 className="text-xs font-black text-blue-950 uppercase border-b border-zinc-200 pb-1">Propinas & Assiduidade</h4>
                                  <table className="w-full text-left text-xs border-collapse">
                                    <thead>
                                      <tr className="bg-zinc-100 text-[10px] font-black text-zinc-600 uppercase">
                                        <th className="p-2">Mês</th>
                                        <th className="p-2 text-right">Valor</th>
                                        <th className="p-2 text-center">Estado</th>
                                        <th className="p-2">Recibo / Data</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-zinc-200">
                                      {fichaPropinas.length === 0 ? (
                                        <tr><td colSpan={4} className="p-4 text-center text-zinc-400 italic">Sem movimentos financeiros.</td></tr>
                                      ) : fichaPropinas.map((pr, i) => (
                                        <tr key={pr.id || i}>
                                          <td className="p-2 font-bold text-zinc-800">{pr.mes} / {pr.ano_lectivo}</td>
                                          <td className="p-2 text-right font-mono font-bold">{fmtAOA(pr.valor_final || pr.valor_base || 0)}</td>
                                          <td className="p-2 text-center">
                                            <span className={`px-2 py-0.5 text-[9px] font-black uppercase rounded-xs ${pr.status === 'pago' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'}`}>
                                              {pr.status === 'pago' ? 'PAGO' : 'PENDENTE'}
                                            </span>
                                          </td>
                                          <td className="p-2 font-mono text-zinc-500">{pr.recibo_n || '—'}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                  {fichaDisciplina.length > 0 && (
                                    <div className="pt-2 space-y-1">
                                      <span className="text-[10px] font-black text-zinc-500 uppercase block">Registos Disciplinares ({fichaDisciplina.length}):</span>
                                      {fichaDisciplina.map((dc, i) => (
                                        <div key={dc.id || i} className="text-[11px] bg-zinc-50 border border-zinc-200 px-2.5 py-1.5 rounded-xs flex justify-between gap-2">
                                          <span><strong>{dc.tipo_registo}:</strong> {dc.descricao}</span>
                                          <span className="font-mono text-zinc-400 shrink-0">{dc.data_ocorrencia}</span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            </>
                          )}
                        </div>
                      )}

                      {/* 4. CORPO DOCENTE & DESEMPENHO DOS PROFESSORES */}
                      {activeReportModal === 'corpo_docente' && (
                        <div className="space-y-5">
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                            <div className="bg-blue-50/60 border border-blue-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-blue-900 uppercase">Total Docentes</span>
                              <p className="text-xl font-black text-blue-950 mt-1">{docentesRows.length}</p>
                            </div>
                            <div className="bg-zinc-50 border border-zinc-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-zinc-600 uppercase">Carga Horária Total</span>
                              <p className="text-xl font-black text-zinc-900 mt-1">{docenteTotalCarga}h / sem.</p>
                            </div>
                            <div className="bg-amber-50 border border-amber-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-amber-800 uppercase">Média Salarial</span>
                              <p className="text-xl font-black text-amber-900 mt-1">{fmtAOA(docenteMediaSalario)}</p>
                            </div>
                            <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-emerald-800 uppercase">Folha Salarial Mensal</span>
                              <p className="text-xl font-black text-emerald-700 mt-1">{fmtAOA(docenteTotalSalario)}</p>
                            </div>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead>
                                <tr className="bg-blue-900 text-white text-[10px] font-black uppercase tracking-wider">
                                  <th className="p-2.5 text-center w-10">Nº</th>
                                  <th className="p-2.5">Docente</th>
                                  <th className="p-2.5">Disciplina</th>
                                  <th className="p-2.5">Grau / Contrato</th>
                                  <th className="p-2.5 text-center">Carga</th>
                                  <th className="p-2.5 text-center">Avaliações</th>
                                  <th className="p-2.5 text-center">Média Alunos</th>
                                  <th className="p-2.5 text-center">% Aprov.</th>
                                  <th className="p-2.5 text-center">Desempenho</th>
                                  <th className="p-2.5">Observações</th>
                                  <th className="p-2.5 text-right">Salário Base</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-200">
                                {docentesRows.length === 0 ? (
                                  <tr><td colSpan={11} className="p-8 text-center text-zinc-400 italic">Nenhum docente registado.</td></tr>
                                ) : docentesRows.map((p, idx) => (
                                  <tr key={p.id || idx} className="hover:bg-amber-50/20">
                                    <td className="p-2.5 text-center text-zinc-500 font-mono">{idx + 1}</td>
                                    <td className="p-2.5 font-bold text-zinc-900">{p.nome} <span className="block text-[10px] font-mono text-zinc-400">{p.telefone || p.email || ''}</span></td>
                                    <td className="p-2.5 font-semibold text-blue-900">{p.disciplina}</td>
                                    <td className="p-2.5 text-zinc-700">{p.grau_academico} • {p.contrato || 'Efetivo'}</td>
                                    <td className="p-2.5 text-center font-mono">{p.cargaNum}h</td>
                                    <td className="p-2.5 text-center font-mono">{p.totalAvaliacoes}</td>
                                    <td className="p-2.5 text-center font-mono font-bold text-blue-900">{p.mediaTurmas}</td>
                                    <td className="p-2.5 text-center font-mono font-bold text-emerald-700">{p.taxaAprov}%</td>
                                    <td className="p-2.5 text-center font-mono font-black text-amber-800">{p.notaDesempenho}</td>
                                    <td className="p-2.5 text-zinc-600">{p.obsDesempenho}</td>
                                    <td className="p-2.5 text-right font-mono font-bold text-zinc-900">{fmtAOA(p.salarioNum)}</td>
                                  </tr>
                                ))}
                              </tbody>
                              <tfoot>
                                <tr className="bg-zinc-100 font-black text-xs border-t-2 border-blue-900">
                                  <td colSpan={4} className="p-2.5 text-blue-950 uppercase">TOTAIS DO CORPO DOCENTE ({docentesRows.length})</td>
                                  <td className="p-2.5 text-center font-mono">{docenteTotalCarga}h</td>
                                  <td colSpan={5} />
                                  <td className="p-2.5 text-right font-mono text-blue-950">{fmtAOA(docenteTotalSalario)}</td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* 5. COMPORTAMENTO, DISCIPLINA & FALTAS (JUSTIFICADAS VS INJUSTIFICADAS) */}
                      {activeReportModal === 'assiduidade' && (
                        <div className="space-y-5">
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                            <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-emerald-800 uppercase">Faltas Justificadas</span>
                              <p className="text-xl font-black text-emerald-700 mt-1">{faltasJustificadas}</p>
                            </div>
                            <div className="bg-rose-50 border border-rose-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-rose-800 uppercase">Faltas Injustificadas</span>
                              <p className="text-xl font-black text-rose-700 mt-1">{faltasInjustificadas}</p>
                            </div>
                            <div className="bg-amber-50 border border-amber-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-amber-800 uppercase">Comportamento / Sanções</span>
                              <p className="text-xl font-black text-amber-800 mt-1">{totalAdvertencias}</p>
                            </div>
                            <div className="bg-blue-50 border border-blue-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-blue-800 uppercase">Elogios & Mérito</span>
                              <p className="text-xl font-black text-blue-900 mt-1">{totalElogios}</p>
                            </div>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead>
                                <tr className="bg-blue-900 text-white text-[10px] font-black uppercase tracking-wider">
                                  <th className="p-2.5 text-center w-10">Nº</th>
                                  <th className="p-2.5">Data</th>
                                  <th className="p-2.5">Aluno</th>
                                  <th className="p-2.5">Turma</th>
                                  <th className="p-2.5">Encarregado</th>
                                  <th className="p-2.5">Tipo</th>
                                  <th className="p-2.5">Descrição da Ocorrência / Conduta</th>
                                  <th className="p-2.5 text-center">Falta / Situação</th>
                                  <th className="p-2.5">Medidas Tomadas</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-200">
                                {assiduidadeRows.length === 0 ? (
                                  <tr><td colSpan={9} className="p-8 text-center text-zinc-400 italic">Nenhum registo de assiduidade/disciplina encontrado para os filtros selecionados.</td></tr>
                                ) : assiduidadeRows.map((dc, idx) => (
                                  <tr key={dc.id || idx} className="hover:bg-amber-50/20">
                                    <td className="p-2.5 text-center font-mono text-zinc-500">{idx + 1}</td>
                                    <td className="p-2.5 font-mono text-zinc-600">{dc.data_ocorrencia}</td>
                                    <td className="p-2.5 font-bold text-zinc-900">{dc.aluno_nome}</td>
                                    <td className="p-2.5 text-zinc-600">{dc.turmaReal}</td>
                                    <td className="p-2.5 text-zinc-600">{dc.encarregado}</td>
                                    <td className="p-2.5">
                                      <span className={`px-2 py-0.5 text-[9px] font-black uppercase rounded-xs ${
                                        dc.tipo_registo === 'Elogio' ? 'bg-emerald-100 text-emerald-800' :
                                        dc.tipo_registo === 'Falta' ? 'bg-amber-100 text-amber-800' :
                                        'bg-red-100 text-red-800'
                                      }`}>{dc.tipo_registo}</span>
                                    </td>
                                    <td className="p-2.5 text-zinc-700">{dc.descricao}</td>
                                    <td className="p-2.5 text-center font-bold">
                                      <span className={`px-2 py-0.5 text-[9px] font-black uppercase ${dc.justificada ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'}`}>
                                        {dc.justificada ? 'Justificada' : 'Injustificada'}
                                      </span>
                                    </td>
                                    <td className="p-2.5 text-zinc-600">{dc.medidas_tomadas || '—'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* 6B. SEGURANÇAS, PROJETOS & ATIVIDADES */}
                      {activeReportModal === 'seguranca_projetos' && (
                        <div className="space-y-5">
                          <div className="grid grid-cols-2 gap-3">
                            <div className="bg-slate-50 border border-slate-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-slate-700 uppercase">Seguranças Registados</span>
                              <p className="text-xl font-black text-slate-900 mt-1">{segurancasList.length}</p>
                            </div>
                            <div className="bg-indigo-50 border border-indigo-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-indigo-800 uppercase">Projetos & Atividades</span>
                              <p className="text-xl font-black text-indigo-900 mt-1">{projetosList.length}</p>
                            </div>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead>
                                <tr className="bg-blue-900 text-white text-[10px] font-black uppercase">
                                  <th className="p-2.5">Área</th>
                                  <th className="p-2.5">Nome / Título</th>
                                  <th className="p-2.5">Posto / Categoria</th>
                                  <th className="p-2.5">Turno / Responsável</th>
                                  <th className="p-2.5">Contacto / Data</th>
                                  <th className="p-2.5 text-center">Estado</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-200">
                                {segurancasList.length + projetosList.length === 0 ? (
                                  <tr><td colSpan={6} className="p-8 text-center text-zinc-400 italic">Nenhum segurança ou projeto escolar registado.</td></tr>
                                ) : (
                                  <>
                                    {segurancasList.map(s => (
                                      <tr key={s.id}><td className="p-2.5 font-bold text-slate-800">Segurança</td><td className="p-2.5 font-bold">{s.nome}</td><td className="p-2.5">{s.posto}</td><td className="p-2.5">{s.turno}</td><td className="p-2.5 font-mono">{s.telefone}</td><td className="p-2.5 text-center">{s.estado}</td></tr>
                                    ))}
                                    {projetosList.map(p => (
                                      <tr key={p.id}><td className="p-2.5 font-bold text-indigo-800">Projeto / Atividade</td><td className="p-2.5 font-bold">{p.titulo}</td><td className="p-2.5">{p.categoria}</td><td className="p-2.5">{p.responsavel || '—'}</td><td className="p-2.5 font-mono">{p.data_inicio}</td><td className="p-2.5 text-center">{p.estado}</td></tr>
                                    ))}
                                  </>
                                )}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* 6. TRANSPORTE ESCOLAR */}
                      {activeReportModal === 'transporte' && (
                        <div className="space-y-5">
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                            <div className="bg-blue-50/60 border border-blue-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-blue-900 uppercase">Rotas Activas</span>
                              <p className="text-xl font-black text-blue-950 mt-1">{transporteRows.length}</p>
                            </div>
                            <div className="bg-zinc-50 border border-zinc-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-zinc-600 uppercase">Inscritos / Capacidade</span>
                              <p className="text-xl font-black text-zinc-900 mt-1">{transpInsTotal} / {transpCapTotal}</p>
                            </div>
                            <div className="bg-indigo-50 border border-indigo-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-indigo-800 uppercase">Ocupação Média</span>
                              <p className="text-xl font-black text-indigo-900 mt-1">{transpOcupMedia}%</p>
                            </div>
                            <div className="bg-emerald-50 border border-emerald-200 p-3 rounded-xs">
                              <span className="text-[10px] font-black text-emerald-800 uppercase">Receita Mensal Estimada</span>
                              <p className="text-xl font-black text-emerald-700 mt-1">{fmtAOA(transpReceitaTotal)}</p>
                            </div>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs border-collapse">
                              <thead>
                                <tr className="bg-blue-900 text-white text-[10px] font-black uppercase tracking-wider">
                                  <th className="p-2.5 text-center w-10">Nº</th>
                                  <th className="p-2.5">Rota / Percurso</th>
                                  <th className="p-2.5">Motorista & Tel.</th>
                                  <th className="p-2.5">Viatura</th>
                                  <th className="p-2.5 text-center">Inscritos / Cap.</th>
                                  <th className="p-2.5 text-center">Ocupação</th>
                                  <th className="p-2.5 text-right">Mensalidade</th>
                                  <th className="p-2.5 text-right">Receita Mensal</th>
                                  <th className="p-2.5 text-center">Estado</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-zinc-200">
                                {transporteRows.length === 0 ? (
                                  <tr><td colSpan={9} className="p-8 text-center text-zinc-400 italic">Nenhuma rota de transporte registada.</td></tr>
                                ) : transporteRows.map((r, idx) => (
                                  <tr key={r.id || idx} className="hover:bg-blue-50/20">
                                    <td className="p-2.5 text-center font-mono text-zinc-500">{idx + 1}</td>
                                    <td className="p-2.5 font-bold text-blue-950">{r.nome}</td>
                                    <td className="p-2.5 text-zinc-700">{r.motorista} <span className="font-mono text-[10px] text-zinc-400 block">{r.telefone}</span></td>
                                    <td className="p-2.5 text-zinc-700">{r.viatura}</td>
                                    <td className="p-2.5 text-center font-mono font-bold">{r.ins} / {r.cap} <span className="text-[10px] text-zinc-400">({r.vagasLivres} livres)</span></td>
                                    <td className="p-2.5 text-center font-mono font-bold text-blue-900">{r.ocupacaoPct}%</td>
                                    <td className="p-2.5 text-right font-mono">{fmtAOA(r.mensal)}</td>
                                    <td className="p-2.5 text-right font-mono font-bold text-emerald-700">{fmtAOA(r.receitaMensal)}</td>
                                    <td className="p-2.5 text-center">
                                      <span className={`px-2 py-0.5 text-[9px] font-black uppercase rounded-xs ${r.status === 'Em Rota' ? 'bg-blue-100 text-blue-900' : 'bg-zinc-100 text-zinc-600'}`}>{r.status}</span>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                              <tfoot>
                                <tr className="bg-zinc-100 font-black text-xs border-t-2 border-blue-900">
                                  <td colSpan={4} className="p-2.5 text-blue-950 uppercase">TOTAIS DO TRANSPORTE ESCOLAR</td>
                                  <td className="p-2.5 text-center font-mono">{transpInsTotal} / {transpCapTotal}</td>
                                  <td className="p-2.5 text-center font-mono">{transpOcupMedia}%</td>
                                  <td />
                                  <td className="p-2.5 text-right font-mono text-emerald-700">{fmtAOA(transpReceitaTotal)}</td>
                                  <td />
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              }

              // GRELA PRINCIPAL DE CARTÕES (SEM MODAL OVERLAY)
              return (
                <div className="bg-white border border-zinc-200 p-6 shadow-xs rounded-xs space-y-6">
                  <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-zinc-200 pb-4">
                    <div>
                      <h3 className="text-sm font-black text-zinc-900 uppercase tracking-wider">Centro de Relatórios & Mapas de Controlo</h3>
                      <p className="text-[10px] text-zinc-500">Selecione o mapa pretendido para abrir na respectiva página com filtros, cálculos e exportação</p>
                    </div>

                    {/* FILTROS DO PAINEL DE RELATÓRIOS */}
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-1.5 bg-zinc-50 p-1 border border-zinc-200 rounded-xs">
                        <Filter size={13} className="text-zinc-400 ml-1" />
                        <select value={reportTurmaFilter} onChange={e => setReportTurmaFilter(e.target.value)} className="bg-transparent text-xs font-bold text-zinc-700 focus:outline-none">
                          <option value="Todas">Todas as Turmas</option>
                          {turmas.map(t => <option key={t.id} value={t.nome}>{t.nome}</option>)}
                        </select>
                      </div>

                      <div className="flex items-center gap-1.5 bg-zinc-50 p-1 border border-zinc-200 rounded-xs">
                        <select value={reportMesFilter} onChange={e => setReportMesFilter(e.target.value)} className="bg-transparent text-xs font-bold text-zinc-700 focus:outline-none">
                          <option value="Todos">Todos os Meses</option>
                          {MESES_LIST.map(m => <option key={m} value={m}>{m}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {REPORT_CATALOG.map((r) => (
                      <div key={r.id} onClick={() => setActiveReportModal(r.id)} className={`p-5 border ${r.color} hover:shadow-md cursor-pointer transition-all bg-white flex flex-col justify-between min-h-[9.5rem] group rounded-xs`}>
                        <div className="flex items-start gap-3">
                          <div className="w-10 h-10 bg-zinc-100 group-hover:bg-blue-900 group-hover:text-white flex items-center justify-center transition-colors rounded-xs shrink-0">
                            <r.icon size={18} />
                          </div>
                          <div>
                            <h4 className="font-black uppercase text-xs text-zinc-900">{r.title}</h4>
                            <p className="text-[11px] text-zinc-500 mt-1 leading-snug">{r.desc}</p>
                          </div>
                        </div>
                        <div className="flex justify-between items-center pt-2 border-t border-zinc-100 mt-3">
                          <span className="text-[9px] font-bold text-zinc-400 uppercase">A4 • PDF • EXCEL</span>
                          <span className="text-[10px] font-black uppercase text-blue-900 group-hover:underline flex items-center gap-1">
                            Abrir Página <ArrowRight size={12} />
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {/* NOVAS ÁREAS DA GESTÃO ESCOLAR LIGADAS AO SUPABASE */}
            {['candidaturas', 'pedagogica', 'portal_encarregados', 'cantina', 'elearning', 'gestao_documental', 'comunicacao'].includes(activeTab) && (
              <SchoolExtendedModules
                activeTab={activeTab as ExtendedSchoolTabId}
                eid={eid}
                companyData={{ ...companyData, ...institutionInfo, nome_empresa: institutionInfo.nome }}
                activeUser={activeUser}
                alunos={alunos}
                setAlunos={setAlunos}
                professores={professores}
                turmas={turmas}
                propinas={propinas}
                notas={notas}
                disciplina={disciplina}
                onRedirectToTab={setActiveTab}
              />
            )}

            {/* SEGURANÇAS, PROJETOS & ATIVIDADES, ADMINISTRAÇÃO & LOGOTIPO */}
            {['seguranca', 'projetos', 'administracao'].includes(activeTab) && (
              <SchoolExtraTabs
                activeTab={activeTab as ExtraSchoolTabId}
                eid={eid}
                institution={institutionInfo}
                onInstitutionUpdated={(upd) => setInstitutionOverride(prev => ({ ...(prev || {}), ...upd }))}
                extRows={extRows}
                setExtRows={setExtRows}
                professores={professores}
                turmas={turmas}
                activeUser={activeUser}
                onReloadAll={fetchAllData}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* MODAL CARTÃO DE ESTUDANTE MODERNO COM LOGOTIPO, CONFIG GRÁFICA & QR */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {cartaoEstudanteAluno && (() => {
        const primary = institutionInfo.cor_primaria || '#003366';
        const secondary = institutionInfo.cor_secundaria || '#0ea5e9';
        const matchingTurma = turmas.find((t: any) =>
          (t.nome && cartaoEstudanteAluno.turma && t.nome === cartaoEstudanteAluno.turma) ||
          (t.id && cartaoEstudanteAluno.turma_id && t.id === cartaoEstudanteAluno.turma_id)
        );
        const anoLectivoCard = cartaoEstudanteAluno.ano_lectivo || matchingTurma?.ano_lectivo || new Date().getFullYear();
        const studentDocPhoto = extRows.find((r: any) =>
          r._tipo === 'escola_documento_aluno' &&
          (r.aluno_id === cartaoEstudanteAluno.id || (r.aluno_nome || '').toLowerCase() === (cartaoEstudanteAluno.nome || '').toLowerCase()) &&
          String(r.tipo_doc || r._titulo || '').toLowerCase().includes('foto')
        );
        const resolvedPhoto = cartaoEstudanteAluno.foto_url || studentDocPhoto?._url || studentDocPhoto?.url || '';
        const showLogo = institutionInfo.mostrar_logo !== false;
        const showCabecalho = institutionInfo.mostrar_cabecalho !== false;
        const showRodape = institutionInfo.mostrar_rodape !== false;
        const statusAluno = String(cartaoEstudanteAluno.status || 'ativo').toUpperCase();

        return (
          <div className="fixed inset-0 bg-black/75 backdrop-blur-xs z-50 flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="bg-white max-w-lg w-full border border-zinc-200 shadow-2xl p-5 relative rounded-lg space-y-4">
              <button type="button" onClick={() => setCartaoEstudanteAluno(null)} className="absolute top-3 right-3 text-zinc-400 hover:text-zinc-800 cursor-pointer"><X size={18} /></button>

              <div id="school-student-card-printable" className="rounded-xl overflow-hidden bg-white shadow-md border-2 relative" style={{ borderColor: primary }}>
                {/* Cabeçalho Institucional Dinâmico (Configurações Gráficas + Empresas) */}
                <div className="text-white px-4 py-3.5 flex items-center gap-3.5 relative overflow-hidden" style={{ background: `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)` }}>
                  {showLogo && (
                    institutionInfo.logo_url ? (
                      <img src={institutionInfo.logo_url} alt={institutionInfo.nome} className="w-14 h-14 object-contain bg-white rounded-lg p-1.5 shadow-sm shrink-0 border border-white/30" />
                    ) : (
                      <div className="w-13 h-13 rounded-lg bg-white/15 border border-white/25 flex items-center justify-center shrink-0"><GraduationCap size={24} /></div>
                    )
                  )}
                  <div className="min-w-0 flex-1">
                    <h3 className="font-black text-xs sm:text-sm uppercase tracking-wider leading-tight truncate">{institutionInfo.nome}</h3>
                    <p className="text-[10px] text-white/85 font-mono truncate mt-0.5">
                      NIF: {institutionInfo.nif || '—'} {institutionInfo.telefone ? `• Tel: ${institutionInfo.telefone}` : ''}
                    </p>
                    {showCabecalho && institutionInfo.cabecalho && (
                      <p className="text-[9px] text-white/90 italic truncate mt-0.5">{institutionInfo.cabecalho}</p>
                    )}
                    <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 bg-white/20 text-[9px] font-black uppercase tracking-widest rounded-sm">Cartão de Estudante</span>
                      <span className="px-2 py-0.5 bg-emerald-400/25 border border-white/30 text-[9px] font-bold uppercase rounded-sm">{statusAluno}</span>
                    </div>
                  </div>
                </div>

                {/* Corpo Principal: Foto + Identificação Estruturada + QR */}
                <div className="p-4 bg-gradient-to-br from-slate-50 via-white to-slate-50 flex flex-col sm:flex-row items-center sm:items-stretch gap-4">
                  <div className="shrink-0 flex flex-col items-center justify-between gap-1.5">
                    {resolvedPhoto ? (
                      <img src={resolvedPhoto} alt={cartaoEstudanteAluno.nome} className="w-22 h-26 object-cover rounded-lg border-2 shadow-sm bg-white" style={{ borderColor: primary }} />
                    ) : (
                      <div className="w-22 h-26 rounded-lg bg-slate-100 flex flex-col items-center justify-center font-black text-xl border-2 shadow-inner" style={{ borderColor: primary, color: primary }}>
                        <span>{cartaoEstudanteAluno.nome?.slice(0, 2).toUpperCase() || 'AL'}</span>
                        <span className="text-[8px] font-semibold uppercase tracking-wider text-slate-400 mt-1">Sem Foto</span>
                      </div>
                    )}
                    <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-[9px] font-mono font-bold text-slate-600">
                      G.S.: {cartaoEstudanteAluno.grupo_sanguineo || 'O+'}
                    </span>
                  </div>

                  <div className="flex-1 min-w-0 grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] content-center w-full">
                    <div className="col-span-2 border-b border-slate-200 pb-1">
                      <span className="block text-[8px] font-bold uppercase tracking-wider text-slate-400">Nome do Estudante</span>
                      <h4 className="font-black text-slate-900 text-xs uppercase leading-snug truncate">{cartaoEstudanteAluno.nome || '—'}</h4>
                    </div>
                    <div>
                      <span className="block text-[8px] font-bold uppercase tracking-wider text-slate-400">Nº Matrícula</span>
                      <span className="font-mono text-[11px] font-black" style={{ color: primary }}>{cartaoEstudanteAluno.matricula || '—'}</span>
                    </div>
                    <div>
                      <span className="block text-[8px] font-bold uppercase tracking-wider text-slate-400">Classe / Turma</span>
                      <span className="font-bold text-slate-800 truncate block">{cartaoEstudanteAluno.classe || '—'} • {cartaoEstudanteAluno.turma || '—'}</span>
                    </div>
                    <div>
                      <span className="block text-[8px] font-bold uppercase tracking-wider text-slate-400">Turno</span>
                      <span className="font-semibold text-slate-700">{cartaoEstudanteAluno.turno || 'Manhã'}</span>
                    </div>
                    <div>
                      <span className="block text-[8px] font-bold uppercase tracking-wider text-slate-400">Curso / Área</span>
                      <span className="font-semibold text-slate-700 truncate block">{cartaoEstudanteAluno.curso || 'Ensino Geral'}</span>
                    </div>
                    <div>
                      <span className="block text-[8px] font-bold uppercase tracking-wider text-slate-400">Documento B.I.</span>
                      <span className="font-mono text-[10px] text-slate-700">{cartaoEstudanteAluno.bi_numero || '—'}</span>
                    </div>
                    <div>
                      <span className="block text-[8px] font-bold uppercase tracking-wider text-slate-400">Encarregado</span>
                      <span className="text-[10px] text-slate-700 truncate block">{cartaoEstudanteAluno.encarregado || '—'}{cartaoEstudanteAluno.encarregado_tel ? ` (${cartaoEstudanteAluno.encarregado_tel})` : ''}</span>
                    </div>
                  </div>

                  <div className="shrink-0 flex flex-col items-center justify-center bg-white p-1.5 border border-slate-200 rounded-lg shadow-xs self-center">
                    <QRCodeSVG value={`MATRICULA:${cartaoEstudanteAluno.matricula}|ALUNO:${cartaoEstudanteAluno.nome}|INST:${institutionInfo.nome}|NIF:${institutionInfo.nif}|ANO:${anoLectivoCard}`} size={70} />
                    <span className="text-[7px] font-mono text-slate-400 uppercase mt-1 tracking-wider">Verificação AGT</span>
                  </div>
                </div>

                {/* Rodapé Institucional */}
                <div className="px-4 py-2 text-[9px] text-slate-600 border-t border-slate-200 flex justify-between items-center gap-2 bg-slate-100">
                  <span className="truncate font-medium">
                    {showRodape && institutionInfo.rodape ? institutionInfo.rodape : (institutionInfo.endereco || institutionInfo.email || 'República de Angola')}
                  </span>
                  <span className="font-black uppercase shrink-0" style={{ color: primary }}>Ano Lectivo {anoLectivoCard}</span>
                </div>
              </div>

              <div className="flex gap-2">
                <button type="button" onClick={() => setCartaoEstudanteAluno(null)} className="px-4 py-2 border border-zinc-300 text-xs font-bold text-zinc-600 rounded-md cursor-pointer">Fechar</button>
                <button type="button" onClick={() => printSchoolCardFromElement('school-student-card-printable', cartaoEstudanteAluno.nome)} className="flex-1 text-white py-2.5 text-xs font-black uppercase flex items-center justify-center gap-2 rounded-md shadow-xs cursor-pointer" style={{ backgroundColor: primary }}>
                  <Printer size={14} /> Imprimir Cartão Escolar
                </button>
              </div>
            </motion.div>
          </div>
        );
      })()}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* MODAL ALUNO (FICHA COMPLETA COM FOTO, DOCUMENTOS & AUTO-CARTÃO) */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {showAlunoModal && (
        <ModalBase key={editingItem?.id || 'new'} saving={saving} title={editingItem?.id ? 'Editar Ficha do Estudante' : 'Ficha de Cadastro do Estudante (Gera Cartão Automático)'} icon={Users} onClose={() => { setShowAlunoModal(false); setEditingItem(null); }} onSubmit={async (e: any) => {
          e.preventDefault();
          const form = e.target;
          const isNewStudent = !editingItem?.id;
          const studentId = editingItem?.id || crypto.randomUUID();
          const finalMat = editingItem?.matricula || `MAT-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

          let docBiUrl = editingItem?.doc_bi_url || '';
          let docCertUrl = editingItem?.doc_certificado_url || '';
          if (alunoDocBiFile) docBiUrl = await compressImageToDataUrl(alunoDocBiFile, 640);
          if (alunoDocCertFile) docCertUrl = await compressImageToDataUrl(alunoDocCertFile, 640);

          const newAluno = {
            id: studentId,
            empresa_id: eid,
            nome: form.nome.value,
            matricula: finalMat,
            nif: form.nif.value,
            bi_numero: form.bi_numero.value,
            data_nascimento: form.data_nascimento.value || null,
            genero: form.genero.value || 'M',
            naturalidade: form.naturalidade.value || '',
            morada: form.morada.value || '',
            grupo_sanguineo: form.grupo_sanguineo.value,
            classe: form.classe.value,
            turma: form.turma.value,
            turno: form.turno.value,
            curso: form.curso.value,
            valor_propina: Number(form.valor_propina.value || 0),
            encarregado: form.encarregado.value,
            encarregado_tel: form.encarregado_tel.value,
            encarregado_email: form.encarregado_email.value,
            encarregado_parentesco: form.encarregado_parentesco.value,
            encarregado_nif: form.encarregado_nif.value,
            encarregado_profissao: form.encarregado_profissao.value,
            status: form.status.value || 'ativo',
            data_matricula: form.data_matricula.value || new Date().toISOString().split('T')[0],
            historico_medico: form.historico_medico.value,
            foto_url: alunoPhotoPreview || editingItem?.foto_url || '',
            doc_bi_url: docBiUrl,
            doc_certificado_url: docCertUrl
          };

          const saved = await handleSave('escola_alunos', 'students', newAluno, setAlunos);
          if (saved) {
            // Arquivar documentos e fotografia na Gestão Documental (documentos_empresa)
            const docsToArchive: Array<{ tipo_doc: string; url: string; ref?: string }> = [];
            if (newAluno.foto_url && newAluno.foto_url !== editingItem?.foto_url) {
              docsToArchive.push({ tipo_doc: 'Fotografia', url: newAluno.foto_url, ref: finalMat });
            }
            if (alunoDocBiFile && docBiUrl) {
              docsToArchive.push({ tipo_doc: 'BI / Cédula', url: docBiUrl, ref: newAluno.bi_numero || finalMat });
            }
            if (alunoDocCertFile && docCertUrl) {
              docsToArchive.push({ tipo_doc: 'Certificado / Declaração', url: docCertUrl, ref: finalMat });
            }
            for (const d of docsToArchive) {
              try {
                const payloadDoc = {
                  id: crypto.randomUUID(),
                  empresa_id: eid,
                  tipo: 'escola_documento_aluno',
                  titulo_documento: d.tipo_doc,
                  nome: newAluno.nome,
                  arquivo_url: d.url,
                  url: d.url,
                  data_emissao: new Date().toISOString().split('T')[0],
                  descricao: JSON.stringify({ aluno_id: saved.id || studentId, aluno_nome: newAluno.nome, tipo_doc: d.tipo_doc, numero_ref: d.ref || '', url: d.url }),
                  ativo: true
                };
                const { data: insertedDoc, error: docErr } = await supabase.from('documentos_empresa').insert([payloadDoc]).select().single();
                const finalDoc = !docErr && insertedDoc ? insertedDoc : await apiPost('/api/school/ext', payloadDoc);
                if (finalDoc) setExtRows(prev => [parseSchoolExtRow(finalDoc), ...prev]);
              } catch {}
            }

            setShowAlunoModal(false);
            setAlunoDocBiFile(null);
            setAlunoDocCertFile(null);
            if (isNewStudent) {
              toast.success('Matrícula registada! Cartão escolar gerado automaticamente.');
              setCartaoEstudanteAluno({ ...newAluno, ...saved, foto_url: newAluno.foto_url });
            }
          }
        }}>
          {/* Upload Foto do Estudante */}
          <div className="col-span-2 flex flex-wrap items-center gap-4 bg-blue-50/60 border border-blue-200 p-3 rounded-xs">
            <div className="w-16 h-16 rounded-md bg-white border border-blue-300 flex items-center justify-center overflow-hidden shrink-0">
              {alunoPhotoPreview ? (
                <img src={alunoPhotoPreview} alt="Foto do Estudante" className="w-full h-full object-cover" />
              ) : (
                <Camera size={22} className="text-blue-400" />
              )}
            </div>
            <div className="flex-1 min-w-[200px]">
              <label className="block text-[10px] font-black uppercase text-blue-950 mb-1">Fotografia / Imagem do Estudante</label>
              <input type="file" accept="image/*" onChange={async e => {
                const f = e.target.files?.[0];
                if (f) {
                  const dataUrl = await compressImageToDataUrl(f, 340);
                  setAlunoPhotoPreview(dataUrl);
                }
              }} className="text-[11px] block w-full" />
              <span className="text-[10px] text-zinc-500">Será exibida automaticamente no Cartão Escolar e Ficha Biográfica.</span>
            </div>
          </div>

          <Field label="Nome Completo do Aluno"><Input name="nome" required defaultValue={editingItem ? editingItem.nome : ''} placeholder="Insira o nome completo" /></Field>
          <Field label="NIF do Aluno" half><Input name="nif" defaultValue={editingItem ? editingItem.nif : ''} placeholder="NIF" /></Field>
          <Field label="Número B.I. / Passaporte" half><Input name="bi_numero" defaultValue={editingItem ? editingItem.bi_numero : ''} placeholder="Ex: 005432190LA042" /></Field>
          <Field label="Data de Nascimento" half><Input name="data_nascimento" type="date" defaultValue={editingItem ? (editingItem.data_nascimento || '') : ''} /></Field>
          <Field label="Género" half>
            <Select name="genero" defaultValue={editingItem ? (editingItem.genero || 'M') : 'M'}>
              <option value="M">Masculino</option>
              <option value="F">Feminino</option>
            </Select>
          </Field>
          <Field label="Grupo Sanguíneo" half>
            <Select name="grupo_sanguineo" defaultValue={editingItem ? editingItem.grupo_sanguineo : 'O+'}>
              {['O+','O-','A+','A-','B+','B-','AB+','AB-'].map(g => <option key={g} value={g}>{g}</option>)}
            </Select>
          </Field>
          <Field label="Naturalidade" half><Input name="naturalidade" defaultValue={editingItem ? (editingItem.naturalidade || '') : ''} placeholder="Ex: Luanda / Angola" /></Field>
          <Field label="Morada / Residência Completa"><Input name="morada" defaultValue={editingItem ? (editingItem.morada || '') : ''} placeholder="Bairro, Rua, Município" /></Field>
          <Field label="Classe Académica" half>
            <Select name="classe" defaultValue={editingItem ? editingItem.classe : '10ª Classe'}>
              {['1ª Classe','2ª Classe','3ª Classe','4ª Classe','5ª Classe','6ª Classe','7ª Classe','8ª Classe','9ª Classe','10ª Classe','11ª Classe','12ª Classe','13ª Classe'].map(c => <option key={c} value={c}>{c}</option>)}
            </Select>
          </Field>
          <Field label="Turma" half><Input name="turma" required defaultValue={editingItem ? editingItem.turma : ''} placeholder="Ex: Turma A" /></Field>
          <Field label="Turno" half>
            <Select name="turno" defaultValue={editingItem ? editingItem.turno : 'Manhã'}>
              <option value="Manhã">Manhã</option>
              <option value="Tarde">Tarde</option>
              <option value="Noite">Noite</option>
            </Select>
          </Field>
          <Field label="Curso / Especialidade" half>
            <Select name="curso" defaultValue={editingItem ? editingItem.curso : 'Ensino Geral'}>
              <option value="Ensino Geral">Ensino Geral</option>
              <option value="Informática de Gestão">Informática de Gestão</option>
              <option value="Ciências Físicas e Biológicas">Ciências Físicas e Biológicas</option>
              <option value="Ciências Económicas e Jurídicas">Ciências Económicas e Jurídicas</option>
              <option value="Contabilidade e Gestão">Contabilidade e Gestão</option>
            </Select>
          </Field>
          <Field label="Valor Propina Base (AOA)" half><Input name="valor_propina" type="number" required defaultValue={editingItem ? editingItem.valor_propina : ''} placeholder="Ex: 35000" /></Field>
          <Field label="Data de Matrícula" half><Input name="data_matricula" type="date" defaultValue={editingItem ? (editingItem.data_matricula || '') : new Date().toISOString().split('T')[0]} /></Field>
          <Field label="Encarregado de Educação" half><Input name="encarregado" defaultValue={editingItem ? editingItem.encarregado : ''} placeholder="Nome do encarregado/pai/mãe" /></Field>
          <Field label="Parentesco" half>
            <Select name="encarregado_parentesco" defaultValue={editingItem ? (editingItem.encarregado_parentesco || 'Pai / Mãe') : 'Pai / Mãe'}>
              <option value="Pai / Mãe">Pai / Mãe</option>
              <option value="Tio(a)">Tio(a)</option>
              <option value="Tutor Legal">Tutor Legal</option>
              <option value="Próprio">Próprio</option>
            </Select>
          </Field>
          <Field label="Telefone Encarregado" half><Input name="encarregado_tel" defaultValue={editingItem ? editingItem.encarregado_tel : ''} placeholder="+244 9XX XXX XXX" /></Field>
          <Field label="Email Encarregado" half><Input name="encarregado_email" type="email" defaultValue={editingItem ? (editingItem.encarregado_email || '') : ''} placeholder="email@dominio.ao" /></Field>
          <Field label="NIF Encarregado" half><Input name="encarregado_nif" defaultValue={editingItem ? editingItem.encarregado_nif : ''} placeholder="NIF encarregado" /></Field>
          <Field label="Profissão Encarregado" half><Input name="encarregado_profissao" defaultValue={editingItem ? editingItem.encarregado_profissao : ''} placeholder="Profissão" /></Field>
          <Field label="Status" half>
            <Select name="status" defaultValue={editingItem ? editingItem.status : 'ativo'}>
              <option value="ativo">Ativo</option>
              <option value="inativo">Inativo</option>
              <option value="suspenso">Suspenso</option>
              <option value="transferido">Transferido</option>
            </Select>
          </Field>
          <Field label="Histórico Médico / Observações" half><Input name="historico_medico" defaultValue={editingItem ? editingItem.historico_medico : ''} placeholder="Alergias ou condições médicas" /></Field>
          <Field label="Carregar B.I. / Cédula (Foto/PDF)" half>
            <input type="file" onChange={e => setAlunoDocBiFile(e.target.files?.[0] || null)} className="w-full text-[11px] border border-zinc-300 p-1.5 bg-white" />
          </Field>
          <Field label="Carregar Certificado Anterior (Foto/PDF)" half>
            <input type="file" onChange={e => setAlunoDocCertFile(e.target.files?.[0] || null)} className="w-full text-[11px] border border-zinc-300 p-1.5 bg-white" />
          </Field>
        </ModalBase>
      )}

      {/* MODAL AVALIAÇÃO DE DESEMPENHO DO PROFESSOR */}
      {showProfEvalModal && (
        <ModalBase
          saving={saving}
          title={`Avaliar Desempenho — ${showProfEvalModal.nome}`}
          icon={Star}
          onClose={() => setShowProfEvalModal(null)}
          onSubmit={async (e: any) => {
            e.preventDefault();
            const notaGlobal = Math.round(((Number(profEvalForm.pontualidade) + Number(profEvalForm.dominio_pedagogico) + Number(profEvalForm.cumprimento_planos) + Number(profEvalForm.relacionamento)) / 4) * 10) / 10;
            const payload = {
              id: crypto.randomUUID(),
              empresa_id: eid,
              tipo: 'escola_prof_avaliacao',
              titulo_documento: profEvalForm.periodo,
              nome: showProfEvalModal.nome,
              data_emissao: new Date().toISOString().split('T')[0],
              descricao: JSON.stringify({
                professor_id: showProfEvalModal.id,
                professor_nome: showProfEvalModal.nome,
                disciplina: showProfEvalModal.disciplina,
                ...profEvalForm,
                nota_global: notaGlobal
              }),
              ativo: true
            };
            try {
              const { data: ins, error } = await supabase.from('documentos_empresa').insert([payload]).select().single();
              const finalRow = !error && ins ? ins : await apiPost('/api/school/ext', payload);
              if (finalRow) {
                setExtRows(prev => [parseSchoolExtRow(finalRow), ...prev]);
                toast.success(`Avaliação do Prof. ${showProfEvalModal.nome} gravada no Supabase (${notaGlobal}/20)!`);
                setShowProfEvalModal(null);
              }
            } catch (err: any) {
              toast.error(err?.message || 'Erro ao guardar avaliação.');
            }
          }}
        >
          <Field label="Período Lectivo"><Input value={profEvalForm.periodo} onChange={e => setProfEvalForm(f => ({ ...f, periodo: e.target.value }))} required /></Field>
          <Field label="Pontualidade & Assiduidade (0-20)" half><Input type="number" min="0" max="20" value={profEvalForm.pontualidade} onChange={e => setProfEvalForm(f => ({ ...f, pontualidade: e.target.value }))} required /></Field>
          <Field label="Domínio Pedagógico (0-20)" half><Input type="number" min="0" max="20" value={profEvalForm.dominio_pedagogico} onChange={e => setProfEvalForm(f => ({ ...f, dominio_pedagogico: e.target.value }))} required /></Field>
          <Field label="Cumprimento dos Planos (0-20)" half><Input type="number" min="0" max="20" value={profEvalForm.cumprimento_planos} onChange={e => setProfEvalForm(f => ({ ...f, cumprimento_planos: e.target.value }))} required /></Field>
          <Field label="Relacionamento / Conduta (0-20)" half><Input type="number" min="0" max="20" value={profEvalForm.relacionamento} onChange={e => setProfEvalForm(f => ({ ...f, relacionamento: e.target.value }))} required /></Field>
          <Field label="Observações & Recomendações"><Input value={profEvalForm.observacoes} onChange={e => setProfEvalForm(f => ({ ...f, observacoes: e.target.value }))} placeholder="Parecer da coordenação pedagógica..." /></Field>
        </ModalBase>
      )}

      {/* MODAL PROFESSOR (FORMULÁRIO EM BRANCO) */}
      {showProfessorModal && (
        <ModalBase key={editingItem?.id || 'new'} saving={saving} title={editingItem?.id ? 'Editar Professor' : 'Novo Professor (Formulário Limpo)'} icon={BookOpen} onClose={() => { setShowProfessorModal(false); setEditingItem(null); }} onSubmit={async (e: any) => {
          e.preventDefault();
          const form = e.target;
          const newProf = {
            id: editingItem?.id || crypto.randomUUID(),
            empresa_id: eid,
            nome: form.nome.value,
            nif: form.nif.value,
            bi_numero: form.bi_numero.value,
            disciplina: form.disciplina.value,
            grau_academico: form.grau_academico.value,
            contrato: form.contrato.value,
            salario: Number(form.salario.value || 0),
            iban: form.iban.value,
            telefone: form.telefone.value,
            email: form.email.value,
            status: 'ativo'
          };
          if (await handleSave('escola_professores', 'teachers', newProf, setProfessores)) {
            setShowProfessorModal(false);
          }
        }}>
          <Field label="Nome Completo Professor"><Input name="nome" required defaultValue={editingItem ? editingItem.nome : ''} placeholder="Nome completo do docente" /></Field>
          <Field label="NIF" half><Input name="nif" defaultValue={editingItem ? editingItem.nif : ''} placeholder="NIF" /></Field>
          <Field label="B.I. Número" half><Input name="bi_numero" defaultValue={editingItem ? editingItem.bi_numero : ''} placeholder="Número do B.I." /></Field>
          <Field label="Disciplina Principal" half><Input name="disciplina" required defaultValue={editingItem ? editingItem.disciplina : ''} placeholder="Ex: Matemática" /></Field>
          <Field label="Grau Académico" half>
            <Select name="grau_academico" defaultValue={editingItem ? editingItem.grau_academico : 'Licenciado'}>
              <option value="Bacharel">Bacharel</option>
              <option value="Licenciado">Licenciado</option>
              <option value="Mestre">Mestre</option>
              <option value="Doutor">Doutor</option>
            </Select>
          </Field>
          <Field label="Tipo Contrato" half>
            <Select name="contrato" defaultValue={editingItem ? editingItem.contrato : 'Efetivo'}>
              <option value="Efetivo">Efetivo</option>
              <option value="Colaborador">Colaborador</option>
              <option value="Prestador de Serviços">Prestador de Serviços</option>
            </Select>
          </Field>
          <Field label="Salário Base Mensal (AOA)" half><Input name="salario" type="number" required defaultValue={editingItem ? editingItem.salario : ''} placeholder="Ex: 250000" /></Field>
          <Field label="IBAN Bancário"><Input name="iban" defaultValue={editingItem ? editingItem.iban : ''} placeholder="AO06 0000 0000 0000 0000 0000 0" /></Field>
          <Field label="Telefone" half><Input name="telefone" defaultValue={editingItem ? editingItem.telefone : ''} placeholder="+244 9XX XXX XXX" /></Field>
          <Field label="E-mail" half><Input name="email" type="email" defaultValue={editingItem ? editingItem.email : ''} placeholder="docente@escola.co.ao" /></Field>
        </ModalBase>
      )}

      {/* MODAL TURMA (FORMULÁRIO EM BRANCO) */}
      {showTurmaModal && (
        <ModalBase key={editingItem?.id || 'new'} saving={saving} title={editingItem?.id ? 'Editar Turma' : 'Nova Turma (Formulário Limpo)'} icon={Calendar} onClose={() => { setShowTurmaModal(false); setEditingItem(null); }} onSubmit={async (e: any) => {
          e.preventDefault();
          const form = e.target;
          const newTurma = {
            id: editingItem?.id || crypto.randomUUID(),
            empresa_id: eid,
            nome: form.nome.value,
            classe: form.classe.value,
            sala: form.sala.value,
            turno: form.turno.value,
            diretor_nome: form.diretor_nome.value,
            vagas: Number(form.vagas.value || 40),
            inscritos: editingItem?.inscritos || 0,
            ano_lectivo: editingItem?.ano_lectivo || '2026'
          };
          if (await handleSave('escola_turmas', 'classes', newTurma, setTurmas)) {
            setShowTurmaModal(false);
          }
        }}>
          <Field label="Nome da Turma"><Input name="nome" required defaultValue={editingItem ? editingItem.nome : ''} placeholder="Ex: 10ª Classe - A" /></Field>
          <Field label="Classe" half><Input name="classe" required defaultValue={editingItem ? editingItem.classe : ''} placeholder="Ex: 10ª Classe" /></Field>
          <Field label="Sala de Aula" half><Input name="sala" required defaultValue={editingItem ? editingItem.sala : ''} placeholder="Ex: Sala 01" /></Field>
          <Field label="Turno" half>
            <Select name="turno" defaultValue={editingItem ? editingItem.turno : 'Manhã'}>
              <option value="Manhã">Manhã</option>
              <option value="Tarde">Tarde</option>
              <option value="Noite">Noite</option>
            </Select>
          </Field>
          <Field label="Capacidade / Vagas" half><Input name="vagas" type="number" required defaultValue={editingItem ? editingItem.vagas : ''} placeholder="Ex: 40" /></Field>
          <Field label="Diretor de Turma"><Input name="diretor_nome" defaultValue={editingItem ? editingItem.diretor_nome : ''} placeholder="Nome do professor responsável" /></Field>
        </ModalBase>
      )}

      {/* MODAL PROPINA — PASSO 4 PAGAMENTO COMPLETO */}
      {showPropinaModal && (() => {
        const activeAlunoName = editingItem?.aluno_nome || propinaSelectedAlunoNome || alunos[0]?.nome || '';
        const alunoInfo = alunos.find(a => (a.nome || '').toLowerCase() === activeAlunoName.toLowerCase());
        const summary = getAlunoFinancialSummary(activeAlunoName);
        const faturasDoAluno = [
          ...fichaFinanceira.filter(f => (f.aluno_nome || '').toLowerCase() === activeAlunoName.toLowerCase()),
          ...(issuedDocuments || []).filter((d: any) =>
            (d.client_name || d.cliente_nome || '').toLowerCase() === (alunoInfo?.encarregado || activeAlunoName).toLowerCase()
          ).map((d: any) => ({ numero_fatura: d.numero_documento || d.invoice_number, fatura_id: d.id, total: d.total || d.counter_value }))
        ];

        return (
        <ModalBase key={editingItem?.id || activeAlunoName || 'new'} saving={saving} title={editingItem?.id ? 'Liquidar / Atualizar Propina' : 'Passo 4 — Registar Pagamento de Propina'} icon={Wallet} onClose={() => { setShowPropinaModal(false); setEditingItem(null); }} onSubmit={async (e: any) => {
          e.preventDefault();
          const form = e.target;
          const vBase = Number(form.valor_base.value || 0);
          const vMulta = Number(form.multa.value || 0);
          const vDesc = Number(form.desconto.value || 0);
          const valorFinal = Math.max(0, vBase + vMulta - vDesc);
          const statusVal = form.status.value;
          const dataPag = form.data_pagamento.value || new Date().toISOString().split('T')[0];
          const metodoPag = form.metodo.value;
          const faturaRef = (form.fatura_ref?.value || propinaLinkedFaturaRef || '').trim();
          const reciboNum = editingItem?.recibo_n && String(editingItem.recibo_n).startsWith('REC')
            ? editingItem.recibo_n
            : `REC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

          const newPropina = {
            id: editingItem?.id || crypto.randomUUID(),
            empresa_id: eid,
            aluno_nome: form.aluno_nome.value,
            mes: form.mes.value,
            ano_lectivo: editingItem?.ano_lectivo || String(new Date().getFullYear()),
            valor_base: vBase,
            multa: vMulta,
            desconto: vDesc,
            valor_final: valorFinal,
            status: statusVal,
            data_pagamento: statusVal === 'pago' ? dataPag : null,
            metodo: metodoPag,
            recibo_n: faturaRef ? `${reciboNum} (${faturaRef})` : reciboNum
          };

          if (await handleSave('escola_propinas', 'tuitions', newPropina, setPropinas)) {
            // 1 & 2 & 3 & 4: Atualizar saldo em dívida + Ficha Financeira + associar pagamento à fatura emitida
            if (statusVal === 'pago') {
              try {
                // Associar à fatura na ficha financeira (documentos_empresa)
                const matchingFicha = fichaFinanceira.find(f =>
                  (faturaRef && (f.numero_fatura === faturaRef || f.fatura_id === faturaRef)) ||
                  (f.aluno_nome || '').toLowerCase() === String(form.aluno_nome.value || '').toLowerCase() && f.status !== 'pago'
                );
                if (matchingFicha) {
                  const totalDoc = Number(matchingFicha.total || valorFinal);
                  const novoValorPago = Math.min(totalDoc, Number(matchingFicha.valor_pago || 0) + valorFinal);
                  const novoSaldo = Math.max(0, totalDoc - novoValorPago);
                  const updatedMeta = {
                    ...matchingFicha,
                    valor_pago: novoValorPago,
                    saldo_em_divida: novoSaldo,
                    status: novoSaldo <= 0 ? 'pago' : 'parcial',
                    data_pagamento: dataPag,
                    metodo_pagamento: metodoPag,
                    recibo_n: reciboNum,
                  };
                  await supabase.from('documentos_empresa').update({
                    descricao: JSON.stringify(updatedMeta),
                    updated_at: new Date().toISOString(),
                  }).eq('id', matchingFicha.db_id || matchingFicha.id).eq('empresa_id', eid);
                  setFichaFinanceira(prev => prev.map(x => (x.db_id || x.id) === (matchingFicha.db_id || matchingFicha.id) ? updatedMeta : x));
                }

                // Associar pagamento à fatura fiscal (documentos_emitidos) se existir referência FT/FR
                const faturaNoTarget = faturaRef || matchingFicha?.numero_fatura || '';
                if (faturaNoTarget) {
                  await supabase
                    .from('documentos_emitidos')
                    .update({
                      estado_pagamento: 'pago',
                      status_pagamento: 'pago',
                      payment_status: 'paid',
                      recibo_emitido: true,
                      valor_pago: valorFinal,
                      paid_amount: valorFinal,
                    })
                    .eq('empresa_id', eid)
                    .eq('numero_documento', faturaNoTarget);
                }
              } catch (syncErr) {
                console.warn('[SchoolModule] Aviso ao associar pagamento à fatura:', syncErr);
              }
              onPaymentRecorded?.();
              setReciboModalData({
                ...newPropina,
                fatura_ref: faturaRef || 'Direto na Tesouraria',
                saldo_restante: Math.max(0, summary.saldoDivida - valorFinal),
                encarregado: alunoInfo?.encarregado || '—',
                matricula: alunoInfo?.matricula || '—',
              });
            }
            setShowPropinaModal(false);
          }
        }}>
          <div className="col-span-2 bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Saldo em Dívida do Aluno</span>
              <span className="font-black text-rose-700 text-sm">{fmtAOA(summary.saldoDivida)}</span>
            </div>
            <div className="text-right">
              <span className="text-[10px] font-bold uppercase text-slate-400 block">Total Já Pago</span>
              <span className="font-black text-emerald-700 text-sm">{fmtAOA(summary.totalPago)}</span>
            </div>
          </div>

          <Field label="Nome do Aluno">
            {alunos.length > 0 ? (
              <Select
                name="aluno_nome"
                value={activeAlunoName}
                onChange={(e) => setPropinaSelectedAlunoNome(e.target.value)}
              >
                {alunos.map(a => <option key={a.id} value={a.nome}>{a.nome} ({a.classe})</option>)}
              </Select>
            ) : (
              <Input name="aluno_nome" required defaultValue={editingItem ? editingItem.aluno_nome : ''} placeholder="Nome do aluno" />
            )}
          </Field>
          <Field label="Fatura Associada (Opcional)" half>
            {faturasDoAluno.length > 0 ? (
              <Select name="fatura_ref" value={propinaLinkedFaturaRef} onChange={(e) => setPropinaLinkedFaturaRef(e.target.value)}>
                <option value="">Sem fatura vinculada</option>
                {faturasDoAluno.map((f: any, idx: number) => (
                  <option key={idx} value={f.numero_fatura}>{f.numero_fatura} — {fmtAOA(Number(f.total || 0))}</option>
                ))}
              </Select>
            ) : (
              <Input name="fatura_ref" value={propinaLinkedFaturaRef} onChange={(e) => setPropinaLinkedFaturaRef(e.target.value)} placeholder="Ex: FT 2026/001" />
            )}
          </Field>
          <Field label="Mês de Referência" half>
            <Select name="mes" defaultValue={editingItem ? editingItem.mes : ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'][new Date().getMonth()]}>
              {['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'].map(m => <option key={m} value={m}>{m}</option>)}
            </Select>
          </Field>
          <Field label="Estado" half>
            <Select name="status" defaultValue="pago">
              <option value="pago">Pago (Liquidar)</option>
              <option value="pendente">Pendente</option>
              <option value="atrasado">Em Atraso</option>
            </Select>
          </Field>
          <Field label="Valor Base (AOA)" half><Input name="valor_base" type="number" required defaultValue={editingItem ? editingItem.valor_base : (alunoInfo?.valor_propina || '')} placeholder="Ex: 35000" /></Field>
          <Field label="Multa por Atraso (AOA)" half><Input name="multa" type="number" defaultValue={editingItem ? editingItem.multa : '0'} placeholder="Ex: 0" /></Field>
          <Field label="Desconto (AOA)" half><Input name="desconto" type="number" defaultValue={editingItem ? editingItem.desconto : '0'} placeholder="Ex: 0" /></Field>
          <Field label="Data Pagamento" half><Input name="data_pagamento" type="date" defaultValue={editingItem?.data_pagamento || new Date().toISOString().split('T')[0]} /></Field>
          <Field label="Método de Pagamento" half>
            <Select name="metodo" defaultValue={editingItem ? editingItem.metodo : 'TPA / Multicaixa'}>
              <option value="TPA / Multicaixa">TPA / Multicaixa</option>
              <option value="Transferência IBAN">Transferência IBAN</option>
              <option value="Dinheiro Vivo">Dinheiro Vivo</option>
              <option value="Depósito Bancário">Depósito Bancário</option>
            </Select>
          </Field>
        </ModalBase>
        );
      })()}

      {/* MODAL EMITIR FATURA ESCOLAR (PASSOS 1 A 3 — ENVIA PARA FORMULÁRIO DE FATURAÇÃO) */}
      {showEmitirFaturaModal && (() => {
        const alunoSel = alunos.find(a => a.id === faturaTargetAlunoId) || alunos[0];
        const selectedLines = faturaServices.filter(s => s.selected && s.quantity > 0 && s.unit_price >= 0);
        const totalSelecionado = selectedLines.reduce((sum, s) => sum + (s.quantity * s.unit_price), 0);

        return (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="bg-white w-full max-w-2xl shadow-2xl border border-slate-200 rounded-2xl overflow-hidden my-6">
              <div className="flex justify-between items-center px-6 py-4 bg-[#003366] text-white">
                <div className="flex items-center gap-2.5">
                  <FileText size={18} />
                  <div>
                    <h3 className="text-sm font-bold uppercase tracking-wider">Emitir Fatura Escolar</h3>
                    <p className="text-[11px] text-blue-200">1. Localizar aluno/encarregado • 2. Selecionar serviços • 3. Enviar p/ Faturação</p>
                  </div>
                </div>
                <button type="button" onClick={() => setShowEmitirFaturaModal(false)} className="p-1.5 hover:bg-white/15 rounded-lg cursor-pointer"><X size={16} /></button>
              </div>

              <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
                {/* 1. Localizar Aluno e Encarregado */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                  <div className="text-[11px] font-bold uppercase text-[#003366] tracking-wider">1. Aluno & Encarregado (Cliente da Fatura)</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Selecionar Aluno</label>
                      <select
                        value={faturaTargetAlunoId}
                        onChange={(e) => {
                          const found = alunos.find(a => a.id === e.target.value);
                          setFaturaTargetAlunoId(e.target.value);
                          if (found) {
                            setFaturaEncarregadoNome(found.encarregado || found.nome || '');
                            setFaturaEncarregadoNif(found.encarregado_nif || found.nif || '999999999');
                            setFaturaEncarregadoTel(found.encarregado_tel || '');
                            populateServicesForAluno(found);
                          }
                        }}
                        className="w-full border border-slate-200 bg-white px-3 py-2 text-xs font-bold rounded-lg focus:outline-none focus:border-[#003366]"
                      >
                        {alunos.map(a => (
                          <option key={a.id} value={a.id}>{a.nome} ({a.matricula || a.classe})</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Encarregado / Cliente na Fatura</label>
                      <input
                        type="text"
                        value={faturaEncarregadoNome}
                        onChange={(e) => setFaturaEncarregadoNome(e.target.value)}
                        className="w-full border border-slate-200 bg-white px-3 py-2 text-xs font-bold rounded-lg focus:outline-none focus:border-[#003366]"
                        placeholder="Nome do Encarregado ou Aluno"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">NIF do Adquirente</label>
                      <input
                        type="text"
                        value={faturaEncarregadoNif}
                        onChange={(e) => setFaturaEncarregadoNif(e.target.value)}
                        className="w-full border border-slate-200 bg-white px-3 py-2 text-xs font-mono font-bold rounded-lg focus:outline-none focus:border-[#003366]"
                        placeholder="999999999"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Telefone</label>
                      <input
                        type="text"
                        value={faturaEncarregadoTel}
                        onChange={(e) => setFaturaEncarregadoTel(e.target.value)}
                        className="w-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium rounded-lg focus:outline-none focus:border-[#003366]"
                      />
                    </div>
                  </div>
                </div>

                {/* 2. Identificar Serviços e Valores */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase text-[#003366] tracking-wider">2. Serviços & Propinas a Faturar</span>
                    <span className="text-xs font-black text-emerald-700">Total: {fmtAOA(totalSelecionado)}</span>
                  </div>
                  <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 overflow-hidden">
                    {faturaServices.map((srv, idx) => (
                      <div key={srv.key} className={`flex flex-wrap sm:flex-nowrap items-center gap-2.5 p-2.5 text-xs ${srv.selected ? 'bg-sky-50/50' : 'bg-white'}`}>
                        <input
                          type="checkbox"
                          checked={srv.selected}
                          onChange={(e) => setFaturaServices(prev => prev.map((it, i) => i === idx ? { ...it, selected: e.target.checked } : it))}
                          className="w-4 h-4 accent-[#003366] cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          value={srv.label}
                          onChange={(e) => setFaturaServices(prev => prev.map((it, i) => i === idx ? { ...it, label: e.target.value } : it))}
                          className="flex-1 min-w-[180px] border border-slate-200 bg-white px-2.5 py-1.5 rounded-lg text-xs font-medium"
                        />
                        <input
                          type="number"
                          min="1"
                          value={srv.quantity}
                          onChange={(e) => setFaturaServices(prev => prev.map((it, i) => i === idx ? { ...it, quantity: Math.max(1, Number(e.target.value || 1)) } : it))}
                          className="w-16 border border-slate-200 bg-white px-2 py-1.5 rounded-lg text-xs font-mono text-center"
                          title="Qtd"
                        />
                        <input
                          type="number"
                          min="0"
                          value={srv.unit_price}
                          onChange={(e) => setFaturaServices(prev => prev.map((it, i) => i === idx ? { ...it, unit_price: Math.max(0, Number(e.target.value || 0)) } : it))}
                          className="w-28 border border-slate-200 bg-white px-2.5 py-1.5 rounded-lg text-xs font-mono text-right font-bold"
                          title="Preço Unitário (AOA)"
                        />
                      </div>
                    ))}
                  </div>

                  {/* Adicionar serviço extra */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={customServiceDesc}
                      onChange={(e) => setCustomServiceDesc(e.target.value)}
                      placeholder="Outro serviço / taxa escolar..."
                      className="flex-1 border border-slate-200 px-3 py-1.5 rounded-lg text-xs"
                    />
                    <input
                      type="number"
                      min="0"
                      value={customServicePrice}
                      onChange={(e) => setCustomServicePrice(e.target.value)}
                      placeholder="Preço AOA"
                      className="w-28 border border-slate-200 px-3 py-1.5 rounded-lg text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!customServiceDesc.trim()) return;
                        setFaturaServices(prev => [...prev, {
                          key: `custom-${Date.now()}`,
                          label: customServiceDesc.trim(),
                          quantity: 1,
                          unit_price: Number(customServicePrice || 0),
                          selected: true,
                        }]);
                        setCustomServiceDesc('');
                        setCustomServicePrice('');
                      }}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg cursor-pointer"
                    >
                      + Adicionar
                    </button>
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-between items-center">
                <button type="button" onClick={() => setShowEmitirFaturaModal(false)} className="px-4 py-2 text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer">
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (selectedLines.length === 0) {
                      toast.error('Selecione pelo menos um serviço ou propina para faturar.');
                      return;
                    }
                    const payload: SchoolInvoiceRequest = {
                      alunoId: alunoSel?.id,
                      alunoNome: alunoSel?.nome || 'Aluno',
                      matricula: alunoSel?.matricula || '',
                      encarregadoNome: faturaEncarregadoNome.trim() || alunoSel?.nome || 'Consumidor Final',
                      encarregadoNif: faturaEncarregadoNif.trim() || '999999999',
                      encarregadoTel: faturaEncarregadoTel.trim() || '',
                      propinaIds: selectedLines.map(s => s.propinaId).filter(Boolean) as string[],
                      items: selectedLines.map(s => ({
                        description: s.label,
                        quantity: s.quantity,
                        unit_price: s.unit_price,
                        total: s.quantity * s.unit_price,
                        propinaId: s.propinaId,
                      })),
                      totalValor: totalSelecionado,
                    };
                    setShowEmitirFaturaModal(false);
                    if (onEmitirFatura) {
                      onEmitirFatura(payload);
                    } else if (onNavigate) {
                      onNavigate('electronic_invoices');
                    }
                  }}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 text-xs font-bold uppercase tracking-wider rounded-lg shadow-xs flex items-center gap-2 cursor-pointer"
                >
                  <FileText size={14} /> Enviar para Formulário de Faturação ({fmtAOA(totalSelecionado)})
                </button>
              </div>
            </motion.div>
          </div>
        );
      })()}

      {/* MODAL FICHA FINANCEIRA DO ALUNO (PASSOS 6 & 4) */}
      {fichaFinanceiraAluno && (() => {
        const summary = getAlunoFinancialSummary(fichaFinanceiraAluno.nome);
        return (
          <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="bg-white w-full max-w-3xl shadow-2xl border border-slate-200 rounded-2xl overflow-hidden my-6">
              <div className="flex justify-between items-center px-6 py-4 bg-[#003366] text-white">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider">Ficha Financeira do Aluno</h3>
                  <p className="text-xs text-blue-200">{fichaFinanceiraAluno.nome} • Matrícula {fichaFinanceiraAluno.matricula} • Encarregado: {fichaFinanceiraAluno.encarregado || '—'}</p>
                </div>
                <button type="button" onClick={() => setFichaFinanceiraAluno(null)} className="p-1.5 hover:bg-white/15 rounded-lg cursor-pointer"><X size={16} /></button>
              </div>
              <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                    <span className="text-[10px] font-bold uppercase text-emerald-700 block">Total Pago</span>
                    <span className="text-lg font-black text-emerald-800">{fmtAOA(summary.totalPago)}</span>
                  </div>
                  <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
                    <span className="text-[10px] font-bold uppercase text-rose-700 block">Saldo em Dívida</span>
                    <span className="text-lg font-black text-rose-800">{fmtAOA(summary.saldoDivida)}</span>
                  </div>
                  <div className="bg-sky-50 border border-sky-200 rounded-xl p-3">
                    <span className="text-[10px] font-bold uppercase text-sky-700 block">Faturas Emitidas</span>
                    <span className="text-lg font-black text-sky-900">{summary.fichas.length}</span>
                  </div>
                </div>

                {summary.fichas.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold uppercase text-slate-700">Faturas Fiscais Associadas</h4>
                    <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-xs">
                      {summary.fichas.map((f: any, idx: number) => (
                        <div key={idx} className="p-3 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-mono font-bold text-[#003366]">{f.numero_fatura}</span>
                            <span className="ml-2 text-slate-500">({f.data_emissao || '—'})</span>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              Total: <strong>{fmtAOA(Number(f.total || 0))}</strong> • Em dívida: <strong className="text-rose-600">{fmtAOA(Number(f.saldo_em_divida ?? 0))}</strong>
                            </div>
                          </div>
                          <span className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded ${f.status === 'pago' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                            {f.status || 'pendente'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase text-slate-700">Extrato de Propinas & Serviços</h4>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => { const al = fichaFinanceiraAluno; setFichaFinanceiraAluno(null); openEmitirFaturaModal(al); }} className="px-3 py-1 bg-[#003366] text-white text-[10px] font-bold uppercase rounded-lg cursor-pointer">
                        + Emitir Fatura
                      </button>
                      <button type="button" onClick={() => { const al = fichaFinanceiraAluno; setFichaFinanceiraAluno(null); openPagamentoPropinaModal(null, al); }} className="px-3 py-1 bg-emerald-600 text-white text-[10px] font-bold uppercase rounded-lg cursor-pointer">
                        + Registar Pagamento
                      </button>
                    </div>
                  </div>
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Período</th>
                          <th className="px-3 py-2">Ref. Fatura / Recibo</th>
                          <th className="px-3 py-2">Valor</th>
                          <th className="px-3 py-2">Estado</th>
                          <th className="px-3 py-2 text-right">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {summary.propinas.length === 0 ? (
                          <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-400">Sem lançamentos na ficha financeira ainda.</td></tr>
                        ) : summary.propinas.map((p: any) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2 font-semibold">{p.mes}/{p.ano_lectivo}</td>
                            <td className="px-3 py-2 font-mono">{p.recibo_n || '—'}</td>
                            <td className="px-3 py-2 font-bold">{fmtAOA(p.valor_final)}</td>
                            <td className="px-3 py-2">
                              <span className={`px-2 py-0.5 text-[9px] font-bold uppercase rounded ${p.status === 'pago' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>{p.status}</span>
                            </td>
                            <td className="px-3 py-2 text-right">
                              {p.status === 'pago' ? (
                                <button type="button" onClick={() => setReciboModalData(p)} className="text-[10px] font-bold text-[#003366] hover:underline cursor-pointer">Recibo</button>
                              ) : (
                                <button type="button" onClick={() => { setFichaFinanceiraAluno(null); openPagamentoPropinaModal(p); }} className="text-[10px] font-bold text-emerald-700 hover:underline cursor-pointer">Pagar</button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        );
      })()}

      {/* MODAL RECIBO OFICIAL DE PAGAMENTO ESCOLAR */}
      {reciboModalData && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-[60] flex items-center justify-center p-4">
          <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="bg-white max-w-md w-full border border-slate-200 shadow-2xl rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 bg-emerald-700 text-white flex justify-between items-center no-print">
              <span className="text-xs font-bold uppercase tracking-wider flex items-center gap-2"><CheckCircle2 size={16} /> Recibo Disponibilizado</span>
              <button type="button" onClick={() => setReciboModalData(null)} className="p-1 hover:bg-white/20 rounded cursor-pointer"><X size={16} /></button>
            </div>
            <div className="p-6 space-y-3 text-xs">
              <div className="text-center border-b border-slate-200 pb-3">
                <h4 className="font-black text-[#003366] text-sm uppercase">{companyData?.nome_empresa || companyData?.name || 'Instituição de Ensino'}</h4>
                <p className="text-[10px] text-slate-500">NIF: {companyData?.nif || '—'} • Comprovativo de Tesouraria Escolar</p>
                <div className="mt-2 inline-block px-3 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 font-mono font-bold rounded">
                  RECIBO: {reciboModalData.recibo_n}
                </div>
              </div>
              <div className="space-y-1.5 text-slate-700">
                <div className="flex justify-between"><span className="text-slate-400">Aluno:</span><strong>{reciboModalData.aluno_nome}</strong></div>
                <div className="flex justify-between"><span className="text-slate-400">Mês / Ano Lectivo:</span><strong>{reciboModalData.mes} / {reciboModalData.ano_lectivo}</strong></div>
                <div className="flex justify-between"><span className="text-slate-400">Fatura Associada:</span><strong className="font-mono">{reciboModalData.fatura_ref || 'Tesouraria Escolar'}</strong></div>
                <div className="flex justify-between"><span className="text-slate-400">Data de Pagamento:</span><strong>{reciboModalData.data_pagamento}</strong></div>
                <div className="flex justify-between"><span className="text-slate-400">Método:</span><strong>{reciboModalData.metodo}</strong></div>
                <div className="flex justify-between pt-2 border-t border-slate-200 text-sm"><span className="font-bold text-slate-800">Total Liquidado:</span><strong className="text-emerald-700 font-black">{fmtAOA(reciboModalData.valor_final)}</strong></div>
              </div>
            </div>
            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2 no-print">
              <button type="button" onClick={() => setReciboModalData(null)} className="px-3 py-1.5 text-xs font-bold text-slate-500 cursor-pointer">Fechar</button>
              <button type="button" onClick={() => window.print()} className="px-4 py-1.5 bg-[#003366] text-white text-xs font-bold uppercase rounded-lg flex items-center gap-1.5 cursor-pointer">
                <Printer size={13} /> Imprimir Recibo
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* MODAL NOTAS (PROVA, AVALIAÇÃO, DATA & SITUAÇÃO APROVADO / RECURSO / REPROVADO) */}
      {showNotaModal && (
        <ModalBase key={editingItem?.id || 'new'} saving={saving} title={editingItem?.id ? 'Editar Prova / Avaliação' : 'Lançar Prova & Nota de Avaliação'} icon={FileText} onClose={() => { setShowNotaModal(false); setEditingItem(null); }} onSubmit={async (e: any) => {
          e.preventDefault();
          const form = e.target;
          const mac = Number(form.mac.value || 0);
          const npp = Number(form.npp.value || 0);
          const npt = Number(form.npt.value || 0);
          const mt = Math.round(((mac + npp + npt) / 3) * 10) / 10;
          const situacaoEscolhida = form.status.value || (mt >= 10 ? 'Aprovado' : mt >= 7 ? 'Recurso' : 'Reprovado');
          const notaId = editingItem?.id || crypto.randomUUID();
          const newNota = {
            id: notaId,
            empresa_id: eid,
            aluno_nome: form.aluno_nome.value,
            disciplina: form.disciplina.value,
            trimestre: form.trimestre.value,
            mac, npp, npt, mt,
            status: situacaoEscolhida
          };
          const savedNota = await handleSave('escola_notas', 'grades', newNota, setNotas);
          if (savedNota) {
            try {
              const metaDoc = {
                id: crypto.randomUUID(),
                empresa_id: eid,
                tipo: 'escola_nota_meta',
                titulo_documento: form.tipo_avaliacao.value,
                nome: `${newNota.aluno_nome} - ${newNota.disciplina}`,
                data_emissao: form.data_avaliacao.value || new Date().toISOString().split('T')[0],
                descricao: JSON.stringify({
                  nota_id: savedNota.id || notaId,
                  tipo_avaliacao: form.tipo_avaliacao.value,
                  data_avaliacao: form.data_avaliacao.value || new Date().toISOString().split('T')[0]
                }),
                ativo: true
              };
              const { data: ins, error } = await supabase.from('documentos_empresa').insert([metaDoc]).select().single();
              const finalMeta = !error && ins ? ins : await apiPost('/api/school/ext', metaDoc);
              if (finalMeta) setExtRows(prev => [parseSchoolExtRow(finalMeta), ...prev]);
            } catch {}
            setShowNotaModal(false);
          }
        }}>
          <Field label="Aluno">
            {alunos.length > 0 ? (
              <Select name="aluno_nome" defaultValue={editingItem ? editingItem.aluno_nome : (alunos[0]?.nome || '')}>
                {alunos.map(a => <option key={a.id} value={a.nome}>{a.nome}</option>)}
              </Select>
            ) : (
              <Input name="aluno_nome" required defaultValue={editingItem ? editingItem.aluno_nome : ''} placeholder="Nome do aluno" />
            )}
          </Field>
          <Field label="Disciplina" half><Input name="disciplina" required defaultValue={editingItem ? editingItem.disciplina : ''} placeholder="Ex: Matemática" /></Field>
          <Field label="Trimestre" half>
            <Select name="trimestre" defaultValue={editingItem ? editingItem.trimestre : '1º Trimestre'}>
              <option value="1º Trimestre">1º Trimestre</option>
              <option value="2º Trimestre">2º Trimestre</option>
              <option value="3º Trimestre">3º Trimestre</option>
            </Select>
          </Field>
          <Field label="Tipo de Prova / Avaliação" half>
            <Select name="tipo_avaliacao" defaultValue={editingItem?.tipo_avaliacao || 'Prova Trimestral'}>
              <option value="Prova Trimestral">Prova Trimestral</option>
              <option value="Teste Escrito">Teste Escrito</option>
              <option value="Exame / Recurso">Exame / Recurso</option>
              <option value="Avaliação Contínua">Avaliação Contínua</option>
            </Select>
          </Field>
          <Field label="Data da Prova / Avaliação" half>
            <Input name="data_avaliacao" type="date" defaultValue={editingItem?.data_avaliacao || new Date().toISOString().split('T')[0]} />
          </Field>
          <Field label="MAC (Avaliação Contínua)" half><Input name="mac" type="number" min="0" max="20" step="0.5" required defaultValue={editingItem ? editingItem.mac : ''} placeholder="0 - 20" /></Field>
          <Field label="NPP (Prova Professor)" half><Input name="npp" type="number" min="0" max="20" step="0.5" required defaultValue={editingItem ? editingItem.npp : ''} placeholder="0 - 20" /></Field>
          <Field label="NPT (Prova Trimestral)" half><Input name="npt" type="number" min="0" max="20" step="0.5" required defaultValue={editingItem ? editingItem.npt : ''} placeholder="0 - 20" /></Field>
          <Field label="Situação / Resultado" half>
            <Select name="status" defaultValue={editingItem ? (editingItem.status || 'Aprovado') : ''}>
              <option value="">Automático (≥10 Aprovado / 7-9 Recurso / &lt;7 Reprovado)</option>
              <option value="Aprovado">Aprovado</option>
              <option value="Recurso">Recurso</option>
              <option value="Reprovado">Reprovado</option>
            </Select>
          </Field>
        </ModalBase>
      )}

      {/* MODAL SECRETARIA DIGITAL (FORMULÁRIO EM BRANCO) */}
      {showSecretariaModal && (
        <ModalBase key={editingItem?.id || 'new'} saving={saving} title="Emitir Documento Oficial de Secretaria" icon={FileCheck} onClose={() => { setShowSecretariaModal(false); setEditingItem(null); }} onSubmit={async (e: any) => {
          e.preventDefault();
          const form = e.target;
          const newDoc = {
            id: editingItem?.id || crypto.randomUUID(),
            empresa_id: eid,
            aluno_nome: form.aluno_nome.value,
            tipo_documento: form.tipo_documento.value,
            numero_documento: editingItem?.numero_documento || `DEC-2026-${Math.floor(1000 + Math.random() * 9000)}`,
            data_emissao: editingItem?.data_emissao || new Date().toISOString().split('T')[0],
            finalidade: form.finalidade.value
          };
          if (await handleSave('escola_documentos_secretaria', 'secretaria', newDoc, setDocumentos)) {
            setShowSecretariaModal(false);
          }
        }}>
          <Field label="Aluno Solicitante">
            {alunos.length > 0 ? (
              <Select name="aluno_nome" defaultValue={editingItem ? editingItem.aluno_nome : (alunos[0]?.nome || '')}>
                {alunos.map(a => <option key={a.id} value={a.nome}>{a.nome} ({a.classe})</option>)}
              </Select>
            ) : (
              <Input name="aluno_nome" required defaultValue={editingItem ? editingItem.aluno_nome : ''} placeholder="Nome do aluno solicitante" />
            )}
          </Field>
          <Field label="Tipo de Documento">
            <Select name="tipo_documento" defaultValue={editingItem ? editingItem.tipo_documento : 'DeclaracaoMatricula'}>
              <option value="DeclaracaoMatricula">Declaração de Matrícula</option>
              <option value="CertificadoHabilitacoes">Certificado de Habilitações Literárias</option>
              <option value="GuiaTransferencia">Guia de Transferência</option>
            </Select>
          </Field>
          <Field label="Finalidade do Documento"><Input name="finalidade" required defaultValue={editingItem ? editingItem.finalidade : ''} placeholder="Ex: Fins de Emprego do Encarregado / Obtenção de Visto" /></Field>
        </ModalBase>
      )}

      {/* MODAL DISCIPLINA (FORMULÁRIO EM BRANCO) */}
      {showDisciplinaModal && (
        <ModalBase key={editingItem?.id || 'new'} saving={saving} title="Registar Ocorrência Disciplinar" icon={ShieldAlert} onClose={() => { setShowDisciplinaModal(false); setEditingItem(null); }} onSubmit={async (e: any) => {
          e.preventDefault();
          const form = e.target;
          const newDisc = {
            id: editingItem?.id || crypto.randomUUID(),
            empresa_id: eid,
            aluno_nome: form.aluno_nome.value,
            turma: form.turma.value,
            tipo_registo: form.tipo_registo.value,
            data_ocorrencia: form.data_ocorrencia.value || new Date().toISOString().split('T')[0],
            justificada: form.justificada.value === 'true',
            descricao: form.descricao.value,
            medidas_tomadas: form.medidas_tomadas.value
          };
          if (await handleSave('escola_disciplina', 'discipline', newDisc, setDisciplina)) {
            setShowDisciplinaModal(false);
          }
        }}>
          <Field label="Aluno">
            {alunos.length > 0 ? (
              <Select name="aluno_nome" defaultValue={editingItem ? editingItem.aluno_nome : (alunos[0]?.nome || '')}>
                {alunos.map(a => <option key={a.id} value={a.nome}>{a.nome}</option>)}
              </Select>
            ) : (
              <Input name="aluno_nome" required defaultValue={editingItem ? editingItem.aluno_nome : ''} placeholder="Nome do aluno" />
            )}
          </Field>
          <Field label="Turma" half><Input name="turma" required defaultValue={editingItem ? editingItem.turma : ''} placeholder="Ex: 10ª A" /></Field>
          <Field label="Tipo de Ocorrência" half>
            <Select name="tipo_registo" defaultValue={editingItem ? editingItem.tipo_registo : 'Falta'}>
              <option value="Falta">Falta de Assiduidade</option>
              <option value="Advertência">Advertência Escrita</option>
              <option value="Suspensão">Suspensão Disciplinar</option>
              <option value="Elogio">Elogio / Mérito Académico</option>
            </Select>
          </Field>
          <Field label="Data Ocorrência" half><Input name="data_ocorrencia" type="date" defaultValue={editingItem ? (editingItem.data_ocorrencia || '') : new Date().toISOString().split('T')[0]} /></Field>
          <Field label="Justificada?" half>
            <Select name="justificada" defaultValue={editingItem ? String(Boolean(editingItem.justificada)) : 'false'}>
              <option value="false">Não</option>
              <option value="true">Sim</option>
            </Select>
          </Field>
          <Field label="Descrição da Ocorrência"><Input name="descricao" required defaultValue={editingItem ? editingItem.descricao : ''} placeholder="Detalhes do comportamento / falta" /></Field>
          <Field label="Medidas Aplicadas"><Input name="medidas_tomadas" defaultValue={editingItem ? editingItem.medidas_tomadas : ''} placeholder="Ex: Comunicação ao Encarregado / Advertência em Pauta" /></Field>
        </ModalBase>
      )}

      {/* MODAL LIVRO (FORMULÁRIO EM BRANCO) */}
      {showLivroModal && (
        <ModalBase key={editingItem?.id || 'new'} saving={saving} title={editingItem?.id ? 'Editar Livro' : 'Registar Livro no Acervo'} icon={Library} onClose={() => { setShowLivroModal(false); setEditingItem(null); }} onSubmit={async (e: any) => {
          e.preventDefault();
          const form = e.target;
          const newLivro = {
            id: editingItem?.id || crypto.randomUUID(),
            empresa_id: eid,
            titulo: form.titulo.value,
            autor: form.autor.value,
            isbn: form.isbn.value,
            categoria: form.categoria.value,
            quantidade: Number(form.quantidade.value || 1),
            emprestados: editingItem?.emprestados || 0,
            status: editingItem?.status || 'Disponível'
          };
          if (await handleSave('escola_biblioteca', 'library', newLivro, setLivros)) {
            setShowLivroModal(false);
          }
        }}>
          <Field label="Título do Livro"><Input name="titulo" required defaultValue={editingItem ? editingItem.titulo : ''} placeholder="Título completo do livro" /></Field>
          <Field label="Autor" half><Input name="autor" required defaultValue={editingItem ? editingItem.autor : ''} placeholder="Nome do autor" /></Field>
          <Field label="ISBN / Código" half><Input name="isbn" defaultValue={editingItem ? editingItem.isbn : ''} placeholder="978-X-XXX-XXXX-X" /></Field>
          <Field label="Categoria" half><Input name="categoria" defaultValue={editingItem ? editingItem.categoria : 'Didático'} placeholder="Ex: Didático / Literatura" /></Field>
          <Field label="Quantidade Total" half><Input name="quantidade" type="number" min="1" required defaultValue={editingItem ? editingItem.quantidade : ''} placeholder="Ex: 20" /></Field>
        </ModalBase>
      )}

      {/* MODAL ROTA (FORMULÁRIO EM BRANCO) */}
      {showRotaModal && (
        <ModalBase key={editingItem?.id || 'new'} saving={saving} title={editingItem?.id ? 'Editar Rota de Transporte' : 'Criar Rota de Transporte'} icon={Truck} onClose={() => { setShowRotaModal(false); setEditingItem(null); }} onSubmit={async (e: any) => {
          e.preventDefault();
          const form = e.target;
          const newRota = {
            id: editingItem?.id || crypto.randomUUID(),
            empresa_id: eid,
            nome: form.nome.value,
            motorista: form.motorista.value,
            telefone: form.telefone.value,
            viatura: form.viatura.value,
            capacidade: Number(form.capacidade.value || 30),
            alunos_inscritos: editingItem?.alunos_inscritos || 0,
            valor_mensal: Number(form.valor_mensal.value || 0),
            status: editingItem?.status || 'Em Rota'
          };
          if (await handleSave('escola_transporte', 'transport', newRota, setRotas)) {
            setShowRotaModal(false);
          }
        }}>
          <Field label="Nome da Rota"><Input name="nome" required defaultValue={editingItem ? editingItem.nome : ''} placeholder="Ex: Rota Sul (Talatona / Camama)" /></Field>
          <Field label="Motorista" half><Input name="motorista" required defaultValue={editingItem ? editingItem.motorista : ''} placeholder="Nome do motorista" /></Field>
          <Field label="Telefone Motorista" half><Input name="telefone" defaultValue={editingItem ? editingItem.telefone : ''} placeholder="+244 9XX XXX XXX" /></Field>
          <Field label="Viatura / Matrícula" half><Input name="viatura" required defaultValue={editingItem ? editingItem.viatura : ''} placeholder="Ex: Toyota Coaster (LD-00-00-XX)" /></Field>
          <Field label="Capacidade Máxima" half><Input name="capacidade" type="number" required defaultValue={editingItem ? editingItem.capacidade : ''} placeholder="Ex: 30" /></Field>
          <Field label="Mensalidade Transporte (AOA)"><Input name="valor_mensal" type="number" required defaultValue={editingItem ? editingItem.valor_mensal : ''} placeholder="Ex: 25000" /></Field>
        </ModalBase>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// MODAL BASE REUTILIZÁVEL (DESIGN ELEGANTE E MODERNO)
// ─────────────────────────────────────────────────────────────────────────────
function ModalBase({ title, icon: Icon, onClose, onSubmit, saving, children }: any) {
  return (
    <div className="fixed inset-0 bg-black/65 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto">
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="bg-white w-full max-w-2xl shadow-2xl border border-zinc-200 my-6 rounded-xs">
        <div className="flex justify-between items-center px-6 py-4 border-b border-zinc-100 bg-blue-900 text-white rounded-t-xs">
          <h3 className="text-sm font-black uppercase tracking-wider flex items-center gap-2">
            <Icon size={16} /> {title}
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-white/70 hover:text-white transition-all"><X size={16} /></button>
        </div>
        <form onSubmit={onSubmit}>
          <div className="p-6 grid grid-cols-2 gap-4 max-h-[75vh] overflow-y-auto">
            {children}
          </div>
          <div className="flex justify-end gap-3 px-6 py-4 border-t border-zinc-100 bg-zinc-50 rounded-b-xs">
            <button type="button" onClick={onClose} disabled={saving} className="px-4 py-2 text-xs font-bold uppercase text-zinc-500 hover:text-zinc-800 disabled:opacity-50">Cancelar</button>
            <button type="submit" disabled={saving} className="bg-blue-900 text-white px-6 py-2 text-xs font-black uppercase tracking-wider hover:bg-blue-950 flex items-center gap-2 rounded-xs shadow-xs disabled:opacity-60 cursor-pointer">
              {saving ? <RefreshCw size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
              {saving ? 'A guardar...' : 'Guardar no Supabase'}
            </button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
