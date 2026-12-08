import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CashFlowToClassify, PassThroughCandidate } from "../../domain/entities/cash-flow.ts";
import { useCashFlowModule } from "../../cash-flow.module.tsx";

export interface UseCashFlowToClassifyResult {
  /** null enquanto carrega, sem permissão de Bancos ou com erro — o ecrã mostra só os totais. */
  data: CashFlowToClassify | null;
  confirm: (candidate: PassThroughCandidate) => void;
  confirming: string | null;
  error: string | null;
}

/** Maiores movimentos por classificar e passagens prováveis do mês; confirmar uma passagem refaz o relatório. */
export function useCashFlowToClassify(year: number, month: number, enabled: boolean): UseCashFlowToClassifyResult {
  const { getToClassify, confirmPassThrough } = useCashFlowModule();
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["cash-flow-to-classify", year, month],
    queryFn: () => getToClassify.execute(year, month),
    enabled,
    retry: false,
  });
  const mutation = useMutation({
    mutationFn: (c: PassThroughCandidate) => confirmPassThrough.execute(year, month, c.creditId, c.debitId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["cash-flow", year, month] });
      void qc.invalidateQueries({ queryKey: ["cash-flow-to-classify", year, month] });
    },
  });
  return {
    data: query.data ?? null,
    confirm: (c) => mutation.mutate(c),
    confirming: mutation.isPending && mutation.variables ? mutation.variables.creditId : null,
    error: mutation.error ? (mutation.error instanceof Error ? mutation.error.message : "Não foi possível confirmar a passagem.") : null,
  };
}
