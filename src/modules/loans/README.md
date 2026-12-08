# Módulo: loans

> Status: novo padrão (hexagonal) — 2026-12-07
> Última atualização: 2026-12-07

## Propósito

Empréstimos **dentro das Recorrências** do novo Financeiro (a prestação é uma recorrência; decisão do utilizador, 2026-12-07 — sem área própria):
- **Abrir:** em Recorrências › «Todas», a recorrência de um empréstimo tem a etiqueta «Empréstimo» e abre `LoanDetailScreen`: dívida em falta, próxima prestação, 1.ª prestação com capital e juros e encargos do ano.
- **Plano:** o plano mês a mês com a repartição de cada prestação (capital, juros, comissões, imposto do selo) e o estado face ao extrato.
- **Criação:** «Nova recorrência ▾ › Empréstimo (a partir do contrato)» abre a gaveta «Novo empréstimo» (contrato → rever campos → validar com o extrato).

Os números vêm do backend (`/api/loans`). O frontend não calcula o plano.

## Conceitos do domínio

- **`LoanTermsInput` / `LoanIdentityInput`:** o pedido à API (cêntimos, datas AAAA-MM-DD, % ao ano).
- **`Installment`:** uma prestação. Estados:
  - `matched`: bate com o extrato;
  - `diff`: há diferença;
  - `late`: vencida sem débito;
  - `forecast`: prevista.

  Com débito, `split` traz a repartição real.
- **`loan-form`:** o formulário em texto PT («65 000,00», «4,054») convertido e validado no pedido. Sem 1.ª prestação indicada, sugere o dia de vencimento do mês seguinte à contratação. Imposto do selo por omissão: 0,6 % / 4 %.

## Ports

### Entrada (use cases)

- `ListLoans`, `GetLoan`, `PreviewLoan`, `CreateLoan`, `ListAccounts`.

### Saída (dependências do domínio)

- `LoansApiPort`: empréstimos (`/api/loans`) e contas à ordem (`/api/bank-accounts`).

## Adapters

### Entrada (UI)

- `LoanDetailScreen` (aberto pela `RecurrencesPage` do finance-v2):
  - variante A do protótipo: 4 cartões + «Plano mês a mês» em colunas alinhadas;
  - gráfico das prestações **oculto por omissão** (botão «Ver gráfico»); clicar num mês destaca a linha;
  - «‹ Recorrências» volta.
- `NewLoanDrawer`: 3 passos. O passo «Contrato» ainda não lê o PDF (F5).
- `use-loans`: `useLoan(id)` e `useLoanRecurrences()` (recorrência → empréstimo, vazio sem `LoansProvider`).
- `useOptionalLoansModule`: as Recorrências só mostram empréstimos com o `LoansProvider` por cima (posto na rota `/financial/recurrences`).

### Saída

- `HttpLoansApiAdapter`: API real.
- `InMemoryLoansApiAdapter`: dados fictícios para testes e pré-visualização.

## Decisões de design (ADR resumido)

- **Desenho da página:** variante A com o gráfico da B, escolhida pelo utilizador no protótipo (2026-12-07). O gráfico fica oculto até ser pedido.
- **Sem área própria:** o utilizador não quis um separador «Empréstimos». O empréstimo vive nas Recorrências, porque a prestação é uma recorrência. O código continua no módulo `loans`, que dá os blocos.
- **Plano calculado no backend:** o frontend só mostra o que vem da API.
- **Estilo:** o do Financeiro V2 (`fv2-card`, exceção de vidro desse protótipo). As cores das partes vêm dos tokens (navy, cobre) e de 2 cores fixas para «pago» e «imposto do selo».

## Como testar

`VITE_SUPABASE_URL=http://localhost:54321 VITE_SUPABASE_ANON_KEY=teste npx vitest run src/modules/loans`

## Pontos de atenção / dívidas conhecidas

- A leitura do contrato (F5) ainda não existe: o 1.º passo da gaveta explica e passa ao formulário.
- Editar as condições e registar uma nova TAN (`PATCH /api/loans/:id`) ainda não têm ecrã.
