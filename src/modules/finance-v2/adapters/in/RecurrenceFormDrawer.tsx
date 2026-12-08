import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertBanner, Button, Drawer, FIELD, LABEL, StatusBadge, type StatusTone } from "../../../../components/ui/index.ts";
import {
  OCCURRENCE_STATUS_LABEL,
  type OccurrenceStatus,
  type RecurrenceOccurrence,
  RECURRENCE_KIND_LABEL,
  RECURRENCE_PAYMENT_LABEL,
  RECURRENCE_STATUS_LABEL,
  RecurrenceValidationError,
  type RecurrenceContract,
  type RecurrenceDraft,
  type RecurrenceEmployee,
  type RecurrenceKind,
  type RecurrencePaymentMethod,
} from "../../domain/entities/recurrence.ts";
import { isSalaryDraft, validateRecurrenceDraft } from "../../domain/services/recurrence-form.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { centsToInput, eur, parseEuro, todayYmd } from "./format.ts";
import { GlassSegmented } from "./GlassSegmented.tsx";
import { LEGACY_RECURRENCES } from "./routes.ts";
import { useFinanceData } from "./use-finance-data.ts";

const OTHER = "__other__";
type VatMode = RecurrenceDraft["vat"]["mode"];

/**
 * Criar ou editar uma recorrência no novo desenho (fase 2, 2026-12-06). As mesmas regras do servidor
 * (ditas antes de gravar), salários com colaborador, IVA, «refere-se ao mês» e documento base. Ao editar:
 * pausar, retomar e encerrar. Criar com um fornecedor que já tem recorrência ativa avisa (evita duplicar).
 */
export function RecurrenceFormDrawer({
  contract,
  initial,
  onClose,
  onSaved,
}: {
  /** A editar (null = nova). */
  contract: RecurrenceContract | null;
  initial: RecurrenceDraft;
  onClose: () => void;
  onSaved?: (id: string) => void;
}) {
  const mod = useFinanceV2Module();
  const { categories, suppliers } = useFinanceData();
  const [d, setD] = useState<RecurrenceDraft>(initial);
  const [offsetTouched, setOffsetTouched] = useState(contract !== null);
  const [doc, setDoc] = useState<File | null>(null);
  const [problems, setProblems] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closedAt, setClosedAt] = useState(todayYmd());
  const [employees, setEmployees] = useState<RecurrenceEmployee[] | null>(null);
  const [existing, setExisting] = useState<RecurrenceContract[]>([]);
  const editingClosed = contract?.status === "closed";

  const category = categories.find((c) => c.id === d.categoryId) ?? null;
  // Já com colaborador conta como salário (os salários antigos são «Contrato fixo» e reconhecem-se pela
  // categoria — se ela não vier na lista, nunca se perde o colaborador ao gravar).
  const salary = isSalaryDraft(d, category?.name ?? null, category?.group ?? null) || (!!contract?.employeeId && d.employeeId === contract.employeeId);
  const set = (patch: Partial<RecurrenceDraft>) => setD((x) => ({ ...x, ...patch }));

  // Colaboradores só quando é salário (e uma vez).
  useEffect(() => {
    if (!salary || employees) return;
    let alive = true;
    void mod.listRecurrenceEmployees.execute().then((e) => alive && setEmployees(e));
    return () => {
      alive = false;
    };
  }, [salary, employees, mod]);

  // Recorrências que já existem (para avisar antes de duplicar).
  useEffect(() => {
    if (contract) return;
    let alive = true;
    void mod.listRecurrences.execute().then((l) => alive && setExisting(l), () => undefined);
    return () => {
      alive = false;
    };
  }, [contract, mod]);
  const duplicate = useMemo(
    () => (!contract && d.supplierId ? existing.find((c) => c.supplierId === d.supplierId && c.status !== "closed") ?? null : null),
    [contract, d.supplierId, existing],
  );

  // Salários: o pagamento refere-se ao mês anterior, até o utilizador escolher.
  const offset: 0 | -1 = offsetTouched ? d.paymentPeriodOffset : d.kind === "payroll" ? -1 : 0;
  const draft: RecurrenceDraft = { ...d, paymentPeriodOffset: offset, employeeId: salary ? d.employeeId : null };

  const pickSupplier = (value: string) => {
    if (value === OTHER) set({ supplierId: null, payeeName: "" });
    else {
      const s = suppliers.find((x) => x.id === value);
      set({ supplierId: value || null, payeeName: s?.name ?? "", ...(d.name.trim() ? {} : { name: s?.name ?? "" }) });
    }
  };
  const pickEmployee = (id: string) => {
    const e = employees?.find((x) => x.id === id);
    set({ employeeId: id || null, supplierId: null, payeeName: e?.name ?? "", ...(e && (!d.name.trim() || d.name.startsWith("Salário — ")) ? { name: `Salário — ${e.name}` } : {}) });
  };

  const save = async () => {
    const found = validateRecurrenceDraft(draft, contract ? "edit" : "create");
    setProblems(found);
    if (found.length) return;
    setBusy(true);
    try {
      const id = await mod.saveRecurrence.execute({ id: contract?.id ?? null, draft, document: doc });
      onSaved?.(id);
      onClose();
    } catch (e) {
      setProblems(e instanceof RecurrenceValidationError ? e.problems : [e instanceof Error && e.message ? e.message : "Não foi possível gravar."]);
    } finally {
      setBusy(false);
    }
  };
  const status = async (action: "pause" | "resume" | "close") => {
    if (!contract) return;
    setBusy(true);
    setProblems([]);
    try {
      await mod.changeRecurrenceStatus.execute(contract.id, action, action === "close" ? closedAt : undefined);
      onClose();
    } catch (e) {
      setProblems([e instanceof Error && e.message ? e.message : "Não foi possível mudar o estado."]);
    } finally {
      setBusy(false);
    }
  };

  const employeeOptions = (employees ?? []).filter((e) => e.active || e.id === d.employeeId);
  const supplierValue = d.supplierId ?? (d.payeeName ? OTHER : "");

  return (
    <Drawer
      open
      width="max-w-lg"
      title={contract ? "Editar recorrência" : "Nova recorrência"}
      onClose={busy ? () => {} : onClose}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {contract && <Link to={LEGACY_RECURRENCES.detail(contract.id)} className="mr-auto text-xs font-medium text-ink-secondary hover:underline">Página anterior</Link>}
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancelar</Button>
          {!editingClosed && <Button variant="primary" onClick={() => void save()} loading={busy}>{contract ? "Guardar alterações" : "Criar recorrência"}</Button>}
        </div>
      }
    >
      <div className="space-y-4">
        {editingClosed && <AlertBanner tone="info" title="Recorrência encerrada">Já não se altera. Para voltar a pagar, crie uma nova.</AlertBanner>}
        {problems.length > 0 && (
          <AlertBanner tone="danger" title="Falta acertar">
            <ul className="list-disc pl-4">{problems.map((p) => <li key={p}>{p}</li>)}</ul>
          </AlertBanner>
        )}
        {duplicate && (
          <AlertBanner tone="warning" title="Este fornecedor já tem uma recorrência">
            «{duplicate.name}» ({RECURRENCE_STATUS_LABEL[duplicate.status].toLowerCase()}). Se é a mesma despesa, altere essa em vez de criar outra.
          </AlertBanner>
        )}

        <fieldset disabled={editingClosed || busy} className="space-y-4">
          <label className="block">
            <span className={LABEL}>Nome</span>
            <input className={FIELD} value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="Ex.: Renda da loja" maxLength={120} />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={LABEL}>Tipo</span>
              <select className={FIELD} value={d.kind} disabled={!!contract} onChange={(e) => set({ kind: e.target.value as RecurrenceKind })}>
                {(Object.keys(RECURRENCE_KIND_LABEL) as RecurrenceKind[]).map((k) => <option key={k} value={k}>{RECURRENCE_KIND_LABEL[k]}</option>)}
              </select>
            </label>
            <label className="block">
              <span className={LABEL}>Categoria</span>
              <select className={FIELD} value={d.categoryId ?? ""} onChange={(e) => set({ categoryId: e.target.value || null })}>
                <option value="">Sem categoria</option>
                {[...new Set(categories.map((c) => c.group))].map((g) => (
                  <optgroup key={g} label={g}>
                    {categories.filter((c) => c.group === g).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
          </div>

          {salary ? (
            <label className="block">
              <span className={LABEL}>Colaborador</span>
              <select className={FIELD} value={d.employeeId ?? ""} onChange={(e) => pickEmployee(e.target.value)}>
                <option value="">{employees ? "Escolher…" : "A carregar…"}</option>
                {employeeOptions.map((e) => <option key={e.id} value={e.id}>{e.name}{e.active ? "" : " (inativo)"}</option>)}
              </select>
            </label>
          ) : (
            <div className="space-y-2">
              <label className="block">
                <span className={LABEL}>Fornecedor</span>
                <select className={FIELD} value={supplierValue} onChange={(e) => pickSupplier(e.target.value)}>
                  <option value="">Escolher…</option>
                  {[...suppliers].sort((a, b) => a.name.localeCompare(b.name, "pt")).map((s) => <option key={s.id ?? s.name} value={s.id ?? ""}>{s.name}</option>)}
                  <option value={OTHER}>Outro (escrever)</option>
                </select>
              </label>
              {supplierValue === OTHER && (
                <input className={FIELD} aria-label="Nome de quem recebe" value={d.payeeName} onChange={(e) => set({ payeeName: e.target.value })} placeholder="Ex.: Autoridade Tributária" maxLength={120} />
              )}
            </div>
          )}

          <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-3">
            <label className="block">
              <span className={LABEL}>Valor previsto (€)</span>
              <MoneyField cents={d.estimatedCents} onChange={(c) => set({ estimatedCents: c })} />
            </label>
            <label className="block">
              <span className={LABEL}>Dia de pagamento</span>
              <input className={FIELD} type="number" min={1} max={31} value={d.dayOfMonth || ""} onChange={(e) => set({ dayOfMonth: Number(e.target.value) })} />
            </label>
          </div>

          <div className="space-y-2">
            <span className={LABEL}>IVA do valor previsto</span>
            <div className="flex flex-wrap items-center gap-2">
              <GlassSegmented<VatMode>
                label="IVA"
                size="sm"
                value={d.vat.mode}
                onChange={(mode) => set({ vat: mode === "exempt" ? { mode } : { mode, rate: d.vat.mode === "exempt" ? 23 : d.vat.rate } })}
                items={[{ key: "exempt", label: "Sem IVA" }, { key: "included", label: "IVA incluído" }, { key: "excluded", label: "Acresce IVA" }]}
              />
              {d.vat.mode !== "exempt" && (
                <GlassSegmented<string>
                  label="Taxa de IVA"
                  size="sm"
                  value={String(d.vat.rate)}
                  onChange={(r) => set({ vat: { mode: d.vat.mode as "included" | "excluded", rate: Number(r) } })}
                  items={[{ key: "6", label: "6 %" }, { key: "13", label: "13 %" }, { key: "23", label: "23 %" }]}
                />
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={LABEL}>Começa em</span>
              <input className={FIELD} type="date" value={d.startDate} disabled={!!contract} onChange={(e) => set({ startDate: e.target.value })} />
            </label>
            <label className="block">
              <span className={LABEL}>Termina em (opcional)</span>
              <input className={FIELD} type="date" value={d.endDate ?? ""} onChange={(e) => set({ endDate: e.target.value || null })} />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className={LABEL}>Como se paga</span>
              <select className={FIELD} value={d.paymentMethod} onChange={(e) => set({ paymentMethod: e.target.value as RecurrencePaymentMethod })}>
                {(Object.keys(RECURRENCE_PAYMENT_LABEL) as RecurrencePaymentMethod[]).map((m) => <option key={m} value={m}>{RECURRENCE_PAYMENT_LABEL[m]}</option>)}
              </select>
            </label>
            <div>
              <span className={LABEL}>O pagamento refere-se ao</span>
              <GlassSegmented<string>
                label="O pagamento refere-se ao"
                size="sm"
                value={String(offset)}
                onChange={(v) => {
                  setOffsetTouched(true);
                  set({ paymentPeriodOffset: v === "-1" ? -1 : 0 });
                }}
                items={[{ key: "0", label: "Próprio mês" }, { key: "-1", label: "Mês anterior" }]}
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl bg-surface-soft/60 px-3 py-2">
            <span className="text-sm text-ink">Precisa de fatura todos os meses</span>
            <GlassSegmented<string>
              label="Precisa de fatura todos os meses"
              size="sm"
              value={d.requiresInvoice ? "yes" : "no"}
              onChange={(v) => set({ requiresInvoice: v === "yes" })}
              items={[{ key: "no", label: "Não" }, { key: "yes", label: "Sim" }]}
            />
          </div>

          <label className="block">
            <span className={LABEL}>Notas (opcional)</span>
            <textarea className={`${FIELD} min-h-16`} value={d.notes} onChange={(e) => set({ notes: e.target.value })} maxLength={500} />
          </label>

          <label className="block">
            <span className={LABEL}>Documento (contrato, por exemplo — opcional)</span>
            <input type="file" accept="application/pdf,image/*" className="block w-full text-sm" onChange={(e) => setDoc(e.target.files?.[0] ?? null)} />
          </label>
        </fieldset>

        {contract && <PaymentHistory contractId={contract.id} />}

        {contract && !editingClosed && (
          <section className="space-y-2 border-t border-line-subtle pt-4" aria-label="Estado da recorrência">
            <p className="text-xs font-medium text-ink-secondary">Estado: {RECURRENCE_STATUS_LABEL[contract.status]}</p>
            <div className="flex flex-wrap items-center gap-2">
              {contract.status === "active" ? (
                <Button size="sm" variant="secondary" onClick={() => void status("pause")} disabled={busy}>Pausar</Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => void status("resume")} disabled={busy}>Retomar</Button>
              )}
              {closing ? (
                <>
                  <input className={`${FIELD} w-40 py-1 text-xs`} type="date" aria-label="Termina em" value={closedAt} onChange={(e) => setClosedAt(e.target.value)} />
                  <Button size="sm" variant="danger" onClick={() => void status("close")} disabled={busy || !closedAt}>Encerrar</Button>
                </>
              ) : (
                <Button size="sm" variant="tertiary" onClick={() => setClosing(true)}>Encerrar…</Button>
              )}
            </div>
          </section>
        )}
      </div>
    </Drawer>
  );
}

/** Valor em euros (texto livre «1 234,56»), guardado em cêntimos. */
function MoneyField({ cents, onChange }: { cents: number; onChange: (cents: number) => void }) {
  const [text, setText] = useState(cents ? centsToInput(cents) : "");
  return (
    <input
      className={FIELD}
      inputMode="decimal"
      value={text}
      placeholder="0,00"
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseEuro(e.target.value) ?? 0);
      }}
    />
  );
}

const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const HISTORY_ROW = "grid grid-cols-[72px_minmax(0,1fr)_minmax(0,1fr)_130px] items-center divide-x divide-line-subtle/70";
const STATUS_TONE: Record<OccurrenceStatus, StatusTone> = { forecast: "neutral", awaiting_invoice: "warning", invoice_linked: "neutral", paid: "success", cancelled: "neutral" };

/** Fase 3: os pagamentos desta recorrência (últimos 12 meses) — antes só na página anterior. */
function PaymentHistory({ contractId }: { contractId: string }) {
  const mod = useFinanceV2Module();
  const [list, setList] = useState<RecurrenceOccurrence[] | null>(null);
  useEffect(() => {
    let alive = true;
    void mod.getRecurrenceHistory.execute(contractId).then((l) => alive && setList(l), () => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [mod, contractId]);
  const shown = (list ?? []).slice(0, 12);
  return (
    <section className="space-y-2 border-t border-line-subtle pt-4" aria-label="Pagamentos">
      <p className="text-xs font-medium text-ink-secondary">Pagamentos</p>
      {list === null ? (
        <p className="text-xs text-ink-muted">A carregar…</p>
      ) : shown.length === 0 ? (
        <p className="text-xs text-ink-muted">Ainda sem pagamentos.</p>
      ) : (
        <ul className="divide-y divide-line-subtle rounded-xl border border-line-subtle bg-white/50 text-sm">
          {shown.map((o) => (
            <li key={o.id} className={`${HISTORY_ROW} ${o.status === "cancelled" ? "opacity-50" : ""}`}>
              <span className="px-3 py-1.5 tabular-nums text-navy-900">{MONTHS_SHORT[+o.period.slice(5, 7) - 1]} {o.period.slice(2, 4)}</span>
              <span className="px-3 py-1.5 text-right tabular-nums text-ink-secondary">{eur(o.estimatedCents)}</span>
              <span className="px-3 py-1.5 text-right font-semibold tabular-nums text-navy-900">{o.realCents === null ? "—" : eur(o.realCents)}</span>
              <span className="px-3 py-1.5"><StatusBadge tone={STATUS_TONE[o.status]}>{OCCURRENCE_STATUS_LABEL[o.status]}</StatusBadge></span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
