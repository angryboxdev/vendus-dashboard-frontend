export class InvoiceNotConfirmableError extends Error {
  readonly reasons: string[];
  constructor(reasons: string[]) {
    super(`A fatura não pode ser confirmada: ${reasons.join("; ")}`);
    this.name = "InvoiceNotConfirmableError";
    this.reasons = reasons;
  }
}

/** Apagar a fatura também apaga a compra por rever que já está no Stock: o servidor pede confirmação. */
export class StockReviewRemovalRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StockReviewRemovalRequiredError";
  }
}
