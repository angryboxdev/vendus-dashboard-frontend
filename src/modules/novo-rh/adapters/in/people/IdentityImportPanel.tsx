import { useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useI18n } from "../../../../../i18n/I18nProvider.tsx";
import type { MessageKey } from "../../../../../i18n/i18n.ts";
import { AlertBanner, Button, FIELD, IconCheck, IconFile, StatusBadge } from "../../../../../components/ui/index.ts";
import type { IdentityImportResult, SuggestedField } from "../../../domain/entities/identity-import.ts";
import { ddmmyyyy, toFormValue } from "../../../domain/services/identity-import.service.ts";
import { useNovoRh } from "../../../novo-rh.module.tsx";

const ACCEPT = ".pdf,application/pdf,image/jpeg,image/png";
const MAX_FILES = 5;

/**
 * «Importar documento» no passo Identificação do Novo colaborador: escolhe (ou
 * arrasta) um ou mais CC / Título de Residência / Passaporte, o servidor lê-os
 * e o formulário fica preenchido. Mostra o que foi lido em cada ficheiro, os
 * avisos e, quando dois documentos discordam, deixa escolher o valor.
 */
export function IdentityImportPanel({
  result,
  form,
  onImported,
  onChoose,
}: {
  result: IdentityImportResult | null;
  form: Record<string, string>;
  onImported: (result: IdentityImportResult, files: File[]) => void;
  onChoose: (field: SuggestedField, formValue: string) => void;
}) {
  const { t } = useI18n();
  const { people } = useNovoRh();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [tooMany, setTooMany] = useState(false);
  const read = useMutation({
    mutationFn: (files: File[]) => people.readIdentityDocuments(files),
    onSuccess: (r, files) => onImported(r, files),
  });

  const pick = (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (files.length === 0) return;
    setTooMany(files.length > MAX_FILES);
    if (files.length > MAX_FILES) return;
    read.mutate(files);
  };
  const kindLabel = (k: string | null) => (k ? t(`people.idImport.kind.${k}` as MessageKey) : t("people.idImport.kind.unknown"));

  return (
    <section
      aria-labelledby="id-import-title"
      className={`rounded-xl border border-dashed p-3 ${dragging ? "border-[#ED5C32] bg-orange-50" : "border-stone-300 bg-stone-50"}`}
      onDragOver={(e) => (e.preventDefault(), setDragging(true))}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        pick(e.dataTransfer.files);
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <p id="id-import-title" className="text-sm font-medium text-stone-900">
            {t("people.idImport.title")}
          </p>
          <p className="mt-0.5 text-xs text-stone-500">{t("people.idImport.hint", { max: MAX_FILES })}</p>
        </div>
        <Button type="button" variant="secondary" disabled={read.isPending} onClick={() => input.current?.click()}>
          <IconFile /> {read.isPending ? t("people.idImport.reading") : t("people.idImport.choose")}
        </Button>
        <input
          ref={input}
          type="file"
          multiple
          accept={ACCEPT}
          className="sr-only"
          aria-label={t("people.idImport.choose")}
          tabIndex={-1}
          onChange={(e) => {
            pick(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {tooMany && (
        <p role="alert" className="mt-2 text-xs text-red-700">
          {t("people.idImport.tooMany", { max: MAX_FILES })}
        </p>
      )}
      {read.isError && (
        <AlertBanner tone="danger" title={t("people.idImport.failed")}>
          {read.error instanceof Error ? read.error.message : ""}
        </AlertBanner>
      )}

      {result && !read.isPending && (
        <div className="mt-3 space-y-2">
          <ul className="space-y-1.5" aria-label={t("people.idImport.readList")}>
            {result.documents.map((d, i) => (
              <li key={`${d.fileIndex}-${i}`} className="rounded-lg bg-white px-2.5 py-1.5 text-xs ring-1 ring-stone-200">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-medium text-stone-900">{kindLabel(d.kind)}</span>
                  <span className="truncate text-stone-500">{d.fileName}</span>
                  {d.fields.expiryDate && <span className="text-stone-600">{t("people.idImport.validUntil", { date: ddmmyyyy(d.fields.expiryDate) })}</span>}
                  {d.mrzVerified && (
                    <StatusBadge tone="success">
                      <IconCheck /> {t("people.idImport.mrzOk")}
                    </StatusBadge>
                  )}
                </div>
                {d.warnings.length > 0 && (
                  <ul className="mt-1 list-disc pl-4 text-amber-800">
                    {d.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>

          {result.conflicts.map((c) => {
            const id = `id-import-conflict-${c.field}`;
            const options = c.options.map((o) => ({ value: toFormValue(c.field, o.value), label: `${toFormValue(c.field, o.value)} (${kindLabel(o.kind)})` }));
            const current = form[c.field] ?? "";
            return (
              <div key={c.field} className="rounded-lg bg-amber-50 px-2.5 py-2 text-xs ring-1 ring-amber-200">
                <label htmlFor={id} className="mb-1 block font-medium text-amber-900">
                  {t("people.idImport.conflict", { field: t(`people.field.${c.field}` as MessageKey) })}
                </label>
                <select id={id} className={`${FIELD} w-full`} value={options.some((o) => o.value === current) ? current : ""} onChange={(e) => onChoose(c.field, e.target.value)}>
                  {!options.some((o) => o.value === current) && <option value="">{current || "—"}</option>}
                  {options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            );
          })}
          <p className="text-xs text-stone-500">{t("people.idImport.confirm")}</p>
        </div>
      )}
    </section>
  );
}
