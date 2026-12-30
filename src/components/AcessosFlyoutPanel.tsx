import React, { useState, useEffect, useCallback } from 'react';
import {
  Building2,
  Plus,
  X,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  ArrowRightLeft,
  RotateCcw,
  Trash2,
  ShieldCheck,
  Power,
  RefreshCw,
  UserCheck,
  Link2
} from 'lucide-react';
import { fetchWithAuth } from '../lib/fetchWithAuth';
import { useAuth } from '../contexts/AuthContext';

export interface EmpresaAcessoItem {
  id: string;
  empresa_id: string;
  empresa_nome: string;
  empresa_nif: string | null;
  logo_url: string | null;
  plano?: string | null;
  status_licenca?: string | null;
  target_username: string;
  role: string;
  is_admin: boolean;
  estado: 'ativo' | 'inativo';
  is_active: boolean;
  autorizado_em?: string;
  autorizado_por_nome?: string;
  ultimo_acesso_em?: string;
  is_current?: boolean;
}

interface PrincipalEmpresaInfo {
  id: string;
  nome_empresa: string;
  nif: string | null;
  logo_url: string | null;
  plano?: string | null;
}

interface AcessosFlyoutPanelProps {
  isOpen: boolean;
  onClose: () => void;
  position: { top: number; left: number };
  onSwitched?: () => void;
}

export const AcessosFlyoutPanel: React.FC<AcessosFlyoutPanelProps> = ({
  isOpen,
  onClose,
  position,
  onSwitched,
}) => {
  const { user, switchCompanyAccess } = useAuth();
  const [acessos, setAcessos] = useState<EmpresaAcessoItem[]>([]);
  const [principalEmpresa, setPrincipalEmpresa] = useState<PrincipalEmpresaInfo | null>(null);
  const [isPrincipalContext, setIsPrincipalContext] = useState(true);
  const [activeEmpresaId, setActiveEmpresaId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [switchingId, setSwitchingId] = useState<string | null>(null);

  // Formulário "Adicionar Novo Acesso"
  const [showAddForm, setShowAddForm] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [utilizador, setUtilizador] = useState('');
  const [senha, setSenha] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Feedback amigável
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const loadAcessos = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchWithAuth('/api/acessos');
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        setAcessos(Array.isArray(data.acessos) ? data.acessos : []);
        setPrincipalEmpresa(data.principal_empresa || null);
        setIsPrincipalContext(data.is_principal !== false);
        setActiveEmpresaId(data.active_empresa_id || null);
      } else if (data?.error) {
        setFeedback({ type: 'error', text: data.error });
      }
    } catch {
      setFeedback({ type: 'error', text: 'Não foi possível carregar os acessos às empresas.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setFeedback(null);
      setConfirmRemoveId(null);
      loadAcessos();
    }
  }, [isOpen, loadAcessos]);

  if (!isOpen) return null;

  const handleAddAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const cleanUser = utilizador.trim();
    if (!cleanUser || !senha) {
      setFeedback({ type: 'error', text: 'Preencha o utilizador e a senha da conta empresarial.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetchWithAuth('/api/acessos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ utilizador: cleanUser, senha })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({
          type: 'error',
          text: data?.error || 'Não foi possível validar e associar esta conta.'
        });
        return;
      }

      setUtilizador('');
      setSenha('');
      setShowPassword(false);
      setShowAddForm(false);
      setFeedback({ type: 'success', text: data.message || 'Acesso empresarial associado com sucesso!' });
      await loadAcessos();
    } catch {
      setFeedback({ type: 'error', text: 'Erro de comunicação ao associar conta empresarial.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSwitch = async (accessId: string | null) => {
    setFeedback(null);
    setSwitchingId(accessId || 'principal');
    try {
      const res = await switchCompanyAccess(accessId);
      setFeedback({
        type: 'success',
        text: res?.message || (accessId ? 'Empresa activada com sucesso!' : 'Regressou à empresa principal.')
      });
      await loadAcessos();
      if (onSwitched) onSwitched();
      setTimeout(() => {
        onClose();
      }, 350);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Não foi possível alternar para esta empresa.'
      });
    } finally {
      setSwitchingId(null);
    }
  };

  const handleToggleStatus = async (item: EmpresaAcessoItem) => {
    setFeedback(null);
    try {
      const res = await fetchWithAuth(`/api/acessos/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_active: !item.is_active })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ type: 'error', text: data?.error || 'Erro ao actualizar estado do acesso.' });
        return;
      }
      setFeedback({ type: 'success', text: data.message || 'Estado actualizado.' });
      await loadAcessos();
      if (!data.is_active && item.is_current) {
        await switchCompanyAccess(null);
      }
    } catch {
      setFeedback({ type: 'error', text: 'Não foi possível actualizar o estado deste acesso.' });
    }
  };

  const handleRemove = async (accessId: string) => {
    setFeedback(null);
    try {
      const item = acessos.find((a) => a.id === accessId);
      const res = await fetchWithAuth(`/api/acessos/${accessId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setFeedback({ type: 'error', text: data?.error || 'Não foi possível remover a associação.' });
        return;
      }
      setConfirmRemoveId(null);
      setFeedback({ type: 'success', text: data.message || 'Acesso removido com sucesso.' });
      if (item?.is_current) {
        await switchCompanyAccess(null);
      }
      await loadAcessos();
    } catch {
      setFeedback({ type: 'error', text: 'Erro ao remover a associação.' });
    }
  };

  const panelTop = Math.max(12, Math.min(position.top, typeof window !== 'undefined' ? window.innerHeight - 520 : position.top));

  return (
    <>
      <div
        className="fixed inset-0 z-[9998] bg-slate-900/20 backdrop-blur-[1px]"
        onClick={onClose}
      />

      <div
        data-sidebar-acessos-panel="true"
        onClick={(e) => e.stopPropagation()}
        style={{ top: panelTop, left: position.left }}
        className="fixed w-[410px] max-w-[calc(100vw-24px)] max-h-[calc(100vh-24px)] bg-white border border-slate-200/90 rounded-none shadow-[0_20px_50px_rgba(0,51,102,0.16)] z-[9999] flex flex-col overflow-hidden animate-in fade-in duration-150"
      >
        {/* Header Claro & Profissional */}
        <div className="bg-gradient-to-r from-[#f8fbff] to-white border-b border-slate-100 px-4 py-3.5 flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-9 h-9 rounded-none bg-gradient-to-br from-[#1a4da6] to-[#003366] text-white flex items-center justify-center shadow-xs shrink-0">
              <Link2 size={17} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[14px] font-black text-[#003366] tracking-tight leading-tight">Acessos às Empresas</h3>
              <p className="text-[11px] text-slate-500 leading-snug mt-0.5">
                Gerencie e aceda às suas contas empresariais autorizadas num único lugar.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel de acessos"
            className="w-7 h-7 rounded-none text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <X size={15} />
          </button>
        </div>

        {/* Barra de Ação Superior Única e Leve */}
        <div className="px-4 py-2.5 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowAddForm((prev) => !prev);
              setFeedback(null);
            }}
            className={`px-3.5 py-1.5 rounded-none text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
              showAddForm
                ? 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                : 'bg-gradient-to-r from-[#1a4da6] to-[#0f62d8] hover:from-[#003366] hover:to-[#1a4da6] text-white shadow-xs'
            }`}
          >
            <Plus size={14} className={showAddForm ? 'rotate-45 transition-transform' : 'transition-transform'} />
            <span>{showAddForm ? 'Fechar Formulário' : 'Adicionar Novo Acesso'}</span>
          </button>

          <button
            type="button"
            onClick={loadAcessos}
            disabled={loading}
            className="px-2.5 py-1.5 rounded-none text-[11px] font-semibold text-slate-500 hover:text-[#1a4da6] bg-white border border-slate-200/80 hover:border-blue-200 flex items-center gap-1 transition-colors cursor-pointer"
            title="Actualizar lista"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin text-[#1a4da6]' : ''} />
            <span className="hidden sm:inline">Actualizar</span>
          </button>
        </div>

        {/* Corpo com Scroll Suave */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-white">
          {/* Feedback claro sem detalhes técnicos */}
          {feedback && (
            <div
              className={`px-3 py-2.5 rounded-none border text-xs font-medium flex items-start gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600" />
              ) : (
                <AlertCircle size={15} className="shrink-0 mt-0.5 text-rose-600" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Formulário Compacto: Adicionar Novo Acesso */}
          {showAddForm && (
            <form
              onSubmit={handleAddAccess}
              className="border border-blue-200 bg-blue-50/35 rounded-none p-3.5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-black text-[#003366] uppercase tracking-wider">
                  Adicionar Novo Acesso
                </h4>
                <span className="text-[10px] text-slate-500 flex items-center gap-1">
                  <ShieldCheck size={12} className="text-emerald-600" /> Autorização Segura
                </span>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-700">Utilizador</label>
                <input
                  type="text"
                  value={utilizador}
                  onChange={(e) => setUtilizador(e.target.value)}
                  placeholder="Nome de utilizador ou e-mail da empresa"
                  autoComplete="off"
                  className="w-full bg-white border border-slate-300 rounded-none px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-[#1a4da6]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-bold text-slate-700">Senha</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    placeholder="Palavra-passe da conta autorizada"
                    autoComplete="new-password"
                    className="w-full bg-white border border-slate-300 rounded-none pl-3 pr-9 py-2 text-xs text-slate-800 focus:outline-none focus:border-[#1a4da6]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    title={showPassword ? 'Ocultar senha' : 'Visualizar senha'}
                  >
                    {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddForm(false);
                    setUtilizador('');
                    setSenha('');
                    setShowPassword(false);
                  }}
                  className="px-3 py-1.5 rounded-none border border-slate-300 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3.5 py-1.5 rounded-none bg-[#1a4da6] hover:bg-[#003366] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={14} />
                  <span>{submitting ? 'A validar...' : 'Adicionar'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Empresa Principal */}
          {principalEmpresa && (
            <div
              className={`border rounded-none p-3 transition-all ${
                isPrincipalContext
                  ? 'border-[#1a4da6] bg-blue-50/40 ring-1 ring-[#1a4da6]/25'
                  : 'border-slate-200 bg-slate-50/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  {principalEmpresa.logo_url ? (
                    <img
                      src={principalEmpresa.logo_url}
                      alt={principalEmpresa.nome_empresa}
                      className="w-9 h-9 rounded-none object-cover border border-slate-200 bg-white shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-none bg-[#003366] text-white flex items-center justify-center font-black text-xs shrink-0">
                      {String(principalEmpresa.nome_empresa || 'EP').slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-slate-900 truncate">
                        {principalEmpresa.nome_empresa}
                      </span>
                      <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-slate-200 text-slate-700">
                        Principal
                      </span>
                      {isPrincipalContext && (
                        <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-[#1a4da6] text-white">
                          Actual
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {principalEmpresa.nif ? `NIF: ${principalEmpresa.nif}` : 'Conta Principal'} •{' '}
                      {user?.username || user?.email}
                    </p>
                  </div>
                </div>

                {!isPrincipalContext && (
                  <button
                    type="button"
                    disabled={switchingId === 'principal'}
                    onClick={() => handleSwitch(null)}
                    className="px-2.5 py-1.5 rounded-none bg-white hover:bg-blue-50 border border-[#1a4da6] text-[#1a4da6] text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <RotateCcw size={12} />
                    <span>{switchingId === 'principal' ? 'A regressar...' : 'Regressar'}</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Lista de Empresas Associadas */}
          {acessos.length >= 2 && (
            <div className="relative">
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Filtrar empresa associada..."
                className="w-full bg-slate-50 border border-slate-200 rounded-none px-3 py-1.5 text-xs text-slate-700 focus:outline-none focus:border-[#1a4da6] focus:bg-white transition-colors"
              />
            </div>
          )}

          {loading && acessos.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              <RefreshCw size={18} className="animate-spin mx-auto mb-2 text-[#1a4da6]" />
              A carregar empresas associadas...
            </div>
          ) : acessos.length === 0 ? (
            <div className="border border-dashed border-slate-200 rounded-none p-6 text-center bg-slate-50/50 space-y-2.5">
              <div className="w-11 h-11 rounded-full bg-blue-50 text-[#1a4da6] flex items-center justify-center mx-auto">
                <Building2 size={22} />
              </div>
              <p className="text-xs text-slate-600 leading-relaxed max-w-[290px] mx-auto">
                Ainda não existem outras empresas associadas. Adicione um acesso para gerir as suas contas empresariais.
              </p>
              {!showAddForm && (
                <button
                  type="button"
                  onClick={() => { setShowAddForm(true); setFeedback(null); }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-none bg-white border border-blue-200 hover:bg-blue-50 text-[#1a4da6] text-xs font-bold shadow-2xs transition-colors cursor-pointer"
                >
                  <Plus size={13} />
                  <span>Adicionar Novo Acesso</span>
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {acessos
                .filter((item) => {
                  const q = searchFilter.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    String(item.empresa_nome || '').toLowerCase().includes(q) ||
                    String(item.target_username || '').toLowerCase().includes(q) ||
                    String(item.empresa_nif || '').toLowerCase().includes(q)
                  );
                })
                .map((item) => {
                const isSelected = Boolean(item.is_current || (!isPrincipalContext && String(activeEmpresaId) === String(item.empresa_id)));
                const isConfirmingRemove = confirmRemoveId === item.id;

                return (
                  <div
                    key={item.id}
                    className={`border rounded-none p-3 transition-all ${
                      isSelected
                        ? 'border-[#1a4da6] bg-blue-50/35 ring-1 ring-[#1a4da6]/25 shadow-2xs'
                        : 'border-slate-200 bg-white hover:border-blue-200 hover:shadow-2xs'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {item.logo_url ? (
                          <img
                            src={item.logo_url}
                            alt={item.empresa_nome}
                            className="w-10 h-10 rounded-none object-cover border border-slate-200 bg-slate-50 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-none bg-blue-50 border border-blue-100 text-[#003366] flex items-center justify-center font-black text-xs shrink-0">
                            {String(item.empresa_nome || 'EM').slice(0, 2).toUpperCase()}
                          </div>
                        )}

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-slate-900 truncate">
                              {item.empresa_nome}
                            </span>
                            {isSelected && (
                              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-[#1a4da6] text-white">
                                Seleccionada
                              </span>
                            )}
                            <span
                              className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${
                                item.is_active
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {item.is_active ? 'Activo' : 'Inactivo'}
                            </span>
                          </div>

                          <div className="text-[11px] text-slate-600 mt-0.5 flex items-center gap-1.5 flex-wrap">
                            <span className="font-medium text-slate-700 flex items-center gap-1">
                              <UserCheck size={11} className="text-[#1a4da6]" />
                              {item.target_username}
                            </span>
                            <span className="text-slate-300">•</span>
                            <span className="uppercase text-[10px] font-semibold text-slate-500">
                              {item.role}
                            </span>
                          </div>

                          {item.empresa_nif && (
                            <p className="text-[10px] text-slate-400 font-mono mt-0.5">
                              NIF: {item.empresa_nif}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Acções do Cartão */}
                    <div className="flex items-center justify-between gap-2 mt-3 pt-2.5 border-t border-slate-100">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(item)}
                          className="px-2 py-1 rounded-none border border-slate-200 hover:bg-slate-50 text-slate-600 text-[10px] font-semibold flex items-center gap-1 cursor-pointer"
                          title={item.is_active ? 'Desactivar acesso' : 'Activar acesso'}
                        >
                          <Power size={11} className={item.is_active ? 'text-emerald-600' : 'text-amber-600'} />
                          <span>{item.is_active ? 'Desactivar' : 'Activar'}</span>
                        </button>

                        {!isConfirmingRemove ? (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveId(item.id)}
                            className="p-1.5 rounded-none border border-slate-200 hover:bg-rose-50 hover:border-rose-200 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                            title="Remover associação"
                          >
                            <Trash2 size={12} />
                          </button>
                        ) : (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleRemove(item.id)}
                              className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold cursor-pointer"
                            >
                              Confirmar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmRemoveId(null)}
                              className="px-2 py-1 rounded border border-slate-200 text-slate-500 text-[10px] font-semibold cursor-pointer"
                            >
                              Não
                            </button>
                          </div>
                        )}
                      </div>

                      {isSelected ? (
                        <span className="text-[11px] font-bold text-[#1a4da6] flex items-center gap-1">
                          <CheckCircle2 size={13} /> Em uso
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!item.is_active || switchingId === item.id}
                          onClick={() => handleSwitch(item.id)}
                          className="px-3 py-1.5 rounded-none bg-[#1a4da6] hover:bg-[#003366] disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
                        >
                          <ArrowRightLeft size={12} />
                          <span>{switchingId === item.id ? 'A aceder...' : 'Aceder'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
};
