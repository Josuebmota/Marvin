# Painel

[Voltar ao README](../README.pt-BR.md) · [English](panel.md)

São duas coisas: o **painel vivo** (um servidor local) e a **página de status** (um arquivo).
Nenhum dos dois muda as notas. Para mudar algo, edite o `Sobre.md` da tarefa.

Nesta página, **US** é uma tarefa, e **Epic** e **Feature** são os grupos acima dela.

## Painel vivo: `marvin --painel`

```bash
marvin --painel                 # imprime http://127.0.0.1:<porta>/ e serve até Ctrl+C
marvin --painel --porta=8123    # outra porta (0 = uma livre)
```

Usa o mesmo cálculo do `marvin --status`. Atualiza sozinho quando uma nota, um commit ou o mapa
do código muda.

**Segurança.** Escuta só em 127.0.0.1, recusa outro nome de `Host` e outra origem, e não grava
nada. Não tem senha: quem está na mesma máquina consegue ler.

**Porta.** É fixa, calculada pelo nome da pasta do projeto. Se estiver ocupada, ele diz por quem
e sai, sem trocar sozinho.

### Telas

- **Início:** o que está andando, o que espera por você e as etapas das tarefas ativas e da fila. A
  lista de épicos, com as features de cada um, abre daqui.
- **Quadro:** uma coluna por estado aberto; concluídas e canceladas juntas na última. Cada cartão
  diz em que etapa a tarefa está. Embaixo, "O que pode andar junto" separa as tarefas ativas e
  da fila pelo código em que mexem.
- **Roadmap:** linha do tempo por tarefa ou por épico. Barra cheia é data real (do git e das
  notas). Barra tracejada é previsão, feita pelo tempo que levaram as tarefas que o git viu
  serem concluídas, encadeada pelo que cada uma precisa (`depende`, ou a tarefa citada em
  `espera`). Com menos de 10 delas, mostra a ordem e nenhuma data. Data que não é de conclusão
  nunca é chamada assim.
- **Equipe:** os cargos, quem chama quem, as etapas que cada papel tem pela frente ou já fez, e
  as skills, com quantas vezes cada uma rodou e quantas chamadas saíram da sessão principal.
- **IAs:** o provedor principal, os auxiliares, o modelo de cada degrau e os modelos do projeto.
- **Custos:** o que os registros custaram nos últimos 7, 30 ou 90 dias: gasto por dia, as quatro
  partes da conta, onde dá para cortar e a divisão por modelo, papel e tarefa. É uma estimativa
  a preço de API, medida quando a tela abre (a primeira vez leva alguns segundos) e nunca
  gravada em disco. O mesmo dado está em `/api/custos`.
- **Escritório:** uma mesa por papel, em duas vistas (**Esperando você** e **Agora**), com os registros do dia e as skills do projeto. Ninguém aparece fazendo o
  que os registros ou as notas não provam. Personagens e móveis são do
  [Habblaud](https://github.com/marmottajr/habblaud), de Márcio Junior, licença MIT, levados
  dentro do `marvin.mjs` com o texto da licença.
- **Cérebro:** o projeto como um céu. Cada núcleo é um épico ou uma área; cada estrela é uma
  tarefa, uma nota ou uma função. Clicar numa estrela deixa só o que se liga a ela, e a lista ao
  lado faz o mesmo pelo teclado. Entram os links das notas, o código que cada tarefa toca e as
  chamadas entre funções do mapa do graphify (sem ele, só os arquivos que as tarefas tocam).
  Ficam de fora a lista automática "Outras US no mesmo código", o que o git ignora (a não ser
  quando a base inteira está fora do git) e, em projeto grande, o que passa do limite da tela,
  com os cortes escritos no pé. Nota de fora da base (README, `docs/`) é relida ao abrir a tela
  ou quando algo da base muda.
- **Alertas** e **Esperando você** (as tarefas que só andam com uma resposta ou ação sua).
- Uma página por tarefa, com o mapa em volta do *Código tocado*. O link de uma tarefa abre uma
  gaveta lateral em qualquer tela.
- **Contexto fixo** (o anel do trilho lateral, ou o pé da página no celular): o que entra em
  toda sessão e quanto do teto isso ocupa.

### Quem está trabalhando agora

No topo do quadro, a linha **Atividade** diz quantos estão trabalhando. Aberta, mostra quem
trabalhou hoje e quem está trabalhando: a sessão principal, os subagentes e os agentes de
workflow, com papel, ação atual, tarefa (quando dá para saber), início, fim e duração.

Os dados vêm dos registros do Claude Code deste projeto (`~/.claude/projects/<este projeto>`),
lidos só enquanto o painel está sendo olhado, sem gravar nada. A Atividade não leva pedido,
resposta, comando, nome de arquivo, id de sessão nem custo. Um agente sem papel aparece como
`ajudante sem papel`, e um que não é da equipe do projeto, como `outro`. "Trabalhando" exige um
registro com menos de 2 minutos; sem prova de que terminou, a tela diz há quanto tempo está sem sinal. Sessões abertas em worktree ou
subpasta, e outras ferramentas, não aparecem.

## Página de status: `marvin --status --html`

`--status` é o relatório em texto. Com `--html`, escreve a mesma medida em
`.marvin/.status/index.html`: um arquivo só, sem biblioteca, que abre direto no navegador
(`file://`). O único recurso externo é a folha de fontes do Google Fonts; sem rede, vale a fonte
do sistema. No Claude Code, o aviso de abertura de sessão gera a página de novo a cada sessão. Na
primeira vez, `.marvin/.status/` entra no `.gitignore` do projeto, se ele existe e você não
versiona a pasta.

A página tem uma aba chamada **painel** (não é o painel vivo). De cima para baixo:

1. **Corrigir:** cada inconsistência achada, com link para o arquivo. Sem nada, uma linha verde.
2. **Quatro cartões:** contexto fixo, tarefas ativas, tarefas concluídas e custo equivalente na
   API, cada um com a diferença desde o commit anterior. São links para as seções abaixo.
3. **Em andamento:** as tarefas da nota, com estado e último Rumo.
4. **Perguntas abertas:** os itens `- ❓` das tarefas ativas e da fila.
5. **Tendência:** um gráfico com uma aba por medida (contexto fixo, tarefas, idade do mapa,
   custo) e um ponto por commit, guardado em `historico.jsonl`.
6. **Tokens:** por dia e por modelo, lidos dos registros do Claude Code do projeto, com custo por
   turno e por dia, e quanto de cada turno é contexto fixo (o resto é a conversa).
7. **Roadmap:** as tarefas em listas, por estado.
8. **Planejamento:** a árvore Epic, Feature e US, que abre e fecha (abertos onde há algo ativo).
   Cada item mostra o estado, o último Rumo, o link para o `Sobre.md` e o botão **◎**, que foca
   o item na rede.
9. **Decisões:** links para as notas de `Contexto/Arquitetura/`.
10. **Contexto fixo:** o que carrega em toda sessão, em tokens.
11. **A rede:** a base como grafo (Epic, Feature, US, fluxos e o código que tocam), fechada por
   padrão. Um clique acende os vizinhos e apaga o resto; clique no fundo para limpar; duplo
   clique abre o arquivo.

A aba **visão do dono** é a mesma medida em palavras, sem código de tarefa na tela (o código
aparece ao passar o mouse): um resumo com barra por estado, o que está em andamento, a fila na
ordem do `--status`, **o que depende de você** (as perguntas em aberto das tarefas não concluídas, itens `- ❓` no
`Sobre.md`) e um
bloco por épico com barra de progresso, só as tarefas abertas por feature (as concluídas só
contadas; o mouse mostra o "Pronto quando"), filtro por estado e busca. Se houver repositórios
dentro do projeto (até duas pastas abaixo), mostra a `main` de cada um e os outros ramos locais.

Claro e escuro seguem o sistema; o botão `tema` fixa um. A mãozinha em pixel art no cabeçalho
para de se mexer quando o sistema pede menos movimento.

### Sobre o custo

Os tokens são **medidos**: vêm do uso registrado em cada mensagem do assistente em
`~/.claude/projects/<projeto>/*.jsonl`. O valor em dólar é o que esses tokens **custariam na
tabela da API** (tabela com data, dentro do script; ler do cache custa cerca de 0,1×, gravar no
cache cerca de 1,25×). Num plano fixo, o gasto real é a mensalidade: o número diz quanto de API
ela está rendendo, não o que você pagou. A leitura de cache costuma ser cerca de dois terços
disso, porque cada turno relê o contexto inteiro.
