<div align="center">

<img src="docs/logo.svg" width="96" alt="Marvin">

# Marvin

**A carapaça da sua LLM.**

É um script que monta, dentro do seu projeto, as notas, a memória e os comandos para o assistente
de programação com IA trabalhar por tarefas, com o modelo mais barato que dá conta de cada etapa.

Feito para o Claude Code. Em Codex, Cursor, Copilot e outros você leva o `AGENTS.md` e a base de
notas, sem comandos nem memória automática.

[![npm](https://img.shields.io/npm/v/marvin-kb?color=cb3837&logo=npm)](https://www.npmjs.com/package/marvin-kb)
[![testes](https://github.com/Josuebmota/Marvin/actions/workflows/teste.yml/badge.svg)](https://github.com/Josuebmota/Marvin/actions/workflows/teste.yml)
![node](https://img.shields.io/badge/node-%E2%89%A518-339933?logo=node.js&logoColor=white)
![deps](https://img.shields.io/badge/depend%C3%AAncias-0-success)
[![licença](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)](LICENSE)

**Português** · [English](README.md)

```bash
npx marvin-kb --dry-run    # mostra o plano sem escrever nada
```

<img src="docs/painel.png" alt="Painel do Marvin num projeto de exemplo: o que está em andamento, o que espera uma resposta sua e em que etapa está cada tarefa aberta" width="820">

</div>

> **O pacote é `marvin-kb`, o comando é `marvin`.** O nome `marvin` no npm é de outra pessoa,
> então `npx marvin` baixaria um pacote que não é este. Use `npx marvin-kb`.

## O que você ganha

- **Um lugar só para o contexto do projeto.** Você escreve no `AGENTS.md`. O arquivo de cada
  ferramenta (Claude, Copilot, Cursor e outras) só aponta para ele.
- **O assistente não esquece entre uma sessão e outra.** A memória fica em arquivos de texto
  dentro do repositório, então entra no git e tem backup.
- **Menos gasto com o mesmo resultado.** Cada etapa de uma tarefa usa o modelo mais barato que
  dá conta. No Claude Code, o Sonnet entregou o mesmo resultado do Opus por 37% a 50% do
  custo. O modelo mais barato de todos falhou um caso de aceite. A comparação é entre modelos
  fazendo a mesma tarefa; não medimos o projeto com e sem o Marvin. São poucas medições,
  explicadas em [economia](docs/economia.pt-BR.md).
- **Você vê o que está acontecendo.** Um painel no navegador mostra as tarefas, o que espera
  por você e quanto foi gasto.
- **Dá para rodar de novo.** O texto dos arquivos que ele gerou não é duplicado nem
  sobrescrito.

## Como começar

Você precisa de Node 18 ou mais novo e git (veja [requisitos](#requisitos)). Rode os comandos na
raiz do projeto.

**1. Veja o plano, sem escrever nada.** Diga quais ferramentas você usa. Sem `--tools`, vale
`claude`.

```bash
npx marvin-kb --dry-run --tools=claude,codex
```

**2. Monte o projeto**, com o mesmo `--tools`.

```bash
npm i -g marvin-kb
marvin --tools=claude,codex
```

Ele também mexe em coisas fora dos arquivos que cria, então saiba antes:

- **Memória:** a do Claude Code neste projeto passa a morar no repositório. Em repositório
  público, confira antes de commitar.
- **Modelo:** sem um `model` definido, o Claude Code passa a abrir o projeto no Sonnet.
- **Downloads:** se faltarem, instala o [graphify](docs/graphify.pt-BR.md), um mapa do código, e o
  [ECC](https://github.com/affaan-m/ECC), um catálogo de agentes de terceiro.

A lista completa, e como recusar cada um, está em
[instalação](docs/instalacao.pt-BR.md#o-que-muda-na-sua-máquina).

**3. Escreva o que só você sabe e abra a primeira tarefa.** Preencha o `AGENTS.md` com o que nunca
pode quebrar e as armadilhas do código. A equipe (os agentes) você escreve depois. O
[PROMPT.md](PROMPT.md) ajuda nas duas coisas. No Claude Code, abra um chat novo na raiz e digite:

```
/us Novos/Conta/Senha/US-1-recuperar-senha
```

O caminho é `Novos` (ou `Manutencao`), o grupo, o subgrupo e a tarefa. Se deu certo, ela aparece
em `marvin --status`. Nos dias seguintes, comece por `/retomar`.

Também dá para rodar a partir de um clone, sem instalar: `node <pasta do clone>/marvin.mjs`.

## Como funciona

O Marvin escreve arquivos e sai. Quem trabalha depois é o seu assistente, seguindo esses
arquivos.

- `AGENTS.md`: o que vale para o projeto inteiro.
- `.marvin/`: a base de notas. Guarda o que o projeto é, o que está sendo feito e a memória.
  Cada tarefa (chamada de US) é um arquivo com estado, decisões e prova de que ficou pronta.
- `.claude/`: os comandos do Claude Code e a pasta para os agentes da equipe.

No Claude Code o ciclo é este:

| Quando | O que você digita |
|---|---|
| começar o dia | `/retomar`: mostra onde o trabalho parou |
| detalhar uma ideia | `/refinar`: vira uma tarefa na fila, sem código |
| abrir uma tarefa | `/us <caminho>`: cria a tarefa e propõe quem faz cada etapa |
| deixar rodando | `/continuar`: executa uma tarefa até o fim ou até travar |
| terminar o dia | `/fechar`: registra o que mudou |

Mais em [base e memória](docs/base-e-memoria.pt-BR.md) e [economia](docs/economia.pt-BR.md).

## O painel

```bash
marvin --painel
```

Ele imprime um endereço `http://127.0.0.1:<porta>/`. Abra no navegador. Tem quadro de tarefas,
linha do tempo, equipe, custos, alertas, um mapa do projeto e quem está trabalhando agora. A
tela se atualiza sozinha.

É só leitura e só responde na sua máquina. Não tem senha: quem usa a mesma máquina consegue ler.
Os custos e a atividade vêm dos registros do Claude Code.
Detalhes em [painel](docs/painel.pt-BR.md).

## Como atualizar um projeto

```bash
npm i -g marvin-kb@latest
marvin --dry-run
marvin
```

Repita o `--tools` que você usou na instalação. Sem ele, vale `claude`.

Rodar de novo cria o que falta. Nos arquivos que já existem, ele **avisa** quais partes novas
faltam e não reescreve o texto. Para trazer os comandos e os guias gerados para a versão atual,
com cópia do que havia antes:

```bash
marvin --regenerar --dry-run
marvin --regenerar
```

No Claude Code, o `/retomar` roda o Marvin quando a abertura da sessão acusa base
desatualizada. Nem todo motivo se resolve só rodando de novo. Passo a passo em
[atualizar](docs/atualizar.pt-BR.md).

## O que ele não faz

- **Não escreve o seu `AGENTS.md` nem os seus agentes.** Isso exige conhecer o projeto. Ele
  cria o esqueleto. A única cópia de agente pronto é a do catálogo ECC, quando é pedida.
- **Não deixa serviço ligado.** Só o painel fica rodando, enquanto você o usa. Fora isso há dois
  gatilhos: um aviso na abertura da sessão do Claude Code, que também atualiza a página de status
  em `.marvin/.status/`, e, com o graphify, uma atualização do mapa depois de cada commit. Se o
  projeto já tem `.claude/settings.json`, o aviso não entra sozinho: o Marvin imprime o trecho
  para você colar.
- **Não conecta nem autentica nenhum provedor de IA.**
- **Não garante a convenção de toda ferramenta.** O arquivo do Cursor e o do Aider têm
  confiança média. O do Zed, baixa. Eles saem com um aviso para você conferir.

## Documentos

| Documento | O que tem |
|---|---|
| [Instalação](docs/instalacao.pt-BR.md) | ferramentas aceitas, diagnóstico, sistemas, testes |
| [Base e memória](docs/base-e-memoria.pt-BR.md) | o que ele cria, onde fica, como não perder a memória |
| [Economia](docs/economia.pt-BR.md) | como economiza, o que foi medido, o ciclo de trabalho |
| [Ferramentas](docs/ferramentas.pt-BR.md) | graphify, ECC, opcionais e inventário de IAs |
| [Painel](docs/painel.pt-BR.md) | o painel vivo e a página de status |
| [Comandos](docs/comandos.pt-BR.md) | todas as flags |
| [Graphify](docs/graphify.pt-BR.md) | o mapa do código |
| [Atualizar](docs/atualizar.pt-BR.md) | versão nova num projeto já montado |

## Requisitos

Node 18 ou mais novo e git, sem nenhuma dependência de pacote. Para o mapa do código, `uv`
(Python). Para o ECC, o comando `claude`. Se faltar um dos dois últimos, ele avisa e segue.
Funciona em Windows, Linux e macOS.

## Testes e contribuição

```bash
node teste.mjs
```

1325 verificações, zero dependência. Antes de mudar comportamento, leia o
[CONTRIBUTING.md](CONTRIBUTING.md) (em inglês) e os quatro invariantes do
[AGENTS.md](AGENTS.md). É também um projeto de aprendizado: use se servir, aproveite as ideias
se não servir.

## Licença

[MIT](LICENSE).
