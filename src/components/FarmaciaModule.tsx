import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Pill, AlertTriangle, Calendar, Settings, Plus, Wrench, FileText,
  Search, Shield, MapPin, ClipboardList, TrendingUp, Edit2, Trash2,
  X, CheckCircle2, RefreshCw, BarChart2, Download, Printer, ArrowRight,
  Activity, DollarSign, Package, AlertCircle, Clock, Users, Star, Eye,
  Navigation, Zap, ChevronDown, ChevronUp, FileCheck, Check, Filter,
  Layers, Upload, ArrowLeftRight, ShoppingCart, HelpCircle, HeartPulse,
  Crosshair, Truck, Tag, Lock, Unlock, Thermometer, Stethoscope, ShieldAlert, FileSpreadsheet
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import toast from 'react-hot-toast';
import { supabase } from '../lib/supabase';
import PharmacyServicesCards from './pharmacy/PharmacyServicesCards';
import { useAuth } from '../contexts/AuthContext';
import {
  exportSchoolExcel,
  exportSchoolPDF,
  printSchoolReportList,
  compressImageToDataUrl,
} from '../utils/schoolExport';

const API_BASE = ((import.meta as any)?.env?.VITE_API_URL || '').replace(/\/+$/, '');

async function farmaciaApiFetch(path: string, opts: RequestInit = {}) {
  const { data: { session } } = await supabase.auth.getSession();
  const token = session?.access_token;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(opts.headers as Record<string, string> || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...opts, headers });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  if (!res.ok) throw new Error(json?.error || json?.message || `HTTP ${res.status}`);
  return json;
}
import {
  FarmaciaMedicamento,
  FarmaciaLote,
  FarmaciaReceita,
  FarmaciaDispensacao,
  FarmaciaDevolucao,
  FarmaciaTransferencia,
  FarmaciaInventario,
  FarmaciaInventarioItem,
  FarmaciaConfiguracao,
  Client,
  Supplier,
  Product
} from '../types';

// ─── FORMATADORES ─────────────────────────────────────────────────────────────
const fmt = (v: number | undefined | null) =>
  Number(v || 0).toLocaleString('pt-AO', { style: 'currency', currency: 'AOA', minimumFractionDigits: 0, maximumFractionDigits: 0 });

const fmtNum = (v: number | undefined | null) =>
  Number(v || 0).toLocaleString('pt-PT');

// ─── CAMPOS DE FORMULÁRIO ───────────────────────────────────────────────────
const Field = ({ label, children, half }: { label: string; children: React.ReactNode; half?: boolean }) => (
  <div className={half ? 'col-span-1' : 'col-span-2'}>
    <label className="block text-[10px] font-black text-zinc-500 uppercase tracking-wider mb-1">{label}</label>
    {children}
  </div>
);

const Inp = ({ ...p }: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input
    {...p}
    className="w-full border border-zinc-300 bg-zinc-50 p-2 text-xs font-medium focus:outline-none focus:border-[#059669] focus:ring-1 focus:ring-[#059669]/20 transition-all"
  />
);

const Sel = ({ children, ...p }: React.SelectHTMLAttributes<HTMLSelectElement> & { children: React.ReactNode }) => (
  <select
    {...p}
    className="w-full border border-zinc-300 bg-zinc-50 p-2 text-xs font-medium focus:outline-none focus:border-[#059669] transition-all"
  >
    {children}
  </select>
);

const Tex = ({ ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) => (
  <textarea
    {...p}
    className="w-full border border-zinc-300 bg-zinc-50 p-2 text-xs font-medium focus:outline-none focus:border-[#059669] resize-none transition-all"
  />
);

// ─── STATUS BADGE ────────────────────────────────────────────────────────────
const StatusBadge = ({ status }: { status: string }) => {
  const map: Record<string, string> = {
    'Disponível': 'bg-emerald-100 text-emerald-800 border-emerald-300',
    'Próximo da validade': 'bg-amber-100 text-amber-800 border-amber-300',
    'Expirado': 'bg-red-100 text-red-800 border-red-300',
    'Bloqueado': 'bg-zinc-800 text-zinc-100 border-zinc-900',
    'Devolvido': 'bg-purple-100 text-purple-800 border-purple-300',
    'Esgotado': 'bg-zinc-200 text-zinc-700 border-zinc-300',
    'Recebida': 'bg-blue-100 text-blue-800 border-blue-300',
    'Em análise': 'bg-sky-100 text-sky-800 border-sky-300',
    'Dispensada': 'bg-emerald-100 text-emerald-800 border-emerald-300',
    'Parcialmente dispensada': 'bg-amber-100 text-amber-800 border-amber-300',
    'Cancelada': 'bg-zinc-200 text-zinc-700 border-zinc-300',
    'Pendente': 'bg-orange-100 text-orange-800 border-orange-300',
    'Aprovada': 'bg-teal-100 text-teal-800 border-teal-300',
    'Enviada': 'bg-indigo-100 text-indigo-800 border-indigo-300',
    'Concluído': 'bg-emerald-100 text-emerald-800 border-emerald-300',
    'Em Aberto': 'bg-blue-100 text-blue-800 border-blue-300'
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 text-[10px] font-bold uppercase border ${map[status] || 'bg-zinc-100 text-zinc-700 border-zinc-200'}`}>
      {status}
    </span>
  );
};

// ─── MODAL BASE ───────────────────────────────────────────────────────────────
const ModalBase = ({ title, icon: Icon, onClose, children, onSubmit, submitting, maxWidth = 'max-w-3xl' }: any) => (
  <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
    <motion.div
      initial={{ opacity: 0, scale: 0.96, y: 15 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96, y: 15 }}
      className={`bg-white w-full ${maxWidth} shadow-2xl border border-zinc-200 my-6`}
    >
      <div className="flex justify-between items-center px-6 py-4 border-b border-zinc-100 bg-[#059669]">
        <h3 className="text-sm font-black text-white uppercase tracking-wider flex items-center gap-2">
          {Icon && <Icon size={16} />} {title}
        </h3>
        <button onClick={onClose} className="p-1 text-white/70 hover:text-white hover:bg-white/10 transition-all">
          <X size={18} />
        </button>
      </div>
      <form onSubmit={onSubmit}>
        <div className="p-6 grid grid-cols-2 gap-4 max-h-[75vh] overflow-y-auto">{children}</div>
        <div className="flex justify-end gap-3 px-6 py-4 border-t border-zinc-100 bg-zinc-50">
          <button type="button" onClick={onClose} className="px-4 py-2 text-xs font-bold uppercase text-zinc-500 hover:text-zinc-800 transition-colors">
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="bg-[#059669] text-white px-6 py-2 text-xs font-black uppercase tracking-wider shadow hover:bg-[#047857] transition-all disabled:opacity-50 flex items-center gap-2"
          >
            {submitting ? <RefreshCw size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
            {submitting ? 'A processar...' : 'Confirmar & Guardar'}
          </button>
        </div>
      </form>
    </motion.div>
  </div>
);

// ─── KPI CARD ────────────────────────────────────────────────────────────────
const KPI = ({ label, value, sub, icon: Icon, color, bg, onClick }: any) => (
  <div
    onClick={onClick}
    className={`bg-white border border-zinc-200 p-4 flex items-center justify-between shadow-sm transition-all ${
      onClick ? 'cursor-pointer hover:border-[#059669] hover:shadow-md' : ''
    }`}
  >
    <div>
      <p className="text-[10px] font-black text-zinc-400 uppercase tracking-wider">{label}</p>
      <p className="text-xl font-black text-zinc-900 mt-0.5">{value}</p>
      {sub && <p className="text-[10px] text-zinc-500 font-medium mt-0.5">{sub}</p>}
    </div>
    <div className={`w-11 h-11 ${bg} flex items-center justify-center shrink-0`}>
      <Icon size={20} className={color} />
    </div>
  </div>
);

// ─── PROPS DO MÓDULO FARMÁCIA ───────────────────────────────────────────────
interface FarmaciaModuleProps {
  onNavigateToPOS?: (activity?: string) => void;
  user?: any;
  companyData?: any;
  clients?: Client[];
  suppliers?: Supplier[];
  products?: Product[];
  onNavigateToSales?: () => void;
  onNavigateToStock?: () => void;
  onNavigateToCaixa?: () => void;
  onEmitirFatura?: (data: any) => void;
  fiscalYear?: string | number;
}

// ─── COMPONENTE PRINCIPAL FARMÁCIA ──────────────────────────────────────────
export const FarmaciaModule: React.FC<FarmaciaModuleProps> = ({
  user,
  companyData,
  clients = [],
  suppliers = [],
  products = [],
  onNavigateToSales,
  onNavigateToStock,
  onNavigateToCaixa,
  onEmitirFatura,
  onNavigateToPOS,
  fiscalYear
}) => {
  const { user: authUser } = useAuth();
  const effectiveUserId: string =
    companyData?.id ||
    user?.empresa_id ||
    user?.company_id ||
    (authUser as any)?.empresa_id ||
    user?.id ||
    authUser?.id ||
    '';

  // Tabs do módulo Farmácia
  const [activeTab, setActiveTab] = useState<
    'dashboard' | 'medicamentos' | 'lotes' | 'dispensa' | 'receitas' | 'compras' | 'devolucoes' | 'transferencias' | 'inventario' | 'clinica' | 'alertas' | 'relatorios' | 'configuracoes' | 'servicos'
  >('dashboard');

  useEffect(() => {
    const onSubTab = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (detail?.sectionId !== 'farmacia' || !detail?.subTabId) return;
      const valid = new Set([
        'dashboard', 'medicamentos', 'lotes', 'dispensa', 'receitas', 'compras',
        'devolucoes', 'transferencias', 'inventario', 'clinica', 'alertas',
        'relatorios', 'configuracoes', 'servicos'
      ]);
      if (detail.subTabId === 'farmacia') setActiveTab('dashboard');
      else if (valid.has(detail.subTabId)) setActiveTab(detail.subTabId);
    };
    window.addEventListener('sidebar_subtab_select', onSubTab as EventListener);
    return () => window.removeEventListener('sidebar_subtab_select', onSubTab as EventListener);
  }, []);

  const handleSelectPharmacyService = (serviceKey: string) => {
    switch (serviceKey) {
      case 'dispensacao':
        setActiveTab('dispensa');
        break;
      case 'pos_farmacia':
        if (onNavigateToPOS) onNavigateToPOS('farmacia');
        else setActiveTab('dispensa');
        break;
      case 'triagem_rapida':
        setClinicalTipo('farmacia_triagem');
        setActiveTab('clinica');
        break;
      case 'consulta_stock_precos':
        setActiveTab('medicamentos');
        break;
      case 'lotes_validades':
        setActiveTab('lotes');
        break;
      case 'termolabeis':
        setClinicalTipo('farmacia_frio');
        setActiveTab('clinica');
        break;
      case 'psicotropicos':
      case 'recolhas_alertas':
        setActiveTab('alertas');
        break;
      case 'receitas_medicas':
      case 'genericos_dci':
      case 'preparacao_magistrais':
      case 'interacoes_medicamentosas':
        setActiveTab('receitas');
        break;
      case 'relatorio_armed':
        setActiveTab('relatorios');
        break;
      case 'farmacovigilancia':
        setClinicalTipo('farmacia_ram');
        setActiveTab('clinica');
        break;
      case 'auditoria_boas_praticas':
        setClinicalTipo('farmacia_bpf');
        setActiveTab('clinica');
        break;
      case 'inventario_farmacia':
        setActiveTab('inventario');
        break;
      default:
        setActiveTab('medicamentos');
    }
  };

  // Estados dos dados da Farmácia
  const [localProducts, setLocalProducts] = useState<Product[]>([]);
  const [medicamentosInfo, setMedicamentosInfo] = useState<FarmaciaMedicamento[]>([]);
  const [lotes, setLotes] = useState<FarmaciaLote[]>([]);
  const [receitas, setReceitas] = useState<FarmaciaReceita[]>([]);
  const [dispensacoes, setDispensacoes] = useState<FarmaciaDispensacao[]>([]);
  const [devolucoes, setDevolucoes] = useState<FarmaciaDevolucao[]>([]);
  const [transferencias, setTransferencias] = useState<FarmaciaTransferencia[]>([]);
  const [inventarios, setInventarios] = useState<FarmaciaInventario[]>([]);
  const [configuracao, setConfiguracao] = useState<FarmaciaConfiguracao | null>(null);
  const [clinicalDocs, setClinicalDocs] = useState<any[]>([]);
  const [clinicalTipo, setClinicalTipo] = useState<'farmacia_triagem' | 'farmacia_frio' | 'farmacia_ram' | 'farmacia_bpf'>('farmacia_triagem');
  const [modalClinical, setModalClinical] = useState<boolean>(false);
  const [modalTransferencia, setModalTransferencia] = useState<boolean>(false);

  // Estados de Facturação & Vendas Automáticas da Farmácia
  const [faturacaoInfo, setFaturacaoInfo] = useState<{
    totalFaturado: number;
    totalIVA: number;
    totalDescontos: number;
    totalLiquido: number;
    qtdVendas: number;
    ticketMedio: number;
    porPagamento: Record<string, number>;
    vendasRecentes: any[];
  }>({
    totalFaturado: 0,
    totalIVA: 0,
    totalDescontos: 0,
    totalLiquido: 0,
    qtdVendas: 0,
    ticketMedio: 0,
    porPagamento: {},
    vendasRecentes: []
  });

  // Modal de Pré-visualização de Relatório Antes de Imprimir
  const [previewReportType, setPreviewReportType] = useState<'faturacao' | 'stock' | 'validades' | 'receitas' | null>(null);

  // Estados de Upload de Imagem e Documentos para Medicamento
  const [uploadedImageUrl, setUploadedImageUrl] = useState<string>('');
  const [uploadedDocUrl, setUploadedDocUrl] = useState<string>('');
  const [uploadedDocName, setUploadedDocName] = useState<string>('');

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, isImage: boolean) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (isImage) {
      try {
        const compressed = await compressImageToDataUrl(file, 480, 0.8);
        setUploadedImageUrl(compressed);
        return;
      } catch {
        // fallback below
      }
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        if (isImage) {
          setUploadedImageUrl(reader.result);
        } else {
          setUploadedDocUrl(reader.result);
          setUploadedDocName(file.name);
        }
      }
    };
    reader.readAsDataURL(file);
  };

  // Estados de controlo
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCategoria, setFilterCategoria] = useState<string>('TODAS');
  const [filterValidade, setFilterValidade] = useState<string>('TODOS');

  // Modais
  const [modalMedicamento, setModalMedicamento] = useState<boolean>(false);
  const [editingMedicamento, setEditingMedicamento] = useState<any>(null);

  const [modalLote, setModalLote] = useState<boolean>(false);
  const [editingLote, setEditingLote] = useState<FarmaciaLote | null>(null);
  const [targetProdutoIdLote, setTargetProdutoIdLote] = useState<string>('');

  const [modalReceita, setModalReceita] = useState<boolean>(false);
  const [editingReceita, setEditingReceita] = useState<FarmaciaReceita | null>(null);

  const [modalDevolucao, setModalDevolucao] = useState<boolean>(false);
  const [modalInventario, setModalInventario] = useState<boolean>(false);

  // Estado do Carrinho da Dispensa
  const [dispensaCart, setDispensaCart] = useState<Array<{
    produto: Product;
    lote: FarmaciaLote;
    quantidade: number;
    precoUnitario: number;
    subtotal: number;
    posologia?: string;
  }>>([]);
  const [dispensaClienteId, setDispensaClienteId] = useState<string>('');
  const [dispensaReceitaId, setDispensaReceitaId] = useState<string>('');

  // ─── CARREGAR DADOS REAIS DO SUPABASE (+ BACKEND SERVICE_ROLE FALLBACK) ────
  const fetchFarmaciaData = useCallback(async () => {
    if (!effectiveUserId) return;
    setLoading(true);
    try {
      let apiBundle: any = null;
      try {
        const res = await farmaciaApiFetch(`/api/farmacia/all?empresa_id=${encodeURIComponent(effectiveUserId)}`);
        if (res?.ok && res.data) apiBundle = res.data;
      } catch {
        // Fallback direto para cliente Supabase
      }

      const [
        cfgRes,
        medRes,
        lotesRes,
        recRes,
        dispRes,
        devRes,
        transfRes,
        invRes,
        prodRes,
        extRes,
        docsRes,
      ] = await Promise.all([
        apiBundle?.configuracao !== undefined
          ? Promise.resolve({ data: apiBundle.configuracao })
          : supabase.from('farmacia_configuracoes').select('*').eq('empresa_id', effectiveUserId).maybeSingle(),
        apiBundle?.medicamentos
          ? Promise.resolve({ data: apiBundle.medicamentos })
          : supabase.from('farmacia_medicamentos').select('*').eq('empresa_id', effectiveUserId),
        apiBundle?.lotes
          ? Promise.resolve({ data: apiBundle.lotes })
          : supabase.from('farmacia_lotes').select('*').eq('empresa_id', effectiveUserId).order('data_validade', { ascending: true }),
        apiBundle?.receitas
          ? Promise.resolve({ data: apiBundle.receitas })
          : supabase.from('farmacia_receitas').select('*').eq('empresa_id', effectiveUserId).order('data_emissao', { ascending: false }),
        apiBundle?.dispensacoes
          ? Promise.resolve({ data: apiBundle.dispensacoes })
          : supabase.from('farmacia_dispensacoes').select('*').eq('empresa_id', effectiveUserId).order('data_dispensa', { ascending: false }),
        apiBundle?.devolucoes
          ? Promise.resolve({ data: apiBundle.devolucoes })
          : supabase.from('farmacia_devolucoes').select('*').eq('empresa_id', effectiveUserId).order('created_at', { ascending: false }),
        apiBundle?.transferencias
          ? Promise.resolve({ data: apiBundle.transferencias })
          : supabase.from('farmacia_transferencias').select('*').eq('empresa_id', effectiveUserId).order('created_at', { ascending: false }),
        apiBundle?.inventarios
          ? Promise.resolve({ data: apiBundle.inventarios })
          : supabase.from('farmacia_inventarios').select('*').eq('empresa_id', effectiveUserId).order('created_at', { ascending: false }),
        apiBundle?.produtos
          ? Promise.resolve({ data: apiBundle.produtos })
          : supabase.from('produtos').select('*').eq('empresa_id', effectiveUserId).order('created_at', { ascending: false }),
        apiBundle?.extDocs
          ? Promise.resolve({ data: apiBundle.extDocs })
          : supabase.from('documentos_empresa').select('*').eq('empresa_id', effectiveUserId).like('tipo', 'farmacia_%').order('created_at', { ascending: false }),
        apiBundle?.documentos
          ? Promise.resolve({ data: apiBundle.documentos })
          : supabase.from('documentos_emitidos').select('id,numero_documento,tipo_documento,data_emissao,cliente_nome,forma_pagamento,total_liquido,total_iva,total_descontos,total_geral,observacoes,notas').eq('empresa_id', effectiveUserId).order('data_emissao', { ascending: false }).limit(80),
      ]);

      if (cfgRes?.data) setConfiguracao(cfgRes.data as any);
      setMedicamentosInfo(((medRes?.data || []) as any));
      setLotes(((lotesRes?.data || []) as any));
      setReceitas(((recRes?.data || []) as any));
      const dispList: FarmaciaDispensacao[] = (dispRes?.data || []) as any;
      setDispensacoes(dispList);
      setDevolucoes(((devRes?.data || []) as any));
      setTransferencias(((transfRes?.data || []) as any));
      setInventarios(((invRes?.data || []) as any));
      if (Array.isArray(prodRes?.data)) setLocalProducts(prodRes.data as any);
      setClinicalDocs((extRes?.data || []) as any[]);

      // Computar facturação real a partir dos documentos emitidos & dispensações
      const rawDocs: any[] = docsRes?.data || [];
      const pharmDocs = rawDocs.filter((d: any) =>
        /dispensa|farm|receita|medicamento|pos/i.test(String(d.observacoes || d.notas || d.tipo_documento || ''))
      );
      const sourceDocs = pharmDocs.length > 0 ? pharmDocs : rawDocs;

      if (sourceDocs.length > 0 || dispList.length > 0) {
        const docsTotal = pharmDocs.reduce((acc, d) => acc + Number(d.total_geral || d.total_liquido || 0), 0);
        const docsIva = pharmDocs.reduce((acc, d) => acc + Number(d.total_iva || 0), 0);
        const docsDesc = pharmDocs.reduce((acc, d) => acc + Number(d.total_descontos || 0), 0);
        const docsLiq = pharmDocs.reduce((acc, d) => acc + Number(d.total_liquido || d.total_geral || 0), 0);
        const dispTotal = dispList.reduce((acc, d) => acc + Number(d.valor_total || 0), 0);

        const totalFaturado = docsTotal > 0 ? docsTotal : dispTotal;
        const totalLiquido = docsLiq > 0 ? docsLiq : dispTotal;
        const qtdVendas = pharmDocs.length > 0 ? pharmDocs.length : dispList.length;
        const porPagamento: Record<string, number> = {};
        pharmDocs.forEach((d: any) => {
          const fp = d.forma_pagamento || 'Numerário';
          porPagamento[fp] = (porPagamento[fp] || 0) + Number(d.total_geral || 0);
        });

        setFaturacaoInfo({
          totalFaturado,
          totalIVA: docsIva,
          totalDescontos: docsDesc,
          totalLiquido,
          qtdVendas,
          ticketMedio: qtdVendas > 0 ? totalFaturado / qtdVendas : 0,
          porPagamento,
          vendasRecentes: (pharmDocs.length > 0 ? pharmDocs : dispList.map(dp => ({
            id: dp.id,
            numero_documento: `DSP-${String(dp.id).slice(0, 6).toUpperCase()}`,
            tipo_documento: 'Dispensa FEFO',
            data_emissao: dp.data_dispensa,
            cliente_nome: dp.dispensado_por || 'Utente Balcão',
            forma_pagamento: 'Dispensa Clínica',
            total_liquido: dp.valor_total,
            total_iva: 0,
            total_geral: dp.valor_total,
          }))).slice(0, 15),
        });
      } else {
        setFaturacaoInfo({
          totalFaturado: 0, totalIVA: 0, totalDescontos: 0, totalLiquido: 0,
          qtdVendas: 0, ticketMedio: 0, porPagamento: {}, vendasRecentes: []
        });
      }
    } catch (err) {
      console.error('[Farmacia] Erro ao carregar dados:', err);
    } finally {
      setLoading(false);
    }
  }, [effectiveUserId]);

  useEffect(() => {
    fetchFarmaciaData();
  }, [fetchFarmaciaData]);

  // Lista unificada de produtos (props + carregados diretamente do Supabase)
  const mergedProducts = useMemo(() => {
    const map = new Map<string, any>();
    [...products, ...localProducts].forEach((p: any) => {
      if (p?.id) map.set(String(p.id), p);
    });
    return Array.from(map.values());
  }, [products, localProducts]);

  // ─── PRODUTOS DE FARMÁCIA (COMBINADOS) ──────────────────────────────────────
  const farmaciaProdutos = useMemo(() => {
    return mergedProducts.map(p => {
      const extra = medicamentosInfo.find(m => m.produto_id?.toString() === p.id?.toString());
      const pLotes = lotes.filter(l => l.produto_id?.toString() === p.id?.toString());
      const stockLotes = pLotes.reduce((acc, l) => acc + Number(l.quantidade_atual || 0), 0);
      return {
        ...p,
        extra,
        lotes: pLotes,
        stockCalculado: stockLotes > 0 ? stockLotes : Number(p.stock_quantity || (p as any).stock || (p as any).stock_atual || 0)
      };
    });
  }, [mergedProducts, medicamentosInfo, lotes]);

  // ─── CÁLCULO DETALHADO DE VALORIZAÇÃO DE STOCK & MARGEM ────────────────────
  const stockFinancialStats = useMemo(() => {
    let custoTotal = 0;
    let vendaTotal = 0;
    let unidadesTotais = 0;
    let lotesValidosQtd = 0;
    let lotesAlertaQtd = 0;
    let lotesExpiradosQtd = 0;
    const now = new Date();

    lotes.forEach(l => {
      const qtd = Number(l.quantidade_atual || 0);
      const custo = Number(l.custo_unitario || 0);
      const venda = Number(l.preco_venda || 0);
      unidadesTotais += qtd;
      custoTotal += qtd * custo;
      vendaTotal += qtd * venda;

      if (l.data_validade) {
        const exp = new Date(l.data_validade);
        const diffDays = Math.ceil((exp.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays < 0) lotesExpiradosQtd += qtd;
        else if (diffDays <= 60) lotesAlertaQtd += qtd;
        else lotesValidosQtd += qtd;
      }
    });

    const margemBruta = vendaTotal - custoTotal;
    const margemPercentual = custoTotal > 0 ? (margemBruta / custoTotal) * 100 : 0;

    return {
      custoTotal,
      vendaTotal,
      unidadesTotais,
      margemBruta,
      margemPercentual,
      lotesValidosQtd,
      lotesAlertaQtd,
      lotesExpiradosQtd
    };
  }, [lotes]);

  // ─── INDICADORES & ALERTAS ────────────────────────────────────────────────
  const stats = useMemo(() => {
    const hoje = new Date();
    const em30Dias = new Date();
    em30Dias.setDate(hoje.getDate() + 30);
    const em60Dias = new Date();
    em60Dias.setDate(hoje.getDate() + 60);

    const totalMedicamentos = farmaciaProdutos.length;
    const lotesAtivos = lotes.filter(l => Number(l.quantidade_atual || 0) > 0);

    const lotesExpirados = lotes.filter(l => {
      if (!l.data_validade) return false;
      const d = new Date(l.data_validade);
      return d < hoje && Number(l.quantidade_atual || 0) > 0;
    });

    const lotesEmAlerta30 = lotes.filter(l => {
      if (!l.data_validade) return false;
      const d = new Date(l.data_validade);
      return d >= hoje && d <= em30Dias && Number(l.quantidade_atual || 0) > 0;
    });

    const lotesEmAlerta60 = lotes.filter(l => {
      if (!l.data_validade) return false;
      const d = new Date(l.data_validade);
      return d > em30Dias && d <= em60Dias && Number(l.quantidade_atual || 0) > 0;
    });

    const produtosStockBaixo = farmaciaProdutos.filter(p => {
      const min = Number(p.min_stock || (p as any).stock_minimo || 5);
      return p.stockCalculado <= min;
    });

    const totalDispensadoHoje = dispensacoes
      .filter(d => d.data_dispensa && new Date(d.data_dispensa).toDateString() === hoje.toDateString())
      .reduce((acc, d) => acc + Number(d.valor_total || 0), 0);

    const receitasPendentes = receitas.filter(r => r.estado === 'Recebida' || r.estado === 'Em análise');

    return {
      totalMedicamentos,
      lotesAtivos: lotesAtivos.length,
      lotesExpirados: lotesExpirados.length,
      lotesEmAlerta30: lotesEmAlerta30.length,
      lotesEmAlerta60: lotesEmAlerta60.length,
      produtosStockBaixo: produtosStockBaixo.length,
      totalDispensadoHoje,
      receitasPendentes: receitasPendentes.length,
      totalDispensacoes: dispensacoes.length
    };
  }, [farmaciaProdutos, lotes, dispensacoes, receitas]);

  // ─── FEFO (FIRST EXPIRE, FIRST OUT) ────────────────────────────────────────
  const getFefoLoteForProduct = useCallback((produtoId: string | number) => {
    const hoje = new Date().toISOString().split('T')[0];
    const availableLotes = lotes
      .filter(l => l.produto_id?.toString() === produtoId.toString())
      .filter(l => Number(l.quantidade_atual || 0) > 0)
      .filter(l => l.estado === 'Disponível' || l.estado === 'Próximo da validade')
      .filter(l => l.data_validade >= hoje)
      .sort((a, b) => (a.data_validade > b.data_validade ? 1 : -1));

    return availableLotes[0] || null;
  }, [lotes]);

  // ─── CRUD: REGISTAR / EDITAR MEDICAMENTO ───────────────────────────────────
  const handleSaveMedicamento = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!effectiveUserId) return;
    setSubmitting(true);

    try {
      const fd = new FormData(e.currentTarget);
      const nome = fd.get('name') as string;
      const codigo = fd.get('codigo') as string;
      const barcode = fd.get('barcode') as string;
      const category = (fd.get('category') as string) || 'Medicamentos';
      const preco_venda = Number(fd.get('preco_venda') || 0);
      const preco_custo = Number(fd.get('preco_custo') || 0);
      const min_stock = Number(fd.get('min_stock') || 5);
      const iva_taxa = Number(fd.get('iva_taxa') || 14);

      // Campos Clínicos Farmacêuticos
      const principio_ativo = fd.get('principio_ativo') as string;
      const nome_generico = fd.get('nome_generico') as string;
      const dosagem = fd.get('dosagem') as string;
      const forma_farmaceutica = fd.get('forma_farmaceutica') as string;
      const via_administracao = fd.get('via_administracao') as string;
      const apresentacao = fd.get('apresentacao') as string;
      const laboratorio_fabricante = fd.get('laboratorio_fabricante') as string;
      const pais_origem = fd.get('pais_origem') as string;
      const requer_receita = fd.get('requer_receita') === 'true';
      const medicamento_controlado = fd.get('medicamento_controlado') === 'true';
      const tipo_receita = fd.get('tipo_receita') as string;
      const temperatura_conservacao = fd.get('temperatura_conservacao') as string;
      const posologia_geral = fd.get('posologia_geral') as string;

      let targetProdutoId = editingMedicamento?.id;
      const finalImg = uploadedImageUrl || editingMedicamento?.imagem_url || editingMedicamento?.image || null;

      if (targetProdutoId) {
        const prodUpdatePayload: any = {
          name: nome,
          nome,
          codigo,
          barcode,
          category,
          categoria: category,
          price: preco_venda,
          preco: preco_venda,
          preco_venda,
          cost_price: preco_custo,
          preco_custo,
          min_stock,
          stock_minimo: min_stock,
          iva_taxa,
          updated_at: new Date().toISOString()
        };
        if (finalImg) {
          prodUpdatePayload.imagem_url = finalImg;
          prodUpdatePayload.image = finalImg;
        }
        const { error: uErr } = await supabase.from('produtos').update(prodUpdatePayload).eq('id', targetProdutoId);
        if (uErr) {
          await farmaciaApiFetch(`/api/farmacia/produtos/${targetProdutoId}?empresa_id=${encodeURIComponent(effectiveUserId)}`, {
            method: 'PUT',
            body: JSON.stringify(prodUpdatePayload),
          });
        }
      } else {
        const newProdPayload: any = {
          empresa_id: effectiveUserId,
          name: nome,
          nome,
          codigo,
          barcode,
          category,
          categoria: category,
          price: preco_venda,
          preco: preco_venda,
          preco_venda,
          cost_price: preco_custo,
          preco_custo,
          min_stock,
          stock_minimo: min_stock,
          iva_taxa,
          stock_quantity: 0,
          stock: 0,
          ativo: true,
          is_active: true,
          created_at: new Date().toISOString(),
          ...(finalImg ? { imagem_url: finalImg, image: finalImg } : {})
        };
        const { data: newProd, error: pErr } = await supabase
          .from('produtos')
          .insert([newProdPayload])
          .select()
          .single();

        if (!pErr && newProd) {
          targetProdutoId = newProd.id;
        } else {
          const apiRes = await farmaciaApiFetch('/api/farmacia/produtos', {
            method: 'POST',
            body: JSON.stringify(newProdPayload),
          });
          targetProdutoId = apiRes?.data?.id;
        }
      }

      // Guardar atributos farmacêuticos
      const payloadFarmacia: Partial<FarmaciaMedicamento> = {
        empresa_id: effectiveUserId,
        produto_id: targetProdutoId,
        principio_ativo,
        nome_generico,
        dosagem,
        forma_farmaceutica,
        via_administracao,
        apresentacao,
        laboratorio_fabricante,
        pais_origem,
        requer_receita,
        medicamento_controlado,
        tipo_receita,
        temperatura_conservacao,
        posologia_geral,
        updated_at: new Date().toISOString()
      };

      const existingExtra = medicamentosInfo.find(m => m.produto_id?.toString() === targetProdutoId?.toString());
      if (existingExtra) {
        const { error: mErr } = await supabase.from('farmacia_medicamentos').update(payloadFarmacia).eq('id', existingExtra.id);
        if (mErr) {
          await farmaciaApiFetch(`/api/farmacia/medicamentos/${existingExtra.id}?empresa_id=${encodeURIComponent(effectiveUserId)}`, {
            method: 'PUT',
            body: JSON.stringify(payloadFarmacia),
          });
        }
      } else {
        const { error: mErr } = await supabase
          .from('farmacia_medicamentos')
          .insert([{ ...payloadFarmacia, created_at: new Date().toISOString() }]);
        if (mErr) {
          await farmaciaApiFetch('/api/farmacia/medicamentos', {
            method: 'POST',
            body: JSON.stringify(payloadFarmacia),
          });
        }
      }

      await fetchFarmaciaData();
      setModalMedicamento(false);
      setEditingMedicamento(null);
      setUploadedImageUrl('');
      toast.success('Medicamento guardado na base de dados!');
    } catch (err: any) {
      toast.error(`Erro ao guardar medicamento: ${err.message || err}`);
    } finally {
      setSubmitting(false);
    }
  };

  // ─── CRUD: REGISTAR / EDITAR LOTE ──────────────────────────────────────────
  const handleSaveLote = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!effectiveUserId) return;
    setSubmitting(true);

    try {
      const fd = new FormData(e.currentTarget);
      const produto_id = fd.get('produto_id') as string;
      const numero_lote = fd.get('numero_lote') as string;
      const data_validade = fd.get('data_validade') as string;
      const data_fabricacao = (fd.get('data_fabricacao') as string) || null;
      const quantidade = Number(fd.get('quantidade') || 0);
      const custo_unitario = Number(fd.get('custo_unitario') || 0);
      const preco_venda = Number(fd.get('preco_venda') || 0);
      const fornecedor_id = (fd.get('fornecedor_id') as string) || null;
      const fabricante = fd.get('fabricante') as string;
      const localizacao_prateleira = fd.get('localizacao_prateleira') as string;
      const estado = fd.get('estado') as string;
      const observacoes = fd.get('observacoes') as string;

      const payload: Partial<FarmaciaLote> = {
        empresa_id: effectiveUserId,
        produto_id,
        numero_lote,
        data_validade,
        data_fabricacao: data_fabricacao || undefined,
        quantidade_atual: quantidade,
        quantidade_inicial: editingLote ? editingLote.quantidade_inicial : quantidade,
        custo_unitario,
        preco_venda,
        fornecedor_id: fornecedor_id || undefined,
        fabricante,
        localizacao_prateleira,
        estado,
        observacoes,
        updated_at: new Date().toISOString()
      };

      if (editingLote) {
        const { error } = await supabase.from('farmacia_lotes').update(payload).eq('id', editingLote.id);
        if (error) {
          await farmaciaApiFetch(`/api/farmacia/lotes/${editingLote.id}?empresa_id=${encodeURIComponent(effectiveUserId)}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          });
        }
      } else {
        const { error } = await supabase.from('farmacia_lotes').insert([{ ...payload, created_at: new Date().toISOString() }]);
        if (error) {
          await farmaciaApiFetch('/api/farmacia/lotes', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
        }

        // Movimentar stock no produto existente
        await supabase
          .from('movimentacoes_stock')
          .insert([{
            empresa_id: effectiveUserId,
            produto_id,
            product_id: produto_id,
            tipo: 'Entrada',
            type: 'entry',
            quantidade,
            quantity: quantidade,
            unit_price: custo_unitario,
            description: `Entrada de Lote Farmacêutico Nº ${numero_lote} (Validade: ${data_validade})`,
            created_at: new Date().toISOString()
          }]);
      }

      await fetchFarmaciaData();
      setModalLote(false);
      setEditingLote(null);
      setTargetProdutoIdLote('');
      toast.success('Lote registado com sucesso!');
    } catch (err: any) {
      toast.error(`Erro ao guardar lote: ${err.message || err}`);
    } finally {
      setSubmitting(false);
    }
  };

  // ─── BLOQUEAR / DESBLOQUEAR LOTE ───────────────────────────────────────────
  const handleToggleLoteEstado = async (lote: FarmaciaLote) => {
    const novoEstado = lote.estado === 'Bloqueado' ? 'Disponível' : 'Bloqueado';
    try {
      const { error } = await supabase
        .from('farmacia_lotes')
        .update({ estado: novoEstado, updated_at: new Date().toISOString() })
        .eq('id', lote.id);
      if (error) {
        await farmaciaApiFetch(`/api/farmacia/lotes/${lote.id}?empresa_id=${encodeURIComponent(effectiveUserId)}`, {
          method: 'PUT',
          body: JSON.stringify({ estado: novoEstado }),
        });
      }
      toast.success(`Lote ${lote.numero_lote} marcado como ${novoEstado}`);
      await fetchFarmaciaData();
    } catch (err: any) {
      toast.error(`Erro ao atualizar estado do lote: ${err.message || err}`);
    }
  };

  // ─── CRUD: RECEITAS MÉDICAS ────────────────────────────────────────────────
  const handleSaveReceita = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!effectiveUserId) return;
    setSubmitting(true);

    try {
      const fd = new FormData(e.currentTarget);
      const numero_receita = fd.get('numero_receita') as string;
      const data_emissao = fd.get('data_emissao') as string;
      const data_validade = (fd.get('data_validade') as string) || null;
      const cliente_id = (fd.get('cliente_id') as string) || null;
      const paciente_nome = fd.get('paciente_nome') as string;
      const paciente_identificacao = fd.get('paciente_identificacao') as string;
      const prescritor_nome = fd.get('prescritor_nome') as string;
      const prescritor_ordem_medicos = fd.get('prescritor_ordem_medicos') as string;
      const prescritor_especialidade = fd.get('prescritor_especialidade') as string;
      const instituicao_saude = fd.get('instituicao_saude') as string;
      const documento_url = fd.get('documento_url') as string;
      const estado = fd.get('estado') as string;
      const observacoes = fd.get('observacoes') as string;

      const payload: Partial<FarmaciaReceita> = {
        empresa_id: effectiveUserId,
        numero_receita,
        data_emissao,
        data_validade: data_validade || undefined,
        cliente_id: cliente_id || undefined,
        paciente_nome,
        paciente_identificacao,
        prescritor_nome,
        prescritor_ordem_medicos,
        prescritor_especialidade,
        instituicao_saude,
        documento_url,
        estado,
        observacoes,
        updated_at: new Date().toISOString()
      };

      if (editingReceita) {
        const { error } = await supabase.from('farmacia_receitas').update(payload).eq('id', editingReceita.id);
        if (error) {
          await farmaciaApiFetch(`/api/farmacia/receitas/${editingReceita.id}?empresa_id=${encodeURIComponent(effectiveUserId)}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          });
        }
      } else {
        const { error } = await supabase.from('farmacia_receitas').insert([{ ...payload, created_at: new Date().toISOString() }]);
        if (error) {
          await farmaciaApiFetch('/api/farmacia/receitas', {
            method: 'POST',
            body: JSON.stringify(payload),
          });
        }
      }

      await fetchFarmaciaData();
      setModalReceita(false);
      setEditingReceita(null);
      toast.success('Receita médica guardada!');
    } catch (err: any) {
      toast.error(`Erro ao guardar receita: ${err.message || err}`);
    } finally {
      setSubmitting(false);
    }
  };

  // ─── CRUD: DEVOLUÇÕES, INVENTÁRIO, TRANSFERÊNCIAS, MONITORIZAÇÃO CLÍNICA ───
  const handleSaveDevolucao = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!effectiveUserId) return;
    setSubmitting(true);
    try {
      const fd = new FormData(e.currentTarget);
      const produto_id = String(fd.get('produto_id') || '');
      const lote_id = String(fd.get('lote_id') || '') || undefined;
      const tipo = String(fd.get('tipo') || 'Cliente');
      const quantidade = Number(fd.get('quantidade') || 1);
      const motivo = String(fd.get('motivo') || '');
      const data_devolucao = String(fd.get('data_devolucao') || new Date().toISOString().split('T')[0]);
      const estado = String(fd.get('estado') || 'Registada');

      const payload = {
        empresa_id: effectiveUserId,
        produto_id,
        lote_id,
        tipo,
        quantidade,
        motivo,
        data_devolucao,
        estado,
        created_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('farmacia_devolucoes').insert([payload]);
      if (error) {
        await farmaciaApiFetch('/api/farmacia/devolucoes', { method: 'POST', body: JSON.stringify(payload) });
      }
      if (lote_id) {
        const targetLote = lotes.find(l => String(l.id) === String(lote_id));
        if (targetLote) {
          const delta = tipo.toLowerCase().includes('cliente') ? quantidade : -quantidade;
          const novaQtd = Math.max(0, Number(targetLote.quantidade_atual || 0) + delta);
          await supabase.from('farmacia_lotes').update({ quantidade_atual: novaQtd }).eq('id', targetLote.id);
        }
      }
      toast.success('Devolução registada na base de dados!');
      setModalDevolucao(false);
      await fetchFarmaciaData();
    } catch (err: any) {
      toast.error(`Erro ao registar devolução: ${err.message || err}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveInventario = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!effectiveUserId) return;
    setSubmitting(true);
    try {
      const fd = new FormData(e.currentTarget);
      const payload = {
        empresa_id: effectiveUserId,
        numero_inventario: String(fd.get('numero_inventario') || `INV-${Date.now().toString().slice(-6)}`),
        data_inventario: String(fd.get('data_inventario') || new Date().toISOString().split('T')[0]),
        tipo: String(fd.get('tipo') || 'Contagem Geral FEFO'),
        responsavel: String(fd.get('responsavel') || user?.name || user?.email || 'Farmacêutico'),
        estado: String(fd.get('estado') || 'Concluído'),
        observacoes: String(fd.get('observacoes') || ''),
        created_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('farmacia_inventarios').insert([payload]);
      if (error) {
        await farmaciaApiFetch('/api/farmacia/inventarios', { method: 'POST', body: JSON.stringify(payload) });
      }
      toast.success('Inventário físico registado!');
      setModalInventario(false);
      await fetchFarmaciaData();
    } catch (err: any) {
      toast.error(`Erro ao registar inventário: ${err.message || err}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveTransferencia = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!effectiveUserId) return;
    setSubmitting(true);
    try {
      const fd = new FormData(e.currentTarget);
      const payload = {
        empresa_id: effectiveUserId,
        produto_id: String(fd.get('produto_id') || ''),
        lote_id: String(fd.get('lote_id') || '') || undefined,
        origem: String(fd.get('origem') || 'Armazém Central'),
        destino: String(fd.get('destino') || 'Balcão Dispensação'),
        quantidade: Number(fd.get('quantidade') || 1),
        data_transferencia: String(fd.get('data_transferencia') || new Date().toISOString().split('T')[0]),
        responsavel: String(fd.get('responsavel') || user?.name || 'Operador'),
        estado: 'Concluída',
        observacoes: String(fd.get('observacoes') || ''),
        created_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('farmacia_transferencias').insert([payload]);
      if (error) {
        await farmaciaApiFetch('/api/farmacia/transferencias', { method: 'POST', body: JSON.stringify(payload) });
      }
      toast.success('Transferência interna registada!');
      setModalTransferencia(false);
      await fetchFarmaciaData();
    } catch (err: any) {
      toast.error(`Erro ao guardar transferência: ${err.message || err}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveClinicalDoc = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!effectiveUserId) return;
    setSubmitting(true);
    try {
      const fd = new FormData(e.currentTarget);
      const titulo = String(fd.get('titulo') || '');
      const descricao = String(fd.get('descricao') || '');
      const tipo = String(fd.get('tipo') || clinicalTipo);
      const data_emissao = String(fd.get('data_emissao') || new Date().toISOString().split('T')[0]);
      const payload = {
        empresa_id: effectiveUserId,
        titulo_documento: titulo,
        nome: titulo,
        descricao,
        tipo,
        data_emissao,
        criado_por: user?.name || user?.email || 'Farmacêutico',
        ativo: true,
        created_at: new Date().toISOString(),
      };
      const { error } = await supabase.from('documentos_empresa').insert([payload]);
      if (error) {
        await farmaciaApiFetch('/api/farmacia/ext', { method: 'POST', body: JSON.stringify(payload) });
      }
      toast.success('Registo clínico/qualidade guardado!');
      setModalClinical(false);
      await fetchFarmaciaData();
    } catch (err: any) {
      toast.error(`Erro ao guardar registo clínico: ${err.message || err}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleConfig = async (field: 'dias_alerta_validade' | 'bloquear_expirados' | 'exigir_receita_controlados', value: any) => {
    if (!effectiveUserId) return;
    try {
      const payload: any = {
        ...(configuracao || {}),
        empresa_id: effectiveUserId,
        [field]: value,
        updated_at: new Date().toISOString(),
      };
      if (configuracao?.id) {
        const { error } = await supabase.from('farmacia_configuracoes').update(payload).eq('id', configuracao.id);
        if (error) {
          await farmaciaApiFetch(`/api/farmacia/configuracao/${configuracao.id}?empresa_id=${encodeURIComponent(effectiveUserId)}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          });
        }
      } else {
        const { error } = await supabase.from('farmacia_configuracoes').insert([{ ...payload, created_at: new Date().toISOString() }]);
        if (error) {
          await farmaciaApiFetch('/api/farmacia/configuracao', { method: 'POST', body: JSON.stringify(payload) });
        }
      }
      setConfiguracao(payload);
      toast.success('Configuração guardada no Supabase!');
    } catch (err: any) {
      toast.error(`Erro ao guardar configuração: ${err.message || err}`);
    }
  };

  // ─── DISPENSAÇÃO & VENDA COM FEFO E EMISSÃO DE FATURA ──────────────────────
  const handleAddProdutoToDispensa = (produto: any) => {
    const fefoLote = getFefoLoteForProduct(produto.id);
    if (!fefoLote) {
      toast.error(`O medicamento ${produto.name} não possui lotes válidos disponíveis no momento.`);
      return;
    }

    const existingIndex = dispensaCart.findIndex(
      item => item.produto.id === produto.id && item.lote.id === fefoLote.id
    );

    if (existingIndex >= 0) {
      const current = dispensaCart[existingIndex];
      if (current.quantidade + 1 > current.lote.quantidade_atual) {
        toast.error(`Stock do lote ${fefoLote.numero_lote} insuficiente (restam ${fefoLote.quantidade_atual}).`);
        return;
      }
      const updated = [...dispensaCart];
      updated[existingIndex] = {
        ...current,
        quantidade: current.quantidade + 1,
        subtotal: (current.quantidade + 1) * current.precoUnitario
      };
      setDispensaCart(updated);
    } else {
      const preco = Number(fefoLote.preco_venda || produto.price || produto.preco || 0);
      setDispensaCart([
        ...dispensaCart,
        {
          produto,
          lote: fefoLote,
          quantidade: 1,
          precoUnitario: preco,
          subtotal: preco,
          posologia: produto.extra?.posologia_geral || ''
        }
      ]);
    }
  };

  const handleFinalizarDispensaComFatura = async () => {
    if (dispensaCart.length === 0) {
      toast.error('Adicione pelo menos um medicamento à dispensa.');
      return;
    }

    const clientObj = clients.find(c => c.id?.toString() === dispensaClienteId?.toString());
    const receitaObj = receitas.find(r => r.id?.toString() === dispensaReceitaId?.toString());

    for (const item of dispensaCart) {
      const dispPayload = {
        empresa_id: effectiveUserId,
        produto_id: item.produto.id,
        lote_id: item.lote.id,
        receita_id: dispensaReceitaId || null,
        cliente_id: dispensaClienteId || null,
        quantidade: item.quantidade,
        preco_unitario: item.precoUnitario,
        valor_total: item.subtotal,
        dispensado_por: user?.name || user?.email || 'Farmacêutico',
        posologia_instrucoes: item.posologia,
        data_dispensa: new Date().toISOString()
      };
      const { error } = await supabase.from('farmacia_dispensacoes').insert([dispPayload]);
      if (error) {
        await farmaciaApiFetch('/api/farmacia/dispensacoes', { method: 'POST', body: JSON.stringify(dispPayload) }).catch(() => {});
      }

      const novaQtd = Math.max(0, Number(item.lote.quantidade_atual) - item.quantidade);
      await supabase
        .from('farmacia_lotes')
        .update({
          quantidade_atual: novaQtd,
          estado: novaQtd === 0 ? 'Esgotado' : item.lote.estado
        })
        .eq('id', item.lote.id);
    }

    if (dispensaReceitaId) {
      await supabase
        .from('farmacia_receitas')
        .update({ estado: 'Dispensada' })
        .eq('id', dispensaReceitaId);
    }

    if (onEmitirFatura) {
      onEmitirFatura({
        client: clientObj,
        items: dispensaCart.map(item => ({
          description: `${item.produto.name} (Lote: ${item.lote.numero_lote}, Val: ${item.lote.data_validade})`,
          quantity: item.quantidade,
          unit_price: item.precoUnitario,
          tax_rate: Number((item.produto as any).iva_taxa || 14),
          tax_code: 'NOR',
          discount: 0,
          code: item.lote.numero_lote || String(item.produto.id).slice(0, 8)
        })),
        notes: `Dispensação Farmacêutica${receitaObj ? ` referente à Receita Médica Nº ${receitaObj.numero_receita} (Dr. ${receitaObj.prescritor_nome || 'N/D'})` : ''}. Paciente: ${clientObj?.name || 'Utente Balcão'}`
      });
    }

    setDispensaCart([]);
    await fetchFarmaciaData();
    toast.success('Dispensação farmacêutica concluída! Dados enviados para faturação.');
  };

  // ─── EXPORTAÇÃO OFICIAL (PDF / EXCEL / IMPRESSÃO LIMPA DE LISTA) ───────────
  const getExportTableData = (tipo: 'validades' | 'stock' | 'dispensacoes') => {
    if (tipo === 'stock') {
      return {
        title: 'Inventário & Valorização de Stock Farmacêutico',
        columns: ['Medicamento', 'Princípio Ativo', 'Dosagem', 'Stock', 'P. Custo', 'P. Venda', 'Valor Stock'],
        rows: farmaciaProdutos.map(p => {
          const qtd = p.stockCalculado || 0;
          const custo = Number((p as any).preco_custo || (p as any).cost_price || p.lotes?.[0]?.custo_unitario || 0);
          const venda = Number(p.price || p.lotes?.[0]?.preco_venda || 0);
          return [
            p.name || '---',
            p.extra?.principio_ativo || '---',
            p.extra?.dosagem || '---',
            fmtNum(qtd),
            fmt(custo),
            fmt(venda),
            fmt(qtd * venda),
          ];
        }),
      };
    }
    if (tipo === 'dispensacoes') {
      return {
        title: 'Histórico de Dispensações Farmacêuticas (FEFO)',
        columns: ['Data', 'Medicamento', 'Qtd', 'P. Unitário', 'Total', 'Dispensado Por'],
        rows: dispensacoes.map(d => {
          const prod = mergedProducts.find(p => String(p.id) === String(d.produto_id));
          return [
            d.data_dispensa ? new Date(d.data_dispensa).toLocaleDateString('pt-AO') : '---',
            prod?.name || 'Medicamento',
            fmtNum(d.quantidade),
            fmt(d.preco_unitario),
            fmt(d.valor_total),
            d.dispensado_por || 'Farmacêutico',
          ];
        }),
      };
    }
    return {
      title: 'Controlo de Lotes & Validades (FEFO)',
      columns: ['Nº Lote', 'Medicamento', 'Fabrico', 'Validade', 'Qtd Atual', 'Estado', 'Preço Venda'],
      rows: lotes.map(l => {
        const prod = mergedProducts.find(p => String(p.id) === String(l.produto_id));
        return [
          l.numero_lote,
          prod?.name || '---',
          l.data_fabricacao || '---',
          l.data_validade,
          fmtNum(l.quantidade_atual),
          l.estado,
          fmt(l.preco_venda),
        ];
      }),
    };
  };

  const handleExportPDF = (tipo: 'validades' | 'stock' | 'dispensacoes') => {
    const tbl = getExportTableData(tipo);
    exportSchoolPDF({
      filename: `farmacia_${tipo}_${new Date().toISOString().split('T')[0]}.pdf`,
      title: tbl.title,
      subtitle: `Exercício Fiscal ${fiscalYear || 'Actual'}`,
      institution: {
        nome: companyData?.name || companyData?.nome_empresa || 'Farmácia ERP',
        nif: companyData?.nif,
        endereco: companyData?.address || companyData?.endereco,
        telefone: companyData?.phone || companyData?.telefone,
        email: companyData?.email,
        logo_url: companyData?.logo_url,
      },
      summaryCards: [
        { label: 'Medicamentos', value: String(stats.totalMedicamentos) },
        { label: 'Lotes Activos', value: String(stats.lotesAtivos) },
        { label: 'Validade < 30d', value: String(stats.lotesEmAlerta30) },
        { label: 'Total Faturado', value: fmt(faturacaoInfo.totalFaturado) },
      ],
      columns: tbl.columns,
      rows: tbl.rows,
      orientation: 'landscape',
    });
  };

  const handleExportExcel = (tipo: 'validades' | 'stock' | 'dispensacoes') => {
    const tbl = getExportTableData(tipo);
    exportSchoolExcel(`farmacia_${tipo}_${new Date().toISOString().split('T')[0]}.xlsx`, 'Farmacia', tbl.columns, tbl.rows);
  };

  const handlePrintReportList = (tipo: 'validades' | 'stock' | 'dispensacoes') => {
    const tbl = getExportTableData(tipo);
    printSchoolReportList({
      filename: `farmacia_${tipo}`,
      title: tbl.title,
      subtitle: `Exercício Fiscal ${fiscalYear || 'Actual'}`,
      institution: {
        nome: companyData?.name || companyData?.nome_empresa || 'Farmácia ERP',
        nif: companyData?.nif,
        endereco: companyData?.address || companyData?.endereco,
        telefone: companyData?.phone || companyData?.telefone,
        email: companyData?.email,
        logo_url: companyData?.logo_url,
      },
      summaryCards: [
        { label: 'Medicamentos', value: String(stats.totalMedicamentos) },
        { label: 'Lotes Activos', value: String(stats.lotesAtivos) },
        { label: 'Total Faturado', value: fmt(faturacaoInfo.totalFaturado) },
      ],
      columns: tbl.columns,
      rows: tbl.rows,
    });
  };

  const last7DaysSales = useMemo(() => {
    const days: { label: string; iso: string; total: number }[] = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const iso = d.toISOString().split('T')[0];
      days.push({ label: iso.slice(8, 10) + '/' + iso.slice(5, 7), iso, total: 0 });
    }
    const dayMap = new Map(days.map(d => [d.iso, d]));
    (faturacaoInfo.vendasRecentes || []).forEach((v: any) => {
      const iso = String(v.data_emissao || '').split('T')[0];
      const slot = dayMap.get(iso);
      if (slot) slot.total += Number(v.total_geral || v.total_liquido || 0);
    });
    if (days.every(d => d.total === 0)) {
      (dispensacoes || []).forEach((dp: any) => {
        const iso = String(dp.data_dispensa || '').split('T')[0];
        const slot = dayMap.get(iso);
        if (slot) slot.total += Number(dp.valor_total || 0);
      });
    }
    const maxVal = Math.max(...days.map(d => d.total), 1);
    return days.map(d => ({ ...d, pct: Math.max(8, Math.round((d.total / maxVal) * 100)) }));
  }, [faturacaoInfo.vendasRecentes, dispensacoes]);

  const todayIso = new Date().toISOString().split('T')[0];
  const dispensasHoje = useMemo(
    () => dispensacoes.filter(d => String(d.data_dispensa || '').startsWith(todayIso)).length,
    [dispensacoes, todayIso]
  );
  const receitasHoje = useMemo(
    () => receitas.filter(r => String(r.data_emissao || '').startsWith(todayIso)).length,
    [receitas, todayIso]
  );
  const totalAlertasCount = stats.lotesExpirados + stats.lotesEmAlerta30;
  const stockUnitsTotal = useMemo(
    () => lotes.reduce((s, l) => s + Number(l.quantidade_atual || 0), 0) || stats.totalMedicamentos,
    [lotes, stats.totalMedicamentos]
  );

  return (
    <div className="space-y-4 pb-12 bg-[#f3f7fc] -m-4 sm:-m-6 p-4 sm:p-6 min-h-screen">
      {/* ─── CABEÇALHO SUPERIOR CLEAN ──────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div>
          <h2 className="text-base sm:text-lg font-black text-[#0a3c7e] leading-tight">Gestão de Farmácia</h2>
          <p className="text-[11px] text-slate-500">Controle, Segurança e Qualidade na Saúde {companyData?.nome_empresa ? `• ${companyData.nome_empresa}` : ''}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={fetchFarmaciaData}
            disabled={loading}
            className="px-3 py-1.5 rounded-none bg-white border border-slate-200/80 text-slate-600 hover:text-[#0e58c5] text-xs font-bold flex items-center gap-1.5 shadow-2xs cursor-pointer"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin text-[#0e58c5]' : ''} />
            <span className="hidden sm:inline">Atualizar</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('alertas')}
            className="relative p-2 rounded-none bg-white border border-slate-200/80 text-slate-600 hover:text-[#0e58c5] shadow-2xs cursor-pointer"
            title="Alertas Sanitários e de Validade"
          >
            <AlertTriangle size={15} />
            {totalAlertasCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center">
                {totalAlertasCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingMedicamento(null);
              setUploadedImageUrl('');
              setUploadedDocUrl('');
              setUploadedDocName('');
              setModalMedicamento(true);
            }}
            className="px-3.5 py-1.5 rounded-none bg-gradient-to-r from-[#0e58c5] to-[#1a73e8] hover:from-[#08449c] hover:to-[#0e58c5] text-white text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Plus size={14} /> Novo Medicamento
          </button>
        </div>
      </div>

      {/* ─── HERO BANNER FARMÁCIA MATCHING REFERENCE IMAGE ─────────────────── */}
      <div className="relative rounded-none overflow-hidden shadow-md min-h-[128px] bg-gradient-to-r from-[#073a82] via-[#0c53ad] to-[#1a72d4] flex items-center">
        <img
          src="/farmacia-hero-banner.jpg"
          alt="Gestão de Farmácia"
          className="absolute right-0 top-0 h-full w-full sm:w-[58%] object-cover object-center opacity-90"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#073a82] via-[#0b4ea4]/92 sm:via-[#0b4ea4]/75 to-transparent" />
        <div className="relative z-10 px-6 py-5 flex items-center justify-between w-full gap-4">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-none bg-white/15 border border-white/25 backdrop-blur-xs text-white flex items-center justify-center shrink-0">
              <Pill size={30} strokeWidth={1.8} />
            </div>
            <div>
              <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">Gestão de Farmácia</h2>
              <p className="text-blue-100 text-xs sm:text-sm font-medium mt-0.5">
                Medicamentos seguros, saúde para todos
              </p>
              <div className="w-12 h-0.5 bg-white/40 rounded-full mt-2" />
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleExportExcel('validades')}
              className="px-3 py-1.5 rounded-none bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-bold flex items-center gap-1.5 backdrop-blur-xs cursor-pointer"
            >
              <FileSpreadsheet size={13} /> Excel
            </button>
            <button
              type="button"
              onClick={() => handleExportPDF('validades')}
              className="px-3 py-1.5 rounded-none bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-bold flex items-center gap-1.5 backdrop-blur-xs cursor-pointer"
            >
              <Download size={13} /> PDF
            </button>
            <button
              type="button"
              onClick={() => handlePrintReportList('validades')}
              className="px-3 py-1.5 rounded-none bg-white/15 hover:bg-white/25 border border-white/25 text-white text-[11px] font-bold flex items-center gap-1.5 backdrop-blur-xs cursor-pointer"
            >
              <Printer size={13} /> Imprimir
            </button>
          </div>
        </div>
      </div>

      {/* ─── SUB-NAVIGATION PILLS WHEN INSIDE A SPECIFIC SECTION ──────────── */}
      {activeTab !== 'dashboard' && (
        <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200/80 rounded-none p-2 shadow-2xs">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-none text-[11px] font-bold bg-[#e8f0fe] text-[#0a4ba8] hover:bg-[#dce8fd] cursor-pointer"
          >
            <BarChart2 size={13} /> Dashboard Farmácia
          </button>
          {[
            { id: 'medicamentos', label: `Medicamentos (${farmaciaProdutos.length})`, icon: Pill },
            { id: 'lotes', label: `Lotes & Validades (${lotes.length})`, icon: Tag },
            { id: 'dispensa', label: 'Dispensa (FEFO)', icon: HeartPulse },
            { id: 'receitas', label: `Receitas (${receitas.length})`, icon: FileText },
            { id: 'clinica', label: `Clínica & Frio (${clinicalDocs.length})`, icon: Thermometer },
            { id: 'compras', label: 'Receção Lotes', icon: Truck },
            { id: 'devolucoes', label: `Devoluções (${devolucoes.length})`, icon: ArrowLeftRight },
            { id: 'transferencias', label: `Transferências (${transferencias.length})`, icon: Navigation },
            { id: 'inventario', label: `Inventário (${inventarios.length})`, icon: ClipboardList },
            { id: 'alertas', label: `Alertas (${totalAlertasCount})`, icon: AlertTriangle },
            { id: 'relatorios', label: 'Relatórios', icon: TrendingUp },
            { id: 'servicos', label: 'Todos Serviços', icon: Shield },
            { id: 'configuracoes', label: 'Configurações', icon: Settings },
          ].map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-none text-[11px] font-bold whitespace-nowrap transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#0e58c5] text-white shadow-2xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon size={13} />
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* ─── TAB 1: DASHBOARD GERAL MATCHING REFERENCE IMAGE ──────────────── */}
      {activeTab === 'dashboard' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* Left 8 Cols: 14 Clean White Navigation Cards */}
            <div className="lg:col-span-8 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {[
                { id: 'dashboard', title: 'Dashboard Farmácia', sub: 'Visão geral do sistema', icon: BarChart2, iconColor: 'text-[#0e58c5]', iconBg: 'bg-blue-50' },
                { id: 'medicamentos', title: 'Medicamentos', sub: `Total: ${fmtNum(stats.totalMedicamentos)}`, subColor: 'text-[#0e58c5]', icon: Pill, iconColor: 'text-blue-600', iconBg: 'bg-blue-50' },
                { id: 'lotes', title: 'Lotes & Validades', sub: `Activos: ${fmtNum(stats.lotesAtivos)}`, subColor: 'text-emerald-600', icon: Calendar, iconColor: 'text-teal-600', iconBg: 'bg-teal-50' },
                { id: 'dispensa', title: 'Dispensa (FEFO)', sub: `Hoje: ${dispensasHoje || dispensacoes.length}`, subColor: 'text-[#0e58c5]', icon: ShoppingCart, iconColor: 'text-blue-600', iconBg: 'bg-blue-50' },
                { id: 'receitas', title: 'Receitas', sub: `Hoje: ${receitasHoje || receitas.length}`, subColor: 'text-[#0e58c5]', icon: FileText, iconColor: 'text-indigo-600', iconBg: 'bg-indigo-50' },
                { id: 'clinica', title: 'Clínica & Frio', sub: clinicalDocs.length > 0 ? `Registos: ${clinicalDocs.length}` : '● Temp. OK', subColor: 'text-emerald-600', icon: Thermometer, iconColor: 'text-sky-600', iconBg: 'bg-sky-50' },
                { id: 'compras', title: 'Recepção Lotes', sub: `Lotes: ${lotes.length}`, subColor: 'text-[#0e58c5]', icon: Package, iconColor: 'text-blue-600', iconBg: 'bg-blue-50' },
                { id: 'devolucoes', title: 'Devoluções', sub: `Registos: ${devolucoes.length}`, subColor: 'text-[#0e58c5]', icon: ArrowLeftRight, iconColor: 'text-indigo-600', iconBg: 'bg-indigo-50' },
                { id: 'transferencias', title: 'Transferências', sub: `Total: ${transferencias.length}`, subColor: 'text-[#0e58c5]', icon: Navigation, iconColor: 'text-blue-600', iconBg: 'bg-blue-50' },
                { id: 'inventario', title: 'Inventário', sub: inventarios.length > 0 ? `${inventarios.length} inventário(s)` : 'Em acompanhamento', subColor: 'text-slate-500', icon: ClipboardList, iconColor: 'text-indigo-600', iconBg: 'bg-indigo-50' },
                { id: 'alertas', title: 'Alertas', sub: `${totalAlertasCount} pendentes`, subColor: totalAlertasCount > 0 ? 'text-rose-600' : 'text-emerald-600', icon: AlertCircle, iconColor: 'text-rose-600', iconBg: 'bg-rose-50' },
                { id: 'relatorios', title: 'Relatórios', sub: 'Acessar relatórios', subColor: 'text-slate-500', icon: TrendingUp, iconColor: 'text-blue-600', iconBg: 'bg-blue-50' },
                { id: 'pos_redirect', title: 'POS Farmácia', sub: `Faturado: ${fmt(stats.totalDispensadoHoje || faturacaoInfo.totalFaturado)}`, subColor: 'text-emerald-600', icon: ShoppingCart, iconColor: 'text-slate-700', iconBg: 'bg-slate-100', span2: true },
                { id: 'configuracoes', title: 'Configurações', sub: 'Personalize o sistema', subColor: 'text-slate-500', icon: Settings, iconColor: 'text-blue-600', iconBg: 'bg-blue-50', span2: true },
              ].map(card => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.id}
                    type="button"
                    onClick={() => {
                      if (card.id === 'pos_redirect') {
                        if (onNavigateToPOS) onNavigateToPOS('farmacia');
                        else if (onNavigateToSales) {
                          window.location.hash = 'pos?activity=farmacia';
                          onNavigateToSales();
                        } else {
                          window.location.hash = 'pos?activity=farmacia';
                        }
                        return;
                      }
                      setActiveTab(card.id as any);
                    }}
                    className={`${card.span2 ? 'sm:col-span-1 xl:col-span-2' : ''} group bg-white hover:bg-[#f7faff] border border-slate-200/80 hover:border-blue-300 rounded-none p-3.5 flex items-center justify-between gap-2.5 text-left shadow-2xs hover:shadow-sm transition-all cursor-pointer`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-none ${card.iconBg} flex items-center justify-center shrink-0`}>
                        <Icon size={20} className={card.iconColor} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-slate-900 truncate">{card.title}</div>
                        <div className={`text-[11px] font-bold truncate mt-0.5 ${card.subColor || 'text-slate-500'}`}>{card.sub}</div>
                      </div>
                    </div>
                    <ArrowRight size={14} className="text-slate-400 group-hover:text-[#0e58c5] shrink-0 transition-colors" />
                  </button>
                );
              })}
            </div>

            {/* Right 4 Cols: Resumo da Farmácia KPIs + 7-Day Sales Chart */}
            <div className="lg:col-span-4 bg-white border border-slate-200/80 rounded-none p-4 flex flex-col justify-between gap-3 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BarChart2 size={16} className="text-[#0e58c5]" />
                  <h3 className="text-sm font-black text-slate-900">Resumo da Farmácia</h3>
                </div>
                <span className="text-[11px] font-semibold text-slate-600 bg-slate-50 border border-slate-200 rounded-none px-2.5 py-1">
                  Hoje
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-[#f8fbff] border border-slate-200/70 rounded-none p-3">
                  <div className="w-7 h-7 rounded-none bg-blue-100/70 text-[#0e58c5] flex items-center justify-center mb-1.5">
                    <Pill size={14} />
                  </div>
                  <div className="text-lg font-black text-slate-900 leading-none">{dispensasHoje || stats.totalDispensacoes}</div>
                  <div className="flex items-center justify-between gap-1 mt-1">
                    <span className="text-[11px] text-slate-500 font-medium">Dispensas</span>
                    <span className="text-[10px] font-bold text-emerald-600">Ativo</span>
                  </div>
                </div>

                <div className="bg-[#f8fbff] border border-slate-200/70 rounded-none p-3">
                  <div className="w-7 h-7 rounded-none bg-blue-100/70 text-[#0e58c5] flex items-center justify-center mb-1.5">
                    <FileText size={14} />
                  </div>
                  <div className="text-lg font-black text-slate-900 leading-none">{receitas.length}</div>
                  <div className="flex items-center justify-between gap-1 mt-1">
                    <span className="text-[11px] text-slate-500 font-medium">Receitas</span>
                    <span className="text-[10px] font-bold text-blue-600">{stats.receitasPendentes} pend.</span>
                  </div>
                </div>

                <div className="bg-[#f8fbff] border border-slate-200/70 rounded-none p-3">
                  <div className="w-7 h-7 rounded-none bg-blue-100/70 text-[#0e58c5] flex items-center justify-center mb-1.5">
                    <DollarSign size={14} />
                  </div>
                  <div className="text-base font-black text-slate-900 leading-none truncate">{fmt(faturacaoInfo.totalFaturado || stats.totalDispensadoHoje)}</div>
                  <div className="text-[11px] text-slate-500 font-medium mt-1">Vendas (POS)</div>
                </div>

                <div className="bg-[#f8fbff] border border-slate-200/70 rounded-none p-3">
                  <div className="w-7 h-7 rounded-none bg-blue-100/70 text-[#0e58c5] flex items-center justify-center mb-1.5">
                    <Package size={14} />
                  </div>
                  <div className="text-lg font-black text-slate-900 leading-none">{fmtNum(stockUnitsTotal)}</div>
                  <div className="text-[11px] text-slate-500 font-medium mt-1">Medicamentos em Stock</div>
                </div>
              </div>

              <div className="pt-1">
                <div className="text-xs font-extrabold text-slate-800 mb-2">Vendas dos Últimos 7 Dias</div>
                <div className="h-24 bg-[#f8fbff] border border-slate-200/60 rounded-none px-3 pt-3 pb-2 flex items-end justify-between gap-2">
                  {last7DaysSales.map(d => (
                    <div key={d.iso} className="flex-1 flex flex-col items-center gap-1 h-full justify-end" title={`${d.label}: ${fmt(d.total)}`}>
                      <div
                        className="w-full max-w-[22px] rounded-t-md bg-gradient-to-t from-[#0e58c5] to-[#4fa3ff] transition-all"
                        style={{ height: `${d.pct}%` }}
                      />
                      <span className="text-[9px] text-slate-400 font-mono leading-none">{d.label}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Bottom Section: Nossos Serviços (Matching Reference Image 5-Card Row) */}
          <div className="bg-white border border-slate-200/80 rounded-none p-4 sm:p-5 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-start gap-2.5">
                <Star size={20} className="text-[#0e58c5] fill-[#0e58c5] shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-black text-slate-900 leading-tight">Nossos Serviços</h3>
                  <p className="text-xs text-slate-500">Explore os nossos serviços, organizados por categorias.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('servicos')}
                className="px-3.5 py-1.5 rounded-none bg-[#f1f6fe] hover:bg-[#e3edfd] border border-blue-200 text-[#0e58c5] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <span>Ver Todos os Serviços</span>
                <ArrowRight size={13} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {[
                {
                  key: 'dispensacao',
                  title: 'Serviços de Balcão',
                  badge: 'DISP',
                  color: 'text-blue-600',
                  bg: 'bg-blue-50',
                  bullets: ['Gestão de Medicamentos & Lotes', 'Receitas & Farmacopeia', 'Conformidade & Calendário ARMED'],
                },
                {
                  key: 'relatorio_armed',
                  title: 'ARMED',
                  badge: 'ARMED',
                  color: 'text-indigo-700',
                  bg: 'bg-indigo-50',
                  descTitle: 'Comunicação Oficial à ARMED',
                  desc: 'Envio de mapas periódicos de consumo de psicotrópicos e antibióticos.',
                },
                {
                  key: 'farmacovigilancia',
                  title: 'RAM',
                  badge: 'RAM',
                  color: 'text-amber-600',
                  bg: 'bg-amber-50',
                  descTitle: 'Notificação de Reacções Adversas (RAM)',
                  desc: 'Ficha amarela de farmacovigilância e reporte de efeitos secundários.',
                },
                {
                  key: 'inventario_farmacia',
                  title: 'INVENT',
                  badge: 'INVENT',
                  color: 'text-emerald-600',
                  bg: 'bg-emerald-50',
                  descTitle: 'Inventário Físico & Quebras',
                  desc: 'Contagem cíclica de medicamentos, registo de avarias e caducidades.',
                },
                {
                  key: 'auditoria_boas_praticas',
                  title: 'BPF',
                  badge: 'BPF',
                  color: 'text-emerald-700',
                  bg: 'bg-emerald-50',
                  descTitle: 'Auditoria de Boas Práticas Farmacêuticas',
                  desc: 'Checklist de conformidade regulamentar das instalações e acondicionamento.',
                },
              ].map(srv => (
                <div key={srv.key} className="bg-[#f8fbff] border border-slate-200/80 rounded-none p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-2 text-center">
                    <div className={`mx-auto w-11 h-11 rounded-none ${srv.bg} ${srv.color} flex items-center justify-center font-black text-xs`}>
                      {srv.badge === 'DISP' ? <Plus size={22} /> : srv.badge}
                    </div>
                    <div className="text-sm font-black text-slate-900">{srv.title}</div>
                    {srv.bullets ? (
                      <div className="text-[11px] text-slate-500 space-y-0.5 leading-snug">
                        {srv.bullets.map(b => <p key={b}>{b}</p>)}
                      </div>
                    ) : (
                      <div className="space-y-1">
                        <p className="text-[11px] font-bold text-slate-800 leading-snug">{srv.descTitle}</p>
                        <p className="text-[10.5px] text-slate-500 leading-snug">{srv.desc}</p>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleSelectPharmacyService(srv.key)}
                    className="w-full py-2 rounded-none bg-gradient-to-r from-[#0e58c5] to-[#1a73e8] hover:from-[#08449c] hover:to-[#0e58c5] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs transition-all cursor-pointer"
                  >
                    <ArrowRight size={13} />
                    <span>Acessar</span>
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Faixa de Alerta Crítico */}
          {(stats.lotesExpirados > 0 || stats.lotesEmAlerta30 > 0) && (
            <div className="p-4 bg-rose-50 border border-rose-200 rounded-none flex items-center justify-between shadow-2xs">
              <div className="flex items-center gap-3">
                <AlertTriangle className="text-rose-600" size={22} />
                <div>
                  <h4 className="text-xs font-bold text-rose-900 uppercase">Alertas Sanitários de Validade</h4>
                  <p className="text-xs text-rose-700 mt-0.5">
                    {stats.lotesExpirados > 0 && <strong>{stats.lotesExpirados} lote(s) expirados no stock (bloqueados contra venda). </strong>}
                    {stats.lotesEmAlerta30 > 0 && `${stats.lotesEmAlerta30} lote(s) expiram nos próximos 30 dias.`}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setActiveTab('lotes')}
                className="px-3.5 py-1.5 rounded-none bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700 transition-colors cursor-pointer"
              >
                Conferir Lotes
              </button>
            </div>
          )}

          {/* Tabela de Lotes com Validade Mais Próxima (Prioridade FEFO) */}
          <div className="bg-white border border-slate-200/80 rounded-none overflow-hidden shadow-2xs">
            <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider">
                Prioridade de Saída FEFO (Lotes com Validade Mais Próxima)
              </h3>
              <button
                onClick={() => setActiveTab('lotes')}
                className="text-xs font-bold text-[#0e58c5] hover:underline flex items-center gap-1 cursor-pointer"
              >
                Ver Todos <ArrowRight size={13} />
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#f4f8fe] border-b border-slate-200 text-slate-600 font-bold uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Nº Lote</th>
                    <th className="p-3">Medicamento / Produto</th>
                    <th className="p-3">Validade</th>
                    <th className="p-3">Qtd em Stock</th>
                    <th className="p-3">Prateleira</th>
                    <th className="p-3">Estado</th>
                    <th className="p-3 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {lotes.slice(0, 6).map(l => {
                    const prod = mergedProducts.find(p => String(p.id) === String(l.produto_id));
                    return (
                      <tr key={l.id} className="hover:bg-blue-50/40 transition-colors">
                        <td className="p-3 font-mono font-bold text-slate-900">{l.numero_lote}</td>
                        <td className="p-3 font-semibold text-slate-800">{prod?.name || 'Medicamento'}</td>
                        <td className="p-3 font-bold text-slate-900">{l.data_validade}</td>
                        <td className="p-3 text-slate-700 font-bold">{fmtNum(l.quantidade_atual)} un</td>
                        <td className="p-3 text-slate-600">{l.localizacao_prateleira || 'Prateleira A'}</td>
                        <td className="p-3">
                          <StatusBadge status={l.estado} />
                        </td>
                        <td className="p-3 text-right">
                          <button
                            onClick={() => {
                              setActiveTab('dispensa');
                              if (prod) handleAddProdutoToDispensa(prod);
                            }}
                            className="px-3 py-1 rounded-none bg-[#0e58c5] text-white text-[10px] font-bold hover:bg-[#08449c] transition-all cursor-pointer"
                          >
                            Dispensar
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {lotes.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400">
                        Nenhum lote farmacêutico registado até ao momento.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB EXTRA: TODOS OS SERVIÇOS FARMACÊUTICOS ───────────────────── */}
      {activeTab === 'servicos' && (
        <PharmacyServicesCards onSelectService={handleSelectPharmacyService} />
      )}

      {/* ─── TAB 2: MEDICAMENTOS & PRODUTOS DE SAÚDE ───────────────────────── */}
      {activeTab === 'medicamentos' && (
        <div className="space-y-6">
          <div className="bg-white border border-zinc-200 p-4 flex flex-col md:flex-row items-center justify-between gap-3 shadow-sm">
            <div className="flex flex-1 items-center gap-3 w-full">
              <div className="relative flex-1">
                <Search size={16} className="absolute left-3 top-2.5 text-zinc-400" />
                <input
                  type="text"
                  placeholder="Pesquisar por nome comercial, princípio ativo, código ou fabricante..."
                  value={searchTerm}
                  onChange={e => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 border border-zinc-300 text-xs focus:outline-none focus:border-[#059669]"
                />
              </div>

              <select
                value={filterCategoria}
                onChange={e => setFilterCategoria(e.target.value)}
                className="border border-zinc-300 py-2 px-3 text-xs font-bold text-zinc-700 focus:outline-none focus:border-[#059669]"
              >
                <option value="TODAS">Todas as Categorias</option>
                <option value="Medicamentos">Medicamentos</option>
                <option value="Higiene">Higiene & Cuidados</option>
                <option value="Cosméticos">Cosméticos</option>
                <option value="Suplementos">Suplementos</option>
                <option value="Material Hospitalar">Material Hospitalar</option>
                <option value="Produtos de Bebé">Produtos de Bebé</option>
              </select>
            </div>

            <button
              onClick={() => {
                setEditingMedicamento(null);
                setModalMedicamento(true);
              }}
              className="px-4 py-2 bg-[#059669] text-white text-xs font-black uppercase tracking-wider hover:bg-[#047857] flex items-center gap-1.5 shadow whitespace-nowrap"
            >
              <Plus size={15} /> Registar Medicamento
            </button>
          </div>

          <div className="bg-white border border-zinc-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#059669] text-white font-bold uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Código / Nome</th>
                    <th className="p-3">Princípio Ativo (DCI)</th>
                    <th className="p-3">Dosagem / Forma</th>
                    <th className="p-3">Lotes Ativos</th>
                    <th className="p-3">Stock Total</th>
                    <th className="p-3">Preço Venda</th>
                    <th className="p-3">Controlo</th>
                    <th className="p-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {farmaciaProdutos
                    .filter(p => {
                      const matchSearch =
                        `${p.name} ${(p as any).codigo || ''} ${p.extra?.principio_ativo || ''} ${p.extra?.laboratorio_fabricante || ''}`
                          .toLowerCase()
                          .includes(searchTerm.toLowerCase());
                      const matchCat = filterCategoria === 'TODAS' || p.category === filterCategoria || (p as any).categoria === filterCategoria;
                      return matchSearch && matchCat;
                    })
                    .map(p => (
                      <tr key={p.id} className="hover:bg-zinc-50/80 transition-colors">
                        <td className="p-3">
                          <div className="flex items-center gap-2.5">
                            {(p as any).imagem_url || (p as any).image ? (
                              <img
                                src={(p as any).imagem_url || (p as any).image}
                                alt={p.name}
                                className="w-9 h-9 object-cover border border-zinc-200 bg-white shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700 shrink-0">
                                <Pill size={14} />
                              </div>
                            )}
                            <div>
                              <span className="font-mono text-[10px] text-zinc-500 block">{(p as any).codigo || (p as any).code || 'S/C'}</span>
                              <span className="font-bold text-zinc-900">{p.name}</span>
                            </div>
                          </div>
                        </td>
                        <td className="p-3 font-medium text-zinc-700">{p.extra?.principio_ativo || '---'}</td>
                        <td className="p-3 text-zinc-600">
                          {p.extra?.dosagem || 'N/D'} <br />
                          <span className="text-[10px] text-zinc-400">{p.extra?.forma_farmaceutica || 'Comprimido'}</span>
                        </td>
                        <td className="p-3 font-semibold text-zinc-800">{p.lotes.length} lotes</td>
                        <td className="p-3">
                          <span className={`font-black ${p.stockCalculado <= Number(p.min_stock || 5) ? 'text-red-600' : 'text-zinc-900'}`}>
                            {fmtNum(p.stockCalculado)} un
                          </span>
                        </td>
                        <td className="p-3 font-bold text-emerald-800">{fmt(Number(p.price || (p as any).preco_venda || 0))}</td>
                        <td className="p-3">
                          {p.extra?.requer_receita ? (
                            <span className="px-2 py-0.5 bg-rose-100 text-rose-800 text-[9px] font-black uppercase">Receita Obrigatória</span>
                          ) : (
                            <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[9px] font-bold uppercase">Isento</span>
                          )}
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setTargetProdutoIdLote(String(p.id));
                                setEditingLote(null);
                                setModalLote(true);
                              }}
                              title="Adicionar Novo Lote"
                              className="px-2 py-1 bg-zinc-100 hover:bg-[#059669] hover:text-white text-zinc-700 text-[10px] font-bold uppercase transition-all"
                            >
                              + Lote
                            </button>
                            <button
                              onClick={() => {
                                setEditingMedicamento(p);
                                setModalMedicamento(true);
                              }}
                              title="Editar Ficha Clínica"
                              className="p-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 transition-colors"
                            >
                              <Edit2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 3: LOTES & VALIDADES (MÉTODO FEFO) ─────────────────────────── */}
      {activeTab === 'lotes' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between bg-white border border-zinc-200 p-4 shadow-sm">
            <div>
              <h3 className="text-xs font-black text-[#059669] uppercase tracking-wider">Gestão Individual de Lotes e Validades</h3>
              <p className="text-xs text-zinc-500">
                Acompanhamento rigoroso de validade e aplicação estrita do princípio FEFO (First Expire, First Out)
              </p>
            </div>
            <button
              onClick={() => {
                setEditingLote(null);
                setTargetProdutoIdLote('');
                setModalLote(true);
              }}
              className="px-4 py-2 bg-[#059669] text-white text-xs font-black uppercase tracking-wider hover:bg-[#047857] flex items-center gap-1.5 shadow"
            >
              <Plus size={15} /> Novo Lote
            </button>
          </div>

          <div className="bg-white border border-zinc-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#059669] text-white font-bold uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Nº Lote</th>
                    <th className="p-3">Medicamento / Produto</th>
                    <th className="p-3">Validade</th>
                    <th className="p-3">Stock Atual</th>
                    <th className="p-3">Custo Unitário</th>
                    <th className="p-3">Preço Venda</th>
                    <th className="p-3">Prateleira</th>
                    <th className="p-3">Estado</th>
                    <th className="p-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {lotes.map(l => {
                    const prod = mergedProducts.find(p => String(p.id) === String(l.produto_id));
                    const expirado = new Date(l.data_validade) < new Date();

                    return (
                      <tr key={l.id} className="hover:bg-zinc-50/80 transition-colors">
                        <td className="p-3 font-mono font-bold text-zinc-900">{l.numero_lote}</td>
                        <td className="p-3 font-semibold text-zinc-800">{prod?.name || 'Medicamento'}</td>
                        <td className="p-3 font-bold text-zinc-900">
                          {l.data_validade} {expirado && <span className="text-red-600 block text-[9px]">EXPIRADO</span>}
                        </td>
                        <td className="p-3 font-black text-zinc-900">{fmtNum(l.quantidade_atual)} un</td>
                        <td className="p-3 text-zinc-600">{fmt(l.custo_unitario)}</td>
                        <td className="p-3 font-bold text-emerald-800">{fmt(l.preco_venda)}</td>
                        <td className="p-3 text-zinc-600">{l.localizacao_prateleira || 'Prateleira A'}</td>
                        <td className="p-3">
                          <StatusBadge status={expirado ? 'Expirado' : l.estado} />
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleToggleLoteEstado(l)}
                              title={l.estado === 'Bloqueado' ? 'Desbloquear Lote' : 'Colocar em Quarentena / Bloquear'}
                              className={`p-1.5 transition-colors ${l.estado === 'Bloqueado' ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-rose-50 text-rose-700 hover:bg-rose-100'}`}
                            >
                              {l.estado === 'Bloqueado' ? <Unlock size={13} /> : <Lock size={13} />}
                            </button>
                            <button
                              onClick={() => {
                                setEditingLote(l);
                                setModalLote(true);
                              }}
                              className="p-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 transition-colors"
                            >
                              <Edit2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {lotes.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-zinc-500">
                        Nenhum lote registado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 4: TERMINAL DE DISPENSA COM FEFO ───────────────────────────── */}
      {activeTab === 'dispensa' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Coluna Esquerda: Catálogo Rápido de Medicamentos */}
          <div className="lg:col-span-2 bg-white border border-zinc-200 p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <h3 className="text-xs font-black text-[#059669] uppercase tracking-wider flex items-center gap-2">
                <HeartPulse size={16} /> Seleção Rápida de Medicamentos (Saída Automática FEFO)
              </h3>
            </div>

            <div className="relative">
              <Search size={16} className="absolute left-3 top-2.5 text-zinc-400" />
              <input
                type="text"
                placeholder="Pesquisar medicamento por nome ou código de barras..."
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2 border border-zinc-300 text-xs focus:outline-none focus:border-[#059669]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[500px] overflow-y-auto">
              {farmaciaProdutos
                .filter(p => p.name.toLowerCase().includes(searchTerm.toLowerCase()))
                .map(p => {
                  const fefoLote = getFefoLoteForProduct(p.id);
                  return (
                    <div
                      key={p.id}
                      onClick={() => handleAddProdutoToDispensa(p)}
                      className="border border-zinc-200 p-3 hover:border-[#059669] hover:bg-zinc-50 cursor-pointer transition-all flex flex-col justify-between"
                    >
                      <div>
                        <span className="text-[10px] text-zinc-400 font-mono">{(p as any).codigo || 'S/C'}</span>
                        <h4 className="font-bold text-zinc-900 text-xs">{p.name}</h4>
                        <p className="text-[10px] text-zinc-500">
                          {p.extra?.dosagem || ''} {p.extra?.forma_farmaceutica || ''}
                        </p>
                      </div>

                      <div className="mt-3 pt-2 border-t border-zinc-100 flex items-center justify-between">
                        <span className="text-xs font-black text-emerald-800">{fmt(Number(p.price || (p as any).preco_venda || 0))}</span>
                        {fefoLote ? (
                          <span className="text-[9px] bg-emerald-100 text-emerald-800 px-1.5 py-0.5 font-bold">
                            Lote {fefoLote.numero_lote} (Val: {fefoLote.data_validade})
                          </span>
                        ) : (
                          <span className="text-[9px] bg-red-100 text-red-800 px-1.5 py-0.5 font-bold">Sem Lote Válido</span>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Coluna Direita: Carrinho da Dispensa & Emissão de Fatura */}
          <div className="bg-white border border-zinc-200 p-5 shadow-sm space-y-4 flex flex-col justify-between">
            <div className="space-y-4">
              <h3 className="text-xs font-black text-zinc-800 uppercase tracking-wider pb-2 border-b border-zinc-100 flex items-center gap-2">
                <ShoppingCart size={15} /> Balcão de Dispensa ({dispensaCart.length})
              </h3>

              <div className="space-y-2">
                <label className="block text-[10px] font-black text-zinc-500 uppercase tracking-wider">Cliente / Utente</label>
                <select
                  value={dispensaClienteId}
                  onChange={e => setDispensaClienteId(e.target.value)}
                  className="w-full border border-zinc-300 p-2 text-xs font-medium focus:outline-none focus:border-[#059669]"
                >
                  <option value="">Consumidor Final (Balcão)</option>
                  {clients.map(c => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({(c as any).tax_id || c.nif || 'S/NIF'})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <label className="block text-[10px] font-black text-zinc-500 uppercase tracking-wider">Associar Receita Médica (Opcional)</label>
                <select
                  value={dispensaReceitaId}
                  onChange={e => setDispensaReceitaId(e.target.value)}
                  className="w-full border border-zinc-300 p-2 text-xs font-medium focus:outline-none focus:border-[#059669]"
                >
                  <option value="">Sem Receita Médica</option>
                  {receitas
                    .filter(r => r.estado !== 'Dispensada')
                    .map(r => (
                      <option key={r.id} value={r.id}>
                        Nº {r.numero_receita} - Paciente: {r.paciente_nome}
                      </option>
                    ))}
                </select>
              </div>

              {/* Lista do Carrinho */}
              <div className="divide-y divide-zinc-100 max-h-64 overflow-y-auto">
                {dispensaCart.map((item, idx) => (
                  <div key={idx} className="py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <p className="font-bold text-zinc-900">{item.produto.name}</p>
                      <p className="text-[10px] text-zinc-500">
                        Lote: {item.lote.numero_lote} • Val: {item.lote.data_validade}
                      </p>
                      <span className="text-[10px] text-zinc-600">
                        {item.quantidade} x {fmt(item.precoUnitario)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-black text-zinc-900">{fmt(item.subtotal)}</span>
                      <button
                        onClick={() => setDispensaCart(dispensaCart.filter((_, i) => i !== idx))}
                        className="p-1 text-zinc-400 hover:text-red-600"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                ))}
                {dispensaCart.length === 0 && (
                  <p className="text-center py-8 text-zinc-400 text-xs">Carrinho de dispensa vazio.</p>
                )}
              </div>
            </div>

            {/* Total e Botão Faturar */}
            <div className="pt-4 border-t border-zinc-200 space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-xs font-bold text-zinc-500 uppercase">Total a Pagar:</span>
                <span className="text-xl font-black text-emerald-800">
                  {fmt(dispensaCart.reduce((acc, i) => acc + i.subtotal, 0))}
                </span>
              </div>

              <button
                onClick={handleFinalizarDispensaComFatura}
                disabled={dispensaCart.length === 0}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm transition-all"
              >
                <FileCheck size={16} />
                Finalizar Dispensa & Emitir Fatura
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 5: RECEITAS MÉDICAS ───────────────────────────────────────── */}
      {activeTab === 'receitas' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between bg-white border border-zinc-200 p-4 shadow-sm">
            <div>
              <h3 className="text-xs font-black text-[#059669] uppercase tracking-wider">Arquivo de Receitas e Prescrições Médicas</h3>
              <p className="text-xs text-zinc-500">
                Registo de prescritores, pacientes e retenção de receitas para fármacos controlados
              </p>
            </div>
            <button
              onClick={() => {
                setEditingReceita(null);
                setModalReceita(true);
              }}
              className="px-4 py-2 bg-[#059669] text-white text-xs font-black uppercase tracking-wider hover:bg-[#047857] flex items-center gap-1.5 shadow"
            >
              <Plus size={15} /> Registar Receita
            </button>
          </div>

          <div className="bg-white border border-zinc-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#059669] text-white font-bold uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Nº Receita</th>
                    <th className="p-3">Data Emissão</th>
                    <th className="p-3">Paciente</th>
                    <th className="p-3">Prescritor (Médico)</th>
                    <th className="p-3">Nº Ordem</th>
                    <th className="p-3">Estado</th>
                    <th className="p-3 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {receitas.map(r => (
                    <tr key={r.id} className="hover:bg-zinc-50/80 transition-colors">
                      <td className="p-3 font-mono font-bold text-zinc-900">{r.numero_receita}</td>
                      <td className="p-3 text-zinc-600">{r.data_emissao}</td>
                      <td className="p-3 font-semibold text-zinc-900">{r.paciente_nome}</td>
                      <td className="p-3 text-zinc-700">{r.prescritor_nome || 'Dr. N/D'}</td>
                      <td className="p-3 font-mono text-zinc-600">{r.prescritor_ordem_medicos || '---'}</td>
                      <td className="p-3">
                        <StatusBadge status={r.estado} />
                      </td>
                      <td className="p-3 text-right">
                        <button
                          onClick={() => {
                            setEditingReceita(r);
                            setModalReceita(true);
                          }}
                          className="p-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 transition-colors"
                        >
                          <Edit2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {receitas.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-8 text-center text-zinc-500">
                        Nenhuma receita médica registada.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 6: RECEÇÃO DE MERCADORIA & COMPRAS ─────────────────────────── */}
      {activeTab === 'compras' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between bg-white border border-zinc-200 p-4 shadow-sm">
            <div>
              <h3 className="text-xs font-black text-[#059669] uppercase tracking-wider">Receção de Mercadorias & Entrada por Lote</h3>
              <p className="text-xs text-zinc-500">
                Registo de lotes e datas de validade conferidas na entrega do fornecedor farmacêutico
              </p>
            </div>
            <button
              onClick={() => {
                setEditingLote(null);
                setModalLote(true);
              }}
              className="px-4 py-2 bg-[#059669] text-white text-xs font-black uppercase tracking-wider hover:bg-[#047857] flex items-center gap-1.5 shadow"
            >
              <Plus size={15} /> Registar Entrada de Lote
            </button>
          </div>

          <div className="bg-white border border-zinc-200 p-6 shadow-sm">
            <p className="text-xs text-zinc-600 leading-relaxed">
              O fluxo de Compras e Fornecedores está perfeitamente integrado com a área de <strong>Compras</strong> central do ERP.
              Ao rececionar uma encomenda de medicamentos ou produtos de saúde, clique no botão acima para registar os respetivos
              números de lote, data de validade conferida e prateleira de armazenamento.
            </p>
          </div>
        </div>
      )}

      {/* ─── TAB 7: DEVOLUÇÕES ──────────────────────────────────────────────── */}
      {activeTab === 'devolucoes' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between bg-white border border-zinc-200 p-4 shadow-sm">
            <div>
              <h3 className="text-xs font-black text-[#059669] uppercase tracking-wider">Registo de Devoluções Farmacêuticas</h3>
              <p className="text-xs text-zinc-500">
                Devoluções de clientes, produtos danificados, produtos expirados e devoluções a fornecedores
              </p>
            </div>
            <button
              onClick={() => setModalDevolucao(true)}
              className="px-4 py-2 bg-[#059669] text-white text-xs font-black uppercase tracking-wider hover:bg-[#047857] flex items-center gap-1.5 shadow"
            >
              <Plus size={15} /> Nova Devolução
            </button>
          </div>

          <div className="bg-white border border-zinc-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#059669] text-white font-bold uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Data</th>
                    <th className="p-3">Tipo</th>
                    <th className="p-3">Medicamento</th>
                    <th className="p-3">Qtd</th>
                    <th className="p-3">Motivo</th>
                    <th className="p-3">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {devolucoes.map(d => {
                    const prod = mergedProducts.find(p => String(p.id) === String(d.produto_id));
                    return (
                      <tr key={d.id} className="hover:bg-zinc-50/80 transition-colors">
                        <td className="p-3 text-zinc-600">{d.data_devolucao}</td>
                        <td className="p-3 font-bold uppercase text-zinc-800">{d.tipo}</td>
                        <td className="p-3 font-semibold text-zinc-900">{prod?.name || '---'}</td>
                        <td className="p-3 font-black text-rose-700">{fmtNum(d.quantidade)} un</td>
                        <td className="p-3 text-zinc-600">{d.motivo}</td>
                        <td className="p-3">
                          <StatusBadge status={d.estado} />
                        </td>
                      </tr>
                    );
                  })}
                  {devolucoes.length === 0 && (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-zinc-500">
                        Nenhuma devolução registada.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 7B: TRANSFERÊNCIAS INTERNAS DE STOCK ────────────────────────── */}
      {activeTab === 'transferencias' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between bg-white border border-zinc-200 p-4 shadow-sm">
            <div>
              <h3 className="text-xs font-black text-[#059669] uppercase tracking-wider">Transferências Entre Armazéns / Balcões</h3>
              <p className="text-xs text-zinc-500">Rastreio de movimentações internas de medicamentos e lotes entre secções</p>
            </div>
            <button
              onClick={() => setModalTransferencia(true)}
              className="px-4 py-2 bg-[#059669] text-white text-xs font-black uppercase tracking-wider hover:bg-[#047857] flex items-center gap-1.5 shadow"
            >
              <Plus size={15} /> Nova Transferência
            </button>
          </div>
          <div className="bg-white border border-zinc-200 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#059669] text-white font-bold uppercase text-[10px]">
                <tr>
                  <th className="p-3">Data</th>
                  <th className="p-3">Medicamento</th>
                  <th className="p-3">Origem</th>
                  <th className="p-3">Destino</th>
                  <th className="p-3">Qtd</th>
                  <th className="p-3">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {transferencias.map((t: any) => {
                  const prod = mergedProducts.find(p => String(p.id) === String(t.produto_id));
                  return (
                    <tr key={t.id} className="hover:bg-zinc-50">
                      <td className="p-3 text-zinc-600">{t.data_transferencia || t.created_at?.slice(0, 10)}</td>
                      <td className="p-3 font-semibold text-zinc-900">{prod?.name || '---'}</td>
                      <td className="p-3">{t.origem || 'Armazém Central'}</td>
                      <td className="p-3">{t.destino || 'Balcão'}</td>
                      <td className="p-3 font-black">{fmtNum(t.quantidade)} un</td>
                      <td className="p-3"><StatusBadge status={t.estado || 'Concluída'} /></td>
                    </tr>
                  );
                })}
                {transferencias.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-zinc-500">Nenhuma transferência registada.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─── TAB 7C: MONITORIZAÇÃO CLÍNICA, CADEIA DE FRIO & FARMACOVIGILÂNCIA ─── */}
      {activeTab === 'clinica' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-zinc-200 p-4 shadow-sm">
            <div>
              <h3 className="text-xs font-black text-[#059669] uppercase tracking-wider flex items-center gap-2">
                <Stethoscope size={16} /> Controlo Clínico, Cadeia de Frio &amp; Farmacovigilância (Ligado à BD)
              </h3>
              <p className="text-xs text-zinc-500">
                Registos persistentes de Triagem de Utentes, Monitorização Térmica (2°C–8°C), Notificações RAM e Auditorias BPF
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                { key: 'farmacia_triagem', label: 'Triagem Clínica', icon: Stethoscope, cls: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
                { key: 'farmacia_frio', label: 'Cadeia de Frio (2–8°C)', icon: Thermometer, cls: 'bg-cyan-50 text-cyan-800 border-cyan-300' },
                { key: 'farmacia_ram', label: 'Farmacovigilância RAM', icon: ShieldAlert, cls: 'bg-rose-50 text-rose-800 border-rose-300' },
                { key: 'farmacia_bpf', label: 'Boas Práticas (BPF)', icon: Shield, cls: 'bg-indigo-50 text-indigo-800 border-indigo-300' },
              ].map(sub => {
                const SIcon = sub.icon;
                return (
                  <button
                    key={sub.key}
                    onClick={() => setClinicalTipo(sub.key as any)}
                    className={`px-3 py-1.5 text-[11px] font-bold uppercase border flex items-center gap-1.5 ${
                      clinicalTipo === sub.key ? sub.cls : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
                    }`}
                  >
                    <SIcon size={13} /> {sub.label}
                  </button>
                );
              })}
              <button
                onClick={() => setModalClinical(true)}
                className="px-4 py-1.5 bg-[#059669] text-white text-xs font-black uppercase hover:bg-[#047857] flex items-center gap-1.5 shadow"
              >
                <Plus size={14} /> Novo Registo
              </button>
            </div>
          </div>

          <div className="bg-white border border-zinc-200 shadow-sm overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#059669] text-white font-bold uppercase text-[10px]">
                <tr>
                  <th className="p-3">Data</th>
                  <th className="p-3">Categoria</th>
                  <th className="p-3">Assunto / Medição</th>
                  <th className="p-3">Detalhes / Observações</th>
                  <th className="p-3">Responsável</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {clinicalDocs.filter(c => c.tipo === clinicalTipo).map((c: any) => (
                  <tr key={c.id} className="hover:bg-zinc-50">
                    <td className="p-3 text-zinc-600">{c.data_emissao || c.created_at?.slice(0, 10)}</td>
                    <td className="p-3 font-bold uppercase text-emerald-800">{String(c.tipo).replace('farmacia_', '')}</td>
                    <td className="p-3 font-semibold text-zinc-900">{c.titulo_documento || c.nome}</td>
                    <td className="p-3 text-zinc-600">{c.descricao || '---'}</td>
                    <td className="p-3 text-zinc-700">{c.criado_por || 'Farmacêutico'}</td>
                  </tr>
                ))}
                {clinicalDocs.filter(c => c.tipo === clinicalTipo).length === 0 && (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-zinc-500">
                      Nenhum registo clínico nesta secção. Clique em "+ Novo Registo" para gravar na base de dados.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ─── TAB 8: INVENTÁRIO FÍSICO ───────────────────────────────────────── */}
      {activeTab === 'inventario' && (
        <div className="space-y-6">
          <div className="flex items-center justify-between bg-white border border-zinc-200 p-4 shadow-sm">
            <div>
              <h3 className="text-xs font-black text-[#059669] uppercase tracking-wider">Inventário Físico & Contagem de Lotes</h3>
              <p className="text-xs text-zinc-500">
                Auditoria de stock físico vs stock do sistema com justificação obrigatória de desvios
              </p>
            </div>
            <button
              onClick={() => setModalInventario(true)}
              className="px-4 py-2 bg-[#059669] text-white text-xs font-black uppercase tracking-wider hover:bg-[#047857] flex items-center gap-1.5 shadow"
            >
              <Plus size={15} /> Novo Inventário
            </button>
          </div>

          <div className="bg-white border border-zinc-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#059669] text-white font-bold uppercase text-[10px]">
                  <tr>
                    <th className="p-3">Nº Inventário</th>
                    <th className="p-3">Data</th>
                    <th className="p-3">Tipo</th>
                    <th className="p-3">Responsável</th>
                    <th className="p-3">Estado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {inventarios.map(inv => (
                    <tr key={inv.id} className="hover:bg-zinc-50/80 transition-colors">
                      <td className="p-3 font-mono font-bold text-zinc-900">{inv.numero_inventario}</td>
                      <td className="p-3 text-zinc-600">{inv.data_inventario}</td>
                      <td className="p-3">{inv.tipo}</td>
                      <td className="p-3 text-zinc-700">{inv.responsavel || '---'}</td>
                      <td className="p-3">
                        <StatusBadge status={inv.estado} />
                      </td>
                    </tr>
                  ))}
                  {inventarios.length === 0 && (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-zinc-500">
                        Nenhum inventário registado até ao momento.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 9: CENTRAL DE ALERTAS ──────────────────────────────────────── */}
      {activeTab === 'alertas' && (
        <div className="space-y-6">
          <div className="bg-white border border-zinc-200 p-6 shadow-sm space-y-4">
            <h3 className="text-xs font-black text-[#059669] uppercase tracking-wider pb-3 border-b border-zinc-100">
              Central de Alertas Farmacêuticos
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-red-200 bg-red-50 p-4 rounded-none space-y-2">
                <h4 className="font-bold text-red-900 text-xs uppercase flex items-center gap-2">
                  <AlertCircle size={16} /> Lotes Expirados ({stats.lotesExpirados})
                </h4>
                <p className="text-xs text-red-700">
                  Produtos que ultrapassaram a data limite de validade. Bloqueados automaticamente contra dispensa pelo sistema.
                </p>
              </div>

              <div className="border border-amber-200 bg-amber-50 p-4 rounded-none space-y-2">
                <h4 className="font-bold text-amber-900 text-xs uppercase flex items-center gap-2">
                  <Clock size={16} /> Validade Próxima (&lt; 30 Dias) ({stats.lotesEmAlerta30})
                </h4>
                <p className="text-xs text-amber-700">
                  Priorizar a sua saída imediata via método FEFO ou transferir para campanha promocional autorizada.
                </p>
              </div>

              <div className="border border-zinc-200 bg-zinc-50 p-4 rounded-none space-y-2">
                <h4 className="font-bold text-zinc-800 text-xs uppercase flex items-center gap-2">
                  <Package size={16} /> Ruptura de Stock / Stock Mínimo ({stats.produtosStockBaixo})
                </h4>
                <p className="text-xs text-zinc-600">
                  Medicamentos e produtos com quantidade total abaixo do stock mínimo de segurança configurado.
                </p>
              </div>

              <div className="border border-blue-200 bg-blue-50 p-4 rounded-none space-y-2">
                <h4 className="font-bold text-blue-900 text-xs uppercase flex items-center gap-2">
                  <FileText size={16} /> Receitas em Análise ({stats.receitasPendentes})
                </h4>
                <p className="text-xs text-blue-700">
                  Prescrições aguardando conferência farmacêutica e confirmação de retenção.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 10: RELATÓRIOS FARMACÊUTICOS COMPLETOS COM FACTURAÇÃO AUTOMÁTICA & PRÉ-VISUALIZAÇÃO ─── */}
      {activeTab === 'relatorios' && (
        <div className="space-y-6">
          {/* BARRA DE PRÉ-VISUALIZAÇÃO & EXPORTAÇÃO */}
          <div className="bg-white border border-emerald-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h3 className="text-sm font-black text-[#059669] uppercase tracking-wider">
                Relatórios Farmacêuticos Oficiais & Auditoria Fiscal
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                Facturação automática calculada, valorização de stock a preço de custo e venda, margens brutas e validades (FEFO)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setPreviewReportType('faturacao')}
                className="px-3.5 py-2 bg-[#059669] text-white text-xs font-black uppercase tracking-wider hover:bg-[#047857] flex items-center gap-1.5 shadow cursor-pointer transition-all"
              >
                <Eye size={14} /> Pré-visualizar Facturação
              </button>
              <button
                onClick={() => setPreviewReportType('stock')}
                className="px-3.5 py-2 bg-emerald-800 text-white text-xs font-black uppercase tracking-wider hover:bg-emerald-900 flex items-center gap-1.5 shadow cursor-pointer transition-all"
              >
                <Eye size={14} /> Pré-visualizar Stock & Margens
              </button>
              <button
                onClick={() => setPreviewReportType('validades')}
                className="px-3.5 py-2 bg-zinc-800 text-white text-xs font-black uppercase tracking-wider hover:bg-black flex items-center gap-1.5 shadow cursor-pointer transition-all"
              >
                <Eye size={14} /> Pré-visualizar Validades
              </button>
              <button
                onClick={() => handleExportExcel('stock')}
                className="px-3 py-2 border border-emerald-200 bg-white text-emerald-800 text-xs font-bold uppercase hover:bg-emerald-50 flex items-center gap-1.5 shadow-xs"
              >
                <FileSpreadsheet size={14} /> Excel Stock
              </button>
              <button
                onClick={() => handleExportPDF('stock')}
                className="px-3 py-2 border border-zinc-300 bg-white text-zinc-800 text-xs font-bold uppercase hover:bg-zinc-50 flex items-center gap-1.5 shadow-xs"
              >
                <Download size={14} /> PDF Stock
              </button>
              <button
                onClick={() => handlePrintReportList('validades')}
                className="px-3 py-2 border border-zinc-300 bg-white text-zinc-800 text-xs font-bold uppercase hover:bg-zinc-50 flex items-center gap-1.5 shadow-xs"
              >
                <Printer size={14} /> Imprimir Lista
              </button>
            </div>
          </div>

          {/* 1. SEÇÃO DE FACTURAÇÃO AUTOMÁTICA */}
          <div className="bg-white border border-zinc-200 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <div className="flex items-center gap-2">
                <DollarSign size={18} className="text-[#059669]" />
                <h4 className="text-xs font-black text-[#059669] uppercase tracking-wider">
                  Facturação Automática da Farmácia (Documentos Emitidos)
                </h4>
              </div>
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 bg-emerald-100 text-emerald-800">
                {faturacaoInfo.qtdVendas} Operações Registadas
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 bg-emerald-50/60 border border-emerald-200">
                <span className="text-[10px] font-black uppercase text-emerald-700">Total Faturado Global</span>
                <p className="text-xl font-black text-emerald-950 mt-1">{fmt(faturacaoInfo.totalFaturado)}</p>
                <span className="text-[10px] text-emerald-600">Valor bruto processado</span>
              </div>
              <div className="p-4 bg-zinc-50 border border-zinc-200">
                <span className="text-[10px] font-black uppercase text-zinc-500">Imposto IVA Liquidado</span>
                <p className="text-xl font-black text-zinc-800 mt-1">{fmt(faturacaoInfo.totalIVA)}</p>
                <span className="text-[10px] text-zinc-500">Arrecadação fiscal</span>
              </div>
              <div className="p-4 bg-zinc-50 border border-zinc-200">
                <span className="text-[10px] font-black uppercase text-zinc-500">Descontos Concedidos</span>
                <p className="text-xl font-black text-zinc-800 mt-1">{fmt(faturacaoInfo.totalDescontos)}</p>
                <span className="text-[10px] text-zinc-500">Campanhas e convénios</span>
              </div>
              <div className="p-4 bg-emerald-100/70 border border-emerald-300">
                <span className="text-[10px] font-black uppercase text-emerald-800">Ticket Médio por Venda</span>
                <p className="text-xl font-black text-emerald-900 mt-1">{fmt(faturacaoInfo.ticketMedio)}</p>
                <span className="text-[10px] text-emerald-700">Média de compra / utente</span>
              </div>
            </div>

            {/* Tabela de Vendas Recentes da Farmácia */}
            {faturacaoInfo.vendasRecentes.length > 0 && (
              <div className="pt-2">
                <h5 className="text-[11px] font-bold uppercase text-zinc-600 mb-2">Vendas e Faturas Mais Recentes:</h5>
                <div className="overflow-x-auto border border-zinc-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#059669] text-white text-[10px] uppercase">
                      <tr>
                        <th className="p-2.5">Documento</th>
                        <th className="p-2.5">Data / Hora</th>
                        <th className="p-2.5">Cliente / Utente</th>
                        <th className="p-2.5">Forma de Pagamento</th>
                        <th className="p-2.5 text-right">Líquido</th>
                        <th className="p-2.5 text-right">IVA</th>
                        <th className="p-2.5 text-right">Total Geral</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 bg-white">
                      {faturacaoInfo.vendasRecentes.map((d: any) => (
                        <tr key={d.id} className="hover:bg-emerald-50/40">
                          <td className="p-2.5 font-mono font-bold text-emerald-900">{d.numero_documento || d.tipo_documento}</td>
                          <td className="p-2.5 text-zinc-500">{d.data_emissao ? new Date(d.data_emissao).toLocaleDateString('pt-AO') : '---'}</td>
                          <td className="p-2.5 font-medium text-zinc-800">{d.cliente_nome || 'Consumidor Final'}</td>
                          <td className="p-2.5 font-semibold text-zinc-600">{d.forma_pagamento || 'Numerário'}</td>
                          <td className="p-2.5 text-right font-mono text-zinc-700">{fmt(d.total_liquido)}</td>
                          <td className="p-2.5 text-right font-mono text-zinc-500">{fmt(d.total_iva)}</td>
                          <td className="p-2.5 text-right font-mono font-bold text-emerald-900">{fmt(d.total_geral)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* 2. SEÇÃO DE RELATÓRIO DE PRODUTOS & VALORIZAÇÃO DE STOCK */}
          <div className="bg-white border border-zinc-200 p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-100">
              <div className="flex items-center gap-2">
                <Package size={18} className="text-[#059669]" />
                <h4 className="text-xs font-black text-[#059669] uppercase tracking-wider">
                  Relatório de Produtos Inseridos & Valorização de Stock Farmacêutico
                </h4>
              </div>
              <span className="text-[10px] font-bold uppercase px-2 py-0.5 bg-zinc-100 text-zinc-700">
                {farmaciaProdutos.length} Artigos Cadastrados
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 bg-zinc-50 border border-zinc-200">
                <span className="text-[10px] font-black uppercase text-zinc-500">Unidades Físicas em Stock</span>
                <p className="text-xl font-black text-zinc-900 mt-1">{fmtNum(stockFinancialStats.unidadesTotais)}</p>
                <span className="text-[10px] text-zinc-500">Soma de todos os lotes ativos</span>
              </div>
              <div className="p-4 bg-amber-50 border border-amber-200">
                <span className="text-[10px] font-black uppercase text-amber-800">Custo Total de Aquisição</span>
                <p className="text-xl font-black text-amber-950 mt-1">{fmt(stockFinancialStats.custoTotal)}</p>
                <span className="text-[10px] text-amber-700">Investimento imobilizado</span>
              </div>
              <div className="p-4 bg-emerald-50 border border-emerald-200">
                <span className="text-[10px] font-black uppercase text-emerald-800">Valor Potencial de Venda</span>
                <p className="text-xl font-black text-emerald-950 mt-1">{fmt(stockFinancialStats.vendaTotal)}</p>
                <span className="text-[10px] text-emerald-700">Receita bruta projetada</span>
              </div>
              <div className="p-4 bg-emerald-100 border border-emerald-300">
                <span className="text-[10px] font-black uppercase text-emerald-900">Margem Bruta Teórica</span>
                <p className="text-xl font-black text-emerald-900 mt-1">{fmt(stockFinancialStats.margemBruta)}</p>
                <span className="text-[10px] font-bold text-emerald-800">
                  Markup Médio: +{stockFinancialStats.margemPercentual.toFixed(1)}%
                </span>
              </div>
            </div>

            {/* Tabela dos Principais Medicamentos em Stock */}
            <div className="pt-2">
              <h5 className="text-[11px] font-bold uppercase text-zinc-600 mb-2">Quadro Analítico de Medicamentos & Margens:</h5>
              <div className="overflow-x-auto border border-zinc-200 max-h-96">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#059669] text-white text-[10px] uppercase sticky top-0">
                    <tr>
                      <th className="p-2.5">Medicamento / DCI</th>
                      <th className="p-2.5 text-center">Forma / Dosagem</th>
                      <th className="p-2.5 text-center">Lotes Activos</th>
                      <th className="p-2.5 text-right">Stock</th>
                      <th className="p-2.5 text-right">P. Custo Médio</th>
                      <th className="p-2.5 text-right">P. Venda</th>
                      <th className="p-2.5 text-right">Valor Stock (Venda)</th>
                      <th className="p-2.5 text-right">Margem Est.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white">
                    {farmaciaProdutos.slice(0, 30).map(p => {
                      const stockQtd = p.stockCalculado || 0;
                      const custoUn = Number((p as any).preco_custo || (p as any).cost_price || p.lotes?.[0]?.custo_unitario || 0);
                      const vendaUn = Number(p.price || p.lotes?.[0]?.preco_venda || 0);
                      const valorVenda = stockQtd * vendaUn;
                      const margem = vendaUn - custoUn;
                      return (
                        <tr key={p.id} className="hover:bg-emerald-50/30">
                          <td className="p-2.5">
                            <strong className="text-zinc-900 block">{p.name}</strong>
                            <span className="text-[10px] text-zinc-400">{p.extra?.principio_ativo || 'DCI Não Especificada'}</span>
                          </td>
                          <td className="p-2.5 text-center text-zinc-600">{p.extra?.dosagem || '---'} • {p.extra?.forma_farmaceutica || '---'}</td>
                          <td className="p-2.5 text-center font-bold text-zinc-700">{p.lotes?.length || 0}</td>
                          <td className="p-2.5 text-right font-mono font-bold text-zinc-900">{fmtNum(stockQtd)}</td>
                          <td className="p-2.5 text-right font-mono text-zinc-600">{fmt(custoUn)}</td>
                          <td className="p-2.5 text-right font-mono font-bold text-emerald-900">{fmt(vendaUn)}</td>
                          <td className="p-2.5 text-right font-mono font-bold text-zinc-900">{fmt(valorVenda)}</td>
                          <td className="p-2.5 text-right font-mono font-bold text-emerald-700">
                            {custoUn > 0 ? `+${((margem / custoUn) * 100).toFixed(0)}%` : '---'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL DE PRÉ-VISUALIZAÇÃO DE RELATÓRIO ANTES DE IMPRIMIR ─────────────────── */}
      {previewReportType && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[9999] flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border border-zinc-300 w-full max-w-5xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
            {/* Header da Barra de Ferramentas de Impressão */}
            <div className="bg-[#059669] text-white px-6 py-3.5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Printer size={18} />
                <span className="text-xs font-black uppercase tracking-wider">
                  Pré-visualização Oficial para Impressão & Auditoria Farmacêutica
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => window.print()}
                  className="px-3.5 py-1.5 bg-white text-[#059669] text-xs font-black uppercase hover:bg-emerald-50 flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Printer size={14} /> Imprimir Agora
                </button>
                <button
                  onClick={() => handleExportPDF('validades')}
                  className="px-3.5 py-1.5 bg-emerald-800 text-white text-xs font-black uppercase hover:bg-emerald-900 flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Download size={14} /> Baixar PDF
                </button>
                <button
                  onClick={() => setPreviewReportType(null)}
                  className="px-3 py-1.5 bg-black/20 hover:bg-black/40 text-white text-xs font-bold uppercase rounded cursor-pointer ml-2"
                >
                  Fechar ✕
                </button>
              </div>
            </div>

            {/* Conteúdo em Formato de Folha de Impressão (Papel A4) */}
            <div className="p-8 overflow-y-auto flex-1 bg-white space-y-6 text-zinc-900 font-sans print:p-0">
              {/* Timbrado da Empresa */}
              <div className="border-b-2 border-[#059669] pb-4 flex justify-between items-start">
                <div>
                  <h1 className="text-xl font-black text-[#059669] tracking-tight uppercase">
                    {companyData?.name || 'SISTEMA INTEGRADO DE FARMÁCIA'}
                  </h1>
                  <p className="text-xs text-zinc-600 mt-0.5">
                    NIF: {companyData?.nif || '999999999'} • {companyData?.address || 'Angola'}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    Tel: {companyData?.phone || '+244 923 000 000'} • Email: {companyData?.email || 'farmacia@agt.co.ao'}
                  </p>
                </div>
                <div className="text-right">
                  <span className="inline-block px-3 py-1 bg-emerald-100 text-emerald-900 text-xs font-black uppercase border border-emerald-300">
                    {previewReportType === 'faturacao' && 'RELATÓRIO DE FACTURAÇÃO'}
                    {previewReportType === 'stock' && 'MAPA DE STOCK & VALORIZAÇÃO'}
                    {previewReportType === 'validades' && 'MAPA DE VALIDADES & FEFO'}
                  </span>
                  <p className="text-[11px] text-zinc-500 mt-1 font-mono">
                    Emitido a: {new Date().toLocaleDateString('pt-AO')} às {new Date().toLocaleTimeString('pt-AO')}
                  </p>
                  <p className="text-[10px] text-zinc-400">Exercício Fiscal: {fiscalYear || 'Actual'}</p>
                </div>
              </div>

              {/* Corpo do Relatório: Facturação */}
              {previewReportType === 'faturacao' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-4 gap-3">
                    <div className="p-3 border border-zinc-200 bg-zinc-50">
                      <div className="text-[10px] font-bold text-zinc-500 uppercase">Facturação Bruta</div>
                      <div className="text-base font-black text-zinc-900">{fmt(faturacaoInfo.totalFaturado)}</div>
                    </div>
                    <div className="p-3 border border-zinc-200 bg-zinc-50">
                      <div className="text-[10px] font-bold text-zinc-500 uppercase">Total IVA</div>
                      <div className="text-base font-black text-zinc-900">{fmt(faturacaoInfo.totalIVA)}</div>
                    </div>
                    <div className="p-3 border border-zinc-200 bg-zinc-50">
                      <div className="text-[10px] font-bold text-zinc-500 uppercase">Total Descontos</div>
                      <div className="text-base font-black text-zinc-900">{fmt(faturacaoInfo.totalDescontos)}</div>
                    </div>
                    <div className="p-3 border border-emerald-300 bg-emerald-50">
                      <div className="text-[10px] font-bold text-emerald-800 uppercase">Facturação Líquida</div>
                      <div className="text-base font-black text-emerald-950">{fmt(faturacaoInfo.totalLiquido)}</div>
                    </div>
                  </div>

                  <table className="w-full text-left text-xs border border-zinc-200">
                    <thead className="bg-[#059669] text-white text-[10px] uppercase">
                      <tr>
                        <th className="p-2">Documento</th>
                        <th className="p-2">Data</th>
                        <th className="p-2">Utente / Cliente</th>
                        <th className="p-2">Pagamento</th>
                        <th className="p-2 text-right">Líquido</th>
                        <th className="p-2 text-right">IVA</th>
                        <th className="p-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {faturacaoInfo.vendasRecentes.map((d: any) => (
                        <tr key={d.id}>
                          <td className="p-2 font-mono font-bold">{d.numero_documento}</td>
                          <td className="p-2">{d.data_emissao ? new Date(d.data_emissao).toLocaleDateString('pt-AO') : '---'}</td>
                          <td className="p-2">{d.cliente_nome || 'Consumidor Final'}</td>
                          <td className="p-2">{d.forma_pagamento || 'Numerário'}</td>
                          <td className="p-2 text-right font-mono">{fmt(d.total_liquido)}</td>
                          <td className="p-2 text-right font-mono">{fmt(d.total_iva)}</td>
                          <td className="p-2 text-right font-mono font-bold">{fmt(d.total_geral)}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-zinc-100 font-bold">
                      <tr>
                        <td colSpan={4} className="p-2 text-right uppercase text-[10px]">Totais Globais:</td>
                        <td className="p-2 text-right font-mono">{fmt(faturacaoInfo.totalLiquido)}</td>
                        <td className="p-2 text-right font-mono">{fmt(faturacaoInfo.totalIVA)}</td>
                        <td className="p-2 text-right font-mono font-black text-[#059669]">{fmt(faturacaoInfo.totalFaturado)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {/* Corpo do Relatório: Stock & Margens */}
              {previewReportType === 'stock' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-4 gap-3">
                    <div className="p-3 border border-zinc-200 bg-zinc-50">
                      <div className="text-[10px] font-bold text-zinc-500 uppercase">Qtd Unidades</div>
                      <div className="text-base font-black text-zinc-900">{fmtNum(stockFinancialStats.unidadesTotais)}</div>
                    </div>
                    <div className="p-3 border border-zinc-200 bg-zinc-50">
                      <div className="text-[10px] font-bold text-zinc-500 uppercase">Custo Total de Stock</div>
                      <div className="text-base font-black text-zinc-900">{fmt(stockFinancialStats.custoTotal)}</div>
                    </div>
                    <div className="p-3 border border-zinc-200 bg-zinc-50">
                      <div className="text-[10px] font-bold text-zinc-500 uppercase">Venda Total Prevista</div>
                      <div className="text-base font-black text-zinc-900">{fmt(stockFinancialStats.vendaTotal)}</div>
                    </div>
                    <div className="p-3 border border-emerald-300 bg-emerald-50">
                      <div className="text-[10px] font-bold text-emerald-800 uppercase">Margem Bruta Prevista</div>
                      <div className="text-base font-black text-emerald-950">{fmt(stockFinancialStats.margemBruta)}</div>
                    </div>
                  </div>

                  <table className="w-full text-left text-xs border border-zinc-200">
                    <thead className="bg-[#059669] text-white text-[10px] uppercase">
                      <tr>
                        <th className="p-2">Medicamento</th>
                        <th className="p-2">Princípio Ativo</th>
                        <th className="p-2 text-right">Stock</th>
                        <th className="p-2 text-right">P. Custo</th>
                        <th className="p-2 text-right">P. Venda</th>
                        <th className="p-2 text-right">Subtotal Custo</th>
                        <th className="p-2 text-right">Subtotal Venda</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {farmaciaProdutos.map(p => {
                        const qtd = p.stockCalculado || 0;
                        const custo = Number((p as any).preco_custo || p.lotes?.[0]?.custo_unitario || 0);
                        const venda = Number(p.price || p.lotes?.[0]?.preco_venda || 0);
                        return (
                          <tr key={p.id}>
                            <td className="p-2 font-bold">{p.name}</td>
                            <td className="p-2 text-zinc-600">{p.extra?.principio_ativo || '---'}</td>
                            <td className="p-2 text-right font-mono">{fmtNum(qtd)}</td>
                            <td className="p-2 text-right font-mono">{fmt(custo)}</td>
                            <td className="p-2 text-right font-mono">{fmt(venda)}</td>
                            <td className="p-2 text-right font-mono">{fmt(qtd * custo)}</td>
                            <td className="p-2 text-right font-mono font-bold">{fmt(qtd * venda)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-zinc-100 font-bold">
                      <tr>
                        <td colSpan={5} className="p-2 text-right uppercase text-[10px]">Totais do Inventário:</td>
                        <td className="p-2 text-right font-mono">{fmt(stockFinancialStats.custoTotal)}</td>
                        <td className="p-2 text-right font-mono font-black text-[#059669]">{fmt(stockFinancialStats.vendaTotal)}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {/* Corpo do Relatório: Validades */}
              {previewReportType === 'validades' && (
                <div className="space-y-4">
                  <table className="w-full text-left text-xs border border-zinc-200">
                    <thead className="bg-[#059669] text-white text-[10px] uppercase">
                      <tr>
                        <th className="p-2">Nº Lote</th>
                        <th className="p-2">Medicamento</th>
                        <th className="p-2">Data Fabrico</th>
                        <th className="p-2">Data Validade</th>
                        <th className="p-2 text-right">Qtd Stock</th>
                        <th className="p-2">Estado</th>
                        <th className="p-2 text-right">P. Venda</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200">
                      {lotes.map(l => {
                        const prod = mergedProducts.find(p => String(p.id) === String(l.produto_id));
                        return (
                          <tr key={l.id}>
                            <td className="p-2 font-mono font-bold text-zinc-900">{l.numero_lote}</td>
                            <td className="p-2 font-semibold">{prod?.name || '---'}</td>
                            <td className="p-2 text-zinc-500">{l.data_fabricacao || '---'}</td>
                            <td className="p-2 font-bold">{l.data_validade}</td>
                            <td className="p-2 text-right font-mono font-bold">{fmtNum(l.quantidade_atual)}</td>
                            <td className="p-2"><StatusBadge status={l.estado} /></td>
                            <td className="p-2 text-right font-mono">{fmt(l.preco_venda)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Assinaturas Oficiais de Conformidade */}
              <div className="pt-8 border-t border-zinc-200 grid grid-cols-2 gap-8 text-center text-xs">
                <div>
                  <div className="border-b border-zinc-400 w-3/4 mx-auto mb-2"></div>
                  <strong className="block text-zinc-800">Responsável pelo Registo</strong>
                  <span className="text-[10px] text-zinc-500">{user?.name || user?.email || 'Operador Autorizado'}</span>
                </div>
                <div>
                  <div className="border-b border-zinc-400 w-3/4 mx-auto mb-2"></div>
                  <strong className="block text-zinc-800">Diretor Técnico / Farmacêutico</strong>
                  <span className="text-[10px] text-zinc-500">Cédula Profissional / Carimbo</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── TAB 11: CONFIGURAÇÕES PERSISTENTES NO SUPABASE ─────────────────── */}
      {activeTab === 'configuracoes' && (
        <div className="bg-white border border-zinc-200 p-6 shadow-sm max-w-2xl space-y-4">
          <h3 className="text-xs font-black text-[#059669] uppercase tracking-wider pb-3 border-b border-zinc-100">
            Definições Operacionais da Farmácia (Conectado ao Supabase)
          </h3>
          <div className="space-y-3 text-xs text-zinc-700">
            <div className="flex items-center justify-between p-3 bg-zinc-50 border border-zinc-200">
              <div>
                <strong className="block text-zinc-900">Bloqueio Automático de Lotes Expirados</strong>
                <span className="text-zinc-500 text-[11px]">Impede a venda e dispensa de produtos fora do prazo (FEFO)</span>
              </div>
              <button
                type="button"
                onClick={() => handleToggleConfig('bloquear_expirados', !(configuracao?.bloquear_expirados ?? true))}
                className={`px-3 py-1 font-bold text-[10px] uppercase cursor-pointer ${
                  (configuracao?.bloquear_expirados ?? true)
                    ? 'bg-emerald-600 text-white'
                    : 'bg-zinc-200 text-zinc-700'
                }`}
              >
                {(configuracao?.bloquear_expirados ?? true) ? 'Ativo' : 'Desativado'}
              </button>
            </div>

            <div className="flex items-center justify-between p-3 bg-zinc-50 border border-zinc-200">
              <div>
                <strong className="block text-zinc-900">Exigir Receita Médica para Controlados</strong>
                <span className="text-zinc-500 text-[11px]">Solicita retenção obrigatória de receita na dispensa de psicotrópicos</span>
              </div>
              <button
                type="button"
                onClick={() => handleToggleConfig('exigir_receita_controlados', !(configuracao?.exigir_receita_controlados ?? true))}
                className={`px-3 py-1 font-bold text-[10px] uppercase cursor-pointer ${
                  (configuracao?.exigir_receita_controlados ?? true)
                    ? 'bg-emerald-600 text-white'
                    : 'bg-zinc-200 text-zinc-700'
                }`}
              >
                {(configuracao?.exigir_receita_controlados ?? true) ? 'Ativo' : 'Desativado'}
              </button>
            </div>

            <div className="flex items-center justify-between p-3 bg-zinc-50 border border-zinc-200">
              <div>
                <strong className="block text-zinc-900">Antecedência de Alerta de Validade (Dias)</strong>
                <span className="text-zinc-500 text-[11px]">Dias de aviso antes do vencimento do lote</span>
              </div>
              <select
                value={configuracao?.dias_alerta_validade ?? 30}
                onChange={e => handleToggleConfig('dias_alerta_validade', Number(e.target.value))}
                className="border border-zinc-300 bg-white px-2.5 py-1 text-xs font-bold"
              >
                <option value={15}>15 dias</option>
                <option value={30}>30 dias</option>
                <option value={60}>60 dias</option>
                <option value={90}>90 dias</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: REGISTAR / EDITAR MEDICAMENTO ──────────────────────────── */}
      {modalMedicamento && (
        <ModalBase
          title={editingMedicamento ? 'Editar Ficha do Medicamento' : 'Registar Novo Medicamento'}
          icon={Pill}
          onClose={() => {
            setModalMedicamento(false);
            setEditingMedicamento(null);
          }}
          onSubmit={handleSaveMedicamento}
          submitting={submitting}
          maxWidth="max-w-4xl"
        >
          <Field label="Nome Comercial do Medicamento *" half>
            <Inp name="name" defaultValue={editingMedicamento?.name || ''} required placeholder="Ex: Paracetamol 500mg" />
          </Field>

          <Field label="Princípio Ativo (DCI) *" half>
            <Inp name="principio_ativo" defaultValue={editingMedicamento?.extra?.principio_ativo || ''} required placeholder="Ex: Paracetamol" />
          </Field>

          <Field label="Código Interno / Referência" half>
            <Inp name="codigo" defaultValue={editingMedicamento?.codigo || editingMedicamento?.code || ''} placeholder="Ex: MED-001" />
          </Field>

          <Field label="Código de Barras (EAN)" half>
            <Inp name="barcode" defaultValue={editingMedicamento?.barcode || ''} placeholder="Ex: 560123456789" />
          </Field>

          <Field label="Dosagem" half>
            <Inp name="dosagem" defaultValue={editingMedicamento?.extra?.dosagem || ''} placeholder="Ex: 500mg, 10mg/ml" />
          </Field>

          <Field label="Forma Farmacêutica" half>
            <Sel name="forma_farmaceutica" defaultValue={editingMedicamento?.extra?.forma_farmaceutica || 'Comprimido'}>
              <option value="Comprimido">Comprimido</option>
              <option value="Cápsula">Cápsula</option>
              <option value="Xarope">Xarope</option>
              <option value="Ampola / Injetável">Ampola / Injetável</option>
              <option value="Pomada / Creme">Pomada / Creme</option>
              <option value="Gotas">Gotas</option>
              <option value="Suspensão">Suspensão</option>
              <option value="Supositório">Supositório</option>
              <option value="Spray">Spray</option>
            </Sel>
          </Field>

          <Field label="Via de Administração" half>
            <Sel name="via_administracao" defaultValue={editingMedicamento?.extra?.via_administracao || 'Oral'}>
              <option value="Oral">Oral</option>
              <option value="Intravenosa / Injetável">Intravenosa / Injetável</option>
              <option value="Tópica">Tópica</option>
              <option value="Inalatória">Inalatória</option>
              <option value="Ocular">Ocular</option>
              <option value="Nasal">Nasal</option>
              <option value="Retal">Retal</option>
            </Sel>
          </Field>

          <Field label="Categoria do Produto" half>
            <Sel name="category" defaultValue={editingMedicamento?.category || 'Medicamentos'}>
              <option value="Medicamentos">Medicamentos</option>
              <option value="Higiene">Higiene & Cuidados</option>
              <option value="Cosméticos">Cosméticos</option>
              <option value="Suplementos">Suplementos</option>
              <option value="Material Hospitalar">Material Hospitalar</option>
              <option value="Produtos de Bebé">Produtos de Bebé</option>
            </Sel>
          </Field>

          <Field label="Laboratório / Fabricante" half>
            <Inp name="laboratorio_fabricante" defaultValue={editingMedicamento?.extra?.laboratorio_fabricante || ''} placeholder="Ex: Pfizer, Novartis, Generis" />
          </Field>

          <Field label="País de Origem" half>
            <Inp name="pais_origem" defaultValue={editingMedicamento?.extra?.pais_origem || 'Portugal'} />
          </Field>

          <Field label="Preço de Custo (AOA)" half>
            <Inp type="number" name="preco_custo" defaultValue={editingMedicamento?.cost_price || editingMedicamento?.preco_custo || 0} />
          </Field>

          <Field label="Preço de Venda (AOA) *" half>
            <Inp type="number" name="preco_venda" defaultValue={editingMedicamento?.price || editingMedicamento?.preco_venda || 0} required />
          </Field>

          <Field label="Stock Mínimo de Alerta" half>
            <Inp type="number" name="min_stock" defaultValue={editingMedicamento?.min_stock || 10} />
          </Field>

          <Field label="Taxa de Imposto / IVA (%)" half>
            <Inp type="number" name="iva_taxa" defaultValue={editingMedicamento?.iva_taxa || 14} />
          </Field>

          <Field label="Controlo de Receita Médica" half>
            <Sel name="requer_receita" defaultValue={editingMedicamento?.extra?.requer_receita ? 'true' : 'false'}>
              <option value="false">Isento de Receita Médica</option>
              <option value="true">Obrigatório Apresentar Receita</option>
            </Sel>
          </Field>

          <Field label="Medicamento Psicotrópico / Narcótico" half>
            <Sel name="medicamento_controlado" defaultValue={editingMedicamento?.extra?.medicamento_controlado ? 'true' : 'false'}>
              <option value="false">Não (Geral)</option>
              <option value="true">Sim (Registo Especial)</option>
            </Sel>
          </Field>

          <Field label="Posologia e Instruções Gerais">
            <Tex rows={2} name="posologia_geral" defaultValue={editingMedicamento?.extra?.posologia_geral || ''} placeholder="Ex: 1 comprimido de 8 em 8 horas após as refeições" />
          </Field>
        </ModalBase>
      )}

      {/* ─── MODAL: NOVO / EDITAR LOTE ──────────────────────────────────────── */}
      {modalLote && (
        <ModalBase
          title={editingLote ? 'Editar Lote Farmacêutico' : 'Registar Entrada de Lote'}
          icon={Tag}
          onClose={() => {
            setModalLote(false);
            setEditingLote(null);
            setTargetProdutoIdLote('');
          }}
          onSubmit={handleSaveLote}
          submitting={submitting}
        >
          <Field label="Medicamento / Produto *" half>
            <Sel name="produto_id" defaultValue={targetProdutoIdLote || editingLote?.produto_id || ''} required>
              <option value="">Selecione o medicamento...</option>
              {mergedProducts.map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} ({(p as any).codigo || 'S/C'})
                </option>
              ))}
            </Sel>
          </Field>

          <Field label="Número do Lote *" half>
            <Inp name="numero_lote" defaultValue={editingLote?.numero_lote || `LT-${Date.now().toString().slice(-6)}`} required placeholder="Ex: LOT2025/08" />
          </Field>

          <Field label="Data de Validade *" half>
            <Inp type="date" name="data_validade" defaultValue={editingLote?.data_validade || ''} required />
          </Field>

          <Field label="Data de Fabricação" half>
            <Inp type="date" name="data_fabricacao" defaultValue={editingLote?.data_fabricacao || ''} />
          </Field>

          <Field label="Quantidade Recebida / Atual *" half>
            <Inp type="number" name="quantidade" defaultValue={editingLote?.quantidade_atual || 100} required />
          </Field>

          <Field label="Custo Unitário (AOA)" half>
            <Inp type="number" name="custo_unitario" defaultValue={editingLote?.custo_unitario || 0} />
          </Field>

          <Field label="Preço de Venda Praticado (AOA)" half>
            <Inp type="number" name="preco_venda" defaultValue={editingLote?.preco_venda || 0} />
          </Field>

          <Field label="Fornecedor da Compra" half>
            <Sel name="fornecedor_id" defaultValue={editingLote?.fornecedor_id || ''}>
              <option value="">Selecione o Fornecedor...</option>
              {suppliers.map(s => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Sel>
          </Field>

          <Field label="Localização / Prateleira" half>
            <Inp name="localizacao_prateleira" defaultValue={editingLote?.localizacao_prateleira || 'Prateleira A-01'} />
          </Field>

          <Field label="Estado do Lote" half>
            <Sel name="estado" defaultValue={editingLote?.estado || 'Disponível'}>
              <option value="Disponível">Disponível</option>
              <option value="Próximo da validade">Próximo da validade</option>
              <option value="Bloqueado">Bloqueado (Quarentena)</option>
              <option value="Expirado">Expirado</option>
            </Sel>
          </Field>
        </ModalBase>
      )}

      {/* ─── MODAL: RECEITA MÉDICA ─────────────────────────────────────────── */}
      {modalReceita && (
        <ModalBase
          title={editingReceita ? 'Editar Receita Médica' : 'Registar Receita Médica'}
          icon={FileText}
          onClose={() => {
            setModalReceita(false);
            setEditingReceita(null);
          }}
          onSubmit={handleSaveReceita}
          submitting={submitting}
        >
          <Field label="Número da Receita *" half>
            <Inp name="numero_receita" defaultValue={editingReceita?.numero_receita || `REC-${Date.now().toString().slice(-6)}`} required />
          </Field>

          <Field label="Data de Emissão *" half>
            <Inp type="date" name="data_emissao" defaultValue={editingReceita?.data_emissao || new Date().toISOString().split('T')[0]} required />
          </Field>

          <Field label="Nome do Paciente *" half>
            <Inp name="paciente_nome" defaultValue={editingReceita?.paciente_nome || ''} required placeholder="Nome completo do paciente" />
          </Field>

          <Field label="Nº de Identificação / BI" half>
            <Inp name="paciente_identificacao" defaultValue={editingReceita?.paciente_identificacao || ''} placeholder="Ex: 001234567LA045" />
          </Field>

          <Field label="Médico Prescritor" half>
            <Inp name="prescritor_nome" defaultValue={editingReceita?.prescritor_nome || ''} placeholder="Ex: Dr. Manuel dos Santos" />
          </Field>

          <Field label="Nº Carteira / Ordem dos Médicos" half>
            <Inp name="prescritor_ordem_medicos" defaultValue={editingReceita?.prescritor_ordem_medicos || ''} placeholder="Ex: OM-4567" />
          </Field>

          <Field label="Instituição de Saúde / Hospital" half>
            <Inp name="instituicao_saude" defaultValue={editingReceita?.instituicao_saude || ''} placeholder="Ex: Hospital Central" />
          </Field>

          <Field label="Estado da Receita" half>
            <Sel name="estado" defaultValue={editingReceita?.estado || 'Recebida'}>
              <option value="Recebida">Recebida</option>
              <option value="Em análise">Em análise</option>
              <option value="Dispensada">Dispensada</option>
              <option value="Parcialmente dispensada">Parcialmente dispensada</option>
              <option value="Cancelada">Cancelada</option>
            </Sel>
          </Field>

          <Field label="URL do Documento Digitalizado">
            <Inp name="documento_url" defaultValue={editingReceita?.documento_url || ''} placeholder="https://..." />
          </Field>

          <Field label="Observações & Medicamentos Prescritos">
            <Tex rows={3} name="observacoes" defaultValue={editingReceita?.observacoes || ''} placeholder="Medicamentos descritos na receita, dosagem indicada..." />
          </Field>
        </ModalBase>
      )}

      {/* ─── MODAL: DEVOLUÇÃO FARMACÊUTICA ──────────────────────────────────── */}
      {modalDevolucao && (
        <ModalBase
          title="Registar Devolução Farmacêutica"
          icon={ArrowLeftRight}
          onClose={() => setModalDevolucao(false)}
          onSubmit={handleSaveDevolucao}
          submitting={submitting}
        >
          <Field label="Medicamento *" half>
            <Sel name="produto_id" required>
              <option value="">Selecione o medicamento...</option>
              {mergedProducts.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Sel>
          </Field>
          <Field label="Lote (opcional)" half>
            <Sel name="lote_id">
              <option value="">Sem lote específico</option>
              {lotes.map(l => (
                <option key={l.id} value={l.id}>{l.numero_lote} (Val: {l.data_validade})</option>
              ))}
            </Sel>
          </Field>
          <Field label="Tipo de Devolução *" half>
            <Sel name="tipo" defaultValue="Cliente">
              <option value="Cliente">Devolução de Cliente</option>
              <option value="Fornecedor">Devolução a Fornecedor</option>
              <option value="Expirado / Quebra">Produto Expirado / Avaria</option>
            </Sel>
          </Field>
          <Field label="Quantidade *" half>
            <Inp type="number" name="quantidade" min={1} defaultValue={1} required />
          </Field>
          <Field label="Data *" half>
            <Inp type="date" name="data_devolucao" defaultValue={new Date().toISOString().split('T')[0]} required />
          </Field>
          <Field label="Estado" half>
            <Sel name="estado" defaultValue="Registada">
              <option value="Registada">Registada</option>
              <option value="Aprovada">Aprovada</option>
              <option value="Concluída">Concluída</option>
            </Sel>
          </Field>
          <Field label="Motivo da Devolução *">
            <Tex rows={2} name="motivo" required placeholder="Descreva o motivo técnico ou comercial..." />
          </Field>
        </ModalBase>
      )}

      {/* ─── MODAL: INVENTÁRIO FÍSICO ────────────────────────────────────────── */}
      {modalInventario && (
        <ModalBase
          title="Registar Inventário Físico"
          icon={ClipboardList}
          onClose={() => setModalInventario(false)}
          onSubmit={handleSaveInventario}
          submitting={submitting}
        >
          <Field label="Nº Inventário *" half>
            <Inp name="numero_inventario" defaultValue={`INV-${Date.now().toString().slice(-6)}`} required />
          </Field>
          <Field label="Data *" half>
            <Inp type="date" name="data_inventario" defaultValue={new Date().toISOString().split('T')[0]} required />
          </Field>
          <Field label="Tipo de Contagem" half>
            <Sel name="tipo" defaultValue="Contagem Geral FEFO">
              <option value="Contagem Geral FEFO">Contagem Geral FEFO</option>
              <option value="Controlados / Psicotrópicos">Controlados / Psicotrópicos</option>
              <option value="Cadeia de Frio">Cadeia de Frio</option>
            </Sel>
          </Field>
          <Field label="Responsável *" half>
            <Inp name="responsavel" defaultValue={user?.name || user?.email || 'Farmacêutico'} required />
          </Field>
          <Field label="Estado" half>
            <Sel name="estado" defaultValue="Concluído">
              <option value="Em Curso">Em Curso</option>
              <option value="Concluído">Concluído</option>
              <option value="Auditado">Auditado</option>
            </Sel>
          </Field>
          <Field label="Observações">
            <Tex rows={2} name="observacoes" placeholder="Desvios detetados, acertos de stock..." />
          </Field>
        </ModalBase>
      )}

      {/* ─── MODAL: TRANSFERÊNCIA INTERNA ────────────────────────────────────── */}
      {modalTransferencia && (
        <ModalBase
          title="Registar Transferência Interna"
          icon={Navigation}
          onClose={() => setModalTransferencia(false)}
          onSubmit={handleSaveTransferencia}
          submitting={submitting}
        >
          <Field label="Medicamento *" half>
            <Sel name="produto_id" required>
              <option value="">Selecione o medicamento...</option>
              {mergedProducts.map(p => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </Sel>
          </Field>
          <Field label="Quantidade *" half>
            <Inp type="number" name="quantidade" min={1} defaultValue={1} required />
          </Field>
          <Field label="Origem *" half>
            <Inp name="origem" defaultValue="Armazém Central" required />
          </Field>
          <Field label="Destino *" half>
            <Inp name="destino" defaultValue="Balcão Dispensação" required />
          </Field>
          <Field label="Data *" half>
            <Inp type="date" name="data_transferencia" defaultValue={new Date().toISOString().split('T')[0]} required />
          </Field>
          <Field label="Responsável" half>
            <Inp name="responsavel" defaultValue={user?.name || 'Operador'} />
          </Field>
        </ModalBase>
      )}

      {/* ─── MODAL: REGISTO CLÍNICO / FRIO / FARMACOVIGILÂNCIA ───────────────── */}
      {modalClinical && (
        <ModalBase
          title="Registo Clínico, Cadeia de Frio ou Farmacovigilância"
          icon={Stethoscope}
          onClose={() => setModalClinical(false)}
          onSubmit={handleSaveClinicalDoc}
          submitting={submitting}
        >
          <Field label="Área Clínica *" half>
            <Sel name="tipo" defaultValue={clinicalTipo}>
              <option value="farmacia_triagem">Triagem Rápida de Utentes</option>
              <option value="farmacia_frio">Registo Térmico Cadeia de Frio (2–8°C)</option>
              <option value="farmacia_ram">Notificação RAM / Farmacovigilância</option>
              <option value="farmacia_bpf">Auditoria Boas Práticas (BPF)</option>
            </Sel>
          </Field>
          <Field label="Data *" half>
            <Inp type="date" name="data_emissao" defaultValue={new Date().toISOString().split('T')[0]} required />
          </Field>
          <Field label="Título / Medição / Utente *">
            <Inp name="titulo" required placeholder="Ex: Frigorífico Vacinas 4.2°C OK / Triagem TA 120x80 / RAM Dipirona" />
          </Field>
          <Field label="Descrição Clínica & Parecer Farmacêutico">
            <Tex rows={3} name="descricao" required placeholder="Registe valores medidos, reações adversas, conduta clínica ou conformidade..." />
          </Field>
        </ModalBase>
      )}
    </div>
  );
};

export default FarmaciaModule;
