# Módulo: cash-flow

> Status: ativo
> Última atualização: 2026-12-08 (Fluxo de caixa V2 no novo desenho: «Operacional | Real», saldo nos bancos, passagens — backend `.scratch/fluxo-caixa-v2/spec.md`). Antes: 2026-12-07 (aviso de mês incompleto: `StatementCoverageNotice` no Fluxo de caixa, na DRE e no Controle geral — backend `.scratch/aviso-mes-incompleto/spec.md`). Antes: 2026-12-02 (vendas do delivery pela Análise de Vendas; «Ads e oferecidas» lançados à mão no fim do mês — ADR-0048 do backend). Antes: 2026-10-27 (conferência de vendas; parâmetros do mês no Mapa; DRE com delivery em bruto)

## Propósito

Página **Mapa de rentabilidade → Fluxo de caixa** (`/dre/fluxo-caixa`), só a partir do banco: resultado do mês (entradas − saídas de todas as contas), gráfico acumulado com o período anterior a tracejado, % das saídas justificada, entradas por tipo e despesas por categoria (as 3 maiores + «Ver mais»; cada grupo abre o detalhe por categoria). Não calcula nada de negócio: o backend (módulo `cash-flow`, `GET /api/reports/dre/fluxo-caixa`) categoriza as saídas e faz os totais. O período vem do seletor do Mapa (`DrePeriodContext`, via `pages/dre/FluxoCaixaPage.tsx`).

## Conceitos do domínio

- **CashFlowReport** — contrato do endpoint (cêntimos): `days` / `previousDays`, `totals` / `previousTotals`, `inflowKinds`, `categories` (grupo de centro de custo ou «por classificar» pelo tipo do banco) e `justification`.
- **Comparação** — no mês corrente, com os mesmos dias do mês anterior; num mês fechado, com o mês anterior inteiro (decidido no backend).
- **CoverageSummary** (`statement-coverage.ts`) — extratos do mês: `complete`, `severity` (`none` / `info` / `warning`), contas em falta com `missingRanges` e `bankId`. Vem em `CashFlowReport.coverage { current, previous }` e `DreReport.coverage`; opcional (servidores antigos não o mandam).
- **Regras da vista** (`cash-flow-view.ts`, puras): linhas do gráfico acumuladas e alinhadas pelo dia do mês, variação em %, rótulos «1–16 out.», totais até um dia (tooltip), mês futuro.

## Ports

### Entrada (use cases)

- `GetCashFlowPort` — relatório de um mês.
- `GetDrePort`, `GetSalesReconciliationPort`, `GetDreParametersPort` / `SaveDreParametersPort` — DRE, conferência de vendas e parâmetros do mês.
- `SaveDreDeliveryExtrasPort` — ads e mercadoria oferecida do mês por plataforma.
- `GetCashFlowToClassifyPort` — maiores movimentos por classificar e passagens prováveis do mês (null sem permissão de Bancos).
- `ConfirmPassThroughPort` — confirma uma passagem (entrada + saída).

### Saída (dependências do domínio)

- `CashFlowApiPort` — `getCashFlow`, `getToHandle`, `getDre`, `getSalesReconciliation`, `getDreParameters`, `saveDreParameters`, `saveDeliveryExtras`, `getToClassify`, `confirmPassThrough`.

## Adapters

### Entrada (UI)

- `CashFlowView` + `useCashFlow` (React Query, chave `["cash-flow", ano, mês]`; mês futuro não faz pedido).
- `CashFlowChartCard` (recharts), `CashFlowSidePanel`, `ExpenseCategoriesCard`.
- `CashFlowV2View` (novo desenho, atrás do `NewScreenOr` em `pages/dre/FluxoCaixaPage.tsx`; `?anterior=1` → `CashFlowView`) + cartões em `cash-flow-v2-cards.tsx`; `useCashFlowMode` (localStorage `cash-flow:mode`) e `useCashFlowToClassify` (chave `["cash-flow-to-classify", ano, mês]`; confirmar refaz o relatório). Contas em `domain/services/cash-flow-flows.ts` (puras).
- `StatementCoverageNotice` — topo do Fluxo de caixa, da DRE e do Controle geral: ✓ discreto «Extratos completos», ou aviso com as contas em falta (dias em DD/MM) e «Importar extrato» → `/financial/bank-statements/banks/:bankId/accounts/:accountId/:ano/:mês`. Regras em `statement-coverage-view.ts` (puras).

### Saída

- `HttpCashFlowApiAdapter` → `GET /api/reports/dre/fluxo-caixa`, `/resultado`, `/conferencia-vendas`, `GET|PUT /parametros`, `PUT /plataformas-extras` (sempre `?year&month`) e `/fluxo-caixa/para-tratar`; `GET /fluxo-caixa/por-classificar` (403 → null) e `POST /fluxo-caixa/passagens` (204).

## Decisões de design

- **Fluxo de caixa V2 (2026-12-08, decisões do utilizador):** variante A «Painel» do protótipo; abre em **Operacional** (só a operação) e o browser lembra-se de **Real** (operação + investimento + financiamento + por classificar); substitui a página atrás do interruptor do novo desenho, com «Página anterior». O servidor manda as linhas por atividade (`flows`) e o ecrã só filtra pelo modo — trocar de modo não faz pedidos. Os descritivos dos movimentos (nomes de pessoas/empresas) só chegam por `por-classificar`, com a permissão de Bancos; sem ela aparecem só as contagens. Passagem provável → «Confirmar passagem» (os dois movimentos deixam de contar). Sem `flows` (servidor antigo) mostra a página anterior.

- **Aviso de mês incompleto (2026-12-07, decisões do utilizador Q1–Q6 na spec do backend):** o servidor decide a severidade — `info` (neutro) no mês corrente, porque os extratos chegam com atraso e se conta só até ontem; `warning` (âmbar) num mês fechado; completo → ✓ discreto (Q5). Não bloqueia nada. No Fluxo de caixa, se o mês de comparação estiver incompleto, uma nota curta avisa que a variação pode não ser fiável. Sem `coverage` na resposta, não se mostra nada.

- **Marketing das plataformas antes da receita líquida (decisão do utilizador, 2026-11-02):** retido na liquidação como a comissão, sai na linha «Marketing das plataformas» logo a seguir às comissões; a linha «Marketing» das despesas fica só com o marketing próprio. Cada plataforma (ao abrir «Vendas das plataformas») mostra venda sem IVA − comissão − marketing (− promoções e taxas) = líquido. O lucro não muda.
- **Controle geral (2026-10-28, `/dre/controle-geral`, aberto pelo botão «Controle geral» da DRE; sem entrada no menu):** modelo da folha do utilizador — despesas por grupo **com IVA** (`controle-geral.ts`; revisto 2026-11-01): DC = pessoal; DF = estrutura + administrativo + resultado financeiro; DV = custos variáveis + outros + outros pelo extrato + comissões das plataformas + promoções/reembolsos + comissão do TPA; DP = marketing + marketing das plataformas; DI = CMV + embalagens e descartáveis (custo variável na DRE, tirado de DV); DIVA = todo o IVA das vendas (IVA a reduzir + IVA a pagar, como na folha); DE = despesa de empréstimos dos parâmetros do mês (lançada à mão — decisão do utilizador, 2026-11-01). Investimentos (CAPEX) e «Fora da DRE» ficam de fora, como no lucro da DRE. Faturação com IVA = restaurante (Vendus) com IVA + **venda com IVA das plataformas** (`platformsGrossCents`, antes das promoções — corrigido 2026-11-02: somava a venda sem IVA antes das promoções com o IVA depois delas e ficava abaixo do extrato); promoções em DV com o seu IVA (`grossCents − netCents − salesVatCents`), por isso o saldo não muda; «despesas totais − IVA a reduzir»; variável renda = % da faturação acima do limite (parâmetros do mês; ex.: 8% acima de 19 000 €); saldo = faturação − (despesas − IVA a reduzir) − variável renda (≈ lucro líquido da DRE − empréstimos − renda variável); gráfico circular (paleta categórica validada; a tabela dá os valores). Cada grupo com pagamentos no banco abre a mesma lista de pagamentos da DRE (várias linhas de uma vez).
- **Saldo acumulado (2026-10-28):** coluna recolhível na demonstração de resultados (`withRunningBalance`): receitas somam, custos e o que fica fora da operação subtraem, subtotais mostram o saldo nesse ponto (iguais ao próprio subtotal); a escolha mostrar/recolher fica no `localStorage` do browser (por omissão, visível).
- **Parâmetros do mês × extratos (2026-10-28):** nas plataformas com extratos no mês (`source: "statements"`), o marketing aparece só para leitura (o dos extratos; o manual não conta) e as taxas de delivery (IVA das vendas, comissão, IVA da comissão, IVA do marketing) dizem a que plataformas ainda se aplicam (`deliveryParametersUse`); nada se conta duas vezes porque a DRE só usa os parâmetros nas plataformas reconstituídas pelo banco.
- **Plataformas pelos extratos (F3b, 2026-10-28):** cada plataforma da DRE traz `source` (`statements` = extratos importados em «Plataformas de delivery»; `bank` = reconstituída do recebido). Com extratos, as promoções e os reembolsos/outras taxas entram numa linha própria, «Promoções e reembolsos das plataformas», que deduz à receita como as comissões; a dica das vendas diz a origem.
- **Ajustes manuais no Mapa (Menu V1, 2026-10-27)** — Custos Fixos e Custos Variáveis saíram do menu; a linha «Ajustes manuais» da DRE tem ligações para essas páginas (só as que a pessoa pode abrir; `useOptionalAuth`, para funcionar sem sessão nos testes).

- **Só o banco** (decisão do utilizador, 2026-10-26): as vendas do Vendus ficam para a DRE.
- **Nomes dos tipos de movimento** reutilizam `MOVEMENT_KIND_LABELS` do módulo `bank-statements` (o backend devolve só a chave), para coincidirem com a conciliação bancária.
- **Cores do gráfico em HEX** (`cash-flow-format.ts`): o recharts não aceita classes; verde/vermelho só como estados (entradas/saídas), como no kit.
- **Saídas: descida = verde** na variação (`Delta goodWhenDown`).

## Como testar

- `VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=teste-ficticio npx vitest run src/modules/cash-flow`

## Para tratar

`ToHandleCard` no topo do painel lateral (`useCashFlowToHandle`, `GetCashFlowToHandlePort`): «A pagar» com o valor em atraso (→ `/financial/payable-entries`) e «N documentos por arrumar» = faturas por rever (→ `/financial/invoices`). Estado atual, não depende do mês. O endpoint exige a permissão de Contas a pagar: com 403 o adapter devolve `null` e o painel não aparece.

## DRE (Mapa)

`DreView` + `useDre` substitui o conteúdo de **Mapa de rentabilidade → Mapa** (`/dre/demonstrativo`). **DRE em cascata** (`composeDreStatement`, `domain/services/dre-statement.ts`): vendas do restaurante (cartão / dinheiro / outros) e das plataformas → receita bruta → (−) comissões das plataformas → (−) comissões do TPA (taxa do mês × vendido em cartão; chega com as vendas do restaurante) → receita líquida → (−) CMV → lucro bruto → (−) custos variáveis → margem de contribuição → (−) pessoal, estrutura, administrativo, marketing (+ marketing das plataformas), outros, outros gastos pelo extrato → resultado operacional → (−) resultado financeiro → **lucro líquido da operação** (antes de amortizações e IRC); depois, o bloco **«Fora da operação — não conta no lucro»** (CAPEX + `expenses.offOperation`: retiradas de sócios, capital de empréstimos, cauções) e o «Saldo depois de investimentos e retiradas». Cada rubrica de gastos do banco tem um botão «Ver pagamentos» (`DrePaymentsDrawer`, `GET /api/reports/dre/pagamentos`, só com «Bancos & conciliação» — `finance.banking`): os pagamentos agrupados pela categoria, com a data do pagamento e a da fatura (competência), o documento e a base do IVA (`groupDreEntries`); as faturas do mês ainda por pagar aparecem como «Por pagar» (`paidOn = null`) e o total delas no painel «Confiança dos gastos»; CAPEX à parte, fora do resultado; % da receita líquida em cada linha; detalhe abrível (categorias, ou o tipo do extrato quando não há fatura). Gastos só do extrato bancário (sem ajustes manuais — decisão do utilizador, 2026-10-27). IVA do mês e «Confiança dos gastos» no painel lateral.

**Carregamento independente** (`useDre`): dois pedidos em paralelo — os custos do banco (`GET /api/reports/dre/resultado?restaurante=0`, segundos) e as vendas do restaurante (`GET /api/reports/dre/vendas-restaurante`, Vendus, até um minuto na primeira abertura do mês). Cada linha aparece logo que a sua parte chega, por qualquer ordem; subtotais e lucro só com as duas. Avisos: «As vendas do restaurante estão a carregar» (mais demorado na primeira vez do mês) / «Os custos do banco estão a carregar»; erro de uma parte não esconde a outra.

**Parâmetros do mês** (botão no Mapa → `DreParametersDrawer`; `GetDreParametersPort` / `SaveDreParametersPort`, `GET|PUT /api/reports/dre/parametros`): IVA médio do delivery, comissão e IVA da comissão, base da comissão (com/sem IVA), IVA do marketing, taxa do TPA, IVA teórico dos gastos e marketing por plataforma (euros sem IVA → cêntimos com `parseEuroToCents` do `bank-statements`). Mostra se os valores são do mês, herdados ou de omissão. Gravar exige «Mapa» com gestão (ou Admin); sem ela o painel é só de consulta. Gravar invalida o Mapa e a conferência do mês. A conversão do formulário vive em `sales-reconciliation-view.ts` (`toForm` / `fromForm`).

**Vendas do delivery pela Análise de Vendas (2026-12-02, ADR-0048 do backend):** sem extrato importado, cada plataforma vem do faturado da AirMenu já guardado na Análise de Vendas (`source: "sales_analysis"`); o Mapa só muda quando a Análise de Vendas é atualizada. Debaixo de «Vendas das plataformas» (`DeliverySalesFooter`): «Análise de Vendas: X de Y dias guardados» com o link para `/analise-vendas` quando faltam dias, e o botão **«Lançar ads e oferecidas»** (`DeliveryExtrasDrawer`, `PUT /api/reports/dre/plataformas-extras`) — por plataforma sem extrato, **ads** (marketing, sem IVA) e **mercadoria oferecida** (a preço de venda, sem IVA; ex.: pizza doce grátis na compra de uma salgada). Mês fechado com delivery e nada lançado → aviso «por lançar» no topo (`deliveryExtrasStatus`, `dre-view.ts`). A oferecida aparece em «Promoções e reembolsos das plataformas» como «Mercadoria oferecida …» e não muda o lucro (soma-se à venda a preço de tabela; já não foi faturada e o custo está nas compras). Formulário: `toDeliveryExtrasForm` / `fromDeliveryExtrasForm`. Gravar exige «Mapa» com gestão.

## Conferência de vendas

`SalesReconciliationView` + `useSalesReconciliation` (`GetSalesReconciliationPort`, `GET /api/reports/dre/conferencia-vendas`), página **Financeiro → Conferência de vendas** (`/dre/conferencia-vendas`, menu ao lado do Fluxo de caixa, `pages/dre/ConferenciaVendasPage.tsx`, permissão `dre.statement`): venda restaurante cartão (Vendus) × créditos TPA — vendido, recebido, diferença, taxa implícita vs esperada, cada liquidação com os dias de venda que cobre e o estado (Taxa OK / Verificar / Sem vendas), e o que está por liquidar; venda restaurante dinheiro × depósitos — vendido, depositado, por depositar e cada depósito com o vendido desde o anterior. O cálculo é todo do backend.

## Lacunas conhecidas

- O seletor de período é o legado do Mapa (`DrePeriodSelector`).
