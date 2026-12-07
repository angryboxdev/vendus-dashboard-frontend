export type BankLogoKey =
  | "millennium_bcp"
  | "cgd"
  | "santander"
  | "bpi"
  | "novo_banco"
  | "banco_ctt"
  | "activobank"
  | "montepio"
  | "bankinter"
  | "eurobic"
  | "abanca"
  | "credito_agricola"
  | "bbva"
  | "ing"
  | "revolut"
  | "wise"
  | "other";

export const BANK_LOGO_KEYS: BankLogoKey[] = [
  "millennium_bcp",
  "cgd",
  "santander",
  "bpi",
  "novo_banco",
  "banco_ctt",
  "activobank",
  "montepio",
  "bankinter",
  "eurobic",
  "abanca",
  "credito_agricola",
  "bbva",
  "ing",
  "revolut",
  "wise",
  "other",
];

export const BANK_LOGO_LABELS: Record<BankLogoKey, string> = {
  millennium_bcp: "Millennium BCP",
  cgd: "Caixa Geral de Depósitos",
  santander: "Santander",
  bpi: "BPI",
  novo_banco: "Novo Banco",
  banco_ctt: "Banco CTT",
  activobank: "ActivoBank",
  montepio: "Montepio",
  bankinter: "Bankinter",
  eurobic: "EuroBic",
  abanca: "Abanca",
  credito_agricola: "Crédito Agrícola",
  bbva: "BBVA",
  ing: "ING",
  revolut: "Revolut",
  wise: "Wise",
  other: "Outro",
};

/**
 * Marca oficial do banco (branca, para o quadrado com a cor do banco) — ficheiros em `public/banks/`,
 * do Wikimedia Commons (domínio público). Bancos sem marca mostram as iniciais (`BANK_LOGO_ABBREVS`).
 */
export const BANK_LOGO_MARKS: Partial<Record<BankLogoKey, string>> = {
  millennium_bcp: "/banks/millennium-bcp-mark.svg",
  cgd: "/banks/cgd-mark.svg",
};

/** Cor oficial de fundo da marca (sobrepõe-se à cor escolhida no banco, para o logótipo ficar fiel). */
export const BANK_BRAND_COLORS: Partial<Record<BankLogoKey, string>> = {
  millennium_bcp: "#D1005D",
  cgd: "#0057A8",
};

export const BANK_LOGO_ABBREVS: Record<BankLogoKey, string> = {
  millennium_bcp: "BCP",
  cgd: "CGD",
  santander: "SAN",
  bpi: "BPI",
  novo_banco: "NB",
  banco_ctt: "CTT",
  activobank: "ACT",
  montepio: "MPO",
  bankinter: "BKI",
  eurobic: "EUR",
  abanca: "ABA",
  credito_agricola: "CA",
  bbva: "BBV",
  ing: "ING",
  revolut: "REV",
  wise: "WSE",
  other: "?",
};

export type StatementFormat =
  | "millennium_bcp_csv"
  | "millennium_bcp_pdf"
  | "generic_xlsx"
  | "generic_csv"
  | "cgd_csv"
  | "cgd_pdf"
  | "bpi_csv"
  | "santander_csv";

export const STATEMENT_FORMAT_LABELS: Record<StatementFormat, string> = {
  millennium_bcp_csv: "Millennium BCP (CSV)",
  millennium_bcp_pdf: "Millennium BCP (PDF)",
  generic_xlsx: "Genérico (XLSX)",
  generic_csv: "Genérico (CSV)",
  cgd_csv: "CGD (CSV)",
  cgd_pdf: "CGD (PDF)",
  bpi_csv: "BPI (CSV)",
  santander_csv: "Santander (CSV)",
};

export type BankAccountType = "account" | "credit_card";
export type CheckingAccountType = "corrente" | "poupança" | "ordenado";

export interface AccountPreviewDTO {
  id: string;
  type: BankAccountType;
  label: string;
  isActive: boolean;
  nickname: string | null;
  accountNumber: string | null;
  iban: string | null;
  lastFourDigits: string | null;
  creditLimitCents: number | null;
  accountType: CheckingAccountType | null;
}

export interface BankDTO {
  id: string;
  name: string;
  logoKey: BankLogoKey;
  color: string;
  country: string;
  bic: string | null;
  statementFormat: StatementFormat;
  accountPreviews: AccountPreviewDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface BankAccountDTO {
  id: string;
  bankId: string;
  type: BankAccountType;
  nickname: string | null;
  iban: string | null;
  accountNumber: string | null;
  accountType: CheckingAccountType | null;
  lastFourDigits: string | null;
  cardName: string | null;
  creditLimitCents: number | null;
  billingCycleDay: number | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BankDetailDTO {
  id: string;
  name: string;
  logoKey: BankLogoKey;
  color: string;
  country: string;
  bic: string | null;
  statementFormat: StatementFormat;
  accounts: BankAccountDTO[];
  createdAt: string;
  updatedAt: string;
}
