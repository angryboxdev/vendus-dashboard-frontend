import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { AppIcon, IconChevronLeft, IconChevronRight, IconDownload, Skeleton } from "../../../../components/ui/index.ts";
import { GLASS_PILL } from "./glass.ts";
import type { InvoiceDocument } from "../../domain/ports/out/invoice-api.port.ts";
import { groupRows, locateLine, type LineToLocate, type TextItem, type TextRow } from "../../domain/services/line-locator.ts";

/**
 * Visualizador do documento original (PDF via pdf.js, ou imagem).
 * - Abre com a **página inteira** visível (A4 completo).
 * - **Ctrl + roda do rato** ou **pinçar** no touchpad = zoom no ponto do cursor; roda sozinha ou dois
 *   dedos = percorrer o documento; com zoom, **arrastar** move a folha.
 * - Páginas: setas, miniaturas ou PageUp/PageDown. Também: largura, rodar, descarregar,
 *   abrir noutro separador e imprimir. O pdf.js é carregado só quando é preciso.
 * - `focusLine`: procura a linha da fatura no texto do PDF, faz zoom até ela e realça-a a amarelo
 *   (PDFs com texto; num digitalizado avisa que não encontrou).
 */

type Zoom = "page" | "width" | number;
const MIN_ZOOM = 0.2;
const MAX_ZOOM = 5;
const PADDING = 32;

async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

export function DocumentViewer({
  document: doc,
  className = "",
  focusLine = null,
  hoverLine = null,
  overlay,
}: {
  document: InvoiceDocument | null;
  className?: string;
  /** Linha a procurar; `key` muda a cada pedido (o mesmo clique volta a fazer zoom). */
  focusLine?: { key: number; line: LineToLocate } | null;
  /** Linha sob o rato: só realce a amarelo, sem zoom nem scroll (o zoom é no clique). */
  hoverLine?: { id: string; line: LineToLocate } | null;
  /** Barra flutuante por cima do documento (ex.: «conferir linha a linha»). */
  overlay?: ReactNode;
}) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState<Zoom>("page");
  const [rotation, setRotation] = useState(0);
  const [page, setPage] = useState(1);
  const [thumbs, setThumbs] = useState(false);
  const [box, setBox] = useState({ width: 0, height: 0 });
  /** Tamanho da 1.ª página (ou da imagem) à escala 1, já com a rotação. */
  const [base, setBase] = useState<{ w: number; h: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [mark, setMark] = useState<TextRow | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [hoverMark, setHoverMark] = useState<TextRow | null>(null);
  /** A linha sob o rato não foi encontrada no texto do documento (aviso discreto). */
  const [hoverMiss, setHoverMiss] = useState(false);
  const rowsCache = useRef<Promise<TextRow[]> | null>(null);

  // Carrega o PDF.
  useEffect(() => {
    if (!doc || doc.kind !== "pdf") return;
    let cancelled = false;
    let task: { destroy: () => Promise<void> } | null = null;
    loadPdfjs()
      .then((pdfjs) => {
        const t = pdfjs.getDocument({ url: doc.url });
        task = t;
        return t.promise;
      })
      .then((p) => {
        if (cancelled) return;
        setPdf(p);
        setFailed(false);
        setPage(1);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      setPdf(null);
      void task?.destroy();
    };
  }, [doc]);

  // Tamanho da página à escala 1 (para «página inteira» e «largura»).
  useEffect(() => {
    if (!pdf) return;
    let alive = true;
    void pdf.getPage(1).then((p) => {
      const v = p.getViewport({ scale: 1, rotation });
      if (alive) setBase({ w: v.width, h: v.height });
    });
    return () => {
      alive = false;
    };
  }, [pdf, rotation]);

  // Área disponível.
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setBox({ width: entry!.contentRect.width, height: entry!.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const scaleFor = useCallback(
    (z: Zoom): number => {
      if (typeof z === "number") return z;
      if (!base || box.width === 0) return 1;
      const byWidth = (box.width - PADDING) / base.w;
      return z === "width" ? byWidth : Math.min(byWidth, (box.height - PADDING) / base.h);
    },
    [base, box],
  );
  const scale = scaleFor(zoom);

  // Página visível → «página X de N».
  useEffect(() => {
    const root = scroller.current;
    if (!root || !pdf || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (top) setPage(Number((top.target as HTMLElement).dataset.page));
      },
      { root, threshold: [0.25, 0.5, 0.75] },
    );
    pageRefs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, [pdf, scale, rotation]);

  // Zoom no ponto do cursor (2026-12-08): Ctrl + roda do rato, ou pinçar no touchpad (o navegador envia-o
  // como roda com Ctrl; no Safari como «gesture»). Roda sozinha / dois dedos = percorrer o documento.
  // A escala corrente vive num ref: os eventos do touchpad chegam mais depressa do que a página redesenha.
  const scaleNow = useRef(scale);
  scaleNow.current = scale;
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const zoomAt = (next: number, clientX: number, clientY: number) => {
      const current = scaleNow.current;
      next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, next));
      if (next === current) return;
      const rect = el.getBoundingClientRect();
      const cx = clientX - rect.left;
      const cy = clientY - rect.top;
      const ratio = next / current;
      const left = (el.scrollLeft + cx) * ratio - cx;
      const top = (el.scrollTop + cy) * ratio - cy;
      scaleNow.current = next;
      setZoom(next);
      requestAnimationFrame(() => el.scrollTo({ left, top }));
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return; // scroll normal
      e.preventDefault(); // não deixa o navegador fazer zoom à página toda
      // Rato: passos de ~100 → ±22 %; pinça: passos pequenos → zoom contínuo.
      const step = Math.max(-50, Math.min(50, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY));
      zoomAt(scaleNow.current * Math.exp(-step * 0.005), e.clientX, e.clientY);
    };
    type Gesture = Event & { scale: number; clientX: number; clientY: number };
    let gestureStart = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureStart = scaleNow.current;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as Gesture;
      zoomAt(gestureStart * g.scale, g.clientX, g.clientY);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onGestureStart);
    el.addEventListener("gesturechange", onGestureChange);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
    };
  }, []);

  // Texto do PDF com posições (lido uma vez por documento).
  const textRows = useCallback(async (): Promise<TextRow[]> => {
    if (!pdf) return [];
    rowsCache.current ??= (async () => {
      const items: TextItem[] = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const content = await (await pdf.getPage(n)).getTextContent();
        for (const it of content.items) {
          if (!("str" in it)) continue;
          const [, , c, d, e, f] = it.transform as number[];
          items.push({ page: n, str: it.str, x: e!, y: f!, width: it.width, height: it.height || Math.hypot(c!, d!) });
        }
      }
      return groupRows(items);
    })();
    return rowsCache.current;
  }, [pdf]);

  useEffect(() => {
    rowsCache.current = null;
  }, [pdf]);

  useEffect(() => {
    if (!focusLine || !pdf || !base || box.width === 0) return;
    let alive = true;
    void textRows().then((rows) => {
      if (!alive) return;
      const row = locateLine(rows, focusLine.line);
      if (!row) {
        setMark(null);
        setNotFound(true);
        setTimeout(() => alive && setNotFound(false), 3500);
        return;
      }
      setNotFound(false);
      setRotation(0);
      setMark(row);
      // Zoom: a linha inteira (da descrição ao valor) a ocupar a largura visível; nunca menos que a
      // largura da página.
      const byWidth = (box.width - PADDING) / base.w;
      const target = Math.max(byWidth, Math.min(MAX_ZOOM, (box.width - PADDING) / (row.x1 - row.x0 + 40)));
      setZoom(target);
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const el = scroller.current;
          const pageEl = pageRefs.current[row.page - 1];
          if (!el || !pageEl) return;
          const rowTop = pageEl.offsetTop + (base.h - row.y1) * target;
          const rowHeight = (row.y1 - row.y0) * target;
          el.scrollTo({ top: rowTop - el.clientHeight / 2 + rowHeight / 2, left: pageEl.offsetLeft + row.x0 * target - 20, behavior: "smooth" });
        }),
      );
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusLine?.key, pdf, base !== null, box.width > 0]);

  useEffect(() => {
    if (!hoverLine || !pdf) {
      setHoverMark(null);
      setHoverMiss(false);
      return;
    }
    let alive = true;
    void textRows()
      .then((rows) => {
        if (!alive) return;
        const found = locateLine(rows, hoverLine.line);
        setHoverMark(found);
        setHoverMiss(found === null);
      })
      .catch(() => alive && setHoverMiss(true));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hoverLine?.id, pdf]);

  const goTo = useCallback((n: number) => pageRefs.current[n - 1]?.scrollIntoView({ behavior: "smooth", block: "start" }), []);
  const stepZoom = (dir: 1 | -1) => setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale * (dir > 0 ? 1.25 : 0.8))));
  const print = () => {
    if (!doc) return;
    const frame = window.document.createElement("iframe");
    frame.style.display = "none";
    frame.src = doc.url;
    frame.onload = () => frame.contentWindow?.print();
    window.document.body.appendChild(frame);
    setTimeout(() => frame.remove(), 60_000);
  };

  // Arrastar para mover a folha (quando o zoom a faz passar da área visível).
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = scroller.current;
    if (!el || e.button !== 0) return;
    drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
    setDragging(true);
    el.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = scroller.current;
    if (!el || !drag.current) return;
    el.scrollLeft = drag.current.left - (e.clientX - drag.current.x);
    el.scrollTop = drag.current.top - (e.clientY - drag.current.y);
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };

  const numPages = pdf?.numPages ?? 1;

  return (
    <div className={`flex min-h-0 min-w-0 flex-col overflow-hidden ${className}`}>
      <div className="flex min-h-0 min-w-0 flex-1">
        {thumbs && pdf && (
          <nav className="w-28 shrink-0 space-y-3 overflow-y-auto border-r border-white/60 bg-white/40 p-3 pt-16 backdrop-blur-xl" aria-label="Miniaturas">
            {Array.from({ length: numPages }, (_, i) => (
              <button key={i} type="button" onClick={() => goTo(i + 1)} className={`block w-full rounded-md p-1 ${page === i + 1 ? "ring-2 ring-brand-500" : "hover:bg-surface-soft"}`} aria-label={`Ir para a página ${i + 1}`}>
                <PdfPage pdf={pdf} number={i + 1} scale={0.16} rotation={rotation} />
                <span className="mt-1 block text-center text-[10px] text-ink-muted">{i + 1}</span>
              </button>
            ))}
          </nav>
        )}
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center px-3">
          <div className={`${GLASS_PILL} pointer-events-auto flex max-w-full items-center gap-0.5 overflow-x-auto px-1.5 py-1`} role="toolbar" aria-label="Documento">
            {doc?.kind === "pdf" && numPages > 1 && (
              <>
                <ToolButton label="Miniaturas" pressed={thumbs} onClick={() => setThumbs((t) => !t)}><AppIcon name="thumbnails" size={16} /></ToolButton>
                <Divider />
              </>
            )}
            {doc?.kind === "pdf" && (
              <>
                <ToolButton label="Página anterior (PageUp)" disabled={page <= 1} onClick={() => goTo(page - 1)}><IconChevronLeft size={16} /></ToolButton>
                <span className="min-w-[3.25rem] text-center text-xs font-medium tabular-nums text-navy-900" aria-live="polite">{page} / {numPages}</span>
                <ToolButton label="Página seguinte (PageDown)" disabled={page >= numPages} onClick={() => goTo(page + 1)}><IconChevronRight size={16} /></ToolButton>
                <Divider />
              </>
            )}
            <ToolButton label="Diminuir zoom (−)" onClick={() => stepZoom(-1)}><AppIcon name="zoomOut" size={16} /></ToolButton>
            <button type="button" title="Página inteira (0)" onClick={() => setZoom("page")} className="min-w-[3.25rem] rounded-lg px-1 py-1 text-center text-xs font-semibold tabular-nums text-navy-900 hover:bg-navy-900/5">
              {zoom === "page" ? "Página" : zoom === "width" ? "Largura" : `${Math.round(scale * 100)}%`}
            </button>
            <ToolButton label="Aumentar zoom (+)" onClick={() => stepZoom(1)}><AppIcon name="zoomIn" size={16} /></ToolButton>
            <ToolButton label="Página inteira (0)" pressed={zoom === "page"} onClick={() => setZoom("page")}><AppIcon name="fitPage" size={15} /></ToolButton>
            <ToolButton label="Ajustar à largura" pressed={zoom === "width"} onClick={() => setZoom("width")}><AppIcon name="fitWidth" size={16} /></ToolButton>
            <ToolButton label="Rodar" onClick={() => setRotation((r) => (r + 90) % 360)}><AppIcon name="rotate" size={15} /></ToolButton>
            {doc && (
              <>
                <Divider />
                <a href={doc.url} download={doc.fileName} title="Descarregar" aria-label="Descarregar" className={TOOL}><IconDownload size={16} /></a>
                <a href={doc.url} target="_blank" rel="noreferrer" title="Abrir noutro separador" aria-label="Abrir noutro separador" className={TOOL}><AppIcon name="external" size={15} /></a>
                <ToolButton label="Imprimir" onClick={print}><AppIcon name="print" size={15} /></ToolButton>
              </>
            )}
          </div>
        </div>
        {hoverMiss && !notFound && (
          <p role="status" className="absolute left-1/2 top-16 z-10 -translate-x-1/2 rounded-full bg-white/90 px-3 py-1 text-[11px] text-ink-secondary shadow-card backdrop-blur">
            Esta linha não aparece no texto do documento
          </p>
        )}
        {notFound && (
          <p role="status" className="absolute left-1/2 top-16 z-10 -translate-x-1/2 fv2-floatbar rounded-full px-3 py-1.5 text-xs shadow-pop">
            Não encontrei esta linha no texto do documento (pode ser uma digitalização).
          </p>
        )}
        {overlay && <div className="pointer-events-none absolute inset-x-0 bottom-3 z-10 flex justify-center px-3 [&>*]:pointer-events-auto">{overlay}</div>}
        <div
          ref={scroller}
          className={`relative min-h-0 flex-1 select-none overflow-auto px-4 pb-4 pt-16 ${dragging ? "cursor-grabbing" : "cursor-grab"}`}
          tabIndex={0}
          aria-label="Páginas do documento — Ctrl + roda do rato ou pinçar para zoom, arrastar para mover"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={(e) => {
            if (e.key === "+" || e.key === "=") stepZoom(1);
            if (e.key === "-") stepZoom(-1);
            if (e.key === "0") setZoom("page");
            if (e.key === "PageDown") { e.preventDefault(); goTo(Math.min(numPages, page + 1)); }
            if (e.key === "PageUp") { e.preventDefault(); goTo(Math.max(1, page - 1)); }
          }}
        >
          {!doc && <div className="mx-auto max-w-[600px]"><Skeleton className="h-[780px] w-full" /></div>}
          {doc?.kind === "image" && (
            <img
              src={doc.url}
              alt={`Documento ${doc.fileName}`}
              draggable={false}
              onLoad={(e) => setBase({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              className="mx-auto block max-w-none rounded-md bg-white shadow-card"
              style={base ? { width: base.w * scale, transform: `rotate(${rotation}deg)` } : { maxWidth: "100%" }}
            />
          )}
          {doc?.kind === "pdf" && failed && (
            <div className="mx-auto max-w-sm rounded-xl bg-white p-6 text-center shadow-card">
              <p className="text-sm font-medium text-navy-900">Não foi possível mostrar o documento.</p>
              <a href={doc.url} download={doc.fileName} className="mt-2 inline-block text-sm font-semibold text-brand-600 hover:underline">Descarregar o ficheiro</a>
            </div>
          )}
          {doc?.kind === "pdf" && !failed && (!pdf || !base) && <div className="mx-auto max-w-[600px]"><Skeleton className="h-[780px] w-full" /></div>}
          {pdf && base && (
            <div className="flex min-w-max flex-col items-center gap-4">
              {Array.from({ length: numPages }, (_, i) => (
                <div
                  key={i}
                  ref={(el) => { pageRefs.current[i] = el; }}
                  data-page={i + 1}
                  className="fv2-paper relative overflow-hidden rounded-md shadow-pop ring-1 ring-black/5"
                  // Tamanho imediato (o canvas redesenha depois): o zoom no cursor não salta.
                  style={{ width: Math.floor(base.w * scale), minHeight: Math.floor(base.h * scale) }}
                >
                  <PdfPage pdf={pdf} number={i + 1} scale={scale} rotation={rotation} />
                  {hoverMark && hoverMark !== mark && hoverMark.page === i + 1 && rotation === 0 && (
                    <span
                      aria-hidden
                      className="fv2-mark-hover pointer-events-none absolute rounded-sm transition-opacity"
                      style={{
                        left: hoverMark.x0 * scale - 4,
                        top: (base.h - hoverMark.y1) * scale - 3,
                        width: (hoverMark.x1 - hoverMark.x0) * scale + 8,
                        height: (hoverMark.y1 - hoverMark.y0) * scale + 6,
                      }}
                    />
                  )}
                  {mark && mark.page === i + 1 && rotation === 0 && (
                    <span
                      aria-hidden
                      className="fv2-mark pointer-events-none absolute rounded-sm motion-safe:animate-motion-fade"
                      style={{
                        left: mark.x0 * scale - 4,
                        top: (base.h - mark.y1) * scale - 3,
                        width: (mark.x1 - mark.x0) * scale + 8,
                        height: (mark.y1 - mark.y0) * scale + 6,
                      }}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
        </div>
      </div>
    </div>
  );
}

/** Uma página desenhada num canvas (nítida em ecrãs de alta densidade). */
function PdfPage({ pdf, number, scale, rotation }: { pdf: PDFDocumentProxy; number: number; scale: number; rotation: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    void pdf.getPage(number).then((p) => {
      if (cancelled || !canvas.current) return;
      const viewport = p.getViewport({ scale, rotation });
      const ratio = window.devicePixelRatio || 1;
      const el = canvas.current;
      el.width = Math.floor(viewport.width * ratio);
      el.height = Math.floor(viewport.height * ratio);
      el.style.width = `${Math.floor(viewport.width)}px`;
      el.style.height = `${Math.floor(viewport.height)}px`;
      const render = p.render({ canvas: el, viewport, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined });
      task = render;
      render.promise.catch(() => undefined);
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [pdf, number, scale, rotation]);
  return <canvas ref={canvas} className="block max-w-none" />;
}

const TOOL =
  "fv2-tool inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-ink-secondary transition-colors hover:bg-navy-900/5 hover:text-navy-900 disabled:opacity-30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40";

function ToolButton({ label, onClick, disabled, pressed, children }: { label: string; onClick: () => void; disabled?: boolean; pressed?: boolean; children: ReactNode }) {
  return (
    <button type="button" title={label} aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick} className={TOOL}>
      {children}
    </button>
  );
}

function Divider() {
  return <span className="mx-1 h-5 w-px shrink-0 bg-navy-900/10" aria-hidden />;
}
