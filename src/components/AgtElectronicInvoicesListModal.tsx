import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, Search, Calendar, ChevronRight, Info, FileText, 
  AlertCircle, Loader2, ShieldCheck, CheckCircle2, RefreshCw
} from 'lucide-react';
import { AgtElectronicInvoiceModal } from './AgtElectronicInvoiceModal';
import { DocumentReportModal } from './DocumentReportModal';
import { fetchWithAuth } from '../lib/fetchWithAuth';

interface AgtElectronicInvoicesListModalProps {
  companyNif?: string;
  companyName?: string;
  userId?: string;
  onClose?: () => void;
  inlineMode?: boolean; // If true, renders as an inline panel instead of a full screen modal overlay
}

export const AgtElectronicInvoicesListModal: React.FC<AgtElectronicInvoicesListModalProps> = ({
  companyNif = '5000922200',
  companyName = 'Minha Empresa',
  userId = '',
  onClose,
  inlineMode = false
}) => {
  // Setup date range default (current month)
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  
  const defaultStartDate = `${year}-${month}-01`;
  const defaultEndDate = today.toISOString().split('T')[0];

  const [nif, setNif] = useState(companyNif || '5000922200');
  const [startDate, setStartDate] = useState(defaultStartDate);
  const [endDate, setEndDate] = useState(defaultEndDate);
  
  const [isSearching, setIsSearching] = useState(false);
  const [result, setResult] = useState<any | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [quickFilter, setQuickFilter] = useState('');
  const [selectedAgtDocNo, setSelectedAgtDocNo] = useState<string | null>(null);
  const [selectedDraftDoc, setSelectedDraftDoc] = useState<any>(null);

  const handleSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setIsSearching(true);
    setResult(null);
    setErrorMsg(null);

    try {
      const response = await fetchWithAuth('/api/agt/listar-facturas', {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          taxRegistrationNumber: nif.trim(),
          queryStartDate: startDate,
          queryEndDate: endDate
        })
      });

      const data = await response.json();
      console.log('[AGT-LISTAR-FACTURAS] Resposta do canal:', data);

      if (response.ok) {
        setResult(data);
      } else {
        setErrorMsg(data.error || "A AGT retornou um erro ao processar o seu pedido.");
      }
    } catch (err: any) {
      console.error('[AGT-LISTAR-FACTURAS] Erro de rede ou servidor:', err);
      setErrorMsg(err.message || "Erro de rede no servidor ao ligar à AGT.");
    } finally {
      setIsSearching(false);
    }
  };

  // Perform search on mount if NIF and dates are valid
  useEffect(() => {
    if (nif && startDate && endDate) {
      handleSearch();
    }
  }, []);

  const contentMarkup = (
    <div className="flex flex-col lg:flex-row h-full overflow-hidden w-full bg-white">
      {/* Painel de Critérios / Filtros AGT */}
      <div className="w-full lg:w-80 shrink-0 p-5 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col justify-between bg-slate-50/70 overflow-y-auto">
        <div className="space-y-4">
          <div className="flex justify-between items-start gap-2">
            <div>
              <span className="bg-[#003366] text-white text-[9px] font-bold tracking-widest px-2 py-0.5 uppercase inline-block mb-1.5 rounded">
                Serviço FE-RNG-032
              </span>
              <h3 className="text-base font-bold tracking-tight text-slate-900 flex items-center gap-2">
                <ShieldCheck className="text-[#003366]" size={18} />
                Listar Facturas AGT
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">Consulta em tempo real no portal AGT</p>
            </div>
            {onClose && inlineMode && (
              <button onClick={onClose} className="lg:hidden p-1.5 hover:bg-slate-200 rounded-lg transition-colors text-slate-400">
                <X size={16} />
              </button>
            )}
          </div>

          <form onSubmit={handleSearch} className="space-y-3 bg-white p-3.5 rounded-xl border border-slate-200/80 shadow-2xs">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 tracking-wider mb-1">
                NIF Contribuinte
              </label>
              <input
                type="text"
                value={nif}
                onChange={(e) => setNif(e.target.value)}
                className="w-full bg-slate-50 border border-slate-200 px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#003366] focus:bg-white font-semibold text-slate-800 rounded-lg"
                required
              />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-1 gap-2.5">
              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 tracking-wider mb-1">
                  Data Inicial
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#003366] focus:bg-white font-medium text-slate-800 rounded-lg"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-slate-500 tracking-wider mb-1">
                  Data Final
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:border-[#003366] focus:bg-white font-medium text-slate-800 rounded-lg"
                  required
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSearching}
              className="w-full py-2.5 bg-[#003366] hover:bg-[#002244] disabled:bg-slate-300 text-white font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2 rounded-lg cursor-pointer"
            >
              {isSearching ? <Loader2 className="animate-spin" size={14} /> : <Search size={14} />}
              Pesquisar na AGT
            </button>
          </form>

          <div className="bg-sky-50/70 p-3 border border-sky-200/80 rounded-xl text-[11px] text-sky-900 leading-relaxed">
            <Info size={13} className="inline-block mr-1.5 mb-0.5 shrink-0 text-sky-700" />
            Comunicação direta com a <strong>AGT (v1.0)</strong> para extrair faturas eletrónicas com assinatura criptográfica JWS.
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 text-[10px] text-slate-400 font-mono mt-4">
          Gateway: <span className="font-bold text-[#003366]">SIFP HOMOLOGAÇÃO</span> • v1.0
        </div>
      </div>

      {/* Painel de Resultados */}
      <div className="flex-1 p-5 flex flex-col h-full overflow-y-auto bg-white font-sans">
        <div className="flex flex-wrap justify-between items-center gap-3 mb-4 pb-3 border-b border-slate-100">
          <div>
            <h4 className="text-sm font-bold text-[#003366] flex items-center gap-2">
              <FileText size={16} className="text-[#003366]" />
              Lista de Facturas Eletrónicas
            </h4>
            <p className="text-[11px] text-slate-500">Consulte detalhes criptográficos ou emita cópia em rascunho</p>
          </div>
          <div className="flex items-center gap-2">
            {result && (
              <div className="relative">
                <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={quickFilter}
                  onChange={(e) => setQuickFilter(e.target.value)}
                  placeholder="Filtrar nº documento..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-[#003366] w-48"
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => handleSearch()}
              disabled={isSearching}
              className="p-2 border border-slate-200 rounded-lg text-slate-500 hover:text-[#003366] hover:bg-slate-50 transition-colors cursor-pointer"
              title="Atualizar"
            >
              <RefreshCw size={14} className={isSearching ? 'animate-spin' : ''} />
            </button>
            {onClose && !inlineMode && (
              <button onClick={onClose} className="p-1.5 hover:bg-slate-100 rounded-lg transition-colors text-slate-400">
                <X size={18} />
              </button>
            )}
          </div>
        </div>

        {/* ERROR MESSAGE DISPLAY */}
        {errorMsg && (
          <div className="mb-4 p-3.5 border bg-rose-50 border-rose-200 text-rose-800 rounded-xl">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="text-rose-500 shrink-0 mt-0.5" size={16} />
              <div>
                <h5 className="font-bold text-xs uppercase tracking-wide">Erro de Comunicação com a AGT</h5>
                <p className="text-[11px] leading-relaxed mt-1 whitespace-pre-wrap font-mono bg-rose-100/60 p-2 rounded-lg text-rose-950">
                  {errorMsg}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* SEARCHING PLACEHOLDER */}
        {isSearching && (
          <div className="flex-1 flex flex-col items-center justify-center py-16">
            <Loader2 className="animate-spin text-[#003366] mb-3" size={30} />
            <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">Consultando Servidores do MinFin...</span>
            <span className="text-[11px] text-slate-400 mt-1">A validar assinatura JWS e extrair registos.</span>
          </div>
        )}

        {/* DATA CONTAINER */}
        {!isSearching && result && (
          <div className="space-y-4 flex-1">
            {/* Meta Data stats strip */}
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-slate-50/80 border border-slate-200/80 px-3.5 py-2.5 rounded-xl">
                <span className="text-[10px] text-slate-400 block font-semibold uppercase">Faturas Encontradas</span>
                <span className="text-lg font-bold text-[#003366] block mt-0.5">
                  {result.documentResultCount ?? result.documentListResult?.documentResultCount ?? 0}
                </span>
              </div>
              <div className="bg-slate-50/80 border border-slate-200/80 px-3.5 py-2.5 rounded-xl">
                <span className="text-[10px] text-slate-400 block font-semibold uppercase">Período</span>
                <span className="text-xs font-mono font-bold text-slate-700 block mt-1.5">
                  {startDate} → {endDate}
                </span>
              </div>
              <div className="bg-slate-50/80 border border-slate-200/80 px-3.5 py-2.5 rounded-xl">
                <span className="text-[10px] text-slate-400 block font-semibold uppercase">Contribuinte NIF</span>
                <span className="text-xs font-mono font-bold text-slate-700 block mt-1.5">{nif}</span>
              </div>
            </div>

            {/* List Table */}
            {(() => {
              const rawList = result.documentResultList ?? result.documentListResult?.documentResultList ?? [];
              const invoicesList = Array.isArray(rawList)
                ? rawList.filter((doc: any) =>
                    !quickFilter.trim() ||
                    String(doc.documentNo || '').toLowerCase().includes(quickFilter.trim().toLowerCase())
                  )
                : [];

              if (!invoicesList || invoicesList.length === 0) {
                return (
                  <div className="py-12 border border-dashed border-slate-200 rounded-xl text-center">
                    <FileText className="mx-auto text-slate-300 mb-2" size={30} />
                    <h5 className="text-xs font-bold text-slate-600 uppercase tracking-wide">Nenhuma fatura encontrada</h5>
                    <p className="text-[11px] text-slate-400 mt-1 max-w-sm mx-auto">
                      Não existem faturas eletrónicas registadas para este NIF ou filtro selecionado.
                    </p>
                  </div>
                );
              }

              return (
                <div className="border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-500 uppercase tracking-wider font-sans">
                          <th className="px-4 py-2.5 w-12 text-center">#</th>
                          <th className="px-4 py-2.5">Número Documento</th>
                          <th className="px-4 py-2.5">Data de Emissão</th>
                          <th className="px-4 py-2.5">Moeda</th>
                          <th className="px-4 py-2.5 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {invoicesList.map((doc: any, index: number) => (
                          <tr key={index} className="hover:bg-sky-50/40 transition-colors">
                            <td className="px-4 py-2.5 text-center text-slate-400 font-mono text-[11px]">{index + 1}</td>
                            <td className="px-4 py-2.5 text-slate-900 font-mono font-bold select-all">
                              {doc.documentNo || '---'}
                            </td>
                            <td className="px-4 py-2.5 text-slate-600 font-medium">
                              {doc.documentDate ? new Date(doc.documentDate).toLocaleDateString('pt-AO') : '---'}
                            </td>
                            <td className="px-4 py-2.5">
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-700">
                                {doc.currency || 'AOA'}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right flex gap-1.5 justify-end">
                              {doc.currency && doc.currency !== 'AOA' && (
                                <button
                                  type="button"
                                  onClick={() => setSelectedDraftDoc(doc)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-200 font-sans text-[10px] font-bold uppercase rounded-lg transition-all cursor-pointer"
                                >
                                  Draft
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setSelectedAgtDocNo(doc.documentNo)}
                                className="inline-flex items-center gap-1 px-3 py-1 bg-[#003366] hover:bg-[#002244] text-white font-sans text-[10px] font-bold uppercase rounded-lg transition-all cursor-pointer"
                              >
                                Consultar
                                <ChevronRight size={11} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}
          </div>
        )}

        {/* EMPTY BOARD INITIAL STATE SCREEN */}
        {!isSearching && !result && !errorMsg && (
          <div className="flex-1 flex flex-col items-center justify-center py-16 text-center border border-dashed border-slate-200 rounded-xl bg-slate-50/40">
            <ShieldCheck className="text-slate-300 mb-3" size={34} />
            <h5 className="text-xs font-bold text-slate-700 uppercase tracking-wider">Início de Consulta</h5>
            <p className="text-[11px] text-slate-400 mt-1 max-w-xs leading-relaxed">
              Configure as datas e o NIF à esquerda e proceda com a pesquisa em tempo real junto da AGT.
            </p>
          </div>
        )}
      </div>

      {/* FULL INTEGRATED DETAILS CONSULTATION FLOW DIALOG OR SHEET */}
      <AnimatePresence>
        {selectedAgtDocNo && (
          <AgtElectronicInvoiceModal
            document={{
              id: selectedAgtDocNo,
              numero_documento: selectedAgtDocNo,
              total: 0
            }}
            companyNif={nif}
            userId={userId}
            onClose={() => setSelectedAgtDocNo(null)}
          />
        )}
        {selectedDraftDoc && (
          <DocumentReportModal
            document={selectedDraftDoc}
            onClose={() => setSelectedDraftDoc(null)}
            companyName={companyName}
            companyNif={nif}
            showDraft={true}
          />
        )}
      </AnimatePresence>
    </div>
  );

  if (inlineMode) {
    return (
      <div className="bg-white border border-slate-200 w-full min-h-[560px] flex rounded-xl shadow-2xs overflow-hidden">
        {contentMarkup}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-zinc-900/60 backdrop-blur-sm" onClick={onClose} />
      
      <motion.div 
        initial={{ opacity: 0, scale: 0.95, y: 15 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 15 }}
        className="relative w-full max-w-6xl bg-white flex flex-col h-[94vh] md:h-[88vh] overflow-hidden rounded-md border border-zinc-200 shadow-2xl"
      >
        {contentMarkup}
      </motion.div>
    </div>
  );
};
