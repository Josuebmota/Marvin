<div align="center">

<img src="docs/logo.svg" width="96" alt="Marvin">

# Marvin

**Your LLM's exoskeleton.**

It is a script that sets up, inside your project, the notes, the memory and the commands that let
your AI coding assistant work task by task, using the cheapest model that can handle each step.

Built for Claude Code. In Codex, Cursor, Copilot and others you get the `AGENTS.md` and the note
base, without commands or automatic memory.

[![npm](https://img.shields.io/npm/v/marvin-kb?color=cb3837&logo=npm)](https://www.npmjs.com/package/marvin-kb)
[![tests](https://github.com/Josuebmota/Marvin/actions/workflows/teste.yml/badge.svg)](https://github.com/Josuebmota/Marvin/actions/workflows/teste.yml)
![node](https://img.shields.io/badge/node-%E2%89%A518-339933?logo=node.js&logoColor=white)
![deps](https://img.shields.io/badge/dependencies-0-success)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

**English** · [Português](README.pt-BR.md)

```bash
npx marvin-kb --dry-run    # shows the plan and writes nothing
```

<img src="docs/painel.png" alt="Marvin panel on a sample project, with the interface in Portuguese: what is in progress, what is waiting for your answer and which step each open task is at" width="820">

<sub>The panel on a sample project. Its interface is in Portuguese.</sub>

</div>

> **The package is `marvin-kb`, the command is `marvin`.** The name `marvin` on npm belongs to
> someone else, so `npx marvin` would download a package that is not this one. Use `npx marvin-kb`.

## What you get

- **One place for the project context.** You write in `AGENTS.md`. The file of each tool (Claude,
  Copilot, Cursor and others) only points to it.
- **The assistant does not forget between sessions.** The memory lives in text files inside the
  repository, so it goes into git and has a backup.
- **Less spend for the same result.** Each step of a task uses the cheapest model that can handle
  it. In Claude Code, Sonnet delivered the same result as Opus for 37% to 50% of the cost. The
  cheapest model of all failed an acceptance case. The comparison is between models doing the same
  task; we did not measure the project with and without Marvin. These are few measurements,
  explained in [cost](docs/cost.md).
- **You see what is going on.** A panel in the browser shows the tasks, what is waiting for you and
  how much was spent.
- **You can run it again.** The text of the files it generated is not duplicated or overwritten.

## Getting started

You need Node 18 or newer and git (see [requirements](#requirements)). Run the commands at the root
of the project.

**1. See the plan, without writing anything.** Say which tools you use. Without `--tools`, the value
is `claude`.

```bash
npx marvin-kb --dry-run --tools=claude,codex
```

**2. Set up the project**, with the same `--tools`.

```bash
npm i -g marvin-kb
marvin --tools=claude,codex
```

It also touches things outside the files it creates, so know this first:

- **Memory:** the Claude Code memory for this project moves into the repository. In a public
  repository, check it before you commit.
- **Model:** if no `model` is set, Claude Code will now open the project on Sonnet.
- **Downloads:** if they are missing, it installs [graphify](docs/graphify.md), a map of the code,
  and [ECC](https://github.com/affaan-m/ECC), a third-party catalog of agents.

The full list, and how to refuse each item, is in
[installation](docs/installation.md#what-changes-on-your-machine).

**3. Write what only you know and open the first task.** Fill in `AGENTS.md` with what must never
break and the traps in the code. You write the team (the agents) later. [PROMPT.md](PROMPT.md)
(in Portuguese) helps with both. In Claude Code, open a new chat at the root and type:

```
/us Novos/Conta/Senha/US-1-recuperar-senha
```

The path is `Novos` (new work) or `Manutencao` (maintenance), then the group, the subgroup and the
task. If it worked, the task shows up in `marvin --status`. On the following days, start with
`/retomar` (resume).

You can also run it from a clone, without installing: `node <clone folder>/marvin.mjs`.

## How it works

Marvin writes files and exits. The work afterwards is done by your assistant, following those files.

- `AGENTS.md`: what applies to the whole project.
- `.marvin/`: the note base. It holds what the project is, what is being done and the memory. Each
  task (called a US) is a file with its state, decisions and proof that it is done.
- `.claude/`: the Claude Code commands and the folder for the team's agents.

In Claude Code the cycle is this:

| When | What you type |
|---|---|
| start the day | `/retomar`: shows where the work stopped |
| detail an idea | `/refinar`: turns it into a task in the queue, with no code |
| open a task | `/us <path>`: creates the task and proposes who does each step |
| leave it running | `/continuar`: runs a task until it is finished or stuck |
| end the day | `/fechar`: records what changed |

More in [knowledge base and memory](docs/knowledge-base.md) and [cost](docs/cost.md).

## The panel

```bash
marvin --painel
```

It prints an address `http://127.0.0.1:<port>/`. Open it in the browser. It has a task board, a
timeline, the team, costs, alerts, a map of the project and who is working right now. The screen
updates by itself. The interface is in Portuguese.

It is read-only and answers only on your machine. It has no password: whoever uses the same machine
can read it. Costs and activity come from the Claude Code logs.
Details in [panel](docs/panel.md).

## How to upgrade a project

```bash
npm i -g marvin-kb@latest
marvin --dry-run
marvin
```

Repeat the `--tools` you used at installation. Without it, the value is `claude`.

Running it again creates what is missing. In files that already exist, it **warns** which new parts
are missing and does not rewrite the text. To bring the generated commands and guides to the current
version, with a copy of what was there before:

```bash
marvin --regenerar --dry-run
marvin --regenerar
```

In Claude Code, `/retomar` runs Marvin when the session opening reports an outdated base. Not every
cause is fixed just by running it again. Step by step in [upgrading](docs/upgrading.md).

## What it does not do

- **It does not write your `AGENTS.md` or your agents.** That requires knowing the project. It
  creates the skeleton. The only copy of a ready-made agent is the one from the ECC catalog, when
  it is asked for.
- **It does not leave a service running.** Only the panel keeps running, while you use it. Besides
  that there are two triggers: a notice when a Claude Code session opens, which also updates the
  status page in `.marvin/.status/`, and, with graphify, a map update after each commit. If the
  project already has `.claude/settings.json`, the notice is not added by itself: Marvin prints the
  snippet for you to paste.
- **It does not connect to or authenticate with any AI provider.**
- **It does not guarantee the convention of every tool.** The Cursor file and the Aider file have
  medium confidence. The Zed one, low. They come with a warning for you to check.

## Documents

| Document | What is in it |
|---|---|
| [Installation](docs/installation.md) | supported tools, diagnosis, systems, tests |
| [Knowledge base and memory](docs/knowledge-base.md) | what it creates, where it lives, how not to lose the memory |
| [Cost](docs/cost.md) | how it saves, what was measured, the work cycle |
| [Tools](docs/tools.md) | graphify, ECC, optional tools and AI inventory |
| [Panel](docs/panel.md) | the live panel and the status page |
| [Commands](docs/commands.md) | all the flags |
| [Graphify](docs/graphify.md) | the map of the code |
| [Upgrading](docs/upgrading.md) | a new version on a project already set up |

## Requirements

Node 18 or newer and git, with no package dependencies. For the code map, `uv` (Python). For ECC,
the `claude` command. If one of the last two is missing, it warns you and goes on. It works on
Windows, Linux and macOS.

## Tests and contributing

```bash
node teste.mjs
```

1325 checks, no dependencies. Before changing behavior, read
[CONTRIBUTING.md](CONTRIBUTING.md) and the four invariants in [AGENTS.md](AGENTS.md) (in
Portuguese). This is also a learning project: use it if it helps, take the ideas if it does not.

## License

[MIT](LICENSE).
