import { BankSuggestionNotAllowedError, showsBankSuggestions } from "../../domain/services/bank-suggestions.ts";
import type { BankPaymentSuggestion, BankSuggestionsPort, PendingBankConfirmation } from "../../domain/ports/out/bank-suggestions.port.ts";
import type { InvoiceApiPort } from "../../domain/ports/out/invoice-api.port.ts";
import type { ConfirmBankSuggestionPort, GetBankSuggestionsPort, GetPendingBankConfirmationsPort } from "../../domain/ports/in/finance.ports.ts";

/** Sugestões do banco só para as faturas elegíveis (mais de 30 dias de atraso ou a confirmar no banco). */
export class GetBankSuggestionsUseCase implements GetBankSuggestionsPort {
  private readonly api: InvoiceApiPort;
  private readonly bank: BankSuggestionsPort;
  private readonly today: () => string;
  constructor(api: InvoiceApiPort, bank: BankSuggestionsPort, today: () => string) {
    this.api = api;
    this.bank = bank;
    this.today = today;
  }
  async execute(invoiceIds: string[]): Promise<Record<string, BankPaymentSuggestion[]>> {
    const today = this.today();
    const wanted = new Set(invoiceIds);
    const eligible = (await this.api.list()).filter((i) => wanted.has(i.id) && showsBankSuggestions(i, today)).map((i) => i.id);
    return eligible.length === 0 ? {} : this.bank.suggest(eligible);
  }
}

/** F4: o que espera pelo extrato (o servidor decide o estado de cada fatura). */
export class GetPendingBankConfirmationsUseCase implements GetPendingBankConfirmationsPort {
  private readonly bank: BankSuggestionsPort;
  constructor(bank: BankSuggestionsPort) {
    this.bank = bank;
  }
  execute(): Promise<PendingBankConfirmation[]> {
    return this.bank.pendingConfirmations();
  }
}

/** Confirmar uma sugestão = conciliar (a fatura fica paga, ou o pagamento à mão fica confirmado). */
export class ConfirmBankSuggestionUseCase implements ConfirmBankSuggestionPort {
  private readonly api: InvoiceApiPort;
  private readonly bank: BankSuggestionsPort;
  private readonly today: () => string;
  constructor(api: InvoiceApiPort, bank: BankSuggestionsPort, today: () => string) {
    this.api = api;
    this.bank = bank;
    this.today = today;
  }
  async execute(invoiceId: string, suggestion: BankPaymentSuggestion): Promise<void> {
    const invoice = await this.api.get(invoiceId);
    if (!invoice || !showsBankSuggestions(invoice, this.today())) throw new BankSuggestionNotAllowedError();
    await this.bank.confirm(invoiceId, suggestion);
  }
}
