import { createContext, useContext, useMemo, type ReactNode } from "react";
import { HttpLoansApiAdapter } from "./adapters/out/http-loans-api.adapter.ts";
import { CreateLoanUseCase, GetLoanUseCase, ListAccountsUseCase, ListLoansUseCase, PreviewLoanUseCase } from "./application/use-cases/loans.use-cases.ts";
import type { CreateLoanPort, GetLoanPort, ListAccountsPort, ListLoansPort, PreviewLoanPort } from "./domain/ports/in/loans.ports.ts";
import type { LoansApiPort } from "./domain/ports/out/loans-api.port.ts";

export interface LoansModule {
  listLoans: ListLoansPort;
  getLoan: GetLoanPort;
  previewLoan: PreviewLoanPort;
  createLoan: CreateLoanPort;
  listAccounts: ListAccountsPort;
}

/** Composition root: o único sítio que conhece o adapter concreto (HTTP; em testes, o em memória). */
// eslint-disable-next-line react-refresh/only-export-components
export function buildLoansModule(api: LoansApiPort = new HttpLoansApiAdapter()): LoansModule {
  return {
    listLoans: new ListLoansUseCase(api),
    getLoan: new GetLoanUseCase(api),
    previewLoan: new PreviewLoanUseCase(api),
    createLoan: new CreateLoanUseCase(api),
    listAccounts: new ListAccountsUseCase(api),
  };
}

const LoansContext = createContext<LoansModule | null>(null);

export function LoansProvider({ children, module: mod }: { children: ReactNode; module?: LoansModule }) {
  const value = useMemo(() => mod ?? buildLoansModule(), [mod]);
  return <LoansContext.Provider value={value}>{children}</LoansContext.Provider>;
}

/** Para quem mostra empréstimos noutro ecrã (Recorrências): sem `LoansProvider` por cima → `null`. */
// eslint-disable-next-line react-refresh/only-export-components
export function useOptionalLoansModule(): LoansModule | null {
  return useContext(LoansContext);
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLoansModule(): LoansModule {
  const m = useContext(LoansContext);
  if (!m) throw new Error("useLoansModule fora do LoansProvider");
  return m;
}
