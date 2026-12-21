---
tipo: us
estado: cancelada
pai: ../Sobre.md
---
# US-141-memoria-com-tipos-e-poda

**Por quê:** a memória do Marvin tem camadas (nota de ponteiros, `Sobre.md`, `Arquitetura/`, grafo), mas as **notas soltas** em `Memoria/` não têm tipo nem prazo: o índice `MEMORY.md` carrega inteiro em toda sessão (~1.409 tk no Parci, com 46 notas, em 16/12/2026) e nada diz qual nota envelheceu ou duplicou. É a única camada em que o contexto fixo só cresce.
**Pronto quando:** _(a refinar)_ proposta: o `--check` lista notas sem tipo/descrição, duplicadas ou sem leitura há N dias e o tamanho do índice; sugere, não apaga (invariante 1).
**Não entra:** apagar ou fundir nota sozinho; a memória global do dono.
**Origem:** conversa de 19/12/2026. Relacionada: [US-130](../US-130-fechar-poda-a-nota/Sobre.md) (poda da nota `onde_paramos`, outra camada).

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

- **21/12/2026** — **cancelada pelo dono** (crivo `tl`+`po`). O índice já é medido e a US-139 já manda podá-lo acima do teto. Sobrava avisar nota sem `type`/`description` e desencontro entre índice e notas (o `tl` faria, o `po` não), sem caso medido; dias sem leitura não é medível (atime, `Date.now()`). Reabre se um segundo projeto mostrar o índice entre os maiores cortes sem poda.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
