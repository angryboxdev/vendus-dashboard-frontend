/**
 * Ecrãs em que a barra lateral recolhe sozinha (só ícones) para dar a largura ao documento: a ficha e a
 * revisão de uma fatura, com o PDF ao lado do painel (2026-12-08). A preferência guardada do utilizador
 * não muda; ao sair destes ecrãs volta como estava. Também o mês da conciliação bancária (2026-12-11):
 * a lista e o painel do movimento lado a lado precisam da largura.
 */
const DOCUMENT_ROUTES = [
  /^\/prototipo\/financeiro\/faturas\/(rever\/)?[^/]+\/?$/,
  /^\/financial\/bank-statements\/banks\/[^/]+\/accounts\/[^/]+\/\d{4}\/\d{1,2}\/?$/,
];

export function autoCollapsesSidebar(pathname: string): boolean {
  return DOCUMENT_ROUTES.some((r) => r.test(pathname));
}
