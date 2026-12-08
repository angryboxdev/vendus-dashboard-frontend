/**
 * Encontrar no documento a linha da fatura em que o utilizador clicou (para fazer zoom e realçar).
 * Recebe o texto do PDF com posições (unidades PDF: origem em baixo à esquerda) — sem depender do
 * leitor de PDF — agrupa-o em linhas visuais e escolhe a que melhor bate com a descrição e os valores.
 */

export interface TextItem {
  page: number;
  str: string;
  /** Canto inferior esquerdo (linha de base). */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextRow {
  page: number;
  text: string;
  /** Caixa em unidades PDF (y0 em baixo, y1 em cima). */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface LineToLocate {
  description: string;
  totalCents: number;
  unitCents?: number;
}

export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9,.]+/g, " ")
    .trim();
}

/** Agrupa os pedaços de texto em linhas visuais (mesma página, mesma altura). */
export function groupRows(items: readonly TextItem[]): TextRow[] {
  const rows: Array<TextRow & { items: TextItem[] }> = [];
  const sorted = [...items].filter((i) => i.str.trim()).sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  for (const it of sorted) {
    const tolerance = Math.max(2, it.height * 0.5);
    const row = rows.find((r) => r.page === it.page && Math.abs(r.items[0]!.y - it.y) <= tolerance);
    if (row) row.items.push(it);
    else rows.push({ page: it.page, text: "", x0: 0, y0: 0, x1: 0, y1: 0, items: [it] });
  }
  return rows.map(({ items: its, page }) => {
    const ordered = its.sort((a, b) => a.x - b.x);
    const h = Math.max(...ordered.map((i) => i.height || 8));
    return {
      page,
      text: ordered.map((i) => i.str).join(" "),
      x0: Math.min(...ordered.map((i) => i.x)),
      x1: Math.max(...ordered.map((i) => i.x + i.width)),
      y0: Math.min(...ordered.map((i) => i.y)) - h * 0.3,
      y1: Math.max(...ordered.map((i) => i.y)) + h,
    };
  });
}

const amountVariants = (cents: number): string[] => {
  const abs = Math.abs(cents) / 100;
  const fixed = abs.toFixed(2);
  const pt = fixed.replace(".", ",");
  const thousands = abs >= 1000 ? [abs.toLocaleString("pt-PT", { minimumFractionDigits: 2 }).replace(/\s/g, ".")] : [];
  return [pt, fixed, ...thousands].map(normalizeText);
};

/** Sem letras repetidas seguidas («mozzarella» → «mozarela»). */
const squeeze = (w: string) => w.replace(/(.)\1+/g, "$1");

/**
 * Palavras parecidas: abreviatura no PDF («ral» de «ralado», com ≥ 3 letras) ou a mesma palavra com
 * letras dobradas/uma letra diferente («mozarela» ↔ «mozzarella»).
 */
export function similarWord(word: string, token: string): boolean {
  const t = token.replace(/[.,]+$/, "");
  if (t.length >= 3 && /^[a-z]+$/.test(t) && word.startsWith(t)) return true;
  if (word.length >= 5 && t.length >= 5 && word.startsWith(t.slice(0, 5)) && Math.abs(word.length - t.length) <= 3) return true;
  const a = squeeze(word);
  const b = squeeze(t);
  if (a.length < 5 || Math.abs(a.length - b.length) > 1) return false;
  let diff = 0;
  for (let i = 0, j = 0; i < a.length && j < b.length; i++, j++) {
    if (a[i] === b[j]) continue;
    diff += 1;
    if (diff > 1) return false;
    if (a.length > b.length) j--;
    else if (b.length > a.length) i--;
  }
  return true;
}

/**
 * Pontuação: fração das palavras da descrição (≥ 3 letras) que aparecem na linha, mais um bónus se o
 * valor da linha (total ou unitário) lá estiver. Devolve a melhor linha acima do mínimo, ou null.
 */
export function locateLine(rows: readonly TextRow[], line: LineToLocate): TextRow | null {
  const words = normalizeText(line.description).split(" ").filter((w) => w.length >= 3 && !/^\d+([.,]\d+)?$/.test(w));
  const amounts = [...amountVariants(line.totalCents), ...(line.unitCents !== undefined ? amountVariants(line.unitCents) : [])];
  let best: { row: TextRow; score: number } | null = null;
  for (const row of rows) {
    const text = ` ${normalizeText(row.text)} `;
    const tokens = new Set(text.trim().split(" "));
    const wordScore = words.length === 0 ? 0 : words.filter((w) => tokens.has(w) || text.includes(` ${w}`) || [...tokens].some((t) => similarWord(w, t))).length / words.length;
    const amountHit = amounts.some((a) => a.length > 0 && text.includes(` ${a}`));
    const score = wordScore + (amountHit ? 0.5 : 0);
    const enough = wordScore >= 0.5 || (amountHit && wordScore >= 0.25) || (words.length === 0 && amountHit);
    if (enough && (!best || score > best.score)) best = { row, score };
  }
  return best?.row ?? null;
}
