/**
 * Ecrãs em que a barra lateral recolhe sozinha (só ícones) para dar a largura ao documento: a ficha e a
 * revisão de uma fatura, com o PDF ao lado do painel (2026-12-08). A preferência guardada do utilizador
 * não muda; ao sair destes ecrãs volta como estava.
 */
const DOCUMENT_ROUTES = [/^\/prototipo\/financeiro\/faturas\/(rever\/)?[^/]+\/?$/];

export function autoCollapsesSidebar(pathname: string): boolean {
  return DOCUMENT_ROUTES.some((r) => r.test(pathname));
}
