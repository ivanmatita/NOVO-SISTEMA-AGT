/**
 * SalesReport.tsx
 * Relatorio de Vendas - layout classico conforme referencia visual relatorio de venda.PNG
 * Toolbar com botoes redondos, painel filtros esquerdo, secoes: Mais Vendidos, Vendidos, Devolvidos, Movimentos
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  FileText, Printer, Download, RefreshCw, Bell, AlignLeft,
  Package, RotateCcw, FileSpreadsheet, Calendar, AlertCircle
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { IssuedDocument } from '../../types';

interface SalesReportProps {
  issuedDocuments?: IssuedDocument[];
  onBack?: () => void;
  warehouses?: any[];
  user?: any;
  companyData?: any;
  fiscalYear?: string | number;
  series?: any[];
  activeTaxes?: any[];
}

export const SalesReport: React.FC<SalesReportProps> = ({
  issuedDocuments: passedDocs = [],
  onBack,
  warehouses = [],
  user,
  companyData,
  fiscalYear,
  series = [],
  activeTaxes = [],
}) => {
  const empresaId = companyData?.id || user?.empresa_id || user?.company_id;
  const companyName = companyData?.name || companyData?.nome || user?.company_name || 'Empresa';
  const userName = user?.name || user?.email || '';

  const today = new Date();
  const thisYear = fiscalYear ? String(fiscalYear) : String(today.getFullYear());

  const [startDate, setStartDate] = useState(`${thisYear}-01-01`);
  const [endDate, setEndDate] = useState(today.toISOString().slice(0, 10));
  const [selectedDocType, setSelectedDocType] = useState('all');
  const [selectedSerie, setSelectedSerie] = useState('all');
  const [selectedWarehouse, setSelectedWarehouse] = useState('all');
  const [selectedArtigo, setSelectedArtigo] = useState('');
  const [selectedOperador, setSelectedOperador] = useState('all');
  const [docs, setDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchDocs = async () => {
    setLoading(true);
    try {
      if (empresaId) {
        const { data, error } = await supabase
          .from('documentos_emitidos')
          .select('id, invoice_number, numero_documento, data_emissao, created_at, total, valor_total, imposto, iva_total, status, tipo_documento, document_type, client_name, items, serie, warehouse_id, user_id, operador')
          .eq('empresa_id', empresaId)
          .gte('data_emissao', startDate + 'T00:00:00')
          .lte('data_emissao', endDate + 'T23:59:59')
          .order('data_emissao', { ascending: false });
        if (!error && Array.isArray(data)) {
          setDocs(data);
        } else {
          setDocs(passedDocs as any[]);
        }
      } else {
        setDocs(passedDocs as any[]);
      }
    } catch (e) {
      setDocs(passedDocs as any[]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchDocs(); }, [startDate, endDate, empresaId]);

  const filteredDocs = useMemo(() => {
    return docs.filter(d => {
      if (selectedDocType !== 'all') {
        const dt = (d.tipo_documento || d.document_type || '').toUpperCase();
        if (dt !== selectedDocType.toUpperCase()) return false;
      }
      if (selectedSerie !== 'all' && d.serie !== selectedSerie) return false;
      if (selectedWarehouse !== 'all' && String(d.warehouse_id) !== String(selectedWarehouse)) return false;
      if (selectedArtigo) {
        const items = Array.isArray(d.items) ? d.items : [];
        const match = items.some((i: any) =>
          (i.description||i.name||'').toLowerCase().includes(selectedArtigo.toLowerCase())
        );
        if (!match) return false;
      }
      if (selectedOperador !== 'all' && String(d.user_id || d.operador) !== String(selectedOperador)) return false;
      return true;
    });
  }, [docs, selectedDocType, selectedSerie, selectedWarehouse, selectedArtigo, selectedOperador]);

  // Only real sales docs (exclude NC / anulado)
  const salesDocs = useMemo(() => filteredDocs.filter(d => {
    const dt = (d.tipo_documento || d.document_type || '').toUpperCase();
    return !dt.includes('CRÉDITO') && !dt.includes('CREDITO') && dt !== 'NC' && d.status !== 'anulado' && d.status !== 'ANULADO';
  }), [filteredDocs]);

  // NC docs = devolvidos
  const ncDocs = useMemo(() => filteredDocs.filter(d => {
    const dt = (d.tipo_documento || d.document_type || '').toUpperCase();
    return dt.includes('CRÉDITO') || dt.includes('CREDITO') || dt === 'NC';
  }), [filteredDocs]);

  // Product aggregation
  const productSales = useMemo(() => {
    const map: Record<string, { name: string; qty: number; total: number }> = {};
    salesDocs.forEach(d => {
      const items = Array.isArray(d.items) ? d.items : [];
      items.forEach((item: any) => {
        const name = item.description || item.name || item.produto || 'Artigo';
        if (!map[name]) map[name] = { name, qty: 0, total: 0 };
        map[name].qty += Number(item.quantity || item.quantidade || 0);
        map[name].total += Number(item.total || item.subtotal || (item.unit_price || 0) * (item.quantity || 0));
      });
    });
    return Object.values(map).sort((a, b) => b.qty - a.qty);
  }, [salesDocs]);

  const topProducts = productSales.slice(0, 5);
  const totalVendas = salesDocs.reduce((s, d) => s + Number(d.total || d.valor_total || 0), 0);
  const totalDevolucoes = ncDocs.reduce((s, d) => s + Number(d.total || d.valor_total || 0), 0);

  const fmt = (v: number) => v.toLocaleString('pt-AO', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const formatDate = (d: any) => {
    const dt = new Date(d.data_emissao || d.created_at || '');
    return isNaN(dt.getTime()) ? '—' : dt.toLocaleDateString('pt-AO');
  };

  const exportCSV = () => {
    const header = ['Data','Ref Interna','Empresa','Documento','Descricao','Entrada','Saida','Unit','V.Unit','Sub.Total','Imposto'];
    const rows = filteredDocs.map(d => {
      const dt = (d.tipo_documento || d.document_type || '').toUpperCase();
      const isNC = dt.includes('CREDITO') || dt === 'NC';
      const total = Number(d.total || d.valor_total || 0);
      const imp = Number(d.imposto || d.iva_total || 0);
      return [
        formatDate(d),
        d.invoice_number || d.numero_documento || '',
        companyName,
        dt,
        d.client_name || '',
        isNC ? '' : total.toFixed(2),
        isNC ? total.toFixed(2) : '',
        '',
        '',
        (total - imp).toFixed(2),
        imp.toFixed(2),
      ];
    });
    const csv = [header, ...rows].map(r => r.join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `relatorio_vendas_${startDate}_${endDate}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const toolbarBtn = (icon: React.ReactNode, label: string, onClick?: () => void, active = false) => (
    <button
      onClick={onClick}
      title={label}
      className="flex flex-col items-center gap-0.5 p-0 group"
    >
      <div className={`w-9 h-9 rounded-full flex items-center justify-center shadow-sm border transition-all ${
        active
          ? 'bg-[#003366] border-[#003366] text-white'
          : 'bg-gradient-to-b from-white to-zinc-100 border-zinc-300 text-[#003366] hover:from-zinc-100 hover:to-zinc-200'
      }`}>
        {icon}
      </div>
      <span className="text-[8px] font-bold uppercase tracking-widest text-zinc-500 group-hover:text-[#003366] transition-colors">{label}</span>
    </button>
  );

  const uniqueSeries = Array.from(new Set(docs.map(d => d.serie).filter(Boolean)));
  const uniqueOperadores = Array.from(new Set(docs.map(d => d.user_id || d.operador).filter(Boolean)));
  const docTypes = Array.from(new Set(docs.map(d => (d.tipo_documento || d.document_type || '').toUpperCase()).filter(Boolean)));

  return (
    <div className="min-h-screen bg-[#f4f7fb] p-4 sm:p-6 space-y-4 print:bg-white print:p-0">
      {/* Blue Corporate Hero Banner matching Reference */}
      <div className="relative overflow-hidden bg-gradient-to-r from-[#073a82] via-[#0c53ad] to-[#1a72d4] text-white shadow-sm print:hidden">
        <img
          src="/finance-hero-banner.jpg"
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-right opacity-30 mix-blend-luminosity pointer-events-none"
        />
        <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 px-5 py-4 bg-gradient-to-r from-[#073a82]/95 via-[#0c53ad]/80 to-transparent">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 bg-[#0b63d6] border border-white/25 flex items-center justify-center shadow-xs shrink-0">
              <FileText size={22} className="text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg sm:text-xl font-black tracking-tight text-white">Relatório de Vendas</h1>
                <span className="text-[10px] font-bold bg-white/15 border border-white/25 px-2 py-0.5 text-sky-100">{companyName}</span>
              </div>
              <p className="text-xs text-sky-100/90 mt-0.5">
                Análise detalhada das vendas, devoluções e movimentos financeiros {userName ? `• ${userName}` : ''}
              </p>
            </div>
          </div>
          <span className="text-[11px] font-bold bg-white/15 border border-white/25 px-3 py-1 text-white">
            Exercício {thisYear}
          </span>
        </div>
      </div>

      {/* Horizontal Filter Bar */}
      <div className="bg-white border border-slate-200 p-3 shadow-2xs print:hidden">
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-9 gap-2 items-end">
          <div className="col-span-2">
            <label className="text-[10px] font-bold text-slate-600 mb-1 block">Período:</label>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={startDate}
                onChange={e => setStartDate(e.target.value)}
                className="w-full border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#0e58c5]"
              />
              <span className="text-slate-400 text-xs font-medium">a</span>
              <input
                type="date"
                value={endDate}
                onChange={e => setEndDate(e.target.value)}
                className="w-full border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#0e58c5]"
              />
            </div>
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-600 mb-1 block">Documentos:</label>
            <select value={selectedDocType} onChange={e => setSelectedDocType(e.target.value)} className="w-full border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#0e58c5]">
              <option value="all">Todos</option>
              {docTypes.map(dt => <option key={dt} value={dt}>{dt}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-600 mb-1 block">Série:</label>
            <select value={selectedSerie} onChange={e => setSelectedSerie(e.target.value)} className="w-full border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#0e58c5]">
              <option value="all">Todas</option>
              {uniqueSeries.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-600 mb-1 block">Armazém:</label>
            <select value={selectedWarehouse} onChange={e => setSelectedWarehouse(e.target.value)} className="w-full border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#0e58c5]">
              <option value="all">Todos</option>
              {warehouses.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-600 mb-1 block">Artigos:</label>
            <input value={selectedArtigo} onChange={e => setSelectedArtigo(e.target.value)} placeholder="Filtrar artigo..." className="w-full border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#0e58c5]"/>
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-600 mb-1 block">C.Custos:</label>
            <input disabled placeholder="—" className="w-full border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-400"/>
          </div>
          <div>
            <label className="text-[10px] font-bold text-slate-600 mb-1 block">Operador:</label>
            <select value={selectedOperador} onChange={e => setSelectedOperador(e.target.value)} className="w-full border border-slate-200 bg-slate-50 px-2 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-[#0e58c5]">
              <option value="all">Todos</option>
              {uniqueOperadores.map(o => <option key={o} value={o}>{String(o).slice(0,16)}</option>)}
            </select>
          </div>
          <div>
            <button onClick={fetchDocs} className="w-full bg-[#0e58c5] hover:bg-[#0a46a0] text-white py-1.5 px-3 text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs">
              <RefreshCw size={12} className={loading ? 'animate-spin' : ''}/> Pesquisar
            </button>
          </div>
        </div>
      </div>

      {/* Action Buttons Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div>
          {onBack && (
            <button onClick={onBack} className="px-3.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs">
              <RotateCcw size={13}/> Voltar
            </button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => window.print()} className="px-3.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs">
            <Printer size={13} className="text-[#0e58c5]"/> Imprimir
          </button>
          <button onClick={exportCSV} className="px-3.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs">
            <FileSpreadsheet size={13} className="text-emerald-600"/> Exportar XLSX
          </button>
          <button onClick={fetchDocs} className="px-3.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-2xs">
            <RefreshCw size={13} className={`text-[#0e58c5] ${loading ? 'animate-spin' : ''}`}/> Actualizar
          </button>
        </div>
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-xs text-slate-500 bg-white border border-slate-200 p-3">
          <RefreshCw size={13} className="animate-spin text-[#0e58c5]"/> A carregar dados reais das vendas...
        </div>
      )}

      {/* Main Content: 2-Column Top Cards + Returned + Movements */}
      <div className="space-y-4">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Produtos Mais Vendidos */}
          <section className="lg:col-span-5 bg-white border border-slate-200 shadow-2xs overflow-hidden">
            <div className="bg-gradient-to-r from-[#0a4ca8] to-[#1974e0] text-white px-4 py-2.5 flex items-center justify-between">
              <span className="text-xs font-bold tracking-tight flex items-center gap-2">
                <Package size={14}/> Produtos Mais Vendidos
              </span>
              <span className="text-[10px] font-bold bg-white/15 px-2 py-0.5">{topProducts.length} top</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-[#f1f5fb] text-[10px] font-bold text-[#003366] border-b border-slate-200">
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Produto</th>
                    <th className="px-3 py-2 text-right">Qtd Vendida</th>
                    <th className="px-3 py-2 text-right">Total (AOA)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {topProducts.length === 0 ? (
                    <tr><td colSpan={4} className="px-3 py-6 text-center text-xs text-slate-400">Sem produtos vendidos no período.</td></tr>
                  ) : topProducts.map((p, i) => (
                    <tr key={i} className="text-xs hover:bg-blue-50/40">
                      <td className="px-3 py-2 text-slate-500 font-mono">{i+1}</td>
                      <td className="px-3 py-2 font-semibold text-slate-800">{p.name}</td>
                      <td className="px-3 py-2 text-right font-mono">{p.qty.toLocaleString('pt-AO')}</td>
                      <td className="px-3 py-2 text-right font-bold text-[#003366]">{fmt(p.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Produtos Vendidos */}
          <section className="lg:col-span-7 bg-white border border-slate-200 shadow-2xs overflow-hidden">
            <div className="bg-gradient-to-r from-[#0a4ca8] to-[#1974e0] text-white px-4 py-2.5 flex items-center justify-between">
              <span className="text-xs font-bold tracking-tight flex items-center gap-2">
                <AlignLeft size={14}/> Produtos Vendidos
              </span>
              <span className="text-[11px] font-bold bg-[#dff2fe] text-[#073a82] px-2.5 py-0.5">{salesDocs.length} doc(s)</span>
            </div>
            <div className="overflow-x-auto max-h-[340px]">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0">
                  <tr className="bg-[#f1f5fb] text-[10px] font-bold text-[#003366] border-b border-slate-200">
                    <th className="px-3 py-2">Data</th>
                    <th className="px-3 py-2">Referência</th>
                    <th className="px-3 py-2">Cliente</th>
                    <th className="px-3 py-2">Tipo Doc</th>
                    <th className="px-3 py-2 text-right">Imposto</th>
                    <th className="px-3 py-2 text-right">Total (AOA)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {salesDocs.length === 0 ? (
                    <tr><td colSpan={6} className="px-4 py-6 text-center text-xs text-slate-400 italic">Sem documentos no período seleccionado.</td></tr>
                  ) : salesDocs.map(d => (
                    <tr key={d.id} className="text-xs hover:bg-blue-50/40">
                      <td className="px-3 py-2 text-slate-600 whitespace-nowrap">{formatDate(d)}</td>
                      <td className="px-3 py-2 font-mono text-slate-800 whitespace-nowrap">{d.invoice_number||d.numero_documento||'—'}</td>
                      <td className="px-3 py-2 text-slate-800 max-w-[180px] truncate" title={d.client_name||''}>{d.client_name||'—'}</td>
                      <td className="px-3 py-2 text-slate-600">{(d.tipo_documento||d.document_type||'').toUpperCase()}</td>
                      <td className="px-3 py-2 text-right font-mono text-slate-500">{fmt(Number(d.imposto||d.iva_total||0))}</td>
                      <td className="px-3 py-2 text-right font-bold text-[#003366] whitespace-nowrap">{fmt(Number(d.total||d.valor_total||0))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="bg-slate-50 border-t border-slate-200 px-4 py-2 flex items-center justify-end gap-3 text-xs">
              <span className="font-bold text-slate-700">Total Vendas:</span>
              <span className="bg-[#0e58c5] text-white font-black px-3 py-1 font-mono">{fmt(totalVendas)}</span>
            </div>
          </section>
        </div>

        {/* Produtos Devolvidos (NC) */}
        <section className="bg-white border border-slate-200 shadow-2xs overflow-hidden">
          <div className="bg-gradient-to-r from-[#0a4ca8] to-[#1974e0] text-white px-4 py-2.5 flex items-center justify-between">
            <span className="text-xs font-bold tracking-tight flex items-center gap-2">
              <RotateCcw size={14}/> Produtos Devolvidos (NC)
            </span>
            <span className="text-[11px] font-bold bg-[#dff2fe] text-[#073a82] px-2.5 py-0.5">{ncDocs.length} doc(s)</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#f1f5fb] text-[10px] font-bold text-[#003366] border-b border-slate-200">
                  <th className="px-3 py-2">Data</th>
                  <th className="px-3 py-2">Referência</th>
                  <th className="px-3 py-2">Cliente</th>
                  <th className="px-3 py-2 text-right">Total (AOA)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ncDocs.length === 0 ? (
                  <tr><td colSpan={4} className="px-3 py-4 text-center text-xs text-slate-400 italic">Sem devoluções registadas no período seleccionado.</td></tr>
                ) : ncDocs.map(d => (
                  <tr key={d.id} className="text-xs hover:bg-red-50/40">
                    <td className="px-3 py-2 text-slate-600">{formatDate(d)}</td>
                    <td className="px-3 py-2 font-mono text-slate-800">{d.invoice_number||d.numero_documento||'—'}</td>
                    <td className="px-3 py-2 text-slate-800">{d.client_name||'—'}</td>
                    <td className="px-3 py-2 text-right font-bold text-red-600">{fmt(Number(d.total||d.valor_total||0))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="bg-slate-50 border-t border-slate-200 px-4 py-2 flex items-center justify-end gap-3 text-xs">
            <span className="font-bold text-slate-700">Total Devoluções:</span>
            <span className="bg-[#0e58c5] text-white font-black px-3 py-1 font-mono">{fmt(totalDevolucoes)}</span>
          </div>
        </section>

        {/* Movimentos */}
        <section className="bg-white border border-slate-200 shadow-2xs overflow-hidden">
          <div className="bg-[#f1f5fb] border-b border-slate-200 px-4 py-2.5 flex items-center justify-between">
            <span className="text-xs font-bold text-[#003366]">Movimentos ({filteredDocs.length})</span>
            <button onClick={exportCSV} className="flex items-center gap-1 text-[10px] font-bold text-emerald-700 hover:text-emerald-800 uppercase tracking-wider cursor-pointer">
              <Download size={12}/> Exportar CSV
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#0a4ca8] text-white text-[10px] font-bold uppercase tracking-wider">
                  <th className="px-3 py-2">Data</th>
                  <th className="px-3 py-2">Ref Interna</th>
                  <th className="px-3 py-2">Empresa</th>
                  <th className="px-3 py-2">Documento</th>
                  <th className="px-3 py-2">Descrição</th>
                  <th className="px-3 py-2 text-right">Entrada</th>
                  <th className="px-3 py-2 text-right">Saída</th>
                  <th className="px-3 py-2">Unit</th>
                  <th className="px-3 py-2 text-right">V.Unit</th>
                  <th className="px-3 py-2 text-right">Sub.Total</th>
                  <th className="px-3 py-2 text-right">Imposto</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredDocs.length === 0 ? (
                  <tr><td colSpan={11} className="px-4 py-6 text-center text-xs text-slate-400 italic">Sem movimentos no período seleccionado.</td></tr>
                ) : filteredDocs.map(d => {
                  const dt = (d.tipo_documento || d.document_type || '').toUpperCase();
                  const isNC = dt.includes('CREDITO') || dt === 'NC';
                  const total = Number(d.total || d.valor_total || 0);
                  const imp = Number(d.imposto || d.iva_total || 0);
                  const sub = total - imp;
                  return (
                    <tr key={d.id} className={`text-xs hover:bg-slate-50 ${isNC?'text-red-700 bg-red-50/30':''}`}>
                      <td className="px-3 py-2">{formatDate(d)}</td>
                      <td className="px-3 py-2 font-mono">{d.invoice_number||d.numero_documento||'—'}</td>
                      <td className="px-3 py-2 max-w-[100px] truncate" title={companyName}>{companyName}</td>
                      <td className="px-3 py-2">{dt}</td>
                      <td className="px-3 py-2 max-w-[120px] truncate" title={d.client_name||''}>{d.client_name||'—'}</td>
                      <td className="px-3 py-2 text-right font-mono text-emerald-700">{!isNC?fmt(total):''}</td>
                      <td className="px-3 py-2 text-right font-mono text-red-600">{isNC?fmt(total):''}</td>
                      <td className="px-3 py-2 text-slate-400">AOA</td>
                      <td className="px-3 py-2 text-right font-mono">{fmt(sub > 0 ? sub : total)}</td>
                      <td className="px-3 py-2 text-right font-mono">{fmt(sub)}</td>
                      <td className="px-3 py-2 text-right font-mono text-slate-500">{fmt(imp)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end px-4 py-2.5 border-t border-slate-200 bg-slate-50 print:hidden">
            <button onClick={() => window.print()} className="flex items-center gap-2 text-[10px] font-black uppercase tracking-widest text-white bg-[#0e58c5] hover:bg-[#0a46a0] px-4 py-2 transition-all cursor-pointer">
              <Printer size={13}/> Imprimir Lista
            </button>
          </div>
        </section>
      </div>

      {/* Print styles */}
      <style>{`
        @media print {
          .print\\:hidden { display: none !important; }
          .print\\:bg-white { background: white !important; }
          body { font-size: 10px; }
        }
      `}</style>
    </div>
  );
};

export default SalesReport;
