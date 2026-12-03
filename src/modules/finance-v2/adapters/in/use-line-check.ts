import { useState } from "react";
import type { InvoiceLine } from "../../domain/entities/invoice.ts";

/**
 * Conferir linha a linha (faturas grandes): a linha em foco (o visualizador faz zoom e realça) e as
 * já conferidas. Só no ecrã — é uma ajuda de verificação, não fica gravada.
 */
export function useLineCheck(lines: readonly InvoiceLine[]) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const [requestKey, setRequestKey] = useState(0);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [hoverId, setHoverId] = useState<string | null>(null);
  const index = lines.findIndex((l) => l.id === focusId);
  const focused = index >= 0 ? lines[index]! : null;

  const focus = (id: string) => {
    setFocusId(id);
    setRequestKey((k) => k + 1);
  };
  const move = (delta: number) => {
    const next = lines[Math.min(lines.length - 1, Math.max(0, (index < 0 ? -1 : index) + delta))];
    if (next) focus(next.id);
  };
  const toggleChecked = (id: string) =>
    setChecked((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return {
    focused,
    /** Linha sob o rato: só realce no documento, sem zoom. */
    hovered: lines.find((l) => l.id === hoverId) ?? null,
    hover: setHoverId,
    index,
    total: lines.length,
    /** Muda a cada clique (mesmo na mesma linha) para o visualizador voltar a fazer zoom. */
    requestKey,
    checked,
    checkedCount: lines.filter((l) => checked.has(l.id)).length,
    focus,
    move,
    toggleChecked,
    clear: () => setFocusId(null),
  };
}
