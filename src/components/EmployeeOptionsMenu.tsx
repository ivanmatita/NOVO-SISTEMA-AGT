import React, { useState } from 'react';
import { Employee } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { fetchWithAuth } from '../lib/fetchWithAuth';
import { 
  X, Eye, Edit, UserMinus, UserCheck, Trash2, 
  FileSignature, ShieldCheck, Calendar, Info,
  Coins, Shirt, ClipboardList, FolderUp, Ban, PlusCircle, Wallet,
  Utensils, Bus, Gift, SlidersHorizontal, Activity
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// Formata valor como Kz (Kwanza Angolano)
const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('pt-AO', {
    style: 'currency',
    currency: 'AOA',
    minimumFractionDigits: 2
  }).format(amount);
};

export const EmployeeOptionsMenu = ({ 
  employee, 
  onClose,
  setActiveTab,
  setAppSelectedEmployee,
  handleEditEmployee,
  handleDeleteEmployee,
  handleReadmitEmployee,
  onRefreshHRData,
  onSetIsContractModalOpen,
  onOpenDocuments,
  onOpenFines,
  onOpenPayrollAdjust
}: {
  employee: Employee;
  onClose: () => void;
  setActiveTab: (tab: string) => void;
  setAppSelectedEmployee: (e: Employee | null) => void;
  handleEditEmployee: (e: Employee) => void;
  handleDeleteEmployee: (id: number | string) => Promise<void>;
  handleReadmitEmployee: (id: number, date: string, reason?: string, orderedBy?: string, observations?: string) => Promise<void>;
  onRefreshHRData: () => void;
  onSetIsContractModalOpen?: (open: boolean) => void;
  onOpenDocuments?: (e: Employee) => void;
  onOpenFines?: (e: Employee) => void;
  onOpenPayrollAdjust?: (e: Employee, focus: 'subAlim' | 'subTrans' | 'outrosSubsidios' | 'acertos' | 'multas') => void;
}) => {
  const { user } = useAuth();
  const [currentView, setCurrentView] = useState<'options' | 'dismiss' | 'readmit'>('options');
  
  // Demissão states
  const [dismissData, setDismissData] = useState({
    date: new Date().toISOString().split('T')[0],
    reason: '',
    orderedBy: '',
    observations: ''
  });
  const [isDismissing, setIsDismissing] = useState(false);

  // Readmissão states
  const [readmitData, setReadmitData] = useState({
    date: new Date().toISOString().split('T')[0],
    reason: 'Fim do período de suspensão / Recontratação',
    orderedBy: '',
    observations: ''
  });
  const [isReadmitting, setIsReadmitting] = useState(false);

  const isDismissed = employee.status === 'dismissed';

  const handleDismissSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dismissData.reason.trim()) {
      alert('Por favor, informe o motivo da demissão.');
      return;
    }
    
    setIsDismissing(true);
    try {
      let supaSuccess = false;
      // Sincronizar com o Supabase na tabela colaboradores
      if (user?.empresa_id) {
        const { error } = await supabase
          .from('colaboradores')
          .update({
            status: 'dismissed',
            dismissed_at: dismissData.date,
            dismissal_reason: dismissData.reason,
            dismissal_ordered_by: dismissData.orderedBy,
            dismissal_observations: dismissData.observations
          })
          .eq('id', employee.id)
          .eq('empresa_id', user.empresa_id);
          
        if (!error) {
          supaSuccess = true;
        } else {
          console.error('[DismissEmployee] Erro Supabase:', error.message);
        }
      }

      const isNumericId = !isNaN(Number(employee.id));
      if (isNumericId) {
        try {
          const res = await fetchWithAuth(`/api/employees/dismiss/${employee.id}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(dismissData)
          });
          if (!res.ok && !supaSuccess) {
            alert('Erro ao processar demissão no servidor de backend.');
            return;
          }
        } catch (localErr) {
          console.warn('[Sync] Falha local:', localErr);
          if (!supaSuccess) {
            alert('Erro de conexão ao processar demissão.');
            return;
          }
        }
      } else if (!supaSuccess) {
        alert('Erro ao processar demissão na base de dados (Supabase).');
        return;
      }
      
      alert('Funcionário demitido de forma segura com sucesso!');
      onRefreshHRData();
      onClose();
    } catch (err) {
      console.error('Error dismissing employee:', err);
      alert('Ocorreu um erro ao demitir o funcionário.');
    } finally {
      setIsDismissing(false);
    }
  };

  const handleReadmitSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsReadmitting(true);
    try {
      await handleReadmitEmployee(
        employee.id,
        readmitData.date,
        readmitData.reason,
        readmitData.orderedBy,
        readmitData.observations
      );
      
      alert('Funcionário readmitido com sucesso!');
      onRefreshHRData();
      onClose();
    } catch (err) {
      console.error('Error readmitting employee:', err);
      alert('Erro ao realizar readmissão.');
    } finally {
      setIsReadmitting(false);
    }
  };

  // Eliminação permanente de colaboradores desativada por segurança

  return (
    <>
      <div
        className="fixed inset-0 z-[140] bg-black/30 backdrop-blur-[1px] animate-in fade-in duration-150"
        onClick={onClose}
      />
      <div className="fixed right-0 top-0 bottom-0 z-[150] w-80 bg-white border-l border-zinc-200 shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
        {/* Drawer Header matching CaixaListPage Opções */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#003366] text-white">
          <div className="min-w-0">
            <span className="text-[10px] font-black uppercase tracking-widest text-blue-200 block">
              {currentView === 'options' && 'Opções do Colaborador'}
              {currentView === 'dismiss' && 'Extinção Laboral'}
              {currentView === 'readmit' && 'Readmissão'}
            </span>
            <span className="text-xs font-black truncate block mt-0.5">{employee.name}</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 hover:bg-white/20 rounded transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {/* Employee Summary */}
        <div className="p-4 bg-zinc-50 border-b border-zinc-200 flex items-center gap-3">
          <div className="w-11 h-11 bg-zinc-200 flex items-center justify-center overflow-hidden shrink-0 border border-zinc-300">
            {employee.image_url ? (
              <img referrerPolicy="no-referrer" src={employee.image_url} alt="Foto" className="w-full h-full object-cover" />
            ) : (
              <span className="text-[#003366] font-bold uppercase text-base">{(employee.name || 'C')[0]}</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <span className="text-[10px] font-bold text-zinc-700 uppercase block truncate">{employee.role}</span>
            <span className="text-xs font-black text-[#003366] font-mono block">{formatCurrency(employee.salary)}</span>
            <span className={`inline-block mt-0.5 px-1.5 py-0.5 text-[8px] font-black uppercase ${
              isDismissed ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
            }`}>
              {isDismissed ? 'Demitido — Somente Leitura' : 'Activo no Quadro'}
            </span>
          </div>
        </div>

        {isDismissed && (
          <div className="px-4 py-2 bg-red-50 border-b border-red-200 text-[10px] text-red-700 font-semibold">
            Modo Somente Leitura: colaborador demitido. Apenas consulta de dados e readmissão são permitidas.
          </div>
        )}

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto py-1">
          {currentView === 'options' && (
            <div>
                
                {/* Visualizar Ficha */}
                <button
                  onClick={() => {
                    setAppSelectedEmployee(employee);
                    setActiveTab('ficha_pessoal');
                    onClose();
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                >
                  <div className="w-8 h-8 flex items-center justify-center bg-zinc-100 text-[#003366] border border-zinc-200 shrink-0">
                    <Eye size={14} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Ver Ficha Pessoal</p>
                    <p className="text-[9px] text-zinc-400 uppercase truncate">Dossier e dados completos (Leitura)</p>
                  </div>
                </button>

                {/* Cadastro Geral (Leitura) */}
                <button
                  onClick={() => {
                    setAppSelectedEmployee(employee);
                    setActiveTab('personal_registry');
                    onClose();
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                >
                  <div className="w-8 h-8 flex items-center justify-center bg-zinc-100 text-[#003366] border border-zinc-200 shrink-0">
                    <UserCheck size={14} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Cadastro Pessoal</p>
                    <p className="text-[9px] text-zinc-400 uppercase truncate">Registos, salários, faltas e ocorrências</p>
                  </div>
                </button>

                {!isDismissed && (
                  <>
                    {/* Editar Cadastro */}
                    <button
                      onClick={() => {
                        handleEditEmployee(employee);
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center bg-zinc-100 text-[#003366] border border-zinc-200 shrink-0">
                        <Edit size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Editar Cadastro</p>
                        <p className="text-[9px] text-zinc-400 uppercase truncate">Alterar informações e foto</p>
                      </div>
                    </button>

                    {/* Emitir Contrato */}
                    <button
                      onClick={() => {
                        setAppSelectedEmployee(employee);
                        setActiveTab('contracts');
                        if (onSetIsContractModalOpen) {
                          onSetIsContractModalOpen(true);
                        }
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center bg-zinc-100 text-[#003366] border border-zinc-200 shrink-0">
                        <FileSignature size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Emitir Contrato</p>
                        <p className="text-[9px] text-zinc-400 uppercase truncate">Gerar vínculo laboral</p>
                      </div>
                    </button>

                    {/* Situação do Funcionário */}
                    <button
                      onClick={() => {
                        setAppSelectedEmployee(employee);
                        setActiveTab('employee_situation');
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center bg-[#003366]/10 text-[#003366] border border-[#003366]/20 shrink-0">
                        <Activity size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Situação do Funcionário</p>
                        <p className="text-[9px] text-zinc-400 uppercase truncate">Resumo salarial, subsídios, acertos e multas</p>
                      </div>
                    </button>

                    {/* SUB ALIM */}
                    <button
                      onClick={() => {
                        setAppSelectedEmployee(employee);
                        if (onOpenPayrollAdjust) {
                          onOpenPayrollAdjust(employee, 'subAlim');
                        } else {
                          setActiveTab('payroll');
                        }
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center bg-emerald-50 text-emerald-700 border border-emerald-200 shrink-0">
                        <Utensils size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Subsídio Alimentação (SUB ALIM)</p>
                        <p className="text-[9px] text-zinc-400 uppercase truncate">Definir dias e valor de alimentação no mês</p>
                      </div>
                    </button>

                    {/* SUB TRANS */}
                    <button
                      onClick={() => {
                        setAppSelectedEmployee(employee);
                        if (onOpenPayrollAdjust) {
                          onOpenPayrollAdjust(employee, 'subTrans');
                        } else {
                          setActiveTab('payroll');
                        }
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center bg-sky-50 text-sky-700 border border-sky-200 shrink-0">
                        <Bus size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Subsídio Transporte (SUB TRANS)</p>
                        <p className="text-[9px] text-zinc-400 uppercase truncate">Definir dias e valor de transporte no mês</p>
                      </div>
                    </button>

                    {/* Outros Subsídios */}
                    <button
                      onClick={() => {
                        setAppSelectedEmployee(employee);
                        if (onOpenPayrollAdjust) {
                          onOpenPayrollAdjust(employee, 'outrosSubsidios');
                        } else {
                          setActiveTab('payroll');
                        }
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center bg-indigo-50 text-indigo-700 border border-indigo-200 shrink-0">
                        <Gift size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Outros Subsídios</p>
                        <p className="text-[9px] text-zinc-400 uppercase truncate">Prémios, gratificações e subsídios extras</p>
                      </div>
                    </button>

                    {/* Acertos Salariais */}
                    <button
                      onClick={() => {
                        setAppSelectedEmployee(employee);
                        if (onOpenPayrollAdjust) {
                          onOpenPayrollAdjust(employee, 'acertos');
                        } else {
                          setActiveTab('payroll');
                        }
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center bg-amber-50 text-amber-700 border border-amber-200 shrink-0">
                        <SlidersHorizontal size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Acertos Salariais</p>
                        <p className="text-[9px] text-zinc-400 uppercase truncate">Registar acertos e compensações salariais</p>
                      </div>
                    </button>

                    {/* Adiantamento */}
                    <button
                      onClick={() => {
                        setAppSelectedEmployee(employee);
                        if (onOpenPayrollAdjust) {
                          onOpenPayrollAdjust(employee, 'acertos');
                        } else {
                          setActiveTab('payroll');
                        }
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center bg-zinc-100 text-[#003366] border border-zinc-200 shrink-0">
                        <Wallet size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Processamento & Adiantamento</p>
                        <p className="text-[9px] text-zinc-400 uppercase truncate">Processar vencimento ou adiantamento mensal</p>
                      </div>
                    </button>

                    {/* Fardas / Posto */}
                    <button
                      onClick={() => {
                        setAppSelectedEmployee(employee);
                        setActiveTab('workstation_management');
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center bg-zinc-100 text-[#003366] border border-zinc-200 shrink-0">
                        <Shirt size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Gestão de Posto</p>
                        <p className="text-[9px] text-zinc-400 uppercase truncate">Posto de trabalho e transferências</p>
                      </div>
                    </button>

                    {/* Multas / Penalização */}
                    <button
                      onClick={() => {
                        setAppSelectedEmployee(employee);
                        if (onOpenPayrollAdjust) {
                          onOpenPayrollAdjust(employee, 'multas');
                        } else if (onOpenFines) {
                          onOpenFines(employee);
                        } else {
                          setActiveTab('payroll');
                        }
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center bg-red-50 text-red-600 border border-red-200 shrink-0">
                        <Ban size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Multas e Penalizações</p>
                        <p className="text-[9px] text-zinc-400 uppercase truncate">Registar multa ou desconto disciplinar no DB</p>
                      </div>
                    </button>

                    {/* Upload Documentos */}
                    <button
                      onClick={() => {
                        if (onOpenDocuments) {
                          onOpenDocuments(employee);
                        } else {
                          setAppSelectedEmployee(employee);
                          setActiveTab('personal_registry');
                        }
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center bg-zinc-100 text-[#003366] border border-zinc-200 shrink-0">
                        <FolderUp size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Upload Documentos</p>
                        <p className="text-[9px] text-zinc-400 uppercase truncate">Dossier anexado do colaborador</p>
                      </div>
                    </button>

                    {/* Assiduidade */}
                    <button
                      onClick={() => {
                        setAppSelectedEmployee(employee);
                        setActiveTab('attendance_map');
                        onClose();
                      }}
                      className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                    >
                      <div className="w-8 h-8 flex items-center justify-center bg-zinc-100 text-[#003366] border border-zinc-200 shrink-0">
                        <ClipboardList size={14} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Assiduidade / Ocorrências</p>
                        <p className="text-[9px] text-zinc-400 uppercase truncate">Presenças, faltas e horas</p>
                      </div>
                    </button>
                  </>
                )}

                {/* Declaração de Serviço (Leitura/Impressão) */}
                <button
                  onClick={() => {
                    setAppSelectedEmployee(employee);
                    setActiveTab('declaracao_servico');
                    onClose();
                  }}
                  className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                >
                  <div className="w-8 h-8 flex items-center justify-center bg-zinc-100 text-[#003366] border border-zinc-200 shrink-0">
                    <FileSignature size={14} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Declaração de Serviço</p>
                    <p className="text-[9px] text-zinc-400 uppercase truncate">Consultar / Imprimir declaração</p>
                  </div>
                </button>

                {!isDismissed && (
                  <button
                    onClick={() => {
                      setAppSelectedEmployee(employee);
                      setActiveTab('acordo_confidencialidade');
                      onClose();
                    }}
                    className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-blue-50/50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                  >
                    <div className="w-8 h-8 flex items-center justify-center bg-zinc-100 text-[#003366] border border-zinc-200 shrink-0">
                      <ShieldCheck size={14} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-black text-zinc-800 group-hover:text-[#003366]">Confidencialidade</p>
                      <p className="text-[9px] text-zinc-400 uppercase truncate">Acordo de sigilo profissional</p>
                    </div>
                  </button>
                )}

                {/* Demitir ou Readmitir (sem botão Eliminar) */}
                {!isDismissed ? (
                  <button
                    onClick={() => setCurrentView('dismiss')}
                    className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-red-50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                  >
                    <div className="w-8 h-8 flex items-center justify-center bg-red-50 text-red-600 border border-red-200 shrink-0">
                      <UserMinus size={14} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-black text-red-600">Demitir Colaborador</p>
                      <p className="text-[9px] text-red-400 uppercase truncate">Rescisão e inativação segura</p>
                    </div>
                  </button>
                ) : (
                  <button
                    onClick={() => setCurrentView('readmit')}
                    className="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-emerald-50 transition-colors text-left border-b border-zinc-100 group cursor-pointer"
                  >
                    <div className="w-8 h-8 flex items-center justify-center bg-emerald-50 text-emerald-600 border border-emerald-200 shrink-0">
                      <UserCheck size={14} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-black text-emerald-600">Readmitir Colaborador</p>
                      <p className="text-[9px] text-emerald-500 uppercase truncate">Reativar vínculo no quadro</p>
                    </div>
                  </button>
                )}

            </div>
          )}

          {currentView === 'dismiss' && (
            <form onSubmit={handleDismissSubmit} className="p-4 space-y-4">
              <div className="bg-red-50 border border-red-100 p-4 text-xs text-red-800 flex gap-3">
                <Info size={18} className="shrink-0 text-red-600" />
                <div>
                  <p className="font-extrabold uppercase tracking-wide">Aviso de Bloqueio</p>
                  <p className="mt-1 leading-relaxed uppercase tracking-tighter text-[10px]">A demissão alterará o estado para <strong>"Demitido / Bloqueado"</strong>, impedindo qualquer processamento de salário futuro a partir da data informada.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[8px] font-black uppercase tracking-widest text-zinc-400 mb-1.5 flex items-center gap-1">
                    <Calendar size={12} className="text-zinc-400" /> Data de Rescisão
                  </label>
                  <input
                    type="date"
                    required
                    value={dismissData.date}
                    onChange={e => setDismissData({ ...dismissData, date: e.target.value })}
                    className="w-full bg-zinc-50 border border-zinc-200 p-2 text-xs font-bold uppercase focus:outline-none focus:border-red-600"
                  />
                </div>
                <div>
                  <label className="block text-[8px] font-black uppercase tracking-widest text-zinc-400 mb-1.5">
                    Ordenado por
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Administrador / Diretor de RH"
                    value={dismissData.orderedBy}
                    onChange={e => setDismissData({ ...dismissData, orderedBy: e.target.value })}
                    className="w-full bg-zinc-50 border border-zinc-200 p-2 text-xs font-bold uppercase focus:outline-none focus:border-red-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[8px] font-black uppercase tracking-widest text-zinc-400 mb-1.5">
                  Motivo da Demissão
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Rescisão mútua, Fim de Contrato, Justa Causa..."
                  value={dismissData.reason}
                  onChange={e => setDismissData({ ...dismissData, reason: e.target.value })}
                  className="w-full bg-zinc-50 border border-zinc-200 p-2 text-xs font-bold uppercase focus:outline-none focus:border-red-600"
                />
              </div>

              <div>
                <label className="block text-[8px] font-black uppercase tracking-widest text-zinc-400 mb-1.5">
                  Observações Adicionais (Opcional)
                </label>
                <textarea
                  placeholder="Escreva detalhes ou termos adicionais da rescisão do contrato de trabalho..."
                  value={dismissData.observations}
                  onChange={e => setDismissData({ ...dismissData, observations: e.target.value })}
                  className="w-full bg-zinc-50 border border-zinc-200 p-2 h-20 text-xs font-medium focus:outline-none focus:border-red-600"
                />
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setCurrentView('options')}
                  className="flex-1 py-2 text-zinc-500 font-extrabold uppercase text-[10px] tracking-widest hover:bg-zinc-50 transition-colors border border-zinc-250 cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={isDismissing}
                  className="flex-1 py-2 bg-red-600 hover:bg-red-700 text-white font-extrabold uppercase text-[10px] tracking-widest transition-all cursor-pointer shadow-md disabled:bg-red-300"
                >
                  {isDismissing ? 'Processando...' : 'Confirmar Demissão'}
                </button>
              </div>
            </form>
          )}

          {currentView === 'readmit' && (
            <form onSubmit={handleReadmitSubmit} className="space-y-4">
              <div className="bg-emerald-50 border border-emerald-100 p-4 text-xs text-emerald-800 flex gap-3">
                <Info size={18} className="shrink-0 text-emerald-600" />
                <div>
                  <p className="font-extrabold uppercase tracking-wide">Processo de Readmissão</p>
                  <p className="mt-1 leading-relaxed uppercase tracking-tighter text-[10px]">A readmissão reativará o registo deste colaborador, permitindo que ele volte a ser listado normalmente e receba salários a partir da data de recontratação.</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-[8px] font-black uppercase tracking-widest text-zinc-400 mb-1.5 flex items-center gap-1">
                    <Calendar size={12} className="text-zinc-400" /> Data de Readmissão
                  </label>
                  <input
                    type="date"
                    required
                    value={readmitData.date}
                    onChange={e => setReadmitData({ ...readmitData, date: e.target.value })}
                    className="w-full bg-zinc-50 border border-zinc-200 p-2 text-xs font-bold uppercase focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-[8px] font-black uppercase tracking-widest text-zinc-400 mb-1.5">
                    Ordenado por
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Administrador / Diretor de RH"
                    value={readmitData.orderedBy}
                    onChange={e => setReadmitData({ ...readmitData, orderedBy: e.target.value })}
                    className="w-full bg-zinc-50 border border-zinc-200 p-2 text-xs font-bold uppercase focus:outline-none focus:border-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[8px] font-black uppercase tracking-widest text-zinc-400 mb-1.5">
                  Motivo da Readmissão
                </label>
                <input
                  type="text"
                  required
                  value={readmitData.reason}
                  onChange={e => setReadmitData({ ...readmitData, reason: e.target.value })}
                  className="w-full bg-zinc-50 border border-zinc-200 p-2 text-xs font-bold uppercase focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div>
                <label className="block text-[8px] font-black uppercase tracking-widest text-zinc-400 mb-1.5">
                  Observações de Readmissão (Opcional)
                </label>
                <textarea
                  placeholder="Escreva termos adicionais sobre a contratação ou recolocação..."
                  value={readmitData.observations}
                  onChange={e => setReadmitData({ ...readmitData, observations: e.target.value })}
                  className="w-full bg-zinc-50 border border-zinc-200 p-2 h-20 text-xs font-medium focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setCurrentView('options')}
                  className="flex-1 py-2 text-zinc-500 font-extrabold uppercase text-[10px] tracking-widest hover:bg-zinc-50 transition-colors border border-zinc-250 cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="submit"
                  disabled={isReadmitting}
                  className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold uppercase text-[10px] tracking-widest transition-all cursor-pointer shadow-md disabled:bg-emerald-300"
                >
                  {isReadmitting ? 'Readmitindo...' : 'Confirmar Readmissão'}
                </button>
              </div>
            </form>
          )}
        </div>
        <div className="px-4 py-2.5 bg-zinc-50 border-t border-zinc-200 text-center">
          <span className="text-[9px] text-zinc-400 font-bold uppercase tracking-widest">
            Gestão de Colaboradores
          </span>
        </div>
      </div>
    </>
  );
};
