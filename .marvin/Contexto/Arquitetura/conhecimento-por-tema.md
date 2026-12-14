---
pai: ../Sobre.md
---
# Conhecimento por tema: lido só quando a US pede

> Desenho da [US-125](../../Planejamento/Novos/time/orquestracao/US-125-conhecimento-por-tipo-de-trabalho/Sobre.md), 14/12/2026.
> Regime: acrescenta, nunca sobrescreve. Só documentação; nada disto está no `marvin.mjs`.

## Onde mora

Um nó por tema em `.marvin/Contexto/Temas/<tema>.md` (ex.: `produto.md`). É nó de referência:
**nunca** importado com `@`, nunca citado no `AGENTS.md`, `CLAUDE.md`, `MEMORY.md` nem em
`.claude/agents/`. Tema que passar de ~4 KB (~1.000 tk) vira índice curto + um nó por subtema.

## Gatilho: o link no `Sobre.md` da US

O que um agente lê de fato ao executar é o `Sobre.md` da US. O gatilho é um link para o tema
em **Fluxos ligados** dessa US (seção que já existe; nada novo). Quem põe o link é a triagem
(`tl` + `po`): ao montar o *Time*, lista os nomes em `Contexto/Temas/` (Glob, ~18 tk) e liga o
tema que a atividade toca. US sem o link não paga nada pelo tema.

## Fronteira (invariante 4)

- **Tema:** o que vale igual para qualquer projeto que faz aquele tipo de trabalho (ex.: o que
  revisar antes de publicar um app). Teste: "serviria a outro projeto do mesmo tipo?" Sim, é tema.
- **Do projeto:** nome de produto, stack, caminho, loja, decisão já tomada. Mora na US ou em
  `Arquitetura/`, nunca no tema.
- O script não escreve tema. Se um dia o `marvin.mjs` distribuir algum (como faz com o
  `Equipe.md`), é outra US, depois da medição, e só com conteúdo que passa no teste acima.

## Formato de cada afirmação

Uma linha, com fonte e data de conferência:

`- <afirmação>. Fonte: [<título>](<url>), conferida DD/MM/AAAA.`

Sem fonte conferida, fica fora (item de reel sem fonte não entra). Número de fornecedor leva
"(relato do fornecedor)". O frontmatter traz `conferido: DD/MM/AAAA` da passada mais recente.

## Como medir o custo (etapa 4, `qa`)

Régua: a mesma do script, `bytes / 4` (`toTokens` no `marvin.mjs`).

1. **Fixo por sessão, com e sem o nó:** `node marvin.mjs --status`, bloco *Fixed context*, no
   commit antes do nó e depois. Aceite: `AGENTS.md`, `CLAUDE.md`, `MEMORY.md (memory index)` e
   GLOBAL com o mesmo tk (delta **0**; `onde_paramos.md` varia por outro motivo e fica fora da
   conta). E `git grep -n "@.*Temas/" -- AGENTS.md CLAUDE.md .claude/` sem resultado.
2. **Sob demanda, só na US que liga:** `node -e "console.log(Math.round(require('fs').statSync('.marvin/Contexto/Temas/produto.md').size/4))"`
   + ~18 tk do Glob. Aceite: **≤ 1.000 tk**. US sem o link: 0 tk.

Os dois números vão na *Evidência* da US. Delta fixo diferente de 0 bloqueia virar padrão.
Base de hoje (14/12/2026, sem o nó): AGENTS.md 1779 · CLAUDE.md 859 · MEMORY.md 34 · GLOBAL 1761 tk.
