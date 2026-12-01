/** Configurações › Faturas (Q25) e o que delas a página Faturas precisa. */
export interface FinanceSettings {
  /** Enviar faturas ao Stock (o interruptor da revisão só aparece com isto ligado e o Stock ativo). */
  sendInvoicesToStock: boolean;
  /** Confirmação automática com QR da AT (Q12c) — desligada por omissão. */
  autoConfirmWithQr: boolean;
  /** O pacote com Stock está ativo para a empresa (Ramo e módulos). */
  stockModuleActive: boolean;
  /** Endereço de email para receber faturas (null = ainda não criado). */
  inboundEmailAddress: string | null;
}

export interface FinanceSettingsPort {
  get(): Promise<FinanceSettings>;
  update(patch: Partial<Pick<FinanceSettings, "sendInvoicesToStock" | "autoConfirmWithQr">>): Promise<FinanceSettings>;
}
