import React, { useState, useEffect, useRef } from 'react';
import { Employee, CompanyData } from '../types';
import { 
  Bold, Italic, AlignLeft, AlignCenter, AlignRight, AlignJustify, 
  Check, FileText, Undo2, Redo2, List, ListOrdered, FileSignature, X, Printer, FileDown
} from 'lucide-react';
import { contractService } from '../services/contractService';
import { exportToPDF } from '../lib/exportUtils';

interface ContractModalProps {
  user?: any;
  employee?: Employee;
  contract?: any; // If editing
  companyData?: CompanyData | null;
  inlinePage?: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const CONTRACT_TYPES = [
  "Contrato por Tempo Indeterminado",
  "Contrato por Tempo Determinado",
  "Contrato de Aprendizagem",
  "Contrato de Comissão de Serviço",
  "Contrato de Estágio",
  "Contrato de trabalho no Domicílio",
  "Contrato de trabalho Rural",
  "Contrato de trabalho a Bordo de Embarcações",
  "Contrato de trabalho a Bordo de Aeronaves",
  "Contrato de Trabalho Desportivo",
  "Contrato de Trabalho Doméstico",
  "Contrato de Grupo",
  "Contrato de Trabalho Temporário"
];

const ContractModal = ({ user, employee, contract, companyData, inlinePage = false, onClose, onSuccess }: ContractModalProps) => {
  const isEditing = !!contract;
  const editorRef = useRef<HTMLDivElement>(null);
  // Form Fields - Blank on emit unless editing
  const [startDate, setStartDate] = useState(contract?.start_date || employee?.hired_at?.split('T')[0] || '');
  const [duration, setDuration] = useState<number | ''>(contract?.duration_months !== undefined ? contract.duration_months : '');
  const [experimentalDays, setExperimentalDays] = useState<number | ''>(contract?.experimental_days !== undefined ? contract.experimental_days : 30);
  const [noticeDays, setNoticeDays] = useState<number | ''>(contract?.notice_days !== undefined ? contract.notice_days : 30);
  const [salary, setSalary] = useState<number | ''>(contract?.salary ?? employee?.salary ?? '');
  
  const [repName, setRepName] = useState(contract?.representative_name || '');
  const [repDocType, setRepDocType] = useState(contract?.representative_doc_type || 'Bilhete de identidade');
  const [repDocNum, setRepDocNum] = useState(contract?.representative_doc_number || '');
  const [repNationality, setRepNationality] = useState(contract?.representative_nationality || '');
  const [repRole, setRepRole] = useState(contract?.representative_role || '');

  const [selectedType, setSelectedType] = useState<string>(contract?.contract_type || "Contrato por Tempo Indeterminado");
  const [isManualEdit, setIsManualEdit] = useState(!!contract);

  // Helper template generator
  const getTemplateContent = () => {
    const cleanRepName = repName || '________________________';
    const cleanRepDocType = repDocType || 'Bilhete de Identidade';
    const cleanRepDocNum = repDocNum || '__________________';
    const cleanRepNationality = repNationality || 'Angolana';
    const cleanRepRole = repRole || 'Representante Legal';

    const empName = employee?.name || '________________________';
    const empRole = employee?.role || employee?.profession_name || '________________________';
    const empBirthday = employee?.birth_date && !isNaN(Date.parse(employee.birth_date)) ? new Date(employee.birth_date).toLocaleDateString('pt-AO') : '___/___/______';
    const empCivil = employee?.marital_status || 'N/D';
    const empBi = employee?.bi || '__________________';
    const empAddress = [employee?.rua, employee?.bairro, employee?.municipio_morada || 'Luanda'].filter(Boolean).join(', ') || 'Luanda';
    const empNif = employee?.nif || empBi || '__________________';

    const baseCompany = (companyData as any)?.nome_empresa || companyData?.name || 'Entidade Empregadora';
    const companyAddress = (companyData as any)?.endereco || companyData?.address || 'Luanda, Angola';
    const companyNif = companyData?.nif || '__________________';
    const companyLogo = (companyData as any)?.logo_url || (companyData as any)?.logo || '';

    const formattedSalary = salary ? Number(salary).toLocaleString('pt-AO', { minimumFractionDigits: 2 }) : '0,00';
    const displayStartDate = startDate && !isNaN(Date.parse(startDate)) ? new Date(startDate).toLocaleDateString('pt-AO') : new Date().toLocaleDateString('pt-AO');
    const displayExperimental = experimentalDays !== '' ? experimentalDays : '30';
    const displayNotice = noticeDays !== '' ? noticeDays : '30';
    const displayDuration = duration !== '' && Number(duration) > 0 ? `${duration} meses` : 'tempo indeterminado';

    return `
      <div style="font-family: 'Inter', Arial, sans-serif; line-height: 1.65; color: #18181b; text-align: justify; font-size: 11px; width: 100%; max-width: 100%; overflow-wrap: break-word; word-break: break-word; box-sizing: border-box;">
        <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 2px solid #003366; padding-bottom: 10px; margin-bottom: 18px; gap: 12px;">
          <div style="display: flex; align-items: center; gap: 10px;">
            ${companyLogo ? `<img src="${companyLogo}" alt="Logo" style="height: 40px; max-width: 90px; object-fit: contain;" />` : ''}
            <div style="text-align: left;">
              <div style="font-weight: 800; font-size: 12px; color: #003366; text-transform: uppercase;">${baseCompany}</div>
              <div style="font-size: 9.5px; color: #52525b;">NIF: ${companyNif} • ${companyAddress}</div>
            </div>
          </div>
          <div style="text-align: right; font-size: 9.5px; color: #52525b;">
            <div><strong>Lei Geral do Trabalho</strong></div>
            <div>Lei nº 12/23 de 27 de Dezembro</div>
          </div>
        </div>

        <h2 style="text-align: center; font-size: 13px; font-weight: 800; text-transform: uppercase; color: #003366; margin: 0 0 4px 0;">
          ${selectedType}
        </h2>
        <p style="text-align: center; font-size: 10.5px; font-weight: 600; color: #52525b; margin: 0 0 20px 0;">
          Lei 12/23 de 27 de Dezembro — República de Angola
        </p>

        <p style="margin-bottom: 6px;">Entre:</p>
        <p style="margin-bottom: 10px;">
          <strong>${baseCompany}</strong>, com sede em Angola — ${companyAddress}, contribuinte fiscal Nº ${companyNif}, representada neste acto por <strong>${cleanRepName}</strong>, de nacionalidade ${cleanRepNationality}, portador do ${cleanRepDocType} nº ${cleanRepDocNum}, na qualidade de ${cleanRepRole}, com plenos poderes para o acto, adiante designado por <strong>EMPREGADOR</strong>;
        </p>
        <p style="margin-bottom: 6px;">E</p>
        <p style="margin-bottom: 14px;">
          <strong>${empName}</strong>, estado civil ${empCivil}, nascido(a) em <strong>${empBirthday}</strong>, residente em ${empAddress}, titular do Bilhete de Identidade Nº <strong>${empBi}</strong>, contribuinte fiscal Nº <strong>${empNif}</strong>, adiante designado por <strong>TRABALHADOR</strong>.
        </p>
        
        <p style="margin-bottom: 14px;">É celebrado o presente Contrato de Trabalho que se rege pelas disposições da Lei Geral do Trabalho e respectiva Legislação Complementar, Regulamentos Internos, Acordos Colectivos e ainda pelas cláusulas seguintes:</p>

        <p style="margin-bottom: 11px;"><strong>Cláusula 1.ª:</strong> <i>Das Tarefas do Trabalhador</i><br />
        A actividade do trabalhador consiste no desempenho das funções inerentes à categoria de <strong>${empRole}</strong>, prestada nas instalações da empresa ou noutro local designado por conveniência de serviço nos limites da Lei, de acordo com o Estatuto e Regulamentos internos da <strong>${baseCompany}</strong> e com a Lei Geral do Trabalho.</p>

        <p style="margin-bottom: 11px;"><strong>Cláusula 2.ª:</strong> <i>Categoria Profissional</i><br />
        Ao <strong>TRABALHADOR</strong> é garantida a ocupação efectiva do posto de trabalho de <strong>${empRole}</strong>, integrado na estrutura salarial e qualificador ocupacional aplicável na empresa.</p>

        <p style="margin-bottom: 11px;"><strong>Cláusula 3.ª:</strong> <i>Duração do Trabalho</i><br />
        O período normal de trabalho diário é de <strong>8</strong> horas diárias, perfazendo um total de <strong>44</strong> horas semanais.</p>

        <p style="margin-bottom: 11px;"><strong>Cláusula 4.ª:</strong> <i>Remuneração do Trabalhador</i><br />
        O <strong>TRABALHADOR</strong> tem direito a uma remuneração mensal ilíquida no valor de <strong>${formattedSalary} AKZ</strong>, acrescida dos subsídios legais e complementos aplicáveis, incluindo subsídio de férias e subsídio de Natal nos termos da Lei Geral do Trabalho.</p>

        <p style="margin-bottom: 11px;"><strong>Cláusula 5.ª:</strong> <i>Segurança, Higiene e Saúde no Trabalho</i><br />
        O posto de trabalho obedece às condições de segurança, higiene e saúde no trabalho legalmente exigidas.</p>

        <p style="margin-bottom: 11px;"><strong>Cláusula 6.ª:</strong> <i>Duração do Contrato</i><br />
        O presente contrato é celebrado por <strong>${displayDuration}</strong>, com <strong>início em ${displayStartDate}</strong> e com um período experimental de <strong>${displayExperimental} dias</strong>.</p>

        <p style="margin-bottom: 11px;"><strong>Cláusula 7.ª:</strong> <i>Confidencialidade</i><br />
        No acto de assinatura do contrato, o trabalhador obriga-se a não divulgar a terceiros ou em repartições alheias dados técnicos, comerciais ou informações confidenciais da empresa a que tiver acesso durante e após a execução do contrato.</p>

        <p style="margin-bottom: 11px;"><strong>Cláusula 8.ª:</strong> <i>Alteração e Nulidade do Contrato</i><br />
        O contrato apenas pode ser modificado nas condições previstas na Lei Geral do Trabalho.</p>

        <p style="margin-bottom: 11px;"><strong>Cláusula 9.ª:</strong> <i>Pré-Aviso de Rescisão</i><br />
        Ocorrendo motivo que justifique a rescisão com aviso prévio, a parte interessada deve notificar a outra com antecedência mínima de <strong>${displayNotice} dias</strong>, indicando os respectivos fundamentos nos termos da Lei Geral do Trabalho.</p>

        <p style="margin-bottom: 11px;"><strong>Cláusula 10.ª:</strong> <i>Renovação do Contrato</i><br />
        Nos contratos por tempo determinado, o vínculo cessa no termo do prazo convencionado ou renova-se nos termos permitidos pela legislação aplicável caso nenhuma das partes se oponha.</p>

        <p style="margin-bottom: 11px;"><strong>Cláusula 11.ª:</strong> <i>Horário e Regulamento Interno</i><br />
        No momento da celebração do presente contrato, o trabalhador declara ter tomado conhecimento do horário de trabalho e do regulamento interno em vigor na empresa.</p>

        <p style="margin-bottom: 11px;"><strong>Cláusula 12.ª:</strong> <i>Trâmites Legais</i><br />
        O presente contrato é emitido em vias legais destinadas ao trabalhador, à entidade empregadora e ao arquivo/entidades competentes nos termos da Lei.</p>

        <p style="margin-bottom: 11px;"><strong>Cláusula 13.ª:</strong> <i>Responsabilidade Funcional</i><br />
        O <strong>TRABALHADOR</strong> compromete-se a cumprir com zelo e diligência todas as tarefas compatíveis com a sua qualificação profissional que lhe forem confiadas pela empresa.</p>

        <p style="margin-bottom: 11px;"><strong>Cláusula 14.ª:</strong> <i>Devolução de Bens e Responsabilidade Civil</i><br />
        Findo o presente contrato, seja qual for o motivo, o trabalhador obriga-se a devolver todos os equipamentos, documentos e instrumentos de trabalho pertencentes à empresa.</p>

        <p style="margin-bottom: 18px;"><strong>Cláusula 15.ª:</strong> <i>Legislação Subsidiária e Foro</i><br />
        Tudo o que for omisso no presente contrato será regido pela Lei Geral do Trabalho (Lei 12/23). Em caso de litígio emergente da sua interpretação ou execução, é competente o Tribunal da Comarca correspondente à sede da empresa.</p>

        <div style="display: flex; justify-content: space-between; gap: 36px; margin-top: 38px; page-break-inside: avoid;">
          <div style="flex: 1; text-align: center;">
            <div style="border-bottom: 1px solid #3f3f46; height: 34px; margin-bottom: 6px;"></div>
            <div style="font-weight: 700; font-size: 10px; text-transform: uppercase;">O Trabalhador</div>
            <div style="font-size: 9.5px; color: #52525b;">${empName}</div>
          </div>
          <div style="flex: 1; text-align: center;">
            <div style="border-bottom: 1px solid #3f3f46; height: 34px; margin-bottom: 6px;"></div>
            <div style="font-weight: 700; font-size: 10px; text-transform: uppercase;">O Empregador</div>
            <div style="font-size: 9.5px; color: #52525b;">${baseCompany}</div>
          </div>
        </div>

        <p style="text-align: right; margin-top: 26px; font-size: 10.5px;">Luanda, ______ de _______________________ de ${new Date().getFullYear()}</p>
      </div>
    `;
  };

  const handlePrintContractOnly = () => {
    const html = editorRef.current?.innerHTML || '';
    const win = window.open('', '_blank');
    if (!win) return;
    win.document.write(`
      <html>
        <head>
          <title>Contrato de Trabalho - ${employee?.name || contract?.employee_name || 'Colaborador'}</title>
          <style>
            @page { size: A4 portrait; margin: 16mm 18mm; }
            * { box-sizing: border-box !important; max-width: 100% !important; overflow-wrap: break-word !important; word-break: break-word !important; }
            body { font-family: 'Inter', Arial, sans-serif; color: #18181b; margin: 0; padding: 0; font-size: 11px; line-height: 1.65; }
            p, div, span { max-width: 100%; overflow-wrap: break-word; word-break: break-word; }
          </style>
        </head>
        <body onload="window.print(); window.close();">
          ${html}
        </body>
      </html>
    `);
    win.document.close();
  };

  useEffect(() => {
    if (isEditing && contract?.content && editorRef.current) {
      editorRef.current.innerHTML = contract.content;
    } else if (!isManualEdit && editorRef.current) {
      editorRef.current.innerHTML = getTemplateContent();
    }
  }, [startDate, duration, experimentalDays, noticeDays, salary, repName, repDocType, repDocNum, repNationality, repRole, selectedType, isEditing]);

  const execCommand = (command: string, value: string = '') => {
    document.execCommand(command, false, value);
    setIsManualEdit(true);
  };

  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    if (isSaving) return;
    if (employee?.status === 'dismissed') {
      alert('Colaborador demitido (modo somente leitura): não é possível emitir ou alterar contratos.');
      return;
    }
    const htmlContent = editorRef.current?.innerHTML || '';
    const payload = {
      id: contract?.id || null,
      employee_id: employee?.id || contract?.employee_id,
      employee_name: employee?.name || contract?.employee_name,
      employee_role: employee?.role || contract?.employee_role,
      contract_type: selectedType,
      start_date: startDate,
      duration_months: duration,
      experimental_days: experimentalDays,
      notice_days: noticeDays,
      salary: salary,
      representative_name: repName,
      representative_doc_type: repDocType,
      representative_doc_number: repDocNum,
      representative_nationality: repNationality,
      representative_role: repRole,
      content: htmlContent,
      status: 'active'
    };

    try {
      if (!user?.empresa_id) {
        alert('Erro: Empresa não identificada.');
        return;
      }
      setIsSaving(true);
      await contractService.saveContract(user.empresa_id, payload);
      if (onSuccess) onSuccess();
      onClose();
    } catch (e: any) {
      console.error('Error saving contract info:', e);
      alert(e?.message || 'Erro de ligação ao servidor.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className={inlinePage ? "w-full animate-fade-in" : "fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-fade-in"}>
      <div className={inlinePage ? "bg-white border border-zinc-200 w-full flex flex-col overflow-hidden leading-normal" : "bg-white border border-zinc-300 w-full max-w-6xl max-h-[95vh] flex flex-col shadow-xl overflow-hidden leading-normal"}>
        
        {/* Header */}
        <div className={inlinePage ? "bg-white border-b border-zinc-200 px-5 py-3 flex justify-between items-center" : "bg-[#003366] text-white px-5 py-3.5 flex justify-between items-center"}>
          <div className="flex items-center gap-3">
            <FileSignature size={18} className={inlinePage ? "text-[#003366]" : "text-white"} />
            <div>
              <h2 className={inlinePage ? "text-xs font-bold uppercase tracking-wider text-[#003366]" : "text-xs font-bold uppercase tracking-wider"}>
                {isEditing ? `Editar Contrato — ${contract?.employee_name}` : `Emitir Contrato — ${employee?.name || 'Colaborador'}`}
              </h2>
              <p className={inlinePage ? "text-[10.5px] text-zinc-500" : "text-[10.5px] text-white/75"}>Vínculos Laborais • Lei Geral do Trabalho (Lei 12/23)</p>
            </div>
          </div>
          <button onClick={onClose} className={inlinePage ? "px-3 py-1 border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-700 text-[10px] font-bold uppercase flex items-center gap-1 transition-colors cursor-pointer" : "p-1.5 hover:bg-white/10 text-white transition-colors cursor-pointer"}>
            <X size={15} />
            {inlinePage && <span>Voltar</span>}
          </button>
        </div>

        {/* Form panel */}
        <div className={inlinePage ? "p-4 space-y-4 bg-zinc-50/30" : "flex-1 overflow-y-auto p-5 space-y-5 bg-zinc-50/40"}>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            
            {/* LGT Settings Panel */}
            <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-4 bg-white border border-zinc-200 p-4">
              
              {/* INTERVENIENTES */}
              <div className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-[#003366] border-b border-zinc-100 pb-2 flex items-center gap-2">
                  <span className="w-1.5 h-3 bg-[#003366] block"></span>
                  Intervenientes
                </h3>
                
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[9px] font-black text-zinc-400 uppercase tracking-wider">Data Inicio Contrato</label>
                    <input 
                      type="date" 
                      className="w-full border border-zinc-200 p-2 text-xs font-bold uppercase tracking-wider bg-[#fafafa] placeholder-zinc-400 focus:bg-white transition-all focus:border-[#003366] duration-200"
                      value={startDate} 
                      onChange={(e) => setStartDate(e.target.value)} 
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9px] font-black text-zinc-400 uppercase tracking-wider">Duração Contrato (meses)</label>
                    <input 
                      type="number" 
                      className="w-full border border-zinc-200 p-2 text-xs font-bold bg-[#fafafa] placeholder-zinc-400 focus:bg-white transition-all focus:border-[#003366] duration-200"
                      value={duration} 
                      onChange={(e) => setDuration(e.target.value !== '' ? Number(e.target.value) : '')} 
                      placeholder="0"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[9px] font-black text-zinc-400 uppercase tracking-wider">Dia de Experiencia (dias)</label>
                    <input 
                      type="number" 
                      className="w-full border border-zinc-200 p-2 text-xs font-bold bg-[#fafafa] placeholder-zinc-400 focus:bg-white transition-all focus:border-[#003366] duration-200"
                      value={experimentalDays} 
                      onChange={(e) => setExperimentalDays(e.target.value !== '' ? Number(e.target.value) : '')} 
                      placeholder="30"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9px] font-black text-zinc-400 uppercase tracking-wider">Pré-Aviso (dias)</label>
                    <input 
                      type="number" 
                      className="w-full border border-zinc-200 p-2 text-xs font-bold bg-[#fafafa] placeholder-zinc-400 focus:bg-white transition-all focus:border-[#003366] duration-200"
                      value={noticeDays} 
                      onChange={(e) => setNoticeDays(e.target.value !== '' ? Number(e.target.value) : '')} 
                      placeholder="30"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] font-black text-zinc-400 uppercase tracking-wider">Salário Mensal</label>
                  <input 
                    type="number" 
                    className="w-full border border-zinc-200 p-2 text-xs font-bold text-[#003366] bg-[#fafafa] placeholder-zinc-400 focus:bg-white transition-all focus:border-[#003366] duration-200"
                    value={salary} 
                    onChange={(e) => setSalary(e.target.value !== '' ? Number(e.target.value) : '')} 
                    placeholder="100000.00"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[9px] font-black text-zinc-400 uppercase tracking-wider">Nome do Responsável (Empresa)</label>
                  <input 
                    type="text" 
                    className="w-full border border-zinc-200 p-2 text-xs font-bold uppercase bg-[#fafafa] placeholder-zinc-400 focus:bg-white transition-all focus:border-[#003366] duration-200"
                    value={repName} 
                    onChange={(e) => setRepName(e.target.value)} 
                    placeholder="Xxx"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[9px] font-black text-zinc-400 uppercase tracking-wider">Documento de Identificação</label>
                    <select 
                      className="w-full border border-zinc-200 p-2 text-xs font-bold uppercase bg-white focus:outline-none focus:border-[#003366]"
                      value={repDocType} 
                      onChange={(e) => setRepDocType(e.target.value)}
                    >
                      <option value="Bilhete de Identidade">Bilhete de Identidade</option>
                      <option value="Passaporte">Passaporte</option>
                      <option value="Cartão de Residente">Cartão de Residente</option>
                      <option value="Cédula">Cédula</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9px] font-black text-zinc-400 uppercase tracking-wider">Número do Documento</label>
                    <input 
                      type="text" 
                      className="w-full border border-zinc-200 p-2 text-xs font-bold uppercase bg-[#fafafa] placeholder-zinc-400 focus:bg-white transition-all focus:border-[#003366] duration-200"
                      value={repDocNum} 
                      onChange={(e) => setRepDocNum(e.target.value)} 
                      placeholder="Dd"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-[9px] font-black text-zinc-400 uppercase tracking-wider">Nacionalidade do Responsável</label>
                    <input 
                      type="text" 
                      className="w-full border border-zinc-200 p-2 text-xs font-bold uppercase bg-[#fafafa] placeholder-zinc-400 focus:bg-white transition-all focus:border-[#003366] duration-200"
                      value={repNationality} 
                      onChange={(e) => setRepNationality(e.target.value)} 
                      placeholder="Ddd"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[9px] font-black text-zinc-400 uppercase tracking-wider">Cargo do Responsável</label>
                    <input 
                      type="text" 
                      className="w-full border border-zinc-200 p-2 text-xs font-bold uppercase bg-[#fafafa] placeholder-zinc-400 focus:bg-white transition-all focus:border-[#003366] duration-200"
                      value={repRole} 
                      onChange={(e) => setRepRole(e.target.value)} 
                      placeholder="Dddd"
                    />
                  </div>
                </div>
              </div>

              {/* TIPO DE CONTRATO */}
              <div className="space-y-4">
                <h3 className="text-xs font-black uppercase tracking-wider text-[#003366] border-b border-zinc-100 pb-2 flex items-center gap-2">
                  <span className="w-1.5 h-3 bg-[#003366] block"></span>
                  Selecção do Tipo de Contrato
                </h3>
                <div className="space-y-1.5 max-h-[170px] overflow-y-auto pr-2 divide-y divide-zinc-100">
                  {CONTRACT_TYPES.map((type, idx) => (
                    <label key={idx} className="flex items-center gap-3 py-1.5 cursor-pointer hover:bg-zinc-50 select-none text-xs">
                      <input 
                        type="radio" 
                        name="contract_type_group" 
                        className="w-4 h-4 text-[#003366] focus:ring-[#003366]"
                        checked={selectedType === type}
                        onChange={() => {
                          setSelectedType(type);
                          if (type === "Contrato por Tempo Indeterminado") {
                            setDuration(0);
                          } else if (duration === 0) {
                            setDuration(12);
                          }
                        }}
                      />
                      <span className={`font-bold uppercase tracking-tight ${selectedType === type ? 'text-[#003366]' : 'text-zinc-600 font-bold'}`}>{type}</span>
                    </label>
                  ))}
                </div>
              </div>
              
              {/* DADOS DO FUNCIONÁRIO (READ-ONLY) */}
              <div className="space-y-4 col-span-1 md:col-span-2 mt-4 pt-4 border-t border-zinc-200">
                <h3 className="text-xs font-black uppercase tracking-wider text-zinc-500 flex items-center gap-2">
                  <span className="w-1.5 h-3 bg-zinc-300 block"></span>
                  Dados do Trabalhador
                </h3>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-[10px] font-bold text-zinc-600 capitalize">
                  <div>
                    <span className="block text-[9px] text-zinc-400 uppercase tracking-widest font-black">Nome</span>
                    {employee?.name || '---'}
                  </div>
                  <div>
                    <span className="block text-[9px] text-zinc-400 uppercase tracking-widest font-black">Cargo</span>
                    {employee?.role || '---'}
                  </div>
                  <div>
                    <span className="block text-[9px] text-zinc-400 uppercase tracking-widest font-black">BI</span>
                    {employee?.bi || '---'}
                  </div>
                  <div>
                    <span className="block text-[9px] text-zinc-400 uppercase tracking-widest font-black">Estado Civil</span>
                    {employee?.marital_status || '---'}
                  </div>
                </div>
              </div>

            </div>

            {/* DESCRIPTION ADVICE BOX - 4 columns */}
            <div className="lg:col-span-4 bg-white border border-zinc-200 p-6 shadow-sm space-y-4 h-full">
              <h3 className="text-xs font-black uppercase tracking-wider text-[#003366] border-b border-zinc-100 pb-2 flex items-center gap-2">
                <span className="w-1.5 h-3 bg-[#003366] block"></span>
                Descrição
              </h3>
              
              <div className="bg-zinc-50 border border-zinc-100 p-4 space-y-4">
                <div>
                  <h4 className="text-[10px] font-black text-zinc-600 uppercase tracking-widest mb-1.5">Período experimental:</h4>
                  <div className="space-y-1 font-mono text-[9px] text-zinc-500">
                    <p className="border-b border-zinc-200 pb-1">{"<=60 dias --- Trabalhadores"}</p>
                    <p className="border-b border-zinc-200 pb-1">{"<=120 / 180 dias para funções de direcção."}</p>
                    <p className="font-bold text-[#003366] pt-1">{experimentalDays || 0} dias.</p>
                  </div>
                </div>

                <div className="pt-4 border-t border-zinc-200">
                  <h4 className="text-[10px] font-black text-zinc-600 uppercase tracking-widest mb-1.5">Aviso prévio:</h4>
                  <div className="space-y-1 font-mono text-[9px] text-zinc-500">
                    <p className="pt-1">{noticeDays || 0} dias.</p>
                    {selectedType === "Contrato por Tempo Indeterminado" ? (
                      <p className="mt-2 text-zinc-400">Duração por tempo indeterminado.</p>
                    ) : (
                      <p className="mt-2 text-zinc-400">Duração: {duration || 0} meses.</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="text-[10px] text-zinc-400 uppercase font-black tracking-widest pt-2">
                <p>✓ Legislação vinculada: LGT Lei 12/23</p>
              </div>
            </div>

          </div>

          {/* DOCUMENT EDITOR SECTION */}
          <div className="bg-white border border-zinc-200 p-4 shadow-xs space-y-3">
            <style>{`
              #contract-editor-sheet,
              #contract-editor-sheet * {
                max-width: 100% !important;
                box-sizing: border-box !important;
                overflow-wrap: anywhere !important;
                word-wrap: break-word !important;
                word-break: break-word !important;
              }
              #contract-editor-sheet p,
              #contract-editor-sheet li,
              #contract-editor-sheet div {
                white-space: normal !important;
              }
            `}</style>
            <div className="flex flex-wrap justify-between items-center gap-2 border-b border-zinc-200 pb-3">
              <span className="text-xs font-black uppercase tracking-widest text-[#003366] flex items-center gap-2">
                <FileText size={16} /> Contrato de Trabalho (Pré-visualização A4 ajustada)
              </span>
              
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrintContractOnly}
                  className="px-3 py-1 bg-[#003366] hover:bg-[#002244] text-white text-[10px] font-bold uppercase flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer size={12} /> Imprimir Contrato
                </button>
                <button
                  type="button"
                  onClick={() => exportToPDF('contract-editor-sheet', `Contrato_${(employee?.name || contract?.employee_name || 'Colaborador').replace(/\s+/g, '_')}.pdf`)}
                  className="px-3 py-1 bg-zinc-800 hover:bg-black text-white text-[10px] font-bold uppercase flex items-center gap-1.5 cursor-pointer"
                >
                  <FileDown size={12} /> Baixar PDF
                </button>
              </div>
            </div>

            {/* Editor formatting toolbar */}
            <div className="flex flex-wrap gap-1.5 p-2 bg-zinc-50 border border-zinc-200">
              <button onClick={() => execCommand('undo')} type="button" className="p-1.5 hover:bg-zinc-200" title="Desfazer"><Undo2 size={14} /></button>
              <button onClick={() => execCommand('redo')} type="button" className="p-1.5 hover:bg-zinc-200" title="Refazer"><Redo2 size={14} /></button>
              <div className="h-6 w-px bg-zinc-300 mx-1"></div>
              
              <button onClick={() => execCommand('bold')} type="button" className="p-1.5 hover:bg-zinc-200 font-bold" title="Negrito"><Bold size={14} /></button>
              <button onClick={() => execCommand('italic')} type="button" className="p-1.5 hover:bg-zinc-200 italic" title="Itálico"><Italic size={14} /></button>
              <div className="h-6 w-px bg-zinc-300 mx-1"></div>
              
              <button onClick={() => execCommand('justifyLeft')} type="button" className="p-1.5 hover:bg-zinc-200" title="Alinhar à Esquerda"><AlignLeft size={14} /></button>
              <button onClick={() => execCommand('justifyCenter')} type="button" className="p-1.5 hover:bg-zinc-200" title="Centralizar"><AlignCenter size={14} /></button>
              <button onClick={() => execCommand('justifyRight')} type="button" className="p-1.5 hover:bg-zinc-200" title="Alinhar à Direita"><AlignRight size={14} /></button>
              <button onClick={() => execCommand('justifyFull')} type="button" className="p-1.5 hover:bg-zinc-200" title="Justificado"><AlignJustify size={14} /></button>
              <div className="h-6 w-px bg-zinc-300 mx-1"></div>
              
              <button onClick={() => execCommand('insertUnorderedList')} type="button" className="p-1.5 hover:bg-zinc-200" title="Lista Pendente"><List size={14} /></button>
              <button onClick={() => execCommand('insertOrderedList')} type="button" className="p-1.5 hover:bg-zinc-200" title="Lista Ordenada"><ListOrdered size={14} /></button>

              <div className="ml-auto">
                <button 
                  onClick={() => {
                    setIsManualEdit(false);
                    if (editorRef.current) editorRef.current.innerHTML = getTemplateContent();
                  }}
                  type="button" 
                  className="px-3 py-1 bg-zinc-800 text-white rounded-none hover:bg-black font-black text-[9px] uppercase tracking-widest transition-colors"
                >
                  ↻ Carregar Grelha Original
                </button>
              </div>
            </div>

            {/* Editable Content Frame - responsive A4 container with strict word wrap */}
            <div className="bg-zinc-100 p-3 sm:p-6 flex justify-center max-h-[650px] overflow-y-auto overflow-x-hidden border border-zinc-200">
              <div
                id="contract-editor-sheet"
                ref={editorRef}
                contentEditable
                onInput={() => setIsManualEdit(true)}
                className="w-full max-w-[794px] bg-white border border-zinc-300 shadow-sm outline-none text-zinc-800 px-6 sm:px-12 py-8 sm:py-10 min-h-[900px]"
                style={{
                  boxSizing: 'border-box',
                  fontFamily: '"Inter", sans-serif',
                  fontSize: '11.5px',
                  lineHeight: '1.65',
                  overflowWrap: 'anywhere',
                  wordBreak: 'break-word',
                  overflowX: 'hidden'
                }}
              />
            </div>
          </div>
        </div>

        {/* Action button bar */}
        <div className="bg-zinc-50 px-4 py-3 border-t border-zinc-200 flex justify-end gap-2.5 no-print">
          <button
            onClick={onClose}
            className="px-4 py-2 border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 font-bold text-[10px] uppercase tracking-wider transition-colors cursor-pointer"
          >
            Cancelar
          </button>

          <button
            onClick={handleSave}
            disabled={isSaving}
            className="px-5 py-2 bg-[#003366] text-white hover:bg-[#002244] disabled:bg-zinc-400 font-bold text-[10px] uppercase tracking-wider transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Check size={14} />
            {isSaving ? 'A guardar...' : 'Confirmar e Emitir Contrato'}
          </button>
        </div>

      </div>
    </div>
  );
};

export default ContractModal;
