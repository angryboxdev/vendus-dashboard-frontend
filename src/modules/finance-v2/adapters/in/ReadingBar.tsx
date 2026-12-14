import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppIcon, IconCheck, IconChevronDown, IconClose } from "../../../../components/ui/index.ts";
import {
  RECEIVED_STATUS_LABEL,
  isSlowReading,
  canReadWithAi,
  completionMessage,
  isInProgress,
  needsAttention,
  summarizeIntake,
  type ReceivedDocument,
} from "../../domain/entities/received-document.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";

/**
 * Barra de leitura (Q11): acompanha, em qualquer página, os documentos que estão a ser lidos no
 * servidor. No fim do lote vira notificação («3 faturas prontas a rever»). Fechar só esconde — a
 * leitura nunca dependeu desta barra.
 */
export function ReadingBar({ documents }: { documents: ReceivedDocument[] }) {
  const mod = useFinanceV2Module();
  const navigate = useNavigate();
  const [batch, setBatch] = useState<ReadonlySet<string>>(new Set());
  // Detalhe aberto à partida: cada documento tem «Cancelar» (ex.: uma fotografia enviada sem querer).
  const [expanded, setExpanded] = useState(true);
  const [cancelling, setCancelling] = useState<ReadonlySet<string>>(new Set());
  const [cancelError, setCancelError] = useState<string | null>(null);

  // Entra no lote tudo o que esteja (ou volte a estar) na fila — ajuste de estado durante o render.
  const active = documents.filter(isInProgress).map((d) => d.id);
  if (active.some((id) => !batch.has(id))) setBatch(new Set([...batch, ...active]));

  const tracked = useMemo(() => documents.filter((d) => batch.has(d.id)), [documents, batch]);
  const progress = summarizeIntake(tracked);
  if (tracked.length === 0) return null;

  const finished = progress.inProgress === 0;
  const firstReady = tracked.find((d) => d.status === "ready" && !d.autoConfirmed && d.invoiceId);
  const close = () => {
    setBatch(new Set());
    setExpanded(false);
  };
  const openReview = (invoiceId: string) => navigate(mod.paths.review(invoiceId));
  const manual = async (docId: string) => openReview(await mod.startManualEntry.execute(docId));
  const cancel = async (docId: string) => {
    setCancelError(null);
    setCancelling((c) => new Set([...c, docId]));
    try {
      await mod.cancelReading.execute(docId);
    } catch (e) {
      // A mensagem exata do servidor (ex.: já foi lido e está em «Por rever»).
      setCancelError(e instanceof Error ? e.message : String(e));
    } finally {
      setCancelling((c) => new Set([...c].filter((id) => id !== docId)));
    }
  };

  return (
    <section
      aria-label="Leitura de faturas"
      className="fixed inset-x-4 bottom-4 z-40 rounded-2xl border border-line bg-surface-card shadow-pop motion-safe:animate-motion-fade sm:left-auto sm:right-6 sm:w-[380px]"
    >
      <div className="flex items-start gap-3 p-4">
        <span className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${finished ? (progress.failed > 0 ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700") : "bg-brand-50 text-brand-600"}`}>
          {finished ? <IconCheck size={16} /> : <AppIcon name="scan" size={16} />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-navy-900" aria-live="polite">
            {finished ? completionMessage(progress) : `A ler ${progress.done + 1 > progress.total ? progress.total : progress.done + 1} de ${progress.total} ${progress.total === 1 ? "documento" : "documentos"}…`}
          </p>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {finished
              ? tracked.some((d) => d.status === "ready" && d.linesPending)
                ? "Já pode rever. As linhas ainda se estão a ler e aparecem sozinhas."
                : "Pode continuar a trabalhar — fica tudo em «Por rever»."
              : "Pode sair desta página: a leitura continua no servidor."}
          </p>
          {!finished && (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-soft" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}>
              <div className="h-full rounded-full bg-brand-500 transition-[width] duration-500 ease-out" style={{ width: `${Math.max(progress.percent, 6)}%` }} />
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-3">
            {finished && firstReady?.invoiceId && (
              <button type="button" onClick={() => openReview(firstReady.invoiceId!)} className="text-sm font-semibold text-brand-600 hover:underline">
                Rever agora
              </button>
            )}
            <button type="button" onClick={() => setExpanded((e) => !e)} aria-expanded={expanded} className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-navy-900">
              {expanded ? "Esconder detalhe" : "Ver detalhe"}
              <IconChevronDown size={14} className={`transition-transform ${expanded ? "rotate-180" : ""}`} />
            </button>
          </div>
        </div>
        {finished && (
          <button type="button" onClick={close} aria-label="Fechar" className="rounded-lg p-1 text-ink-muted hover:bg-surface-soft hover:text-navy-900">
            <IconClose size={16} />
          </button>
        )}
      </div>

      {expanded && (
        <ul className="max-h-64 overflow-y-auto border-t border-line-subtle px-2 py-2">
          {tracked.map((d) => (
            <li key={d.id} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-surface-soft/60">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-ink" title={d.fileName}>{d.fileName}</p>
                <p className={`text-xs ${needsAttention(d) ? "text-amber-700" : "text-ink-muted"}`}>
                  {d.autoConfirmed ? "Confirmada automaticamente" : RECEIVED_STATUS_LABEL[d.status]}
                  {d.status === "reading" && d.attempts > 1 ? ` (tentativa ${d.attempts})` : ""}
                  {isSlowReading(d, new Date()) ? " · a demorar mais do que o habitual" : ""}
                  {d.status === "ready" && d.linesPending ? " · a ler as linhas…" : ""}
                  {d.channel === "email" ? " · por email" : ""}
                </p>
                {/* A mensagem exata do servidor (aviso da leitura, ou porque falhou e vai tentar de novo). */}
                {d.errorMessage && (
                  <p className="text-xs text-amber-700">
                    {d.errorMessage}
                    {d.status === "reading" ? (d.nextAttemptAt ? ` Vai tentar de novo sozinho às ${new Date(d.nextAttemptAt).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })}.` : " Vai tentar de novo sozinho.") : ""}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                {d.status === "ready" && !d.autoConfirmed && d.invoiceId && (
                  <button type="button" className="text-xs font-semibold text-brand-600 hover:underline" onClick={() => openReview(d.invoiceId!)}>Rever</button>
                )}
                {canCancel(d) && (
                  <button type="button" disabled={cancelling.has(d.id)} aria-label={`Cancelar a leitura de ${d.fileName}`} className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-red-700 hover:underline disabled:opacity-50" onClick={() => void cancel(d.id)}>
                    <IconClose size={13} /> {cancelling.has(d.id) ? "A cancelar…" : "Cancelar"}
                  </button>
                )}
                {d.status === "reading" && d.nextAttemptAt && (
                  <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline" onClick={() => void mod.retryReading.execute(d.id)}>
                    <AppIcon name="retry" size={13} /> Tentar agora
                  </button>
                )}
                {d.status === "read_error" && (
                  <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-brand-600 hover:underline" onClick={() => void mod.retryReading.execute(d.id)}>
                    <AppIcon name="retry" size={13} /> Tentar de novo
                  </button>
                )}
                {canReadWithAi(d) && (
                  <button type="button" className="text-xs font-semibold text-brand-600 hover:underline" onClick={() => void mod.readWithAi.execute(d.id)}>É fatura — ler com IA</button>
                )}
                {needsAttention(d) && !canReadWithAi(d) && (
                  <button type="button" className="text-xs font-medium text-ink-secondary hover:text-navy-900 hover:underline" onClick={() => void manual(d.id)}>Lançar à mão</button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {expanded && cancelError && (
        <p role="alert" className="border-t border-line-subtle px-4 py-2 text-xs text-red-700">{cancelError}</p>
      )}
    </section>
  );
}

/** «Cancelar» (2026-12-14): o que ainda não deu fatura — o que já está nas faturas apaga-se em «Por rever». */
function canCancel(d: ReceivedDocument): boolean {
  return !d.autoConfirmed && (d.status === "received" || d.status === "reading" || d.status === "read_error" || d.status === "not_invoice");
}
