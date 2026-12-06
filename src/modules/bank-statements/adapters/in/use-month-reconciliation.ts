import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useBankStatementsModule } from "../../bank-statements.module.tsx";
import { useBankAccountsModule } from "../../../bank-accounts/bank-accounts.module.tsx";
import {
  type BankMovementDTO,
  type ClassifyMovementPayload,
  type GroupedEntityLinkInput,
  type MonthlyEntityMatchSuggestionDTO,
  type RepeatJustificationSuggestionDTO,
  type MonthlyOccurrenceMatchSuggestionDTO,
} from "../../domain/entities/bank-statement.ts";
import { ApiError } from "../../../../lib/api.ts";
import { buildRecurringRulePayload, type RecurringRuleDraft } from "../../domain/services/recurring-rule.ts";
import { occurrenceClassification, type BulkReconcileItem } from "../../domain/services/suggestions.ts";
import type { ClassifyDrawerSuggestion } from "./ClassifyDrawer.tsx";

function isVersionConflict(e: unknown): e is ApiError {
  return e instanceof ApiError && e.status === 409;
}

/**
 * Dados e gravações do mês de uma conta (movimentos, sugestões, conciliar, classificar, liquidação
 * agrupada, «Conciliar todas», painel). Extraído tal e qual do `MonthDetailView` (2026-12-06) para o mês
 * no novo desenho usar exatamente as mesmas gravações — uma só fonte, sem duplicar regras.
 */
export function useMonthReconciliation({ accountId, bankId, year, month, showToast }: { accountId: string | undefined; bankId: string | undefined; year: number; month: number; showToast: (msg: string, kind?: "success" | "error") => void }) {
  const { api } = useBankStatementsModule();
  const bankAccountsApi = useBankAccountsModule().api;
  const qc = useQueryClient();

  const [classifying, setClassifying] = useState<BankMovementDTO | null>(null);
  const [classifyingSuggestion, setClassifyingSuggestion] = useState<ClassifyDrawerSuggestion | null>(null);

  const { data: accountDetail } = useQuery({
    queryKey: ["bank-accounts:account", accountId],
    queryFn: () => bankAccountsApi.getAccount(accountId!),
    enabled: !!accountId,
  });

  const { data: bankDetail } = useQuery({
    queryKey: ["bank-accounts:bank", bankId],
    queryFn: () => bankAccountsApi.getBank(bankId!),
    enabled: !!bankId,
  });

  const { data: days, isLoading } = useQuery({
    queryKey: ["bank-month", accountId, year, month],
    queryFn: () => api.getAccountMonthDetail(accountId!, year, month),
    enabled: !!accountId && !!year && !!month,
  });

  const { data: suggestions, isLoading: suggestionsLoading } = useQuery({
    queryKey: ["bank-month-suggestions", accountId, year, month],
    queryFn: () => api.getMonthlySuggestions(accountId!, year, month),
    enabled: !!accountId && !!year && !!month,
  });

  const movementsById = useMemo(() => {
    const map = new Map<string, BankMovementDTO>();
    for (const day of days ?? []) {
      for (const m of day.movements) map.set(m.id, m);
    }
    return map;
  }, [days]);

  // Movimentos com sugestão (faturas/contas a pagar que batem, ou classificação repetida).
  const suggestedIds = useMemo(
    () =>
      new Set([
        ...(suggestions?.entityMatches ?? []).map((s) => s.movementId),
        ...(suggestions?.occurrenceMatches ?? []).map((s) => s.movementId),
        ...(suggestions?.repeatJustifications ?? []).map((s) => s.movementId),
      ]),
    [suggestions],
  );

  const classifyMut = useMutation({
    mutationFn: async (args: {
      movement: BankMovementDTO;
      payload: ClassifyMovementPayload;
      recurring?: RecurringRuleDraft | null;
    }) => {
      // Regra ligada a uma recorrência sem ocorrência escolhida: é a própria regra (aplicada já) que liga este
      // movimento à ocorrência do mês certo e a deixa paga — não se classifica antes.
      const ruleOnly = !!accountId && !!args.recurring?.recurrenceId && !args.payload.matchedEntityId;
      if (!ruleOnly) await api.classifyMovement(args.movement.id, args.payload);
      if (!args.recurring || !accountId) return { rule: null };
      // «Classificar sempre assim»: a classificação já está gravada; se a regra falhar, avisa sem a perder.
      try {
        const draft = ruleOnly ? { ...args.recurring, applyToExisting: true } : args.recurring;
        const rule = await api.createRule(buildRecurringRulePayload(args.movement, accountId, args.payload, draft));
        return { rule, ruleOnly };
      } catch (e) {
        if (ruleOnly) throw e;
        return { rule: null, ruleError: e instanceof Error ? e.message : "erro desconhecido" };
      }
    },
    onSuccess: (result) => {
      // Uma regra aplicada aos meses anteriores mexe noutros meses da conta: invalida a conta toda.
      const scope = result.rule ? ["bank-month", accountId] : ["bank-month", accountId, year, month];
      void qc.invalidateQueries({ queryKey: scope });
      void qc.invalidateQueries({
        queryKey: result.rule ? ["bank-calendar", accountId] : ["bank-calendar", accountId, year],
      });
      void qc.invalidateQueries({
        queryKey: result.rule ? ["bank-month-suggestions", accountId] : ["bank-month-suggestions", accountId, year, month],
      });
      if (result.rule) void qc.invalidateQueries({ queryKey: ["bank-rules"] });
      setClassifying(null);
      setClassifyingSuggestion(null);
      if ("ruleError" in result && result.ruleError) {
        showToast(`Movimento classificado, mas o movimento recorrente não foi criado: ${result.ruleError}`, "error");
      } else if (result.rule && "ruleOnly" in result && result.ruleOnly && result.rule.appliedCount === 0) {
        showToast(
          `Movimento recorrente «${result.rule.name}» criado, mas este movimento ficou por conciliar: o mês a que se refere já está pago ou não tem ocorrência em aberto.`,
          "error",
        );
      } else if (result.rule) {
        const n = result.rule.appliedCount;
        showToast(
          n > 0
            ? `Movimento recorrente «${result.rule.name}» criado — ${n} movimento${n === 1 ? "" : "s"} de outros meses conciliado${n === 1 ? "" : "s"}`
            : `Movimento recorrente «${result.rule.name}» criado — os próximos ficam conciliados ao importar`,
        );
      } else {
        showToast("Movimento classificado com sucesso");
      }
    },
    onError: (e: Error) => showToast(e.message, "error"),
  });

  const reconcileMut = useMutation({
    mutationFn: (args: {
      movementId: string;
      entityLinks: Array<{
        entityType: "invoice" | "payable_entry";
        entityId: string;
        allocatedAmountCents: number;
        supplierId: string | null;
      }>;
    }) => api.reconcileMovement(args.movementId, args.entityLinks),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: ["bank-month", accountId, year, month],
      });
      void qc.invalidateQueries({
        queryKey: ["bank-calendar", accountId, year],
      });
      void qc.invalidateQueries({
        queryKey: ["bank-month-suggestions", accountId, year, month],
      });
      setClassifying(null);
      setClassifyingSuggestion(null);
      showToast("Movimento conciliado com sucesso");
    },
    onError: (e: Error) => showToast(e.message, "error"),
  });

  // «Conciliar todas» (sugestões de faturas/contas a pagar): a mesma conciliação do painel, uma a uma; se
  // alguma falhar (ex.: a fatura entretanto foi paga), as outras seguem e o aviso diz quantas ficaram.
  const [confirmBulk, setConfirmBulk] = useState<BulkReconcileItem[] | null>(null);
  // «Conciliar todas» das recorrências (salários, rendas…): classifica cada movimento como Contrato /
  // Recorrência ligado à ocorrência sugerida — o backend deixa cada ocorrência paga.
  const [confirmOccBulk, setConfirmOccBulk] = useState<MonthlyOccurrenceMatchSuggestionDTO[] | null>(null);
  const occBulkMut = useMutation({
    mutationFn: async (list: MonthlyOccurrenceMatchSuggestionDTO[]) => {
      let ok = 0;
      const failed: string[] = [];
      for (const s of list) {
        try {
          await api.classifyMovement(s.movementId, occurrenceClassification(s));
          ok += 1;
        } catch (e) {
          failed.push(e instanceof Error ? e.message : "erro");
        }
      }
      return { ok, failed };
    },
    onSuccess: ({ ok, failed }) => {
      void qc.invalidateQueries({ queryKey: ["bank-month", accountId, year, month] });
      void qc.invalidateQueries({ queryKey: ["bank-calendar", accountId, year] });
      void qc.invalidateQueries({ queryKey: ["bank-month-suggestions", accountId, year, month] });
      setConfirmOccBulk(null);
      if (failed.length === 0) showToast(`${ok} pagamento${ok === 1 ? "" : "s"} de recorrência${ok === 1 ? "" : "s"} conciliado${ok === 1 ? "" : "s"} — ficam pagos`);
      else showToast(`${ok} conciliado${ok === 1 ? "" : "s"}, ${failed.length} não: ${failed[0]}`, "error");
    },
    onError: (e: Error) => showToast(e.message, "error"),
  });
  const bulkMut = useMutation({
    mutationFn: async (items: BulkReconcileItem[]) => {
      let ok = 0;
      const failed: string[] = [];
      for (const item of items) {
        try {
          await api.reconcileMovement(item.movementId, item.entityLinks);
          ok += 1;
        } catch (e) {
          failed.push(e instanceof Error ? e.message : "erro");
        }
      }
      return { ok, failed };
    },
    onSuccess: ({ ok, failed }) => {
      void qc.invalidateQueries({ queryKey: ["bank-month", accountId, year, month] });
      void qc.invalidateQueries({ queryKey: ["bank-calendar", accountId, year] });
      void qc.invalidateQueries({ queryKey: ["bank-month-suggestions", accountId, year, month] });
      setConfirmBulk(null);
      if (failed.length === 0) showToast(`${ok} movimento${ok === 1 ? "" : "s"} conciliado${ok === 1 ? "" : "s"} com a fatura sugerida`);
      else showToast(`${ok} conciliado${ok === 1 ? "" : "s"}, ${failed.length} não: ${failed[0]}`, "error");
    },
    onError: (e: Error) => showToast(e.message, "error"),
  });

  // "Liquidação agrupada" — settles one or more invoices/credit notes at
  // once. `ClassifyDrawer` calls this via `mutateAsync` and catches the 409
  // itself (to show its own stale-document modal), so this mutation's
  // `onError` only needs to toast for anything that isn't that conflict.
  const groupedSettlementMut = useMutation({
    mutationFn: (args: { movementId: string; entityLinks: GroupedEntityLinkInput[] }) =>
      api.confirmGroupedSettlement(args.movementId, args.entityLinks),
    onSuccess: () => {
      void qc.invalidateQueries({
        queryKey: ["bank-month", accountId, year, month],
      });
      void qc.invalidateQueries({
        queryKey: ["bank-calendar", accountId, year],
      });
      void qc.invalidateQueries({
        queryKey: ["bank-month-suggestions", accountId, year, month],
      });
      setClassifying(null);
      setClassifyingSuggestion(null);
      showToast("Movimento conciliado com sucesso");
    },
    onError: (e: unknown) => {
      if (isVersionConflict(e)) return; // ClassifyDrawer shows its own stale-document modal
      showToast(e instanceof Error ? e.message : "Erro ao confirmar liquidação", "error");
    },
  });

  // Opens the drawer with the reconciliation/classification already filled in
  // from the suggestion, so the user reviews (and can still change) it before
  // confirming — nothing is applied until they submit the drawer's form.
  function openEntityMatchSuggestion(s: MonthlyEntityMatchSuggestionDTO) {
    const movement = movementsById.get(s.movementId);
    if (!movement) return;
    setClassifying(movement);
    setClassifyingSuggestion({
      kind: "entity_match",
      entityType: s.entityType,
      entityId: s.entityId,
      entityLabel: s.entityLabel,
      supplierId: s.supplierId,
      amountCents: s.amountCents,
      openBalanceCents: s.openBalanceCents,
    });
  }

  function openOccurrenceSuggestion(s: MonthlyOccurrenceMatchSuggestionDTO) {
    const movement = movementsById.get(s.movementId);
    if (!movement) return;
    setClassifying(movement);
    setClassifyingSuggestion({
      kind: "occurrence_match",
      occurrenceId: s.occurrenceId,
      justificationType: "contrato_recorrencia",
      costCenterGroupId: s.costCenterGroupId,
      costCenterCategoryId: s.costCenterCategoryId,
      supplierId: s.supplierId,
      notes: null,
      vatRate: s.vatRate,
      vatIncluded: s.vatIncluded,
    });
  }

  function openRepeatJustificationSuggestion(s: RepeatJustificationSuggestionDTO) {
    const movement = movementsById.get(s.movementId);
    if (!movement) return;
    setClassifying(movement);
    setClassifyingSuggestion({
      kind: "repeat_justification",
      justificationType: s.justificationType,
      costCenterGroupId: s.costCenterGroupId,
      costCenterCategoryId: s.costCenterCategoryId,
      supplierId: s.supplierId,
      notes: s.notes,
      vatRate: s.vatRate,
      vatIncluded: s.vatIncluded,
    });
  }

  const drawerProps = classifying
    ? {
        movement: classifying,
        suggestion: classifyingSuggestion,
        onClose: () => {
          setClassifying(null);
          setClassifyingSuggestion(null);
        },
        onSave: (payload: ClassifyMovementPayload, recurring?: RecurringRuleDraft | null) =>
          classifyMut.mutate({ movement: classifying, payload, recurring }),
        onReconcile: (
          entityLinks: Array<{
            entityType: "invoice" | "payable_entry";
            entityId: string;
            allocatedAmountCents: number;
            supplierId: string | null;
          }>,
        ) => reconcileMut.mutate({ movementId: classifying.id, entityLinks }),
        onConfirmGroupedSettlement: (entityLinks: GroupedEntityLinkInput[]) =>
          groupedSettlementMut.mutateAsync({ movementId: classifying.id, entityLinks }),
        onUnreconcile: () => {
          void qc.invalidateQueries({ queryKey: ["bank-month", accountId, year, month] });
          void qc.invalidateQueries({ queryKey: ["bank-calendar", accountId, year] });
        },
        saving: classifyMut.isPending || reconcileMut.isPending || groupedSettlementMut.isPending,
      }
    : null;

  return {
    accountDetail, bankDetail, days, isLoading, suggestions, suggestionsLoading, movementsById, suggestedIds,
    classifying, setClassifying, classifyingSuggestion, setClassifyingSuggestion,
    classifyMut, reconcileMut, confirmBulk, setConfirmBulk, confirmOccBulk, setConfirmOccBulk, occBulkMut, bulkMut, groupedSettlementMut,
    openEntityMatchSuggestion, openOccurrenceSuggestion, openRepeatJustificationSuggestion, drawerProps,
  };
}
