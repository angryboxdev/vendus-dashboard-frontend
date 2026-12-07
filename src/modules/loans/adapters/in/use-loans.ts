import { useCallback, useEffect, useRef, useState } from "react";
import type { LoanDetail, LoanListItem } from "../../domain/entities/loan.ts";
import { useLoansModule } from "../../loans.module.tsx";

/** Lista de empréstimos + o selecionado (detalhe com o plano e o estado de cada mês). */
export function useLoans() {
  const { listLoans, getLoan } = useLoansModule();
  const [loans, setLoans] = useState<LoanListItem[] | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<LoanDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [version, setVersion] = useState(0);
  const pendingSelect = useRef<string | null>(null);

  /** Volta a ler a lista; `select` escolhe um empréstimo (ex.: o acabado de criar). */
  const reload = useCallback((select?: string) => {
    pendingSelect.current = select ?? null;
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    let alive = true;
    listLoans
      .execute()
      .then((list) => {
        if (!alive) return;
        const select = pendingSelect.current;
        pendingSelect.current = null;
        setError(null);
        setLoans(list);
        setSelectedId((cur) => select ?? (cur && list.some((l) => l.id === cur) ? cur : (list[0]?.id ?? null)));
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Não foi possível carregar os empréstimos."));
    return () => {
      alive = false;
    };
  }, [listLoans, version]);

  useEffect(() => {
    // Sem selecionado não se limpa o detalhe: a página só o mostra quando o id coincide.
    if (!selectedId) return;
    let alive = true;
    getLoan
      .execute(selectedId)
      .then((d) => alive && setDetail(d))
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Não foi possível abrir o empréstimo."));
    return () => {
      alive = false;
    };
  }, [getLoan, selectedId]);

  return { loans, detail, selectedId, select: setSelectedId, reload, error };
}
