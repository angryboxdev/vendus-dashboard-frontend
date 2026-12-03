import { useEffect } from "react";
import { IconCheck, IconChevronLeft, IconChevronRight, IconClose } from "../../../../components/ui/index.ts";
import { eur } from "./format.ts";
import type { useLineCheck } from "./use-line-check.ts";

/**
 * Barra flutuante sobre o documento para conferir linha a linha: posição, ‹ ›, «Conferir» e quantas
 * já foram conferidas. ↑/↓ mudam de linha (fora de campos de texto); Esc fecha.
 */
export function LineCheckBar({ check }: { check: ReturnType<typeof useLineCheck> }) {
  const { focused, index, total, checkedCount, move, toggleChecked, clear, checked } = check;

  useEffect(() => {
    if (!focused) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input, textarea, select, [contenteditable]")) return;
      if (e.key === "ArrowDown") {
        e.preventDefault();
        move(1);
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        move(-1);
      }
      if (e.key === "Escape") clear();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focused, move, clear]);

  if (!focused) return null;
  const isChecked = checked.has(focused.id);
  const btn = "inline-flex h-8 w-8 items-center justify-center rounded-lg text-white/80 hover:bg-white/10 hover:text-white disabled:opacity-30";
  return (
    <div className="flex max-w-full items-center gap-1 rounded-2xl bg-navy-900 py-1.5 pl-3 pr-1.5 text-white shadow-pop" role="toolbar" aria-label="Conferir linha a linha">
      <span className="shrink-0 text-xs tabular-nums text-white/70">Linha {index + 1} de {total}</span>
      <span className="mx-1 min-w-0 truncate text-sm font-medium" title={focused.description}>{focused.description || "(sem descrição)"}</span>
      <span className="shrink-0 text-sm tabular-nums">{eur(focused.totalCents)}</span>
      <span className="mx-1 h-5 w-px bg-white/20" aria-hidden />
      <button type="button" className={btn} aria-label="Linha anterior (↑)" disabled={index <= 0} onClick={() => move(-1)}>
        <IconChevronLeft size={16} />
      </button>
      <button type="button" className={btn} aria-label="Linha seguinte (↓)" disabled={index >= total - 1} onClick={() => move(1)}>
        <IconChevronRight size={16} />
      </button>
      <button
        type="button"
        aria-pressed={isChecked}
        onClick={() => {
          toggleChecked(focused.id);
          if (!isChecked && index < total - 1) move(1);
        }}
        className={`ml-1 inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold ${isChecked ? "bg-emerald-500 text-white" : "bg-white text-navy-900 hover:bg-white/90"}`}
      >
        <IconCheck size={14} /> {isChecked ? "Conferida" : "Conferir"}
      </button>
      <span className="ml-1 shrink-0 text-xs tabular-nums text-white/70">{checkedCount}/{total}</span>
      <button type="button" className={btn} aria-label="Fechar (Esc)" onClick={clear}>
        <IconClose size={14} />
      </button>
    </div>
  );
}
