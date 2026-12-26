---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-164 — O texto gerado diz a verdade sobre o que o subagente lê

**Por quê:** o `marvin.mjs` escreve em `.claude/agents/README.md` e `.claude/skills/README.md` que o subagente não lê `AGENTS.md` nem `CLAUDE.md`. No Claude Code atual ele lê ([documentação](https://code.claude.com/docs/en/sub-agents), conferida em 25/12/2026); só Explore, Plan e quem usa `omitClaudeMd` ficam sem.
**Pronto quando:** a definir no `/refinar`. Direção: corrigir os dois textos, com marca no `UPDATES`; medir quanto o contexto fixo custa em cada subagente e se `omitClaudeMd` compensa em papel de busca (`scout`).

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
- **25/12/2026** — achada ao conferir o README novo (US-161). Os `docs/` já dizem o certo; falta o código.
- **25/12/2026** — aberta.
- **26/12/2026** — ordem no backlog (organização pedida pelo dono): depois da US-162, na 3.7.0. É texto gerado errado e chega aos projetos pela mesma atualização.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
