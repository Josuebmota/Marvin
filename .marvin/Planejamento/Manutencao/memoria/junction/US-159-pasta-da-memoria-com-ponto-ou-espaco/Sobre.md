---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-159 — A memória e o custo certos em pasta com ponto, espaço ou `_`

**Por quê:** o Marvin calcula a pasta do Claude Code trocando só `:`, `\` e `/` por `-`. O Claude Code troca todo caractere que não é letra nem número. Em projeto com ponto, espaço ou `_` no caminho, a ligação da memória e o custo do `--status` usam a pasta errada, **sem aviso**: o agente escreve num lugar e o repositório não recebe.
**Pronto quando:** a definir no `/refinar`. Direção: a mesma regra de nome do Claude Code num lugar só; quem já tem a pasta errada criada pelo Marvin não perde memória (invariante 1: copia, confere a contagem e só então remove); `--check` diagnostica; caminho sem esses caracteres continua igual.

## Fluxos ligados
_(link para ../../../../../Contexto/Fluxos/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Código tocado
- `marvin.mjs` — `MEM` e quem a usa; a atividade do painel já lê as duas pastas (US-158)
- `teste.mjs`

## Time
_(uma linha por etapa. Papéis: base tl · po · dev-front · dev-back · qa · scout; mais design/dba/sec/infra se a atividade pede, e o que ela não usa não entra. Modelo: a partida está no Equipe.md, o degrau mais barato que serve; subir exige motivo. Quem decide, tl/po, não é quem executa. Papel = agente do `.claude/agents`, com a skill da etapa depois do `·` quando houver. Etapa sem modelo trava a execução.)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Rumo
- **23/12/2026** — achada na US-158. O Josué pôs como a **próxima da fila**, antes da US-155 ("Sim, vira a próxima"). Falta refinar: escreve no disco de alguém, então o `tl` entra.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
