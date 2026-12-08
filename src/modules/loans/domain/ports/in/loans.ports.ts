import type { AccountOption, LoanDetail, LoanIdentityInput, LoanListItem, LoanPreview, LoanTermsInput } from "../../entities/loan.ts";

export interface ListLoansPort { execute(): Promise<LoanListItem[]> }
export interface GetLoanPort { execute(id: string): Promise<LoanDetail> }
export interface PreviewLoanPort { execute(input: { bankAccountId: string; debitDescription: string; terms: LoanTermsInput }): Promise<LoanPreview> }
export interface CreateLoanPort { execute(input: LoanIdentityInput & { terms: LoanTermsInput }): Promise<{ id: string }> }
export interface ListAccountsPort { execute(): Promise<AccountOption[]> }
