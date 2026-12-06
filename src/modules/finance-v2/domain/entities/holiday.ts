/** Feriado no calendário de pagamentos (2026-12-06): vem do calendário da empresa (o mesmo do RH). */
export interface Holiday {
  /** AAAA-MM-DD. */
  date: string;
  name: string;
  type: "national" | "municipal" | "custom";
}
