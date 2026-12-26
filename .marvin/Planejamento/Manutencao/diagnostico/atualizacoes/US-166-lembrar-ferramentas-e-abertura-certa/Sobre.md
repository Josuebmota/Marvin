---
tipo: us
estado: refinada
pai: ../Sobre.md
---
# US-166 — O Marvin lembra as ferramentas e a abertura chama o Marvin certo

**Por quê:** dois defeitos medidos em 26/12/2026. Quem instalou só para o Codex, ou para Cursor e Copilot, ganha um `CLAUDE.md` ao rodar `marvin` de novo, porque a escolha não é gravada. Quem montou por `npx` fica com o aviso de abertura preso à versão velha; com o cache limpo, ele dá "Cannot find module" a cada sessão e o `--check` sai 0.
**Pronto quando:**
1. Montar com `--tools=codex` ou `--tools=cursor,copilot` e rodar sem a opção não cria `CLAUDE.md`; a escolha está na linha `adaptadores:` do cabeçalho de `ferramentas.md`.
2. Base antiga sem a linha: deduz pelos arquivos que existem. Sem nenhum, grava `nenhum`, avisa uma vez e não cria nada.
3. `--tools` numa base com escolha soma e não apaga arquivo. Projeto novo sem a opção continua `claude`. O `--status` usa a escolha gravada.
4. Montado por `npx` na versão A e rodado por `npx` na B: a abertura seguinte roda a B, mesmo com o cache da A apagado.
5. Caminho que não existe: a abertura sai 0, usa o `marvin` global ou mostra uma linha com o comando que conserta.
6. No Windows sem Git Bash, a linha gravada funciona no PowerShell 5 (não usa `||`).
7. No `settings.json`, só muda o comando que o Marvin escreveu; o resto fica byte a byte. Comando alterado pelo dono não é tocado. Duas máquinas alternando não mudam o arquivo uma da outra.
8. `--check` acusa caminho morto sem reserva (sai diferente de 0); com reserva, avisa e sai 0. Não escreve nada.

**Não entra:** apagar o `CLAUDE.md` indevido que já nasceu (é do dono daquele projeto); tirar ferramenta da lista; rede na abertura; o `npx --no-install` dos hooks do git, que pela leitura do npm pode parar em silêncio (anotar se confirmar).

**Depende de:** US-159

## Fluxos ligados
- [Montagem](../../../../../Contexto/Fluxos/montagem.md)

## Código tocado
- `marvin.mjs` — `TOOLS` (145, resolver depois de `DOCS` e antes do `--status`), passo 0b (5229 a 5300), adaptadores (7380), `hookCommand` e `settings.json` (6918 a 6936), `--check` (819), `staleBase` (2623), `SELF_PATH` e `marvinCmd` (2023)
- `teste.mjs` — 2618 (caminho exato do hook) e casos novos
- `docs/instalacao.pt-BR.md` e `docs/installation.md`
- `docs/atualizar.pt-BR.md` e `docs/upgrading.md` — hoje descrevem os dois defeitos (o `CLAUDE.md` criado sem `--tools` e o aviso preso ao cache do npx)

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| implementar, com teste antes | dev-back | Sonnet · alto | escreve no `settings.json` e no registro dos outros | pendente |
| clone, global, npx, cache limpo, duas máquinas, PowerShell | qa | Sonnet · médio | partida | pendente |
| ler o diff | tl | Opus · médio | escreve no disco de alguém e mexe em `UPDATES` | pendente |

Grafo (25/12/2026, fresco): `staleBase` ← `startPanel`, → `pendingUpdates`, `cmpVer`, `stampOf`; `SELF_PATH` e `OPTIONAL_TOOLS` sem dependentes; `TOOLS` e `marvinCmd` sem nó único, achados por leitura.

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 3 nó(s) de código em 3 comunidade(s).

Nada depende do que ela toca — folha do grafo.

**Outras US no mesmo código** — combine antes, não no merge:
- [US-14-codigo-em-ingles](../../../codigo/ingles/US-14-codigo-em-ingles/Sobre.md) — 1 nó(s) em comum
- [US-162 — O `marvin` atualiza sozinho o que ninguém editou](../US-162-atualizar-facil/Sobre.md) — 1 nó(s) em comum
- [US-17 — o `marvin` crava a versão com que montou a base](../US-17-carimbo-de-versao/Sobre.md) — 1 nó(s) em comum
- [US-30 — base mais nova não é rebaixada por um `marvin` mais velho](../US-30-base-a-frente-nao-rebaixa/Sobre.md) — 1 nó(s) em comum
- [US-35 — o alvo do Makefile casa errado (`tests:` vira `make test`)](../../comandos/US-35-makefile-regex/Sobre.md) — 1 nó(s) em comum
- [US-41 — o `--status` conta o custo dos subagentes, por papel](../../custo/US-41-custo-dos-subagentes/Sobre.md) — 1 nó(s) em comum
- [US-64 — desvio de papel no `--status`](../../custo/US-64-desvio-de-papel-no-status/Sobre.md) — 1 nó(s) em comum
- [US-65 — custo por US](../../custo/US-65-custo-por-us/Sobre.md) — 1 nó(s) em comum
- [US-04 — O passo 3 confunde backup com lixo de shell](../../passo-3/US-04-backup-nao-e-lixo/Sobre.md) — 1 nó(s) em comum
- [US-102 — número de US sem colisão](../../status/US-102-numero-de-us-sem-colisao/Sobre.md) — 1 nó(s) em comum
- [US-54 — ilha sem nome quando o arquivo começa com ponto](../../status/US-54-ilha-sem-nome/Sobre.md) — 1 nó(s) em comum
- [US-56 — o contexto fixo é vigiado na abertura de cada sessão](../../status/US-56-contexto-vigiado-na-abertura/Sobre.md) — 1 nó(s) em comum
- [US-74 — grafo velho e hook ausente viram alerta](../../status/US-74-grafo-velho-vira-alerta/Sobre.md) — 1 nó(s) em comum
- [US-78 — teto por documento e fragmento órfão](../../status/US-78-teto-por-documento/Sobre.md) — 1 nó(s) em comum
- [US-87 — o teto isenta US concluída e `Fontes/` vira raiz](../../status/US-87-teto-isenta-concluida-e-fontes-raiz/Sobre.md) — 1 nó(s) em comum
- [US-90 — o estado da US não envelhece](../../status/US-90-estado-que-nao-envelhece/Sobre.md) — 1 nó(s) em comum
- [US-99 — nota velha no `--status`](../../status/US-99-nota-velha-no-status/Sobre.md) — 1 nó(s) em comum
- [US-38 — graphify obrigatório nos projetos gerados](../../../ferramentas-opcionais/adaptadores/US-38-graphify-obrigatorio/Sobre.md) — 1 nó(s) em comum
- [US-40-linha-fora-da-tabela](../../../ferramentas-opcionais/adaptadores/US-40-linha-fora-da-tabela/Sobre.md) — 1 nó(s) em comum
- [US-55 — o ponytail instalado em outro projeto não conta como instalado aqui](../../../ferramentas-opcionais/adaptadores/US-55-ponytail-escopo/Sobre.md) — 1 nó(s) em comum
- [US-66 — o refresh do graphify não apaga nem duplica os nós da base](../../../ferramentas-opcionais/adaptadores/US-66-graphify-preserva-origem-doc/Sobre.md) — 1 nó(s) em comum
- [US-67 — ponytail desligado aparece como desligado](../../../ferramentas-opcionais/adaptadores/US-67-ponytail-enabledplugins/Sobre.md) — 1 nó(s) em comum
- [US-70 — o hook pós-commit refaz o lado dos docs do grafo](../../../ferramentas-opcionais/adaptadores/US-70-hook-refaz-docs-do-grafo/Sobre.md) — 1 nó(s) em comum
- [US-80 — o hook que atualiza o grafo vem ligado por padrão](../../../ferramentas-opcionais/adaptadores/US-80-hook-do-grafo-por-padrao/Sobre.md) — 1 nó(s) em comum
- [US-82 — o hook do grafo com `core.hooksPath` (husky) não mente](../../../ferramentas-opcionais/adaptadores/US-82-hook-do-grafo-com-hookspath/Sobre.md) — 1 nó(s) em comum
- … e mais 70

## Rumo
- **26/12/2026** — aberta no refino da [US-162](../US-162-atualizar-facil/Sobre.md). Sai primeiro: sem ela, a atualização automática criaria `CLAUDE.md` indevido e a abertura seguiria na versão velha.
- **Desenho:** global chama `marvin` sem caminho; clone e npx chamam o caminho, com `|| marvin …` e uma frase de reserva. Caminho morto dentro do cache do npx desta máquina é trocado; em outra pasta, não, para duas máquinas não se desfazerem no git.
- A documentação do Claude Code diz que o hook roda no Git Bash no Windows e cai no PowerShell sem ele; provado que o PowerShell 5 recusa `||`.
- **Para repetir a medição** (pasta `Marvin-us162-trabalho`, ao lado do repositório; perfil falso): `node lab.mjs B1` mostra o `CLAUDE.md` indevido e `node lab.mjs C1` o aviso preso ao npx. Antes, copiar o `marvin.mjs` atual para `versoes/novo/` e trocar o nome da rodada (`B2`, `C2`), para nascer projeto limpo.
- **Lido no npm 11, sem teste:** `npx marvin-kb` prefere a instalação global, mesmo velha; e `npx --no-install`, usado nos hooks do git, para quando sai versão nova. O segundo fica fora desta US.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
