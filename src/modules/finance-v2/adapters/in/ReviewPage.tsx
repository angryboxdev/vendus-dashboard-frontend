import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertBanner, Button, FIELD, IconChevronDown, IconChevronLeft, IconPlus, IconTrash, LABEL, SegmentedControl, Skeleton } from "../../../../components/ui/index.ts";
import { InvoiceNotConfirmableError } from "../../domain/entities/errors.ts";
import type { Category, FinanceInvoice, InvoiceField, InvoiceLine, Supplier } from "../../domain/entities/invoice.ts";
import { linesTotalCents, queuePosition, reviewIssues, shouldOpenDetail, supplierWithSameNif, type ReviewIssue } from "../../domain/services/review.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { READ_SOURCE_LABEL, centsToInput, dmy, eur, parseEuro } from "./format.ts";
import { INVOICES_PATH, REVIEW_PATH } from "./routes.ts";
import { useFinanceData } from "./use-finance-data.ts";

/**
 * Revisão em ecrã inteiro (Q20): o documento original à esquerda, o formulário à direita e
 * «Confirmar e seguinte» em baixo. Só o essencial à vista; o «Detalhe» abre sozinho se houver
 * problema lá dentro (Q21).
 */
export function ReviewPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const mod = useFinanceV2Module();
  const { invoices, categories, suppliers, settings, loading } = useFinanceData();
  const stored = invoices.find((i) => i.id === id) ?? null;
  const [draft, setDraft] = useState<FinanceInvoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Carrega o rascunho uma vez por fatura (as edições locais não são apagadas por novas leituras).
  useEffect(() => {
    if (stored && draft?.id !== stored.id) {
      setDraft(stored);
      setError(null);
    }
  }, [stored, draft?.id]);

  const queueIds = useMemo(() => invoices.filter((i) => i.reviewStatus === "to_review").map((i) => i.id), [invoices]);
  const position = queuePosition(queueIds, id);

  if (loading || (stored && !draft)) {
    return <FullScreen><div className="m-auto w-full max-w-xl space-y-3 p-6">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div></FullScreen>;
  }
  if (!stored || !draft) {
    return (
      <FullScreen>
        <div className="m-auto max-w-sm p-6 text-center">
          <p className="text-sm font-medium text-navy-900">Esta fatura já não existe.</p>
          <Link to={INVOICES_PATH} className="mt-3 inline-block text-sm font-semibold text-brand-600 hover:underline">Voltar às faturas</Link>
        </div>
      </FullScreen>
    );
  }

  const issues = reviewIssues(draft);
  const blocking = issues.filter((i) => i.blocking);
  const isConfirmed = stored.reviewStatus === "confirmed";
  const showStock = !!settings?.sendInvoicesToStock && !!settings.stockModuleActive;
  const update = (patch: Partial<FinanceInvoice>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await mod.confirmInvoice.execute(draft);
      const next = isConfirmed ? null : position.nextId;
      navigate(next ? `${REVIEW_PATH}/${next}` : INVOICES_PATH);
    } catch (e) {
      setError(e instanceof InvoiceNotConfirmableError ? e.reasons.join(" · ") : "Não foi possível confirmar. Tente de novo.");
    } finally {
      setBusy(false);
    }
  };
  const saveAndExit = async () => {
    setBusy(true);
    await mod.saveInvoiceDraft.execute(draft);
    setBusy(false);
    navigate(INVOICES_PATH);
  };

  return (
    <FullScreen>
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-white px-4 py-3 sm:px-6">
        <Link to={INVOICES_PATH} className="inline-flex items-center gap-1 text-sm font-medium text-ink-secondary hover:text-navy-900">
          <IconChevronLeft size={16} /> Faturas
        </Link>
        <span className="h-5 w-px bg-line" aria-hidden />
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-navy-900">
          {isConfirmed ? "Fatura confirmada" : "Rever fatura"}
          {draft.supplier.name && <span className="font-normal text-ink-secondary"> · {draft.supplier.name}</span>}
        </h1>
        <span className="rounded-md bg-surface-soft px-2 py-0.5 text-xs text-ink-secondary">{READ_SOURCE_LABEL[draft.readSource]}</span>
        {!isConfirmed && position.total > 0 && <span className="text-sm tabular-nums text-ink-secondary">{position.index} de {position.total}</span>}
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-2">
        <DocumentPreview invoice={draft} categories={categories} />

        {/* key: os campos com texto local (valores) recomeçam ao passar à fatura seguinte. */}
        <div key={draft.id} className="min-h-0 overflow-y-auto bg-surface-app">
          <div className="mx-auto max-w-xl space-y-5 p-4 sm:p-6">
            {draft.possibleDuplicateOf && (
              <AlertBanner tone="warning" title="Possível duplicada">
                Há outra fatura deste fornecedor com a mesma data e o mesmo total, mas com outro número. Confirme que não é a mesma.
              </AlertBanner>
            )}
            {error && <AlertBanner tone="danger" title="Ainda não dá para confirmar">{error}</AlertBanner>}

            <Section title="Essencial">
              <SupplierField invoice={draft} suppliers={suppliers} issues={issues} onChange={(supplier) => update({ supplier })} />
              <div className="grid gap-4 sm:grid-cols-2">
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
            </Section>

            {showStock && (
              <Section title="Stock">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-ink">Isto entra no stock?</p>
                  <SegmentedControl<"yes" | "no">
                    label="Entra no stock"
                    value={draft.sendToStock ? "yes" : "no"}
                    onChange={(v) => update({ sendToStock: v === "yes" })}
                    items={[{ key: "yes", label: "Sim" }, { key: "no", label: "Não" }]}
                  />
                </div>
                <p className="text-xs text-ink-muted">
                  {draft.sendToStock ? "Depois de confirmar, as linhas vão para «Compras por rever» no Stock." : "Despesa sem efeito no stock."}
                </p>
              </Section>
            )}

            <DetailSection invoice={draft} categories={categories} onLines={(lines) => update({ lines })} />

            {isConfirmed && (
              <p className="text-xs text-ink-muted">Confirmada. As alterações ficam registadas no histórico da fatura.</p>
            )}
          </div>
        </div>
      </div>

      <footer className="flex flex-wrap items-center gap-3 border-t border-line bg-white px-4 py-3 sm:px-6">
        <p className="min-w-0 flex-1 text-sm" aria-live="polite">
          {blocking.length > 0 ? (
            <span className="text-red-700">Falta: {blocking.map((b) => b.message.replace(" em falta", "").toLowerCase()).join(", ")}</span>
          ) : issues.length > 0 ? (
            <span className="text-amber-700">{issues.length} {issues.length === 1 ? "aviso" : "avisos"} — confirme se está tudo certo</span>
          ) : (
            <span className="text-emerald-700">Tudo certo</span>
          )}
        </p>
        {!isConfirmed && <Button variant="secondary" onClick={() => void saveAndExit()} disabled={busy}>Guardar e sair</Button>}
        <Button variant="primary" onClick={() => void confirm()} disabled={blocking.length > 0} loading={busy}>
          {isConfirmed ? "Guardar alterações" : position.nextId ? "Confirmar e seguinte" : "Confirmar"}
        </Button>
      </footer>
    </FullScreen>
  );
}

function FullScreen({ children }: { children: ReactNode }) {
  return <div className="fixed inset-0 z-30 flex flex-col bg-surface-app">{children}</div>;
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border border-line bg-surface-card p-4 shadow-card sm:p-5">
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

function DetailSection({ invoice, categories, onLines }: { invoice: FinanceInvoice; categories: Category[]; onLines: (lines: InvoiceLine[]) => void }) {
  const [open, setOpen] = useState(() => shouldOpenDetail(invoice));
  const sum = linesTotalCents(invoice);
  const mismatch = invoice.lines.length > 0 && sum !== invoice.totalCents;
  const setLine = (id: string, patch: Partial<InvoiceLine>) => onLines(invoice.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  return (
    <section className="rounded-2xl border border-line bg-surface-card shadow-card">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left sm:px-5">
        <span>
          <span className="block text-sm font-semibold text-navy-900">Detalhe</span>
          <span className={`block text-xs ${mismatch ? "text-red-700" : "text-ink-secondary"}`}>
            {invoice.lines.length === 0 ? "Sem linhas — opcional" : `${invoice.lines.length} ${invoice.lines.length === 1 ? "linha" : "linhas"} · ${eur(sum)}${mismatch ? ` (total ${eur(invoice.totalCents)})` : ""}`}
          </span>
        </span>
        <IconChevronDown size={18} className={`text-ink-muted transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-line-subtle px-4 py-4 sm:px-5">
          {invoice.lines.map((l) => (
            <div key={l.id} className="grid grid-cols-[1fr_auto] gap-2 rounded-xl bg-surface-soft/50 p-2 sm:grid-cols-[1fr_9rem_7rem_auto] sm:items-center">
              <input className={`${FIELD} w-full`} aria-label="Descrição" value={l.description} onChange={(e) => setLine(l.id, { description: e.target.value })} />
              <button type="button" aria-label="Remover linha" className="rounded-lg p-2 text-ink-muted hover:bg-white hover:text-red-700 sm:order-last" onClick={() => onLines(invoice.lines.filter((x) => x.id !== l.id))}>
                <IconTrash size={16} />
              </button>
              <CategorySelect value={l.categoryId} categories={categories} onChange={(categoryId) => setLine(l.id, { categoryId })} />
              <MoneyInput cents={l.totalCents} onChange={(totalCents) => setLine(l.id, { totalCents, unitCents: totalCents })} />
            </div>
          ))}
          <Button size="sm" variant="tertiary" icon={<IconPlus size={14} />} onClick={() => onLines([...invoice.lines, { id: `line-${Date.now()}`, description: "", quantity: 1, unitCents: 0, vatRate: 23, totalCents: 0, categoryId: invoice.categoryId }])}>
            Adicionar linha
          </Button>
          {mismatch && <p className="text-xs text-red-700">As linhas somam {eur(sum)}, o total da fatura é {eur(invoice.totalCents)}.</p>}
        </div>
      )}
    </section>
  );
}

/** O ficheiro original. Sem ficheiro (dados de demonstração), uma pré-visualização simulada. */
function DocumentPreview({ invoice, categories }: { invoice: FinanceInvoice; categories: Category[] }) {
  const url = invoice.documentUrl;
  const isImage = /\.(jpe?g|png)$/i.test(invoice.documentName);
  return (
    <div className="hidden min-h-0 flex-col border-r border-line bg-navy-900/[0.04] lg:flex">
      <p className="truncate px-4 py-2 text-xs text-ink-secondary" title={invoice.documentName}>{invoice.documentName}{!url && " · pré-visualização simulada (protótipo)"}</p>
      <div className="min-h-0 flex-1 overflow-auto px-6 pb-6">
        {url && isImage && <img src={url} alt={`Documento ${invoice.documentName}`} className="mx-auto max-w-full rounded-lg shadow-card" />}
        {url && !isImage && <iframe src={url} title={`Documento ${invoice.documentName}`} className="h-full min-h-[70vh] w-full rounded-lg bg-white shadow-card" />}
        {!url && <SimulatedDocument invoice={invoice} categories={categories} />}
      </div>
    </div>
  );
}

function SimulatedDocument({ invoice, categories }: { invoice: FinanceInvoice; categories: Category[] }) {
  const cat = categories.find((c) => c.id === invoice.categoryId)?.name;
  return (
    <article className="mx-auto max-w-[560px] rounded-lg bg-white p-8 font-mono text-[12px] leading-relaxed text-neutral-800 shadow-card">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[15px] font-bold">{invoice.supplier.name || "—"}</p>
          <p>NIF {invoice.supplier.nif ?? "—"}</p>
        </div>
        <div className="grid h-16 w-16 shrink-0 grid-cols-4 gap-0.5 rounded bg-white p-1 ring-1 ring-neutral-300" aria-label="QR da AT (ilustrativo)">
          {Array.from({ length: 16 }, (_, i) => <span key={i} className={(i * 7) % 3 === 0 ? "bg-neutral-800" : "bg-white"} />)}
        </div>
      </div>
      <p className="mt-6 text-[13px] font-bold">{invoice.documentType === "credit_note" ? "NOTA DE CRÉDITO" : "FATURA"} {invoice.number}</p>
      <p>Data {dmy(invoice.issueDate)} · Vencimento {dmy(invoice.dueDate)}</p>
      <table className="mt-4 w-full">
        <tbody>
          {(invoice.lines.length > 0 ? invoice.lines : [{ id: "x", description: cat ?? "Fornecimento", totalCents: invoice.totalCents }]).map((l) => (
            <tr key={l.id} className="border-b border-dashed border-neutral-300">
              <td className="py-1">{l.description || "—"}</td>
              <td className="py-1 text-right">{eur(l.totalCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-4 space-y-0.5 text-right">
        <p>IVA {eur(invoice.vatCents)}</p>
        <p className="text-[14px] font-bold">TOTAL {eur(invoice.totalCents)}</p>
      </div>
    </article>
  );
}
