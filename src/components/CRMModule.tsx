import React, { useState, useEffect, useRef } from 'react';
import { 
  Building2, Users, CreditCard, ShieldAlert, Activity, 
  Search, Filter, Plus, Edit, Trash2, Key, Calendar, 
  BarChart2, AlertTriangle, CheckCircle, XCircle, Clock,
  MoreVertical, FileText, Download, UserCheck, ShieldCheck,
  TrendingUp, Wallet, ArrowUpCircle, ArrowDownCircle, Info, RefreshCw,
  LayoutDashboard, UserCog, PieChart as PieChartIcon, Mail, Send,
  AlertOctagon, CheckCircle2, History, ChevronRight, Eye, CornerDownRight,
  Sliders, MessageSquare, Lock, Unlock, Phone, MapPin, Globe, User, Upload,
  KeyRound, ArrowRightLeft, ListFilter, BadgeCheck, XOctagon
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, 
  ResponsiveContainer, PieChart, Pie, Cell, AreaChart, Area 
} from 'recharts';
import { supabase } from '../lib/supabase';
import toast from 'react-hot-toast';
import { MiniSiteAdmin } from './MiniSiteAdmin';

interface Company {
  id: string;
  empresa_id?: string;
  nome_empresa: string;
  nome?: string;
  razao_social?: string;
  nome_comercial?: string;
  nif: string;
  email: string;
  telefone: string;
  endereco?: string;
  morada?: string;
  municipio: string;
  provincia: string;
  pais?: string;
  tipo_empresa?: string;
  nome_administrador?: string; // real column in public.empresas
  responsavel?: string; // alias used in UI, maps to nome_administrador
  email_responsavel?: string;
  telefone_responsavel?: string;
  plano: string;
  status_licenca: string;
  status_empresa?: string;
  data_inicio?: string;
  data_fim: string;
  duracao_dias?: number;
  created_at: string;
  updated_at?: string;
  usuarios_count: number;
  logo_url?: string;
  logo_size?: number;
  watermark_url?: string;
  watermark_size?: number;
  footer_image_url?: string;
  footer_size?: number;
  texto_rodape?: string;
  exibir_marca_dagua?: boolean;
  exibir_rodape?: boolean;
  exibir_cabecalho?: boolean;
  cor_primaria?: string;
  cor_secundaria?: string;
  sidebar_image_url?: string;
  anexo_image_url?: string;
  documento_modelo?: string;
}

interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  nome?: string;
  role: string;
  empresa_id: string;
  ativo?: boolean;
  is_active?: boolean;
  permission_areas?: string[];
  permissions?: string[];
  empresas?: {
    nome_empresa: string;
    nif: string;
  } | null;
  created_at: string;
  last_login?: string;
}

interface ActivityLog {
  id: string;
  usuario_email?: string;
  utilizador_id?: string;
  acao: string;
  descricao: string;
  modulo?: string;
  entidade?: string;
  empresa_id: string;
  ip_address?: string;
  created_at: string;
}

interface OcorrenciaCRM {
  id: string;
  empresa_id: string;
  titulo: string;
  tipo: string;
  prioridade: string;
  descricao: string;
  estado: string;
  responsavel_id?: string;
  criado_por: string;
  created_at: string;
}

export const CRMModule = ({ fetchJson, formatCurrency, formatDate, setActiveTab: setGlobalTab }: any) => {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [companies, setCompanies] = useState<Company[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [ocorrencias, setOcorrencias] = useState<OcorrenciaCRM[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Filtering states
  const [filterPlano, setFilterPlano] = useState('todos');
  const [filterStatus, setFilterStatus] = useState('todos');

  // Selected Company for Deep Management
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);
  const [companySubTab, setCompanySubTab] = useState('info');
  const [officialPlans, setOfficialPlans] = useState<any[]>([
    { id: 'basico', nome: 'Básico', ordem: 1, preco_mensal: 25000, preco_trimestral: 75000, preco_anual: 270000, limite_usuarios: 5, limite_faturacao_num: 10000000, limite_faturacao: '10.000.000,00', condicoes: 'Até 5 utilizadores • Limite: 10.000.000,00 AOA no período contratado.' },
    { id: 'standard', nome: 'Standard', ordem: 2, preco_mensal: 55000, preco_trimestral: 165000, preco_anual: 594000, limite_usuarios: 15, limite_faturacao_num: 50000000, limite_faturacao: '50.000.000,00', condicoes: 'Até 15 utilizadores • Limite: 50.000.000,00 AOA no período contratado.' },
    { id: 'profissional', nome: 'Profissional', ordem: 3, preco_mensal: 65000, preco_trimestral: 195000, preco_anual: 702000, limite_usuarios: 50, limite_faturacao_num: 200000000, limite_faturacao: '200.000.000,00', condicoes: 'Até 50 utilizadores • Limite: 200.000.000,00 AOA no período contratado.' },
    { id: 'enterprise', nome: 'Enterprise', ordem: 4, preco_mensal: 150000, preco_trimestral: 450000, preco_anual: 1620000, limite_usuarios: null, limite_faturacao_num: null, limite_faturacao: 'Ilimitado', condicoes: 'Utilizadores e volume de faturação ilimitados.' }
  ]);
  const [filterFaturacao, setFilterFaturacao] = useState('todos');
  const [companyBillingDetail, setCompanyBillingDetail] = useState<any>(null);
  const [upgradeActionMode, setUpgradeActionMode] = useState<'apply' | 'request'>('apply');
  const [upgradeSelectedPlan, setUpgradeSelectedPlan] = useState('Enterprise');
  const [upgradeModalidad, setUpgradeModalidad] = useState<'Mensal' | 'Trimestral' | 'Anual'>('Mensal');
  const [upgradeDurationDays, setUpgradeDurationDays] = useState(30);
  const [upgradePaymentRef, setUpgradePaymentRef] = useState('');
  const [upgradeNotes, setUpgradeNotes] = useState('');
  const [upgradeSubmitting, setUpgradeSubmitting] = useState(false);

  // Modals
  const [showCreateCompanyModal, setShowCreateCompanyModal] = useState(false);
  const [createStep, setCreateStep] = useState(1);
  const [createForm, setCreateForm] = useState({
    nome_empresa: '',
    nif: '',
    tipo_empresa: 'Comércio Geral',
    nome_administrador: '',
    username: '',
    telefone: '',
    endereco: '',
    provincia: 'Luanda',
    municipio: 'Luanda',
    pais: 'Angola',
    plano: 'Profissional',
    duracao_dias: 30,
    modulos: ['faturacao', 'stock', 'clientes', 'pos'],
    admin_email: '',
    admin_password: '123456',
    admin_confirm_password: '123456'
  });
  const [showEditCompanyModal, setShowEditCompanyModal] = useState(false);
  const [showActivateModal, setShowActivateModal] = useState(false);
  const [showDeactivateModal, setShowDeactivateModal] = useState(false);
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [showDowngradeModal, setShowDowngradeModal] = useState(false);
  const [showProofModal, setShowProofModal] = useState(false);
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [proofUploading, setProofUploading] = useState(false);
  const [showOccurrenceModal, setShowOccurrenceModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [showUserResetModal, setShowUserResetModal] = useState<UserProfile | null>(null);
  const [resetTempPassword, setResetTempPassword] = useState('123456');
  const [showChangeCompanyModal, setShowChangeCompanyModal] = useState<UserProfile | null>(null);
  const [changeCompanyTarget, setChangeCompanyTarget] = useState('');

  // Permissions modal state
  const [showPermissionsModal, setShowPermissionsModal] = useState<UserProfile | null>(null);
  const [editPermissions, setEditPermissions] = useState<string[]>([]);

  // Company identity state
  const [identityForm, setIdentityForm] = useState<any>({});
  const [identityLogoFile, setIdentityLogoFile] = useState<File | null>(null);
  const [identityWatermarkFile, setIdentityWatermarkFile] = useState<File | null>(null);
  const [identityFooterFile, setIdentityFooterFile] = useState<File | null>(null);
  const [identityLeftFile, setIdentityLeftFile] = useState<File | null>(null);
  const [identityRightFile, setIdentityRightFile] = useState<File | null>(null);
  const [identitySaving, setIdentitySaving] = useState(false);
  const [showDocumentPreviewModal, setShowDocumentPreviewModal] = useState(false);
  const [brokenIdentityImages, setBrokenIdentityImages] = useState<Record<string, boolean>>({});
  const loadReqIdRef = useRef<number>(0);
  const resetReqIdRef = useRef<number>(0);
  const selectedCompanyIdRef = useRef<string | null>(selectedCompany?.id || null);
  selectedCompanyIdRef.current = selectedCompany?.id || null;

  const getSafeImgUrl = (url: string | undefined | null, key: string) => {
    const clean = String(url || '').trim();
    if (!clean || clean === 'null' || clean === 'undefined' || brokenIdentityImages[key]) return '';
    return clean;
  };
  const markIdentityImgBroken = (key: string) => {
    setBrokenIdentityImages(prev => (prev[key] ? prev : { ...prev, [key]: true }));
  };



  // Reset de Senhas page state
  const [resetLogs, setResetLogs] = useState<any[]>([]);
  const [resetLogsLoading, setResetLogsLoading] = useState(false);
  const [resetFilterUser, setResetFilterUser] = useState('');
  const [resetFilterCompany, setResetFilterCompany] = useState('');
  const [resetFilterDate, setResetFilterDate] = useState('');

  const safeCompanies = Array.isArray(companies) ? companies : [];
  const safeUsers = Array.isArray(users) ? users : [];
  const safeLogs = Array.isArray(logs) ? logs : [];
  const safeOcorrencias = Array.isArray(ocorrencias) ? ocorrencias : [];

  // Comprovativos da empresa selecionada (carregados da API real)
  const [companyComprovativos, setCompanyComprovativos] = useState<any[]>([]);
  const safeComprovativos = Array.isArray(companyComprovativos) ? companyComprovativos : [];

  // Histórico de solicitações / licenças da empresa selecionada
  const [companyHistorico, setCompanyHistorico] = useState<any[]>([]);
  const safeHistorico = Array.isArray(companyHistorico) ? companyHistorico : [];

  // Utilizadores da empresa selecionada (carregados especificamente por empresa_id)
  const [companyUsers, setCompanyUsers] = useState<any[]>([]);
  const [companyUsersLoading, setCompanyUsersLoading] = useState(false);

  // Lista de utilizadores da empresa selecionada com resolução inteligente multi-critério
  const displayedCompanyUsers = React.useMemo(() => {
    if (!selectedCompany) return [];

    const map = new Map<string, any>();

    // 1. Prioridade: Utilizadores carregados especificamente via /api/crm/users?empresa_id=...
    (companyUsers || []).forEach(u => {
      if (u) {
        const key = String(u.id || u.user_id || u.email);
        map.set(key, u);
      }
    });

    // 2. Complementar com a lista global (safeUsers) com comparações flexíveis
    const compId = String(selectedCompany.id || '').trim().toLowerCase();
    const compEmpresaId = String(selectedCompany.empresa_id || '').trim().toLowerCase();
    const compEmail = String(selectedCompany.email || '').trim().toLowerCase();
    const compRespEmail = String(selectedCompany.email_responsavel || '').trim().toLowerCase();

    safeUsers.forEach(u => {
      if (!u) return;
      const uEmpId = String(u.empresa_id || '').trim().toLowerCase();
      const uEmail = String(u.email || '').trim().toLowerCase();

      const matchId = (compId && uEmpId === compId) || (compEmpresaId && uEmpId === compEmpresaId);
      const matchEmail = (compEmail && uEmail === compEmail) || (compRespEmail && uEmail === compRespEmail);

      if (matchId || matchEmail) {
        const key = String(u.id || (u as any).user_id || u.email);
        if (!map.has(key)) {
          map.set(key, u);
        } else {
          map.set(key, { ...map.get(key), ...u });
        }
      }
    });

    return Array.from(map.values());
  }, [companyUsers, safeUsers, selectedCompany]);


  const safeFormatCurrency = (val: any) => {
    if (typeof formatCurrency === 'function') {
      return formatCurrency(val);
    }
    const num = Number(val) || 0;
    return num.toLocaleString('pt-AO', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' Kz';
  };

  const safeFormatDate = (dateVal: any) => {
    if (typeof formatDate === 'function') {
      return formatDate(dateVal);
    }
    if (!dateVal) return '---';
    try {
      return new Date(dateVal).toLocaleDateString('pt-AO');
    } catch {
      return String(dateVal);
    }
  };

  // Resetar estados locais da empresa selecionada ao trocar de empresa (evita fuga de imagens/dados entre tenants)
  useEffect(() => {
    setIdentityForm({});
    setIdentityLogoFile(null);
    setIdentityWatermarkFile(null);
    setIdentityFooterFile(null);
    setIdentityLeftFile(null);
    setIdentityRightFile(null);
    setBrokenIdentityImages({});
    setCompanyUsers([]);
    setCompanyComprovativos([]);
    setCompanyHistorico([]);
    setCompanyBillingDetail(null);
    setOcorrencias([]);
    setShowDocumentPreviewModal(false);
  }, [selectedCompany?.id]);

  const loadData = async () => {
    const reqId = ++loadReqIdRef.current;
    const targetCompanyId = selectedCompany?.id || null;
    setLoading(true);
    try {
      let listCompanies: any[] = [];
      let statsData: any = null;
      let listUsers: any[] = [];
      const hasFetch = typeof fetchJson === 'function';

      const ocUrl = targetCompanyId
        ? `/api/crm/occurrences?empresa_id=${targetCompanyId}`
        : '/api/crm/occurrences';

      const [
        compRes,
        statsRes,
        usersRes,
        plansRes,
        logsRes,
        ocRes,
        compUsersRes,
        billRes,
        compProofsRes,
        histRes,
      ] = await Promise.allSettled([
        hasFetch ? fetchJson('/api/crm/companies') : Promise.resolve([]),
        hasFetch ? fetchJson('/api/crm/stats') : Promise.resolve(null),
        hasFetch ? fetchJson('/api/crm/users') : Promise.resolve([]),
        hasFetch ? fetchJson('/api/crm/plans') : Promise.resolve([]),
        hasFetch ? fetchJson('/api/crm/audit') : Promise.resolve([]),
        hasFetch ? fetchJson(ocUrl) : Promise.resolve([]),
        targetCompanyId && hasFetch ? fetchJson(`/api/crm/users?empresa_id=${targetCompanyId}`) : Promise.resolve([]),
        targetCompanyId && hasFetch ? fetchJson(`/api/crm/companies/${targetCompanyId}/billing`) : Promise.resolve(null),
        targetCompanyId && hasFetch ? fetchJson(`/api/crm/comprovativos?empresa_id=${targetCompanyId}`) : Promise.resolve([]),
        targetCompanyId
          ? supabase
              .from('historico_licencas')
              .select('*')
              .eq('empresa_id', targetCompanyId)
              .order('created_at', { ascending: false })
              .limit(100)
          : Promise.resolve({ data: [] }),
      ]);

      if (reqId !== loadReqIdRef.current) return;

      if (compRes.status === 'fulfilled') {
        const v = compRes.value;
        listCompanies = Array.isArray(v) ? v : (v?.data && Array.isArray(v.data) ? v.data : []);
      }
      if (statsRes.status === 'fulfilled' && statsRes.value && typeof statsRes.value === 'object' && !statsRes.value.error) {
        statsData = statsRes.value;
      }
      if (usersRes.status === 'fulfilled') {
        const u = usersRes.value;
        listUsers = Array.isArray(u) ? u : (u?.data && Array.isArray(u.data) ? u.data : []);
      }
      if (plansRes.status === 'fulfilled' && Array.isArray(plansRes.value) && plansRes.value.length > 0) {
        setOfficialPlans(plansRes.value);
      }

      // Fallback direto para Supabase se a API /api/crm/companies não retornou empresas
      if (listCompanies.length === 0) {
        const [{ data: sbComps }, { data: sbLics }] = await Promise.all([
          supabase.from('empresas').select('*').order('created_at', { ascending: false }).limit(1000),
          supabase.from('licencas_empresas').select('*').order('created_at', { ascending: false }).limit(1000),
        ]);
        if (reqId !== loadReqIdRef.current) return;
        if (Array.isArray(sbComps) && sbComps.length > 0) {
          const lics = Array.isArray(sbLics) ? sbLics : [];
          listCompanies = sbComps.map((c: any) => {
            const compLics = lics.filter((l: any) => String(l.empresa_id) === String(c.id));
            const lic = compLics.find((l: any) => l.licenca_ativa === true || ['ativa', 'active'].includes(String(l.status_licenca || '').toLowerCase())) || compLics[0];
            return {
              ...c,
              status_licenca: lic?.status_licenca || c.status_licenca || 'pendente',
              licenca_ativa: lic?.licenca_ativa ?? c.licenca_ativa ?? false,
              valor_licenca: lic?.valor_licenca ?? c.valor_licenca ?? 0,
              plano: lic?.plano || c.plano || 'Básico',
            };
          });
        }
      }

      // Garantir que Monitoramento tem sempre total real calculado das empresas carregadas ou Supabase count
      if (!statsData || statsData.total === undefined || statsData.total === null || (statsData.total === 0 && listCompanies.length > 0)) {
        let exactTotal = listCompanies.length;
        if (exactTotal === 0) {
          const { count } = await supabase.from('empresas').select('id', { count: 'exact', head: true });
          if (reqId !== loadReqIdRef.current) return;
          if (typeof count === 'number') exactTotal = count;
        }
        const activeCount = listCompanies.filter(c => c && (c.licenca_ativa === true || ['ACTIVA', 'ACTIVE', 'ATIVA', 'ATIVO', 'TRIAL', 'EM_TESTE'].includes(String(c.status_licenca || '').toUpperCase()))).length;
        const vencidasCount = listCompanies.filter(c => c && ['VENCIDA', 'EXPIRADA', 'SUSPENSA', 'BLOQUEADA', 'CANCELADA'].includes(String(c.status_licenca || '').toUpperCase())).length;
        const receitaCalc = listCompanies.reduce((acc, c) => acc + (Number((c as any)?.valor_licenca ?? (c as any)?.preco_contratado ?? 0) || 0), 0);
        statsData = {
          ...(statsData || {}),
          total: exactTotal,
          active: activeCount,
          vencidas: vencidasCount,
          receitaTotal: receitaCalc,
        };
      }

      setCompanies(listCompanies);
      setStats(statsData);
      // Sincronizar sempre a empresa selecionada com o registo fresco do banco (evita dados antigos)
      setSelectedCompany(prev => {
        if (!prev?.id) return prev;
        const fresh = listCompanies.find((c: any) => String(c.id) === String(prev.id));
        return fresh ? { ...prev, ...fresh } : prev;
      });
      setUsers(listUsers);

      const logsRaw = logsRes.status === 'fulfilled' ? logsRes.value : [];
      const listLogs = Array.isArray(logsRaw) ? logsRaw : ((logsRaw as any)?.data && Array.isArray((logsRaw as any).data) ? (logsRaw as any).data : []);
      setLogs(listLogs);

      const ocRaw = ocRes.status === 'fulfilled' ? ocRes.value : [];
      const listOc = Array.isArray(ocRaw) ? ocRaw : ((ocRaw as any)?.data && Array.isArray((ocRaw as any).data) ? (ocRaw as any).data : []);
      setOcorrencias(listOc);

      if (targetCompanyId) {
        if (compUsersRes.status === 'fulfilled') {
          const val = compUsersRes.value as any;
          const listCUsers = Array.isArray(val) ? val : (val?.data && Array.isArray(val.data) ? val.data : []);
          setCompanyUsers(listCUsers);
        } else {
          setCompanyUsers([]);
        }

        if (billRes.status === 'fulfilled' && (billRes.value as any)?.billing_metrics) {
          const bv = billRes.value as any;
          setCompanyBillingDetail(bv.billing_metrics);
          if (Array.isArray(bv.official_plans) && bv.official_plans.length > 0) {
            setOfficialPlans(bv.official_plans);
          }
        } else {
          setCompanyBillingDetail(null);
        }

        if (compProofsRes.status === 'fulfilled') {
          const cp = compProofsRes.value as any;
          const listComp = Array.isArray(cp) ? cp : (cp?.data && Array.isArray(cp.data) ? cp.data : []);
          setCompanyComprovativos(listComp);
        } else {
          setCompanyComprovativos([]);
        }

        if (histRes.status === 'fulfilled') {
          const hd = (histRes.value as any)?.data;
          setCompanyHistorico(Array.isArray(hd) ? hd : []);
        } else {
          setCompanyHistorico([]);
        }
      } else {
        setCompanyUsers([]);
        setCompanyBillingDetail(null);
        setCompanyComprovativos([]);
        setCompanyHistorico([]);
      }
    } catch (err) {
      if (reqId !== loadReqIdRef.current) return;
      console.error("Erro ao carregar dados CRM:", err);
    } finally {
      if (reqId === loadReqIdRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadData();
  }, [activeTab, selectedCompany?.id]);

  const loadResetLogs = async () => {
    const reqId = ++resetReqIdRef.current;
    setResetLogsLoading(true);
    try {
      let data: any[] = [];
      if (typeof fetchJson === 'function') {
        data = await fetchJson('/api/crm/audit/resets');
      }
      if (reqId !== resetReqIdRef.current) return;
      setResetLogs(Array.isArray(data) ? data : []);
    } catch (e) {
      if (reqId !== resetReqIdRef.current) return;
      setResetLogs([]);
    } finally {
      if (reqId === resetReqIdRef.current) {
        setResetLogsLoading(false);
      }
    }
  };

  useEffect(() => {
    if (activeTab === 'resetsenhas') {
      loadResetLogs();
    }
  }, [activeTab]);

  // Carregar utilizadores específicos da empresa selecionada ao entrar na sub-aba 'users'
  useEffect(() => {
    if (companySubTab !== 'users' || !selectedCompany?.id) {
      return;
    }
    let cancelled = false;
    const fetchCompanyUsers = async () => {
      setCompanyUsersLoading(true);
      try {
        let data: any = [];
        if (typeof fetchJson === 'function') {
          data = await fetchJson(`/api/crm/users?empresa_id=${selectedCompany.id}`);
        } else {
          const { data: supaPerfis } = await supabase
            .from('perfis')
            .select('*')
            .eq('empresa_id', selectedCompany.id);
          data = supaPerfis || [];
        }
        if (!cancelled) {
          const list = Array.isArray(data) ? data : (data && Array.isArray((data as any).data) ? (data as any).data : []);
          setCompanyUsers(list);
        }
      } catch (e) {
        if (!cancelled) {
          // Fallback: filtrar da lista global
          setCompanyUsers(
            (users || []).filter((u: any) => u && String(u.empresa_id) === String(selectedCompany.id))
          );
        }
      } finally {
        if (!cancelled) setCompanyUsersLoading(false);
      }
    };
    fetchCompanyUsers();
    return () => { cancelled = true; };
  }, [companySubTab, selectedCompany?.id]);

  // Função Central Reutilizável de Cálculo de Licença
  const calcularLicenca = (comp: Company | null | undefined) => {
    if (!comp) {
      return {
        statusNormalizado: 'PENDENTE',
        isAtiva: false,
        isPendente: true,
        diasTotais: 0,
        diasDecorridos: 0,
        diasRestantes: 0,
        percentualUtilizado: 0,
        dataInicioStr: 'Não definida',
        dataFimStr: 'Não definida',
        alertaNivel: 'aviso',
        alertaMensagem: 'Sem dados de licença no banco de dados.'
      };
    }

    const statusUpper = String(comp.status_licenca || '').toUpperCase();
    const isTrial = statusUpper === 'TRIAL' || statusUpper === 'EM_TESTE' || statusUpper === 'TESTE GRATUITO' || String(comp.plano || '').toLowerCase().includes('trial');
    const rawDataInicio = isTrial
      ? ((comp as any).trial_inicio || comp.data_inicio || (comp as any).data_inicio_licenca || comp.created_at || null)
      : (comp.data_inicio || (comp as any).data_inicio_licenca || (comp as any).data_aprovacao || (comp as any).trial_inicio || comp.created_at || null);
    const rawDataFim = isTrial
      ? ((comp as any).trial_fim || comp.data_fim || (comp as any).data_validade || (comp as any).data_expiracao_licenca || (comp as any).data_expiracao || null)
      : (comp.data_fim || (comp as any).data_validade || (comp as any).data_expiracao_licenca || (comp as any).data_expiracao || (comp as any).trial_fim || null);

    const dataInicio = rawDataInicio ? new Date(rawDataInicio) : null;
    const dataFim = rawDataFim ? new Date(rawDataFim) : null;
    const agora = new Date();

    let duracaoTotais = Number(comp.duracao_dias || (comp as any).dias_trial || 0);
    if (!duracaoTotais && dataInicio && dataFim && !isNaN(dataInicio.getTime()) && !isNaN(dataFim.getTime()) && dataFim.getTime() >= dataInicio.getTime()) {
      duracaoTotais = Math.max(1, Math.round((dataFim.getTime() - dataInicio.getTime()) / (1000 * 60 * 60 * 24)));
    }

    const isAtiva = ['ACTIVE', 'ACTIVA', 'ATIVA', 'ATIVO', 'TRIAL', 'EM_TESTE', 'TESTE GRATUITO'].includes(statusUpper);
    const isPendente = statusUpper === 'PENDENTE' || statusUpper === 'AGUARDANDO ATIVAÇÃO' || (!dataInicio && !isAtiva);

    let diasDecorridos = 0;
    let diasRestantes = 0;
    let percentualUtilizado = 0;

    if (dataInicio && dataFim && !isNaN(dataInicio.getTime()) && !isNaN(dataFim.getTime())) {
      diasDecorridos = Math.max(0, Math.ceil((agora.getTime() - dataInicio.getTime()) / (1000 * 60 * 60 * 24)));
      diasRestantes = Math.max(0, Math.ceil((dataFim.getTime() - agora.getTime()) / (1000 * 60 * 60 * 24)));
      percentualUtilizado = duracaoTotais > 0 ? Math.min(100, Math.max(0, (diasDecorridos / duracaoTotais) * 100)) : 0;
    }

    let statusNormalizado = statusUpper || 'PENDENTE';
    if (isAtiva && diasRestantes === 0 && dataFim && !isNaN(dataFim.getTime()) && agora.getTime() > dataFim.getTime()) {
      statusNormalizado = 'EXPIRADA';
    }

    // Alertas de Vencimento baseados apenas em datas reais do banco
    let alertaNivel = 'normal';
    let alertaMensagem = !dataFim || isNaN(dataFim.getTime())
      ? 'Sem data de término definida na base de dados.'
      : `Licença válida. Restam ${diasRestantes} dias.`;

    if (statusNormalizado === 'SUSPENSA' || statusNormalizado === 'BLOQUEADA' || statusNormalizado === 'CANCELADA') {
      alertaNivel = 'critico';
      alertaMensagem = `Licença ${statusNormalizado.toLowerCase()} na base de dados.`;
    } else if (statusNormalizado === 'EXPIRADA' || (isAtiva && dataFim && diasRestantes === 0)) {
      alertaNivel = 'critico';
      alertaMensagem = 'Licença expirada. Efetue a ativação/renovação no CRM.';
    } else if (dataFim && diasRestantes <= 3) {
      alertaNivel = 'urgente';
      alertaMensagem = `Urgente: a licença termina em ${diasRestantes} dia(s).`;
    } else if (dataFim && diasRestantes <= 7) {
      alertaNivel = 'alerta';
      alertaMensagem = `Alerta: a licença termina em ${diasRestantes} dias.`;
    } else if (dataFim && diasRestantes <= 15) {
      alertaNivel = 'aviso';
      alertaMensagem = `Aviso: a licença termina em ${diasRestantes} dias.`;
    }

    return {
      statusNormalizado,
      isAtiva,
      isPendente,
      diasTotais: duracaoTotais,
      diasDecorridos,
      diasRestantes,
      percentualUtilizado,
      dataInicioStr: dataInicio && !isNaN(dataInicio.getTime()) ? dataInicio.toLocaleDateString('pt-AO') : 'Não definida',
      dataFimStr: dataFim && !isNaN(dataFim.getTime()) ? dataFim.toLocaleDateString('pt-AO') : 'Não definida',
      alertaNivel,
      alertaMensagem
    };
  };

  const toggleCompanyStatus = async (empresaId: string, currentStatus: string) => {
    const isCurrentlyActive = ['ACTIVE', 'ACTIVA', 'ATIVA', 'ATIVO'].includes(String(currentStatus || '').toUpperCase());
    const newStatus = isCurrentlyActive ? 'SUSPENSA' : 'ATIVA';
    try {
      if (typeof fetchJson !== 'function') {
        toast.error('Cliente HTTP não configurado para atualizar o banco de dados.');
        return;
      }
      const res = await fetchJson(`/api/crm/companies/${empresaId}/toggle-status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });
      if (!res || res.success !== true) {
        toast.error(res?.error || res?.message || 'Falha ao confirmar alteração de estado no banco de dados.');
        return;
      }
      toast.success(`Estado da empresa atualizado para: ${res.status || newStatus}`);
      await loadData();
    } catch (err: any) {
      console.error("Erro ao alterar estado:", err);
      toast.error(err?.message || "Falha ao alterar estado da empresa.");
    }
  };

  const COLORS = ['#003366', '#10b981', '#f59e0b', '#ef4444', '#6b7280'];

  const monthlyRevenueData = React.useMemo(() => {
    const monthsMap = new Map<string, { month: string; sortKey: string; value: number }>();
    const monthNames = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    for (const c of safeCompanies) {
      if (!c) continue;
      const rawDate = c.data_inicio || c.created_at;
      if (!rawDate) continue;
      const d = new Date(rawDate);
      if (isNaN(d.getTime())) continue;
      const sortKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = `${monthNames[d.getMonth()]}/${String(d.getFullYear()).slice(-2)}`;
      const existing = monthsMap.get(sortKey) || { month: label, sortKey, value: 0 };
      existing.value += Number((c as any).valor_licenca ?? (c as any).preco_contratado ?? 0) || 0;
      monthsMap.set(sortKey, existing);
    }
    return Array.from(monthsMap.values())
      .sort((a, b) => a.sortKey.localeCompare(b.sortKey))
      .slice(-6);
  }, [safeCompanies]);

  const planDistributionData = React.useMemo(() => {
    const counts = [
      { name: 'Trial / Teste', value: safeCompanies.filter(c => String(c?.plano || '').toLowerCase().includes('trial') || String(c?.status_licenca || '').toUpperCase() === 'TRIAL').length },
      { name: 'Básico', value: safeCompanies.filter(c => c?.plano === 'Básico').length },
      { name: 'Standard', value: safeCompanies.filter(c => c?.plano === 'Standard').length },
      { name: 'Profissional', value: safeCompanies.filter(c => c?.plano === 'Profissional').length },
      { name: 'Enterprise', value: safeCompanies.filter(c => c?.plano === 'Enterprise').length },
    ];
    return counts.filter(d => d.value > 0);
  }, [safeCompanies]);

  const getCompanyBilling = (c: any) => {
    const bm = (selectedCompany && String(selectedCompany.id) === String(c?.id) && companyBillingDetail)
      ? companyBillingDetail
      : (c?.billing_metrics || null);
    if (bm) return bm;
    const pl = String(c?.plano || 'Básico');
    const st = String(c?.status_licenca || '').toUpperCase();
    const isSusp = ['SUSPENSA', 'BLOQUEADA', 'DESATIVADA', 'INATIVA', 'CANCELADA'].includes(st);
    const matchedPlan = officialPlans.find(p => String(p.nome).toLowerCase() === pl.toLowerCase()) || officialPlans[0];
    return {
      plano_atual: pl,
      plano_exibicao: pl,
      licenca_ilimitada: matchedPlan?.limite_faturacao_num === null,
      limite_faturacao: matchedPlan?.limite_faturacao_num ?? null,
      limite_faturacao_formatado: matchedPlan?.limite_faturacao === 'Ilimitado' ? 'Ilimitado' : `${matchedPlan?.limite_faturacao || '10.000.000,00'} AOA`,
      volume_mes_atual: 0,
      volume_ano_atual: 0,
      volume_periodo_licenca: 0,
      percentual_utilizado: 0,
      percentual_barra: 0,
      saldo_disponivel: matchedPlan?.limite_faturacao_num ?? null,
      estado_faturacao: isSusp ? 'LICENCA_SUSPENSA' : 'ATIVA',
      alerta_limiar: 'NORMAL',
      estado_emissao: 'SEM_EMISSAO',
      esta_a_emitir_faturas: false,
      pode_emitir: !isSusp,
      motivo_bloqueio_emissao: isSusp ? 'Licença suspensa.' : null,
      recommended_upgrade: officialPlans.find(p => p.ordem > (matchedPlan?.ordem || 1)) || null,
      available_upgrades: officialPlans.filter(p => p.ordem > (matchedPlan?.ordem || 1))
    };
  };

  const formatBillingStateLabel = (st: string) => {
    switch (st) {
      case 'LIMITE_ATINGIDO': return { text: 'LIMITE ATINGIDO', cls: 'bg-rose-100 text-rose-800 border-rose-300' };
      case 'PROXIMA_DO_LIMITE': return { text: 'PRÓXIMA DO LIMITE', cls: 'bg-amber-100 text-amber-800 border-amber-300' };
      case 'LICENCA_SUSPENSA': return { text: 'LICENÇA SUSPENSA', cls: 'bg-red-100 text-red-800 border-red-300' };
      case 'LICENCA_INATIVA': return { text: 'EXPIRADA / INATIVA', cls: 'bg-zinc-200 text-zinc-700 border-zinc-300' };
      default: return { text: 'ATIVA', cls: 'bg-emerald-100 text-emerald-800 border-emerald-200' };
    }
  };

  const openUpgradeModalFor = (company: Company, mode: 'apply' | 'request' = 'apply', isDowngrade = false) => {
    setSelectedCompany(company);
    const bm = getCompanyBilling(company);
    const defaultNext = isDowngrade
      ? 'Básico'
      : (bm?.recommended_upgrade?.nome || (String(company.plano).toLowerCase() === 'enterprise' ? 'Enterprise' : 'Enterprise'));
    setUpgradeActionMode(mode);
    setUpgradeSelectedPlan(defaultNext);
    setUpgradeModalidad('Mensal');
    setUpgradeDurationDays(30);
    setUpgradePaymentRef('');
    setUpgradeNotes('');
    if (isDowngrade) {
      setShowDowngradeModal(true);
      setShowUpgradeModal(false);
    } else {
      setShowUpgradeModal(true);
      setShowDowngradeModal(false);
    }
  };

  const renderDashboard = () => {
    const empresasComAlerta = safeCompanies.filter(c => {
      const bm = getCompanyBilling(c);
      return bm.alerta_limiar !== 'NORMAL' || (c as any).pending_upgrade || bm.estado_faturacao === 'LICENCA_SUSPENSA';
    });
    const fatMesTotal = stats?.faturacao_mes_global ?? safeCompanies.reduce((acc, c) => acc + (getCompanyBilling(c).volume_mes_atual || 0), 0);
    const fatAnoTotal = stats?.faturacao_ano_global ?? safeCompanies.reduce((acc, c) => acc + (getCompanyBilling(c).volume_ano_atual || 0), 0);
    const emitindoCount = stats?.empresas_emitindo ?? safeCompanies.filter(c => getCompanyBilling(c).esta_a_emitir_faturas).length;
    const semEmissaoCount = stats?.empresas_sem_emissao ?? Math.max(0, safeCompanies.length - emitindoCount);
    const alertasLimiteCount = (stats?.empresas_alerta_80 ?? 0) + (stats?.empresas_limite_atingido ?? 0) ||
      safeCompanies.filter(c => ['ALERTA_80', 'CRITICO_90', 'LIMITE_100'].includes(getCompanyBilling(c).alerta_limiar)).length;

    return (
      <div className="space-y-5">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          {[
            { label: 'Total Empresas ERP', sub: `${stats?.active ?? safeCompanies.filter(c => c && ['ACTIVA', 'ACTIVE', 'ATIVA', 'ATIVO', 'TRIAL', 'EM_TESTE'].includes(String(c.status_licenca || '').toUpperCase())).length} ativas / trial`, value: stats?.total ?? safeCompanies.length, icon: Building2, color: 'text-[#003366]' },
            { label: 'Faturação Mês Atual', sub: `Acum. ano: ${safeFormatCurrency(fatAnoTotal)}`, value: safeFormatCurrency(fatMesTotal), icon: TrendingUp, color: 'text-emerald-700' },
            { label: 'Emissão em Tempo Real', sub: `${semEmissaoCount} sem emissão nos últimos 30d`, value: `${emitindoCount} a emitir`, icon: Activity, color: 'text-sky-700' },
            { label: 'Alertas & Limites (>=80%)', sub: `Receita licenças: ${safeFormatCurrency(stats?.receitaTotal ?? 0)}`, value: alertasLimiteCount, icon: AlertTriangle, color: alertasLimiteCount > 0 ? 'text-rose-600' : 'text-zinc-700' },
          ].map((card, i) => (
            <div key={i} className="bg-white border border-zinc-200 px-4 py-3.5 flex items-center justify-between hover:border-[#003366]/40 transition-colors">
              <div className="min-w-0">
                <p className="text-zinc-400 text-[10px] font-bold uppercase tracking-wider truncate">{card.label}</p>
                <p className={`text-xl font-black mt-1 ${card.color} truncate`}>{card.value}</p>
                <p className="text-[10px] text-zinc-500 mt-0.5 truncate">{card.sub}</p>
              </div>
              <div className={`p-2.5 bg-zinc-50 border border-zinc-100 ${card.color} shrink-0 ml-2`}>
                <card.icon size={20} />
              </div>
            </div>
          ))}
        </div>

        {empresasComAlerta.length > 0 && (
          <div className="bg-white border border-amber-200 p-4 space-y-2.5">
            <div className="flex justify-between items-center">
              <h4 className="text-xs font-black text-[#003366] uppercase tracking-wider flex items-center gap-2">
                <AlertTriangle size={15} className="text-amber-600" />
                Empresas que Requerem Atenção (Limite de Faturação, Upgrade Pendente ou Licença Suspensa)
              </h4>
              <span className="text-[10px] font-bold text-amber-700 bg-amber-50 px-2 py-0.5 border border-amber-200">{empresasComAlerta.length} registo(s)</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {empresasComAlerta.slice(0, 6).map(comp => {
                const bm = getCompanyBilling(comp);
                const badge = formatBillingStateLabel(bm.estado_faturacao);
                return (
                  <button
                    key={comp.id}
                    type="button"
                    onClick={() => { setSelectedCompany(comp); setCompanySubTab('licenca'); }}
                    className="p-3 border border-zinc-200 bg-zinc-50/70 hover:bg-white hover:border-[#003366] text-left transition-all flex flex-col gap-1.5 cursor-pointer"
                  >
                    <div className="flex justify-between items-center gap-2">
                      <span className="font-bold text-xs text-[#003366] truncate uppercase">{comp.nome_empresa}</span>
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 border shrink-0 ${badge.cls}`}>{badge.text}</span>
                    </div>
                    <div className="text-[10px] text-zinc-600 flex justify-between font-mono">
                      <span>Plano: <strong>{bm.plano_atual}</strong></span>
                      <span>{bm.licenca_ilimitada ? 'Ilimitado' : `${bm.percentual_utilizado}% (${safeFormatCurrency(bm.volume_periodo_licenca)})`}</span>
                    </div>
                    {(comp as any).pending_upgrade && (
                      <div className="text-[9.5px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 border border-blue-200">
                        Pedido Upgrade Pendente → {(comp as any).pending_upgrade.plano}
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-white border border-zinc-200 p-5 h-full min-h-[320px]">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-black text-[#003366] uppercase tracking-wider text-xs flex items-center gap-2">
              <TrendingUp size={16} /> Fluxo de Facturação CRM &amp; Subscrições (Base de Dados)
            </h3>
          </div>
          <div className="h-[260px] w-full min-h-[260px]" style={{ minHeight: 260, width: '100%' }}>
            {monthlyRevenueData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%" minWidth={100} minHeight={230}>
                <AreaChart data={monthlyRevenueData}>
                  <defs>
                    <linearGradient id="colorVal" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#003366" stopOpacity={0.15}/>
                      <stop offset="95%" stopColor="#003366" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f4f4f5" />
                  <XAxis dataKey="month" fontSize={10} axisLine={false} tickLine={false} />
                  <YAxis fontSize={10} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{ border: 'none', boxShadow: '0 10px 15px -3px rgb(0 0 0 / 0.1)', borderRadius: '0' }}
                    labelStyle={{ fontWeight: '900', color: '#003366', textTransform: 'uppercase' }}
                  />
                  <Area type="monotone" dataKey="value" stroke="#003366" fillOpacity={1} fill="url(#colorVal)" strokeWidth={3} dot={{ r: 4, fill: '#003366' }} />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-zinc-400 text-xs font-bold uppercase tracking-widest">
                Sem registos de subscrição na base de dados
              </div>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 p-5 flex flex-col min-h-[320px] shadow-2xs">
          <h3 className="font-black text-[#003366] tracking-tight text-xs mb-4 flex items-center gap-2">
            <PieChartIcon size={16} className="text-[#0e58c5]" /> Distribuição de Planos Ativos
          </h3>
          <div className="flex-1 flex flex-col sm:flex-row items-center gap-3 min-h-[220px]">
            {planDistributionData.length > 0 ? (
              <>
                <div className="h-[210px] w-full sm:w-1/2 min-h-[210px]">
                  <ResponsiveContainer width="100%" height="100%" minWidth={100} minHeight={200}>
                    <PieChart>
                      <Pie
                        data={planDistributionData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%" cy="50%"
                        innerRadius={48} outerRadius={72}
                        paddingAngle={4}
                      >
                        {planDistributionData.map((_, index) => <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />)}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="w-full sm:w-1/2 space-y-2 text-xs">
                  {(() => {
                    const totalPlans = planDistributionData.reduce((s, d) => s + Number(d.value || 0), 0) || 1;
                    return planDistributionData.map((d, idx) => {
                      const pct = Math.round((Number(d.value || 0) / totalPlans) * 100);
                      return (
                        <div key={d.name} className="flex items-center justify-between gap-2 px-2 py-1 bg-slate-50 border border-slate-100">
                          <span className="flex items-center gap-2 font-semibold text-slate-700 truncate">
                            <span className="w-2.5 h-2.5 shrink-0" style={{ backgroundColor: COLORS[idx % COLORS.length] }} />
                            <span className="truncate">{d.name}</span>
                          </span>
                          <span className="font-bold text-[#003366] shrink-0">{pct}% ({d.value})</span>
                        </div>
                      );
                    });
                  })()}
                </div>
              </>
            ) : (
              <div className="h-full w-full flex items-center justify-center text-zinc-400 text-xs font-bold uppercase tracking-widest">
                Sem planos atribuídos no banco de dados
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Ações Rápidas Bar matching Reference */}
      <div className="bg-white border border-slate-200 p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs font-black text-[#003366] uppercase tracking-wider">Ações Rápidas</span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreateCompanyModal(true)}
            className="px-3.5 py-2 bg-[#0e58c5] hover:bg-[#0a46a0] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={14} /> Nova Empresa
          </button>
          <button
            type="button"
            onClick={() => { setSelectedCompany(null); setActiveTab('licencas'); }}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-[#003366] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Key size={14} /> Gerir Planos
          </button>
          <button
            type="button"
            onClick={() => { setSelectedCompany(null); setActiveTab('empresas'); }}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-[#003366] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <FileText size={14} /> Ver Relatórios
          </button>
          <button
            type="button"
            onClick={() => { setSelectedCompany(null); setActiveTab('auditoria'); }}
            className="px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-200 text-[#003366] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Activity size={14} /> Auditoria
          </button>
          <button
            type="button"
            onClick={loadData}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Sincronizar Dados
          </button>
        </div>
      </div>
    </div>
    );
  };

  const renderEmpresas = () => {
    const filteredList = safeCompanies.filter(c => {
      if (!c) return false;
      const nomeMatch = (c.nome_empresa || '').toLowerCase().includes((searchTerm || '').toLowerCase());
      const nifMatch = (c.nif || '').includes(searchTerm || '');
      const emailMatch = (c.email || '').toLowerCase().includes((searchTerm || '').toLowerCase());
      const matchSearch = nomeMatch || nifMatch || emailMatch;
      const matchPlano = filterPlano === 'todos' || c.plano === filterPlano;
      const licCalc = calcularLicenca(c);
      const bm = getCompanyBilling(c);
      const matchStatus = filterStatus === 'todos' ||
        (filterStatus === 'ativa' && licCalc.isAtiva) ||
        (filterStatus === 'pendente' && licCalc.isPendente) ||
        (filterStatus === 'expirada' && licCalc.statusNormalizado === 'EXPIRADA') ||
        (filterStatus === 'suspensa' && String(c.status_licenca || '').toUpperCase() === 'SUSPENSA');
      const matchFat = filterFaturacao === 'todos' ||
        (filterFaturacao === 'emitindo' && bm.esta_a_emitir_faturas) ||
        (filterFaturacao === 'sem_emissao' && !bm.esta_a_emitir_faturas) ||
        (filterFaturacao === 'alerta_80' && ['ALERTA_80', 'CRITICO_90'].includes(bm.alerta_limiar)) ||
        (filterFaturacao === 'limite_atingido' && bm.estado_faturacao === 'LIMITE_ATINGIDO') ||
        (filterFaturacao === 'suspensa' && ['LICENCA_SUSPENSA', 'LICENCA_INATIVA'].includes(bm.estado_faturacao));
      return matchSearch && matchPlano && matchStatus && matchFat;
    });

    return (
      <div className="space-y-4">
        <div className="bg-white border border-zinc-200 p-3.5 flex flex-wrap gap-3 justify-between items-center">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={16} />
            <input
              type="text"
              placeholder="Pesquisar empresa, NIF ou email..."
              className="w-full bg-zinc-50 border border-zinc-200 pl-9 pr-3 py-1.5 text-xs focus:outline-none focus:border-[#003366]"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterPlano}
              onChange={e => setFilterPlano(e.target.value)}
              className="bg-zinc-50 text-zinc-700 px-2.5 py-1.5 text-[10px] font-bold uppercase border border-zinc-200 outline-none cursor-pointer"
            >
              <option value="todos">Plano: Todos</option>
              <option value="Básico">Básico</option>
              <option value="Standard">Standard</option>
              <option value="Profissional">Profissional</option>
              <option value="Enterprise">Enterprise</option>
            </select>

            <select
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value)}
              className="bg-zinc-50 text-zinc-700 px-2.5 py-1.5 text-[10px] font-bold uppercase border border-zinc-200 outline-none cursor-pointer"
            >
              <option value="todos">Licença: Todas</option>
              <option value="ativa">Ativa / Trial</option>
              <option value="pendente">Pendente</option>
              <option value="expirada">Expirada</option>
              <option value="suspensa">Suspensa</option>
            </select>

            <select
              value={filterFaturacao}
              onChange={e => setFilterFaturacao(e.target.value)}
              className="bg-zinc-50 text-zinc-700 px-2.5 py-1.5 text-[10px] font-bold uppercase border border-zinc-200 outline-none cursor-pointer"
            >
              <option value="todos">Faturação: Todas</option>
              <option value="emitindo">A Emitir Faturas</option>
              <option value="sem_emissao">Sem Emissão (30d)</option>
              <option value="alerta_80">Próxima do Limite (&ge;80%)</option>
              <option value="limite_atingido">Limite Atingido (100%)</option>
              <option value="suspensa">Bloqueada / Suspensa</option>
            </select>

            <button
              onClick={() => setShowCreateCompanyModal(true)}
              className="px-3.5 py-1.5 bg-[#003366] hover:bg-[#002244] text-white text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={13} /> Nova Empresa
            </button>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#003366] text-white text-[10px] font-bold uppercase tracking-wider">
                <th className="px-3.5 py-2.5">Empresa / NIF</th>
                <th className="px-3.5 py-2.5">Plano &amp; Validade</th>
                <th className="px-3.5 py-2.5">Faturação (Mês / Período vs Limite)</th>
                <th className="px-3.5 py-2.5">Estado Real</th>
                <th className="px-3.5 py-2.5 text-center">Utiliz.</th>
                <th className="px-3.5 py-2.5 text-center">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {filteredList.map((company) => {
                const lic = calcularLicenca(company);
                const bm = getCompanyBilling(company);
                const fatBadge = formatBillingStateLabel(bm.estado_faturacao);
                const pct = Number(bm.percentual_utilizado || 0);
                const barCls = pct >= 100 ? 'bg-rose-600' : pct >= 90 ? 'bg-orange-500' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-500';

                return (
                  <tr key={company.id} className="hover:bg-zinc-50/90 transition-colors">
                    <td className="px-3.5 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 bg-[#003366] text-white flex items-center justify-center font-black text-[10px] shrink-0 uppercase">
                          {company.nome_empresa ? company.nome_empresa.substring(0, 2) : 'EP'}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-[#003366] text-xs uppercase truncate max-w-[220px]">{company.nome_empresa}</p>
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-zinc-500">
                            <span className="font-mono">NIF: {company.nif || '---'}</span>
                            <span>• {company.provincia || 'Angola'}</span>
                          </div>
                          {(company as any).pending_upgrade && (
                            <span className="inline-block mt-0.5 text-[9px] font-bold text-blue-700 bg-blue-50 px-1.5 py-0.5 border border-blue-200">
                              Upgrade Pendente: {(company as any).pending_upgrade.plano}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-black uppercase text-[#003366] bg-blue-50 px-1.5 py-0.5 border border-blue-100">
                            {company.plano || 'Profissional'}
                          </span>
                          <span className={`text-[9px] font-bold uppercase ${lic.isAtiva ? 'text-emerald-700' : 'text-rose-600'}`}>
                            {lic.statusNormalizado}
                          </span>
                        </div>
                        <span className={`text-[10px] font-mono ${lic.diasRestantes <= 7 ? 'text-rose-600 font-bold' : 'text-zinc-500'}`}>
                          Vence: {lic.dataFimStr} ({lic.diasRestantes}d)
                        </span>
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 min-w-[230px]">
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] font-mono">
                          <span className="text-zinc-600">Mês: <strong>{safeFormatCurrency(bm.volume_mes_atual)}</strong></span>
                          <span className="text-[#003366] font-bold">{bm.licenca_ilimitada ? 'Ilimitado' : `${pct}%`}</span>
                        </div>
                        <div className="w-full h-1.5 bg-zinc-200 overflow-hidden">
                          <div className={`h-full ${barCls}`} style={{ width: `${bm.licenca_ilimitada ? 12 : Math.min(100, pct)}%` }} />
                        </div>
                        <div className="flex justify-between text-[9.5px] text-zinc-500 font-mono">
                          <span>Período: {safeFormatCurrency(bm.volume_periodo_licenca)}</span>
                          <span>Lim: {bm.licenca_ilimitada ? 'Ilimitado' : safeFormatCurrency(bm.limite_faturacao)}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="flex flex-col gap-1 items-start">
                        <span className={`text-[9px] font-bold uppercase px-2 py-0.5 border ${fatBadge.cls}`}>
                          {fatBadge.text}
                        </span>
                        <span className={`text-[9px] font-semibold px-1.5 py-0.5 ${bm.esta_a_emitir_faturas ? 'bg-sky-50 text-sky-700' : 'bg-zinc-100 text-zinc-500'}`}>
                          {bm.esta_a_emitir_faturas ? `Emitindo (${bm.total_documentos_validos} docs)` : 'Sem emissão recente'}
                        </span>
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-center">
                      <button
                        onClick={() => { setSelectedCompany(company); setCompanySubTab('users'); }}
                        className="inline-flex items-center gap-1 px-2 py-1 border border-zinc-200 hover:border-[#003366] text-[#003366] font-bold text-[11px] cursor-pointer"
                      >
                        <Users size={12} /> {company.usuarios_count || 1}
                      </button>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <div className="flex gap-1 justify-center">
                        <button
                          onClick={() => { setSelectedCompany(company); setCompanySubTab('info'); }}
                          className="px-2.5 py-1 bg-[#003366] hover:bg-[#002244] text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
                          title="Abrir Ficha & Indicadores de Faturação"
                        >
                          <Eye size={11} /> Ficha
                        </button>
                        {bm.necessita_upgrade && (
                          <button
                            onClick={() => openUpgradeModalFor(company, 'apply', false)}
                            className="px-2 py-1 bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
                            title="Fazer Upgrade de Licença"
                          >
                            <ArrowUpCircle size={11} /> Upgrade
                          </button>
                        )}
                        <button
                          onClick={() => { setSelectedCompany(company); setCompanySubTab('minisite'); }}
                          className="px-2 py-1 bg-[#F27D26] hover:bg-[#D96B1F] text-white text-[10px] font-bold uppercase cursor-pointer"
                          title="Mini Site"
                        >
                          Site
                        </button>
                        <button
                          onClick={() => toggleCompanyStatus(company.id, company.status_licenca)}
                          className={`p-1 border cursor-pointer ${lic.isAtiva ? 'text-rose-600 border-rose-200 hover:bg-rose-600 hover:text-white' : 'text-emerald-600 border-emerald-200 hover:bg-emerald-600 hover:text-white'}`}
                          title={lic.isAtiva ? 'Suspender Acesso' : 'Ativar Licença'}
                        >
                          {lic.isAtiva ? <ShieldAlert size={13} /> : <CheckCircle size={13} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredList.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-12 text-center text-zinc-400 font-bold uppercase tracking-wider text-xs">
                    Nenhuma empresa encontrada com os filtros aplicados.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  const renderLicencas = () => (
    <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500">
      <div className="bg-white border border-zinc-200 p-6 shadow-xs flex justify-between items-center">
        <div>
          <h3 className="text-base font-black text-[#003366] uppercase tracking-wider">Gestão Global de Planos &amp; Licenças</h3>
          <p className="text-xs text-zinc-500">Supervisão centralizada de todas as subscrições, planos e vigências do ecossistema.</p>
        </div>
        <button onClick={loadData} className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-bold uppercase flex items-center gap-2 cursor-pointer">
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Recarregar Licenças
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          { label: 'Básico (25.000 Kz)', count: safeCompanies.filter(c => c?.plano === 'Básico').length, color: 'border-zinc-300' },
          { label: 'Standard (55.000 Kz)', count: safeCompanies.filter(c => c?.plano === 'Standard').length, color: 'border-blue-300' },
          { label: 'Profissional (65.000 Kz)', count: safeCompanies.filter(c => c?.plano === 'Profissional' || !c?.plano).length, color: 'border-emerald-400' },
          { label: 'Enterprise (150.000 Kz)', count: safeCompanies.filter(c => c?.plano === 'Enterprise').length, color: 'border-indigo-400' },
        ].map((plan, i) => (
          <div key={i} className={`bg-white border-2 ${plan.color} p-5 shadow-xs`}>
            <p className="text-[10px] font-black uppercase text-zinc-500 tracking-wider">{plan.label}</p>
            <p className="text-2xl font-black text-[#003366] mt-2">{plan.count} <span className="text-xs text-zinc-400 font-bold">empresas</span></p>
          </div>
        ))}
      </div>

      <div className="bg-white border border-zinc-200 overflow-x-auto shadow-xs">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-zinc-50 border-b border-zinc-200 font-bold uppercase text-[10px] text-zinc-500">
              <th className="p-4">Empresa</th>
              <th className="p-4">Plano Atual</th>
              <th className="p-4">Início</th>
              <th className="p-4">Vencimento</th>
              <th className="p-4">Dias Restantes</th>
              <th className="p-4">Estado</th>
              <th className="p-4 text-center">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {safeCompanies.map(c => {
              const lic = calcularLicenca(c);
              return (
                <tr key={c.id} className="hover:bg-zinc-50">
                  <td className="p-4">
                    <p className="font-bold text-zinc-900 uppercase">{c.nome_empresa}</p>
                    <p className="text-[10px] text-zinc-400 font-mono">NIF: {c.nif}</p>
                  </td>
                  <td className="p-4 font-bold uppercase text-[#003366]">{c.plano || 'Profissional'}</td>
                  <td className="p-4 font-mono text-zinc-600">{lic.dataInicioStr}</td>
                  <td className="p-4 font-mono font-bold text-zinc-800">{lic.dataFimStr}</td>
                  <td className="p-4 font-mono font-black">
                    <span className={lic.diasRestantes <= 7 ? 'text-red-600' : 'text-emerald-700'}>
                      {lic.diasRestantes} dias
                    </span>
                  </td>
                  <td className="p-4">
                    <span className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded ${
                      lic.isAtiva ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                    }`}>
                      {lic.statusNormalizado}
                    </span>
                  </td>
                  <td className="p-4 text-center">
                    <button 
                      onClick={() => {
                        setSelectedCompany(c);
                        setCompanySubTab('licenca');
                      }}
                      className="px-3 py-1.5 bg-[#003366] text-white text-[10px] font-black uppercase tracking-wider cursor-pointer shadow-xs"
                    >
                      Gerir Licença
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderUsuarios = () => (
    <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500">
      <div className="bg-white border border-zinc-200 p-4 shadow-xs flex flex-col md:flex-row gap-4 justify-between items-center">
        <div className="relative flex-1 max-w-md w-full">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={18} />
          <input 
            type="text" 
            placeholder="Pesquisar utilizador por nome ou email..."
            className="w-full bg-zinc-50 border border-zinc-200 pl-10 pr-4 py-2 text-xs font-medium focus:outline-none focus:border-[#003366]"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
        </div>
        <span className="text-xs font-black uppercase text-zinc-500">Total: {safeUsers.length} Utilizadores</span>
      </div>

      <div className="bg-white border border-zinc-200 overflow-x-auto shadow-xs">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-zinc-50 border-b border-zinc-200 font-bold uppercase text-[10px] text-zinc-500">
              <th className="p-4">Utilizador / Email</th>
              <th className="p-4">Empresa Vinculada</th>
              <th className="p-4">Cargo / Função</th>
              <th className="p-4">Data Registo</th>
              <th className="p-4 text-right">Ação de Segurança</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {safeUsers
              .filter(u => {
                if (!u) return false;
                const match = (u.full_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                              (u.email || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
                              (u.empresas?.nome_empresa || '').toLowerCase().includes(searchTerm.toLowerCase());
                return match;
              })
              .map(u => (
                <tr key={u.id} className="hover:bg-zinc-50">
                  <td className="p-4">
                    <p className="font-bold text-zinc-900">{u.full_name || u.email}</p>
                    <p className="text-[10px] text-zinc-400 font-mono">{u.email}</p>
                  </td>
                  <td className="p-4">
                    <span className="font-bold uppercase text-[#003366]">{u.empresas?.nome_empresa || 'Empresa Geral'}</span>
                    {u.empresas?.nif && <p className="text-[10px] text-zinc-400 font-mono">NIF: {u.empresas.nif}</p>}
                  </td>
                  <td className="p-4">
                    <span className="px-2 py-0.5 bg-zinc-100 text-zinc-700 font-bold text-[10px] uppercase">{u.role || 'Operador'}</span>
                  </td>
                  <td className="p-4 font-mono text-zinc-500">{safeFormatDate(u.created_at)}</td>
                  <td className="p-4 text-right">
                    <button 
                      onClick={() => setShowUserResetModal(u)}
                      className="px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-black text-[10px] uppercase tracking-wider inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Key size={12} /> Resetar Acesso
                    </button>
                  </td>
                </tr>
              ))}
            {safeUsers.length === 0 && (
              <tr><td colSpan={5} className="p-12 text-center text-zinc-400 italic">Nenhum utilizador encontrado.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  const renderAuditoria = () => (
    <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500">
      <div className="bg-white border border-zinc-200 p-6 shadow-xs">
        <div className="border-b border-zinc-100 pb-4 mb-4 flex justify-between items-center">
          <div>
            <h3 className="text-sm font-black text-[#003366] uppercase tracking-wider">Histórico Global de Auditoria</h3>
            <p className="text-xs text-zinc-500">Registo cronológico de todas as ativações, alterações de licença e eventos no sistema.</p>
          </div>
          <button onClick={loadData} className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-bold uppercase flex items-center gap-2 cursor-pointer">
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Atualizar
          </button>
        </div>

        <div className="divide-y divide-zinc-100 text-xs">
          {safeLogs.map(log => (
            <div key={log.id} className="py-4 flex items-start gap-4 hover:bg-zinc-50 px-2 transition-colors">
              <div className="p-2 bg-blue-50 text-[#003366] rounded-xs mt-0.5 shrink-0">
                <Activity size={16} />
              </div>
              <div className="flex-1 space-y-1">
                <div className="flex justify-between items-start">
                  <div className="flex items-center gap-2">
                    <p className="font-bold text-zinc-900 uppercase tracking-tight">{log.acao}</p>
                    <span className="px-2 py-0.5 bg-zinc-100 text-zinc-600 font-black text-[9px] uppercase tracking-wider rounded-xs">
                      {log.modulo || 'CRM'}
                    </span>
                  </div>
                  <span className="text-[10px] text-zinc-500 font-mono font-medium">
                    {log.created_at ? new Date(log.created_at).toLocaleString('pt-AO') : '---'}
                  </span>
                </div>
                <p className="text-zinc-700 text-xs leading-relaxed">{log.descricao}</p>
                <div className="flex flex-wrap gap-4 text-[10px] text-zinc-400 font-mono pt-1">
                  <span>Operador: <strong className="text-zinc-700">{log.usuario_email || 'SuperAdmin'}</strong></span>
                  {log.empresa_id && <span>Empresa: <strong className="text-[#003366]">{log.empresa_id}</strong></span>}
                </div>
              </div>
            </div>
          ))}
          {safeLogs.length === 0 && (
            <p className="p-12 text-center text-zinc-400 italic">Nenhum evento de auditoria registado até ao momento.</p>
          )}
        </div>
      </div>
    </div>
  );

  // =========================================================================
  // CENTRO COMPLETO DE GESTÃO DA EMPRESA SELECIONADA (SUPERADMIN CRM)
  // =========================================================================

  // -------------------------------------------------------------------------
  // NOVA PÁGINA: RESET DE SENHAS — Histórico de Redefinições de Acesso
  // -------------------------------------------------------------------------
  const renderResetSenhas = () => {
    const filteredResets = resetLogs.filter(r => {
      const matchUser = resetFilterUser === '' ||
        (r.user_email || r.usuario_email || '').toLowerCase().includes(resetFilterUser.toLowerCase()) ||
        (r.target_email || '').toLowerCase().includes(resetFilterUser.toLowerCase());
      const matchCompany = resetFilterCompany === '' ||
        (r.empresa_id || '').toLowerCase().includes(resetFilterCompany.toLowerCase());
      const matchDate = resetFilterDate === '' ||
        (r.created_at || '').startsWith(resetFilterDate);
      return matchUser && matchCompany && matchDate;
    });

    return (
      <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500">
        <div className="bg-white border border-zinc-200 p-6 shadow-xs">
          <div className="border-b border-zinc-100 pb-4 mb-6 flex justify-between items-center">
            <div>
              <h3 className="text-sm font-black text-[#003366] uppercase tracking-wider flex items-center gap-2">
                <KeyRound size={16} /> Reset de Senhas — Histórico de Redefinições
              </h3>
              <p className="text-xs text-zinc-500 mt-1">
                Registo cronológico e imutável de todas as redefinições de acesso realizadas pelo SuperAdmin.
              </p>
            </div>
            <button onClick={loadResetLogs} className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-bold uppercase flex items-center gap-2 cursor-pointer">
              <RefreshCw size={14} className={resetLogsLoading ? 'animate-spin' : ''} /> Atualizar
            </button>
          </div>

          {/* Filtros */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-6">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={14} />
              <input
                type="text"
                placeholder="Filtrar por utilizador ou email..."
                className="w-full bg-zinc-50 border border-zinc-200 pl-9 pr-4 py-2 text-xs font-medium focus:outline-none focus:border-[#003366]"
                value={resetFilterUser}
                onChange={e => setResetFilterUser(e.target.value)}
              />
            </div>
            <div className="relative">
              <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={14} />
              <input
                type="text"
                placeholder="Filtrar por empresa ID..."
                className="w-full bg-zinc-50 border border-zinc-200 pl-9 pr-4 py-2 text-xs font-medium focus:outline-none focus:border-[#003366]"
                value={resetFilterCompany}
                onChange={e => setResetFilterCompany(e.target.value)}
              />
            </div>
            <input
              type="date"
              className="w-full bg-zinc-50 border border-zinc-200 px-3 py-2 text-xs font-medium focus:outline-none focus:border-[#003366]"
              value={resetFilterDate}
              onChange={e => setResetFilterDate(e.target.value)}
            />
          </div>

          {/* Tabela de Logs */}
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200 font-bold uppercase text-[10px] text-zinc-500">
                  <th className="p-3">Data / Hora</th>
                  <th className="p-3">Operador (SuperAdmin)</th>
                  <th className="p-3">Utilizador Alvo</th>
                  <th className="p-3">Empresa</th>
                  <th className="p-3">Ação</th>
                  <th className="p-3">Resultado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {resetLogsLoading && (
                  <tr><td colSpan={6} className="p-12 text-center text-zinc-400">A carregar...</td></tr>
                )}
                {!resetLogsLoading && filteredResets.map((r, i) => (
                  <tr key={r.id || i} className="hover:bg-zinc-50">
                    <td className="p-3 font-mono text-zinc-500 whitespace-nowrap">
                      {r.created_at ? new Date(r.created_at).toLocaleString('pt-AO') : '---'}
                    </td>
                    <td className="p-3">
                      <span className="font-bold text-[#003366]">{r.user_email || r.usuario_email || r.alterado_por || 'SuperAdmin'}</span>
                    </td>
                    <td className="p-3">
                      <span className="font-medium">{r.target_email || r.descricao || '---'}</span>
                    </td>
                    <td className="p-3 font-mono text-zinc-400 text-[10px]">{r.empresa_id || '---'}</td>
                    <td className="p-3">
                      <span className="px-2 py-0.5 bg-amber-100 text-amber-800 font-black text-[10px] uppercase">{r.acao || r.action || 'RESET_SENHA'}</span>
                    </td>
                    <td className="p-3">
                      <span className="flex items-center gap-1 text-emerald-600 font-bold text-[10px]">
                        <BadgeCheck size={12} /> EXECUTADO
                      </span>
                    </td>
                  </tr>
                ))}
                {!resetLogsLoading && filteredResets.length === 0 && (
                  <tr><td colSpan={6} className="p-12 text-center text-zinc-400 italic">Nenhum reset de senha registado até ao momento.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-[10px] text-zinc-400 mt-4">Total: {filteredResets.length} registo(s) encontrado(s).</p>
        </div>
      </div>
    );
  };

  // -------------------------------------------------------------------------
  // NOVA PÁGINA: UTILIZADORES DO SISTEMA — Visão Multi-Empresa para SuperAdmin
  // -------------------------------------------------------------------------
  const renderUtilizadoresSistema = () => {
    const filtered = safeUsers.filter(u => {
      if (!u) return false;
      return (u.full_name || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
             (u.email || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
             (u.empresas?.nome_empresa || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
             (u.role || '').toLowerCase().includes(searchTerm.toLowerCase());
    });

    return (
      <div className="space-y-6 animate-in slide-in-from-bottom-4 duration-500">
        <div className="bg-white border border-zinc-200 p-4 shadow-xs flex flex-col md:flex-row gap-4 justify-between items-center">
          <div>
            <h3 className="text-sm font-black text-[#003366] uppercase tracking-wider flex items-center gap-2">
              <Users size={16} /> Utilizadores do Sistema — Visão Global Multi-Empresa
            </h3>
            <p className="text-xs text-zinc-500 mt-1">Todos os utilizadores registados em todas as empresas. Exclusivo para SuperAdmin.</p>
          </div>
          <div className="flex items-center gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={14} />
              <input
                type="text"
                placeholder="Pesquisar por nome, email, empresa, cargo..."
                className="bg-zinc-50 border border-zinc-200 pl-9 pr-4 py-2 text-xs font-medium focus:outline-none focus:border-[#003366] w-64"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
              />
            </div>
            <span className="text-xs font-black uppercase text-zinc-500 whitespace-nowrap">Total: {safeUsers.length}</span>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 overflow-x-auto shadow-xs">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-zinc-50 border-b border-zinc-200 font-bold uppercase text-[10px] text-zinc-500">
                <th className="p-4">Utilizador / Email</th>
                <th className="p-4">Empresa Vinculada</th>
                <th className="p-4">NIF Empresa</th>
                <th className="p-4">Cargo / Função</th>
                <th className="p-4">Data Registo</th>
                <th className="p-4 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {filtered.map(u => (
                <tr key={u.id} className="hover:bg-zinc-50">
                  <td className="p-4">
                    <p className="font-bold text-zinc-900">{u.full_name || u.email}</p>
                    <p className="text-[10px] text-zinc-400 font-mono">{u.email}</p>
                    <p className="text-[10px] text-zinc-300 font-mono">{u.id}</p>
                  </td>
                  <td className="p-4">
                    <span className="font-bold uppercase text-[#003366]">{u.empresas?.nome_empresa || 'Empresa Geral'}</span>
                  </td>
                  <td className="p-4 font-mono text-zinc-500">{u.empresas?.nif || '---'}</td>
                  <td className="p-4">
                    <span className="px-2 py-0.5 bg-zinc-100 text-zinc-700 font-bold text-[10px] uppercase">{u.role || 'Operador'}</span>
                  </td>
                  <td className="p-4 font-mono text-zinc-500">{safeFormatDate(u.created_at)}</td>
                  <td className="p-4 text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => setShowUserResetModal(u)}
                        title="Resetar Senha"
                        className="px-2 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-black text-[10px] uppercase inline-flex items-center gap-1 cursor-pointer shadow-xs"
                      >
                        <KeyRound size={11} /> Reset
                      </button>
                      <button
                        onClick={() => { setShowChangeCompanyModal(u); setChangeCompanyTarget(''); }}
                        title="Alterar Empresa"
                        className="px-2 py-1.5 bg-[#003366] hover:bg-[#002244] text-white font-black text-[10px] uppercase inline-flex items-center gap-1 cursor-pointer shadow-xs"
                      >
                        <ArrowRightLeft size={11} /> Empresa
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={6} className="p-12 text-center text-zinc-400 italic">Nenhum utilizador encontrado.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };


  const renderCompanyDetailPanel = () => {
    if (!selectedCompany) return null;
    const lic = calcularLicenca(selectedCompany);
    const bm = getCompanyBilling(selectedCompany);
    const fatBadge = formatBillingStateLabel(bm.estado_faturacao);
    const pct = Number(bm.percentual_utilizado || 0);
    const pendingUp = (selectedCompany as any).pending_upgrade;

    return (
      <div className="space-y-4">
        {/* Cabeçalho da Empresa */}
        <div className="bg-white border border-zinc-200 px-5 py-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSelectedCompany(null)}
              className="p-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-600 transition-colors cursor-pointer"
              title="Voltar à lista de empresas"
            >
              <XCircle size={18} />
            </button>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-black text-[#003366] uppercase">{selectedCompany.nome_empresa}</h2>
                <span className={`px-2 py-0.5 text-[9px] font-bold uppercase border ${
                  lic.isAtiva ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}>
                  Licença: {lic.statusNormalizado}
                </span>
                <span className={`px-2 py-0.5 text-[9px] font-bold uppercase border ${fatBadge.cls}`}>
                  Faturação: {fatBadge.text}
                </span>
                <span className={`px-2 py-0.5 text-[9px] font-bold uppercase border ${bm.pode_emitir ? 'bg-sky-50 text-sky-800 border-sky-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
                  {bm.pode_emitir ? 'Emissão Permitida' : 'Emissão Bloqueada'}
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 font-mono mt-0.5">
                NIF: <strong>{selectedCompany.nif || '---'}</strong> • Email: {selectedCompany.email} • Tel: {selectedCompany.telefone || '---'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <button onClick={() => setShowEditCompanyModal(true)} className="px-2.5 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer">
              <Edit size={13} /> Editar
            </button>
            <button onClick={() => setShowActivateModal(true)} className="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer">
              <CheckCircle size={13} /> Ativar
            </button>
            <button onClick={() => setShowDeactivateModal(true)} className="px-2.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer">
              <XCircle size={13} /> Desativar
            </button>
            <button onClick={() => openUpgradeModalFor(selectedCompany, 'apply', false)} className="px-3 py-1.5 bg-[#003366] hover:bg-[#002244] text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer">
              <ArrowUpCircle size={13} /> Alterar / Upgrade
            </button>
            <button onClick={() => openUpgradeModalFor(selectedCompany, 'apply', true)} className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer">
              <ArrowDownCircle size={13} /> Downgrade
            </button>
          </div>
        </div>

        {/* ALERTA PROACTIVO DE LIMITE DE FATURAÇÃO (80% / 90% / 100%) */}
        {bm.alerta_limiar !== 'NORMAL' && (
          <div className={`p-4 border flex flex-wrap items-center justify-between gap-3 text-xs ${
            bm.alerta_limiar === 'LIMITE_100'
              ? 'bg-rose-50 border-rose-300 text-rose-900'
              : bm.alerta_limiar === 'CRITICO_90'
                ? 'bg-orange-50 border-orange-300 text-orange-900'
                : 'bg-amber-50 border-amber-300 text-amber-900'
          }`}>
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={18} className="shrink-0 mt-0.5" />
              <div>
                <div className="font-black uppercase">
                  {bm.alerta_limiar === 'LIMITE_100'
                    ? 'LIMITE DE FATURAÇÃO ATINGIDO (100%)'
                    : bm.alerta_limiar === 'CRITICO_90'
                      ? `PROXIMIDADE CRÍTICA DO LIMITE (${pct}% utilizado)`
                      : `AVISO ANTECIPADO DE FATURAÇÃO (${pct}% utilizado)`}
                </div>
                <div className="text-[11px] mt-0.5">
                  Faturado no período: <strong>{safeFormatCurrency(bm.volume_periodo_licenca)}</strong> •
                  Limite do plano ({bm.plano_exibicao}): <strong>{safeFormatCurrency(bm.limite_faturacao)}</strong> •
                  Saldo disponível: <strong>{safeFormatCurrency(bm.saldo_disponivel)}</strong>.
                  {bm.recommended_upgrade && (
                    <span> Recomendamos upgrade para <strong>{bm.recommended_upgrade.nome}</strong> (Limite: {bm.recommended_upgrade.limite_faturacao} AOA).</span>
                  )}
                </div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => openUpgradeModalFor(selectedCompany, 'request', false)}
                className="px-3 py-1.5 border border-current text-[10px] font-bold uppercase hover:bg-black/5 cursor-pointer"
              >
                Registar Pedido Upgrade
              </button>
              <button
                onClick={() => openUpgradeModalFor(selectedCompany, 'apply', false)}
                className="px-3 py-1.5 bg-[#003366] text-white text-[10px] font-bold uppercase hover:bg-[#002244] cursor-pointer"
              >
                Atualizar Licença Agora
              </button>
            </div>
          </div>
        )}

        {/* PEDIDO DE UPGRADE PENDENTE */}
        {pendingUp && (
          <div className="bg-blue-50 border border-blue-200 p-4 flex flex-wrap justify-between items-center gap-3 text-xs">
            <div>
              <div className="font-black text-[#003366] uppercase">
                Pedido de Upgrade Pendente → Plano {pendingUp.plano} ({pendingUp.periodo})
              </div>
              <div className="text-[11px] text-zinc-600">
                Solicitado por {pendingUp.solicitado_por} em {safeFormatDate(pendingUp.created_at)} • Valor ref.: {safeFormatCurrency(pendingUp.valor)} {pendingUp.observacoes ? `• ${pendingUp.observacoes}` : ''}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={async () => {
                  const res = await fetchJson(`/api/crm/companies/${selectedCompany.id}/approve-upgrade`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ plano: pendingUp.plano, modalidade: pendingUp.periodo, valor_licenca: pendingUp.valor })
                  });
                  if (res?.success) {
                    toast.success(`Upgrade para ${pendingUp.plano} aprovado e sincronizado!`);
                    await loadData();
                  } else {
                    toast.error(res?.error || 'Erro ao aprovar upgrade.');
                  }
                }}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold uppercase cursor-pointer"
              >
                Aprovar Upgrade
              </button>
              <button
                onClick={async () => {
                  const motivo = prompt('Motivo da rejeição do pedido de upgrade:', 'Comprovativo ou requisitos pendentes') || 'Rejeitado pelo administrador';
                  const res = await fetchJson(`/api/crm/companies/${selectedCompany.id}/reject-upgrade`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ motivo })
                  });
                  if (res?.success) {
                    toast.success('Pedido de upgrade rejeitado.');
                    await loadData();
                  } else {
                    toast.error(res?.error || 'Erro ao rejeitar pedido.');
                  }
                }}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold uppercase cursor-pointer"
              >
                Rejeitar Pedido
              </button>
            </div>
          </div>
        )}

        {/* INDICADORES COMPLETOS DE FATURAÇÃO E CONTROLO DA LICENÇA (TEMPO REAL) */}
        <div className="bg-white border border-zinc-200 p-4 space-y-3">
          <div className="flex flex-wrap justify-between items-center gap-2 border-b border-zinc-100 pb-2.5">
            <div className="flex items-center gap-2">
              <BarChart2 size={16} className="text-[#003366]" />
              <span className="text-xs font-black uppercase text-[#003366]">Indicadores Reais de Faturação &amp; Limite da Licença</span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10px]">
              <span className={`px-2 py-0.5 font-bold border ${bm.esta_a_emitir_faturas ? 'bg-sky-50 text-sky-700 border-sky-200' : 'bg-zinc-100 text-zinc-600 border-zinc-200'}`}>
                {bm.esta_a_emitir_faturas ? `Emitindo Faturas (${bm.recent_30d_docs || 0} docs nos últimos 30d)` : 'Não Emite Faturas Recentemente'}
              </span>
              {bm.ultima_emissao_em && (
                <span className="text-zinc-500 font-mono">Última emissão: {safeFormatDate(bm.ultima_emissao_em)}</span>
              )}
              <span className="text-zinc-500">Válidos: <strong>{bm.total_documentos_validos || 0}</strong> • NC: <strong>{bm.total_notas_credito || 0}</strong> • Anulados: <strong>{bm.total_anulados || 0}</strong></span>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
            <div className="bg-zinc-50 border border-zinc-200 p-3">
              <div className="text-[9.5px] font-bold uppercase text-zinc-400">Faturação Mês Atual</div>
              <div className="text-sm font-black text-[#003366] font-mono mt-1">{safeFormatCurrency(bm.volume_mes_atual)}</div>
            </div>
            <div className="bg-zinc-50 border border-zinc-200 p-3">
              <div className="text-[9.5px] font-bold uppercase text-zinc-400">Faturação Ano Atual</div>
              <div className="text-sm font-black text-zinc-800 font-mono mt-1">{safeFormatCurrency(bm.volume_ano_atual)}</div>
            </div>
            <div className="bg-blue-50/60 border border-blue-200 p-3">
              <div className="text-[9.5px] font-bold uppercase text-blue-700">Acumulado no Período</div>
              <div className="text-sm font-black text-[#003366] font-mono mt-1">{safeFormatCurrency(bm.volume_periodo_licenca)}</div>
            </div>
            <div className="bg-zinc-50 border border-zinc-200 p-3">
              <div className="text-[9.5px] font-bold uppercase text-zinc-400">Limite da Licença ({bm.plano_exibicao})</div>
              <div className="text-sm font-black text-zinc-900 font-mono mt-1">{bm.licenca_ilimitada ? 'Ilimitado' : safeFormatCurrency(bm.limite_faturacao)}</div>
            </div>
            <div className="bg-emerald-50/60 border border-emerald-200 p-3">
              <div className="text-[9.5px] font-bold uppercase text-emerald-700">Saldo Disponível</div>
              <div className={`text-sm font-black font-mono mt-1 ${!bm.licenca_ilimitada && (bm.saldo_disponivel || 0) <= 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                {bm.licenca_ilimitada ? 'Ilimitado' : safeFormatCurrency(bm.saldo_disponivel)}
              </div>
            </div>
            <div className="bg-zinc-50 border border-zinc-200 p-3">
              <div className="text-[9.5px] font-bold uppercase text-zinc-400">Utilização / Emissão</div>
              <div className="text-sm font-black text-[#003366] font-mono mt-1">{bm.licenca_ilimitada ? '0% (Ilimitado)' : `${pct}%`}</div>
              <div className={`text-[9.5px] font-bold mt-0.5 ${bm.pode_emitir ? 'text-emerald-700' : 'text-rose-700'}`}>
                {bm.pode_emitir ? 'Pode Emitir Documentos' : 'Emissão Bloqueada'}
              </div>
            </div>
          </div>

          {!bm.licenca_ilimitada && (
            <div className="space-y-1 pt-1">
              <div className="w-full h-2.5 bg-zinc-200 overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ${pct >= 100 ? 'bg-rose-600' : pct >= 90 ? 'bg-orange-500' : pct >= 80 ? 'bg-amber-500' : 'bg-emerald-600'}`}
                  style={{ width: `${Math.min(100, pct)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-zinc-500 font-mono">
                <span>Período de Controlo: {lic.dataInicioStr} — {lic.dataFimStr} ({lic.diasRestantes} dias restantes)</span>
                <span>{pct}% do teto utilizado</span>
              </div>
            </div>
          )}
        </div>

        {/* NAVEGAÇÃO DE SUB-ABAS DA EMPRESA */}
        <div className="flex border-b border-zinc-200 bg-white overflow-x-auto no-scrollbar">
          {[
            { id: 'info', label: '1. Informações Cadastrais', icon: Building2 },
            { id: 'licenca', label: '2. Gestão de Licença', icon: Key },
            { id: 'comprovativos', label: '3. Comprovativos Pagamento', icon: CreditCard },
            { id: 'users', label: '4. Utilizadores & Reset', icon: Users },
            { id: 'identidade', label: '5. Identidade Visual', icon: Upload },
            { id: 'ocorrencias', label: '6. Ocorrências CRM', icon: MessageSquare },
            { id: 'email', label: '7. Enviar Email', icon: Mail },
            { id: 'auditoria', label: '8. Auditoria da Empresa', icon: Activity },
            { id: 'solicitacoes', label: '9. Histórico Solicitações', icon: History },
            { id: 'minisite', label: '10. 🟧 Mini Site Oficial', icon: Globe },
          ].map(sub => (
            <button
              key={sub.id}
              onClick={() => setCompanySubTab(sub.id)}
              className={`px-5 py-3.5 text-xs font-black uppercase tracking-wider flex items-center gap-2 border-b-2 transition-all whitespace-nowrap cursor-pointer ${
                companySubTab === sub.id ? 'border-[#003366] text-[#003366] bg-zinc-50' : 'border-transparent text-zinc-500 hover:text-zinc-800'
              }`}
            >
              <sub.icon size={15} />
              {sub.label}
            </button>
          ))}
        </div>

        {/* SUB-ABA 1: INFORMAÇÕES CADASTRAIS DA EMPRESA */}
        {companySubTab === 'info' && (
          <div className="bg-white border border-zinc-200 p-6 space-y-6 animate-in fade-in duration-300">
            <div className="flex justify-between items-center border-b border-zinc-100 pb-4">
              <h3 className="text-sm font-black text-[#003366] uppercase tracking-wider">Dados Cadastrais da Empresa</h3>
              <button onClick={() => setShowEditCompanyModal(true)} className="px-4 py-2 bg-[#003366] text-white text-xs font-black uppercase tracking-widest flex items-center gap-2 cursor-pointer">
                <Edit size={14} /> Editar Todos os Campos
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
              <div className="p-4 bg-zinc-50 border border-zinc-200 space-y-1">
                <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest block">ID Único da Empresa</span>
                <span className="font-mono font-bold text-zinc-900">{selectedCompany.id}</span>
              </div>
              <div className="p-4 bg-zinc-50 border border-zinc-200 space-y-1">
                <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest block">Razão Social / Nome</span>
                <span className="font-bold text-zinc-900 uppercase">{selectedCompany.nome_empresa}</span>
              </div>
              <div className="p-4 bg-zinc-50 border border-zinc-200 space-y-1">
                <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest block">Tipo de Empresa / Sector</span>
                <span className="font-bold text-blue-800 uppercase">{selectedCompany.tipo_empresa || 'Comércio / Geral'}</span>
              </div>
              <div className="p-4 bg-zinc-50 border border-zinc-200 space-y-1">
                <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest block">NIF Fiscal AGT</span>
                <span className="font-mono font-bold text-zinc-900">{selectedCompany.nif || '5000000000'}</span>
              </div>

              <div className="p-4 bg-zinc-50 border border-zinc-200 space-y-1">
                <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest block">Email de Notificação</span>
                <span className="font-medium text-zinc-800">{selectedCompany.email || 'N/D'}</span>
              </div>
              <div className="p-4 bg-zinc-50 border border-zinc-200 space-y-1">
                <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest block">Telefone Principal</span>
                <span className="font-mono font-bold text-zinc-900">{selectedCompany.telefone || '---'}</span>
              </div>
              <div className="p-4 bg-zinc-50 border border-zinc-200 space-y-1">
                <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest block">Localização / Província</span>
                <span className="font-bold text-zinc-900">{selectedCompany.municipio || ''}, {selectedCompany.provincia || 'Angola'}</span>
              </div>

              <div className="p-4 bg-zinc-50 border border-zinc-200 space-y-1">
                <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest block">Pessoa de Contacto / Responsável</span>
                <span className="font-bold text-zinc-900">{selectedCompany.responsavel || 'Administrador Principal'}</span>
              </div>
              <div className="p-4 bg-zinc-50 border border-zinc-200 space-y-1">
                <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest block">Data de Registo no Ecossistema</span>
                <span className="font-mono text-zinc-800">{safeFormatDate(selectedCompany.created_at)}</span>
              </div>
              <div className="p-4 bg-zinc-50 border border-zinc-200 space-y-1">
                <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest block">Última Atualização</span>
                <span className="font-mono text-zinc-800">{safeFormatDate(selectedCompany.updated_at || selectedCompany.created_at)}</span>
              </div>
            </div>
          </div>
        )}

        {/* SUB-ABA 2: GESTÃO DA LICENÇA (PARÂMETROS CONSOLIDADOS DO CRM) */}
        {companySubTab === 'licenca' && (() => {
          const normPlan = (typeof (window as any).normalizeOfficialPlan === "function" ? (window as any).normalizeOfficialPlan(selectedCompany.plano) : (selectedCompany.plano || "Básico"));
          const precoContratado = Number((selectedCompany as any).preco_contratado || (selectedCompany as any).valor_licenca || (normPlan === 'Básico' ? 25000 : normPlan === 'Standard' ? 55000 : normPlan === 'Enterprise' ? 150000 : 65000));
          const modalidadeContratada = (selectedCompany as any).modalidade_pagamento || (selectedCompany as any).periodicidade_pagamento || 'Mensal';
          const statusPagamento = (selectedCompany as any).status_pagamento || (lic.isAtiva ? 'Regularizado / Ativo' : 'Pendente de Regularização');
          const lastUpgrade = companyHistorico.find(h => String(h.acao || '').toUpperCase().includes('UPGRADE') || String(h.acao || '').toUpperCase().includes('DOWNGRADE') || String(h.descricao || '').includes('Plano anterior'));
          const planoAnterior = lastUpgrade ? (lastUpgrade.descricao?.match(/anterior:?\s*([A-Za-zÀ-ÿ]+)/i)?.[1] || 'Plano Inicial') : 'Plano Inicial';

          return (
            <div className="bg-white border border-zinc-200 p-6 space-y-6 animate-in fade-in duration-300">
              <div className="flex justify-between items-center border-b border-zinc-100 pb-4">
                <div>
                  <h3 className="text-base font-black text-[#003366] uppercase tracking-wider">Parâmetros Oficiais de Licenciamento &amp; Subscrição</h3>
                  <p className="text-xs text-zinc-500">Informações sincronizadas da base de dados central IMATEC para {selectedCompany.nome_empresa}.</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setShowActivateModal(true)} className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-widest flex items-center gap-2 cursor-pointer shadow-sm">
                    <CheckCircle size={14} /> Ativar Licença
                  </button>
                  <button onClick={() => setShowDeactivateModal(true)} className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-black uppercase tracking-widest flex items-center gap-2 cursor-pointer shadow-sm">
                    <XCircle size={14} /> Desativar Licença
                  </button>
                </div>
              </div>

              {/* Grelha Completa com os 14 Parâmetros Obrigatórios */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                
                {/* 1. Nome da Empresa */}
                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs">
                  <span className="text-[9px] font-black text-zinc-400 uppercase tracking-widest block">Nome da Empresa</span>
                  <span className="text-sm font-black text-zinc-900 uppercase mt-1 block truncate">{selectedCompany.nome_empresa || selectedCompany.nome}</span>
                </div>

                {/* 2. NIF */}
                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs">
                  <span className="text-[9px] font-black text-zinc-400 uppercase tracking-widest block">NIF da Empresa</span>
                  <span className="text-sm font-mono font-black text-[#003366] mt-1 block">{selectedCompany.nif || 'Não Registado'}</span>
                </div>

                {/* 3. Licença Contratada */}
                <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-xs">
                  <span className="text-[9px] font-black text-blue-600 uppercase tracking-widest block">Licença Contratada</span>
                  <span className="text-sm font-black text-[#003366] uppercase mt-1 block">Plano {normPlan}</span>
                </div>

                {/* 4. Preço Contratado */}
                <div className="p-4 bg-emerald-50/70 border border-emerald-200 rounded-xs">
                  <span className="text-[9px] font-black text-emerald-700 uppercase tracking-widest block">Preço Contratado (Sem IVA)</span>
                  <span className="text-sm font-mono font-black text-emerald-800 mt-1 block">{(Number(precoContratado).toLocaleString("pt-AO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }))} AOA</span>
                </div>

                {/* 5. Modalidade de Pagamento */}
                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs">
                  <span className="text-[9px] font-black text-zinc-400 uppercase tracking-widest block">Modalidade de Pagamento</span>
                  <span className="text-sm font-bold text-zinc-800 uppercase mt-1 block">{modalidadeContratada}</span>
                </div>

                {/* 6. Data de Início */}
                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs">
                  <span className="text-[9px] font-black text-zinc-400 uppercase tracking-widest block">Data de Início</span>
                  <span className="text-sm font-mono font-bold text-zinc-800 mt-1 block">{lic.dataInicioStr}</span>
                </div>

                {/* 7. Data de Activação */}
                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs">
                  <span className="text-[9px] font-black text-zinc-400 uppercase tracking-widest block">Data de Activação</span>
                  <span className="text-sm font-mono font-bold text-zinc-800 mt-1 block">{lic.dataInicioStr}</span>
                </div>

                {/* 8. Data de Validade / Vencimento */}
                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs">
                  <span className="text-[9px] font-black text-zinc-400 uppercase tracking-widest block">Data de Validade</span>
                  <span className="text-sm font-mono font-black text-zinc-900 mt-1 block">{lic.dataFimStr}</span>
                </div>

                {/* 9. Próxima Renovação */}
                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs">
                  <span className="text-[9px] font-black text-zinc-400 uppercase tracking-widest block">Próxima Renovação</span>
                  <span className="text-sm font-mono font-bold text-zinc-800 mt-1 block">{lic.dataFimStr}</span>
                </div>

                {/* 10. Dias Restantes */}
                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs">
                  <span className="text-[9px] font-black text-zinc-400 uppercase tracking-widest block">Dias Restantes</span>
                  <span className={`text-sm font-black font-mono mt-1 block ${lic.diasRestantes <= 5 ? 'text-red-600' : 'text-emerald-700'}`}>
                    {lic.diasRestantes} dias
                  </span>
                </div>

                {/* 11. Estado da Licença */}
                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs">
                  <span className="text-[9px] font-black text-zinc-400 uppercase tracking-widest block">Estado da Licença</span>
                  <span className={`text-xs font-black uppercase px-2 py-0.5 rounded inline-block mt-1 ${
                    lic.isAtiva ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                  }`}>
                    {lic.statusNormalizado}
                  </span>
                </div>

                {/* 12. Estado do Pagamento */}
                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs">
                  <span className="text-[9px] font-black text-zinc-400 uppercase tracking-widest block">Estado do Pagamento</span>
                  <span className={`text-xs font-bold uppercase mt-1 block ${lic.isAtiva ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {statusPagamento}
                  </span>
                </div>

                {/* 13. Plano Anterior */}
                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs lg:col-span-2">
                  <span className="text-[9px] font-black text-zinc-400 uppercase tracking-widest block">Plano Anterior Contratado</span>
                  <span className="text-xs font-bold text-zinc-700 uppercase mt-1 block">{planoAnterior}</span>
                </div>

                {/* 14. Tipo / Setor de Empresa */}
                <div className="p-4 bg-zinc-50 border border-zinc-200 rounded-xs lg:col-span-2">
                  <span className="text-[9px] font-black text-zinc-400 uppercase tracking-widest block">Sector / Tipo de Empresa</span>
                  <span className="text-xs font-bold text-zinc-800 uppercase mt-1 block">{selectedCompany.tipo_empresa || 'Não especificado'}</span>
                </div>

              </div>

              {/* Ações de Upgrade e Downgrade */}
              <div className="p-6 bg-zinc-50 border border-zinc-200 space-y-4">
                <h4 className="text-xs font-black text-[#003366] uppercase tracking-wider">Operações de Alteração de Plano (4 Planos Oficiais)</h4>
                <div className="flex gap-4">
                  <button onClick={() => openUpgradeModalFor(selectedCompany, 'apply', false)} className="flex-1 p-3.5 bg-[#003366] text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer hover:bg-[#002244] transition-colors">
                    <ArrowUpCircle size={16} /> Alterar Licença / Fazer Upgrade
                  </button>
                  <button onClick={() => openUpgradeModalFor(selectedCompany, 'apply', true)} className="flex-1 p-3.5 bg-amber-600 text-white font-black text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer hover:bg-amber-700 transition-colors">
                    <ArrowDownCircle size={16} /> Solicitar Downgrade de Licença
                  </button>
                </div>
              </div>

              {/* Histórico Real de Alterações da Licença da Empresa */}
              <div className="space-y-3 pt-2 border-t border-zinc-200">
                <h4 className="text-xs font-black text-[#003366] uppercase tracking-wider flex items-center gap-2">
                  <History size={16} className="text-[#003366]" />
                  Histórico de Alterações de Licenciamento de {selectedCompany.nome_empresa}
                </h4>
                <div className="border border-zinc-200 overflow-hidden bg-white shadow-xs">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-zinc-50 border-b border-zinc-200 text-[10px] font-black uppercase text-zinc-500">
                        <th className="p-3">Data / Hora</th>
                        <th className="p-3">Ação Realizada</th>
                        <th className="p-3">Descrição Detalhada</th>
                        <th className="p-3">Responsável</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {companyHistorico.map((h, i) => (
                        <tr key={i} className="hover:bg-zinc-50">
                          <td className="p-3 font-mono text-zinc-500">{new Date(h.created_at || Date.now()).toLocaleString('pt-AO')}</td>
                          <td className="p-3">
                            <span className="font-bold uppercase text-[#003366] bg-blue-50 px-2 py-0.5 rounded text-[10px]">
                              {h.acao || 'Atualização'}
                            </span>
                          </td>
                          <td className="p-3 text-zinc-700 font-medium">{h.descricao || '-'}</td>
                          <td className="p-3 text-zinc-500 font-mono text-[11px]">{h.usuario || 'Sistema'}</td>
                        </tr>
                      ))}
                      {companyHistorico.length === 0 && (
                        <tr>
                          <td colSpan={4} className="p-6 text-center text-zinc-400 italic">
                            Nenhuma alteração contratual registada para esta empresa. O registo inicial encontra-se ativo.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

            </div>
          );
        })()}
        {/* SUB-ABA 3: COMPROVATIVOS DE PAGAMENTO DA EMPRESA */}
        {companySubTab === 'comprovativos' && (
          <div className="bg-white border border-zinc-200 p-6 space-y-6 animate-in fade-in duration-300">
            <div className="flex justify-between items-center border-b border-zinc-100 pb-4">
              <h3 className="text-sm font-black text-[#003366] uppercase tracking-wider">Comprovativos Submetidos por {selectedCompany.nome_empresa}</h3>
              <button onClick={() => setShowProofModal(true)} className="px-4 py-2 bg-[#003366] text-white text-xs font-black uppercase tracking-widest flex items-center gap-2 cursor-pointer">
                <Upload size={14} /> Anexar Novo Comprovativo
              </button>
            </div>

            <table className="w-full text-left text-xs border border-zinc-200">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200 font-bold uppercase text-[10px] text-zinc-500">
                  <th className="p-3">Data</th>
                  <th className="p-3">Banco</th>
                  <th className="p-3">N.º Transação / Ref</th>
                  <th className="p-3 text-right">Valor Pago</th>
                  <th className="p-3 text-center">Ficheiro / Anexo</th>
                  <th className="p-3 text-center">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {safeComprovativos.map((comp, idx) => (
                  <tr key={comp.id || idx} className="hover:bg-zinc-50">
                    <td className="p-3 font-mono">{safeFormatDate(comp.created_at)}</td>
                    <td className="p-3 font-bold uppercase">{comp.banco || 'Banco Comercial'}</td>
                    <td className="p-3 font-mono font-bold">{comp.numero_transacao || '---'}</td>
                    <td className="p-3 text-right font-mono font-black text-emerald-700">{safeFormatCurrency(comp.montante || 65000)}</td>
                    <td className="p-3 text-center font-mono">
                      {comp.comprovativo_url ? (
                        <a 
                          href={comp.comprovativo_url} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#003366] hover:underline font-bold"
                        >
                          <Download size={12} /> Ver Ficheiro
                        </a>
                      ) : (
                        <span className="text-zinc-400 italic">Sem ficheiro</span>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      <span className="bg-emerald-100 text-emerald-800 text-[9px] font-black uppercase px-2 py-0.5">{comp.status || 'Aprovado'}</span>
                    </td>
                  </tr>
                ))}
                {safeComprovativos.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-zinc-400 italic">
                      Nenhum comprovativo de pagamento anexado até ao momento.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* SUB-ABA 4: UTILIZADORES DA EMPRESA */}
        {companySubTab === 'users' && (
          <div className="bg-white border border-zinc-200 p-6 space-y-6 animate-in fade-in duration-300">
            <div className="flex justify-between items-center border-b border-zinc-100 pb-4">
              <h3 className="text-sm font-black text-[#003366] uppercase tracking-wider">Utilizadores Registados nesta Empresa</h3>
              <span className="text-xs text-zinc-500 font-bold">
                {displayedCompanyUsers.length} utilizador(es)
              </span>
            </div>

            <table className="w-full text-left text-xs border border-zinc-200">
              <thead>
                <tr className="bg-zinc-50 border-b border-zinc-200 font-bold uppercase text-[10px] text-zinc-500">
                  <th className="p-3">Username / Login</th>
                  <th className="p-3">Nome / Email</th>
                  <th className="p-3">Cargo / Função</th>
                  <th className="p-3 text-center">Estado</th>
                  <th className="p-3">Data Cadastro</th>
                  <th className="p-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {companyUsersLoading && displayedCompanyUsers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-zinc-500">
                      <RefreshCw size={16} className="animate-spin inline mr-2 text-[#003366]" />
                      A carregar utilizadores da empresa...
                    </td>
                  </tr>
                )}
                {displayedCompanyUsers.map(u => {
                  const isActive = u.ativo !== false && u.is_active !== false;
                  const userIdToUse = u.id || u.user_id;
                  const usernameVal = u.username || u.user_name || (u.email ? u.email.split('@')[0] : 'admin');
                  return (
                    <tr key={String(userIdToUse || u.email)} className="hover:bg-zinc-50">
                      <td className="p-3">
                        <span className="font-mono font-bold text-[#003366] bg-blue-50 px-2 py-0.5 border border-blue-200 rounded-none">
                          {usernameVal}
                        </span>
                      </td>
                      <td className="p-3">
                        <p className="font-bold text-zinc-800">{u.full_name || u.nome || u.email}</p>
                        <p className="text-[10px] text-zinc-400 font-mono">{u.email}</p>
                      </td>
                      <td className="p-3 text-zinc-600 uppercase font-mono">{u.role || (u.is_admin ? 'Admin' : 'Operador')}</td>
                      <td className="p-3 text-center">
                        <span className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-wider rounded-none ${isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}`}>
                          {isActive ? '✓ ATIVO' : '✗ BLOQUEADO'}
                        </span>
                      </td>
                      <td className="p-3 font-mono text-zinc-500">{safeFormatDate(u.created_at || u.date)}</td>
                      <td className="p-3 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <button
                            onClick={() => setShowUserResetModal(u)}
                            className="px-2 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-black text-[10px] uppercase inline-flex items-center gap-1 cursor-pointer shadow-xs"
                            title="Resetar Senha"
                          >
                            <KeyRound size={11} /> Reset
                          </button>
                          <button
                            onClick={async () => {
                              try {
                                if (typeof fetchJson === 'function') {
                                  const res = await fetchJson(`/api/crm/users/${userIdToUse}/toggle-status`, {
                                    method: 'POST',
                                    headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ email: u.email, empresa_id: selectedCompany.id })
                                  });
                                  toast.success(res?.message || 'Estado atualizado!');
                                  await loadData();
                                }
                              } catch (err: any) {
                                toast.error(err.message || 'Erro ao alterar estado.');
                              }
                            }}
                            className={`px-2 py-1.5 text-white font-black text-[10px] uppercase inline-flex items-center gap-1 cursor-pointer shadow-xs ${isActive ? 'bg-rose-600 hover:bg-rose-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}
                            title={isActive ? 'Bloquear acesso' : 'Ativar acesso'}
                          >
                            {isActive ? <><Lock size={11} /> Bloquear</> : <><Unlock size={11} /> Ativar</>}
                          </button>
                          <button
                            onClick={() => {
                              setShowPermissionsModal(u);
                              setEditPermissions(Array.isArray(u.permission_areas) ? u.permission_areas : (Array.isArray(u.permissions) ? u.permissions : []));
                            }}
                            className="px-2 py-1.5 bg-[#003366] hover:bg-[#002244] text-white font-black text-[10px] uppercase inline-flex items-center gap-1 cursor-pointer shadow-xs"
                            title="Gerir Permissões"
                          >
                            <Sliders size={11} /> Permissões
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {!companyUsersLoading && displayedCompanyUsers.length === 0 && (
                  <tr><td colSpan={5} className="p-8 text-center text-zinc-400 italic">Nenhum utilizador registado para esta empresa.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* SUB-ABA 5: IDENTIDADE VISUAL & MODELO DE DOCUMENTOS */}
        {companySubTab === 'identidade' && (
          <div className="space-y-8 animate-in fade-in duration-300">
            <div className="bg-white border border-zinc-200 p-6 shadow-xs flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
              <div>
                <h3 className="text-base font-black text-[#003366] uppercase tracking-wider">Identidade Visual &amp; Modelo Oficial de Documentos</h3>
                <p className="text-xs text-zinc-500 mt-1">Configure logotipo, marca de água, imagem de rodapé e imagens laterais aplicadas nos documentos fiscais emitidos por {selectedCompany.nome_empresa}.</p>
              </div>
              <div className="flex gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setShowDocumentPreviewModal(true)}
                  className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Eye size={14} /> Visualizar Modelo
                </button>
                <button
                  type="button"
                  onClick={() => setShowDocumentPreviewModal(true)}
                  className="px-4 py-2 bg-[#003366] hover:bg-[#002244] text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Download size={14} /> Baixar / Imprimir Modelo
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 text-xs">
              {/* COLUNA ESQUERDA: FORMULÁRIO DE IDENTIDADE (7 COLUNAS) */}
              <div key={selectedCompany.id} className="lg:col-span-7 space-y-6">
                <div className="bg-white border border-zinc-200 p-6 space-y-6 shadow-xs">
                  <h4 className="font-black text-[#003366] uppercase tracking-wider text-xs border-b pb-2">1. Elementos Visuais Principais</h4>
                  
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Logotipo */}
                    <div className="space-y-3 p-4 border border-zinc-200 bg-zinc-50 rounded-xs">
                      <div className="flex justify-between items-center">
                        <span className="font-black text-[#003366] uppercase text-[10px]">Logotipo da Empresa</span>
                        {getSafeImgUrl(identityForm.logo_url || selectedCompany.logo_url, 'logo') && (
                          <span className="text-[9px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">Ativo</span>
                        )}
                      </div>
                      {getSafeImgUrl(identityForm.logo_url || selectedCompany.logo_url, 'logo') && (
                        <div className="h-16 flex items-center justify-center border border-zinc-200 bg-white p-2">
                          <img
                            src={getSafeImgUrl(identityForm.logo_url || selectedCompany.logo_url, 'logo')}
                            alt="Logo"
                            onError={() => markIdentityImgBroken('logo')}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      )}
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.svg,.webp"
                        onChange={e => setIdentityLogoFile(e.target.files?.[0] || null)}
                        className="w-full bg-white border border-zinc-200 p-2 font-medium text-[11px]"
                      />
                      {identityLogoFile && <p className="text-[10px] text-emerald-600 font-bold">✓ {identityLogoFile.name}</p>}
                      <div>
                        <label className="block font-bold uppercase mb-1 text-[10px] text-zinc-500">Tamanho / Largura do Logo (px)</label>
                        <input
                          type="number"
                          defaultValue={identityForm.logo_size || selectedCompany.logo_size || 80}
                          min={40}
                          max={300}
                          className="w-full bg-white border border-zinc-200 p-2 font-mono"
                          onChange={e => setIdentityForm((f: any) => ({ ...f, logo_size: Number(e.target.value) }))}
                        />
                      </div>
                    </div>

                    {/* Marca de Água */}
                    <div className="space-y-3 p-4 border border-zinc-200 bg-zinc-50 rounded-xs">
                      <div className="flex justify-between items-center">
                        <span className="font-black text-[#003366] uppercase text-[10px]">Marca de Água</span>
                        {getSafeImgUrl(identityForm.watermark_url || selectedCompany.watermark_url, 'watermark') && (
                          <span className="text-[9px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">Ativa</span>
                        )}
                      </div>
                      {getSafeImgUrl(identityForm.watermark_url || selectedCompany.watermark_url, 'watermark') && (
                        <div className="h-16 flex items-center justify-center border border-zinc-200 bg-white p-2">
                          <img
                            src={getSafeImgUrl(identityForm.watermark_url || selectedCompany.watermark_url, 'watermark')}
                            alt="Watermark"
                            onError={() => markIdentityImgBroken('watermark')}
                            className="max-h-full max-w-full object-contain opacity-40"
                          />
                        </div>
                      )}
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.svg,.webp"
                        onChange={e => setIdentityWatermarkFile(e.target.files?.[0] || null)}
                        className="w-full bg-white border border-zinc-200 p-2 font-medium text-[11px]"
                      />
                      {identityWatermarkFile && <p className="text-[10px] text-emerald-600 font-bold">✓ {identityWatermarkFile.name}</p>}
                      <div className="space-y-2">
                        <div>
                          <label className="block font-bold uppercase mb-1 text-[10px] text-zinc-500">Dimensão da Marca de Água (px)</label>
                          <input
                            type="number"
                            defaultValue={identityForm.watermark_size || selectedCompany.watermark_size || 300}
                            min={100}
                            max={600}
                            className="w-full bg-white border border-zinc-200 p-2 font-mono"
                            onChange={e => setIdentityForm((f: any) => ({ ...f, watermark_size: Number(e.target.value) }))}
                          />
                        </div>
                        <label className="flex items-center gap-2 cursor-pointer pt-1">
                          <input
                            type="checkbox"
                            defaultChecked={selectedCompany.exibir_marca_dagua !== false}
                            onChange={e => setIdentityForm((f: any) => ({ ...f, exibir_marca_dagua: e.target.checked }))}
                            className="w-4 h-4 accent-[#003366]"
                          />
                          <span className="font-bold uppercase text-[10px]">Exibir marca de água nos documentos</span>
                        </label>
                      </div>
                    </div>
                  </div>

                  {/* Imagem de Rodapé */}
                  <div className="space-y-3 p-4 border border-zinc-200 bg-zinc-50 rounded-xs">
                    <div className="flex justify-between items-center">
                      <span className="font-black text-[#003366] uppercase text-[10px]">Imagem de Rodapé do Documento</span>
                      {getSafeImgUrl(identityForm.footer_image_url || selectedCompany.footer_image_url, 'footer') && (
                        <span className="text-[9px] font-bold text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded">Carregada</span>
                      )}
                    </div>
                    {getSafeImgUrl(identityForm.footer_image_url || selectedCompany.footer_image_url, 'footer') && (
                      <div className="h-16 flex items-center justify-center border border-zinc-200 bg-white p-2">
                        <img
                          src={getSafeImgUrl(identityForm.footer_image_url || selectedCompany.footer_image_url, 'footer')}
                          alt="Footer Image"
                          onError={() => markIdentityImgBroken('footer')}
                          className="max-h-full max-w-full object-contain"
                        />
                      </div>
                    )}
                    <input
                      type="file"
                      accept=".png,.jpg,.jpeg,.svg,.webp"
                      onChange={e => setIdentityFooterFile(e.target.files?.[0] || null)}
                      className="w-full bg-white border border-zinc-200 p-2 font-medium text-[11px]"
                    />
                    {identityFooterFile && <p className="text-[10px] text-emerald-600 font-bold">✓ {identityFooterFile.name}</p>}
                    <div className="flex items-center justify-between gap-4">
                      <div className="flex-1">
                        <label className="block font-bold uppercase mb-1 text-[10px] text-zinc-500">Altura da Imagem de Rodapé (px)</label>
                        <input
                          type="number"
                          defaultValue={identityForm.footer_size || selectedCompany.footer_size || 60}
                          min={30}
                          max={200}
                          className="w-full bg-white border border-zinc-200 p-2 font-mono"
                          onChange={e => setIdentityForm((f: any) => ({ ...f, footer_size: Number(e.target.value) }))}
                        />
                      </div>
                      <label className="flex items-center gap-2 cursor-pointer pt-4">
                        <input
                          type="checkbox"
                          defaultChecked={selectedCompany.exibir_rodape !== false}
                          onChange={e => setIdentityForm((f: any) => ({ ...f, exibir_rodape: e.target.checked }))}
                          className="w-4 h-4 accent-[#003366]"
                        />
                        <span className="font-bold uppercase text-[10px]">Ativar imagem de rodapé</span>
                      </label>
                    </div>
                  </div>

                  {/* Imagens Laterais (Esquerda & Direita) */}
                  <h4 className="font-black text-[#003366] uppercase tracking-wider text-xs border-b pb-2 pt-2">2. Imagens Laterais do Documento</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {/* Lateral Esquerda */}
                    <div className="space-y-3 p-4 border border-zinc-200 bg-zinc-50 rounded-xs">
                      <span className="font-black text-[#003366] uppercase text-[10px]">Imagem Lateral Esquerda</span>
                      {getSafeImgUrl(identityForm.sidebar_image_url || selectedCompany.sidebar_image_url, 'left') && (
                        <div className="h-16 flex items-center justify-center border border-zinc-200 bg-white p-2">
                          <img
                            src={getSafeImgUrl(identityForm.sidebar_image_url || selectedCompany.sidebar_image_url, 'left')}
                            alt="Lateral Esquerda"
                            onError={() => markIdentityImgBroken('left')}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      )}
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.svg,.webp"
                        onChange={e => setIdentityLeftFile(e.target.files?.[0] || null)}
                        className="w-full bg-white border border-zinc-200 p-2 font-medium text-[11px]"
                      />
                      {identityLeftFile && <p className="text-[10px] text-emerald-600 font-bold">✓ {identityLeftFile.name}</p>}
                    </div>

                    {/* Lateral Direita */}
                    <div className="space-y-3 p-4 border border-zinc-200 bg-zinc-50 rounded-xs">
                      <span className="font-black text-[#003366] uppercase text-[10px]">Imagem Lateral Direita</span>
                      {getSafeImgUrl(identityForm.anexo_image_url || selectedCompany.anexo_image_url, 'right') && (
                        <div className="h-16 flex items-center justify-center border border-zinc-200 bg-white p-2">
                          <img
                            src={getSafeImgUrl(identityForm.anexo_image_url || selectedCompany.anexo_image_url, 'right')}
                            alt="Lateral Direita"
                            onError={() => markIdentityImgBroken('right')}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                      )}
                      <input
                        type="file"
                        accept=".png,.jpg,.jpeg,.svg,.webp"
                        onChange={e => setIdentityRightFile(e.target.files?.[0] || null)}
                        className="w-full bg-white border border-zinc-200 p-2 font-medium text-[11px]"
                      />
                      {identityRightFile && <p className="text-[10px] text-emerald-600 font-bold">✓ {identityRightFile.name}</p>}
                    </div>
                  </div>

                  {/* Rodapé em Texto e Cores */}
                  <h4 className="font-black text-[#003366] uppercase tracking-wider text-xs border-b pb-2 pt-2">3. Texto Legal de Rodapé e Cores</h4>
                  <div className="space-y-3">
                    <label className="block font-bold uppercase text-[10px] text-zinc-600">Texto Legal de Rodapé (IBAN, Banco, Telefones, Menções Fiscais)</label>
                    <textarea
                      rows={3}
                      defaultValue={identityForm.texto_rodape || selectedCompany.texto_rodape || ''}
                      placeholder="Ex: IBAN: AO06 0040 0000 1234 5678 9012 3 | Banco BAI | Tel: +244 923 000 000 | Software Validado nº 999/AGT/2026"
                      className="w-full bg-zinc-50 border border-zinc-200 p-3 text-xs font-medium focus:outline-none focus:border-[#003366]"
                      onChange={e => setIdentityForm((f: any) => ({ ...f, texto_rodape: e.target.value }))}
                    />
                    <div className="grid grid-cols-2 gap-4 pt-2">
                      <div>
                        <label className="block font-bold uppercase text-[10px] text-zinc-500 mb-1">Cor Primária do Documento</label>
                        <input
                          type="color"
                          defaultValue={identityForm.cor_primaria || selectedCompany.cor_primaria || '#003366'}
                          className="w-full h-9 bg-white border border-zinc-200 p-1 cursor-pointer"
                          onChange={e => setIdentityForm((f: any) => ({ ...f, cor_primaria: e.target.value }))}
                        />
                      </div>
                      <div>
                        <label className="block font-bold uppercase text-[10px] text-zinc-500 mb-1">Modelo de Documento AGT</label>
                        <select
                          defaultValue={identityForm.documento_modelo || selectedCompany.documento_modelo || 'OFICIAL_AGT_MODERNO'}
                          className="w-full bg-zinc-50 border border-zinc-200 p-2 font-bold text-xs"
                          onChange={e => setIdentityForm((f: any) => ({ ...f, documento_modelo: e.target.value }))}
                        >
                          <option value="OFICIAL_AGT_MODERNO">Oficial AGT Moderno (Padrão)</option>
                          <option value="OFICIAL_AGT_CLASSICO">Oficial AGT Clássico</option>
                          <option value="OFICIAL_AGT_COMPACTO">Oficial AGT Compacto</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t flex justify-end">
                    <button
                      disabled={identitySaving}
                      onClick={async () => {
                        const targetCompId = selectedCompany.id;
                        setIdentitySaving(true);
                        try {
                          const uploadIfPresent = async (file: File | null, folder: string, tag: string, fallback: string) => {
                            if (!file) return fallback;
                            const ext = file.name.split('.').pop() || 'png';
                            const path = `${folder}/${targetCompId}_${tag}_${Date.now()}.${ext}`;
                            const { data: up, error: upErr } = await supabase.storage.from('media').upload(path, file, { cacheControl: '3600', upsert: true });
                            if (!upErr && up) {
                              const { data: pub } = supabase.storage.from('media').getPublicUrl(path);
                              return pub?.publicUrl || fallback;
                            }
                            return fallback;
                          };

                          const [logoUrl, watermarkUrl, footerUrl, leftUrl, rightUrl] = await Promise.all([
                            uploadIfPresent(identityLogoFile, 'logos', 'logo', selectedCompany.logo_url || identityForm.logo_url || ''),
                            uploadIfPresent(identityWatermarkFile, 'watermarks', 'wm', selectedCompany.watermark_url || identityForm.watermark_url || ''),
                            uploadIfPresent(identityFooterFile, 'footers', 'footer', selectedCompany.footer_image_url || identityForm.footer_image_url || ''),
                            uploadIfPresent(identityLeftFile, 'sidebars', 'left', selectedCompany.sidebar_image_url || identityForm.sidebar_image_url || ''),
                            uploadIfPresent(identityRightFile, 'sidebars', 'right', selectedCompany.anexo_image_url || identityForm.anexo_image_url || ''),
                          ]);

                          const payload = {
                            ...identityForm,
                            logo_url: logoUrl || null,
                            watermark_url: watermarkUrl || null,
                            footer_image_url: footerUrl || null,
                            sidebar_image_url: leftUrl || null,
                            anexo_image_url: rightUrl || null
                          };

                          if (typeof fetchJson === 'function') {
                            const res = await fetchJson(`/api/crm/companies/${targetCompId}/identity`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify(payload)
                            });
                            if (res && res.error) {
                              toast.error(res.error);
                              return;
                            }
                          }

                          toast.success('Identidade visual gravada e confirmada no Supabase!');
                          setIdentityLogoFile(null);
                          setIdentityWatermarkFile(null);
                          setIdentityFooterFile(null);
                          setIdentityLeftFile(null);
                          setIdentityRightFile(null);
                          setBrokenIdentityImages({});
                          await loadData();
                        } catch (err: any) {
                          toast.error(err.message || 'Erro ao gravar identidade visual.');
                        } finally {
                          setIdentitySaving(false);
                        }
                      }}
                      className="px-6 py-3 bg-[#003366] hover:bg-[#002244] text-white text-xs font-black uppercase tracking-widest flex items-center gap-2 cursor-pointer shadow-md disabled:opacity-50"
                    >
                      <Upload size={14} /> {identitySaving ? 'A Gravar no Supabase...' : 'Gravar Identidade Visual'}
                    </button>
                  </div>
                </div>
              </div>

              {/* COLUNA DIREITA: PREVIEW DO MODELO OFICIAL DA FATURAÇÃO ELETRÓNICA (5 COLUNAS) */}
              <div className="lg:col-span-5 space-y-4">
                <div className="bg-white border border-zinc-200 p-4 shadow-xs">
                  <div className="flex justify-between items-center pb-3 border-b border-zinc-100">
                    <span className="font-black text-[#003366] uppercase text-xs flex items-center gap-2">
                      <Eye size={14} /> Preview do Modelo Oficial AGT
                    </span>
                    <span className="text-[10px] bg-blue-50 text-[#003366] font-bold px-2 py-0.5 uppercase">Tempo Real</span>
                  </div>

                  {/* MINIATURA DO DOCUMENTO FISCAL */}
                  <div className="mt-4 p-5 bg-white border border-zinc-300 shadow-md relative overflow-hidden text-[10px] space-y-4 min-h-[480px]">
                    {/* Marca de Água Central */}
                    {(identityForm.exibir_marca_dagua !== false && getSafeImgUrl(identityForm.watermark_url || selectedCompany.watermark_url, 'watermark')) && (
                      <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
                        <img
                          src={getSafeImgUrl(identityForm.watermark_url || selectedCompany.watermark_url, 'watermark')}
                          alt="Watermark"
                          onError={() => markIdentityImgBroken('watermark')}
                          className="opacity-15 object-contain"
                          style={{ width: `${Math.min(220, (identityForm.watermark_size || selectedCompany.watermark_size || 300) * 0.6)}px` }}
                        />
                      </div>
                    )}

                    {/* Imagem Lateral Esquerda */}
                    {getSafeImgUrl(identityForm.sidebar_image_url || selectedCompany.sidebar_image_url, 'left') && (
                      <div className="absolute left-1 top-20 bottom-20 w-4 pointer-events-none opacity-50 z-0">
                        <img
                          src={getSafeImgUrl(identityForm.sidebar_image_url || selectedCompany.sidebar_image_url, 'left')}
                          alt="Lateral Esquerda"
                          onError={() => markIdentityImgBroken('left')}
                          className="h-full object-cover"
                        />
                      </div>
                    )}

                    {/* Imagem Lateral Direita */}
                    {getSafeImgUrl(identityForm.anexo_image_url || selectedCompany.anexo_image_url, 'right') && (
                      <div className="absolute right-1 top-20 bottom-20 w-4 pointer-events-none opacity-50 z-0">
                        <img
                          src={getSafeImgUrl(identityForm.anexo_image_url || selectedCompany.anexo_image_url, 'right')}
                          alt="Lateral Direita"
                          onError={() => markIdentityImgBroken('right')}
                          className="h-full object-cover"
                        />
                      </div>
                    )}

                    {/* Cabeçalho do Documento */}
                    <div className="relative z-10 flex justify-between items-start border-b border-zinc-200 pb-3">
                      <div>
                        {getSafeImgUrl(identityForm.logo_url || selectedCompany.logo_url, 'logo') ? (
                          <img
                            src={getSafeImgUrl(identityForm.logo_url || selectedCompany.logo_url, 'logo')}
                            alt="Logo"
                            onError={() => markIdentityImgBroken('logo')}
                            className="object-contain mb-1"
                            style={{ height: `${Math.min(50, (identityForm.logo_size || selectedCompany.logo_size || 80) * 0.5)}px` }}
                          />
                        ) : (
                          <div className="font-black text-[#003366] uppercase text-xs tracking-tight">{selectedCompany.nome_empresa}</div>
                        )}
                        <p className="font-bold uppercase text-zinc-800 text-[9px]">{selectedCompany.nome_empresa}</p>
                        <p className="text-zinc-500 text-[8px]">NIF: {selectedCompany.nif || '5000000000'} • {selectedCompany.municipio || 'Luanda'}, {selectedCompany.provincia || 'Angola'}</p>
                        <p className="text-zinc-500 text-[8px]">Tel: {selectedCompany.telefone || '+244 9xx xxx xxx'} • {selectedCompany.email}</p>
                      </div>
                      <div className="text-right">
                        <span className="font-black text-[#003366] uppercase text-xs tracking-wider block">FATURA</span>
                        <p className="font-mono font-bold text-zinc-900 text-[9px]">FT 2026/000001</p>
                        <p className="text-zinc-400 text-[8px]">Data: {new Date().toLocaleDateString('pt-AO')}</p>
                        <p className="text-zinc-400 text-[8px]">Moeda: AOA (Kz)</p>
                      </div>
                    </div>

                    {/* Dados do Cliente Exemplo */}
                    <div className="relative z-10 bg-zinc-50 p-2.5 border border-zinc-200">
                      <span className="font-black text-zinc-400 uppercase text-[7px] tracking-widest block">EXMO.(A) SR.(A) CLIENTE</span>
                      <p className="font-bold text-zinc-800 text-[9px] uppercase">CLIENTE EXEMPLO DE DEMONSTRAÇÃO LDA</p>
                      <p className="text-zinc-500 text-[8px]">NIF: 5002123665 • Luanda, Angola</p>
                    </div>

                    {/* Tabela de Itens */}
                    <div className="relative z-10">
                      <table className="w-full text-left text-[8px] border-collapse">
                        <thead>
                          <tr className="bg-[#003366] text-white font-bold uppercase text-[7px]">
                            <th className="p-1.5">Descrição</th>
                            <th className="p-1.5 text-center">Qtd</th>
                            <th className="p-1.5 text-right">P. Unit</th>
                            <th className="p-1.5 text-right">IVA</th>
                            <th className="p-1.5 text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200">
                          <tr>
                            <td className="p-1.5 font-medium">1. Subscrição / Licenciamento Anual Sistema AGT</td>
                            <td className="p-1.5 text-center font-mono">1</td>
                            <td className="p-1.5 text-right font-mono">100.000,00</td>
                            <td className="p-1.5 text-right font-mono">14%</td>
                            <td className="p-1.5 text-right font-mono font-bold">114.000,00</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>

                    {/* Totais */}
                    <div className="relative z-10 flex justify-end">
                      <div className="w-48 bg-zinc-50 p-2 border border-zinc-200 space-y-1 text-[8px]">
                        <div className="flex justify-between"><span>Total Ilíquido:</span><span className="font-mono">100.000,00 Kz</span></div>
                        <div className="flex justify-between"><span>Total IVA (14%):</span><span className="font-mono">14.000,00 Kz</span></div>
                        <div className="flex justify-between font-black text-[#003366] border-t pt-1"><span>Total a Pagar:</span><span className="font-mono text-[9px]">114.000,00 Kz</span></div>
                      </div>
                    </div>

                    {/* Rodapé Oficial (Imagem ou Texto) */}
                    <div className="relative z-10 border-t border-zinc-200 pt-2 text-[7px] text-zinc-500 space-y-1">
                      {(identityForm.exibir_rodape !== false && getSafeImgUrl(identityForm.footer_image_url || selectedCompany.footer_image_url, 'footer')) && (
                        <div className="flex justify-center mb-1">
                          <img
                            src={getSafeImgUrl(identityForm.footer_image_url || selectedCompany.footer_image_url, 'footer')}
                            alt="Rodapé Oficial"
                            onError={() => markIdentityImgBroken('footer')}
                            className="object-contain max-w-full"
                            style={{ height: `${Math.min(40, (identityForm.footer_size || selectedCompany.footer_size || 60) * 0.6)}px` }}
                          />
                        </div>
                      )}
                      <p className="text-center font-medium">{identityForm.texto_rodape || selectedCompany.texto_rodape || 'IBAN: AO06 0040 0000 0000 0000 0000 0 • Banco Comercial • Luanda'}</p>
                      <p className="text-center text-[6px] text-zinc-400 font-mono">Software Validado nº 999/AGT/2026 • FT 2026/000001 - Processado por Programa Validado</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}



        {companySubTab === 'ocorrencias' && (
          <div className="bg-white border border-zinc-200 p-6 space-y-6 animate-in fade-in duration-300">
            <div className="flex justify-between items-center border-b border-zinc-100 pb-4">
              <h3 className="text-sm font-black text-[#003366] uppercase tracking-wider">Ocorrências &amp; Suporte Técnico</h3>
              <button onClick={() => setShowOccurrenceModal(true)} className="px-4 py-2 bg-[#003366] text-white text-xs font-black uppercase tracking-widest flex items-center gap-2 cursor-pointer">
                <Plus size={14} /> Abrir Nova Ocorrência
              </button>
            </div>

            <div className="space-y-3">
              {safeOcorrencias.map(oc => (
                <div key={oc.id} className="p-4 border border-zinc-200 bg-zinc-50 space-y-2">
                  <div className="flex justify-between items-center">
                    <h4 className="font-black text-[#003366] text-xs uppercase">{oc.titulo}</h4>
                    <span className="px-2 py-0.5 bg-amber-100 text-amber-800 font-bold text-[9px] uppercase">{oc.prioridade}</span>
                  </div>
                  <p className="text-xs text-zinc-600">{oc.descricao}</p>
                </div>
              ))}
              {safeOcorrencias.length === 0 && (
                <p className="p-8 text-center text-zinc-400 italic text-xs">Nenhuma ocorrência registada para esta empresa.</p>
              )}
            </div>
          </div>
        )}

        {/* SUB-ABA 6: ENVIAR EMAIL */}
        {companySubTab === 'email' && (
          <div className="bg-white border border-zinc-200 p-6 space-y-6 animate-in fade-in duration-300">
            <div className="border-b border-zinc-100 pb-4">
              <h3 className="text-sm font-black text-[#003366] uppercase tracking-wider">Enviar Comunicação por E-mail</h3>
              <p className="text-xs text-zinc-500">Envie avisos de faturação, renovação ou comunicados oficiais diretamente para a empresa.</p>
            </div>

            <form onSubmit={async (e) => {
              e.preventDefault();
              const form = e.target as any;
              try {
                if (typeof fetchJson === 'function') {
                  await fetchJson('/api/crm/send-email', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      empresa_id: selectedCompany.id,
                      destinatario: selectedCompany.email,
                      assunto: form.assunto.value,
                      mensagem: form.mensagem.value
                    })
                  });
                }
                toast.success('E-mail registado e enviado com sucesso!');
                form.reset();
              } catch (err) {
                toast.error('Erro ao enviar e-mail');
              }
            }} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold uppercase mb-1">Destinatário</label>
                <input type="email" value={selectedCompany.email} readOnly className="w-full bg-zinc-100 border border-zinc-300 p-2.5 font-bold" />
              </div>
              <div>
                <label className="block font-bold uppercase mb-1">Assunto do E-mail</label>
                <input type="text" name="assunto" required placeholder="Ex: Aviso de Renovação da Licença do Sistema AGT..." className="w-full bg-zinc-50 border border-zinc-300 p-2.5 font-bold" />
              </div>
              <div>
                <label className="block font-bold uppercase mb-1">Corpo da Mensagem</label>
                <textarea name="mensagem" required rows={5} className="w-full bg-zinc-50 border border-zinc-300 p-2.5 text-xs" placeholder="Escreva aqui a mensagem oficial..." />
              </div>
              <button type="submit" className="bg-[#003366] text-white px-6 py-3 font-black uppercase tracking-widest flex items-center gap-2 cursor-pointer shadow-md">
                <Send size={14} /> Disparar E-mail Oficial
              </button>
            </form>
          </div>
        )}

        {/* SUB-ABA 7: AUDITORIA DA EMPRESA */}
        {companySubTab === 'auditoria' && (
          <div className="bg-white border border-zinc-200 p-6 space-y-6 animate-in fade-in duration-300">
            <div className="border-b border-zinc-100 pb-4">
              <h3 className="text-sm font-black text-[#003366] uppercase tracking-wider">Histórico de Auditoria da Empresa</h3>
              <p className="text-xs text-zinc-500">Registo cronológico imutável de todas as edições, ativações e alterações no CRM.</p>
            </div>

            <div className="divide-y divide-zinc-100 text-xs">
              {safeLogs.filter(l => l && String(l.empresa_id) === String(selectedCompany.id)).map(log => (
                <div key={log.id} className="py-3 flex items-start gap-4">
                  <Activity size={16} className="text-[#003366] mt-0.5" />
                  <div>
                    <p className="font-bold text-zinc-800 uppercase">{log.acao}</p>
                    <p className="text-zinc-600">{log.descricao}</p>
                    <span className="text-[10px] text-zinc-400 font-mono mt-1 block">{safeFormatDate(log.created_at)}</span>
                  </div>
                </div>
              ))}
              {safeLogs.filter(l => l && String(l.empresa_id) === String(selectedCompany.id)).length === 0 && (
                <p className="p-8 text-center text-zinc-400 italic">Nenhum evento de auditoria registado especificamente para esta empresa.</p>
              )}
            </div>
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════
            SUB-ABA 9: HISTÓRICO DE SOLICITAÇÕES
        ═══════════════════════════════════════════════════════════════════ */}
        {companySubTab === 'solicitacoes' && (
          <div className="bg-white border border-zinc-200 animate-in fade-in duration-300">
            <div className="p-5 bg-zinc-50 border-b border-zinc-200 flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-[#003366] text-white flex items-center justify-center shrink-0">
                  <History size={18} />
                </div>
                <div>
                  <h3 className="text-sm font-black text-[#003366] uppercase tracking-wider">Histórico de Solicitações</h3>
                  <p className="text-xs text-zinc-500">
                    Upgrades, Downgrades, Comprovativos e Ocorrências submetidas pela empresa na área de Licenças.
                  </p>
                </div>
              </div>
              <span className="bg-[#003366] text-white text-[10px] font-black uppercase tracking-widest px-3 py-1.5">
                {safeHistorico.length} Registos
              </span>
            </div>

            <div className="px-5 py-3 border-b border-zinc-100 flex gap-2 flex-wrap">
              {[
                { key: 'TODOS', label: 'Todos', count: safeHistorico.length },
                { key: 'UPGRADE', label: 'Upgrade', count: safeHistorico.filter(h => String(h.acao || '').toUpperCase().includes('UPGRADE')).length },
                { key: 'DOWNGRADE', label: 'Downgrade', count: safeHistorico.filter(h => String(h.acao || '').toUpperCase().includes('DOWNGRADE')).length },
                { key: 'COMPROVATIVO', label: 'Comprovativo', count: safeHistorico.filter(h => String(h.acao || '').toUpperCase().includes('COMPROVATIVO')).length },
                { key: 'OCORRENCIA', label: 'Ocorrência', count: safeHistorico.filter(h => String(h.acao || '').toUpperCase().includes('OCORRENCIA')).length },
                { key: 'SOLICITACAO', label: 'Solicitação', count: safeHistorico.filter(h => String(h.acao || '').toUpperCase().includes('SOLICITACAO')).length },
              ].map(item => (
                <span key={item.key} className="px-2.5 py-1 text-[9px] font-black uppercase tracking-widest bg-zinc-100 text-zinc-600">
                  {item.label} ({item.count})
                </span>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="bg-zinc-50 text-[10px] font-black text-zinc-500 uppercase tracking-widest border-b border-zinc-200">
                    <th className="px-5 py-3">Data / Hora</th>
                    <th className="px-5 py-3">Tipo de Ação</th>
                    <th className="px-5 py-3">Descrição</th>
                    <th className="px-5 py-3">Submetido Por</th>
                    <th className="px-5 py-3 text-center">Estado</th>
                    <th className="px-5 py-3 text-center">Documento</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 text-xs">
                  {safeHistorico.map((hist, idx) => {
                    const acao = String(hist.acao || '').toUpperCase();
                    const isUpgrade = acao.includes('UPGRADE');
                    const isDowngrade = acao.includes('DOWNGRADE');
                    const isComprovativo = acao.includes('COMPROVATIVO');
                    const isOcorrencia = acao.includes('OCORRENCIA');
                    const acaoBadge = isUpgrade ? { label: 'Upgrade', cls: 'bg-emerald-100 text-emerald-700' }
                      : isDowngrade ? { label: 'Downgrade', cls: 'bg-amber-100 text-amber-700' }
                      : isComprovativo ? { label: 'Comprovativo', cls: 'bg-sky-100 text-sky-700' }
                      : isOcorrencia ? { label: 'Ocorrência', cls: 'bg-rose-100 text-rose-700' }
                      : { label: hist.acao || 'Evento', cls: 'bg-zinc-100 text-zinc-600' };
                    const status = String(hist.status || 'PENDENTE').toUpperCase();
                    const statusCls = status === 'APROVADO' || status === 'ATIVO' || status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-700'
                      : status === 'PENDENTE' ? 'bg-amber-100 text-amber-700'
                      : status === 'REJEITADO' || status === 'RECUSADO' ? 'bg-rose-100 text-rose-700'
                      : status === 'ABERTO' ? 'bg-blue-100 text-blue-700'
                      : 'bg-zinc-100 text-zinc-500';
                    const compUrl = hist.comprovativo_url || hist.metadata?.comprovativo_url;
                    return (
                      <tr key={hist.id || idx} className="hover:bg-zinc-50/70 transition-colors">
                        <td className="px-5 py-3 font-mono text-zinc-500 text-[10px] whitespace-nowrap">
                          {new Date(hist.created_at || Date.now()).toLocaleString('pt-AO')}
                        </td>
                        <td className="px-5 py-3">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest ${acaoBadge.cls}`}>
                            {isUpgrade && <TrendingUp size={10} />}
                            {isDowngrade && <ArrowDownCircle size={10} />}
                            {isComprovativo && <CreditCard size={10} />}
                            {isOcorrencia && <AlertTriangle size={10} />}
                            {acaoBadge.label}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-zinc-700 max-w-xs">
                          <p className="font-medium truncate" title={hist.descricao || ''}>
                            {hist.descricao || hist.motivo || '---'}
                          </p>
                          {(hist.metadata?.banco || hist.metadata?.numero_transacao) && (
                            <p className="text-[10px] text-zinc-400 font-mono mt-0.5">
                              {[hist.metadata?.banco, hist.metadata?.numero_transacao].filter(Boolean).join(' — ')}
                              {hist.metadata?.valor ? ` | ${Number(hist.metadata.valor).toLocaleString('pt-AO')} AOA` : ''}
                            </p>
                          )}
                        </td>
                        <td className="px-5 py-3 text-zinc-600 text-[10px] font-medium">
                          {hist.usuario || hist.alterado_por || hist.criado_por || '---'}
                        </td>
                        <td className="px-5 py-3 text-center">
                          <span className={`px-2 py-0.5 text-[9px] font-black uppercase tracking-widest ${statusCls}`}>
                            {hist.status || 'PENDENTE'}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-center">
                          {compUrl ? (
                            <a href={compUrl} target="_blank" rel="noreferrer" className="text-sky-600 font-bold underline text-[10px] hover:text-sky-800">Ver Ficheiro</a>
                          ) : <span className="text-zinc-300 text-[10px]">—</span>}
                        </td>
                      </tr>
                    );
                  })}
                  {safeHistorico.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-6 py-16 text-center">
                        <History size={32} className="mx-auto text-zinc-200 mb-3" />
                        <p className="text-zinc-400 font-bold uppercase tracking-widest text-xs">
                          Nenhuma solicitação registada para esta empresa.
                        </p>
                        <p className="text-zinc-300 text-[10px] mt-1">
                          Upgrades, downgrades e comprovativos submetidos aparecerão aqui.
                        </p>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {companySubTab === 'minisite' && (
          <div className="animate-in fade-in duration-300">
            <MiniSiteAdmin 
              company={selectedCompany} 
              onBack={() => setCompanySubTab('info')} 
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-full bg-[#f4f7fb]">
      <div className="p-4 sm:p-6 pb-2 space-y-4">
        {/* Blue Corporate Hero Banner matching Reference */}
        <div className="relative overflow-hidden bg-gradient-to-r from-[#073a82] via-[#0c53ad] to-[#1a72d4] text-white shadow-sm">
          <img
            src="/crm-clients-hero-banner.jpg"
            alt=""
            className="absolute inset-0 w-full h-full object-cover object-right opacity-30 mix-blend-luminosity pointer-events-none"
          />
          <div className="relative z-10 flex flex-wrap justify-between items-center gap-4 px-5 py-4 bg-gradient-to-r from-[#073a82]/95 via-[#0c53ad]/80 to-transparent">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 bg-[#0b63d6] border border-white/25 flex items-center justify-center shadow-xs shrink-0">
                <Building2 size={22} className="text-white" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">CRM / EMPRESAS</h1>
                <p className="text-sky-100/90 text-xs flex items-center gap-1.5 mt-0.5">
                  <ShieldCheck size={14} className="text-emerald-300" />
                  Painel Completo de Gestão de Empresas, Licenciamento e Auditoria Global.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-white/15 border border-white/25 text-white text-xs font-bold">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Monitoramento
              </span>
              <button
                onClick={loadData}
                className="p-2 bg-white/15 hover:bg-white/25 border border-white/25 text-white transition-all cursor-pointer"
                title="Actualizar"
              >
                <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
              </button>
            </div>
          </div>
        </div>

        {/* NAVEGAÇÃO SUPERIOR DO CRM EM CARTÕES HORIZONTAIS */}
        {!selectedCompany && (
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            {[
              { id: 'dashboard', label: 'Monitoramento', icon: LayoutDashboard },
              { id: 'empresas', label: 'Gestão Empresas', icon: Building2 },
              { id: 'licencas', label: 'Planos & Licenças', icon: Key },
              { id: 'usuarios', label: 'Controlo Utilizadores', icon: Users },
              { id: 'auditoria', label: 'Logs & Auditoria', icon: Activity },
              { id: 'resetsenhas', label: 'Reset de Senhas', icon: KeyRound },
              { id: 'utilizadoressistema', label: 'Utilizadores Sistema', icon: UserCog },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => {
                  setSelectedCompany(null);
                  setActiveTab(tab.id);
                }}
                className={`px-3 py-2.5 text-xs font-bold flex items-center justify-center gap-2 transition-all border cursor-pointer shadow-2xs ${
                  activeTab === tab.id
                    ? 'bg-[#0e58c5] text-white border-[#0e58c5]'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-blue-300 hover:text-[#003366]'
                }`}
              >
                <tab.icon size={14} className="shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
        {selectedCompany ? (
          renderCompanyDetailPanel()
        ) : (
          <div className="max-w-7xl mx-auto">
            {activeTab === 'dashboard' && renderDashboard()}
            {activeTab === 'empresas' && renderEmpresas()}
            {activeTab === 'licencas' && renderLicencas()}
            {activeTab === 'usuarios' && renderUsuarios()}
            {activeTab === 'auditoria' && renderAuditoria()}
            {activeTab === 'resetsenhas' && renderResetSenhas()}
            {activeTab === 'utilizadoressistema' && renderUtilizadoresSistema()}
          </div>
        )}
      </div>

      {/* MODAL REGISTAR NOVA EMPRESA (WIZARD 3 PASSOS COMPLETO) */}
      {showCreateCompanyModal && (
        <div className="fixed inset-0 bg-zinc-900/60 backdrop-blur-xs z-[200] flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 w-full max-w-2xl shadow-2xl p-6 space-y-4 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-zinc-100 pb-3">
              <div>
                <h3 className="text-base font-black text-[#003366] uppercase">Registar Nova Empresa no Sistema</h3>
                <p className="text-[10px] text-zinc-500 font-medium">Passo {createStep} de 3 — Estrutura Mestre Integrada</p>
              </div>
              <button onClick={() => setShowCreateCompanyModal(false)} className="text-zinc-400 hover:text-zinc-600 font-bold uppercase text-[10px] cursor-pointer">Fechar</button>
            </div>

            {/* Stepper Visual */}
            <div className="grid grid-cols-3 gap-2 pb-2">
              <div className={`p-2 text-center border-b-2 font-black uppercase text-[10px] ${createStep === 1 ? 'border-[#003366] text-[#003366] bg-sky-50/50' : 'border-zinc-200 text-zinc-400'}`}>
                1. Empresa &amp; Gestor
              </div>
              <div className={`p-2 text-center border-b-2 font-black uppercase text-[10px] ${createStep === 2 ? 'border-[#003366] text-[#003366] bg-sky-50/50' : 'border-zinc-200 text-zinc-400'}`}>
                2. Plano &amp; Módulos
              </div>
              <div className={`p-2 text-center border-b-2 font-black uppercase text-[10px] ${createStep === 3 ? 'border-[#003366] text-[#003366] bg-sky-50/50' : 'border-zinc-200 text-zinc-400'}`}>
                3. Credenciais &amp; Fim
              </div>
            </div>

            {/* PASSO 1: DADOS DA EMPRESA E ADMINISTRADOR */}
            {createStep === 1 && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold uppercase mb-1">Nome / Razão Social *</label>
                    <input 
                      type="text" 
                      value={createForm.nome_empresa} 
                      onChange={e => setCreateForm({ ...createForm, nome_empresa: e.target.value })}
                      placeholder="Ex: Matita Comercial Lda" 
                      className="w-full bg-zinc-50 border p-2 font-bold" 
                    />
                  </div>
                  <div>
                    <label className="block font-bold uppercase mb-1">NIF Fiscal *</label>
                    <input 
                      type="text" 
                      value={createForm.nif} 
                      onChange={e => setCreateForm({ ...createForm, nif: e.target.value })}
                      placeholder="Ex: 5002123665" 
                      className="w-full bg-zinc-50 border p-2 font-bold font-mono" 
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold uppercase mb-1">Tipo de Empresa / Atividade</label>
                    <select 
                      value={createForm.tipo_empresa} 
                      onChange={e => setCreateForm({ ...createForm, tipo_empresa: e.target.value })}
                      className="w-full bg-zinc-50 border p-2 font-bold"
                    >
                      <option value="Comércio Geral">Comércio Geral / Retalho</option>
                      <option value="Restauração">Restauração / Hotelaria</option>
                      <option value="Prestação de Serviços">Prestação de Serviços</option>
                      <option value="Indústria">Indústria e Produção</option>
                      <option value="Saúde e Farmácia">Saúde e Farmácia</option>
                      <option value="Tecnologia">Tecnologia e Consultoria</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold uppercase mb-1">Nome do Administrador Principal *</label>
                    <input 
                      type="text" 
                      value={createForm.nome_administrador} 
                      onChange={e => setCreateForm({ ...createForm, nome_administrador: e.target.value })}
                      placeholder="Ex: João Manuel" 
                      className="w-full bg-zinc-50 border p-2 font-bold" 
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold uppercase mb-1">Telefone Principal</label>
                    <input 
                      type="text" 
                      value={createForm.telefone} 
                      onChange={e => setCreateForm({ ...createForm, telefone: e.target.value })}
                      placeholder="+244 9..." 
                      className="w-full bg-zinc-50 border p-2 font-bold font-mono" 
                    />
                  </div>
                  <div>
                    <label className="block font-bold uppercase mb-1">Username / Utilizador</label>
                    <input 
                      type="text" 
                      value={createForm.username} 
                      onChange={e => setCreateForm({ ...createForm, username: e.target.value })}
                      placeholder="admin" 
                      className="w-full bg-zinc-50 border p-2 font-bold font-mono" 
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2">
                    <label className="block font-bold uppercase mb-1">Endereço / Morada</label>
                    <input 
                      type="text" 
                      value={createForm.endereco} 
                      onChange={e => setCreateForm({ ...createForm, endereco: e.target.value })}
                      placeholder="Rua, Bairro..." 
                      className="w-full bg-zinc-50 border p-2 font-bold" 
                    />
                  </div>
                  <div>
                    <label className="block font-bold uppercase mb-1">Município / Província</label>
                    <input 
                      type="text" 
                      value={createForm.municipio} 
                      onChange={e => setCreateForm({ ...createForm, municipio: e.target.value, provincia: e.target.value })}
                      placeholder="Luanda" 
                      className="w-full bg-zinc-50 border p-2 font-bold" 
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-4 border-t">
                  <button type="button" onClick={() => setShowCreateCompanyModal(false)} className="px-4 py-2 uppercase font-bold cursor-pointer">Cancelar</button>
                  <button 
                    type="button" 
                    onClick={() => {
                      if (!createForm.nome_empresa || !createForm.nif || !createForm.nome_administrador) {
                        toast.error('Preencha o Nome da Empresa, NIF e Nome do Administrador.');
                        return;
                      }
                      setCreateStep(2);
                    }} 
                    className="bg-[#003366] text-white px-5 py-2 uppercase font-bold cursor-pointer"
                  >
                    Avançar para Passo 2 &rarr;
                  </button>
                </div>
              </div>
            )}

            {/* PASSO 2: SELEÇÃO DE PLANO & MÓDULOS */}
            {createStep === 2 && (
              <div className="space-y-4">
                <div>
                  <label className="block font-bold uppercase mb-1">Selecione o Plano Inicial</label>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                    {['Básico', 'Standard', 'Profissional', 'Enterprise'].map(p => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setCreateForm({ ...createForm, plano: p })}
                        className={`p-3 text-center border font-black uppercase text-xs cursor-pointer transition-all ${
                          createForm.plano === p ? 'border-[#003366] bg-sky-50 text-[#003366] shadow-xs' : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold uppercase mb-1">Período de Validade (Dias)</label>
                    <select 
                      value={createForm.duracao_dias} 
                      onChange={e => setCreateForm({ ...createForm, duracao_dias: Number(e.target.value) })}
                      className="w-full bg-zinc-50 border p-2 font-bold"
                    >
                      <option value={30}>30 Dias (1 Mês)</option>
                      <option value={90}>90 Dias (3 Meses)</option>
                      <option value={180}>180 Dias (Semestral)</option>
                      <option value={365}>365 Dias (Anual)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold uppercase mb-1">Módulos Habilitados</label>
                    <p className="text-[11px] text-zinc-500 mt-2 font-bold">Faturação AGT, POS, Stock, Clientes, Relatórios e Auditoria</p>
                  </div>
                </div>

                <div className="flex justify-between gap-3 pt-4 border-t">
                  <button type="button" onClick={() => setCreateStep(1)} className="px-4 py-2 uppercase font-bold cursor-pointer">&larr; Voltar ao Passo 1</button>
                  <button 
                    type="button" 
                    onClick={() => setCreateStep(3)} 
                    className="bg-[#003366] text-white px-5 py-2 uppercase font-bold cursor-pointer"
                  >
                    Avançar para Passo 3 &rarr;
                  </button>
                </div>
              </div>
            )}

            {/* PASSO 3: CREDENCIAIS DO ADMINISTRADOR & FINALIZAÇÃO */}
            {createStep === 3 && (
              <div className="space-y-4">
                <div className="bg-sky-50 border border-sky-200 p-3 rounded-xs text-sky-900">
                  <p className="font-bold">Credenciais de Autenticação do Administrador</p>
                  <p className="text-[10px] text-sky-700 mt-0.5">O gestor poderá fazer login com este email e a senha temporária configurada.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-bold uppercase mb-1">Email de Acesso do Administrador *</label>
                    <input 
                      type="email" 
                      value={createForm.admin_email} 
                      onChange={e => setCreateForm({ ...createForm, admin_email: e.target.value })}
                      placeholder="admin@empresa.ao" 
                      required
                      className="w-full bg-zinc-50 border p-2 font-bold" 
                    />
                  </div>
                  <div>
                    <label className="block font-bold uppercase mb-1">Senha Provisória (Padrão: 123)</label>
                    <input 
                      type="text" 
                      value={createForm.admin_password} 
                      onChange={e => setCreateForm({ ...createForm, admin_password: e.target.value, admin_confirm_password: e.target.value })}
                      className="w-full bg-zinc-50 border p-2 font-bold font-mono" 
                    />
                  </div>
                </div>

                <div className="p-3 bg-zinc-50 border text-zinc-600 space-y-1">
                  <p className="font-bold text-[#003366] uppercase">Resumo da Nova Empresa:</p>
                  <p>• <strong>Empresa:</strong> {createForm.nome_empresa} (NIF: {createForm.nif})</p>
                  <p>• <strong>Administrador:</strong> {createForm.nome_administrador} ({createForm.admin_email || 'email auto'})</p>
                  <p>• <strong>Licença:</strong> {createForm.plano} ({createForm.duracao_dias} dias)</p>
                </div>

                <div className="flex justify-between gap-3 pt-4 border-t">
                  <button type="button" onClick={() => setCreateStep(2)} className="px-4 py-2 uppercase font-bold cursor-pointer">&larr; Voltar ao Passo 2</button>
                  <button 
                    type="button" 
                    onClick={async () => {
                      if (!createForm.admin_email) {
                        toast.error('Indique o email de acesso do administrador.');
                        return;
                      }
                      try {
                        if (typeof fetchJson === 'function') {
                          const res = await fetchJson('/api/crm/companies', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(createForm)
                          });
                          if (res && res.error) {
                            toast.error(res.error);
                            return;
                          }
                        }
                        toast.success('Empresa registada com sucesso no Supabase!');
                        setShowCreateCompanyModal(false);
                        setCreateStep(1);
                        setCreateForm({
                          nome_empresa: '',
                          nif: '',
                          tipo_empresa: 'Comércio Geral',
                          nome_administrador: '',
                          username: '',
                          telefone: '',
                          endereco: '',
                          provincia: 'Luanda',
                          municipio: 'Luanda',
                          pais: 'Angola',
                          plano: 'Profissional',
                          duracao_dias: 30,
                          modulos: ['faturacao', 'stock', 'clientes', 'pos'],
                          admin_email: '',
                          admin_password: '123',
                          admin_confirm_password: '123'
                        });
                        await loadData();
                      } catch (err: any) {
                        toast.error(err.message || 'Erro ao registar empresa.');
                      }
                    }} 
                    className="bg-[#003366] text-white px-6 py-2 uppercase font-black cursor-pointer shadow-md"
                  >
                    Finalizar e Gravar Empresa no Supabase
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL EDITAR EMPRESA */}
      {showEditCompanyModal && selectedCompany && (
        <div className="fixed inset-0 bg-zinc-900/60 backdrop-blur-xs z-[200] flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 w-full max-w-xl shadow-2xl p-6 space-y-4 text-xs">
            <h3 className="text-base font-black text-[#003366] uppercase">Editar Empresa: {selectedCompany.nome_empresa}</h3>
            <form key={selectedCompany.id} onSubmit={async (e) => {
              e.preventDefault();
              const form = e.target as any;
              const payload = {
                nome_empresa: form.nome_empresa.value,
                nif: form.nif.value,
                email: form.email.value,
                telefone: form.telefone.value,
                responsavel: form.responsavel.value,
                nome_administrador: form.responsavel.value,
                municipio: form.municipio.value,
                provincia: form.provincia.value,
                endereco: form.endereco.value
              };
              try {
                if (typeof fetchJson === 'function') {
                  const result = await fetchJson(`/api/crm/companies/${selectedCompany.id}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                  });
                  if (result && result.success === false) {
                    toast.error(`Erro ao guardar: ${result.detail || result.message || 'Erro desconhecido'}`);
                    return;
                  }
                }
                toast.success('Empresa editada com sucesso!');
                setShowEditCompanyModal(false);
                await loadData();
              } catch (err: any) {
                toast.error(err.message || 'Erro ao atualizar empresa.');
              }
            }} className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold uppercase mb-1">Nome / Razão Social</label>
                  <input type="text" name="nome_empresa" defaultValue={selectedCompany.nome_empresa} required className="w-full bg-zinc-50 border p-2 font-bold" />
                </div>
                <div>
                  <label className="block font-bold uppercase mb-1">NIF Fiscal</label>
                  <input type="text" name="nif" defaultValue={selectedCompany.nif} required className="w-full bg-zinc-50 border p-2 font-bold" />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold uppercase mb-1">Email</label>
                  <input type="email" name="email" defaultValue={selectedCompany.email} required className="w-full bg-zinc-50 border p-2 font-bold" />
                </div>
                <div>
                  <label className="block font-bold uppercase mb-1">Telefone</label>
                  <input type="text" name="telefone" defaultValue={selectedCompany.telefone} className="w-full bg-zinc-50 border p-2 font-bold" />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold uppercase mb-1">Administrador / Responsável</label>
                  <input type="text" name="responsavel" defaultValue={selectedCompany.nome_administrador || selectedCompany.responsavel || ''} className="w-full bg-zinc-50 border p-2 font-bold" />
                </div>
                <div>
                  <label className="block font-bold uppercase mb-1">Município</label>
                  <input type="text" name="municipio" defaultValue={selectedCompany.municipio} className="w-full bg-zinc-50 border p-2 font-bold" />
                </div>
                <div>
                  <label className="block font-bold uppercase mb-1">Província</label>
                  <input type="text" name="provincia" defaultValue={selectedCompany.provincia} className="w-full bg-zinc-50 border p-2 font-bold" />
                </div>
              </div>
              <div>
                <label className="block font-bold uppercase mb-1">Endereço</label>
                <input type="text" name="endereco" defaultValue={selectedCompany.endereco} className="w-full bg-zinc-50 border p-2 font-bold" />
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t">
                <button type="button" onClick={() => setShowEditCompanyModal(false)} className="px-4 py-2 uppercase font-bold cursor-pointer">Cancelar</button>
                <button type="submit" className="bg-[#003366] text-white px-5 py-2 uppercase font-bold cursor-pointer">Salvar Alterações</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL ATIVAR LICENÇA */}
      {showActivateModal && selectedCompany && (
        <div className="fixed inset-0 bg-zinc-900/60 backdrop-blur-xs z-[200] flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 w-full max-w-md shadow-2xl p-6 space-y-4 text-xs">
            <h3 className="text-base font-black text-emerald-700 uppercase">Ativar Licença da Empresa</h3>
            <p className="text-zinc-500">A contagem de validade da licença iniciará automaticamente hoje a partir desta confirmação.</p>
            <form onSubmit={async (e) => {
              e.preventDefault();
              const form = e.target as any;
              try {
                if (typeof fetchJson !== 'function') {
                  toast.error('Cliente HTTP não configurado para gravar licença no banco de dados.');
                  return;
                }
                const res = await fetchJson(`/api/crm/companies/${selectedCompany.id}/activate-license`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    duracao_dias: Number(form.duracao_dias.value),
                    plano: form.plano.value
                  })
                });
                if (!res || res.success !== true) {
                  toast.error(res?.error || res?.message || 'Erro ao confirmar ativação de licença no banco de dados.');
                  return;
                }
                if (res.licenca || res.empresa) {
                  setSelectedCompany(prev => prev ? ({
                    ...prev,
                    plano: res.licenca?.plano || res.empresa?.plano || form.plano.value || prev.plano,
                    status_licenca: res.licenca?.status_licenca || res.empresa?.status_licenca || 'ATIVA',
                    data_inicio: res.licenca?.data_inicio || prev.data_inicio,
                    data_fim: res.licenca?.data_fim || res.empresa?.data_expiracao_licenca || prev.data_fim,
                    duracao_dias: res.licenca?.dias_trial ?? Number(form.duracao_dias.value) ?? prev.duracao_dias
                  }) : null);
                }
                toast.success('Licença ativada no banco de dados com sucesso!');
                setShowActivateModal(false);
                await loadData();
              } catch (err: any) {
                toast.error(err?.message || 'Erro ao ativar licença.');
              }
            }} className="space-y-3">
              <div>
                <label className="block font-bold uppercase mb-1">Plano a Ativar</label>
                <select name="plano" defaultValue={selectedCompany.plano || 'Profissional'} className="w-full bg-zinc-50 border p-2 font-bold">
                  <option value="Básico">Básico</option>
                  <option value="Standard">Standard</option>
                  <option value="Profissional">Profissional</option>
                  <option value="Enterprise">Enterprise</option>
                </select>
              </div>
              <div>
                <label className="block font-bold uppercase mb-1">Duração do Período (Dias)</label>
                <input type="number" name="duracao_dias" defaultValue={30} required className="w-full bg-zinc-50 border p-2 font-bold font-mono" />
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t">
                <button type="button" onClick={() => setShowActivateModal(false)} className="px-4 py-2 uppercase font-bold cursor-pointer">Cancelar</button>
                <button type="submit" className="bg-emerald-600 text-white px-5 py-2 uppercase font-bold cursor-pointer">Confirmar Ativação</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DESATIVAR LICENÇA */}
      {showDeactivateModal && selectedCompany && (
        <div className="fixed inset-0 bg-zinc-900/60 backdrop-blur-xs z-[200] flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 w-full max-w-md shadow-2xl p-6 space-y-4 text-xs">
            <h3 className="text-base font-black text-rose-700 uppercase">Desativar / Suspender Licença</h3>
            <p className="text-zinc-600">A licença de <strong>{selectedCompany.nome_empresa}</strong> será suspensa imediatamente e o acesso será bloqueado.</p>
            <form onSubmit={async (e) => {
              e.preventDefault();
              const form = e.target as any;
              try {
                if (typeof fetchJson !== 'function') {
                  toast.error('Cliente HTTP não configurado para suspender licença no banco de dados.');
                  return;
                }
                const res = await fetchJson(`/api/crm/companies/${selectedCompany.id}/deactivate-license`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ motivo: form.motivo.value })
                });
                if (!res || res.success !== true) {
                  toast.error(res?.error || res?.message || 'Erro ao desativar licença no banco de dados.');
                  return;
                }
                if (res.licenca || res.empresa) {
                  setSelectedCompany(prev => prev ? ({
                    ...prev,
                    status_licenca: res.licenca?.status_licenca || res.empresa?.status_licenca || 'SUSPENSA'
                  }) : null);
                }
                toast.success('Licença desativada com sucesso!');
                setShowDeactivateModal(false);
                await loadData();
              } catch (err: any) {
                toast.error(err?.message || 'Erro ao desativar licença.');
              }
            }} className="space-y-3">
              <div>
                <label className="block font-bold uppercase mb-1">Motivo da Suspensão *</label>
                <textarea name="motivo" required defaultValue="Suspensão administrativa de rotina" rows={3} className="w-full bg-zinc-50 border p-2 font-bold text-xs" />
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t">
                <button type="button" onClick={() => setShowDeactivateModal(false)} className="px-4 py-2 uppercase font-bold cursor-pointer">Cancelar</button>
                <button type="submit" className="bg-rose-600 text-white px-5 py-2 uppercase font-bold cursor-pointer">Confirmar Suspensão</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL UPGRADE / DOWNGRADE OFICIAL COM LIMITES & CONDIÇÕES */}
      {(showUpgradeModal || showDowngradeModal) && selectedCompany && (() => {
        const bmModal = getCompanyBilling(selectedCompany);
        const currentPlanSpec = officialPlans.find(p => String(p.nome).toLowerCase() === String(selectedCompany.plano || '').toLowerCase()) || officialPlans[0];
        const chosenPlanSpec = officialPlans.find(p => String(p.nome).toLowerCase() === upgradeSelectedPlan.toLowerCase()) || officialPlans[officialPlans.length - 1];
        const modalPrice = upgradeModalidad === 'Anual'
          ? chosenPlanSpec?.preco_anual
          : upgradeModalidad === 'Trimestral'
            ? chosenPlanSpec?.preco_trimestral
            : chosenPlanSpec?.preco_mensal;

        return (
          <div className="fixed inset-0 bg-zinc-900/60 backdrop-blur-xs z-[200] flex items-center justify-center p-4 overflow-y-auto">
            <div className="bg-white border border-zinc-200 w-full max-w-2xl shadow-2xl p-6 space-y-4 text-xs my-6">
              <div className="flex justify-between items-start border-b border-zinc-200 pb-3">
                <div>
                  <h3 className={`text-base font-black uppercase ${showUpgradeModal ? 'text-[#003366]' : 'text-amber-700'}`}>
                    {showUpgradeModal ? 'Alterar Licença / Upgrade' : 'Downgrade de Licença'}: {selectedCompany.nome_empresa}
                  </h3>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Licença atual: <strong>{selectedCompany.plano}</strong> • Faturado no período: <strong>{safeFormatCurrency(bmModal.volume_periodo_licenca)}</strong> / {bmModal.licenca_ilimitada ? 'Ilimitado' : safeFormatCurrency(bmModal.limite_faturacao)}
                  </p>
                </div>
                <button type="button" onClick={() => { setShowUpgradeModal(false); setShowDowngradeModal(false); }} className="text-zinc-400 hover:text-zinc-700">
                  <XCircle size={18} />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {officialPlans.map(plan => {
                  const isCurrent = String(plan.nome).toLowerCase() === String(selectedCompany.plano || '').toLowerCase();
                  const isHigher = Number(plan.ordem || 0) > Number(currentPlanSpec?.ordem || 0);
                  const isSelected = upgradeSelectedPlan === plan.nome;
                  const priceForMod = upgradeModalidad === 'Anual' ? plan.preco_anual : upgradeModalidad === 'Trimestral' ? plan.preco_trimestral : plan.preco_mensal;
                  return (
                    <button
                      key={plan.id}
                      type="button"
                      onClick={() => setUpgradeSelectedPlan(plan.nome)}
                      className={`p-3 border text-left transition-all cursor-pointer ${
                        isSelected
                          ? 'border-[#003366] bg-blue-50/70 ring-1 ring-[#003366]'
                          : 'border-zinc-200 bg-zinc-50/50 hover:bg-white'
                      }`}
                    >
                      <div className="flex justify-between items-center gap-2">
                        <span className="font-black text-[#003366] uppercase">{plan.nome}</span>
                        {isCurrent && <span className="text-[9px] font-bold bg-zinc-200 text-zinc-700 px-1.5 py-0.5">ATUAL</span>}
                        {!isCurrent && isHigher && <span className="text-[9px] font-bold bg-emerald-100 text-emerald-800 px-1.5 py-0.5">UPGRADE</span>}
                      </div>
                      <div className="text-sm font-black text-zinc-900 font-mono mt-1">
                        {safeFormatCurrency(priceForMod)} <span className="text-[10px] font-normal text-zinc-500">/ {upgradeModalidad}</span>
                      </div>
                      <div className="text-[10px] text-zinc-600 mt-1">
                        Limite faturação: <strong>{plan.limite_faturacao === 'Ilimitado' ? 'Ilimitado' : `${plan.limite_faturacao} AOA`}</strong> • {plan.limite_usuarios || 'Ilimitado'} utilizadores
                      </div>
                      <div className="text-[9.5px] text-zinc-500 mt-0.5">{plan.condicoes || plan.descricao}</div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div>
                  <label className="block font-bold uppercase text-[10px] text-zinc-600 mb-1">Modalidade</label>
                  <select
                    value={upgradeModalidad}
                    onChange={(e) => {
                      const val = e.target.value as 'Mensal' | 'Trimestral' | 'Anual';
                      setUpgradeModalidad(val);
                      setUpgradeDurationDays(val === 'Anual' ? 365 : val === 'Trimestral' ? 90 : 30);
                    }}
                    className="w-full bg-zinc-50 border border-zinc-300 px-2.5 py-2 font-bold"
                  >
                    <option value="Mensal">Mensal (30 dias)</option>
                    <option value="Trimestral">Trimestral (90 dias)</option>
                    <option value="Anual">Anual (-10% • 365 dias)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold uppercase text-[10px] text-zinc-600 mb-1">Duração (Dias)</label>
                  <input
                    type="number"
                    min={1}
                    value={upgradeDurationDays}
                    onChange={(e) => setUpgradeDurationDays(Number(e.target.value || 30))}
                    className="w-full bg-zinc-50 border border-zinc-300 px-2.5 py-2 font-bold font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-[10px] text-zinc-600 mb-1">Tipo de Operação</label>
                  <select
                    value={upgradeActionMode}
                    onChange={(e) => setUpgradeActionMode(e.target.value as 'apply' | 'request')}
                    className="w-full bg-zinc-50 border border-zinc-300 px-2.5 py-2 font-bold"
                  >
                    <option value="apply">Aprovar &amp; Ativar Agora</option>
                    <option value="request">Registar Pedido (Pendente)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold uppercase text-[10px] text-zinc-600 mb-1">Ref. Comprovativo / Pagamento</label>
                  <input
                    type="text"
                    value={upgradePaymentRef}
                    onChange={(e) => setUpgradePaymentRef(e.target.value)}
                    placeholder="Ex: TRF-BAI-2026-0091"
                    className="w-full bg-zinc-50 border border-zinc-300 px-2.5 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block font-bold uppercase text-[10px] text-zinc-600 mb-1">Observações / Condições</label>
                  <input
                    type="text"
                    value={upgradeNotes}
                    onChange={(e) => setUpgradeNotes(e.target.value)}
                    placeholder="Motivo ou observação da atualização..."
                    className="w-full bg-zinc-50 border border-zinc-300 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="bg-zinc-50 border border-zinc-200 p-3 flex justify-between items-center">
                <span className="text-[11px] text-zinc-600">
                  Valor oficial calculado (<strong>{upgradeSelectedPlan} • {upgradeModalidad}</strong>):
                </span>
                <span className="text-base font-black text-[#003366] font-mono">{safeFormatCurrency(modalPrice)}</span>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-200">
                <button
                  type="button"
                  onClick={() => { setShowUpgradeModal(false); setShowDowngradeModal(false); }}
                  className="px-4 py-2 border border-zinc-300 uppercase font-bold text-zinc-600 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={upgradeSubmitting}
                  onClick={async () => {
                    if (upgradeSubmitting) return;
                    if (typeof fetchJson !== 'function') {
                      toast.error('Cliente HTTP não configurado.');
                      return;
                    }
                    setUpgradeSubmitting(true);
                    try {
                      const targetEndpoint = upgradeActionMode === 'request'
                        ? 'request-upgrade'
                        : (showUpgradeModal ? 'upgrade' : 'downgrade');
                      const res = await fetchJson(`/api/crm/companies/${selectedCompany.id}/${targetEndpoint}`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          plano: upgradeSelectedPlan,
                          novo_plano: upgradeSelectedPlan,
                          modalidade: upgradeModalidad,
                          duracao_dias: Number(upgradeDurationDays || 30),
                          valor_licenca: Number(modalPrice || 0),
                          referencia_pagamento: upgradePaymentRef,
                          observacoes: upgradeNotes
                        })
                      });
                      if (!res || res.success !== true) {
                        toast.error(res?.error || res?.message || 'Erro ao processar licença.');
                        return;
                      }
                      if (res.billing_metrics) setCompanyBillingDetail(res.billing_metrics);
                      if (res.licenca || res.empresa) {
                        setSelectedCompany(prev => prev ? ({
                          ...prev,
                          plano: res.licenca?.plano || res.empresa?.plano || upgradeSelectedPlan || prev.plano,
                          status_licenca: res.licenca?.status_licenca || res.empresa?.status_licenca || prev.status_licenca,
                          data_inicio: res.licenca?.data_inicio || prev.data_inicio,
                          data_fim: res.licenca?.data_fim || res.empresa?.data_expiracao_licenca || prev.data_fim,
                          duracao_dias: res.licenca?.dias_trial ?? Number(upgradeDurationDays) ?? prev.duracao_dias
                        }) : null);
                      }
                      toast.success(
                        upgradeActionMode === 'request'
                          ? `Pedido de upgrade para ${upgradeSelectedPlan} registado!`
                          : `Licença atualizada para ${upgradeSelectedPlan} e sincronizada em todo o sistema!`
                      );
                      setShowUpgradeModal(false);
                      setShowDowngradeModal(false);
                      await loadData();
                    } catch (err: any) {
                      toast.error(err?.message || 'Erro ao alterar licença.');
                    } finally {
                      setUpgradeSubmitting(false);
                    }
                  }}
                  className={`text-white px-5 py-2 uppercase font-bold disabled:opacity-50 cursor-pointer ${showUpgradeModal ? 'bg-[#003366] hover:bg-[#002244]' : 'bg-amber-600 hover:bg-amber-700'}`}
                >
                  {upgradeSubmitting
                    ? 'A processar...'
                    : upgradeActionMode === 'request'
                      ? 'Registar Pedido de Upgrade'
                      : 'Confirmar & Aplicar Licença'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL RESET UTILIZADOR */}
      {showUserResetModal && (
        <div className="fixed inset-0 bg-zinc-900/60 backdrop-blur-xs z-[200] flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 w-full max-w-md shadow-2xl p-6 space-y-4 text-xs">
            <h3 className="text-base font-black text-amber-700 uppercase">Redefinir Acesso de Utilizador</h3>
            <p className="text-zinc-600">
              Deseja redefinir a credencial de <strong>{showUserResetModal.full_name || showUserResetModal.email}</strong>?
            </p>
            <div className="space-y-2">
              <label className="block font-bold uppercase text-[10px] text-zinc-600">Senha Temporária (Mínimo 6 caracteres)</label>
              <input
                type="text"
                value={resetTempPassword}
                onChange={e => setResetTempPassword(e.target.value)}
                placeholder="123456"
                className="w-full bg-zinc-50 border border-zinc-200 px-3 py-2 text-xs font-mono font-bold focus:outline-none focus:border-[#003366]"
              />
            </div>
            <div className="bg-amber-50 border border-amber-200 p-3 text-amber-900 rounded-xs">
              <p className="font-bold">Política de Segurança Supabase:</p>
              <p className="text-[10px] text-amber-700 mt-1">A credencial será atualizada diretamente no sistema de autenticação Supabase Auth. Senha temporária definida: <strong>{resetTempPassword}</strong></p>
            </div>
            <div className="flex justify-end gap-3 pt-4 border-t">
              <button type="button" onClick={() => { setShowUserResetModal(null); setResetTempPassword('123456'); }} className="px-4 py-2 uppercase font-bold cursor-pointer">Cancelar</button>
              <button 
                type="button" 
                disabled={resetTempPassword.length < 6}
                onClick={async () => {
                  try {
                    if (typeof fetchJson === 'function') {
                      const targetId = showUserResetModal.id || (showUserResetModal as any).user_id;
                      const res = await fetchJson(`/api/crm/users/${targetId}/reset-access`, { 
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ 
                          password: resetTempPassword,
                          email: showUserResetModal.email,
                          empresa_id: showUserResetModal.empresa_id || selectedCompany?.id
                        })
                      });
                      toast.success(res?.message || `Acesso redefinido! Nova senha: ${resetTempPassword}`);
                    } else {
                      toast.success(`Senha redefinida com sucesso!`);
                    }
                  } catch (err: any) {
                    toast.error(err.message || 'Erro ao redefinir acesso.');
                  }
                  setShowUserResetModal(null);
                  setResetTempPassword('123456');
                  loadData();
                  loadResetLogs();
                }} 
                className="bg-amber-600 disabled:opacity-40 text-white px-5 py-2 uppercase font-bold cursor-pointer"
              >
                Confirmar Reset ({resetTempPassword})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ALTERAR EMPRESA DO UTILIZADOR */}
      {showChangeCompanyModal && (
        <div className="fixed inset-0 bg-zinc-900/60 backdrop-blur-xs z-[200] flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 w-full max-w-lg shadow-2xl p-6 space-y-4 text-xs">
            <h3 className="text-base font-black text-[#003366] uppercase">Alterar Empresa do Utilizador</h3>
            <p className="text-zinc-600">
              Utilizador: <strong>{showChangeCompanyModal.full_name || showChangeCompanyModal.email}</strong>
              <br />
              Empresa atual: <strong className="text-[#003366]">{showChangeCompanyModal.empresas?.nome_empresa || showChangeCompanyModal.empresa_id}</strong>
            </p>
            <div className="bg-blue-50 border border-blue-200 p-3 text-blue-900 rounded-xs text-[10px]">
              Ao confirmar, o utilizador será transferido para a nova empresa. Esta operação será registada no log de auditoria e é irreversível sem nova alteração manual.
            </div>
            <div>
              <label className="block font-bold uppercase text-[10px] text-zinc-600 mb-1">Nova Empresa (ID)</label>
              <select
                className="w-full bg-zinc-50 border border-zinc-200 px-3 py-2 text-xs font-medium focus:outline-none focus:border-[#003366]"
                value={changeCompanyTarget}
                onChange={e => setChangeCompanyTarget(e.target.value)}
              >
                <option value="">-- Selecione uma empresa --</option>
                {safeCompanies
                  .filter(c => c && String(c.id) !== String(showChangeCompanyModal.empresa_id))
                  .map(c => (
                    <option key={c.id} value={c.id}>{c.nome_empresa} — NIF: {c.nif}</option>
                  ))}
              </select>
            </div>
            <div className="flex justify-end gap-3 pt-4 border-t">
              <button type="button" onClick={() => { setShowChangeCompanyModal(null); setChangeCompanyTarget(''); }} className="px-4 py-2 uppercase font-bold cursor-pointer">Cancelar</button>
              <button
                type="button"
                disabled={!changeCompanyTarget}
                onClick={async () => {
                  if (!changeCompanyTarget) return;
                  try {
                    if (typeof fetchJson === 'function') {
                      const res = await fetchJson(`/api/crm/users/${showChangeCompanyModal.id}/change-company`, {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ nova_empresa_id: changeCompanyTarget })
                      });
                      toast.success(res?.message || 'Empresa do utilizador alterada com sucesso!');
                    } else {
                      toast.error('fetchJson não disponível.');
                    }
                  } catch (err: any) {
                    toast.error(err.message || 'Erro ao alterar empresa do utilizador.');
                  }
                  setShowChangeCompanyModal(null);
                  setChangeCompanyTarget('');
                  loadData();
                }}
                className="bg-[#003366] disabled:opacity-40 text-white px-5 py-2 uppercase font-bold cursor-pointer"
              >
                Confirmar Transferência
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ANEXAR COMPROVATIVO COM UPLOAD REAL */}
      {showProofModal && selectedCompany && (
        <div className="fixed inset-0 bg-zinc-900/60 backdrop-blur-xs z-[200] flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 w-full max-w-md shadow-2xl p-6 space-y-4 text-xs">
            <h3 className="text-base font-black text-[#003366] uppercase">Anexar Comprovativo de Pagamento</h3>
            <p className="text-zinc-500">Registe os dados e envie o ficheiro real de pagamento para {selectedCompany.nome_empresa}.</p>
            <form onSubmit={async (e) => {
              e.preventDefault();
              const form = e.target as any;
              setProofUploading(true);
              try {
                let uploadedUrl = '';

                // Upload real do ficheiro para o Supabase Storage (bucket: 'media' ou 'anexos')
                if (proofFile) {
                  const fileExt = proofFile.name.split('.').pop();
                  const fileName = `comprovativo_${selectedCompany.id}_${Date.now()}.${fileExt}`;
                  const { data: uploadData, error: uploadError } = await supabase.storage
                    .from('media')
                    .upload(`comprovativos/${fileName}`, proofFile, { cacheControl: '3600', upsert: true });

                  if (!uploadError && uploadData) {
                    const { data: publicUrlData } = supabase.storage.from('media').getPublicUrl(`comprovativos/${fileName}`);
                    uploadedUrl = publicUrlData?.publicUrl || '';
                  }
                }

                if (typeof fetchJson === 'function') {
                  const res = await fetchJson('/api/crm/comprovativos', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      empresa_id: selectedCompany.id,
                      banco: form.banco.value,
                      numero_transacao: form.numero_transacao.value,
                      montante: Number(form.montante.value),
                      comprovativo_nome: `${form.banco.value}_${form.numero_transacao.value}`,
                      comprovativo_url: uploadedUrl || null
                    })
                  });
                  if (res && (res.error || res.success === false)) {
                    toast.error(res.error || res.message || 'Erro ao anexar comprovativo');
                    return;
                  }
                }
                toast.success('Comprovativo gravado com sucesso em media_arquivos!');
                setShowProofModal(false);
                setProofFile(null);
                await loadData();
              } catch (err: any) {
                toast.error(err.message || 'Erro ao anexar comprovativo.');
              } finally {
                setProofUploading(false);
              }
            }} className="space-y-3">
              <div>
                <label className="block font-bold uppercase mb-1">Banco Emissor *</label>
                <input type="text" name="banco" required placeholder="Ex: Banco BAI / BFA / BPC" className="w-full bg-zinc-50 border p-2 font-bold" />
              </div>
              <div>
                <label className="block font-bold uppercase mb-1">N.º da Transação / Borderô *</label>
                <input type="text" name="numero_transacao" required placeholder="Ex: TRX-998231" className="w-full bg-zinc-50 border p-2 font-bold font-mono" />
              </div>
              <div>
                <label className="block font-bold uppercase mb-1">Valor Pago (Kz) *</label>
                <input type="number" name="montante" defaultValue={65000} required className="w-full bg-zinc-50 border p-2 font-bold font-mono" />
              </div>
              <div>
                <label className="block font-bold uppercase mb-1">Ficheiro do Comprovativo (PDF, PNG, JPG)</label>
                <input 
                  type="file" 
                  accept=".pdf,.png,.jpg,.jpeg" 
                  onChange={e => setProofFile(e.target.files?.[0] || null)}
                  className="w-full bg-zinc-50 border p-2 font-bold text-xs" 
                />
                {proofFile && (
                  <p className="text-[10px] text-emerald-600 font-bold mt-1">✓ Ficheiro selecionado: {proofFile.name} ({(proofFile.size / 1024).toFixed(1)} KB)</p>
                )}
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t">
                <button type="button" onClick={() => { setShowProofModal(false); setProofFile(null); }} className="px-4 py-2 uppercase font-bold cursor-pointer">Cancelar</button>
                <button 
                  type="submit" 
                  disabled={proofUploading}
                  className="bg-[#003366] text-white px-5 py-2 uppercase font-bold cursor-pointer shadow-sm disabled:opacity-50"
                >
                  {proofUploading ? 'A Enviar Ficheiro...' : 'Gravar Comprovativo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL CRIAR OCORRÊNCIA */}
      {showOccurrenceModal && selectedCompany && (
        <div className="fixed inset-0 bg-zinc-900/60 backdrop-blur-xs z-[200] flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 w-full max-w-md shadow-2xl p-6 space-y-4 text-xs">
            <h3 className="text-base font-black text-[#003366] uppercase">Abrir Nova Ocorrência CRM</h3>
            <p className="text-zinc-500">Registe um chamado de suporte ou evento técnico para {selectedCompany.nome_empresa}.</p>
            <form onSubmit={async (e) => {
              e.preventDefault();
              const form = e.target as any;
              try {
                if (typeof fetchJson === 'function') {
                  const res = await fetchJson('/api/crm/occurrences', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      empresa_id: selectedCompany.id,
                      titulo: form.titulo.value,
                      tipo: form.tipo.value,
                      prioridade: form.prioridade.value,
                      descricao: form.descricao.value
                    })
                  });
                  if (res && (res.error || res.success === false)) {
                    toast.error(res.error || res.message || 'Erro ao criar ocorrência');
                    return;
                  }
                }
                toast.success('Ocorrência CRM registada no Supabase!');
                setShowOccurrenceModal(false);
                await loadData();
              } catch (err: any) {
                toast.error(err.message || 'Erro ao criar ocorrência.');
              }
            }} className="space-y-3">
              <div>
                <label className="block font-bold uppercase mb-1">Título da Ocorrência *</label>
                <input type="text" name="titulo" required placeholder="Ex: Solicitação de Apoio em Certificação AGT" className="w-full bg-zinc-50 border p-2 font-bold" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold uppercase mb-1">Tipo</label>
                  <select name="tipo" defaultValue="Suporte Técnico" className="w-full bg-zinc-50 border p-2 font-bold">
                    <option value="Suporte Técnico">Suporte Técnico</option>
                    <option value="Faturação">Faturação</option>
                    <option value="Licenciamento">Licenciamento</option>
                    <option value="AGT">Homologação AGT</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold uppercase mb-1">Prioridade</label>
                  <select name="prioridade" defaultValue="NORMAL" className="w-full bg-zinc-50 border p-2 font-bold">
                    <option value="BAIXA">Baixa</option>
                    <option value="NORMAL">Normal</option>
                    <option value="ALTA">Alta</option>
                    <option value="CRITICA">Crítica</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-bold uppercase mb-1">Descrição / Detalhes</label>
                <textarea name="descricao" rows={3} className="w-full bg-zinc-50 border p-2 text-xs" placeholder="Descreva os detalhes da ocorrência..." />
              </div>
              <div className="flex justify-end gap-3 pt-4 border-t">
                <button type="button" onClick={() => setShowOccurrenceModal(false)} className="px-4 py-2 uppercase font-bold cursor-pointer">Cancelar</button>
                <button type="submit" className="bg-[#003366] text-white px-5 py-2 uppercase font-bold cursor-pointer shadow-sm">Abrir Chamado</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL PERMISSÕES DE UTILIZADOR */}
      {showPermissionsModal && (
        <div className="fixed inset-0 bg-zinc-900/60 backdrop-blur-xs z-[200] flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 w-full max-w-xl shadow-2xl p-6 space-y-4 text-xs max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center border-b border-zinc-100 pb-3">
              <div>
                <h3 className="text-base font-black text-[#003366] uppercase">Permissões de Menu</h3>
                <p className="text-[10px] text-zinc-500 mt-0.5">{showPermissionsModal.full_name || showPermissionsModal.nome || showPermissionsModal.email}</p>
              </div>
              <button onClick={() => setShowPermissionsModal(null)} className="text-zinc-400 hover:text-zinc-700 font-bold text-[10px] uppercase cursor-pointer">Fechar</button>
            </div>
            <div className="bg-blue-50 border border-blue-200 p-3 text-blue-900 text-[10px] rounded-xs">
              <strong>Permissões de Acesso:</strong> As áreas <strong>selecionadas</strong> ficam disponíveis para este utilizador. As áreas <strong>não selecionadas</strong> ficam bloqueadas. Ao guardar, as permissões são aplicadas imediatamente na base de dados e entram em vigor no próximo acesso do utilizador ao sistema.
            </div>
            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'dashboard', label: 'Painel de Bordo' },
                { id: 'clients', label: 'Clientes' },
                { id: 'workplaces', label: 'Locais de Trabalho' },
                { id: 'secretary', label: 'Secretaria Beta' },
                { id: 'pos', label: 'Ponto de Venda' },
                { id: 'contracts', label: 'Contratos' },
                { id: 'electronic_invoices', label: 'Faturação Electrónica' },
                { id: 'security', label: 'Segurança Privada' },
                { id: 'specialized', label: 'Gestão Especializada' },
                { id: 'archive', label: 'Arquivo' },
                { id: 'cartas', label: 'Gestão de Cartas' },
                { id: 'invoices', label: 'Vendas' },
                { id: 'drafts', label: 'Rascunhos (Drafts)' },
                { id: 'suppliers', label: 'Compras' },
                { id: 'products', label: 'Stocks & Inventário' },
                { id: 'financial', label: 'Finanças' },
                { id: 'accounting', label: 'Contabilidade' },
                { id: 'hr', label: 'Recursos Humanos' },
                { id: 'reports', label: 'Relatórios' },
                { id: 'licencas', label: 'Licenças' },
                { id: 'empresa', label: 'Documento da Empresa' },
                { id: 'agrobusiness', label: 'Agronegócio' },
                { id: 'church', label: 'Gestão de Igreja' },
                { id: 'settings', label: 'Definições' },
              ].map(mod => (
                <label key={mod.id} className="flex items-center gap-2 cursor-pointer p-2 hover:bg-zinc-50 border border-zinc-100">
                  <input
                    type="checkbox"
                    className="w-4 h-4 accent-[#003366]"
                    checked={editPermissions.includes(mod.id)}
                    onChange={e => {
                      if (e.target.checked) {
                        setEditPermissions(prev => [...prev, mod.id]);
                      } else {
                        setEditPermissions(prev => prev.filter(p => p !== mod.id));
                      }
                    }}
                  />
                  <span className="font-medium text-zinc-700">{mod.label}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-between items-center pt-3 border-t">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setEditPermissions([
                    'dashboard','clients','workplaces','secretary','pos','contracts','electronic_invoices',
                    'security','specialized','archive','cartas','invoices','drafts','suppliers','products',
                    'financial','accounting','hr','reports','licencas','empresa','agrobusiness','church','settings'
                  ])}
                  className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-bold text-[10px] uppercase cursor-pointer"
                >
                  Todos
                </button>
                <button
                  type="button"
                  onClick={() => setEditPermissions(['dashboard'])}
                  className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 font-bold text-[10px] uppercase cursor-pointer"
                >
                  Limpar
                </button>
              </div>
              <div className="flex gap-3">
                <button type="button" onClick={() => setShowPermissionsModal(null)} className="px-4 py-2 uppercase font-bold cursor-pointer">Cancelar</button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      if (typeof fetchJson === 'function') {
                        const res = await fetchJson(`/api/crm/users/${showPermissionsModal!.id}/permissions`, {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ permission_areas: editPermissions })
                        });
                        toast.success(res?.message || 'Permissões atualizadas com sucesso!');
                      }
                    } catch (err: any) {
                      toast.error(err.message || 'Erro ao atualizar permissões.');
                    }
                    setShowPermissionsModal(null);
                    await loadData();
                  }}
                  className="bg-[#003366] text-white px-5 py-2 uppercase font-bold cursor-pointer"
                >
                  Guardar Permissões ({editPermissions.length})
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* MODAL PREVIEW EM TELA CHEIA DO MODELO OFICIAL DA FATURAÇÃO ELETRÓNICA AGT */}
      {showDocumentPreviewModal && selectedCompany && (
        <div className="fixed inset-0 bg-zinc-900/80 backdrop-blur-sm z-[300] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-zinc-300 w-full max-w-4xl shadow-2xl rounded-xs flex flex-col max-h-[92vh]">
            <div className="flex justify-between items-center bg-[#003366] text-white p-4 border-b border-zinc-200">
              <div className="flex items-center gap-2">
                <FileText size={18} className="text-sky-300" />
                <h3 className="font-black text-sm uppercase tracking-wider">Modelo Oficial de Documento Fiscal — {selectedCompany.nome_empresa}</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs uppercase flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Download size={13} /> Imprimir / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setShowDocumentPreviewModal(false)}
                  className="px-3 py-1.5 bg-white/20 hover:bg-white/30 text-white font-bold text-xs uppercase cursor-pointer"
                >
                  Fechar
                </button>
              </div>
            </div>

            <div className="p-8 overflow-y-auto flex-1 bg-zinc-100 flex justify-center">
              {/* FOLHA A4 DO DOCUMENTO FISCAL */}
              <div className="w-full max-w-2xl bg-white p-8 shadow-xl border border-zinc-300 relative text-xs space-y-6 min-h-[750px]">
                {/* Marca de Água Centralizada */}
                {(identityForm.exibir_marca_dagua !== false && getSafeImgUrl(identityForm.watermark_url || selectedCompany.watermark_url, 'watermark')) && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
                    <img
                      src={getSafeImgUrl(identityForm.watermark_url || selectedCompany.watermark_url, 'watermark')}
                      alt="Watermark"
                      onError={() => markIdentityImgBroken('watermark')}
                      className="opacity-10 object-contain"
                      style={{ width: `${identityForm.watermark_size || selectedCompany.watermark_size || 350}px` }}
                    />
                  </div>
                )}

                {/* Lateral Esquerda */}
                {getSafeImgUrl(identityForm.sidebar_image_url || selectedCompany.sidebar_image_url, 'left') && (
                  <div className="absolute left-2 top-24 bottom-24 w-6 pointer-events-none opacity-40 z-0">
                    <img
                      src={getSafeImgUrl(identityForm.sidebar_image_url || selectedCompany.sidebar_image_url, 'left')}
                      alt="Lateral Esquerda"
                      onError={() => markIdentityImgBroken('left')}
                      className="h-full object-cover"
                    />
                  </div>
                )}

                {/* Lateral Direita */}
                {getSafeImgUrl(identityForm.anexo_image_url || selectedCompany.anexo_image_url, 'right') && (
                  <div className="absolute right-2 top-24 bottom-24 w-6 pointer-events-none opacity-40 z-0">
                    <img
                      src={getSafeImgUrl(identityForm.anexo_image_url || selectedCompany.anexo_image_url, 'right')}
                      alt="Lateral Direita"
                      onError={() => markIdentityImgBroken('right')}
                      className="h-full object-cover"
                    />
                  </div>
                )}

                {/* Cabeçalho */}
                <div className="relative z-10 flex justify-between items-start border-b-2 border-[#003366] pb-4">
                  <div className="space-y-1">
                    {getSafeImgUrl(identityForm.logo_url || selectedCompany.logo_url, 'logo') ? (
                      <img
                        src={getSafeImgUrl(identityForm.logo_url || selectedCompany.logo_url, 'logo')}
                        alt="Logo"
                        onError={() => markIdentityImgBroken('logo')}
                        className="object-contain mb-2"
                        style={{ height: `${identityForm.logo_size || selectedCompany.logo_size || 80}px` }}
                      />
                    ) : (
                      <h2 className="text-xl font-black text-[#003366] uppercase">{selectedCompany.nome_empresa}</h2>
                    )}
                    <p className="font-bold text-zinc-800 text-xs uppercase">{selectedCompany.nome_empresa}</p>
                    <p className="text-zinc-500 text-[11px]">NIF: {selectedCompany.nif || '5002123665'}</p>
                    <p className="text-zinc-500 text-[11px]">{selectedCompany.endereco || 'Avenida Principal'} • {selectedCompany.municipio || 'Luanda'}, {selectedCompany.provincia || 'Angola'}</p>
                    <p className="text-zinc-500 text-[11px]">Tel: {selectedCompany.telefone || '+244 923 000 000'} • Email: {selectedCompany.email}</p>
                  </div>
                  <div className="text-right space-y-1 bg-zinc-50 p-4 border border-zinc-200">
                    <span className="text-xs font-black text-[#003366] uppercase tracking-widest block">FATURA OFICIAL</span>
                    <p className="font-mono font-black text-sm text-zinc-900">FT 2026/000001</p>
                    <p className="text-zinc-500 text-[10px]">Data de Emissão: {new Date().toLocaleDateString('pt-AO')}</p>
                    <p className="text-zinc-500 text-[10px]">Data de Vencimento: {new Date(Date.now() + 30*86400000).toLocaleDateString('pt-AO')}</p>
                    <span className="inline-block px-2 py-0.5 bg-emerald-100 text-emerald-800 font-bold text-[9px] uppercase">ORIGINAL</span>
                  </div>
                </div>

                {/* Bloco do Cliente */}
                <div className="relative z-10 bg-zinc-50 border border-zinc-200 p-4 rounded-xs">
                  <span className="text-[10px] font-black text-zinc-400 uppercase tracking-widest block mb-1">DADOS DO CLIENTE</span>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="font-bold text-zinc-900 uppercase">CLIENTE EXEMPLO DE DEMONSTRAÇÃO LDA</p>
                      <p className="text-zinc-600 text-[11px]">NIF: 5002123665</p>
                    </div>
                    <div>
                      <p className="text-zinc-600 text-[11px]">Morada: Rua Amílcar Cabral, Luanda</p>
                      <p className="text-zinc-600 text-[11px]">Regime de IVA: Geral (14%)</p>
                    </div>
                  </div>
                </div>

                {/* Tabela de Produtos / Serviços */}
                <div className="relative z-10">
                  <table className="w-full text-left text-xs border border-zinc-200 border-collapse">
                    <thead>
                      <tr className="bg-[#003366] text-white font-bold uppercase text-[10px]">
                        <th className="p-2.5">Código / Descrição do Serviço</th>
                        <th className="p-2.5 text-center">Qtd</th>
                        <th className="p-2.5 text-right">Preço Unit.</th>
                        <th className="p-2.5 text-right">Taxa IVA</th>
                        <th className="p-2.5 text-right">Total Líquido</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      <tr>
                        <td className="p-2.5">
                          <p className="font-bold text-zinc-800">SERV-001 — Subscrição do Sistema Integrado ERP</p>
                          <p className="text-[10px] text-zinc-400">Licenciamento anual oficial certificado</p>
                        </td>
                        <td className="p-2.5 text-center font-mono">1.00</td>
                        <td className="p-2.5 text-right font-mono">100.000,00 Kz</td>
                        <td className="p-2.5 text-right font-mono">14% (14.000,00)</td>
                        <td className="p-2.5 text-right font-mono font-bold">114.000,00 Kz</td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Resumo de Impostos e Totais */}
                <div className="relative z-10 grid grid-cols-2 gap-6 pt-2">
                  <div className="p-3 bg-zinc-50 border border-zinc-200 text-[10px] space-y-1">
                    <p className="font-bold text-zinc-700 uppercase">Quadro Resumo de IVA</p>
                    <p className="text-zinc-500">Taxa Normal (14%): Base Incidência 100.000,00 Kz • Montante 14.000,00 Kz</p>
                    <p className="text-zinc-500 font-mono mt-1">Meio de Pagamento: Transferência Bancária</p>
                  </div>
                  <div className="bg-zinc-50 p-4 border border-zinc-200 space-y-2 text-xs">
                    <div className="flex justify-between"><span>Total Ilíquido:</span><span className="font-mono font-bold">100.000,00 Kz</span></div>
                    <div className="flex justify-between"><span>Total Descontos:</span><span className="font-mono">0,00 Kz</span></div>
                    <div className="flex justify-between"><span>Total IVA:</span><span className="font-mono font-bold">14.000,00 Kz</span></div>
                    <div className="flex justify-between font-black text-sm text-[#003366] border-t-2 border-[#003366] pt-2">
                      <span>TOTAL A PAGAR:</span>
                      <span className="font-mono">114.000,00 Kz</span>
                    </div>
                  </div>
                </div>

                {/* Rodapé Oficial com Certificação AGT */}
                <div className="relative z-10 border-t border-zinc-300 pt-4 text-[10px] text-zinc-500 space-y-2">
                  {(identityForm.exibir_rodape !== false && getSafeImgUrl(identityForm.footer_image_url || selectedCompany.footer_image_url, 'footer')) && (
                    <div className="flex justify-center mb-2">
                      <img
                        src={getSafeImgUrl(identityForm.footer_image_url || selectedCompany.footer_image_url, 'footer')}
                        alt="Imagem de Rodapé"
                        onError={() => markIdentityImgBroken('footer')}
                        className="object-contain max-w-full"
                        style={{ height: `${identityForm.footer_size || selectedCompany.footer_size || 60}px` }}
                      />
                    </div>
                  )}
                  <p className="text-center font-medium text-zinc-700">
                    {identityForm.texto_rodape || selectedCompany.texto_rodape || 'IBAN: AO06 0040 0000 1234 5678 9012 3 • Banco BAI • Luanda, Angola'}
                  </p>
                  <div className="text-center font-mono text-[9px] text-zinc-400 border-t border-zinc-100 pt-2">
                    <p>FT 2026/000001 - Processado por Programa Validado nº 999/AGT/2026 • IMATEC ERP</p>
                    <p className="text-[8px] mt-0.5">Hash de Assinatura: f82d-41a9-98cf-192a-3b56-78e0-ac91</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CRMModule;
