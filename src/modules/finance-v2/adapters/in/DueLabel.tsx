import { dueLabel, dueUrgency } from "../../domain/entities/due-date.ts";
import { dmy } from "./format.ts";

/**
 * Vencimento numa lista: «venceu há 2 dias» a vermelho, «vence em 3 dias» a âmbar, senão a data a
 * cinzento. `stillOpen = false` (paga) mostra só a data.
 */
export function DueLabel({ dueDate, today, stillOpen = true, withDate = false }: { dueDate: string | null; today: string; stillOpen?: boolean; withDate?: boolean }) {
  if (!dueDate) return <span className="text-ink-muted">sem vencimento</span>;
  const u = dueUrgency(dueDate, today, stillOpen);
  const label = dueLabel(u);
  if (!label) return <span className="text-ink-muted">vence {dmy(dueDate)}</span>;
  return (
    <span className={u.kind === "overdue" ? "font-medium text-red-700" : "font-medium text-amber-700"} title={`Vencimento ${dmy(dueDate)}`}>
      {label}
      {withDate && <span className="font-normal text-ink-muted"> · {dmy(dueDate)}</span>}
    </span>
  );
}
