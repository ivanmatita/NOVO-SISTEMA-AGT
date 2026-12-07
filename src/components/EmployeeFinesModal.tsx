import React, { useState, useEffect } from 'react';
import { X, Ban, Trash2, Edit, Save, Plus, AlertCircle, TrendingDown } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Employee, EmployeePenalty } from '../types';
import { fetchWithAuth } from '../lib/fetchWithAuth';
import { useAuth } from '../contexts/AuthContext';

export const EmployeeFinesModal = ({ 
  employee, 
  onClose,
  onRefresh 
}: { 
  employee: Employee; 
  onClose: () => void;
  onRefresh?: () => void;
}) => {
  const { user } = useAuth();
  const [penalties, setPenalties] = useState<EmployeePenalty[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [editingPenalty, setEditingPenalty] = useState<EmployeePenalty | null>(null);
  
  const [formData, setFormData] = useState({
    type: 'multa' as 'multa' | 'penalizacao',
    date: new Date().toISOString().split('T')[0],
    reason: '',
    observation: '',
    ordered_by: '',
    amount: '' as string | number
  });

  useEffect(() => {
    fetchPenalties();
  }, [employee.id]);

  const fetchPenalties = async () => {
    try {
      setLoading(true);
      const empParam = user?.empresa_id ? `&empresa_id=${encodeURIComponent(user.empresa_id)}` : '';
      const res = await fetchWithAuth(`/api/employees/penalties?employee_id=${encodeURIComponent(String(employee.id))}${empParam}`);
      if (!res.ok) throw new Error('Falha ao listar penalizações');
      const data = await res.json();
      setPenalties(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Error fetching penalties:', err);
      setPenalties([]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.reason || !formData.amount || !formData.ordered_by) {
      alert('Preencha os campos obrigatórios.');
      return;
    }

    try {
      setSubmitting(true);
      const parts = formData.date.split('-'); 
      const year = parts[0];
      const monthPart = parts[1];
      const month = `${monthPart}/${year}`; // MM/YYYY format

      const penaltyData = {
        employee_id: employee.id,
        type: formData.type,
        date: formData.date,
        reason: formData.reason,
        observation: formData.observation,
        ordered_by: formData.ordered_by,
        amount: Number(formData.amount),
        month: month,
        empresa_id: user?.empresa_id
      };

      if (editingPenalty) {
        const res = await fetchWithAuth(`/api/employees/penalties/${editingPenalty.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(penaltyData)
        });
        if (!res.ok) throw new Error('Erro ao atualizar');
        alert('Registo disciplinar atualizado com sucesso!');
      } else {
        const res = await fetchWithAuth('/api/employees/penalties', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(penaltyData)
        });
        if (!res.ok) throw new Error('Erro ao criar');
        alert('Multa/Penalização registada com sucesso! O valor será descontado no processamento do mês ' + month);
      }

      setFormData({ 
        type: 'multa', 
        date: new Date().toISOString().split('T')[0], 
        reason: '', 
        observation: '', 
        ordered_by: '', 
        amount: '' 
      });
      setEditingPenalty(null);
      fetchPenalties();
      if (onRefresh) onRefresh();
    } catch (err) {
      console.error('Error saving penalty:', err);
      alert('Erro ao registar.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string | number) => {
    if (!confirm('Eliminar apenas este registo de penalização? O colaborador permanecerá intacto.')) return;
    try {
      const empParam = user?.empresa_id ? `?empresa_id=${encodeURIComponent(user.empresa_id)}` : '';
      const res = await fetchWithAuth(`/api/employees/penalties/${id}${empParam}`, {
        method: 'DELETE'
      });
      if (!res.ok) throw new Error('Erro ao eliminar penalização');
      await fetchPenalties();
      if (onRefresh) onRefresh();
    } catch (err) {
      console.error('Error deleting penalty:', err);
      alert('Não foi possível eliminar a penalização.');
    }
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-zinc-900/50 backdrop-blur-xs">
      <motion.div 
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-white w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col border border-zinc-300 shadow-2xl"
      >
        <div className="bg-[#003366] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Ban size={18} />
            <div>
              <h3 className="font-bold uppercase tracking-wider text-xs">Novo Registo de Multa ou Penalização</h3>
              <p className="text-[11px] text-white/80 font-medium mt-0.5">{employee.name}</p>
            </div>
          </div>
          <button onClick={onClose} className="hover:bg-white/15 p-1 transition-colors">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="bg-zinc-50 border border-zinc-200 p-4 space-y-4">
             <div className="flex items-center gap-2 border-b border-zinc-200 pb-2">
                <div className="w-1 h-4 bg-[#003366]" />
                <h4 className="text-xs font-bold text-[#003366] uppercase">
                  {editingPenalty ? 'Editar Registo Disciplinar' : 'Novo Registo de Multa ou Penalização'}
                </h4>
             </div>

             <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-zinc-500 uppercase">Tipo</label>
                  <select 
                    value={formData.type}
                    onChange={e => setFormData({ ...formData, type: e.target.value as any })}
                    className="w-full border border-zinc-300 px-3 py-2 text-xs font-semibold focus:border-[#003366] outline-none bg-white"
                  >
                    <option value="multa">Multa</option>
                    <option value="penalizacao">Penalização</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-zinc-500 uppercase">Data</label>
                  <input 
                    type="date"
                    value={formData.date}
                    onChange={e => setFormData({ ...formData, date: e.target.value })}
                    className="w-full border border-zinc-300 px-3 py-2 text-xs font-semibold bg-white focus:border-[#003366] outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-zinc-500 uppercase">Mandante</label>
                  <input 
                    type="text"
                    placeholder="Quem ordenou?"
                    value={formData.ordered_by}
                    onChange={e => setFormData({ ...formData, ordered_by: e.target.value })}
                    className="w-full border border-zinc-300 px-3 py-2 text-xs bg-white focus:border-[#003366] outline-none"
                  />
                </div>

                <div className="md:col-span-2 space-y-1">
                  <label className="text-[10px] font-bold text-zinc-500 uppercase">Motivo da Penalização ou Multa</label>
                  <input 
                    type="text"
                    required
                    placeholder="Ex: Falta não justificada, Atraso..."
                    value={formData.reason}
                    onChange={e => setFormData({ ...formData, reason: e.target.value })}
                    className="w-full border border-zinc-300 px-3 py-2 text-xs bg-white focus:border-[#003366] outline-none"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-zinc-500 uppercase">Valor Descontado (AOA)</label>
                  <input 
                    type="number"
                    required
                    value={formData.amount}
                    onChange={e => setFormData({ ...formData, amount: e.target.value })}
                    className="w-full border border-zinc-300 px-3 py-2 text-xs font-bold text-[#003366] bg-white focus:border-[#003366] outline-none"
                    placeholder="0.00"
                  />
                </div>

                <div className="md:col-span-3 space-y-1">
                  <label className="text-[10px] font-bold text-zinc-500 uppercase">Observação</label>
                  <textarea 
                    value={formData.observation}
                    onChange={e => setFormData({ ...formData, observation: e.target.value })}
                    className="w-full border border-zinc-300 px-3 py-2 text-xs bg-white focus:border-[#003366] outline-none h-16 resize-none"
                    placeholder="Detalhes do incidente ou justificação legal..."
                  />
                </div>

                <div className="md:col-span-3 flex justify-end gap-2 pt-2 border-t border-zinc-200">
                  {editingPenalty && (
                    <button 
                      type="button" 
                      onClick={() => { setEditingPenalty(null); setFormData({ type: 'multa', date: new Date().toISOString().split('T')[0], reason: '', observation: '', ordered_by: '', amount: '' }); }}
                      className="px-4 py-1.5 border border-zinc-300 text-[10px] font-bold uppercase text-zinc-600 hover:bg-zinc-100"
                    >
                      Cancelar Edição
                    </button>
                  )}
                  <button 
                    type="submit" 
                    disabled={submitting}
                    className="px-6 py-2 bg-[#003366] text-white text-[10px] font-bold uppercase tracking-wider hover:bg-[#002244] disabled:opacity-50"
                  >
                    {submitting ? 'A guardar...' : editingPenalty ? 'Atualizar Penalização' : 'Registar Penalização'}
                  </button>
                </div>
             </form>
          </div>

          <div className="space-y-3">
             <div className="flex items-center justify-between border-b border-zinc-200 pb-2">
                <h4 className="text-xs font-bold text-[#003366] uppercase flex items-center gap-1.5">
                  <TrendingDown size={14} /> Histórico de Multas e Penalizações
                </h4>
                <div className="bg-[#003366]/10 text-[#003366] px-2.5 py-1 text-[10px] font-bold uppercase border border-[#003366]/20">
                  Total Descontos: {new Intl.NumberFormat('pt-AO', { style: 'currency', currency: 'AOA' }).format(penalties.reduce((sum, p) => sum + Number(p.amount), 0))}
                </div>
             </div>

             {loading ? (
                <div className="p-6 text-center text-xs text-zinc-400">Consultando base de dados...</div>
             ) : penalties.length === 0 ? (
                <div className="p-8 text-center text-zinc-400 text-xs border border-dashed border-zinc-200">
                  Nenhuma multa ou penalização registada para este colaborador.
                </div>
             ) : (
                <div className="overflow-x-auto">
                   <table className="w-full text-left border-collapse min-w-[800px]">
                      <thead>
                        <tr className="bg-zinc-100 text-zinc-500 text-[9px] font-black uppercase tracking-widest">
                          <th className="px-6 py-4 border-b border-zinc-200">Tipo</th>
                          <th className="px-6 py-4 border-b border-zinc-200">Data</th>
                          <th className="px-6 py-4 border-b border-zinc-200">Mês Desconto</th>
                          <th className="px-6 py-4 border-b border-zinc-200">Motivo</th>
                          <th className="px-6 py-4 border-b border-zinc-200 text-right">Valor</th>
                          <th className="px-6 py-4 border-b border-zinc-200 text-center">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-100">
                        {penalties.map((p) => (
                          <tr key={p.id} className="hover:bg-zinc-50 transition-colors text-[11px]">
                            <td className="px-6 py-4">
                              <span className={`font-black uppercase tracking-tighter ${p.type === 'multa' ? 'text-red-600' : 'text-amber-600'}`}>
                                {p.type === 'multa' ? 'Multa' : 'Penalização'}
                              </span>
                            </td>
                            <td className="px-6 py-4 font-bold text-zinc-500">{new Date(p.date).toLocaleDateString('pt-AO')}</td>
                            <td className="px-6 py-4 font-black text-[#003366]">{p.month}</td>
                            <td className="px-6 py-4">
                              <p className="font-bold text-zinc-900 uppercase truncate max-w-[200px]">{p.reason}</p>
                              <p className="text-[9px] text-zinc-400">Por: {p.ordered_by}</p>
                            </td>
                            <td className="px-6 py-4 text-right font-black text-red-600">
                               -{new Intl.NumberFormat('pt-AO', { style: 'currency', currency: 'AOA' }).format(p.amount)}
                            </td>
                            <td className="px-6 py-4 text-center">
                               <div className="flex items-center justify-center gap-1">
                                  <button 
                                    onClick={() => {
                                      setEditingPenalty(p);
                                      setFormData({
                                        type: p.type,
                                        date: p.date,
                                        reason: p.reason,
                                        observation: p.observation || '',
                                        ordered_by: p.ordered_by,
                                        amount: p.amount
                                      });
                                    }}
                                    className="p-2 text-zinc-400 hover:text-amber-600 hover:bg-zinc-50 transition-colors"
                                  >
                                    <Edit size={16} />
                                  </button>
                                  <button 
                                    onClick={() => handleDelete(p.id)}
                                    className="p-2 text-zinc-400 hover:text-red-600 hover:bg-zinc-50 transition-colors"
                                  >
                                    <Trash2 size={16} />
                                  </button>
                               </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                   </table>
                </div>
             )}
          </div>
        </div>
      </motion.div>
    </div>
  );
};
