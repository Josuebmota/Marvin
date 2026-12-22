---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-150 — pre-push opt-in que roda o `marvin --higiene` (decisão do dono, 22/12/2026)

**Por quê:** o dono decidiu (22/12/2026, ❓1 da [US-148](../US-148-higiene-portao-com-saida-diferente-de-zero/Sobre.md)) que o Marvin instala o pre-push que cobra a higiene da nota. O comando já existe na US-148; sem o hook ninguém o roda, e foi assim que o resíduo se acumulou. Depende da US-148.
**Pronto quando (rascunho do `tl`, a refinar):** passo próprio de instalação, **fora do passo do post-commit do grafo**, que só escreve o `.git/hooks/pre-push` com o consentimento `portão de higiene: ligado` no `ferramentas.md` (flag a decidir, p. ex. `--higiene-hook`); escrita só via `fsw` (o `chmod` atrás de `!DRY`); `#!/bin/sh` e LF; assinatura própria (`# marvin — portão de higiene`), **diferente** da do hook do grafo; cria se não existe, não faz nada se a assinatura e a versão batem, reescreve se a versão é velha, **não mexe em hook de outra pessoa** (imprime a linha para colar); com `core.hooksPath`/husky só imprime a linha (como a US-82); worktree: pula com aviso; o hook **só bloqueia o push quando a saída traz a linha-marca `marvin higiene: N problema(s)` e o código é 1** (node ausente, marvin ausente ou crash viram aviso e saem 0); o cabeçalho diz que o portão lê a árvore de trabalho (conserto não commitado passa; árvore suja derruba um push limpo), como pular uma vez (`MARVIN_SKIP_HIGIENE=1`) e como desligar; sem o consentimento nem o `--dry-run` escrevem; `UPDATES` só ganha marca se algum texto de template mudar; testes: instalar do zero, instalar duas vezes, hook alheio intocado, hooksPath só imprime, worktree pula, `--dry-run` não escreve, sem consentimento não escreve, crash não bloqueia.

**Não entra:** escrever dentro de `.husky/`; texto livre, idade da nota; impedir o `--no-verify` (o usuário pode pular, está certo assim).

**Time (proposta do `tl`):** `dev-back` Sonnet · alto, `qa`, e o `tl` lê o diff **obrigatoriamente** (escreve no disco do usuário). Reaproveita o molde do post-commit (`marvin.mjs` ~:5648-5743, `userPostCommit` :1674 a generalizar para receber o nome do hook, `HOOK_OPT_OUT_LINE` :436). Parente: US-80, US-82, US-88.

## Perguntas
- ❓ Nome da flag de consentimento (`--higiene-hook`?) e se a linha no `ferramentas.md` segue o padrão do hook do grafo (`hook do grafo: desligado`).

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
- **22/12/2026** — anotada: a metade "instalar o hook" da US-148, cortada no refino por `tl` e `po`. Ainda sem refino; o rascunho acima é do `tl`.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
