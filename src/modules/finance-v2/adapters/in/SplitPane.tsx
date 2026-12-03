import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

const KEY = "finance-v2.split";

function readSplit(fallback: number): number {
  try {
    const v = Number(localStorage.getItem(KEY));
    return v >= 30 && v <= 75 ? v : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Documento | formulário com um divisor arrastável (em ecrãs largos): quem confere linha a linha
 * alarga o documento e o zoom acompanha. A largura escolhida fica guardada neste browser.
 */
export function SplitPane({ left, right, initial = 55 }: { left: ReactNode; right: ReactNode; initial?: number }) {
  const [pct, setPct] = useState(() => readSplit(initial));
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current || !box.current) return;
    const r = box.current.getBoundingClientRect();
    setPct(Math.min(75, Math.max(30, ((e.clientX - r.left) / r.width) * 100)));
  };
  const onUp = () => {
    dragging.current = false;
    try {
      localStorage.setItem(KEY, String(Math.round(pct)));
    } catch {
      /* sem armazenamento */
    }
  };

  return (
    <div ref={box} className="flex min-h-0 flex-1">
      <div className="hidden min-h-0 min-w-0 lg:flex" style={{ width: `${pct}%` }}>
        {left}
      </div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Arraste para mudar a largura do documento"
        aria-valuenow={Math.round(pct)}
        tabIndex={0}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setPct((p) => Math.max(30, p - 5));
          if (e.key === "ArrowRight") setPct((p) => Math.min(75, p + 5));
        }}
        className="group hidden w-2 shrink-0 cursor-col-resize items-center justify-center bg-line/60 hover:bg-brand-100 focus-visible:bg-brand-100 focus-visible:outline-none lg:flex"
      >
        <span className="h-10 w-0.5 rounded-full bg-ink-muted/50 group-hover:bg-brand-500" aria-hidden />
      </div>
      <div className="min-h-0 min-w-0 flex-1">{right}</div>
    </div>
  );
}
