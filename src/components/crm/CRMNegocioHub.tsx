import React, { useState, useEffect } from 'react';
import { 
  Users, Briefcase, FolderGit2, ShoppingCart, TrendingUp, 
  DollarSign, CheckCircle2, Clock, AlertTriangle, ArrowRight,
  Building, Phone, Mail, Calendar, BarChart3, Plus, ShieldCheck, Layers
} from 'lucide-react';
import { crmNegocioService } from '../../services/crmNegocioService';
import { CRMClientesModule } from './CRMClientesModule';
import { CRMNegociosModule } from './CRMNegociosModule';
import { CRMProjetosModule } from './CRMProjetosModule';
import { CRMVendasModule } from './CRMVendasModule';
import toast from 'react-hot-toast';
import { getPendingSidebarSubTab } from '../../utils/sidebarNavigation';

interface CRMNegocioHubProps {
  user: any;
  companyData: any;
  onNavigate: (tab: string) => void;
  initialSubRoute?: string;
}

export const CRMNegocioHub: React.FC<CRMNegocioHubProps> = ({ user, companyData, onNavigate, initialSubRoute = 'hub' }) => {
  const [activeSubRoute, setActiveSubRoute] = useState<string>(() => {
    return getPendingSidebarSubTab('crm_negocio') || initialSubRoute;
  });

  useEffect(() => {
    const handleSubTabSelect = (e: CustomEvent) => {
      const { moduleId, subTabId } = e.detail || {};
      if (moduleId === 'crm_negocio' && subTabId) {
        setActiveSubRoute(subTabId);
      }
    };
    window.addEventListener('sidebar_subtab_select', handleSubTabSelect as EventListener);
    return () => window.removeEventListener('sidebar_subtab_select', handleSubTabSelect as EventListener);
  }, []);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({
    totalClientes: 0,
    totalOportunidades: 0,
    valorPipeline: 0,
    totalProjetos: 0,
    totalVendas: 0
  });

  const empresaId = user?.empresa_id || companyData?.id;

  useEffect(() => {
    if (empresaId) {
      loadStats();
    }
  }, [empresaId]);

  const loadStats = async () => {
    try {
      setLoading(true);
      const [clientes, oportunidades, projetos, vendas] = await Promise.all([
        crmNegocioService.getClientes(empresaId),
        crmNegocioService.getOportunidades(empresaId),
        crmNegocioService.getProjetos(empresaId),
        crmNegocioService.getVendasCrm(empresaId)
      ]);

      const valorPipeline = oportunidades
        .filter((o: any) => o.etapa !== 'ganho' && o.etapa !== 'perdido')
        .reduce((sum: number, o: any) => sum + Number(o.valor_estimado || 0), 0);

      setStats({
        totalClientes: clientes.length,
        totalOportunidades: oportunidades.length,
        valorPipeline,
        totalProjetos: projetos.length,
        totalVendas: vendas.length
      });
    } catch (err) {
      console.error('Erro ao carregar estatísticas do CRM:', err);
    } finally {
      setLoading(false);
    }
  };

  if (activeSubRoute === 'crm_clientes') {
    return <CRMClientesModule user={user} companyData={companyData} onBack={() => setActiveSubRoute('hub')} />;
  }
  if (activeSubRoute === 'crm_negocio_pipeline') {
    return <CRMNegociosModule user={user} companyData={companyData} onBack={() => setActiveSubRoute('hub')} />;
  }
  if (activeSubRoute === 'crm_projetos_mgmt') {
    return <CRMProjetosModule user={user} companyData={companyData} onBack={() => setActiveSubRoute('hub')} />;
  }
  if (activeSubRoute === 'crm_vendas_mgmt') {
    return <CRMVendasModule user={user} companyData={companyData} onBack={() => setActiveSubRoute('hub')} />;
  }

  return (
    <div className="p-4 sm:p-6 space-y-5 bg-[#f4f7fb] min-h-screen">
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
              <Layers size={22} className="text-white" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-black text-white tracking-tight">Gestão CRM & Negócio</h1>
              <p className="text-xs text-sky-100/90 mt-0.5">Plataforma centralizada de relacionamento com clientes, oportunidades, projetos e vendas.</p>
            </div>
          </div>
          <div className="bg-white/15 border border-white/25 text-white text-xs font-bold px-3.5 py-1.5 flex items-center gap-1.5">
            <ShieldCheck size={14} /> Empresa: {companyData?.nome_empresa || 'Ativa'}
          </div>
        </div>
      </div>

      {/* Quick Global Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 border border-slate-200 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500">Total Clientes</p>
            <h3 className="text-2xl font-black text-[#003366] mt-0.5">{stats.totalClientes}</h3>
            <span className="text-[10px] text-emerald-600 font-bold mt-0.5 inline-flex items-center gap-1">Base de dados ativa</span>
          </div>
          <div className="w-11 h-11 bg-blue-50 text-[#0e58c5] flex items-center justify-center">
            <Users size={22} />
          </div>
        </div>

        <div className="bg-white p-4 border border-slate-200 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500">Pipeline de Negócios</p>
            <h3 className="text-2xl font-black text-[#003366] mt-0.5">{stats.totalOportunidades}</h3>
            <span className="text-[10px] text-blue-600 font-bold mt-0.5 inline-flex items-center gap-1">Oportunidades ativas</span>
          </div>
          <div className="w-11 h-11 bg-amber-50 text-amber-600 flex items-center justify-center">
            <Briefcase size={22} />
          </div>
        </div>

        <div className="bg-white p-4 border border-slate-200 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500">Valor em Pipeline</p>
            <h3 className="text-xl font-black text-[#003366] mt-0.5">
              {new Intl.NumberFormat('pt-AO', { style: 'currency', currency: 'AOA' }).format(stats.valorPipeline)}
            </h3>
            <span className="text-[10px] text-indigo-600 font-bold mt-0.5 inline-flex items-center gap-1">Projetado comercial</span>
          </div>
          <div className="w-11 h-11 bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <DollarSign size={22} />
          </div>
        </div>

        <div className="bg-white p-4 border border-slate-200 shadow-2xs flex items-center justify-between">
          <div>
            <p className="text-[11px] font-bold text-slate-500">Projetos & Vendas</p>
            <h3 className="text-2xl font-black text-[#003366] mt-0.5">{stats.totalProjetos + stats.totalVendas}</h3>
            <span className="text-[10px] text-purple-600 font-bold mt-0.5 inline-flex items-center gap-1">{stats.totalProjetos} projetos | {stats.totalVendas} vendas</span>
          </div>
          <div className="w-11 h-11 bg-purple-50 text-purple-600 flex items-center justify-center">
            <FolderGit2 size={22} />
          </div>
        </div>
      </div>

      {/* 4 Navigation Cards side-by-side in 1 row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: CRM Gestão Clientes */}
        <div 
          onClick={() => setActiveSubRoute('crm_clientes')}
          className="bg-white border border-slate-200 p-5 shadow-2xs hover:shadow-md hover:border-blue-300 transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-base font-black text-[#003366] group-hover:text-[#0e58c5] transition-colors">CRM Gestão Clientes</h2>
              <ArrowRight size={16} className="text-slate-400 group-hover:text-[#0e58c5]" />
            </div>
            <p className="text-xs text-slate-500 leading-relaxed min-h-[48px]">
              Diretório avançado de clientes, perfil 360°, contactos múltiplos, atendimento e histórico comercial.
            </p>
          </div>
          <div className="my-5 flex items-center gap-3">
            <div className="w-11 h-11 bg-blue-50 text-[#0e58c5] flex items-center justify-center shrink-0">
              <Users size={22} />
            </div>
            <div>
              <span className="text-lg font-black text-[#003366] block leading-none">{stats.totalClientes}</span>
              <span className="text-[11px] text-slate-500">Clientes registados</span>
            </div>
          </div>
          <button type="button" className="w-full py-2 bg-[#0e58c5] group-hover:bg-[#0a46a0] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors">
            Aceder à Gestão <ArrowRight size={14} />
          </button>
        </div>

        {/* Card 2: CRM Gestão Negócio */}
        <div 
          onClick={() => setActiveSubRoute('crm_negocio_pipeline')}
          className="bg-white border border-slate-200 p-5 shadow-2xs hover:shadow-md hover:border-blue-300 transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-base font-black text-[#003366] group-hover:text-[#0e58c5] transition-colors">CRM Gestão Negócio</h2>
              <ArrowRight size={16} className="text-slate-400 group-hover:text-[#0e58c5]" />
            </div>
            <p className="text-xs text-slate-500 leading-relaxed min-h-[48px]">
              Pipeline comercial em quadro Kanban, oportunidades, propostas comerciais e negociações.
            </p>
          </div>
          <div className="my-5 flex items-center gap-3">
            <div className="w-11 h-11 bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <Briefcase size={22} />
            </div>
            <div>
              <span className="text-lg font-black text-[#003366] block leading-none">{stats.totalOportunidades}</span>
              <span className="text-[11px] text-slate-500">Oportunidades</span>
            </div>
          </div>
          <button type="button" className="w-full py-2 bg-[#0e58c5] group-hover:bg-[#0a46a0] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors">
            Aceder ao Pipeline <ArrowRight size={14} />
          </button>
        </div>

        {/* Card 3: CRM Gestão Projeto */}
        <div 
          onClick={() => setActiveSubRoute('crm_projetos_mgmt')}
          className="bg-white border border-slate-200 p-5 shadow-2xs hover:shadow-md hover:border-blue-300 transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-base font-black text-[#003366] group-hover:text-[#0e58c5] transition-colors">CRM Gestão Projeto</h2>
              <ArrowRight size={16} className="text-slate-400 group-hover:text-[#0e58c5]" />
            </div>
            <p className="text-xs text-slate-500 leading-relaxed min-h-[48px]">
              Acompanhamento de projetos empresariais, planeamento de fases, tarefas, cronograma e orçamentos.
            </p>
          </div>
          <div className="my-5 flex items-center gap-3">
            <div className="w-11 h-11 bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
              <FolderGit2 size={22} />
            </div>
            <div>
              <span className="text-lg font-black text-[#003366] block leading-none">{stats.totalProjetos}</span>
              <span className="text-[11px] text-slate-500">Projetos ativos</span>
            </div>
          </div>
          <button type="button" className="w-full py-2 bg-[#0e58c5] group-hover:bg-[#0a46a0] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors">
            Aceder aos Projetos <ArrowRight size={14} />
          </button>
        </div>

        {/* Card 4: CRM Gestão Vendas */}
        <div 
          onClick={() => setActiveSubRoute('crm_vendas_mgmt')}
          className="bg-white border border-slate-200 p-5 shadow-2xs hover:shadow-md hover:border-blue-300 transition-all cursor-pointer group flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-base font-black text-[#003366] group-hover:text-[#0e58c5] transition-colors">CRM Gestão Vendas</h2>
              <ArrowRight size={16} className="text-slate-400 group-hover:text-[#0e58c5]" />
            </div>
            <p className="text-xs text-slate-500 leading-relaxed min-h-[48px]">
              Gestão comercial completa, orçamentos, propostas, encomendas, metas de vendas e comissões.
            </p>
          </div>
          <div className="my-5 flex items-center gap-3">
            <div className="w-11 h-11 bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <ShoppingCart size={22} />
            </div>
            <div>
              <span className="text-lg font-black text-[#003366] block leading-none">{stats.totalVendas}</span>
              <span className="text-[11px] text-slate-500">Vendas registadas</span>
            </div>
          </div>
          <button type="button" className="w-full py-2 bg-[#0e58c5] group-hover:bg-[#0a46a0] text-white text-xs font-bold flex items-center justify-center gap-1.5 transition-colors">
            Aceder às Vendas <ArrowRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
};
