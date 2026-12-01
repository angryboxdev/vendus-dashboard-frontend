/** Rotas do protótipo (só Admin; sem entrada no menu até ser aprovado). Três opções de desenho. */
export const PROTOTYPE_BASE = "/prototipo/financeiro";
export const SETTINGS_PATH = "/prototipo/configuracoes/faturas";

export type Variant = "a" | "b" | "c";

export const VARIANT_LABEL: Record<Variant, string> = {
  a: "A · Clássica",
  b: "B · Caixa de entrada",
  c: "C · Guiada",
};

export function variantPaths(v: Variant): { invoices: string; review: (id: string) => string } {
  if (v === "b") return { invoices: `${PROTOTYPE_BASE}/b/faturas`, review: (id) => `${PROTOTYPE_BASE}/b/faturas?sel=${encodeURIComponent(id)}` };
  if (v === "c") return { invoices: `${PROTOTYPE_BASE}/c/faturas`, review: (id) => `${PROTOTYPE_BASE}/c/faturas/rever/${encodeURIComponent(id)}` };
  return { invoices: `${PROTOTYPE_BASE}/faturas`, review: (id) => `${PROTOTYPE_BASE}/faturas/rever/${encodeURIComponent(id)}` };
}

export function variantFromPath(pathname: string): Variant {
  if (pathname.startsWith(`${PROTOTYPE_BASE}/b/`)) return "b";
  if (pathname.startsWith(`${PROTOTYPE_BASE}/c/`)) return "c";
  return "a";
}

/** Opção A (mantidos para compatibilidade). */
export const INVOICES_PATH = variantPaths("a").invoices;
export const REVIEW_PATH = `${PROTOTYPE_BASE}/faturas/rever`;
