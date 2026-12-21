---
tipo: us
estado: concluida
pai: ../Sobre.md
---
# US-113 — o `watch` (analisar vídeo) como ferramenta opcional do Marvin

**Por quê:** o dono (09/11/2026) usa o plugin `watch` (claude-video 0.3.2) para analisar vídeos e reels, e quer a cadeia de motores escrita onde qualquer projeto montado pelo Marvin a herde, em vez de só no `~/.claude/CLAUDE.md` dele. Hoje nada disso existe no Marvin. Capacidade, não ferramenta de custo: não pede par medido, só detecção e oferta, no molde do Impeccable ([US-106](../US-106-impeccable-oferta-no-optional-tools/Sobre.md)).
**Pronto quando:**
1. Linha `watch` no `.marvin/ferramentas.md`: `usa`, alcance (o que o motor local e o Gemini conseguem ver), e a **ordem dos motores como linha editável por projeto**, condicional ("local; se falhar, Google; se falhar, vidIQ, **quando existirem**"; o vidIQ e a chave do Gemini não podem ser presumidos em quem instalar o Marvin).
2. Detecção no `OPTIONAL_TOOLS` do `marvin.mjs` (plugin presente ou não) e um parágrafo curto no `AGENTS.md` gerado: "para analisar vídeo use o `watch`; a ordem está no `ferramentas.md`". Entrada em `UPDATES` (desde a versão que sair).
3. `node teste.mjs` cobre a detecção (`installed_plugins.json` plantado no HOME redirecionado), a idempotência e **plugin ausente = nada no `AGENTS.md`**; contagem de verificações nos 2 READMEs; `tl` lê o diff.
4. A entrada só é oferecida onde o plugin existe (`aplica` com `detectWatch`), o `alcance` diz "só Claude Code" e a ordem de motores é genérica, sem vidIQ, com vídeo privado só no motor local.

**Não entra:** o Marvin escrever em `~/.config/watch/.env`, chave de API ou configuração da máquina do usuário (é escrever no disco de alguém, e a ordem pessoal do dono fica no `~/.claude/CLAUDE.md` dele); tornar obrigatório; instalar o plugin ou o WhisperX (download de 1,5 GB, é decisão do usuário); o vidIQ como dependência; avaliar o projeto "Colibri" do reel (descartado pelo dono, 09/11/2026: o modelo ocupa 370 GB de disco).

## Perguntas
- ❓ 1. O vidIQ entra no registro genérico ou fica só na sua preferência pessoal? Proposta (`po` e `tl`): só pessoal, porque depende da conta de cada um. Segue como padrão até o dono dizer o contrário.

## Fluxos ligados
_(a preencher no `/refinar`)_ Hoje: [delegacao](../../../../../Contexto/Fluxos/delegacao.md).

## Código tocado
- `marvin.mjs` — `OPTIONAL_TOOLS` (L2836; entrada `watch` depois da `impeccable`, L2859, com `semInstalador: true`), `detectWatch` novo no molde de `detectImpeccable` (L2826) chamando `pluginScope(/^watch@/i)` (L2774; a chave real na máquina do dono é `watch@claude-video`, escopo user), flag `WATCH` (perto de L94) e `--use=watch` (L2931), condição da seção no `AGENTS.md` gerado (L4760), `pendingUpdates` (L2105, L5382, L5646), texto do `--no-questions` (L203) e uma marca em `UPDATES` (`desde`, regex com `s+`)
- `.marvin/ferramentas.md` — linha nova
- `teste.mjs` — detecção com `installed_plugins.json` plantado no HOME que o teste já redireciona, plugin ausente = nada no `AGENTS.md`, idempotência; contagem de verificações nos 2 READMEs

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 implementar detecção, entrada, seção do AGENTS e marca em UPDATES | dev-back | Sonnet · médio | molde pronto (impeccable); ~6 pontos no marvin.mjs | feita (830/0) |
| 2 rodar teste.mjs e conferir em arena temporária | qa | Sonnet · baixo | verificação | feita (830/0; arenas com HOME falso) |
| 3 ler o diff | tl | Opus · médio | toca UPDATES e o template gerado | feita (aprova) |

## Skills
Nenhuma por enquanto.

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 3 nó(s) de código em 2 comunidade(s).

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
- [US-56 — o contexto fixo é vigiado na abertura de cada sessão](../../../../Manutencao/diagnostico/status/US-56-contexto-vigiado-na-abertura/Sobre.md) — 1 nó(s) em comum
- [US-74 — grafo velho e hook ausente viram alerta](../../../../Manutencao/diagnostico/status/US-74-grafo-velho-vira-alerta/Sobre.md) — 1 nó(s) em comum
- [US-78 — teto por documento e fragmento órfão](../../../../Manutencao/diagnostico/status/US-78-teto-por-documento/Sobre.md) — 1 nó(s) em comum
- [US-87 — o teto isenta US concluída e `Fontes/` vira raiz](../../../../Manutencao/diagnostico/status/US-87-teto-isenta-concluida-e-fontes-raiz/Sobre.md) — 1 nó(s) em comum
- [US-90 — o estado da US não envelhece](../../../../Manutencao/diagnostico/status/US-90-estado-que-nao-envelhece/Sobre.md) — 1 nó(s) em comum
- [US-99 — nota velha no `--status`](../../../../Manutencao/diagnostico/status/US-99-nota-velha-no-status/Sobre.md) — 1 nó(s) em comum
- [US-38 — graphify obrigatório nos projetos gerados](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-38-graphify-obrigatorio/Sobre.md) — 1 nó(s) em comum
- [US-40-linha-fora-da-tabela](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-40-linha-fora-da-tabela/Sobre.md) — 1 nó(s) em comum
- [US-55 — o ponytail instalado em outro projeto não conta como instalado aqui](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-55-ponytail-escopo/Sobre.md) — 1 nó(s) em comum
- [US-66 — o refresh do graphify não apaga nem duplica os nós da base](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-66-graphify-preserva-origem-doc/Sobre.md) — 1 nó(s) em comum
- [US-67 — ponytail desligado aparece como desligado](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-67-ponytail-enabledplugins/Sobre.md) — 1 nó(s) em comum
- [US-70 — o hook pós-commit refaz o lado dos docs do grafo](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-70-hook-refaz-docs-do-grafo/Sobre.md) — 1 nó(s) em comum
- [US-80 — o hook que atualiza o grafo vem ligado por padrão](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-80-hook-do-grafo-por-padrao/Sobre.md) — 1 nó(s) em comum
- [US-82 — o hook do grafo com `core.hooksPath` (husky) não mente](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-82-hook-do-grafo-com-hookspath/Sobre.md) — 1 nó(s) em comum
- [US-13 — Sessão numa git worktree escreve memória num diretório vazio, sem aviso](../../../../Manutencao/memoria/junction/US-13-worktree/Sobre.md) — 1 nó(s) em comum
- … e mais 73

## Rumo
- **09/11/2026** — anotada a pedido do dono ("ss", depois de eu propor a divisão: o registro genérico no Marvin, a ordem pessoal no CLAUDE.md global). Origem: conversa sobre o reel analisado com o motor local depois de três 503 do Gemini; o dono definiu a ordem local → Google → vidIQ e `WATCH_ENGINE="local"` já foi ligado no `.env` dele. Falta para virar `refinada`: *Código tocado* (símbolos do `OPTIONAL_TOOLS` pelo grafo), *Time*, ❓ 1.

## Parecer do refino (10/12/2026)
- **`tl`: tecnicamente pronta**, cabe em 1 chat. Pontos a respeitar: `aplica: () => TOOLS.includes('claude') && !!detectWatch()` (oferece só onde o plugin existe; sem isso todo projeto ganharia a linha `watch | não`); o `alcance` diz "só Claude Code" (invariante 3); ordem de motores genérica, sem vidIQ, e vídeo privado só no motor local (invariante 4); o script nunca escreve em `~/.config/watch`. A pergunta aparece em todo projeto da máquina (escopo user): esperado.
- **`po`: fica `anotada`.** Não há problema medido: o `CLAUDE.md` global do dono já cobre os projetos dele e a US não reduz custo. Ordem proposta, se refinar: penúltima, depois de US-114 e US-117 (mesmo laço `OPTIONAL_TOOLS`, mesma marca `UPDATES`).
- **10/12/2026** — refinada por decisão do dono ("Refinar a US-113"), depois da divergência `tl` (pronta) × `po` (anotada, sem problema medido). Vale o `tl`; o `po` fica registrado: o ganho é o de quem montar o Marvin herdar a regra, não custo. Fila: depois da US-114 e da US-117 (mesmo laço `OPTIONAL_TOOLS`, mesma marca `UPDATES`). Grafo fresco; `OPTIONAL_TOOLS` L2836.

- **21/12/2026** — implementada. `--use=watch` sem o plugin grava `sim` e gera a seção, como na impeccable: "plugin ausente = nada" vale sem escolha explícita (o `tl` concorda). ❓1 ficou com a proposta: vidIQ fora do registro genérico. A marca em `UPDATES` é `desde: '3.6.0'`, supondo que a próxima release seja essa.

## Evidência
21/12/2026: `node teste.mjs` 830 passaram (822 + 8), READMEs em 830. `qa` em arenas com HOME falso: plugin ausente não gera nada; `--use=watch` grava a linha e a seção; segunda rodada igual byte a byte; `--dry-run` não escreve. `tl`: aprova. Não provado: resposta `y` no prompt interativo, plugin desligado em `enabledPlugins` (ainda conta como instalado), `installed_plugins.json` malformado, e que o plugin `watch` real siga a ordem escrita numa sessão.
