export class InvoiceNotConfirmableError extends Error {
  readonly reasons: string[];
  constructor(reasons: string[]) {
    super(`A fatura não pode ser confirmada: ${reasons.join("; ")}`);
    this.name = "InvoiceNotConfirmableError";
    this.reasons = reasons;
  }
}
