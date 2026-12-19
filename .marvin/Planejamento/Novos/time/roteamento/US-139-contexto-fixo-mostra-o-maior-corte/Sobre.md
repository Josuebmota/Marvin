---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-139-contexto-fixo-mostra-o-maior-corte

**Por quê:** o `--check` e o `--status` medem o contexto fixo e avisam acima de ~6.000 tk, mas só dizem "tem o que cortar", não **o que** cortar primeiro nem quanto rende. Em 16/12/2026 dois projetos de campo estavam acima do teto (13,3k e 7,7k tk) e a única saída foi eu olhar a lista à mão. Relacionadas, sem repetir: [US-137](../US-137-medir-descricoes-de-agentes-e-skills/Sobre.md) (a medida), [US-130](../../../organizacao-por-grafo/hierarquia/US-130-fechar-poda-a-nota/Sobre.md) (podar só a nota) e a US-136 (o `--ecc --remover`, que já corta cópia do ECC).
**Pronto quando:** _(a refinar)_ proposta: acima do teto, o `--check` lista os 3 maiores itens cortáveis com tokens e o comando que corta cada um (ex.: `marvin --ecc --remover <id>`), só mostra e nunca corta sozinho (invariante 1); teste cobre a lista e o "nada a cortar".
**Não entra:** cortar sem o dono mandar; mexer no que é global (`~/.claude/CLAUDE.md`), que é dele.
**Origem:** conversa de 19/12/2026 (quatro conceitos de contexto × o que o Marvin já faz).

## Fluxos ligados
_(link para ../../../../../Contexto/Fluxos/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Código tocado
_(crase com o caminho a partir da raiz, e a função depois de um traço — é o que liga a US ao grafo)_

## Time
_(uma linha por etapa. Papéis: base tl · po · dev-front · dev-back · qa · scout; mais design/dba/sec/infra se a atividade pede, e o que ela não usa não entra. Modelo: a partida está no Equipe.md, o degrau mais barato que serve; subir exige motivo. Quem decide, tl/po, não é quem executa. Papel = agente do `.claude/agents`, com a skill da etapa depois do `·` quando houver. Etapa sem modelo trava a execução.)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Rumo
- **19/12/2026** — aberta.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
