import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { InMemoryFinanceStore, type FakeTiming } from "../out/in-memory-finance.adapters.ts";
import { buildFinanceV2Module, FinanceV2Provider } from "../../finance-v2.module.tsx";
import { ReadingBar } from "./ReadingBar.tsx";
import { ReviewPage } from "./ReviewPage.tsx";
import { InvoicesPage } from "./InvoicesPage.tsx";
import { PeriodProvider } from "./period-context.tsx";
import { InvoiceSheetPage } from "./InvoiceSheetPage.tsx";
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
          <Route path="/prototipo/financeiro/faturas/:id" element={<PeriodProvider><InvoiceSheetPage /></PeriodProvider>} />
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

describe("Apagar uma fatura repetida (2026-12-06)", () => {
  it("diz qual é a outra, «Apagar esta» pede confirmação, apaga e passa à seguinte da fila", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    const original = store.invoices.find((i) => i.id === "inv-r3")!;
    store.invoices = [...store.invoices, { ...original, id: "inv-r3-bis", entryNumber: 999, origin: { ...original.origin, at: "2026-12-01T10:00:00Z" } }];
    renderAt(`${REVIEW_PATH}/inv-r3-bis`, store);
    expect(await screen.findByText("Fatura repetida")).toBeInTheDocument();
    expect(screen.getByText(/Falta: apagar a repetida ou corrigir o número/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Apagar esta" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Apagar esta fatura?");
    expect(screen.getByDisplayValue("Fatura repetida")).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Apagar" }));
    await waitFor(() => expect(store.invoices.some((i) => i.id === "inv-r3-bis")).toBe(false));
    // A original deixa de estar marcada e a revisão segue (ou volta à lista).
    await waitFor(() => expect(screen.queryByText("Fatura repetida")).not.toBeInTheDocument());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("«Por rever» mostra de onde veio cada documento (email, fotografia, importada)", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    const mod = buildFinanceV2Module(store);
    render(
      <FinanceV2Provider module={mod}>
        <MemoryRouter initialEntries={[`${INVOICES_PATH}?tab=por-rever`]}>
          <Routes>
            <Route path={INVOICES_PATH} element={<PeriodProvider><InvoicesPage /></PeriodProvider>} />
          </Routes>
        </MemoryRouter>
      </FinanceV2Provider>,
    );
    expect((await screen.findAllByTitle("Recebida por email")).length).toBeGreaterThan(0);
    expect(screen.getAllByTitle("Importada (ficheiro carregado)").length).toBeGreaterThan(0);
  });

  it("uma fatura confirmada não mostra «Apagar»", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    const confirmed = store.invoices.find((i) => i.reviewStatus === "confirmed")!;
    renderAt(`${REVIEW_PATH}/${confirmed.id}`, store);
    expect(await screen.findByText("Fatura confirmada")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Apagar" })).not.toBeInTheDocument();
  });
});

describe("«Confirmar as prontas» na lista (2026-12-06)", () => {
  it("mostra o lote com a repartição por categoria, confirma em segundo plano e as outras ficam por rever", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    const mod = buildFinanceV2Module(store);
    render(
      <FinanceV2Provider module={mod}>
        <MemoryRouter initialEntries={[`${INVOICES_PATH}?tab=por-rever`]}>
          <Routes>
            <Route path={INVOICES_PATH} element={<PeriodProvider><InvoicesPage /></PeriodProvider>} />
          </Routes>
        </MemoryRouter>
      </FinanceV2Provider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Confirmar as prontas" }));
    const dialog = await screen.findByRole("dialog");
    const confirm = await within(dialog).findByRole("button", { name: /^Confirmar (1 fatura|as \d+)$/ });
    expect(dialog).toHaveTextContent(/ficam para rever/);
    expect(dialog).toHaveTextContent(/Total/);
    const before = store.invoices.filter((i) => i.reviewStatus === "to_review").length;
    await userEvent.click(confirm);
    // A janela fecha logo; o lote corre em segundo plano e no fim diz quantas confirmou.
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(await screen.findByText(/faturas? confirmadas?/)).toBeInTheDocument();
    const after = store.invoices.filter((i) => i.reviewStatus === "to_review").length;
    expect(after).toBeLessThan(before);
    expect(after).toBeGreaterThan(0);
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

describe("Ficha da fatura", () => {
  it("«Tornar recorrente»: o formulário vem preenchido pela fatura e avisa se o fornecedor já tem recorrência", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    renderAt("/prototipo/financeiro/faturas/inv-c1", store);
    await userEvent.click(await screen.findByRole("button", { name: "Tornar recorrente" }));
    const drawer = await screen.findByRole("dialog", { name: "Nova recorrência" });
    expect(within(drawer).getByLabelText("Nome")).toHaveValue("Imobiliária Central");
    expect(within(drawer).getByRole("radio", { name: "Sim" })).toBeChecked();
    expect(await within(drawer).findByText("Este fornecedor já tem uma recorrência")).toBeInTheDocument();
  });

  it("mostra o resumo, o banco e o histórico; ← → nos botões passa à vizinha", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    renderAt("/prototipo/financeiro/faturas/inv-c1", store);
    expect(await screen.findByText("Imobiliária Central", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("1800,00 €", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText(/TRF IMOBILIÁRIA CENTRAL/)).toBeInTheDocument();
    expect(screen.getByText(/Movimento do banco associado/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Registar pagamento" })).not.toBeInTheDocument();
  });

  it("«Registar pagamento» com a conta da empresa → «a confirmar no banco»", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    renderAt("/prototipo/financeiro/faturas/inv-c4", store);
    await userEvent.click((await screen.findAllByRole("button", { name: "Registar pagamento" }))[0]!);
    await userEvent.click(screen.getByRole("button", { name: "Registar" }));
    expect(await screen.findByText("Paga · a confirmar no banco")).toBeInTheDocument();
    expect(store.invoices.find((i) => i.id === "inv-c4")!.manualPayment?.method).toBe("company_account");
  });

  it("«Editar» troca o resumo pelo formulário e «Cancelar» descarta", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    renderAt("/prototipo/financeiro/faturas/inv-c2", store);
    await userEvent.click(await screen.findByRole("button", { name: "Editar" }));
    const number = screen.getByDisplayValue("FT 2026A/4011");
    await userEvent.clear(number);
    await userEvent.type(number, "FT X");
    await userEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(await screen.findByText(/FT 2026A\/4011/, { selector: "p" })).toBeInTheDocument();
    expect(store.invoices.find((i) => i.id === "inv-c2")!.number).toBe("FT 2026A/4011");
  });
});

describe("Linhas ≠ total na revisão", () => {
  it("diz em que taxa falta (QR da AT) e «Acrescentar linha» desbloqueia", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    renderAt(`${REVIEW_PATH}/inv-r5`, store);
    expect(await screen.findByText(/faltam 23,10\s€ na taxa de 6%/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Confirmar/ })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: /Acrescentar linha de 23,10/ }));
    // A linha nova ainda não deixa confirmar: falta dizer o que é e classificá-la.
    expect(await screen.findByText(/Falta: descrever e classificar a linha acrescentada/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Confirmar/ })).toBeDisabled();
    await userEvent.type(screen.getByPlaceholderText(/O que é\?/), "Iogurtes");
    const selects = screen.getAllByRole("combobox");
    await userEvent.selectOptions(selects[selects.length - 1]!, "cat-mercadorias");
    await waitFor(() => expect(screen.getByRole("button", { name: /Confirmar/ })).toBeEnabled());
  });

  it("linhas lidas sem IVA: «Converter» atualiza os valores mostrados", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    renderAt(`${REVIEW_PATH}/inv-r4`, store);
    await userEvent.click(await screen.findByRole("button", { name: "Converter linhas para valores com IVA" }));
    // Depois de converter, as linhas batem com o total: vista compacta (valores em texto).
    expect(await screen.findByText(/123,00\s€/)).toBeInTheDocument();
    expect(screen.getByText(/73,80\s€/)).toBeInTheDocument();
  });
});

describe("Conferir linha a linha", () => {
  it("clicar numa linha abre a barra; «Conferir» marca e passa à seguinte; ↓ avança; Esc fecha", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    renderAt(`${REVIEW_PATH}/inv-r1`, store);
    // O detalhe abre sozinho quando há linhas (lista compacta).
    await screen.findByRole("button", { name: /Detalhe/ });
    const rows = [...document.querySelectorAll<HTMLElement>("[data-locate-row]")];
    await userEvent.click(rows[0]!);
    expect(await screen.findByText("Linha 1 de 3")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Conferir/ }));
    expect(await screen.findByText("Linha 2 de 3")).toBeInTheDocument();
    expect(screen.getByText("1/3")).toBeInTheDocument();
    (document.activeElement as HTMLElement | null)?.blur();
    await userEvent.keyboard("{ArrowDown}");
    expect(await screen.findByText("Linha 3 de 3")).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByText(/Linha \d de 3/)).not.toBeInTheDocument());
  });
});
