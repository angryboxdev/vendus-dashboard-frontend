import { apiGet, apiPost } from "../../../../lib/api.ts";
import type { AccountOption, LoanDetail, LoanIdentityInput, LoanListItem, LoanPreview, LoanTermsInput } from "../../domain/entities/loan.ts";
import type { LoansApiPort } from "../../domain/ports/out/loans-api.port.ts";

interface BankWithAccounts {
  id: string;
  name: string;
  accounts: { id: string; type: "account" | "credit_card"; nickname: string | null; accountNumber: string | null; iban: string | null; isActive: boolean }[];
}

/** `/api/loans` (backend, módulo loans) e as contas de `/api/bank-accounts`. */
export class HttpLoansApiAdapter implements LoansApiPort {
  list(): Promise<LoanListItem[]> {
    return apiGet("/api/loans");
  }

  get(id: string): Promise<LoanDetail> {
    return apiGet(`/api/loans/${encodeURIComponent(id)}`);
  }

  preview(input: { bankAccountId: string; debitDescription: string; terms: LoanTermsInput }): Promise<LoanPreview> {
    return apiPost("/api/loans/preview", input);
  }

  create(input: LoanIdentityInput & { terms: LoanTermsInput; adoptRecurrenceId?: string | null; adoptRuleId?: string | null }): Promise<{ id: string }> {
    return apiPost("/api/loans", input);
  }

  async listAccounts(): Promise<AccountOption[]> {
    const banks = await apiGet<{ id: string }[]>("/api/bank-accounts/banks");
    const details = await Promise.all(banks.map((b) => apiGet<BankWithAccounts>(`/api/bank-accounts/banks/${encodeURIComponent(b.id)}`)));
    return details.flatMap((b) =>
      b.accounts.filter((a) => a.isActive && a.type === "account").map((a) => ({ id: a.id, label: `${b.name} · ${a.nickname ?? a.accountNumber ?? a.iban ?? "Conta"}` })),
    );
  }
}
