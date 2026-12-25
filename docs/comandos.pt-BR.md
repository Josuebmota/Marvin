# Comandos e flags

[Voltar ao README](../README.pt-BR.md) · [English](commands.md)

`marvin` supõe instalação global (`npm i -g marvin-kb`). Sem ela, use `npx marvin-kb`. Rode na
raiz do projeto. O `marvin --help` imprime a mesma lista em inglês e não escreve nada.

Aqui, **US** é uma tarefa, e **Rumo** é a seção da nota dela onde ficam as mudanças de direção.

## Montagem

```
--tools=<lista>   arquivos a gerar. padrão: claude
                  válidos: claude, codex, copilot, cursor, aider, zed, opencode
                  rodar de novo com outra lista acrescenta o que falta
--dry-run         mostra tudo o que faria, sem escrever
--check           confere o atalho de memória e sai com código diferente de 0 se estiver
                  quebrado. Não escreve nada. Rode depois de mover a pasta
--no-git          não roda git init nem cria .gitignore
--regenerar       recria os comandos gerados, Planejamento/README.md, o glossário da equipe e
                  agents/README.md com o texto da versão atual, com cópia em 99_Backup antes (conferida
                  byte a byte); lista as linhas suas que o texto novo não tem. Combine com
                  --dry-run para ver o plano. Veja atualizar
--migrar          formato antigo (08_Memoria/, 10_Decisoes/) para o atual. Faz cópia, move,
                  reescreve caminhos; o que exige julgamento é listado no fim
--clean-legacy    remove restos de ferramenta de orquestração antiga
```

## Status e portões

```
--status          relatório, só leitura: US ativas com o último Rumo, progresso por Epic,
                  última release, contexto fixo, tokens gastos, idade do mapa do código. Sai
                  diferente de 0 quando há o que corrigir: ponteiro quebrado na nota, US
                  concluída ainda na nota, nota que virou relatório, duas US ativas na mesma função do
                  mapa, estado inválido, pausada sem "espera:", mapa do código sem o hook de
                  atualização ou base no formato antigo. Avisa também, sem mudar o código de
                  saída, de link .md quebrado em outras notas, US concluída sem Evidência fora
                  da nota, id de US repetido e item por preencher
   --curto        só US ativas e avisos, sem cabeçalho, sempre sai 0. É o que o aviso de
                  abertura de sessão roda; avisa também de contexto fixo acima do teto e de
                  nota que virou relatório
   --html         escreve também .marvin/.status/index.html e grava um ponto por commit em
                  historico.jsonl. Veja painel
--painel          painel vivo em 127.0.0.1, só leitura, até Ctrl+C. Veja painel
   --porta=<n>    outra porta (0 = uma livre); a padrão é fixa pelo nome da pasta
--higiene         só leitura, para integração contínua ou hook: sai 1, com uma linha por
                  achado (arquivo:linha: motivo e o que fazer), quando a nota lista US
                  concluída ou cancelada, aponta arquivo que não existe, mantém o
                  _(uma frase)_ de exemplo, ou há US ativa fora da nota. Termina com
                  "marvin higiene: N problema(s)". Formato antigo ou sem .marvin: avisa e sai 0
--higiene-hook    opcional: registra "hook de higiene: ligado" no .marvin/ferramentas.md e
                  instala .git/hooks/pre-push, que roda o --higiene e só bloqueia o push quando
                  ele reprovou (saída 1 e a linha "marvin higiene: N problema(s)", N > 0).
                  Qualquer outra falha (sem node, marvin antigo, erro) avisa e deixa o push
                  passar. MARVIN_SKIP_HIGIENE=1 pula uma vez. Ele lê a pasta de trabalho, não o
                  que vai no push. Não sobrescreve um pre-push que já existe (imprime a linha
                  para colar); com core.hooksPath (husky) ou em worktree não escreve o hook
--no-higiene-hook tira a linha do registro; o arquivo do hook fica (sem a linha ele sai 0)
```

## Tarefas

```
--us <caminho>    abre uma US: Novos|Manutencao/<Epic>/<Feature>/<US>. Cria os Sobre.md que
                  faltam e põe o ponteiro na nota
   --refinada     nasce "estado: refinada": na fila, fora da nota. O /refinar usa
   --anotada      nasce "estado: anotada": uma por anotação, fora da nota e fora da fila. O
                  --status e o --html listam (o --curto só conta). Não combina com
                  --refinada, --ativa ou --pausar
   --pausar "<e>" numa US que já existe: "estado: pausada", "espera: <e>" e "desde: hoje", mais
                  uma linha no Rumo. Mesma espera: não escreve nada; outra: no cabeçalho troca
                  só "espera:", e o Rumo ganha outra linha. Nunca cria a US
   --ativa        volta para "estado: ativa", tira espera e desde, linha no Rumo
--prontas         só leitura: as US refinadas que já podem começar, as que esperam uma US, as
                  que esperam duas ou mais e as dependências inválidas (id inexistente, ciclo).
                  Lê "**Depende de:** US-1, US-2" ou texto livre ("Depende da US-108",
                  "Espera a US-76")
--fechar          só leitura: o código que mudou no git (sem commit e commits de hoje) e não
                  está no "Código tocado" de nenhuma US ativa ou concluída hoje. O /fechar roda
--release <v>     toda US concluída que não está em nenhum Releases/*.md entra em
                  Releases/<v>.md (exige Evidência) e sai da nota. Sem tag e sem commit;
                  imprime o git tag para você rodar
--worktrees       só leitura, não remove nada: as worktrees do git menos a principal. Separa as
                  que dá para remover (limpas e já no HEAD da principal; imprime o
                  git worktree remove), as com alteração sem commit e as limpas com commits fora
                  do HEAD. Travadas, ausentes do disco, a atual, as com arquivos ignorados e as
                  de caminho com caractere especial vão à parte, sem comando. Depois lista os
                  ramos locais já juntados na principal, cada um com git branch -d "<ramo>" (até
                  20, depois "e mais N"; nunca o atual, o principal nem o de uma worktree, nunca
                  -D, nunca remoto). O --status --curto lembra a partir de 10 worktrees ou 20
                  ramos juntados
```

## Mapa do código

Detalhes em [graphify](graphify.pt-BR.md).

```
--graphify          gera o mapa (precisa do graphify no PATH). Sem a flag, vale o registro.
                    Sub-repositórios ignorados pela raiz são lidos à parte e juntados
--graphify-label    dá nome aos grupos do mapa usando a CLI claude do PATH. Fora do padrão:
                    uma chamada por vez, custa minutos e cota. Num mapa que já existe, junte
                    --graphify-rebuild
--graphify-rebuild  refaz um mapa que já existe (o padrão não sobrescreve)
--graphify-git-hook força o .git/hooks/post-commit que atualiza o mapa. Já é instalado por
                    padrão; a flag também desfaz um desligamento registrado
--no-graph-hook     não instala esse hook e registra "hook do grafo: desligado". Não apaga um
                    hook já instalado
--graph-docs        devolve as notas ao graph.json e sai; respeita --dry-run
```

## Ferramentas e IAs

Detalhes em [ferramentas](ferramentas.pt-BR.md).

```
--use=<ferramenta>  registra "sim" sem perguntar; aceita lista separada por vírgula
--no-questions      não pergunta: registra "não" nas opcionais e deixa as IAs pendentes
--install           aceita, mas não é necessária para graphify e ECC, que se instalam sozinhos.
                    Instala o ponytail só onde o registro diz "sim". Falha vira aviso e sai 0
--executor=<id>     ferramenta em que a sessão roda (as de --tools, ou other)
--ai=<id>:<acesso>:<configurado>
                    IA disponível; repita para várias. --ai=none declara nenhuma. Precisa de
                    --executor
--track=<lista>     versiona no git o que é gerado: grafo (graphify-out/), status
--untrack=<lista>   (.marvin/.status/). --untrack desfaz. Fica em ferramentas.md
--ecc [<id>[,<id>]] catálogo ECC: sem id, lista o que o projeto sugere (modelo, esforço, copiado
                    ou não, "ecc fora:"); com id (ou --ecc=<id>), copia para .claude/ e sai sem
                    montar mais nada. Sem catálogo, avisa e sai 0. Respeita --dry-run
--ecc --remover <id>[,<id>] | --todos
                    remove cópias feitas do ECC, sem backup (o catálogo as recria), e anota o id
                    em "ecc fora:". Cópia diferente do catálogo (editada, antiga, ou skill do
                    projeto com o mesmo nome) é listada e mantida; só --forcar com um id
                    nomeado a remove (--todos nunca força). Com link simbólico, ilegível ou que
                    não veio do ECC, nunca é removida. Respeita --dry-run
--help, -h          ajuda; não escreve nada
```

## Nomes antigos

`--ferramentas=`, `--limpar-legado`, `--limpar-ruflo`, `--sem-git`, `--sem-perguntas` e
`--usar=` continuam valendo, para não quebrar script de ninguém.
