import { useEffect, useMemo, useState, type ReactNode } from "react";
import logo from "./assets/mezza-logo.png";
import { GlassSegmented } from "./GlassSegmented.tsx";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { AlertBanner, AppIcon, Button, Dialog, FIELD, IconChevronLeft, IconChevronRight, IconRepeat, LABEL, Skeleton, StatusBadge } from "../../../../components/ui/index.ts";
import { draftFromInvoice } from "../../domain/services/recurrence-form.ts";
import { RecurrenceFormDrawer } from "./RecurrenceFormDrawer.tsx";
import type { FinanceInvoice, OriginChannel } from "../../domain/entities/invoice.ts";
import { inPeriod } from "../../domain/entities/period.ts";
import type { PaymentMethod } from "../../domain/entities/payment-state.ts";
import { canRegisterPayment, neighbours, paymentStateOf, PaymentNotAllowedError, vatBreakdown } from "../../domain/services/invoice-sheet.ts";
import type { InvoiceDocument } from "../../domain/ports/out/invoice-api.port.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { DocumentViewer } from "./DocumentViewer.tsx";
import { DueLabel } from "./DueLabel.tsx";
import { READ_SOURCE_LABEL, dmy, eur, todayYmd } from "./format.ts";
import { PaymentStateBadge } from "./PaymentStateBadge.tsx";
import { usePeriod } from "./period-context.tsx";
import { DetailSection, EssentialFields, IssuesSummary, StockToggle } from "./review-parts.tsx";
import { useReviewDraft } from "./use-review-draft.ts";
import { useLineCheck } from "./use-line-check.ts";
import { LineCheckBar } from "./LineCheckBar.tsx";
import { SplitPane } from "./SplitPane.tsx";
import { BankSuggestions } from "./BankSuggestions.tsx";
import { GLASS_BACKDROP, GLASS_BAR, GLASS_CARD, GLASS_PANEL, GLASS_PILL } from "./glass.ts";
import { centsToInput, parseEuro } from "./format.ts";
import { InvoiceNotConfirmableError } from "../../domain/entities/errors.ts";
import type { Category, InvoiceLine } from "../../domain/entities/invoice.ts";

const ORIGIN_LABEL: Record<OriginChannel, string> = { upload: "Carregada", photo: "Fotografia", email: "Email", manual: "Lançada à mão" };

/**
 * Ficha da fatura (2026-12-02): o documento grande à esquerda, com controlos; à direita o resumo só
 * de leitura — total, estado de pagamento, IVA por taxa, banco, linhas, origem e histórico.
 * «Editar» troca o resumo pelo formulário no mesmo ecrã; ← → passam à fatura vizinha da lista.
 */
export function InvoiceSheetPage() {
  const { id = "" } = useParams();
  // key: ao mudar de fatura (← →) o estado local (edição, documento) recomeça do zero.
  return <InvoiceSheet key={id} id={id} />;
}

function InvoiceSheet({ id }: { id: string }) {
  const navigate = useNavigate();
  const location = useLocation();
  const mod = useFinanceV2Module();
  const r = useReviewDraft(id);
  const { period } = usePeriod();
  const [editing, setEditing] = useState(false);
  const [paying, setPaying] = useState(false);
  // «Tornar recorrente» (fase 2 das Recorrências, 2026-12-06).
  const [recurring, setRecurring] = useState<"form" | "saved" | null>(null);
  const [doc, setDoc] = useState<InvoiceDocument | null>(null);
  const today = todayYmd();
  const invoice = r.stored;
  const check = useLineCheck((editing ? r.draft?.lines : invoice?.lines) ?? []);

  // A ordem das vizinhas é a da lista de onde se veio (filtros e pesquisa); senão, o período atual.
  const listIds = useMemo(() => {
    const fromList = (location.state as { ids?: string[] } | null)?.ids;
    if (fromList?.length) return fromList;
    return r.invoices.filter((i) => i.reviewStatus === "confirmed" && inPeriod(period, i.issueDate)).sort((a, b) => b.issueDate.localeCompare(a.issueDate)).map((i) => i.id);
  }, [location.state, r.invoices, period]);
  const nav = neighbours(listIds, id);
  const go = (target: string | null) => target && navigate(mod.paths.sheet(target), { state: location.state, replace: true });

  // Histórico e movimentos do banco desta fatura: pedidos só aqui (a lista não os traz, para ser rápida).
  const [detail, setDetail] = useState<{ id: string; at: FinanceInvoice | null; value: Pick<FinanceInvoice, "history" | "bankMovements"> } | null>(null);
  useEffect(() => {
    let alive = true;
    void mod.getInvoice.execute(id).then((d) => alive && d && setDetail({ id, at: invoice, value: { history: d.history, bankMovements: d.bankMovements } }));
    return () => {
      alive = false;
    };
    // Volta a pedir quando a fatura muda (ex.: pagamento registado).
  }, [id, mod, invoice]);
  const shown = invoice && detail?.id === id ? { ...invoice, ...detail.value } : invoice;

  useEffect(() => {
    let alive = true;
    void mod.openDocument.execute(id).then((d) => alive && setDoc(d));
    return () => {
      alive = false;
    };
  }, [id, mod]);

  // ← → mudam de fatura (fora de campos de texto e fora do modo de edição).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (editing || paying || (e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowLeft") go(nav.previousId);
      if (e.key === "ArrowRight") go(nav.nextId);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (r.loading) return <Shell><div className="m-auto w-full max-w-xl p-6"><Skeleton className="h-64 w-full" /></div></Shell>;
  if (!invoice) {
    return (
      <Shell>
        <div className="m-auto p-6 text-center">
          <p className="text-sm font-medium text-navy-900">Esta fatura já não existe.</p>
          <Link to={mod.paths.invoices} className="mt-3 inline-block text-sm font-semibold text-brand-600 hover:underline">Voltar às faturas</Link>
        </div>
      </Shell>
    );
  }

  const state = paymentStateOf(invoice, today);
  const payable = canRegisterPayment(invoice, today);
  const save = async () => {
    const next = await r.confirm();
    if (next !== false) setEditing(false);
  };

  return (
    <Shell>
      <header className={`flex flex-wrap items-center gap-3 border-b px-4 py-2.5 sm:px-6 ${GLASS_BAR}`}>
        <img src={logo} alt="Mezza" className="fv2-logo h-7 w-auto" />
        <span className="h-5 w-px bg-line" aria-hidden />
        <Link to={`${mod.paths.invoices}?tab=todas`} className="inline-flex items-center gap-1 text-sm font-medium text-ink-secondary hover:text-navy-900">
          <IconChevronLeft size={16} /> Faturas
        </Link>
        <span className="h-5 w-px bg-line" aria-hidden />
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold text-navy-900">
          {invoice.supplier.name} <span className="font-normal text-ink-secondary">· {invoice.number}</span>
        </h1>
        {nav.total > 1 && nav.index > 0 && (
          <span className="flex items-center gap-1 text-sm text-ink-secondary">
            <button type="button" aria-label="Fatura anterior" disabled={!nav.previousId} onClick={() => go(nav.previousId)} className="rounded-lg p-1.5 hover:bg-surface-soft disabled:opacity-30"><IconChevronLeft size={16} /></button>
            <span className="tabular-nums">{nav.index} de {nav.total}</span>
            <button type="button" aria-label="Fatura seguinte" disabled={!nav.nextId} onClick={() => go(nav.nextId)} className="rounded-lg p-1.5 hover:bg-surface-soft disabled:opacity-30"><IconChevronRight size={16} /></button>
          </span>
        )}
        {!editing && (
          <>
            <Button size="sm" variant="secondary" icon={<AppIcon name="edit" size={14} />} onClick={() => setEditing(true)}>Editar</Button>
            {invoice.reviewStatus === "confirmed" && invoice.documentType === "invoice" && (
              recurring === "saved" ? (
                <span className="text-xs font-medium text-emerald-700">✓ Recorrência criada</span>
              ) : (
                <Button size="sm" variant="secondary" icon={<IconRepeat size={14} />} onClick={() => setRecurring("form")}>Tornar recorrente</Button>
              )
            )}
            {payable && <Button size="sm" variant="primary" onClick={() => setPaying(true)}>Registar pagamento</Button>}
          </>
        )}
      </header>
      {recurring === "form" && (
        <RecurrenceFormDrawer contract={null} initial={draftFromInvoice(invoice, today)} onClose={() => setRecurring((v) => (v === "form" ? null : v))} onSaved={() => setRecurring("saved")} />
      )}

      <SplitPane
        initialRight={660}
        left={
        <DocumentViewer
          document={doc}
          className="flex-1"
          focusLine={check.focused ? { key: check.requestKey, line: { description: check.focused.description, totalCents: check.focused.totalCents, unitCents: check.focused.unitCents } } : null}
          hoverLine={check.hovered ? { id: check.hovered.id, line: { description: check.hovered.description, totalCents: check.hovered.totalCents, unitCents: check.hovered.unitCents } } : null}
          overlay={<LineCheckBar check={check} />}
        />
        }
        right={
        <aside className={`h-full min-h-0 overflow-y-auto border-l border-white/60 ${GLASS_PANEL}`}>
          {editing && r.draft ? (
            <div key={invoice.id} className="space-y-4 p-4 sm:p-5">
              {r.error && <AlertBanner tone="danger" title="Não foi possível guardar">{r.error}</AlertBanner>}
              <Card title="Editar fatura">
                <EssentialFields draft={r.draft} issues={r.issues} categories={r.categories} suppliers={r.suppliers} update={r.update} />
              </Card>
              {r.showStock && <Card title="Stock"><StockToggle draft={r.draft} update={r.update} /></Card>}
              <DetailSection invoice={r.draft} categories={r.categories} onLines={(lines) => r.update({ lines })} onFix={(fixed) => r.update({ lines: fixed.lines, totalCents: fixed.totalCents })} onLocate={check.focus}
              onHover={check.hover} activeLineId={check.focused?.id ?? null} checkedIds={check.checked} />
              <div className={`sticky bottom-0 flex flex-wrap items-center gap-2 p-3 ${GLASS_PILL}`}>
                <IssuesSummary issues={r.issues} />
                <Button size="sm" variant="secondary" onClick={() => { r.reset(); setEditing(false); }}>Cancelar</Button>
                <Button size="sm" variant="primary" onClick={() => void save()} disabled={r.blocking.length > 0} loading={r.busy}>Guardar alterações</Button>
              </div>
            </div>
          ) : (
            <Summary invoice={shown!} categoryName={r.categories.find((c) => c.id === invoice.categoryId)?.name ?? null} state={state} today={today} onPay={payable ? () => setPaying(true) : null} onLocate={check.focus}
              onHover={check.hover} activeLineId={check.focused?.id ?? null} checkedIds={check.checked}
              categories={r.categories}
              bankSuggestions={<BankSuggestions invoice={invoice} today={today} />}
              onSaveLine={async (line) => {
                await mod.confirmInvoice.execute({ ...invoice, lines: invoice.lines.map((l) => (l.id === line.id ? line : l)) });
              }}
            />
          )}
        </aside>
        }
      />

      <RegisterPaymentDialog
        open={paying}
        invoice={invoice}
        onClose={() => setPaying(false)}
        onSubmit={async (method, date) => {
          await mod.registerPayment.execute({ invoiceId: invoice.id, method, date });
          setPaying(false);
        }}
      />
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  // Ecrã inteiro à direita da barra lateral (que recolhe sozinha aqui): nunca por baixo dela.
  return <div className={`fixed inset-y-0 left-0 right-0 z-30 flex flex-col md:left-[var(--app-sidebar-w,0px)] ${GLASS_BACKDROP}`}>{children}</div>;
}

function Card({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className={`${GLASS_CARD} p-4 sm:p-5`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-navy-900">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <dt className="text-ink-secondary">{label}</dt>
      <dd className="text-right text-ink">{children}</dd>
    </div>
  );
}

function Summary({ invoice: i, categoryName, state, today, onPay, onLocate, onHover, activeLineId, checkedIds, categories, onSaveLine, bankSuggestions }: {
  invoice: FinanceInvoice;
  categoryName: string | null;
  state: ReturnType<typeof paymentStateOf>;
  today: string;
  onPay: (() => void) | null;
  onLocate: (lineId: string) => void;
  onHover: (lineId: string | null) => void;
  activeLineId: string | null;
  checkedIds: ReadonlySet<string>;
  categories: Category[];
  onSaveLine: (line: InvoiceLine) => Promise<void>;
  /** «Possíveis pagamentos no banco» (só nas faturas com mais de 30 dias de atraso). */
  bankSuggestions?: ReactNode;
}) {
  const vat = vatBreakdown(i);
  const fmtAt = (iso: string) => `${dmy(iso.slice(0, 10))} ${iso.slice(11, 16)}`;
  return (
    <div className="space-y-4 p-4 sm:p-5">
      {/* Cabeçalho: quem, quanto e em que estado */}
      <section className={`${GLASS_CARD} p-5`}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold text-navy-900">{i.supplier.name}</p>
            <p className="text-xs text-ink-secondary">NIF {i.supplier.nif ?? "—"} · {i.documentType === "credit_note" ? "Nota de crédito" : "Fatura"} {i.number}</p>
          </div>
          <span className="inline-flex items-center gap-1 rounded-md bg-surface-soft px-2 py-0.5 text-xs text-ink-secondary">
            {i.origin.channel === "email" && <AppIcon name="invite" size={12} />}
            {ORIGIN_LABEL[i.origin.channel]}
          </span>
        </div>
        <p className="mt-4 text-[32px] font-bold leading-none tabular-nums text-navy-900">{eur(i.totalCents)}</p>
        <p className="mt-1 text-xs text-ink-secondary">dos quais IVA {eur(i.vatCents)}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <PaymentStateBadge state={state} />
          <span className="text-xs">
            {state.kind === "overdue" ? (
              <span className="text-ink-muted">vencimento {dmy(i.dueDate)}</span>
            ) : (
              <DueLabel dueDate={i.dueDate} today={today} stillOpen={state.kind === "to_pay" || state.kind === "partially_paid"} withDate />
            )}
          </span>
        </div>
      </section>

      <Card title="Resumo">
        <dl className="divide-y divide-line-subtle">
          <Row label="Data da fatura">{dmy(i.issueDate)}</Row>
          <Row label="Vencimento">{dmy(i.dueDate)}</Row>
          <Row label="Categoria">{categoryName ?? (i.lines.length > 0 ? "Por linha" : "—")}</Row>
          <Row label="Lida por">{READ_SOURCE_LABEL[i.readSource]}</Row>
          {i.sendToStock && <Row label="Stock"><span className="text-brand-600">Em «Compras por rever» →</span></Row>}
        </dl>
      </Card>

      <Card title="IVA">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-ink-secondary">
              <th className="pb-1 text-left font-medium">Taxa</th>
              <th className="pb-1 text-right font-medium">Base</th>
              <th className="pb-1 text-right font-medium">IVA</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {vat.map((v) => (
              <tr key={String(v.rate)} className="border-t border-line-subtle">
                <td className="py-1.5">{v.rate === null ? "—" : `${v.rate}%`}</td>
                <td className="py-1.5 text-right">{eur(v.baseCents)}</td>
                <td className="py-1.5 text-right">{eur(v.vatCents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title="Pagamento" aside={onPay && <Button size="sm" variant="tertiary" onClick={onPay}>Registar pagamento</Button>}>
        {i.bankMovements.length > 0 ? (
          <ul className="space-y-2">
            {i.bankMovements.map((m, k) => (
              <li key={k} className="flex items-start gap-3 rounded-xl bg-emerald-50/60 p-3">
                <span className="mt-0.5 text-emerald-700"><AppIcon name="pay" size={16} /></span>
                <div className="min-w-0 flex-1 text-sm">
                  <p className="font-medium text-ink">{m.description}</p>
                  <p className="text-xs text-ink-secondary">{dmy(m.date)} · {m.account}</p>
                </div>
                <span className="text-sm font-semibold tabular-nums text-ink">{eur(Math.abs(m.amountCents))}</span>
              </li>
            ))}
          </ul>
        ) : i.manualPayment ? (
          <p className="text-sm text-ink">
            {i.manualPayment.method === "off_bank" ? "Paga fora do banco" : "Pagamento registado com a conta da empresa"} a {dmy(i.manualPayment.date)}.
            {i.manualPayment.method === "company_account" && <span className="block text-xs text-ink-secondary">Fica confirmada quando o movimento aparecer no extrato.</span>}
          </p>
        ) : (
          <p className="text-sm text-ink-secondary">Ainda sem pagamento. Quando importar o extrato, o movimento é associado aqui.</p>
        )}
        {bankSuggestions}
      </Card>

      {i.lines.length > 0 && (
        <Card title={`Linhas (${i.lines.length})`} aside={<span className="text-xs text-ink-muted">clique para ver no documento</span>}>
          <LinesTable invoice={i} categories={categories} onLocate={onLocate} onHover={onHover} activeLineId={activeLineId} checkedIds={checkedIds} onSaveLine={onSaveLine} />
        </Card>
      )}

      <Card title="Origem">
        <dl className="divide-y divide-line-subtle">
          <Row label="Como entrou">{ORIGIN_LABEL[i.origin.channel]}</Row>
          {i.origin.emailFrom && <Row label="Remetente">{i.origin.emailFrom}</Row>}
          <Row label="Quando">{fmtAt(i.origin.at)}</Row>
          {i.origin.by && <Row label="Por">{i.origin.by}</Row>}
          <Row label="Ficheiro"><span className="break-all">{i.documentName}</span></Row>
        </dl>
      </Card>

      <Card title="Histórico">
        <ol className="relative space-y-3 border-l border-line pl-4">
          {[...i.history].reverse().map((e, k) => (
            <li key={k} className="text-sm">
              <span className={`absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full ${k === 0 ? "bg-brand-500" : "bg-line"}`} aria-hidden />
              <p className="text-ink">{e.label}</p>
              <p className="text-xs text-ink-muted">{fmtAt(e.at)}{e.by ? ` · ${e.by}` : ""}</p>
            </li>
          ))}
        </ol>
      </Card>
      {i.documentType === "credit_note" && <StatusBadge tone="neutral">Nota de crédito — não entra em «A pagar»</StatusBadge>}
    </div>
  );
}

/** «Registar pagamento» (ADR-0047): sempre com o meio; conta da empresa fica «a confirmar no banco». */
function RegisterPaymentDialog({ open, invoice, onClose, onSubmit }: { open: boolean; invoice: FinanceInvoice; onClose: () => void; onSubmit: (method: PaymentMethod, date: string) => Promise<void> }) {
  const [method, setMethod] = useState<PaymentMethod>("company_account");
  const [date, setDate] = useState(todayYmd());
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onSubmit(method, date);
    } catch (e) {
      setError(e instanceof PaymentNotAllowedError ? e.message : "Não foi possível registar o pagamento.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Registar pagamento"
      description={`${invoice.supplier.name} · ${invoice.number} · ${eur(invoice.totalCents)}`}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button variant="primary" onClick={() => void submit()} loading={busy} disabled={!date}>Registar</Button>
        </>
      }
    >
      <div className="space-y-4">
        <div>
          <span className={LABEL}>Como foi pago?</span>
          <GlassSegmented<PaymentMethod>
            label="Meio de pagamento"
            value={method}
            onChange={setMethod}
            items={[{ key: "company_account", label: "Conta da empresa" }, { key: "off_bank", label: "Numerário / outro" }]}
          />
          <p className="mt-2 text-xs text-ink-secondary">
            {method === "company_account" ? "Fica «a confirmar no banco» até o movimento aparecer no extrato." : "Fica «paga fora do banco» — não espera por extrato."}
          </p>
        </div>
        <label className="block">
          <span className={LABEL}>Data do pagamento</span>
          <input type="date" className={`${FIELD} w-full`} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        {error && <p className="text-sm text-red-700">{error}</p>}
      </div>
    </Dialog>
  );
}

/**
 * Linhas da ficha em colunas alinhadas (descrição | IVA | valor | lápis). Clicar mostra a linha no
 * documento; o lápis edita só essa linha ali mesmo (descrição, categoria, valor).
 */
function LinesTable({ invoice: i, categories, onLocate, onHover, activeLineId, checkedIds, onSaveLine }: {
  invoice: FinanceInvoice;
  categories: Category[];
  onLocate: (lineId: string) => void;
  onHover: (lineId: string | null) => void;
  activeLineId: string | null;
  checkedIds: ReadonlySet<string>;
  onSaveLine: (line: InvoiceLine) => Promise<void>;
}) {
  const [editing, setEditing] = useState<{ line: InvoiceLine; amount: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!editing) return;
    const cents = parseEuro(editing.amount);
    if (cents === null) return setError("Valor inválido.");
    setBusy(true);
    setError(null);
    try {
      await onSaveLine({ ...editing.line, totalCents: cents, unitCents: cents, valueEdited: true });
      setEditing(null);
    } catch (e) {
      setError(e instanceof InvoiceNotConfirmableError ? e.reasons.join(" · ") : e instanceof Error && e.message ? `Não foi possível guardar: ${e.message}` : "Não foi possível guardar.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="-mx-2 text-sm" role="table" aria-label="Linhas da fatura">
      <div role="row" className="grid grid-cols-[minmax(0,1fr)_3.5rem_5.5rem_1.75rem] items-center gap-2 px-2 pb-1.5 text-[11px] font-medium uppercase tracking-wide text-ink-muted">
        <span role="columnheader">Descrição</span>
        <span role="columnheader" className="text-right">IVA</span>
        <span role="columnheader" className="text-right">Valor</span>
        <span aria-hidden />
      </div>
      {i.lines.map((l) =>
        editing?.line.id === l.id ? (
          <div key={l.id} role="row" className="space-y-2 rounded-2xl bg-white/80 p-2 ring-1 ring-brand-500/40">
            <input
              aria-label="Descrição"
              className="h-9 w-full rounded-xl border border-line bg-white px-3 text-sm outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
              value={editing.line.description}
              onChange={(e) => setEditing({ ...editing, line: { ...editing.line, description: e.target.value } })}
            />
            <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-2">
              <select
                aria-label="Categoria"
                className="h-9 rounded-xl border border-line bg-white px-2 text-sm outline-none focus:border-brand-500"
                value={editing.line.categoryId ?? ""}
                onChange={(e) => setEditing({ ...editing, line: { ...editing.line, categoryId: e.target.value || null } })}
              >
                <option value="">Categoria…</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input
                aria-label="Valor"
                inputMode="decimal"
                className="h-9 rounded-xl border border-line bg-white px-3 text-right text-sm tabular-nums outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
                value={editing.amount}
                onChange={(e) => setEditing({ ...editing, amount: e.target.value })}
              />
            </div>
            {error && <p className="text-xs text-red-700">{error}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="rounded-lg px-3 py-1.5 text-xs font-medium text-ink-secondary hover:bg-navy-900/5" onClick={() => { setEditing(null); setError(null); }}>Cancelar</button>
              <button type="button" disabled={busy} className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-500 disabled:opacity-60" onClick={() => void save()}>Guardar linha</button>
            </div>
          </div>
        ) : (
          <div
            key={l.id}
            role="row"
            onClick={() => onLocate(l.id)}
            onMouseEnter={() => onHover(l.id)}
            onMouseLeave={() => onHover(null)}
            className={`group grid cursor-pointer grid-cols-[minmax(0,1fr)_3.5rem_5.5rem_1.75rem] items-center gap-2 rounded-xl px-2 py-1.5 transition-colors hover:bg-brand-50 hover:ring-1 hover:ring-brand-500/30 ${activeLineId === l.id ? "bg-brand-100/80 ring-1 ring-brand-500" : checkedIds.has(l.id) ? "bg-emerald-50/80" : ""}`}
          >
            <span role="cell" className="min-w-0 truncate text-ink">
              {checkedIds.has(l.id) && <span className="mr-1 text-emerald-700">✓</span>}
              {l.description}
            </span>
            <span role="cell" className="text-right text-xs tabular-nums text-ink-muted">{l.vatRate}%</span>
            <span role="cell" className="text-right tabular-nums text-ink">{eur(l.totalCents)}</span>
            <span role="cell" className="flex justify-end">
              <button
                type="button"
                aria-label={`Editar a linha ${l.description}`}
                title="Editar linha"
                onClick={(e) => {
                  e.stopPropagation();
                  setError(null);
                  setEditing({ line: l, amount: centsToInput(l.totalCents) });
                }}
                className="inline-flex h-6 w-6 items-center justify-center rounded-lg text-ink-muted opacity-60 transition hover:bg-navy-900/5 hover:text-navy-900 hover:opacity-100 group-hover:opacity-100 focus-visible:opacity-100"
              >
                <AppIcon name="edit" size={12} />
              </button>
            </span>
          </div>
        ),
      )}
    </div>
  );
}
