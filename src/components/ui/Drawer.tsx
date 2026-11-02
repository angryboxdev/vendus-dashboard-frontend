import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { MotionLayer, MotionPresence } from "../motion/index.ts";
import { IconClose } from "./icons.tsx";

/**
 * Painel lateral do Mezza ERP (consultas e edições contextuais): cabeçalho
 * fixo, conteúdo com um só scroll, rodapé fixo com as ações. Entra/sai com o
 * padrão global de animação (respeita movimento reduzido). Esc fecha.
 * Abre sempre num portal no `body` (com o tema `.ds`): dentro de um elemento
 * com `backdrop-filter`/`transform` (ex.: o cabeçalho do Novo RH) um `fixed`
 * ficava preso a esse elemento e abria por trás do conteúdo.
 */
export function Drawer({
  open,
  title,
  description,
  onClose,
  footer,
  children,
  width = "max-w-md",
  as = "div",
  onSubmit,
  label,
}: {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
  /** Classe Tailwind de largura máxima (ex.: "max-w-xl"). */
  width?: string;
  /** "form" quando o rodapé tem o botão de submeter. */
  as?: "div" | "form";
  onSubmit?: (e: React.FormEvent) => void;
  /** Nome acessível quando o título não é texto simples. */
  label?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const drawer = (
    <MotionPresence show={open}>
      <MotionLayer kind="overlay" className="fixed inset-0 z-40 bg-black/25" onClick={onClose} aria-hidden="true" />
      <MotionLayer
        as={as}
        kind="drawer"
        role="dialog"
        aria-modal="true"
        aria-label={label ?? (typeof title === "string" ? title : undefined)}
        {...(as === "form" ? { onSubmit } : {})}
        className={`fixed inset-y-0 right-0 z-50 flex w-full ${width} flex-col bg-white shadow-pop`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-navy-900">{title}</h2>
            {description && <p className="mt-0.5 text-sm text-ink-secondary">{description}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1.5 text-ink-muted transition-colors duration-150 hover:bg-surface-soft hover:text-navy-900">
            <IconClose />
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-6 py-4">{footer}</div>}
      </MotionLayer>
    </MotionPresence>
  );
  return typeof document === "undefined" ? drawer : createPortal(<div className="ds font-sans">{drawer}</div>, document.body);
}
