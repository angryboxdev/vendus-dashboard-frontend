import type {
  PendingBankConfirmationDTO,
  AccountMonthStatDTO,
  ApplyRulesResult,
  BankStatementDetailDTO,
  BankStatementSummaryDTO,
  ClassifyMovementPayload,
  ConfirmGroupedSettlementResult,
  CreateRulePayload,
  DaySlotDTO,
  GetGroupedSettlementSuggestionsResult,
  GroupedEntityLinkInput,
  ImportStatementResult,
  InvoiceLinkedMovementDTO,
  MatchSuggestionDTO,
  MonthlySuggestionsDTO,
  MovementCandidateDTO,
  MovementType,
  OccurrenceCandidateDTO,
  ReconciliationRuleDTO,
  ReconciliationRuleWriteResultDTO,
  UpdateRulePayload,
  ReconciliationStatus,
  RiskLevel,
  StatementAccountResolutionDTO,
  StatementStatus,
} from "../../entities/bank-statement.ts";

export interface ListStatementsParams {
  accountNumber?: string;
  status?: StatementStatus;
  from?: string;
  to?: string;
}

export interface GetStatementParams {
  reconciliationStatus?: ReconciliationStatus;
  movementType?: MovementType;
  riskLevel?: RiskLevel;
}

export interface StatementPreview {
  /** Ficheiro sem saldos (extrato parcial): saldos calculados a partir dos extratos anteriores da conta. */
  balancesFromAccount?: boolean;
  bankName: string | null;
  accountNumber: string | null;
  openingBalance: number | null;  // cents
  closingBalance: number | null;  // cents
  periodStart: string | null;     // YYYY-MM-DD
  periodEnd: string | null;       // YYYY-MM-DD
  movementsCount: number;
  /** V2 — opcionais: um backend anterior não os envia. */
  inflowCents?: number;
  outflowCents?: number;
  /** Modelo de PDF reconhecido («millennium_pdf», «millennium_card_pdf» = extrato do cartão, «cgd_pdf» = Caixa Geral de Depósitos); `null` para CSV/XLSX. */
  template?: string | null;
  iban?: string | null;
  currency?: string | null;
  statementNumber?: string | null;
  accountLabel?: string | null;
  issues?: { code: string; message: string; blocking: boolean }[];
  /** `false` quando o extrato não fecha (saldos/movimentos ilegíveis): não se pode importar. */
  canImport?: boolean;
  /** V2 (F3): conta existente ou banco/conta que vão ser criados ao importar (fora do contexto de uma conta). */
  accountResolution?: StatementAccountResolutionDTO | null;
}

export interface BankStatementsApiPort {
  /** Parse file without saving — returns detected metadata. */
  /** `bankAccountId`: para um extrato parcial sem saldos, os saldos saem do que a conta já tem. */
  previewStatement(file: File, bankAccountId?: string): Promise<StatementPreview>;

  /** Upload CSV/XLSX file + metadata. */
  importStatement(formData: FormData): Promise<ImportStatementResult>;

  listStatements(params?: ListStatementsParams): Promise<BankStatementSummaryDTO[]>;
  getStatement(id: string, params?: GetStatementParams): Promise<BankStatementDetailDTO>;

  applyAutoRules(statementId: string): Promise<ApplyRulesResult>;
  suggestMatches(statementId: string): Promise<MatchSuggestionDTO[]>;
  closeStatement(statementId: string): Promise<void>;

  reconcileMovement(
    movementId: string,
    entityLinks: Array<{
      entityType: "invoice" | "payable_entry";
      entityId: string;
      allocatedAmountCents: number;
      supplierId?: string | null;
    }>
  ): Promise<void>;

  classifyMovement(movementId: string, payload: ClassifyMovementPayload): Promise<void>;
  uploadMovementDocument(movementId: string, file: File): Promise<{ documentUrl: string }>;
  findMovementCandidates(movementId: string): Promise<MovementCandidateDTO[]>;

  deleteStatement(id: string): Promise<void>;
  updateStatementBalances(id: string, openingBalance: number, closingBalance: number): Promise<void>;

  listRules(): Promise<ReconciliationRuleDTO[]>;
  createRule(payload: CreateRulePayload): Promise<ReconciliationRuleWriteResultDTO>;
  updateRule(id: string, payload: UpdateRulePayload): Promise<ReconciliationRuleWriteResultDTO>;
  deleteRule(id: string): Promise<void>;

  /** Calendar paradigm — new endpoints. */
  getAccountCalendar(accountId: string, year: number): Promise<AccountMonthStatDTO[]>;
  getAccountMonthDetail(accountId: string, year: number, month: number): Promise<DaySlotDTO[]>;
  getMonthlySuggestions(accountId: string, year: number, month: number): Promise<MonthlySuggestionsDTO>;

  /** Returns bank movements reconciled to the given invoice. */
  getMovementsLinkedToInvoice(invoiceId: string): Promise<InvoiceLinkedMovementDTO[]>;

  /**
   * Returns the open balance (cents) for each invoice ID.
   * Result key is invoiceId; invoices with no links have openBalance = totalWithVat.
   */
  getInvoiceOpenBalances(invoiceIds: string[]): Promise<Record<string, number>>;

  /** F4: faturas «Paga · a confirmar no banco» e o que o extrato diz de cada uma. */
  pendingBankConfirmations(): Promise<PendingBankConfirmationDTO[]>;

  /** Cancels reconciliation for a movement: removes all entity links and resets its status. */
  unreconcileMovement(movementId: string): Promise<void>;

  /**
   * Searches recurrence occurrences without an invoice, for use in the
   * "contrato_recorrencia" justify flow.
   */
  searchOccurrenceCandidates(params: { q?: string; dateFrom?: string; dateTo?: string; referenceDate?: string; limit?: number }): Promise<OccurrenceCandidateDTO[]>;

  /**
   * "Liquidação agrupada": suggests combinations of invoices/credit notes of
   * the same supplier that exactly sum to the movement amount, plus the full
   * eligible-document pool for manual multi-select.
   */
  getGroupedSettlementSuggestions(movementId: string): Promise<GetGroupedSettlementSuggestionsResult>;

  /**
   * Confirms a grouped settlement (one or more invoices/credit notes at
   * once). Rejects with a 409 `ApiError` (body: `{ error, entityIds }`) when
   * any document's `expectedOpenBalanceCents` is stale.
   */
  confirmGroupedSettlement(
    movementId: string,
    entityLinks: GroupedEntityLinkInput[],
  ): Promise<ConfirmGroupedSettlementResult>;
}
