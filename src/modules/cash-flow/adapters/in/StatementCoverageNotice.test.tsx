import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import type { CoverageSummary } from "../../domain/entities/statement-coverage.ts";
import { StatementCoverageNotice } from "./StatementCoverageNotice.tsx";

const incomplete: CoverageSummary = {
  complete: false,
  severity: "warning",
  expectedFrom: "2026-11-01",
  expectedTo: "2026-11-30",
  accounts: [
    { accountId: "c1", bankId: "b1", label: "Banco Fictício · Cartão ···9999", type: "credit_card", isActive: true, status: "partial", coveredDays: 15, totalDays: 30, missingRanges: [{ from: "2026-11-16", to: "2026-11-30" }], lastCoveredDate: "2026-11-15" },
  ],
};

const renderNotice = (summary: CoverageSummary | null | undefined) =>
  render(
    <MemoryRouter>
      <StatementCoverageNotice summary={summary} year={2026} month={11} />
    </MemoryRouter>,
  );

describe("StatementCoverageNotice", () => {
  it("mês incompleto: conta, dias em falta e atalho para importar", () => {
    renderNotice(incomplete);
    expect(screen.getByRole("alert")).toHaveTextContent("Mês incompleto");
    expect(screen.getByText("Banco Fictício · Cartão ···9999")).toBeInTheDocument();
    expect(screen.getByText("16/11–30/11")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Importar extrato" })).toHaveAttribute("href", "/financial/bank-statements/banks/b1/accounts/c1/2026/11");
  });

  it("completo: só o ✓ discreto", () => {
    renderNotice({ ...incomplete, complete: true, severity: "none", accounts: [] });
    expect(screen.getByRole("status")).toHaveTextContent("Extratos completos");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("servidor sem a informação: nada", () => {
    const { container } = renderNotice(undefined);
    expect(container).toBeEmptyDOMElement();
  });
});
