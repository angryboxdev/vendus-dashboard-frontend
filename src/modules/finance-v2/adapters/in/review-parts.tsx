import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { GlassSegmented } from "./GlassSegmented.tsx";
import { AlertBanner, Button, FIELD, IconChevronDown, IconPlus, IconTrash, LABEL } from "../../../../components/ui/index.ts";
import type { Category, FinanceInvoice, InvoiceField, InvoiceLine, Supplier } from "../../domain/entities/invoice.ts";
import { linesTargetCents, linesTotalCents, shouldOpenDetail, supplierWithSameNif, type ReviewIssue } from "../../domain/services/review.ts";
import { applyMismatchFix, diagnoseLinesMismatch } from "../../domain/services/lines-mismatch.ts";
import { centsToInput, eur, parseEuro } from "./format.ts";
import { GLASS_CARD } from "./glass.ts";

/**
 * Peças da revisão partilhadas pelas três opções do protótipo (A ecrã inteiro, B caixa de
 * entrada, C guiada): só muda a moldura, as regras e os campos são os mesmos.
 */

/** Campos essenciais (Q21): fornecedor, número, datas, categoria, total e IVA. */
export function EssentialFields({ draft, issues, categories, suppliers, update, compact = false }: {
  draft: FinanceInvoice;
  issues: ReviewIssue[];
  categories: Category[];
  suppliers: Supplier[];
  update: (patch: Partial<FinanceInvoice>) => void;
  compact?: boolean;
}) {
  return (
    <>
      <SupplierField invoice={draft} suppliers={suppliers} issues={issues} onChange={(supplier) => update({ supplier })} />
      <div className={`grid gap-4 ${compact ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
        <Field label="Número" issue={issueFor(issues, "number")}>
          <input className={`${FIELD} w-full`} value={draft.number} aria-invalid={isMissing(issues, "number")} onChange={(e) => update({ number: e.target.value })} />
        </Field>
        <Field label="Data" issue={issueFor(issues, "issueDate")}>
          <input type="date" className={`${FIELD} w-full`} value={draft.issueDate} onChange={(e) => update({ issueDate: e.target.value })} />
        </Field>
        <Field label="Vencimento" issue={issueFor(issues, "dueDate")}>
          <input type="date" className={`${FIELD} w-full`} value={draft.dueDate ?? ""} onChange={(e) => update({ dueDate: e.target.value || null })} />
        </Field>
        <Field label="Categoria" issue={issueFor(issues, "category")}>
          <CategorySelect value={draft.categoryId} categories={categories} invalid={isMissing(issues, "category")} onChange={(categoryId) => {
            const stock = categories.find((c) => c.id === categoryId)?.stockByDefault ?? false;
            update({ categoryId, categoryFromHistory: false, sendToStock: draft.sendToStock ?? (stock ? true : null) });
          }} />
        </Field>
        <Field label="Total (com IVA)" issue={issueFor(issues, "total")}>
          <MoneyInput cents={draft.totalCents} invalid={isMissing(issues, "total")} onChange={(totalCents) => update({ totalCents })} />
        </Field>
        <Field label="IVA" issue={issueFor(issues, "vat")}>
          <MoneyInput cents={draft.vatCents} onChange={(vatCents) => update({ vatCents })} />
        </Field>
      </div>
    </>
  );
}

/** Interruptor «Isto entra no stock?» (Q23). */
export function StockToggle({ draft, update }: { draft: FinanceInvoice; update: (patch: Partial<FinanceInvoice>) => void }) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink">Isto entra no stock?</p>
        <GlassSegmented<"yes" | "no">
          label="Entra no stock"
          value={draft.sendToStock ? "yes" : "no"}
          onChange={(v) => update({ sendToStock: v === "yes" })}
          items={[{ key: "yes", label: "Sim" }, { key: "no", label: "Não" }]}
        />
      </div>
      <p className="text-xs text-ink-muted">
        {draft.sendToStock ? "Depois de confirmar, as linhas vão para «Compras por rever» no Stock." : "Despesa sem efeito no stock."}
      </p>
    </div>
  );
}

/** Resumo do rodapé: o que falta, avisos ou «Tudo certo». */
export function IssuesSummary({ issues }: { issues: ReviewIssue[] }) {
  const blocking = issues.filter((i) => i.blocking);
  return (
    <p className="min-w-0 flex-1 text-sm" aria-live="polite">
      {blocking.length > 0 ? (
        <span className="text-red-700">Falta: {blocking.map((b) => (b.kind === "mismatch" ? "acertar as linhas (ver Detalhe)" : b.kind === "duplicate" ? "apagar a repetida ou corrigir o número" : b.field === "lines" ? "descrever e classificar a linha acrescentada" : b.message.replace(" em falta", "").toLowerCase())).join(", ")}</span>
      ) : issues.length > 0 ? (
        <span className="text-amber-700">{issues.length} {issues.length === 1 ? "aviso" : "avisos"} — confirme se está tudo certo</span>
      ) : (
        <span className="text-emerald-700">Tudo certo</span>
      )}
    </p>
  );
}

/**
 * Duplicada (mesmo número) ou possível duplicada (mesma data e total, outro número): diz QUAL é a
 * outra, abre-a e deixa apagar esta (2026-12-06).
 */
export function DuplicateWarning({ draft, partner, partnerHref, onDelete }: { draft: FinanceInvoice; partner: FinanceInvoice | null; partnerHref: string | null; onDelete?: (() => void) | undefined }) {
  const same = !!draft.duplicateOf;
  if (!same && !draft.possibleDuplicateOf) return null;
  const other = partner ? `a fatura${partner.entryNumber != null ? ` Nº ${partner.entryNumber}` : ""}${partner.reviewStatus === "confirmed" ? " (já confirmada)" : " (também por rever)"}` : "outra fatura";
  return (
    <AlertBanner tone={same ? "danger" : "warning"} title={same ? "Fatura repetida" : "Possível duplicada"}>
      <p>
        {same
          ? `É a mesma que ${other}: mesmo fornecedor e mesmo número (${draft.number}). Só uma pode ficar.`
          : `Há ${other} deste fornecedor com a mesma data e o mesmo total, mas com outro número. Confirme que não é a mesma.`}
      </p>
      {(partnerHref || onDelete) && (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          {partnerHref && partner && (
            <Link to={partnerHref} className="text-sm font-semibold text-brand-600 hover:underline">
              Abrir {partner.entryNumber != null ? `a Nº ${partner.entryNumber}` : "a outra"}
            </Link>
          )}
          {onDelete && (
            <Button size="sm" variant="danger" icon={<IconTrash size={14} />} onClick={onDelete}>
              Apagar esta
            </Button>
          )}
        </div>
      )}
    </AlertBanner>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={`space-y-4 p-4 sm:p-5 ${GLASS_CARD}`}>
      <h2 className="text-sm font-semibold text-navy-900">{title}</h2>
      {children}
    </section>
  );
}

const issueFor = (issues: ReviewIssue[], field: InvoiceField) => issues.find((i) => i.field === field && i.kind !== "duplicate");
const isMissing = (issues: ReviewIssue[], field: InvoiceField) => issues.some((i) => i.field === field && i.kind === "missing");

function Field({ label, issue, children }: { label: string; issue?: ReviewIssue | undefined; children: ReactNode }) {
  return (
    <label className="block">
      <span className={LABEL}>{label}</span>
      {children}
      {issue && issue.kind !== "missing" && (
        <span className={`mt-1 block text-xs ${issue.kind === "low_confidence" ? "text-amber-700" : "text-ink-muted"}`}>{issue.message}</span>
      )}
    </label>
  );
}

function MoneyInput({ cents, onChange, invalid }: { cents: number; onChange: (cents: number) => void; invalid?: boolean }) {
  const [text, setText] = useState(cents === 0 ? "" : centsToInput(cents));
  // Valor mudado por fora (ex.: «Converter linhas para valores com IVA») → o texto acompanha.
  const [seen, setSeen] = useState(cents);
  if (cents !== seen) {
    setSeen(cents);
    if (parseEuro(text) !== cents) setText(cents === 0 ? "" : centsToInput(cents));
  }
  return (
    <div className="relative">
      <input
        inputMode="decimal"
        className={`${FIELD} w-full pr-8 text-right tabular-nums`}
        value={text}
        aria-invalid={invalid}
        placeholder="0,00"
        onChange={(e) => {
          setText(e.target.value);
          const v = parseEuro(e.target.value);
          if (v !== null) onChange(v);
          else if (e.target.value.trim() === "") onChange(0);
        }}
        onBlur={() => setText(cents === 0 ? "" : centsToInput(cents))}
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-ink-muted">€</span>
    </div>
  );
}

function CategorySelect({ value, categories, onChange, invalid }: { value: string | null; categories: Category[]; onChange: (id: string | null) => void; invalid?: boolean }) {
  const groups = [...new Set(categories.map((c) => c.group))];
  return (
    <select className={`${FIELD} w-full`} value={value ?? ""} aria-invalid={invalid} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">Escolher…</option>
      {groups.map((g) => (
        <optgroup key={g} label={g}>
          {categories.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

/** Um NIF = um fornecedor: escolher um existente ou indicar um novo (criado só ao confirmar). */
function SupplierField({ invoice, suppliers, issues, onChange }: { invoice: FinanceInvoice; suppliers: Supplier[]; issues: ReviewIssue[]; onChange: (s: FinanceInvoice["supplier"]) => void }) {
  const isNew = invoice.supplier.id === null;
  const sameNif = isNew ? supplierWithSameNif(invoice.supplier.nif, suppliers) : null;
  const identity = issues.find((i) => i.field === "supplier" && i.kind !== "missing");
  return (
    <div className="space-y-3">
      <label className="block">
        <span className={LABEL}>Fornecedor</span>
        <select
          className={`${FIELD} w-full`}
          aria-invalid={isMissing(issues, "supplier")}
          value={invoice.supplier.id ?? "__new"}
          onChange={(e) => {
            const s = suppliers.find((x) => x.id === e.target.value);
            onChange(s ? { id: s.id, name: s.name, nif: s.nif } : { id: null, name: "", nif: null });
          }}
        >
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}{s.nif ? ` · ${s.nif}` : ""}</option>)}
          <option value="__new">+ Fornecedor novo…</option>
        </select>
      </label>
      {isNew && (
        <div className="grid gap-4 rounded-xl border border-dashed border-line p-3 sm:grid-cols-2">
          <label className="block">
            <span className={LABEL}>Nome do fornecedor novo</span>
            <input className={`${FIELD} w-full`} value={invoice.supplier.name} aria-invalid={isMissing(issues, "supplier")} onChange={(e) => onChange({ ...invoice.supplier, name: e.target.value })} />
          </label>
          <label className="block">
            <span className={LABEL}>NIF</span>
            <input className={`${FIELD} w-full tabular-nums`} value={invoice.supplier.nif ?? ""} onChange={(e) => onChange({ ...invoice.supplier, nif: e.target.value || null })} />
          </label>
          <p className="text-xs text-ink-muted sm:col-span-2">O fornecedor só é criado quando confirmar a fatura.</p>
        </div>
      )}
      {sameNif && (
        <AlertBanner tone="info" title={`Já existe «${sameNif.name}» com este NIF`} action={<Button size="sm" variant="secondary" onClick={() => onChange({ id: sameNif.id, name: sameNif.name, nif: sameNif.nif })}>Usar este</Button>}>
          Um NIF corresponde a um só fornecedor.
        </AlertBanner>
      )}
      {identity && !sameNif && <p className="text-xs text-ink-muted">{identity.message}</p>}
    </div>
  );
}

export function DetailSection({ invoice, categories, onLines, onFix, onLocate, onHover, activeLineId = null, checkedIds }: {
  invoice: FinanceInvoice;
  categories: Category[];
  onLines: (lines: InvoiceLine[]) => void;
  onFix?: (fixed: FinanceInvoice) => void;
  /** Clicar numa linha: o visualizador faz zoom até ela no documento e realça-a. */
  onLocate?: (lineId: string) => void;
  /** Passar o rato: realce no documento sem zoom. */
  onHover?: (lineId: string | null) => void;
  activeLineId?: string | null;
  checkedIds?: ReadonlySet<string>;
}) {
  const [open, setOpen] = useState(() => shouldOpenDetail(invoice));
  const sum = linesTotalCents(invoice);
  const mismatch = invoice.lines.length > 0 && sum !== linesTargetCents(invoice);
  const setLine = (id: string, patch: Partial<InvoiceLine>) => onLines(invoice.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  return (
    <section className={GLASS_CARD}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left sm:px-5">
        <span>
          <span className="block text-sm font-semibold text-navy-900">Detalhe</span>
          <span className={`block text-xs ${mismatch ? "text-red-700" : "text-ink-secondary"}`}>
            {invoice.lines.length === 0 ? "Sem linhas — opcional" : `${invoice.lines.length} ${invoice.lines.length === 1 ? "linha" : "linhas"} · ${eur(sum)}${mismatch ? ` (total ${eur(invoice.totalCents)})` : ""}`}
          </span>
        </span>
        <IconChevronDown size={18} className={`text-ink-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && !mismatch && invoice.lines.length > 0 && (
        <CompactLines invoice={invoice} categories={categories} onLines={onLines} onLocate={onLocate} onHover={onHover} activeLineId={activeLineId} checkedIds={checkedIds} />
      )}
      {open && (mismatch || invoice.lines.length === 0) && (
        <div className="space-y-3 border-t border-line-subtle px-4 py-4 sm:px-5">
          {invoice.lines.map((l) => (
            <div
              key={l.id}
              onClick={() => onLocate?.(l.id)}
              onMouseEnter={() => onHover?.(l.id)}
              onMouseLeave={() => onHover?.(null)}
              onFocusCapture={() => activeLineId !== l.id && onLocate?.(l.id)}
              data-locate-row={onLocate ? "" : undefined}
              className={`grid grid-cols-[minmax(0,1fr)_7rem_auto] items-center gap-2 rounded-2xl p-2 transition-shadow ${onLocate ? "cursor-pointer hover:ring-1 hover:ring-brand-500/40" : ""} ${activeLineId === l.id ? "ring-2 ring-brand-500" : ""} ${l.addedToReconcile ? "border border-dashed border-amber-300 bg-amber-50/60" : checkedIds?.has(l.id) ? "bg-emerald-50/80" : "bg-white/55"}`}
            >
              {l.addedToReconcile && (
                <p className="col-span-full text-xs text-amber-800">Acrescentada para acertar com o total · não vem do documento · fica fora do Stock</p>
              )}
              <input
                className={`${FIELD} col-span-full w-full`}
                aria-label="Descrição"
                placeholder={l.addedToReconcile ? "O que é? (ex.: portes, vasilhame)" : undefined}
                aria-invalid={l.addedToReconcile && !l.description.trim()}
                value={l.description}
                onChange={(e) => setLine(l.id, { description: e.target.value })}
              />
              <button type="button" aria-label="Remover linha" className="rounded-lg p-2 text-ink-muted hover:bg-white hover:text-red-700 order-last" onClick={() => onLines(invoice.lines.filter((x) => x.id !== l.id))}>
                <IconTrash size={16} />
              </button>
              <CategorySelect value={l.categoryId} categories={categories} invalid={l.addedToReconcile && !l.categoryId} onChange={(categoryId) => setLine(l.id, { categoryId })} />
              <MoneyInput cents={l.totalCents} onChange={(totalCents) => setLine(l.id, { totalCents, unitCents: totalCents, valueEdited: true })} />
            </div>
          ))}
          <Button size="sm" variant="tertiary" icon={<IconPlus size={14} />} onClick={() => onLines([...invoice.lines, { id: `line-${Date.now()}`, description: "", quantity: 1, unitCents: 0, vatRate: 23, totalCents: 0, categoryId: invoice.categoryId }])}>
            Adicionar linha
          </Button>
          {mismatch && <MismatchHelp invoice={invoice} onFix={onFix ?? ((fixed) => onLines(fixed.lines))} />}
        </div>
      )}
    </section>
  );
}

/**
 * «As linhas não batem com o total»: diz onde e porquê (com o QR da AT, por taxa de IVA) e propõe a
 * correção num clique. O bloqueio mantém-se até bater certo; numa fatura lida por QR o total nunca muda.
 */
function MismatchHelp({ invoice, onFix }: { invoice: FinanceInvoice; onFix: (fixed: FinanceInvoice) => void }) {
  const d = diagnoseLinesMismatch(invoice);
  if (!d) return null;
  return (
    <div className="rounded-xl border border-red-200 bg-red-50/60 p-3" role="alert">
      <p className="text-sm font-medium text-red-800">
        As linhas somam {eur(linesTotalCents(invoice))}, o total {invoice.documentType === "credit_note" ? "da nota de crédito" : "da fatura"} é {eur(linesTargetCents(invoice))}.
      </p>
      <p className="mt-1 text-sm text-ink">{d.message}</p>
      <p className="mt-1 text-xs text-ink-secondary">
        {invoice.readSource === "qr_at"
          ? "O total e o IVA por taxa vêm do QR da AT e estão certos; são as linhas que têm de ser acertadas."
          : "O total que conta é o do documento. Se foi mal lido, corrija-o no campo «Total» olhando para o documento — fica registado."}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {d.fixes.map((f) => (
          <Button key={f.label} size="sm" variant="secondary" onClick={() => onFix(applyMismatchFix(invoice, f, `line-${Date.now()}`))}>
            {f.label}
          </Button>
        ))}
      </div>
    </div>
  );
}

/**
 * Linhas compactas (pedido de 2026-12-05): quando as linhas batem com o total da fatura, uma linha por artigo
 * com colunas fixas — a descrição corta com «…» (inteira ao passar o rato; clicar marca-a no documento) e
 * nunca empurra as outras colunas para uma 2.ª linha. A categoria escolhe-se no sítio; o lápis abre a
 * edição completa só dessa linha.
 */
const LINE_GRID = "grid grid-cols-[minmax(0,1fr)_7.5rem_2.75rem_5.5rem_1.75rem] items-center";
const CELL = "px-2 py-2";
const DIV = "border-l border-line-subtle/70";

function CompactLines({ invoice, categories, onLines, onLocate, onHover, activeLineId, checkedIds }: {
  invoice: FinanceInvoice;
  categories: Category[];
  onLines: (lines: InvoiceLine[]) => void;
  onLocate?: (lineId: string) => void;
  onHover?: (lineId: string | null) => void;
  activeLineId: string | null;
  checkedIds?: ReadonlySet<string>;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [picking, setPicking] = useState<string | null>(null);
  const setLine = (id: string, patch: Partial<InvoiceLine>) => onLines(invoice.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const nameOf = (id: string | null) => (id ? (categories.find((c) => c.id === id)?.name ?? "—") : null);
  return (
    <div className="border-t border-line-subtle px-2 pb-3 pt-1 sm:px-3">
      <div className={`${LINE_GRID} text-[11px] font-medium uppercase tracking-wide text-ink-muted`}>
        <span className={CELL}>Descrição</span>
        <span className={`${CELL} ${DIV}`}>Categoria</span>
        <span className={`${CELL} ${DIV} text-right`}>IVA</span>
        <span className={`${CELL} ${DIV} text-right`}>Valor</span>
        <span />
      </div>
      <ul className="divide-y divide-line-subtle/70">
        {invoice.lines.map((l) => {
          const cat = nameOf(l.categoryId);
          // Linha acrescentada para acertar com o total e ainda por descrever/classificar: abre já em edição.
          const needsInput = !!l.addedToReconcile && (!l.description.trim() || !l.categoryId);
          const isEditing = editing === l.id || needsInput;
          return (
            <li key={l.id} className={`${l.addedToReconcile ? "bg-amber-50/60" : checkedIds?.has(l.id) ? "bg-emerald-50/60" : ""}`}>
              <div
                className={`${LINE_GRID} rounded-lg text-sm ${onLocate ? "cursor-pointer hover:bg-white/60" : ""} ${activeLineId === l.id ? "ring-2 ring-inset ring-brand-500" : ""}`}
                onClick={() => onLocate?.(l.id)}
                onMouseEnter={() => onHover?.(l.id)}
                onMouseLeave={() => onHover?.(null)}
                data-locate-row={onLocate ? "" : undefined}
              >
                <span className={`${CELL} min-w-0 truncate text-ink`} title={l.description}>
                  {l.description || <span className="text-ink-muted">Sem descrição</span>}
                </span>
                <span className={`${CELL} ${DIV} min-w-0`} onClick={(e) => e.stopPropagation()}>
                  {picking === l.id || !cat ? (
                    <CategoryPick value={l.categoryId} categories={categories} onChange={(categoryId) => { setLine(l.id, { categoryId }); setPicking(null); }} />
                  ) : (
                    <button type="button" className="block w-full truncate text-left text-ink-secondary hover:text-navy-900 hover:underline" title={`${cat} — clique para mudar`} onClick={() => setPicking(l.id)}>
                      {cat}
                    </button>
                  )}
                </span>
                <span className={`${CELL} ${DIV} text-right tabular-nums text-ink-muted`}>{l.vatRate}%</span>
                <span className={`${CELL} ${DIV} text-right font-medium tabular-nums text-ink`}>{eur(l.totalCents)}</span>
                <button
                  type="button"
                  aria-label={`Editar ${l.description}`}
                  className="justify-self-center rounded-md p-1 text-ink-muted hover:bg-white hover:text-navy-900"
                  onClick={(e) => { e.stopPropagation(); setEditing(editing === l.id ? null : l.id); }}
                >
                  ✎
                </button>
              </div>
              {isEditing && (
                <div className="grid grid-cols-[minmax(0,1fr)_7rem_auto] items-center gap-2 rounded-xl bg-white/70 p-2">
                  {l.addedToReconcile && <p className="col-span-full text-xs text-amber-800">Acrescentada para acertar com o total · não vem do documento · fica fora do Stock</p>}
                  <input
                    className={`${FIELD} col-span-full w-full`}
                    aria-label="Descrição"
                    placeholder={l.addedToReconcile ? "O que é? (ex.: portes, vasilhame)" : undefined}
                    aria-invalid={l.addedToReconcile && !l.description.trim()}
                    value={l.description}
                    onChange={(e) => setLine(l.id, { description: e.target.value })}
                  />
                  <CategorySelect value={l.categoryId} categories={categories} invalid={l.addedToReconcile && !l.categoryId} onChange={(categoryId) => setLine(l.id, { categoryId })} />
                  <MoneyInput cents={l.totalCents} onChange={(totalCents) => setLine(l.id, { totalCents, unitCents: totalCents, valueEdited: true })} />
                  <button type="button" aria-label="Remover linha" className="rounded-lg p-2 text-ink-muted hover:bg-white hover:text-red-700" onClick={() => { onLines(invoice.lines.filter((x) => x.id !== l.id)); setEditing(null); }}>
                    <IconTrash size={16} />
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <Button size="sm" variant="tertiary" icon={<IconPlus size={14} />} onClick={() => { const id = `line-${Date.now()}`; onLines([...invoice.lines, { id, description: "", quantity: 1, unitCents: 0, vatRate: 23, totalCents: 0, categoryId: invoice.categoryId }]); setEditing(id); }}>
        Adicionar linha
      </Button>
    </div>
  );
}

/** Escolha de categoria compacta (cabe na coluna); sem categoria fica assinalada. */
function CategoryPick({ value, categories, onChange }: { value: string | null; categories: Category[]; onChange: (id: string | null) => void }) {
  const groups = [...new Set(categories.map((c) => c.group))];
  return (
    <select
      aria-label="Categoria"
      className={`w-full truncate rounded-md border px-1.5 py-1 text-xs ${value ? "border-line-subtle bg-white" : "border-amber-300 bg-amber-50 text-amber-900"}`}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value || null)}
    >
      <option value="">⚠ Escolher…</option>
      {groups.map((g) => (
        <optgroup key={g} label={g}>
          {categories.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </optgroup>
      ))}
    </select>
  );
}
