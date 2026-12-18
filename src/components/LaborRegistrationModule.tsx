import React, { useState, useEffect, useCallback } from 'react';
import {
  FileText, Upload, Check, Trash2, Eye, Save, ShieldCheck,
  Building2, Lock, User as UserIcon, Printer, AlertCircle
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { employeeService } from '../services/employeeService';
import { toast } from 'react-hot-toast';
import { Employee } from '../types';

interface LaborRegistrationModuleProps {
  empresaId: string;
  companyData?: any;
  companyName?: string;
  companyNif?: string;
  employees: Employee[];
  selectedEmployee: Employee | null;
  onSelectEmployee: (emp: Employee | null) => void;
  onRefreshHRData?: () => void;
}

const DOC_CATEGORIES = [
  'BI / Passaporte',
  'Cartão de Residência',
  'Certificado de Habilitações',
  'Registo Criminal',
  'Atestado Médico',
  'Cartão de Beneficiário INSS',
  'Guia de Encaminhamento MAPTSS'
];

export const LaborRegistrationModule: React.FC<LaborRegistrationModuleProps> = ({
  empresaId,
  companyData,
  companyName,
  companyNif,
  employees,
  selectedEmployee,
  onSelectEmployee,
  onRefreshHRData
}) => {
  const activeOrFirst = selectedEmployee || (employees || []).find(e => e.status !== 'dismissed') || (employees || [])[0] || null;
  const currentEmp = activeOrFirst
    ? (employees || []).find(e => String(e.id) === String(activeOrFirst.id)) || activeOrFirst
    : null;
  const isDismissed = currentEmp ? (currentEmp.status === 'dismissed' || currentEmp.status === 'inactive') : false;

  const [inssNumber, setInssNumber] = useState('');
  const [inssRegDate, setInssRegDate] = useState(new Date().toISOString().split('T')[0]);
  const [inssStatus, setInssStatus] = useState<'Inscrito Regularmente' | 'Em Curso' | 'Pendente' | 'Isento'>('Inscrito Regularmente');
  const [maptssNumber, setMaptssNumber] = useState('');
  const [maptssGuia, setMaptssGuia] = useState('');
  const [maptssStatus, setMaptssStatus] = useState<'Em Conformidade' | 'Aguardar Validação' | 'Pendente'>('Em Conformidade');

  const [uploadedDocs, setUploadedDocs] = useState<any[]>([]);
  const [docCategory, setDocCategory] = useState(DOC_CATEGORIES[0]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadLaborData = useCallback(async (emp: Employee | null) => {
    if (!emp || !empresaId) {
      setUploadedDocs([]);
      return;
    }
    setInssNumber(emp.inss_number || '');
    setInssRegDate((emp.hired_at || new Date().toISOString()).split('T')[0]);
    setMaptssNumber('');
    setMaptssGuia('');

    try {
      const { data: rows } = await supabase
        .from('documentos_empresa')
        .select('*')
        .eq('empresa_id', empresaId)
        .in('tipo', ['labor_registration_info', 'labor_registration_doc'])
        .eq('ativo', true)
        .order('created_at', { ascending: false });

      const empIdStr = String(emp.id);
      const docs: any[] = [];
      let loadedInfo: any = null;

      for (const r of (rows || [])) {
        try {
          const parsed = JSON.parse(r.descricao || '{}');
          if (String(parsed.employee_id || r.titulo_documento) !== empIdStr) continue;
          if (r.tipo === 'labor_registration_info' && !loadedInfo) {
            loadedInfo = parsed;
          } else if (r.tipo === 'labor_registration_doc') {
            docs.push({ ...parsed, id: r.id, created_at: r.created_at });
          }
        } catch {}
      }

      if (loadedInfo) {
        if (loadedInfo.inss_number) setInssNumber(loadedInfo.inss_number);
        if (loadedInfo.inss_date) setInssRegDate(loadedInfo.inss_date);
        if (loadedInfo.inss_status) setInssStatus(loadedInfo.inss_status);
        if (loadedInfo.maptss_number !== undefined) setMaptssNumber(loadedInfo.maptss_number);
        if (loadedInfo.maptss_guia !== undefined) setMaptssGuia(loadedInfo.maptss_guia);
        if (loadedInfo.maptss_status) setMaptssStatus(loadedInfo.maptss_status);
      }
      setUploadedDocs(docs);
    } catch (err) {
      console.error('[LaborRegistration] Erro ao carregar dados:', err);
    }
  }, [empresaId]);

  useEffect(() => {
    loadLaborData(currentEmp);
  }, [currentEmp?.id, loadLaborData]);

  const handleSaveRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentEmp || !empresaId) return toast.error('Seleccione um colaborador.');
    if (isDismissed) return toast.error('Colaborador demitido: modo somente leitura.');
    if (saving) return;

    setSaving(true);
    try {
      // 1. Actualizar nº de INSS na tabela colaboradores
      await employeeService.updateEmployee(currentEmp.id, {
        empresa_id: empresaId,
        inss_number: inssNumber.trim() || null
      } as any);

      // 2. Guardar ou actualizar registo INSS / MAPTSS em documentos_empresa
      const infoPayload = {
        employee_id: String(currentEmp.id),
        employee_name: currentEmp.name,
        inss_number: inssNumber.trim(),
        inss_date: inssRegDate,
        inss_status: inssStatus,
        maptss_number: maptssNumber.trim(),
        maptss_guia: maptssGuia.trim(),
        maptss_status: maptssStatus
      };

      const { data: existingInfo } = await supabase
        .from('documentos_empresa')
        .select('id')
        .eq('empresa_id', empresaId)
        .eq('tipo', 'labor_registration_info')
        .eq('titulo_documento', String(currentEmp.id))
        .limit(1);

      if (Array.isArray(existingInfo) && existingInfo[0]?.id) {
        await supabase
          .from('documentos_empresa')
          .update({
            nome: `Inscrição Laboral - ${currentEmp.name}`,
            descricao: JSON.stringify(infoPayload),
            data_emissao: inssRegDate
          })
          .eq('id', existingInfo[0].id);
      } else {
        await supabase.from('documentos_empresa').insert([{
          empresa_id: empresaId,
          tipo: 'labor_registration_info',
          titulo_documento: String(currentEmp.id),
          nome: `Inscrição Laboral - ${currentEmp.name}`,
          descricao: JSON.stringify(infoPayload),
          data_emissao: inssRegDate,
          ativo: true
        }]);
      }

      toast.success('Registo e inscrição laboral gravados no banco de dados!');
      if (onRefreshHRData) onRefreshHRData();
      await loadLaborData(currentEmp);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao gravar inscrição laboral.');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadDocument = async (file: File, categoryName: string) => {
    if (!currentEmp || !empresaId) return toast.error('Seleccione um colaborador.');
    if (isDismissed) return toast.error('Colaborador demitido: não é possível carregar documentos.');
    if (uploading) return;

    setUploading(true);
    try {
      const cleanName = file.name.replace(/[^a-zA-Z0-9_.-]/g, '_');
      const path = `${empresaId}/rh-inscricao/${currentEmp.id}/${Date.now()}_${cleanName}`;
      let publicUrl = '';

      try {
        const { error: upErr } = await supabase.storage.from('empresa-documentos').upload(path, file, { upsert: true });
        if (!upErr) {
          const { data: uData } = supabase.storage.from('empresa-documentos').getPublicUrl(path);
          if (uData?.publicUrl) publicUrl = uData.publicUrl;
        }
      } catch {}

      if (!publicUrl) {
        const { error: mediaErr } = await supabase.storage.from('media').upload(path, file, { upsert: true });
        if (!mediaErr) {
          const { data: mData } = supabase.storage.from('media').getPublicUrl(path);
          if (mData?.publicUrl) publicUrl = mData.publicUrl;
        }
      }

      if (!publicUrl && file.size <= 1500000) {
        publicUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(String(reader.result || ''));
          reader.readAsDataURL(file);
        });
      }

      if (!publicUrl) {
        throw new Error('Não foi possível armazenar o ficheiro. Verifique a dimensão (máx. 1,5 MB) ou ligação.');
      }

      const docMeta = {
        employee_id: String(currentEmp.id),
        employee_name: currentEmp.name,
        doc_category: categoryName,
        file_name: file.name,
        file_size: file.size,
        file_url: publicUrl
      };

      const { error: dbErr } = await supabase.from('documentos_empresa').insert([{
        empresa_id: empresaId,
        tipo: 'labor_registration_doc',
        titulo_documento: String(currentEmp.id),
        nome: `${categoryName} - ${file.name}`,
        descricao: JSON.stringify(docMeta),
        arquivo_url: publicUrl,
        data_emissao: new Date().toISOString().split('T')[0],
        ativo: true
      }]);

      if (dbErr) throw dbErr;
      toast.success(`Documento "${categoryName}" carregado e guardado!`);
      await loadLaborData(currentEmp);
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao carregar documento.');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteDoc = async (docId: string | number) => {
    if (isDismissed) return toast.error('Colaborador demitido: modo somente leitura.');
    if (!confirm('Remover este documento do processo laboral?')) return;
    try {
      const { error } = await supabase
        .from('documentos_empresa')
        .delete()
        .eq('id', docId)
        .eq('empresa_id', empresaId);
      if (error) throw error;
      setUploadedDocs(prev => prev.filter(d => String(d.id) !== String(docId)));
      toast.success('Documento removido.');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao remover documento.');
    }
  };

  const handlePrintRegistration = () => {
    if (!currentEmp) return;
    const win = window.open('', '_blank');
    if (!win) return;
    const resolvedComp = companyData?.nome_empresa || companyData?.name || companyName || 'Empresa';
    const resolvedNif = companyData?.nif || companyNif || '---';
    const docListHtml = uploadedDocs.map(d => `<li>${d.doc_category}: ${d.file_name}</li>`).join('');
    win.document.write(`
      <html><head><title>Inscrição Laboral - ${currentEmp.name}</title>
      <style>@page{size:A4 portrait;margin:18mm;}body{font-family:Arial,sans-serif;font-size:11px;color:#18181b;line-height:1.6;}h2{color:#003366;border-bottom:2px solid #003366;padding-bottom:6px;margin-bottom:14px;}.box{border:1px solid #d4d4d8;padding:12px;margin-bottom:12px;}</style>
      </head><body onload="window.print();">
        <h2>REGISTO E INSCRIÇÃO LABORAL (INSS / MAPTSS)</h2>
        <p><strong>Entidade Empregadora:</strong> ${resolvedComp} • <strong>NIF:</strong> ${resolvedNif}</p>
        <p><strong>Colaborador:</strong> ${currentEmp.name} • <strong>Cargo:</strong> ${currentEmp.role || '---'} • <strong>BI/NIF:</strong> ${currentEmp.bi || '---'} / ${currentEmp.nif || '---'}</p>
        <div class="box">
          <strong>Segurança Social (INSS)</strong><br/>
          Número de Inscrição: ${inssNumber || 'Não atribuído'}<br/>
          Data de Inscrição: ${inssRegDate || '---'}<br/>
          Estado: ${inssStatus}
        </div>
        <div class="box">
          <strong>Centro de Emprego (MAPTSS)</strong><br/>
          Nº de Cadastro Laboral: ${maptssNumber || 'Não atribuído'}<br/>
          Guia de Encaminhamento: ${maptssGuia || '---'}<br/>
          Estado: ${maptssStatus}
        </div>
        <div class="box">
          <strong>Documentação Anexada (${uploadedDocs.length})</strong>
          <ul>${docListHtml || '<li>Sem documentos anexados.</li>'}</ul>
        </div>
      </body></html>
    `);
    win.document.close();
  };

  return (
    <div className="space-y-4">
      {/* Header compacto */}
      <div className="bg-white border border-zinc-200 px-5 py-3.5 flex flex-wrap justify-between items-center gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#003366] uppercase tracking-wider">Registo e Inscrição Laboral</h2>
          <p className="text-[11px] text-zinc-500">Conformidade INSS, MAPTSS e arquivo documental conectado ao banco de dados</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={currentEmp ? String(currentEmp.id) : ''}
            onChange={(e) => {
              const found = (employees || []).find(emp => String(emp.id) === e.target.value) || null;
              onSelectEmployee(found);
            }}
            className="border border-zinc-300 px-3 py-1.5 text-xs font-bold text-[#003366] bg-zinc-50 focus:outline-none focus:border-[#003366] min-w-[230px]"
          >
            {(employees || []).map(emp => (
              <option key={emp.id} value={String(emp.id)}>
                {emp.name} — {emp.status === 'dismissed' ? '(Demitido)' : emp.role}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handlePrintRegistration}
            disabled={!currentEmp}
            className="border border-zinc-300 text-zinc-700 hover:bg-zinc-50 px-3 py-1.5 text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
          >
            <Printer size={12} /> Imprimir Comprovativo
          </button>
        </div>
      </div>

      {isDismissed && (
        <div className="bg-red-50 border border-red-200 px-4 py-2.5 flex items-center gap-2 text-xs text-red-700 font-semibold">
          <Lock size={14} /> Colaborador demitido: consulta permitida em modo somente leitura. Registos e uploads bloqueados.
        </div>
      )}

      {/* Formulário INSS & MAPTSS */}
      <form onSubmit={handleSaveRegistration} className="bg-white border border-zinc-200 p-5 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Bloco INSS */}
          <div className="border border-zinc-200 bg-zinc-50/50 p-4 space-y-3">
            <h3 className="text-xs font-bold text-[#003366] uppercase border-b border-zinc-200 pb-2 flex items-center gap-2">
              <ShieldCheck size={14} className="text-[#F27D26]" /> Segurança Social (INSS)
            </h3>
            <div>
              <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">Número de Inscrição INSS</label>
              <input
                type="text"
                disabled={isDismissed}
                value={inssNumber}
                onChange={e => setInssNumber(e.target.value)}
                placeholder="Ex: 123456789"
                className="w-full bg-white border border-zinc-300 px-3 py-1.5 text-xs font-semibold focus:outline-none focus:border-[#003366] disabled:bg-zinc-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">Data de Inscrição</label>
                <input
                  type="date"
                  disabled={isDismissed}
                  value={inssRegDate}
                  onChange={e => setInssRegDate(e.target.value)}
                  className="w-full bg-white border border-zinc-300 px-3 py-1.5 text-xs focus:outline-none focus:border-[#003366] disabled:bg-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">Estado INSS</label>
                <select
                  disabled={isDismissed}
                  value={inssStatus}
                  onChange={e => setInssStatus(e.target.value as any)}
                  className="w-full bg-white border border-zinc-300 px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:border-[#003366] disabled:bg-zinc-100"
                >
                  <option>Inscrito Regularmente</option>
                  <option>Em Curso</option>
                  <option>Pendente</option>
                  <option>Isento</option>
                </select>
              </div>
            </div>
          </div>

          {/* Bloco MAPTSS */}
          <div className="border border-zinc-200 bg-zinc-50/50 p-4 space-y-3">
            <h3 className="text-xs font-bold text-[#003366] uppercase border-b border-zinc-200 pb-2 flex items-center gap-2">
              <Building2 size={14} className="text-blue-600" /> Centro de Emprego (MAPTSS)
            </h3>
            <div>
              <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">Nº de Cadastro Laboral (MAPTSS)</label>
              <input
                type="text"
                disabled={isDismissed}
                value={maptssNumber}
                onChange={e => setMaptssNumber(e.target.value)}
                placeholder="Nº de registo no MAPTSS"
                className="w-full bg-white border border-zinc-300 px-3 py-1.5 text-xs font-semibold focus:outline-none focus:border-[#003366] disabled:bg-zinc-100"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">Guia de Encaminhamento</label>
                <input
                  type="text"
                  disabled={isDismissed}
                  value={maptssGuia}
                  onChange={e => setMaptssGuia(e.target.value)}
                  placeholder="Referência da guia"
                  className="w-full bg-white border border-zinc-300 px-3 py-1.5 text-xs focus:outline-none focus:border-[#003366] disabled:bg-zinc-100"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">Estado MAPTSS</label>
                <select
                  disabled={isDismissed}
                  value={maptssStatus}
                  onChange={e => setMaptssStatus(e.target.value as any)}
                  className="w-full bg-white border border-zinc-300 px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:border-[#003366] disabled:bg-zinc-100"
                >
                  <option>Em Conformidade</option>
                  <option>Aguardar Validação</option>
                  <option>Pendente</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {!isDismissed && (
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving || !currentEmp}
              className="bg-[#003366] hover:bg-[#002244] disabled:bg-zinc-400 text-white px-5 py-2 text-xs font-bold uppercase flex items-center gap-1.5 cursor-pointer"
            >
              <Save size={14} /> {saving ? 'A gravar...' : 'Guardar Dados de Inscrição'}
            </button>
          </div>
        )}
      </form>

      {/* Upload & Lista de Documentação Anexa */}
      <div className="bg-white border border-zinc-200 p-5 space-y-4">
        <div className="flex flex-wrap justify-between items-center gap-3 border-b border-zinc-200 pb-3">
          <div>
            <h4 className="text-xs font-bold text-[#003366] uppercase">Documentação Anexa ({uploadedDocs.length})</h4>
            <p className="text-[11px] text-zinc-500">Carregue os documentos legais do colaborador directamente para a base de dados</p>
          </div>

          {!isDismissed && currentEmp && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={docCategory}
                onChange={e => setDocCategory(e.target.value)}
                className="border border-zinc-300 px-2.5 py-1.5 text-xs bg-zinc-50 font-semibold text-zinc-700"
              >
                {DOC_CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
              </select>
              <label className={`px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-bold uppercase flex items-center gap-1.5 cursor-pointer ${uploading ? 'opacity-60 pointer-events-none' : ''}`}>
                <Upload size={13} /> {uploading ? 'A carregar...' : 'Carregar Documento'}
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadDocument(f, docCategory);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          )}
        </div>

        {/* Checklist rápida por categoria */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
          {DOC_CATEGORIES.slice(0, 5).map(cat => {
            const match = uploadedDocs.find(d => d.doc_category === cat);
            return (
              <div key={cat} className={`flex items-center justify-between p-2.5 border text-xs ${match ? 'bg-emerald-50/40 border-emerald-200' : 'bg-zinc-50 border-zinc-200'}`}>
                <span className="font-semibold text-zinc-700 truncate">{cat}</span>
                {match ? (
                  <Check size={14} className="text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle size={13} className="text-zinc-400 shrink-0" />
                )}
              </div>
            );
          })}
        </div>

        {/* Tabela de Documentos Carregados */}
        <div className="border border-zinc-200 overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-zinc-100 text-zinc-600 text-[10px] uppercase font-bold border-b border-zinc-200">
                <th className="px-3 py-2">Tipo de Documento</th>
                <th className="px-3 py-2">Nome do Ficheiro</th>
                <th className="px-3 py-2">Data</th>
                <th className="px-3 py-2 text-center">Acções</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {uploadedDocs.length === 0 ? (
                <tr><td colSpan={4} className="py-6 text-center text-zinc-400">Nenhum documento carregado para este colaborador.</td></tr>
              ) : uploadedDocs.map((doc, idx) => (
                <tr key={doc.id || idx} className="hover:bg-zinc-50">
                  <td className="px-3 py-2 font-bold text-[#003366]">{doc.doc_category}</td>
                  <td className="px-3 py-2 text-zinc-600">{doc.file_name}</td>
                  <td className="px-3 py-2 font-mono text-zinc-500">{String(doc.created_at || '').split('T')[0] || '---'}</td>
                  <td className="px-3 py-2 text-center">
                    <div className="flex justify-center gap-2">
                      {doc.file_url && (
                        <a
                          href={doc.file_url}
                          target="_blank"
                          rel="noreferrer"
                          className="p-1 text-[#003366] hover:bg-zinc-100"
                          title="Visualizar Documento"
                        >
                          <Eye size={13} />
                        </a>
                      )}
                      {!isDismissed && (
                        <button
                          type="button"
                          onClick={() => handleDeleteDoc(doc.id)}
                          className="p-1 text-red-600 hover:bg-red-50 cursor-pointer"
                          title="Apagar Documento"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
