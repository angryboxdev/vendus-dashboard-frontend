import type { CashFlowReport, CashFlowToClassify, CashFlowToHandle } from "../../entities/cash-flow.ts";
import type { DreEntries, DreParameters, DreReport, DreRestaurantSales, ResolvedDreParameters } from "../../entities/dre.ts";
import type { DeliveryExtras } from "../in/dre-parameters.port.ts";
import type { SalesReconciliation } from "../../entities/sales-reconciliation.ts";

export interface CashFlowApiPort {
  getCashFlow(year: number, month: number): Promise<CashFlowReport>;
  /** null sem permissão (403). */
  getToHandle(): Promise<CashFlowToHandle | null>;
  /** Por classificar e passagens prováveis do mês (com descritivos); null sem permissão de Bancos (403). */
  getToClassify(year: number, month: number): Promise<CashFlowToClassify | null>;
  /** Confirma uma passagem: os dois movimentos deixam de contar no fluxo. */
  confirmPassThrough(year: number, month: number, creditId: string, debitId: string): Promise<void>;
  /** `withRestaurantSales: false` → rápido, sem as vendas do Vendus (`?restaurante=0`). */
  getDre(year: number, month: number, withRestaurantSales?: boolean): Promise<DreReport>;
  /** Só as vendas do restaurante (Vendus) — a parte lenta da DRE. */
  getDreRestaurantSales(year: number, month: number): Promise<DreRestaurantSales>;
  /** Pagamentos por trás de cada rubrica da DRE; null sem permissão de Bancos (403). */
  getDreEntries(year: number, month: number): Promise<DreEntries | null>;
  getSalesReconciliation(year: number, month: number): Promise<SalesReconciliation>;
  getDreParameters(year: number, month: number): Promise<ResolvedDreParameters>;
  saveDreParameters(year: number, month: number, parameters: DreParameters): Promise<ResolvedDreParameters>;
  /** Ads e mercadoria oferecida do mês (lançados à mão no fim do mês). */
  saveDeliveryExtras(year: number, month: number, extras: DeliveryExtras): Promise<ResolvedDreParameters>;
}
