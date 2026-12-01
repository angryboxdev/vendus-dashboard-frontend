# Módulo: finance-v2

> Status: ativo (protótipo — dados fictícios, sem backend)
> Última atualização: 2026-12-01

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
  pagar / Em atraso / Paga parcialmente / Paga · a confirmar no banco / Paga / Paga fora do banco.
- **Fatura** (`invoice.ts`) — sempre com documento; fornecedor `id: null` = novo (criado só ao confirmar).
- **Revisão** (`services/review.ts`) — problemas que bloqueiam ou avisam, quando abrir o «Detalhe»,
  um NIF = um fornecedor, confirmação automática (Q12c), posição na fila.
- **Período** (`period.ts`) — mês/trimestre/ano comum ao financeiro (guardado na sessão).

## Ports
### Entrada (use cases)
- `SubmitDocuments` — valida e envia ficheiros para a fila de leitura.
- `ListReceivedDocuments`, `RetryReading`, `StartManualEntry` — observar a fila, tentar de novo,
  «Lançar à mão» (rascunho vazio com o ficheiro).
- `ListInvoices`, `GetInvoice`, `SaveInvoiceDraft`, `ConfirmInvoice` (recusa com razões se houver
  bloqueios; «novo» com NIF existente passa a ser o existente), `ListReferenceData`.
- `GetFinanceSettings`, `UpdateFinanceSettings`.
### Saída (dependências do domínio)
- `DocumentIntakePort` — submit/list/retry/startManualEntry/subscribe (a fila vive no servidor).
- `InvoiceApiPort` — faturas, categorias, fornecedores, subscribe.
- `FinanceSettingsPort` — envio ao Stock, confirmação automática, email de entrada.

## Adapters
### Entrada (UI)
Três opções de desenho da página Faturas, com os mesmos dados e regras (seletor na faixa do protótipo):
- **A · Clássica** — `InvoicesPage` + `ReviewPage` (revisão em ecrã inteiro).
- **B · Caixa de entrada** — `InboxPage` (`/b/faturas?sel=<id>`): lista à esquerda, fatura aberta à
  direita (separadores Dados/Documento), «Confirmar» passa à seguinte, ↑/↓ mudam de fatura.
- **C · Guiada** — `GuidedPage` (números «Por rever», «Precisam de atenção», «Em atraso», «A pagar
  até ao fim do mês» + zona grande para largar ficheiros + cartões) e `GuidedReviewPage` (cartão a
  cartão com a fila em pontos, «Saltar», ecrã «Tudo revisto» em `/c/faturas/rever/fim`).
- Peças comuns: `review-parts.tsx` (campos essenciais, Stock, Detalhe, documento, resumo de problemas)
  e `useReviewDraft` (rascunho local, problemas, posição na fila, confirmar/guardar).
- `FinanceV2Layout` — moldura do protótipo: provider, período comum, `ReadingBar`, seletor de opção.
- `InvoicesPage` — «Por rever» (caixa de entrada + «Precisam de atenção») e «Todas» (período,
  filtro de pagamento, pesquisa, totais); arrastar ficheiros, «Adicionar faturas», «Tirar fotografia».
  Separador no URL (`?tab=todas|por-rever`).
- `ReviewPage` — ecrã inteiro: documento | formulário essencial | Stock | Detalhe; «Confirmar e seguinte».
- `ReadingBar` — progresso do lote em qualquer página; no fim vira notificação.
- `SettingsInvoicesPage` — Configurações › Faturas.
- Hooks: `useFinanceData` (lê pelos use cases e subscreve), `useSubmitFiles`, `usePeriod`.
### Saída
- `InMemoryFinanceStore` + `InMemoryDocumentIntakeAdapter` / `InMemoryInvoiceApiAdapter` /
  `InMemoryFinanceSettingsAdapter` — «servidor» simulado (2 leituras em simultâneo, novas tentativas,
  confirmação automática, um NIF = um fornecedor). Dados em `fake-data.ts`, todos fictícios.

## Decisões de design (ADR resumido)
- **Fakes primeiro (Q1c):** o composition root liga o store em memória; ligar o backend é trocar só
  os adapters aqui, página a página. A instância é uma por sessão da app para a fila sobreviver à
  navegação.
- **A leitura é do servidor (Q4):** a UI nunca lê ficheiros; só envia e observa (`subscribe`). A barra
  é uma janela sobre a fila — fechá-la não cancela nada.
- **Revisão em ecrã inteiro (Q20/Q21):** só o essencial à vista; o «Detalhe» abre sozinho quando as
  linhas não batem com o total ou têm categorias diferentes.
- **Ficheiro obrigatório (Q22):** «Lançar à mão» parte sempre de um documento recebido.
- **Interruptor de Stock (Q23):** só aparece com «Enviar faturas ao Stock» ligado e o Stock ativo.
- **Três opções (2026-12-01, a pedido):** só a moldura muda (`adapters/in`); domínio, use cases,
  «servidor» e as peças da revisão são os mesmos — compara-se o desenho, não comportamentos diferentes.
  A barra de leitura abre «Rever» na opção em que o utilizador está (`variantFromPath`).
- **Vencimento como alerta (2026-12-01):** em todas as listas, relativo e com cor («venceu há 2 dias»
  vermelho, «vence em 3 dias» âmbar até 7 dias, senão a data). «Por rever» e a fila da revisão ficam
  ordenados por urgência (`sortByUrgency`): uma fatura por rever ainda não entrou em «A pagar». A
  página «A pagar» continua a ser o sítio principal dos vencimentos.
- **Testes de ficheiro no protótipo:** nomes com «erro», «recibo» ou «dup» simulam erro de leitura,
  «não é fatura» e duplicado; um PDF/imagem real aparece na revisão (object URL).

## Como testar
- Domínio/use cases + UI: `VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=teste-ficticio npx vitest run src/modules/finance-v2`
- Abrir: `/prototipo/financeiro/faturas` (Admin).

## Pontos de atenção / dívidas conhecidas
- Sem backend: o contrato HTTP (fila de documentos recebidos, estado de pagamento derivado) ainda
  não existe — será desenhado ao ligar cada página.
- A barra de leitura vive na moldura do protótipo; no produto final sobe para a moldura da app.
- Período: falta o intervalo livre. Fornecedor: seletor simples (sem pesquisa) no protótipo.
- «Todas» não pagina (dados fictícios poucos).
