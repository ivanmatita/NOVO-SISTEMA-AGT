import React, { useEffect, useMemo, useState } from 'react';
import { Employee } from '../types';
import { Printer, FileDown } from 'lucide-react';
import { employeeDocumentsService } from '../services/employeeDocumentsService';

interface FichaPessoalProps {
  employee: Employee | null;
  companyName?: string;
  companyData?: any;
}

const fmtDate = (val?: string | null) => {
  if (!val) return '0000-00-00';
  const s = String(val).trim();
  if (!s) return '0000-00-00';
  return s.split('T')[0];
};

const fmtMoney = (val: any) => {
  const n = Number(val || 0);
  if (isNaN(n)) return '0,00';
  return n.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

export const FichaPessoal = ({ employee, companyName, companyData }: FichaPessoalProps) => {
  const [docs, setDocs] = useState<any[]>([]);

  useEffect(() => {
    let active = true;
    const loadDocs = async () => {
      if (!employee?.id) {
        if (active) setDocs([]);
        return;
      }
      try {
        const list = await employeeDocumentsService.listEmployeeDocuments(
          companyData?.id || (employee as any)?.empresa_id,
          employee.id
        );
        if (active) setDocs(Array.isArray(list) ? list : []);
      } catch {
        if (active) setDocs([]);
      }
    };
    loadDocs();
    return () => {
      active = false;
    };
  }, [employee?.id, companyData?.id]);

  const checklistStatus = useMemo(() => {
    const names = (docs || []).map(d => `${d.tipo || d.type || ''} ${d.nome || d.file_name || ''}`.toLowerCase());
    const hasMatch = (terms: string[]) => names.some(n => terms.some(t => n.includes(t)));
    return {
      bi: hasMatch(['bilhete', 'bi ', 'identidade']) || Boolean(employee?.bi),
      drm: hasMatch(['drm', 'militar']),
      inss: hasMatch(['cartão da inss', 'cartao da inss', 'inss']) || Boolean(employee?.inss_number || (employee as any)?.inss_number_antigo),
      bancario: hasMatch(['comprovativo banc', 'iban', 'bancario', 'bancário']) || Boolean(employee?.iban || employee?.bank_account),
      nif: hasMatch(['constribuinte', 'contribuinte', 'nif']) || Boolean(employee?.nif),
      parecer: hasMatch(['policia', 'polícia', 'parecer']),
      atestado: hasMatch(['atestado', 'medico', 'médico']),
      curriculum: hasMatch(['curriculum', 'cv']),
      criminal: hasMatch(['criminal', 'registo']),
      certificado: hasMatch(['certificado', 'habilitaç', 'habilitac']),
      ficha: hasMatch(['ficha assinada', 'ficha']),
      contrato: hasMatch(['contrato']) || Boolean((employee as any)?.contrato_id)
    };
  }, [docs, employee]);

  if (!employee) return null;

  const empAny = employee as any;
  const resolvedCompany = (
    companyData?.nome_empresa ||
    companyData?.nome ||
    companyData?.name ||
    companyName ||
    'EMPRESA CONFIGURADA'
  ).toUpperCase();

  const photoUrl = employee.image_url || empAny.photo_url || empAny.avatar_url || '';
  const nidf = employee.agente_no || String(employee.id);
  const fullAddressParts = [empAny.bairro, empAny.municipio_morada, empAny.zona, empAny.address].filter(Boolean);
  const residenciaText = fullAddressParts[0] || '';
  const cargoLabel = employee.role || empAny.profession_name || empAny.cargo || '';

  const handleIsolatedPrint = () => {
    const contentEl = document.getElementById('employee-ficha-content');
    if (!contentEl) {
      window.print();
      return;
    }
    const win = window.open('', '_blank', 'width=900,height=1150');
    if (!win) {
      window.print();
      return;
    }
    win.document.write(`
      <!doctype html>
      <html lang="pt">
        <head>
          <meta charset="utf-8" />
          <title>Ficha Pessoal - ${employee.name}</title>
          <style>
            @page { size: A4 portrait; margin: 10mm 12mm; }
            * { box-sizing: border-box; }
            body {
              margin: 0;
              padding: 0;
              font-family: Arial, Helvetica, sans-serif;
              font-size: 9.5px;
              color: #111827;
              background: #ffffff;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .ficha-root { width: 100%; max-width: 190mm; margin: 0 auto; }
            .top-meta { display: flex; justify-content: space-between; font-size: 8px; color: #52525b; margin-bottom: 4px; }
            .top-id { text-align: right; font-size: 20px; font-weight: 800; line-height: 1.05; color: #000; }
            .company-title {
              text-align: center;
              font-weight: 800;
              font-size: 11px;
              letter-spacing: 0.4px;
              border-bottom: 1.5px solid #18181b;
              padding-bottom: 3px;
              margin-bottom: 6px;
              text-transform: uppercase;
            }
            .ficha-heading {
              font-size: 11.5px;
              font-weight: 800;
              text-transform: uppercase;
              margin-bottom: 6px;
            }
            .header-split { display: flex; justify-content: space-between; gap: 14px; align-items: flex-start; margin-bottom: 6px; }
            .header-left { flex: 1; }
            .photo-box {
              width: 96px;
              height: 112px;
              border: 1px solid #a1a1aa;
              display: flex;
              align-items: center;
              justify-content: center;
              overflow: hidden;
              background: #fff;
              flex-shrink: 0;
            }
            .photo-box img { width: 100%; height: 100%; object-fit: cover; }
            .kv-line { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-bottom: 2.5px; line-height: 1.3; }
            .kv-lbl { font-weight: 700; min-width: 68px; display: inline-block; }
            .section-block { border-top: 1px solid #52525b; padding-top: 4px; margin-top: 5px; }
            .section-title { font-weight: 800; font-size: 9px; text-transform: uppercase; margin-bottom: 4px; color: #000; }
            table.grid-tbl { width: 100%; border-collapse: collapse; margin-bottom: 3px; }
            table.grid-tbl th {
              font-weight: 700;
              text-align: left;
              font-size: 8.5px;
              padding: 1px 4px 1px 0;
              color: #111827;
              vertical-align: bottom;
            }
            table.grid-tbl td {
              font-size: 9px;
              padding: 1px 4px 3px 0;
              color: #18181b;
              vertical-align: top;
            }
            .c { text-align: center !important; }
            .r { text-align: right !important; }
            .checks-grid { display: grid; grid-template-columns: 230px 1fr; gap: 2px 16px; margin: 4px 0 8px; }
            .check-item { display: flex; align-items: center; gap: 6px; font-size: 8.8px; line-height: 1.35; }
            .sq-box {
              width: 10px;
              height: 10px;
              border: 1px solid #71717a;
              display: inline-flex;
              align-items: center;
              justify-content: center;
              font-size: 8px;
              font-weight: 700;
              background: #f4f4f5;
              flex-shrink: 0;
            }
            .sig-box {
              border: 1px solid #a1a1aa;
              height: 44px;
              margin-top: 8px;
              position: relative;
              display: flex;
              align-items: flex-end;
              justify-content: center;
              padding-bottom: 3px;
            }
            .sig-line {
              border-top: 1px solid #a1a1aa;
              width: 240px;
              text-align: center;
              font-size: 8px;
              color: #27272a;
              padding-top: 2px;
            }
          </style>
        </head>
        <body>
          ${contentEl.innerHTML}
        </body>
      </html>
    `);
    win.document.close();
    win.focus();
    setTimeout(() => {
      win.print();
    }, 350);
  };

  return (
    <div className="bg-white border border-zinc-300 shadow-sm">
      {/* Toolbar */}
      <div className="px-4 py-2.5 bg-zinc-50 border-b border-zinc-200 flex flex-wrap justify-between items-center gap-3 no-print">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-black uppercase text-[#003366] tracking-wider">
            Ficha Pessoal Oficial — {employee.name}
          </span>
          <span className="text-[10px] font-mono bg-zinc-200 px-2 py-0.5 text-zinc-700">
            NIDF: {nidf}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleIsolatedPrint}
            className="bg-[#003366] hover:bg-[#002244] text-white px-3 py-1.5 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
          >
            <Printer size={13} /> Imprimir Ficha
          </button>
          <button
            type="button"
            onClick={handleIsolatedPrint}
            className="bg-zinc-800 hover:bg-zinc-900 text-white px-3 py-1.5 text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 cursor-pointer"
          >
            <FileDown size={13} /> Exportar PDF
          </button>
        </div>
      </div>

      {/* Exact 1-Page Printable Sheet Matching Attached Ficha_cadastro_pessoal.pdf */}
      <div className="p-4 sm:p-6 bg-zinc-100/70 overflow-x-auto">
        <div
          id="employee-ficha-content"
          className="bg-white mx-auto border border-zinc-300 shadow-sm p-6 sm:p-8 text-zinc-900"
          style={{ width: '100%', maxWidth: '820px', fontFamily: 'Arial, Helvetica, sans-serif', fontSize: '10px' }}
        >
          <div className="ficha-root">
            {/* Print meta row */}
            <div className="top-meta flex justify-between text-[8.5px] text-zinc-500 mb-1">
              <span>{new Date().toLocaleString('pt-PT')}</span>
              <span>Ficha Inscrição</span>
              <span />
            </div>

            {/* Bold right NIDF */}
            <div className="top-id text-right text-2xl font-extrabold leading-none text-black mb-0.5">
              {nidf}
            </div>

            {/* Company centered name */}
            <div className="company-title text-center font-extrabold text-[11.5px] uppercase tracking-wide border-b-2 border-zinc-800 pb-1 mb-2">
              {resolvedCompany}
            </div>

            {/* Ficha heading */}
            <div className="ficha-heading font-extrabold text-xs uppercase mb-2 text-black">
              FICHA PESSOAL FUNCIONARIO
            </div>

            {/* Top Info + Right Photo */}
            <div className="header-split flex justify-between items-start gap-4 mb-2">
              <div className="header-left flex-1 space-y-0.5 text-[10px]">
                <div className="kv-line flex items-baseline gap-2">
                  <span className="kv-lbl font-bold w-20 inline-block">NIDF</span>
                  <span className="font-extrabold text-[11px]">{nidf}</span>
                </div>
                <div className="kv-line flex items-baseline gap-2">
                  <span className="kv-lbl font-bold w-20 inline-block">Nome</span>
                  <span className="font-extrabold text-[11px] uppercase">{employee.name}</span>
                </div>
                <div className="kv-line flex items-baseline gap-2">
                  <span className="kv-lbl font-bold w-20 inline-block">Rua</span>
                  <span className="uppercase">{empAny.rua || employee.address || ''}</span>
                </div>
                <div className="kv-line grid grid-cols-12 gap-2 items-baseline">
                  <div className="col-span-7 flex items-baseline gap-2">
                    <span className="kv-lbl font-bold w-20 inline-block">Residencia</span>
                    <span className="uppercase">{residenciaText}</span>
                  </div>
                  <div className="col-span-5 flex items-baseline gap-3">
                    <span className="font-bold">CASA Nº</span>
                    <span>{empAny.casa_no || 'S/N'}</span>
                  </div>
                </div>
                <div className="kv-line grid grid-cols-12 gap-2 items-baseline">
                  <div className="col-span-4 flex items-baseline gap-2">
                    <span className="kv-lbl font-bold w-20 inline-block">C.Postal</span>
                    <span>{empAny.codigo_postal || empAny.zona || '0000-00'}</span>
                  </div>
                  <div className="col-span-5 flex items-baseline gap-2">
                    <span className="font-bold">Provincia</span>
                    <span className="uppercase">{empAny.provincia_morada || empAny.provincia_trabalho || ''}</span>
                  </div>
                  <div className="col-span-3 flex items-baseline gap-2">
                    <span className="font-bold">Pais</span>
                    <span className="uppercase">{empAny.pais || 'AO'}</span>
                  </div>
                </div>
                <div className="kv-line grid grid-cols-12 gap-2 items-baseline">
                  <div className="col-span-4 flex items-baseline gap-2">
                    <span className="kv-lbl font-bold w-20 inline-block">Contactos</span>
                    <span className="font-bold">Pessoal:</span>
                    <span>{employee.phone || ''}</span>
                  </div>
                  <div className="col-span-4 flex items-baseline gap-2">
                    <span className="font-bold">Movel</span>
                    <span>{empAny.telemovel || employee.phone || ''}</span>
                  </div>
                  <div className="col-span-4 flex items-baseline gap-2">
                    <span className="font-bold">Serviço</span>
                    <span>{empAny.telefone_servico || ''}</span>
                  </div>
                </div>
                <div className="kv-line flex items-baseline gap-2 pl-20">
                  <span className="font-bold mr-2">E-mail</span>
                  <span>{employee.email || ''}</span>
                </div>
              </div>

              <div className="photo-box w-[104px] h-[118px] border border-zinc-400 bg-white flex items-center justify-center overflow-hidden shrink-0">
                {photoUrl ? (
                  <img referrerPolicy="no-referrer" src={photoUrl} alt={employee.name} className="w-full h-full object-cover" />
                ) : null}
              </div>
            </div>

            {/* IDENTIFICAÇÃO */}
            <div className="section-block border-t border-zinc-600 pt-1 mt-1.5">
              <div className="section-title font-extrabold text-[9.5px] uppercase mb-1">IDENTIFICAÇÃO</div>
              <table className="grid-tbl w-full border-collapse text-[9.5px] mb-1.5">
                <thead>
                  <tr className="font-bold text-left">
                    <th className="w-[18%]">Bilhete de Identidade Nº</th>
                    <th className="w-[14%]">Data de Emissão</th>
                    <th className="w-[14%]">Valido Até</th>
                    <th className="w-[22%]">Arquivo Emissor</th>
                    <th className="w-[16%]">Estado Civil</th>
                    <th className="w-[16%]">Data Nascimento</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{employee.bi || ''}</td>
                    <td>{fmtDate(empAny.data_emissao_doc)}</td>
                    <td>{fmtDate(empAny.data_validade_doc)}</td>
                    <td className="uppercase">{empAny.entidade_emissora || ''}</td>
                    <td>{employee.marital_status || ''}</td>
                    <td>{fmtDate(employee.birth_date)}</td>
                  </tr>
                </tbody>
              </table>
              <table className="grid-tbl w-full border-collapse text-[9.5px]">
                <thead>
                  <tr className="font-bold text-left">
                    <th className="w-[15%]">Natural de</th>
                    <th className="w-[15%]">Provincia</th>
                    <th className="w-[15%]">Nacionalidade</th>
                    <th className="w-[12%]">Sexo</th>
                    <th className="w-[43%]">Nome Pai &nbsp; {empAny.nome_pai || ''}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{empAny.naturalidade || ''}</td>
                    <td>{empAny.provincia_nascimento || ''}</td>
                    <td>{empAny.nacionalidade || 'Angolana'}</td>
                    <td>{employee.gender || ''}</td>
                    <td><span className="font-bold mr-1">Nome Mae</span> {empAny.nome_mae || ''}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* CÔNJUGE */}
            <div className="section-block border-t border-zinc-600 pt-1 mt-1.5">
              <div className="section-title font-extrabold text-[9.5px] uppercase mb-0.5">CÔNJUGE</div>
              <div className="grid grid-cols-12 gap-y-0.5 text-[9.5px]">
                <div className="col-span-6"><span className="font-bold">Nome</span> <span className="ml-2">{empAny.conjuge_nome || ''}</span></div>
                <div className="col-span-6"><span className="font-bold">Pai</span> <span className="ml-2">{empAny.conjuge_pai || ''}</span></div>
                <div className="col-span-3"><span className="font-bold">Contacto</span> <span className="ml-2">{empAny.conjuge_contacto || ''}</span></div>
                <div className="col-span-3"><span className="font-bold">Nº de Filhos</span> <span className="ml-2">{employee.dependents ?? ''}</span></div>
                <div className="col-span-6"><span className="font-bold">Mae</span> <span className="ml-2">{empAny.conjuge_mae || ''}</span></div>
                <div className="col-span-12 font-bold mt-0.5">Residência</div>
                <div className="col-span-7"><span className="font-bold">Rua</span> <span className="ml-4">{empAny.conjuge_rua || 'AO'}</span></div>
                <div className="col-span-5"><span className="font-bold">CASA Nº</span> <span className="ml-3">{empAny.conjuge_casa || 'S/N'}</span></div>
              </div>
              <table className="grid-tbl w-full border-collapse text-[9.5px] mt-0.5">
                <thead>
                  <tr className="font-bold text-left">
                    <th>Data Nascimento</th>
                    <th>Natural de</th>
                    <th>Município</th>
                    <th>Provincia</th>
                    <th>Email</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{fmtDate(empAny.conjuge_nascimento)}</td>
                    <td>{empAny.conjuge_naturalidade || ''}</td>
                    <td>{empAny.conjuge_municipio || ''}</td>
                    <td>{empAny.conjuge_provincia || ''}</td>
                    <td>{empAny.conjuge_email || ''}</td>
                  </tr>
                </tbody>
                <thead>
                  <tr className="font-bold text-left">
                    <th>Bilhete Identidade Nº</th>
                    <th>Emitido por</th>
                    <th>Emitido em</th>
                    <th>Profissão</th>
                    <th>Local Trabalho</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{empAny.conjuge_bi || ''}</td>
                    <td>{empAny.conjuge_emitido_por || ''}</td>
                    <td>{fmtDate(empAny.conjuge_emitido_em)}</td>
                    <td>{empAny.conjuge_profissao || ''}</td>
                    <td>{empAny.conjuge_local_trabalho || ''}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* FAMILIAR DIRECTO */}
            <div className="section-block border-t border-zinc-600 pt-1 mt-1.5">
              <div className="section-title font-extrabold text-[9.5px] uppercase mb-0.5">FAMILIAR DIRECTO</div>
              <table className="grid-tbl w-full border-collapse text-[9.5px]">
                <thead>
                  <tr className="font-bold text-left">
                    <th>Nome</th>
                    <th>Parentesco</th>
                    <th>Contacto</th>
                    <th>Morada</th>
                    <th>Local Trabalho</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{empAny.familiar_nome || ''}</td>
                    <td>{empAny.familiar_parentesco || ''}</td>
                    <td>{empAny.familiar_contacto || ''}</td>
                    <td>{empAny.familiar_morada || ''}</td>
                    <td>{empAny.familiar_local_trabalho || ''}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* DADOS BANCARIOS */}
            <div className="section-block border-t border-zinc-600 pt-1 mt-1.5">
              <div className="section-title font-extrabold text-[9.5px] uppercase mb-0.5">DADOS BANCARIOS</div>
              <table className="grid-tbl w-full border-collapse text-[9.5px]">
                <thead>
                  <tr className="font-bold text-left">
                    <th>Titular</th>
                    <th>Banco</th>
                    <th>Nº de Conta</th>
                    <th>Iban</th>
                    <th>Cod. SWIFT</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{empAny.bank_account_holder || employee.name || ''}</td>
                    <td>{employee.bank_name || ''}</td>
                    <td>{employee.bank_account || ''}</td>
                    <td className="font-mono">{employee.iban || ''}</td>
                    <td>{empAny.bank_swift || ''}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* DADOS FISCAIS E MILITARES */}
            <div className="section-block border-t border-zinc-600 pt-1 mt-1.5">
              <div className="section-title font-extrabold text-[9.5px] uppercase mb-0.5">DADOS FISCAIS E MILITARES</div>
              <table className="grid-tbl w-full border-collapse text-[9.5px]">
                <thead>
                  <tr className="font-bold text-left">
                    <th>Nº Constribuinte</th>
                    <th>Repartição</th>
                    <th>Nº Segurança Social</th>
                    <th>Situação Militar</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{employee.nif || employee.bi || ''}</td>
                    <td>{empAny.reparticao_fiscal || ''}</td>
                    <td>
                      <div>Antigo: {empAny.inss_number_antigo || employee.inss_number || ''}</div>
                      <div>Novo: {employee.inss_number || ''}</div>
                    </td>
                    <td>{empAny.situacao_militar || ''}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* DADOS PROFISSIONAIS */}
            <div className="section-block border-t border-zinc-600 pt-1 mt-1.5">
              <div className="section-title font-extrabold text-[9.5px] uppercase mb-0.5">DADOS PROFISSIONAIS</div>
              <table className="grid-tbl w-full border-collapse text-[9.5px]">
                <thead>
                  <tr className="font-bold text-left">
                    <th>Profissão</th>
                    <th>Categ Carta Condução</th>
                    <th>Última Empresa de Serviço</th>
                    <th>Tempo Serviço</th>
                    <th>Motivo da Saída</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{cargoLabel}</td>
                    <td>{empAny.carta_conducao || ''}</td>
                    <td>{empAny.ultima_empresa || ''}</td>
                    <td>{empAny.tempo_servico || ''}</td>
                    <td>{empAny.motivo_saida_anterior || ''}</td>
                  </tr>
                </tbody>
                <thead>
                  <tr className="font-bold text-left">
                    <th>Grau Académico</th>
                    <th>Local de Estudo</th>
                    <th colSpan={3}>Outras Aptidões</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{employee.academic_level || ''}</td>
                    <td>{empAny.local_estudo || ''}</td>
                    <td colSpan={3}>{empAny.outras_aptidoes || ''}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* DADOS PROFISSIONAL NA ADMISSÃO */}
            <div className="section-block border-t border-zinc-600 pt-1 mt-1.5">
              <div className="section-title font-extrabold text-[9.5px] uppercase mb-0.5">DADOS PROFISSIONAL NA ADMISSÃO</div>
              <table className="grid-tbl w-full border-collapse text-[9.5px]">
                <thead>
                  <tr className="font-bold text-left">
                    <th>Data de Admissão</th>
                    <th>Data de Fim</th>
                    <th>Categoria Profissional</th>
                    <th className="r text-right">Salário Base</th>
                    <th className="r text-right">Transp/dia</th>
                    <th className="r text-right">Aliment/dia</th>
                    <th className="r text-right">Alojamento/mês</th>
                    <th className="r text-right">Ajudas de Custo/Mês</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{fmtDate(employee.hired_at)}</td>
                    <td>{fmtDate(employee.dismissed_at)}</td>
                    <td className="uppercase">{cargoLabel}</td>
                    <td className="r text-right font-mono">{fmtMoney(employee.salary)}</td>
                    <td className="r text-right font-mono">{fmtMoney(employee.subsidy_transport)}</td>
                    <td className="r text-right font-mono">{fmtMoney(employee.subsidy_food)}</td>
                    <td className="r text-right font-mono">{fmtMoney(empAny.alojamento_mes || 0)}</td>
                    <td className="r text-right font-mono">{fmtMoney(empAny.ajudas_custo_mes || empAny.complemento_salarial || 0)}</td>
                  </tr>
                </tbody>
              </table>
              <div className="text-[9.5px] font-bold mt-0.5">Outros Beneficios e Regalias</div>
              <div className="text-[9px] text-zinc-700 min-h-[10px]">{empAny.outros_beneficios || ''}</div>
            </div>

            {/* DEMISSÃO */}
            <div className="section-block border-t border-zinc-600 pt-1 mt-1.5">
              <table className="grid-tbl w-full border-collapse text-[9.5px]">
                <thead>
                  <tr className="font-bold text-left">
                    <th className="w-1/3">Data de Demissão</th>
                    <th className="w-2/3">Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{fmtDate(employee.dismissed_at)}</td>
                    <td>{empAny.dismissal_reason || ''}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* OUTROS ELEMENTOS IDENTIFICATIVOS */}
            <div className="section-block border-t border-zinc-600 pt-1 mt-1.5">
              <div className="section-title font-extrabold text-[9.5px] uppercase mb-1">OUTROS ELEMENTOS IDENTIFICATIVOS</div>
              <div className="checks-grid grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-0.5 max-w-[520px] mb-2">
                {[
                  { label: 'Bilhete de Identidade', checked: checklistStatus.bi },
                  { label: 'DRM - Situação Militar', checked: checklistStatus.drm },
                  { label: 'Cartão da INSS', checked: checklistStatus.inss },
                  { label: 'Comprovativo Bancario', checked: checklistStatus.bancario },
                  { label: 'Cartão Constribuinte', checked: checklistStatus.nif },
                  { label: 'Parecer da Policia Nacional', checked: checklistStatus.parecer },
                  { label: 'Atestado Médico', checked: checklistStatus.atestado },
                  { label: 'Curriculum', checked: checklistStatus.curriculum },
                  { label: 'Registo Criminal', checked: checklistStatus.criminal },
                  { label: 'Certificado Habilitações', checked: checklistStatus.certificado },
                  { label: 'Ficha Assinada', checked: checklistStatus.ficha },
                  { label: 'Contrato', checked: checklistStatus.contrato },
                ].map((item) => (
                  <div key={item.label} className="check-item flex items-center gap-2 text-[9.5px]">
                    <span className="sq-box w-3 h-3 border border-zinc-500 bg-zinc-100 inline-flex items-center justify-center text-[8px] font-bold">
                      {item.checked ? '✓' : ''}
                    </span>
                    <span>{item.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Signature Frame */}
            <div className="sig-box border border-zinc-400 h-12 mt-2 flex items-end justify-center pb-1">
              <div className="sig-line border-t border-zinc-400 w-64 text-center text-[8.5px] text-zinc-700 pt-0.5">
                assinatura conforme bilhete de identidade
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
