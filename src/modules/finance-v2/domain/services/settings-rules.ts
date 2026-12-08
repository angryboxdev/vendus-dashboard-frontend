import type { BranchPackages, FinanceSettings, FinanceSettingsPatch } from "../ports/out/finance-settings.port.ts";

const NO_PACKAGES: BranchPackages = { deliveryPlatforms: false, salesReconciliation: false, stock: false };

/**
 * Aplica uma alteração às configurações e mantém as regras (ADR-0046):
 * - os pacotes só existem no ramo restauração; noutro ramo ficam todos desligados;
 * - o Stock da empresa = pacote Stock ligado; sem ele, o envio de faturas ao Stock desliga-se.
 */
export function applySettingsPatch(current: FinanceSettings, patch: FinanceSettingsPatch): FinanceSettings {
  const next: FinanceSettings = { ...current, ...patch, packages: { ...current.packages, ...patch.packages } };
  if (next.branch !== "restauracao") next.packages = { ...NO_PACKAGES };
  next.stockModuleActive = next.branch === "restauracao" && next.packages.stock;
  if (!next.stockModuleActive) next.sendInvoicesToStock = false;
  return next;
}
