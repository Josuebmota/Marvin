<div align="center">

<img src="docs/logo.svg" width="96" alt="Marvin"><br>
<img src="docs/mao.svg" width="600" alt="">

# Marvin

**A carapaça da sua LLM: uma equipe de desenvolvimento barata — mesmo resultado, mínimo de token.**<br>
Memória, equipe com papéis, cerimônias de trabalho e roteamento de custo em volta do modelo — um `AGENTS.md`, memória versionada dentro do repositório, e sobrevive à troca de ferramenta.

[![npm](https://img.shields.io/npm/v/marvin-kb?color=cb3837&logo=npm)](https://www.npmjs.com/package/marvin-kb)
[![testes](https://github.com/Josuebmota/Marvin/actions/workflows/teste.yml/badge.svg)](https://github.com/Josuebmota/Marvin/actions/workflows/teste.yml)
![node](https://img.shields.io/badge/node-%E2%89%A518-339933?logo=node.js&logoColor=white)
![deps](https://img.shields.io/badge/depend%C3%AAncias-0-success)
[![licença](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)](LICENSE)

**Português** · [English](README.md)

```bash
npx marvin-kb --tools=claude,codex
```

<img src="docs/demo.svg" alt="marvin rodando num projeto Node novo" width="820">

</div>

Não é um framework, não roda nada em background, não tem dependência. Um script Node
escreve a estrutura; os agentes e comandos que ele monta tocam a equipe em cima dela.

> **Por que existe.** Sozinha, a LLM executa, mas não lembra, não planeja e não controla o
> próprio gasto: relê o repositório, usa o modelo mais caro para tudo e esquece entre
> sessões. O Marvin é a carapaça em volta dela — memória pelo grafo de código e por um vault
> versionado, papéis como numa pequena equipe Scrum, e cada tarefa no modelo mais barato que
> entrega o mesmo resultado. A régua de toda decisão: *mesmo resultado, gastando menos?* E
> segue sendo um projeto de aprendizado — use se servir; roube as ideias se não servir.

| | |
|---|---|
| 🧭 **Uma fonte de verdade** | todo conteúdo durável no `AGENTS.md`; cada ferramenta ganha um ponteiro de 15 linhas |
| 🧠 **Memória no git** | uma junction invertida faz a memória do agente nascer dentro de `.marvin/` |
| 🔁 **Idempotente** | rodar duas vezes não duplica nem sobrescreve nada |
| 🔍 **Diagnóstico** | custo do contexto fixo por sessão, "serviços" vazios, lixo na raiz, comandos canônicos lidos do manifesto |
| 🔌 **Ferramentas** | `graphify` e o catálogo ECC são **obrigatórios** (custo) e o marvin instala; `ponytail` (medido, sem ganho no `dev-back`, US-68), `playwright`, `impeccable` e `watch` continuam opcionais. Tudo registrado em `.marvin/ferramentas.md` |

> **O pacote é `marvin-kb`, o comando é `marvin`.** O nome `marvin` já estava ocupado no
> npm, então `npx marvin` baixaria o pacote de outra pessoa — use `npx marvin-kb`. Depois
> de `npm i -g marvin-kb`, o comando no seu PATH é só `marvin`.

Ou clone e rode o arquivo direto — é um script único, sem dependência:

```bash
node /caminho/para/marvin/marvin.mjs --tools=claude,codex
```

<details>
<summary><b>Sumário</b></summary>

- [O problema que ele resolve](#o-problema-que-ele-resolve)
- [Como resolve](#como-resolve)
- [O que ele cria](#o-que-ele-cria)
- [Onde a base vai parar](#onde-a-base-vai-parar--e-por-que-nem-sempre-é-marvin)
- [O que ele NÃO faz, de propósito](#o-que-ele-não-faz-de-propósito)
- [Agente, skill ou command?](#agente-skill-ou-command)
- [Ferramentas](#ferramentas)
- [Diagnóstico](#diagnóstico)
- [Flags](#flags)
- [Upgrade de um projeto já montado](#upgrade-de-um-projeto-já-montado)
- [`--graphify`](#--graphify--consulta-sem-hook)
- [Relacionado: o `claude-code-setup` da Anthropic](#relacionado-o-claude-code-setup-da-anthropic)
- [Requisitos](#requisitos) · [Testes](#testes) · [Contribuindo](#contribuindo) · [Licença](#licença)

</details>

## O problema que ele resolve

Cada ferramenta de IA quer o contexto do projeto no formato dela: `CLAUDE.md`,
`.cursor/rules/`, `CONVENTIONS.md`, `AGENT.md`, `AGENTS.md`. Quem usa mais de uma acaba
com o mesmo conteúdo em N lugares — e **N cópias divergem**. Na terceira semana uma delas
mente, e o agente confia nela.

Pior: a memória do agente costuma morar no perfil do usuário, fora do repositório. Não
está no git, não tem backup, e some se a máquina morrer.

## Como resolve

**Uma fonte, N adaptadores finos.** Todo o conteúdo durável vive no `AGENTS.md` — o padrão
que Codex, Cursor, Aider, Zed e opencode leem. Os arquivos de cada ferramenta são
**ponteiros de 15 linhas**, sem conteúdo próprio. Divergência fica estruturalmente
impossível.

**Memória dentro do repositório, por junction invertida:**

```
~/.claude/projects/<caminho>/memory  ──junction──►  .marvin/Memoria/
```

A ferramenta escreve no caminho padrão dela; os arquivos nascem no repositório. Memória em
markdown puro dentro do projeto, uma fonte só. Se trocar de ferramenta, **os arquivos
ficam** — só o carregamento automático some.

## Como ele economiza

A régua de toda decisão: **mesmo resultado, gastando menos.** Quatro alavancas, cada uma onde paga:

| Alavanca | Como o Marvin usa | Onde mora |
|---|---|---|
| **Modelo por etapa** | O refino escreve o *Time* da US como tabela — etapa · papel · modelo · esforço · motivo —, partindo do degrau mais barato que faz o serviço. A execução delega cada etapa **passando esse modelo**; etapa sem modelo volta ao `/refinar` em vez de herdar o modelo da sessão (em geral o mais caro). A própria sessão principal abre no **Sonnet** (`"model": "sonnet"` no `.claude/settings.json`, acrescentado só quando o arquivo não tem `model`); troque com `/model` quando a conversa pedir julgamento. | `Contexto/Equipe.md`, o `Sobre.md` da US, os comandos gerados |
| **Grafo de código** (`graphify`, obrigatório) | Instalado pelo marvin quando falta (sem flag). Usado na triagem para ver *quem depende do quê* antes de decidir. Localizar arquivo continua com o Grep — ~18 tokens contra ~1.650 pelo grafo. | `.marvin/ferramentas.md` (por repo) |
| **Escada de simplicidade** (`ponytail`, opcional) | Desligado por padrão (medido sem ganho no `dev-back`, US-68); `--use=ponytail` liga. Para quem **implementa**: parar no primeiro degrau que resolve. Não substitui os invariantes, a leitura do diff nem o teste. | `.marvin/ferramentas.md` (por repo) |
| **Catálogo de especialistas** (ECC, obrigatório) | O marvin acrescenta o catálogo, e **sob demanda** (o padrão, US-136) a instalação não copia nada: `marvin --ecc` lista o que o projeto sugere (lido da stack, do schema e da autenticação) e `marvin --ecc <id>` copia **só aquele agente ou skill**; uma linha solta `ecc modo: tudo` no `ferramentas.md` volta a copiar por stack na instalação. Nunca hooks, regras sempre carregadas nem comandos, que custam contexto em toda sessão (medido: um `--with` do ECC traz 67 agentes, 94 comandos e 122 regras, então o marvin copia os arquivos em vez de rodar o instalador). A matriz de custo vai por cima: `model`/`effort` do glossário e sem "MUST BE USED"/"Use PROACTIVELY", para nada se chamar sozinho. Agente que já existe nunca é tocado; o que não casa com nenhuma etapa você apaga e lista numa linha `ecc fora: <id>` do `ferramentas.md` (o marvin não copia de novo e não escreve essa linha). | `.claude/agents/`, `.claude/skills/`, `.marvin/ferramentas.md` |

Medido em trabalho real (US-29, com teste de aceite escondido, escrito fora do agente): o
degrau mais barato entregou o **mesmo resultado** do mais caro por **37–69% do custo**; coordenar a
sessão no Sonnet, com o Opus só no julgamento (`tl`), custou **31% menos**. O degrau mais
barato de todos falhou um caso de aceite na implementação — fica para localizar, não para construir.

**O que impede que ele desande:** o hook de toda sessão avisa quando o contexto fixo passa do
teto, quando a nota vira relatório e quando há US sem modelo por etapa; o `--status` acusa
subagente que rodou no degrau mais caro sem papel; o `marvin --regenerar` traz uma base antiga
de volta aos templates atuais sem tocar em US, nota, decisões nem nos seus agentes. Quando o hook
acusa que a base está velha (carimbo antigo, seções novas de template e — só com `ecc modo: tudo` — agentes do ECC faltando),
o `/retomar` roda o `marvin` para sincronizá-la antes de oferecer as portas.

## O que ele cria

```
<projeto>/
├── AGENTS.md                   fonte de verdade — todo o conteúdo durável
├── CLAUDE.md                   adaptador (só se escolher claude)
├── .cursor/rules/projeto.mdc   adaptador (só se escolher cursor)
├── .claude/
│   ├── agents/README.md        guia de como escrever o time
│   ├── skills/README.md        skill × agente × command: o discriminador
│   └── commands/retomar.md     /retomar: a porta de entrada
└── .marvin/                    ← base de conhecimento, organizada como GRAFO
    ├── Contexto/               o que o projeto É
    │   ├── Sobre.md            nó raiz — liga aos fluxos
    │   ├── Fluxos/             um .md por fluxo; nasce quando um fluxo é analisado
    │   ├── Arquitetura/        como foi projetado; decisão estrutural mora aqui
    │   └── Design/             só quando há front
    ├── Planejamento/           o que está sendo FEITO: <Epic>/<Feature>/<US>/Sobre.md
    │   ├── Manutencao/         todo nó tem o mesmo Sobre.md: estado, pai, Rumo
    │   └── Novos/
    ├── Fontes/                 apoio; Externas.md diz o que vive fora do repositório
    ├── Releases/               <versao>.md — índice do que subiu, com evidência
    └── Memoria/
        └── onde_paramos.md     única porta; só ponteiros para as US ativas
```

Dois eixos: o que o projeto **é** (`Contexto/`) e o que está sendo **feito** nele
(`Planejamento/`). Todo nó é um `Sobre.md` com `estado` no frontmatter, link para o pai e
uma seção **Rumo** — uma entrada por mudança de direção. Decisão mora no nó que a tomou:
a da US na US, a estrutural em `Arquitetura/`. Nada muda de pasta ao concluir: a US ganha
`estado: concluida`, a evidência, e uma linha em `Releases/`. **Link é aresta**: com
`--graphify` a base entra no grafo do código, e `graphify affected "<função>"` responde
que US e que código dependem dela.

O `Planejamento/README.md` gerado carrega a regra que se repete **antes de qualquer US** (o `AGENTS.md` só lembra que ela existe — regra mora onde dispara): mapear o que
a atividade toca, propor o time dela em camadas (`tl`, `po` · `dev-front`, `dev-back`,
`qa` · `scout`, mais `design`/`dba`/`sec`/`infra` quando a atividade pede), propor as
skills que ela vai repetir, e atualizar os agentes com o que esta atividade ensinou —
acrescenta, nunca reescreve.

## Onde a base vai parar — e por que nem sempre é `.marvin`

O script **procura uma base existente pelos marcadores** (`Memoria/`, `08_Memoria/` ou `.obsidian/`),
não pelo nome da pasta. A regra:

| Situação | Resultado |
|---|---|
| Projeto novo | cria **`.marvin/`** |
| Já existe base em `.docs/`, `Docs/` ou `docs/` | **reaproveita**, não duplica |
| Existe `Docs/` que **não** é base (documentação do produto) | cria `.marvin/` ao lado e avisa: *"convivendo com Docs/ do produto — intocado"* |

**O nome diz de quem é a pasta.** Na maioria dos repositórios em que a ferramenta roda —
código de cliente, de empregador, de time — esta base é *seu material de trabalho*, não
entregável do projeto. `.docs` genérico sugeria o contrário e convidava a ser commitada
junto com o produto. `.marvin` deixa explícito de onde ela veio e a quem serve.

`.docs` continua na lista de candidatos, então **projeto montado por versão anterior segue
funcionando sem migração** — a detecção é por marcador, não por nome. Se o `Docs/` do
projeto já é onde o conhecimento vive, fundir continua sendo melhor que separar: duas bases
que não se enxergam é o pior dos mundos.

**Consequência prática:** projetos migrados costumam ficar em `Docs/` e projetos novos em
`.marvin/`. Isso é o desenho, não inconsistência. Só renomeie se a pasta for **100%
ferramenta** — e, se renomear, **refaça a junction**, porque ela aponta para o caminho
antigo e fica órfã em silêncio:

```powershell
# PowerShell — remove SÓ o link, nunca o conteúdo
[System.IO.Directory]::Delete("$env:USERPROFILE\.claude\projects\<caminho>\memory", $false)
git mv Docs .marvin
New-Item -ItemType Junction -Path "$env:USERPROFILE\.claude\projects\<caminho>\memory" `
         -Target "$PWD\.marvin\Memoria"
```

Depois atualize as referências a `Docs/` no `AGENTS.md`, no adaptador da ferramenta, no
`retomar.md` e nas notas de memória.

**Uma base por árvore.** Instalar numa pasta sem base, abaixo de um pai que já tem base do Marvin, sai
com código 1 antes de escrever qualquer coisa e manda rodar a partir do pai (worktree continua instalando;
submódulo não; a sua pasta de usuário não conta).

## O que ele NÃO faz, de propósito

**Não escreve os agentes nem o conteúdo do `AGENTS.md`.** Isso exige conhecer as armadilhas
do projeto, e agente genérico é pior que agente nenhum. O `PROMPT.md` tem o prompt que
guia essa parte.

A diferença entre um agente que ajuda e um que atrapalha não é a descrição do papel — é a
armadilha concreta escrita dentro dele. `"você é um dev sênior de React"` não vale nada;
`` "`conta.saldo` é a abertura, não o saldo exibido" `` evita bug.

O mesmo vale para skill: o script cria a pasta e o guia, **nenhuma skill**.

## Agente, skill ou command?

O scaffold traz o discriminador escrito, porque errar aqui é comum:

|  | Onde o texto carrega | Quem usa |
|---|---|---|
| **Agente** | contexto **próprio e limpo** | spawnado, isolado |
| **Skill** | contexto **atual** | quem invoca |
| **Command** | contexto atual | **você** dispara |

> **Fato que o subagente precisa saber** → no `.md` do agente.
> **Procedimento que 2+ papéis executam** → skill.
> **Coisa que você dispara** → command.

**A pegadinha:** subagente nasce com contexto limpo. Não lê `AGENTS.md`, não lê o adaptador,
e não lê skill — a menos que tenha a tool `Skill` na lista dele. Então **repetir um fato
crítico dentro de cada agente que precisa dele não é descuido, é a única forma.** O que não
deve ser repetido é *procedimento*.

**Regra de custo:** skill nova só depois do procedimento ter rodado **duas vezes**. A
descrição de toda skill carrega em toda sessão — trinta skills viram o problema que a skill
deveria resolver.

## Ferramentas

| Flag | Gera | Confiança |
|---|---|---|
| `codex`, `opencode` | nada — leem `AGENTS.md` nativamente | alta |
| `claude` | `CLAUDE.md` + `/retomar` | alta |
| `copilot` | `.github/copilot-instructions.md` | alta |
| `cursor` | `.cursor/rules/projeto.mdc` | **média** |
| `aider` | `CONVENTIONS.md` | **média** |
| `zed` | `AGENT.md` | **baixa** |

O agente do GitHub Copilot também lê `AGENTS.md` em qualquer lugar do repositório, mas o
chat e o completion não — por isso o ponteiro é gerado assim mesmo.

Os de confiança média/baixa saem com aviso no topo mandando conferir a convenção atual.
**Adaptador que não carrega falha em silêncio** — pior que adaptador ausente.

Rodar de novo com outra lista **acrescenta** o que falta; nada é removido.

### Ferramentas opcionais — o registro `.marvin/ferramentas.md`

Algumas ferramentas não são adaptador: são coisas que o projeto *escolhe* usar. O marvin
detecta no PATH (o `playwright` e o `impeccable` são oferecidos pelo front num `package.json`, e o `watch` pelo plugin dele no Claude Code, não pelo
PATH). **`graphify` e `ecc` são obrigatórios** (custo): o registro novo nasce `sim`
sem perguntar e o marvin instala o que a máquina não tem (falha vira aviso, nunca aborta);
um `não` escrito ali é respeitado, com aviso de que o padrão é obrigatório. O `ponytail`
é opcional (a US-68 mediu +22% de custo sem ganho no `dev-back`). As outras perguntam **uma vez** (só com terminal —
sem ele registram `não` e avisam). A resposta vai para `.marvin/ferramentas.md` e as
próximas execuções leem o registro em vez de perguntar — um `não` escrito ali nunca é
sobrescrito. `--use=<ferramenta>` flipa para `sim`; `--no-questions` registra `não` nas
que perguntam, mesmo com terminal. Uma lista com vírgula liga várias de uma vez
(`marvin --use=graphify,ponytail`).

| Ferramenta | O que produz | Alcance |
|---|---|---|
| `graphify` | `graphify-out/graph.json` — o grafo de código, ver [abaixo](#--graphify--consulta-sem-hook) | **qualquer agente** lê o JSON/markdown; só o hook é do Claude, e ele não é instalado |
| `ponytail` | escada de simplicidade para quem *implementa* — seção `## Ferramentas` no `AGENTS.md` (confiança **baixa**: instalado e lido, não medido) e tabela de papéis no `.claude/agents/README.md` (dev sim; `tl`/`po`/`scout` não) | plugin com hooks no **Claude Code, Codex e Copilot CLI** (cada um com o seu install; o marvin detecta só o do Claude, distinguindo *instalado* — `~/.claude/plugins/installed_plugins.json` — de *ativo* — `~/.claude/.ponytail-active`); no Cursor, os hooks (`~/.cursor/hooks.json`) ou o arquivo de regra, nenhum gerado; o resto copia o arquivo de regra do repositório do ponytail |
| `playwright` | seção `## Ferramentas` no `AGENTS.md` com a regra "US que toca tela só fecha com evidência do Playwright" (roteiro do fluxo + screenshot ou `playwright-cli snapshot`); confiança **baixa**: não medido | oferecido só quando um `package.json` (raiz ou sub-repo, profundidade ≤ 3) tem front web; a instalação não é detectada; cobre só web/PWA — não React Native/Expo sem `react-dom`, nem Flutter |
| `impeccable` | com `--use=impeccable`, uma seção curta `## Ferramentas` num `AGENTS.md` **gerado** (confiança **baixa**: não medido; *live* e *Apply* fora; `PRODUCT.md` e `DESIGN.md` seguem do humano; não manda nenhum agente usá-lo); um `AGENTS.md` existente só recebe aviso no passo 10 | oferecido só quando um `package.json` (raiz ou sub-repo, profundidade ≤ 3) tem front, e o marvin **nunca instala nem copia**: a oferta é `npx impeccable install`. Detecta o `SKILL.md` em `skills/impeccable/` sob `.claude/`, `.agents/` ou `.github/` (projeto), ou em `~/.claude/skills/impeccable/` ou plugin `impeccable@…` no escopo de usuário (global); `~/.impeccable/` não conta. Não cobre Flutter |
| `watch` | com `--use=watch`, um parágrafo curto `## Ferramentas` num `AGENTS.md` **gerado** ("para analisar vídeo use o `watch`; a ordem dos motores está no registro"; confiança **baixa**: não medido); um `AGENTS.md` existente só recebe aviso no passo 10. A ordem dos motores (local; depois Google; os que existirem; vídeo privado só no local) é uma célula da linha do registro, sua para editar | **só Claude Code**: oferecido só quando `~/.claude/plugins/installed_plugins.json` tem um plugin `watch@…` (escopo de usuário, ou deste projeto). O marvin nunca instala nem configura, nem toca em `~/.config/watch` |

*Alcance* é a coluna que importa: diz quem consegue consumir o que a ferramenta produz.
Ferramenta cuja saída só um agente lê é decisão, não padrão.

### Disponibilidade de IA — configuração inicial local

Na **2.0.0**, a atividade orienta papéis, skills e escolhas elegíveis de modelo/esforço;
o papel deixa de prescrever fornecedor. Declarações de disponibilidade e glossário
apoiam essa decisão sem transformar o Marvin em motor de inferência.

Com terminal, o Marvin pergunta qual ferramenta executa a sessão, quais IAs você tem,
como acessa cada uma e se já estão configuradas nessa ferramenta. Foco inicial de
estudo: Claude, Codex/OpenAI, MiniMax, DeepSeek, Gemini, Grok e Jev; novas inclusões
dependem do humano. Uma opção capaz pode assumir vários papéis.

As declarações ficam em `<vault>/.local/disponibilidade.json`, excluído por um
`.gitignore` local mesmo com `--no-git`. Nenhuma credencial, autenticação ou chamada
de inferência. Escolhas existentes nunca são sobrescritas; edite esse JSON local
para alterá-las e reconfirme acesso antes de usar. Configuração declarada não prova
execução. Inventário ausente significa **não informado**, não ausência de acesso.
Sem terminal ou com `--no-questions`, as perguntas ficam pendentes; para scripts:

```bash
marvin --tools=codex --executor=codex --ai=codex:subscription:yes
marvin --tools=opencode --executor=opencode --ai=deepseek:api:yes --ai=minimax:api:unknown
```

`--executor` declara a ferramenta da sessão; `--tools` gera adaptadores. Nenhum dos
dois conecta provedores. Acessos: `subscription`, `api`, `local`, `unknown`;
configuração: `yes`, `no`, `unknown`. `--ai=none` declara nenhum acesso. Dry-run
nunca pergunta sobre IA nem grava escolhas; declarações por flags aparecem no plano.
Entradas inválidas falham antes de qualquer escrita.

O `Contexto/IA.md` gerado (`IA.md` no vault antigo) guarda procedimento do glossário,
referências datadas e política: atividade/domínio → papéis → skills → capacidades →
modelo/ferramenta/esforço elegíveis. É consultado por ponteiro, sem carregar todo o
catálogo em cada sessão. Não promete fornecedor fixo, migração automática por quota
ou economia medida. Jev decide entre opções estruturadas; acesso ao texto da MiniMax
não comprova acesso à geração de vídeo.

## Diagnóstico

Além de criar, ele aponta problemas que passam despercebidos:

- **Stack real por diretório** — não confia em nome de pasta
- **Diretório que parece serviço mas está vazio** — evita criar agente para código inexistente
- **Lixo na raiz** — arquivo de nome estranho é comando de shell mal-formado, não conteúdo
- **Arquivo vazio rastreado no git** — quase sempre lixo que entrou num `git add -A`
- **Contexto fixo** — conta agentes, skills e commands por nível e estima quantos tokens
  a `description` de cada um custa em **toda** sessão. Nível global pesado é pago em todo
  projeto, usando ou não. Também avisa quando há mais de 2 níveis com agentes — o mais
  específico vence em silêncio
- **Comandos canônicos** — lê instalar/testar/build do manifesto (`package.json`,
  `pyproject`, `go.mod`, `Cargo.toml`, `*.csproj`, `pubspec.yaml`, `Makefile`) e tira o
  **gerenciador do lockfile**. Agente que adivinha roda `npm install` num projeto pnpm
- **O que carrega em toda sessão** — `AGENTS.md`, o adaptador (`CLAUDE.md`) e a nota de
  memória, cada um medido e somados. Medido em três projetos reais, o `AGENTS.md` pesava
  mais que a nota em todos — a versão anterior media só a nota. Acima de ~6 KB na nota, ou
  ~6000 tokens nos três, o aviso vem **com destino**: como um fluxo funciona vai para
  `Contexto/Fluxos/`, o estado de uma US vai para o `Sobre.md` dela, o relato do que foi
  feito já está no `git log`. O `--check` imprime a mesma conta
- **Artefatos de orquestrador antigo** — só aparece se detectar

### O painel — `marvin --status --html`

`--status` é a régua em texto. `--html` escreve a mesma medida como página,
`.marvin/.status/index.html` — arquivo único, sem lib, sem rede, abre em `file://` (o hook
de SessionStart regenera a cada sessão aberta). De cima para baixo, na ordem em que você
precisa:

1. **Corrigir** — toda inconsistência que o status achou, cada uma com link para o arquivo.
   Se não há nada, uma linha verde. É o motivo de abrir a página.
2. **Quatro cards** — contexto fixo, US ativas, US concluídas, equivalente na API — cada
   um com o delta desde o commit anterior. São links para a seção abaixo.
3. **Em andamento** — as US da nota com badge de estado e o último Rumo.
4. **Tendência** — um gráfico, uma aba por métrica (contexto fixo, US, idade do grafo,
   custo); um ponto por commit, do `historico.jsonl`.
5. **Tokens** — por dia e por modelo, lidos das transcrições do Claude Code do projeto, com
   custo por turno e por dia ao lado do total.
6. **Planejamento** — a árvore inteira, Epic › Feature › US, em nós que abrem e fecham
   (abertos onde há algo ativo). Cada nó mostra o estado, o último Rumo, um link que abre o
   `Sobre.md` em outra aba, e **◎**, que abre a rede e foca aquele nó.
7. **A rede** — a base como grafo (Epic → Feature → US → fluxos → o código que tocam),
   colapsada por padrão. Clique num nó: ele ganha um anel, os vizinhos ficam acesos, o resto
   apaga; clique no fundo para limpar. Duplo clique abre o arquivo em outra aba.

Tudo acima é a primeira aba, **painel**. A segunda, **visão do dono**, é a mesma medida em
palavras, sem código de US na tela (o código só aparece na dica ao passar o mouse): um
resumo com barra por estado, o que está em andamento, a fila na ordem em que o `--status`
imprime as ilhas, **o que depende de você** — as ❓ abertas de cada US não concluída — e um
bloco por épico com barra de progresso, só as US abertas por feature (as concluídas só contadas;
a dica ao passar o mouse traz o "Pronto quando"), filtro por estado e busca no texto e, havendo
`repos/`, a `main` de cada repo e as outras branches locais. O único recurso externo é a folha de estilo do Google Fonts; sem rede, vale a fonte do sistema.

A página é *derivada*: lê os nós, nunca escreve neles. Para mudar um nó, edite o `Sobre.md`
dele (o link faz isso) — o próximo `--status --html` reflete.

Claro e escuro seguem o sistema; o botão `tema` fixa um (fica no `localStorage`).
Os parâmetros visuais (neutros quentes, rótulos de UI em mono, números tabulares, a grade de
.5rem nos painéis) foram lidos da folha de estilo do animejs.com e traduzidos para a paleta do
Marvin — nenhuma fonte, asset ou requisição sai do arquivo. A mãozinha pixel art andando no
cabeçalho é o Thing, desenhada em rects de SVG; `prefers-reduced-motion` desliga.

**Sobre o card de custo.** Os tokens são *medidos*: todo bloco `usage` de toda mensagem do
assistente em `~/.claude/projects/<slug>/*.jsonl`. O valor em dólar é o que esses tokens
**custariam na tabela da API** (tabela datada dentro do script; cache read ≈ 0,1×, cache
write ≈ 1,25×). Num plano fixo (Max) o gasto real é a mensalidade — o card diz quanto de API
essa mensalidade está rendendo, não o que você pagou. Cache read costuma ser ~⅔ disso: cada
turno relê o contexto inteiro.

### O painel vivo — `marvin --painel`

```bash
marvin --painel                 # imprime http://127.0.0.1:<porta>/ e serve até Ctrl+C
marvin --painel --porta=8123    # outra porta (0 = uma livre)
```

Uma tela web, só leitura, do mesmo cálculo que o `--status` imprime: quadro por estado, épicos
e features, alertas e uma página por US com o grafo em volta do *Código tocado*. Atualiza sozinho
quando uma nota, um commit ou o grafo muda. Escuta só em 127.0.0.1, recusa outro nome de `Host`
e outra origem, e não grava nada. A porta é fixa pelo nome da pasta do projeto; ocupada, ele diz
por quem e sai, sem trocar sozinho. Não há senha: quem está na mesma máquina consegue ler.

Abre no **Início** (o que está andando, o que espera por você, as etapas de cada US aberta). O
**Escritório** desenha o time como um escritório: uma mesa por papel, em três vistas (esperando
você, trabalhando agora, onde cada US parou), com os registros do dia e as skills do projeto.
Ninguém aparece fazendo o que os registros ou as notas não provam. Personagens e móveis são do
[Habblaud](https://github.com/marmottajr/habblaud), de Márcio Junior, licença MIT, levados dentro
do `marvin.mjs` com o texto da licença.

As outras telas são **Quadro** (uma coluna por estado aberto; concluídas e canceladas juntas na
última), **Alertas**, uma página por US e **Esperando
você** (as US que só andam com uma resposta ou ação sua). O link de uma US abre uma gaveta lateral
em qualquer tela.

**Roadmap** é uma linha do tempo por US ou por épico: barra cheia é data real (git e notas),
tracejada é previsão pelo tempo que levaram as US que o git viu serem concluídas, encadeada pelo que
cada uma precisa (`depende`, ou a US citada em `espera`); com menos de 10 delas mostra a ordem e
nenhuma data. Data que não é de conclusão nunca é chamada assim. A lista de épicos, com cada épico e
suas features, abre pelo Início.

**Equipe** mostra os cargos, quem chama quem, as etapas que cada papel tem pela frente ou já fez, e
as skills; **IAs** mostra o provedor pai, os auxiliares, o modelo de cada degrau e os modelos do
projeto; **Contexto fixo** (o anel do trilho, ou o pé da página no celular) lista o que entra em toda
sessão e quanto do teto isso ocupa.

**Custos** mostra o que os registros custaram nos últimos 7, 30 ou 90 dias: o gasto por dia, as
quatro partes da conta, onde dá para cortar e a divisão por modelo, papel e US. É a mesma estimativa
a preço de API de cima, medida quando a tela é aberta (a primeira vez leva alguns segundos) e nunca
gravada em disco.

**Cérebro** mostra o projeto como um céu: cada núcleo é um épico ou uma área, cada estrela uma US,
uma nota ou uma função, e clicar numa delas deixa só o que se liga a ela. A lista ao lado faz pelo
teclado o mesmo que o clique. Entram as ligações escritas nas notas, o código que cada US toca e as
chamadas entre funções do grafo do graphify (sem grafo, só os arquivos que as US tocam). Ficam de
fora a lista automática “Outras US no mesmo código”, o que o git ignora (salvo quando a base
inteira está fora do git) e, em projeto grande, o que passa do limite da tela, com os cortes escritos no pé. Nota de fora da base (README,
`docs/`) é relida ao abrir a tela ou quando algo da base muda, não na hora.

No topo do quadro, a linha **Atividade** diz quantos estão trabalhando; aberta, mostra quem trabalhou hoje e quem está trabalhando agora: a sessão
principal, os subagentes e os agentes de workflow, cada um com papel, ação atual, US quando dá para
saber, início, fim e duração. Lê os registros do Claude Code deste projeto
(`~/.claude/projects/<este projeto>`), só enquanto o painel está sendo olhado, e não grava nada.
A Atividade não leva pedido, resposta, comando, nome de arquivo, id de sessão nem custo; um nome de
agente que não é do time deste projeto aparece como `outro`. "trabalhando" exige um registro com
menos de 2 minutos; sem prova de que o agente terminou, a tela diz há quanto tempo está sem sinal.
Sessões abertas em worktree ou subpasta, e outras ferramentas, não aparecem. À parte, `/api/custos`
serve o custo estimado desses registros (por dia, modelo, papel e US), medido só quando pedido,
para a tela Custos; a Equipe tira dele quantas vezes cada skill rodou e quantas chamadas saíram da
sessão principal.

## Flags

<details>
<summary><b>Todas as flags, e o que cada uma faz</b></summary>

```
--tools=<lista>   adaptadores a gerar. default: claude
                  válidos: claude, codex, copilot, cursor, aider, zed, opencode
                  rodar de novo com outra lista ACRESCENTA o que falta
--check           diagnostica a montagem da memória e sai com código != 0 se ela
                  estiver quebrada. Não escreve nada. Rode depois de mover a pasta
--dry-run         mostra tudo o que faria, sem escrever
--status          dashboard, só leitura: US ativas com o último Rumo, progresso por Epic,
                  última release, a conta do contexto fixo, idade do grafo. Sai != 0 quando
                  a nota e os nós discordam. Rode ao abrir a sessão. Avisa também, sem
                  mudar o código de saída, de link .md quebrado, US concluída sem
                  Evidência, id de US repetido e item por preencher
   --curto        só US ativas e avisos, sem cabeçalho, sempre sai 0 — é o que o hook
                  SessionStart que o scaffold escreve em .claude/settings.json roda;
                  avisa também quando o contexto fixo passa do teto ou a nota vira relatório
   --html         escreve também .marvin/.status/index.html — a base desenhada como rede
                  (Epic → Feature → US → fluxos → o código que tocam, colorida por estado;
                  layout de força inline, sem lib) — e grava um ponto por commit
                  em historico.jsonl: a tendência do contexto fixo, das US, da idade do grafo.
                  Os dois leem as transcrições do Claude Code do projeto e mostram os tokens
                  de fato GASTOS, por modelo — medido — mais o custo estimado (tabela de
                  preços datada) e quanto de cada turno é o contexto fixo
--us <caminho>    abre uma US: Novos|Manutencao/<Epic>/<Feature>/<US>. Cria a cadeia de
                  Sobre.md que falta e põe o ponteiro na nota
   --refinada     a US nasce `estado: refinada` — refinada, na fila, FORA da nota. O /refinar
                  usa; o --status agrupa as refinadas em ilhas por arquivo
   --anotada      a US nasce `estado: anotada` — um arquivo por anotação, FORA da nota e
                  FORA da fila. O --status conta, o --html lista. Não combina com
                  --refinada/--ativa/--pausar
   --pausar "<e>" numa US existente: `estado: pausada`, `espera: <e>` e `desde: hoje` no
                  frontmatter, mais uma linha no Rumo. Mesma espera = não escreve nada;
                  outra espera = troca só o `espera:`. Nunca cria a US
   --ativa        o caminho de volta: `estado: ativa`, sem espera/desde, linha no Rumo
--painel          sobe o painel vivo deste projeto em 127.0.0.1, só leitura, até Ctrl+C;
                  inclui quem está trabalhando agora, pelos registros do Claude Code do projeto
   --porta=<n>    outra porta (0 = uma livre); a padrão é fixa pelo nome da pasta do projeto
--higiene         portão só leitura para CI ou hook: sai 1, com uma linha por achado
                  (`arquivo:linha: motivo — o que fazer`), quando a nota lista US concluída
                  ou cancelada, aponta arquivo que não existe, mantém o `_(uma frase)_` ou
                  há US ativa fora da nota. Termina sempre com `marvin higiene: N
                  problema(s)`. Layout antigo e sem .marvin: avisa e sai 0
--higiene-hook    opt-in: registra `hook de higiene: ligado` no .marvin/ferramentas.md e instala o
                  .git/hooks/pre-push, que roda o `--higiene` e só bloqueia o push quando o portão
                  reprovou (saída 1 mais a linha `marvin higiene: N problema(s)`, N > 0); qualquer
                  outra falha (sem node, marvin antigo, crash) avisa e deixa o push passar.
                  `MARVIN_SKIP_HIGIENE=1` pula uma vez; o portão lê a árvore de trabalho, não o que
                  vai no push. Nunca sobrescreve um pre-push que já existe (imprime a linha para
                  colar); com `core.hooksPath` (husky) ou numa worktree não escreve nada
--no-higiene-hook tira essa linha; o arquivo do hook fica (sem a linha ele sai 0 sozinho)
--prontas         só leitura: as US refinadas que já podem começar (sem dependência aberta),
                  as que esperam exatamente uma US, as que esperam 2 ou mais e as
                  dependências inválidas (id inexistente, ciclo). Lê `**Depende de:** US-1, US-2`
                  ou o texto livre ("Depende da US-108", "Espera a US-76")
--worktrees       só leitura: as worktrees do git menos a principal — seguras para remover
                  (limpas e já no HEAD da principal; imprime o `git worktree remove`), com
                  alterações não commitadas, ou limpas com commits fora do HEAD. Travadas,
                  ausentes do disco (prunable), a atual, as com arquivos ignorados e as de caminho
                  com caractere especial vão à parte, sem comando. Não remove nada. Imprime cada
                  uma ao classificá-la e depois o grupo "ramos já juntados (N)": os ramos locais
                  já juntados na principal, cada um com o seu `git branch -d "<ramo>"` (no máximo
                  20, depois "e mais N"; nunca o atual, o principal nem o de uma worktree, nunca
                  -D, nunca remoto). O `--status --curto` lembra dele a partir de 10 worktrees
                  ou 20 ramos juntados
--fechar          só leitura: o que mudou no git (não commitado + commits de hoje) e NÃO
                  está no "Código tocado" de nenhuma US ativa — o mapa está incompleto ou o
                  trabalho vazou. O /fechar roda
--release <v>     fecha o ciclo: toda US com estado: concluida que não está em nenhum
                  Releases/*.md entra em Releases/<v>.md (Evidência obrigatória) e sai
                  da nota. Sem tag, sem commit — imprime o git tag para você rodar
--migrar          layout antigo (08_Memoria/, 10_Decisoes/) → layout por grafo. Faz backup,
                  move, reescreve caminhos; o que exige julgamento é listado no fim
--regenerar       refaz os comandos gerados, Planejamento/README.md, o glossário da equipe
                  e agents/README.md pelo template atual: backup em 99_Backup (conferido
                  byte a byte) antes, depois recria; lista as linhas suas que o texto novo
                  não tem. Combine com --dry-run para ver o plano
--clean-legacy    remove artefatos de orquestrador antigo
--no-git          não roda git init nem gera .gitignore
--graphify        gera o grafo de código para consulta estrutural (requer o graphify no PATH)
                  indexa sub-repos ignorados separadamente, para um monorepo não
                  acabar com um grafo sem nenhum código do produto dentro
--graphify-label  nomeia as comunidades com a CLI `claude` do PATH. Fora do padrão:
                  uma chamada por vez, então custa minutos e cota
--graphify-rebuild  refaz um grafo que já existe (o padrão nunca sobrescreve)
--graphify-git-hook  força o .git/hooks/post-commit que atualiza o grafo. Já é instalado por
                  padrão quando o graphify está em uso e o projeto é um repositório git; a
                  flag também desfaz um opt-out registrado. Nunca sobrescreve um post-commit
                  que já existe, salvo um antigo que o próprio Marvin escreveu, reescrito
                  para rodar também o --graph-docs. Com `core.hooksPath` (husky) o git ignora
                  .git/hooks: o marvin não escreve lá, avisa e imprime a linha para colar
--no-graph-hook   não instala esse hook e registra `hook do grafo: desligado` no
                  .marvin/ferramentas.md, para as rodadas seguintes não religarem
--graph-docs      devolve a base de conhecimento ao graphify-out/graph.json e sai
                  (o que o hook roda depois do `graphify update .`); respeita --dry-run
--use=<ferramenta>  registra `sim` para uma ferramenta opcional sem perguntar (alias: --usar=)
--ecc [<id>[,<id>]]  catálogo ECC sob demanda: sem id, lista só leitura o que a stack sugere
                  (model · effort, copiado ou não, `ecc fora:`); com id (ou --ecc=<id>), copia esse
                  agente/skill para .claude/ (o que já existe nunca é tocado) e sai sem montar mais
                  nada. Respeita --dry-run; sem catálogo = aviso, sai 0
--ecc --remover <id>[,<id>] | --todos  remove cópias feitas do ECC (sem backup: o catálogo as
                  recria) e anota o id em `ecc fora:`. Cópia diferente do catálogo é listada e
                  mantida (editada, antiga, ou skill do projeto com nome igual ao de uma do catálogo); só
                  --forcar COM id nomeado a remove (--todos nunca força). A que tem symlink (nela ou
                  acima), ilegível, ou não é do ECC, nunca é removida. Respeita --dry-run
--install         aceita, já não é necessária: graphify e o catálogo ECC se instalam sozinhos
                  quando faltam (ECC no escopo do projeto; graphify via uv, do perfil do usuário).
                  Instala também o ponytail, mas só onde o registro diz `sim`.
                  Falha vira aviso e sai 0
--no-questions    registra `não` para toda ferramenta OPCIONAL (playwright, impeccable, watch), mesmo com terminal
--help, -h        uso; sai sem escrever nada
```

### Os três gatilhos

Regra que mora num arquivo depende de alguém lembrar. Quatro comandos a disparam:

| Quando | Comando | O que faz |
|---|---|---|
| abrir a sessão | hook SessionStart → `marvin --status --curto --html` (regera o dashboard também), depois `/retomar` | lê a nota, segue os ponteiros, confere contra o `git log`; depois oferece **duas portas**: desenvolver a ilha da vez, ou refinar |
| refinar | `/refinar` → `marvin --us <caminho> --refinada` | `tl` + `po` transformam anotação em US com *Pronto quando* e *Código tocado*, nascida `refinada`: na fila, fora da nota. Sem código |
| começar trabalho | `/us <caminho>` → `marvin --us` | cria a cadeia de `Sobre.md` e o ponteiro; o agente mapeia, propõe o time e as skills |
| rodada autônoma | `/continuar`, num chat novo, disparado pelo dono | pega a primeira US da nota que não está travada, executa até o *Pronto quando* ou até travar, e registra no Rumo o que decidiu sozinho. Sem commit; o dono valida pelo diff |
| lançar | `marvin --release <v>` | escreve `Releases/<v>.md` a partir das US concluídas e as tira da nota |
| fechar | `/fechar` | entrada no Rumo por US tocada, nota reescrita como ponteiros, agentes atualizados em camadas, `--status`, e se é hora de chat novo |

`/retomar` e `/fechar` são o par; o `--status` é a régua entre os dois.

**Ilhas.** O `--status` agrupa as US refinadas e ativas pelo arquivo que compartilham no
*Código tocado*: uma ilha é o que uma sessão de desenvolvimento ataca em sequência, sem trocar
de arquivo no meio. Arquivo tocado por 3+ US é *núcleo* e sai do agrupamento (senão engole tudo
numa ilha só) — leva `tl` no diff, sempre. Uma ilha por vez, uma sessão de desenvolvimento por
vez: ilha ordena, não paraleliza. Nasceu de um projeto real que tentou "um time, uma branch, um
worktree por ilha" e desfez no mesmo dia — três arquivos de estado à mão divergiram antes de a
primeira ilha rodar.

**O carimbo de versão.** `.marvin/ferramentas.md` carrega `marvin_montado:` (escrito uma vez) e
`marvin:` (a última passada). Base montada por versão antiga ganha uma linha ao abrir a sessão —
*base montada com 1.5.0, este é 1.8.0* — e o passo 10 diz o que entrou desde então. Base carimbada por um marvin *mais novo* nunca é rebaixada: a
passada avisa para atualizar. Essa guarda só vale da versão nova em diante — um marvin antigo já
instalado continua rebaixando o carimbo até ser atualizado.

### O grafo trabalhando a favor

Medido em quatro projetos reais: em 23.745 turnos de agente o grafo foi consultado **duas**
vezes — as duas em teste. "Consulta, nunca hook" tinha virado "nunca": pergunta estrutural não
aparece como pergunta na hora de trabalhar. Então o script pergunta, nos momentos que ele já controla:

| Quando | O que o grafo responde |
|---|---|
| `marvin --us` (segunda rodada, com *Código tocado* preenchido) | **Impacto** — quem depende do que a US toca (2 níveis) e que outras US passam pelo mesmo código. Escrito na US como seção derivada |
| `marvin --status` | **Colisão** — duas US ativas na mesma função, ou uma tocando código que depende do que a outra toca. **Dispersão** — US em 4+ comunidades |
| `marvin --fechar` | **Deriva** — código que mudou hoje e não está no *Código tocado* de nenhuma US ativa; cobre a raiz e cada sub-repo em `repos/<x>` |

Tudo determinístico, zero LLM. O graphify fez a extração; o marvin liga a resposta ao nó.

### Depois de mover ou renomear a pasta do projeto

A junction sobrevive ao destino. Mova ou renomeie o projeto e ela continua apontando para
o caminho antigo, enquanto o agente cria um **diretório real e vazio** no caminho novo.
Nada avisa: o agente escreve memória, e nada daquilo chega ao repositório.

```bash
marvin --check
```

Só lê, e o código de saída é a mensagem — serve em hook, em CI ou em alias de shell. Ele
também lista junctions órfãs deixadas por projetos que mudaram de lugar. Para consertar,
rode o `marvin` normal: diretório vazio ocupando o lugar do link é removido e a junction
recriada. Se houver notas dentro, elas são copiadas e conferidas antes — nunca apagadas
sem a contagem bater.

**Experimente antes.** O script escreve no seu repositório *e* cria uma junction em
`~/.claude/projects/`, fora dele. O `--dry-run` lista cada operação — cada pasta, cada
arquivo, a junction e o `git init` — e não escreve nada:

```bash
node /caminho/para/marvin/marvin.mjs --dry-run
```

Toda chamada que muda o disco passa por um shim único, então escrita que escapasse do
`--dry-run` seria bug, não lacuna. Dry-run que mente é pior que dry-run nenhum.

Os nomes antigos em português (`--ferramentas=`, `--limpar-legado`, `--sem-git`) continuam
valendo como alias. Renomear flag sem alias quebraria quem já tem script montado — que é
exatamente o problema que o script passou a tratar.

</details>

## Upgrade de um projeto já montado

Todo bloco de escrita é guardado por `if (!fs.existsSync(...))` — é o que torna o script
idempotente. O efeito colateral: **arquivo que já existe fica congelado na versão que o
criou.** Quem montou o projeto em julho e roda a versão de agosto não recebe nada, porque
o script diz "já existe" e segue.

Rodar de novo agora confere, em cada arquivo que ele gera mas não sobrescreve, se os
blocos que versões novas acrescentaram estão lá — e **avisa os que faltam**. Ele não
reescreve nada: o arquivo é seu e pode ter sido editado de propósito.

Não existe arquivo de versão. A checagem lê o conteúdo real, porque um número de versão
gravado seria mais um artefato derivado — e artefato derivado envelhece em silêncio.

## `--graphify` — consulta, sem hook

Opcional e nunca dependência. Gera `graphify-out/graph.json` com
[graphify](https://github.com/Graphify-Labs/graphify) para responder pergunta
**estrutural**: o que chama o quê, hierarquia de tipo, dependência entre pacotes. É
onde o grafo ganha do `grep` — que te dá o nome, mas não a relação.

Sem ele no PATH o passo avisa e pula, sem alterar mais nada.

<details>
<summary><b>Como o grafo é montado, o que ele responde, e por que não tem hook</b></summary>

**A base de conhecimento entra no mesmo grafo.** O graphify só indexa `.md` por LLM
(medido: 93 K tokens para três arquivos minúsculos, não determinístico, e ele mesmo
descartou a aresta doc→código como "out-of-scope"). Então o marvin escreve o lado dos docs
por regex — link relativo vira `references`, `pai:` vira `child_of`, o caminho em crase
sob *Código tocado* vira `touches` no nó de código — e anexa direto no `graph.json`, antes
do relatório. Zero LLM, zero custo, o mesmo resultado a cada run; função que não existe
mais vira aviso, nunca nó fantasma. O ganho é a pergunta que ninguém respondia antes:
`graphify affected "calcularEstorno"` → a US que a toca e o código que a chama.

### Vale a pena para você?

Só se você faz pergunta **estrutural** com frequência — "quem chama isso", "o que quebra se
eu mudar esta interface", "quais pacotes dependem de quais". Se as suas perguntas são "onde
está X" ou "que arquivo tem Y", `grep` e `glob` são mais baratos e nunca estão velhos. Veja
os números medidos no fim desta seção antes de decidir.

### Como instalar e usar

É uma ferramenta Python, então instala por fora do npm. Qualquer um dos dois serve:

```bash
uv tool install graphifyy
```

```bash
pipx install graphifyy
```

Confirme que está no PATH — se isto falhar, o passo `--graphify` vai pular:

```bash
graphify --version
```

Depois gere o grafo, da raiz do projeto:

```bash
npx marvin-kb --graphify
```

Faça as perguntas estruturais:

```bash
graphify query "o que chama o serviço de pagamento"
```

### O que ele gera

Uma flag roda o ciclo inteiro, e tudo é AST local — sem chave de API, sem custo:

```
graphify-out/
├── graph.json        o grafo — é o que o `graphify query` lê
├── graph.html        abre em qualquer browser, sem servidor
├── GRAPH_REPORT.md   comunidades, hubs, frescor
└── repos/            uma extração por sub-repo (só em monorepo)
```

**Monorepo é o motivo de isso ser mais de um comando.** Sub-repositórios costumam estar no
`.gitignore` da raiz, porque cada um é versionado por conta própria. O graphify respeita o
`.gitignore`, então extrair só da raiz indexa tudo *menos* o seu código. Medido num monorepo
de quatro sub-repos: 2.783 dos 2.854 nós vinham de `.claude/` e **nenhum** do produto — e
nada no caminho avisava. O Marvin acha os sub-repos que a raiz ignora, indexa cada um e
mescla tudo num grafo só. Ele olha dois níveis abaixo, então uma pasta-mãe com `repos/<x>`
também funciona, e grava um `.graphifyignore` que deixa `.agents/` (espelho do `.claude/`)
fora da extração. O caminho no "Código tocado" de uma US pode ter o prefixo do repo
(`repos/web/src/a.ts`) ou não: sem ele, vale o único repo que tem o arquivo, e arquivo
presente em dois é avisado como ambíguo e não liga a nenhum.

Nomear as comunidades é a única parte que exige LLM, então por padrão elas ficam
`Community 0`, `Community 1`. Duas flags cobrem o resto:

| flag | o que faz |
|---|---|
| `--graphify-label` | nomeia as comunidades com a CLI `claude` do seu PATH — sem chave de API, mas o graphify limita a uma chamada por vez, então custa minutos e cota |
| `--graphify-rebuild` | refaz um grafo que já existe. O padrão nunca sobrescreve |

Num monorepo, **`graphify update .` é o comando errado de atualização** — ele re-extrai só a
raiz e joga fora os sub-repos. O Marvin escreve esse aviso no `CLAUDE.md` gerado, nomeando os
sub-repos, para o agente não destruir o grafo seguindo a instrução do próprio graphify. O
comando certo é `marvin --graphify --graphify-rebuild`.

**Versionando o derivado.** Por padrão `graphify-out/` (e `.marvin/.status/`, do
`--status --html`) vão para o `.gitignore`. Se você quer no git, rode
`marvin --track=grafo,status` (`--untrack=` desfaz). A escolha fica registrada como
`versiona: grafo=sim, status=não` no cabeçalho de `.marvin/ferramentas.md` e é lida nas
passadas seguintes; a flag vence o registro, e sem nenhum dos dois o Marvin continua
ignorando e diz que assumiu. Com `sim`, ele nunca acrescenta a linha — e se ela já está no
`.gitignore`, avisa para você remover, mas não edita o arquivo por você.

### Atualizando sozinho

O grafo envelhece a cada commit e nunca avisa. Com o graphify em uso e o projeto num repositório
git, o `marvin` simples fecha essa lacuna escrevendo um `post-commit` que atualiza em segundo
plano, então o `git commit` volta na hora. Vem ligado por padrão (já se mediu grafo 11 dias
atrasado); projeto montado antes recebe no `marvin` seguinte, com uma linha.

**Não** é o `graphify hook install`. Aquele reconstrói a *raiz* do repositório onde foi
instalado — que num monorepo é exatamente o caminho que apaga os sub-repos do grafo. Ele
automatizaria o bug. O hook do Marvin roda o refresh que serve ao projeto: `graphify update . &&
marvin --graph-docs` em repositório único (o update apaga os nós da base; o `--graph-docs` os
devolve), o ciclo inteiro em monorepo. Se o Marvin rodou do cache do npx, o hook chama
`npx --no-install marvin-kb`, que só funciona com o pacote instalado; senão falha no log, em
silêncio.

Três coisas para saber:

- **Nunca sobrescreve um `post-commit` que já existe** — esse arquivo costuma guardar o lint,
  o changelog ou o CI de alguém. Se já houver um, o Marvin imprime a linha para você
  acrescentar à mão e não toca em nada. Em git worktree (`.git` é arquivo) ele pula o hook.
- **Não é versionado.** Hook mora em `.git/`, então é por clone e não chega ao time; cada clone
  o recebe no próprio `marvin`.
- **Para desligar:** `marvin --no-graph-hook` não instala e escreve a linha
  `hook do grafo: desligado` no `.marvin/ferramentas.md`; o `marvin` seguinte lê e não religa
  (e o `--status` deixa de acusar o hook ausente). Para religar: `marvin --graphify-git-hook`,
  que remove essa linha. `MARVIN_SKIP_GRAPH_HOOK=1 git commit …` pula uma vez; apagar só o
  arquivo faz o próximo `marvin` escrevê-lo de novo.

Esse mesmo momento é o gatilho certo para a outra coisa derivada que envelhece — a memória. O
`CLAUDE.md` gerado manda atualizar o `onde_paramos.md` **no commit**, e só quando o commit
muda o estado do projeto. Commit de typo não pede nada. A nota é sobrescrita, nunca
acrescentada: o histórico é o `git log`.

Depois de mexer no código, atualize antes de confiar numa resposta — **ele não avisa quando
está velho**:

```bash
graphify update .
```

Rodar `marvin --graphify` de novo não reconstrói um grafo existente (rodar duas vezes não
pode sobrescrever), mas compara o timestamp dele com a árvore inteira e te diz se envelheceu.

**O que ele deliberadamente NÃO faz:**

- **Não roda `graphify claude install`.** Esse comando instala um `PreToolUse` que
  responde `MANDATORY: you MUST run graphify before reading` a cada `Read` e `Grep` — e
  o check de frescor dele olha só o mtime do *arquivo alvo*: relaxa no arquivo que você
  acabou de editar e endurece em todo o resto, inclusive no `grep`, que é como você
  descobriria a mudança. Grafo velho com autoridade de MANDATORY é pior que grafo nenhum.
- **Não versiona o grafo.** `graphify-out/` entra no `.gitignore`. Artefato derivado
  commitado é como ele fica velho em silêncio — e ainda gera conflito de merge.
- **Não indexa markdown.** Roda com `--code-only`: só AST local, sem chave de LLM e sem
  custo. Os `.md` do graphify exigem extração paga.

Em troca, o passo compara o mtime do grafo contra a **árvore inteira** e avisa quando
ele está velho — o check que falta no hook original. Aviso, nunca ordem.

> **Ganho medido** (repo de 195 arquivos Python, 2.640 nós): **9,3×** pelo benchmark do
> próprio graphify — não os 71× divulgados —, e esse 9,3× é contra *ler o repositório
> inteiro*. Contra `grep` dirigido, o grafo só compensa em pergunta estrutural: para
> localizar um arquivo ele custa ~1.650 tokens contra ~18 de um glob.

</details>

## Relacionado: o `claude-code-setup` da Anthropic

A Anthropic publica um plugin oficial,
[`claude-code-setup`](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/claude-code-setup),
que varre o código e **recomenda** automações do Claude Code — servidores MCP, skills, hooks,
subagentes, slash commands. Ele é read-only: aconselha, não escreve nada.

Os dois respondem perguntas diferentes. Aquele responde *"o que eu deveria adotar?"*. O Marvin
responde *"cadê o esqueleto?"* — escreve o `AGENTS.md`, os adaptadores e o vault, monta a
memória do agente **dentro** do repositório, e monta a equipe que trabalha em cima dela. E não é só Claude: o `AGENTS.md`
é a fonte e cada ferramenta ganha um adaptador fino.

Use os dois. Pergunte ao plugin o que adotar; rode o Marvin para ter a estrutura que segura.

O Marvin fala de papéis, mas só o que ele consegue derivar: o `.claude/agents/README.md`
gerado nomeia as stacks encontradas e diz quantos papéis aquilo implica — um por fronteira
num repo poliglota ou num monorepo; com uma fronteira só, `dev-front` e `dev-back` podem
ser um `dev` e o resto da base vale igual. A mesma sugestão sai no terminal (só leitura)
enquanto a pasta não tem nenhum agente. Ela só considera sub-repositórios ignorados pela raiz quando roda com `--graphify`. Ele nunca escreve os agentes.
Agente sem as cicatrizes **deste** código é contexto fixo em toda sessão que não devolve nada. O que ele escreve é o glossário genérico da
equipe, `.marvin/Contexto/Equipe.md` (papel, quando entra, o que não faz e o modelo de partida por
papel), lido só na triagem.

O mesmo vale para execução longa e sem supervisão: o [Superpowers](https://github.com/obra/superpowers)
é um plugin à parte que roda um plano com um subagente novo por tarefa e uma revisão a cada
uma. Ele complementa o Marvin, não concorre, mas guarda specs e planos próprios em
`docs/superpowers/` — então use-o para a *execução* e mantenha as decisões no `Sobre.md` de cada
US. O Marvin não o detecta nem o configura, por isso ele não está na tabela *Ferramentas
opcionais*.

O [Agent Skills](https://github.com/addyosmani/agent-skills) é um conjunto portátil de skills
por etapa (spec, plano, build, teste, review, segurança) para Claude Code, Codex, Cursor e outros.
A spec e o plano dele se sobrepõem ao `Sobre.md`, ao `po` e ao `tl` e moram em arquivos próprios, então
vale a mesma regra: as decisões ficam na US. Onde ele é claramente mais forte é segurança
(`security-and-hardening`: modelo de ameaças, segredos, SSRF, dependências). Vale a leitura quando
uma US pede `sec`. O Marvin não o detecta nem o configura.

## Requisitos

Node 18+. Nenhuma dependência.

**Windows** — usa *junction*, que não precisa de admin. Plataforma principal.

**Linux** — testado em `node:20-alpine`. O Node ignora o tipo `'junction'` fora do Windows
e cria um symlink de diretório, que se comporta igual: escrever pelo caminho do perfil cai
dentro do repositório. Verificado de ponta a ponta, incluindo a migração de memória (5
notas copiadas, conferidas, perfil substituído pelo link) e a idempotência.

**macOS** — coberto por CI. Segue o mesmo caminho de código do Linux, e o workflow roda a
suíte no `macos-latest` a cada push.

## Testes

```bash
node teste.mjs
```

1220 verificações, zero dependência. Cobre os invariantes que protegem o disco
alheio — `--help`, `--dry-run` e `--check` não escrevem nada, rodar duas vezes não duplica,
a memória existente é copiada e conferida antes de o perfil virar link, e junction quebrada
por pasta movida é **consertada**, não só reportada. O plano do dry-run também é conferido:
em projeto já montado ele não pode prometer trabalho nenhum.

O teste é **hermético**: redireciona `HOME`/`USERPROFILE` para um diretório temporário, então
rodá-lo nunca cria junction no seu perfil real. O CI roda em Linux, Windows e macOS.

Uma lacuna declarada: o ramo de **aborto** da migração (copiou menos que a origem) não é
testado — forçar cópia parcial exigiria mock ou permissão de diretório. Está anotado no
cabeçalho do teste em vez de simulado. Teste que finge cobrir é pior que lacuna declarada.

## Contribuindo

Veja [CONTRIBUTING.md](CONTRIBUTING.md) (em inglês). Resumo: rode `node teste.mjs` e
leia os quatro invariantes do [AGENTS.md](AGENTS.md) antes de mudar comportamento.

## Licença

MIT.
