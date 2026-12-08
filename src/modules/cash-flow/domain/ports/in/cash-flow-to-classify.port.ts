import type { CashFlowToClassify } from "../../entities/cash-flow.ts";

/** Por classificar e passagens prováveis do mês; null sem permissão de Bancos. */
export interface GetCashFlowToClassifyPort {
  execute(year: number, month: number): Promise<CashFlowToClassify | null>;
}

/** Confirma que uma entrada e uma saída são uma passagem (dinheiro que só atravessou a conta). */
export interface ConfirmPassThroughPort {
  execute(year: number, month: number, creditId: string, debitId: string): Promise<void>;
}
