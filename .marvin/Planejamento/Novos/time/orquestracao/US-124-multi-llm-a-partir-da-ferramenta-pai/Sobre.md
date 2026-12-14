---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-124 — o Marvin aciona outras LLMs a partir da ferramenta pai (multi-modelo, estilo orquestrador)

**Por quê:** o dono (11/12/2026) instala o Marvin num projeto e o usa por **uma** ferramenta pai (Claude, Codex, Cursor ou Gemini). Quer que, estando em uma delas, o Marvin consiga **acionar as outras LLMs e fazê-las trabalhar juntas**, como um orquestrador multi-modelo ("tipo um openbot"). Hoje: o Marvin gera a base para várias ferramentas, mas cada uma trabalha sozinha com a sua equipe; delegar a outra LLM é regra **só do dono** (`~/.claude/CLAUDE.md`: o Gemini pelo `agy`, `--sandbox`, no máximo 3 chamadas, contexto por `HANDOFF.md`), que nenhum projeto montado herda; e o [delegacao.md](../../../../../Contexto/Fluxos/delegacao.md) trata a equivalência entre fornecedores só como estudo ("Codex e outros fornecedores não recebem equivalências automáticas"). As US de gateway ([US-109](../../../ferramentas-opcionais/adaptadores/US-109-freellmapi-fallback-por-cota/Sobre.md), [US-110](../../../ferramentas-opcionais/adaptadores/US-110-freellmapi-mcp-par-medido/Sobre.md), [US-123](../../../ferramentas-opcionais/adaptadores/US-123-magnitude-inferencia-local/Sobre.md)) tratam de **trocar** de modelo (cota, custo), não de dois modelos cooperando.
**Pronto quando:** _(rascunho, o `/refinar` fecha)_
1. **Desenho escrito**, genérico (invariante 4), em um fluxo de `Contexto/Fluxos/`: quem coordena (a ferramenta pai), quem decide e quem executa, como o contexto passa de uma LLM para outra (arquivo de handoff, não prompt solto), quem lê o diff antes de aceitar, limite de chamadas e de custo, e o que nunca vai a terceiro (segredo, projeto de cliente sem pergunta).
2. **Inventário real do que cada ferramenta consegue acionar** hoje, conferido na fonte e datado: o que o Claude Code chama do Codex (o plugin `codex` já instalado na máquina do dono) e do Gemini (`agy`); o inverso, a partir do Codex, Cursor e Gemini. Cada fato com "conferido em <data>"; o que a fonte não diz fica "não conferido".
3. **Decisão sobre medir:** o ganho de trabalhar com duas LLMs (revisão cruzada, divisão de tarefa) só vale com um **par medido** contra a mesma LLM sozinha (aceite, retrabalho, tokens, minutos, n declarado), como em US-68, US-93 e [US-112](../../roteamento/US-112-par-medido-haiku-vs-sonnet/Sobre.md). Sem número, a regra fica como possibilidade, não como padrão.

**Não entra:** código no `marvin.mjs` ou texto no `AGENTS.md` gerado antes do desenho e do inventário; o Marvin instalar CLIs, plugins ou chaves de outra LLM, ou escrever na configuração da máquina do dono; mandar código de cliente a outra LLM sem a pergunta que o `~/.claude/CLAUDE.md` já exige; loop livre entre modelos (parada explícita); tornar obrigatório; reescrever as US-109, 110 e 123.

## Perguntas
- ❓ 1. Quais pares de ferramenta interessam primeiro: Claude como pai acionando Codex e Gemini (o que o dono já faz), ou também Codex ou Cursor como pai?
- ❓ 2. O ganho esperado é **custo** (modelo barato faz o braçal), **qualidade** (revisão cruzada) ou **cota** (quando uma acaba, outra segue)? Muda o par a medir e se isto se funde com as US-109 e 110.
**Pronto quando:** _(critério verificável)_

## Fluxos ligados
[delegacao](../../../../../Contexto/Fluxos/delegacao.md) e [controles](../../../../../Contexto/Fluxos/delegacao/controles.md). O desenho novo ganharia um nó próprio em `Contexto/Fluxos/`.

## Código tocado
_(a preencher no `/refinar`)_ Por ora só documentação em `.marvin/Contexto/Fluxos/`; código só depois do par.

## Time
_(a preencher no `/refinar`)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
Nenhuma por enquanto.

## Rumo
- **11/12/2026** — anotada a pedido do dono ("Sim, anotar"), logo depois da US-123. Origem: a conversa sobre usar o Marvin por Claude, Codex, Cursor ou Gemini e fazer outras LLMs trabalharem juntas a partir de uma delas. Sem fonte externa lida ainda. Falta para virar `refinada`: ❓ 1 e 2, *Código tocado*, *Time*; o `/refinar` decide se funde com as US-109 e 110.
- **14/12/2026** — o dono quer o **Claude como pai chamando o OpenCode** como primeiro executor ([relatório](../../../../../Contexto/Fontes/reels-2026-12-14.md)). Conferido só pela ajuda do comando: o OpenCode 1.17.11 está instalado na máquina e tem `opencode run "tarefa" -m provedor/modelo --format json`; **nenhuma chamada real feita**. Onde a chave fica e se o compartilhamento vem ligado: não conferido. O provedor escolhido recebe o código (ver os termos da NVIDIA na US-108). `t3code` fica como observação: comanda várias ferramentas, mas uma não delega à outra.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
