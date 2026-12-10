import React, { useState } from 'react';
import {
  Shield, FolderKanban, Building2, Plus, Trash2, Edit2, Printer,
  FileSpreadsheet, FileText, Upload, CheckCircle2, Camera, RefreshCw, Search, X
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { fetchJson } from '../lib/fetchWithAuth';
import { toast } from 'react-hot-toast';
import {
  compressImageToDataUrl,
  exportSchoolExcel,
  exportSchoolPDF,
  printSchoolReportList,
  SchoolInstitutionInfo
} from '../utils/schoolExport';

export type ExtraSchoolTabId = 'seguranca' | 'projetos' | 'administracao';

interface SchoolExtraTabsProps {
  activeTab: ExtraSchoolTabId;
  eid: string;
  institution: SchoolInstitutionInfo;
  onInstitutionUpdated?: (updated: Partial<SchoolInstitutionInfo>) => void;
  extRows: any[];
  setExtRows: React.Dispatch<React.SetStateAction<any[]>>;
  professores: any[];
  turmas: any[];
  activeUser?: any;
  onReloadAll: () => Promise<void>;
}

export const SchoolExtraTabs: React.FC<SchoolExtraTabsProps> = ({
  activeTab,
  eid,
  institution,
  onInstitutionUpdated,
  extRows,
  setExtRows,
  professores,
  turmas,
  activeUser,
  onReloadAll,
}) => {
  const [saving, setSaving] = useState(false);
  const [searchQ, setSearchQ] = useState('');

  // Seguranças state
  const [secSubTab, setSecSubTab] = useState<'agentes' | 'rondas'>('agentes');
  const [showSecForm, setShowSecForm] = useState(false);
  const [editingSecId, setEditingSecId] = useState<string | null>(null);
  const [secForm, setSecForm] = useState({
    nome: '',
    bi: '',
    telefone: '',
    posto: 'Portão Principal',
    turno: 'Diurno (06h-18h)',
    empresa_vinculo: 'Interno',
    estado: 'Ativo',
    foto_url: '',
    observacoes: ''
  });
  const [rondaForm, setRondaForm] = useState({
    agente: '',
    data: new Date().toISOString().split('T')[0],
    hora: new Date().toTimeString().slice(0, 5),
    tipo: 'Controlo de Portaria',
    descricao: ''
  });

  // Projetos Escolares state
  const [projFilter, setProjFilter] = useState('Todos');
  const [showProjForm, setShowProjForm] = useState(false);
  const [editingProjId, setEditingProjId] = useState<string | null>(null);
  const [projForm, setProjForm] = useState({
    titulo: '',
    categoria: 'Projeto Pedagógico',
    responsavel: '',
    turmas: '',
    data_inicio: new Date().toISOString().split('T')[0],
    data_fim: '',
    local: 'Instituição Escolar',
    orcamento: '0',
    estado: 'Em Curso',
    imagem_url: '',
    objetivos: ''
  });

  // Área Administrativa state
  const [adminSubTab, setAdminSubTab] = useState<'identidade' | 'documentos' | 'patrimonio'>('identidade');
  const [instForm, setInstForm] = useState({
    nome_empresa: institution.nome || '',
    nif: institution.nif || '',
    telefone: institution.telefone || '',
    email: institution.email || '',
    endereco: institution.endereco || '',
    cor_primaria: institution.cor_primaria || '#003366',
    logo_url: institution.logo_url || ''
  });

  React.useEffect(() => {
    setInstForm({
      nome_empresa: institution.nome || '',
      nif: institution.nif || '',
      telefone: institution.telefone || '',
      email: institution.email || '',
      endereco: institution.endereco || '',
      cor_primaria: institution.cor_primaria || '#003366',
      logo_url: institution.logo_url || ''
    });
  }, [eid, institution.nome, institution.nif, institution.telefone, institution.email, institution.endereco, institution.cor_primaria, institution.logo_url]);
  const [adminDocForm, setAdminDocForm] = useState({
    categoria: 'Despacho / Circular',
    numero: '',
    titulo: '',
    data: new Date().toISOString().split('T')[0],
    responsavel: activeUser?.nome || activeUser?.email || 'Direcção',
    estado: 'Vigente',
    descricao: ''
  });
  const [patrimonioForm, setPatrimonioForm] = useState({
    codigo: '',
    nome: '',
    localizacao: 'Sala / Secretaria',
    quantidade: '1',
    estado: 'Bom Estado',
    valor_estimado: '0'
  });

  const byType = (tipo: string) => extRows.filter(r => r._tipo === tipo);

  const parseCreated = (row: any) => {
    let parsed: any = {};
    if (typeof row?.descricao === 'string' && row.descricao.trim().startsWith('{')) {
      try { parsed = JSON.parse(row.descricao); } catch { parsed = {}; }
    }
    return {
      ...parsed,
      id: row.id,
      empresa_id: row.empresa_id,
      _tipo: row.tipo,
      _titulo: row.titulo_documento || '',
      _nome: row.nome || '',
      _url: row.arquivo_url || row.url || parsed.foto_url || parsed.imagem_url || '',
      created_at: row.created_at
    };
  };

  const saveExt = async (tipo: string, payload: Record<string, any>, titulo: string, nome: string, editingId?: string | null) => {
    if (!eid) {
      toast.error('Empresa não identificada na sessão.');
      return false;
    }
    setSaving(true);
    try {
      const uid = activeUser?.id || activeUser?.user_id || '';
      const isUuid = typeof uid === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(uid.trim());
      const rowData: Record<string, any> = {
        empresa_id: eid,
        tipo,
        titulo_documento: titulo || nome,
        nome: nome || titulo,
        descricao: JSON.stringify(payload),
        data_emissao: payload.data || payload.data_inicio || new Date().toISOString().split('T')[0],
        arquivo_url: payload.foto_url || payload.imagem_url || null,
        ...(isUuid ? { criado_por: uid.trim() } : {}),
        ativo: true
      };

      let saved: any = null;
      if (editingId) {
        const { data, error } = await supabase
          .from('documentos_empresa')
          .update({ ...rowData, updated_at: new Date().toISOString() })
          .eq('id', editingId)
          .eq('empresa_id', eid)
          .select()
          .single();
        if (!error && data) {
          saved = data;
        } else {
          saved = await fetchJson(`/api/school/ext/${editingId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(rowData)
          });
        }
      } else {
        const { data, error } = await supabase
          .from('documentos_empresa')
          .insert([{ id: crypto.randomUUID(), ...rowData }])
          .select()
          .single();
        if (!error && data) {
          saved = data;
        } else {
          saved = await fetchJson('/api/school/ext', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(rowData)
          });
        }
      }

      if (saved) {
        const hydrated = parseCreated(saved);
        setExtRows(prev => editingId ? prev.map(x => x.id === editingId ? hydrated : x) : [hydrated, ...prev]);
        toast.success(editingId ? 'Actualizado no Supabase!' : 'Guardado com sucesso no Supabase!');
        return true;
      }
      return false;
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao guardar no banco de dados.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const deleteExt = async (id: string, label: string) => {
    if (!eid || !window.confirm(`Eliminar "${label}" do banco de dados?`)) return;
    try {
      const { error } = await supabase.from('documentos_empresa').delete().eq('id', id).eq('empresa_id', eid);
      if (error) {
        await fetchJson(`/api/school/ext/${id}`, { method: 'DELETE' });
      }
      setExtRows(prev => prev.filter(x => x.id !== id));
      toast.success('Registo eliminado do Supabase.');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao eliminar registo.');
    }
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // 1. SEGURANÇAS & PORTARIA ESCOLAR
  // ═══════════════════════════════════════════════════════════════════════════
  if (activeTab === 'seguranca') {
    const agentes = byType('escola_seguranca').filter(s => {
      const q = searchQ.toLowerCase().trim();
      return !q || (s.nome || '').toLowerCase().includes(q) || (s.posto || '').toLowerCase().includes(q) || (s.bi || '').toLowerCase().includes(q);
    });
    const rondas = byType('escola_ronda_seguranca');

    const secCols = ['Nº', 'Nome Completo', 'B.I.', 'Telefone', 'Posto / Portaria', 'Turno', 'Vínculo', 'Estado'];
    const secRows = agentes.map((s, i) => [
      i + 1, s.nome, s.bi || '—', s.telefone || '—', s.posto || 'Portão Principal', s.turno || 'Diurno', s.empresa_vinculo || 'Interno', s.estado || 'Ativo'
    ]);

    const handleSaveSec = async (e: React.FormEvent) => {
      e.preventDefault();
      const ok = await saveExt('escola_seguranca', secForm, secForm.posto, secForm.nome, editingSecId);
      if (ok) {
        setShowSecForm(false);
        setEditingSecId(null);
        setSecForm({ nome: '', bi: '', telefone: '', posto: 'Portão Principal', turno: 'Diurno (06h-18h)', empresa_vinculo: 'Interno', estado: 'Ativo', foto_url: '', observacoes: '' });
      }
    };

    const handleSaveRonda = async (e: React.FormEvent) => {
      e.preventDefault();
      const ok = await saveExt('escola_ronda_seguranca', rondaForm, rondaForm.tipo, rondaForm.agente || 'Portaria');
      if (ok) {
        setRondaForm({ agente: '', data: new Date().toISOString().split('T')[0], hora: new Date().toTimeString().slice(0, 5), tipo: 'Controlo de Portaria', descricao: '' });
      }
    };

    return (
      <div className="space-y-4">
        <div className="bg-white border border-zinc-200 p-4 flex flex-wrap justify-between items-center gap-3 rounded-xs shadow-xs">
          <div className="flex items-center gap-3">
            {institution.logo_url ? (
              <img src={institution.logo_url} alt="Logo" className="h-9 w-auto object-contain border border-zinc-200 p-0.5" />
            ) : (
              <div className="w-9 h-9 bg-slate-800 text-white flex items-center justify-center"><Shield size={18} /></div>
            )}
            <div>
              <h3 className="text-sm font-black text-slate-900 uppercase">Seguranças & Controlo de Portaria Escolar</h3>
              <p className="text-[11px] text-zinc-500">Registo de vigilantes, escalas, turnos e ocorrências de entrada/saída conectados ao Supabase</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => exportSchoolExcel('segurancas_escola', 'Segurancas', secCols, secRows)} className="px-3 py-1.5 bg-emerald-600 text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"><FileSpreadsheet size={12} /> Excel</button>
            <button onClick={() => exportSchoolPDF({ filename: 'segurancas_escola', title: 'Lista de Seguranças da Escola', institution, columns: secCols, rows: secRows })} className="px-3 py-1.5 bg-rose-600 text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"><FileText size={12} /> PDF</button>
            <button onClick={() => printSchoolReportList({ filename: 'segurancas_escola', title: 'Lista Oficial de Seguranças & Portaria', institution, columns: secCols, rows: secRows })} className="px-3 py-1.5 bg-[#003366] text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"><Printer size={12} /> Imprimir Lista</button>
            <button onClick={() => { setEditingSecId(null); setSecForm({ nome: '', bi: '', telefone: '', posto: 'Portão Principal', turno: 'Diurno (06h-18h)', empresa_vinculo: 'Interno', estado: 'Ativo', foto_url: '', observacoes: '' }); setShowSecForm(true); }} className="px-3 py-1.5 bg-slate-900 text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"><Plus size={12} /> Registar Segurança</button>
          </div>
        </div>

        <div className="flex flex-wrap justify-between items-center gap-3 bg-white border border-zinc-200 p-2.5">
          <div className="flex gap-1.5">
            <button onClick={() => setSecSubTab('agentes')} className={`px-3 py-1.5 text-[10px] font-bold uppercase cursor-pointer ${secSubTab === 'agentes' ? 'bg-[#003366] text-white' : 'bg-zinc-100 text-zinc-700'}`}>Agentes de Segurança ({agentes.length})</button>
            <button onClick={() => setSecSubTab('rondas')} className={`px-3 py-1.5 text-[10px] font-bold uppercase cursor-pointer ${secSubTab === 'rondas' ? 'bg-[#003366] text-white' : 'bg-zinc-100 text-zinc-700'}`}>Livro de Rondas & Portaria ({rondas.length})</button>
          </div>
          <div className="relative">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Pesquisar segurança ou posto..." className="pl-7 pr-3 py-1.5 border border-zinc-300 text-xs w-56 focus:outline-none focus:border-[#003366]" />
          </div>
        </div>

        {secSubTab === 'agentes' ? (
          <div className="bg-white border border-zinc-200 overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-[#003366] text-white text-[10px] font-black uppercase">
                  <th className="p-3">Agente / Segurança</th>
                  <th className="p-3">B.I.</th>
                  <th className="p-3">Telefone</th>
                  <th className="p-3">Posto / Portaria</th>
                  <th className="p-3">Turno</th>
                  <th className="p-3">Vínculo</th>
                  <th className="p-3 text-center">Estado</th>
                  <th className="p-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {agentes.length === 0 ? (
                  <tr><td colSpan={8} className="p-8 text-center text-zinc-400">Nenhum segurança registado no banco de dados.</td></tr>
                ) : agentes.map(s => (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <div className="flex items-center gap-2.5">
                        {s.foto_url ? (
                          <img src={s.foto_url} alt={s.nome} className="w-8 h-8 rounded-full object-cover border border-zinc-300" />
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 flex items-center justify-center font-bold text-[10px] border border-slate-300">{String(s.nome || 'SG').slice(0, 2).toUpperCase()}</div>
                        )}
                        <div>
                          <div className="font-bold text-slate-900">{s.nome}</div>
                          {s.observacoes && <div className="text-[10px] text-zinc-500">{s.observacoes}</div>}
                        </div>
                      </div>
                    </td>
                    <td className="p-3 font-mono">{s.bi || '—'}</td>
                    <td className="p-3 font-mono">{s.telefone || '—'}</td>
                    <td className="p-3 font-semibold text-[#003366]">{s.posto}</td>
                    <td className="p-3">{s.turno}</td>
                    <td className="p-3">{s.empresa_vinculo || 'Interno'}</td>
                    <td className="p-3 text-center">
                      <span className={`px-2 py-0.5 text-[10px] font-bold uppercase ${s.estado === 'Ativo' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'}`}>{s.estado || 'Ativo'}</span>
                    </td>
                    <td className="p-3 text-right">
                      <button onClick={() => { setEditingSecId(s.id); setSecForm({ nome: s.nome || '', bi: s.bi || '', telefone: s.telefone || '', posto: s.posto || 'Portão Principal', turno: s.turno || 'Diurno (06h-18h)', empresa_vinculo: s.empresa_vinculo || 'Interno', estado: s.estado || 'Ativo', foto_url: s.foto_url || '', observacoes: s.observacoes || '' }); setShowSecForm(true); }} className="p-1 text-zinc-500 hover:text-blue-900 mr-1 cursor-pointer"><Edit2 size={13} /></button>
                      <button onClick={() => deleteExt(s.id, s.nome)} className="p-1 text-zinc-500 hover:text-red-600 cursor-pointer"><Trash2 size={13} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="space-y-4">
            <form onSubmit={handleSaveRonda} className="bg-white border border-zinc-200 p-4 grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end text-xs">
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Segurança</label>
                <select required value={rondaForm.agente} onChange={e => setRondaForm(f => ({ ...f, agente: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                  <option value="">Selecionar...</option>
                  {agentes.map(a => <option key={a.id} value={a.nome}>{a.nome} ({a.posto})</option>)}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Tipo</label>
                <select value={rondaForm.tipo} onChange={e => setRondaForm(f => ({ ...f, tipo: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                  <option>Controlo de Portaria</option>
                  <option>Entrega de Turma</option>
                  <option>Visita Externa</option>
                  <option>Ocorrência de Segurança</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Data</label>
                <input type="date" value={rondaForm.data} onChange={e => setRondaForm(f => ({ ...f, data: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Registo / Ocorrência *</label>
                <input required value={rondaForm.descricao} onChange={e => setRondaForm(f => ({ ...f, descricao: e.target.value }))} placeholder="Detalhes da entrada/saída ou ronda..." className="w-full border border-zinc-300 px-2.5 py-1.5" />
              </div>
              <button type="submit" disabled={saving} className="bg-[#003366] text-white px-3 py-2 text-[10px] font-bold uppercase cursor-pointer">Registar Ronda</button>
            </form>
            <div className="bg-white border border-zinc-200 divide-y divide-zinc-200">
              {rondas.length === 0 ? <div className="p-6 text-center text-zinc-400 text-xs">Sem registos de portaria.</div> : rondas.map(r => (
                <div key={r.id} className="p-3 flex justify-between items-center text-xs">
                  <div>
                    <span className="font-bold text-[#003366] uppercase">{r.tipo}</span> • <span className="font-semibold">{r.agente}</span>
                    <div className="text-zinc-600 mt-0.5">{r.descricao}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[11px] text-zinc-400">{r.data} {r.hora}</span>
                    <button onClick={() => deleteExt(r.id, r.tipo)} className="text-red-500 cursor-pointer"><Trash2 size={13} /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {showSecForm && (
          <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
            <form onSubmit={handleSaveSec} className="bg-white border border-zinc-300 w-full max-w-lg shadow-2xl overflow-hidden">
              <div className="bg-[#003366] text-white px-4 py-3 flex justify-between items-center">
                <span className="text-xs font-bold uppercase">{editingSecId ? 'Editar Segurança' : 'Registar Segurança Escolar'}</span>
                <button type="button" onClick={() => setShowSecForm(false)}><X size={16} /></button>
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="sm:col-span-2 flex items-center gap-3 bg-slate-50 border border-slate-200 p-2.5">
                  {secForm.foto_url ? (
                    <img src={secForm.foto_url} alt="Foto" className="w-12 h-12 rounded-full object-cover border" />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-slate-200 flex items-center justify-center text-slate-500"><Camera size={18} /></div>
                  )}
                  <div className="flex-1">
                    <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Foto do Segurança</label>
                    <input type="file" accept="image/*" onChange={async e => {
                      const f = e.target.files?.[0];
                      if (f) {
                        const url = await compressImageToDataUrl(f, 300);
                        setSecForm(prev => ({ ...prev, foto_url: url }));
                      }
                    }} className="text-[11px]" />
                  </div>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Nome Completo *</label>
                  <input required value={secForm.nome} onChange={e => setSecForm(f => ({ ...f, nome: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">B.I. Número</label>
                  <input value={secForm.bi} onChange={e => setSecForm(f => ({ ...f, bi: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Telefone *</label>
                  <input required value={secForm.telefone} onChange={e => setSecForm(f => ({ ...f, telefone: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Posto / Portaria</label>
                  <input value={secForm.posto} onChange={e => setSecForm(f => ({ ...f, posto: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Turno</label>
                  <select value={secForm.turno} onChange={e => setSecForm(f => ({ ...f, turno: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                    <option>Diurno (06h-18h)</option>
                    <option>Noturno (18h-06h)</option>
                    <option>Rotativo (24h/48h)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Vínculo / Empresa</label>
                  <input value={secForm.empresa_vinculo} onChange={e => setSecForm(f => ({ ...f, empresa_vinculo: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Estado</label>
                  <select value={secForm.estado} onChange={e => setSecForm(f => ({ ...f, estado: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                    <option>Ativo</option>
                    <option>Férias</option>
                    <option>Inativo</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Observações / Escala</label>
                  <input value={secForm.observacoes} onChange={e => setSecForm(f => ({ ...f, observacoes: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
              </div>
              <div className="px-4 py-3 bg-zinc-50 border-t flex justify-end gap-2">
                <button type="button" onClick={() => setShowSecForm(false)} className="px-3 py-1.5 border text-xs">Cancelar</button>
                <button type="submit" disabled={saving} className="px-4 py-1.5 bg-[#003366] text-white text-xs font-bold uppercase cursor-pointer">Guardar no Supabase</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 2. PROJETOS ESCOLARES & ATIVIDADES
  // ═══════════════════════════════════════════════════════════════════════════
  if (activeTab === 'projetos') {
    const projetos = byType('escola_projeto').filter(p => {
      const catOk = projFilter === 'Todos' || p.estado === projFilter || p.categoria === projFilter;
      const q = searchQ.toLowerCase().trim();
      const qOk = !q || (p.titulo || '').toLowerCase().includes(q) || (p.responsavel || '').toLowerCase().includes(q);
      return catOk && qOk;
    });

    const projCols = ['Nº', 'Título do Projeto / Atividade', 'Categoria', 'Responsável', 'Turmas', 'Período', 'Orçamento (AOA)', 'Estado'];
    const projRows = projetos.map((p, i) => [
      i + 1, p.titulo, p.categoria, p.responsavel || '—', p.turmas || 'Todas', `${p.data_inicio || '—'}${p.data_fim ? ` a ${p.data_fim}` : ''}`, Number(p.orcamento || 0).toLocaleString('pt-AO'), p.estado || 'Em Curso'
    ]);

    const handleSaveProj = async (e: React.FormEvent) => {
      e.preventDefault();
      const ok = await saveExt('escola_projeto', projForm, projForm.categoria, projForm.titulo, editingProjId);
      if (ok) {
        setShowProjForm(false);
        setEditingProjId(null);
        setProjForm({ titulo: '', categoria: 'Projeto Pedagógico', responsavel: '', turmas: '', data_inicio: new Date().toISOString().split('T')[0], data_fim: '', local: 'Instituição Escolar', orcamento: '0', estado: 'Em Curso', imagem_url: '', objetivos: '' });
      }
    };

    return (
      <div className="space-y-4">
        <div className="bg-white border border-zinc-200 p-4 flex flex-wrap justify-between items-center gap-3 rounded-xs shadow-xs">
          <div className="flex items-center gap-3">
            {institution.logo_url ? (
              <img src={institution.logo_url} alt="Logo" className="h-9 w-auto object-contain border border-zinc-200 p-0.5" />
            ) : (
              <div className="w-9 h-9 bg-indigo-800 text-white flex items-center justify-center"><FolderKanban size={18} /></div>
            )}
            <div>
              <h3 className="text-sm font-black text-indigo-950 uppercase">Projetos Escolares & Atividades Extracurriculares</h3>
              <p className="text-[11px] text-zinc-500">Feiras científicas, atividades culturais, desporto, visitas de estudo e eventos ligados ao Supabase</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => exportSchoolExcel('projetos_atividades_escolares', 'Projetos', projCols, projRows)} className="px-3 py-1.5 bg-emerald-600 text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"><FileSpreadsheet size={12} /> Excel</button>
            <button onClick={() => exportSchoolPDF({ filename: 'projetos_atividades_escolares', title: 'Projetos Escolares & Atividades', institution, columns: projCols, rows: projRows })} className="px-3 py-1.5 bg-rose-600 text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"><FileText size={12} /> PDF</button>
            <button onClick={() => printSchoolReportList({ filename: 'projetos_atividades_escolares', title: 'Mapa de Projetos Escolares & Atividades', institution, columns: projCols, rows: projRows })} className="px-3 py-1.5 bg-[#003366] text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"><Printer size={12} /> Imprimir Lista</button>
            <button onClick={() => { setEditingProjId(null); setShowProjForm(true); }} className="px-3 py-1.5 bg-indigo-700 text-white text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"><Plus size={12} /> Novo Projeto / Atividade</button>
          </div>
        </div>

        <div className="bg-white border border-zinc-200 p-2.5 flex flex-wrap justify-between items-center gap-3">
          <div className="flex flex-wrap gap-1.5">
            {['Todos', 'Planeado', 'Em Curso', 'Concluído'].map(st => (
              <button key={st} onClick={() => setProjFilter(st)} className={`px-3 py-1 text-[10px] font-bold uppercase cursor-pointer ${projFilter === st ? 'bg-[#003366] text-white' : 'bg-zinc-100 text-zinc-700'}`}>{st}</button>
            ))}
          </div>
          <input value={searchQ} onChange={e => setSearchQ(e.target.value)} placeholder="Pesquisar projeto..." className="px-3 py-1.5 border border-zinc-300 text-xs w-56 focus:outline-none focus:border-[#003366]" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projetos.length === 0 ? (
            <div className="md:col-span-3 bg-white border border-zinc-200 p-8 text-center text-zinc-400 text-xs">Nenhum projeto escolar ou atividade registado no Supabase.</div>
          ) : projetos.map(p => (
            <div key={p.id} className="bg-white border border-zinc-200 rounded-xs overflow-hidden shadow-xs flex flex-col justify-between">
              {p.imagem_url && <img src={p.imagem_url} alt={p.titulo} className="w-full h-32 object-cover border-b border-zinc-200" />}
              <div className="p-4 space-y-2">
                <div className="flex justify-between items-start gap-2">
                  <span className="px-2 py-0.5 bg-indigo-50 text-indigo-800 text-[9px] font-black uppercase">{p.categoria}</span>
                  <span className={`px-2 py-0.5 text-[9px] font-black uppercase ${p.estado === 'Concluído' ? 'bg-emerald-100 text-emerald-800' : p.estado === 'Em Curso' ? 'bg-sky-100 text-sky-800' : 'bg-amber-100 text-amber-800'}`}>{p.estado}</span>
                </div>
                <h4 className="font-black text-slate-900 text-sm uppercase">{p.titulo}</h4>
                <p className="text-xs text-zinc-600 line-clamp-2">{p.objetivos || 'Sem descrição detalhada.'}</p>
                <div className="text-[11px] text-zinc-500 space-y-0.5 pt-1">
                  <div><strong>Responsável:</strong> {p.responsavel || '—'}</div>
                  <div><strong>Turmas:</strong> {p.turmas || 'Todas'} • <strong>Local:</strong> {p.local || 'Escola'}</div>
                  <div className="font-mono text-[10px]">{p.data_inicio}{p.data_fim ? ` → ${p.data_fim}` : ''}</div>
                </div>
              </div>
              <div className="px-4 py-2.5 bg-zinc-50 border-t flex justify-between items-center text-xs">
                <span className="font-mono font-bold text-emerald-700">Orç.: {Number(p.orcamento || 0).toLocaleString('pt-AO')} Kz</span>
                <div className="flex gap-1">
                  <button onClick={() => { setEditingProjId(p.id); setProjForm({ titulo: p.titulo || '', categoria: p.categoria || 'Projeto Pedagógico', responsavel: p.responsavel || '', turmas: p.turmas || '', data_inicio: p.data_inicio || '', data_fim: p.data_fim || '', local: p.local || '', orcamento: String(p.orcamento || '0'), estado: p.estado || 'Em Curso', imagem_url: p.imagem_url || '', objetivos: p.objetivos || '' }); setShowProjForm(true); }} className="p-1 text-zinc-500 hover:text-blue-900 cursor-pointer"><Edit2 size={13} /></button>
                  <button onClick={() => deleteExt(p.id, p.titulo)} className="p-1 text-zinc-500 hover:text-red-600 cursor-pointer"><Trash2 size={13} /></button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {showProjForm && (
          <div className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4">
            <form onSubmit={handleSaveProj} className="bg-white border border-zinc-300 w-full max-w-lg shadow-2xl overflow-hidden">
              <div className="bg-[#003366] text-white px-4 py-3 flex justify-between items-center">
                <span className="text-xs font-bold uppercase">{editingProjId ? 'Editar Projeto / Atividade' : 'Criar Projeto Escolar / Atividade'}</span>
                <button type="button" onClick={() => setShowProjForm(false)}><X size={16} /></button>
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs max-h-[75vh] overflow-y-auto">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Título do Projeto / Atividade *</label>
                  <input required value={projForm.titulo} onChange={e => setProjForm(f => ({ ...f, titulo: e.target.value }))} placeholder="Ex: Feira de Ciências & Tecnologia 2026" className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Categoria</label>
                  <select value={projForm.categoria} onChange={e => setProjForm(f => ({ ...f, categoria: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                    <option>Projeto Pedagógico</option>
                    <option>Feira Científica</option>
                    <option>Atividade Cultural</option>
                    <option>Desporto Escolar</option>
                    <option>Visita de Estudo</option>
                    <option>Ação Social</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Responsável / Coordenador</label>
                  <select value={projForm.responsavel} onChange={e => setProjForm(f => ({ ...f, responsavel: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                    <option value="">Selecionar Professor...</option>
                    {professores.map(pr => <option key={pr.id} value={pr.nome}>{pr.nome}</option>)}
                    <option value="Direcção Pedagógica">Direcção Pedagógica</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Turmas Envolvidas</label>
                  <input value={projForm.turmas} onChange={e => setProjForm(f => ({ ...f, turmas: e.target.value }))} placeholder={turmas.slice(0, 2).map(t => t.nome).join(', ') || 'Ex: 10ª A, 11ª B'} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Estado</label>
                  <select value={projForm.estado} onChange={e => setProjForm(f => ({ ...f, estado: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5">
                    <option>Planeado</option>
                    <option>Em Curso</option>
                    <option>Concluído</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Data Início</label>
                  <input type="date" value={projForm.data_inicio} onChange={e => setProjForm(f => ({ ...f, data_inicio: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Data Conclusão</label>
                  <input type="date" value={projForm.data_fim} onChange={e => setProjForm(f => ({ ...f, data_fim: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Local</label>
                  <input value={projForm.local} onChange={e => setProjForm(f => ({ ...f, local: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Orçamento (AOA)</label>
                  <input type="number" value={projForm.orcamento} onChange={e => setProjForm(f => ({ ...f, orcamento: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5 font-mono" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Imagem do Projeto / Atividade</label>
                  <input type="file" accept="image/*" onChange={async e => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const url = await compressImageToDataUrl(f, 520);
                      setProjForm(prev => ({ ...prev, imagem_url: url }));
                    }
                  }} className="text-[11px]" />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Objetivos, Metodologia & Resultados</label>
                  <textarea rows={3} value={projForm.objetivos} onChange={e => setProjForm(f => ({ ...f, objetivos: e.target.value }))} className="w-full border border-zinc-300 px-2.5 py-1.5" />
                </div>
              </div>
              <div className="px-4 py-3 bg-zinc-50 border-t flex justify-end gap-2">
                <button type="button" onClick={() => setShowProjForm(false)} className="px-3 py-1.5 border text-xs">Cancelar</button>
                <button type="submit" disabled={saving} className="px-4 py-1.5 bg-[#003366] text-white text-xs font-bold uppercase cursor-pointer">Guardar no Supabase</button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // 3. ÁREA ADMINISTRATIVA DA ESCOLA & IDENTIDADE / LOGOTIPO INSTITUCIONAL
  // ═══════════════════════════════════════════════════════════════════════════
  const adminDocs = byType('escola_admin_doc');
  const patrimonio = byType('escola_admin_patrimonio');

  const handleSaveInstitution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eid) return;
    setSaving(true);
    try {
      const updated = await fetchJson('/api/school/institution', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(instForm)
      });
      try { localStorage.removeItem('companyLogo'); } catch {}
      onInstitutionUpdated?.({
        nome: updated?.nome_empresa || instForm.nome_empresa,
        nif: updated?.nif || instForm.nif,
        telefone: updated?.telefone || instForm.telefone,
        email: updated?.email || instForm.email,
        endereco: updated?.endereco || instForm.endereco,
        cor_primaria: updated?.cor_primaria || instForm.cor_primaria,
        logo_url: updated?.logo_url || instForm.logo_url
      });
      await onReloadAll();
      toast.success('Logotipo e dados institucionais da escola guardados no Supabase!');
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao guardar dados da instituição.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-zinc-200 p-4 flex flex-wrap justify-between items-center gap-3 rounded-xs shadow-xs">
        <div className="flex items-center gap-3">
          {instForm.logo_url ? (
            <img src={instForm.logo_url} alt="Logo" className="h-10 w-auto object-contain border border-zinc-200 p-0.5" />
          ) : (
            <div className="w-10 h-10 bg-[#003366] text-white flex items-center justify-center"><Building2 size={18} /></div>
          )}
          <div>
            <h3 className="text-sm font-black text-[#003366] uppercase">Área Administrativa da Escola & Identidade Visual</h3>
            <p className="text-[11px] text-zinc-500">Logotipo para geração automática do cartão escolar, despachos administrativos e património conectados ao Supabase</p>
          </div>
        </div>
        <button onClick={onReloadAll} className="px-3 py-1.5 border border-zinc-300 bg-zinc-50 text-xs font-bold flex items-center gap-1 cursor-pointer">
          <RefreshCw size={13} /> Sincronizar
        </button>
      </div>

      <div className="bg-white border border-zinc-200 p-2 flex flex-wrap gap-1.5">
        {[
          { id: 'identidade', label: 'Identidade, Logotipo & Cartão Escolar' },
          { id: 'documentos', label: `Despachos, Atas & Alvarás (${adminDocs.length})` },
          { id: 'patrimonio', label: `Inventário & Património Escolar (${patrimonio.length})` }
        ].map(t => (
          <button key={t.id} onClick={() => setAdminSubTab(t.id as any)} className={`px-3 py-1.5 text-[10px] font-bold uppercase cursor-pointer ${adminSubTab === t.id ? 'bg-[#003366] text-white' : 'bg-zinc-100 text-zinc-700'}`}>{t.label}</button>
        ))}
      </div>

      {adminSubTab === 'identidade' && (
        <form onSubmit={handleSaveInstitution} className="bg-white border border-zinc-200 p-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="md:col-span-2 flex flex-wrap items-center gap-4 bg-slate-50 border border-slate-200 p-4">
            <div className="w-24 h-20 bg-white border border-zinc-300 flex items-center justify-center p-1 overflow-hidden">
              {instForm.logo_url ? (
                <img src={instForm.logo_url} alt="Logotipo Escola" className="max-h-full max-w-full object-contain" />
              ) : (
                <span className="text-[10px] text-zinc-400 font-bold text-center">Sem Logotipo</span>
              )}
            </div>
            <div className="space-y-1.5">
              <div className="font-black text-[#003366] uppercase">Logotipo / Imagem da Instituição</div>
              <p className="text-[11px] text-zinc-500">Este logotipo é gravado na tabela empresas do Supabase e aplicado automaticamente no Cartão Escolar, Relatórios e PDFs.</p>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#003366] text-white text-[10px] font-bold uppercase cursor-pointer">
                <Upload size={12} /> Carregar Imagem / Logotipo
                <input type="file" accept="image/*" className="hidden" onChange={async e => {
                  const f = e.target.files?.[0];
                  if (f) {
                    const url = await compressImageToDataUrl(f, 360);
                    setInstForm(prev => ({ ...prev, logo_url: url }));
                  }
                }} />
              </label>
            </div>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Nome da Instituição *</label>
            <input required value={instForm.nome_empresa} onChange={e => setInstForm(f => ({ ...f, nome_empresa: e.target.value }))} className="w-full border border-zinc-300 px-3 py-2" />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">NIF da Instituição</label>
            <input value={instForm.nif} onChange={e => setInstForm(f => ({ ...f, nif: e.target.value }))} className="w-full border border-zinc-300 px-3 py-2 font-mono" />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Telefone Institucional</label>
            <input value={instForm.telefone} onChange={e => setInstForm(f => ({ ...f, telefone: e.target.value }))} className="w-full border border-zinc-300 px-3 py-2 font-mono" />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">E-mail Institucional</label>
            <input type="email" value={instForm.email} onChange={e => setInstForm(f => ({ ...f, email: e.target.value }))} className="w-full border border-zinc-300 px-3 py-2" />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Endereço / Localização</label>
            <input value={instForm.endereco} onChange={e => setInstForm(f => ({ ...f, endereco: e.target.value }))} className="w-full border border-zinc-300 px-3 py-2" />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Cor Modelo do Cartão Escolar</label>
            <div className="flex items-center gap-2">
              <input type="color" value={instForm.cor_primaria} onChange={e => setInstForm(f => ({ ...f, cor_primaria: e.target.value }))} className="h-9 w-16 border border-zinc-300 p-0.5 cursor-pointer" />
              <span className="font-mono text-zinc-600">{instForm.cor_primaria}</span>
            </div>
          </div>

          <div className="md:col-span-2 flex justify-end pt-2 border-t">
            <button type="submit" disabled={saving} className="px-5 py-2 bg-[#003366] text-white text-xs font-black uppercase flex items-center gap-2 cursor-pointer">
              <CheckCircle2 size={14} /> {saving ? 'A guardar...' : 'Guardar Identidade Institucional'}
            </button>
          </div>
        </form>
      )}

      {adminSubTab === 'documentos' && (
        <div className="space-y-4">
          <form onSubmit={async e => {
            e.preventDefault();
            const ok = await saveExt('escola_admin_doc', adminDocForm, adminDocForm.categoria, adminDocForm.titulo);
            if (ok) setAdminDocForm({ categoria: 'Despacho / Circular', numero: '', titulo: '', data: new Date().toISOString().split('T')[0], responsavel: activeUser?.nome || 'Direcção', estado: 'Vigente', descricao: '' });
          }} className="bg-white border border-zinc-200 p-4 grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end text-xs">
            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Categoria</label>
              <select value={adminDocForm.categoria} onChange={e => setAdminDocForm(f => ({ ...f, categoria: e.target.value }))} className="w-full border border-zinc-300 px-2 py-1.5">
                <option>Despacho / Circular</option>
                <option>Ata de Reunião</option>
                <option>Alvará / Licença MED</option>
                <option>Regulamento Interno</option>
              </select>
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Número Ref.</label>
              <input value={adminDocForm.numero} onChange={e => setAdminDocForm(f => ({ ...f, numero: e.target.value }))} placeholder="DESP-001/26" className="w-full border border-zinc-300 px-2 py-1.5 font-mono" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Assunto / Título *</label>
              <input required value={adminDocForm.titulo} onChange={e => setAdminDocForm(f => ({ ...f, titulo: e.target.value }))} className="w-full border border-zinc-300 px-2 py-1.5" />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Data</label>
              <input type="date" value={adminDocForm.data} onChange={e => setAdminDocForm(f => ({ ...f, data: e.target.value }))} className="w-full border border-zinc-300 px-2 py-1.5" />
            </div>
            <button type="submit" disabled={saving} className="bg-[#003366] text-white px-3 py-2 text-[10px] font-bold uppercase cursor-pointer">Registar</button>
          </form>

          <div className="bg-white border border-zinc-200 overflow-x-auto">
            <div className="p-2.5 border-b flex justify-end gap-2">
              <button onClick={() => exportSchoolExcel('docs_administrativos', 'Administracao', ['Categoria', 'Número', 'Assunto', 'Data', 'Responsável', 'Estado'], adminDocs.map(d => [d.categoria, d.numero || '—', d.titulo, d.data, d.responsavel, d.estado]))} className="px-2.5 py-1 bg-emerald-600 text-white text-[10px] font-bold uppercase cursor-pointer">Excel</button>
              <button onClick={() => printSchoolReportList({ filename: 'docs_administrativos', title: 'Registo Administrativo da Escola', institution, columns: ['Categoria', 'Número', 'Assunto', 'Data', 'Responsável', 'Estado'], rows: adminDocs.map(d => [d.categoria, d.numero || '—', d.titulo, d.data, d.responsavel, d.estado]) })} className="px-2.5 py-1 bg-[#003366] text-white text-[10px] font-bold uppercase cursor-pointer">Imprimir Lista</button>
            </div>
            <table className="w-full text-left text-xs border-collapse">
              <thead><tr className="bg-[#003366] text-white text-[10px] uppercase font-bold"><th className="p-2.5">Categoria</th><th className="p-2.5">Ref.</th><th className="p-2.5">Título / Assunto</th><th className="p-2.5">Data</th><th className="p-2.5 text-right">Ação</th></tr></thead>
              <tbody className="divide-y divide-zinc-200">
                {adminDocs.length === 0 ? <tr><td colSpan={5} className="p-6 text-center text-zinc-400">Sem documentos administrativos registados.</td></tr> : adminDocs.map(d => (
                  <tr key={d.id}><td className="p-2.5 font-bold text-[#003366]">{d.categoria}</td><td className="p-2.5 font-mono">{d.numero || '—'}</td><td className="p-2.5">{d.titulo}</td><td className="p-2.5 font-mono">{d.data}</td><td className="p-2.5 text-right"><button onClick={() => deleteExt(d.id, d.titulo)} className="text-red-600 cursor-pointer"><Trash2 size={13} /></button></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {adminSubTab === 'patrimonio' && (
        <div className="space-y-4">
          <form onSubmit={async e => {
            e.preventDefault();
            const ok = await saveExt('escola_admin_patrimonio', patrimonioForm, patrimonioForm.localizacao, patrimonioForm.nome);
            if (ok) setPatrimonioForm({ codigo: '', nome: '', localizacao: 'Sala / Secretaria', quantidade: '1', estado: 'Bom Estado', valor_estimado: '0' });
          }} className="bg-white border border-zinc-200 p-4 grid grid-cols-1 sm:grid-cols-6 gap-2.5 items-end text-xs">
            <div><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Código</label><input value={patrimonioForm.codigo} onChange={e => setPatrimonioForm(f => ({ ...f, codigo: e.target.value }))} placeholder="PAT-001" className="w-full border border-zinc-300 px-2 py-1.5 font-mono" /></div>
            <div className="sm:col-span-2"><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Bem / Equipamento *</label><input required value={patrimonioForm.nome} onChange={e => setPatrimonioForm(f => ({ ...f, nome: e.target.value }))} placeholder="Ex: Carteiras Escolares / Projetor" className="w-full border border-zinc-300 px-2 py-1.5" /></div>
            <div><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Localização</label><input value={patrimonioForm.localizacao} onChange={e => setPatrimonioForm(f => ({ ...f, localizacao: e.target.value }))} className="w-full border border-zinc-300 px-2 py-1.5" /></div>
            <div><label className="block text-[10px] font-bold uppercase text-zinc-500 mb-1">Qtd</label><input type="number" min="1" value={patrimonioForm.quantidade} onChange={e => setPatrimonioForm(f => ({ ...f, quantidade: e.target.value }))} className="w-full border border-zinc-300 px-2 py-1.5 font-mono" /></div>
            <button type="submit" disabled={saving} className="bg-[#003366] text-white px-3 py-2 text-[10px] font-bold uppercase cursor-pointer">Adicionar</button>
          </form>

          <div className="bg-white border border-zinc-200 overflow-x-auto">
            <div className="p-2.5 border-b flex justify-end gap-2">
              <button onClick={() => exportSchoolExcel('patrimonio_escolar', 'Patrimonio', ['Código', 'Equipamento', 'Localização', 'Qtd', 'Estado'], patrimonio.map(p => [p.codigo || '—', p.nome, p.localizacao, p.quantidade, p.estado]))} className="px-2.5 py-1 bg-emerald-600 text-white text-[10px] font-bold uppercase cursor-pointer">Excel</button>
              <button onClick={() => printSchoolReportList({ filename: 'patrimonio_escolar', title: 'Inventário & Património Escolar', institution, columns: ['Código', 'Equipamento', 'Localização', 'Qtd', 'Estado'], rows: patrimonio.map(p => [p.codigo || '—', p.nome, p.localizacao, p.quantidade, p.estado]) })} className="px-2.5 py-1 bg-[#003366] text-white text-[10px] font-bold uppercase cursor-pointer">Imprimir Lista</button>
            </div>
            <table className="w-full text-left text-xs border-collapse">
              <thead><tr className="bg-[#003366] text-white text-[10px] uppercase font-bold"><th className="p-2.5">Código</th><th className="p-2.5">Bem / Equipamento</th><th className="p-2.5">Localização</th><th className="p-2.5 text-center">Qtd</th><th className="p-2.5">Estado</th><th className="p-2.5 text-right">Ação</th></tr></thead>
              <tbody className="divide-y divide-zinc-200">
                {patrimonio.length === 0 ? <tr><td colSpan={6} className="p-6 text-center text-zinc-400">Nenhum bem registado.</td></tr> : patrimonio.map(p => (
                  <tr key={p.id}><td className="p-2.5 font-mono">{p.codigo || '—'}</td><td className="p-2.5 font-bold text-[#003366]">{p.nome}</td><td className="p-2.5">{p.localizacao}</td><td className="p-2.5 text-center font-mono">{p.quantidade}</td><td className="p-2.5">{p.estado}</td><td className="p-2.5 text-right"><button onClick={() => deleteExt(p.id, p.nome)} className="text-red-600 cursor-pointer"><Trash2 size={13} /></button></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
