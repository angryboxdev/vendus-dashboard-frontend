import type { ReaderOptions } from "zxing-wasm/reader";
import type { IncomingFile } from "../../domain/ports/out/document-intake.port.ts";
import type { PhotoToolsPort } from "../../domain/ports/out/photo-tools.port.ts";

/**
 * Fotografias no browser (2026-12-13): converter para JPG o que o servidor não aceita e ler o QR da AT com
 * o zxing (o mesmo leitor do servidor). O WebAssembly é servido pela própria aplicação — por omissão a
 * biblioteca ia buscá-lo a uma CDN externa.
 */
// Carregado só quando se usa a fotografia (não pesa no arranque da aplicação).
let reader: Promise<typeof import("zxing-wasm/reader")> | null = null;
function loadReader() {
  reader ??= Promise.all([import("zxing-wasm/reader"), import("zxing-wasm/reader/zxing_reader.wasm?url")]).then(([zx, wasm]) => {
    zx.prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasm.default : prefix + path) } });
    return zx;
  });
  return reader;
}

const OPTIONS: ReaderOptions = { formats: ["QRCode"], tryHarder: true, tryRotate: true, tryInvert: true, tryDownscale: true, maxNumberOfSymbols: 8 };
const SERVER_TYPES = ["image/jpeg", "image/png"];
const MAX_BYTES = 20 * 1024 * 1024;

/**
 * Escada de escalas (2026-12-14, igual à do servidor): num talão real o zxing lia a 3100 px e falhava a 3000,
 * 2000 e 1600 px. Começa no máximo de 16 MP e desce 12% de cada vez até 600 px.
 */
const MAX_DECODE_PIXELS = 16_000_000;
const LADDER_BUDGET_MS = 5000;
export function scaleLadder(width: number, height: number): number[] {
  const first = Math.round(width * Math.min(1, Math.sqrt(MAX_DECODE_PIXELS / (width * height))));
  const widths = [first];
  for (let w = first * 0.88; w >= 600; w *= 0.88) widths.push(Math.round(w));
  return widths;
}

const isHeic = (f: IncomingFile) => /heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name);

async function toJpeg(blob: Blob, maxSide: number, quality: number): Promise<Blob> {
  const bitmap = await createImageBitmap(blob, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("canvas vazio"))), "image/jpeg", quality));
  } finally {
    bitmap.close();
  }
}

export class BrowserPhotoToolsAdapter implements PhotoToolsPort {
  async prepare(file: IncomingFile): Promise<{ ok: true; file: IncomingFile } | { ok: false; message: string }> {
    if (!(file.handle instanceof Blob)) return { ok: false, message: `Não foi possível ler «${file.name}».` };
    // JPG/PNG até 20 MB: como estão (a resolução toda — o QR da AT precisa dela).
    if (SERVER_TYPES.includes(file.type) && file.size <= MAX_BYTES) return { ok: true, file };
    try {
      // 6000 px chegam para qualquer QR; acima de 20 MB reduz-se mais e comprime-se mais.
      let jpeg = await toJpeg(file.handle, file.size > MAX_BYTES ? 4096 : 6000, 0.92);
      if (jpeg.size > MAX_BYTES) jpeg = await toJpeg(file.handle, 3000, 0.82);
      const name = `${file.name.replace(/\.[^.]+$/, "") || "fotografia"}.jpg`;
      return { ok: true, file: { name, type: "image/jpeg", size: jpeg.size, handle: new File([jpeg], name, { type: "image/jpeg" }) } };
    } catch {
      return {
        ok: false,
        message: isHeic(file)
          ? `«${file.name}» é uma fotografia HEIC que este navegador não consegue abrir. No iPhone: Definições › Câmara › Formatos › «Mais compatível», ou envie a fotografia a partir do Safari.`
          : `Não foi possível abrir a imagem «${file.name}» neste navegador. Use uma fotografia JPG ou PNG.`,
      };
    }
  }

  async readQrs(file: IncomingFile): Promise<string[]> {
    if (!(file.handle instanceof Blob)) return [];
    const { readBarcodes } = await loadReader();
    const valid = (results: Awaited<ReturnType<typeof readBarcodes>>) => [...new Set(results.filter((r) => r.isValid && r.text).map((r) => r.text))];
    // 1.º a fotografia tal como está (resolução toda).
    const direct = valid(await readBarcodes(file.handle, OPTIONS));
    if (direct.length) return direct;
    // Depois a escada de escalas, como no servidor (o padrão do QR interfere com a grelha de píxeis conforme a escala).
    let bitmap: ImageBitmap;
    try {
      bitmap = await createImageBitmap(file.handle, { imageOrientation: "from-image" });
    } catch {
      return [];
    }
    try {
      const t0 = Date.now();
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return [];
      for (const w of scaleLadder(bitmap.width, bitmap.height)) {
        if (Date.now() - t0 > LADDER_BUDGET_MS) break;
        canvas.width = w;
        canvas.height = Math.round((bitmap.height * w) / bitmap.width);
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const found = valid(await readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), OPTIONS));
        if (found.length) return found;
      }
      return [];
    } finally {
      bitmap.close();
    }
  }
}

/** Sem browser (protótipo em memória e testes): não converte e não lê QR. */
export class NoPhotoToolsAdapter implements PhotoToolsPort {
  async prepare(file: IncomingFile) {
    return { ok: true as const, file };
  }
  async readQrs(): Promise<string[]> {
    return [];
  }
}
