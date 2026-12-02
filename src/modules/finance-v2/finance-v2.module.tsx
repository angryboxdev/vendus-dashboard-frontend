import { createContext, useContext, useState, type ReactNode } from "react";
import { InMemoryDocumentIntakeAdapter, InMemoryFinanceSettingsAdapter, InMemoryFinanceStore, InMemoryInvoiceApiAdapter } from "./adapters/out/in-memory-finance.adapters.ts";
import { DEMO_EMAIL_FILES } from "./adapters/out/fake-data.ts";
import { ListReceivedDocumentsUseCase, RetryReadingUseCase, StartManualEntryUseCase, SubmitDocumentsUseCase } from "./application/use-cases/intake.use-cases.ts";
import { ConfirmInvoiceUseCase, GetInvoiceUseCase, ListInvoicesUseCase, ListReferenceDataUseCase, OpenDocumentUseCase, RegisterPaymentUseCase, SaveInvoiceDraftUseCase } from "./application/use-cases/invoice.use-cases.ts";
import { GetFinanceSettingsUseCase, UpdateFinanceSettingsUseCase } from "./application/use-cases/settings.use-cases.ts";
import type {
  ConfirmInvoicePort,
  GetFinanceSettingsPort,
  GetInvoicePort,
  ListInvoicesPort,
  ListReceivedDocumentsPort,
  ListReferenceDataPort,
  OpenDocumentPort,
  RegisterPaymentPort,
  RetryReadingPort,
  SaveInvoiceDraftPort,
  StartManualEntryPort,
  SubmitDocumentsPort,
  UpdateFinanceSettingsPort,
} from "./domain/ports/in/finance.ports.ts";
import type { IncomingFile } from "./domain/ports/out/document-intake.port.ts";

export interface FinanceV2Module {
  submitDocuments: SubmitDocumentsPort;
  listReceivedDocuments: ListReceivedDocumentsPort;
  retryReading: RetryReadingPort;
  startManualEntry: StartManualEntryPort;
  listInvoices: ListInvoicesPort;
  getInvoice: GetInvoicePort;
  saveInvoiceDraft: SaveInvoiceDraftPort;
  confirmInvoice: ConfirmInvoicePort;
  listReferenceData: ListReferenceDataPort;
  registerPayment: RegisterPaymentPort;
  openDocument: OpenDocumentPort;
  getSettings: GetFinanceSettingsPort;
  updateSettings: UpdateFinanceSettingsPort;
  /** Avisa quando os dados mudaram (fila, faturas, configurações). */
  subscribe: (listener: () => void) => () => void;
}

/** Ficheiro do browser → object URL para pré-visualizar na revisão (só no adapter de memória). */
function previewUrl(file: IncomingFile): string | null {
  return file.handle instanceof Blob ? URL.createObjectURL(file.handle) : null;
}

/**
 * Composition root do PROTÓTIPO: tudo ligado ao «servidor» em memória com dados fictícios
 * (Q1: fakes primeiro). Para ligar o backend real, troca-se só o store/adapters aqui, página a página.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function buildFinanceV2Module(store = new InMemoryFinanceStore({}, previewUrl)): FinanceV2Module {
  const intake = new InMemoryDocumentIntakeAdapter(store);
  const api = new InMemoryInvoiceApiAdapter(store);
  const settings = new InMemoryFinanceSettingsAdapter(store);
  return {
    submitDocuments: new SubmitDocumentsUseCase(intake),
    listReceivedDocuments: new ListReceivedDocumentsUseCase(intake),
    retryReading: new RetryReadingUseCase(intake),
    startManualEntry: new StartManualEntryUseCase(intake),
    listInvoices: new ListInvoicesUseCase(api),
    getInvoice: new GetInvoiceUseCase(api),
    saveInvoiceDraft: new SaveInvoiceDraftUseCase(api),
    confirmInvoice: new ConfirmInvoiceUseCase(api),
    listReferenceData: new ListReferenceDataUseCase(api),
    registerPayment: new RegisterPaymentUseCase(api, () => new Date().toISOString().slice(0, 10)),
    openDocument: new OpenDocumentUseCase(api),
    getSettings: new GetFinanceSettingsUseCase(settings),
    updateSettings: new UpdateFinanceSettingsUseCase(settings),
    subscribe: (listener) => store.subscribe(listener),
  };
}

/** Uma instância por sessão da app: a fila sobrevive à navegação entre páginas. */
let sessionModule: FinanceV2Module | null = null;
function sessionFinanceModule(): FinanceV2Module {
  if (!sessionModule) {
    const store = new InMemoryFinanceStore({}, previewUrl);
    sessionModule = buildFinanceV2Module(store);
    // Demonstração: uma fatura «chega por email» 15 s depois de abrir o protótipo.
    setTimeout(() => DEMO_EMAIL_FILES.forEach((f) => store.simulateEmailArrival(f)), 15_000);
  }
  return sessionModule;
}

const FinanceV2Context = createContext<FinanceV2Module | null>(null);

export function FinanceV2Provider({ children, module: injected }: { children: ReactNode; module?: FinanceV2Module }) {
  const [value] = useState<FinanceV2Module>(() => injected ?? sessionFinanceModule());
  return <FinanceV2Context.Provider value={value}>{children}</FinanceV2Context.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useFinanceV2Module(): FinanceV2Module {
  const ctx = useContext(FinanceV2Context);
  if (!ctx) throw new Error("useFinanceV2Module must be used inside FinanceV2Provider");
  return ctx;
}
