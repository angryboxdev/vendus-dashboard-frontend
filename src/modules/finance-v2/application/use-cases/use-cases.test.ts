import { describe, expect, it } from "vitest";
import { InMemoryDocumentIntakeAdapter, InMemoryFinanceStore, InMemoryInvoiceApiAdapter, type FakeTiming } from "../../adapters/out/in-memory-finance.adapters.ts";
import { InvoiceNotConfirmableError } from "../../domain/entities/errors.ts";
import { BatchConfirmUseCase, ConfirmInvoiceUseCase, DeleteDraftInvoiceUseCase } from "./invoice.use-cases.ts";
import { CancelReadingUseCase, SubmitDocumentsUseCase } from "./intake.use-cases.ts";

// Dados fictícios. Relógio manual: cada `tick()` corre o que estava agendado.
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

const pdf = (name: string) => ({ name, type: "application/pdf", size: 1000, handle: null });

describe("Enviar documentos para leitura", () => {
  it("só envia ficheiros válidos e diz quais recusou", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    const r = await new SubmitDocumentsUseCase(new InMemoryDocumentIntakeAdapter(store)).execute([
      pdf("a.pdf"),
      { name: "b.txt", type: "text/plain", size: 10, handle: null },
    ]);
    expect(r.submitted.map((d) => d.fileName)).toEqual(["a.pdf"]);
    expect(r.rejected).toEqual([{ fileName: "b.txt", reason: "type" }]);
    expect(store.documents[0]!.status).toBe("received");
  });
});

describe("Fila de leitura no «servidor» (protótipo)", () => {
  it("lê 2 de cada vez e cria rascunhos «Por rever»", async () => {
    const clock = manualClock();
    const store = new InMemoryFinanceStore(clock.timing);
    store.enqueue([pdf("um.pdf"), pdf("dois.pdf"), pdf("tres.pdf")], "upload");
    clock.tick(); // sai da fila
    expect(store.documents.filter((d) => d.status === "reading")).toHaveLength(2);
    clock.tick(3);
    expect(store.documents.every((d) => d.status === "ready")).toBe(true);
    const ids = store.documents.map((d) => d.invoiceId);
    expect(store.invoices.filter((i) => ids.includes(i.id))).toHaveLength(3);
  });

  it("tenta 3 vezes sozinho e só depois mostra o erro; «Tentar de novo» recomeça", () => {
    const clock = manualClock();
    const store = new InMemoryFinanceStore(clock.timing);
    const [doc] = store.enqueue([pdf("fatura-erro.pdf")], "upload");
    clock.tick(10);
    const failed = store.documents.find((d) => d.id === doc!.id)!;
    expect(failed.status).toBe("read_error");
    expect(failed.attempts).toBe(3);
    store.retry(doc!.id);
    expect(store.documents.find((d) => d.id === doc!.id)!.status).toBe("received");
  });

  it("«Cancelar» (2026-12-14): por ler ou a meio da leitura, sai da fila e não cria fatura; os outros seguem", async () => {
    const clock = manualClock();
    const store = new InMemoryFinanceStore(clock.timing);
    const cancel = new CancelReadingUseCase(new InMemoryDocumentIntakeAdapter(store));
    const invoicesBefore = store.invoices.length;
    const [a, b, c] = store.enqueue([pdf("um.pdf"), pdf("foto-sem-querer.pdf"), pdf("tres.pdf")], "upload");
    clock.tick(); // dois a ler
    const reading = store.documents.find((d) => d.status === "reading")!;
    await cancel.execute(reading.id);
    const waiting = store.documents.find((d) => d.status === "received")!;
    await cancel.execute(waiting.id);
    clock.tick(5);
    expect(store.documents).toHaveLength(1);
    expect(store.documents[0]!.status).toBe("ready");
    const left = [a, b, c].filter((d) => d!.id !== reading.id && d!.id !== waiting.id).map((d) => d!.id);
    expect(store.documents.map((d) => d.id)).toEqual(left);
    expect(store.invoices.length).toBe(invoicesBefore + 1); // só a que não foi cancelada
  });

  it("«Lançar à mão» cria um rascunho vazio com o ficheiro", () => {
    const clock = manualClock();
    const store = new InMemoryFinanceStore(clock.timing);
    const [doc] = store.enqueue([pdf("recibo-loja.pdf")], "upload");
    clock.tick(3);
    expect(store.documents[0]!.status).toBe("not_invoice");
    const id = store.startManualEntry(doc!.id);
    expect(store.invoices.find((i) => i.id === id)).toMatchObject({ reviewStatus: "to_review", number: "", documentName: "recibo-loja.pdf" });
  });

  it("com a confirmação automática ligada, só as de QR + fornecedor conhecido + histórico ficam confirmadas", () => {
    const clock = manualClock();
    const store = new InMemoryFinanceStore(clock.timing);
    store.settings = { ...store.settings, autoConfirmWithQr: true };
    store.enqueue(Array.from({ length: 12 }, (_, i) => pdf(`lote-${i}.pdf`)), "upload");
    clock.tick(20);
    for (const d of store.documents) {
      const inv = store.invoices.find((i) => i.id === d.invoiceId)!;
      expect(d.autoConfirmed).toBe(inv.reviewStatus === "confirmed");
      if (d.autoConfirmed) expect(inv).toMatchObject({ readSource: "qr_at", categoryFromHistory: true });
    }
    expect(store.documents.some((d) => d.autoConfirmed)).toBe(true);
    expect(store.documents.some((d) => !d.autoConfirmed)).toBe(true);
  });
});

describe("Confirmar fatura", () => {
  const setup = () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    return { store, confirm: new ConfirmInvoiceUseCase(new InMemoryInvoiceApiAdapter(store)) };
  };

  it("recusa com as razões quando falta o essencial", async () => {
    const { store, confirm } = setup();
    const draft = { ...store.invoices.find((i) => i.reviewStatus === "to_review")!, number: "" };
    await expect(confirm.execute(draft)).rejects.toBeInstanceOf(InvoiceNotConfirmableError);
  });

  it("um NIF = um fornecedor: «novo» com NIF existente fica ligado ao existente, sem criar outro", async () => {
    const { store, confirm } = setup();
    const before = store.suppliers.length;
    const draft = store.invoices.find((i) => i.reviewStatus === "to_review")!;
    const result = await confirm.execute({ ...draft, supplier: { id: null, name: "Outro nome", nif: "509 000 011" } });
    expect(result.supplier.id).toBe("sup-atlantico");
    expect(store.suppliers).toHaveLength(before);
  });

  it("fornecedor novo só é criado ao confirmar", async () => {
    const { store, confirm } = setup();
    const before = store.suppliers.length;
    const draft = store.invoices.find((i) => i.reviewStatus === "to_review")!;
    const result = await confirm.execute({ ...draft, supplier: { id: null, name: "Fornecedor Inventado, Lda", nif: "509999999" } });
    expect(store.suppliers).toHaveLength(before + 1);
    expect(result.reviewStatus).toBe("confirmed");
    expect(result.supplier.id).not.toBeNull();
  });
});

import { RegisterPaymentUseCase } from "./invoice.use-cases.ts";
import { PaymentNotAllowedError } from "../../domain/services/invoice-sheet.ts";

describe("Registar pagamento", () => {
  const today = () => "2026-12-01";
  it("regista com o meio e acrescenta ao histórico", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    const uc = new RegisterPaymentUseCase(new InMemoryInvoiceApiAdapter(store), today);
    const r = await uc.execute({ invoiceId: "inv-c4", method: "company_account", date: "2026-11-30" });
    expect(r.manualPayment).toEqual({ method: "company_account", date: "2026-11-30" });
    expect(r.history.at(-1)!.label).toMatch(/Pagamento registado/);
  });

  it("recusa numa fatura já paga pelo banco", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    const uc = new RegisterPaymentUseCase(new InMemoryInvoiceApiAdapter(store), today);
    await expect(uc.execute({ invoiceId: "inv-c1", method: "off_bank", date: "2026-11-30" })).rejects.toBeInstanceOf(PaymentNotAllowedError);
  });
});

describe("Rasto de auditoria das correções", () => {
  it("ao confirmar, regista a linha acrescentada e o total corrigido à mão", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    const confirm = new ConfirmInvoiceUseCase(new InMemoryInvoiceApiAdapter(store));
    const draft = store.invoices.find((i) => i.id === "inv-r5")!;
    const extra = { id: "extra", description: "Iogurtes", quantity: 1, unitCents: 2_310, vatRate: 6, totalCents: 2_310, categoryId: "cat-mercadorias", addedToReconcile: true };
    const result = await confirm.execute({ ...draft, lines: [...draft.lines, extra] });
    expect(result.history.map((e) => e.label)).toEqual(expect.arrayContaining([expect.stringMatching(/Linha acrescentada para acertar com o total do QR da AT: «Iogurtes», 23,10 € a 6%/), "Confirmada"]));

    const other = store.invoices.find((i) => i.id === "inv-r3")!;
    const corrected = await confirm.execute({ ...other, totalCents: other.totalCents + 100, vatCents: other.vatCents });
    expect(corrected.history.some((e) => /Total corrigido à mão/.test(e.label))).toBe(true);
  });
});

describe("Apagar uma fatura por rever (2026-12-06)", () => {
  it("apaga um rascunho; uma confirmada não se apaga aqui", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    const api = new InMemoryInvoiceApiAdapter(store);
    const uc = new DeleteDraftInvoiceUseCase(api);
    const draft = store.invoices.find((i) => i.reviewStatus === "to_review")!;
    const confirmed = store.invoices.find((i) => i.reviewStatus === "confirmed")!;
    await uc.execute(draft.id, { reason: "  Fatura repetida  " });
    expect(store.invoices.some((i) => i.id === draft.id)).toBe(false);
    await expect(uc.execute(confirmed.id, { reason: null })).rejects.toThrow(/Só se apagam faturas por rever/);
    expect(store.invoices.some((i) => i.id === confirmed.id)).toBe(true);
    await expect(uc.execute("ja-nao-existe", { reason: null })).resolves.toBeUndefined();
  });
});

describe("«Confirmar as prontas» (2026-12-06)", () => {
  it("prepara só as que cumprem a regra, confirma-as e deixa as outras por rever", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    const api = new InMemoryInvoiceApiAdapter(store);
    const uc = new BatchConfirmUseCase(api, new ConfirmInvoiceUseCase(api));
    const toReviewBefore = store.invoices.filter((i) => i.reviewStatus === "to_review").length;
    const prepared = await uc.prepare(new Set());
    const { ready, heldBack } = prepared;
    expect(ready.length).toBeGreaterThan(0);
    expect(ready.every((i) => i.readSource === "qr_at" && i.supplier.id)).toBe(true);
    expect(ready.length + heldBack).toBe(toReviewBefore);
    expect(prepared.heldBackReasons.reduce((a, r) => a + r.count, 0)).toBe(heldBack);
    // A que tem linhas a ler fica de fora, mesmo que cumpra o resto.
    const [first, ...rest] = ready;
    const r = await uc.execute(ready.map((i) => i.id), new Set([first!.id]));
    expect(r.skipped).toEqual([first!.id]);
    expect(r.confirmed).toEqual(rest.map((i) => i.id));
    expect(store.invoices.find((i) => i.id === first!.id)!.reviewStatus).toBe("to_review");
    expect(store.invoices.filter((i) => i.reviewStatus === "to_review")).toHaveLength(heldBack + 1);
  });
});

describe("«Confirmar as prontas» — rápido (2026-12-06)", () => {
  it("lê as faturas uma vez, confirma sem reler a cada fatura, relê uma vez no fim e informa o progresso", async () => {
    const store = new InMemoryFinanceStore(manualClock().timing);
    const api = new InMemoryInvoiceApiAdapter(store);
    const calls = { list: 0, refresh: 0, confirmOptions: [] as unknown[] };
    const spy: typeof api = Object.assign(Object.create(api) as typeof api, {
      list: () => (calls.list++, api.list()),
      refresh: () => (calls.refresh++, api.refresh()),
      confirm: (inv: Parameters<typeof api.confirm>[0], options?: unknown) => (calls.confirmOptions.push(options), api.confirm(inv)),
    });
    const uc = new BatchConfirmUseCase(spy, new ConfirmInvoiceUseCase(spy));
    const { ready } = await uc.prepare(new Set());
    calls.list = 0;
    const progress: number[] = [];
    const r = await uc.execute(ready.map((i) => i.id), new Set(), (done) => progress.push(done));
    expect(calls.list).toBe(1);
    expect(calls.refresh).toBe(1);
    expect(calls.confirmOptions.every((o) => (o as { refresh?: boolean }).refresh === false)).toBe(true);
    expect(r.confirmed).toEqual(ready.map((i) => i.id));
    expect(progress).toEqual(ready.map((_, k) => k + 1));
  });
});
