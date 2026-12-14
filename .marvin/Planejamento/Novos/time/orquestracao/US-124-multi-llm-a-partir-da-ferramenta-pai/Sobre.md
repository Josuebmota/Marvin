---
tipo: us
estado: concluida
pai: ../Sobre.md
---
# US-124 — o Marvin aciona outras LLMs a partir da ferramenta pai (multi-modelo, estilo orquestrador)

**Por quê:** o dono (11/12/2026) instala o Marvin num projeto e o usa por **uma** ferramenta pai (Claude, Codex, Cursor ou Gemini). Quer que, estando em uma delas, o Marvin consiga **acionar as outras LLMs e fazê-las trabalhar juntas**, como um orquestrador multi-modelo ("tipo um openbot"). Hoje: o Marvin gera a base para várias ferramentas, mas cada uma trabalha sozinha com a sua equipe; delegar a outra LLM é regra **só do dono** (`~/.claude/CLAUDE.md`: o Gemini pelo `agy`, `--sandbox`, no máximo 3 chamadas, contexto por `HANDOFF.md`), que nenhum projeto montado herda; e o [delegacao.md](../../../../../Contexto/Fluxos/delegacao.md) trata a equivalência entre fornecedores só como estudo ("Codex e outros fornecedores não recebem equivalências automáticas"). As US de gateway ([US-109](../../../ferramentas-opcionais/adaptadores/US-109-freellmapi-fallback-por-cota/Sobre.md), [US-110](../../../ferramentas-opcionais/adaptadores/US-110-freellmapi-mcp-par-medido/Sobre.md), [US-123](../../../ferramentas-opcionais/adaptadores/US-123-magnitude-inferencia-local/Sobre.md)) tratam de **trocar** de modelo (cota, custo), não de dois modelos cooperando.
**Pronto quando:**
1. A tarefa e de 5 a 7 critérios de aceite ficam escritos no *Rumo* **antes** do par. Sem código de cliente e sem segredo; não é a US-114 (reservada para a US-112).
2. **Par**, cada braço num `git worktree` descartável do mesmo commit: braço A, Sonnet · médio sozinho; braço B, Sonnet · médio delegando a parte braçal ao OpenCode por `HANDOFF.md`, com o Claude lendo o `git diff` antes de aceitar.
3. **Chamada:** `opencode run --dir <worktree> --pure -m <provedor/modelo> --format json -f HANDOFF.md`, com um `opencode.json` no worktree que restringe o bash e nega acesso fora do diretório; sem `--dangerously-skip-permissions`, `--share` ou `--continue`; o `run` não tem timeout, então o Claude encerra o processo pelo PID; no máximo 3 chamadas. Nunca saem `.env*`, `.marvin/Memoria`, caminho pessoal nem código de cliente; chave só do ambiente, nunca impressa nem no handoff.
4. **Medida por braço:** tokens do Claude, custo do provedor em US$ (ou "grátis", conferido), aceite critério a critério, retrabalho, minutos e o modelo que de fato serviu; n = 1 declarado. Teto de 250k tokens.
5. **Critério:** custo total ao menos 20% menor com aceite igual; dentro de ±10% é empate; aceite pior em qualquer critério = `usa: não`.
6. **Só com `sim`:** escrever o fluxo genérico (invariante 4) em `.marvin/Contexto/Fluxos/delegacao/multi-llm.md`, ligado em `delegacao.md`.

**Não entra:** código no `marvin.mjs` ou texto no `AGENTS.md` gerado; inventário de Codex, Cursor ou Gemini como pai; o Marvin instalar CLIs, plugins ou chaves, ou escrever na configuração da máquina; modelos `opencode/*-free` enquanto os termos não forem lidos; loop livre entre modelos; reescrever as US-109, 110 e 123.

## Perguntas
- ❓ 1. Qual modelo no braço B? Via Google (`GEMINI_API_KEY`) ou Abacus (`ABACUS_API_KEY`), custo ainda não conferido. Vale a regra da US-108: código privado não vai a quem não teve os termos lidos.
- ❓ 2. Qual tarefa? **Divergência:** o `po` quer uma tarefa de um projeto do OvenorGroup; o `tl` quer uma US de implementação da fila do Marvin (repo público, nada privado sai), sem tocar `UPDATES` nem `--release`. Recomendo a do `tl`.

_(Resolvidas pelo dono em 14/12: pai = Claude chamando o OpenCode; ganho = baixar custo.)_

## Fluxos ligados
[delegacao](../../../../../Contexto/Fluxos/delegacao.md) · [controles](../../../../../Contexto/Fluxos/delegacao/controles.md) · relacionadas: [US-110](../../../ferramentas-opcionais/adaptadores/US-110-freellmapi-mcp-par-medido/Sobre.md) (mesma pergunta por outro canal: usar os mesmos critérios e o mesmo braço A).

## Código tocado
- `marvin.mjs` e `teste.mjs` — `marvin --worktrees`, a tarefa do par (commit `6c6f87d`; anotado no fechamento de 14/12/2026)
- `.marvin/Contexto/Fluxos/delegacao/multi-llm.md` — arquivo novo, só depois do `sim`; `marvin.mjs` sem mudança

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 critérios, HANDOFF e worktrees | tl | Sonnet · médio | define o aceite antes do par | feito |
| 2 braço A: Sonnet sozinho | dev-back | Sonnet · médio | referência de custo | feito (entregou) |
| 3 braço B: Sonnet delegando ao OpenCode | dev-back | Sonnet · médio | o braço medido; o custo do provedor entra na conta | feito (não entregou) |
| 4 rodar os testes, cego ao braço | qa | Sonnet · médio | verificação não desce | feito só no A: 7 critérios passam |
| 5 ler os diffs e decidir o aceite, cego | tl | Opus · médio | outra LLM escreve em disco; só o braço aceito é mesclado | feito só no A: não aceito |

## Skills
Nenhuma por enquanto.

## Rumo
- **11/12/2026** — anotada a pedido do dono ("Sim, anotar"), logo depois da US-123. Origem: a conversa sobre usar o Marvin por Claude, Codex, Cursor ou Gemini e fazer outras LLMs trabalharem juntas a partir de uma delas. Sem fonte externa lida ainda. Falta para virar `refinada`: ❓ 1 e 2, *Código tocado*, *Time*; o `/refinar` decide se funde com as US-109 e 110.
- **14/12/2026** — o dono quer o **Claude como pai chamando o OpenCode** como primeiro executor ([relatório](../../../../../Contexto/Fontes/reels-2026-12-14.md)). Conferido só pela ajuda do comando: o OpenCode 1.17.11 está instalado na máquina e tem `opencode run "tarefa" -m provedor/modelo --format json`; **nenhuma chamada real feita**. Onde a chave fica e se o compartilhamento vem ligado: não conferido. O provedor escolhido recebe o código (ver os termos da NVIDIA na US-108). `t3code` fica como observação: comanda várias ferramentas, mas uma não delega à outra.
- **14/12/2026** — refinada (`/refinar`, crivo `tl` + `po`), com o ganho "baixar custo" definido pelo dono. Conferido sem chamar modelo: `opencode auth list` sem credencial própria, lê `GEMINI_API_KEY` e `ABACUS_API_KEY` do ambiente; `opencode models` lista 86, inclusive `opencode/*-free`. Não conferido: campos de custo do `--format json` (há `opencode stats` e `opencode export`), permissões padrão e se a sessão é compartilhada. Grafo fresco, sem ligação com o `marvin.mjs`. Ordem: depois das US-112 e 114, antes da US-110.
- **14/12/2026** — tarefa e critérios do par, escritos **antes** de rodar (os dois braços recebem o mesmo texto). Tarefa: item 7 da issue #14, `marvin --worktrees`, só leitura (o item 6 era pequeno demais: coordenar engoliria a diferença de custo). Lista as worktrees menos a principal em três grupos: seguras para remover (commit já no `HEAD` principal e `git status --porcelain` vazio), com alterações não commitadas, e limpas com commits fora do `HEAD`; `locked` e `prunable` à parte. **Aceite:** (1) os três grupos saem certos num repositório montado pelo `teste.mjs`; (2) só o primeiro grupo recebe o comando `git worktree remove "<caminho>"`, com aspas; (3) nada é escrito ou removido e sai 0; (4) fora de git, ou sem worktree extra, uma linha e sem erro; (5) `--help` e os 2 READMEs descrevem a opção e a contagem de verificações bate; (6) zero dependência, inglês no código, saída em português; (7) `node teste.mjs` verde com casos novos para 1 a 4. **Fora:** remover worktree, mexer no `/fechar`, `UPDATES`, `--release`, adivinhar arquivo "gerado". Cada braço edita só `marvin.mjs`, `teste.mjs` e os READMEs, sem commit. Modelo proposto para o braço B: `google/gemini-3.8-flash`, US$ 0,75 entrada e 3,75 saída por milhão **no catálogo do OpenCode** (não conferido na página do Google; no nível gratuito da chave o conteúdo pode ser usado pelo Google, aceitável aqui porque o repo é público). Permissões em [teste/opencode.json](teste/opencode.json) (o dono autorizou em 14/12, depois de o classificador da sessão negar a primeira tentativa): `opencode debug config`, numa pasta temporária, carrega o arquivo como escrito; **se as regras são de fato aplicadas, não foi testado**. O arquivo vai para a raiz do worktree do braço B e não entra no diff. **Falta:** rodar os dois braços.
- **14/12/2026** — **par rodado: `usa: não` nesta montagem** (n = 1, uma tarefa, um modelo). O braço B não entregou arquivo nenhum, então falha em todos os critérios. A: Sonnet sozinho, cerca de 75 mil tokens do Claude. B: `google/gemini-3.8-flash` pelo OpenCode, 2 chamadas cortadas no limite de 590 s, cerca de 386 mil tokens (teto de 250 mil estourado) e US$ 0,16 pelos eventos; mais cerca de 36 mil tokens do Claude coordenando, fora 39 mil de uma primeira rodada que não chegou ao modelo (banco local do OpenCode com erro e chave no nome errado; o OpenCode quer `GOOGLE_GENERATIVE_AI_API_KEY`). Só usou `read`, `grep` e `todowrite`, então **a negação das permissões não foi exercitada**. Causa da lentidão não investigada. Sem diff de B, a revisão cega não se aplicou. **Código do A:** `qa` aprova os 7 critérios (750 verificações); `tl` **não aceita**, com 2 bloqueios: (1) worktree só com arquivo ignorado (ex.: `.env`, `.marvin/Memoria`) sai como segura e o `remove` o apagaria; (2) caminho com `---
tipo: us
estado: concluida
pai: ../Sobre.md
---
# US-124 — o Marvin aciona outras LLMs a partir da ferramenta pai (multi-modelo, estilo orquestrador)

**Por quê:** o dono (11/12/2026) instala o Marvin num projeto e o usa por **uma** ferramenta pai (Claude, Codex, Cursor ou Gemini). Quer que, estando em uma delas, o Marvin consiga **acionar as outras LLMs e fazê-las trabalhar juntas**, como um orquestrador multi-modelo ("tipo um openbot"). Hoje: o Marvin gera a base para várias ferramentas, mas cada uma trabalha sozinha com a sua equipe; delegar a outra LLM é regra **só do dono** (`~/.claude/CLAUDE.md`: o Gemini pelo `agy`, `--sandbox`, no máximo 3 chamadas, contexto por `HANDOFF.md`), que nenhum projeto montado herda; e o [delegacao.md](../../../../../Contexto/Fluxos/delegacao.md) trata a equivalência entre fornecedores só como estudo ("Codex e outros fornecedores não recebem equivalências automáticas"). As US de gateway ([US-109](../../../ferramentas-opcionais/adaptadores/US-109-freellmapi-fallback-por-cota/Sobre.md), [US-110](../../../ferramentas-opcionais/adaptadores/US-110-freellmapi-mcp-par-medido/Sobre.md), [US-123](../../../ferramentas-opcionais/adaptadores/US-123-magnitude-inferencia-local/Sobre.md)) tratam de **trocar** de modelo (cota, custo), não de dois modelos cooperando.
**Pronto quando:**
1. A tarefa e de 5 a 7 critérios de aceite ficam escritos no *Rumo* **antes** do par. Sem código de cliente e sem segredo; não é a US-114 (reservada para a US-112).
2. **Par**, cada braço num `git worktree` descartável do mesmo commit: braço A, Sonnet · médio sozinho; braço B, Sonnet · médio delegando a parte braçal ao OpenCode por `HANDOFF.md`, com o Claude lendo o `git diff` antes de aceitar.
3. **Chamada:** `opencode run --dir <worktree> --pure -m <provedor/modelo> --format json -f HANDOFF.md`, com um `opencode.json` no worktree que restringe o bash e nega acesso fora do diretório; sem `--dangerously-skip-permissions`, `--share` ou `--continue`; o `run` não tem timeout, então o Claude encerra o processo pelo PID; no máximo 3 chamadas. Nunca saem `.env*`, `.marvin/Memoria`, caminho pessoal nem código de cliente; chave só do ambiente, nunca impressa nem no handoff.
4. **Medida por braço:** tokens do Claude, custo do provedor em US$ (ou "grátis", conferido), aceite critério a critério, retrabalho, minutos e o modelo que de fato serviu; n = 1 declarado. Teto de 250k tokens.
5. **Critério:** custo total ao menos 20% menor com aceite igual; dentro de ±10% é empate; aceite pior em qualquer critério = `usa: não`.
6. **Só com `sim`:** escrever o fluxo genérico (invariante 4) em `.marvin/Contexto/Fluxos/delegacao/multi-llm.md`, ligado em `delegacao.md`.

**Não entra:** código no `marvin.mjs` ou texto no `AGENTS.md` gerado; inventário de Codex, Cursor ou Gemini como pai; o Marvin instalar CLIs, plugins ou chaves, ou escrever na configuração da máquina; modelos `opencode/*-free` enquanto os termos não forem lidos; loop livre entre modelos; reescrever as US-109, 110 e 123.

## Perguntas
- ❓ 1. Qual modelo no braço B? Via Google (`GEMINI_API_KEY`) ou Abacus (`ABACUS_API_KEY`), custo ainda não conferido. Vale a regra da US-108: código privado não vai a quem não teve os termos lidos.
- ❓ 2. Qual tarefa? **Divergência:** o `po` quer uma tarefa de um projeto do OvenorGroup; o `tl` quer uma US de implementação da fila do Marvin (repo público, nada privado sai), sem tocar `UPDATES` nem `--release`. Recomendo a do `tl`.

_(Resolvidas pelo dono em 14/12: pai = Claude chamando o OpenCode; ganho = baixar custo.)_

## Fluxos ligados
[delegacao](../../../../../Contexto/Fluxos/delegacao.md) · [controles](../../../../../Contexto/Fluxos/delegacao/controles.md) · relacionadas: [US-110](../../../ferramentas-opcionais/adaptadores/US-110-freellmapi-mcp-par-medido/Sobre.md) (mesma pergunta por outro canal: usar os mesmos critérios e o mesmo braço A).

## Código tocado
- `.marvin/Contexto/Fluxos/delegacao/multi-llm.md` — arquivo novo, só depois do `sim`; `marvin.mjs` sem mudança

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 critérios, HANDOFF e worktrees | tl | Sonnet · médio | define o aceite antes do par | feito |
| 2 braço A: Sonnet sozinho | dev-back | Sonnet · médio | referência de custo | feito (entregou) |
| 3 braço B: Sonnet delegando ao OpenCode | dev-back | Sonnet · médio | o braço medido; o custo do provedor entra na conta | feito (não entregou) |
| 4 rodar os testes, cego ao braço | qa | Sonnet · médio | verificação não desce | feito só no A: 7 critérios passam |
| 5 ler os diffs e decidir o aceite, cego | tl | Opus · médio | outra LLM escreve em disco; só o braço aceito é mesclado | feito só no A: não aceito |

## Skills
Nenhuma por enquanto.

## Rumo
- **11/12/2026** — anotada a pedido do dono ("Sim, anotar"), logo depois da US-123. Origem: a conversa sobre usar o Marvin por Claude, Codex, Cursor ou Gemini e fazer outras LLMs trabalharem juntas a partir de uma delas. Sem fonte externa lida ainda. Falta para virar `refinada`: ❓ 1 e 2, *Código tocado*, *Time*; o `/refinar` decide se funde com as US-109 e 110.
- **14/12/2026** — o dono quer o **Claude como pai chamando o OpenCode** como primeiro executor ([relatório](../../../../../Contexto/Fontes/reels-2026-12-14.md)). Conferido só pela ajuda do comando: o OpenCode 1.17.11 está instalado na máquina e tem `opencode run "tarefa" -m provedor/modelo --format json`; **nenhuma chamada real feita**. Onde a chave fica e se o compartilhamento vem ligado: não conferido. O provedor escolhido recebe o código (ver os termos da NVIDIA na US-108). `t3code` fica como observação: comanda várias ferramentas, mas uma não delega à outra.
- **14/12/2026** — refinada (`/refinar`, crivo `tl` + `po`), com o ganho "baixar custo" definido pelo dono. Conferido sem chamar modelo: `opencode auth list` sem credencial própria, lê `GEMINI_API_KEY` e `ABACUS_API_KEY` do ambiente; `opencode models` lista 86, inclusive `opencode/*-free`. Não conferido: campos de custo do `--format json` (há `opencode stats` e `opencode export`), permissões padrão e se a sessão é compartilhada. Grafo fresco, sem ligação com o `marvin.mjs`. Ordem: depois das US-112 e 114, antes da US-110.
- **14/12/2026** — tarefa e critérios do par, escritos **antes** de rodar (os dois braços recebem o mesmo texto). Tarefa: item 7 da issue #14, `marvin --worktrees`, só leitura (o item 6 era pequeno demais: coordenar engoliria a diferença de custo). Lista as worktrees menos a principal em três grupos: seguras para remover (commit já no `HEAD` principal e `git status --porcelain` vazio), com alterações não commitadas, e limpas com commits fora do `HEAD`; `locked` e `prunable` à parte. **Aceite:** (1) os três grupos saem certos num repositório montado pelo `teste.mjs`; (2) só o primeiro grupo recebe o comando `git worktree remove "<caminho>"`, com aspas; (3) nada é escrito ou removido e sai 0; (4) fora de git, ou sem worktree extra, uma linha e sem erro; (5) `--help` e os 2 READMEs descrevem a opção e a contagem de verificações bate; (6) zero dependência, inglês no código, saída em português; (7) `node teste.mjs` verde com casos novos para 1 a 4. **Fora:** remover worktree, mexer no `/fechar`, `UPDATES`, `--release`, adivinhar arquivo "gerado". Cada braço edita só `marvin.mjs`, `teste.mjs` e os READMEs, sem commit. Modelo proposto para o braço B: `google/gemini-3.8-flash`, US$ 0,75 entrada e 3,75 saída por milhão **no catálogo do OpenCode** (não conferido na página do Google; no nível gratuito da chave o conteúdo pode ser usado pelo Google, aceitável aqui porque o repo é público). Permissões em [teste/opencode.json](teste/opencode.json) (o dono autorizou em 14/12, depois de o classificador da sessão negar a primeira tentativa): `opencode debug config`, numa pasta temporária, carrega o arquivo como escrito; **se as regras são de fato aplicadas, não foi testado**. O arquivo vai para a raiz do worktree do braço B e não entra no diff. **Falta:** rodar os dois braços.
 ou crase no comando impresso aponta para outro lugar no shell. Menores: a worktree atual aparece como removível; principal bare cai no grupo errado. O fluxo `multi-llm.md` **não** será escrito (só com `sim`).
- **14/12/2026** — o dono mandou corrigir o `--worktrees` do braço A e ele foi aplicado no `main`: arquivo ignorado e a worktree atual não recebem comando, e o caminho passa por lista de caracteres permitidos (o `tl` recusou a lista de proibidos, que deixava aspas tipográficas e `%`). Teste 753. A última troca (a lista de permitidos, com `()`, apóstrofo e `&` a mais que o sugerido) **não foi relida pelo `tl`**. Essa correção é fora do par e não muda o `usa: não`. Não testados: git anterior a 2.36, quebra de linha no caminho, Linux e macOS.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
Par de 14/12 (ver *Rumo*): `usa: não` para delegar ao OpenCode nesta montagem. Entregue fora do par: `marvin --worktrees`, commit 6c6f87d, teste 753. O fluxo `multi-llm.md` não foi escrito (só com `sim`).
