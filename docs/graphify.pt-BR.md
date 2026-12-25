# Graphify: o mapa do código

[Voltar ao README](../README.pt-BR.md) · [English](graphify.md)

O [graphify](https://github.com/Graphify-Labs/graphify) lê o código e gera um grafo
(`graphify-out/graph.json`) para responder pergunta de **estrutura**: o que chama o quê,
hierarquia de tipo, dependência entre pacotes. É onde ele ganha da busca de texto, que dá o nome
mas não a relação.

Não é um pacote do Marvin. Ele vem ligado por padrão, e o Marvin o instala com `uv`
quando falta. Se não der, ou se você escrever `não` no [registro](ferramentas.pt-BR.md), o resto
funciona igual.

## Vale a pena?

Sim, se você faz pergunta de estrutura com frequência: "quem chama isso", "o que quebra se eu
mudar esta interface", "quais pacotes dependem de quais". Se as perguntas são "onde está X" ou
"que arquivo tem Y", a busca de texto é mais barata e nunca está velha.

**Medido** num repositório de 195 arquivos Python (2.640 nós): ganho de **9,3 vezes** pelo
teste do próprio graphify (não as 71 vezes divulgadas), e isso comparando com *ler o
repositório inteiro*. Contra uma busca dirigida, o grafo só compensa em pergunta de estrutura:
para localizar um arquivo ele custa cerca de 1.650 tokens contra cerca de 18 de um glob.

## Instalar e usar

É uma ferramenta Python. Um dos dois serve:

```bash
uv tool install graphifyy
pipx install graphifyy
```

Confira que está no PATH (se falhar, o passo do mapa é pulado):

```bash
graphify --version
```

Gere o mapa na raiz do projeto. Com o graphify registrado como `sim`, o `marvin` simples já faz
isso; a flag força:

```bash
npx marvin-kb --graphify
graphify query "o que chama o serviço de pagamento"
```

## O que ele gera

Tudo vem da leitura local do código, sem chave de API e sem custo:

```
graphify-out/
├── graph.json        o grafo, que o graphify query lê
├── graph.html        abre no navegador, sem servidor
├── GRAPH_REPORT.md   grupos, pontos centrais, idade
└── repos/            uma extração por sub-repositório (só em monorepo)
```

Dar nome aos grupos é a única parte que exige um modelo de IA, então por padrão eles ficam
`Community 0`, `Community 1`. `--graphify-label` dá nomes usando a CLI `claude` do seu PATH, sem
chave de API, uma chamada por vez: custa minutos e cota. Ele só age quando o mapa é gerado.
`--graphify-rebuild` refaz um grafo que já existe (junte os dois para dar nome a ele); o padrão nunca sobrescreve. Quando precisa juntar extrações num monorepo, o grafo
anterior fica em `graph.bak.json`.

## Monorepo

Sub-repositórios costumam estar no `.gitignore` da raiz, porque cada um tem o seu git. O
graphify respeita o `.gitignore`, então extrair só da raiz indexa tudo **menos** o seu código.
Medido num monorepo de quatro sub-repositórios: 2.783 dos 2.854 nós vinham de `.claude/` e
nenhum do produto, sem nenhum aviso.

O Marvin acha os sub-repositórios ignorados (até dois níveis abaixo, então uma pasta com
`repos/<x>` também funciona), indexa cada um e junta tudo. Se houver a pasta `.agents/`, cópia da
`.claude/`, também grava um `.graphifyignore` que a deixa de fora (um que já exista não muda). O caminho no *Código tocado* de uma
tarefa pode ter ou não o nome do repositório (`repos/web/src/a.ts`): sem ele, vale o único
repositório que tem o arquivo; se dois têm, ele avisa que é ambíguo e não liga a nenhum.

**Num monorepo, não rode `graphify update .`**: ele relê só a raiz e apaga os sub-repositórios
do grafo. O comando certo é `marvin --graphify --graphify-rebuild`. O Marvin escreve esse aviso
no `CLAUDE.md` gerado.

## As notas entram no mesmo grafo

Para ligar uma nota ao código, o graphify precisa de um modelo de IA (medido: 93 mil tokens para três arquivos
minúsculos, com resultado que muda a cada vez, e a ligação entre nota e código era descartada).
Então o Marvin lê as notas por regra fixa, sem IA, e acrescenta no `graph.json`:

- link relativo entre notas vira `references`;
- `pai:` no cabeçalho vira `child_of`;
- caminho entre crases em *Código tocado* vira `touches` no código.

Função que não existe mais vira aviso, nunca um nó inventado. O ganho:
`graphify affected "calcularEstorno"` responde qual tarefa mexe nela e que código a chama.

## O mapa nos comandos do Marvin

Medido em quatro projetos reais: em 23.745 turnos de agente, o grafo foi consultado **duas**
vezes, as duas em teste. Por isso o próprio Marvin pergunta ao grafo, sem gastar modelo:

| Quando | O que responde |
|---|---|
| `marvin --us` (segunda vez, com *Código tocado* preenchido) | **Impacto:** quem depende do que a tarefa toca (2 níveis) e que outras tarefas passam pelo mesmo código. Fica escrito na tarefa |
| `marvin --status` | **Colisão:** duas tarefas ativas na mesma função, ou uma tocando código de que a outra depende. **Dispersão:** tarefa em 4 ou mais grupos |
| `marvin --fechar` | **Desvio:** código sem commit ou commitado hoje que não está no *Código tocado* de nenhuma tarefa ativa ou concluída hoje; vale para a raiz e cada sub-repositório (até dois níveis abaixo) |

## Atualização automática

O grafo envelhece a cada commit e não avisa. Com o graphify em uso num repositório git, o
`marvin` escreve um `post-commit` que atualiza o grafo em segundo plano, e o `git commit` volta
na hora. Vem ligado (já se mediu grafo 11 dias atrasado). Projeto montado antes recebe no
`marvin` seguinte.

Não é o `graphify hook install`, que relê só a raiz e apagaria os sub-repositórios. O hook do
Marvin roda `graphify update . && marvin --graph-docs` num repositório único (o `update` apaga
as notas do grafo e o `--graph-docs` as devolve), e o ciclo completo num monorepo. Se o Marvin
rodou pelo cache do npx, o hook chama `npx --no-install marvin-kb`, que só funciona com o pacote
instalado; senão a falha fica só no log.

- **Não sobrescreve um `post-commit` que já existe.** Ele imprime a linha para você acrescentar à
  mão. A única exceção é um hook antigo escrito pelo próprio Marvin, que é reescrito.
- Com `core.hooksPath` (husky) o git ignora `.git/hooks`: o Marvin não escreve lá, avisa e
  imprime a linha.
- Em git worktree ele pula o hook.
- O hook mora em `.git/`, então não vai para o time. Cada clone recebe o seu ao rodar `marvin`.
- Para desligar: apague `.git/hooks/post-commit` (se o arquivo é seu e você só colou a linha,
  apague a linha) e rode `marvin --no-graph-hook`. A flag só registra a escolha, para o hook não
  ser instalado de novo; não apaga o arquivo. Com a escolha registrada, o `--status` deixa de
  cobrar o hook. Trocar `graphify` para `não` no registro também não
  apaga. Apagar só o arquivo faz o próximo `marvin` escrever de novo.
- Para religar: `marvin --graphify-git-hook`. `MARVIN_SKIP_GRAPH_HOOK=1 git commit …` pula uma
  vez.

Sem o hook, atualize antes de confiar numa resposta, porque o grafo não avisa que está velho.
Num monorepo, use `marvin --graphify --graphify-rebuild`; num repositório único:

```bash
graphify update . && marvin --graph-docs
```

Rodar `marvin --graphify` de novo não refaz um grafo existente, mas compara a data dele com a do
código e avisa se envelheceu.

## No git ou não

Por padrão `graphify-out/` e `.marvin/.status/` vão para o `.gitignore`, porque arquivo gerado e
commitado envelhece sem avisar e dá conflito. Para versionar mesmo assim,
`marvin --track=grafo,status` (`--untrack=` desfaz). A escolha fica em `.marvin/ferramentas.md`
(`versiona: grafo=sim, status=não`). A flag vence o registro. Com `sim`, ele não acrescenta a
linha no `.gitignore`, e se ela já estiver lá avisa para você tirar, sem editar.

## O que ele não faz

- **Não roda `graphify claude install`.** Esse comando instala um hook que responde
  `MANDATORY: you MUST run graphify before reading` a cada leitura e busca, e confere a idade só
  do arquivo alvo: relaxa no arquivo que você acabou de editar e insiste em todo o resto. Grafo
  velho com tom de ordem é pior que grafo nenhum. O Marvin compara o grafo com o código inteiro e
  só avisa.
- **Não usa o graphify para ler as notas.** A extração roda com `--code-only`, sem chave de IA e
  sem custo.
