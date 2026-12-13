import { useCallback, useState } from "react";
import type { FileRejection } from "../../domain/entities/received-document.ts";
import type { IncomingFile } from "../../domain/ports/out/document-intake.port.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";

export interface SubmitFeedback {
  sent: number;
  rejected: FileRejection[];
  truncated: boolean;
  /** O envio falhou (rede, servidor): a mensagem a mostrar. */
  error?: string;
}

/** Envia ficheiros do browser para a fila de leitura (o `File` vai como handle opaco). */
export function useSubmitFiles() {
  const mod = useFinanceV2Module();
  const [feedback, setFeedback] = useState<SubmitFeedback | null>(null);

  const send = useCallback(
    async (files: IncomingFile[], channel: "upload" | "photo", rejectedBefore: FileRejection[] = []) => {
      if (files.length === 0 && rejectedBefore.length === 0) return;
      try {
        const result = files.length ? await mod.submitDocuments.execute(files, channel) : { submitted: [], rejected: [], truncated: false };
        setFeedback({ sent: result.submitted.length, rejected: [...rejectedBefore, ...result.rejected], truncated: result.truncated });
      } catch (e) {
        // Nunca em silêncio: se o envio falhar, a pessoa tem de saber (e pode tentar de novo).
        setFeedback({ sent: 0, rejected: rejectedBefore, truncated: false, error: e instanceof Error ? e.message : "Não foi possível enviar os ficheiros." });
      }
    },
    [mod],
  );

  const submit = useCallback(
    (list: FileList | File[] | null) => send(Array.from(list ?? []).map((f) => ({ name: f.name, type: f.type, size: f.size, handle: f })), "upload"),
    [send],
  );

  /** Uma fotografia já verificada (janela «Fotografia da fatura»). */
  const submitPhoto = useCallback((prepared: IncomingFile) => send([prepared], "photo"), [send]);

  /** Várias fotografias da galeria: convertidas (HEIC → JPG) e enviadas; as que não abrem voltam com a mensagem. */
  const submitPhotos = useCallback(
    async (list: FileList | File[] | null) => {
      const ready: IncomingFile[] = [];
      const rejected: FileRejection[] = [];
      for (const f of Array.from(list ?? [])) {
        const r = await mod.checkPhoto.execute({ name: f.name, type: f.type, size: f.size, handle: f });
        if (r.ok) ready.push(r.file);
        else rejected.push({ fileName: f.name, reason: "content", message: r.message });
      }
      await send(ready, "photo", rejected);
    },
    [mod, send],
  );

  return { submit, submitPhoto, submitPhotos, feedback, clearFeedback: () => setFeedback(null) };
}
