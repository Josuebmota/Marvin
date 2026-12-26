---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-168 — A fila e o roadmap seguem a dependência e a ordem do dono

**Por quê:** o painel diz "na ordem em que o Marvin vai pegar", mas `ilhasOf` ordena por tamanho e nome da ilha e, dentro dela, pelo número da US. Visto em 26/12/2026: a US-162 aparece antes da US-166, da qual depende, e a ordem que o dono aprovou só existe escrita à mão na nota.
**Pronto quando:** a definir no `/refinar`. Direção: quem tem dependência aberta nunca vem antes dela; a ordem do dono mora no nó (`ordem:` no frontmatter) e o `--status`, a fila e o roadmap do painel leem dali. A linha à mão sai da nota.

**Não entra:** página de roadmap escrita à mão (medida e descartada em 19/09/2026, no [Rumo da feature](../Sobre.md): envelheceu em 4 dias); o Marvin decidir prioridade.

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
- **26/12/2026** — anotada ao organizar o backlog. É o `ordem:` que a decisão de 19/09/2026 deixou previsto para quando houvesse um segundo caso. Reaproveita o `prontasOf` da US-122, que já sabe quem espera quem.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
