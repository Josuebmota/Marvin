---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-149 — `/fechar` oferece limpar a worktree e o ramo da sessão (item 5 da issue #15)

**Por quê:** a [issue #15](https://github.com/Josuebmota/Marvin/issues/15) quer que o fim da sessão limpe o próprio rastro (47 worktrees e ~500 ramos juntados no projeto de campo). Hoje o `/fechar` (template `fechar.md`) chama o `marvin --fechar`, que é só leitura e não fala de worktree. Cortada da [US-147](../US-147-higiene-cobra-o-residuo/Sobre.md) porque `tl` e `po` divergem.
**Pronto quando:** o passo do `/fechar` manda rodar `marvin --worktrees` e oferece remover só as worktrees e ramos listados como seguros, nunca sozinho; a marca nova entra na tabela `UPDATES` (`desde: <versão>`, regex com `\s+`) para quem montou na versão anterior; o `.claude/commands/fechar.md` deste repositório acompanha; um caso no `teste.mjs` cobre a marca.

**Não entra:** o script não sabe "o que a sessão criou" (o texto só pode mandar rodar `--worktrees`); remover qualquer coisa pelo script; `-D`; ramo remoto.

## Perguntas
- ❓1 **Divergência `tl` × `po`:** o `tl` mantém (texto do template mais marca na `UPDATES`); o `po` descarta, porque a própria issue diz que o merge acontece fora do `/fechar` e a US-103 foi cancelada por ninguém rodar o `/fechar`. Vale abrir de verdade, ou cancelar já?
- ❓2 Se a [US-148](../US-148-higiene-portao-com-saida-diferente-de-zero/Sobre.md) virar portão, o `/fechar` passa a citá-lo também?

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
- **22/12/2026** — anotada a pedido do dono ("Anotar as duas"), do item 5 da issue #15. A divergência entre `tl` e `po` está na ❓1; a US-147 deixou o item de fora.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
