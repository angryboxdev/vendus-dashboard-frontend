import { PAYMENT_STATE_LABEL } from "../../domain/entities/payment-state.ts";
import { URGENCY_GROUPS, urgencyGroup, type PayableItem } from "../../domain/services/payables.ts";
import { dmy } from "./format.ts";

const KIND_LABEL: Record<PayableItem["kind"], string> = { invoice: "Fatura", occurrence: "Recorrência", commitment: "Compromisso", credit_note: "Nota de crédito" };

/**
 * «Exportar» (Q20): CSV que o Excel abre diretamente (UTF-8 com BOM, «;» e vírgula decimal, como o
 * Excel em português espera). Mesmas colunas da lista, tal como está filtrada.
 */
export function payablesCsv(items: readonly PayableItem[], today: string): string {
  const groupLabel = new Map(URGENCY_GROUPS.map((g) => [g.key, g.label]));
  const money = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  const cell = (v: string) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const header = ["Grupo", "A quem", "Documento", "Tipo", "Vencimento", "Estado", "Valor (€)", "Previsto"];
  const rows = items.map((i) => [
    i.kind === "credit_note" ? "Notas de crédito por aplicar" : (groupLabel.get(urgencyGroup(i.dueDate, today)) ?? ""),
    i.payeeName,
    i.reference,
    KIND_LABEL[i.kind],
    i.dueDate ? dmy(i.dueDate) : "",
    i.kind === "credit_note" ? "Por aplicar" : PAYMENT_STATE_LABEL[i.state.kind],
    money(i.kind === "credit_note" ? -i.openCents : i.openCents),
    i.estimated ? "Sim" : "Não",
  ]);
  return "﻿" + [header, ...rows].map((r) => r.map(cell).join(";")).join("\r\n");
}

export function downloadText(fileName: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
