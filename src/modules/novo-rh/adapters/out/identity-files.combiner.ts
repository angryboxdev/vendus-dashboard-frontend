/**
 * Frente e verso do mesmo documento em fotos separadas → um só PDF (uma página
 * por foto), para ficar como um único documento na ficha (cada categoria de
 * identificação tem um documento atual). Respeita a orientação EXIF das fotos
 * do telemóvel e limita o lado maior a 2000 px.
 */
const MAX_SIDE = 2000;

const isImage = (f: File) => f.type === "image/jpeg" || f.type === "image/png";

async function toJpeg(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Não foi possível preparar a imagem.");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return { dataUrl: canvas.toDataURL("image/jpeg", 0.85), width, height };
}

/**
 * Um ficheiro só → devolve-o tal como está. Várias fotos → um PDF. Se houver
 * algum PDF no grupo, fica o primeiro PDF (não se juntam PDFs no browser).
 */
export async function combineIdentityFiles(files: File[], baseName: string): Promise<File> {
  if (files.length === 1) return files[0]!;
  if (!files.every(isImage)) return files.find((f) => f.type === "application/pdf") ?? files[0]!;
  const { default: jsPDF } = await import("jspdf");
  let pdf: InstanceType<typeof jsPDF> | null = null;
  for (const f of files) {
    const img = await toJpeg(f);
    const orientation = img.width > img.height ? "landscape" : "portrait";
    if (!pdf) pdf = new jsPDF({ unit: "px", format: [img.width, img.height], orientation, compress: true });
    else pdf.addPage([img.width, img.height], orientation);
    pdf.addImage(img.dataUrl, "JPEG", 0, 0, img.width, img.height);
  }
  return new File([pdf!.output("blob")], `${baseName}.pdf`, { type: "application/pdf" });
}
