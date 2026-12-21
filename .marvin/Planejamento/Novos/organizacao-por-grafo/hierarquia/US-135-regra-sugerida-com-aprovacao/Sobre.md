---
tipo: us
estado: cancelada
pai: ../Sobre.md
---
# US-135-regra-sugerida-com-aprovacao

**Por quê:** armadilha ou regra nova só entra na base se alguém lembrar de escrever. Ideia vista no `claude-mem` (página lida em 14/12, não testada): a sessão sugere a regra e o dono aprova ou recusa antes de ela entrar. Sem processo em segundo plano, sem banco, sem chamada extra de IA.
**Pronto quando:** a definir no `/refinar` (ponto de partida: o `/fechar` propõe a regra e só grava com o sim; recusada não volta a ser proposta).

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
- **14/12/2026** — aberta.
- **21/12/2026** — **cancelada pelo dono** (crivo `tl`+`po`): o `/fechar` (passo 4) já registra a armadilha nova; um arquivo de recusas seria estado novo sem caso medido.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
