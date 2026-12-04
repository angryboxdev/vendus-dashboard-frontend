import { useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";

const STORAGE_SLOT = "finance-v2.rightWidth.v2";
const MIN = 360;
const MAX = 960;

function readWidth(fallback: number): number {
  try {
    const v = Number(localStorage.getItem(STORAGE_SLOT));
    return v >= MIN && v <= MAX ? v : fallback;
  } catch {
    return fallback;
  }
}

/**
 * Documento | painel com um divisor arrastável (em ecrãs largos). O painel direito tem largura fixa
 * (compacto por omissão) e o documento fica com o resto; quem confere linha a linha estreita o painel
 * e o zoom do documento acompanha. A largura escolhida fica guardada neste browser.
 */
export function SplitPane({ left, right, initialRight = 660 }: { left: ReactNode; right: ReactNode; initialRight?: number }) {
  const [width, setWidth] = useState(() => readWidth(initialRight));
  const box = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const save = (w: number) => {
    try {
      localStorage.setItem(STORAGE_SLOT, String(Math.round(w)));
    } catch {
      /* sem armazenamento */
    }
  };
  const onDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragging.current || !box.current) return;
    const r = box.current.getBoundingClientRect();
    setWidth(Math.min(MAX, Math.max(MIN, r.right - e.clientX)));
  };
  const onUp = () => {
    dragging.current = false;
    save(width);
  };

  return (
    <div ref={box} className="flex min-h-0 flex-1">
      <div className="hidden min-h-0 min-w-0 flex-1 lg:flex">{left}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Arraste para mudar a largura do painel"
        aria-valuenow={Math.round(width)}
        tabIndex={0}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onDoubleClick={() => {
          setWidth(initialRight);
          save(initialRight);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setWidth((w) => Math.min(MAX, w + 40));
          if (e.key === "ArrowRight") setWidth((w) => Math.max(MIN, w - 40));
        }}
        title="Arraste para ajustar · duplo clique para repor"
        className="group relative z-10 -mx-1 hidden w-2 shrink-0 cursor-col-resize items-center justify-center focus-visible:outline-none lg:flex"
      >
        <span className="h-12 w-1 rounded-full bg-navy-900/15 transition-colors group-hover:bg-brand-500 group-focus-visible:bg-brand-500" aria-hidden />
      </div>
      <div className="min-h-0 min-w-0 flex-1 lg:flex-none lg:basis-[var(--rw)]" style={{ ["--rw" as string]: `${width}px` }}>
        {right}
      </div>
    </div>
  );
}
