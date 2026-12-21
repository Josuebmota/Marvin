---
tipo: us
estado: refinada
pai: ../Sobre.md
---
# US-128-status-confere-a-base

**Por quê:** o que a base diz envelhece sem aviso; um projeto de campo escreveu o próprio verificador. Origem: estudo de dois projetos de campo (14/12/2026); achado de agente, ainda não conferido um a um.
**Pronto quando:** o `--status` avisa, sem contar em problemas (o código de saída do hook não muda):
1. link relativo para `.md` inexistente dentro da base, com arquivo e destino;
2. US `concluida` sem Evidência, esteja ou não na nota;
3. o mesmo id de US em duas pastas (sufixo de letra é outro id: US-136 e US-136C não colidem);
4. `.md` fora de `Planejamento/`, `Releases/` e `99_Backup/` que ainda tem `_(preencher)_` ou `- [ ]` em `## A preencher` (veio da US-129);
5. o `teste.mjs` tem um caso de cada e confere que o código de saída não muda.

**Não entra:** corrigir o que achar; link externo ou âncora; texto dentro de crase; `99_Backup/`, `Fontes/` no item 1, `.claude/worktrees/`; julgar o conteúdo da evidência ou se um papel diverge de uma decisão.

## Fluxos ligados
_(link para ../../../../../Contexto/Fluxos/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Código tocado
- `marvin.mjs` — `computeStatus`, `printStatus`, `docsGraph` (o laço que hoje pula link quebrado)
- `teste.mjs`

## Time
Grafo (21/12, atualizado): `computeStatus` grau 27 (US-56, 73, 74, 78, 87, 90, 99), chamado do topo do script (Grep: `--status`); `docsGraph` chamado por `computeStatus`, `mergeDocs`, `touchedByUS`, `writeStatusHtml`.

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| implementar | dev-back | sonnet · low | só leitura, sem invariante em risco | pendente |
| conferir | qa | sonnet · low | rodar o teste e o que ele não cobre | pendente |

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Rumo
- **14/12/2026** — anotada a pedido do dono, para a versão depois da 3.4.6.
- **21/12/2026** — refinada (crivo `tl`+`po`, aprovada pelo dono); absorve o aviso de texto por preencher da US-129.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
