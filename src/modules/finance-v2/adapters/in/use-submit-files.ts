import { useCallback, useState } from "react";
import type { FileRejection } from "../../domain/entities/received-document.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";

export interface SubmitFeedback {
  sent: number;
  rejected: FileRejection[];
  truncated: boolean;
}

/** Envia ficheiros do browser para a fila de leitura (o `File` vai como handle opaco). */
export function useSubmitFiles() {
  const mod = useFinanceV2Module();
  const [feedback, setFeedback] = useState<SubmitFeedback | null>(null);

  const submit = useCallback(
    async (list: FileList | File[] | null) => {
      const files = Array.from(list ?? []);
      if (files.length === 0) return;
      const result = await mod.submitDocuments.execute(files.map((f) => ({ name: f.name, type: f.type, size: f.size, handle: f })));
      setFeedback({ sent: result.submitted.length, rejected: result.rejected, truncated: result.truncated });
    },
    [mod],
  );

  return { submit, feedback, clearFeedback: () => setFeedback(null) };
}
