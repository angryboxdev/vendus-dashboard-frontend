import { act, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { DocumentViewer } from "./DocumentViewer.tsx";

// Imagem fictícia: chega para testar os gestos (o PDF precisaria do pdf.js).
const doc = { kind: "image", url: "data:image/png;base64,AAAA", fileName: "exemplo.png" } as never;

describe("Visualizador do documento — gestos (2026-12-08)", () => {
  // O jsdom não tem `scrollTo`: o zoom no cursor reposiciona a folha num frame seguinte, que pode correr
  // depois do fim do teste — por isso fica definido para o ficheiro todo (o jsdom é próprio de cada ficheiro).
  beforeAll(() => {
    Element.prototype.scrollTo ??= vi.fn() as never;
  });

  it("roda sozinha não faz zoom (percorre); Ctrl + roda / pinçar faz zoom e não deixa o navegador ampliar a página", () => {
    render(<DocumentViewer document={doc} />);
    const pages = screen.getByLabelText(/Páginas do documento/);
    const zoomLabel = () => screen.getAllByTitle("Página inteira (0)")[0]!.textContent;

    const plain = new WheelEvent("wheel", { deltaY: -100, bubbles: true, cancelable: true });
    act(() => void pages.dispatchEvent(plain));
    expect(plain.defaultPrevented).toBe(false);
    expect(zoomLabel()).toBe("Página");

    const pinch = new WheelEvent("wheel", { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true });
    act(() => void pages.dispatchEvent(pinch));
    expect(pinch.defaultPrevented).toBe(true);
    expect(zoomLabel()).toBe("128%");
  });
});
