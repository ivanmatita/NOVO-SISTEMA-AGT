import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export interface SchoolInstitutionInfo {
  nome?: string;
  nif?: string;
  endereco?: string;
  telefone?: string;
  email?: string;
  logo_url?: string;
  cor_primaria?: string;
  cor_secundaria?: string;
  cabecalho?: string;
  rodape?: string;
  mostrar_logo?: boolean;
  mostrar_cabecalho?: boolean;
  mostrar_rodape?: boolean;
}

export interface SchoolReportExportOptions {
  filename: string;
  title: string;
  subtitle?: string;
  filtersText?: string;
  institution: SchoolInstitutionInfo;
  summaryCards?: Array<{ label: string; value: string }>;
  columns: string[];
  rows: Array<Array<string | number>>;
  orientation?: 'portrait' | 'landscape';
}

export async function compressImageToDataUrl(
  file: File,
  maxSize = 360,
  quality = 0.82
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler ficheiro de imagem.'));
    reader.onload = () => {
      const result = String(reader.result || '');
      if (!file.type.startsWith('image/')) {
        resolve(result);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let { width, height } = img;
          if (width > maxSize || height > maxSize) {
            if (width >= height) {
              height = Math.round((height * maxSize) / width);
              width = maxSize;
            } else {
              width = Math.round((width * maxSize) / height);
              height = maxSize;
            }
          }
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(result);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          const mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
          resolve(canvas.toDataURL(mime, quality));
        } catch {
          resolve(result);
        }
      };
      img.onerror = () => resolve(result);
      img.src = result;
    };
    reader.readAsDataURL(file);
  });
}

export function exportSchoolExcel(
  filename: string,
  sheetName: string,
  columns: string[],
  rows: Array<Array<string | number>>
) {
  const safeSheetName = (sheetName || 'Relatorio').replace(/[\\/?*[\]:]/g, '').slice(0, 31) || 'Relatorio';
  const aoa = [columns, ...rows.map(r => r.map(v => (v === null || v === undefined ? '' : v)))];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = columns.map((col, idx) => {
    const maxLen = Math.max(
      String(col).length,
      ...rows.map(r => String(r[idx] ?? '').length)
    );
    return { wch: Math.min(45, Math.max(10, maxLen + 3)) };
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
  const cleanName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, cleanName);
}

export function exportSchoolPDF(opts: SchoolReportExportOptions) {
  const orientation = opts.orientation || (opts.columns.length > 6 ? 'landscape' : 'portrait');
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const primaryHex = opts.institution?.cor_primaria || '#003366';

  let cursorY = 14;

  // Logotipo se já estiver em base64/dataURL
  const logo = opts.institution?.logo_url || '';
  let textStartX = 14;
  if (logo.startsWith('data:image/')) {
    try {
      const fmt = logo.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(logo, fmt, 14, 10, 18, 18);
      textStartX = 36;
    } catch {
      textStartX = 14;
    }
  }

  doc.setFontSize(13);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(primaryHex);
  doc.text(String(opts.institution?.nome || 'INSTITUIÇÃO DE ENSINO').toUpperCase(), textStartX, cursorY);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor('#475569');
  const metaLine = [
    opts.institution?.nif ? `NIF: ${opts.institution.nif}` : '',
    opts.institution?.telefone ? `Tel: ${opts.institution.telefone}` : '',
    opts.institution?.endereco || ''
  ].filter(Boolean).join('  •  ');
  if (metaLine) {
    doc.text(metaLine, textStartX, cursorY + 5);
  }

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor('#0f172a');
  doc.text(String(opts.title).toUpperCase(), pageWidth - 14, cursorY, { align: 'right' });

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor('#64748b');
  doc.text(`Emitido em: ${new Date().toLocaleDateString('pt-AO')}`, pageWidth - 14, cursorY + 5, { align: 'right' });

  cursorY = 30;
  doc.setDrawColor(primaryHex);
  doc.setLineWidth(0.5);
  doc.line(14, cursorY, pageWidth - 14, cursorY);
  cursorY += 5;

  if (opts.filtersText || opts.subtitle) {
    doc.setFontSize(8.5);
    doc.setTextColor('#334155');
    doc.text([opts.subtitle, opts.filtersText].filter(Boolean).join('  |  '), 14, cursorY);
    cursorY += 5;
  }

  if (opts.summaryCards && opts.summaryCards.length > 0) {
    const summaryStr = opts.summaryCards.map(c => `${c.label}: ${c.value}`).join('   |   ');
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor('#0f172a');
    doc.text(summaryStr, 14, cursorY);
    cursorY += 5;
  }

  autoTable(doc, {
    startY: cursorY,
    head: [opts.columns],
    body: opts.rows.map(r => r.map(v => (v === null || v === undefined ? '—' : String(v)))),
    styles: { fontSize: 7.5, cellPadding: 2.2, overflow: 'linebreak' },
    headStyles: { fillColor: [0, 51, 102], textColor: 255, fontStyle: 'bold', fontSize: 7.5 },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    margin: { left: 14, right: 14, top: 14, bottom: 14 },
  });

  const cleanName = opts.filename.endsWith('.pdf') ? opts.filename : `${opts.filename}.pdf`;
  doc.save(cleanName);
}

function escapeHtml(val: any): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function printHtmlIsolated(htmlBody: string, title: string, landscape = false) {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    document.body.removeChild(iframe);
    return;
  }

  doc.open();
  doc.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4 ${landscape ? 'landscape' : 'portrait'}; margin: 12mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #0f172a; margin: 0; padding: 0; }
    .hdr { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #003366; padding-bottom: 8px; margin-bottom: 12px; gap: 12px; }
    .hdr-left { display: flex; align-items: center; gap: 10px; }
    .hdr-logo { height: 42px; width: auto; max-width: 90px; object-fit: contain; }
    .hdr h1 { margin: 0; font-size: 14px; color: #003366; text-transform: uppercase; }
    .hdr p { margin: 2px 0 0 0; font-size: 10px; color: #475569; }
    .hdr-right { text-align: right; }
    .hdr-right strong { display: block; font-size: 12px; color: #003366; text-transform: uppercase; }
    .filters { font-size: 10px; color: #475569; margin-bottom: 8px; }
    .kpis { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
    .kpi { border: 1px solid #cbd5e1; background: #f8fafc; padding: 6px 10px; min-width: 110px; }
    .kpi span { display: block; font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: bold; }
    .kpi strong { font-size: 12px; color: #003366; }
    table { width: 100%; border-collapse: collapse; margin-top: 4px; }
    th { background: #003366; color: #ffffff; text-align: left; padding: 6px 7px; font-size: 9.5px; text-transform: uppercase; border: 1px solid #003366; }
    td { padding: 5px 7px; border: 1px solid #e2e8f0; font-size: 10px; vertical-align: top; }
    tr:nth-child(even) td { background: #f8fafc; }
    .badge-ok { color: #065f46; font-weight: bold; }
    .badge-warn { color: #b45309; font-weight: bold; }
    .badge-bad { color: #b91c1c; font-weight: bold; }
    .footer { margin-top: 14px; font-size: 9px; color: #64748b; display: flex; justify-content: space-between; border-top: 1px solid #e2e8f0; padding-top: 6px; }
  </style>
</head>
<body>${htmlBody}</body>
</html>`);
  doc.close();

  const triggerPrint = () => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 1200);
    }
  };

  setTimeout(triggerPrint, 250);
}

export function printSchoolReportList(opts: SchoolReportExportOptions) {
  const logoHtml = opts.institution?.logo_url
    ? `<img src="${escapeHtml(opts.institution.logo_url)}" class="hdr-logo" alt="Logo" />`
    : '';
  const metaParts = [
    opts.institution?.nif ? `NIF: ${escapeHtml(opts.institution.nif)}` : '',
    opts.institution?.telefone ? `Tel: ${escapeHtml(opts.institution.telefone)}` : '',
    opts.institution?.endereco ? escapeHtml(opts.institution.endereco) : '',
  ].filter(Boolean).join(' • ');

  const kpisHtml = opts.summaryCards && opts.summaryCards.length > 0
    ? `<div class="kpis">${opts.summaryCards.map(c => `<div class="kpi"><span>${escapeHtml(c.label)}</span><strong>${escapeHtml(c.value)}</strong></div>`).join('')}</div>`
    : '';

  const filtersHtml = (opts.subtitle || opts.filtersText)
    ? `<div class="filters">${escapeHtml([opts.subtitle, opts.filtersText].filter(Boolean).join(' • '))}</div>`
    : '';

  const thead = `<tr>${opts.columns.map(c => `<th>${escapeHtml(c)}</th>`).join('')}</tr>`;
  const tbody = opts.rows.length === 0
    ? `<tr><td colspan="${opts.columns.length}" style="text-align:center;padding:18px;color:#64748b;">Sem registos para imprimir.</td></tr>`
    : opts.rows.map(r => `<tr>${r.map(cell => {
        const s = String(cell ?? '—');
        const upper = s.toUpperCase();
        const cls = upper === 'APROVADO' || upper === 'PAGO' || upper === 'CONCLUÍDO' || upper === 'SIM'
          ? 'badge-ok'
          : upper === 'REPROVADO' || upper === 'SUSPENSO' || upper === 'INATIVO'
            ? 'badge-bad'
            : upper === 'RECURSO' || upper === 'PENDENTE'
              ? 'badge-warn'
              : '';
        return `<td class="${cls}">${escapeHtml(s)}</td>`;
      }).join('')}</tr>`).join('');

  const body = `
    <div class="hdr">
      <div class="hdr-left">
        ${logoHtml}
        <div>
          <h1>${escapeHtml(opts.institution?.nome || 'INSTITUIÇÃO DE ENSINO')}</h1>
          <p>${metaParts || 'Sistema de Gestão Escolar'}</p>
        </div>
      </div>
      <div class="hdr-right">
        <strong>${escapeHtml(opts.title)}</strong>
        <p>Emitido em ${new Date().toLocaleDateString('pt-AO')} às ${new Date().toLocaleTimeString('pt-AO')}</p>
      </div>
    </div>
    ${filtersHtml}
    ${kpisHtml}
    <table>
      <thead>${thead}</thead>
      <tbody>${tbody}</tbody>
    </table>
    <div class="footer">
      <span>Total de registos na lista: ${opts.rows.length}</span>
      <span>${escapeHtml(opts.institution?.nome || 'Gestão Escolar ERP')}</span>
    </div>
  `;

  printHtmlIsolated(body, opts.title, (opts.orientation || (opts.columns.length > 6 ? 'landscape' : 'portrait')) === 'landscape');
}

export function printSchoolCardFromElement(cardElementId: string, studentName: string) {
  const el = document.getElementById(cardElementId);
  if (!el) return;
  const html = `
    <div style="display:flex;justify-content:center;align-items:center;padding:24px;">
      ${el.outerHTML}
    </div>
  `;
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) return;

  const styleLinks = Array.from(document.querySelectorAll('style, link[rel="stylesheet"]'))
    .map(n => n.outerHTML)
    .join('\n');

  doc.open();
  doc.write(`<!DOCTYPE html><html><head><title>Cartão Escolar - ${escapeHtml(studentName)}</title>${styleLinks}<style>@page{size:A4 portrait;margin:15mm;}*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;}body{background:#fff;margin:0;padding:20px;}</style></head><body>${html}</body></html>`);
  doc.close();
  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => {
        if (document.body.contains(iframe)) document.body.removeChild(iframe);
      }, 1200);
    }
  }, 350);
}
