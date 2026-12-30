import React, { useState, useEffect } from 'react';
import { Search, Printer, Calendar, FileText, Trash2, Edit, ArrowLeft, Plus, Eye } from 'lucide-react';
import { contractService } from '../services/contractService';
import { supabase } from '../lib/supabase';
import { realtimeManager } from '../lib/realtimeManager';

interface ContratosListProps {
  user?: any;
  employees: any[];
  onSetEmployee: (emp: any) => void;
  onSetIsContractModalOpen: (open: boolean) => void;
  onEditContract: (contract: any) => void;
  onBack?: () => void;
}

const ContratosList = ({ user, employees, onSetEmployee, onSetIsContractModalOpen, onEditContract, onBack }: ContratosListProps) => {
  const [contracts, setContracts] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);

  const fetchContracts = async () => {
    try {
      setLoading(true);
      if (user?.empresa_id) {
        const data = await contractService.getContracts(user.empresa_id);
        setContracts(data);
      }
    } catch (e) {
      console.error('Error loading contracts:', e);
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = (contract: any) => {
    // Flawless hidden iframe print to completely bypass window.open pop-up blockers in sandbox!
    const iframeId = 'print-contract-iframe';
    let iframe = document.getElementById(iframeId) as HTMLIFrameElement;
    if (iframe) {
      iframe.parentNode?.removeChild(iframe);
    }
    
    iframe = document.createElement('iframe');
    iframe.id = iframeId;
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const iframeDoc = iframe.contentWindow?.document || iframe.contentDocument;
    if (!iframeDoc) return;

    iframeDoc.open();
    iframeDoc.write(`
      <html>
        <head>
          <title>Contrato - ${contract.employee_name || 'Colaborador'}</title>
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap');
            @page {
              size: A4;
              margin: 20mm;
            }
            body {
              font-family: 'Inter', sans-serif;
              margin: 0;
              padding: 2mm;
              background-color: #ffffff;
              color: #1f2937;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .a4-page {
              width: 100%;
              max-width: 210mm;
              margin: 0 auto;
              box-sizing: border-box;
            }
            p {
              margin-top: 0;
              margin-bottom: 1rem;
              text-align: justify;
              font-size: 11pt;
              line-height: 1.6;
            }
            h2 {
              text-align: center;
              font-size: 14pt;
              font-weight: 800;
              text-transform: uppercase;
              margin-bottom: 0.25rem;
              color: #003366;
            }
            strong {
              color: #111827;
            }
          </style>
        </head>
        <body>
          <div class="a4-page">
            ${contract.content}
          </div>
        </body>
      </html>
    `);
    iframeDoc.close();

    setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch (err) {
        console.error("Print error inside iframe window: ", err);
      }
    }, 500);
  };

  useEffect(() => {
    fetchContracts();

    if (!user?.empresa_id) return;
    
    const onUpdate = async () => {
      const data = await contractService.getContracts(user.empresa_id);
      setContracts(data);
    };

    realtimeManager.subscribe('hr_contratos', user.empresa_id, onUpdate);

    return () => {
      realtimeManager.unsubscribe('hr_contratos', user.empresa_id, onUpdate);
    };
  }, [user?.empresa_id]);

  const handleDelete = async (id: number) => {
    if (!window.confirm('Tem a certeza que deseja revogar/apagar este contrato?')) return;
    try {
      if (!user?.empresa_id) return;
      await contractService.deleteContract(user.empresa_id, String(id));
      setContracts(contracts.filter(c => c.id !== id));
    } catch (e) {
      console.error('Error deleting contract:', e);
      alert('Erro de ligação.');
    }
  };

  const filteredContracts = contracts.filter(c => {
    const term = searchTerm.toLowerCase();
    return (
      (c.employee_name || '').toLowerCase().includes(term) ||
      (c.contract_type || '').toLowerCase().includes(term) ||
      (c.representative_name || '').toLowerCase().includes(term)
    );
  });

  const formatCurrency = (val: number) => {
    return val.toLocaleString('pt-AO', { style: 'currency', currency: 'AOA' });
  };

  return (
    <div className="space-y-4">
      {/* Blue Corporate Hero Banner matching Reference */}
      <div className="relative overflow-hidden bg-gradient-to-r from-[#073a82] via-[#0c53ad] to-[#1a72d4] text-white shadow-sm no-print">
        <img
          src="/contracts-hero-banner.jpg"
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-right opacity-30 mix-blend-luminosity pointer-events-none"
        />
        <div className="relative z-10 flex flex-wrap justify-between items-center gap-4 px-5 py-4 bg-gradient-to-r from-[#073a82]/95 via-[#0c53ad]/80 to-transparent">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 bg-[#0b63d6] border border-white/25 flex items-center justify-center shadow-xs shrink-0">
              <FileText size={22} className="text-white" />
            </div>
            <div>
              <h2 className="text-lg sm:text-xl font-black text-white tracking-tight">Contratos Emitidos</h2>
              <p className="text-xs text-sky-100/90 mt-0.5">Base de vínculos laborais activos e histórico documental</p>
            </div>
          </div>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="bg-white hover:bg-slate-50 text-[#003366] px-4 py-1.5 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
            >
              <ArrowLeft size={13} /> Voltar ao Menu
            </button>
          )}
        </div>
      </div>

      {/* Stats + Primary Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 no-print">
        <div className="bg-white border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 shadow-2xs">
          Contratos registados: <span className="font-black text-[#003366] ml-1">{filteredContracts.length}</span>
        </div>
        <button
          onClick={() => {
            onSetEmployee(null);
            onSetIsContractModalOpen(true);
          }}
          className="bg-[#0e58c5] hover:bg-[#0a46a0] text-white px-4 py-2 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
        >
          <Plus size={14} /> Novo Contrato
        </button>
      </div>

      {/* Search Bar */}
      <div className="bg-white border border-slate-200 px-3 py-2 flex items-center gap-2 shadow-2xs no-print">
        <Search size={14} className="text-slate-400" />
        <input
          type="text"
          placeholder="Pesquisar por colaborador, tipo ou outorgante..."
          className="outline-none bg-transparent w-full text-xs text-[#003366] placeholder:text-slate-400"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      {/* Contracts table */}
      <div className="bg-white border border-slate-200 overflow-x-auto shadow-2xs">
        {loading ? (
          <div className="p-12 text-center text-slate-400 text-xs">A carregar vínculos laborais...</div>
        ) : (
          <table className="w-full text-left border-collapse min-w-[700px] text-xs">
            <thead>
              <tr className="bg-[#e7effa] text-[#003366] text-[11px] font-bold border-b border-slate-200">
                <th className="px-4 py-2.5">Colaborador</th>
                <th className="px-4 py-2.5">Tipo de Contrato</th>
                <th className="px-4 py-2.5">Data / Outorgante</th>
                <th className="px-4 py-2.5 text-right">Salário Contratual</th>
                <th className="px-4 py-2.5 text-center">Estado</th>
                <th className="px-4 py-2.5 text-center">Acções</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {filteredContracts.length > 0 ? (
                filteredContracts.map((c, idx) => {
                  const empMatch = (employees || []).find(e => String(e.id) === String(c.employee_id));
                  const isEmpDismissed = empMatch?.status === 'dismissed';
                  return (
                    <tr key={c.id} className={`${idx % 2 === 1 ? 'bg-slate-50/40' : 'bg-white'} hover:bg-blue-50/30 transition-colors`}>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 bg-[#003366]/10 flex items-center justify-center text-[#003366] text-[10px] font-bold uppercase shrink-0">
                            {c.employee_name ? c.employee_name.substring(0, 2).toUpperCase() : 'CO'}
                          </div>
                          <div>
                            <p className="font-bold text-[#003366]">{c.employee_name || empMatch?.name || '---'}</p>
                            <p className="text-[10px] text-slate-400 font-mono">ID: {String(c.employee_id || '').slice(0, 8)}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="bg-slate-100 border border-slate-200 text-slate-700 px-2 py-0.5 text-[10px] font-semibold">
                          {c.contract_type}
                        </span>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-600">
                          <Calendar size={11} className="text-slate-400" />
                          <span>{new Date(c.start_date || c.created_at).toLocaleDateString('pt-PT')}</span>
                        </div>
                        <p className="text-[10px] text-slate-400">Por: {c.representative_name || 'Direcção'}</p>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-[#003366]">
                        {formatCurrency(Number(c.salary || 0))}
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <span className={`px-2 py-0.5 text-[10px] font-bold uppercase border ${
                          isEmpDismissed
                            ? 'bg-red-50 text-red-700 border-red-200'
                            : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        }`}>
                          {isEmpDismissed ? 'Extinto' : 'Activo'}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-center">
                        <div className="flex justify-center items-center gap-1.5">
                          <button
                            onClick={() => handlePrint(c)}
                            className="px-2.5 py-1 bg-[#e7effa] hover:bg-[#0e58c5] text-[#003366] hover:text-white text-[10px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                            title="Ver / Imprimir Contrato A4"
                          >
                            <Eye size={12} /> Ver
                          </button>
                          {!isEmpDismissed && (
                            <>
                              <button
                                onClick={() => onEditContract(c)}
                                className="px-2.5 py-1 bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white text-[10px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer border border-amber-200"
                                title="Editar Contrato"
                              >
                                <Edit size={12} /> Editar
                              </button>
                              <button
                                onClick={() => handleDelete(c.id)}
                                className="px-2.5 py-1 bg-rose-50 hover:bg-rose-600 text-rose-700 hover:text-white text-[10px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer border border-rose-200"
                                title="Anular/Apagar Contrato"
                              >
                                <Trash2 size={12} /> Eliminar
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                    Nenhum vínculo contratual emitido até ao momento.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
        <div className="bg-slate-50 border-t border-slate-200 px-4 py-2 flex items-center justify-between text-[11px] text-slate-500">
          <span>Total: <strong className="text-slate-800">{filteredContracts.length}</strong> contratos</span>
          <span>Mostrar: 25 por página</span>
        </div>
      </div>
    </div>
  );
};

export default ContratosList;
