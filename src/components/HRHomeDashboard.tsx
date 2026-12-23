import React, { useState } from 'react';
import { Bell, ChevronRight, ChevronDown, ArrowRight, X, BarChart3, Shield, FileSpreadsheet, UserMinus, FilePlus, Table as TableIcon, Printer } from 'lucide-react';

interface HRHomeDashboardProps {
  companyName?: string;
  userName?: string;
  userRole?: string;
  userAvatar?: string;
  fiscalYear?: string;
  selectedMonth?: string;
  activeCount: number;
  dismissedCount: number;
  inssCount: number;
  monthProcCount: number;
  totalNetMonth: number;
  workSitesCount: number;
  professionsCount: number;
  terminationsCount: number;
  formatCurrency: (v: number) => string;
  onNavigate: (tabId: string) => void;
  onOpenEmitContract: () => void;
}

export const HRHomeDashboard: React.FC<HRHomeDashboardProps> = ({
  companyName,
  userName,
  userRole,
  userAvatar,
  fiscalYear,
  selectedMonth,
  activeCount,
  dismissedCount,
  inssCount,
  monthProcCount,
  totalNetMonth,
  workSitesCount,
  professionsCount,
  terminationsCount,
  formatCurrency,
  onNavigate,
  onOpenEmitContract
}) => {
  const [showMetricsDrawer, setShowMetricsDrawer] = useState(false);

  const displayUser = userName || 'Admin RH';
  const displayRole = userRole || 'Administrador';
  const pendingPayrollCount = Math.max(0, activeCount - monthProcCount);
  const notificationCount = pendingPayrollCount + (dismissedCount > 0 ? 1 : 0);

  const primaryCards = [
    {
      id: 'list',
      title: 'Colaboradores',
      desc: 'Listagem e cadastro de pessoal',
      badge: `${activeCount} ativos`,
      icon: (
        <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0" fill="none">
          <circle cx="13" cy="17" r="4.5" fill="#2c7be5" opacity="0.85" />
          <path d="M5.5 31c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5" fill="#2c7be5" opacity="0.85" />
          <circle cx="31" cy="17" r="4.5" fill="#2c7be5" opacity="0.85" />
          <path d="M23.5 31c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5" fill="#2c7be5" opacity="0.85" />
          <circle cx="22" cy="14" r="5.5" fill="#0d4a8a" />
          <path d="M12.5 33c0-5.2 4.3-8.5 9.5-8.5s9.5 3.3 9.5 8.5" fill="#0d4a8a" />
        </svg>
      )
    },
    {
      id: 'recruitment',
      title: 'Recrutamento & Seleção',
      desc: 'Vagas, candidatos e mobilidade',
      icon: (
        <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0" fill="none">
          <circle cx="20" cy="19" r="11" stroke="#0d4a8a" strokeWidth="3.2" fill="#ebf4ff" />
          <circle cx="20" cy="16" r="3.6" fill="#0d4a8a" />
          <path d="M13.5 25.5c1.5-3.2 4-4.5 6.5-4.5s5 1.3 6.5 4.5" fill="#0d4a8a" />
          <path d="M28.5 27.5l8 8" stroke="#f59e0b" strokeWidth="4.4" strokeLinecap="round" />
        </svg>
      )
    },
    {
      id: 'employee_situation',
      title: 'Situação do Funcionário',
      desc: 'Subsídios e estado salarial',
      icon: (
        <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0" fill="none">
          <rect x="8" y="6" width="21" height="29" rx="3" fill="#0d4a8a" />
          <path d="M13 13h11M13 18h8M13 23h7" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="29" cy="29" r="8.5" fill="#f59e0b" stroke="#ffffff" strokeWidth="2" />
          <text x="29" y="32.5" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="bold">$</text>
        </svg>
      )
    },
    {
      id: 'contracts',
      title: 'Gestão de Contratos',
      desc: 'Controle de vínculos',
      icon: (
        <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0" fill="none">
          <path d="M6 19l7-6 8 5 7-5 10 8-5 7-11 7-11-6-5-10z" fill="#1565c0" opacity="0.15" />
          <path d="M8 21l6-7 8 4 8-4 6 7-4 5-10 8-10-7-4-6z" fill="#0d4a8a" />
          <path d="M16 25l4 3m2-5l4 3m-8 4l3 2" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
    },
    {
      id: 'professions',
      title: 'Profissões',
      desc: 'Cargos e salários base',
      badge: `${professionsCount} cargos`,
      icon: (
        <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0" fill="none">
          <rect x="16" y="7" width="12" height="6" rx="1.5" stroke="#0d4a8a" strokeWidth="2.8" />
          <rect x="6" y="12" width="32" height="24" rx="3.5" fill="#0d4a8a" />
          <path d="M6 21h32" stroke="#60a5fa" strokeWidth="2" />
          <rect x="19" y="19" width="6" height="4.5" rx="1" fill="#ffffff" />
        </svg>
      )
    },
    {
      id: 'qualificador_ocupacional',
      title: 'Qualificador Ocupacional',
      desc: 'Categorias e funções',
      icon: (
        <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0" fill="none">
          <path d="M16 25l-4 13 10-4 10 4-4-13" fill="#ea580c" />
          <circle cx="22" cy="17" r="11" fill="#f59e0b" />
          <circle cx="22" cy="17" r="8" fill="#fbbf24" stroke="#ffffff" strokeWidth="1.5" />
          <path d="M22 11.5l1.6 3.3 3.6.5-2.6 2.5.6 3.6-3.2-1.7-3.2 1.7.6-3.6-2.6-2.5 3.6-.5z" fill="#ffffff" />
        </svg>
      )
    },
    {
      id: 'workstation_management',
      title: 'Gestão de Posto',
      desc: 'Alocação de recursos',
      badge: `${workSitesCount} postos`,
      icon: (
        <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0" fill="none">
          <rect x="6" y="17" width="11" height="21" rx="1" fill="#1e60b5" />
          <rect x="16" y="7" width="13" height="31" rx="1.5" fill="#0d4a8a" />
          <rect x="28" y="14" width="10" height="24" rx="1" fill="#1e60b5" />
          <path d="M19.5 12h2M23.5 12h2M19.5 17h2M23.5 17h2M19.5 22h2M23.5 22h2M19.5 27h2M23.5 27h2" stroke="#dbeafe" strokeWidth="2" />
          <path d="M9 22h2M9 27h2M31 19h2M31 24h2" stroke="#dbeafe" strokeWidth="2" />
        </svg>
      )
    },
    {
      id: 'personal_registry',
      title: 'Cadastro Pessoal',
      desc: 'Dossier do colaborador',
      icon: (
        <svg viewBox="0 0 44 44" className="w-10 h-10 shrink-0" fill="none">
          <rect x="5" y="9" width="34" height="26" rx="3.5" fill="#1759ad" />
          <rect x="8.5" y="13.5" width="11" height="14" rx="2" fill="#ffffff" opacity="0.2" />
          <circle cx="14" cy="18" r="2.7" fill="#ffffff" />
          <path d="M10 25c.5-2.2 2-3.2 4-3.2s3.5 1 4 3.2" fill="#ffffff" />
          <path d="M23 16h11M23 21h11M23 26h8" stroke="#ffffff" strokeWidth="2.3" strokeLinecap="round" />
        </svg>
      )
    }
  ];

  const payrollTiles = [
    {
      id: 'attendance_map',
      title: 'Assiduidade',
      desc: 'Presenças e faltas',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <rect x="5" y="7" width="22" height="20" rx="3" stroke="#1b5fae" strokeWidth="2.2" fill="#eef5ff" />
          <path d="M5 13h22M11 5v4M21 5v4" stroke="#1b5fae" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="25" cy="25" r="6.5" fill="#ffffff" stroke="#1b5fae" strokeWidth="2" />
          <path d="M25 22v3.3l2.2 1.2" stroke="#1b5fae" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      )
    },
    {
      id: 'payroll',
      title: 'Processamento',
      desc: 'Cálculo de salários',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <rect x="8" y="4" width="20" height="28" rx="3" fill="#1b5fae" />
          <rect x="11.5" y="7.5" width="13" height="5.5" rx="1" fill="#dbeafe" />
          <circle cx="13" cy="17.5" r="1.4" fill="#ffffff" />
          <circle cx="18" cy="17.5" r="1.4" fill="#ffffff" />
          <circle cx="23" cy="17.5" r="1.4" fill="#ffffff" />
          <circle cx="13" cy="22" r="1.4" fill="#ffffff" />
          <circle cx="18" cy="22" r="1.4" fill="#ffffff" />
          <circle cx="23" cy="22" r="1.4" fill="#ffffff" />
          <circle cx="13" cy="26.5" r="1.4" fill="#ffffff" />
          <rect x="16.5" y="25.2" width="8" height="2.6" rx="1" fill="#93c5fd" />
        </svg>
      )
    },
    {
      id: 'pay_salary',
      title: 'Pagar Salário',
      desc: 'Liquidação',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <path d="M6 12l17-5 2 5H6z" fill="#60a5fa" />
          <rect x="5" y="11" width="25" height="19" rx="3" fill="#0d4a8a" />
          <rect x="21" y="17" width="10" height="7" rx="1.8" fill="#3b82f6" />
          <circle cx="24.5" cy="20.5" r="1.3" fill="#ffffff" />
        </svg>
      )
    },
    {
      id: 'salary_procedures',
      title: 'Procedimentos',
      desc: 'Processamentos',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <rect x="8" y="5" width="20" height="26" rx="2.5" fill="#1b5fae" />
          <path d="M12.5 12h11M12.5 17h11M12.5 22h7" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
      )
    },
    {
      id: 'salary_receipts',
      title: 'Recibos de Salário',
      desc: 'Emissão',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <path d="M9 5h18v26l-3-2-3 2-3-2-3 2-3-2-3 2V5z" fill="#0d4a8a" />
          <path d="M13 11h10M13 16h10M13 21h6" stroke="#ffffff" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
    },
    {
      id: 'transfer_order',
      title: 'Ordem de Transferência',
      desc: 'Lotes bancários',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <path d="M18 5L5 12h26L18 5z" fill="#0d4a8a" />
          <path d="M9 14v11M15 14v11M21 14v11M27 14v11" stroke="#1b5fae" strokeWidth="3" />
          <rect x="5" y="26" width="26" height="4" rx="1" fill="#0d4a8a" />
        </svg>
      )
    }
  ];

  const officialListTiles = [
    {
      id: 'active_employees',
      title: 'Trabalhadores Ativos',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <circle cx="11" cy="14" r="3.5" fill="#60a5fa" />
          <path d="M5 26c0-3.2 2.5-5.2 6-5.2s6 2 6 5.2" fill="#60a5fa" />
          <circle cx="25" cy="14" r="3.5" fill="#60a5fa" />
          <path d="M19 26c0-3.2 2.5-5.2 6-5.2s6 2 6 5.2" fill="#60a5fa" />
          <circle cx="18" cy="12" r="4.5" fill="#0d4a8a" />
          <path d="M10.5 27.5c0-4 3.4-6.8 7.5-6.8s7.5 2.8 7.5 6.8" fill="#0d4a8a" />
        </svg>
      )
    },
    {
      id: 'effective_list',
      title: 'Lista Efetiva',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <rect x="8" y="5" width="20" height="26" rx="2.5" fill="#0d4a8a" />
          <rect x="11" y="9" width="14" height="18" rx="1" fill="#ffffff" />
          <path d="M14 13h8M14 17h8M14 21h6" stroke="#0d4a8a" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
    },
    {
      id: 'inss_registered',
      title: 'Inscritos na INSS',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <path d="M18 4l11 4.5v8.5c0 7.4-4.7 12.7-11 15-6.3-2.3-11-7.6-11-15V8.5L18 4z" fill="#10b981" />
          <path d="M13 18l3.5 3.5L23.5 14" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    },
    {
      id: 'irt_inss_map',
      title: 'Mapas Fiscais',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <rect x="7" y="19" width="4.5" height="10" rx="1" fill="#60a5fa" />
          <rect x="13.5" y="14" width="4.5" height="15" rx="1" fill="#2563eb" />
          <rect x="20" y="10" width="4.5" height="19" rx="1" fill="#1d4ed8" />
          <rect x="26.5" y="6" width="4.5" height="23" rx="1" fill="#0d4a8a" />
        </svg>
      )
    }
  ];

  const documentTiles = [
    {
      id: 'ficha_pessoal',
      title: 'Ficha Pessoal',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <path d="M5 9c0-1.5 1-2.5 2.5-2.5h6.5l2.5 3H28.5c1.5 0 2.5 1 2.5 2.5v15c0 1.5-1 2.5-2.5 2.5H7.5C6 29.5 5 28.5 5 27V9z" fill="#1b5fae" />
          <rect x="8" y="12" width="20" height="4" rx="1" fill="#93c5fd" />
        </svg>
      )
    },
    {
      id: 'declaracao_servico',
      title: 'Declaração de Serviço',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <path d="M9 5h13l5 5v20a2 2 0 01-2 2H9a2 2 0 01-2-2V7a2 2 0 012-2z" fill="#0d4a8a" />
          <path d="M12 14h10M12 19h8M12 24h5" stroke="#ffffff" strokeWidth="1.9" strokeLinecap="round" />
          <circle cx="25.5" cy="25.5" r="5" fill="#1d4ed8" stroke="#ffffff" strokeWidth="1.6" />
          <path d="M23.5 25.5l1.5 1.5 2.8-2.8" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      )
    },
    {
      id: 'acordo_confidencialidade',
      title: 'Acordo de Confidencialidade',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <path d="M18 4l11 4.5v8.5c0 7.4-4.7 12.7-11 15-6.3-2.3-11-7.6-11-15V8.5L18 4z" fill="#1d5fb8" />
          <path d="M13 18l3.5 3.5L23.5 14" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    },
    {
      id: 'work_card',
      title: 'Cartão de Trabalho',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <rect x="4" y="8" width="28" height="20" rx="3" fill="#1759ad" />
          <circle cx="11.5" cy="16" r="2.5" fill="#ffffff" />
          <path d="M8 22.5c.4-1.8 1.6-2.8 3.5-2.8s3.1 1 3.5 2.8" fill="#ffffff" />
          <path d="M19 14h9M19 18.5h9M19 23h6" stroke="#bfdbfe" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )
    },
    {
      id: 'performance_analysis',
      title: 'Análise de Desempenho',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <rect x="14" y="7" width="12" height="7" rx="1.5" transform="rotate(-35 14 7)" fill="#0d4a8a" />
          <path d="M19 17l9 9" stroke="#1b5fae" strokeWidth="3.2" strokeLinecap="round" />
          <rect x="7" y="26" width="14" height="3.5" rx="1" fill="#0d4a8a" />
        </svg>
      )
    },
    {
      id: 'labor_extinction',
      title: 'Extinção Laboral',
      icon: (
        <svg viewBox="0 0 36 36" className="w-8 h-8" fill="none">
          <rect x="8" y="6" width="16" height="24" rx="2.5" fill="#0d4a8a" />
          <path d="M18 18h11m-3.5-3.5L29 18l-3.5 3.5" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )
    }
  ];

  return (
    <div className="bg-gradient-to-br from-[#eef4fc] via-[#f6f9fe] to-[#e9f1fb] border border-[#dce7f6] rounded-none p-4 sm:p-5 space-y-4 shadow-xs">
      {/* Top Bar matching image */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-1">
        <div className="flex items-center gap-3.5">
          <div className="flex items-center gap-2">
            <div className="flex items-end gap-0.5 h-6">
              <span className="w-1.5 h-3 bg-[#1d63b8] rounded-t-xs" />
              <span className="w-1.5 h-4.5 bg-[#0d4a8a] rounded-t-xs" />
              <span className="w-1.5 h-6 bg-[#072c58] rounded-t-xs" />
            </div>
            <div className="leading-none">
              <div className="text-[13px] font-black tracking-tight text-[#0d3b72]">IMATEC</div>
              <div className="text-[8.5px] font-bold tracking-[0.2em] text-zinc-500">SOFTWARE</div>
            </div>
          </div>
          <div className="h-7 w-px bg-zinc-300/80 hidden sm:block" />
          <div className="leading-tight">
            <div className="text-base sm:text-lg font-extrabold text-[#0d3b72]">Recursos Humanos</div>
            <div className="text-[11px] text-zinc-500">Gestão de Pessoas, Construindo o Futuro {companyName ? `• ${companyName}` : ''}</div>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('payroll')}
            className="relative p-2 bg-white border border-zinc-200/80 rounded-none text-[#0d3b72] hover:bg-blue-50 transition-colors cursor-pointer"
            title={`${pendingPayrollCount} salários por processar em ${selectedMonth || 'período atual'}`}
          >
            <Bell size={17} />
            {notificationCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 bg-rose-600 text-white text-[9px] font-black rounded-full flex items-center justify-center">
                {notificationCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowMetricsDrawer(true)}
            className="flex items-center gap-2.5 bg-white/90 hover:bg-white border border-zinc-200/80 rounded-none py-1 pl-1.5 pr-3 transition-colors cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full bg-[#0d4a8a] text-white overflow-hidden flex items-center justify-center text-xs font-bold shrink-0">
              {userAvatar ? <img src={userAvatar} alt={displayUser} className="w-full h-full object-cover" /> : displayUser.substring(0, 2).toUpperCase()}
            </div>
            <div className="text-left leading-tight hidden sm:block">
              <div className="text-xs font-bold text-[#0d3b72] max-w-[130px] truncate">{displayUser}</div>
              <div className="text-[10px] text-zinc-500">{displayRole} • {fiscalYear || new Date().getFullYear()}</div>
            </div>
            <ChevronDown size={13} className="text-zinc-400" />
          </button>
        </div>
      </div>

      {/* Hero Banner */}
      <div className="relative rounded-none overflow-hidden shadow-md min-h-[126px] sm:min-h-[144px] bg-[#0b3c78] flex items-center">
        <img
          src="/rh-hero-team.jpg"
          alt="Equipa Recursos Humanos"
          className="absolute inset-0 w-full h-full object-cover object-right opacity-95"
        />
        <div
          className="absolute inset-0"
          style={{
            background: 'linear-gradient(100deg, #093266 0%, #0f4b92 44%, rgba(15, 75, 146, 0.85) 56%, rgba(15, 75, 146, 0.15) 72%, rgba(255,255,255,0) 100%)'
          }}
        />
        <div className="relative z-10 px-6 sm:px-8 py-5 flex items-center gap-5 max-w-2xl">
          <div className="hidden sm:flex items-center justify-center shrink-0">
            <svg viewBox="0 0 64 52" className="w-16 h-13" fill="none">
              <circle cx="15" cy="18" r="6" fill="#93c5fd" opacity="0.85" />
              <path d="M5 38c0-5.5 4.2-9 10-9s10 3.5 10 9" fill="#93c5fd" opacity="0.85" />
              <circle cx="49" cy="18" r="6" fill="#93c5fd" opacity="0.85" />
              <path d="M39 38c0-5.5 4.2-9 10-9s10 3.5 10 9" fill="#93c5fd" opacity="0.85" />
              <circle cx="32" cy="15" r="7.5" fill="#ffffff" />
              <path d="M18 42c0-7.5 6-12.5 14-12.5s14 5 14 12.5" fill="#ffffff" />
            </svg>
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">Recursos Humanos</h1>
            <p className="text-sky-100/95 text-xs sm:text-sm mt-1">Uma gestão inteligente para uma equipa mais produtiva</p>
            <div className="w-10 h-0.5 bg-sky-300/80 mt-2.5 rounded-full" />
          </div>
        </div>
      </div>

      {/* Row 1 & 2: 8 Primary Cards (2x4) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {primaryCards.map((card) => (
          <button
            key={card.id}
            type="button"
            onClick={() => {
              if (card.id === 'contracts') onOpenEmitContract();
              else onNavigate(card.id);
            }}
            className="group bg-gradient-to-br from-white via-[#fbfdff] to-[#eff5ff] hover:to-[#e6f0ff] border border-[#dce8f8] hover:border-[#2563eb]/45 rounded-none px-4 py-3.5 shadow-[0_3px_12px_-4px_rgba(13,74,138,0.12)] hover:shadow-md transition-all flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              {card.icon}
              <div className="min-w-0">
                <div className="text-[13px] font-extrabold text-[#0d3b72] group-hover:text-[#092952] leading-tight truncate">
                  {card.title}
                </div>
                <div className="text-[11px] text-zinc-500 mt-0.5 leading-snug truncate">
                  {card.desc}
                </div>
              </div>
            </div>
            <div className="w-7 h-7 rounded-full bg-[#e8f1fd] group-hover:bg-[#0d4a8a] text-[#1755a6] group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
              <ChevronRight size={14} />
            </div>
          </button>
        ))}
      </div>

      {/* Row 3: Assiduidade & Processamento Salarial (left) + Listas Oficiais (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-gradient-to-b from-white to-[#f4f8ff] border border-[#dce8f8] rounded-none p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 text-[#0d3b72]">
              <svg viewBox="0 0 24 24" className="w-4.5 h-4.5 shrink-0" fill="none">
                <rect x="3" y="4" width="16" height="15" rx="2" stroke="#0d4a8a" strokeWidth="2" />
                <path d="M3 9h16M8 2v3M14 2v3" stroke="#0d4a8a" strokeWidth="2" strokeLinecap="round" />
                <circle cx="18" cy="18" r="4" fill="#ffffff" stroke="#0d4a8a" strokeWidth="1.8" />
              </svg>
              <h3 className="text-sm font-extrabold text-[#0d3b72]">Assiduidade &amp; Processamento Salarial</h3>
            </div>
            <span className="text-[10px] font-bold text-[#1755a6] bg-blue-50 px-2 py-0.5 rounded-full border border-blue-100">
              {monthProcCount}/{activeCount} proc. ({selectedMonth})
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
            {payrollTiles.map((tile) => (
              <button
                key={tile.id}
                type="button"
                onClick={() => onNavigate(tile.id)}
                className="bg-white hover:bg-[#f0f7ff] border border-[#e3ecf7] hover:border-[#1e60b5]/50 rounded-none px-2 py-3 flex flex-col items-center justify-center text-center gap-1.5 shadow-xs hover:shadow transition-all cursor-pointer group"
              >
                <div className="group-hover:scale-105 transition-transform">{tile.icon}</div>
                <div className="text-[11px] font-extrabold text-[#0d3b72] leading-tight">{tile.title}</div>
                <div className="text-[9.5px] text-zinc-500 leading-tight">{tile.desc}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="lg:col-span-5 bg-gradient-to-b from-white to-[#f4f8ff] border border-[#dce8f8] rounded-none p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 text-[#0d3b72]">
              <BarChart3 size={17} className="text-[#0d4a8a]" />
              <h3 className="text-sm font-extrabold text-[#0d3b72]">Listas Oficiais, Mapas Fiscais &amp; INSS</h3>
            </div>
            <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
              {inssCount} no INSS
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {officialListTiles.map((tile) => (
              <button
                key={tile.id}
                type="button"
                onClick={() => onNavigate(tile.id)}
                className="bg-white hover:bg-[#f0f7ff] border border-[#e3ecf7] hover:border-[#1e60b5]/50 rounded-none px-2 py-3.5 flex flex-col items-center justify-center text-center gap-2 shadow-xs hover:shadow transition-all cursor-pointer group"
              >
                <div className="group-hover:scale-105 transition-transform">{tile.icon}</div>
                <div className="text-[11px] font-extrabold text-[#0d3b72] leading-tight">{tile.title}</div>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-blue-100/70">
            <span className="text-[10.5px] text-zinc-500">Consulte também o dossier completo de cada colaborador</span>
            <button
              type="button"
              onClick={() => onNavigate('cadastro_geral')}
              className="text-[11px] font-extrabold text-[#0d4a8a] hover:text-[#1d63b8] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Abrir Cadastro Geral</span>
              <ArrowRight size={12} />
            </button>
          </div>
        </div>
      </div>

      {/* Row 4: Documentos, Avaliação & Cessação Laboral (left) + Métricas e Relatórios (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-gradient-to-b from-white to-[#f4f8ff] border border-[#dce8f8] rounded-none p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 text-[#0d3b72]">
              <svg viewBox="0 0 24 24" className="w-4.5 h-4.5 shrink-0" fill="none">
                <rect x="4" y="3" width="16" height="18" rx="2" fill="#0d4a8a" />
                <path d="M8 9h8M8 13h8M8 17h5" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              <h3 className="text-sm font-extrabold text-[#0d3b72]">Documentos, Avaliação &amp; Cessação Laboral</h3>
            </div>
            {terminationsCount > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('extinction_reports')}
                className="text-[10px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 px-2 py-0.5 rounded-none border border-rose-200 cursor-pointer"
              >
                {terminationsCount} extinções
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5">
            {documentTiles.map((tile) => (
              <button
                key={tile.id}
                type="button"
                onClick={() => onNavigate(tile.id)}
                className="bg-white hover:bg-[#f0f7ff] border border-[#e3ecf7] hover:border-[#1e60b5]/50 rounded-none px-2 py-3.5 flex flex-col items-center justify-center text-center gap-2 shadow-xs hover:shadow transition-all cursor-pointer group"
              >
                <div className="group-hover:scale-105 transition-transform">{tile.icon}</div>
                <div className="text-[11px] font-extrabold text-[#0d3b72] leading-tight">{tile.title}</div>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-blue-100/70">
            <span className="text-[10.5px] text-zinc-500">Consulte também o dossier completo de cada colaborador</span>
            <button
              type="button"
              onClick={() => onNavigate('cadastro_geral')}
              className="text-[11px] font-extrabold text-[#0d4a8a] hover:text-[#1d63b8] inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Abrir Cadastro Geral</span>
              <ArrowRight size={12} />
            </button>
          </div>
        </div>

        {/* Feature Card: Métricas e Relatórios */}
        <div className="lg:col-span-4 relative overflow-hidden bg-gradient-to-br from-[#f2f7ff] via-[#e4effc] to-[#cde1fa] border border-[#cfe0f7] rounded-none p-5 flex flex-col justify-between shadow-xs min-h-[168px]">
          <div className="relative z-10 max-w-[230px] space-y-1.5">
            <div className="flex items-center gap-2 text-[#0d3b72]">
              <svg viewBox="0 0 24 24" className="w-6 h-6 shrink-0" fill="none">
                <path d="M3 17l6-6 4 4 8-8" stroke="#0d4a8a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                <path d="M16 7h5v5" stroke="#0d4a8a" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <h3 className="text-base font-extrabold text-[#0d3b72] leading-tight">Métricas e Relatórios</h3>
            </div>
            <p className="text-xs text-zinc-600 leading-snug">
              Acompanhe o desempenho da sua equipa
            </p>
            <p className="text-[10px] font-bold text-[#1755a6] font-mono">
              Folha: {formatCurrency(totalNetMonth)}
            </p>
          </div>

          <div className="relative z-10 pt-3">
            <button
              type="button"
              onClick={() => setShowMetricsDrawer(true)}
              className="bg-[#0d4a8a] hover:bg-[#083566] text-white px-5 py-2 rounded-none text-xs font-bold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              Aceder <ArrowRight size={14} />
            </button>
          </div>

          {/* Decorative ascending bars + trend graphic matching image */}
          <svg viewBox="0 0 180 120" className="absolute right-0 bottom-0 w-44 h-28 pointer-events-none opacity-90" fill="none">
            <rect x="30" y="92" width="16" height="28" rx="2" fill="#93c5fd" opacity="0.55" />
            <rect x="54" y="78" width="16" height="42" rx="2" fill="#60a5fa" opacity="0.65" />
            <rect x="78" y="64" width="16" height="56" rx="2" fill="#3b82f6" opacity="0.72" />
            <rect x="102" y="48" width="16" height="72" rx="2" fill="#2563eb" opacity="0.82" />
            <rect x="126" y="32" width="16" height="88" rx="2" fill="#1d4ed8" opacity="0.9" />
            <rect x="150" y="16" width="18" height="104" rx="2" fill="#0d4a8a" />
            <path d="M18 92L152 12" stroke="#1d4ed8" strokeWidth="3.5" strokeLinecap="round" />
            <path d="M140 10l14 2-3 14" stroke="#1d4ed8" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      </div>

      {/* Modal / Painel Completo de Métricas, Relatórios e Atalhos Extras RH */}
      {showMetricsDrawer && (
        <div className="fixed inset-0 z-[220] bg-black/45 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-zinc-200 rounded-none w-full max-w-3xl shadow-2xl overflow-hidden">
            <div className="bg-[#0d4a8a] text-white px-5 py-3.5 flex justify-between items-center">
              <div className="flex items-center gap-2">
                <BarChart3 size={18} />
                <span className="text-sm font-bold uppercase tracking-wide">Métricas, Relatórios &amp; Ferramentas RH ({selectedMonth})</span>
              </div>
              <button type="button" onClick={() => setShowMetricsDrawer(false)} className="text-white/80 hover:text-white cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-blue-50/70 border border-blue-200 rounded-none p-3">
                  <div className="text-[10px] font-bold uppercase text-blue-700">Colaboradores Ativos</div>
                  <div className="text-xl font-black text-[#0d3b72] mt-0.5">{activeCount}</div>
                </div>
                <div className="bg-emerald-50/70 border border-emerald-200 rounded-none p-3">
                  <div className="text-[10px] font-bold uppercase text-emerald-700">Salários Processados</div>
                  <div className="text-xl font-black text-emerald-800 mt-0.5">{monthProcCount}</div>
                </div>
                <div className="bg-zinc-50 border border-zinc-200 rounded-none p-3">
                  <div className="text-[10px] font-bold uppercase text-zinc-500">Folha Líquida ({selectedMonth})</div>
                  <div className="text-base font-black text-[#0d3b72] font-mono mt-1">{formatCurrency(totalNetMonth)}</div>
                </div>
                <div className="bg-rose-50/70 border border-rose-200 rounded-none p-3">
                  <div className="text-[10px] font-bold uppercase text-rose-700">Demitidos / Extinções</div>
                  <div className="text-xl font-black text-rose-800 mt-0.5">{dismissedCount}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                {[
                  { id: 'maps', label: 'Mapas Oficiais (IRT/INSS/Efetividade)', icon: FileSpreadsheet },
                  { id: 'irt_table', label: 'Tabela Oficial IRT', icon: TableIcon },
                  { id: 'labor_registration', label: 'Registo e Inscrição Laboral', icon: FilePlus },
                  { id: 'extinction_reports', label: 'Relatório de Extinções Laborais', icon: UserMinus },
                  { id: 'print_list', label: 'Imprimir Lista de Pessoal', icon: Printer },
                  { id: 'colaboradores_demitidos', label: 'Arquivo de Demitidos (Somente Leitura)', icon: Shield },
                ].map(item => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setShowMetricsDrawer(false);
                      onNavigate(item.id);
                    }}
                    className="p-3 border border-zinc-200 hover:border-[#0d4a8a] hover:bg-blue-50/40 rounded-none flex items-center gap-2.5 text-left transition-all cursor-pointer"
                  >
                    <item.icon size={16} className="text-[#0d4a8a] shrink-0" />
                    <span className="font-bold text-[#0d3b72]">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
