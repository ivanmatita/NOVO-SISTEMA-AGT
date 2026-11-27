import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { RefreshCw, Printer, Search, CheckSquare, Square, Loader2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';

interface Props {
  purchases: any[];
  suppliers: any[];
  companyData?: any;
  fiscalYear: string;
  onRefresh: () => void;
  onViewPurchase: (doc: any) => void;
}

const fmtNum = (v?: number | string | null): string => {
  const n = typeof v === 'string' ? parseFloat(v) : (v ?? 0);
  if (isNaN(n)) return '0,00';
  return n.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const fmtDate = (d?: string | null): string => {
  if (!d) return '—';
  try {
    const dt = new Date(d);
    if (isNaN(dt.getTime())) {
      const parts = String(d).slice(0, 10).split('-');
      if (parts.length === 3) return `${parts[2]}-${parts[1]}-${parts[0]}`;
      return String(d);
    }
    const dd = String(dt.getDate()).padStart(2, '0');
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const yyyy = dt.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  } catch {
    return String(d);
  }
};

const fmtEmissionTimestamp = (d: Date): string => {
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  let hours = d.getHours();
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const seconds = String(d.getSeconds()).padStart(2, '0');
  const ampm = hours >= 12 ? 'pm' : 'am';
  hours = hours % 12 || 12;
  const hh = String(hours).padStart(2, '0');
  return `${dd}-${mm}-${yyyy} / ${hh}:${minutes}:${seconds} ${ampm}`;
};

export const ListaOrdenadaDocModule: React.FC<Props> = ({
  purchases = [],
  suppliers = [],
  companyData,
  fiscalYear,
  onRefresh,
  onViewPurchase
}) => {
  const todayStr = new Date().toISOString().split('T')[0];
  const defaultFrom = fiscalYear ? `${fiscalYear}-01-01` : `${new Date().getFullYear()}-01-01`;

  const [dateFrom, setDateFrom] = useState(defaultFrom);
  const [dateTo, setDateTo] = useState(todayStr);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedRows, setSelectedRows] = useState<Record<string, boolean>>({});
  const [dbPurchases, setDbPurchases] = useState<any[]>([]);
  const [loadingDb, setLoadingDb] = useState(false);

  const loadFromDb = useCallback(async () => {
    const empresaId = companyData?.id || companyData?.empresa_id;
    if (!empresaId) return;
    setLoadingDb(true);
    try {
      const { data, error } = await supabase
        .from('compras')
        .select('*')
        .eq('empresa_id', empresaId)
        .order('data_compra', { ascending: false });

      if (!error && Array.isArray(data)) {
        setDbPurchases(data);
      }
    } catch (err) {
      console.warn('[ListaOrdenadaDocModule] Erro ao consultar compras no Supabase:', err);
    } finally {
      setLoadingDb(false);
    }
  }, [companyData?.id, companyData?.empresa_id]);

  useEffect(() => {
    loadFromDb();
  }, [loadFromDb]);

  const handleRefreshAll = () => {
    loadFromDb();
    onRefresh();
  };

  const toggleRow = (id: string) => {
    setSelectedRows(prev => ({ ...prev, [id]: !prev[id] }));
  };

  // Prefer live DB rows if loaded, fallback/merge with prop purchases
  const sourceDocs = useMemo(() => {
    return dbPurchases.length > 0 ? dbPurchases : purchases;
  }, [dbPurchases, purchases]);

  // Resolve supplier name helper from real DB suppliers list
  const resolveSupplierName = useCallback((p: any): string => {
    const direct = p.fornecedor_nome || p.supplier_name || p.fornecedor?.nome;
    if (direct && String(direct).trim()) return String(direct).trim();
    const supId = p.fornecedor_id || p.supplier_id;
    if (supId && Array.isArray(suppliers)) {
      const found = suppliers.find((s: any) => String(s.id) === String(supId));
      if (found) return found.nome || found.name || found.razao_social || 'Fornecedor';
    }
    return 'Fornecedor';
  }, [suppliers]);

  // Filter and sort descending by date (newest first)
  const filteredDocs = useMemo(() => {
    const filtered = sourceDocs.filter(p => {
      const statusStr = String(p.status || p.estado || '').toLowerCase();
      if (statusStr === 'anulado' || p.is_anulado === true) return false;

      const rawDate = p.data_compra || p.data || p.date || p.created_at || '';
      const isoDate = String(rawDate).slice(0, 10);
      if (dateFrom && isoDate && isoDate < dateFrom) return false;
      if (dateTo && isoDate && isoDate > dateTo) return false;

      if (searchTerm) {
        const term = searchTerm.toLowerCase();
        const supName = resolveSupplierName(p).toLowerCase();
        const docNo = String(p.numero_compra || p.purchase_number || p.numero_documento || '').toLowerCase();
        const docType = String(p.tipo_documento || p.document_type || '').toLowerCase();
        const docId = String(p.id || '').toLowerCase();
        if (!supName.includes(term) && !docNo.includes(term) && !docType.includes(term) && !docId.includes(term)) {
          return false;
        }
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      const tA = new Date(a.data_compra || a.data || a.date || a.created_at || 0).getTime() || 0;
      const tB = new Date(b.data_compra || b.data || b.date || b.created_at || 0).getTime() || 0;
      if (tB !== tA) return tB - tA;
      return Number(b.id || 0) - Number(a.id || 0);
    });
  }, [sourceDocs, dateFrom, dateTo, searchTerm, resolveSupplierName]);

  // Compute Valor (Net), IVA, and Total for each document
  const extractAmounts = (p: any) => {
    const total = Number(p.valor_total ?? p.total ?? 0) || 0;
    const rawItems = typeof p.itens === 'string'
      ? (() => { try { return JSON.parse(p.itens); } catch { return []; } })()
      : (p.itens || p.items || []);

    const explicitIva = Number(p.valor_iva ?? p.iva ?? p.imposto ?? 0);
    const itemsIva = Array.isArray(rawItems)
      ? rawItems.reduce((s: number, it: any) => {
          const lineTotal = Number(it.total ?? ((Number(it.quantity || it.quantidade || 1)) * (Number(it.unit_price || it.preco || 0)))) || 0;
          const rate = Number(it.tax_rate ?? it.taxa_iva ?? 0) || 0;
          return s + (lineTotal * (rate / 100));
        }, 0)
      : 0;

    const iva = explicitIva > 0 ? explicitIva : itemsIva;
    const net = Math.max(0, total - iva);
    return { net, iva, total };
  };

  const { totalValorNet, totalIva, totalGross } = useMemo(() => {
    return filteredDocs.reduce(
      (acc, p) => {
        const { net, iva, total } = extractAmounts(p);
        acc.totalValorNet += net;
        acc.totalIva += iva;
        acc.totalGross += total;
        return acc;
      },
      { totalValorNet: 0, totalIva: 0, totalGross: 0 }
    );
  }, [filteredDocs]);

  const companyName = companyData?.nome_empresa || companyData?.name || companyData?.razao_social || '';
  const companyLogo = companyData?.logo_url || companyData?.logo || '';
  const companyInitials = (companyName || 'EM')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w: string) => w[0])
    .join('')
    .toUpperCase();

  const now = new Date();
  const emissionNow = fmtEmissionTimestamp(now);
  const compactRef = `DOC-${String(now.getDate()).padStart(2, '0')}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getFullYear()).slice(-2)}`;

  return (
    <div className="bg-white border border-zinc-300 p-6 shadow-sm space-y-4 print:p-0 print:border-0 font-sans">
      {/* Top Centered Filter Bar matching reference image (No print) */}
      <div className="flex flex-col items-center gap-3 no-print">
        <div className="inline-flex flex-wrap items-center gap-4 bg-white border border-zinc-400 rounded-xl px-5 py-2.5 shadow-xs">
          <div className="flex flex-col">
            <label className="text-[11px] font-semibold text-zinc-700 mb-0.5">Data Inicial</label>
            <input
              type="date"
              value={dateFrom}
              onChange={e => setDateFrom(e.target.value)}
              className="bg-white border border-zinc-400 px-2 py-1 text-xs text-zinc-900 font-medium focus:outline-none focus:border-[#003366]"
            />
          </div>
          <div className="flex flex-col">
            <label className="text-[11px] font-semibold text-zinc-700 mb-0.5">Data Final</label>
            <input
              type="date"
              value={dateTo}
              onChange={e => setDateTo(e.target.value)}
              className="bg-white border border-zinc-400 px-2 py-1 text-xs text-zinc-900 font-medium focus:outline-none focus:border-[#003366]"
            />
          </div>
          <button
            onClick={handleRefreshAll}
            disabled={loadingDb}
            className="p-2 text-zinc-800 hover:text-[#003366] transition-colors mt-3"
            title="Actualizar dados"
          >
            {loadingDb ? <Loader2 size={20} className="animate-spin" /> : <RefreshCw size={20} />}
          </button>
          <button
            onClick={() => window.print()}
            className="px-4 py-1.5 bg-zinc-100 hover:bg-zinc-200 border border-zinc-400 text-xs font-semibold text-zinc-800 flex items-center gap-1.5 mt-3 rounded-xs"
          >
            <Printer size={14} />
            Imprimir
          </button>
        </div>

        <div className="relative w-full max-w-md">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" size={14} />
          <input
            type="text"
            placeholder="Pesquisar por fornecedor, número do documento ou ID..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 bg-zinc-50 border border-zinc-300 text-xs text-zinc-800 focus:outline-none focus:border-[#003366]"
          />
        </div>
      </div>

      {/* Document Header matching reference image */}
      <div className="flex flex-col md:flex-row justify-between items-start gap-6 pb-3 border-b border-zinc-300">
        <div className="space-y-3">
          <div className="flex items-center gap-4">
            {companyLogo ? (
              <img
                src={companyLogo}
                alt={companyName || 'Logo'}
                className="h-14 w-auto max-w-[140px] object-contain"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-14 h-14 bg-[#003366] text-white font-black text-xl flex items-center justify-center tracking-tighter">
                {companyInitials}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-x-8 gap-y-2 text-xs">
            <div>
              <div className="text-[10px] text-zinc-500">Data de Emissão</div>
              <div className="font-semibold text-zinc-800">{emissionNow}</div>
              <div className="text-[10px] text-zinc-600 mt-1">{compactRef}</div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-500">Período</div>
              <div className="text-sm font-semibold text-zinc-900">
                De {fmtDate(dateFrom)} a {fmtDate(dateTo)}
              </div>
              <div className="text-[10px] text-zinc-500 mt-1">
                Cod. {companyData?.nif || ''}
              </div>
            </div>
          </div>
        </div>

        <div className="min-w-[340px] max-w-md w-full md:w-auto border border-zinc-300 shadow-xs">
          <div className="bg-gradient-to-b from-zinc-100 to-zinc-200/80 px-4 py-2.5 border-b border-zinc-300">
            <div className="text-xs font-bold text-zinc-900 uppercase tracking-tight">
              {companyName || 'EMPRESA'}
            </div>
          </div>
          <div className="bg-zinc-50 px-4 py-2 text-center">
            <div className="text-xs font-bold text-zinc-800 uppercase tracking-wider">
              EXTRATO MENSAL DOCUMENTOS
            </div>
          </div>
        </div>
      </div>

      {/* Table Section Header */}
      <div className="flex justify-between items-center pt-1">
        <div className="text-sm font-bold text-zinc-900">Extrato Mensal de Documentos</div>
        <div className="text-[11px] text-zinc-700 font-medium">(**) Documento Não Aceite Fiscalmente</div>
      </div>

      {/* Ordered Document Table */}
      <div className="overflow-x-auto border border-zinc-300">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-white text-zinc-800 border-b-2 border-zinc-400 font-semibold text-xs">
              <th className="py-2 px-3 text-center w-10">No</th>
              <th className="py-2 px-3">Data Valor</th>
              <th className="py-2 px-3">Data</th>
              <th className="py-2 px-3 text-center">Doc ID</th>
              <th className="py-2 px-3">Doc No</th>
              <th className="py-2 px-3">Fornecedor</th>
              <th className="py-2 px-2 text-center w-12"></th>
              <th className="py-2 px-3 text-right">Valor</th>
              <th className="py-2 px-3 text-right">IVA</th>
              <th className="py-2 px-3 text-right">Total</th>
              <th className="py-2 px-2 text-center w-8"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200">
            {filteredDocs.length === 0 ? (
              <tr>
                <td colSpan={11} className="py-12 text-center text-zinc-400 italic uppercase font-bold tracking-widest bg-zinc-50/50">
                  {loadingDb ? 'A carregar documentos do banco de dados...' : 'Nenhum documento encontrado no período selecionado.'}
                </td>
              </tr>
            ) : (
              filteredDocs.map((p, index) => {
                const { net, iva, total } = extractAmounts(p);
                const docNoStr = p.numero_compra || p.purchase_number || p.numero_documento || `DOC-${p.id}`;
                const docTypeRaw = String(p.tipo_documento || p.document_type || 'FR').trim();
                const docTypeAbbr = docTypeRaw.substring(0, 2).toUpperCase();
                const supplierName = resolveSupplierName(p);
                const isSelected = !!selectedRows[String(p.id)];
                const isNonFiscal =
                  String(p.status || '').toLowerCase() === 'nao_aceite' ||
                  String(p.observacoes || '').toLowerCase().includes('não aceite') ||
                  String(p.observacoes || '').toLowerCase().includes('nao aceite') ||
                  p.aceite_fiscalmente === false;
                const docDate = p.data_compra || p.data || p.date || p.created_at;
                const valDate = p.data_valor || docDate;
                const currency = p.moeda === 'Kwanza' || !p.moeda ? 'AOA' : p.moeda;

                return (
                  <tr
                    key={p.id || index}
                    onClick={() => onViewPurchase(p)}
                    className={`cursor-pointer transition-colors text-[12px] ${
                      index % 2 === 0 ? 'bg-zinc-100/80 hover:bg-blue-50/70' : 'bg-white hover:bg-blue-50/70'
                    }`}
                  >
                    <td className="py-2 px-3 text-center font-medium text-zinc-800">
                      {index + 1}
                    </td>
                    <td className="py-2 px-3 text-teal-700 font-medium whitespace-nowrap">
                      {fmtDate(valDate)}
                    </td>
                    <td className="py-2 px-3 text-zinc-800 whitespace-nowrap">
                      {fmtDate(docDate)}
                    </td>
                    <td className="py-2 px-3 text-center text-teal-700 font-medium">
                      {p.id ? String(p.id).substring(0, 6) : index + 1}
                    </td>
                    <td className="py-2 px-3 text-zinc-900 font-medium whitespace-nowrap">
                      {docTypeAbbr} {docNoStr}
                    </td>
                    <td className="py-2 px-3 text-zinc-900 uppercase max-w-[260px] leading-snug">
                      {supplierName}
                    </td>
                    <td className="py-2 px-2 text-center text-zinc-800 font-medium">
                      {currency}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-zinc-900 whitespace-nowrap">
                      {fmtNum(net)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-zinc-900 whitespace-nowrap">
                      {fmtNum(iva)}
                    </td>
                    <td className="py-2 px-3 text-right font-mono font-semibold text-zinc-900 whitespace-nowrap">
                      {fmtNum(total)}
                      {isNonFiscal && <span className="ml-1.5 text-[11px] font-normal text-zinc-700">(**)</span>}
                    </td>
                    <td className="py-2 px-2 text-center" onClick={e => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => toggleRow(String(p.id))}
                        className="text-zinc-400 hover:text-[#003366]"
                        aria-label="Selecionar documento"
                      >
                        {isSelected ? <CheckSquare size={15} className="text-[#003366]" /> : <Square size={15} />}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
          {filteredDocs.length > 0 && (
            <tfoot>
              <tr className="bg-zinc-200/80 font-bold border-t-2 border-zinc-400 text-xs">
                <td colSpan={7} className="py-2.5 px-3 uppercase text-zinc-800">
                  Total Geral ({filteredDocs.length} documentos)
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-zinc-900 whitespace-nowrap">
                  {fmtNum(totalValorNet)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-zinc-900 whitespace-nowrap">
                  {fmtNum(totalIva)}
                </td>
                <td className="py-2.5 px-3 text-right font-mono text-[#003366] whitespace-nowrap">
                  {fmtNum(totalGross)}
                </td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};

export default ListaOrdenadaDocModule;
