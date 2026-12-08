import { useEffect, useState } from "react";
import type { LoanDetail } from "../../domain/entities/loan.ts";
import { useLoansModule, useOptionalLoansModule } from "../../loans.module.tsx";

/** Detalhe de um empréstimo (plano + estado de cada mês face ao extrato). */
export function useLoan(id: string) {
  const { getLoan } = useLoansModule();
  const [detail, setDetail] = useState<LoanDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    getLoan
      .execute(id)
      .then((d) => {
        if (!alive) return;
        setError(null);
        setDetail(d);
      })
      .catch((e: unknown) => alive && setError(e instanceof Error ? e.message : "Não foi possível abrir o empréstimo."));
    return () => {
      alive = false;
    };
  }, [getLoan, id]);
  return { detail, error };
}

/**
 * Que recorrências são prestações de empréstimos (recorrência → id do empréstimo). Vazio sem o módulo
 * (ex.: testes das Recorrências sem `LoansProvider`). `version` volta a ler (ex.: depois de criar um).
 */
export function useLoanRecurrences(version = 0): Map<string, string> {
  const mod = useOptionalLoansModule();
  const [map, setMap] = useState<Map<string, string>>(() => new Map());
  useEffect(() => {
    if (!mod) return;
    let alive = true;
    mod.listLoans
      .execute()
      .then((list) => alive && setMap(new Map(list.filter((l) => l.recurrenceId).map((l) => [l.recurrenceId!, l.id]))))
      .catch(() => alive && setMap(new Map()));
    return () => {
      alive = false;
    };
  }, [mod, version]);
  return map;
}
