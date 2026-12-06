import { useCallback, useSyncExternalStore } from "react";
import type { BatchConfirmPort, BatchConfirmResult } from "../../domain/ports/in/finance.ports.ts";
import { useFinanceV2Module, type FinanceV2Module } from "../../finance-v2.module.tsx";

/**
 * «Confirmar as prontas» em segundo plano (2026-12-06, «rápido, claro e fluido»): a janela fecha logo,
 * as faturas saem de «Por rever» no momento e o lote corre aqui — fora da página, por isso continua se
 * o utilizador mudar de ecrã dentro da app. No fim fica o resultado (com as que falharam, que voltam a
 * «Por rever»). Fechar o separador a meio é seguro: cada confirmação é uma operação inteira no servidor;
 * as que não chegaram a ir ficam por rever.
 */
export interface BatchRunState {
  /** Faturas do lote em curso (escondidas de «Por rever» enquanto corre). */
  ids: readonly string[];
  running: boolean;
  done: number;
  result: BatchConfirmResult | null;
  error: string | null;
}

const SUCCESS_NOTICE_MS = 6_000;

const IDLE: BatchRunState = { ids: [], running: false, done: 0, result: null, error: null };

class BatchRun {
  state: BatchRunState = IDLE;
  private readonly listeners = new Set<() => void>();
  private readonly port: BatchConfirmPort;
  constructor(port: BatchConfirmPort) {
    this.port = port;
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => void this.listeners.delete(l);
  };
  private set(patch: Partial<BatchRunState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  start(ids: readonly string[], pendingLines: ReadonlySet<string>): void {
    if (this.state.running || ids.length === 0) return;
    this.set({ ids, running: true, done: 0, result: null, error: null });
    this.port
      .execute(ids, pendingLines, (done) => this.set({ done }))
      .then((result) => {
        this.set({ running: false, result });
        // Tudo bem: o aviso sai sozinho. Com problemas, fica até o utilizador o fechar.
        if (!result.failed.length && !result.skipped.length) setTimeout(() => this.state.result === result && this.dismiss(), SUCCESS_NOTICE_MS);
      })
      .catch(() => this.set({ running: false, error: "A confirmação parou a meio. As que já foram confirmadas ficam; as outras voltaram a «Por rever»." }));
  }

  dismiss(): void {
    if (!this.state.running) this.set(IDLE);
  }
}

const runs = new WeakMap<FinanceV2Module, BatchRun>();
function runFor(mod: FinanceV2Module): BatchRun {
  let r = runs.get(mod);
  if (!r) runs.set(mod, (r = new BatchRun(mod.batchConfirm)));
  return r;
}

export function useBatchRun() {
  const run = runFor(useFinanceV2Module());
  const state = useSyncExternalStore(run.subscribe, () => run.state);
  const start = useCallback((ids: readonly string[], pending: ReadonlySet<string>) => run.start(ids, pending), [run]);
  const dismiss = useCallback(() => run.dismiss(), [run]);
  /** Faturas a esconder de «Por rever»: as do lote em curso e, depois, as confirmadas (até a lista se atualizar). */
  const hidden = new Set(state.running ? state.ids : (state.result?.confirmed ?? []));
  return { state, start, dismiss, hidden };
}
