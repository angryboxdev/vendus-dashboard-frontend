import type { DeliveryPlatformKey, DreReport } from "../entities/dre.ts";
import type { DeliveryExtras } from "../ports/in/dre-parameters.port.ts";

const PLATFORM_LABELS: Record<string, string> = { uber_eats: "Uber Eats", glovo: "Glovo", bolt_food: "Bolt Food" };

export const platformLabel = (platform: string) => PLATFORM_LABELS[platform] ?? platform;

/** Parte dos gastos que já está certa (com categoria e com IVA conhecido), em % inteiro; null sem gastos. */
export function dreConfidencePct(report: DreReport): number | null {
  const { totalNetCents, pendingVatCents, unclassifiedCents } = report.expenses;
  if (totalNetCents <= 0) return null;
  // Uma saída sem categoria também não tem IVA conhecido: não contar duas vezes.
  const uncertain = Math.min(totalNetCents, Math.max(pendingVatCents, unclassifiedCents));
  return Math.floor(((totalNetCents - uncertain) / totalNetCents) * 100);
}

/** Taxas dos parâmetros que só servem para reconstituir as plataformas pelo banco (sem extratos). */
export const DELIVERY_RATE_KEYS: ReadonlySet<string> = new Set(["deliverySalesVatPct", "platformCommissionPct", "platformCommissionVatPct", "marketingVatPct"]);

export interface DeliveryParametersUse {
  /** Plataformas do mês com extratos importados: marketing e taxas vêm dos extratos (os parâmetros não contam). */
  fromStatements: { platform: string; marketingNetCents: number }[];
  /** Texto sobre as taxas de delivery; null quando não há extratos no mês (as taxas aplicam-se a todas). */
  ratesNote: string | null;
}

/** O que os parâmetros de delivery ainda decidem no mês, pela origem de cada plataforma na DRE. */
export function deliveryParametersUse(report: DreReport | null): DeliveryParametersUse {
  const platforms = report?.revenue.byPlatform ?? [];
  const fromStatements = platforms.filter((p) => p.source === "statements").map((p) => ({ platform: p.platform, marketingNetCents: p.marketingNetCents }));
  if (fromStatements.length === 0) return { fromStatements, ratesNote: null };
  const names = (list: { platform: string }[]) => list.map((p) => platformLabel(p.platform)).join(", ");
  // Sem extratos (pelo banco ou pelo SAF-T), a comissão sai da taxa dos parâmetros.
  const byBank = platforms.filter((p) => p.source !== "statements");
  return {
    fromStatements,
    ratesNote:
      byBank.length === 0
        ? `Todas as plataformas deste mês têm extratos importados (${names(fromStatements)}): estas taxas não são usadas.`
        : `Usadas só em ${names(byBank)} (sem extratos). ${names(fromStatements)}: pelos extratos importados.`,
  };
}

export const DELIVERY_PLATFORM_KEYS: readonly DeliveryPlatformKey[] = ["uber_eats", "glovo", "bolt_food"];

/** De onde vem a venda de cada plataforma, como se mostra no Mapa. */
export const PLATFORM_SOURCE_LABELS: Record<DreReport["revenue"]["byPlatform"][number]["source"], string> = {
  statements: "Pelos extratos",
  sales_analysis: "Pela Análise de Vendas",
  saft: "Pelo SAF-T do AirMenu",
  bank: "Pelo banco",
};

/**
 * Vendas do delivery no Mapa: cobertura da Análise de Vendas e ads/oferecidas do mês. O Mapa lê as vendas
 * da AirMenu só do que está guardado na Análise de Vendas; o que a AirMenu não dá (ads e mercadoria
 * oferecida) lança-se à mão no fim do mês, nas plataformas sem extrato.
 */
export interface DeliveryExtrasStatus {
  /** Análise de Vendas no mês; null sem a ligação. `missingDays` = dias fechados ainda por guardar. */
  coverage: { storedDays: number; closedDays: number; missingDays: number } | null;
  /** Plataformas onde os valores lançados à mão contam (sem extratos importados). */
  manualPlatforms: DeliveryPlatformKey[];
  /** Já lançados neste mês (mesmo que a zero). */
  confirmed: boolean;
  /** Mês fechado, com delivery sem extratos, e ads/oferecidas ainda por lançar. */
  pending: boolean;
}

export function deliveryExtrasStatus(report: DreReport | null): DeliveryExtrasStatus | null {
  if (!report) return null;
  const sa = report.revenue.salesAnalysis ?? null;
  const withStatements = new Set(report.revenue.byPlatform.filter((p) => p.source === "statements").map((p) => p.platform));
  const manualPlatforms = DELIVERY_PLATFORM_KEYS.filter((k) => !withStatements.has(k));
  const confirmed = report.parameters.deliveryExtrasConfirmed ?? false;
  const hasManualDelivery = report.revenue.byPlatform.some((p) => p.source !== "statements" && p.grossCents > 0);
  return {
    coverage: sa ? { ...sa, missingDays: Math.max(0, sa.closedDays - sa.storedDays) } : null,
    manualPlatforms,
    confirmed,
    pending: !report.period.isCurrentMonth && !confirmed && hasManualDelivery && manualPlatforms.length > 0,
  };
}

/** Formulário «Ads e oferecidas» (euros escritos, por plataforma). */
export interface DeliveryExtrasForm {
  marketing: Record<DeliveryPlatformKey, string>;
  offered: Record<DeliveryPlatformKey, string>;
}

const euroText = (cents: number | undefined) => ((cents ?? 0) / 100).toLocaleString("pt-PT", { maximumFractionDigits: 2, useGrouping: false });

export function toDeliveryExtrasForm(p: { marketingNetCents: Record<DeliveryPlatformKey, number>; offeredNetCents?: Record<DeliveryPlatformKey, number> }): DeliveryExtrasForm {
  const pick = (v: Record<DeliveryPlatformKey, number> | undefined) =>
    Object.fromEntries(DELIVERY_PLATFORM_KEYS.map((k) => [k, euroText(v?.[k])])) as Record<DeliveryPlatformKey, string>;
  return { marketing: pick(p.marketingNetCents), offered: pick(p.offeredNetCents) };
}

/** Formulário → valores a gravar (vazio = 0), ou os campos inválidos (`marketing.uber_eats`, `offered.glovo`…). */
export function fromDeliveryExtrasForm(
  form: DeliveryExtrasForm,
  parseEuro: (s: string) => number | null,
): { ok: true; value: DeliveryExtras } | { ok: false; invalid: string[] } {
  const invalid: string[] = [];
  const read = (field: "marketing" | "offered") => {
    const out = {} as Record<DeliveryPlatformKey, number>;
    for (const k of DELIVERY_PLATFORM_KEYS) {
      const v = form[field][k].trim() === "" ? 0 : parseEuro(form[field][k]);
      if (v === null) invalid.push(`${field}.${k}`);
      else out[k] = v;
    }
    return out;
  };
  const marketingNetCents = read("marketing");
  const offeredNetCents = read("offered");
  return invalid.length > 0 ? { ok: false, invalid } : { ok: true, value: { marketingNetCents, offeredNetCents } };
}
