---
tipo: us
estado: concluida
pai: ../Sobre.md
name: US-116a-registro-e-leitura-rtk-context-mode-headroom
description: "Refinada: registrar RTK, Context Mode e Headroom (reduzem o que entra no contexto) no ferramentas.md como `usa: não`, ler a fonte de cada um e medir o teto do ganho em sessões reais, sem instalar nada; o par medido do RTK é a US-116b."
---
# US-116a — RTK, Context Mode e Headroom: registro, leitura e teto do ganho

**Por quê:** o dono (12/11/2026) mandou um reel (do @felipezdog.dsgn, visto com o motor local do `watch`) com três plugins de código aberto que cortam o que entra no contexto do Claude Code, e pediu para avaliar se ajudam o Marvin. O Marvin já ataca o custo pelo **modelo** (quem decide não é quem executa); estas atacam o **volume**, ângulo que o registro ainda não tem. **Hoje só há relato de fornecedor**, nenhuma medição. O molde é o das linhas `graft`, `serena` e `impeccable` do [ferramentas.md](../../../../../ferramentas.md): entra como `usa: não` e só sobe com par medido. Esta US **não instala nada e não escreve código**; o par do RTK é a [US-116b](../US-116b-par-do-rtk/Sobre.md), e só abre se o teto do item 2 pagar.

**O que se sabe** (reel por transcrição, idioma "não verificado"; os três nomes foram **conferidos por busca em 12/11/2026**, resumos de página, repositórios não lidos):
- **RTK** ([rtk-ai/rtk](https://github.com/rtk-ai/rtk), MIT): proxy de linha de comando em Rust que comprime a saída do **Bash** antes de o modelo ler; `rtk init -g` instala o hook; Read, Grep e Glob não passam por ele. Fornecedor: 60–90%.
- **Context Mode** ([mksglu/claude-context-mode](https://glama.ai/mcp/servers/mksglu/claude-context-mode)): plugin com MCP e hook `PreToolUse` que manda a saída das ferramentas por uma sandbox e devolve o resumo. Benchmark próprio: 315 KB → 5,4 KB. Um guia avisa que a sandbox às vezes quebra o que depende do processo principal.
- **Headroom** ([chopratejas/headroom](https://github.com/chopratejas/headroom), Apache-2.0): camada de compressão (biblioteca, proxy ou MCP); guarda o original local e o recupera sob demanda. Fornecedor: 60–95%; outra fonte: 15–20% em código.
- Há forks de nome parecido: só vale o repositório oficial. Todos os percentuais são dos autores.

**Pronto quando** (sem código, sem instalar; cabe em 1 chat):
1. **Registro:** três linhas no `.marvin/ferramentas.md` (`rtk`, `context-mode`, `headroom`), cada uma com **≤ 600 caracteres**, `usa: não`, "relato do fornecedor, não medição", alcance (RTK só Bash; Context Mode por hook e MCP; Headroom por biblioteca, MCP ou proxy), fonte com "conferido em <data>" e critério de reabertura numérico. O limiar do critério (tokens ≥ 10% menores, aceite igual ou melhor) foi aceito pelo dono (❓ 4).
2. **Teto do ganho, sem instalar:** a fração dos tokens de entrada que vem de **saída de Bash**, contada nas transcrições locais de 2 ou 3 sessões reais **do OvenorGroup** (nunca sessão de cliente ou empregador; a leitura é local e nada sai da máquina). O número entra no *Rumo*. **Se for < 15%** (limiar aceito pelo dono, ❓ 4), o RTK não paga o custo de instalar e a [US-116b](../US-116b-par-do-rtk/Sobre.md) não abre.
3. **Leitura da fonte do RTK, do Context Mode e do Headroom** (`WebFetch`, datada; o que a fonte não diz fica "não conferido"): RTK, o que o hook reescreve (o **comando** ou só a saída?), se existe modo **por projeto** sem `-g`, e a ordem entre hooks; Context Mode, se executa comando **fora do Bash** (matcher) e se coloca hook em Read, Grep e Glob; Headroom, os modos e se o proxy muda o caminho da chamada ao modelo.
4. **Risco à trava da US-88, escrito com evidência:** a trava **não** lê o stdout; lê o **comando** (`tool_input.command`, `.claude/hooks/trava-commit.mjs:13`, regex em `:16`) e a marca que o `teste.mjs` grava no git-dir (`teste.mjs:3896-3905`, hash de `marvin.mjs`, `teste.mjs` e `package.json`, `trava-commit.mjs:23-31`). O que **falta conferir** é (a) se um hook que reescreve o comando faz a trava ver `rtk node teste.mjs && rtk git commit` e (b) se um comando executado pela ferramenta MCP do Context Mode escapa do matcher `Bash` e deixa o commit passar sem trava. Cada um sai como "conferido na fonte" ou "só rodando", e o segundo caso vai para a 116b.

**Não entra:** instalar qualquer uma, em escopo global ou de projeto; o **custo fixo no `/context`** (exige instalar, então é da 116b); o par; a entrada no `OPTIONAL_TOOLS` (como a da [US-106](../US-106-impeccable-oferta-no-optional-tools/Sobre.md)); Context Mode e Headroom no par antes de o RTK dar `sim`; medir neste repo (o `teste.mjs` e a trava distorcem); compressão no papel `qa` (esconderia a linha do teste que falhou); a compressão de histórico do Headroom (mexe na memória); tratar percentuais como premissa; sessão de cliente ou empregador na contagem do item 2.

## Perguntas
- ~~❓ 1. Uma ferramenta por vez, **RTK primeiro**?~~ → **sim** (dono, 13/11/2026, aceitou a recomendação do `po`; o par com as três juntas não diz de qual veio o ganho).
- ❓ 2. **Critério aceito, projeto ainda não escolhido** (dono, 13/11/2026, "Aceitar as 4"): o campo da 116b é um projeto do OvenorGroup com saída de terminal longa, **não este repo** (por causa da trava); o item 2 daqui já usa só sessões do OvenorGroup. **Falta o nome do projeto**, que só é preciso na 116b.
- ~~❓ 3. O Headroom entra só como biblioteca ou MCP?~~ → **sim** (dono, 13/11/2026): o modo proxy fica para depois da [US-109](../US-109-freellmapi-fallback-por-cota/Sobre.md), porque é o mesmo assunto de gateway.
- ~~❓ 4. Os limiares do `po`: teto de 15% e par com tokens ≥ 10% menores.~~ → **aceitos** (dono, 13/11/2026): o **teto de 15%** do item 2 e, no critério de reabertura do item 1, tokens **≥ 10% menores** com aceite igual ou melhor.

## Fluxos ligados
- [delegacao](../../../../../Contexto/Fluxos/delegacao.md)
- A trava: [US-88](../../../time/orquestracao/US-88-travas-por-hook/Sobre.md)

## Código tocado
**Nenhum código.** Editado só: `.marvin/ferramentas.md` (as três linhas). A ilha é a do `ferramentas.md`, a mesma da [US-108](../US-108-freellmapi-gateway-e-termos/Sobre.md).
- `.marvin/ferramentas.md` — as linhas `rtk`, `context-mode`, `headroom`

Só se a 116b der `sim` e virar oferta: `OPTIONAL_TOOLS` (`marvin.mjs:2746`) e `pendingUpdates`/`UPDATES` (`marvin.mjs:5292-5293`), com o `tl` no diff. A [US-114](../US-114-understand-anything-opcional/Sobre.md) toca o mesmo nó `OPTIONAL_TOOLS`: combinar antes, não no merge.

## Time
Triagem 13/11/2026 (`/refinar`: `po` Opus · médio e `tl` Opus · médio, em paralelo). Divergência `po` × `tl` no custo fixo (ver o *Rumo*). Modelo/esforço **solicitados** pela partida do glossário; **aplicado: não confirmado** até a execução.

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 3 ler a fonte dos três (`WebFetch`) e responder o item 4 | sessão principal | Sonnet · médio | exige rede, que o `scout` não tem; o julgamento (o hook reescreve o comando? executa fora do Bash?) pede notar o que falta, então não desce a Haiku | feito |
| 2 contar a fração de Bash nas transcrições do OvenorGroup | dev-back | Sonnet · baixo | medição por comando, sem julgamento; só sessões do OvenorGroup, leitura local | feito |
| 1 escrever as três linhas no `ferramentas.md` | sessão principal | Sonnet · médio | registro mecânico a partir da evidência das etapas 2 e 3; o molde (`graft`, `serena`) já existe | feito |
| 2 decidir: o teto paga? abre a 116b? | po | Opus · médio | decisão de escopo com critério numérico; o dono dá a palavra final | feito |
| conferir o registro | qa | Sonnet · baixo | linhas ≤ 600 caracteres, fatos com data, nenhuma sessão de cliente na contagem | feito |

Grafo (fresco: `graph.json` 15:15:24, depois do commit das 15:15:03): sem símbolo de código nesta US. Para a oferta futura: `OPTIONAL_TOOLS` (`marvin.mjs:2746`), `affected` sem dependentes, `explain` com 4 vizinhos (`marvin.mjs`, US-114, US-71, US-48); `pendingUpdates` (`marvin.mjs:5292-5293`), `affected` sem dependentes, `explain` com 3 vizinhos (`marvin.mjs`, US-91, US-86); `UPDATES` sem nó próprio (o grafo devolve o de `pendingUpdates`).

## Skills
Nenhuma por enquanto.

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 1 nó(s) de código em 0 comunidade(s).

Nada depende do que ela toca — folha do grafo.

**Outras US no mesmo código** — combine antes, não no merge:
- [US-84 — quebrar o `delegacao.md` e ligar os órfãos](../../../../Manutencao/publicacao/contexto-fixo/US-84-quebrar-delegacao-e-ligar-orfaos/Sobre.md) — 1 nó(s) em comum
- [US-104 — Impeccable como ferramenta opcional](../US-104-impeccable-opcional/Sobre.md) — 1 nó(s) em comum
- [US-105 — Motion para sites](../US-105-motion-para-sites/Sobre.md) — 1 nó(s) em comum
- [US-106 — O Marvin oferece o Impeccable (entrada no `OPTIONAL_TOOLS`)](../US-106-impeccable-oferta-no-optional-tools/Sobre.md) — 1 nó(s) em comum
- [US-107a — ler a fonte e medir o custo fixo da Serena](../US-107a-ler-fonte-e-custo-fixo-da-serena/Sobre.md) — 1 nó(s) em comum
- [US-107b — o par com e sem a Serena](../US-107b-par-com-e-sem-serena/Sobre.md) — 1 nó(s) em comum
- [US-108 — FreeLLMAPI: subir o gateway e ler os termos de cada provedor](../US-108-freellmapi-gateway-e-termos/Sobre.md) — 1 nó(s) em comum
- [US-110 — FreeLLMAPI via MCP: o par com e sem](../US-110-freellmapi-mcp-par-medido/Sobre.md) — 1 nó(s) em comum
- [US-114 — O Marvin sugere o Understand-Anything (oferta sob demanda)](../US-114-understand-anything-opcional/Sobre.md) — 1 nó(s) em comum
- [US-117 — pen.dev como ferramenta opcional de design](../US-117-pen-dev-design-opcional/Sobre.md) — 1 nó(s) em comum
- [US-25 — avaliar Superpowers e Claude Octopus contra o fluxo do Marvin](../US-25-avaliar-superpowers-e-octopus/Sobre.md) — 1 nó(s) em comum
- [US-48 — Superpowers e ECC como ferramentas de execução da equipe](../US-48-superpowers-e-ecc/Sobre.md) — 1 nó(s) em comum
- [US-68 — ponytail ligado e medido](../US-68-ponytail-medido/Sobre.md) — 1 nó(s) em comum
- [US-93 — ponytail: segundo par medido](../US-93-ponytail-segundo-par/Sobre.md) — 1 nó(s) em comum
- [US-50 — o Marvin instala as ferramentas por projeto](../../curadoria/US-50-marvin-plugin-e-curador/Sobre.md) — 1 nó(s) em comum

## Rumo
- **12/11/2026** — anotada a pedido do dono, depois do reel. Origem e fatos acima.
- **13/11/2026** — **refinada** (`/refinar`, `po` e `tl` em paralelo, Opus · médio). Mudanças em relação à anotação: (1) **dividida em 116a (esta) e 116b (o par)**, no molde da 107a/107b; (2) o item 3 antigo, "a trava lê o resultado do teste?", **estava mal posto**: a trava lê o comando e a marca no git-dir, não o stdout; o risco real é a reescrita do comando e o comando executado fora do Bash; (3) entrou o **teto do ganho** (item 2), que a anotação não tinha; (4) saiu o custo fixo no `/context`; (5) o "nunca global" da anotação **não está garantido**: o RTK documenta `rtk init -g`, e o modo por projeto precisa ser confirmado no item 3; (6) o RTK "de menor alcance" é, na verdade, o de **maior risco para a US-88**, porque age no Bash, onde mora a trava.
  - **Divergência `po` × `tl`: onde fica o custo fixo.** O `po` o deixava aqui (item iv); o `tl` o tirou, porque exige instalar e choca com o "Não entra". **Fiquei com o `tl`** (custo fixo na 116b, junto com a instalação do dono). Se você preferir medir já, diga: o método é o da [US-104](../US-104-impeccable-opcional/Sobre.md) (clones descartáveis, `MSYS_NO_PATHCONV=1`).
  - Fila: a 108 é a ativa, depois a 110 e a 114; a **116a entra depois da 110 e pode correr ao lado da 114** (só toca o `ferramentas.md`). A 116b vem depois da 114.
- **13/11/2026** — o dono aceitou as recomendações das ❓ 1 a 4 ("Aceitar as 4"): RTK primeiro e uma ferramenta por vez; campo do par fora deste repo, **projeto ainda não nomeado**; Headroom sem proxy até a US-109; limiares de 15% e 10%. Nada mais bloqueia a execução da 116a; o nome do projeto só é necessário para refinar a 116b.
- **09/12/2026** — **teste avulso do billion-context** (npm `billion-context`, comando `bili`, [ranxianglei/billion-context](https://github.com/ranxianglei/billion-context), MIT com termo de atribuição), pedido pelo dono em 17/11 por um link. É um quarto candidato da mesma família ("reduz o que entra no contexto"), mas de outro tipo: **proxy local entre o Claude Code e a API** que reescreve o histórico e injeta 4 ferramentas (`compress`, `decompress`, `search_context`, `acp_status`). Fica **fora do escopo** desta US (é compressão de histórico, que está no "Não entra"); o resultado entra aqui só para não se perder. Conferido em 17/11/2026: README e o pacote 0.1.216 baixado em pasta isolada, **sem executar**; o código vem minificado e **não foi auditado**.
  - **Como rodou:** instalado em prefixo de usuário com `--ignore-scripts` e lançado por `bili claude` num terminal, nunca pelo Desktop (a aba Code do Desktop ignora o proxy, segundo o README). O `settings.json` do Claude **não foi tocado**; `bili plugin install claude` (que grava bloco gerenciado e hooks) **não foi usado**.
  - **Padrões ligados de fábrica, que pesaram contra:** `autoModeForge.enabled` (responde às chamadas do classificador de segurança do modo auto com um "allow" **forjado**), `mitm.enabled` (interceptação de HTTPS), `autoUpdate` e `advisoryCheck` (consulta o npm a cada ~3 min; o aviso remoto **instala à força** a versão recomendada). Foram desligados com `BILI_AUTO_MODE_FORGE=0`, `BILI_MITM=0`, `ACP_AUTO_UPDATE=0`, `BILI_ADVISORY_CHECK=0` e `BILI_RELEASE_NOTES_CHECK=0`. **Armadilha:** o launcher se anexa a um proxy que já está rodando e **ignora as variáveis novas**; para valer, é preciso encerrar o processo antes.
  - **Medido (1 tarefa pequena, 3 requisições, sessão de um projeto do dono, Sonnet 5.5):** destino só `api.anthropic.com`; todas 200; cache de prefixo 0% na primeira e 99%/98% nas seguintes; entrada do cliente 240–248 KiB, saída do proxy 253–261 KiB (**~5% maior**, uns 12 KiB por requisição, pelas ferramentas e marcações injetadas); **0 compressões** (compressível 5.743 tokens contra o gatilho de 50.000). A sessão já abria com **~97 mil tokens** de base (prompt, agentes, skills): é essa base, e não o histórico, o peso a atacar primeiro. O proxy assumiu janela de 200 mil tokens por não ver o marcador de 1M. O ping de abertura levou 429 três vezes e as requisições reais passaram; a causa **não foi determinada**.
  - **Não medido:** a sessão longa (acima de ~150 mil tokens), a única em que a compressão agiria. O projeto escolhido para ela foi abandonado pelo dono, então o teste **não foi feito**; **ganho demonstrado: nenhum**.
  - **Fim:** removido por completo em 09/12/2026 (pacote, pastas de estado e de config); conferido que não sobrou rastro em `settings.json`, `.claude.json`, variáveis de ambiente, proxy do Windows, certificado raiz, tarefa agendada nem processo.
  - **Veredito:** candidato **descartado por ora** (`usa: não`). Reabrir só com uma sessão longa de projeto do OvenorGroup e o mesmo critério do item 1 (tokens ≥ 10% menores, aceite igual ou melhor), **com as quatro travas acima desligadas desde o início** e o aviso de que o aceite precisa olhar se o modelo "esquece" detalhe depois de comprimir. Se o dono quiser a linha dele no `ferramentas.md`, entra como quarta linha do item 1, no mesmo molde.
- **10/12/2026** — **executada** (sem instalar nada, sem código). Fontes lidas por `WebFetch` em 10/12/2026 (agentes `web-fetch`, Sonnet); contagem local por `dev-back` (Sonnet · baixo).
  - **Item 2, teto do ganho: Bash = 12,1%** dos caracteres que entram no contexto (3 sessões do OvenorGroup, DarkLab ×2 e Morfeu; 4,95 M de caracteres; por sessão 21,7%, 5,9% e 9,4%). Só as saídas de Bash > 4.000 caracteres (as comprimíveis com ganho): 7,8%. Read pesa 9,7%. **Abaixo dos 15% aceitos pelo dono (❓ 4): o RTK não paga o custo de instalar e a [US-116b](../US-116b-par-do-rtk/Sobre.md) não abre.** Ressalvas: caracteres, não tokens; cache de prefixo ignorado; 3 sessões, 2 projetos.
  - **Item 3, fontes.** RTK (Apache-2.0, engine BUSL-1.1; v1.3.0 de 30/11/2026): o hook (`rtk hook claude`, PreToolUse) reescreve o **comando** (`git status` → `rtk git status`); no Claude Code é **só global** (`~/.claude/settings.json`), sem modo por projeto; desfaz com `rtk init -g --uninstall`; Read, Grep, Glob passam; telemetria desligada por padrão; o README diz que corte de 90% na saída não é corte de 90% no custo. Context Mode (**ELv2, não é open source**; v2.2.12 de 10/12/2026): plugin com MCP e hooks; PreToolUse **nega** (não reescreve) Read grande, WebFetch e dumps via shell; PostToolUse troca saída > 4 KB por trechos; `ctx_execute`/`ctx_batch` são ferramentas MCP que rodam código e shell fora da ferramenta Bash; zero telemetria. Headroom (Apache-2.0; repositório agora em `headroomlabs-ai/headroom`; v0.46.0 de 09/12/2026): biblioteca, MCP ou proxy local (`ANTHROPIC_BASE_URL`); original em SQLite local, TTL de 30 min; por padrão não descarta histórico (`--mode token` pode reescrever turnos antigos); o **beacon anônimo vem ligado** (desliga com `HEADROOM_BEACON=off`); a própria doc diz que a tabela de percentuais vem de amostras sintéticas. **Correção da anotação:** o Context Mode não é "código aberto".
  - **Item 4, trava da US-88.** (a) Se um hook que reescreve o comando faz a trava ver `rtk node teste.mjs && rtk git commit`: **só rodando**. A fonte não diz a ordem entre hooks PreToolUse no Claude Code (a doc do RTK mostra, em outros agentes, que as checagens veem o comando reescrito). (b) Comando executado por `ctx_execute` escapa do matcher `Bash`: **inferência da fonte, só rodando**; a deny list do usuário é aplicada de propósito a esses inputs, mas o README admite que código montado em tempo de execução pode escapar. Os dois seguem para a 116b **se ela abrir**; como não abre, ficam registrados como risco conhecido nas linhas.
  - **Item 1, registro:** três linhas em `.marvin/ferramentas.md` (`rtk`, `context-mode`, `headroom`), cada uma ≤ 600 caracteres, `usa: não`. **Decisão do `po` (feita aqui por critério numérico já aceito):** teto 12,1% < 15% → RTK não avança; Context Mode e Headroom só reabrem depois do RTK, pela regra do dono. O dono tem a palavra final.
  - Não medido: custo fixo no `/context`; token real; sessão longa.

## Evidência
Três linhas em `.marvin/ferramentas.md` (`rtk`, `context-mode`, `headroom`); teto medido 12,1% (< 15%): 116b não abre. Sem código, sem instalação; `node teste.mjs` verde (ver commit).
