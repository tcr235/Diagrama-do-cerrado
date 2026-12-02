---
name: b3-market-data
description: Padroniza a obtenção, normalização, cache, fallback e cálculos de dados de mercado para ativos brasileiros (Ações B3, FIIs, Renda Fixa e Cripto em BRL). Use sempre que implementar ou depurar cotações, normalização de tickers, extração de Dividend Yield, estimativa de renda passiva de Renda Fixa ou resiliência de APIs de mercado.
---

# B3 & Brazil Market Data Skill

Diretrizes técnicas para lidar com ativos negociados na B3, Renda Fixa brasileira e Criptomoedas em Reais (BRL) sem depender de chaves de API pagas e sem quebrar a aplicação por falhas de provedores externos.

## 1. Normalização de Tickers (B3 e Cripto)

Antes de consultar qualquer provedor externo, normalize o ticker informado pelo usuário:

1. **Sanitização base:** `ticker.trim().toUpperCase()`.
2. **Mercado Fracionário (B3):**
   - Ordens fracionárias na corretora usam o sufixo `F` (ex: `BBAS3F`, `BBDC4F`, `WEGE3F`).
   - **Regra:** Para consulta de cotação, remova o `F` final (`/^([A-Z]{4}\d{1,2})F$/ -> $1`). A cotação é sempre consultada no ticker padrão.
3. **Mapeamento para Yahoo Finance (`yahoo-finance2`):**
   - Para `ACOES_NACIONAIS` e `FIIS`: anexe `.SA` ao ticker normalizado (ex: `BBAS3` → `BBAS3.SA`, `BTLG11` → `BTLG11.SA`).
   - **Nunca infira a classe do ativo apenas pelo número do ticker:** tickers terminados em `11` podem ser FIIs (`BTLG11`), Units de ações (`TAEE11`, `SANB11`) ou ETFs (`IVVB11`). Confie sempre no campo `classType` armazenado no banco.
4. **Mapeamento para Criptomoedas (em BRL):**
   - Mantenha um mapa explícito `ticker -> coinGeckoId` para os principais ativos:
     - `BTC` → `bitcoin`
     - `ETH` → `ethereum`
     - `SOL` → `solana`
     - `USDT` → `tether`
     - `USDC` → `usd-coin`
   - Endpoint CoinGecko público: `/api/v3/simple/price?ids={ids}&vs_currencies=brl`.
   - Fallback secundário via Yahoo Finance: `{TICKER}-BRL` (ex: `BTC-BRL`).

## 2. Arquitetura de Coleta, Cache e Fallback

- **Sempre Server-Side:** Todas as chamadas a APIs externas devem ocorrer em Route Handlers ou serviços de backend no Next.js — nunca diretamente no browser (evita CORS e bloqueios por rate limit).
- **Cache persistido (SQLite):** Crie/utilize uma tabela `MarketQuoteCache` (`ticker` PK, `price`, `dividendYield12m`, `currency`, `source`, `updatedAt`) além de cache curto em memória para deduplicar requisições simultâneas.
- **Política de TTL (Horário de Brasília — `America/Sao_Paulo`):**
  - Durante o pregão da B3 (segunda a sexta, 10h00 às 18h00): **15 minutos**.
  - Fora do pregão ou finais de semana: **60 minutos** (para Cripto, manter 15 minutos 24/7).
- **Resiliência obrigatória:**
  - Defina timeout máximo de **5 segundos** por chamada externa.
  - Em buscas em lote, use `Promise.allSettled` com concorrência limitada (máx. 5 requisições simultâneas) para evitar erro `429 Too Many Requests`.
  - **Cadeia de fallback (nunca quebrar a UI ou o rebalanceador):**
    1. Cotação fresca da API primária (`yahoo-finance2` / CoinGecko).
    2. API secundária (ex: `brapi.dev` apenas se `process.env.BRAPI_TOKEN` existir; ou Yahoo `BTC-BRL` para cripto).
    3. Último valor salvo em `MarketQuoteCache`, retornando `isStale: true` e `updatedAt`.
    4. Preço manual informado pelo usuário (`manualPrice`) ou último `unitPrice` registrado no ledger, com `source: 'MANUAL' | 'LEDGER_FALLBACK'`.

## 3. Extração Segura de Dividend Yield (DY 12m)

O Yahoo Finance frequentemente retorna `trailingAnnualDividendYield` nulo, desatualizado ou fora de escala para **FIIs brasileiros** e algumas ações da B3.

**Ordem de prioridade para determinar o DY anual (sempre armazenado como fração decimal, ex: `0.095` = 9,5% a.a.):**
1. **`asset.manualDY`** (se informado pelo usuário, tem precedência absoluta).
2. **Soma real de proventos nos últimos 12 meses:** Se disponível via histórico de eventos de dividendos do provedor, some os proventos distribuídos nos últimos 365 dias e divida pela cotação atual.
3. **Campo `trailingAnnualDividendYield` do provedor:** Valide sanidade antes de aceitar — descarte valores negativos ou absurdos (ex: `> 0.50` / 50% a.a. sem confirmação, que geralmente indicam erro de escala ou dividendo extraordinário distorcido).
4. **Indisponível (`null`):** Retorne `null` e sinalize na UI (ex: *"DY indisponível — informe manualmente"*). Nunca trate `null` silenciosamente como `0%` sem avisar que faltam dados.

## 4. Regras de Renda Fixa Brasileira

Títulos de Renda Fixa (LCI, LCA, CDB, Tesouro Direto) não possuem cotação de bolsa via Yahoo Finance.

- **Valor Atual da Posição:** Use o saldo atualizado informado pelo usuário no campo específico de Renda Fixa (ou a soma dos aportes no ledger como valor inicial). Nunca tente buscar cotação externa para `RENDA_FIXA`.
- **Parâmetros Macro Configuráveis:** Mantenha taxas de referência editáveis nas configurações do sistema (ex: `cdiRateAnnual` e `ipcaRateAnnual`), com valores iniciais sensatos e claramente visíveis na UI — nunca deixe taxas fixas escondidas no código.
- **Estimativa de Rendimento Bruto Anual (`r_bruto`):**
  - `PRE`: `taxaContratada` (ex: `0.1442` para 14,42% a.a.).
  - `CDI`: `(percentualCDI / 100) * cdiRateAnnual`.
  - `IPCA`: `(1 + ipcaRateAnnual) * (1 + taxaReal) - 1`. *(Para carteiras com foco em viver de renda, oferecer opção de projetar apenas a **taxa real** `taxaReal` para preservar o poder de compra do principal).*
- **Estimativa de Rendimento Líquido (IR):**
  - Se `isTaxExempt === true` (LCI, LCA, CRI, CRA, Debênture Incentivada): imposto = `0%`.
  - Se tributável (CDB, Tesouro Direto): aplicar tabela regressiva conforme prazo em dias corridos desde a aplicação:
    - Até 180 dias: `22,5%`
    - De 181 a 360 dias: `20,0%`
    - De 361 a 720 dias: `17,5%`
    - Acima de 720 dias: `15,0%`
- **Conversão para Renda Mensal Equivalente:**
  - **Sempre usar juros compostos:** `r_mensal = (1 + r_anual)^(1/12) - 1`.
  - **Nunca** dividir a taxa anual por 12 (`r_anual / 12` superestima o fluxo mensal).

## 5. Precisão Numérica e Formatação (BRL)

- Utilize `decimal.js` em todos os serviços de mercado e cálculo de renda. Converta para `number` apenas ao passar dados para bibliotecas de gráficos (`Recharts`).
- **Moeda:** `Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })`.
- **Quantidades:**
  - Ações/FIIs: inteiros na sugestão de compra (`Decimal.floor()`).
  - Cripto: suportar e preservar até **8 casas decimais**.

## 6. Testes Unitários Obrigatórios (Vitest)

Sempre que alterar o módulo de dados de mercado, valide estes cenários:
- Normalização de `bbas3f ` → ticker interno `BBAS3` e símbolo Yahoo `BBAS3.SA`.
- Resposta graciosa com `isStale: true` quando o provedor externo falha ou dá timeout.
- Prioridade de `manualDY` sobre o DY vindo da API externa.
- Conversão composta de taxa anual para mensal em Renda Fixa (`12% a.a.` → `~0,9489% a.m.`, nunca `1,00% a.m.`).
- Cálculo líquido diferenciando título isento (`LCI/LCA`, 0% IR) de título tributável (`CDB`, tabela regressiva).