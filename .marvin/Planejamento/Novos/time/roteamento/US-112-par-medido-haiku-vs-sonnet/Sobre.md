---
tipo: us
estado: pausada
espera: US-155: a etapa do dev-back é a tarefa do par
desde: 21/12/2026
pai: ../Sobre.md
---
# US-112 — par medido Haiku 5.5 vs Sonnet 5.5 em implementação com spec fechada

**Por quê:** o dono acha que o Haiku 5.5 também é bom dev, e o `CLAUDE.md` o restringe a recuperação ("erra onde a tarefa exige segurar um invariante"); a página oficial o indica para trabalho delimitado e como subagente, mas o Terminal-Bench 4.0 mostra distância grande do Sonnet em tarefa agêntica longa ([US-111](../US-111-fundamentar-cache-e-haiku-na-regua/Sobre.md)). Nenhuma medição no Marvin decide isso.
**Pronto quando:**
1. A etapa 3 da [US-114](../../../ferramentas-opcionais/adaptadores/US-114-understand-anything-opcional/Sobre.md) (implementação com spec fechada, que toca o invariante 2, o `fsw` e a marca em `UPDATES`) roda **duas vezes**, cada braço no seu worktree a partir do mesmo commit e com a mesma spec: **Haiku · alto** e **Sonnet · alto**.
2. Cada braço passa por `npm run test` verde e pela leitura do `qa` e do `tl`, que não sabem qual modelo escreveu.
3. O *Rumo* traz, lado a lado e por braço: aceite do `tl`, violação de invariante (2, `fsw`/dry-run, `UPDATES` com `s+`), rodadas de retrabalho, tokens, chamadas e minutos; **n = 1 declarado**. Só o braço aceito é mesclado.
4. O dono decide se a regra "Haiku só para recuperação" muda.

**Não entra:** mexer na tabela de modelo por papel (`Equipe.md`, `CLAUDE.md`) antes do resultado; classificador automático (nem Haiku); escolher a US do par agora (é do `/refinar`).

## Perguntas
- _(sem ❓ aberta)_ Respondida em 10/12/2026: o dono aceitou a US-114 como a US do par.

## Fluxos ligados
_(a preencher no `/refinar`)_ Hoje: [delegacao](../../../../../Contexto/Fluxos/delegacao.md) · [Equipe](../../../../../Contexto/Equipe.md). Relacionadas: [US-111](../US-111-fundamentar-cache-e-haiku-na-regua/Sobre.md), [US-92](../US-92-regua-de-esforco-por-atividade/Sobre.md), [US-29](../US-29-medir-economia-do-roteamento/Sobre.md).

## Código tocado
- `marvin.mjs` — `OPTIONAL_TOOLS` (L2836; ligado às US-71, 114 e 117 pelo grafo), `pluginScope` (L2774) e `UPDATES`, **por empréstimo**: a US-112 não escreve código próprio, mede a etapa 3 da US-114 nesses símbolos
- **Ordem:** depois da ❓ respondida e **antes** de a US-114 implementar, porque o par É a implementação dela

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 braço A: implementar a etapa 3 da US-114 | dev-back | Haiku · alto | é o braço medido: a regra atual só admite Haiku em recuperação | pendente |
| 2 braço B: implementar a etapa 3 da US-114 | dev-back | Sonnet · alto | referência da própria US-114 | pendente |
| 3 rodar `teste.mjs` em cada braço e conferir | qa | Sonnet · médio | verificação não desce; cega ao modelo | pendente |
| 4 ler os dois diffs, cego ao modelo | tl | Opus · médio | toca `UPDATES` e invariante 2; decide o aceite | pendente |

## Skills
Nenhuma por enquanto.

## Rumo
- **07/11/2026** — anotada a pedido do dono ("sim, anotar agora"), como resposta à ❓ 1 da US-111. Origem: a dúvida do dono sobre o Haiku 5.5 e a pesquisa de 07/11 nas docs oficiais (fontes no *Rumo* da US-111). Falta para virar `refinada`: escolher a US do par, preencher *Código tocado* e *Time* (dois braços na mesma etapa, `qa` e `tl` lendo o diff como nos pares da US-68 e da US-93) e fechar o *Pronto quando*.
- **10/12/2026** — refinada (`/refinar`, crivo `po`; `tl` não entrou: não há código próprio). Par proposto: a etapa 3 da US-114. ❓ pendente: o dono aceita a US-114 como par. Grafo fresco (`graph.json` mais novo que o último commit); `OPTIONAL_TOOLS` L2836 é tocado também por US-71, US-114 e US-117.

- **10/12/2026** — o dono aceitou a US-114 como a US do par ("Sim, aceito"). Sem ❓ aberta. Regra de execução: ao pegar a US-114, a etapa 3 **não** roda uma vez só: roda nos dois braços desta US (Haiku · alto e Sonnet · alto, worktrees do mesmo commit) e só o braço aceito entra.
- **21/12/2026** — pausada: o dono decidir rodar a medição, junto da etapa 3 da US-114
- **23/12/2026** — o Josué: "acho que o Haiku já consegue, mas você pode usar na US-155". A tarefa do par passa da US-114 para a **etapa do `dev-back` da [US-155](../../orquestracao/US-155-janela-de-contexto/Sobre.md)**, que também toca `UPDATES` e tem escopo fechado. Onde o *Pronto quando* diz "etapa 3 da US-114", vale isto.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
