# Ferramentas

[Voltar ao README](../README.pt-BR.md) · [English](tools.md)

As ferramentas de IA que recebem um arquivo de ponteiro (`--tools`) estão em
[instalação](instalacao.pt-BR.md). Esta página trata do que o projeto escolhe usar além disso.

## O registro `.marvin/ferramentas.md`

O Marvin anota ali se cada ferramenta é usada (`sim` ou `não`). As próximas execuções leem o
registro em vez de perguntar. Um `não` escrito ali nunca é sobrescrito sem você pedir (`--use=`).

- **`graphify` e `ecc` vêm ligados por padrão e podem ser desligados.** O registro novo já nasce
  `sim`, sem perguntar, e o Marvin instala o que faltar. Se a instalação falhar, ele avisa e
  segue. Se você escrever `não`, ele respeita e avisa que o padrão é `sim`. O `ecc` só vale com
  `claude` em `--tools`. Para recusar antes da primeira execução, veja
  [instalação](instalacao.pt-BR.md#o-que-muda-na-sua-máquina). Desligar depois não remove o que já
  foi instalado (o hook do mapa está em
  [graphify](graphify.pt-BR.md#atualização-automática)).
- O motivo do padrão é o custo. O ganho do graphify aparece em
  [pergunta de estrutura](graphify.pt-BR.md#vale-a-pena). O ECC foi medido numa tarefa, sem ganho
  de custo.
- **`ponytail`, `playwright`, `impeccable` e `watch` são opcionais.** Ele pergunta uma vez, e só
  com terminal. Sem terminal, anota `não` e avisa. Se o `ponytail` ou o `impeccable` não forem
  encontrados, também anota `não`. O `playwright` e o `impeccable` só são oferecidos quando há front num
  `package.json`; o `watch`, quando o plugin dele existe no Claude Code.
- `--use=<ferramenta>` muda para `sim`. Aceita lista (`marvin --use=graphify,ponytail`).
- `--no-questions` anota `não` nas opcionais que ele perguntaria, mesmo com terminal.
- `--install` instala também o `ponytail`, mas só onde o registro diz `sim`.

| Ferramenta | O que faz | Onde funciona | Como ligar |
|---|---|---|---|
| `graphify` | gera o [mapa do código](graphify.pt-BR.md) | qualquer agente lê o resultado | ligado por padrão |
| `ecc` | copia agentes e skills prontos | só Claude Code | ligado por padrão; cópia quando pedida |
| `ponytail` | pede a solução mais simples a quem implementa | Claude Code, Codex, Copilot CLI e outros | `--use=ponytail` |
| `playwright` | exige prova no navegador em tarefa de tela | front web e PWA | `--use=playwright` ou responder à pergunta |
| `impeccable` | aponta um kit de design instalado por você | projeto com front, menos Flutter | `npx impeccable install` e `--use=impeccable` |
| `watch` | manda usar o plugin de análise de vídeo | só Claude Code | instale o plugin e use `--use=watch` |

No registro, a coluna **Alcance** diz quem consegue usar o que a ferramenta produz.

**`graphify`.** Gera `graphify-out/graph.json`. Qualquer agente lê o JSON e o markdown. O hook que
o próprio graphify oferece é só do Claude e não é instalado.

**`ponytail`.** Faz quem implementa parar no primeiro degrau que resolve. Cria uma seção
`## Ferramentas` no `AGENTS.md` e uma tabela de papéis no `.claude/agents/README.md` (dev sim;
`tl`, `po` e `scout` não), só em arquivo gerado agora; o que já existia só recebe aviso. Não substitui os invariantes, a leitura do diff nem o teste. Confiança
**baixa**. Medido sem ganho de custo. É um plugin com hooks, com uma instalação para cada
ferramenta, e o Marvin só detecta a do Claude: instalado em
`~/.claude/plugins/installed_plugins.json`, ativo em `~/.claude/.ponytail-active`. No Cursor, são
hooks em `~/.cursor/hooks.json` ou o arquivo de regra, nenhum dos dois gerado. Nas demais, copie o
arquivo de regra do repositório do ponytail.

**`playwright`.** Põe num `AGENTS.md` gerado agora a regra "tarefa que mexe em tela só fecha com
prova do Playwright" (roteiro do fluxo e uma imagem ou `playwright-cli snapshot`); um que já
existia só recebe aviso. É oferecido quando um `package.json` (na raiz ou numa subpasta, até 3
níveis) tem front web. A instalação não é
detectada. Não cobre React Native ou Expo sem `react-dom`, nem Flutter. Confiança **baixa**: não
medido.

**`impeccable`.** Com `--use=impeccable`, um `AGENTS.md` gerado agora ganha uma seção curta; um que
já existia só recebe aviso. O Marvin **nunca instala nem copia**. Ele detecta o `SKILL.md` em
`skills/impeccable/` sob `.claude/`, `.agents/` ou `.github/` (no projeto), ou em
`~/.claude/skills/impeccable/` (no usuário), ou num plugin `impeccable@…` (no usuário ou neste
projeto). `~/.impeccable/` não
conta. Os modos *live* e *Apply* ficam de fora, `PRODUCT.md` e `DESIGN.md` seguem seus, e nenhum
agente é mandado usar. Confiança **baixa**: não medido.

**`watch`.** Com `--use=watch`, um `AGENTS.md` gerado agora ganha um parágrafo ("para analisar
vídeo use o `watch`"); um que já existia só recebe aviso. A ordem dos motores (local; se falhar,
Google; os que existirem; vídeo privado só no local) fica na linha do registro, para você editar.
Só é oferecido quando há um plugin `watch@…` instalado no usuário ou neste projeto. O Marvin não
instala, não configura e não toca em `~/.config/watch`. Confiança **baixa**: não medido.

## Catálogo ECC

O [ECC](https://github.com/affaan-m/ECC) é um catálogo de agentes e skills prontos, de terceiro.
Com `claude` em `--tools`, o Marvin o baixa para `~/.claude/plugins/` com o comando
`claude plugin marketplace add`; no projeto fica só a declaração. Por padrão a instalação **não
copia nada** para o projeto:

```bash
marvin --ecc                 # lista o que o projeto sugere (linguagem, framework, banco e autenticação)
marvin --ecc <id>            # copia só aquele agente ou skill
```

- Para voltar a copiar por linguagem e framework na instalação, escreva numa linha solta do
  `ferramentas.md`: `ecc modo: tudo`.
- `ecc fora: <id>, <id>` no mesmo arquivo exclui um item. Se você apagar uma cópia à mão,
  escreva essa linha para o Marvin não copiar de novo.
- Para remover, `marvin --ecc --remover <id>` ou `--todos`. Ele anota a linha `ecc fora:` por
  você. As regras estão em [comandos](comandos.pt-BR.md).
- Nunca são copiados hooks, regras sempre carregadas nem comandos, que custam contexto em toda
  sessão. O instalador do próprio ECC traz, com um `--with`, 67 agentes, 94 comandos e 122
  regras; por isso o Marvin copia só os arquivos.
- A cópia recebe `model` e `effort` pela tabela de custo do glossário, sem os "MUST BE USED" e
  "Use PROACTIVELY", para nada se chamar sozinho. Agente que já existe não é tocado.

## Inventário de IAs

A atividade orienta os papéis, as skills e a escolha de modelo e esforço. O papel não obriga um
fornecedor.

Com terminal, o Marvin pergunta qual ferramenta executa a sessão, quais IAs você tem, como
acessa cada uma e se já estão configuradas nessa ferramenta. A lista inicial é Claude,
Codex/OpenAI, MiniMax, DeepSeek, Gemini, Grok e Jev. Novas entradas dependem de você. Uma IA
capaz pode assumir vários papéis.

As respostas ficam em `.marvin/.local/disponibilidade.json`, fora do git por um `.gitignore`
local, mesmo com `--no-git`. Aqui `.marvin/` é a pasta da base; em projeto antigo ela pode ser
`Docs/` ou `.docs/`. Não há credencial, autenticação nem chamada a modelo. Escolhas que
já existem nunca são sobrescritas: para mudar, edite o JSON. Declarar não prova que funciona,
então confira antes de usar. Arquivo ausente significa **não informado**, não "sem acesso".

Sem terminal ou com `--no-questions`, as perguntas ficam pendentes. Em script:

```bash
marvin --tools=codex --executor=codex --ai=codex:subscription:yes
marvin --tools=opencode --executor=opencode --ai=deepseek:api:yes --ai=minimax:api:unknown
```

`--executor` diz em que ferramenta a sessão roda. `--tools` gera os arquivos. Nenhum dos dois
conecta provedor. Acesso: `subscription`, `api`, `local` ou `unknown`. Configurado: `yes`, `no`
ou `unknown`. `--ai=none` diz que não há acesso a nenhuma. O `--dry-run` nunca pergunta nem
grava; o que vier por flag aparece no plano. Valor inválido falha antes de qualquer escrita.

O arquivo `Contexto/IA.md` (`IA.md` na base antiga) guarda o procedimento e a política de
escolha: atividade, papéis, skills, capacidades e então modelo, ferramenta e esforço possíveis.
É lido quando preciso, sem carregar o catálogo em toda sessão. Não promete fornecedor fixo,
troca automática quando a cota acaba nem economia medida. Cada capacidade (texto, imagem, vídeo)
se confere à parte.

## Ferramentas de terceiros relacionadas

O Marvin não detecta nem configura nenhuma destas.

- **[`claude-code-setup`](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/claude-code-setup)**,
  plugin oficial da Anthropic. Lê o código e **recomenda** automações (servidores MCP, skills,
  hooks, subagentes, comandos), sem escrever nada. Ele responde "o que adotar?". O Marvin
  escreve a estrutura, e não só para Claude. Os dois se completam.
- **[Superpowers](https://github.com/obra/superpowers).** Roda um plano com um subagente novo por
  tarefa e uma revisão a cada uma. Serve para execução longa sem supervisão. Guarda specs e
  planos em `docs/superpowers/`, então use para executar e mantenha as decisões no `Sobre.md` de
  cada tarefa.
- **[Agent Skills](https://github.com/addyosmani/agent-skills).** Skills por etapa (spec, plano,
  construção, teste, revisão, segurança) para Claude Code, Codex, Cursor e outros. A spec e o
  plano dele se sobrepõem ao `Sobre.md` e aos papéis `po` e `tl`, então as decisões ficam na
  tarefa. É mais forte em segurança (`security-and-hardening`: modelo de ameaças, segredos,
  SSRF, dependências).
