---
tipo: us
estado: pausada
espera: o dono medir o custo do Understand-Anything pelo /context
desde: 21/12/2026
pai: ../Sobre.md
name: US-114-understand-anything-opcional
description: "Refinada: o Marvin sugere o Understand-Anything depois da instalação (oferta, molde da US-106); quem roda `/understand` é o dono, quando quiser. Antes, ler a fonte e medir o custo para a sugestão não mentir. Entra `usa: não`."
---
# US-114 — O Marvin sugere o Understand-Anything (oferta sob demanda)

**Por quê:** o dono (09/11/2026) mandou o link do [Understand-Anything](https://github.com/Egonex-AI/Understand-Anything) ("serve pro Marvin, mtt") e apontou a **visão de domínio** (processos de negócio, tour, dashboard) como o que o graphify não faz. Depois decidiu o formato: **a ferramenta lê o projeto só quando o usuário quiser, e o Marvin, depois da instalação, apenas sugere.** É o molde da [US-106](../US-106-impeccable-oferta-no-optional-tools/Sobre.md) (Impeccable) e da [US-113](../US-113-watch-como-ferramenta-opcional/Sobre.md): o Marvin detecta, oferece e registra; o dono instala e roda. Nunca obrigatório, nunca automático, graphify continua a base da triagem. Confiança **baixa**, não medido: o `po` lembrou que o graphify nunca errou uma resposta registrada, então a sugestão não promete ganho. O que se sabe do plugin veio de um resumo de modelo pequeno (WebFetch) e **não está conferido**; por isso a leitura da fonte vem antes do código.

**Pronto quando:**
1. **Fonte lida e datada, direto no repositório e não por resumo:** licença, data do último commit e das releases, como instala (plugin, marketplace, nome real da chave em `installed_plugins.json`), o que cria no projeto (`.ua/`), se o build chama LLM e qual (há modo local, como o Ollama?), se carrega hook a cada `Read`, o que `/understand-domain` gera, se o `.ua/` guarda trecho de código-fonte. Cada fato com "conferido em <data>" no Rumo; o que a fonte não diz fica "não conferido".
2. **Custo medido pelo `/context`**, em escopo de projeto no Parci, removido depois: tokens por sessão com e sem o plugin e da 1ª execução de `/understand`, sem teto fixo (❓2: o dono roda e vê o gasto). É o número que a sugestão mostra ao dono; sem ele a oferta não sai.
3. **Parada:** se o plugin carrega hook a cada `Read` (bate em "graphify como consulta, nunca o hook"), grava fora de `.ua/` no projeto ou manda código a um serviço além do LLM da plataforma, **não implemente a oferta**: volte ao dono com o fato. Se a 1ª execução custar muito, o número vai na sugestão e quem decide é o dono.
4. **Oferta no `marvin.mjs`:** entrada no `OPTIONAL_TOOLS` com `semInstalador` (o Marvin **não** instala nem copia), detecção pelo sinal que a fonte confirmou (chave `understand-anything@…` via `pluginScope`, escopo de projeto ou de usuário), gatilho `aplica` = **projeto com código-fonte** (❓5; só documentos: nada) e a saída diz como instalar e o aviso de custo. Projeto fora do gatilho: nada no registro, no `AGENTS.md` nem na saída.
5. **Detecção e escolha:** instalado, com TTY pergunta `[y/N]` uma vez; sem TTY ou `--no-questions` adia com `--use=understand-anything`. `--use=` grava `sim` e, **só no `AGENTS.md` gerado**, uma seção curta: o dono roda `/understand` quando quiser, o `.ua/` é derivado, selo de confiança baixa, o custo, sem mandar usar. `AGENTS.md` existente (do humano) só ganha aviso no passo 10 (`UPDATES`), com marca nova (`desde: '<próxima versão>'`, regex com `\s+`). Com `usa: sim`, o `.gitignore` gerado ganha `.ua/` (❓6 e ❓7), por `fsw`, com guarda de idempotência; linha que já existe o Marvin avisa e nunca remove. `--track=ua` versiona o `.ua/` e mantém `.ua/intermediate/` e `.ua/diff-overlay.json` ignorados; o aviso do `--untrack`/`--track` e a nota "Versionar o derivado" do `ferramentas.md` passam a citar `ua`.
6. **Registro:** a linha `understand-anything` no `.marvin/ferramentas.md`, `usa: não`, abaixo de 600 caracteres (o arquivo já passa do teto em outra linha: não piorar), "confiança baixa: não medido", critério de reabertura para `sim` numérico.
7. **Idempotente e `--dry-run` honesto** (tudo por `fsw`/`exec`); `node teste.mjs` verde com os casos novos (sem gatilho: nada; gatilho sem instalar: linha `não` e o comando; plugin plantado: detecta e não escreve nada; `--use=` duas vezes: uma linha, mesmos bytes; base antiga: aviso do `UPDATES`); o `tl` lê o diff.
8. **Limpeza da medição:** o `.ua/` e o plugin saem do Parci depois do item 2 (como o `.serena/`); nada fica no git dele.

**Opcional, não bloqueia a oferta:** par de domínio no Parci (3 perguntas de US reais, graphify × `/understand-domain`, acerto conferido pelo dono, teto ~2 × 125k, no máximo 300k). Só roda se o dono quiser um número para a sugestão passar de "não medido"; vira `sim` por padrão só com ganho em acerto e custo ≤ +10%.

**Não entra:** instalar o plugin ou escrever em `~/.claude` e `.ua/` (o Marvin só detecta); tornar obrigatório ou rodar `/understand` por conta própria; trocar ou desligar o graphify; avaliar `/understand-diff` contra `graphify affected` (outra US, se a fonte mostrar que vale); tours e dashboard como entrega; as 17 plataformas (o Marvin detecta só o Claude); projeto de cliente (Payless, Bemol); reabrir a [US-43](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-43-grafo-rota-de-busca/Sobre.md) sem caso real em que o graphify errou.

## Perguntas
- ~~❓ 1. Qual a tarefa de domínio no Parci para o par opcional?~~ → **o caminho de uma `finalidade`, da tela ao banco** (dono, 09/11/2026, "pode ser" à proposta). O par continua opcional: só roda se o dono pedir.
- ~~❓ 2. Qual o teto de tokens da 1ª execução (item 2), e quem paga?~~ → **"n precisa"** (dono, 09/11/2026), lido como **sem teto fixo combinado antes**: o dono instala e roda a medição ele mesmo e vê o gasto. O custo continua sendo medido e registrado; só deixa de ser critério de parada.
- ~~❓ 3. O dono aceita o plugin gravar `.ua/` no Parci durante a medição, fora do git?~~ → **sim** (dono, 09/11/2026). Removido depois (item 8).
- ~~❓ 4. O que ele viu que o graphify não faz?~~ → **a visão de domínio** (dono, 09/11/2026).
- ~~❓ 5. Em que projeto o Marvin sugere?~~ → **onde há código-fonte; em projeto só de documentos, nada** (dono, 09/11/2026, "isso" à proposta).
- ~~❓ 6. O Marvin escreve `.ua/` no `.gitignore` gerado?~~ → **sim, só quando `usa: sim`**, com guarda de idempotência, e avisa sem remover se a linha já existir (dono, 09/11/2026, "exato" à proposta).

- ~~❓ 7. O README do Understand-Anything manda **versionar o `.ua/`** (menos `intermediate/` e `diff-overlay.json`); a ❓6 foi respondida como "ignorar". Qual vale?~~ → **ignorar por padrão, `--track` opcional** (dono, 09/11/2026), no molde do `graphify-out/`. Quando `usa: sim` o `.gitignore` gerado ganha `.ua/`; `marvin --track=ua` (escolha gravada na linha `versiona:` do `ferramentas.md`) passa a versionar o `.ua/`, mantendo **sempre** `.ua/intermediate/` e `.ua/diff-overlay.json` ignorados. Em ambos os casos `.understand-anything/` (nome antigo) segue a mesma regra.

## Fluxos ligados
- [delegacao.md](../../../../../Contexto/Fluxos/delegacao.md)
- Ciclo do skill `adaptador-de-ferramenta` (detectar, perguntar uma vez, registrar, ligar o que a ferramenta muda no que o script gera).

## Código tocado
Etapas 1 e 2 são só leitura e medição. A oferta toca (os números de linha são do grafo de 09/11; reconfira com `graphify explain` antes de escrever):
- `marvin.mjs` — `OPTIONAL_TOOLS` (L2746, grau 3 no grafo; `affected` sem dependentes); `pluginScope` (L2684, molde `detectPonytail` L2699 e `detectImpeccable` L2736); `detectUnderstandAnything` novo logo depois; o `AGENTS.md` gerado (a seção, como a do Impeccable); `UPDATES` com marca nova; `pendingUpdates` e suas chamadas; o texto do `--help`; `TRACKABLE` (L261, ganha `ua`; validação L264-270, texto do `--help` L211, nota "Versionar o derivado" L2877 e a gravação da linha `versiona:` L2909) e o bloco que escreve `graphify-out/` no `.gitignore` (L4962), que é o molde do `.ua/`. Conferir os números com `graphify explain` antes de escrever.
- `teste.mjs` — casos novos, com `HOME` redirecionado e `--no-git`, no molde dos casos a a j da US-106.
- `README.md` e `README.pt-BR.md` — lista de opcionais e contagem de verificações.
- `.marvin/ferramentas.md` — a linha `understand-anything`.

**Conflito a combinar antes:** a US-113 (`watch`, anotada) também acrescenta uma entrada em `OPTIONAL_TOOLS`, uma seção no `AGENTS.md` gerado e uma marca em `UPDATES`. Fazer as duas em sequência, e a segunda reaproveita o padrão da primeira, em vez de duas mudanças paralelas no mesmo laço.

## Time
Triagem 09/11/2026 (`tl` e `po` no Opus · médio, em paralelo, grafo atualizado com `graphify update .`); reescopada no mesmo dia pelo dono (sugestão sob demanda), pela sessão principal, a partir do molde da US-106: **o `tl` não revisou o *Código tocado* novo** (o dono dispensou em 09/11/2026) e lê o diff na etapa 5. A ilha muda: sai de só `ferramentas.md` e passa a tocar o `marvin.mjs`.

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 ler a fonte (itens 1 e 3) | scout | Haiku · baixo | recuperação delimitada; exige rede, então pode precisar ser a sessão principal (o `scout` não tem WebFetch) | feito 09/11 pela sessão principal (Sonnet), via `gh api` |
| 2 medir o custo (item 2) | dev-back | Sonnet · baixo | medir pelo `/context`, sem julgamento; o dono instala e lê o `/context` | pendente |
| 3 implementar `marvin.mjs`, `teste.mjs`, READMEs e `ferramentas.md` (itens 4 a 7) | dev-back | Sonnet · alto | laço partilhado do `OPTIONAL_TOOLS`, `pluginScope` e `UPDATES`; é o degrau que a US-106 precisou | pendente |
| 4 rodar `teste.mjs` e conferir em arena temporária | qa | Sonnet · médio | verificação não desce; HOME redirecionado, nada rodado neste repo | pendente |
| 5 ler o diff | tl | Opus · médio | toca `UPDATES` e o laço de ferramentas; molde pronto da US-106 baixa o risco, sobe para alto se mexer no laço | pendente |
| 6 par opcional de domínio | dev-back | Sonnet · médio | só se o dono pedir; o dono confere o acerto | pendente |

Grafo (fresco, 09/11): `OPTIONAL_TOOLS` L2746 — grau 3 (contains; US-71 e US-48), `affected` sem nó; `pluginScope` L2684, chamada por `detectPonytail` (L2699) e `detectImpeccable` (L2736). Não há nó do Understand-Anything; Grep (só para localizar) confirma as linhas.

## Skills
`adaptador-de-ferramenta` (já existe).

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 4 nó(s) de código em 2 comunidade(s).

Nada depende do que ela toca — folha do grafo.

**Outras US no mesmo código** — combine antes, não no merge:
- [US-14-codigo-em-ingles](../../../../Manutencao/codigo/ingles/US-14-codigo-em-ingles/Sobre.md) — 1 nó(s) em comum
- [US-17 — o `marvin` crava a versão com que montou a base](../../../../Manutencao/diagnostico/atualizacoes/US-17-carimbo-de-versao/Sobre.md) — 1 nó(s) em comum
- [US-30 — base mais nova não é rebaixada por um `marvin` mais velho](../../../../Manutencao/diagnostico/atualizacoes/US-30-base-a-frente-nao-rebaixa/Sobre.md) — 2 nó(s) em comum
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
- [US-87 — o teto isenta US concluída e `Fontes/` vira raiz](../../../../Manutencao/diagnostico/status/US-87-teto-isenta-concluida-e-fontes-raiz/Sobre.md) — 2 nó(s) em comum
- [US-90 — o estado da US não envelhece](../../../../Manutencao/diagnostico/status/US-90-estado-que-nao-envelhece/Sobre.md) — 2 nó(s) em comum
- [US-99 — nota velha no `--status`](../../../../Manutencao/diagnostico/status/US-99-nota-velha-no-status/Sobre.md) — 2 nó(s) em comum
- [US-38 — graphify obrigatório nos projetos gerados](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-38-graphify-obrigatorio/Sobre.md) — 1 nó(s) em comum
- [US-40-linha-fora-da-tabela](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-40-linha-fora-da-tabela/Sobre.md) — 2 nó(s) em comum
- [US-55 — o ponytail instalado em outro projeto não conta como instalado aqui](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-55-ponytail-escopo/Sobre.md) — 1 nó(s) em comum
- [US-66 — o refresh do graphify não apaga nem duplica os nós da base](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-66-graphify-preserva-origem-doc/Sobre.md) — 1 nó(s) em comum
- [US-67 — ponytail desligado aparece como desligado](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-67-ponytail-enabledplugins/Sobre.md) — 1 nó(s) em comum
- [US-70 — o hook pós-commit refaz o lado dos docs do grafo](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-70-hook-refaz-docs-do-grafo/Sobre.md) — 2 nó(s) em comum
- [US-80 — o hook que atualiza o grafo vem ligado por padrão](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-80-hook-do-grafo-por-padrao/Sobre.md) — 2 nó(s) em comum
- [US-82 — o hook do grafo com `core.hooksPath` (husky) não mente](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-82-hook-do-grafo-com-hookspath/Sobre.md) — 1 nó(s) em comum
- [US-13 — Sessão numa git worktree escreve memória num diretório vazio, sem aviso](../../../../Manutencao/memoria/junction/US-13-worktree/Sobre.md) — 1 nó(s) em comum
- … e mais 60

## Rumo
- **09/11/2026** — refinada (`/refinar`, `tl` e `po` no Opus · médio). Origem: o dono mandou o link ("serve pro Marvin, mtt") e pediu para anotar e refinar na hora. Divergência dos pareceres: o `tl` queria dividir como a US-107 (114a lê e mede, 114b faz o par); o `po` queria uma US com portão e chamou de especulação sem dor medida. O dono escolheu **uma US com portão** e apontou a **visão de domínio** como o ganho.
- **09/11/2026 — reescopada pelo dono, depois do refino:** "deveria ler quando o usuário quisesse, e o Marvin, após a instalação, dá a sugestão". A US deixa de ser só avaliação (`usa: não` sem código) e passa a ser a **oferta** no `OPTIONAL_TOOLS`, como a US-106. O par de domínio vira opcional e não bloqueia a sugestão; a leitura da fonte e o custo continuam antes do código. Como na US-106, a escolha do dono vence a regra "código só depois do par"; o par segue valendo para virar `sim`. Nada do Understand-Anything foi conferido na fonte.
- **09/11/2026 — perguntas respondidas pelo dono:** ❓2 "n precisa" (lido como sem teto fixo), ❓3 sim, ❓5 "isso" (projeto com código-fonte), ❓6 "exato" (`.ua/` no `.gitignore` gerado só com `usa: sim`). Sobre o `tl` rever o *Código tocado* antes: "n precisa"; ele lê o diff na execução, como a regra pede. Resta só a ❓1, que só vale se o dono quiser o par opcional.
- **09/11/2026 — ❓1 respondida:** "pode ser" à proposta (`finalidade`, da tela ao banco). Sem pergunta aberta; a US não tem mais nada que bloqueie a execução.
- **09/11/2026 — por ordem do dono ("pode continuar nesse chat") a etapa 1 (itens 1 e 3) rodou antes da vez na fila; o `estado` segue `refinada` e a nota `onde_paramos.md` não foi tocada (a US-108 é a ativa). Fontes conferidas em 09/11/2026 direto no repositório `Egonex-AI/Understand-Anything` (`gh api`: metadados, `marketplace.json`, `plugin.json`, `hooks/hooks.json`, os dois scripts de hook, `auto-update-prompt.md`, README).**
  - **Projeto:** MIT (`LICENSE`; README: "© Yuxiang Lin and Infinite Universe, Inc."). Criado em 15/03/2026, último push em 09/11/2026, não arquivado. 91.727 stars, 7.829 forks, 357 issues abertas (popularidade não é evidência de valor aqui). Última release publicada: v2.9.0 (10/07/2026); o `plugin.json` já diz 2.9.8, então há versões sem release publicada.
  - **Como instala:** `/plugin marketplace add Egonex-AI/Understand-Anything` e `/plugin install understand-anything`. Marketplace e plugin se chamam `understand-anything`, logo a chave em `installed_plugins.json` deve ser `understand-anything@understand-anything`: **inferido do manifesto, não visto numa instalação** (o `pluginScope(/^understand-anything@/i)` serve se for isso). Comandos (skills): `understand`, `-dashboard`, `-chat`, `-diff`, `-domain`, `-explain`, `-knowledge`, `-onboard`, `-figma`. Há também instalador `install.sh`/`install.ps1` para outras plataformas e um servidor MCP **opcional** (`packages/mcp`), que a oferta do Marvin ignora.
  - **O que grava:** `.ua/knowledge-graph.json`, `.ua/config.json`, `meta.json`, `intermediate/` e `diff-overlay.json` no projeto; `.understand-anything/` (nome antigo) continua valendo se já existir. **O README manda versionar o `.ua/`**, exceto `.ua/intermediate/` e `.ua/diff-overlay.json` (e sugere `git lfs` para os JSON grandes). Isso **contradiz** a ❓6 como respondida (ignorar o `.ua/` inteiro): ver ❓7.
  - **LLM e dados:** o pipeline é multiagente (tree-sitter determinístico + LLM semântico); o LLM lê o código-fonte junto da estrutura, e quem responde é o modelo da plataforma de quem roda (no Claude Code, a Anthropic). O README cita o Ollama para uso local, sem detalhar. Só o visualizador (`npx`, somente leitura) afirma "sem chamada de LLM, nenhum dado sai da máquina". **Custo:** o README avisa que o 1º `/understand` "pode consumir muitos tokens" em projeto grande e que as execuções seguintes são incrementais; número: não consta, a medir (item 2).
  - **Hooks (portão do item 3):** o plugin registra **2 hooks sempre que está instalado**: `PostToolUse` com matcher `^(Bash|exec)$` e `SessionStart`. **Nenhum é em `Read`**, então o gatilho literal da parada ("hook a cada `Read`") **não dispara**. Os dois scripts só agem se `.ua/config.json` tiver `autoUpdate: true` (o `/understand --auto-update` liga isso); sem isso saem calados, mas **o `node` do hook roda a cada chamada de Bash**. Com `autoUpdate` ligado, depois de todo `git commit` e em sessão com grafo velho, o hook injeta no contexto "você DEVE ler o prompt e executar, sem pedir confirmação" e o agente gasta tokens atualizando o grafo. O prompt diz que atualização só cosmética ou de remoção gasta zero token, mas o resto chama LLM. Isso **fere** "ler só quando o usuário quiser": a sugestão do Marvin tem de dizer para **não** ligar `--auto-update`.
  - **Não conferido:** se o `.ua/` ou o `intermediate/` guarda trecho de código-fonte; o que exatamente `/understand-domain` exige antes (`/understand` primeiro?) e quanto gasta; o tamanho do `.ua/` num projeto real; se o plugin escreve algo fora do projeto (cache em `~/.understand-anything`?); o custo fixo por sessão (o `/context` com o plugin: só medindo).
  - **Parada (item 3), avaliação:** não dispara (sem hook em `Read`, escreve em `.ua/`, o código vai só para o LLM da plataforma). A oferta **pode seguir**, com duas condições nas mensagens: não ligar `--auto-update`, e o aviso de custo da 1ª execução.
- **Falta (item 2):** o custo medido pelo `/context`, que exige instalar o plugin no Parci (código de terceiro, no escopo de projeto) e o dono ler o `/context` com e sem. Não instalei: é ação do dono.
- **09/11/2026 — ❓7 respondida:** "Ignorar, --track opcional". `TRACKABLE` ganha `ua` na etapa 3; é o que mais amplia o *Código tocado* (`--track`/`--untrack` e a linha `versiona:` passam a conhecer um terceiro item).
- Próximo passo: o dono instala o plugin no Parci e lê o `/context` com e sem (item 2); depois a oferta no `marvin.mjs` (etapa 3). Sem pergunta aberta. Fila: depois da US-108 e da US-110. Prioridade baixa. A ilha agora toca o `marvin.mjs`.

- **10/12/2026** — a etapa 3 desta US é o par medido da [US-112](../../../time/roteamento/US-112-par-medido-haiku-vs-sonnet/Sobre.md) (aceito pelo dono): roda duas vezes, Haiku · alto e Sonnet · alto, cada braço no seu worktree do mesmo commit; só o braço aceito entra. Não implemente a etapa 3 uma vez só sem passar pela US-112.
- **21/12/2026** — pausada: o dono medir o custo do Understand-Anything pelo /context
- **23/12/2026** — a etapa 3 deixou de ser o par da US-112, que passou para a US-155. O Josué perguntou para que serve a ferramenta; decide depois da resposta.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
