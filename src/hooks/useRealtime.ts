import { useEffect, useRef } from "react";
import { supabase } from "../lib/supabase";

/**
 * ==============================
 * REALTIME MANAGER GLOBAL
 * ==============================
 */
const activeChannels = new Map();

/**
 * ==============================
 * 1. HOOK PRINCIPAL REALTIME
 * ==============================
 */
export function useRealtime(table: string, onChange: (payload: any) => void, empresaId?: string | null) {
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    const channelKey = empresaId ? `${table}:${empresaId}` : table;
    if (activeChannels.has(channelKey)) {
      return;
    }

    const filterConfig: any = {
      event: "*",
      schema: "public",
      table: table,
    };
    if (empresaId) {
      filterConfig.filter = `empresa_id=eq.${empresaId}`;
    }

    const channel = supabase
      .channel(`${channelKey}-channel`)
      .on(
        "postgres_changes",
        filterConfig,
        (payload) => {
          try {
            if (onChangeRef.current) {
              const result: any = onChangeRef.current(payload);
              if (result && typeof result.catch === 'function') {
                result.catch((err: any) => console.error("Erro assíncrono no callback Realtime:", err));
              }
            }
          } catch (err) {
            console.error("Erro no callback Realtime:", err);
          }
        }
      )
      .subscribe((status, err) => {
        const errMsg = err?.message || String(err || '');
        const isTransportError = errMsg.includes('transport failure') || errMsg.includes('WebSocket');

        if (status === 'SUBSCRIBED') {
          console.log(`Realtime [${channelKey}] ativo.`);
        } else if (err && !isTransportError) {
          console.warn(`Aviso no subscribe [${channelKey}]:`, err);
        }
      });

    activeChannels.set(channelKey, channel);

    return () => {
      supabase.removeChannel(channel);
      activeChannels.delete(channelKey);
    };
  }, [table, empresaId]);
}

/**
 * ==============================
 * 5. PROTEÇÃO GLOBAL DE ERROS
 * ==============================
 */
if (typeof window !== "undefined") {
  window.addEventListener("unhandledrejection", (event) => {
    const reasonStr = event.reason ? String(event.reason?.message || event.reason) : "";
    const lower = reasonStr.toLowerCase();
    if (
      lower.includes("websocket") ||
      lower.includes("hmr") ||
      lower.includes("hot update") ||
      lower.includes("connection") ||
      lower.includes("back-forward cache") ||
      lower.includes("aborterror")
    ) {
      event.preventDefault();
      return;
    }
    console.warn("[Realtime] Unhandled Promise Rejection:", event.reason);
  });
}

/**
 * ==============================
 * 6. FUNÇÃO OPCIONAL DE RESET TOTAL
 * ==============================
 */
export function resetRealtime() {
  activeChannels.forEach((channel, table) => {
    supabase.removeChannel(channel);
    console.log(`Reset channel: ${table}`);
  });

  activeChannels.clear();
}
