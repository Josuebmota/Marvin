---
tipo: us
estado: cancelada
pai: ../Sobre.md
---
# US-142-sobre-da-us-sem-teto-de-tamanho

**Por quê:** o `/retomar` manda ler o `Sobre.md` inteiro de cada US ativa, e só a nota `onde_paramos` tem teto de tamanho (`NOTE_CEILING`, `marvin.mjs:1889`). O `Sobre.md` cresce a cada entrada do Rumo e ninguém avisa: em 19/12/2026 o da US-19 tinha ~11.272 tk e os quatro seguintes 4.600 a 6.300 tk. Retomar uma US assim paga milhares de tokens antes de a primeira linha de código ser lida. É o mesmo erro que a nota teve em 09/09, só que num nó.
**Pronto quando:** _(a refinar)_ proposta: o `--status` avisa quando o `Sobre.md` de uma US **ativa ou refinada** passa de um teto (a definir, medindo as US de hoje) e aponta o que fazer (mover o histórico antigo do Rumo para um nó filho, deixando só o último passo e o *Pronto quando* no topo); só avisa, não mexe no arquivo (invariante 1); teste cobre acima, abaixo e US concluída (fora do aviso).
**Não entra:** reescrever ou resumir o Rumo (é conteúdo do projeto, invariante 4); arquivar US concluída (é a US-118).
**Origem:** conversa de 19/12/2026, medido com `find ... -size` nos `Sobre.md` deste repo. Relacionada: [US-130](../../hierarquia/US-130-fechar-poda-a-nota/Sobre.md) (poda da nota, não do nó).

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

- **21/12/2026** — **cancelada pelo dono: duplicada** da US-78/US-87 (crivo `tl`+`po`). O teto vale para qualquer documento (`DOC_BYTES_CEILING`, `DOC_LINES_CEILING`) e o `--status` lista os `Sobre.md` acima dele; a US-19 está concluída e por isso fica fora do aviso. A premissa do *Por quê* estava errada.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
