import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * Seletor segmentado em vidro (Financeiro V2): botões redondos e um destaque que DESLIZA para a opção
 * escolhida. Mesma API do `SegmentedControl` do kit; vive neste módulo para o estilo vidro não se
 * espalhar ao resto da app. O destaque é posicionado por ref (sem re-render).
 */
export function GlassSegmented<K extends string>({
  items,
  value,
  onChange,
  label,
  size = "md",
}: {
  items: Array<{ key: K; label: ReactNode }>;
  value: K;
  onChange: (key: K) => void;
  label: string;
  size?: "sm" | "md";
}) {
  const box = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const first = useRef(true);

  useLayoutEffect(() => {
    const place = () => {
      const el = box.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(value)}"]`);
      const p = pill.current;
      if (!el || !p) return;
      // 1.ª vez sem animação (para não «voar» desde a esquerda ao abrir).
      p.style.transition = first.current ? "none" : "";
      p.style.width = `${el.offsetWidth}px`;
      p.style.transform = `translateX(${el.offsetLeft}px)`;
      first.current = false;
    };
    place();
    if (typeof ResizeObserver === "undefined" || !box.current) return;
    const ro = new ResizeObserver(place);
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [value, items.length]);

  const pad = size === "sm" ? "px-3 py-1 text-xs" : "px-3.5 py-1.5 text-sm";
  return (
    <div
      ref={box}
      role="radiogroup"
      aria-label={label}
      className="relative inline-flex rounded-full border border-white/80 bg-navy-900/[0.06] p-1 shadow-[inset_0_1px_3px_rgba(15,23,42,0.08)] backdrop-blur-xl backdrop-saturate-150"
      onKeyDown={(e) => {
        const i = items.findIndex((it) => it.key === value);
        if (e.key === "ArrowRight") onChange(items[Math.min(items.length - 1, i + 1)]!.key);
        if (e.key === "ArrowLeft") onChange(items[Math.max(0, i - 1)]!.key);
      }}
    >
      <span
        ref={pill}
        aria-hidden
        className="pointer-events-none absolute bottom-1 left-0 top-1 rounded-full bg-white/95 shadow-[0_2px_8px_rgba(15,23,42,0.12),0_0_0_0.5px_rgba(15,23,42,0.06)] transition-[transform,width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none"
      />
      {items.map((it) => {
        const active = it.key === value;
        return (
          <button
            key={it.key}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            data-key={it.key}
            onClick={() => onChange(it.key)}
            className={`relative z-10 rounded-full font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40 ${pad} ${active ? "text-navy-900" : "text-ink-secondary hover:text-navy-900"}`}
          >
            {it.label}
          </button>
        );
      })}
    </div>
  );
}
