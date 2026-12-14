---
tipo: us
estado: concluida
pai: ../Sobre.md
---
# US-125 — conhecimento por tipo de trabalho, lido só quando o projeto pede

**Por quê:** o dono (14/12/2026) constrói modelos e agentes para vários fins e quer que o Marvin já tenha noção do assunto ao entrar no projeto: produto (o que revisar antes de publicar um app), vídeo, modelos e agentes. O conhecimento fica disponível para se aprofundar quando o Marvin entrar no tema, sem pesar em toda sessão.
**Pronto quando:**
1. Desenho escrito: onde mora (nó de referência em `Contexto/`, sem `@`), como o projeto diz que precisa dele e a fronteira do que é genérico (invariante 4).
2. Nó do tema **produto** (o que revisar antes de publicar um app): cada afirmação com fonte e data; item do reel sem fonte fica fora.
3. Custo de contexto medido com e sem o nó, antes de virar padrão.

**Não entra:** conteúdo de um produto específico; carregar em toda sessão; texto no `marvin.mjs` (outra US, depois do desenho e da medição); vídeo, modelos e agentes.

## Perguntas
Nenhuma. A ❓ 1 foi respondida: produto primeiro.

## Fluxos ligados
[delegacao](../../../../../Contexto/Fluxos/delegacao.md). Desenho: [conhecimento-por-tema](../../../../../Contexto/Arquitetura/conhecimento-por-tema.md). Fonte: [relatório dos reels](../../../../../Contexto/Fontes/reels-2026-12-14.md).

## Código tocado
- `.marvin/Contexto/` — desenho e nó do tema produto. Nenhum código.

Grafo (14/12/2026, fresco): sem símbolo de código.

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 desenho (onde mora, gatilho, invariante 4) | tl | Opus · médio | segura o invariante 4 | feito (14/12): [desenho](../../../../../Contexto/Arquitetura/conhecimento-por-tema.md); grafo: sem símbolo de código, nada a consultar |
| 2 conferir as fontes dos 14 itens | scout | Haiku · baixo | recuperação | feito (14/12): o relatório nomeia 9 dos 14 itens; nenhum confirmado por inteiro |
| 3 escrever o nó | sessão principal | Sonnet · médio | texto com fonte | feito (14/12): [produto](../../../../../Contexto/Temas/produto.md) |
| 4 medir contexto com e sem | qa | Sonnet · baixo | número, não opinião | feito (14/12) |

## Skills
Nenhuma por enquanto.

## Rumo
- **14/12/2026** — anotada a pedido do dono ("Sim, anota e commita"), da pesquisa dos 4 reels.
- **14/12/2026** — refinada: o dono escolheu o tema produto. **Divergência registrada:** o `po` recomendou seguir anotada ou descartar (nenhum projeto em que a falta disso custou algo); o `tl` só pedia o tema. Vale a escolha do dono.

- **14/12/2026** — etapa 1 (tl): desenho escrito. Tema em `Contexto/Temas/<tema>.md`, gatilho é o link em *Fluxos ligados* posto pela triagem, medição definida para o qa. Falta uma linha em [triagem](../../../../../Contexto/Fluxos/delegacao/triagem.md) mandando listar `Contexto/Temas/`, e a entrada no índice de `Contexto/Sobre.md`.

- **14/12/2026** — concluída. O nó saiu das exigências oficiais da Apple, não da lista do reel (itens sem fonte ficaram fora). O `scout` disse que a 3.1.2(a) não proibia enganar na assinatura; conferido na página, proíbe: o relatório de 14/12 estava certo. Triagem e índice ligados. Google Play não conferido.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
14/12/2026: custo fixo por sessão com delta 0 (AGENTS 1779, CLAUDE 859, MEMORY 34, GLOBAL 1761 tk); nenhum `@` para `Temas/`. Sob demanda: 718 tk do nó + ~18 do Glob (teto 1.000). `node teste.mjs`: 753 passaram. Trechos das fontes conferidos nas páginas da Apple.
