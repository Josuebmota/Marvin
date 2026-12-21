---
tipo: us
estado: refinada
pai: ../Sobre.md
---
# US-134-segundo-marvin-em-subrepo

**Por quê:** em projeto multi-repo nasceu um segundo Marvin dentro de um sub-repositório, vazio e sem versionar. Origem: estudo de dois projetos de campo (14/12/2026); achado de agente, ainda não conferido um a um.
**Pronto quando:**
1. a instalação, rodada numa pasta sem base cujo ancestral já tem base, sai com código 1 antes de qualquer escrita e mostra o caminho do pai;
2. o `--dry-run` faz o mesmo;
3. worktree (`.git` como arquivo) continua instalando: a memória por worktree é de propósito (US-13);
4. a subida para antes da home do usuário, sem contar a própria home;
5. o `teste.mjs` cobre pai com base (nada criado no filho), worktree e pai sem base.

**Não entra:** `--status`, `--check`, flag para forçar, unificar bases.
**❓** A ocorrência de campo foi pela instalação (`marvin`) ou pela sessão aberta no sub-repositório? Não conferida; se foi a sessão, esta trava não a cobre.

## Fluxos ligados
_(link para ../../../../../Contexto/Fluxos/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Código tocado
- `marvin.mjs` — `ROOT`, `CANDIDATES`, `DOCS`, `WORKTREE`
- `teste.mjs`

## Time
Grafo (21/12, atualizado): são constantes do topo do script, sem nó; localizadas por Grep.

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| implementar | dev-back | sonnet · medium | decide se a instalação escreve no disco de alguém | pendente |
| conferir | qa | sonnet · low | os três cenários e o dry-run | pendente |
| diff | tl | opus · medium | caminho que escreve no disco dos outros | pendente |

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Rumo
- **14/12/2026** — anotada a pedido do dono, para a versão depois da 3.4.6.
- **21/12/2026** — refinada (crivo `tl`+`po`, aprovada pelo dono).

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
