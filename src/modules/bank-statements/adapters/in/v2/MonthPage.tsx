import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { AlertBanner, Button, Dialog, EmptyState, IconCheck, IconRepeat, SearchInput, Skeleton, StatusBadge } from "../../../../../components/ui/index.ts";
import { ToastContainer, useToast } from "../../../../../components/Toast.tsx";
import { JUSTIFICATION_TYPE_LABELS, RECONCILIATION_STATUS_LABELS, type BankMovementDTO } from "../../../domain/entities/bank-statement.ts";
import { MONTH_NAMES_PT } from "../../../domain/services/account-year.ts";
import { matchesMovementFilter, type MovementFilter } from "../../../domain/services/movement-kind.ts";
import { visibleMonthDays } from "../../../domain/services/month-movements.ts";
import { bulkReconcileItems, safeSuggestions, suggestionFor, type MonthSuggestion } from "../../../domain/services/suggestions.ts";
import { ClassifyDrawer } from "../ClassifyDrawer.tsx";
import { useMonthReconciliation } from "../use-month-reconciliation.ts";
import { Confidence, DayCell, Page, ReconBar } from "./parts.tsx";
import { BANKS_PATH, accountPath, eurC, legacy, monthPath } from "./paths.ts";

type Tab = "pending" | "suggested" | "done";
const ROW = { gridTemplateColumns: "56px minmax(0,1.3fr) 120px minmax(0,1.5fr) 140px" };
const FILTERS: Array<{ key: MovementFilter; label: string }> = [{ key: "all", label: "Todos" }, { key: "outflows", label: "Saídas" }, { key: "inflows", label: "Entradas" }, { key: "transfers", label: "Transferências" }];
const justLabel = (t: string) => (JUSTIFICATION_TYPE_LABELS as Record<string, string>)[t] ?? t;

/**
 * O mês no novo desenho (Conciliação V4, 2026-12-06): separadores Por conciliar / Com sugestão /
 * Conciliados (sem contadores — decisão 2026-11-03; o total vai numa nota), cada linha com a sugestão e
 * a confiança. «Confirmar» aplica com um clique SÓ as seguras (≥90 %, decisão do utilizador 2026-12-06) —
 * pelas mesmas gravações de «Conciliar todas»; as outras abrem o painel preenchido. O painel é o de
 * sempre (fase 2 redesenha-o); as gravações vêm de `useMonthReconciliation`, partilhado com a página anterior.
 */
export function MonthPage() {
  const params = useParams();
  const bankId = params.bankId ?? "";
  const accountId = params.accountId ?? "";
  const year = Number(params.year);
  const month = Number(params.month);
  const { toasts, show: showToast } = useToast();
  const r = useMonthReconciliation({ accountId, bankId, year, month, showToast });
  const [tab, setTab] = useState<Tab>("pending");
  const [filter, setFilter] = useState<MovementFilter>("all");
  const [search, setSearch] = useState("");
  // Painel ao lado: se a linha aberta sai do ecrã, fecha sozinho — exceto com alterações por gravar, em que
  // fica e mostra «↑ ir para a linha» (2026-12-07). Estado por movimento: muda de linha → recomeça.
  const openId = r.classifying?.id ?? null;
  const dirtyRef = useRef<{ id: string | null; dirty: boolean }>({ id: null, dirty: false });
  const [offscreen, setOffscreen] = useState<string | null>(null);
  const goToRow = (id: string) => document.querySelector(`[data-movement-row="${id}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  const [confirmAll, setConfirmAll] = useState(false);
  // Painel ao lado em ecrãs largos (≥1280 px); senão em gaveta. Sem `matchMedia` (testes) → gaveta.
  const [wide, setWide] = useState(() => typeof window.matchMedia === "function" && window.matchMedia("(min-width: 1280px)").matches);
  // Depois do 1.º painel aberto, a coluna da direita fica reservada (vazia quando o painel fecha): a lista
  // não alarga nem encolhe a cada abrir/fechar (2026-12-07).
  const [panelSlot, setPanelSlot] = useState(false);
  if (openId && wide && !panelSlot) setPanelSlot(true);
  useEffect(() => {
    if (!openId || !wide || typeof IntersectionObserver === "undefined") return;
    const row = document.querySelector(`[data-movement-row="${openId}"]`);
    if (!row) return;
    const obs = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) return setOffscreen((cur) => (cur === openId ? null : cur));
      const dirty = dirtyRef.current.id === openId && dirtyRef.current.dirty;
      if (dirty) setOffscreen(openId);
      else r.drawerProps?.onClose();
    });
    obs.observe(row);
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, wide]);
  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(min-width: 1280px)");
    const on = (e: MediaQueryListEvent) => setWide(e.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  const days = r.days ?? [];
  const all = days.flatMap((d) => d.movements);
  const pendingIds = new Set(all.filter((m) => !m.isResolved).map((m) => m.id));
  const amounts = new Map(all.map((m) => [m.id, m.amount]));
  const safe = safeSuggestions(r.suggestions, pendingIds);
  const safeCount = safe.entities.length + safe.occurrences.length;
  const visible = visibleMonthDays(days, { tab: tab === "done" ? "reconciled" : "movements", chip: tab === "pending" ? "pending" : tab === "suggested" ? "with_suggestion" : "all", search, sort: "priority", suggestedIds: r.suggestedIds })
    .map((d) => ({ ...d, movements: d.movements.filter((m) => matchesMovementFilter(m, filter)) }))
    .filter((d) => d.movements.length > 0);
  const rows = visible.flatMap((d) => d.movements);
  const total = all.length;
  const resolved = all.filter((m) => m.isResolved).length;
  const pct = total ? Math.round((resolved / total) * 100) : null;
  const inflow = all.filter((m) => m.movementType === "credit").reduce((s, m) => s + m.amount, 0);
  const outflow = all.filter((m) => m.movementType === "debit").reduce((s, m) => s + m.amount, 0);
  const name = r.accountDetail?.nickname ?? r.accountDetail?.iban ?? r.accountDetail?.accountNumber ?? "Conta";
  const busy = r.bulkMut.isPending || r.occBulkMut.isPending;

  const confirm = (m: BankMovementDTO, sug: MonthSuggestion) => {
    if (sug.safe && sug.kind === "entity") r.bulkMut.mutate(bulkReconcileItems([sug.s], amounts));
    else if (sug.safe && sug.kind === "occurrence") r.occBulkMut.mutate([sug.s]);
    else if (sug.kind === "entity") r.openEntityMatchSuggestion(sug.s);
    else if (sug.kind === "occurrence") r.openOccurrenceSuggestion(sug.s);
    else r.openRepeatJustificationSuggestion(sug.s);
    void m;
  };
  const confirmSafe = async () => {
    setConfirmAll(false);
    if (safe.entities.length) await r.bulkMut.mutateAsync(bulkReconcileItems(safe.entities, amounts)).catch(() => undefined);
    if (safe.occurrences.length) await r.occBulkMut.mutateAsync(safe.occurrences).catch(() => undefined);
  };

  const list = (
    <section className="fv2-card overflow-hidden" aria-label="Movimentos do mês">
      <div className="grid border-b border-line-subtle text-xs font-medium text-ink-secondary" style={ROW}>
        {["Dia", "Movimento", "Valor", tab === "done" ? "Estado" : "Sugestão", ""].map((h, i) => <span key={i} className={`px-3 py-2 ${i === 0 ? "text-center" : i === 2 ? "text-right" : ""}`}>{h}</span>)}
      </div>
      {r.isLoading ? (
        <div className="space-y-2 p-3">{[0, 1, 2].map((k) => <Skeleton key={k} className="h-10 w-full" />)}</div>
      ) : rows.length === 0 ? (
        <EmptyState title={tab === "pending" ? "Nada por conciliar" : tab === "suggested" ? "Sem sugestões" : "Nada conciliado ainda"} description={tab === "pending" ? "Este mês está em dia." : "Mude o filtro ou a pesquisa."} />
      ) : (
        // Blocos por dia (2026-12-06): os movimentos do mesmo dia juntos; um pequeno espaço entre dias.
        visible.map((d, di) => (
          <div key={d.date} role="group" aria-label={`Dia ${+d.date.slice(8, 10)}`}>
            {di > 0 && <div aria-hidden className="h-2 border-y border-line-subtle bg-surface-soft/60" />}
            {d.movements.map((m) => {
          const sug = m.isResolved ? null : suggestionFor(m.id, r.suggestions, justLabel);
          const active = r.classifying?.id === m.id;
          const debit = m.movementType === "debit";
          return (
            <div key={m.id} data-movement-row={m.id} aria-current={active || undefined} onClick={() => r.setClassifying(m)} className={`grid cursor-pointer items-center divide-x divide-line-subtle/70 border-b border-line-subtle text-sm last:border-0 ${active ? "bg-brand-50 shadow-[inset_3px_0_0_rgb(var(--brand-500))]" : "hover:bg-surface-soft/50"}`} style={ROW}>
              <DayCell date={m.bookingDate} />
              <span className="min-w-0 px-3 py-2"><span className="block truncate font-medium text-navy-900">{m.normalizedDescription || m.description}</span>{m.normalizedDescription && m.normalizedDescription !== m.description && <span className="block truncate text-xs text-ink-muted">{m.description}</span>}</span>
              <span className={`whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums ${debit ? "text-navy-900" : "text-emerald-700"}`}>{eurC(debit ? -m.amount : m.amount)}</span>
              <span className="min-w-0 px-3 py-2">
                {m.isResolved ? (
                  <StatusBadge tone="success">{RECONCILIATION_STATUS_LABELS[m.reconciliationStatus] ?? "Conciliado"}</StatusBadge>
                ) : sug ? (
                  <><span className="flex items-center gap-1.5 truncate text-navy-900">{sug.kind === "occurrence" && <IconRepeat size={12} aria-hidden />}<span className="truncate">{sug.title}</span></span><Confidence value={sug.confidence} /></>
                ) : (
                  <span className="text-xs text-ink-muted">{m.reconciliationStatus === "pendente_de_documento" ? "Classificado · aguarda fatura" : m.reconciliationStatus === "devolucao_por_classificar" ? "Devolução por classificar" : "Sem sugestão"}</span>
                )}
              </span>
              <span className="px-3 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                {m.isResolved ? null : sug ? (
                  <Button size="sm" variant={sug.safe ? "primary" : "secondary"} disabled={busy} title={sug.safe ? "Aplica já (sugestão segura)" : "Abre o painel preenchido para rever"} onClick={() => confirm(m, sug)}>{sug.safe ? "Confirmar" : "Rever…"}</Button>
                ) : (
                  <Button size="sm" variant="secondary" onClick={() => r.setClassifying(m)}>Resolver…</Button>
                )}
              </span>
            </div>
          );
            })}
          </div>
        ))
      )}
    </section>
  );

  return (
    <Page
      title={`${MONTH_NAMES_PT[month - 1] ?? ""} ${year}`}
      subtitle={`${name}${r.bankDetail ? ` · ${r.bankDetail.name}` : ""}`}
      crumbs={[{ label: "Bancos", to: BANKS_PATH }, { label: r.bankDetail?.name ?? "Banco" }, { label: name, to: accountPath(bankId, accountId) }, { label: `${MONTH_NAMES_PT[month - 1] ?? ""} ${year}` }]}
      actions={<a href={legacy(monthPath(bankId, accountId, year, month))} className="text-xs font-medium text-ink-secondary hover:text-navy-900 hover:underline">Página anterior</a>}
    >
      <section className="fv2-card flex flex-wrap items-center gap-6 p-4 text-sm" aria-label="Resumo do mês">
        <span>{total} movimentos</span>
        <span className="tabular-nums text-emerald-700">+{eurC(inflow)}</span>
        <span className="tabular-nums text-red-700">−{eurC(outflow)}</span>
        <span className="flex items-center gap-2">Conciliado <ReconBar pct={pct} /></span>
        <Button className="ml-auto" variant="primary" icon={<IconCheck size={16} />} disabled={!safeCount || busy} loading={busy} onClick={() => setConfirmAll(true)}>Confirmar as seguras ({safeCount})</Button>
      </section>

      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Movimentos" className="flex gap-1">
          {([["pending", "Por conciliar"], ["suggested", "Com sugestão"], ["done", "Conciliados"]] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`rounded-lg px-3 py-1.5 text-sm ${tab === k ? "bg-navy-900/5 font-semibold text-navy-900" : "text-ink-secondary hover:text-navy-900"}`}>{l}</button>
          ))}
        </div>
        <select aria-label="Filtrar" value={filter} onChange={(e) => setFilter(e.target.value as MovementFilter)} className="ml-auto rounded-lg border border-line bg-white px-2 py-1.5 text-sm">
          {FILTERS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
        </select>
        <SearchInput label="Pesquisar descrição ou valor" className="w-56" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <p className="text-xs text-ink-secondary" aria-live="polite">{rows.length} {rows.length === 1 ? "movimento" : "movimentos"}{tab === "pending" && safeCount ? ` · ${safeCount} com sugestão segura` : ""}</p>

      {wide && panelSlot ? (
        <div className="grid items-start gap-4" style={{ gridTemplateColumns: "minmax(0,1fr) 500px" }}>
          {list}
          {/* Fixo ao rolar: com a lista longa, o painel do movimento aberto fica sempre à vista ao lado (scroll próprio). */}
          {!r.drawerProps ? <div aria-hidden /> : (
          <aside className="fv2-card sticky top-4 flex h-[calc(100vh-2rem)] flex-col overflow-hidden">
            {offscreen === r.drawerProps.movement.id && (
              <button type="button" onClick={() => goToRow(r.drawerProps!.movement.id)} className="flex w-full shrink-0 items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-left text-xs text-amber-900 hover:bg-amber-100">
                <span className="font-semibold">↑ Ir para a linha</span>
                <span className="truncate">{r.drawerProps.movement.bookingDate.split("-").reverse().join("/")} · {eurC(r.drawerProps.movement.amount)} · {r.drawerProps.movement.description}</span>
                <span className="ml-auto shrink-0 text-amber-700">alterações por gravar</span>
              </button>
            )}
            <div className="min-h-0 flex-1">
              <ClassifyDrawer
                key={r.drawerProps.movement.id}
                inline
                {...r.drawerProps}
                onDirtyChange={(dirty) => {
                  dirtyRef.current = { id: r.drawerProps!.movement.id, dirty };
                }}
              />
            </div>
          </aside>
          )}
        </div>
      ) : list}
      {!wide && r.drawerProps && <ClassifyDrawer key={r.drawerProps.movement.id} {...r.drawerProps} />}

      <Dialog
        open={confirmAll}
        title={`Confirmar ${safeCount} ${safeCount === 1 ? "sugestão segura" : "sugestões seguras"}?`}
        description="Só as de confiança ≥ 90 % (mesmo valor e fornecedor). Cada uma fica conciliada como se a confirmasse no painel; pode anular depois."
        onClose={() => setConfirmAll(false)}
        actions={<><Button variant="secondary" onClick={() => setConfirmAll(false)}>Cancelar</Button><Button variant="primary" onClick={() => void confirmSafe()}>Confirmar</Button></>}
      >
        <ul className="max-h-60 space-y-1 overflow-y-auto text-sm">
          {safe.entities.map((s) => <li key={s.movementId} className="flex justify-between gap-2"><span className="truncate">{s.entityLabel}</span><span className="tabular-nums">{eurC(s.amountCents)}</span></li>)}
          {safe.occurrences.map((s) => <li key={s.movementId} className="flex justify-between gap-2"><span className="truncate">↻ {s.recurrenceName} · {s.period}</span><span className="tabular-nums">{eurC(s.amountCents)}</span></li>)}
        </ul>
      </Dialog>
      {(r.bulkMut.isError || r.occBulkMut.isError) && <AlertBanner tone="danger" title="Algumas não foram conciliadas">Veja a mensagem acima e tente pelo painel.</AlertBanner>}
      <ToastContainer toasts={toasts} />
    </Page>
  );
}
