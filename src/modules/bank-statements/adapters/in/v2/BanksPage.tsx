import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppIcon, Button, EmptyState, Skeleton, StatusBadge } from "../../../../../components/ui/index.ts";
import { ToastContainer, useToast } from "../../../../../components/Toast.tsx";
import { useBankAccountsModule } from "../../../../bank-accounts/bank-accounts.module.tsx";
import { useBankStatementsModule } from "../../../bank-statements.module.tsx";
import { statementsOverview } from "../../../domain/services/statement-overview.ts";
import { maskIban } from "../../../domain/services/statement-account.ts";
import { ImportModal } from "../ImportModal.tsx";
import { Page } from "./parts.tsx";
import { PENDING_BANK_CONFIRMATIONS_KEY, PendingPaymentsPanel } from "./PendingPaymentsPanel.tsx";
import { BANKS_PATH, accountPath, dmyIso, eurC, legacy } from "./paths.ts";

const ROW = { gridTemplateColumns: "minmax(0,1.2fr) minmax(0,1fr) 130px 150px 170px 90px" };

/**
 * Bancos no novo desenho (Conciliação V4, 2026-12-06): um cartão por banco com as contas em colunas
 * alinhadas e o que importa — «Por conciliar» de cada conta (do calendário do ano), saldo e último extrato.
 * Criar/editar contas e os movimentos recorrentes continuam nos ecrãs de sempre.
 */
export function BanksPage() {
  const { api } = useBankAccountsModule();
  const statementsApi = useBankStatementsModule().api;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { toasts, show: showToast } = useToast();
  const [showImport, setShowImport] = useState(false);
  const year = new Date().getFullYear();

  const { data: banks = [], isLoading } = useQuery({ queryKey: ["bank-accounts:banks"], queryFn: () => api.listBanks() });
  const { data: statements = [] } = useQuery({ queryKey: ["bank-statements", "overview"], queryFn: () => statementsApi.listStatements() });
  const overview = statementsOverview(statements, new Date());
  const accounts = banks.flatMap((b) => b.accountPreviews.filter((a) => a.isActive).map((a) => ({ bank: b, a })));
  // «Por conciliar» de cada conta: o que falta no calendário deste ano (um pedido por conta, já em cache no ecrã da conta).
  const calendars = useQueries({
    queries: accounts.map(({ a }) => ({ queryKey: ["bank-calendar", a.id, year], queryFn: () => statementsApi.getAccountCalendar(a.id, year) })),
  });
  const pendingOf = (accountId: string): number | null => {
    const i = accounts.findIndex((x) => x.a.id === accountId);
    const months = calendars[i]?.data;
    return months ? months.reduce((s, m) => s + Math.max(0, m.reconcilableMovements - m.reconciledMovements), 0) : null;
  };
  const totalPending = accounts.reduce((s, { a }) => s + (pendingOf(a.id) ?? 0), 0);

  // Importar sem escolher conta: o banco e a conta reconhecem-se (ou criam-se) pelo extrato — igual à página anterior.
  const importMut = useMutation({
    mutationFn: (fd: FormData) => statementsApi.importStatement(fd),
    onSuccess: (result) => {
      void qc.invalidateQueries({ queryKey: ["bank-accounts:banks"] });
      void qc.invalidateQueries({ queryKey: ["bank-statements"] });
      void qc.invalidateQueries({ queryKey: ["bank-calendar"] });
      void qc.invalidateQueries({ queryKey: PENDING_BANK_CONFIRMATIONS_KEY });
      setShowImport(false);
      const r = result.accountResolution;
      showToast(
        r?.status === "created"
          ? `Extrato importado: ${r.bankIsNew ? `banco «${r.bankName}» e ` : ""}conta «${r.accountName}» criados (${result.importedMovementsCount} movimentos).`
          : `Extrato importado: ${result.importedMovementsCount} movimentos${result.skippedDuplicates ? `, ${result.skippedDuplicates} já existiam` : ""}.`,
      );
      if (r?.bankId && r.accountId) navigate(accountPath(r.bankId, r.accountId));
    },
    onError: (e: Error) => showToast(e.message, "error"),
  });

  return (
    <Page
      title="Conciliação bancária"
      subtitle="Os seus bancos e contas. Abra uma conta para ver os meses e conciliar os movimentos."
      actions={
        <>
          <Link to={legacy(BANKS_PATH)} className="text-xs font-medium text-ink-secondary hover:text-navy-900 hover:underline">Adicionar conta · página anterior</Link>
          <Button variant="primary" icon={<AppIcon name="upload" size={16} />} onClick={() => setShowImport(true)}>Importar extrato</Button>
        </>
      }
    >
      <PendingPaymentsPanel />
      <section className="fv2-card flex flex-wrap items-center gap-6 p-4 text-sm" aria-label="Resumo">
        <span><span className="text-xl font-semibold text-navy-900">{banks.length}</span> {banks.length === 1 ? "banco" : "bancos"} · <span className="font-semibold text-navy-900">{accounts.length}</span> {accounts.length === 1 ? "conta" : "contas"}</span>
        <span><span className={`text-xl font-semibold ${totalPending ? "text-brand-600" : "text-emerald-700"}`}>{totalPending}</span> movimentos por conciliar em {year}</span>
        {overview.lastImportAt && <span className="text-ink-secondary">Última importação {dmyIso(overview.lastImportAt)}</span>}
      </section>

      {isLoading ? (
        <div className="space-y-3">{[0, 1].map((k) => <Skeleton key={k} className="h-32 w-full" />)}</div>
      ) : banks.length === 0 ? (
        <section className="fv2-card"><EmptyState title="Ainda não há bancos" description="Importe o primeiro extrato: o banco e a conta reconhecem-se sozinhos." action={<Button variant="primary" onClick={() => setShowImport(true)}>Importar extrato</Button>} /></section>
      ) : (
        banks.map((b) => (
          <section key={b.id} className="fv2-card overflow-hidden" aria-label={b.name}>
            <div className="flex flex-wrap items-center gap-3 border-b border-line-subtle px-4 py-3">
              <h2 className="flex-1 text-base font-semibold text-navy-900">{b.name}</h2>
              <Link to={`${BANKS_PATH}/banks/${b.id}/recurring`} className="text-xs font-medium text-ink-secondary hover:text-navy-900 hover:underline">Movimentos recorrentes</Link>
              <Link to={`${BANKS_PATH}/banks/${b.id}`} className="text-xs font-medium text-ink-secondary hover:text-navy-900 hover:underline">Gerir contas</Link>
            </div>
            <div className="grid border-b border-line-subtle text-xs font-medium text-ink-secondary" style={ROW}>
              {["Conta", "IBAN / número", "Último extrato", "Saldo mais recente", "Por conciliar", ""].map((h, i) => <span key={i} className={`px-4 py-2 ${i === 3 ? "text-right" : ""}`}>{h}</span>)}
            </div>
            {b.accountPreviews.filter((a) => a.isActive).map((a) => {
              const last = overview.byAccount.get(a.id);
              const pending = pendingOf(a.id);
              return (
                <button key={a.id} type="button" onClick={() => navigate(accountPath(b.id, a.id))} className="grid w-full items-center divide-x divide-line-subtle/70 border-b border-line-subtle text-left text-sm last:border-0 hover:bg-surface-soft/50" style={ROW}>
                  <span className="truncate px-4 py-3 font-medium text-navy-900">{a.nickname ?? a.label}</span>
                  <span className="truncate px-4 py-3 font-mono text-xs text-ink-secondary">{a.iban ? maskIban(a.iban) : a.accountNumber ?? (a.lastFourDigits ? `•••• ${a.lastFourDigits}` : "—")}</span>
                  <span className="px-4 py-3 tabular-nums">{last ? dmyIso(last.periodEnd) : <span className="text-ink-muted">—</span>}</span>
                  <span className={`whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums ${last && last.closingBalanceCents < 0 ? "text-red-700" : "text-navy-900"}`}>{last ? eurC(last.closingBalanceCents) : "—"}</span>
                  <span className="px-4 py-3">{!last ? <span className="text-xs text-ink-muted">Sem extratos</span> : pending === null ? <span className="text-xs text-ink-muted">…</span> : pending > 0 ? <StatusBadge tone="warning">{pending} por conciliar</StatusBadge> : <StatusBadge tone="success">Em dia</StatusBadge>}</span>
                  <span className="px-4 py-3 text-right text-xs font-medium text-brand-600">Abrir ›</span>
                </button>
              );
            })}
          </section>
        ))
      )}

      <ImportModal open={showImport} saving={importMut.isPending} onClose={() => setShowImport(false)} onSubmit={(fd) => importMut.mutate(fd)} />
      <ToastContainer toasts={toasts} />
    </Page>
  );
}
