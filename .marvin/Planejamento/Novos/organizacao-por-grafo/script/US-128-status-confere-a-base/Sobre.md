---
tipo: us
estado: concluida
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
| implementar | dev-back | sonnet · low | só leitura, sem invariante em risco | feito |
| conferir | qa | sonnet · low | rodar o teste e o que ele não cobre | feito |

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 2 nó(s) de código em 2 comunidade(s).

Nada depende do que ela toca — folha do grafo.

**Outras US no mesmo código** — combine antes, não no merge:
- [US-14-codigo-em-ingles](../../../../Manutencao/codigo/ingles/US-14-codigo-em-ingles/Sobre.md) — 1 nó(s) em comum
- [US-17 — o `marvin` crava a versão com que montou a base](../../../../Manutencao/diagnostico/atualizacoes/US-17-carimbo-de-versao/Sobre.md) — 1 nó(s) em comum
- [US-30 — base mais nova não é rebaixada por um `marvin` mais velho](../../../../Manutencao/diagnostico/atualizacoes/US-30-base-a-frente-nao-rebaixa/Sobre.md) — 1 nó(s) em comum
- [US-35 — o alvo do Makefile casa errado (`tests:` vira `make test`)](../../../../Manutencao/diagnostico/comandos/US-35-makefile-regex/Sobre.md) — 1 nó(s) em comum
- [US-41 — o `--status` conta o custo dos subagentes, por papel](../../../../Manutencao/diagnostico/custo/US-41-custo-dos-subagentes/Sobre.md) — 1 nó(s) em comum
- [US-64 — desvio de papel no `--status`](../../../../Manutencao/diagnostico/custo/US-64-desvio-de-papel-no-status/Sobre.md) — 1 nó(s) em comum
- [US-65 — custo por US](../../../../Manutencao/diagnostico/custo/US-65-custo-por-us/Sobre.md) — 1 nó(s) em comum
- [US-04 — O passo 3 confunde backup com lixo de shell](../../../../Manutencao/diagnostico/passo-3/US-04-backup-nao-e-lixo/Sobre.md) — 1 nó(s) em comum
- [US-102 — número de US sem colisão](../../../../Manutencao/diagnostico/status/US-102-numero-de-us-sem-colisao/Sobre.md) — 1 nó(s) em comum
- [US-54 — ilha sem nome quando o arquivo começa com ponto](../../../../Manutencao/diagnostico/status/US-54-ilha-sem-nome/Sobre.md) — 1 nó(s) em comum
- [US-56 — o contexto fixo é vigiado na abertura de cada sessão](../../../../Manutencao/diagnostico/status/US-56-contexto-vigiado-na-abertura/Sobre.md) — 2 nó(s) em comum
- [US-74 — grafo velho e hook ausente viram alerta](../../../../Manutencao/diagnostico/status/US-74-grafo-velho-vira-alerta/Sobre.md) — 2 nó(s) em comum
- [US-78 — teto por documento e fragmento órfão](../../../../Manutencao/diagnostico/status/US-78-teto-por-documento/Sobre.md) — 2 nó(s) em comum
- [US-87 — o teto isenta US concluída e `Fontes/` vira raiz](../../../../Manutencao/diagnostico/status/US-87-teto-isenta-concluida-e-fontes-raiz/Sobre.md) — 2 nó(s) em comum
- [US-90 — o estado da US não envelhece](../../../../Manutencao/diagnostico/status/US-90-estado-que-nao-envelhece/Sobre.md) — 2 nó(s) em comum
- [US-99 — nota velha no `--status`](../../../../Manutencao/diagnostico/status/US-99-nota-velha-no-status/Sobre.md) — 2 nó(s) em comum
- [US-38 — graphify obrigatório nos projetos gerados](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-38-graphify-obrigatorio/Sobre.md) — 1 nó(s) em comum
- [US-40-linha-fora-da-tabela](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-40-linha-fora-da-tabela/Sobre.md) — 1 nó(s) em comum
- [US-55 — o ponytail instalado em outro projeto não conta como instalado aqui](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-55-ponytail-escopo/Sobre.md) — 1 nó(s) em comum
- [US-66 — o refresh do graphify não apaga nem duplica os nós da base](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-66-graphify-preserva-origem-doc/Sobre.md) — 2 nó(s) em comum
- [US-67 — ponytail desligado aparece como desligado](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-67-ponytail-enabledplugins/Sobre.md) — 1 nó(s) em comum
- [US-70 — o hook pós-commit refaz o lado dos docs do grafo](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-70-hook-refaz-docs-do-grafo/Sobre.md) — 1 nó(s) em comum
- [US-80 — o hook que atualiza o grafo vem ligado por padrão](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-80-hook-do-grafo-por-padrao/Sobre.md) — 1 nó(s) em comum
- [US-82 — o hook do grafo com `core.hooksPath` (husky) não mente](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-82-hook-do-grafo-com-hookspath/Sobre.md) — 2 nó(s) em comum
- [US-13 — Sessão numa git worktree escreve memória num diretório vazio, sem aviso](../../../../Manutencao/memoria/junction/US-13-worktree/Sobre.md) — 1 nó(s) em comum
- … e mais 59

## Rumo
- **14/12/2026** — anotada a pedido do dono, para a versão depois da 3.4.6.
- **21/12/2026** — refinada (crivo `tl`+`po`, aprovada pelo dono); absorve o aviso de texto por preencher da US-129.
- **21/12/2026** — entregue: quatro avisos no `--status` completo, sem mudar o código de saída. O `tl` aprovou (grafo fresco, consulta não feita); o `qa` conferiu os links apontados neste repo, todos quebrados de fato. Ficam sem cobrir: `](<a b.md>)`, link com título e estilo referência. Achado anterior à US: o `--release` manda escrever `_(sem evidência: <motivo>)_`, que `cleanEvidence` apaga.

## Evidência
21/12/2026: `node teste.mjs` 839 passaram, 0 falhas.
