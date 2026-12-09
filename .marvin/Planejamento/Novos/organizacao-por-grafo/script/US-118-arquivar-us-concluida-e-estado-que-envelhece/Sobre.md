---
tipo: us
estado: cancelada
pai: ../Sobre.md
name: US-118-arquivar-us-concluida-e-estado-que-envelhece
description: "Issue #10: `--arquivar` (mover US concluída para historico/) e estado que não envelhece. A metade do estado já está na US-90; o arquivar foi recusado nela. Fica anotada até haver ruído medido."
---
# US-118 — arquivar a US concluída (issue #10)

**Por quê:** a [issue #10](https://github.com/Josuebmota/Marvin/issues/10) (Parci, 29/10/2026) mediu 230 `Sobre.md`, 86 `concluida` misturadas às abertas e 86 `ativa` que quase todas só esperam conferência. Propõe `marvin --arquivar` (mover para `historico/` reescrevendo links) e um estado que não envelheça.

**Parecer `po` + `tl` (09/12/2026):**
- **Estado que envelhece: já feito pela [US-90](../../../../Manutencao/diagnostico/status/US-90-estado-que-nao-envelhece/Sobre.md)** (concluída, 3.4.4): `ativa` parada há mais de 14 dias (`STALE_DAYS`, L425; L1577/L1591), "parece concluída" com Evidência preenchida (L1579) e "falta verificar" como `--pausar "qa"` (convenção do template, L3547).
- **Aceite manual do dono:** o único "aceite" no script é o critério do `po` (L4258); a regra que a issue quer tirar era local do Parci. Nada a tirar do `marvin.mjs`.
- **`--arquivar`:** a US-90 o recusou no *Não entra* (invariante 1 e perda de arestas do grafo vindas de Releases e outras US). Risco **alto**: move arquivos e reescreve links no disco do usuário (copiar, conferir contagem e links, só então apagar; idempotente; `--dry-run` via `fsw`/`exec`; layout antigo `08_Memoria/` recusa; a data vem da última data do Rumo, nunca de `Date.now()` escrito). O `docsGraph` já pula `historico/` (L950).

**Reabre quando:** houver **ruído medido** das concluídas na busca/grafo (tk ou falso positivo por consulta, ex.: as 86 do Parci). A issue não traz esse número.

**Pronto quando:** _(rascunho; só se a medida vier)_ `marvin --arquivar --dry-run` lista o que moveria e os links que reescreveria; sem `--dry-run` move e o `--status` sai sem link quebrado; segunda execução não move nada. Dividir: 118a = `--arquivar`; o resto é cobertura da US-90.

## Perguntas
- ❓ 1. Você mede o ruído das concluídas na busca do Parci? Se não, **fecho a issue #10 apontando a US-90** e cancelo esta US (não fechei nem comentei nada no GitHub).
- ❓ 2. Se a medida vier, `--arquivar` entra depois da [US-120](../../hierarquia/US-120-nota-forcar-hierarquizacao/Sobre.md) e do link de nota da [US-122](../US-122-melhorias-uso-com-muitas-us-em-paralelo/Sobre.md), para os três reaproveitarem o mesmo leitor de links da nota (`linkedInNote`, L1588).

## Fluxos ligados
[organizacao-por-grafo](../../../../../Contexto/Arquitetura/organizacao-por-grafo.md).

## Código tocado
_(a preencher se reabrir)_ `marvin.mjs` — bloco novo depois do ramo `--pausar` (~L2097).

## Time
_(a preencher se reabrir; exigiria `tl` no diff por escrever no disco de alguém)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
Nenhuma.

## Rumo
- 09/12/2026 — **cancelada** pelo dono: a issue foi fechada apontando para a US que já entregou (US-90). Reabre só com medição nova.
- **09/12/2026** — anotada da issue #10; crivo `tl` + `po`: duplicata parcial da US-90, `--arquivar` já recusado lá; fica anotada esperando a medida (❓ 1).

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->

