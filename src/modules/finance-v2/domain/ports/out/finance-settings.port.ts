/** Ramo da empresa (ADR-0046). Só a restauração tem pacote por agora; «outro» = só o núcleo. */
export type BusinessBranch = "restauracao" | "outro";

/** Pacotes do ramo restauração (ADR-0046), ligados por empresa. */
export interface BranchPackages {
  deliveryPlatforms: boolean;
  salesReconciliation: boolean;
  stock: boolean;
}

export type VatPeriodicity = "monthly" | "quarterly";

/** Configurações do financeiro (Q25): secções Faturas, Contabilidade e Ramo e módulos. */
export interface FinanceSettings {
  /** Enviar faturas ao Stock (o interruptor da revisão só aparece com isto ligado e o Stock ativo). */
  sendInvoicesToStock: boolean;
  /** Confirmação automática com QR da AT (Q12c) — desligada por omissão. */
  autoConfirmWithQr: boolean;
  /** O pacote com Stock está ativo para a empresa (derivado de Ramo e módulos). */
  stockModuleActive: boolean;
  /** Endereço de email para receber faturas (null = ainda não criado). */
  inboundEmailAddress: string | null;
  /** Contabilidade: periodicidade do IVA. */
  vatPeriodicity: VatPeriodicity;
  branch: BusinessBranch;
  packages: BranchPackages;
}

/** O que o utilizador pode mudar (o resto é derivado ou vem de fora). */
export type FinanceSettingsPatch = Partial<Pick<FinanceSettings, "sendInvoicesToStock" | "autoConfirmWithQr" | "vatPeriodicity" | "branch" | "packages">>;

export interface FinanceSettingsPort {
  get(): Promise<FinanceSettings>;
  /** Grava as configurações já normalizadas pelo domínio. */
  save(settings: FinanceSettings): Promise<FinanceSettings>;
}
