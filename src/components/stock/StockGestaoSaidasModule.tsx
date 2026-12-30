import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Search,
  RefreshCw,
  Download,
  FileText,
  ArrowUpRight,
  ArrowRightLeft,
  X,
  Printer,
  Trash2,
  Building2,
  CheckCircle2,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import toast from 'react-hot-toast';

interface SaidaRow {
  id: string;
  source: 'mov' | 'doc_line' | 'doc_single';
  mov_id?: string | number;
  doc_id?: string | number;
  line_index?: number;
  product_id?: string | number | null;
  data_doc: string;
  doc_numero: string;
  doc_tipo: string;
  cliente: string;
  quantidade: number;
  unidade: string;
  descricao: string;
  armazem: string;
  armazem_id?: string | number | null;
  valor_unitario?: number;
}

interface StockGestaoSaidasModuleProps {
  products: any[];
  stockMovements: any[];
  warehouses: any[];
  companyData?: any;
  onRefresh?: () => void;
}

const fmtDate = (d: string) => {
  if (!d) return '';
  try {
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return d;
    return `${String(dt.getDate()).padStart(2, '0')}-${String(dt.getMonth() + 1).padStart(2, '0')}-${dt.getFullYear()}`;
  } catch {
    return d;
  }
};

export const StockGestaoSaidasModule: React.FC<StockGestaoSaidasModuleProps> = ({
  products = [],
  stockMovements = [],
  warehouses = [],
  companyData,
  onRefresh,
}) => {
  const { user } = useAuth();
  const empresaId = String(user?.empresa_id || (user as any)?.company_id || '');
  const reqIdRef = useRef<number>(0);
  const empresaIdRef = useRef<string>(empresaId);
  empresaIdRef.current = empresaId;

  const [rows, setRows] = useState<SaidaRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [search, setSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Modal de transferência entre armazéns
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [targetWarehouseId, setTargetWarehouseId] = useState<string>('');
  const [transferNotes, setTransferNotes] = useState<string>('');

  // Resetar estado local quando empresaId mudar para evitar fuga de dados entre empresas
  useEffect(() => {
    reqIdRef.current += 1;
    setRows([]);
    setSelected(new Set());
    setWarehouseFilter('all');
    setSearch('');
    setDateFrom('');
    setDateTo('');
    setShowTransferModal(false);
    setLoading(false);
  }, [empresaId]);

  const warehouseNameMap = useMemo(() => {
    const m = new Map<string, string>();
    warehouses.forEach((w: any) => {
      m.set(String(w.id), w.name || w.nome || `Armazém #${w.id}`);
    });
    return m;
  }, [warehouses]);

  const resolveWarehouseLabel = useCallback(
    (rawIdOrName: any) => {
      if (!rawIdOrName || String(rawIdOrName).trim().toUpperCase() === 'NA') return 'NA';
      const byId = warehouseNameMap.get(String(rawIdOrName));
      return byId || String(rawIdOrName);
    },
    [warehouseNameMap]
  );

  const buildRowsFromMovements = useCallback(
    (movs: any[]): SaidaRow[] => {
      const productMap = new Map(products.map((p: any) => [String(p.id), p]));
      return movs
        .filter((m: any) => {
          const t = (m.tipo || m.type || '').toLowerCase();
          return t === 'saida' || t === 'exit' || t === 'saída';
        })
        .map((m: any) => {
          const pid = m.produto_id || m.product_id;
          const prod = productMap.get(String(pid || ''));
          const docRef = m.numero_documento || m.documento_referencia || m.referencia || m.reference_id || m.doc_number || '';
          const docTipo = m.tipo_documento || m.documento_origem || (docRef.length >= 2 ? docRef.substring(0, 2) : 'SA');
          const whId = m.armazem_id || m.warehouse_id || m.armazem_origem_id || null;
          return {
            id: `mov_${m.id}`,
            source: 'mov' as const,
            mov_id: m.id,
            product_id: pid || null,
            data_doc: m.data_movimento || m.created_at || '',
            doc_numero: docRef || `MOV-${m.id}`,
            doc_tipo: String(docTipo).toUpperCase(),
            cliente: m.cliente_nome || m.client_name || 'Consumidor Final',
            quantidade: Number(m.quantidade || m.quantity || 0),
            unidade: prod?.unit || m.unidade || 'Un',
            descricao: prod?.name || m.product_name || m.produto_nome || m.description || m.descricao || '-',
            armazem: m.warehouse_name || m.armazem_nome || resolveWarehouseLabel(whId),
            armazem_id: whId,
            valor_unitario: Number(m.custo_unitario || m.unit_price || prod?.price || 0),
          };
        });
    },
    [products, resolveWarehouseLabel]
  );

  const fetchData = useCallback(async () => {
    const reqId = ++reqIdRef.current;
    const targetEmpresaId = empresaId;
    if (!targetEmpresaId) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [{ data: movData }, { data: docData }, { data: movTypeExit }] = await Promise.all([
        supabase
          .from('movimentacoes_stock')
          .select('*')
          .eq('empresa_id', targetEmpresaId)
          .in('tipo', ['saida', 'exit', 'saída'])
          .order('created_at', { ascending: false })
          .limit(300),
        supabase
          .from('documentos_emitidos')
          .select('id, numero_documento, tipo_documento, cliente_nome, client_name, data_emissao, created_at, detalhes, warehouse_id, armazem_id')
          .eq('empresa_id', targetEmpresaId)
          .in('tipo_documento', ['FT', 'FR', 'FS', 'NC', 'GR'])
          .order('data_emissao', { ascending: false })
          .limit(300),
        // Fetch also fallback by 'type' column in parallel in case rows were saved with English type='exit'
        supabase
          .from('movimentacoes_stock')
          .select('*')
          .eq('empresa_id', targetEmpresaId)
          .in('type', ['exit', 'saida', 'saída'])
          .order('created_at', { ascending: false })
          .limit(300),
      ]);

      if (reqId !== reqIdRef.current || targetEmpresaId !== empresaIdRef.current) return;

      const seenMovIds = new Set<string>();
      const allMovs: any[] = [];
      for (const m of [...(movData || []), ...(movTypeExit || [])]) {
        const k = String(m.id);
        if (!seenMovIds.has(k)) {
          seenMovIds.add(k);
          allMovs.push(m);
        }
      }

      const movRows = buildRowsFromMovements(allMovs);
      const docRows: SaidaRow[] = [];

      for (const doc of docData || []) {
        let lines: any[] = [];
        if (doc.detalhes) {
          if (Array.isArray(doc.detalhes)) {
            lines = doc.detalhes;
          } else if (typeof doc.detalhes === 'object') {
            lines = doc.detalhes.itens || doc.detalhes.linhas || doc.detalhes.items || [];
          }
        }
        if (Array.isArray(lines) && lines.length > 0) {
          lines.forEach((ln: any, i: number) => {
            const whId = ln.warehouse_id || ln.armazem_id || (doc as any).warehouse_id || (doc as any).armazem_id || null;
            docRows.push({
              id: `doc_${doc.id}_${i}`,
              source: 'doc_line',
              doc_id: doc.id,
              line_index: i,
              product_id: ln.product_id || ln.produto_id || null,
              data_doc: doc.data_emissao || doc.created_at || '',
              doc_numero: doc.numero_documento || '-',
              doc_tipo: doc.tipo_documento || 'FT',
              cliente: doc.cliente_nome || doc.client_name || 'Consumidor Final',
              quantidade: Number(ln.quantidade || ln.quantity || ln.qty || 1),
              unidade: ln.unidade || ln.unit || 'Un',
              descricao: ln.descricao || ln.description || ln.produto_nome || ln.name || '-',
              armazem: ln.armazem_nome || ln.armazem || resolveWarehouseLabel(whId),
              armazem_id: whId,
              valor_unitario: Number(ln.preco_unitario || ln.unit_price || ln.price || 0),
            });
          });
        } else {
          docRows.push({
            id: `doc_${doc.id}`,
            source: 'doc_single',
            doc_id: doc.id,
            product_id: null,
            data_doc: doc.data_emissao || doc.created_at || '',
            doc_numero: doc.numero_documento || '-',
            doc_tipo: doc.tipo_documento || 'FT',
            cliente: doc.cliente_nome || doc.client_name || 'Consumidor Final',
            quantidade: 1,
            unidade: 'Un',
            descricao: `${doc.tipo_documento || 'FT'} ${doc.numero_documento || ''}`.trim(),
            armazem: resolveWarehouseLabel((doc as any).warehouse_id || (doc as any).armazem_id),
            armazem_id: (doc as any).warehouse_id || (doc as any).armazem_id || null,
          });
        }
      }

      const movDocKeys = new Set(movRows.map((r) => `${r.doc_numero}|${r.descricao.toLowerCase()}`));
      const uniqueDocRows = docRows.filter((r) => !movDocKeys.has(`${r.doc_numero}|${r.descricao.toLowerCase()}`));
      const merged = [...movRows, ...uniqueDocRows];

      if (reqId !== reqIdRef.current || targetEmpresaId !== empresaIdRef.current) return;

      if (merged.length > 0) {
        setRows(merged);
      } else {
        setRows(buildRowsFromMovements(stockMovements));
      }
    } catch {
      if (reqId !== reqIdRef.current || targetEmpresaId !== empresaIdRef.current) return;
      setRows(buildRowsFromMovements(stockMovements));
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
      }
    }
  }, [empresaId, stockMovements, buildRowsFromMovements, resolveWarehouseLabel]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleReset = () => {
    setSearch('');
    setWarehouseFilter('all');
    setDateFrom('');
    setDateTo('');
    setSelected(new Set());
  };

  const filtered = useMemo(() => {
    return rows.filter((r) => {
      if (warehouseFilter !== 'all') {
        const matchId = String(r.armazem_id || '') === warehouseFilter;
        const matchLabel = r.armazem === resolveWarehouseLabel(warehouseFilter);
        if (!matchId && !matchLabel) return false;
      }
      if (search) {
        const q = search.toLowerCase();
        const matches =
          r.doc_numero.toLowerCase().includes(q) ||
          r.cliente.toLowerCase().includes(q) ||
          r.descricao.toLowerCase().includes(q) ||
          r.armazem.toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (dateFrom) {
        const rowDate = r.data_doc ? new Date(r.data_doc) : null;
        if (rowDate && rowDate < new Date(dateFrom)) return false;
      }
      if (dateTo) {
        const rowDate = r.data_doc ? new Date(r.data_doc) : null;
        if (rowDate && rowDate > new Date(dateTo + 'T23:59:59')) return false;
      }
      return true;
    });
  }, [rows, search, warehouseFilter, dateFrom, dateTo, resolveWarehouseLabel]);

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selected.size === filtered.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.map((r) => r.id)));
    }
  };

  // Ajusta saldo do armazém na tabela stock_saldos quando aplicável
  const adjustWarehouseBalance = async (
    prodId: string | number | null | undefined,
    whId: string | number | null | undefined,
    deltaQty: number
  ) => {
    if (!prodId || !whId || !empresaId || isNaN(deltaQty) || deltaQty === 0) return;
    const { data: existing } = await supabase
      .from('stock_saldos')
      .select('id, quantidade_disponivel')
      .eq('empresa_id', empresaId)
      .eq('product_id', String(prodId))
      .eq('armazem_id', String(whId))
      .maybeSingle();

    if (existing) {
      const nextQty = Math.max(0, Number(existing.quantidade_disponivel || 0) + deltaQty);
      await supabase
        .from('stock_saldos')
        .update({ quantidade_disponivel: nextQty, updated_at: new Date().toISOString() })
        .eq('id', existing.id);
    } else {
      await supabase.from('stock_saldos').insert([
        {
          empresa_id: empresaId,
          product_id: String(prodId),
          armazem_id: String(whId),
          quantidade_disponivel: Math.max(0, deltaQty),
          quantidade_reservada: 0,
          updated_at: new Date().toISOString(),
        },
      ]);
    }
  };

  const handleOpenTransferModal = () => {
    if (selected.size === 0) {
      toast.error('Selecione pelo menos uma linha para transferir');
      return;
    }
    if (warehouses.length === 0) {
      toast.error('Registe pelo menos um armazém antes de transferir saídas.');
      return;
    }
    setTargetWarehouseId(String(warehouses[0]?.id || ''));
    setTransferNotes('');
    setShowTransferModal(true);
  };

  const handleConfirmTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetWarehouseId) {
      toast.error('Selecione o armazém de destino.');
      return;
    }
    const targetWh = warehouses.find((w: any) => String(w.id) === String(targetWarehouseId));
    const targetWhName = targetWh?.name || targetWh?.nome || `Armazém #${targetWarehouseId}`;
    const selectedRows = rows.filter((r) => selected.has(r.id));
    if (selectedRows.length === 0) return;

    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const destWhIdNum = isNaN(Number(targetWarehouseId)) ? targetWarehouseId : Number(targetWarehouseId);

      // Pré-carregar todos os documentos referenciados em uma única consulta paralela
      const uniqueDocIds = Array.from(
        new Set(selectedRows.filter((r) => r.source !== 'mov' && r.doc_id).map((r) => r.doc_id!))
      );
      const docCache = new Map<string, any>();
      if (uniqueDocIds.length > 0) {
        const { data: docsData } = await supabase
          .from('documentos_emitidos')
          .select('id, detalhes')
          .in('id', uniqueDocIds)
          .eq('empresa_id', empresaId);
        (docsData || []).forEach((d: any) => docCache.set(String(d.id), d));
      }

      const movRows = selectedRows.filter((r) => r.source === 'mov' && r.mov_id);
      const docRowsToProcess = selectedRows.filter((r) => !(r.source === 'mov' && r.mov_id) && r.doc_id);

      // Executar movimentações e ajustes de saldo de linhas de movimento em paralelo
      const movTasks = movRows.map(async (row) => {
        const ops: Promise<any>[] = [];
        if (row.product_id) {
          if (row.armazem_id && String(row.armazem_id) !== String(targetWarehouseId)) {
            ops.push(adjustWarehouseBalance(row.product_id, row.armazem_id, +row.quantidade));
          }
          ops.push(adjustWarehouseBalance(row.product_id, targetWarehouseId, -row.quantidade));
        }

        ops.push(
          Promise.resolve(
            supabase
              .from('movimentacoes_stock')
              .update({
                warehouse_id: typeof destWhIdNum === 'number' ? destWhIdNum : null,
                armazem_id: String(targetWarehouseId),
                armazem_origem_id: row.armazem_id ? String(row.armazem_id) : null,
                armazem_destino_id: String(targetWarehouseId),
                warehouse_name: targetWhName,
                to_warehouse_name: targetWhName,
                observacoes: transferNotes || `Saída realocada de ${row.armazem} para ${targetWhName}`,
              })
              .eq('id', row.mov_id)
              .eq('empresa_id', empresaId)
          )
        );

        ops.push(
          Promise.resolve(
            supabase.from('movimentacoes_stock').insert([
              {
                empresa_id: empresaId,
                product_id: row.product_id ? Number(row.product_id) || row.product_id : null,
                produto_id: row.product_id ? String(row.product_id) : null,
                product_name: row.descricao,
                type: 'transfer',
                tipo: 'transferencia',
                subtipo: 'transferencia_saida',
                quantity: row.quantidade,
                quantidade: row.quantidade,
                armazem_id: row.armazem_id ? String(row.armazem_id) : 'NA',
                armazem_origem_id: row.armazem_id ? String(row.armazem_id) : 'NA',
                armazem_destino_id: String(targetWarehouseId),
                warehouse_name: row.armazem,
                to_warehouse_name: targetWhName,
                numero_documento: row.doc_numero,
                cliente_nome: row.cliente,
                description: `Transferência de saída (${row.doc_numero}): ${row.armazem} → ${targetWhName}${transferNotes ? ` • ${transferNotes}` : ''}`,
                created_by: user?.id || null,
                created_by_nome: user?.nome || user?.name || user?.email || 'Utilizador',
                created_at: nowIso,
              },
            ])
          )
        );

        await Promise.all(ops);
      });

      // Agrupar atualizações de linhas por doc_id para evitar escritas concorrentes no mesmo JSON detalhes
      const docRowsById = new Map<string, SaidaRow[]>();
      docRowsToProcess.forEach((row) => {
        const key = String(row.doc_id);
        const list = docRowsById.get(key) || [];
        list.push(row);
        docRowsById.set(key, list);
      });

      const docTasks = Array.from(docRowsById.entries()).map(async ([docIdKey, docLines]) => {
        const docRec = docCache.get(docIdKey);
        if (!docRec) return;

        let detalhes = Array.isArray(docRec.detalhes)
          ? [...docRec.detalhes]
          : (docRec.detalhes && typeof docRec.detalhes === 'object' ? { ...docRec.detalhes } : docRec.detalhes);

        const balanceOps: Promise<any>[] = [];
        for (const row of docLines) {
          if (Array.isArray(detalhes) && row.line_index !== undefined && detalhes[row.line_index]) {
            detalhes[row.line_index] = {
              ...detalhes[row.line_index],
              armazem: targetWhName,
              armazem_nome: targetWhName,
              armazem_id: targetWarehouseId,
              warehouse_id: destWhIdNum,
            };
          } else if (detalhes && typeof detalhes === 'object') {
            const key = Array.isArray(detalhes.itens) ? 'itens' : Array.isArray(detalhes.linhas) ? 'linhas' : 'items';
            if (Array.isArray(detalhes[key]) && row.line_index !== undefined && detalhes[key][row.line_index]) {
              const clonedArr = [...detalhes[key]];
              clonedArr[row.line_index] = {
                ...clonedArr[row.line_index],
                armazem: targetWhName,
                armazem_nome: targetWhName,
                armazem_id: targetWarehouseId,
                warehouse_id: destWhIdNum,
              };
              detalhes[key] = clonedArr;
            }
          }

          if (row.product_id) {
            if (row.armazem_id && String(row.armazem_id) !== String(targetWarehouseId)) {
              balanceOps.push(adjustWarehouseBalance(row.product_id, row.armazem_id, +row.quantidade));
            }
            balanceOps.push(adjustWarehouseBalance(row.product_id, targetWarehouseId, -row.quantidade));
          }
        }

        await Promise.all([
          Promise.resolve(
            supabase
              .from('documentos_emitidos')
              .update({ detalhes })
              .eq('id', docRec.id)
              .eq('empresa_id', empresaId)
          ),
          ...balanceOps,
        ]);
      });

      await Promise.all([...movTasks, ...docTasks]);

      toast.success(`${selectedRows.length} saída(s) transferida(s) para "${targetWhName}" e sincronizadas com o banco de dados!`);
      setShowTransferModal(false);
      setSelected(new Set());
      if (onRefresh) await onRefresh();
      await fetchData();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao transferir saída(s) entre armazéns.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoverNA = async () => {
    if (selected.size === 0) {
      toast.error('Selecione pelo menos uma linha');
      return;
    }
    const selectedRows = rows.filter((r) => selected.has(r.id));
    if (selectedRows.length === 0) return;

    setSubmitting(true);
    try {
      const uniqueDocIds = Array.from(
        new Set(selectedRows.filter((r) => !(r.source === 'mov' && r.mov_id) && r.doc_id).map((r) => r.doc_id!))
      );
      const docCache = new Map<string, any>();
      if (uniqueDocIds.length > 0) {
        const { data: docsData } = await supabase
          .from('documentos_emitidos')
          .select('id, detalhes')
          .in('id', uniqueDocIds)
          .eq('empresa_id', empresaId);
        (docsData || []).forEach((d: any) => docCache.set(String(d.id), d));
      }

      const movRows = selectedRows.filter((r) => r.source === 'mov' && r.mov_id);
      const docRowsToProcess = selectedRows.filter((r) => !(r.source === 'mov' && r.mov_id) && r.doc_id);

      const movTasks = movRows.map(async (row) => {
        const ops: Promise<any>[] = [];
        if (row.product_id) {
          if (row.armazem_id) {
            ops.push(adjustWarehouseBalance(row.product_id, row.armazem_id, +row.quantidade));
          }
          const prod = products.find((p: any) => String(p.id) === String(row.product_id));
          if (prod) {
            const curStock = Number(prod.stock_quantity ?? prod.stock_atual ?? 0);
            const nextStock = curStock + row.quantidade;
            ops.push(
              Promise.resolve(
                supabase
                  .from('produtos')
                  .update({
                    stock_quantity: nextStock,
                    stock_atual: nextStock,
                    stock: nextStock,
                    estoque_atual: nextStock,
                  })
                  .eq('id', prod.id)
                  .eq('empresa_id', empresaId)
              )
            );
          }
        }

        ops.push(
          Promise.resolve(
            supabase
              .from('movimentacoes_stock')
              .delete()
              .eq('id', row.mov_id)
              .eq('empresa_id', empresaId)
          )
        );

        await Promise.all(ops);
      });

      const docRowsById = new Map<string, SaidaRow[]>();
      docRowsToProcess.forEach((row) => {
        const key = String(row.doc_id);
        const list = docRowsById.get(key) || [];
        list.push(row);
        docRowsById.set(key, list);
      });

      const docTasks = Array.from(docRowsById.entries()).map(async ([docIdKey, docLines]) => {
        const docRec = docCache.get(docIdKey);
        if (!docRec) return;

        let detalhes = Array.isArray(docRec.detalhes)
          ? [...docRec.detalhes]
          : (docRec.detalhes && typeof docRec.detalhes === 'object' ? { ...docRec.detalhes } : docRec.detalhes);

        const balanceOps: Promise<any>[] = [];
        for (const row of docLines) {
          if (Array.isArray(detalhes) && row.line_index !== undefined && detalhes[row.line_index]) {
            detalhes[row.line_index] = {
              ...detalhes[row.line_index],
              armazem: 'NA',
              armazem_nome: 'NA',
              armazem_id: null,
              warehouse_id: null,
            };
          } else if (detalhes && typeof detalhes === 'object') {
            const key = Array.isArray(detalhes.itens) ? 'itens' : Array.isArray(detalhes.linhas) ? 'linhas' : 'items';
            if (Array.isArray(detalhes[key]) && row.line_index !== undefined && detalhes[key][row.line_index]) {
              const clonedArr = [...detalhes[key]];
              clonedArr[row.line_index] = {
                ...clonedArr[row.line_index],
                armazem: 'NA',
                armazem_nome: 'NA',
                armazem_id: null,
                warehouse_id: null,
              };
              detalhes[key] = clonedArr;
            }
          }
          if (row.product_id && row.armazem_id) {
            balanceOps.push(adjustWarehouseBalance(row.product_id, row.armazem_id, +row.quantidade));
          }
        }

        await Promise.all([
          Promise.resolve(
            supabase
              .from('documentos_emitidos')
              .update({ detalhes })
              .eq('id', docRec.id)
              .eq('empresa_id', empresaId)
          ),
          ...balanceOps,
        ]);
      });

      await Promise.all([...movTasks, ...docTasks]);

      toast.success(`Saída do armazém removida (NA) para ${selectedRows.length} registo(s) e sincronizada com o banco de dados!`);
      setSelected(new Set());
      if (onRefresh) await onRefresh();
      await fetchData();
    } catch (err: any) {
      toast.error(err?.message || 'Erro ao remover saída do armazém.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePrintMovementReport = () => {
    const win = window.open('', '_blank', 'width=980,height=740');
    if (!win) {
      toast.error('Permita pop-ups para gerar e imprimir o relatório de movimentação.');
      return;
    }
    const empNome = companyData?.nome_empresa || companyData?.nome || companyData?.name || 'IMATEC SOFTWARE';
    const empNif = companyData?.nif || '---';
    const totalQtd = filtered.reduce((acc, r) => acc + Number(r.quantidade || 0), 0);
    const totalValor = filtered.reduce((acc, r) => acc + Number(r.quantidade || 0) * Number(r.valor_unitario || 0), 0);

    const rowsHtml = filtered
      .map(
        (r, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td>${fmtDate(r.data_doc)}</td>
          <td style="font-family:monospace;font-weight:700;">${r.doc_numero || '-'}</td>
          <td>${r.doc_tipo}</td>
          <td>${r.cliente}</td>
          <td>${r.descricao}</td>
          <td style="text-align:right;font-weight:700;">${r.quantidade} ${r.unidade}</td>
          <td>${r.armazem}</td>
        </tr>`
      )
      .join('');

    win.document.write(`
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Relatório de Movimentação e Saídas de Stock</title>
          <style>
            @page { size: A4 landscape; margin: 12mm; }
            body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; padding: 12px; font-size: 11px; }
            .hdr { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #003366; padding-bottom: 10px; margin-bottom: 12px; }
            .hdr h1 { margin: 0; font-size: 16px; color: #003366; text-transform: uppercase; }
            .meta { font-size: 10px; color: #475569; margin-top: 4px; }
            .cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px; }
            .card { border: 1px solid #cbd5e1; padding: 8px 10px; background: #f8fafc; }
            .card span { display: block; font-size: 9px; text-transform: uppercase; color: #64748b; font-weight: 700; }
            .card strong { font-size: 13px; color: #003366; }
            table { width: 100%; border-collapse: collapse; font-size: 10px; }
            th { background: #003366; color: #fff; text-align: left; padding: 6px 8px; text-transform: uppercase; font-size: 9px; }
            td { border-bottom: 1px solid #e2e8f0; padding: 5px 8px; }
            tr:nth-child(even) td { background: #f8fafc; }
          </style>
        </head>
        <body>
          <div class="hdr">
            <div>
              <h1>Relatório de Movimentação — Gestão de Saídas de Stock</h1>
              <div class="meta"><strong>${empNome}</strong> • NIF: ${empNif} • Período: ${dateFrom || 'Início'} até ${dateTo || 'Hoje'}</div>
            </div>
            <div class="meta" style="text-align:right;">
              Emitido em ${new Date().toLocaleString('pt-PT')}<br/>
              Filtro Armazém: ${warehouseFilter === 'all' ? 'Todos' : resolveWarehouseLabel(warehouseFilter)}
            </div>
          </div>
          <div class="cards">
            <div class="card"><span>Total de Registos</span><strong>${filtered.length}</strong></div>
            <div class="card"><span>Quantidade Total Movimentada</span><strong>${totalQtd.toLocaleString('pt-PT')}</strong></div>
            <div class="card"><span>Armazéns Envolvidos</span><strong>${new Set(filtered.map(r => r.armazem)).size}</strong></div>
            <div class="card"><span>Valor Estimado</span><strong>${totalValor.toLocaleString('pt-AO', { minimumFractionDigits: 2 })} Kz</strong></div>
          </div>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Data</th>
                <th>Doc Nº</th>
                <th>Tipo</th>
                <th>Cliente / Destino</th>
                <th>Artigo / Descrição</th>
                <th style="text-align:right;">Qtd</th>
                <th>Armazém</th>
              </tr>
            </thead>
            <tbody>${rowsHtml || '<tr><td colspan="8" style="text-align:center;padding:16px;">Sem movimentos para os filtros selecionados.</td></tr>'}</tbody>
          </table>
          <script>window.onload = function() { window.print(); };</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  const handleExport = () => {
    const header = 'Data Doc,Doc Nº,Doc Tipo,Cliente,Qtd,Descrição,Armazém\n';
    const csvRows = filtered.map((r) =>
      [fmtDate(r.data_doc), r.doc_numero, r.doc_tipo, r.cliente, `${r.quantidade} ${r.unidade}`, r.descricao, r.armazem]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(',')
    );
    const blob = new Blob([header + csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gestao_saidas_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const thCls = 'px-2.5 py-2 text-left text-[10px] font-bold text-zinc-700 whitespace-nowrap border-b-2 border-zinc-200 uppercase tracking-wider';
  const tdCls = 'px-2.5 py-1.5 text-[11px] text-zinc-700 whitespace-nowrap border-b border-zinc-100';

  return (
    <div className="bg-white border border-zinc-200 shadow-sm rounded-lg overflow-hidden">
      {/* Description & Summary Bar */}
      <div className="bg-zinc-50 border-b border-zinc-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-600">
        <p className="leading-relaxed">
          Consultar todas as saídas de stock e linhas emitidas. Transfira saídas entre armazéns, remova saídas (NA) ou gere o relatório oficial de movimentação conectado à base de dados.{' '}
          <button
            onClick={handleReset}
            className="text-[#003366] hover:underline font-bold cursor-pointer"
          >
            Limpar filtros
          </button>
        </p>
        <div className="flex items-center gap-3 font-bold text-[10px] text-zinc-500 uppercase">
          <span>Registos: <strong className="text-[#003366]">{filtered.length}</strong></span>
          <span>Selecionados: <strong className="text-blue-700">{selected.size}</strong></span>
        </div>
      </div>

      {/* Filters & Actions */}
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 border-b border-zinc-200 bg-white">
        <div className="relative">
          <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Pesquisar doc, cliente, artigo..."
            className="pl-7 pr-2.5 py-1.5 border border-zinc-300 text-[11px] w-48 focus:outline-none focus:border-[#003366]"
          />
        </div>

        <select
          value={warehouseFilter}
          onChange={(e) => setWarehouseFilter(e.target.value)}
          className="border border-zinc-300 text-[11px] px-2 py-1.5 bg-zinc-50 font-bold text-zinc-700 focus:outline-none"
        >
          <option value="all">Todos Armazéns</option>
          {warehouses.map((w: any) => (
            <option key={w.id} value={String(w.id)}>
              {w.name || w.nome}
            </option>
          ))}
        </select>

        <label className="text-[10px] text-zinc-500 font-medium">De:</label>
        <input
          type="date"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          className="border border-zinc-300 text-[11px] px-2 py-1 focus:outline-none"
        />
        <label className="text-[10px] text-zinc-500 font-medium">Até:</label>
        <input
          type="date"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          className="border border-zinc-300 text-[11px] px-2 py-1 focus:outline-none"
        />

        <button
          onClick={fetchData}
          disabled={loading}
          className="p-1.5 bg-zinc-100 hover:bg-zinc-200 border border-zinc-200 cursor-pointer"
          title="Sincronizar com Supabase"
        >
          <RefreshCw size={13} className={loading ? 'animate-spin text-blue-600' : 'text-zinc-600'} />
        </button>

        <button
          onClick={handlePrintMovementReport}
          className="flex items-center gap-1 px-2.5 py-1.5 bg-[#003366] hover:bg-[#002244] text-white text-[11px] font-bold cursor-pointer"
          title="Gerar Relatório de Movimentação (A4)"
        >
          <Printer size={12} /> Relatório Movimentação
        </button>

        <button
          onClick={handleExport}
          className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
          title="Exportar CSV / Excel"
        >
          <Download size={12} /> Exportar CSV
        </button>

        {selected.size > 0 && (
          <div className="flex items-center gap-1.5 ml-auto">
            <button
              onClick={handleOpenTransferModal}
              disabled={submitting}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
            >
              <ArrowRightLeft size={12} /> Transferir Armazém ({selected.size})
            </button>
            <button
              onClick={handleRemoverNA}
              disabled={submitting}
              className="flex items-center gap-1 px-2.5 py-1.5 bg-orange-600 hover:bg-orange-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
            >
              <Trash2 size={12} /> Remover Saída (NA)
            </button>
          </div>
        )}
      </div>

      {/* Title bar */}
      <div className="bg-[#003366] px-4 py-2 text-center">
        <span className="text-[11px] font-black text-white uppercase tracking-widest">
          GESTÃO DE SAÍDAS E MOVIMENTAÇÃO POR ARMAZÉM
        </span>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-zinc-50">
              <th className="px-2.5 py-2 w-8 border-b-2 border-zinc-200">
                <input
                  type="checkbox"
                  checked={selected.size === filtered.length && filtered.length > 0}
                  onChange={toggleAll}
                  className="cursor-pointer"
                />
              </th>
              <th className={thCls}>Data Doc</th>
              <th className={thCls}>Doc Nº</th>
              <th className={thCls}>Tipo</th>
              <th className={thCls}>Cliente / Destino</th>
              <th className={thCls}>Qtd</th>
              <th className={thCls}>Artigo / Descrição</th>
              <th className={thCls}>Armazém</th>
              <th className={`${thCls} text-right`}>Sel.</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={9} className="text-center py-8 text-xs text-zinc-500">
                  <RefreshCw size={16} className="animate-spin mx-auto mb-1 text-blue-500" />
                  A carregar saídas do banco de dados...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="text-center py-8 text-zinc-400 text-xs italic">
                  Sem saídas de stock registadas para os filtros selecionados
                </td>
              </tr>
            ) : (
              filtered.map((row) => (
                <tr
                  key={row.id}
                  className={`hover:bg-blue-50/50 transition-colors ${selected.has(row.id) ? 'bg-blue-50' : ''}`}
                >
                  <td className="px-2.5 py-1.5 border-b border-zinc-100">
                    <input
                      type="checkbox"
                      checked={selected.has(row.id)}
                      onChange={() => toggleSelect(row.id)}
                      className="cursor-pointer"
                    />
                  </td>
                  <td className={tdCls}>{fmtDate(row.data_doc)}</td>
                  <td className={`${tdCls} text-[#003366] font-mono font-bold`}>{row.doc_numero || '-'}</td>
                  <td className={tdCls}>
                    <span className="px-1.5 py-0.5 bg-zinc-100 text-zinc-700 text-[10px] font-bold rounded">
                      {row.doc_tipo}
                    </span>
                  </td>
                  <td className={`${tdCls} text-zinc-800 font-medium`}>{row.cliente}</td>
                  <td className={`${tdCls} font-mono font-bold text-rose-700`}>{row.quantidade} {row.unidade}</td>
                  <td className={`${tdCls} text-zinc-800 font-medium`}>{row.descricao}</td>
                  <td className={tdCls}>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${row.armazem === 'NA' ? 'bg-amber-100 text-amber-800' : 'bg-blue-50 text-[#003366]'}`}>
                      {row.armazem}
                    </span>
                  </td>
                  <td className="px-2.5 py-1.5 border-b border-zinc-100 text-right">
                    <input
                      type="checkbox"
                      checked={selected.has(row.id)}
                      onChange={() => toggleSelect(row.id)}
                      className="cursor-pointer"
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Footer */}
      <div className="px-4 py-2.5 bg-zinc-50 border-t border-zinc-200 flex items-center justify-between">
        <span className="text-[10px] text-zinc-500">
          {filtered.length} linha(s) | {selected.size} selecionada(s)
        </span>
        <div className="flex items-center gap-1 text-[10px] text-zinc-500">
          <FileText size={11} />
          Gestão de Saídas Conectada ao Supabase
        </div>
      </div>

      {/* Modal Transferência de Saídas entre Armazéns */}
      {showTransferModal && (
        <div className="fixed inset-0 z-[200] bg-zinc-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleConfirmTransfer} className="bg-white border border-zinc-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-[#003366] text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Building2 size={17} />
                <h3 className="text-xs font-black uppercase tracking-wider">Alterar Armazém da Saída ({selected.size})</h3>
              </div>
              <button type="button" onClick={() => setShowTransferModal(false)} className="text-white/80 hover:text-white cursor-pointer">
                <X size={18} />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs">
              <div className="bg-blue-50 border border-blue-200 p-3 text-[#003366] text-[11px]">
                As <strong>{selected.size}</strong> saída(s) selecionada(s) serão transferidas para o novo armazém, ajustando os saldos de origem/destino e registando movimento de auditoria no Supabase.
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Armazém de Destino *</label>
                <select
                  value={targetWarehouseId}
                  onChange={(e) => setTargetWarehouseId(e.target.value)}
                  required
                  className="w-full bg-zinc-50 border border-zinc-300 px-3 py-2 text-xs font-bold focus:outline-none focus:border-[#003366]"
                >
                  <option value="">-- Selecione o armazém --</option>
                  {warehouses.map((w: any) => (
                    <option key={w.id} value={String(w.id)}>
                      {w.name || w.nome}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-600 mb-1">Motivo / Observações</label>
                <textarea
                  rows={2}
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  placeholder="Ex: Correção de armazém de expedição ou realocação interna..."
                  className="w-full bg-zinc-50 border border-zinc-300 px-3 py-2 text-xs focus:outline-none focus:border-[#003366]"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-zinc-200">
                <button
                  type="button"
                  onClick={() => setShowTransferModal(false)}
                  className="px-4 py-2 border border-zinc-300 text-zinc-600 font-bold uppercase cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-[#003366] hover:bg-[#002244] text-white px-5 py-2 font-bold uppercase flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 size={14} /> {submitting ? 'A transferir...' : 'Confirmar Transferência'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
