import React, { useState, useEffect, useMemo } from 'react';
import { 
  Printer, 
  FileSpreadsheet, 
  X, 
  Calendar, 
  Building2, 
  FileText, 
  ArrowLeft,
  Filter,
  RefreshCw,
  Search,
  Download
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { supabase } from '../../lib/supabase';

interface TaxCalculationsDetailedReportProps {
  companyData: any;
  user?: any;
  fiscalYear?: string | number;
  invoices?: any[];
  issuedDocuments?: any[];
  onBack?: () => void;
}

interface TaxDocumentRow {
  id: number;
  data: string;
  docNo: string;
  state: 'N' | 'A' | 'S'; // Normal, Anulado, Substituído
  cliente: string;
  clienteNif?: string;
  credito: number;
  debito: number;
  iva: number;
  total: number;
}

export const TaxCalculationsDetailedReport: React.FC<TaxCalculationsDetailedReportProps> = ({
  companyData,
  user,
  fiscalYear,
  invoices = [],
  issuedDocuments = [],
  onBack
}) => {
  const currentYear = Number(fiscalYear) || new Date().getFullYear();
  const currentMonth = String(new Date().getMonth() + 1).padStart(2, '0');
  const lastDayOfMonth = String(new Date(currentYear, Number(currentMonth), 0).getDate()).padStart(2, '0');

  const [startDate, setStartDate] = useState(`${currentYear}-${currentMonth}-01`);
  const [endDate, setEndDate] = useState(`${currentYear}-${currentMonth}-${lastDayOfMonth}`);
  const [filterType, setFilterType] = useState<'iva_liquidado' | 'todos'>('iva_liquidado');
  const [documents, setDocuments] = useState<TaxDocumentRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Format currency Angola
  const formatKz = (val: number) => {
    return (val || 0).toLocaleString('pt-AO', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  };

  // Format date DD-MM-YYYY
  const formatDateDMY = (dateStr: string) => {
    if (!dateStr) return '';
    try {
      const parts = dateStr.split('-');
      if (parts.length === 3) {
        return `${parts[2]}-${parts[1]}-${parts[0]}`;
      }
      return dateStr;
    } catch {
      return dateStr;
    }
  };

  useEffect(() => {
    loadReportData();
  }, [startDate, endDate, filterType, user?.empresa_id, companyData?.id, companyData?.empresa_id, issuedDocuments, invoices]);

  const loadReportData = async () => {
    setLoading(true);
    try {
      const empresaId = user?.empresa_id || companyData?.empresa_id || companyData?.id;
      const toIso = (raw: any) => {
        if (!raw) return '';
        const s = String(raw).trim();
        if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
        const d = new Date(s);
        return isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
      };

      let dbRowsRaw: any[] = [];
      if (empresaId) {
        const { data: dbDocs, error } = await supabase
          .from('documentos_emitidos')
          .select('*')
          .eq('empresa_id', empresaId)
          .order('data_emissao', { ascending: true });
        if (!error && Array.isArray(dbDocs)) {
          dbRowsRaw = dbDocs;
        }
      }

      const sourceDocs = dbRowsRaw.length > 0
        ? dbRowsRaw
        : ((issuedDocuments && issuedDocuments.length > 0) ? issuedDocuments : (invoices || []));

      const mapped: TaxDocumentRow[] = [];
      sourceDocs.forEach((doc: any) => {
        const docType = String(doc.tipo_documento || doc.document_type || '').toUpperCase();
        const estadoDoc = String(doc.estado_documento || doc.estado || doc.status || '').toUpperCase();
        // Excluir rascunhos, proformas, orcamentos e recibos isolados
        if (['RASCUNHO', 'DRAFT'].includes(estadoDoc) || docType === 'DRAFT' || docType.includes('PROFORMA') || docType === 'PP' || docType.includes('ORÇAMENTO') || docType.includes('ORCAMENTO') || docType === 'OR') return;
        if (docType === 'RC' || (docType.includes('RECIBO') && !docType.includes('FATURA'))) return;

        const isoDate = toIso(doc.data_emissao || doc.date || doc.created_at);
        if (!isoDate || isoDate < startDate || isoDate > endDate) return;

        const totalVal = Number(doc.contravalor ?? doc.total ?? doc.valor_total ?? 0);
        const ivaVal = Number(doc.imposto ?? doc.iva ?? doc.tax_amount ?? doc.tax ?? doc.detalhes?.tax ?? 0);
        if (filterType === 'iva_liquidado' && ivaVal <= 0 && estadoDoc !== 'ANULADO') return;

        const netVal = Math.max(0, totalVal - ivaVal);
        const isCreditNote = docType === 'NC' || docType.includes('CRÉDITO') || docType.includes('CREDITO');
        const isVoided = estadoDoc === 'ANULADO' || String(doc.status || '').toLowerCase() === 'anulado';

        mapped.push({
          id: mapped.length + 1,
          data: isoDate,
          docNo: doc.numero_documento || doc.invoice_number || doc.document_number || String(doc.id),
          state: isVoided ? 'A' : 'N',
          cliente: doc.cliente_nome || doc.client_name || doc.customer_name || 'Consumidor Final',
          clienteNif: doc.cliente_nif || doc.customer_tax_id || '',
          credito: isCreditNote ? 0 : netVal,
          debito: isCreditNote ? netVal : 0,
          iva: isCreditNote ? -ivaVal : ivaVal,
          total: isCreditNote ? -totalVal : totalVal
        });
      });

      setDocuments(mapped);
    } catch (e) {
      console.error('Erro ao carregar dados reais de IVA do banco de dados:', e);
      setDocuments([]);
    } finally {
      setLoading(false);
    }
  };

  // Calculations
  const filteredDocs = useMemo(() => {
    if (!searchTerm) return documents;
    return documents.filter(d => 
      d.docNo.toLowerCase().includes(searchTerm.toLowerCase()) ||
      d.cliente.toLowerCase().includes(searchTerm.toLowerCase()) ||
      d.data.includes(searchTerm)
    );
  }, [documents, searchTerm]);

  const totalCreditos = useMemo(() => {
    return filteredDocs.reduce((acc, curr) => acc + (curr.state !== 'A' ? curr.credito : 0), 0);
  }, [filteredDocs]);

  const totalDebitos = useMemo(() => {
    return filteredDocs.reduce((acc, curr) => acc + (curr.state !== 'A' ? curr.debito : 0), 0);
  }, [filteredDocs]);

  const totalIva = useMemo(() => {
    return filteredDocs.reduce((acc, curr) => acc + (curr.state !== 'A' ? curr.iva : 0), 0);
  }, [filteredDocs]);

  const totalGeral = useMemo(() => {
    return filteredDocs.reduce((acc, curr) => acc + (curr.state !== 'A' ? curr.total : 0), 0);
  }, [filteredDocs]);

  // Export to Excel
  const handleExportXLS = () => {
    const dataToExport = filteredDocs.map(d => ({
      'ID': d.id,
      'Data': formatDateDMY(d.data),
      'Doc Nº': d.docNo,
      'Estado': d.state,
      'Cliente': d.cliente,
      'Crédito (AKZ)': d.credito,
      'Débito (AKZ)': d.debito,
      'IVA (AKZ)': d.iva,
      'Total (AKZ)': d.total
    }));

    // Add totals row
    dataToExport.push({
      'ID': '' as any,
      'Data': '',
      'Doc Nº': '',
      'Estado': '' as any,
      'Cliente': 'TOTAIS GLOBAIS',
      'Crédito (AKZ)': totalCreditos,
      'Débito (AKZ)': totalDebitos,
      'IVA (AKZ)': totalIva,
      'Total (AKZ)': totalGeral
    });

    const worksheet = XLSX.utils.json_to_sheet(dataToExport);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'IVA Liquidado');
    XLSX.writeFile(workbook, `Calculos_Imposto_IVA_${startDate}_${endDate}.xlsx`);
  };

  // Print function
  const handlePrint = () => {
    window.print();
  };

  const companyName = companyData?.name || companyData?.nome_empresa || '—';

  return (
    <div className="bg-white min-h-screen text-slate-900 print:p-0 print:m-0 font-sans">
      {/* BARRA SUPERIOR DE FILTRO - IDÊNTICA À IMAGEM calculos de imposto.PNG */}
      <div className="bg-slate-100 border-b border-slate-300 px-4 py-2.5 flex flex-wrap items-center justify-end gap-3 text-xs print:hidden">
        <span className="font-bold text-slate-800 italic">Periodo Contabilistico</span>

        <div className="flex items-center gap-1.5 bg-white px-2 py-1 border border-slate-300 rounded shadow-inner">
          <input
            type="date"
            value={startDate}
            onChange={e => setStartDate(e.target.value)}
            className="outline-none text-xs font-mono font-medium text-slate-800 cursor-pointer"
          />
        </div>

        <div className="flex items-center gap-1.5 bg-white px-2 py-1 border border-slate-300 rounded shadow-inner">
          <input
            type="date"
            value={endDate}
            onChange={e => setEndDate(e.target.value)}
            className="outline-none text-xs font-mono font-medium text-slate-800 cursor-pointer"
          />
        </div>

        {/* Botão Imprimir */}
        <button
          onClick={handlePrint}
          title="Imprimir Relatório"
          className="p-1.5 bg-slate-200 hover:bg-slate-300 border border-slate-400 rounded text-slate-700 active:scale-95 transition-all"
        >
          <Printer className="w-4 h-4" />
        </button>

        {/* Botão XLS */}
        <button
          onClick={handleExportXLS}
          title="Exportar para Excel (XLS)"
          className="px-2 py-1 bg-slate-200 hover:bg-slate-300 border border-slate-400 rounded text-slate-700 font-bold text-[11px] flex items-center gap-1 active:scale-95 transition-all"
        >
          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
          <span>XLS</span>
        </button>

        {/* Botão Fechar X Vermelho */}
        {onBack && (
          <button
            onClick={onBack}
            title="Fechar Relatório"
            className="p-1 hover:bg-red-100 text-red-600 rounded active:scale-95 transition-all font-black text-sm flex items-center justify-center"
          >
            <X className="w-5 h-5 stroke-[2.5]" />
          </button>
        )}
      </div>

      <div className="p-4 md:p-8 max-w-7xl mx-auto">
        {/* CABEÇALHO DA EMPRESA - ESTILO RETRO/OFICIAL DA IMAGEM */}
        <div className="w-full bg-gradient-to-r from-slate-200 via-slate-300 to-slate-200 border-y-2 border-slate-400 py-2.5 px-4 mb-6 shadow-sm flex items-center justify-center gap-3">
          {companyData?.logo && (
            <img 
              src={companyData.logo} 
              alt="Logo" 
              className="h-9 max-w-[80px] object-contain" 
            />
          )}
          <h2 className="text-center font-bold text-slate-900 tracking-wider text-sm md:text-base uppercase">
            {companyName}
          </h2>
        </div>

        {/* RESUMO DOS MOVIMENTOS / IVA LIQUIDADO - EXACTO COMO NA IMAGEM */}
        <div className="mb-4 border-b border-slate-400 pb-3">
          <div className="grid grid-cols-5 gap-2 text-center text-xs">
            <div className="border-b border-slate-800 pb-1">
              <span className="font-bold text-slate-700 block">Movimentos</span>
              <span className="font-semibold text-slate-900 text-xs mt-1 block">IVA Liquidado</span>
            </div>

            <div className="border-b border-slate-800 pb-1">
              <span className="font-bold text-slate-700 block">Periodo Contabilistico</span>
              <span className="font-semibold text-slate-900 text-xs mt-1 block">
                {formatDateDMY(startDate)} a {formatDateDMY(endDate)}
              </span>
            </div>

            <div className="border-b border-slate-800 pb-1">
              <span className="font-bold text-slate-700 block">Total Creditos</span>
              <span className="font-bold text-slate-900 text-xs mt-1 block">
                {formatKz(totalCreditos)}
              </span>
            </div>

            <div className="border-b border-slate-800 pb-1">
              <span className="font-bold text-slate-700 block">Total Débitos</span>
              <span className="font-bold text-slate-900 text-xs mt-1 block">
                {formatKz(totalDebitos)}
              </span>
            </div>

            <div className="border-b border-slate-800 pb-1">
              <span className="font-bold text-slate-700 block">IVA Liquidado</span>
              <span className="font-bold text-slate-900 text-xs mt-1 block">
                {formatKz(totalIva)}
              </span>
            </div>
          </div>
        </div>

        {/* SUB-HEADER: MOVIMENTOS GERAIS */}
        <div className="flex justify-end mb-1">
          <span className="text-xs font-bold text-slate-800 tracking-tight">Movimentos Gerais</span>
        </div>

        {/* TABELA DE FACTURAS E IMPOSTOS - FORMATO CLÁSSICO DE CONTABILIDADE */}
        <div className="border-t-2 border-b-2 border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-[11px] font-mono leading-tight">
            <thead>
              <tr className="border-b border-slate-800 text-slate-900 font-bold">
                <th className="py-1 px-1 text-center w-8">ID</th>
                <th className="py-1 px-2 text-center w-24">Data</th>
                <th className="py-1 px-2 text-left w-36">Doc Nº</th>
                <th className="py-1 px-1 text-center w-10">State</th>
                <th className="py-1 px-3 text-left">Cliente</th>
                <th className="py-1 px-2 text-right w-28">Credito</th>
                <th className="py-1 px-2 text-right w-24">Debito</th>
                <th className="py-1 px-2 text-right w-28">IVA</th>
                <th className="py-1 px-2 text-right w-32">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredDocs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-500 font-sans text-xs">
                    Nenhum documento emitido no período seleccionado ({startDate} a {endDate}).
                  </td>
                </tr>
              ) : (
                filteredDocs.map(doc => (
                  <tr key={doc.id} className="hover:bg-slate-50">
                    <td className="py-1 px-1 text-center text-slate-700">{doc.id}</td>
                    <td className="py-1 px-2 text-center text-slate-800">{formatDateDMY(doc.data)}</td>
                    <td className="py-1 px-2 text-left font-bold text-slate-900">{doc.docNo}</td>
                    <td className="py-1 px-1 text-center font-bold text-slate-800">{doc.state}</td>
                    <td className="py-1 px-3 text-left text-slate-900 uppercase truncate max-w-[280px]">
                      {doc.cliente}
                    </td>
                    <td className="py-1 px-2 text-right font-medium text-slate-900">
                      {formatKz(doc.credito)}
                    </td>
                    <td className="py-1 px-2 text-right text-slate-600">
                      {formatKz(doc.debito)}
                    </td>
                    <td className="py-1 px-2 text-right font-medium text-slate-900">
                      {formatKz(doc.iva)}
                    </td>
                    <td className="py-1 px-2 text-right font-bold text-slate-900">
                      {formatKz(doc.total)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* TOTAIS GLOBAIS - RODAPÉ IDÊNTICO À IMAGEM */}
        <div className="mt-3 flex items-center justify-end gap-6 text-xs font-mono font-bold text-slate-900">
          <span>Totais Globais</span>
          <div className="flex items-center gap-6">
            <span className="w-28 text-right">{formatKz(totalCreditos)}</span>
            <span className="w-24 text-right">{formatKz(totalDebitos)}</span>
            <span className="w-28 text-right">{formatKz(totalIva)}</span>
            <span className="w-32 text-right text-sm">{formatKz(totalGeral)}</span>
          </div>
        </div>

        {/* NOTA FISCAL AGT NO RODAPÉ */}
        <div className="mt-12 pt-4 border-t border-slate-300 flex flex-col md:flex-row justify-between items-center text-[10px] text-slate-500 font-sans">
          <div>
            <span>Processado por programa certificado nº 32/AGT/2019 • Sistema de Facturação & Contabilidade AGT</span>
          </div>
          <div>
            <span>Data de emissão: {new Date().toLocaleDateString('pt-AO')} {new Date().toLocaleTimeString('pt-AO')}</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default TaxCalculationsDetailedReport;
