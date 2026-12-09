---
tipo: us
estado: cancelada
pai: ../Sobre.md
name: US-119-subir-degrau-por-falha-verificada
description: "Issue #11: escada barato → check → sobe e custo por tarefa resolvida. Já entregue pela US-89 (3.4.5); fica anotada só para fechar a issue ou apontar a lacuna que sobra."
---
# US-119 — subir o degrau por falha verificada (issue #11)

**Por quê:** a [issue #11](https://github.com/Josuebmota/Marvin/issues/11) (heim, 29/10/2026) pede a escada barato → check → sobe (teto de 2 subidas, erro do check no pedido seguinte, tentativas no *Time*) e, no `--status`, custo por US resolvida, subidas por papel e taxa de acerto na primeira tentativa.

**Parecer `po` + `tl` (09/12/2026): já feito pela [US-89](../US-89-subir-degrau-por-check/Sobre.md)** (concluída, 3.4.5, commit `0e716c8`): `ladderOf` (L852) e `printLadder` (L867) dão subidas por papel, etapas de primeira e custo; o método gerado traz o teto e a subida por check (`UPDATES` desde 3.4.5); a linha `reprovado`/`sobe:` existe no *Time*. O roteador por chamada de LLM ficou fora (o script não chama LLM). A tabela de US$ 5,10 / 0,75 / 0,45 / 0,32 vem de um reel, **não foi medida aqui**; antes da US-89 havia só 2 subidas reais registradas.

**Lacuna possível (L873):** "custo por US resolvida somando tentativas" usa só as janelas de `--us` medidas. Confirmar se basta.

**Reabre quando:** a Escada do `--status` mostrar, com amostra, que a taxa de acerto na primeira tentativa é baixa, ou a L873 deixar US sem custo.

## Perguntas
- ❓ 1. Fecho a issue #11 apontando a US-89 e cancelo esta US? (não fechei nem comentei nada no GitHub.) Ou a issue segue aberta até a Escada ter amostra?

## Fluxos ligados
[delegacao](../../../../../Contexto/Fluxos/delegacao.md).

## Código tocado
_(a preencher se reabrir)_ `marvin.mjs` — `ladderOf` (L852).

## Time
_(a preencher se reabrir)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
Nenhuma.

## Rumo
- 09/12/2026 — **cancelada** pelo dono: a issue foi fechada apontando para a US que já entregou (US-89, 3.4.5). Reabre só com medição nova.
- **09/12/2026** — anotada da issue #11; crivo `tl` + `po`: duplicata da US-89; fica anotada esperando a ❓ 1.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->

