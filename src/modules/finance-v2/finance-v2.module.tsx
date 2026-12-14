import { BrowserPhotoToolsAdapter, NoPhotoToolsAdapter } from "./adapters/out/browser-photo-tools.adapter.ts";
import { CheckPhotoUseCase } from "./application/use-cases/photo.use-cases.ts";
import { HttpRecurrencesAdapter } from "./adapters/out/http-recurrences.adapter.ts";
import { InMemoryRecurrencesAdapter } from "./adapters/out/in-memory-recurrences.adapter.ts";
import { GetRecurrenceHistoryUseCase, ChangeRecurrenceStatusUseCase, GetRecurrenceMonthUseCase, LinkOccurrenceInvoiceUseCase, ListRecurrenceEmployeesUseCase, ListRecurrencesUseCase, SaveRecurrenceUseCase } from "./application/use-cases/recurrence.use-cases.ts";
import type { RecurrencesPort } from "./domain/ports/out/recurrences.port.ts";
import { FakeHolidaysAdapter, HttpHolidaysAdapter } from "./adapters/out/http-holidays.adapter.ts";
import { ListHolidaysUseCase } from "./application/use-cases/holiday.use-cases.ts";
import type { HolidaysPort } from "./domain/ports/out/holidays.port.ts";
import { createContext, useContext, useState, type ReactNode } from "react";
import { InMemoryBankSuggestionsAdapter, InMemoryCategoryCatalogAdapter, InMemoryPayablesAdapter, InMemoryDocumentIntakeAdapter, InMemoryFinanceSettingsAdapter, InMemoryFinanceStore, InMemoryInvoiceApiAdapter } from "./adapters/out/in-memory-finance.adapters.ts";
import { DEMO_EMAIL_FILES } from "./adapters/out/fake-data.ts";
import { HttpReadOnlyBankSuggestionsAdapter, HttpReadOnlyCategoryCatalogAdapter, HttpReadOnlyPayablesAdapter, HttpReadOnlyFinanceSource, HttpReadOnlyIntakeAdapter, HttpReadOnlyInvoiceApiAdapter, HttpReadOnlySettingsAdapter } from "./adapters/out/http-readonly-finance.adapters.ts";
import type { DocumentIntakePort } from "./domain/ports/out/document-intake.port.ts";
import type { InvoiceApiPort } from "./domain/ports/out/invoice-api.port.ts";
import type { FinanceSettingsPort } from "./domain/ports/out/finance-settings.port.ts";
import type { CategoryCatalogPort } from "./domain/ports/out/category-catalog.port.ts";
import type { PayablesPort } from "./domain/ports/out/payables.port.ts";
import type { BankSuggestionsPort } from "./domain/ports/out/bank-suggestions.port.ts";
import { ConfirmBankSuggestionUseCase, GetBankSuggestionsUseCase, GetPendingBankConfirmationsUseCase } from "./application/use-cases/bank-suggestions.use-cases.ts";
import {
  CancelObligationUseCase,
  CreateCommitmentUseCase,
  DismissSuggestionUseCase,
  LinkInvoiceToObligationUseCase,
  ListPayablesUseCase,
  RegisterBatchPaymentUseCase,
  SetInvoiceDueDateUseCase,
} from "./application/use-cases/payables.use-cases.ts";
import { GetCategoryCatalogUseCase, RemoveSubcategoryUseCase, SaveCategoryGroupUseCase, SaveSubcategoryUseCase } from "./application/use-cases/category-catalog.use-cases.ts";
import { CancelReadingUseCase, ListReceivedDocumentsUseCase, ReadWithAiUseCase, RetryReadingUseCase, StartManualEntryUseCase, SubmitDocumentsUseCase } from "./application/use-cases/intake.use-cases.ts";
import { BatchConfirmUseCase, ConfirmInvoiceUseCase, DeleteDraftInvoiceUseCase, ReadInvoiceLinesUseCase, SuggestCategoriesUseCase, GetInvoiceUseCase, GetDataWarningsUseCase,
  ListInvoicesUseCase, ListReferenceDataUseCase, OpenDocumentUseCase, RegisterPaymentUseCase, SaveInvoiceDraftUseCase } from "./application/use-cases/invoice.use-cases.ts";
import { GetFinanceSettingsUseCase, UpdateFinanceSettingsUseCase } from "./application/use-cases/settings.use-cases.ts";
import type {
  ConfirmBankSuggestionPort,
  GetBankSuggestionsPort,
  GetPendingBankConfirmationsPort,
  ConfirmInvoicePort,
  CancelObligationPort,
  CreateCommitmentPort,
  DismissSuggestionPort,
  GetCategoryCatalogPort,
  LinkInvoiceToObligationPort,
  ListPayablesPort,
  RegisterBatchPaymentPort,
  SetInvoiceDueDatePort,
  GetFinanceSettingsPort,
  RemoveSubcategoryPort,
  SaveCategoryGroupPort,
  SaveSubcategoryPort,
  GetInvoicePort,
  GetDataWarningsPort,
  ListInvoicesPort,
  ListReceivedDocumentsPort,
  ListReferenceDataPort,
  OpenDocumentPort,
  RegisterPaymentPort,
  RetryReadingPort,
  CancelReadingPort,
  ReadWithAiPort,
  ReadInvoiceLinesPort,
  SuggestCategoriesPort,
  DeleteDraftInvoicePort,
  BatchConfirmPort,
  ListHolidaysPort,
  GetRecurrenceMonthPort,
  ListRecurrencesPort,
  LinkOccurrenceInvoicePort,
  SaveRecurrencePort,
  ChangeRecurrenceStatusPort,
  ListRecurrenceEmployeesPort,
  GetRecurrenceHistoryPort,
  SaveInvoiceDraftPort,
  StartManualEntryPort,
  SubmitDocumentsPort,
  CheckPhotoPort,
  UpdateFinanceSettingsPort,
} from "./domain/ports/in/finance.ports.ts";
import type { IncomingFile } from "./domain/ports/out/document-intake.port.ts";
import { LIVE_PATHS, PROTOTYPE_PATHS, type FinancePaths } from "./adapters/in/routes.ts";
import { HttpLiveBankSuggestionsAdapter, HttpLivePayablesAdapter, HttpLiveFinanceSource, HttpLiveIntakeAdapter, HttpLiveInvoiceApiAdapter, HttpLiveSettingsAdapter, HttpScreenSwitchAdapter } from "./adapters/out/http-live-finance.adapters.ts";
import { GetScreenSwitchUseCase, SetScreenSwitchUseCase } from "./application/use-cases/screen-switch.use-cases.ts";
import type { GetScreenSwitchPort, SetScreenSwitchPort } from "./domain/ports/in/finance.ports.ts";

/**
 * `fake`: «servidor» em memória. `real`: API do backend, só de leitura (alterações ficam no browser).
 * `live`: o ecrã de Faturas a sério (fase 4) — lê e grava na API, em /financial/invoices.
 */
export type DataMode = "fake" | "real" | "live";

export interface FinanceV2Module {
  dataMode: DataMode;
  /** Ecrã a sério: volta a ler em segundo plano sem esvaziar (ao voltar a Faturas com o ecrã guardado). */
  revalidate?: () => void;
  /** Onde vivem as páginas (protótipo ou ecrã a sério). */
  paths: FinancePaths;
  submitDocuments: SubmitDocumentsPort;
  /** Fotografia: formato aceite + QR da AT lido no telemóvel antes de enviar (2026-12-13). */
  checkPhoto: CheckPhotoPort;
  listReceivedDocuments: ListReceivedDocumentsPort;
  retryReading: RetryReadingPort;
  cancelReading: CancelReadingPort;
  readWithAi: ReadWithAiPort;
  readInvoiceLines: ReadInvoiceLinesPort;
  suggestCategories: SuggestCategoriesPort;
  deleteDraftInvoice: DeleteDraftInvoicePort;
  batchConfirm: BatchConfirmPort;
  listHolidays: ListHolidaysPort;
  getRecurrenceMonth: GetRecurrenceMonthPort;
  listRecurrences: ListRecurrencesPort;
  linkOccurrenceInvoice: LinkOccurrenceInvoicePort;
  saveRecurrence: SaveRecurrencePort;
  changeRecurrenceStatus: ChangeRecurrenceStatusPort;
  listRecurrenceEmployees: ListRecurrenceEmployeesPort;
  getRecurrenceHistory: GetRecurrenceHistoryPort;
  /** Ouvir as recorrências (associar fatura, dados relidos). */
  subscribeRecurrences: (listener: () => void) => () => void;
  startManualEntry: StartManualEntryPort;
  listInvoices: ListInvoicesPort;
  getDataWarnings: GetDataWarningsPort;
  getInvoice: GetInvoicePort;
  saveInvoiceDraft: SaveInvoiceDraftPort;
  confirmInvoice: ConfirmInvoicePort;
  listReferenceData: ListReferenceDataPort;
  registerPayment: RegisterPaymentPort;
  openDocument: OpenDocumentPort;
  getSettings: GetFinanceSettingsPort;
  updateSettings: UpdateFinanceSettingsPort;
  getCategoryCatalog: GetCategoryCatalogPort;
  saveCategoryGroup: SaveCategoryGroupPort;
  saveSubcategory: SaveSubcategoryPort;
  removeSubcategory: RemoveSubcategoryPort;
  listPayables: ListPayablesPort;
  registerBatchPayment: RegisterBatchPaymentPort;
  createCommitment: CreateCommitmentPort;
  cancelObligation: CancelObligationPort;
  linkInvoiceToObligation: LinkInvoiceToObligationPort;
  dismissSuggestion: DismissSuggestionPort;
  setInvoiceDueDate: SetInvoiceDueDatePort;
  getBankSuggestions: GetBankSuggestionsPort;
  confirmBankSuggestion: ConfirmBankSuggestionPort;
  getPendingBankConfirmations: GetPendingBankConfirmationsPort;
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
  return compose("fake", new InMemoryDocumentIntakeAdapter(store), new InMemoryInvoiceApiAdapter(store), new InMemoryFinanceSettingsAdapter(store), new InMemoryCategoryCatalogAdapter(store), new InMemoryPayablesAdapter(store), new InMemoryBankSuggestionsAdapter(store, today), new FakeHolidaysAdapter(), new InMemoryRecurrencesAdapter(store, today), (l) => store.subscribe(l));
}

/** Dados reais do mês de referência (novembro de 2026), só de leitura. */
// eslint-disable-next-line react-refresh/only-export-components
export function buildRealFinanceV2Module(from = "2026-11-01", to = "2026-11-30"): FinanceV2Module {
  const src = new HttpReadOnlyFinanceSource(from, to);
  return compose("real", new HttpReadOnlyIntakeAdapter(src), new HttpReadOnlyInvoiceApiAdapter(src), new HttpReadOnlySettingsAdapter(src), new HttpReadOnlyCategoryCatalogAdapter(src), new HttpReadOnlyPayablesAdapter(src), new HttpReadOnlyBankSuggestionsAdapter(src), new HttpHolidaysAdapter(), new HttpRecurrencesAdapter(src), (l) => src.subscribe(l));
}

/**
 * Ecrã de Faturas a sério (fase 4): lê e grava na API. «A pagar» e Categorias continuam só de leitura
 * aqui (planos à parte); as obrigações sem fatura não entram.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function buildLiveFinanceV2Module(): FinanceV2Module {
  const src = new HttpLiveFinanceSource();
  const intake = new HttpLiveIntakeAdapter(src);
  // A UI ouve a fila (a ler / lida) E as faturas: o subscribe da fila já inclui o das faturas.
  return { ...compose("live", intake, new HttpLiveInvoiceApiAdapter(src), new HttpLiveSettingsAdapter(), new HttpReadOnlyCategoryCatalogAdapter(src), new HttpLivePayablesAdapter(src, today), new HttpLiveBankSuggestionsAdapter(src), new HttpHolidaysAdapter(), new HttpRecurrencesAdapter(src), (l) => intake.subscribe(l), LIVE_PATHS), checkPhoto: new CheckPhotoUseCase(new BrowserPhotoToolsAdapter()), revalidate: () => src.revalidate() };
}

/** Interruptor do novo ecrã por empresa (piloto): lido antes de montar o ecrã. */
// eslint-disable-next-line react-refresh/only-export-components
export function buildScreenSwitch(): { get: GetScreenSwitchPort; set: SetScreenSwitchPort } {
  const port = new HttpScreenSwitchAdapter();
  return { get: new GetScreenSwitchUseCase(port), set: new SetScreenSwitchUseCase(port) };
}

/** Hoje, na data local (a mesma que o ecrã usa). */
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function compose(dataMode: DataMode, intake: DocumentIntakePort, api: InvoiceApiPort, settings: FinanceSettingsPort, catalog: CategoryCatalogPort, payables: PayablesPort, bank: BankSuggestionsPort, holidays: HolidaysPort, recurrences: RecurrencesPort, subscribe: (l: () => void) => () => void, paths: FinancePaths = PROTOTYPE_PATHS): FinanceV2Module {
  return {
    dataMode,
    paths,
    submitDocuments: new SubmitDocumentsUseCase(intake),
    checkPhoto: new CheckPhotoUseCase(new NoPhotoToolsAdapter()),
    listReceivedDocuments: new ListReceivedDocumentsUseCase(intake),
    retryReading: new RetryReadingUseCase(intake),
    cancelReading: new CancelReadingUseCase(intake),
    readWithAi: new ReadWithAiUseCase(intake),
    readInvoiceLines: new ReadInvoiceLinesUseCase(api),
    suggestCategories: new SuggestCategoriesUseCase(api),
    deleteDraftInvoice: new DeleteDraftInvoiceUseCase(api),
    startManualEntry: new StartManualEntryUseCase(intake),
    listInvoices: new ListInvoicesUseCase(api),
    getDataWarnings: new GetDataWarningsUseCase(api),
    getInvoice: new GetInvoiceUseCase(api),
    saveInvoiceDraft: new SaveInvoiceDraftUseCase(api),
    confirmInvoice: new ConfirmInvoiceUseCase(api),
    batchConfirm: new BatchConfirmUseCase(api, new ConfirmInvoiceUseCase(api)),
    listHolidays: new ListHolidaysUseCase(holidays),
    getRecurrenceMonth: new GetRecurrenceMonthUseCase(recurrences, api, today),
    listRecurrences: new ListRecurrencesUseCase(recurrences),
    linkOccurrenceInvoice: new LinkOccurrenceInvoiceUseCase(recurrences),
    saveRecurrence: new SaveRecurrenceUseCase(recurrences),
    changeRecurrenceStatus: new ChangeRecurrenceStatusUseCase(recurrences),
    listRecurrenceEmployees: new ListRecurrenceEmployeesUseCase(recurrences),
    getRecurrenceHistory: new GetRecurrenceHistoryUseCase(recurrences),
    subscribeRecurrences: (l) => recurrences.subscribe(l),
    listReferenceData: new ListReferenceDataUseCase(api),
    registerPayment: new RegisterPaymentUseCase(api, () => new Date().toISOString().slice(0, 10)),
    openDocument: new OpenDocumentUseCase(api),
    getSettings: new GetFinanceSettingsUseCase(settings),
    updateSettings: new UpdateFinanceSettingsUseCase(settings),
    getCategoryCatalog: new GetCategoryCatalogUseCase(catalog),
    saveCategoryGroup: new SaveCategoryGroupUseCase(catalog),
    saveSubcategory: new SaveSubcategoryUseCase(catalog),
    removeSubcategory: new RemoveSubcategoryUseCase(catalog),
    listPayables: new ListPayablesUseCase(api, payables, today),
    registerBatchPayment: new RegisterBatchPaymentUseCase(api, payables, today),
    createCommitment: new CreateCommitmentUseCase(payables),
    cancelObligation: new CancelObligationUseCase(payables, today),
    linkInvoiceToObligation: new LinkInvoiceToObligationUseCase(payables),
    dismissSuggestion: new DismissSuggestionUseCase(payables),
    setInvoiceDueDate: new SetInvoiceDueDateUseCase(payables),
    getBankSuggestions: new GetBankSuggestionsUseCase(api, bank, today),
    confirmBankSuggestion: new ConfirmBankSuggestionUseCase(api, bank, today),
    getPendingBankConfirmations: new GetPendingBankConfirmationsUseCase(bank),
    subscribe,
  };
}

/** Uma instância por sessão da app: a fila sobrevive à navegação entre páginas. */
const MODE_KEY = "finance-v2.dataMode";
// eslint-disable-next-line react-refresh/only-export-components
export function storedDataMode(): DataMode {
  try {
    return sessionStorage.getItem(MODE_KEY) === "real" ? "real" : "fake";
  } catch {
    return "fake";
  }
}
/** Muda o modo de dados e recarrega (o módulo é montado uma vez por sessão). */
// eslint-disable-next-line react-refresh/only-export-components
export function switchDataMode(mode: DataMode): void {
  try {
    sessionStorage.setItem(MODE_KEY, mode);
    // Dados reais: o mês de referência é novembro.
    if (mode === "real") sessionStorage.setItem("finance-v2.period", JSON.stringify({ kind: "month", year: 2026, index: 11 }));
  } catch {
    /* sem armazenamento */
  }
  window.location.reload();
}

let sessionModule: FinanceV2Module | null = null;
function sessionFinanceModule(): FinanceV2Module {
  if (!sessionModule && storedDataMode() === "real") sessionModule = buildRealFinanceV2Module();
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
