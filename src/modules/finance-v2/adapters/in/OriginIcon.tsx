import { AppIcon, type AppIconKey } from "../../../../components/ui/index.ts";
import type { OriginChannel } from "../../domain/entities/invoice.ts";

const ORIGIN: Record<OriginChannel, { icon: AppIconKey; label: string }> = {
  email: { icon: "mail", label: "Recebida por email" },
  photo: { icon: "camera", label: "Fotografia" },
  upload: { icon: "download", label: "Importada (ficheiro carregado)" },
  manual: { icon: "edit", label: "Lançada à mão" },
};

/** De onde veio o documento (2026-12-06): pequeno e discreto, com o nome ao passar o rato. */
export function OriginIcon({ channel }: { channel: OriginChannel }) {
  const o = ORIGIN[channel];
  return (
    <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-surface-soft/80 text-ink-muted" title={o.label}>
      <AppIcon name={o.icon} size={12} strokeWidth={1.75} aria-hidden />
      <span className="sr-only">{o.label}</span>
    </span>
  );
}
