import { beforeEach, describe, expect, it, vi } from "vitest";

// A API é simulada: os testes verificam QUE pedidos o ecrã a sério faz (os mesmos da página atual).
const api = vi.hoisted(() => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPatch: vi.fn(),
  apiPut: vi.fn(),
  apiPatchNoContent: vi.fn(),
  apiDeleteNoContent: vi.fn(),
  apiPostFormData: vi.fn(),
}));
const ApiError = vi.hoisted(
  () =>
    class ApiError extends Error {
      readonly status: number;
      readonly data: unknown;
      constructor(message: string, status: number, data?: unknown) {
        super(message);
        this.status = status;
        this.data = data;
      }
    },
);
vi.mock("../../../../lib/api.ts", () => ({ ...api, ApiError }));

import type { FinanceInvoice } from "../../domain/entities/invoice.ts";
import { StockReviewRemovalRequiredError } from "../../domain/entities/errors.ts";
import { HttpLiveBankSuggestionsAdapter, HttpLiveFinanceSource, HttpLiveIntakeAdapter, HttpLiveInvoiceApiAdapter, HttpScreenSwitchAdapter, toLiveInvoice, toPayloadLine } from "./http-live-finance.adapters.ts";
import { GetScreenSwitchUseCase } from "../../application/use-cases/screen-switch.use-cases.ts";

const dto = (over: Record<string, unknown> = {}) => ({
  id: "i1", supplierId: "s1", supplierName: "Fornecedor Exemplo", supplierNifSnapshot: "500000000",
  invoiceNumber: "FT 1/1", invoiceDate: "2026-11-10", dueDate: "2026-12-10", paidAt: null,
  totalVat: 2_300, totalWithVat: 12_300, documentType: "invoice" as const, status: "pending",
  attachmentUrl: null, source: "pdf_import" as const, aiConfidence: null,
  costCenterCategoryId: "c1", reconciliationStatus: "none" as const, paymentMethod: null,
  stockReviewOverride: "auto", createdAt: "2026-11-10T09:00:00Z", updatedAt: "2026-11-10T09:00:00Z",
  ...over,
});

function routeGets(invoices: unknown[]) {
  api.apiGet.mockImplementation(async (path: string) => {
    if (path === "/api/invoices") return invoices;
    if (path === "/api/invoices/lines") return [];
    if (path.startsWith("/api/financial-base/cost-center-groups")) return [{ id: "g1", name: "Mercadorias", isActive: true }];
    if (path.startsWith("/api/financial-base/cost-center-categories")) return [{ id: "c1", groupId: "g1", name: "Mercearia", isActive: true }];
    if (path.startsWith("/api/financial-base/suppliers")) return [];
    if (path.startsWith("/api/invoices/email-intake")) return null;
    if (path.startsWith("/api/bank-statements/invoices/open-balances")) return { i1: 12_300 };
    if (path.endsWith("/history")) return [{ at: "2026-11-10T09:00:00Z", label: "Lançada à mão", by: "ana@exemplo.pt" }];
    if (path === "/api/invoices/i1") return { lines: [{ id: "l-old" }] };
    if (path === "/api/invoices/settings") return { autoConfirmWithQr: false, newScreenEnabled: true };
    throw new Error(`GET inesperado ${path}`);
  });
}

beforeEach(() => {
  for (const f of Object.values(api)) f.mockReset();
});

describe("toLiveInvoice (o que a API já sabe)", () => {
  it("pagamento parcial à mão, meio registado, leitura pelo QR e origem", () => {
    const f = toLiveInvoice(dto({ manualPaidCents: 4_000, paymentChannel: "off_bank", paidAt: "2026-11-20", reading: { source: "qr_at", qrVat: [{ rate: 23, baseCents: 10_000, vatCents: 2_300 }] }, origin: { channel: "photo", at: "2026-11-10T09:00:00Z" } }), [], 12_300, new Map());
    expect(f.manualPayment).toEqual({ method: "off_bank", date: "2026-11-20", amountCents: 4_000 });
    expect(f.readSource).toBe("qr_at");
    expect(f.qrVat).toEqual([{ rate: 23, baseCents: 10_000, vatCents: 2_300 }]);
    expect(f.origin.channel).toBe("photo");
  });
  it("paga: o meio registado prevalece sobre o texto livre", () => {
    expect(toLiveInvoice(dto({ status: "paid", paidAt: "2026-12-02", paymentMethod: "Numerário", paymentChannel: "company_account" }), [], 12_300, new Map()).manualPayment).toEqual({ method: "company_account", date: "2026-12-02" });
  });
});

describe("Escritas do ecrã a sério (fase 4)", () => {
  const load = async () => {
    routeGets([dto({ status: "draft_ai" })]);
    const src = new HttpLiveFinanceSource();
    const adapter = new HttpLiveInvoiceApiAdapter(src);
    return { src, adapter, inv: (await adapter.list())[0]! };
  };

  it("confirmar um rascunho → POST /confirm com o formato da página atual (fornecedor novo, categoria e grupo)", async () => {
    const { adapter, inv } = await load();
    const edited: FinanceInvoice = { ...inv, supplier: { id: null, name: " Novo Fornecedor ", nif: "509999999" }, categoryId: "c1", lines: [] };
    await adapter.confirm(edited);
    const [path, body] = api.apiPost.mock.calls[0]!;
    expect(path).toBe("/api/invoices/i1/confirm");
    expect(body).toMatchObject({ newSupplier: { name: "Novo Fornecedor", nif: "509999999" }, costCenterCategoryId: "c1", costCenterGroupId: "g1", subtotalWithoutVat: 10_000, totalVat: 2_300, totalWithVat: 12_300, saveAsPayable: false, markAsPaid: false, lines: [], stockReviewOverride: "auto" });
    expect(body).not.toHaveProperty("supplierId");
  });

  it("editar uma fatura confirmada → PATCH, modo de linhas e substituir as linhas (como a página atual)", async () => {
    const { adapter, inv } = await load();
    const confirmed: FinanceInvoice = { ...inv, reviewStatus: "confirmed", lines: [{ id: "n1", description: "Arroz", quantity: 2, unitCents: 500, vatRate: 6, totalCents: 1_060, categoryId: "c1" }] };
    await adapter.confirm(confirmed);
    expect(api.apiPatch.mock.calls.map((c) => c[0])).toEqual(["/api/invoices/i1", "/api/invoices/i1/line-detail-mode"]);
    expect(api.apiPatch.mock.calls[1]![1]).toEqual({ mode: "detailed" });
    expect(api.apiDeleteNoContent).toHaveBeenCalledWith("/api/invoices/i1/lines/l-old");
    expect(api.apiPost).toHaveBeenCalledWith("/api/invoices/i1/lines", { description: "Arroz", quantity: 2, unitCostWithoutVat: 500, vatRate: 6, vatAmount: 60, totalWithVat: 1_060, costCenterCategoryId: "c1" });
  });

  it("registar pagamento → PATCH /paid com o meio e a data; depois volta a ler (com o histórico do servidor)", async () => {
    const { adapter } = await load();
    const fresh = await adapter.registerPayment({ invoiceId: "i1", method: "off_bank", date: "2026-12-03" });
    expect(api.apiPatch).toHaveBeenCalledWith("/api/invoices/i1/paid", { paidAt: "2026-12-03", channel: "off_bank" });
    expect(fresh.history).toEqual([{ at: "2026-11-10T09:00:00Z", label: "Lançada à mão", by: "ana@exemplo.pt" }]);
  });

  it("carregar 25 ficheiros → dois pedidos à fila (20 + 5)", async () => {
    routeGets([]);
    api.apiPostFormData.mockResolvedValue({ accepted: [] });
    const intake = new HttpLiveIntakeAdapter(new HttpLiveFinanceSource());
    const files = Array.from({ length: 25 }, (_, k) => ({ name: `f${k}.pdf`, type: "application/pdf", size: 10, handle: new Blob(["%PDF"], { type: "application/pdf" }) }));
    vi.useFakeTimers();
    await intake.submit(files);
    vi.useRealTimers();
    expect(api.apiPostFormData).toHaveBeenCalledTimes(2);
    expect((api.apiPostFormData.mock.calls[0]![1] as FormData).getAll("files")).toHaveLength(20);
  });

  it("ficheiro recusado pelo servidor (conteúdo não é PDF/JPG/PNG) → volta com a mensagem exata, nunca em silêncio", async () => {
    routeGets([]);
    api.apiPostFormData.mockResolvedValue({ accepted: [], rejected: [{ filename: "IMG_1.jpg", reason: "content", message: "O conteúdo não é um PDF, JPG ou PNG válido." }] });
    const intake = new HttpLiveIntakeAdapter(new HttpLiveFinanceSource());
    vi.useFakeTimers();
    const r = await intake.submit([{ name: "IMG_1.jpg", type: "image/jpeg", size: 10, handle: new Blob(["x"], { type: "image/jpeg" }) }]);
    vi.useRealTimers();
    expect(r.rejected).toEqual([{ fileName: "IMG_1.jpg", reason: "content", message: "O conteúdo não é um PDF, JPG ou PNG válido." }]);
  });

  it("fotografia → enviada com o canal «photo» (a origem da fatura diz fotografia)", async () => {
    routeGets([]);
    api.apiPostFormData.mockResolvedValue({ accepted: [] });
    const intake = new HttpLiveIntakeAdapter(new HttpLiveFinanceSource());
    vi.useFakeTimers();
    await intake.submit([{ name: "IMG_1.jpg", type: "image/jpeg", size: 10, handle: new Blob(["x"], { type: "image/jpeg" }) }], "photo");
    vi.useRealTimers();
    expect((api.apiPostFormData.mock.calls[0]![1] as FormData).get("channel")).toBe("photo");
  });

  it("conciliar uma sugestão do banco → PATCH do movimento com a fatura", async () => {
    routeGets([dto()]);
    const src = new HttpLiveFinanceSource();
    await new HttpLiveBankSuggestionsAdapter(src).confirm("i1", { movementId: "m9", date: "2026-11-20", description: "TRF", amountCents: 12_300, tier: 1, confidence: 0.9 });
    expect(api.apiPatchNoContent).toHaveBeenCalledWith("/api/bank-statements/movements/m9/reconcile", { entityLinks: [{ entityType: "invoice", entityId: "i1", allocatedAmountCents: 12_300, supplierId: "s1" }] });
  });

  it("interruptor: ligado pelo servidor; falha passageira → tenta de novo; sem resposta → página atual (a avisar)", async () => {
    routeGets([]);
    const noWait = async () => undefined;
    expect(await new GetScreenSwitchUseCase(new HttpScreenSwitchAdapter(), noWait).execute()).toBe(true);
    api.apiGet.mockRejectedValueOnce(new Error("rede"));
    expect(await new GetScreenSwitchUseCase(new HttpScreenSwitchAdapter(), noWait).check()).toEqual({ enabled: true, unreachable: false });
    api.apiGet.mockRejectedValue(new Error("rede"));
    expect(await new GetScreenSwitchUseCase(new HttpScreenSwitchAdapter(), noWait).check()).toEqual({ enabled: false, unreachable: true });
  });
});

describe("Fila no ecrã a sério: a UI vê os documentos logo", () => {
  it("o módulo «live» avisa a UI quando a fila muda (logo ao enviar)", async () => {
    routeGets([]);
    api.apiPostFormData.mockResolvedValue({ accepted: [{ id: "d1", channel: "upload", filename: "a.pdf", status: "received", retrying: false, attempts: 0, invoiceId: null, autoConfirmed: false, message: null, receivedAt: "2026-12-04T23:38:13Z" }] });
    const { buildLiveFinanceV2Module } = await import("../../finance-v2.module.tsx");
    const mod = buildLiveFinanceV2Module();
    const heard = vi.fn();
    mod.subscribe(heard);
    vi.useFakeTimers();
    await mod.submitDocuments.execute([{ name: "a.pdf", type: "application/pdf", size: 10, handle: new Blob(["%PDF"], { type: "application/pdf" }) }]);
    vi.useRealTimers();
    expect(heard).toHaveBeenCalled();
  });
});

describe("«O QR da AT manda» no ecrã (2026-12-05)", () => {
  it("«É fatura — ler com IA» → POST read-with-ai; «Ler linhas» → POST read-lines e volta a ler a fatura", async () => {
    routeGets([dto({ status: "draft_ai" })]);
    api.apiPost.mockResolvedValue({});
    const src = new HttpLiveFinanceSource();
    vi.useFakeTimers();
    await new HttpLiveIntakeAdapter(src).readWithAi("doc-9");
    vi.useRealTimers();
    expect(api.apiPost).toHaveBeenCalledWith("/api/invoices/inbox/doc-9/read-with-ai", {});
    const fresh = await new HttpLiveInvoiceApiAdapter(src).readLines("i1");
    expect(api.apiPost).toHaveBeenCalledWith("/api/invoices/i1/read-lines", {});
    expect(fresh.id).toBe("i1");
  });
});

describe("«Linhas por ler» em segundo plano (2026-12-06)", () => {
  const doc = (over: Record<string, unknown>) => ({ id: "d1", channel: "upload", filename: "makro.pdf", status: "ready", retrying: false, attempts: 1, invoiceId: "i1", autoConfirmed: false, message: null, receivedAt: "2026-12-06T10:00:00Z", ...over });

  it("recarrega as faturas quando o documento fica lido e de novo quando as linhas chegam; depois para", async () => {
    const answers = [
      { recent: [doc({ status: "reading" })] },
      { recent: [doc({ linesPending: true })] },
      { recent: [doc({ linesPending: true })] },
      { recent: [doc({})] },
    ];
    let calls = 0;
    api.apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/invoices/inbox") return answers[Math.min(calls++, answers.length - 1)];
      throw new Error(`GET inesperado ${path}`);
    });
    const src = new HttpLiveFinanceSource();
    const invalidate = vi.spyOn(src, "invalidate").mockImplementation(() => undefined);
    vi.useFakeTimers();
    try {
      const intake = new HttpLiveIntakeAdapter(src);
      const first = await intake.list();
      expect(first[0]!.status).toBe("reading");
      await vi.advanceTimersByTimeAsync(4000); // lida pelo QR, linhas por ler
      const afterRead = invalidate.mock.calls.length;
      expect(afterRead).toBeGreaterThanOrEqual(1);
      await vi.advanceTimersByTimeAsync(4000); // ainda por ler: nada de novo
      expect(invalidate.mock.calls.length).toBe(afterRead);
      await vi.advanceTimersByTimeAsync(4000); // linhas chegaram
      expect(invalidate.mock.calls.length).toBe(afterRead + 1);
      const asked = calls;
      await vi.advanceTimersByTimeAsync(12_000); // já não pergunta
      expect(calls).toBe(asked);
    } finally {
      vi.useRealTimers();
    }
  });

  it("o documento traz a marca para o ecrã", async () => {
    api.apiGet.mockResolvedValue({ recent: [doc({ linesPending: true })] });
    vi.useFakeTimers();
    try {
      const [d] = await new HttpLiveIntakeAdapter(new HttpLiveFinanceSource()).list();
      expect(d).toMatchObject({ status: "ready", linesPending: true });
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  });
});

describe("«Tentar agora» na fila (2026-12-14)", () => {
  const doc = (over: Record<string, unknown>) => ({ id: "d1", channel: "photo", filename: "talao.jpg", status: "read_error", retrying: true, nextAttemptAt: "2026-12-14T10:10:00Z", attempts: 3, invoiceId: null, autoConfirmed: false, message: "A leitura pela IA está indisponível.", receivedAt: "2026-12-13T22:26:00Z", ...over });

  it("falha que ainda vai tentar sozinha: «a ler» com a hora da próxima tentativa; falha final sem hora", async () => {
    api.apiGet.mockResolvedValue({ recent: [doc({}), doc({ id: "d2", retrying: false, nextAttemptAt: null })] });
    vi.useFakeTimers();
    try {
      const [a, b] = await new HttpLiveIntakeAdapter(new HttpLiveFinanceSource()).list();
      expect(a).toMatchObject({ status: "reading", nextAttemptAt: "2026-12-14T10:10:00Z" });
      expect(b).toMatchObject({ status: "read_error", nextAttemptAt: null });
    } finally {
      vi.clearAllTimers();
      vi.useRealTimers();
    }
  });
});

describe("«Cancelar» um documento da fila (2026-12-14)", () => {
  it("pede DELETE à fila e passa a mensagem exata do servidor quando recusa", async () => {
    api.apiDeleteNoContent.mockResolvedValueOnce(undefined);
    const intake = new HttpLiveIntakeAdapter(new HttpLiveFinanceSource());
    await intake.cancel("doc 1");
    expect(api.apiDeleteNoContent).toHaveBeenCalledWith("/api/invoices/inbox/doc%201");
    api.apiDeleteNoContent.mockRejectedValueOnce(new ApiError("Este documento já foi lido e está nas faturas: abra-o em «Por rever» para o apagar.", 409));
    await expect(intake.cancel("doc-2")).rejects.toThrow("já foi lido e está nas faturas");
  });
});

describe("Apagar um rascunho (2026-12-06)", () => {
  it("DELETE com o motivo; o Stock pede confirmação → erro próprio e repete com a confirmação; já apagada → nada", async () => {
    routeGets([dto({ status: "draft_ai" })]);
    const adapter = new HttpLiveInvoiceApiAdapter(new HttpLiveFinanceSource());
    api.apiDeleteNoContent.mockResolvedValueOnce(undefined);
    await adapter.deleteDraft("i1", { reason: "Fatura repetida" });
    expect(api.apiDeleteNoContent).toHaveBeenLastCalledWith("/api/invoices/i1?reason=Fatura+repetida");

    api.apiDeleteNoContent.mockRejectedValueOnce(new ApiError("Há uma revisão de stock", 409, { requiresConfirmation: true }));
    await expect(adapter.deleteDraft("i1", { reason: null })).rejects.toBeInstanceOf(StockReviewRemovalRequiredError);
    api.apiDeleteNoContent.mockResolvedValueOnce(undefined);
    await adapter.deleteDraft("i1", { reason: null, confirmRemoveStockReview: true });
    expect(api.apiDeleteNoContent).toHaveBeenLastCalledWith("/api/invoices/i1?confirmRemoveStockReview=true");

    api.apiDeleteNoContent.mockRejectedValueOnce(new ApiError("Fatura não encontrada", 404));
    await expect(adapter.deleteDraft("i1", { reason: null })).resolves.toBeUndefined();
  });

  it("duas faturas com o mesmo fornecedor e número chegam ligadas uma à outra", async () => {
    routeGets([dto({ id: "i1", status: "draft_ai" }), dto({ id: "i2", status: "draft_ai", createdAt: "2026-11-11T09:00:00Z" })]);
    const list = await new HttpLiveInvoiceApiAdapter(new HttpLiveFinanceSource()).list();
    expect(list.map((i) => [i.id, i.duplicateOf])).toEqual([["i1", "i2"], ["i2", "i1"]]);
  });
});

describe("Confirmar num lote (2026-12-06)", () => {
  it("refresh:false → só o POST /confirm, sem voltar a ler tudo; refresh() relê na vez seguinte", async () => {
    routeGets([dto({ status: "draft_ai" })]);
    api.apiPost.mockResolvedValue({});
    const src = new HttpLiveFinanceSource();
    const adapter = new HttpLiveInvoiceApiAdapter(src);
    const [inv] = await adapter.list();
    const gets = api.apiGet.mock.calls.length;
    const out = await adapter.confirm(inv!, { refresh: false });
    expect(api.apiPost).toHaveBeenCalledWith("/api/invoices/i1/confirm", expect.objectContaining({ supplierId: "s1" }));
    expect(out.reviewStatus).toBe("confirmed");
    expect(api.apiGet.mock.calls.slice(gets).some(([p]) => p === "/api/invoices" || String(p).endsWith("/history"))).toBe(false);
    adapter.refresh();
    await adapter.list();
    expect(api.apiGet.mock.calls.some(([p], k) => k >= gets && p === "/api/invoices")).toBe(true);
  });
});

describe("Lista rápida (2026-12-06)", () => {
  function routeReconciled() {
    api.apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/invoices") return [dto({ id: "i1" })];
      if (path === "/api/invoices/lines") return [];
      if (path.startsWith("/api/financial-base/cost-center-groups")) return [];
      if (path.startsWith("/api/financial-base/cost-center-categories")) return [];
      if (path.startsWith("/api/financial-base/suppliers")) return [];
      if (path.startsWith("/api/invoices/email-intake")) return null;
      if (path.startsWith("/api/bank-statements/invoices/open-balances")) return { i1: 2_300 }; // 100,00 € conciliados
      if (path.endsWith("/movements")) return [{ movementId: "m1", bookingDate: "2026-11-12", description: "TRF FORNECEDOR", allocatedAmountCents: 10_000 }];
      if (path.endsWith("/history")) return [];
      throw new Error(`GET inesperado ${path}`);
    });
  }

  it("a lista não pede os movimentos do banco; a ficha (get) pede-os só dessa fatura", async () => {
    routeReconciled();
    const adapter = new HttpLiveInvoiceApiAdapter(new HttpLiveFinanceSource());
    const [inv] = await adapter.list();
    expect(inv!.bankMatchedCents).toBe(10_000);
    expect(api.apiGet.mock.calls.some(([p]) => String(p).endsWith("/movements"))).toBe(false);
    const detail = await adapter.get("i1");
    expect(api.apiGet).toHaveBeenCalledWith("/api/bank-statements/invoices/i1/movements");
    expect(detail!.bankMovements).toEqual([{ date: "2026-11-12", account: "Banco", description: "TRF FORNECEDOR", amountCents: 10_000 }]);
  });

  it("revalidate: mostra o que tinha até chegar a leitura nova, depois troca e avisa", async () => {
    routeReconciled();
    const src = new HttpLiveFinanceSource();
    const adapter = new HttpLiveInvoiceApiAdapter(src);
    await adapter.list();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const original = api.apiGet.getMockImplementation()!;
    api.apiGet.mockImplementation(async (path: string) => {
      if (path === "/api/invoices") {
        await gate;
        return [dto({ id: "i1", supplierName: "Nome Novo" })];
      }
      return original(path);
    });
    let notified = 0;
    src.subscribe(() => notified++);
    src.revalidate();
    expect((await adapter.list())[0]!.supplier.name).toBe("Fornecedor Exemplo");
    release();
    await vi.waitFor(() => expect(notified).toBe(1));
    expect((await adapter.list())[0]!.supplier.name).toBe("Nome Novo");
  });
});

describe("Linha → pedido (o servidor recalcula pelo preço sem IVA × quantidade)", () => {
  const base = { id: "l1", description: "Consumo de água", categoryId: "c1" };
  it("preço sem IVA coerente com o total → vai tal como está", () => {
    expect(toPayloadLine({ ...base, quantity: 9, unitCents: 192, vatRate: 6, totalCents: 1_836 })).toEqual({ description: "Consumo de água", quantity: 9, unitCostWithoutVat: 192, vatRate: 6, vatAmount: 108, totalWithVat: 1_836, costCenterCategoryId: "c1" });
  });
  it("valor da linha mudado no ecrã (preço = total com IVA) → preço sem IVA tirado do total, com 6 casas", () => {
    const p = toPayloadLine({ ...base, quantity: 9, unitCents: 1_836, vatRate: 6, totalCents: 1_836, valueEdited: true });
    expect(p).toMatchObject({ quantity: 9, unitCostWithoutVat: 192, unitPriceText: "1,924444", vatAmount: 104, totalWithVat: 1_836 });
    expect(Math.round(9 * 1.924444 * 100)).toBe(1_732);
  });
  it("quantidade 1 com o total com IVA no preço → não cobra o IVA duas vezes", () => {
    expect(toPayloadLine({ ...base, quantity: 1, unitCents: 1_230, vatRate: 23, totalCents: 1_230, valueEdited: true })).toMatchObject({ unitCostWithoutVat: 1_000, unitPriceText: "10,000000", vatAmount: 230 });
  });
  it("linha com desconto (3 × 37,17 € − 53,67 €; total 71,15 €) vinda do servidor → vai tal como está (o servidor recalcula com o desconto)", () => {
    const p = toPayloadLine({ ...base, quantity: 3, unitCents: 3_717, vatRate: 23, totalCents: 7_115 });
    expect(p).toMatchObject({ quantity: 3, unitCostWithoutVat: 3_717, totalWithVat: 7_115 });
    expect(p).not.toHaveProperty("unitPriceText");
  });
  it("sem IVA (0%), preço igual ao total → vai tal como está", () => {
    expect(toPayloadLine({ ...base, quantity: 1, unitCents: 2_267, vatRate: 0, totalCents: 2_267 })).toMatchObject({ unitCostWithoutVat: 2_267, vatAmount: 0 });
  });
});

describe("F6 — uma área em falha não derruba as Faturas", () => {
  it("Bancos sem resposta: as faturas carregam e fica o aviso com a mensagem exata", async () => {
    routeGets([dto()]);
    const base = api.apiGet.getMockImplementation()!;
    api.apiGet.mockImplementation(async (path: string) => {
      if (path.startsWith("/api/bank-statements/invoices/open-balances")) throw new Error("Bancos indisponível (503)");
      return base(path);
    });
    const adapter = new HttpLiveInvoiceApiAdapter(new HttpLiveFinanceSource());
    expect((await adapter.list()).map((i) => i.id)).toEqual(["i1"]);
    expect(await adapter.warnings()).toEqual([expect.stringContaining("Bancos indisponível (503)")]);
  });

  it("uma leitura falhada não fica guardada: a seguinte volta a tentar", async () => {
    api.apiGet.mockRejectedValueOnce(new Error("Sem rede"));
    routeGets([dto()]);
    api.apiGet.mockRejectedValueOnce(new Error("Sem rede"));
    const src = new HttpLiveFinanceSource();
    await expect(src.invoices()).rejects.toThrow("Sem rede");
    expect((await src.invoices()).map((i) => i.id)).toEqual(["i1"]);
  });
});
