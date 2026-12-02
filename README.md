# Meu Diagrama

Aplicação web **local-first** para gestão de múltiplas carteiras de investimentos, pontuação de ativos, rebalanceamento de aportes no modelo **Diagrama do Cerrado**, projeção de renda passiva e apuração auxiliar de **IRPF (Brasil)**.

---

## Principais Funcionalidades

### 1. Gestão Multi-Carteira & Metas por Classe
- **Carteiras independentes (isoladas por perfil/CPF):** cada carteira possui seus próprios ativos, livro-razão, proventos, histórico de prejuízos acumulados e metas percentuais.
- **Metas por classe:** alocação configurável entre **Renda Fixa**, **Ações Nacionais**, **Fundos Imobiliários (FIIs)**, **Criptomoedas** e **Internacional**, com validação estrita de soma igual a `100%`.
- **Reserva de Emergência isolada:** registrada à parte na carteira e somada apenas ao patrimônio total exibido — nunca entra no patrimônio rebalanceável nem distorce percentuais de aporte.

### 2. Livro-Razão Contábil (Ledger) & Precisão Financeira
- **Fonte da verdade em transações:** todas as posições são reconstruídas cronologicamente a partir de movimentações (`BUY`, `SELL`, `SPLIT`, `BONUS`) com ordenação determinística no calendário brasileiro (`America/Sao_Paulo`, processando compras/bonificações antes de vendas no mesmo dia).
- **Precisão com `decimal.js`:** cálculos monetários e quantidades (incluindo **8 casas decimais** para criptoativos, sem arredondamentos nem notação científica).
- **Prevenção de inconsistências:** bloqueio automático no backend contra vendas a descoberto (`SELL` maior que o saldo disponível na data) e contra exclusões que deixariam vendas posteriores com saldo negativo.

### 3. Questionário de Notas ("Perguntas de Ouro")
- Critérios Sim/Não customizáveis por classe de ativo (`Ações`, `FIIs`, etc.) ou atribuição de nota direta (0 a 10).
- A nota define o peso ideal relativo de cada ativo dentro da sua classe; ativos com nota `0` recebem peso alvo `0%` (sem sugestão de venda).

### 4. Motor de Rebalanceamento Buy-Only
- **Estritamente comprador:** nunca sugere venda de ativos — aloca novos aportes (e saldo remanescente na corretora) proporcionalmente ao déficit das classes e ativos abaixo da meta.
- **Conversão realista de ordens:** converte Ações e FIIs para quantidades inteiras (`floor`) acompanhando o troco residual, mantendo Renda Fixa, Cripto e Internacional em valores fracionários com conservação exata dos centavos.

### 5. Cotações Automáticas, DY 12m & Autopreenchimento Brasil
- **Dados de mercado gratuitos por padrão:** consulta Yahoo Finance v8 Chart (calculando o **Dividend Yield 12m real** pela soma dos proventos dos últimos 12 meses para Ações e FIIs) e CoinGecko para criptomoedas, com suporte opcional a `brapi.dev` via `BRAPI_TOKEN`.
- **Cache SQLite e fallback gracioso:** respeita TTL local de cache, botão de atualização forçada (`forceRefresh`) e último preço do livro-razão quando offline.
- **Override manual reversível:** ao cadastrar ativos, os campos manuais permanecem vazios (modo automático); preencher **Cotação Manual** ou **DY Manual** dá prioridade absoluta ao valor informado, e limpá-los restaura os dados de mercado imediatamente.
- **Autopreenchimento Brasil:** normalização de tickers (ex.: `BBDC4F` → `BBDC4`), preenchimento de razão social e CNPJ B3, catálogo de bancos emissores com isenção automática para **LCI/LCA** e lista de títulos do **Tesouro Direto**.

### 6. Painel de Renda Passiva & Renda Fixa
- Parâmetros macro globais configuráveis (**CDI** e **IPCA** anuais) e alternância para projetar títulos **IPCA+** apenas pela taxa real.
- Conversão mensal por juros compostos `(1 + r_anual)^(1/12) - 1`, tabela regressiva de IR da Renda Fixa (`180`, `360`, `720` dias) e isenção `0%` para LCI/LCA.
- Histórico mensal de proventos recebidos (`DIVIDENDO`, `JCP`, `RENDIMENTO_FII`, `CUPOM_RF`) e barra de progresso rumo à meta mensal.

### 7. Módulo Auxiliar de IRPF (Brasil)
- **Filtro estrito por carteira e ano-calendário**, com cortes `31/12` imunes a desvio de fuso horário (`UTC` vs. `BRT`).
- **Bens e Direitos:** reconstrução do **custo histórico de aquisição** em 31/12 do ano-base e do ano anterior (nunca valor de mercado), com classificação RFB (Grupos `03`, `04`, `07`, `08`) e botão para copiar a discriminação pronta.
- **Apuração mensal de Vendas, Prejuízos & DARF:**
  - Potes de prejuízo **isolados** entre Ações Swing Trade (`15%`, com isenção mensal para vendas `<= R$ 20.000,00` sem consumir prejuízo acumulado) e FIIs (`20%`, sem faixa de isenção).
  - Dedução de IRRF ("dedo-duro"), compensação de prejuízo acumulado de anos anteriores e regra do DARF mínimo (`< R$ 10,00`) coordenada para o código `6015` (Ações + FIIs) e separada para o código `4600` (Cripto Nacional com isenção mensal `<= R$ 35.000,00`).
  - Sinalização anual para criptoativos/ativos em custódia no exterior sob a **Lei 14.754/2023**.
- **Rendimentos Anuais & Exportação:** separação entre Isentos e Tributação Exclusiva, checklist dos gatilhos de obrigatoriedade, visualização de impressão/PDF e exportação em CSV (padrão brasileiro `;`).

> **Aviso importante:** o módulo de IRPF é uma ferramenta auxiliar de conferência. Sempre valide JCP provisionado, eventos corporativos, saldos de renda fixa e CNPJs de fontes pagadoras/escrituradores com o **Informe de Rendimentos oficial** da sua corretora e com o REVAR antes do envio à Receita Federal.

---

## Stack Técnica

- **Framework:** Next.js 14 (App Router) + TypeScript (`strict: true`)
- **UI & Gráficos:** Tailwind CSS, Lucide Icons e Recharts
- **Banco de Dados:** SQLite + Prisma ORM
- **Precisão & Validação:** `decimal.js` e `zod`
- **Testes:** Vitest

---

## Como Rodar Localmente

### Pré-requisitos
- **Node.js** 20+
- **pnpm**

### 1. Instalar dependências e configurar ambiente

```bash
pnpm install
cp .env.example .env
```

Variáveis em `.env`:
- `DATABASE_URL="file:./dev.db"` — caminho do banco SQLite local do Prisma.
- `BRAPI_TOKEN=""` *(opcional)* — token da `brapi.dev` utilizado apenas como provedor secundário de cotações B3; o motor primário gratuito (Yahoo Finance v8 + CoinGecko) funciona sem token.

### 2. Criar o banco SQLite e popular dados iniciais

```bash
pnpm db:push
pnpm db:seed
```

### 3. Iniciar a aplicação

```bash
pnpm dev
```

Acesse **[http://localhost:3000](http://localhost:3000)** no navegador.

---

## Scripts Disponíveis

| Comando | Descrição |
| :--- | :--- |
| `pnpm dev` | Inicia o servidor de desenvolvimento Next.js |
| `pnpm build` | Compila a aplicação para produção |
| `pnpm start` | Inicia o servidor de produção (após `pnpm build`) |
| `pnpm test` | Executa a suíte de testes Vitest (`vitest run`) |
| `pnpm test:watch` | Executa os testes Vitest em modo watch |
| `pnpm tsc --noEmit` | Valida tipos TypeScript em todo o projeto |
| `pnpm lint` | Executa o linter Next.js |
| `pnpm db:push` | Sincroniza `prisma/schema.prisma` com o SQLite |
| `pnpm db:seed` | Popula critérios padrão e carteiras de exemplo |
| `pnpm db:studio` | Abre o Prisma Studio para inspecionar o banco |

---

## Estrutura do Projeto

```text
├── prisma/
│   ├── schema.prisma          # Modelos: Portfolio, Asset, Transaction, DividendLog, Criterion, MarketQuoteCache, etc.
│   └── seed.ts                # Perguntas padrão ("Perguntas de Ouro") e carteiras iniciais
├── src/
│   ├── app/
│   │   ├── api/               # Route handlers REST (assets, portfolios, irpf, transactions, dividends, criteria, settings, market/lookup)
│   │   ├── layout.tsx & page.tsx
│   ├── components/            # Interface React (Dashboard, Rebalanceador, Ativos & Notas, Renda Passiva, IRPF, Metas, Modais)
│   ├── domain/
│   │   ├── irpf.ts            # Engine fiscal pura (Bens e Direitos, Apuração Mensal, DARF 6015/4600, Rendimentos, Obrigatoriedade)
│   │   └── irpf.test.ts       # Testes do módulo fiscal
│   └── lib/
│       ├── domain/            # Regras puras de domínio (ledger, rebalancer, fixed-income, market-utils, cnpj-registry, types)
│       ├── market-data.ts     # Integração Yahoo Finance v8 / CoinGecko / Brapi com cache SQLite
│       ├── portfolio-service.ts
│       ├── tesouro-direto.ts
│       └── prisma.ts
└── vitest.config.ts
```
