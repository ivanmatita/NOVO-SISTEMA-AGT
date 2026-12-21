import React, { useMemo, useState } from 'react';
import { Barcode, Printer, X, Copy, Check } from 'lucide-react';
import toast from 'react-hot-toast';

// Tabela oficial Code-128 (padrões de 6 barras/espaços = 11 módulos cada; Stop = 13 módulos)
const CODE128_PATTERNS: string[] = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112'
];

export function generateBarcodeFromSku(sku?: string | null, fallbackSeed?: string | number | null): string {
  const cleanSku = String(sku || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '-')
    .replace(/[^\x20-\x7E]/g, '');
  if (cleanSku) {
    return cleanSku;
  }
  const seed = String(fallbackSeed || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  const digits = String(Date.now()).slice(-6);
  return seed ? `IM-${seed}-${digits}` : `IM-${digits}`;
}

export function encodeCode128B(rawValue: string): { bars: Array<{ x: number; w: number }>; totalWidth: number; text: string } {
  const text = String(rawValue || '000000')
    .replace(/[^\x20-\x7E]/g, '')
    .slice(0, 48) || '000000';

  const codes: number[] = [104]; // Start Code B
  let checksum = 104;

  for (let i = 0; i < text.length; i++) {
    const code = Math.max(0, Math.min(94, text.charCodeAt(i) - 32));
    codes.push(code);
    checksum += code * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(106); // Stop

  const quiet = 10;
  let x = quiet;
  const bars: Array<{ x: number; w: number }> = [];

  for (const sym of codes) {
    const pat = CODE128_PATTERNS[sym] || CODE128_PATTERNS[0];
    for (let j = 0; j < pat.length; j++) {
      const width = Number(pat[j]);
      if (j % 2 === 0) {
        bars.push({ x, w: width });
      }
      x += width;
    }
  }

  return { bars, totalWidth: x + quiet, text };
}

export function buildBarcodeSvgMarkup(value: string, height = 46, showText = true): string {
  const { bars, totalWidth, text } = encodeCode128B(value);
  const svgH = showText ? height + 16 : height;
  const rects = bars.map((b) => `<rect x="${b.x}" y="2" width="${b.w}" height="${height}" fill="#111827" />`).join('');
  const label = showText
    ? `<text x="${totalWidth / 2}" y="${height + 13}" text-anchor="middle" font-family="monospace" font-size="11" font-weight="700" fill="#111827">${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</text>`
    : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${svgH}" width="100%" height="${svgH}" preserveAspectRatio="xMidYMid meet"><rect width="${totalWidth}" height="${svgH}" fill="#ffffff" />${rects}${label}</svg>`;
}

export function findProductByScan<T extends Record<string, any>>(products: T[], rawInput: string): T | undefined {
  const q = String(rawInput || '').trim();
  if (!q) return undefined;
  const ql = q.toLowerCase();

  // 1. Exact barcode, SKU/referente, codigo or ID match (case-insensitive)
  const exact = products.find((p) => {
    const candidates = [p.barcode, p.referente, p.codigo, p.code, p.sku, p.codigo_oem, String(p.id || '')]
      .filter(Boolean)
      .map((v) => String(v).trim().toLowerCase());
    return candidates.includes(ql);
  });
  if (exact) return exact;

  // 2. Exact product name match
  return products.find((p) => String(p.name || p.nome || '').trim().toLowerCase() === ql);
}

export async function lookupProductInSupabase(supabaseClient: any, empresaId: string | number | null | undefined, rawInput: string): Promise<any | null> {
  const q = String(rawInput || '').trim();
  if (!q || !supabaseClient || !empresaId) return null;
  const safeQ = q.replace(/[,%()]/g, '');
  if (!safeQ) return null;
  try {
    const { data, error } = await supabaseClient
      .from('produtos')
      .select('*')
      .eq('empresa_id', empresaId)
      .or(`barcode.eq.${safeQ},referente.eq.${safeQ},codigo.eq.${safeQ},name.ilike.%${safeQ}%,nome.ilike.%${safeQ}%`)
      .limit(10);
    if (error || !Array.isArray(data) || data.length === 0) return null;
    const exact = findProductByScan(data, q);
    return exact || data[0] || null;
  } catch {
    return null;
  }
}

interface BarcodeSvgProps {
  value: string;
  height?: number;
  showText?: boolean;
  className?: string;
}

export const BarcodeSvg: React.FC<BarcodeSvgProps> = ({ value, height = 40, showText = true, className = '' }) => {
  const encoded = useMemo(() => encodeCode128B(value), [value]);
  const svgH = showText ? height + 16 : height + 4;

  return (
    <svg
      viewBox={`0 0 ${encoded.totalWidth} ${svgH}`}
      className={`bg-white select-none ${className}`}
      style={{ maxWidth: '100%', height: showText ? `${Math.min(72, height + 14)}px` : `${height}px` }}
      role="img"
      aria-label={`Código de barras ${encoded.text}`}
    >
      <rect width={encoded.totalWidth} height={svgH} fill="#ffffff" />
      {encoded.bars.map((b, i) => (
        <rect key={i} x={b.x} y={2} width={b.w} height={height} fill="#111827" />
      ))}
      {showText && (
        <text
          x={encoded.totalWidth / 2}
          y={height + 13}
          textAnchor="middle"
          fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          fontSize="10.5"
          fontWeight="700"
          fill="#111827"
        >
          {encoded.text}
        </text>
      )}
    </svg>
  );
};

interface BarcodePrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  product: {
    name: string;
    sku?: string;
    barcode: string;
    price?: number;
    unit?: string;
  } | null;
  companyName?: string;
  formatKz?: (v: number) => string;
}

export const BarcodePrintModal: React.FC<BarcodePrintModalProps> = ({
  isOpen,
  onClose,
  product,
  companyName = 'IMATEC SOFTWARE',
  formatKz = (v) => `${Number(v || 0).toLocaleString('pt-PT', { minimumFractionDigits: 2 })} Kz`
}) => {
  const [copies, setCopies] = useState(1);
  const [copied, setCopied] = useState(false);

  if (!isOpen || !product) return null;

  const codeValue = product.barcode || generateBarcodeFromSku(product.sku, product.name);

  const handlePrint = () => {
    const svgHtml = buildBarcodeSvgMarkup(codeValue, 52, true);
    const totalCopies = Math.max(1, Math.min(60, Number(copies) || 1));
    const cards = Array.from({ length: totalCopies }).map(() => `
      <div class="label-card">
        <div class="comp">${companyName}</div>
        <div class="prod">${product.name}</div>
        <div class="sku">SKU / Ref.: ${product.sku || codeValue}</div>
        <div class="svg-wrap">${svgHtml}</div>
        ${product.price !== undefined ? `<div class="price">${formatKz(Number(product.price || 0))}</div>` : ''}
      </div>
    `).join('');

    const win = window.open('', '_blank', 'width=880,height=700');
    if (!win) {
      toast.error('Permita pop-ups para imprimir as etiquetas.');
      return;
    }
    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Etiqueta Código de Barras - ${codeValue}</title>
          <style>
            @page { size: A4; margin: 10mm; }
            body { font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 12px; color: #0f172a; background: #fff; }
            .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
            .label-card { border: 1px dashed #cbd5e1; border-radius: 6px; padding: 10px 12px; text-align: center; page-break-inside: avoid; }
            .comp { font-size: 9px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; color: #003366; }
            .prod { font-size: 12px; font-weight: 800; margin: 4px 0 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            .sku { font-size: 9px; font-family: monospace; color: #475569; margin-bottom: 6px; }
            .svg-wrap { display: flex; justify-content: center; margin: 4px 0; }
            .svg-wrap svg { max-width: 190px; height: auto; }
            .price { font-size: 13px; font-weight: 900; color: #003366; margin-top: 4px; font-family: monospace; }
            @media print { body { padding: 0; } }
          </style>
        </head>
        <body>
          <div class="grid">${cards}</div>
          <script>window.onload = function() { window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const handleCopy = () => {
    navigator.clipboard?.writeText(codeValue);
    setCopied(true);
    toast.success(`Código ${codeValue} copiado.`);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-[220] bg-zinc-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-zinc-200 shadow-2xl w-full max-w-md overflow-hidden">
        <div className="bg-[#003366] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Barcode size={18} />
            <h3 className="text-xs font-black uppercase tracking-wider">Visualizar &amp; Imprimir Código de Barras</h3>
          </div>
          <button type="button" onClick={onClose} className="text-white/80 hover:text-white cursor-pointer">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="border border-dashed border-zinc-300 bg-zinc-50/70 p-4 text-center space-y-1.5">
            <p className="text-[10px] font-black uppercase tracking-widest text-[#003366]">{companyName}</p>
            <p className="text-sm font-bold text-zinc-900">{product.name}</p>
            <p className="text-[11px] font-mono text-zinc-500">Ref. / SKU: {product.sku || codeValue}</p>
            <div className="py-2 flex justify-center bg-white border border-zinc-200 px-3">
              <BarcodeSvg value={codeValue} height={54} showText />
            </div>
            {product.price !== undefined && (
              <p className="text-base font-black text-[#003366] font-mono pt-1">{formatKz(Number(product.price || 0))}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 items-end">
            <div>
              <label className="text-[10px] font-bold uppercase text-zinc-500 block mb-1">Nº de Etiquetas (Impressão)</label>
              <input
                type="number"
                min={1}
                max={60}
                value={copies}
                onChange={(e) => setCopies(Math.max(1, Math.min(60, Number(e.target.value) || 1)))}
                className="w-full bg-zinc-50 border border-zinc-300 px-3 py-2 text-xs font-bold"
              />
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-800 px-3 py-2 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
              <span>{copied ? 'Copiado!' : 'Copiar Código'}</span>
            </button>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-zinc-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-zinc-300 text-zinc-600 text-xs font-bold uppercase cursor-pointer"
            >
              Fechar
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="bg-[#003366] hover:bg-[#002244] text-white px-5 py-2 text-xs font-bold uppercase flex items-center gap-2 cursor-pointer"
            >
              <Printer size={14} /> Imprimir Código de Barras
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
