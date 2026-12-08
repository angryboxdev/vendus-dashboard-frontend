import { useCallback, useState } from "react";
import type { CashFlowMode } from "../../domain/services/cash-flow-flows.ts";

const STORAGE_SLOT = "cash-flow:mode";

function readMode(): CashFlowMode {
  try {
    return localStorage.getItem(STORAGE_SLOT) === "real" ? "real" : "operational";
  } catch {
    return "operational";
  }
}

/** Operacional | Real — abre em Operacional e o browser lembra-se da última escolha (decisão de 2026-12-08). */
export function useCashFlowMode(): [CashFlowMode, (mode: CashFlowMode) => void] {
  const [mode, setMode] = useState<CashFlowMode>(readMode);
  const choose = useCallback((next: CashFlowMode) => {
    setMode(next);
    try {
      localStorage.setItem(STORAGE_SLOT, next);
    } catch {
      // Sem armazenamento (modo privado): a escolha vale só nesta visita.
    }
  }, []);
  return [mode, choose];
}
