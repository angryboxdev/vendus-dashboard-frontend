import { createContext, useContext, useState, type ReactNode } from "react";
import { currentPeriod, type Period } from "../../domain/entities/period.ts";
import { todayYmd } from "./format.ts";

const KEY = "finance-v2.period";

function readStored(): Period | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Period) : null;
  } catch {
    return null;
  }
}

const PeriodContext = createContext<{ period: Period; setPeriod: (p: Period) => void } | null>(null);

/** Período comum a todo o financeiro (Q24): o mesmo em todas as páginas e guardado na sessão. */
export function PeriodProvider({ children }: { children: ReactNode }) {
  const [period, setState] = useState<Period>(() => readStored() ?? currentPeriod(todayYmd()));
  const setPeriod = (p: Period) => {
    setState(p);
    try {
      sessionStorage.setItem(KEY, JSON.stringify(p));
    } catch {
      /* sem armazenamento: fica só em memória */
    }
  };
  return <PeriodContext.Provider value={{ period, setPeriod }}>{children}</PeriodContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePeriod() {
  const ctx = useContext(PeriodContext);
  if (!ctx) throw new Error("usePeriod must be used inside PeriodProvider");
  return ctx;
}
