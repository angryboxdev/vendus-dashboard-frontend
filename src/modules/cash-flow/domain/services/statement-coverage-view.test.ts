import { describe, expect, it } from "vitest";
import type { AccountStatementCoverage, CoverageSummary } from "../entities/statement-coverage.ts";
import { coverageNotice, dayMonth } from "./statement-coverage-view.ts";

const account = (o: Partial<AccountStatementCoverage>): AccountStatementCoverage => ({
  accountId: "a1", bankId: "b1", label: "Banco A · Conta ···1111", type: "account", isActive: true,
  status: "complete", coveredDays: 30, totalDays: 30, missingRanges: [], lastCoveredDate: "2026-11-30", ...o,
});
const summary = (o: Partial<CoverageSummary>): CoverageSummary => ({
  complete: false, severity: "warning", accounts: [], expectedFrom: "2026-11-01", expectedTo: "2026-11-30", ...o,
});

describe("coverageNotice", () => {
  it("sem dados do servidor → nada; completo → ✓", () => {
    expect(coverageNotice(undefined, { year: 2026, month: 11 })).toBeNull();
    expect(coverageNotice(null, { year: 2026, month: 11 })).toBeNull();
    expect(coverageNotice(summary({ complete: true, severity: "none" }), { year: 2026, month: 11 })).toEqual({ kind: "complete" });
  });

  it("mês fechado: aviso âmbar, só as contas em falta, «todo o mês» e intervalos, com o caminho para importar", () => {
    const n = coverageNotice(
      summary({
        accounts: [
          account({ accountId: "b1", bankId: "bk2", label: "Banco B · Conta", status: "missing", coveredDays: 0, missingRanges: [{ from: "2026-11-01", to: "2026-11-30" }] }),
          account({ accountId: "c1", label: "Banco A · Cartão", status: "partial", missingRanges: [{ from: "2026-11-16", to: "2026-11-30" }] }),
          account({}),
        ],
      }),
      { year: 2026, month: 11 },
    );
    expect(n).toEqual({
      kind: "incomplete",
      tone: "warning",
      title: "Mês incompleto",
      accounts: [
        { accountId: "b1", label: "Banco B · Conta", missing: "todo o mês", importPath: "/financial/bank-statements/banks/bk2/accounts/b1/2026/11" },
        { accountId: "c1", label: "Banco A · Cartão", missing: "16/11–30/11", importPath: "/financial/bank-statements/banks/b1/accounts/c1/2026/11" },
      ],
    });
  });

  it("mês corrente: informativo, até ontem", () => {
    const n = coverageNotice(
      summary({ severity: "info", expectedFrom: "2026-12-01", expectedTo: "2026-12-06", accounts: [account({ status: "missing", missingRanges: [{ from: "2026-12-01", to: "2026-12-06" }] })] }),
      { year: 2026, month: 12 },
    );
    expect(n).toMatchObject({ tone: "info", title: "Extratos em falta até 06/12", accounts: [{ missing: "sem extrato este mês (até 06/12)" }] });
  });

  it("vários intervalos: dias soltos, «e» no fim e o resto contado", () => {
    const ranges = [
      { from: "2026-11-01", to: "2026-11-02" },
      { from: "2026-11-05", to: "2026-11-05" },
      { from: "2026-11-10", to: "2026-11-11" },
      { from: "2026-11-20", to: "2026-11-21" },
    ];
    const n = coverageNotice(summary({ accounts: [account({ status: "partial", missingRanges: ranges.slice(0, 3) })] }), { year: 2026, month: 11 });
    expect(n?.kind === "incomplete" && n.accounts[0]!.missing).toBe("01/11–02/11, 05/11 e 10/11–11/11");
    const more = coverageNotice(summary({ accounts: [account({ status: "partial", missingRanges: ranges })] }), { year: 2026, month: 11 });
    expect(more?.kind === "incomplete" && more.accounts[0]!.missing).toBe("01/11–02/11, 05/11 e 10/11–11/11 (+1 intervalos)");
  });

  it("dayMonth", () => expect(dayMonth("2026-01-09")).toBe("09/01"));
});
