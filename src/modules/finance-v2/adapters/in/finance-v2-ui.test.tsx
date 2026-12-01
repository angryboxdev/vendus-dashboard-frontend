import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { InMemoryFinanceStore, type FakeTiming } from "../out/in-memory-finance.adapters.ts";
import { buildFinanceV2Module, FinanceV2Provider } from "../../finance-v2.module.tsx";
import { ReadingBar } from "./ReadingBar.tsx";
import { ReviewPage } from "./ReviewPage.tsx";
import { InboxPage } from "./InboxPage.tsx";
import { GuidedReviewPage } from "./GuidedReviewPage.tsx";
import { PeriodProvider } from "./period-context.tsx";
import { useFinanceData } from "./use-finance-data.ts";
import { INVOICES_PATH, REVIEW_PATH } from "./routes.ts";

// Dados fictícios; relógio manual para a fila.
function manualClock() {
  let queue: Array<() => void> = [];
  const timing: Partial<FakeTiming> = { schedule: (fn) => void queue.push(fn) };
  const tick = (times = 1) => {
    for (let i = 0; i < times; i++) {
      const run = queue;
      queue = [];
      run.forEach((fn) => fn());
    }
  };
  return { timing, tick };
}

function renderAt(path: string, store: InMemoryFinanceStore) {
  const mod = buildFinanceV2Module(store);
  function Bar() {
    return <ReadingBar documents={useFinanceData().documents} />;
  }
  render(
    <FinanceV2Provider module={mod}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path={`${REVIEW_PATH}/:id`} element={<ReviewPage />} />
          <Route path={INVOICES_PATH} element={<p>Lista de faturas</p>} />
          <Route path="/prototipo/financeiro/b/faturas" element={<PeriodProvider><InboxPage /></PeriodProvider>} />
          <Route path="/prototipo/financeiro/c/faturas/rever/:id" element={<GuidedReviewPage />} />
          <Route path="/prototipo/financeiro/c/faturas" element={<p>Painel guiado</p>} />
        </Routes>
        <Bar />
      </MemoryRouter>
    </FinanceV2Provider>,
  );
}

describe("Revisão em ecrã inteiro", () => {
  it("mostra a posição na fila e «Confirmar e seguinte» passa à próxima", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    renderAt(`${REVIEW_PATH}/inv-r1`, store);
    // A posição depende da urgência (vencimentos vs. hoje); o total da fila não.
    expect(await screen.findByText(/\d de 5/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Confirmar e seguinte" }));
    await waitFor(() => expect(screen.getByText(/\d de 4/)).toBeInTheDocument());
    expect(store.invoices.find((i) => i.id === "inv-r1")!.reviewStatus).toBe("confirmed");
  });

  it("sem categoria não deixa confirmar e diz o que falta", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    renderAt(`${REVIEW_PATH}/inv-r4`, store);
    expect(await screen.findByText(/Falta: categoria/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar e seguinte" })).toBeDisabled();
  });

  it("fornecedor novo com NIF de um existente propõe usar o existente", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    store.invoices = store.invoices.map((i) => (i.id === "inv-r2" ? { ...i, supplier: { id: null, name: "Adega VV", nif: "509000033" } } : i));
    renderAt(`${REVIEW_PATH}/inv-r2`, store);
    expect(await screen.findByText(/Já existe «Adega Vale Verde» com este NIF/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Usar este" }));
    expect(screen.queryByText(/Já existe «Adega Vale Verde»/)).not.toBeInTheDocument();
  });
});

describe("Barra de leitura", () => {
  it("acompanha o lote e no fim diz quantas estão prontas", async () => {
    const clock = manualClock();
    const store = new InMemoryFinanceStore(clock.timing);
    renderAt(INVOICES_PATH, store);
    act(() => void store.enqueue([{ name: "a.pdf", type: "application/pdf", size: 1, handle: null }, { name: "b.pdf", type: "application/pdf", size: 1, handle: null }], "upload"));
    expect(await screen.findByText(/A ler 1 de 2 documentos/)).toBeInTheDocument();
    act(() => clock.tick(3));
    expect(await screen.findByText(/2 faturas prontas a rever|confirmadas automaticamente/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Rever agora" })).toBeInTheDocument();
  });
});

describe("Opção B — caixa de entrada", () => {
  it("abre a primeira e «Confirmar» passa à seguinte sem sair da página", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    renderAt("/prototipo/financeiro/b/faturas?sel=inv-r1", store);
    expect(await screen.findByText(/\d de 5/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(screen.getByText(/\d de 4/)).toBeInTheDocument());
    expect(store.invoices.find((i) => i.id === "inv-r1")!.reviewStatus).toBe("confirmed");
  });
});

describe("Opção C — revisão guiada", () => {
  it("depois da última fatura mostra «Tudo revisto»", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    store.invoices = store.invoices.filter((i) => i.reviewStatus === "confirmed" || i.id === "inv-r1");
    renderAt("/prototipo/financeiro/c/faturas/rever/inv-r1", store);
    await userEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("Tudo revisto")).toBeInTheDocument();
  });
});
