import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ apiGet: vi.fn(), apiPut: vi.fn(), apiPost: vi.fn(), apiPatch: vi.fn(), apiPatchNoContent: vi.fn(), apiDeleteNoContent: vi.fn(), apiPostFormData: vi.fn() }));
vi.mock("../../../../lib/api.ts", () => api);

import { InvoicesScreenGate } from "./LiveInvoicesScreen.tsx";

function renderAt(path: string, newScreen: boolean) {
  api.apiGet.mockImplementation(async (p: string) => {
    if (p === "/api/invoices/settings") return { autoConfirmWithQr: false, newScreenEnabled: newScreen };
    if (p === "/api/invoices/inbox") return { recent: [] };
    if (p.startsWith("/api/financial-base/cost-center-groups") || p.startsWith("/api/financial-base/cost-center-categories") || p.startsWith("/api/financial-base/suppliers")) return [];
    if (p.startsWith("/api/bank-statements/invoices")) return {};
    if (p === "/api/bank-statements") return [];
    if (p.startsWith("/api/invoices/email-intake")) return null;
    return [];
  });
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/financial/invoices/*" element={<InvoicesScreenGate legacy={<p>Página atual de faturas</p>} />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("Faturas: interruptor do novo ecrã (fase 4)", () => {
  beforeEach(() => {
    for (const f of Object.values(api)) f.mockReset();
  });

  it("desligado → só a página atual (sem oferta: o piloto liga-se por empresa, fora do ecrã)", async () => {
    renderAt("/financial/invoices", false);
    expect(await screen.findByText("Página atual de faturas")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("ligado → o novo ecrã; /anterior → sempre a página atual", async () => {
    renderAt("/financial/invoices", true);
    expect(await screen.findByRole("heading", { name: "Faturas" })).toBeTruthy();
    // Sem a faixa do piloto (2026-12-06: o novo ecrã é o único).
    expect(screen.queryByText("Novo ecrã de Faturas")).toBeNull();
    expect(screen.queryByRole("button", { name: "Desligar o novo ecrã" })).toBeNull();
    expect(screen.queryByText("Página atual de faturas")).toBeNull();
  });

  it("ligado, na página anterior → página atual com «Voltar ao novo ecrã»", async () => {
    renderAt("/financial/invoices/anterior", true);
    expect(await screen.findByText("Página atual de faturas")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Voltar ao novo ecrã" })).toBeTruthy();
  });
});
