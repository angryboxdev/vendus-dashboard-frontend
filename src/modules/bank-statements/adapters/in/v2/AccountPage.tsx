import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, IconChevronLeft, IconChevronRight, Skeleton, StatusBadge } from "../../../../../components/ui/index.ts";
import { ToastContainer, useToast } from "../../../../../components/Toast.tsx";
import { useBankAccountsModule } from "../../../../bank-accounts/bank-accounts.module.tsx";
import { useBankStatementsModule } from "../../../bank-statements.module.tsx";
import type { AccountMonthStatDTO } from "../../../domain/entities/bank-statement.ts";
import { MONTH_NAMES_PT, monthReconciliation, summarizeYear } from "../../../domain/services/account-year.ts";
import { closableStatements, lastKnownBalance, monthClosed } from "../../../domain/services/statement-overview.ts";
import { ImportModal } from "../ImportModal.tsx";
import { PENDING_BANK_CONFIRMATIONS_KEY, PendingPaymentsPanel } from "./PendingPaymentsPanel.tsx";
import { Page, ReconBar } from "./parts.tsx";
import { BANKS_PATH, accountPath, dmyIso, eurC, legacy, monthPath } from "./paths.ts";

const ROW = { gridTemplateColumns: "120px 80px 135px 135px 125px minmax(0,1fr) 160px 130px" };

/**
 * A conta no novo desenho (Conciliação V4): os 12 meses em colunas alinhadas, cada um com a ação certa —
 * «Continuar» (falta conciliar), «Fechar mês» (conciliado, extratos por fechar — voltou a existir),
 * «Importar» (sem extrato). Eliminar extratos fica na página anterior («Editar»).
 */
export function AccountPage() {
  const { bankId = "", accountId = "" } = useParams();
  const { api } = useBankStatementsModule();
  const accountsApi = useBankAccountsModule().api;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { toasts, show: showToast } = useToast();
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(thisYear);
  const [importing, setImporting] = useState(false);

  const { data: account } = useQuery({ queryKey: ["bank-accounts:account", accountId], queryFn: () => accountsApi.getAccount(accountId), enabled: !!accountId });
  const { data: bank } = useQuery({ queryKey: ["bank-accounts:bank", bankId], queryFn: () => accountsApi.getBank(bankId), enabled: !!bankId });
  const { data: months, isLoading } = useQuery({ queryKey: ["bank-calendar", accountId, year], queryFn: () => api.getAccountCalendar(accountId, year), enabled: !!accountId });
  const { data: statements = [] } = useQuery({ queryKey: ["bank-statements", "overview"], queryFn: () => api.listStatements() });

  const summary = months ? summarizeYear(months) : null;
  const balance = lastKnownBalance(statements, accountId);
  const name = account?.nickname ?? account?.iban ?? account?.accountNumber ?? "Conta";

  const closeMut = useMutation({
    mutationFn: async (m: number) => {
      for (const st of closableStatements(statements, accountId, year, m)) await api.closeStatement(st.id);
    },
    onSuccess: (_r, m) => {
      void qc.invalidateQueries({ queryKey: ["bank-statements"] });
      showToast(`${MONTH_NAMES_PT[m - 1]} fechado.`);
    },
    onError: (e: Error) => {
      void qc.invalidateQueries({ queryKey: ["bank-statements"] });
      showToast(`Não foi possível fechar: ${e.message}`, "error");
    },
  });
  const importMut = useMutation({
    mutationFn: (fd: FormData) => api.importStatement(fd),
    onSuccess: async (result) => {
      if (result.bankAccountId !== accountId) await accountsApi.linkStatement(result.id, accountId).catch(() => undefined);
      void qc.invalidateQueries({ queryKey: ["bank-calendar", accountId] });
      void qc.invalidateQueries({ queryKey: ["bank-statements"] });
      void qc.invalidateQueries({ queryKey: PENDING_BANK_CONFIRMATIONS_KEY });
      setImporting(false);
      showToast(`Extrato importado: ${result.importedMovementsCount} movimentos.`);
    },
    onError: (e: Error) => showToast(e.message, "error"),
  });

  const action = (x: AccountMonthStatDTO) => {
    const rec = monthReconciliation(x);
    if (rec.kind === "no_statement") return x.month <= (year === thisYear ? new Date().getMonth() + 1 : 12) ? <Button size="sm" variant="tertiary" onClick={() => setImporting(true)}>Importar</Button> : null;
    if (rec.kind === "percent" && rec.percent < 100) return <Button size="sm" variant="primary" onClick={() => navigate(monthPath(bankId, accountId, year, x.month))}>Continuar</Button>;
    if (monthClosed(statements, accountId, year, x.month)) return <span className="text-xs text-ink-muted">Fechado</span>;
    if (closableStatements(statements, accountId, year, x.month).length === 0) return <span className="text-xs text-ink-muted" title="O extrato continua no mês seguinte">—</span>;
    return <Button size="sm" variant="secondary" loading={closeMut.isPending && closeMut.variables === x.month} onClick={() => closeMut.mutate(x.month)}>Fechar mês</Button>;
  };

  return (
    <Page
      title={name}
      subtitle={bank?.name}
      crumbs={[{ label: "Bancos", to: BANKS_PATH }, { label: bank?.name ?? "Banco" }, { label: name }]}
      actions={<Link to={legacy(accountPath(bankId, accountId))} className="text-xs font-medium text-ink-secondary hover:text-navy-900 hover:underline">Editar extratos · página anterior</Link>}
    >
      <PendingPaymentsPanel />
      <section className="fv2-card flex flex-wrap items-center gap-6 p-4 text-sm" aria-label="Resumo do ano">
        {balance && <span className="text-ink-secondary">Saldo <span className="font-semibold text-navy-900">{eurC(balance.cents)}</span> a {dmyIso(balance.date)}</span>}
        {summary && <span className="flex items-center gap-2">Conciliação do ano <ReconBar pct={summary.reconciledPercent} className="w-28" /></span>}
        {summary && <span className="text-ink-secondary">{summary.importedMonths} de 12 meses importados</span>}
        <span className="ml-auto flex items-center gap-1">
          <button type="button" aria-label="Ano anterior" onClick={() => setYear(year - 1)} className="rounded-lg p-1.5 hover:bg-surface-soft"><IconChevronLeft size={16} /></button>
          <span className="w-12 text-center font-semibold tabular-nums text-navy-900">{year}</span>
          <button type="button" aria-label="Ano seguinte" disabled={year >= thisYear} onClick={() => setYear(year + 1)} className="rounded-lg p-1.5 hover:bg-surface-soft disabled:opacity-30"><IconChevronRight size={16} /></button>
        </span>
      </section>

      {isLoading || !months ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((k) => <Skeleton key={k} className="h-10 w-full" />)}</div>
      ) : (
        <section className="fv2-card overflow-x-auto" aria-label="Meses">
          <div className="grid min-w-[980px] border-b border-line-subtle text-xs font-medium text-ink-secondary" style={ROW}>
            {["Mês", "Movim.", "Entradas", "Saídas", "Fluxo", "Conciliação", "Estado", ""].map((h, i) => <span key={i} className={`px-4 py-2 ${i >= 1 && i <= 4 ? "text-right" : ""}`}>{h}</span>)}
          </div>
          {[...months].sort((a, b) => a.month - b.month).map((x) => {
            const rec = monthReconciliation(x);
            const pending = Math.max(0, x.reconcilableMovements - x.reconciledMovements);
            const has = x.statementImported;
            return (
              <div key={x.month} className={`grid min-w-[980px] items-center divide-x divide-line-subtle/70 border-b border-line-subtle text-sm last:border-0 ${has ? "" : "text-ink-muted"}`} style={ROW}>
                {has ? <Link to={monthPath(bankId, accountId, year, x.month)} className="px-4 py-2.5 font-medium text-navy-900 hover:underline">{MONTH_NAMES_PT[x.month - 1]}</Link> : <span className="px-4 py-2.5">{MONTH_NAMES_PT[x.month - 1]}</span>}
                <span className="px-4 py-2.5 text-right tabular-nums">{has ? x.totalMovements : "—"}</span>
                <span className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-emerald-700">{has ? eurC(x.inflowCents) : "—"}</span>
                <span className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums text-red-700">{has ? eurC(-x.outflowCents) : "—"}</span>
                <span className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">{has ? eurC(x.netCents) : "—"}</span>
                <span className="px-4 py-2.5">{rec.kind === "percent" ? <ReconBar pct={rec.percent} className="w-28" /> : rec.kind === "not_applicable" ? <span className="text-xs text-ink-muted">Não aplicável</span> : <span className="text-xs">—</span>}</span>
                <span className="px-4 py-2.5">
                  {!has ? <span className="text-xs">Sem extrato</span> : rec.kind === "percent" && rec.percent < 100 ? <StatusBadge tone="warning">{pending} por conciliar</StatusBadge> : <StatusBadge tone="success">Conciliado</StatusBadge>}
                  {x.partialPeriod && <span className="block pt-0.5 text-[11px] text-ink-muted">período parcial</span>}
                </span>
                <span className="px-4 py-2.5 text-right">{action(x)}</span>
              </div>
            );
          })}
        </section>
      )}

      <ImportModal open={importing} saving={importMut.isPending} onClose={() => setImporting(false)} onSubmit={(fd) => importMut.mutate(fd)} contextBankName={bank?.name} contextAccountIdentifier={account?.iban ?? account?.accountNumber ?? undefined} bankAccountId={accountId} />
      <ToastContainer toasts={toasts} />
    </Page>
  );
}
