import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { BankStatementsProvider } from "../../../bank-statements.module.tsx";
import type { PendingBankConfirmationDTO } from "../../../domain/entities/bank-statement.ts";
import { PendingPaymentsPanel } from "./PendingPaymentsPanel.tsx";

// Dados fictícios (F4 do Financeiro interligado).
const item = (o: Partial<PendingBankConfirmationDTO>): PendingBankConfirmationDTO => ({
  invoiceId: "inv-1", supplierId: "s1", supplierName: "Fornecedor Exemplo", invoiceNumber: "FT 1/1", paidAt: "2026-12-02", openCents: 12_000,
  state: "movement_found", suggestions: [{ movementId: "m1", date: "2026-12-03", description: "TRF 123", amountCents: 12_000, tier: 2, confidence: 0.75 }], ...o,
});

function setup(list: PendingBankConfirmationDTO[]) {
  const api = { pendingBankConfirmations: vi.fn(async () => list), reconcileMovement: vi.fn(async () => undefined) };
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <BankStatementsProvider module={{ api } as never}>
        <PendingPaymentsPanel />
      </BankStatementsProvider>
    </QueryClientProvider>,
  );
  return api;
}

describe("Pagamentos a confirmar no banco (F4, D3/D4)", () => {
  it("«Confirmar» concilia com 1 clique o movimento encontrado", async () => {
    const api = setup([item({})]);
    await userEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
    expect(api.reconcileMovement).toHaveBeenCalledWith("m1", [{ entityType: "invoice", entityId: "inv-1", allocatedAmountCents: 12_000, supplierId: "s1" }]);
  });

  it("só o valor coincide: não confirma daqui; extrato sem o movimento: avisa", async () => {
    setup([
      item({ suggestions: [{ movementId: "m2", date: "2026-12-20", description: "TRF 9", amountCents: 12_000, tier: 3, confidence: 0.6 }] }),
      item({ invoiceId: "inv-2", state: "no_movement_in_statement", suggestions: [] }),
    ]);
    expect(await screen.findByText("Rever à mão")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Confirmar" })).toBeNull();
    expect(screen.getByText(/O extrato já cobre este pagamento/)).toBeTruthy();
  });

  it("nada a fazer (só à espera do extrato) → não aparece", async () => {
    const api = setup([item({ state: "waiting_statement", suggestions: [] })]);
    await vi.waitFor(() => expect(api.pendingBankConfirmations).toHaveBeenCalled());
    expect(screen.queryByLabelText("Pagamentos a confirmar no banco")).toBeNull();
  });
});
