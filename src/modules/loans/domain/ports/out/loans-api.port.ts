import type { AccountOption, LoanDetail, LoanIdentityInput, LoanListItem, LoanPreview, LoanTermsInput } from "../../entities/loan.ts";

export interface LoansApiPort {
  list(): Promise<LoanListItem[]>;
  get(id: string): Promise<LoanDetail>;
  preview(input: { bankAccountId: string; debitDescription: string; terms: LoanTermsInput }): Promise<LoanPreview>;
  create(input: LoanIdentityInput & { terms: LoanTermsInput; adoptRecurrenceId?: string | null; adoptRuleId?: string | null }): Promise<{ id: string }>;
  /** Contas à ordem da empresa (para escolher onde a prestação é debitada). */
  listAccounts(): Promise<AccountOption[]>;
}
