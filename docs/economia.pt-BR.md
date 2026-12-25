# Economia e ciclo de trabalho

[Voltar ao README](../README.pt-BR.md) · [English](cost.md)

A pergunta de toda decisão é: mesmo resultado, gastando menos?

Nesta página, **US** é uma tarefa. O **papel** diz quem faz cada etapa (`tl` é o líder técnico,
`po` é o dono do produto). **Time** é a tabela da tarefa com papel, modelo e esforço por etapa.
**Rumo** é a seção onde ficam as mudanças de direção. **Degrau** é o nível do modelo, do mais
barato ao mais caro.

## As quatro alavancas

| Alavanca | Como o Marvin usa | Onde mora |
|---|---|---|
| **Modelo por etapa** | O refino escreve o *Time* da tarefa como tabela (etapa, papel, modelo, esforço, motivo), partindo do degrau mais barato que faz o serviço. A execução passa esse modelo ao delegar. Etapa sem modelo volta ao `/refinar` em vez de herdar o modelo da sessão, que costuma ser o mais caro. A sessão principal abre no Sonnet (`"model": "sonnet"` no `.claude/settings.json`, escrito só quando não há `model`). Troque com `/model` quando a conversa pedir julgamento. | `Contexto/Equipe.md`, o `Sobre.md` da tarefa, os comandos |
| **Mapa do código** ([graphify](graphify.pt-BR.md), ligado por padrão) | Na triagem, para ver quem depende do quê antes de decidir. Para achar arquivo, a busca de texto é mais barata: cerca de 18 tokens contra cerca de 1.650 pelo grafo. | `.marvin/ferramentas.md` |
| **Catálogo de especialistas** ([ECC](ferramentas.pt-BR.md), ligado por padrão com Claude) | Copia só o agente ou a skill que a tarefa pede; o agente vem com modelo e esforço pela tabela de custo. Medido numa tarefa, sem ganho de custo. | `.claude/agents/`, `.claude/skills/` |
| **Escada de simplicidade** (`ponytail`, opcional, desligada) | Faz quem implementa parar no primeiro degrau que resolve. Medida sem ganho de custo. | `.marvin/ferramentas.md` |

## O que foi medido

Medido em trabalho real no Claude Code, com um teste de aceite escondido, escrito fora do
agente:

- O Sonnet entregou o **mesmo resultado** do Opus por **37% a 50% do custo**, em duas tarefas.
- Coordenar a sessão no Sonnet, com o Opus só no julgamento (papel `tl`), custou **31% menos** do
  que coordenar no Opus.
- O Haiku, o degrau mais barato, falhou um caso de aceite na implementação. Ele serve para
  localizar coisas, não para construir.

São poucas medições. A comparação é entre modelos fazendo a mesma tarefa; o projeto com e sem o
Marvin não foi medido. Outro fornecedor, outra ferramenta e outro tipo de tarefa também não.

O `ponytail` foi medido em dois pares no papel `dev-back`: custo +22% e -9% (na soma, +8%, empate
técnico), diff menor nos dois e aceite igual ou pior nos dois.

## O que impede de desandar

- O aviso de abertura de sessão (`marvin --status --curto`) acusa: contexto fixo acima do teto,
  nota de memória que virou relatório, tarefa sem modelo por etapa, base desatualizada, memória
  desligada e mapa do código velho.
- O `marvin --status` acusa subagente sem papel que rodou no modelo mais caro e agente sem
  `model:`.
- O `marvin --regenerar` traz comandos e guias antigos para o texto da versão atual sem tocar em
  tarefas, nota, decisões nem nos seus agentes. Veja [atualizar](atualizar.pt-BR.md).

## O ciclo de trabalho

| Quando | Comando | O que faz |
|---|---|---|
| abrir a sessão | o aviso automático (`marvin --status --curto --html`), depois `/retomar` | lê a nota, segue os ponteiros, confere com o `git log` e oferece duas portas: desenvolver a ilha da vez ou refinar |
| refinar | `/refinar` (usa `marvin --us <caminho> --refinada`) | os papéis `tl` e `po` transformam uma anotação em tarefa com *Pronto quando* e *Código tocado*. Nasce `refinada`: na fila, fora da nota. Sem código |
| começar | `/us <caminho>` (usa `marvin --us`) | cria a cadeia de `Sobre.md` e o ponteiro; o agente mapeia e propõe a equipe e as skills |
| rodada autônoma | `/continuar`, num chat novo, disparado por você | pega a primeira tarefa da nota que não está travada, executa até o *Pronto quando* ou até travar e registra no Rumo o que decidiu sozinho. Sem commit; você valida pelo diff |
| fechar | `/fechar` | escreve o Rumo de cada tarefa tocada, reescreve a nota como ponteiros, atualiza os agentes, roda o `--status` e diz se é hora de um chat novo |
| lançar | `marvin --release <v>` | escreve `Releases/<v>.md` com as tarefas concluídas e tira elas da nota |

`/retomar` e `/fechar` formam o par. O `--status` é a conferência entre os dois.

Esses comandos são do Claude Code. Para execução longa sem supervisão há opções à parte, citadas
em [ferramentas](ferramentas.pt-BR.md).

## Ilhas

O `--status` agrupa as tarefas refinadas e ativas pelo arquivo que dividem em *Código tocado*.
Cada grupo é uma **ilha**: o que uma sessão de desenvolvimento faz em sequência sem trocar de
arquivo. Arquivo tocado por três ou mais tarefas de pelo menos duas features é **núcleo** e sai do
agrupamento, senão junta tudo numa ilha só; mudança nele sempre passa pelo `tl`. Uma ilha por vez e uma sessão de
desenvolvimento por vez: a ilha ordena, não paraleliza. Sem branch nem worktree por ilha (um
projeto real tentou isso e desfez no mesmo dia, porque três arquivos de estado mantidos à mão
divergiram antes de a primeira ilha rodar).
