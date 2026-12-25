# Instalação

[Voltar ao README](../README.pt-BR.md) · [English](installation.md)

## Experimente antes

O Marvin escreve no seu repositório e também cria um atalho de pasta em `~/.claude/projects/`,
fora dele. Se faltarem, ele baixa e instala o graphify (no seu usuário, com `uv`) e, com Claude, o
catálogo ECC (em `~/.claude/plugins/`).

```bash
npx marvin-kb --dry-run
```

O `--dry-run` lista o que dá para saber antes, inclusive os comandos de instalação, e não escreve
nada. Numa máquina sem graphify ou numa pasta sem git, o plano não mostra o que depende deles: a
pasta `graphify-out/` e o `.git/hooks/post-commit`.

![Saída do marvin num projeto Node novo, em modo dry-run](demo.svg)

A imagem é um resumo: não mostra os passos do graphify e do ECC.

## Instalar e rodar

```bash
npx marvin-kb --tools=claude,codex        # sem instalar
npm i -g marvin-kb                        # instalando; depois o comando é marvin
node <pasta do clone>/marvin.mjs          # a partir de um clone, é um arquivo só
```

`npx marvin` é o pacote de outra pessoa. Use `npx marvin-kb`.

## O que muda na sua máquina

Além dos arquivos que cria no repositório, o Marvin:

| O que faz | Quando | Como evitar |
|---|---|---|
| roda `git init` | a pasta ainda não é um repositório | crie o repositório antes |
| cria um atalho em `~/.claude/projects/` | com qualquer `--tools` | não há opção; o atalho é só a pasta da memória |
| move a memória que já existia para `.marvin/Memoria/` | há notas no perfil do Claude Code | copie antes, se quiser guardar à parte. Se as duas pastas têm uma nota com o mesmo nome e textos diferentes, as duas ficam |
| grava `"model": "sonnet"` em `.claude/settings.json` | o arquivo não define `model` | defina o seu `model` antes |
| instala um resumo na abertura da sessão | `.claude/settings.json` ainda não existe | se já existe, ele só imprime o trecho para você colar |
| instala o graphify no seu usuário, com `uv` | falta na máquina | linha `não` no registro (abaixo) |
| instala um `post-commit` que atualiza o mapa | com graphify, se não houver outro `post-commit` | `--no-graph-hook` na primeira execução |
| baixa o catálogo ECC para `~/.claude/plugins/` | com `claude` em `--tools` | linha `não` no registro (abaixo) |

Para recusar o graphify ou o ECC já na primeira execução, crie antes o arquivo
`.marvin/ferramentas.md` com as linhas:

```
| graphify | não |
| ecc | não |
```

## Ferramentas aceitas em `--tools`

| Valor | O que é gerado | Confiança |
|---|---|---|
| `codex`, `opencode` | nenhum ponteiro: elas já leem o `AGENTS.md` | alta |
| `claude` (padrão) | `CLAUDE.md` | alta |
| `copilot` | `.github/copilot-instructions.md` | alta |
| `cursor` | `.cursor/rules/projeto.mdc` | **média** |
| `aider` | `CONVENTIONS.md` (o Aider não lê sozinho: use `--read CONVENTIONS.md` ou o `.aider.conf.yml`) | **média** |
| `zed` | `AGENT.md` | **baixa** |

O agente do GitHub Copilot também lê o `AGENTS.md` em qualquer lugar do repositório, mas o chat
e o completar código não. Por isso o arquivo dele é gerado mesmo assim.

Os de confiança média ou baixa saem com um aviso no topo, pedindo para conferir a convenção
atual da ferramenta. Um arquivo que a ferramenta não carrega falha sem avisar, o que é pior que
não ter arquivo.

Rodar de novo com outra lista **acrescenta** o que falta. Nada é removido. A pasta `.claude/` e o
atalho em `~/.claude/projects/` são criados com qualquer lista de `--tools`.

## Diagnóstico

Além de criar, ele aponta problemas que costumam passar despercebidos:

- **Linguagem por pasta.** Deduz pelo arquivo de projeto que cada pasta tem (`package.json`,
  `go.mod` e outros), não pelo nome da pasta.
- **Pasta que parece serviço e só tem LICENSE, README ou arquivos do git.** Evita criar agente
  para código que não existe.
- **Lixo na raiz.** Arquivo de nome estranho costuma ser comando de terminal mal escrito.
- **Arquivo vazio rastreado no git, na raiz.** Quase sempre entrou num `git add -A`.
- **Contexto fixo.** É o texto que o assistente lê em toda sessão, antes de você falar. Ele
  conta agentes, skills e comandos em cada nível (global e projeto) e estima quantos tokens a
  descrição de cada um custa. O que está no nível global é pago em todo projeto. Também avisa
  quando há mais de dois níveis com agentes, porque o mais específico vence sem avisar.
- **Comandos do projeto.** Lê os comandos de instalar, testar e construir do arquivo do projeto
  (`package.json`, `pyproject`, `go.mod`, `Cargo.toml`, `*.csproj`, `pubspec.yaml`, `Makefile`)
  e descobre o gerenciador pelo arquivo de trava. Um agente que adivinha roda `npm install` num
  projeto pnpm.
- **O que carrega em toda sessão.** Mede `AGENTS.md`, `CLAUDE.md`, a nota de memória, o índice da
  memória, o seu `~/.claude` global (`CLAUDE.md` e regras) e as descrições dos agentes e skills do
  projeto, e soma tudo. Em três projetos reais, o `AGENTS.md` pesava mais que a nota em todos.
  Acima de cerca de 6 KB na nota, ou de cerca de 6000 tokens no total, o aviso diz para onde levar
  o excesso: como um fluxo funciona vai para `Contexto/Fluxos/`, o estado de uma tarefa vai para o
  `Sobre.md` dela, o relato do que foi feito já está no `git log`. O `--check` imprime a mesma
  conta.
- **Restos de ferramenta de orquestração antiga.** Só aparece se existirem. `--clean-legacy`
  remove.

## Sistemas

Node 18 ou mais novo. Nenhuma dependência.

- **Windows:** usa *junction* (um atalho de pasta que não precisa de administrador). É a
  plataforma principal.
- **Linux:** testado em `node:20-alpine`. Fora do Windows o Node cria um link simbólico de
  pasta, que se comporta igual: o que é escrito pelo caminho do perfil cai dentro do
  repositório. A migração de memória foi verificada de ponta a ponta (5 notas copiadas,
  conferidas, perfil trocado pelo link) e a repetição também.
- **macOS:** mesmo caminho de código do Linux, coberto pelos testes automáticos a cada push.

## Testes

```bash
node teste.mjs
```

A suíte cobre o que protege o disco dos outros: `--help`, `--dry-run` e `--check` não escrevem
nada; rodar duas vezes não duplica; a memória que já existe é copiada e conferida antes de o
perfil virar link; a cópia incompleta aborta sem apagar; um atalho quebrado por pasta movida é
**consertado**, não só avisado; num projeto já montado, o plano do `--dry-run` não promete
trabalho nenhum.

Os testes redirecionam a pasta de usuário (`HOME` e `USERPROFILE`) para uma pasta temporária,
então não criam atalho no seu perfil. Rodam em Linux, Windows e macOS.

Lacuna declarada: as paradas de segurança do `--migrar` e do `--regenerar` (quando a cópia não
confere) não são testadas. Está anotado no topo do `teste.mjs`.

## Contribuir

Veja o [CONTRIBUTING.md](../CONTRIBUTING.md) (em inglês). Rode `node teste.mjs` e leia os quatro
invariantes do [AGENTS.md](../AGENTS.md) antes de mudar comportamento.
