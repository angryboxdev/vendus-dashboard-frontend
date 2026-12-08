import { useEffect, useState } from "react";
import { Button, Drawer, FIELD, LABEL, StatusBadge } from "../../../../components/ui/index.ts";
import type { AccountOption, LoanIdentityInput, LoanPreview, LoanTermsInput } from "../../domain/entities/loan.ts";
import { emptyLoanForm, readLoanForm, type LoanForm } from "../../domain/services/loan-form.ts";
import { useLoansModule } from "../../loans.module.tsx";
import { dmy, eur, monthLabel } from "./format.ts";

const STEPS = ["Contrato", "Rever campos", "Validar com o extrato"] as const;

/**
 * «Novo empréstimo» em 3 passos: contrato (a leitura automática chega na F5 — por agora preenche-se à
 * mão) → rever os campos → validar com o extrato (o plano comparado com os débitos já importados).
 */
export function NewLoanDrawer({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const { listAccounts, previewLoan, createLoan } = useLoansModule();
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<LoanForm>(emptyLoanForm);
  const [errors, setErrors] = useState<Partial<Record<keyof LoanForm, string>>>({});
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [ready, setReady] = useState<{ identity: LoanIdentityInput; terms: LoanTermsInput } | null>(null);
  const [preview, setPreview] = useState<LoanPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setForm(emptyLoanForm());
    setErrors({});
    setPreview(null);
    setFailure(null);
    listAccounts.execute().then(setAccounts).catch(() => setAccounts([]));
  }, [open, listAccounts]);

  const set = <K extends keyof LoanForm>(k: K, v: LoanForm[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function next() {
    setFailure(null);
    if (step === 1) return setStep(2);
    if (step === 2) {
      const r = readLoanForm(form);
      if (!r.ok) return setErrors(r.errors);
      setErrors({});
      setReady({ identity: r.identity, terms: r.terms });
      setBusy(true);
      try {
        setPreview(await previewLoan.execute({ bankAccountId: r.identity.bankAccountId, debitDescription: r.identity.debitDescription, terms: r.terms }));
        setStep(3);
      } catch (e) {
        setFailure(e instanceof Error ? e.message : "Não foi possível calcular o plano.");
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!ready) return;
    setBusy(true);
    try {
      const { id } = await createLoan.execute({ ...ready.identity, terms: ready.terms });
      onCreated(id);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : "Não foi possível gravar o empréstimo.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="max-w-2xl"
      title="Novo empréstimo"
      description={
        <span className="mt-2 flex flex-wrap gap-2 text-xs">
          {STEPS.map((t, i) => (
            <span key={t} className={`rounded-full px-2.5 py-1 ${step === i + 1 ? "bg-navy-900 text-white" : step > i + 1 ? "bg-emerald-50 text-emerald-700" : "bg-surface-soft text-ink-secondary"}`}>
              {i + 1}. {t}
            </span>
          ))}
        </span>
      }
      footer={
        <div className="flex w-full justify-between gap-2">
          <Button variant="secondary" onClick={() => (step === 1 ? onClose() : setStep(step - 1))} disabled={busy}>
            {step === 1 ? "Cancelar" : "Voltar"}
          </Button>
          <Button variant="primary" onClick={() => void next()} disabled={busy}>
            {busy ? "Um momento…" : step === 3 ? "Gravar empréstimo" : step === 1 ? "Preencher os campos" : "Calcular e validar"}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        {failure && <p className="rounded-lg bg-red-50 px-3 py-2 text-red-700">{failure}</p>}
        {step === 1 && (
          <>
            <div className="rounded-xl border-2 border-dashed border-line-subtle bg-surface-soft/60 p-6 text-center">
              <p className="font-medium text-navy-900">Leitura do contrato</p>
              <p className="mt-1 text-xs text-ink-secondary">Em breve: carregar o PDF do contrato e os campos vêm preenchidos. Por agora, preencha-os a partir das «Condições Particulares».</p>
            </div>
            <p className="rounded-lg bg-surface-soft p-3 text-xs text-ink-secondary">
              A prestação é ligada ao extrato pela conta e pelo texto do débito (ex.: «COBRANCA PRESTACAO»). Se já existir a recorrência ou o movimento recorrente desse débito, são aproveitados.
            </p>
          </>
        )}
        {step === 2 && <FieldsForm form={form} set={set} errors={errors} accounts={accounts} />}
        {step === 3 && preview && <Validation preview={preview} />}
      </div>
    </Drawer>
  );
}

function Field({ label, error, children, wide }: { label: string; error?: string | undefined; children: React.ReactNode; wide?: boolean }) {
  return (
    <label className={`block ${wide ? "col-span-2" : ""}`}>
      <span className={LABEL}>{label}</span>
      {children}
      {error && <span className="mt-1 block text-xs text-red-700">{error}</span>}
    </label>
  );
}

function FieldsForm({ form, set, errors, accounts }: { form: LoanForm; set: <K extends keyof LoanForm>(k: K, v: LoanForm[K]) => void; errors: Partial<Record<keyof LoanForm, string>>; accounts: AccountOption[] }) {
  const text = (k: keyof LoanForm, label: string, opts: { wide?: boolean; placeholder?: string; type?: string } = {}) => (
    <Field label={label} error={errors[k]} wide={opts.wide ?? false}>
      <input className={FIELD} type={opts.type ?? "text"} value={String(form[k])} placeholder={opts.placeholder} onChange={(e) => set(k, e.target.value as never)} aria-label={label} />
    </Field>
  );
  return (
    <div className="space-y-5">
      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-secondary">Identificação</legend>
        {text("name", "Nome", { wide: true, placeholder: "ex.: Empréstimo de tesouraria" })}
        {text("bankName", "Banco")}
        {text("product", "Produto / linha")}
        {text("reference", "Referência / operação")}
        <Field label="Conta onde é debitada" error={errors.bankAccountId}>
          <select className={FIELD} value={form.bankAccountId} onChange={(e) => set("bankAccountId", e.target.value)} aria-label="Conta onde é debitada">
            <option value="">Escolher…</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
          </select>
        </Field>
        {text("debitDescription", "Texto do débito no extrato", { wide: true, placeholder: "ex.: COBRANCA PRESTACAO" })}
      </fieldset>
      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-secondary">Condições</legend>
        {text("principal", "Montante (€)", { placeholder: "65 000,00" })}
        <Field label="Modalidade">
          <select className={FIELD} value={form.modality} onChange={(e) => set("modality", e.target.value as LoanForm["modality"])} aria-label="Modalidade">
            <option value="equal_capital">Capital igual + juros</option>
            <option value="annuity">Prestação constante</option>
          </select>
        </Field>
        <Field label="Taxa">
          <select className={FIELD} value={form.variableRate ? "variable" : "fixed"} onChange={(e) => set("variableRate", e.target.value === "variable")} aria-label="Taxa">
            <option value="variable">Variável (indexante + spread)</option>
            <option value="fixed">Fixa</option>
          </select>
        </Field>
        {text("tanPct", "TAN na contratação (%)", { placeholder: "4,054" })}
        {form.variableRate && text("indexName", "Indexante")}
        {form.variableRate && text("indexPct", "Indexante na contratação (%)", { placeholder: "2,804" })}
        {form.variableRate && text("spreadPct", "Spread (%)", { placeholder: "1,25" })}
        {text("graceMonths", "Carência (meses)")}
        {text("amortizationMonths", "N.º de prestações de capital")}
        {text("contractDate", "Data da contratação", { type: "date" })}
        {text("dueDay", "Dia do vencimento")}
        {text("firstDueDate", "1.ª prestação (vazio = mês seguinte)", { type: "date" })}
      </fieldset>
      <fieldset className="grid grid-cols-2 gap-3">
        <legend className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-secondary">Comissões e imposto do selo</legend>
        {text("openingFeePct", "Comissão de contratação (%)")}
        {text("openingFeeMin", "… mínimo (€)")}
        {text("monitoringFeePct", "Comissão de acompanhamento (%/ano)")}
        {text("monitoringFeeMin", "… mínimo (€/ano)")}
        {text("processingFee", "Processamento por prestação (€)")}
        {text("stampCreditPct", "Imposto do selo do crédito (%)")}
        {text("stampFeesPct", "Imposto do selo de juros e comissões (%)")}
      </fieldset>
    </div>
  );
}

function Validation({ preview }: { preview: LoanPreview }) {
  const due = preview.installments.filter((i) => i.state !== "forecast");
  const allGood = preview.check.diff === 0 && preview.check.missing === 0;
  return (
    <div className="space-y-3">
      <div className={`rounded-xl p-3 ${allGood ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
        <p className="font-semibold">
          {due.length === 0 ? "Ainda não há prestações vencidas para comparar" : allGood ? "O plano bate com o extrato" : "Há diferenças face ao extrato"}
        </p>
        <p className="text-xs">
          {preview.check.matched} a bater · {preview.check.diff} com diferença · {preview.check.missing} sem débito. Desembolso: {preview.disbursement ? `${eur(preview.disbursement.amountCents)} a ${dmy(preview.disbursement.date)}` : `não encontrado (esperado ${eur(preview.opening.netDisbursedCents)})`}.
        </p>
      </div>
      {due.length > 0 && (
        <div className="divide-y divide-line-subtle overflow-hidden rounded-xl border border-line-subtle">
          {due.map((p) => (
            <div key={p.n} className="grid items-center px-3 py-2 tabular-nums" style={{ gridTemplateColumns: "80px 1fr 1fr 150px" }}>
              <span>{monthLabel(p.dueDate)}</span>
              <span className="text-right">plano {eur(p.totalCents)}</span>
              <span className="text-right">{p.debit ? `extrato ${eur(p.debit.amountCents)}` : "sem débito"}</span>
              <span className="text-right">
                {p.state === "matched" ? <StatusBadge tone="success">{p.split?.diffCents ? eur(p.split.diffCents) : "= 0,00 €"}</StatusBadge> : p.state === "diff" ? <StatusBadge tone="warning">{eur(p.split?.diffCents ?? 0)}</StatusBadge> : <StatusBadge tone="danger">em falta</StatusBadge>}
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 text-xs">
        <p className="rounded-lg bg-surface-soft p-3">Próxima prestação: <b>{preview.summary.next ? `${eur(preview.summary.next.totalCents)} a ${dmy(preview.summary.next.dueDate)}` : "—"}</b></p>
        <p className="rounded-lg bg-surface-soft p-3">1.ª com capital: <b>{preview.summary.firstCapital ? `${eur(preview.summary.firstCapital.totalCents)} a ${dmy(preview.summary.firstCapital.dueDate)}` : "—"}</b></p>
        <p className="rounded-lg bg-surface-soft p-3">Encargos da contratação: <b>{eur(preview.opening.totalCents)}</b></p>
        <p className="rounded-lg bg-surface-soft p-3">Custo total previsto: <b>{eur(preview.summary.totalCostCents)}</b></p>
      </div>
      <p className="rounded-lg bg-surface-soft p-3 text-xs text-ink-secondary">
        Ao gravar: cada prestação debitada passa a repartir-se em capital (fora da DRE) e juros, comissões e imposto do selo («Juros e encargos de financiamento»); os encargos da contratação entram na DRE do mês do desembolso.
      </p>
    </div>
  );
}
