import { useEffect, useMemo, useState } from "react";
import { Button, Dialog } from "../../../../components/ui/index.ts";
import type { CheckPhotoResult } from "../../domain/ports/in/finance.ports.ts";
import type { IncomingFile } from "../../domain/ports/out/document-intake.port.ts";
import { useFinanceV2Module } from "../../finance-v2.module.tsx";
import { dmy, eur } from "./format.ts";

/**
 * Antes de enviar uma fotografia (2026-12-13): o telemóvel lê o QR da AT e mostra logo o que leu, ou
 * pede outra fotografia. Quem certifica é sempre o servidor (volta a ler a fotografia original).
 */
export function PhotoCheckDialog(props: {
  file: IncomingFile | null;
  /** Envia a fotografia já preparada (JPG/PNG aceite pelo servidor). */
  onSend: (prepared: IncomingFile) => void;
  onRetake: () => void;
  onClose: () => void;
}) {
  // Uma fotografia nova monta a janela de novo (estado limpo, sem repor estado dentro de efeitos).
  return props.file ? <PhotoCheckBody key={`${props.file.name}:${props.file.size}:${props.file.type}`} {...props} file={props.file} /> : null;
}

function PhotoCheckBody({
  file,
  onSend,
  onRetake,
  onClose,
}: {
  file: IncomingFile;
  onSend: (prepared: IncomingFile) => void;
  onRetake: () => void;
  onClose: () => void;
}) {
  const mod = useFinanceV2Module();
  const [result, setResult] = useState<CheckPhotoResult | null>(null);
  const preview = useMemo(() => (file.handle instanceof Blob ? URL.createObjectURL(file.handle) : null), [file]);
  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  useEffect(() => {
    let alive = true;
    mod.checkPhoto
      .execute(file)
      .then((r) => alive && setResult(r))
      .catch((e: unknown) => alive && setResult({ ok: false, message: e instanceof Error ? e.message : "Não foi possível preparar a fotografia." }));
    return () => {
      alive = false;
    };
  }, [file, mod]);

  const check = result?.ok ? result.check : null;
  return (
    <Dialog
      open
      size="md"
      title="Fotografia da fatura"
      onClose={onClose}
      actions={
        <>
          <Button variant="tertiary" onClick={onRetake}>Tirar outra</Button>
          {result?.ok && (
            <Button variant={check?.kind === "invoice_qr" ? "primary" : "secondary"} onClick={() => onSend(result.file)}>
              {check?.kind === "invoice_qr" ? "Enviar" : "Enviar na mesma"}
            </Button>
          )}
        </>
      }
    >
      <div className="flex gap-4">
        {preview && <img src={preview} alt="" className="h-40 w-28 shrink-0 rounded-lg border border-line-subtle object-cover" />}
        <div className="min-w-0 flex-1 space-y-2 text-sm" role="status" aria-live="polite">
          {!result && <p className="text-ink-secondary">A procurar o QR da AT na fotografia…</p>}
          {result && !result.ok && <p className="text-red-700">{result.message}</p>}
          {check?.kind === "invoice_qr" && (
            <>
              <p className="font-medium text-emerald-700">QR da AT lido ✓</p>
              <dl className="grid grid-cols-[auto,1fr] gap-x-3 gap-y-1 text-ink">
                <dt className="text-ink-secondary">Documento</dt>
                <dd className="truncate">{check.qr.documentNumber}</dd>
                <dt className="text-ink-secondary">Data</dt>
                <dd>{dmy(check.qr.issueDate)}</dd>
                <dt className="text-ink-secondary">NIF do emitente</dt>
                <dd>{check.qr.issuerNif}</dd>
                <dt className="text-ink-secondary">Total</dt>
                <dd className="font-semibold">{eur(check.qr.totalCents)}</dd>
              </dl>
              <p className="text-xs text-ink-secondary">Valores e IVA certificados pelo QR; o fornecedor e as linhas leem-se a seguir.</p>
            </>
          )}
          {check?.kind === "not_invoice" && (
            <p className="text-amber-700">
              O QR da AT diz que este documento é «{check.qr.documentType}» ({check.qr.documentNumber}), não uma fatura. Pró-formas, guias e consultas de mesa não se lançam — peça a fatura.
            </p>
          )}
          {check?.kind === "no_qr" && (
            <p className="text-amber-700">
              Não se encontrou o QR da AT. Tire outra fotografia mais perto do código, com boa luz e sem tremer. Se enviar esta, é lida pela IA e os valores ficam por confirmar.
            </p>
          )}
        </div>
      </div>
    </Dialog>
  );
}
