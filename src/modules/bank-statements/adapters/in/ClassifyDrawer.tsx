import { useState, useRef, useEffect, useMemo } from "react";
import { NumericInput } from "../../../../components/NumericInput.tsx";
import { createPortal } from "react-dom";
import { Link, useParams } from "react-router-dom";
import { awaitingPaymentMatch, isStrongCandidate } from "../../domain/services/suggestions.ts";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import {
  canBeRecurring,
  recurringMatchPreview,
  suggestedRuleName,
  type RecurringRuleDraft,
} from "../../domain/services/recurring-rule.ts";
import { useBankStatementsModule } from "../../bank-statements.module.tsx";
import { useFinancialBaseModule } from "../../../financial-base/financial-base.module.tsx";
import { useInvoicesModule } from "../../../invoices/invoices.module.tsx";
import { usePayableRecurrencesModule } from "../../../payable-recurrences/payable-recurrences.module.tsx";
import { useRuleRecurrences, paymentPeriodHint } from "./useRuleRecurrences.ts";
import { ApiError } from "../../../../lib/api.ts";
import type {
  CostCenterGroup,
  CostCenterCategory,
} from "../../../financial-base/domain/entities/cost-center.ts";
import type { Supplier } from "../../../financial-base/domain/entities/supplier.ts";
import type { InvoiceDTO } from "../../../invoices/domain/entities/invoice.ts";
import {
  type BankMovementDTO,
  type ClassifyMovementPayload,
  type ConfirmGroupedSettlementResult,
  type GroupedEntityLinkInput,
  type GroupedSettlementConflictDTO,
  type GroupedSettlementDocDTO,
  type JustificationType,
  type MovementCandidateDTO,
  type OccurrenceCandidateDTO,
  type ReconciliationStatus,
  RECONCILIATION_STATUS_LABELS,
  JUSTIFICATION_TYPE_LABELS,
} from "../../domain/entities/bank-statement.ts";
import {
  DocumentTypeTag,
  GroupedSettlementSuggestions,
  ManualMultiSelectSearch,
  StaleDocumentsModal,
} from "./GroupedSettlementSection.tsx";

function isVersionConflict(e: unknown): e is ApiError {
  return e instanceof ApiError && e.status === 409;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function fromCents(n: number): string {
  return (n / 100).toLocaleString("pt-PT", { style: "currency", currency: "EUR" });
}

function formatDate(s: string): string {
  if (!s) return "—";
  const parts = s.slice(0, 10).split("-");
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

// ── Badges ────────────────────────────────────────────────────────────────────

const STATUS_COLORS: Record<ReconciliationStatus, string> = {
  conciliado_com_fatura: "bg-emerald-50 text-emerald-700",
  conciliado_parcial: "bg-yellow-50 text-yellow-700",
  conciliado_sem_fatura: "bg-teal-50 text-teal-700",
  justificado: "bg-sky-50 text-sky-700",
  sugestao: "bg-blue-50 text-blue-700",
  pendente_de_documento: "bg-amber-50 text-amber-700",
  saida_nao_justificada: "bg-red-50 text-red-700",
  transferencia_interna: "bg-violet-50 text-violet-700",
  divergente: "bg-orange-50 text-orange-700",
  ignorado_com_motivo: "bg-stone-100 text-stone-500",
  devolucao_por_classificar: "bg-amber-50 text-amber-700",
};

function ReconciliationBadge({ status }: { status: ReconciliationStatus }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold ${STATUS_COLORS[status]}`}>
      {RECONCILIATION_STATUS_LABELS[status]}
    </span>
  );
}

// ── Constants ─────────────────────────────────────────────────────────────────

const VAT_RATES = [0, 6, 13, 23] as const;
type VatMode = "included" | "excluded" | "exempt";
type ClassifyTab = "classificar" | "sistema" | "justificar";
/** Campos do formulário: os de um tipo de justificação, ou os de «Classificar» (categoria, fornecedor, IVA). */
type FormType = JustificationType | "classificar";

/** Só para decidir se vale a pena perguntar "total ou parcial" — diferenças de arredondamento não geram a pergunta. Não é mais usado para decidir Pago vs Pago parcialmente (isso agora é sempre uma escolha explícita do utilizador). */

/** Extrai {year, month} de uma data YYYY-MM-DD sem passar por `new Date(string)` (evita o parsing UTC-meia-noite desfasar o mês em fusos negativos). */
function yearMonthFromDateString(s: string): { year: number; month: number } {
  const parts = s.slice(0, 10).split("-").map(Number);
  return { year: parts[0]!, month: parts[1]! };
}

/** Entradas: «Devolução / Estorno» primeiro (abate à categoria); saídas não a têm. */
function subTypesFor(movementType: "debit" | "credit"): JustificationType[] {
  return movementType === "credit" ? ["devolucao", ...TAB_B_SUB_TYPES] : TAB_B_SUB_TYPES;
}

const TAB_B_SUB_TYPES: JustificationType[] = [
  "recibo_comprovativo",
  "despesa_bancaria_automatica",
  "contrato_recorrencia",
  "transferencia_interna",
  "emprestimo_financiamento",
  "sem_justificativa",
];

function showsDocument(jt: FormType) {
  return ["recibo_comprovativo", "despesa_bancaria_automatica", "contrato_recorrencia", "emprestimo_financiamento"].includes(jt);
}
function showsSupplier(jt: FormType) {
  return ["classificar", "devolucao", "recibo_comprovativo", "contrato_recorrencia", "emprestimo_financiamento"].includes(jt);
}
function showsCostCenter(jt: FormType) {
  return ["classificar", "devolucao", "recibo_comprovativo", "despesa_bancaria_automatica", "contrato_recorrencia", "emprestimo_financiamento"].includes(jt);
}
function showsVat(jt: FormType) {
  return ["classificar", "devolucao", "recibo_comprovativo", "despesa_bancaria_automatica", "contrato_recorrencia", "emprestimo_financiamento"].includes(jt);
}
function showsTransferTarget(jt: FormType) { return jt === "transferencia_interna"; }
function showsOccurrence(jt: FormType) { return jt === "contrato_recorrencia"; }
function requiresSupplier(jt: FormType) { return jt === "contrato_recorrencia"; }
function requiresCostCenter(jt: FormType) { return showsCostCenter(jt); }
function requiresNotes(jt: FormType) { return jt === "sem_justificativa"; }

// ── EntityCard / InvoiceCard ──────────────────────────────────────────────────

function EntityCard({ candidate, onAdd }: { candidate: MovementCandidateDTO; onAdd: () => void }) {
  return (
    <button type="button" onClick={onAdd}
      className="w-full text-left rounded-lg border border-stone-200 px-3 py-2.5 text-sm transition-colors hover:border-[#ED5C32] hover:bg-[#FDF8F5] group">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-stone-800 truncate">{candidate.entityLabel}</span>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-stone-400">{Math.round(candidate.confidence * 100)}%</span>
          <span className="text-xs font-medium text-[#ED5C32] opacity-0 group-hover:opacity-100 transition-opacity">+ Adicionar</span>
        </div>
      </div>
      <div className="flex items-center gap-2 mt-0.5">
        <span className={`text-xs font-medium ${candidate.entityType === "invoice" ? "text-blue-600" : "text-violet-600"}`}>
          {candidate.entityType === "invoice" ? "Fatura" : "Conta a pagar"}
        </span>
        <span className="text-xs text-stone-300">·</span>
        <span className="text-xs text-stone-500">
          Em aberto: {fromCents(candidate.openBalanceCents)}
          {candidate.openBalanceCents < candidate.amountCents && (
            <span className="text-stone-400"> (de {fromCents(candidate.amountCents)})</span>
          )}
        </span>
        <span className="text-xs text-stone-300">·</span>
        <span className="text-xs text-stone-400">{formatDate(candidate.date)}</span>
      </div>
    </button>
  );
}

function InvoiceCard({ invoice, openBalanceCents, onAdd }: { invoice: InvoiceDTO; openBalanceCents: number; onAdd: () => void }) {
  const isPartial = openBalanceCents < invoice.totalWithVat;
  return (
    <button type="button" onClick={onAdd}
      className="w-full text-left rounded-lg border border-stone-200 px-3 py-2.5 text-sm transition-colors hover:border-[#ED5C32] hover:bg-[#FDF8F5] group">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium text-stone-800 truncate">{invoice.supplierName}</span>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-stone-400">
            {fromCents(openBalanceCents)}
            {isPartial && <span className="text-stone-300"> (de {fromCents(invoice.totalWithVat)})</span>}
          </span>
          <span className="text-xs font-medium text-[#ED5C32] opacity-0 group-hover:opacity-100 transition-opacity">+ Adicionar</span>
        </div>
      </div>
      <div className="flex items-center gap-2 mt-0.5">
        <span className="text-xs font-medium text-blue-600">Fatura</span>
        <span className="text-xs text-stone-300">·</span>
        <span className="text-xs text-stone-500">Nº {invoice.invoiceNumber}</span>
        <span className="text-xs text-stone-300">·</span>
        <span className="text-xs text-stone-400">{formatDate(invoice.invoiceDate)}</span>
      </div>
    </button>
  );
}

// ── Types ─────────────────────────────────────────────────────────────────────

/**
 * Seeds the drawer with a suggestion from the "Sugestões" tab (MonthDetailView),
 * so opening the drawer shows the would-be reconciliation/classification ready
 * to review and confirm (or change) instead of an empty form. Purely a set of
 * initial values for local state — submitting still goes through the normal
 * onReconcile/onSave props, nothing here is applied automatically.
 */
export type ClassifyDrawerSuggestion =
  | {
      kind: "entity_match";
      entityType: "invoice" | "payable_entry";
      entityId: string;
      entityLabel: string;
      supplierId: string | null;
      amountCents: number;
      openBalanceCents: number;
    }
  | {
      kind: "repeat_justification";
      justificationType: JustificationType;
      costCenterGroupId: string | null;
      costCenterCategoryId: string | null;
      supplierId: string | null;
      notes: string | null;
      vatRate: number | null;
      vatIncluded: boolean | null;
    }
  | {
      /** Recorrência sem fatura (salário, renda…): «Contrato / Recorrência» com a ocorrência já escolhida. */
      kind: "occurrence_match";
      occurrenceId: string;
      justificationType: JustificationType;
      costCenterGroupId: string | null;
      costCenterCategoryId: string | null;
      supplierId: string | null;
      notes: string | null;
      vatRate: number | null;
      vatIncluded: boolean | null;
    };

interface AllocationEntry {
  entityType: "invoice" | "payable_entry";
  entityId: string;
  entityLabel: string;
  supplierId: string | null;
  totalCents: number;
  openBalanceCents: number;
  allocatedCents: number;
  /**
   * Only set for entries sourced from the grouped-settlement flow (a grouped
   * suggestion, or the manual multi-select search over `eligibleDocuments`) —
   * `undefined` for entries from the legacy one-at-a-time candidates/search
   * flow. Its presence (together with `expectedOpenBalanceCents`) is what
   * `handleSubmit` uses to decide which endpoint to submit through — see the
   * comment above `needsGroupedEndpoint`.
   */
  documentType?: "invoice" | "credit_note";
  /**
   * The `openBalanceCents` this entry was staged with, replayed back to the
   * grouped-settlement endpoint for its optimistic-concurrency check. Only
   * meaningful together with `documentType`.
   */
  expectedOpenBalanceCents?: number;
}

// ── ClassifyDrawer ────────────────────────────────────────────────────────────

export function ClassifyDrawer({
  movement,
  suggestion,
  onClose,
  onSave,
  onReconcile,
  onConfirmGroupedSettlement,
  onUnreconcile,
  saving,
  inline = false,
  onDirtyChange,
}: {
  movement: BankMovementDTO;
  /** Pre-fills the form from a "Sugestões" tab suggestion — see ClassifyDrawerSuggestion. */
  suggestion?: ClassifyDrawerSuggestion | null;
  onClose: () => void;
  /** `recurring`: «Classificar sempre assim» — o chamador cria a regra depois de gravar a classificação. */
  onSave: (payload: ClassifyMovementPayload, recurring?: RecurringRuleDraft | null) => void;
  onReconcile: (
    entityLinks: Array<{
      entityType: "invoice" | "payable_entry";
      entityId: string;
      allocatedAmountCents: number;
      supplierId: string | null;
    }>,
  ) => void;
  /**
   * "Liquidação agrupada" — submits one or more invoices/credit notes at
   * once via the new grouped-settlement endpoint. Returns a promise so the
   * drawer can await it and show its own stale-document (409) modal without
   * the caller needing to know about that error shape; the caller is still
   * responsible for invalidating queries / closing / toasting on success,
   * exactly like `onReconcile` today.
   */
  onConfirmGroupedSettlement: (
    entityLinks: GroupedEntityLinkInput[],
  ) => Promise<ConfirmGroupedSettlementResult>;
  onUnreconcile?: () => void;
  saving: boolean;
  /** When true, renders inline (no portal/backdrop). Use for side-panel layouts. */
  inline?: boolean;
  /** Há alterações por gravar (o painel ao lado da lista não fecha sozinho com elas). */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { api } = useBankStatementsModule();
  const { bankId } = useParams<{ bankId?: string }>();
  const fbApi = useFinancialBaseModule().api;
  const invApi = useInvoicesModule().api;
  const recurrencesApi = usePayableRecurrencesModule().api;
  const qc = useQueryClient();

  const labelCls = "block text-xs font-medium text-stone-500 mb-1";
  const inputCls =
    "w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm focus:outline-none focus:border-[#ED5C32]";

  // Read-only summary mode for already-resolved movements
  const [isEditMode, setIsEditMode] = useState(() => !movement.isResolved);

  // Which tab to open when entering edit mode
  const defaultTab: ClassifyTab =
    (suggestion?.kind === "repeat_justification" || suggestion?.kind === "occurrence_match") ? "justificar"
    : suggestion?.kind === "entity_match" ? "sistema"
    : movement.entityLinks.length > 0 ? "sistema"
    : movement.justificationType && movement.justificationType !== "fatura" ? "justificar"
    : movement.reconciliationStatus === "devolucao_por_classificar" ? "justificar"
    : "sistema";

  const [activeTab, setActiveTab] = useState<ClassifyTab>(defaultTab);
  /** «Classificar» e «Justificar» partilham o formulário; os campos dependem disto. */
  const formTab = activeTab === "classificar" || activeTab === "justificar";
  /** D5: o utilizador já viu o aviso da fatura à espera deste movimento e quer classificar mesmo assim. */
  const [pendingAck, setPendingAck] = useState(false);

  // Reset to summary view whenever a different movement is selected.
  // Note: the other form fields below (allocations, subType, notes, cost
  // center, supplier, VAT) are only initialized once via useState(() => …) —
  // MonthDetailView passes `key={movement.id}` on the drawer specifically so
  // switching movements remounts it instead of relying on an effect to reset
  // every field here too.
  useEffect(() => {
    setIsEditMode(!movement.isResolved);
    setActiveTab(defaultTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movement.id]);

  const [allocations, setAllocations] = useState<AllocationEntry[]>(() =>
    suggestion?.kind === "entity_match"
      ? [{
          entityType: suggestion.entityType,
          entityId: suggestion.entityId,
          entityLabel: suggestion.entityLabel,
          supplierId: suggestion.supplierId,
          totalCents: suggestion.amountCents,
          openBalanceCents: suggestion.openBalanceCents,
          allocatedCents: Math.min(suggestion.openBalanceCents, movement.amount),
        }]
      : movement.entityLinks.map((l) => ({
          entityType: l.entityType,
          entityId: l.entityId,
          entityLabel: l.entityLabel,
          supplierId: null,
          totalCents: l.amountCents,
          openBalanceCents: l.amountCents,
          allocatedCents: l.allocatedAmountCents,
        })),
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 350);
    return () => clearTimeout(t);
  }, [searchQuery]);

  const { data: candidates = [], isLoading: loadingCandidates } = useQuery({
    queryKey: ["movement-candidates", movement.id],
    queryFn: () => api.findMovementCandidates(movement.id),
    staleTime: 60_000,
  });

  // Map entityId → openBalanceCents for invoices already known from auto-suggestions
  const candidatesOpenBalanceMap = useMemo(
    () => new Map(candidates.map((c) => [c.entityId, c.openBalanceCents])),
    [candidates],
  );

  // "Liquidação agrupada" — combinations of invoices/credit notes of the same
  // supplier that exactly sum to the movement amount, plus the eligible-doc
  // pool for manual multi-select. Only relevant to tab A ("sistema").
  const { data: groupedData, isLoading: loadingGroupedData, isError: groupedDataError } = useQuery({
    queryKey: ["grouped-settlement-suggestions", movement.id],
    queryFn: () => api.getGroupedSettlementSuggestions(movement.id),
    enabled: activeTab === "sistema",
    staleTime: 30_000,
  });

  const { data: invoiceSearchResults = [], isLoading: loadingSearch } = useQuery({
    queryKey: ["invoices-search", debouncedSearch],
    queryFn: () => invApi.listInvoices({ search: debouncedSearch, documentType: "invoice" }),
    enabled: debouncedSearch.length >= 2,
    staleTime: 30_000,
  });

  // For search results not already known from auto-suggestions, fetch their real open balances
  const unknownSearchIds = useMemo(
    () => invoiceSearchResults.filter((inv) => !candidatesOpenBalanceMap.has(inv.id)).map((inv) => inv.id),
    [invoiceSearchResults, candidatesOpenBalanceMap],
  );
  const { data: searchOpenBalances = {} } = useQuery<Record<string, number>>({
    queryKey: ["invoice-open-balances", unknownSearchIds],
    queryFn: () => api.getInvoiceOpenBalances(unknownSearchIds),
    enabled: unknownSearchIds.length > 0,
    staleTime: 30_000,
  });

  const [subType, setSubType] = useState<JustificationType>(
    (suggestion?.kind === "repeat_justification" || suggestion?.kind === "occurrence_match") ? suggestion.justificationType
    : movement.justificationType && movement.justificationType !== "fatura" ? movement.justificationType
    : movement.reconciliationStatus === "devolucao_por_classificar" ? "devolucao"
    : "recibo_comprovativo",
  );
  const [notes, setNotes] = useState(
    (suggestion?.kind === "repeat_justification" || suggestion?.kind === "occurrence_match") ? (suggestion.notes ?? "") : (movement.notes ?? ""),
  );
  const [transferTarget, setTransferTarget] = useState("");
  const [groupId, setGroupId] = useState<string>(
    ((suggestion?.kind === "repeat_justification" || suggestion?.kind === "occurrence_match") ? suggestion.costCenterGroupId : movement.costCenterGroupId) ?? "",
  );
  const [categoryId, setCategoryId] = useState<string>(
    ((suggestion?.kind === "repeat_justification" || suggestion?.kind === "occurrence_match") ? suggestion.costCenterCategoryId : movement.costCenterCategoryId) ?? "",
  );
  const [supplierId, setSupplierId] = useState<string>(
    ((suggestion?.kind === "repeat_justification" || suggestion?.kind === "occurrence_match") ? suggestion.supplierId : movement.supplierId) ?? "",
  );
  const [supplierSearch, setSupplierSearch] = useState("");
  const [supplierOpen, setSupplierOpen] = useState(false);
  const [occurrenceId, setOccurrenceId] = useState<string>(
    suggestion?.kind === "occurrence_match" ? suggestion.occurrenceId
    : movement.matchedEntityType === "recurrence_occurrence" ? (movement.matchedEntityId ?? "") : ""
  );
  const [occurrenceSearch, setOccurrenceSearch] = useState("");
  const [occurrenceOpen, setOccurrenceOpen] = useState(false);
  const [vatMode, setVatMode] = useState<VatMode>(
    (suggestion?.kind === "repeat_justification" || suggestion?.kind === "occurrence_match") && suggestion.vatRate != null
      ? (suggestion.vatIncluded ? "included" : "excluded")
      : "exempt",
  );
  const [vatRate, setVatRate] = useState<number>(
    (suggestion?.kind === "repeat_justification" || suggestion?.kind === "occurrence_match") && suggestion.vatRate != null ? suggestion.vatRate : 23,
  );
  // «Movimento recorrente»: guardar esta classificação como regra para os próximos meses.
  const [recurringOn, setRecurringOn] = useState(false);
  const [recurringName, setRecurringName] = useState(() => suggestedRuleName(movement));
  const [recurringFixed, setRecurringFixed] = useState(false);
  const [recurringApply, setRecurringApply] = useState(true);
  // Documentos escolhidos na pesquisa manual (ainda não associados).
  const [pickedDocs, setPickedDocs] = useState(0);
  // «Contrato / Recorrência» também pode virar regra: liga cada pagamento futuro à recorrência (fica paga).
  const formType: FormType = activeTab === "classificar" ? "classificar" : subType;
  const recurringAvailable = activeTab === "classificar" || canBeRecurring(subType) || subType === "contrato_recorrencia";
  const recurringForRecurrence = activeTab !== "classificar" && subType === "contrato_recorrencia";
  const [ruleRecurrenceId, setRuleRecurrenceId] = useState("");
  const { recurrences: ruleRecurrences } = useRuleRecurrences(recurringForRecurrence && recurringOn);
  const { data: rules = [] } = useQuery({
    queryKey: ["bank-rules"],
    queryFn: () => api.listRules(),
    enabled: !!movement.classifiedByRuleId,
    staleTime: 60_000,
  });
  const appliedRule = movement.classifiedByRuleId ? rules.find((r) => r.id === movement.classifiedByRuleId) : undefined;

  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [documentUrl, setDocumentUrl] = useState<string | null>(movement.documentUrl);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Alterações por gravar: os campos editáveis comparados com o que tinham ao abrir (o painel monta de novo
  // para cada movimento). A pesquisa e os filtros não contam — não são trabalho.
  const editable = { allocations: allocations.map((a) => `${a.entityId}:${a.allocatedCents}`).join(","), subType, notes, transferTarget, groupId, categoryId, supplierId, occurrenceId, vatMode, vatRate, recurringOn, ruleRecurrenceId };
  const initialEditable = useRef(editable);
  const dirty = pickedDocs > 0 || uploadFile !== null || (Object.keys(editable) as (keyof typeof editable)[]).some((k) => editable[k] !== initialEditable.current[k]);
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const { data: groups = [] } = useQuery<CostCenterGroup[]>({
    queryKey: ["cost-center-groups"],
    queryFn: () => fbApi.listCostCenterGroups({ isActive: true }),
    staleTime: 300_000,
  });

  const { data: categories = [], isFetched: categoriesFetched } = useQuery<CostCenterCategory[]>({
    queryKey: ["cost-center-categories", groupId],
    queryFn: () => fbApi.listCostCenterCategories({ groupId, isActive: true }),
    enabled: !!groupId,
    staleTime: 300_000,
  });

  const { data: suppliers = [] } = useQuery<Supplier[]>({
    queryKey: ["suppliers", supplierSearch],
    queryFn: () => fbApi.listSuppliers({ search: supplierSearch || undefined, status: "active" }),
    staleTime: 60_000,
  });

  const { data: occurrenceCandidates = [] } = useQuery<OccurrenceCandidateDTO[]>({
    queryKey: ["occurrence-candidates", occurrenceSearch],
    queryFn: () => api.searchOccurrenceCandidates({ q: occurrenceSearch || undefined, referenceDate: movement.bookingDate }),
    enabled: showsOccurrence(formType),
    staleTime: 30_000,
  });

  const selectedOccurrence = occurrenceCandidates.find((o) => o.id === occurrenceId) ?? null;
  // Por defeito, a recorrência da ocorrência escolhida (se não exigir fatura).
  const effectiveRuleRecurrenceId =
    ruleRecurrenceId ||
    (selectedOccurrence && ruleRecurrences.some((r) => r.id === selectedOccurrence.recurrenceId) ? selectedOccurrence.recurrenceId : "");
  const ruleRecurrence = ruleRecurrences.find((r) => r.id === effectiveRuleRecurrenceId);

  const selectedSupplier = suppliers.find((s) => s.id === supplierId) ?? null;

  useEffect(() => {
    if (selectedSupplier) {
      if (selectedSupplier.defaultCostCenterGroupId && !groupId)
        setGroupId(selectedSupplier.defaultCostCenterGroupId);
      if (selectedSupplier.defaultCostCenterCategoryId && !categoryId)
        setCategoryId(selectedSupplier.defaultCostCenterCategoryId);
    }
  }, [selectedSupplier, groupId, categoryId]);

  function handleGroupChange(newGroupId: string) {
    setGroupId(newGroupId);
    setCategoryId("");
  }

  /**
   * Auto-preenche a partir da recorrência selecionada (spec Task_Recorrencias_
   * Conciliacao_AngryBox.md §3.B) — mas só campos ainda vazios, nunca
   * sobrescrevendo o que o utilizador já tiver editado manualmente. Define
   * groupId/categoryId directamente (não via handleGroupChange, que reseta
   * categoryId) para poder aplicar os dois de uma vez.
   */
  function applyOccurrenceDefaults(o: OccurrenceCandidateDTO) {
    if (!supplierId && o.supplierId) setSupplierId(o.supplierId);
    if (!groupId && o.costCenterGroupId) setGroupId(o.costCenterGroupId);
    if (!categoryId && o.costCenterCategoryId) setCategoryId(o.costCenterCategoryId);
    if (vatMode === "exempt" && o.vatRate != null) {
      setVatMode(o.vatIncluded ? "included" : "excluded");
      setVatRate(o.vatRate);
    }
  }

  /**
   * Geração de ocorrência é sempre manual/on-demand (nunca automática) — sem
   * isto, uma recorrência sem fatura (ex. "Salário Gabriel") fica invisível
   * à pesquisa acima enquanto ninguém tiver clicado "+ Gerar ocorrência" para
   * o mês do movimento. Ao escolher "Contrato/Recorrência", garante (uma vez
   * por mês do movimento) que essas ocorrências existem de facto, e só então
   * invalida a pesquisa para as apanhar.
   */
  const [ensuredForMonth, setEnsuredForMonth] = useState<string | null>(null);
  useEffect(() => {
    if (subType !== "contrato_recorrencia") return;
    const { year, month } = yearMonthFromDateString(movement.bookingDate);
    const monthKey = `${year}-${month}`;
    if (ensuredForMonth === monthKey) return;
    setEnsuredForMonth(monthKey);
    recurrencesApi
      .generateBatch(year, month)
      .then(() => {
        void qc.invalidateQueries({ queryKey: ["occurrence-candidates"] });
      })
      .catch((err) => {
        // Não repõe `ensuredForMonth` a null aqui — falharia outra vez e
        // entraria em loop (o efeito corre de novo sempre que este estado
        // muda). Fica registado no consola para diagnóstico; o utilizador
        // pode sempre gerar manualmente pelo botão "+ Gerar ocorrência".
        console.error("Falha ao garantir ocorrências do mês para a pesquisa de recorrências:", err);
      });
  }, [subType, movement.bookingDate, ensuredForMonth, recurrencesApi, qc]);

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadFile(file);
    setUploadError(null);
    setUploading(true);
    try {
      const result = await api.uploadMovementDocument(movement.id, file);
      setDocumentUrl(result.documentUrl);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : "Erro ao carregar ficheiro.");
      setUploadFile(null);
    } finally {
      setUploading(false);
    }
  }

  const allocatedEntityIds = new Set(allocations.map((a) => a.entityId));
  const totalAllocated = allocations.reduce((s, a) => s + a.allocatedCents, 0);
  const remaining = movement.amount - totalAllocated;
  const withinTolerance = Math.abs(remaining) <= 100;
  const overAllocated = totalAllocated > movement.amount;

  const [unreconciling, setUnreconciling] = useState(false);

  async function handleUnreconcile() {
    const msg = movement.entityLinks.length > 0
      ? "Tens a certeza que queres anular a conciliação deste movimento?"
      : "Tens a certeza que queres anular a justificação deste movimento? O movimento voltará ao estado não justificado.";
    if (!confirm(msg)) return;
    setUnreconciling(true);
    try {
      await api.unreconcileMovement(movement.id);
      onUnreconcile?.();
      onClose();
    } finally {
      setUnreconciling(false);
    }
  }

  function addAllocation(entry: Omit<AllocationEntry, "allocatedCents">) {
    if (allocatedEntityIds.has(entry.entityId)) return;
    // The grouped-settlement endpoint has no concept of `payable_entry` (its
    // GroupedEntityLinkInput is invoice/credit_note only) — a `payable_entry`
    // candidate can't be mixed into a submission that will need that
    // endpoint (see `needsGroupedEndpoint` below), so block it here rather
    // than surface a confusing 500 on submit.
    const hasGroupedOrCreditNoteEntry = allocations.some((a) => a.documentType != null);
    if (entry.entityType === "payable_entry" && hasGroupedOrCreditNoteEntry) return;
    const suggested = Math.min(entry.openBalanceCents, Math.max(0, remaining));
    setAllocations((prev) => [...prev, { ...entry, allocatedCents: suggested }]);
  }

  /**
   * Stages one or more grouped-settlement documents (from "Usar sugestão",
   * an alternate combination, or the manual multi-select) into `allocations`
   * — staging only, exactly like `addAllocation` above; the grouped-settlement
   * endpoint is only ever called from `handleSubmit`/`submitGroupedSettlement`.
   * Each document is used in full (`allocatedCents = openBalanceCents`,
   * signed — negative for a credit note), matching what an exact-match
   * combination or a manually-balanced selection both assume.
   */
  function stageGroupedDocs(docs: GroupedSettlementDocDTO[]) {
    setAllocations((prev) => {
      const existingIds = new Set(prev.map((a) => a.entityId));
      const hasPayableEntry = prev.some((a) => a.entityType === "payable_entry");
      if (hasPayableEntry) return prev;
      const additions: AllocationEntry[] = docs
        .filter((d) => !existingIds.has(d.entityId))
        .map((d) => ({
          entityType: "invoice",
          entityId: d.entityId,
          entityLabel: d.entityLabel,
          supplierId: d.supplierId,
          totalCents: d.openBalanceCents,
          openBalanceCents: d.openBalanceCents,
          allocatedCents: d.openBalanceCents,
          documentType: d.documentType,
          expectedOpenBalanceCents: d.openBalanceCents,
        }));
      return [...prev, ...additions];
    });
  }

  function removeAllocation(entityId: string) {
    setAllocations((prev) => prev.filter((a) => a.entityId !== entityId));
  }

  function updateAllocatedCents(entityId: string, cents: number) {
    setAllocations((prev) =>
      prev.map((a) => a.entityId === entityId ? { ...a, allocatedCents: Math.max(0, cents) } : a)
    );
  }

  // ── Grouped settlement submission ─────────────────────────────────────────
  //
  // "Usar sugestão" / an alternate combination / finishing the manual
  // multi-select never call the settlement endpoint directly — they only
  // stage documents into `allocations` via `stageGroupedDocs` above, exactly
  // like the legacy one-at-a-time click. The actual endpoint is chosen here,
  // once, when the user submits the form:
  //
  //   - `needsGroupedEndpoint` false → legacy `onReconcile` (unchanged path).
  //   - `needsGroupedEndpoint` true  → `onConfirmGroupedSettlement`, which
  //     revalidates every entry's `expectedOpenBalanceCents` server-side and
  //     can 409 if something went stale in the meantime.
  //
  // Rule (documented per the task): submit via the grouped endpoint whenever
  // the final allocation set has more than one entry, OR includes a credit
  // note, OR includes anything sourced from the grouped-suggestions/manual
  // multi-select UI (`documentType` set) — a true single legacy
  // invoice-only allocation keeps using the existing path. `payable_entry`
  // is never sent to the grouped endpoint (it has no concept of it); this is
  // also guarded earlier in `addAllocation`/`stageGroupedDocs` so the two
  // kinds can't actually end up mixed in the same submission.
  const hasCreditNoteAllocation = allocations.some((a) => a.documentType === "credit_note");
  const hasGroupedOriginAllocation = allocations.some((a) => a.documentType != null);
  const hasPayableEntryAllocation = allocations.some((a) => a.entityType === "payable_entry");
  const needsGroupedEndpoint =
    !hasPayableEntryAllocation &&
    (allocations.length > 1 || hasCreditNoteAllocation || hasGroupedOriginAllocation);

  const [staleConflict, setStaleConflict] = useState<GroupedSettlementConflictDTO | null>(null);

  const groupedSettlementMut = useMutation({
    mutationFn: (entityLinks: GroupedEntityLinkInput[]) => onConfirmGroupedSettlement(entityLinks),
    onError: (err: unknown) => {
      if (isVersionConflict(err)) {
        setStaleConflict((err.data as GroupedSettlementConflictDTO | undefined) ?? { error: err.message, entityIds: [] });
      }
      // Non-409 errors: the caller's own mutation (which `onConfirmGroupedSettlement`
      // wraps) already surfaces its own error toast — nothing else to do here.
    },
  });

  async function submitGroupedSettlement() {
    try {
      await groupedSettlementMut.mutateAsync(
        allocations.map((a) => ({
          entityId: a.entityId,
          documentType: a.documentType ?? "invoice",
          allocatedAmountCents: a.allocatedCents,
          expectedOpenBalanceCents: a.expectedOpenBalanceCents ?? a.openBalanceCents,
        })),
      );
    } catch {
      // Already handled by groupedSettlementMut.onError above.
    }
  }

  /**
   * "Atualizar documentos" on the stale-document modal: drops only the
   * entries the backend flagged as stale from the staged allocation (never
   * lets the user resubmit the same stale `expectedOpenBalanceCents`
   * unchanged) and refetches the suggestion/candidate data so a retry uses
   * fresh values.
   */
  function handleRefreshAfterConflict() {
    if (staleConflict) {
      const staleIds = new Set(staleConflict.entityIds);
      setAllocations((prev) => prev.filter((a) => !staleIds.has(a.entityId)));
    }
    void qc.invalidateQueries({ queryKey: ["grouped-settlement-suggestions", movement.id] });
    void qc.invalidateQueries({ queryKey: ["movement-candidates", movement.id] });
    void qc.invalidateQueries({ queryKey: ["invoice-open-balances"] });
    setStaleConflict(null);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    // D5: classificar sem fatura um movimento que é o pagamento de uma fatura «a confirmar no banco» pede confirmação.
    if (formTab && pendingPayment && !pendingAck) {
      setPendingAck(true);
      return;
    }
    if (activeTab === "sistema") {
      if (allocations.length > 0 && !overAllocated) {
        if (needsGroupedEndpoint) {
          void submitGroupedSettlement();
        } else {
          onReconcile(
            allocations.map((a) => ({
              entityType: a.entityType,
              entityId: a.entityId,
              allocatedAmountCents: a.allocatedCents,
              supplierId: a.supplierId,
            })),
          );
        }
      }
      return;
    }
    const payload: ClassifyMovementPayload =
      activeTab === "classificar"
        ? { mode: "classify", notes: notes || undefined }
        : { justificationType: subType, notes: notes || undefined, documentUrl: documentUrl ?? undefined };
    if (showsCostCenter(formType) && groupId) payload.costCenterGroupId = groupId;
    if (showsCostCenter(formType) && categoryId) payload.costCenterCategoryId = categoryId;
    if (showsSupplier(formType) && supplierId) payload.supplierId = supplierId;
    if (showsOccurrence(formType) && occurrenceId) {
      payload.matchedEntityType = "recurrence_occurrence";
      payload.matchedEntityId = occurrenceId;
    }
    if (showsVat(formType) && vatMode !== "exempt") {
      payload.vatRate = vatRate;
      payload.vatIncluded = vatMode === "included";
    }
    if (showsTransferTarget(formType) && transferTarget)
      payload.notes = transferTarget + (notes ? `\n${notes}` : "");

    // Ligado a uma ocorrência, o backend deixa-a paga mesmo com valor diferente do previsto (decisão do
    // utilizador); a recorrência mostra a diferença real vs previsto pelos movimentos ligados.

    onSave(
      payload,
      recurringOn && recurringAvailable
        ? {
            name: recurringName,
            fixedAmount: recurringFixed,
            applyToExisting: recurringApply,
            ...(recurringForRecurrence && effectiveRuleRecurrenceId && { recurrenceId: effectiveRuleRecurrenceId }),
          }
        : null,
    );
  }

  const canSubmitA =
    activeTab === "sistema" &&
    allocations.length > 0 &&
    !overAllocated &&
    allocations.every((a) => (a.documentType === "credit_note" ? a.allocatedCents < 0 : a.allocatedCents > 0)) &&
    !groupedSettlementMut.isPending;
  // Categoria sem subcategorias ativas: basta a categoria (antes o botão ficava bloqueado sem saída).
  const needsCategory = requiresCostCenter(formType) && !!groupId && !(categoriesFetched && categories.length === 0);
  /** O que falta para poder classificar no separador «Justificar despesa» (mostrado junto ao botão). */
  const missingB = [
    // Com a ocorrência escolhida o fornecedor é dispensável: a recorrência já diz quem recebe (ex.: salários).
    // Idem com «Classificar sempre assim» ligado a uma recorrência (a regra paga a ocorrência do mês certo).
    requiresSupplier(formType) && !supplierId && !occurrenceId && !(recurringOn && recurringForRecurrence && effectiveRuleRecurrenceId) ? "fornecedor" : null,
    recurringOn && recurringForRecurrence && !effectiveRuleRecurrenceId ? "recorrência a pagar (em «Classificar sempre assim»)" : null,
    requiresCostCenter(formType) && !groupId ? "categoria" : null,
    needsCategory && !categoryId ? "subcategoria" : null,
    requiresNotes(formType) && !notes.trim() ? "notas (motivo)" : null,
  ].filter((x): x is string => x !== null);
  const canSubmitB = formTab && missingB.length === 0 && !uploading;
  const canSubmit = canSubmitA || canSubmitB;
  const pendingPayment = formTab ? awaitingPaymentMatch(candidates) : null;

  // Só as sugestões fortes (nome + valor, ≥ 90%) aparecem como «Sugestões automáticas»; as restantes
  // continuam a aparecer nos resultados da pesquisa manual.
  const suggestedCandidates = candidates.filter((c) => isStrongCandidate(c) && !allocatedEntityIds.has(c.entityId));
  const candidateEntityIds = new Set(suggestedCandidates.map((c) => c.entityId));
  const filteredSearchResults = invoiceSearchResults.filter(
    (inv) =>
      !candidateEntityIds.has(inv.id) &&
      !allocatedEntityIds.has(inv.id) &&
      inv.reconciliationStatus !== "reconciled",
  );

  const panel = (
    <aside className={`flex flex-col bg-white ${inline ? "h-full w-full" : "h-full w-full max-w-lg shadow-2xl"}`}>
        {/* Header */}
        <div className="flex items-start justify-between border-b border-[#F5C992]/40 px-6 py-4 shrink-0">
          <div>
            <p className="text-xs font-medium text-stone-400">Classificar movimento</p>
            <h2 className="text-base font-bold text-stone-800 mt-0.5 truncate max-w-sm">
              {movement.description}
            </h2>
            <p className="text-sm text-stone-500 mt-0.5 flex items-center gap-2">
              <span>{formatDate(movement.bookingDate)}</span>
              <span className={`font-semibold ${movement.movementType === "debit" ? "text-red-600" : "text-emerald-600"}`}>
                {movement.movementType === "debit" ? "−" : "+"}{fromCents(movement.amount)}
              </span>
              <ReconciliationBadge status={movement.reconciliationStatus} />
            </p>
          </div>
          <button onClick={onClose} className="rounded-md p-1 text-stone-400 hover:bg-stone-100 shrink-0 ml-2">
            <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
            </svg>
          </button>
        </div>

        {/* ── Read-only summary (resolved movements) ──────────────────── */}
        {!isEditMode ? (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
              {movement.classifiedByRuleId && (
                <div className="rounded-lg border border-violet-100 bg-violet-50/60 px-4 py-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-violet-600">Conciliado automaticamente</p>
                  <p className="mt-1 text-sm text-violet-900">
                    Pelo movimento recorrente <span className="font-semibold">«{appliedRule?.name ?? "…"}»</span>.
                  </p>
                  <p className="mt-1 text-xs text-violet-700">
                    «Anular justificação» devolve-o a por classificar; «Alterar classificação» passa a ser manual.
                  </p>
                  {bankId && (
                    <Link to={`/financial/bank-statements/banks/${bankId}/recurring`} className="mt-2 inline-block text-xs font-semibold text-violet-700 hover:underline">
                      Ver movimentos recorrentes do banco →
                    </Link>
                  )}
                </div>
              )}
              {/* How it was classified */}
              {movement.entityLinks.length > 0 ? (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-400 mb-3">Justificado com fatura</p>
                  <div className="space-y-2">
                    {movement.entityLinks.map((link) => (
                      <div key={link.id} className="rounded-lg border border-emerald-100 bg-emerald-50/50 px-4 py-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-stone-500 uppercase tracking-wide">
                              {link.entityType === "invoice" ? "Fatura" : "Conta a Pagar"}
                            </p>
                            <p className="text-sm font-medium text-stone-800 truncate mt-0.5">{link.entityLabel}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-sm font-semibold text-stone-800">{fromCents(link.allocatedAmountCents)}</p>
                            {link.allocatedAmountCents !== link.amountCents && (
                              <p className="text-xs text-stone-400">de {fromCents(link.amountCents)}</p>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 rounded-lg border border-stone-100 bg-stone-50 px-4 py-2.5 flex items-center justify-between text-xs">
                    <span className="text-stone-500">Total alocado</span>
                    <span className="font-semibold text-stone-800">
                      {fromCents(movement.entityLinks.reduce((s, l) => s + l.allocatedAmountCents, 0))}
                      {" "}/ {fromCents(movement.amount)}
                    </span>
                  </div>
                </div>
              ) : movement.justificationType ? (
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-400 mb-3">Despesa justificada</p>
                  <div className="rounded-lg border border-stone-100 bg-stone-50 px-4 py-3 space-y-3">
                    {/* Justification type */}
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-stone-500">Tipo</span>
                      <span className="font-medium text-stone-800">{JUSTIFICATION_TYPE_LABELS[movement.justificationType]}</span>
                    </div>

                    {/* Supplier */}
                    {movement.supplierId && suppliers.length > 0 && (() => {
                      const s = suppliers.find((s) => s.id === movement.supplierId);
                      return s ? (
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-stone-500">Fornecedor</span>
                          <span className="font-medium text-stone-800">{s.name}</span>
                        </div>
                      ) : null;
                    })()}

                    {/* Cost center */}
                    {movement.costCenterGroupId && (() => {
                      const g = groups.find((g) => g.id === movement.costCenterGroupId);
                      const c = categories.find((c) => c.id === movement.costCenterCategoryId);
                      return g ? (
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-stone-500">Categoria</span>
                          <span className="font-medium text-stone-800 text-right">
                            {g.name}{c ? ` › ${c.name}` : ""}
                          </span>
                        </div>
                      ) : null;
                    })()}

                    {/* VAT */}
                    {movement.vatRate != null && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-stone-500">IVA</span>
                        <span className="font-medium text-stone-800">
                          {movement.vatRate}%{movement.vatIncluded ? " incluído" : " excluído"}
                        </span>
                      </div>
                    )}

                    {/* Document */}
                    {movement.documentUrl && (
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-stone-500">Documento</span>
                        <a href={movement.documentUrl} target="_blank" rel="noopener noreferrer"
                          className="font-medium text-[#ED5C32] hover:underline">
                          Ver ficheiro
                        </a>
                      </div>
                    )}
                  </div>

                  {/* Linked recurrence occurrence */}
                  {movement.matchedEntityType === "recurrence_occurrence" && selectedOccurrence && (
                    <div className="mt-3 rounded-lg border border-sky-100 bg-sky-50/60 px-4 py-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-sky-600 mb-2">Recorrência vinculada</p>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-stone-800 truncate">{selectedOccurrence.recurrenceName}</p>
                          <p className="text-xs text-stone-500 mt-0.5">
                            {selectedOccurrence.period}
                            {selectedOccurrence.supplierName && ` · ${selectedOccurrence.supplierName}`}
                          </p>
                        </div>
                        <p className="text-sm font-semibold text-stone-800 shrink-0">{fromCents(selectedOccurrence.effectiveAmountCents)}</p>
                      </div>
                    </div>
                  )}

                  {/* Notes */}
                  {movement.notes && (
                    <div className="mt-3 rounded-lg border border-stone-100 bg-stone-50 px-4 py-3">
                      <p className="text-xs font-semibold uppercase tracking-wide text-stone-400 mb-1">Notas</p>
                      <p className="text-sm text-stone-700">{movement.notes}</p>
                    </div>
                  )}
                </div>
              ) : movement.reconciliationStatus === "conciliado_sem_fatura" ? (
                <div className="rounded-lg border border-teal-100 bg-teal-50/60 px-4 py-4 flex gap-3">
                  <svg className="h-5 w-5 shrink-0 text-teal-500 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z" clipRule="evenodd" />
                  </svg>
                  <div>
                    <p className="text-sm font-semibold text-teal-800">Conciliado sem fatura</p>
                    <p className="text-xs text-teal-700 mt-1">
                      {movement.movementType === "credit"
                        ? "Entrada de crédito reconhecida automaticamente — sem fatura de venda associada."
                        : "Movimento conciliado sem documento de suporte associado."}
                    </p>
                    {movement.notes && (
                      <p className="text-xs text-teal-700 mt-2 border-t border-teal-200 pt-2">{movement.notes}</p>
                    )}
                  </div>
                </div>
              ) : movement.reconciliationStatus === "transferencia_interna" ? (
                <div className="rounded-lg border border-violet-100 bg-violet-50/60 px-4 py-4 flex gap-3">
                  <svg className="h-5 w-5 shrink-0 text-violet-500 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
                    <path d="M8 5a1 1 0 011 1v1.586l1.293-1.293a1 1 0 111.414 1.414L9.414 10l2.293 2.293a1 1 0 01-1.414 1.414L9 12.414V14a1 1 0 11-2 0v-1.586l-1.293 1.293a1 1 0 01-1.414-1.414L6.586 10 4.293 7.707a1 1 0 011.414-1.414L7 7.586V6a1 1 0 011-1z" />
                  </svg>
                  <div>
                    <p className="text-sm font-semibold text-violet-800">Transferência interna</p>
                    {movement.notes && (
                      <p className="text-xs text-violet-700 mt-1">{movement.notes}</p>
                    )}
                  </div>
                </div>
              ) : movement.reconciliationStatus === "ignorado_com_motivo" ? (
                <div className="rounded-lg border border-stone-200 bg-stone-50 px-4 py-4 flex gap-3">
                  <svg className="h-5 w-5 shrink-0 text-stone-400 mt-0.5" viewBox="0 0 20 20" fill="currentColor">
                    <path fillRule="evenodd" d="M3.28 2.22a.75.75 0 00-1.06 1.06l14.5 14.5a.75.75 0 101.06-1.06L3.28 2.22zM6.116 7.176A4.003 4.003 0 0010 13.5a4 4 0 003.656-5.616L6.116 7.176zM4.07 5.13L2.457 3.518A9.959 9.959 0 000 10c0 5.523 4.477 10 10 10s10-4.477 10-10c0-2.42-.859-4.64-2.278-6.368l-1.616 1.616A7.5 7.5 0 1110 2.5a7.46 7.46 0 014.748 1.696L16.37 2.578A9.959 9.959 0 0010 0C4.477 0 0 4.477 0 10c0 1.552.354 3.022.984 4.337L4.07 5.13z" clipRule="evenodd" />
                  </svg>
                  <div>
                    <p className="text-sm font-semibold text-stone-600">Ignorado com motivo</p>
                    {movement.notes && (
                      <p className="text-xs text-stone-500 mt-1">{movement.notes}</p>
                    )}
                  </div>
                </div>
              ) : (
                <p className="text-sm text-stone-400 text-center py-8">Sem detalhes de classificação.</p>
              )}
            </div>

            {/* Footer */}
            <div className="flex flex-col gap-2 border-t border-[#F5C992]/40 px-6 py-4 shrink-0">
              <div className="flex gap-3">
                <button type="button" onClick={onClose}
                  className="flex-1 rounded-md border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">
                  Fechar
                </button>
                <button type="button"
                  onClick={() => { setIsEditMode(true); setActiveTab(defaultTab); }}
                  className="flex-1 rounded-md bg-gradient-to-r from-[#ED5C32] to-[#EF8935] px-4 py-2 text-sm font-medium text-white hover:opacity-90">
                  Alterar classificação
                </button>
              </div>
              {(movement.entityLinks.length > 0 || !!movement.justificationType) && (
                <button type="button" onClick={() => void handleUnreconcile()} disabled={unreconciling}
                  className="w-full rounded-md border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50">
                  {unreconciling ? "A anular…" : movement.entityLinks.length > 0 ? "Anular conciliação" : "Anular justificação"}
                </button>
              )}
            </div>
          </>
        ) : (
          <>
        {/* Tabs */}
        <div className="flex border-b border-[#F5C992]/40 shrink-0">
          {(
            // Rótulos curtos, numa linha (2026-12-06: «não cabe tudo na tela»).
            [["classificar", "Classificar"], ["sistema", "Com documento"], ["justificar", "Sem documento"]] as [ClassifyTab, string][]
          ).map(([tab, label]) => (
            <button key={tab} type="button" onClick={() => setActiveTab(tab)}
              className={`flex-1 whitespace-nowrap px-2 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                activeTab === tab ? "border-[#ED5C32] text-[#ED5C32]" : "border-transparent text-stone-400 hover:text-stone-600"
              }`}>
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            {/* ── Tab A: Conciliar com sistema ────────────────────────────── */}
            {activeTab === "sistema" && (movement.costCenterGroupId || movement.costCenterCategoryId) && movement.reconciliationStatus === "pendente_de_documento" && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                Já está classificado: ao ligar a fatura, passam a contar a categoria e o IVA da fatura.
              </p>
            )}
            {activeTab === "sistema" && (
              <>
                {/* Resumo numa linha, só com documentos escolhidos (o valor do movimento já está no cabeçalho). */}
                {allocations.length > 0 && (
                <div className={`rounded-lg border px-3 py-2 ${overAllocated ? "border-red-200 bg-red-50" : withinTolerance ? "border-emerald-200 bg-emerald-50" : "border-stone-200 bg-stone-50"}`}>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span className="text-stone-500">Alocado <span className={`font-semibold ${overAllocated ? "text-red-600" : "text-stone-800"}`}>{fromCents(totalAllocated)}</span> de {fromCents(movement.amount)}</span>
                    <span className={`ml-auto font-semibold ${remaining < 0 ? "text-red-600" : remaining === 0 ? "text-emerald-600" : "text-amber-600"}`}>
                      {remaining === 0 ? "Bate certo" : `${remaining < 0 ? "Excesso" : "Falta"} ${fromCents(Math.abs(remaining))}`}
                    </span>
                  </div>
                  {allocations.length > 0 && (
                    <div className="mt-2 h-1.5 rounded-full bg-stone-200 overflow-hidden">
                      <div className={`h-full rounded-full transition-all ${overAllocated ? "bg-red-500" : withinTolerance ? "bg-emerald-500" : "bg-amber-400"}`}
                        style={{ width: `${Math.min(100, Math.round((totalAllocated / movement.amount) * 100))}%` }} />
                    </div>
                  )}
                  {overAllocated && <p className="mt-1.5 text-xs text-red-600">Total alocado excede o valor do movimento.</p>}
                  {!overAllocated && remaining > 100 && allocations.length > 0 && (
                    <p className="mt-1.5 text-xs text-amber-600">Restam {fromCents(remaining)} por alocar — o movimento ficará parcialmente conciliado.</p>
                  )}
                </div>
                )}

                {allocations.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-stone-500 uppercase tracking-wide mb-2">Documentos associados ({allocations.length})</p>
                    <div className="space-y-2">
                      {allocations.map((a) => {
                        if (a.documentType) {
                          // Grouped-origin entry (suggestion / alternate combination / manual
                          // multi-select) — staged as a whole document, not editable per-row.
                          return (
                            <div key={a.entityId}
                              className={`rounded-lg border px-3 py-2.5 ${a.documentType === "credit_note" ? "border-rose-200 bg-rose-50/50" : "border-[#F5C992]/60 bg-[#FDF8F5]"}`}>
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <DocumentTypeTag documentType={a.documentType} />
                                    <p className="text-sm font-medium text-stone-800 truncate">{a.entityLabel}</p>
                                  </div>
                                  <p className="text-xs text-stone-400 mt-0.5">
                                    Valor:{" "}
                                    <span className={a.allocatedCents < 0 ? "text-red-600 font-medium" : "text-stone-600 font-medium"}>
                                      {fromCents(a.allocatedCents)}
                                    </span>
                                  </p>
                                </div>
                                <button type="button" onClick={() => removeAllocation(a.entityId)}
                                  className="shrink-0 text-stone-300 hover:text-red-400 mt-0.5" title="Remover">
                                  <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                                    <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                                  </svg>
                                </button>
                              </div>
                            </div>
                          );
                        }
                        const exceedsBalance = a.allocatedCents > a.openBalanceCents;
                        return (
                          <div key={a.entityId} className={`rounded-lg border px-3 py-2.5 ${exceedsBalance ? "border-red-200 bg-red-50" : "border-[#F5C992]/60 bg-[#FDF8F5]"}`}>
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0 flex-1">
                                <p className="text-sm font-medium text-stone-800 truncate">{a.entityLabel}</p>
                                <p className="text-xs text-stone-400 mt-0.5">
                                  {a.entityType === "invoice" ? "Fatura" : "Conta a pagar"}{" · "}
                                  Total: {fromCents(a.totalCents)}{" · "}Em aberto: {fromCents(a.openBalanceCents)}
                                </p>
                              </div>
                              <button type="button" onClick={() => removeAllocation(a.entityId)}
                                className="shrink-0 text-stone-300 hover:text-red-400 mt-0.5" title="Remover">
                                <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                                  <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                                </svg>
                              </button>
                            </div>
                            <div className="flex items-center gap-2 mt-2">
                              <label className="text-xs text-stone-500 shrink-0">A alocar (€)</label>
                              <NumericInput
                                value={(a.allocatedCents / 100).toFixed(2)}
                                onChange={(e) => updateAllocatedCents(a.entityId, Math.round(parseFloat(e.target.value || "0") * 100))}
                                className={`flex-1 rounded-md border px-2 py-1 text-sm text-right focus:outline-none ${exceedsBalance ? "border-red-400 bg-red-50 text-red-700" : "border-stone-300 bg-white focus:border-[#ED5C32]"}`} />
                              <span className="text-xs shrink-0 w-32 text-right">
                                {a.openBalanceCents - a.allocatedCents <= 0 ? (
                                  <span className="text-emerald-600 font-medium">✓ Pago na totalidade</span>
                                ) : (
                                  <span className="text-amber-600">{fromCents(a.openBalanceCents - a.allocatedCents)} em aberto</span>
                                )}
                              </span>
                            </div>
                            {exceedsBalance && <p className="text-xs text-red-600 mt-1">Excede o saldo em aberto ({fromCents(a.openBalanceCents)}).</p>}
                          </div>
                        );
                      })}
                    </div>

                    {/* Faturas / NC / Total líquido breakdown — only meaningful once at least one grouped-origin document is staged. */}
                    {hasGroupedOriginAllocation && (() => {
                      const groupedEntries = allocations.filter((a) => a.documentType != null);
                      const invoiceTotal = groupedEntries.filter((a) => a.documentType === "invoice").reduce((s, a) => s + a.allocatedCents, 0);
                      const creditNoteTotal = groupedEntries.filter((a) => a.documentType === "credit_note").reduce((s, a) => s + a.allocatedCents, 0);
                      return (
                        <div className="mt-2 rounded-lg border border-stone-100 bg-stone-50 px-4 py-2.5 space-y-1 text-xs">
                          <div className="flex justify-between">
                            <span className="text-stone-500">Faturas</span>
                            <span className="font-medium text-stone-800">{fromCents(invoiceTotal)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-stone-500">Notas de crédito</span>
                            <span className="font-medium text-red-600">{fromCents(creditNoteTotal)}</span>
                          </div>
                          <div className="flex justify-between border-t border-stone-200 pt-1">
                            <span className="text-stone-500">Total líquido</span>
                            <span className="font-semibold text-stone-800">{fromCents(invoiceTotal + creditNoteTotal)}</span>
                          </div>
                        </div>
                      );
                    })()}

                    {hasGroupedOriginAllocation && remaining === 0 && (
                      <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 flex items-center justify-between">
                        <span className="text-sm font-medium text-emerald-700">Documentos associados</span>
                        <span className="inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-700">Correspondência exata</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Sugestões só quando há (ou a procurar) — sem secção vazia. */}
                {(loadingCandidates || suggestedCandidates.length > 0) && (
                <div>
                  <p className="text-xs font-semibold text-stone-500 uppercase tracking-wide mb-2">Sugestões</p>
                  {loadingCandidates && <p className="text-xs text-stone-400 py-1">A procurar correspondências…</p>}
                  {suggestedCandidates.length > 0 && (
                    <div className="space-y-1.5">
                      {suggestedCandidates.map((c) => (
                        <EntityCard key={c.entityId} candidate={c}
                          onAdd={() => addAllocation({ entityType: c.entityType, entityId: c.entityId, entityLabel: c.entityLabel, supplierId: c.supplierId, totalCents: c.amountCents, openBalanceCents: c.openBalanceCents })} />
                      ))}
                    </div>
                  )}
                </div>
                )}

                {loadingGroupedData && (
                  <p className="text-xs text-stone-400 py-1">A procurar liquidações agrupadas…</p>
                )}

                {/*
                  When a plain 1:1 match exists (`singleExactMatch`), or the new
                  endpoint failed / hasn't answered yet, fall back to the original
                  invoice-only free-text search — untouched. Otherwise ("Liquidação
                  agrupada") the manual search is the new multi-select over
                  `eligibleDocuments` (never the old invoice-only search — it
                  already excludes fully-settled documents and understands credit
                  notes), optionally preceded by the grouped-suggestion card/picker.
                */}
                {(groupedData?.singleExactMatch || groupedDataError || (!loadingGroupedData && !groupedData)) && (
                  <div>
                    <p className="text-xs font-semibold text-stone-500 uppercase tracking-wide mb-2">Procurar faturas</p>
                    <input type="search" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Nome do fornecedor ou nº de fatura…" className={inputCls} />
                    {loadingSearch && debouncedSearch.length >= 2 && <p className="text-xs text-stone-400 mt-2">A procurar…</p>}
                    {!loadingSearch && debouncedSearch.length >= 2 && filteredSearchResults.length === 0 && (
                      <p className="text-xs text-stone-400 mt-2">Sem resultados para "{debouncedSearch}".</p>
                    )}
                    {filteredSearchResults.length > 0 && (
                      <div className="mt-2 border border-stone-200 rounded-lg overflow-hidden">
                        <div className="space-y-1.5 p-2 max-h-56 overflow-y-auto">
                          {filteredSearchResults.map((inv) => {
                            const openBalanceCents = candidatesOpenBalanceMap.get(inv.id) ?? searchOpenBalances[inv.id] ?? inv.totalWithVat;
                            return (
                              <InvoiceCard key={inv.id} invoice={inv} openBalanceCents={openBalanceCents}
                                onAdd={() => addAllocation({ entityType: "invoice", entityId: inv.id, entityLabel: `${inv.supplierName} — ${inv.invoiceNumber}`, supplierId: inv.supplierId ?? null, totalCents: inv.totalWithVat, openBalanceCents })} />
                            );
                          })}
                        </div>
                        <div className="border-t border-stone-100 bg-stone-50 px-3 py-1.5">
                          <p className="text-xs text-stone-400">{filteredSearchResults.length} resultado{filteredSearchResults.length !== 1 ? "s" : ""}</p>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {!loadingGroupedData && !groupedDataError && groupedData && !groupedData.singleExactMatch && (
                  <>
                    {groupedData.primaryCombination && (
                      <GroupedSettlementSuggestions
                        primary={groupedData.primaryCombination}
                        alternates={groupedData.alternateCombinations}
                        supplierName={groupedData.supplierName}
                        disabled={groupedSettlementMut.isPending}
                        onUse={stageGroupedDocs}
                      />
                    )}
                    <ManualMultiSelectSearch
                      eligibleDocuments={groupedData.eligibleDocuments}
                      movementAmountCents={movement.amount}
                      excludeEntityIds={allocatedEntityIds}
                      disabled={groupedSettlementMut.isPending}
                      onAssociate={stageGroupedDocs}
                      onSelectionChange={setPickedDocs}
                    />
                  </>
                )}
              </>
            )}

            {/* ── Tab B: Justificar ──────────────────────────────────────── */}
            {formTab && (
              <>
                {activeTab === "classificar" && (
                  <div className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    Dá a categoria (e o IVA) para a DRE sem conciliar: o movimento fica «Classificado · aguarda fatura» até ligar a
                    fatura em «Conciliar com documento».
                    {(movement.costCenterGroupId || movement.costCenterCategoryId) && (
                      <button
                        type="button"
                        className="ml-1 font-medium text-red-600 hover:underline"
                        onClick={() => onSave({ mode: "clear" }, null)}
                      >
                        Remover classificação
                      </button>
                    )}
                  </div>
                )}
                {activeTab === "justificar" && (
                <div>
                  <label className={labelCls}>Tipo de justificação *</label>
                  <select value={subType} onChange={(e) => { setSubType(e.target.value as JustificationType); setDocumentUrl(movement.documentUrl); setUploadFile(null); }} className={inputCls}>
                    {subTypesFor(movement.movementType).map((jt) => (
                      <option key={jt} value={jt}>{JUSTIFICATION_TYPE_LABELS[jt]}</option>
                    ))}
                  </select>
                </div>
                )}

                {showsDocument(formType) && (
                  <div>
                    <label className={labelCls}>Comprovativo{subType === "recibo_comprovativo" ? " *" : " (opcional)"}</label>
                    <div className="rounded-lg border-2 border-dashed border-stone-200 p-4 text-center cursor-pointer hover:border-[#ED5C32]/50 transition-colors"
                      onClick={() => fileInputRef.current?.click()}>
                      <input ref={fileInputRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={handleFileSelect} />
                      {uploading ? <p className="text-xs text-stone-400">A carregar…</p>
                        : documentUrl ? (
                          <div className="flex items-center justify-center gap-2">
                            <svg className="h-4 w-4 text-emerald-500" viewBox="0 0 20 20" fill="currentColor">
                              <path fillRule="evenodd" d="M16.704 4.153a.75.75 0 01.143 1.052l-8 10.5a.75.75 0 01-1.127.075l-4.5-4.5a.75.75 0 011.06-1.06l3.894 3.893 7.48-9.817a.75.75 0 011.05-.143z" clipRule="evenodd" />
                            </svg>
                            <span className="text-xs text-emerald-600 font-medium">{uploadFile?.name ?? "Comprovativo carregado"}</span>
                            <button type="button" onClick={(e) => { e.stopPropagation(); setDocumentUrl(null); setUploadFile(null); }} className="text-xs text-stone-400 hover:text-red-500 ml-1">×</button>
                          </div>
                        ) : (
                          <div>
                            <p className="text-xs text-stone-500">Clique ou arraste PDF / imagem</p>
                            <p className="text-xs text-stone-300 mt-0.5">máx. 10 MB</p>
                          </div>
                        )}
                    </div>
                    {uploadError && <p className="text-xs text-red-500 mt-1">{uploadError}</p>}
                  </div>
                )}

                {showsSupplier(formType) && (
                  <div className="relative">
                    <label className={labelCls}>Fornecedor{requiresSupplier(formType) && !occurrenceId ? " *" : " (opcional)"}</label>
                    <input type="text"
                      value={supplierId ? (selectedSupplier?.name ?? supplierId) : supplierSearch}
                      onChange={(e) => { setSupplierId(""); setSupplierSearch(e.target.value); setSupplierOpen(true); }}
                      onFocus={() => setSupplierOpen(true)}
                      placeholder="Pesquisar fornecedor…" className={inputCls} />
                    {supplierId && (
                      <button type="button" onClick={() => { setSupplierId(""); setSupplierSearch(""); setGroupId(""); setCategoryId(""); }}
                        className="absolute right-2 top-7 text-stone-300 hover:text-red-400">
                        <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                          <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                        </svg>
                      </button>
                    )}
                    {supplierOpen && !supplierId && suppliers.length > 0 && (
                      <div className="absolute z-10 mt-1 w-full rounded-md border border-stone-200 bg-white shadow-lg max-h-44 overflow-y-auto">
                        {suppliers.map((s) => (
                          <button key={s.id} type="button"
                            onClick={() => { setSupplierId(s.id); setSupplierSearch(""); setSupplierOpen(false); }}
                            className="w-full text-left px-3 py-2 text-sm text-stone-700 hover:bg-stone-50">
                            {s.name}{s.nif && <span className="ml-2 text-xs text-stone-400">{s.nif}</span>}
                          </button>
                        ))}
                      </div>
                    )}
                    <a href="/financial/suppliers" target="_blank" rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center gap-1 text-xs text-[#ED5C32] hover:underline">
                      <svg className="h-3 w-3" viewBox="0 0 20 20" fill="currentColor">
                        <path d="M10.75 4.75a.75.75 0 00-1.5 0v4.5h-4.5a.75.75 0 000 1.5h4.5v4.5a.75.75 0 001.5 0v-4.5h4.5a.75.75 0 000-1.5h-4.5v-4.5z" />
                      </svg>
                      Cadastrar novo fornecedor
                    </a>
                  </div>
                )}

                {showsOccurrence(formType) && (
                  <div className="relative">
                    <label className={labelCls}>Ocorrência de recorrência (opcional)</label>
                    {occurrenceId && selectedOccurrence ? (
                      <div className="flex items-center justify-between gap-2 rounded-lg border border-[#ED5C32] bg-[#FDF8F5] px-3 py-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-stone-800 truncate">{selectedOccurrence.recurrenceName}</p>
                          <p className="text-xs text-stone-400">
                            {selectedOccurrence.period} · {(selectedOccurrence.effectiveAmountCents / 100).toLocaleString("pt-PT", { style: "currency", currency: "EUR" })}
                          </p>
                        </div>
                        <button type="button" onClick={() => { setOccurrenceId(""); setOccurrenceSearch(""); }}
                          className="shrink-0 text-stone-300 hover:text-red-400">
                          <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor">
                            <path d="M6.28 5.22a.75.75 0 00-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 101.06 1.06L10 11.06l3.72 3.72a.75.75 0 101.06-1.06L11.06 10l3.72-3.72a.75.75 0 00-1.06-1.06L10 8.94 6.28 5.22z" />
                          </svg>
                        </button>
                      </div>
                    ) : (
                      <>
                        <input type="text"
                          value={occurrenceSearch}
                          onChange={(e) => { setOccurrenceSearch(e.target.value); setOccurrenceOpen(true); }}
                          onFocus={() => setOccurrenceOpen(true)}
                          placeholder="Pesquisar por recorrência ou fornecedor…"
                          className={inputCls} />
                        {occurrenceOpen && occurrenceCandidates.length > 0 && (
                          <div className="absolute z-10 mt-1 w-full rounded-md border border-stone-200 bg-white shadow-lg max-h-52 overflow-y-auto">
                            {occurrenceCandidates.map((o) => (
                              <button key={o.id} type="button"
                                onClick={() => { setOccurrenceId(o.id); setOccurrenceSearch(""); setOccurrenceOpen(false); applyOccurrenceDefaults(o); }}
                                className="w-full text-left px-3 py-2 text-sm text-stone-700 hover:bg-stone-50 border-b border-stone-50 last:border-0">
                                <p className="font-medium truncate">{o.recurrenceName}</p>
                                <p className="text-xs text-stone-400">
                                  {o.period} · {(o.effectiveAmountCents / 100).toLocaleString("pt-PT", { style: "currency", currency: "EUR" })}
                                  {o.supplierName && ` · ${o.supplierName}`}
                                </p>
                              </button>
                            ))}
                          </div>
                        )}
                        {occurrenceOpen && occurrenceCandidates.length === 0 && occurrenceSearch.length > 0 && (
                          <div className="absolute z-10 mt-1 w-full rounded-md border border-stone-200 bg-white shadow-lg px-3 py-2 text-sm text-stone-400">
                            Nenhuma ocorrência encontrada
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}

                {showsCostCenter(formType) && (
                  <div className="space-y-2">
                    <div>
                      <label className={labelCls}>Categoria *</label>
                      <select value={groupId} onChange={(e) => handleGroupChange(e.target.value)} className={inputCls} required>
                        <option value="">Seleccionar categoria…</option>
                        {groups.map((g) => <option key={g.id} value={g.id}>{g.code} — {g.name}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className={labelCls}>Subcategoria *</label>
                      <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className={inputCls} disabled={!groupId} required>
                        <option value="">{groupId ? "Seleccionar subcategoria…" : "Primeiro selecciona a categoria"}</option>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select>
                    </div>
                  </div>
                )}

                {showsVat(formType) && (
                  <div>
                    <label className={labelCls}>IVA</label>
                    <div className="flex gap-2 mb-2">
                      {(
                        [["included", "Inclui IVA"], ["excluded", "Não inclui IVA"], ["exempt", "Isento / N/A"]] as [VatMode, string][]
                      ).map(([mode, label]) => (
                        <button key={mode} type="button" onClick={() => setVatMode(mode)}
                          className={`flex-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${vatMode === mode ? "border-[#ED5C32] bg-[#FDF8F5] text-[#ED5C32]" : "border-stone-200 text-stone-500 hover:border-stone-300"}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                    {vatMode !== "exempt" && (
                      <div className="flex gap-2">
                        {VAT_RATES.map((r) => (
                          <button key={r} type="button" onClick={() => setVatRate(r)}
                            className={`flex-1 rounded-md border px-2 py-1.5 text-xs font-medium ${vatRate === r ? "border-[#ED5C32] bg-[#FDF8F5] text-[#ED5C32]" : "border-stone-200 text-stone-500 hover:border-stone-300"}`}>
                            {r}%
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {showsTransferTarget(formType) && (
                  <div>
                    <label className={labelCls}>Conta de destino</label>
                    <input type="text" value={transferTarget} onChange={(e) => setTransferTarget(e.target.value)}
                      placeholder="Ex: Conta poupança BCP IBAN PT50…" className={inputCls} />
                  </div>
                )}

                <div>
                  <label className={labelCls}>Notas{requiresNotes(formType) ? " *" : " (opcional)"}</label>
                  <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3}
                    required={requiresNotes(formType)} className={inputCls}
                    placeholder={requiresNotes(formType) ? "Motivo obrigatório" : "Opcional"} />
                </div>

                {recurringAvailable && (
                  <div className={`rounded-lg border px-4 py-3 transition-colors ${recurringOn ? "border-[#ED5C32]/50 bg-[#FDF8F5]" : "border-stone-200"}`}>
                    <label className="flex cursor-pointer items-start gap-3">
                      <input type="checkbox" checked={recurringOn} onChange={(e) => setRecurringOn(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-[#ED5C32]" />
                      <span>
                        <span className="block text-sm font-semibold text-stone-800">Classificar sempre assim</span>
                        <span className="block text-xs text-stone-500">
                          {recurringForRecurrence
                            ? "Os próximos pagamentos iguais nesta conta ficam conciliados sozinhos e a recorrência fica paga."
                            : "Movimento recorrente: os próximos iguais nesta conta ficam conciliados sozinhos ao importar."}
                        </span>
                      </span>
                    </label>

                    {recurringOn && (
                      <div className="mt-3 space-y-3 border-t border-[#F5C992]/50 pt-3">
                        <div>
                          <label className={labelCls}>Nome</label>
                          <input type="text" value={recurringName} onChange={(e) => setRecurringName(e.target.value)}
                            maxLength={120} className={inputCls} placeholder="Ex.: Taxa TPA" />
                        </div>
                        {recurringForRecurrence && (
                          <div>
                            <label className={labelCls}>Recorrência a pagar *</label>
                            <select value={effectiveRuleRecurrenceId} onChange={(e) => setRuleRecurrenceId(e.target.value)} className={inputCls}>
                              <option value="">Escolhe a recorrência…</option>
                              {ruleRecurrences.map((r) => (
                                <option key={r.id} value={r.id}>{r.name}</option>
                              ))}
                            </select>
                            <p className="mt-1 text-[11px] text-stone-400">
                              {ruleRecurrence ? paymentPeriodHint(ruleRecurrence) + " Muda isto na ficha da recorrência." : "Só recorrências sem fatura obrigatória (as com fatura concilia-se pela fatura)."}
                            </p>
                          </div>
                        )}
                        <div>
                          <p className={labelCls}>Reconhece movimentos com</p>
                          <p className="rounded-md bg-white px-3 py-2 text-xs font-medium text-stone-700 ring-1 ring-stone-200">
                            {recurringMatchPreview(movement.description) || movement.description}
                          </p>
                          <p className="mt-1 text-[11px] text-stone-400">Números, referências e valores na descrição são ignorados.</p>
                        </div>
                        <div>
                          <p className={labelCls}>Valor</p>
                          <div className="flex gap-2">
                            {([[false, "Qualquer valor"], [true, `Só ${fromCents(movement.amount)} (± 1 €)`]] as [boolean, string][]).map(([fixed, label]) => (
                              <button key={String(fixed)} type="button" onClick={() => setRecurringFixed(fixed)}
                                className={`flex-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors ${recurringFixed === fixed ? "border-[#ED5C32] bg-white text-[#ED5C32]" : "border-stone-200 text-stone-500 hover:border-stone-300"}`}>
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <label className="flex cursor-pointer items-center gap-2 text-xs text-stone-600">
                          <input type="checkbox" checked={recurringApply} onChange={(e) => setRecurringApply(e.target.checked)}
                            className="h-4 w-4 accent-[#ED5C32]" />
                          Aplicar também aos movimentos por classificar dos meses já importados
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Footer */}
          {pendingPayment && (
            <div role="alert" className="border-t border-[#F5C992]/40 bg-amber-50 px-6 py-3 text-xs text-amber-800">
              <p className="font-semibold">Este movimento parece ser o pagamento de {pendingPayment.entityLabel}</p>
              <p className="mt-0.5">
                A fatura foi marcada paga à mão e está à espera de confirmação no banco. Se classificar sem fatura, continua por confirmar.
                Para a confirmar, use o separador «Com documento».
              </p>
              {pendingAck && <p className="mt-1 font-medium">Carregue outra vez para classificar mesmo assim.</p>}
            </div>
          )}
          {formTab && missingB.length > 0 && (
            <p className="border-t border-[#F5C992]/40 px-6 pt-3 text-xs text-amber-700">
              Para classificar, falta: {missingB.join(", ")}.
            </p>
          )}
          <div className={`flex gap-3 px-6 py-4 shrink-0 ${formTab && missingB.length > 0 ? "" : "border-t border-[#F5C992]/40"}`}>
            <button type="button" onClick={onClose}
              className="flex-1 rounded-md border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">
              Cancelar
            </button>
            <button type="submit" disabled={saving || uploading || !canSubmit || groupedSettlementMut.isPending}
              className="flex-1 rounded-md bg-gradient-to-r from-[#ED5C32] to-[#EF8935] px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-40">
              {groupedSettlementMut.isPending ? "A confirmar liquidação…" : saving ? "A guardar…" : uploading ? "A carregar ficheiro…" : activeTab === "sistema" ? "Conciliar" : pendingPayment && pendingAck ? "Classificar mesmo assim" : "Classificar"}
            </button>
          </div>
        </form>
          </>
        )}
      </aside>
  );

  const staleConflictModal = staleConflict && createPortal(
    <StaleDocumentsModal
      onCancel={() => setStaleConflict(null)}
      onRefresh={handleRefreshAfterConflict}
      refreshing={groupedSettlementMut.isPending}
    />,
    document.body,
  );

  if (inline) return <>{panel}{staleConflictModal}</>;

  return createPortal(
    <>
      <div className="fixed inset-0 z-50 flex" aria-modal="true">
        <div className="flex-1 bg-black/30 backdrop-blur-sm" onClick={onClose} />
        {panel}
      </div>
      {staleConflictModal}
    </>,
    document.body,
  );
}
