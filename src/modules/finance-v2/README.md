# Módulo: finance-v2

> Status: ativo (protótipo — dados fictícios, sem backend)
> Última atualização: 2026-12-04 («A pagar»; Configurações: Categorias, Contabilidade, Ramo e módulos; aparência)

## Propósito
Protótipo do novo Financeiro, página a página (decisões do grilling de 2026-12-01; backend
`CONTEXT.md`, ADR-0046 e ADR-0047). Começa por **Faturas** (registo de documentos + revisão) e
**Configurações › Faturas**. Tudo corre contra um «servidor» em memória: serve para validar o fluxo e
o aspeto antes de ligar o backend real. NÃO substitui ainda o módulo `invoices` nem tem entrada no
menu (rota `/prototipo/*`, só Admin).

## Conceitos do domínio
- **Documento recebido** (`received-document.ts`) — ficheiro que entrou (upload/email) antes de ser
  fatura: recebido → a ler → pronto a rever | duplicado | não é fatura | erro de leitura. Até 3
  tentativas automáticas; máx. 50 ficheiros por envio; PDF/JPG/PNG até 20 MB.
- **Estado de pagamento** (`payment-state.ts`, ADR-0047) — o único estado visível, derivado: Por
  pagar / Em atraso / Paga parcialmente / Paga · a confirmar no banco / Paga / Paga fora do banco /
  **Paga por compensação** (notas de crédito cobrem tudo; adenda à ADR-0047). Pagamento à mão pode
  ser parcial (`amountCents`; ausente = pagou o que faltava) e de lote (`transferId`). Igual para
  faturas, ocorrências e compromissos.
- **Obrigação** (`obligation.ts`) — ocorrência de recorrência (renda, luz, salários, impostos; pode
  ser estimada) ou **compromisso pontual** lançado à mão. Com fatura associada deixa de contar (conta
  a fatura). Sugestões de fatura: várias possíveis, o utilizador decide («Associar» / «Não é esta»).
- **A pagar** (`services/payables.ts`) — linhas de faturas confirmadas, obrigações e notas de crédito
  por aplicar (= total − reembolsado pelo banco − já aplicado). Sem período: tudo o que está em aberto.
  Grupos por urgência (em atraso, sem vencimento, esta semana ≤ 7 dias, próximos 30, mais tarde) ou por
  fornecedor; totais confirmado vs **previsto** (estimativas nunca somam ao confirmado); saldo do
  fornecedor = em aberto − notas de crédito (negativo = crédito a seu favor).
- **Pagamento em lote** (`services/batch-payment.ts`) — valor por linha (> 0 e ≤ em falta), notas de
  crédito só do mesmo fornecedor e só com faturas (distribuídas pela ordem da lista → paga-se o
  líquido), uma transferência para tudo só do mesmo fornecedor.
- **Fatura** (`invoice.ts`) — sempre com documento; fornecedor `id: null` = novo (criado só ao confirmar).
- **Revisão** (`services/review.ts`) — problemas que bloqueiam ou avisam, quando abrir o «Detalhe»,
  um NIF = um fornecedor, confirmação automática (Q12c), posição na fila.
- **Período** (`period.ts`) — mês/trimestre/ano comum ao financeiro (guardado na sessão).
- **Catálogo de categorias** (`category-catalog.ts`, `services/category-rules.ts`) — Categoria (com a
  linha da DRE) → Subcategoria (IVA dedutível total/parcial %/não dedutível, sugestão de Stock,
  ativa). Nome obrigatório e único (categoria: no catálogo; subcategoria: dentro da categoria);
  parcial = inteiro 1–99. Subcategoria **em uso desativa-se, sem uso apaga-se**; a fatura só vê as
  ativas (`invoiceCategories`). Ponto de partida = modelo do ramo (ADR-0046). As regras de IVA do
  modelo fictício são exemplos — a validar com o contabilista.
- **Configurações** (`services/settings-rules.ts`) — `applySettingsPatch`: os pacotes só existem no
  ramo restauração (outro ramo desliga-os); Stock ativo = pacote Stock; sem Stock, o envio de faturas
  ao Stock desliga-se. Periodicidade do IVA mensal/trimestral.

## Ports
### Entrada (use cases)
- `SubmitDocuments` — valida e envia ficheiros para a fila de leitura.
- `ListReceivedDocuments`, `RetryReading`, `StartManualEntry` — observar a fila, tentar de novo,
  «Lançar à mão» (rascunho vazio com o ficheiro).
- `RegisterPayment` (recusa sem valor em dívida — ADR-0047), `OpenDocument` (ficheiro a mostrar).
- `ListInvoices`, `GetInvoice`, `SaveInvoiceDraft`, `ConfirmInvoice` (recusa com razões se houver
  bloqueios; «novo» com NIF existente passa a ser o existente), `ListReferenceData`.
- `BatchConfirm` — «Confirmar as prontas»: `prepare` pede as categorias sugeridas das linhas vazias e devolve
  só as que cumprem `batchExclusion`; `execute` volta a verificar cada uma antes de confirmar e segue se
  uma falhar (confirmadas / mudaram entretanto / falhadas).
- `DeleteDraftInvoice` — apaga uma fatura **por rever** (ex.: a mesma carregada duas vezes), com motivo
  opcional; recusa uma confirmada (já conta na DRE e nos pagamentos).
- `GetFinanceSettings`, `UpdateFinanceSettings` (aplica as regras do ramo antes de gravar).
- `GetCategoryCatalog`, `SaveCategoryGroup`, `SaveSubcategory` (recusam com `CatalogValidationError`
  e as razões), `RemoveSubcategory` (apaga ou desativa conforme o uso).
- `ListPayables` (linhas + obrigações + até onde há extratos), `RegisterBatchPayment` (recusa com
  `PayablesValidationError`), `CreateCommitment`, `CancelObligation` (só sem pagamentos),
  `LinkInvoiceToObligation`, `DismissSuggestion`, `SetInvoiceDueDate`.
- `GetBankSuggestions` (só as faturas com mais de 30 dias de atraso), `ConfirmBankSuggestion` (concilia;
  recusa com `BankSuggestionNotAllowedError` fora da regra).
- `CheckPhoto` — prepara a fotografia (HEIC/WebP/muito grande → JPG) e lê o QR da AT no browser antes de enviar.
### Saída (dependências do domínio)
- `DocumentIntakePort` — submit/list/retry/startManualEntry/subscribe (a fila vive no servidor); `submit(files, channel?)` devolve `{accepted, rejected}` — as recusas do servidor (tipo/tamanho/vazio/conteúdo) chegam ao ecrã com a mensagem exata.
- `PhotoToolsPort` — `prepare` e `readQrs`: `BrowserPhotoToolsAdapter` (`zxing-wasm` carregado só quando é preciso, WASM empacotado pelo Vite — sem CDN) / `NoPhotoToolsAdapter` (protótipo).
- `InvoiceApiPort` — faturas, categorias, fornecedores, subscribe; `deleteDraft` (lança
  `StockReviewRemovalRequiredError` quando o servidor pede para apagar também a compra no Stock).
- `FinanceSettingsPort` — `get`/`save`: envio ao Stock, confirmação automática, email de entrada,
  periodicidade do IVA, ramo e pacotes.
- `CategoryCatalogPort` — catálogo (com contagem de uso), gravar categoria/subcategoria, apagar, novo id.
- `PayablesPort` — obrigações, `statementsCoverUntil`, criar/cancelar compromisso, aplicar o plano de
  pagamento em lote, associar fatura, recusar sugestão, definir vencimento.
- `PayablesPort.bankBalance()` — saldo das contas no último extrato (calendário: saldo previsto).
- `BankSuggestionsPort` — `suggest(ids)` (movimentos de saída sem documento que podem pagar cada
  fatura) e `confirm(invoiceId, sugestão)` (conciliar).

## Adapters
### Entrada (UI)
- `InvoicesPage` — «Por rever» (caixa de entrada + «Precisam de atenção») e «Todas» (período,
  filtro de pagamento, pesquisa, totais); arrastar ficheiros, «Adicionar faturas», «Tirar fotografia».
  Separador no URL (`?tab=todas|por-rever`). Clicar numa fatura de «Todas» abre a ficha.
- `ReviewPage` — revisão em ecrã inteiro das faturas por rever; «Confirmar e seguinte».
- `InvoiceSheetPage` (`/faturas/:id`) — **ficha da fatura**: `DocumentViewer` grande à esquerda e
  resumo só de leitura à direita (total, estado de pagamento, vencimento, IVA por taxa, movimentos do
  banco, linhas, origem, histórico); «Editar» troca o resumo pelo formulário no mesmo ecrã,
  «Registar pagamento» (meio + data), ← → para a vizinha da lista de onde se veio.
- `DocumentViewer` — pdf.js (carregado à parte), usado na revisão e na ficha: abre com a **página
  inteira** (A4 completo); **Ctrl + roda do rato ou pinçar no touchpad = zoom** no ponto do cursor (roda sozinha / dois dedos percorrem o documento, 2026-12-08) e arrastar move a folha; páginas
  por setas, miniaturas ou PageUp/PageDown; largura, rodar, descarregar, abrir, imprimir; imagens igual.
- **Linha → documento (2026-12-03):** clicar numa linha (Detalhe na revisão/edição, lista na ficha)
  procura-a no texto do PDF (`line-locator.ts`; **passar o rato só realça**, sem zoom: agrupa o texto em linhas visuais e pontua por palavras
  da descrição + valor, tolerante a abreviaturas e grafias próximas — `similarWord`), faz zoom até a
  linha inteira caber e realça-a a laranja (cor da marca; mais leve ao passar o rato). `LineCheckBar`:
  conferir linha a linha («Linha 3 de 40», ‹ ›, ↑/↓, «Conferir» marca e passa à seguinte, contador,
  Esc) — ajuda de verificação, não gravada. Digitalizações sem texto: aviso «não encontrei».
- `SplitPane` — divisor arrastável: painel direito com largura fixa (660 px; 360–960, duplo clique
  repõe, guardado no browser); o documento fica com o resto.
- **Aparência (2026-12-04):** três temas em `finance-v2-themes.css` (`[data-fv2-theme]`: claro =
  principal, escuro, cores da marca), escolhidos por ícone na barra lateral (Configurações →
  Aparência, `lib/appearance.ts`); `?tema=` abre um tema. A barra lateral acompanha.
- **Aparência premium (2026-12-03, pedido do utilizador):** estilo vidro tipo iOS (`glass.ts`: fundo
  suave, painéis/cartões translúcidos com desfoque) — exceção às regras do Design System Mezza, só neste
  módulo. Barra do PDF em pílula de vidro flutuante com ícones agrupados. Linhas da ficha em colunas
  alinhadas (descrição | IVA | valor) com lápis para editar a linha ali mesmo.
- Peças comuns: `review-parts.tsx` e `useReviewDraft` (rascunho local, `reset`, problemas, fila).
- `FinanceV2Layout` — moldura do protótipo: provider, período comum, `ReadingBar`, seletor de opção.
- `InvoicesPage` — «Por rever» (caixa de entrada + «Precisam de atenção») e «Todas» (período,
  filtro de pagamento, pesquisa, totais); arrastar ficheiros, «Adicionar faturas», «Tirar fotografia».
  Separador no URL (`?tab=todas|por-rever`).
- `InvoicesPage` › «Por rever» — «Confirmar as prontas» (só aparece se houver candidatas) abre
  `BatchConfirmDialog`: lista com a repartição por categoria de cada fatura e o total; confirma de uma vez.
- `ReviewPage` — ecrã inteiro: documento | formulário essencial | Stock | Detalhe; «Confirmar e seguinte».
  «Apagar» no rodapé (só por rever) abre `DeleteDraftDialog` (motivo; segundo passo se a compra já
  estiver no Stock) e segue para a seguinte da fila. `DuplicateWarning` diz QUAL é a outra fatura
  («Abrir a Nº …») e tem «Apagar esta» (2026-12-06).
- `useReviewDraft` — ao abrir uma fatura por rever com linhas sem categoria, pede ao servidor as categorias sugeridas (`suggestCategories`, uma vez por fatura) e junta-as só às linhas ainda vazias (`mergeSuggestedCategories`): o utilizador revê em vez de escolher uma a uma (2026-12-06).
- `ReadingBar` — progresso do lote em qualquer página; no fim vira notificação. Um documento já pronto mas com `linesPending` (lido pelo QR, linhas a ler em segundo plano no servidor, 2026-12-06) mostra «a ler as linhas…». O `HttpLiveIntakeAdapter` continua a perguntar enquanto houver trabalho (`isStillWorking`) e recarrega as faturas quando os documentos ficam lidos e de novo quando as linhas chegam.
- `SettingsLayout` (`/prototipo/configuracoes/*`) — secções à esquerda: **Categorias**
  (`SettingsCategoriesPage`: cartões por categoria com a linha da DRE, subcategorias com as regras,
  diálogos de edição, Apagar/Desativar/Reativar), **Faturas** (`SettingsInvoicesPage`),
  **Contabilidade** (`SettingsAccountingPage`: periodicidade do IVA), **Ramo e módulos**
  (`SettingsBranchPage`: ramo com confirmação ao passar a «Outro ramo», pacotes Sim/Não). Peças
  comuns em `settings-parts.tsx`.
- `PayablesPage` (`/prototipo/financeiro/a-pagar`) — **A pagar**: 4 totais (em atraso, esta semana,
  próximos 30 dias, previsto), filtros (pesquisa, fornecedor, tipo, categoria), «Em dívida» | «A
  confirmar no banco» (pago à mão, com alerta quando o extrato até essa data chegou sem o movimento e
  «Falta a fatura»), «Por vencimento» | «Por fornecedor», faixa «Devo a …» ao filtrar um fornecedor,
  seleção → «Registar pagamento» em lote, «Exportar» (CSV), «Novo compromisso». Colunas fixas iguais
  em todos os grupos. `PayDialog` (valores, notas de crédito, meio, data, transferências, pré-visualização
  do líquido), `CommitmentDialog`, `ObligationDrawer` (factos, sugestões, associar, cancelar, pagar).
  Separador «A pagar» na faixa do protótipo com o número de linhas em atraso.
- Hooks: `useFinanceData` (lê pelos use cases e subscreve), `useSubmitFiles`, `usePeriod`, `usePayables`.
### Saída
- `InMemoryFinanceStore` + `InMemoryDocumentIntakeAdapter` / `InMemoryInvoiceApiAdapter` /
  `InMemoryFinanceSettingsAdapter` / `InMemoryCategoryCatalogAdapter` / `InMemoryPayablesAdapter` — «servidor» simulado (2 leituras em simultâneo, novas tentativas,
  confirmação automática, um NIF = um fornecedor). Dados em `fake-data.ts`, todos fictícios.
- `InMemoryBankSuggestionsAdapter` / `HttpReadOnlyBankSuggestionsAdapter` — sugestões do banco
  (fictícias / `GET /api/bank-statements/invoices/payment-suggestions`; confirmar com dados reais fica no browser).

## Decisões de design (ADR resumido)

- **Empréstimos nas Recorrências (2026-12-07).** Com o `LoansProvider` (módulo loans) por cima:
  - em «Todas», as recorrências que são prestações de um empréstimo têm a etiqueta «Empréstimo» e abrem o `LoanDetailScreen`;
  - «Nova recorrência» passa a menu (recorrência / empréstimo a partir do contrato).

  Sem o provider (testes), tudo fica como antes.
- **Fakes primeiro (Q1c):** o composition root liga o store em memória; ligar o backend é trocar só
  os adapters aqui, página a página. A instância é uma por sessão da app para a fila sobreviver à
  navegação.
- **A leitura é do servidor (Q4):** a UI nunca lê ficheiros; só envia e observa (`subscribe`). A barra
  é uma janela sobre a fila — fechá-la não cancela nada.
- **Revisão em ecrã inteiro (Q20/Q21):** só o essencial à vista; o «Detalhe» abre sozinho quando as
  linhas não batem com o total ou têm categorias diferentes.
- **Ficheiro obrigatório (Q22):** «Lançar à mão» parte sempre de um documento recebido.
- **Interruptor de Stock (Q23):** só aparece com «Enviar faturas ao Stock» ligado e o Stock ativo.
- **Ficha separada da revisão (2026-12-02):** uma fatura confirmada abre numa vista só de leitura
  (o que interessa de relance: pagamento, banco, origem, histórico); editar é uma ação explícita. As
  opções B (caixa de entrada) e C (guiada) foram experimentadas e retiradas a pedido.
- **pdf.js (aprovado 2026-12-02):** controlos iguais em todos os browsers; carregado por `import()`
  dinâmico para não pesar no arranque. Os dados fictícios geram um PDF A4 com jsPDF
  (`simulated-invoice-pdf.ts`) para o visualizador mostrar sempre um PDF real.
- **Linhas ≠ total: ajudar a corrigir (2026-12-02):** o QR da AT não traz linhas, só o total e o IVA
  por taxa (`qrVat`, fidedignos); as linhas vêm do modelo do fornecedor ou da IA. `diagnoseLinesMismatch`
  diz onde e porquê — por taxa (com QR), linhas lidas sem IVA, arredondamento, linha em falta ou a mais —
  e `applyMismatchFix` propõe a correção num clique. O bloqueio mantém-se.
- **Revisão fiscal das correções (2026-12-03, a validar com o contabilista):** nunca se propõe mudar o
  total (o que conta é o do documento; corrige-se à mão no campo «Total» e fica no histórico). A linha
  acrescentada (`addedToReconcile`) não herda categoria: exige descrição e categoria antes de confirmar
  (a subcategoria decide a dedutibilidade do IVA) e fica fora do Stock. Linhas acrescentadas e totais
  corrigidos ficam no histórico da fatura; o documento original nunca muda.
- **Origem fica para sempre** na fatura (`origin`: carregada / fotografia / email / à mão, quando, por
  quem, remetente) — auditoria.
- **Vencimento como alerta (2026-12-01):** em todas as listas, relativo e com cor («venceu há 2 dias»
  vermelho, «vence em 3 dias» âmbar até 7 dias, senão a data). «Por rever» e a fila da revisão ficam
  ordenados por urgência (`sortByUrgency`): uma fatura por rever ainda não entrou em «A pagar». A
  página «A pagar» continua a ser o sítio principal dos vencimentos.
- **«A pagar» (grilling de 2026-12-04):** sem período; previsto sempre à parte e com «≈»; ocorrência
  e fatura sugerida contam a dobrar até o utilizador decidir (nunca se associa sozinho); compensação
  por nota de crédito é um estado final sem banco. **Exportar em CSV** (UTF-8 com BOM, «;», vírgula
  decimal — o Excel abre direto). Decidido pelo utilizador em 2026-12-04: fica em CSV (uso pouco
  frequente; .xlsx exigiria uma dependência nova).
- **Possíveis pagamentos no banco (B8, 2026-12-04):** na ficha da fatura, bloco dentro de «Pagamento»
  com até 3 movimentos do extrato que coincidem com o valor em falta. Níveis: nome e valor, valor e
  data próxima, só o valor. A pontuação é a mesma da aba de conciliação bancária (backend).
  Decisão do utilizador: na fatura, o bloco só aparece nas faturas **com mais de 30 dias de atraso**,
  para não haver informação a mais. Na conciliação bancária as sugestões aparecem sempre.
  Confirmar pede um segundo clique («É este» → «Conciliar») e a fatura fica paga.
- **Data de corte do histórico (`HISTORICAL_CUTOFF` = 2026-12-01, igual ao backend):** pagamento à mão
  pela conta da empresa antes do corte, sem movimento, é «Paga (histórico)» (final, não espera pelo extrato).
- **Calendário de pagamentos (2026-12-04):** «Lista | Calendário» em «A pagar» e em Faturas (pelo
  vencimento). Recomendações aceites:
  - mês e semana;
  - em cada dia, o que vence nesse dia; as pagas ficam recolhidas;
  - faixa «Em atraso» fixa no topo (os atrasados não se espalham pelos dias passados);
  - pagar em lote com o mesmo diálogo da lista; arrastar para outro dia fica para depois («data planeada»);
  - previstos com «≈» e contorno tracejado.

  «Mais inteligente» = **saldo previsto** e **carga do dia**:
  - o saldo previsto é o saldo do último extrato menos as saídas previstas; os atrasados saem hoje;
  - alerta abaixo de um limite escolhido;
  - diz quanto do saldo são estimativas.

  Lógica em `domain/services/payment-calendar.ts`. Foram experimentados três desenhos (grelha, fluxo de caixa, mapa + semana); o utilizador não viu grande diferença e ficou a **grelha**.
  Link direto: `?vista=calendario`. Dados reais: o saldo vem do último extrato de cada conta (`GET /api/bank-statements`).
- **Fotografias (2026-12-13).** «Tirar fotografia» (câmara) e «Escolher fotografia» (galeria/ficheiros, várias de uma vez). Uma fotografia → janela de verificação (`PhotoCheckDialog`): mostra o QR lido (documento, data, NIF, total) ou o aviso (sem QR / QR que não é de fatura), com «Tirar outra» e «Enviar» / «Enviar na mesma». Várias → vão direto (as que não convertem ficam nas recusas). A verificação no browser é só ajuda: o servidor volta a ler tudo e decide (`domain/services/photo-qr.ts`).
- **Fila: «Cancelar» e «Tentar agora» (2026-12-14).** Na barra de leitura (detalhe aberto à partida) cada documento que ainda não deu fatura tem «Cancelar» (`CancelReading` → `DELETE /api/invoices/inbox/:id`; a meio da leitura, o servidor descarta o resultado). Pausar = cancelar e voltar a enviar. Uma falha que ainda vai tentar sozinha mostra a hora («Vai tentar de novo sozinho às 10:10») e «Tentar agora» (antecipa a tentativa, sem a zerar). Erros com a mensagem exata do servidor.
- **Testes de ficheiro no protótipo:** nomes com «erro», «recibo» ou «dup» simulam erro de leitura,
  «não é fatura» e duplicado; um PDF/imagem real aparece na revisão (object URL).

## Dados reais (só leitura)
Seletor «Dados fictícios | Dados reais · novembro» na faixa do protótipo (fica na sessão; recarrega).
`buildRealFinanceV2Module` liga os adapters `HttpReadOnly*` à API existente (só GET): faturas do mês +
todas as por rever, linhas, valor em dívida (`open-balances`), movimentos do banco por fatura,
categorias, fornecedores e faturas por email (remetente e fila). **Nada é escrito**: confirmar, guardar
e registar pagamento ficam numa camada local do browser; carregar ficheiros está desligado. Sem
equivalente no backend (por isso neutros): como foi lida (QR/modelo/IA), IVA por taxa do QR, autor das
ações e histórico completo — a acrescentar quando a página for ligada a sério.
Configurações em dados reais: o catálogo vem das categorias reais (`cost-center-*`); IVA dedutível e
linha da DRE ainda não existem no backend (partem de «dedutível» e da linha com o mesmo nome, senão
«Outros gastos»); ramo, pacotes e periodicidade do IVA são locais. Tudo o que se muda fica no browser.
«A pagar» em dados reais: faturas e notas de crédito reais; **ainda não há ocorrências de
recorrências nem compromissos no backend** (o que se cria fica no browser).

## Ecrã a sério (fase 4, piloto)
`/financial/invoices` passa por `InvoicesScreenGate` (`LiveInvoicesScreen.tsx`), que lê o interruptor da empresa (`GET /api/invoices/settings` → `newScreenEnabled`):
- **desligado** (por defeito) → a página atual, sem nada de novo. Ligar é por empresa e fora do ecrã: o script `npm run invoices:new-screen` do backend, com `ORG_ID` (o piloto é só na Angry Box, por decisão do plano);
- **ligado** → este ecrã (lista, revisão e ficha), com o módulo `live` (`buildLiveFinanceV2Module`);
- `/financial/invoices/anterior` → sempre a página atual.

Voltar atrás = «Desligar o novo ecrã», sem deploy. Na dúvida (falha a ler o interruptor), abre a página atual.

Os adapters `HttpLive*` (`http-live-finance.adapters.ts`) leem todas as faturas e gravam pelos **mesmos pedidos da página atual**:
- confirmar → `POST /:id/confirm`;
- editar uma fatura lançada → `PATCH /:id` + `line-detail-mode` + apagar e recriar as linhas;
- registar pagamento → `PATCH /:id/paid` com o meio;
- a fila de documentos → `/api/invoices/inbox`, em lotes de 20, com consulta a cada 4 s enquanto há documentos a ler;
- a sugestão do banco → `PATCH /bank-statements/movements/:id/reconcile`;
- a confirmação automática → `PUT /api/invoices/settings`;
- apagar um rascunho → `DELETE /:id?reason=…` (o servidor apaga linhas e ficheiro, liberta o número e regista na auditoria; `409 requiresConfirmation` → segundo passo com `confirmRemoveStockReview=true`; `404` = já apagada).

O histórico da ficha vem de `GET /:id/history`. Os caminhos vêm do módulo (`paths`: `PROTOTYPE_PATHS` ou `LIVE_PATHS`).

Ainda fora (planos à parte): «A pagar», as Categorias e o resto de Configurações. «Lançar à mão» manda para a página anterior.

## Como testar
- Domínio/use cases + UI: `VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=teste-ficticio npx vitest run src/modules/finance-v2`
- Abrir: `/prototipo/financeiro/faturas`, `/prototipo/financeiro/a-pagar` e `/prototipo/configuracoes` (Admin).

**Arrumação (2026-12-06).** Sem a faixa do piloto no topo (o interruptor por empresa continua no servidor;
desligar é pelo script). «Por rever» mostra a origem de cada documento (`OriginIcon`: carta = email,
câmara = fotografia, download = importada, lápis = à mão). A barra de «Todas» ficou em duas linhas: período,
pesquisa e Lista/Calendário em cima; por baixo, leve, Todas/Por pagar/Pagas e «Período pela …» num menu.
O calendário deixou de mostrar o saldo previsto e o limite (num restaurante o dinheiro entra todos os dias,
sem entradas programadas) e os contornos vermelhos; o painel do dia usa linhas compactas (`PanelRows`). Os atrasados
aparecem pelo nome no dia em que venceram (ponto vermelho, sem contorno) e a faixa «Em atraso» mostra só os
do período à vista, com o dia de cada um; os de antes ficam contados («+ N de antes»). Dia em que tudo o que
vencia está pago: ✓ verde (`allPaid`) e o painel abre com a lista dos pagos. Feriados: bandeirinha no dia (nome ao passar
o rato; na semana, por escrito) e no painel do dia; vêm do calendário da empresa (`HolidaysPort` →
`GET /api/calendar?kinds=holiday`, o mesmo do RH), nunca impedem o calendário (falha = sem feriados).

**Recorrências — novo desenho, fase 1 (2026-12-06).** `/financial/recurrences` passa por
`RecurrencesScreenGate` (o mesmo interruptor por empresa das Faturas; desligado → a página atual). `RecurrencesPage`:
«Este mês» (`buildRecurrenceMonth`: por dia, progresso «6 de 10 pagas · X € de Y €», atrasadas, «Pagar» com o
`PayDialog`) e «Todas» (contratos, ativos primeiro). **Associar a fatura com um clique**: `suggestInvoice` propõe a
fatura confirmada do mesmo fornecedor, ±40 dias do vencimento e ±50 % do previsto, ainda não associada; com várias,
a de valor mais próximo só se for claramente a melhor; a mesma nunca a duas ocorrências →
`PATCH …/occurrences/:id/link-invoice`. Criar/editar e o detalhe continuam na página anterior até à fase 2
(o botão «Nova recorrência» atual entra por `renderNew` e avisa a página nova para reler). Portas:
`RecurrencesPort` (`HttpRecurrencesAdapter`, `InMemoryRecurrencesAdapter`).

**Recorrências — fase 3 (2026-12-06).** `recurrence-insights.ts`: **ajustar o previsto**
(`estimateSuggestion`: os últimos 3 meses com valor real, TODOS ≥10 % no mesmo sentido → a média ao euro; «Atualizar
previsto» grava, «Agora não» esconde na sessão; a vista do mês lê os 4 meses anteriores para isto), **avisos**
(`recurrenceAlerts`: «aguarda fatura há N dias» das vencidas sem fatura; «termina em N dias» das ativas a ≤30 dias do
fim) e **salários agrupados** (`groupSalaries`: ≥2 salários — «Pessoal» ou com colaborador — numa linha «Salários (n)»
que abre). A ficha da recorrência mostra os pagamentos (últimos 12 meses, `GET /:id/occurrences`). Verificado nos dados
reais: 4 salários agrupados, 2 avisos de fatura em dezembro, nenhuma sugestão ainda (não há 3 meses com valor real).

**Recorrências — fase 2 (2026-12-06).** Criar e editar no novo desenho (`RecurrenceFormDrawer`): nome, tipo,
categoria, fornecedor (ou «Outro», por escrito) / colaborador nos salários, valor previsto, IVA (sem / incluído /
acresce, 6–13–23 %), dia, início (só ao criar) e fim, meio de pagamento, «refere-se ao mês» (salários → anterior
até o utilizador mexer), «precisa de fatura», notas e documento. `validateRecurrenceDraft` diz antes de gravar o que
o servidor recusaria. Editar: pausar, retomar, encerrar (com a data); encerrada só se vê. Criar com fornecedor que
já tem recorrência não encerrada avisa (evita duplicar). Salário = tipo «Pessoal», categoria/grupo «Salários/
Vencimentos/Ordenados» **ou já ter colaborador** (os salários antigos são «Contrato fixo»; se a categoria não
vier na lista, o colaborador nunca se perde). O servidor recebe também o grupo da categoria (`costCenterId`, pelo
catálogo) e, ao criar, o IVA num segundo pedido (a criação não o aceita). **«Tornar recorrente»** na ficha de uma
fatura confirmada: o formulário vem com o fornecedor, a categoria (da fatura ou da maior linha), o valor com IVA, o
dia do vencimento, «precisa de fatura» e o início no mês seguinte (`draftFromInvoice`). O histórico de pagamentos de
uma recorrência ainda abre na página anterior («Ver pagamentos»).

**Recorrências no calendário e pagamentos gravados (2026-12-06).** `HttpLivePayablesAdapter` lê
`GET /api/payable-recurrences` e as ocorrências de 6 meses para trás e 3 para a frente
(`/occurrences?period=`, um pedido por mês, em paralelo, guardado até os dados mudarem) e transforma-as em
obrigações (`occurrenceToObligation`): com fatura associada conta a fatura (nunca a dobrar); paga sem banco
→ pagamento manual. No calendário têm um ícone de repetição e abrem a página de Recorrências. «Registar
pagamento» do calendário/lote passa a gravar no servidor (antes ficava só no browser): faturas
`PATCH /invoices/:id/paid` (parcial incluído), ocorrências `PATCH …/occurrences/:id/pay` (só inteiras);
compensar notas de crédito e compromissos são recusados antes de gravar (sem endpoint ainda).

**Rapidez (2026-12-06, «rápido, claro e fluido»).** Medido: cada entrada em Faturas lia tudo de novo e,
na lista, pedia os movimentos do banco de cada fatura conciliada (95 pedidos em 16 rondas na Angry Box).
Agora: (1) a lista não traz movimentos (`eagerBankMovements = false` no ecrã a sério) — a ficha pede o
histórico e os movimentos só dessa fatura (`HttpLiveInvoiceApiAdapter.get`); (2) o módulo e o interruptor
ficam **em memória** enquanto o separador estiver aberto, por utilizador+empresa (`Kept` em
`LiveInvoicesScreen`): voltar a Faturas mostra logo o que havia e `revalidate()` relê por trás sem esvaziar
(uma escrita entretanto ganha). Nada vai para o disco do browser; recarregar a página começa do zero.
(3) «Confirmar as prontas» confirma 3 de cada vez com `confirm(…, { refresh: false })` e relê UMA vez no fim
(antes eram duas leituras completas por fatura), em segundo plano (`useBatchRun`: a janela fecha, as faturas
saem de «Por rever» logo, progresso «A confirmar 3 de 5…», resultado no fim; o de sucesso sai sozinho).

**Confirmar as prontas (2026-12-06).** `batchExclusion` (domínio) é mais exigente do que a etiqueta «Pronta»
da lista, que aceita a categoria geral da fatura com linhas por classificar (uma Makro mista iria toda para
Ingredientes). Entra só: por rever, **QR da AT** (lidas pela IA ou pelo modelo ficam de fora — decisão do
utilizador), fornecedor conhecido, linhas a ler em segundo plano já lidas, **nenhum aviso**, **todas as
linhas com categoria** (ou, sem linhas, a da fatura) e, se só houver as bases do QR, fornecedor com ≥3
faturas confirmadas todas na mesma categoria (espelha `supplierNeedsLines`). Verificado em 2026-12-06 contra
os 9 rascunhos reais: entram 5 (158, 165, 166, 168, 191). As sugestões gravadas ao preparar ficam mesmo
que se cancele (como ao abrir a revisão).

**Duplicadas (2026-12-06).** `linkDuplicates` (domínio) liga cada fatura à outra com as regras do servidor:
`duplicateOf` = mesmo fornecedor (id ou NIF) e mesmo número; `possibleDuplicateOf` = mesma data, total e
tipo com outro número. A repetida **bloqueia** confirmar (o servidor recusaria com `DuplicateInvoiceError`)
e diz a saída: apagar a repetida ou corrigir o número. Antes só se lia `isPossibleDuplicate`, e a mesma
fatura carregada duas vezes (Nº 204/207) não tinha aviso nenhum.

## Pontos de atenção / dívidas conhecidas
- Sem backend: o contrato HTTP (fila de documentos recebidos, estado de pagamento derivado) ainda
  não existe — será desenhado ao ligar cada página.
- A barra de leitura vive na moldura do protótipo; no produto final sobe para a moldura da app.
- Período: falta o intervalo livre. Fornecedor: seletor simples (sem pesquisa) no protótipo.
- «Todas» não pagina (dados fictícios poucos).
- «A pagar»: falta o filtro por loja (as faturas do protótipo não têm loja).
