# Installation

[Back to the README](../README.md) · [Português](instalacao.pt-BR.md)

## Try it first

Marvin writes to your repository and also creates a folder link in `~/.claude/projects/`, outside
of it. If they are missing, it downloads and installs graphify (for your user, with `uv`) and, with
Claude, the ECC catalog (in `~/.claude/plugins/`).

```bash
npx marvin-kb --dry-run
```

`--dry-run` lists what can be known in advance, including the install commands, and writes nothing.
On a machine without graphify or in a folder without git, the plan does not show what depends on
them: the `graphify-out/` folder and `.git/hooks/post-commit`.

![Output of marvin on a new Node project, in dry-run mode](demo.svg)

The image is a summary: it does not show the graphify and ECC steps.

## Install and run

```bash
npx marvin-kb --tools=claude,codex        # without installing
npm i -g marvin-kb                        # installing; then the command is marvin
node <clone folder>/marvin.mjs            # from a clone, it is a single file
```

`npx marvin` is someone else's package. Use `npx marvin-kb`.

## What changes on your machine

Besides the files it creates in the repository, Marvin:

| What it does | When | How to avoid it |
|---|---|---|
| runs `git init` | the folder is not a repository yet | create the repository first |
| creates a link in `~/.claude/projects/` | with any `--tools` | there is no option; the link is only the memory folder |
| moves the memory that already existed to `.marvin/Memoria/` | there are notes in the Claude Code profile | copy them first, if you want to keep them apart. If both folders have a note with the same name and different text, both are kept |
| writes `"model": "sonnet"` in `.claude/settings.json` | the file does not set `model` | set your own `model` first |
| installs a summary shown when a session opens | `.claude/settings.json` does not exist yet | if it exists, it only prints the snippet for you to paste |
| installs graphify for your user, with `uv` | it is missing on the machine | a `não` (no) line in the registry (below) |
| installs a `post-commit` that updates the map | with graphify, if there is no other `post-commit` | `--no-graph-hook` on the first run |
| downloads the ECC catalog to `~/.claude/plugins/` | with `claude` in `--tools` | a `não` (no) line in the registry (below) |

To refuse graphify or ECC already on the first run, create the file `.marvin/ferramentas.md`
beforehand with these lines:

```
| graphify | não |
| ecc | não |
```

## Values accepted by `--tools`

| Value | What is generated | Confidence |
|---|---|---|
| `codex`, `opencode` | no pointer file: they already read `AGENTS.md` | high |
| `claude` (default) | `CLAUDE.md` | high |
| `copilot` | `.github/copilot-instructions.md` | high |
| `cursor` | `.cursor/rules/projeto.mdc` | **medium** |
| `aider` | `CONVENTIONS.md` (Aider does not read it by itself: use `--read CONVENTIONS.md` or `.aider.conf.yml`) | **medium** |
| `zed` | `AGENT.md` | **low** |

The GitHub Copilot agent also reads `AGENTS.md` anywhere in the repository, but chat and code
completion do not. That is why its file is generated anyway.

Files with medium or low confidence come with a warning at the top, asking you to check the tool's
current convention. A file the tool does not load fails without telling you, which is worse than
having no file.

Running it again with a different list **adds** what is missing. Nothing is removed. The `.claude/`
folder and the link in `~/.claude/projects/` are created with any `--tools` list.

## Diagnosis

Besides creating files, it points out problems that usually go unnoticed:

- **Language per folder.** It infers it from the project file each folder has (`package.json`,
  `go.mod` and others), not from the folder name.
- **A folder that looks like a service and only has LICENSE, README or git files.** This avoids
  creating an agent for code that does not exist.
- **Junk at the root.** A file with a strange name is usually a mistyped terminal command.
- **Empty file tracked in git, at the root.** It almost always got in with a `git add -A`.
- **Fixed context.** This is the text the assistant reads in every session, before you say anything.
  It counts agents, skills and commands at each level (global and project) and estimates how many
  tokens each description costs. What is at the global level is paid in every project. It also warns
  when more than two levels have agents, because the most specific one wins without telling you.
- **Project commands.** It reads the install, test and build commands from the project file
  (`package.json`, `pyproject`, `go.mod`, `Cargo.toml`, `*.csproj`, `pubspec.yaml`, `Makefile`)
  and finds the package manager from the lockfile. An agent that guesses runs `npm install` in a
  pnpm project.
- **What loads in every session.** It measures `AGENTS.md`, `CLAUDE.md`, the memory note, the
  memory index, your global `~/.claude` (`CLAUDE.md` and rules) and the descriptions of the
  project's agents and skills, and adds everything up. In three real projects, `AGENTS.md` weighed
  more than the note in all of them. Above about 6 KB in the note, or about 6000 tokens in total,
  the warning says where to move the excess: how a flow works goes to `Contexto/Fluxos/`, the state
  of a task goes to its `Sobre.md` (about), the report of what was done is already in `git log`.
  `--check` prints the same count.
- **Leftovers from an old orchestration tool.** This only shows up if they exist. `--clean-legacy`
  removes them.

## Systems

Node 18 or newer. No dependencies.

- **Windows:** uses a *junction* (a folder link that does not need administrator rights). It is the
  main platform.
- **Linux:** tested on `node:20-alpine`. Outside Windows, Node creates a symbolic folder link, which
  behaves the same way: what is written through the profile path lands inside the repository. The
  memory migration was verified end to end (5 notes copied, checked, profile replaced by the link),
  and so was running it again.
- **macOS:** same code path as Linux, covered by the automated tests on every push.

## Tests

```bash
node teste.mjs
```

The suite covers what protects other people's disks: `--help`, `--dry-run` and `--check` write
nothing; running twice does not duplicate; existing memory is copied and checked before the profile
becomes a link; an incomplete copy aborts without deleting; a link broken by a moved folder is
**repaired**, not just reported; on a project already set up, the `--dry-run` plan promises no work
at all.

The tests redirect the user folder (`HOME` and `USERPROFILE`) to a temporary folder, so they create
no link in your profile. They run on Linux, Windows and macOS.

Declared gap: the safety stops of `--migrar` (migrate) and `--regenerar` (regenerate), when the
copy does not match, are not tested. This is noted at the top of `teste.mjs`.

## Contributing

See [CONTRIBUTING.md](../CONTRIBUTING.md). Run `node teste.mjs` and read the four invariants in
[AGENTS.md](../AGENTS.md) (in Portuguese) before changing behavior.
