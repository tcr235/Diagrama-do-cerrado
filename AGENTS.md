# AGENTS.md — Meu Diagrama

Aplicação web local-first para gestão de múltiplas carteiras de investimentos (ex: perfil acumulação e perfil renda passiva), pontuação de ativos e rebalanceamento de aportes no modelo Diagrama do Cerrado, com arquitetura preparada para apuração auxiliar de IRPF (Brasil) na Fase 2.

## Stack & Comandos
- **Framework:** Next.js (App Router) + TypeScript (`strict: true`)
- **UI:** Tailwind CSS + shadcn/ui + Lucide Icons + Recharts
- **Banco de Dados:** SQLite + Prisma ORM
- **Precisão Financeira:** `decimal.js` (ou `Prisma.Decimal`) para todos os cálculos monetários e de quantidade
- **Testes:** Vitest (obrigatório para regras de domínio)
- **Gerenciador de Pacotes:** `pnpm`

```bash
pnpm install            # Instalar dependências
pnpm prisma db push     # Sincronizar schema com SQLite
pnpm prisma db seed     # Popular perguntas padrão e dados de exemplo
pnpm test               # Rodar testes unitários (Vitest)
pnpm tsc --noEmit       # Validar tipos TypeScript
pnpm build              # Validar build de produção