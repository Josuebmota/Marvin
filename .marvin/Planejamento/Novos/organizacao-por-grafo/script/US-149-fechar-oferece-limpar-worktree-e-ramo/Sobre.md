---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-149 — Ao terminar uma US, o Marvin sugere fechar

**Por quê:** o `/fechar` tem os passos certos, mas depende de alguém lembrar de digitar. O Josué (23/12/2026): "não usa porque a gente não é forçado a usar"; e, sobre a saída: "não é obrigação, mas sim uma sugestão em todo término de US, porque fechou". Nasceu da [issue #15](https://github.com/Josuebmota/Marvin/issues/15) (47 worktrees e ~500 ramos sobrando num projeto de campo).
**Pronto quando:** a definir no `/refinar`. Direção do dono:
- Quando uma US passa a `concluida`, o Marvin **sugere** fechar, uma vez, em poucas linhas: o que ficou registrado, o que sobrou (worktree e ramo seguros de remover, arquivo sem US dona) e se vale um chat novo, com a primeira frase pronta.
- Só sugestão: nunca bloqueia, nunca remove, não repete se ele ignorar.
- Registrar na US e atualizar a nota **não** é sugestão: o agente faz sozinho ao terminar.
- Vale em qualquer projeto e ferramenta; o `/fechar` continua como atalho.
- A refinar: o que dispara a sugestão sem depender de a LLM lembrar, e como não repetir o aviso da [US-155](../../../time/orquestracao/US-155-janela-de-contexto/Sobre.md).

**Não entra:** o script remover worktree ou ramo; `-D`; ramo remoto; barrar commit ou push.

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
- **23/12/2026** — ordem no backlog, aprovada pelo Josué: 6ª, com a US-153. São pequenas.
- **23/12/2026** — resposta do Josué à ❓1: ele não usa o `/fechar`, porque nada obriga. Confirma o `po`: texto no `/fechar` não resolve. Proposta, falta o sim dele: cancelar esta e pôr o aviso de worktree sobrando no pre-push, que já roda sozinho (US-150), sem bloquear. A ❓2 cai junto; ele pediu contexto da US-148 e recebeu no chat.
- **23/12/2026** — mudou de sentido por decisão do Josué: era um passo a mais no `/fechar` (o `po` queria descartar, o `tl` manter); virou a sugestão de fechar ao fim de cada US. As duas perguntas antigas caíram.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
