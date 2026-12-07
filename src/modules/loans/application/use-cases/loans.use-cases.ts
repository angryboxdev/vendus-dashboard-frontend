import type { AccountOption, LoanDetail, LoanIdentityInput, LoanListItem, LoanPreview, LoanTermsInput } from "../../domain/entities/loan.ts";
import type { CreateLoanPort, GetLoanPort, ListAccountsPort, ListLoansPort, PreviewLoanPort } from "../../domain/ports/in/loans.ports.ts";
import type { LoansApiPort } from "../../domain/ports/out/loans-api.port.ts";

export class ListLoansUseCase implements ListLoansPort {
  private readonly api: LoansApiPort;
  constructor(api: LoansApiPort) {
    this.api = api;
  }
  execute(): Promise<LoanListItem[]> { return this.api.list(); }
}

export class GetLoanUseCase implements GetLoanPort {
  private readonly api: LoansApiPort;
  constructor(api: LoansApiPort) {
    this.api = api;
  }
  execute(id: string): Promise<LoanDetail> { return this.api.get(id); }
}

export class PreviewLoanUseCase implements PreviewLoanPort {
  private readonly api: LoansApiPort;
  constructor(api: LoansApiPort) {
    this.api = api;
  }
  execute(input: { bankAccountId: string; debitDescription: string; terms: LoanTermsInput }): Promise<LoanPreview> { return this.api.preview(input); }
}

export class CreateLoanUseCase implements CreateLoanPort {
  private readonly api: LoansApiPort;
  constructor(api: LoansApiPort) {
    this.api = api;
  }
  execute(input: LoanIdentityInput & { terms: LoanTermsInput }): Promise<{ id: string }> { return this.api.create(input); }
}

export class ListAccountsUseCase implements ListAccountsPort {
  private readonly api: LoansApiPort;
  constructor(api: LoansApiPort) {
    this.api = api;
  }
  execute(): Promise<AccountOption[]> { return this.api.listAccounts(); }
}
