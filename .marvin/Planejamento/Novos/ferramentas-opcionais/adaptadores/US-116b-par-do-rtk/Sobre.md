---
tipo: us
estado: cancelada
pai: ../Sobre.md
name: US-116b-par-do-rtk
description: "Anotada: o par medido do RTK (com e sem, mesma tarefa) num projeto do OvenorGroup, só se o teto de ganho da US-116a pagar; inclui o custo fixo e a conferência da trava da US-88."
---
# US-116b — o par medido do RTK

**Por quê:** continuação da [US-116a](../US-116a-registro-e-leitura-rtk-context-mode-headroom/Sobre.md), no molde da [US-107b](../US-107b-par-com-e-sem-serena/Sobre.md). Só abre se a 116a mostrar que a saída de Bash é fração grande dos tokens (teto de 15%, proposta do `po`) e se o dono responder as ❓ dela. Hoje só há relato de fornecedor (60–90%).

**Pronto quando:** _(rascunho, o `/refinar` fecha depois da 116a)_
1. O dono instala o RTK **no escopo de projeto** (a 116a confirma se esse modo existe; `rtk init -g` é global), num projeto do OvenorGroup com saída de terminal longa. O Marvin não instala.
2. **Custo fixo** por sessão lido no `/context`, com e sem, pelo método da [US-104](../US-104-impeccable-opcional/Sobre.md) (clones descartáveis, `MSYS_NO_PATHCONV=1`).
3. **O par:** a mesma US, no mesmo modelo e esforço (Sonnet · médio), com e sem o RTK; aceite escondido; custo por `marvin --status --us` ([US-65](../../../../Manutencao/diagnostico/custo/US-65-custo-por-us/Sobre.md)), tokens, $ e turnos fixos. Régua de empate como nas [US-68](../US-68-ponytail-medido/Sobre.md) e [US-93](../US-93-ponytail-segundo-par/Sobre.md).
4. **A trava da US-88:** com o RTK ligado, o commit continua exigindo o teste, e o `qa` continua vendo a linha do teste que falhou. Se o campo do par não for este repo, vale uma rodada curta aqui, em clone descartável.
5. Decisão no *Rumo*: `usa: sim` só com ganho no critério numérico da linha `rtk` do `ferramentas.md` e aceite igual ou melhor; senão fica `não` com os números.

**Não entra:** Context Mode e Headroom (só depois de o RTK dar `sim`); instalar global; medir neste repo; oferta no `OPTIONAL_TOOLS` antes do número; compressão no papel `qa`.

## Perguntas
- Herda as ❓ 1 a 4 da [US-116a](../US-116a-registro-e-leitura-rtk-context-mode-headroom/Sobre.md).

## Fluxos ligados
_(a preencher no `/refinar`)_

## Código tocado
_(a preencher no `/refinar`)_ Registro: `.marvin/ferramentas.md`. Oferta, só se `sim`: `marvin.mjs` — `OPTIONAL_TOOLS`, `UPDATES`.

## Time
_(a preencher no `/refinar`)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
Nenhuma por enquanto.

## Rumo
- **10/12/2026** — **cancelada.** O teto medido na [US-116a](../US-116a-registro-e-leitura-rtk-context-mode-headroom/Sobre.md) deu 12,1% de Bash no contexto (3 sessões do OvenorGroup), abaixo dos 15% aceitos pelo dono; o par do RTK não paga o custo de instalar. Reabre com teto ≥ 15% medido; os riscos à trava da US-88 estão nas linhas do `ferramentas.md`.
- **13/11/2026** — anotada na divisão da US-116 (parecer do `po` e do `tl`). Vem depois da 116a e da 114 na fila.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
