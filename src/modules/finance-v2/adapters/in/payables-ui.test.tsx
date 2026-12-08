import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { InMemoryFinanceStore } from "../out/in-memory-finance.adapters.ts";
import { buildFinanceV2Module, FinanceV2Provider } from "../../finance-v2.module.tsx";
import { PayablesPage } from "./PayablesPage.tsx";
import { payablesCsv } from "./payables-export.ts";
import { PAYABLES_PATH } from "./routes.ts";
import { buildPayables } from "../../domain/services/payables.ts";
import { fakeObligations, seedInvoices } from "../out/fake-data.ts";

// Dados fictícios (servidor em memória). Nada aqui depende da data de hoje.
function renderPage() {
  const store = new InMemoryFinanceStore({ schedule: () => {} });
  render(
    <FinanceV2Provider module={buildFinanceV2Module(store)}>
      <MemoryRouter initialEntries={[PAYABLES_PATH]}>
        <Routes>
          <Route path={PAYABLES_PATH} element={<PayablesPage />} />
        </Routes>
      </MemoryRouter>
    </FinanceV2Provider>,
  );
  return store;
}

describe("A pagar (página)", () => {
  it("mostra os totais, as notas de crédito e as estimativas com «≈»", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "A pagar" })).toBeInTheDocument();
    const kpis = screen.getByLabelText("Totais");
    for (const k of ["Em atraso", "Esta semana", "Próximos 30 dias", "Previsto"]) expect(within(kpis).getByText(k)).toBeInTheDocument();
    const credits = screen.getByRole("region", { name: "Notas de crédito por aplicar" });
    expect(within(credits).getByText("NC 2026A/0412")).toBeInTheDocument();
    expect(screen.getAllByText(/^≈ /).length).toBeGreaterThan(0);
  });

  it("filtrar um fornecedor mostra quanto lhe devo, já com as notas de crédito", async () => {
    renderPage();
    await userEvent.selectOptions(await screen.findByLabelText("Fornecedor"), "Distribuidora Atlântico, Lda");
    const band = screen.getByRole("region", { name: "Saldo com Distribuidora Atlântico, Lda" });
    expect(within(band).getByText("− Notas de crédito por aplicar")).toBeInTheDocument();
    expect(within(band).getByText(/45,60/)).toBeInTheDocument();
    expect(within(band).getByText("= Devo a Distribuidora Atlântico, Lda")).toBeInTheDocument();
  });

  it("pagar uma fatura com a nota de crédito do fornecedor: mostra o líquido e grava", async () => {
    const store = renderPage();
    const row = (await screen.findByText("FT 2026A/4105")).closest('[role="row"]') as HTMLElement;
    await userEvent.click(within(row).getByRole("button", { name: "Pagar" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("checkbox"));
    expect(within(dialog).getByText("Sai do banco")).toBeInTheDocument();
    expect(within(dialog).getByText(/107,60/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Registar pagamento" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(store.invoices.find((i) => i.id === "inv-c10")?.creditAppliedCents).toBe(4_560);
  });

  it("separador «A confirmar no banco» mostra o que foi pago à mão e a fatura em falta", async () => {
    renderPage();
    await userEvent.click(await screen.findByRole("radio", { name: /A confirmar no banco/ }));
    const table = screen.getByRole("table", { name: "A confirmar no banco" });
    expect(within(table).getByText("Internet e telefone · dez. 2026")).toBeInTheDocument();
    expect(within(table).getByText("Falta a fatura")).toBeInTheDocument();
  });

  it("sugestão de fatura numa ocorrência: «Associar» tira a ocorrência da lista", async () => {
    renderPage();
    const hint = (await screen.findByText(/Possível fatura:/)).parentElement as HTMLElement;
    expect(hint).toHaveTextContent("FT AC/2026/45120");
    await userEvent.click(within(hint).getByRole("button", { name: "Associar" }));
    expect(screen.queryByText(/Possível fatura:/)).not.toBeInTheDocument();
    expect(screen.queryByText("Água · nov. 2026")).not.toBeInTheDocument();
  });
});

describe("Exportar (CSV para o Excel)", () => {
  it("BOM, «;», vírgula decimal, crédito negativo e coluna Previsto", () => {
    const items = buildPayables(seedInvoices(), fakeObligations(), "2026-12-04").filter((i) => ["credit_note:inv-c9", "occurrence:occ-luz-12"].includes(i.key));
    const csv = payablesCsv(items, "2026-12-04");
    expect(csv.startsWith("﻿Grupo;A quem;Documento;Tipo;Vencimento;Estado;Valor (€);Previsto\r\n")).toBe(true);
    expect(csv).toContain("Mais tarde;Energia Exemplo, S.A.;Eletricidade · dez. 2026;Recorrência;10/01/2027;Por pagar;600,00;Sim");
    expect(csv).toContain("Notas de crédito por aplicar;Distribuidora Atlântico, Lda;NC 2026A/0412;Nota de crédito;;Por aplicar;-45,60;Não");
  });
});
