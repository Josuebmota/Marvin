---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-148 — portão de higiene com saída diferente de 0 (item 1 da issue #15)

**Por quê:** a [issue #15](https://github.com/Josuebmota/Marvin/issues/15) mediu, num projeto de campo com ~370 US, 12 US `ativa` fora da nota, nota com 5 dias e próximo passo ainda no texto de exemplo. O `--status` já detecta quase tudo e já sai 1 para `concluida` na nota; falta um comando só leitura que um pre-push ou a CI possa rodar e que reprove só o que é certo. Cortada da [US-147](../US-147-higiene-cobra-o-residuo/Sobre.md) por depender da ❓1.
**Pronto quando:** um comando só leitura (`marvin --higiene` ou `--status --estrito`, a decidir) sai com 1 quando a nota tem uma US `concluida` ou `cancelada` ou um ponteiro para arquivo inexistente, ou quando há US `ativa` fora da nota, dizendo o arquivo e o que corrigir; base limpa, layout antigo e repositório sem base saem 0; o `--status` normal e o `--curto` não mudam o código de saída; um caso por motivo no `teste.mjs`.

**Não entra:** texto livre de "depende de" (não é certo), idade da nota (`Date.now`: passa hoje e falha amanhã sem mudar nada), resumo escrito à mão, instalar hook (a menos que a ❓1 responda "b"). Decidir o `_(uma frase)_`: o `tl` avisou que reprovar o placeholder quebra todo commit que abre uma US (o `--us` escreve esse texto) e contraria a US-99; hoje este repositório falharia por causa da US-144.

## Perguntas
- ❓1 Quem roda o portão? (a) você liga o comando no pre-push ou na CI do projeto; (b) o Marvin instala um pre-push opt-in (escreve no disco do usuário, passa pelo `tl`). Sem resposta o item não paga.
- ❓2 O `_(uma frase)_` reprova ou segue só aviso (US-99)?
- ❓3 No projeto de campo, o "texto de exemplo" era o `_(uma frase)_` do `--us` ou o texto do template da nota? Se for o do template, o `--status` ainda não pega.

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
- **22/12/2026** — anotada a pedido do dono ("Anotar as duas"), do item 1 da issue #15. `tl` e `po` (crivo da US-147): `--higiene` só leitura, sem texto livre nem idade; o `po` lembra que o `--status` já avisa e ninguém roda.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
