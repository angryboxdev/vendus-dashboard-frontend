import { useCallback, useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { IconChevronLeft, IconChevronRight, IconDownload, Skeleton } from "../../../../components/ui/index.ts";
import type { InvoiceDocument } from "../../domain/ports/out/invoice-api.port.ts";

/**
 * Visualizador do documento original (PDF via pdf.js, ou imagem): páginas em scroll contínuo,
 * miniaturas, zoom, ajustar à largura, rodar, descarregar, abrir noutro separador e imprimir.
 * O pdf.js é carregado só quando é preciso (fica fora do bundle inicial).
 */

type Zoom = "fit" | number;
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  const worker = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

export function DocumentViewer({ document: doc, className = "" }: { document: InvoiceDocument | null; className?: string }) {
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState<Zoom>("fit");
  const [rotation, setRotation] = useState(0);
  const [page, setPage] = useState(1);
  const [thumbs, setThumbs] = useState(false);
  const [width, setWidth] = useState(0);
  const scroller = useRef<HTMLDivElement>(null);
  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);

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

  // Largura disponível (para «ajustar à largura»).
  useEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Página visível → indicador «página X de N».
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
  }, [pdf, zoom, rotation]);

  const goTo = useCallback((n: number) => pageRefs.current[n - 1]?.scrollIntoView({ behavior: "smooth", block: "start" }), []);
  const stepZoom = (dir: 1 | -1) =>
    setZoom((z) => {
      const current = z === "fit" ? 1 : z;
      const next = dir > 0 ? ZOOM_STEPS.find((s) => s > current + 0.01) : [...ZOOM_STEPS].reverse().find((s) => s < current - 0.01);
      return next ?? current;
    });
  const print = () => {
    if (!doc) return;
    const frame = window.document.createElement("iframe");
    frame.style.display = "none";
    frame.src = doc.url;
    frame.onload = () => frame.contentWindow?.print();
    window.document.body.appendChild(frame);
    setTimeout(() => frame.remove(), 60_000);
  };

  const numPages = pdf?.numPages ?? 1;
  const tool = "inline-flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-surface-soft hover:text-navy-900 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500/40";

  return (
    <div className={`flex min-h-0 flex-col ${className}`}>
      <div className="flex flex-wrap items-center gap-1 border-b border-line bg-white px-2 py-1.5" role="toolbar" aria-label="Documento">
        {doc?.kind === "pdf" && numPages > 1 && (
          <button type="button" className={tool} aria-pressed={thumbs} onClick={() => setThumbs((t) => !t)}>Miniaturas</button>
        )}
        {doc?.kind === "pdf" && (
          <span className="flex items-center">
            <button type="button" className={tool} aria-label="Página anterior" disabled={page <= 1} onClick={() => goTo(page - 1)}><IconChevronLeft size={14} /></button>
            <span className="px-1 text-xs tabular-nums text-ink-secondary" aria-live="polite">Página {page} de {numPages}</span>
            <button type="button" className={tool} aria-label="Página seguinte" disabled={page >= numPages} onClick={() => goTo(page + 1)}><IconChevronRight size={14} /></button>
          </span>
        )}
        <span className="mx-1 h-5 w-px bg-line" aria-hidden />
        <button type="button" className={tool} aria-label="Diminuir zoom" onClick={() => stepZoom(-1)}>−</button>
        <span className="w-12 text-center text-xs tabular-nums text-ink-secondary">{zoom === "fit" ? "Largura" : `${Math.round(zoom * 100)}%`}</span>
        <button type="button" className={tool} aria-label="Aumentar zoom" onClick={() => stepZoom(1)}>+</button>
        <button type="button" className={tool} aria-pressed={zoom === "fit"} onClick={() => setZoom("fit")}>Ajustar à largura</button>
        <button type="button" className={tool} onClick={() => setRotation((r) => (r + 90) % 360)}>Rodar</button>
        <span className="ml-auto flex items-center gap-1">
          {doc && (
            <>
              <a className={tool} href={doc.url} download={doc.fileName}><IconDownload size={14} /><span className="ml-1 hidden sm:inline">Descarregar</span></a>
              <a className={tool} href={doc.url} target="_blank" rel="noreferrer">Abrir noutro separador</a>
              <button type="button" className={tool} onClick={print}>Imprimir</button>
            </>
          )}
        </span>
      </div>

      <div className="flex min-h-0 flex-1">
        {thumbs && pdf && (
          <nav className="w-28 shrink-0 space-y-3 overflow-y-auto border-r border-line bg-white p-3" aria-label="Miniaturas">
            {Array.from({ length: numPages }, (_, i) => (
              <button key={i} type="button" onClick={() => goTo(i + 1)} className={`block w-full rounded-md p-1 ${page === i + 1 ? "ring-2 ring-brand-500" : "hover:bg-surface-soft"}`} aria-label={`Ir para a página ${i + 1}`}>
                <PdfPage pdf={pdf} number={i + 1} scale={0.16} rotation={rotation} />
                <span className="mt-1 block text-center text-[10px] text-ink-muted">{i + 1}</span>
              </button>
            ))}
          </nav>
        )}
        <div ref={scroller} className="min-h-0 flex-1 overflow-auto bg-navy-900/[0.05] p-4" tabIndex={0} aria-label="Páginas do documento"
          onKeyDown={(e) => { if (e.key === "+" || e.key === "=") stepZoom(1); if (e.key === "-") stepZoom(-1); }}>
          {!doc && <div className="mx-auto max-w-[600px] space-y-3"><Skeleton className="h-[780px] w-full" /></div>}
          {doc?.kind === "image" && (
            <img
              src={doc.url}
              alt={`Documento ${doc.fileName}`}
              className="mx-auto origin-top rounded-md bg-white shadow-card transition-transform"
              style={{ width: zoom === "fit" ? "100%" : `${zoom * 100}%`, maxWidth: zoom === "fit" ? 900 : "none", transform: `rotate(${rotation}deg)` }}
            />
          )}
          {doc?.kind === "pdf" && failed && (
            <div className="mx-auto max-w-sm rounded-xl bg-white p-6 text-center shadow-card">
              <p className="text-sm font-medium text-navy-900">Não foi possível mostrar o documento.</p>
              <a href={doc.url} download={doc.fileName} className="mt-2 inline-block text-sm font-semibold text-brand-600 hover:underline">Descarregar o ficheiro</a>
            </div>
          )}
          {doc?.kind === "pdf" && !failed && !pdf && <div className="mx-auto max-w-[600px]"><Skeleton className="h-[780px] w-full" /></div>}
          {pdf && (
            <div className="flex flex-col items-center gap-4">
              {Array.from({ length: numPages }, (_, i) => (
                <div key={i} ref={(el) => { pageRefs.current[i] = el; }} data-page={i + 1} className="rounded-sm bg-white shadow-card">
                  <PdfPage pdf={pdf} number={i + 1} scale={zoom} fitWidth={Math.max(0, width - 8)} rotation={rotation} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Uma página desenhada num canvas (nítida em ecrãs de alta densidade). */
function PdfPage({ pdf, number, scale, fitWidth = 0, rotation }: { pdf: PDFDocumentProxy; number: number; scale: Zoom; fitWidth?: number; rotation: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    void pdf.getPage(number).then((p) => {
      if (cancelled || !canvas.current) return;
      const base = p.getViewport({ scale: 1, rotation });
      const s = scale === "fit" ? (fitWidth > 0 ? Math.min(fitWidth, 1100) / base.width : 1) : scale;
      const viewport = p.getViewport({ scale: s, rotation });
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
  }, [pdf, number, scale, fitWidth, rotation]);
  return <canvas ref={canvas} className="block max-w-none" />;
}
