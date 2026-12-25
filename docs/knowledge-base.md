# Knowledge base and memory

[Back to the README](../README.md) · [Português](base-e-memoria.pt-BR.md)

## The problem

Each AI tool wants the project context in its own format: `CLAUDE.md`, `.cursor/rules/`,
`CONVENTIONS.md`, `AGENT.md`, `AGENTS.md`. If you use more than one, you end up with the same
content in several places, and the copies drift apart. One of them starts to lie, and the agent
trusts it.

Also, the agent memory usually lives in your user folder, outside the repository. It does not go
to git, has no backup and is lost if the machine dies.

## How it solves this

**One source, several pointers.** The content that lasts lives in `AGENTS.md`, a format that Codex
and opencode already read by themselves. For the others, a short file points to it.
`CLAUDE.md` adds only what is specific to Claude Code (model per activity, memory and, with
graphify, how to use the code map).

**Memory inside the repository.**

```
~/.claude/projects/<path>/memory  ──link──►  .marvin/Memoria/
```

The tool writes to its default path and the files are born in the repository, in plain markdown.
If you change tools, the files stay. Only the automatic loading goes away.

The name `<path>` is the one Claude Code gives: the project path, with every character that is not
an unaccented letter or a number replaced by `-`. Up to 3.6.0, Marvin got this name wrong for a
folder with a dot, a space, `_` or an accent, and the memory did not reach the repository. In
those projects, run a version newer than 3.6.0 again: it links the right folder. A path longer than 200 characters is
cut and gets a code at the end. Two paths like `a.b` and `a-b` give the same name: if the other
project still exists and already writes to that folder, Marvin does not link the memory and tells
you to rename one of the two.

The memory may hold product decisions and sensitive data. Use it in a private repository, or check
what goes into git.

## What it creates

```
<project>/
├── AGENTS.md                   source of truth, the content that lasts
├── CLAUDE.md                   pointer (only with claude)
├── .cursor/rules/projeto.mdc   pointer (only with cursor)
├── .claude/
│   ├── settings.json           session model and opening notice
│   ├── agents/README.md        how to write the team
│   ├── skills/README.md        skill, agent or command: how to choose
│   └── commands/               retomar, us, refinar, continuar, fechar
└── .marvin/                    the note base, organized as a graph
    ├── ferramentas.md          record of the tools and of the Marvin version
    ├── Contexto/               what the project IS
    │   ├── Sobre.md            root note, links to the flows
    │   ├── Equipe.md           glossary of the roles
    │   ├── IA.md               how to choose model and tool
    │   ├── Fluxos/             one .md per flow, created when the flow is analyzed
    │   ├── Arquitetura/        how it was designed; structural decisions live here
    │   └── Design/             only when there is a front end
    ├── Planejamento/           what is being DONE: <Epic>/<Feature>/<US>/Sobre.md
    │   ├── Manutencao/
    │   └── Novos/
    ├── Fontes/                 support; Externas.md says what lives outside the repository
    ├── Releases/               <version>.md, what was shipped, with the proof
    └── Memoria/
        └── onde_paramos.md     the only way in: only pointers to the active tasks
```

Marvin writes these names in Portuguese. `Contexto` is context, `Planejamento` is planning,
`Memoria` is memory, `Sobre.md` (about) is the main note of a level, and `onde_paramos.md` means
"where we stopped".

The `.claude/` folder and the link in `~/.claude/projects/` are created with any `--tools` list. If
the project already has `.claude/settings.json`, Marvin does not touch its hooks: it prints the
snippet for you to paste. Without the snippet there is no opening notice.

There are two axes: what the project **is** (`Contexto/`) and what is being **done** in it
(`Planejamento/`). A **US** is a task (from "user story"). Epic and Feature are the groups above
it. Each level is a `Sobre.md` with `estado` (state) in the header, a link to the parent and a
**Rumo** (direction) section, with one entry at each change of direction.

A decision lives in the note that made it: a task decision in the task, a structural one in
`Arquitetura/`. Nothing changes folder when it is finished. The task gets `estado: concluida`
(done), the proof that it is ready and a line in `Releases/`. With [graphify](graphify.md), the
links of the notes join the same graph as the code, and `graphify affected "<function>"` answers
which tasks and which code depend on it.

The generated `AGENTS.md` asks to update the task `Sobre.md` before the commit that changes the
project state (and the memory note, if a task was opened or closed). The note is overwritten; the
history is the `git log`.

The generated `Planejamento/README.md` brings the rule that repeats before any task: map what it
touches, propose the team (`tl` for tech lead, `po` for product owner, `dev-front`, `dev-back`,
`qa`, `scout` for searching, and `design`, `dba`, `sec`, `infra` when the task asks for them),
propose the skills that will be repeated, and add to the agents what the task taught, without
rewriting what was already valid. `AGENTS.md` only reminds that the rule exists.

## Where the base lives

The script looks for an existing base by its **signs** (`Memoria/`, `08_Memoria/` or
`.obsidian/`), not by the folder name.

| Situation | Result |
|---|---|
| New project | creates `.marvin/` |
| There is already a base in `.docs/`, `Docs/` or `docs/` | reuses it, does not duplicate |
| There is a `Docs/` that is product documentation, not a base | creates `.marvin/` next to it and says it did not touch `Docs/` |

The name `.marvin` says who owns the folder. In the code of a client, an employer or a team, the
base is your working material, not part of the delivery. A generic name like `.docs` invited you
to commit it together with the product. Projects set up in `.docs` by an old version keep working,
with no migration. If the project `Docs/` is already where the knowledge lives, joining is better
than splitting: two bases that do not see each other is the worst case.

**One base per folder tree.** If the folder has no base and a folder above it already has a Marvin
base, the installation stops with exit code 1, before writing anything, and tells you to run it
there. The exception is a git worktree, which installs normally; a submodule follows the rule. A
base in your user folder is ignored in this check.

## Moving or renaming the project folder

The memory link keeps pointing to the old path, and the agent creates a real, empty folder at the
new path. Nothing warns you at that moment: the agent writes memory and nothing reaches the
repository. After moving, run:

```bash
marvin --check
```

It only reads, and ends with a non-zero exit code if something is wrong. You can use it in a hook,
in continuous integration or in an alias. It also lists orphan links, from projects that moved. In
Claude Code, the session opening notice also reports memory that is turned off.

To fix it, run `marvin`: the empty folder in place of the link is removed and the link is created
again. If there are notes inside it, they are copied to the repository and Marvin checks that all
of them arrived before deleting. If both folders have a note with the same name and different text,
both are kept: the profile one comes in as `<name>.perfil.md`, and Marvin says which ones they are
so you can join them.

If the migration is interrupted halfway, no note is lost: the folder stays where it was or is left
beside it with the name `memory-saindo-<number>`, `--check` warns you and the next run finishes the
work. The exception is when the Claude Code folder also belongs to another project or is linked
somewhere else: then Marvin only warns, so you can compare by hand.

### Renaming the base folder

Only rename it (for example `Docs` to `.marvin`) if the folder is 100% Marvin's. After that you
need to remake the link, or it is left orphan. In PowerShell:

```powershell
# removes ONLY the link, never the content
[System.IO.Directory]::Delete("$env:USERPROFILE\.claude\projects\<path>\memory", $false)
git mv Docs .marvin
New-Item -ItemType Junction -Path "$env:USERPROFILE\.claude\projects\<path>\memory" `
         -Target "$PWD\.marvin\Memoria"
```

Also update the references to `Docs/` in `AGENTS.md`, in the tool file, in `retomar.md` and in the
memory notes. It is normal for an old project to stay in `Docs/` and a new project in `.marvin/`.

## Agent, skill or command

| | Where the text loads | Who uses it |
|---|---|---|
| **Agent** | its own context, without your conversation | it is called and works on its own |
| **Skill** | current context | whoever invokes it |
| **Command** | current context | you start it |

- A fact the subagent needs to know: it goes in the agent `.md`.
- A procedure that two or more roles perform: it becomes a skill.
- Something you start yourself: a command.

A subagent does not see your conversation or what another agent did. In current Claude Code it does
receive `CLAUDE.md` and `AGENTS.md`; built-in agents such as Explore and Plan do not, and other tools
may differ. It reads the text of a skill only if it has the `Skill` tool in its list, or if the skill
is in the `skills:` field of the agent. So the critical fact of a role is written in the agent
`.md`. What you do not repeat is procedure.

Create a new skill only after the procedure has run **twice**. The description of every skill loads
in every session.

## What it does not write

It does not write the agents or the content of `AGENTS.md`. That needs knowing the traps of the
project, and a generic agent is worse than no agent. [PROMPT.md](../PROMPT.md) guides this part. An
agent helps when it has the concrete trap written inside it: "you are a senior React developer" is
worth nothing; "`conta.saldo` is the opening balance, not the displayed one" prevents a bug. The
same goes for skills: the script creates the folder and the guide, and no skill of its own. The
exception is agents and skills copied from the [ECC catalog](tools.md), on request.

The generated `.claude/agents/README.md` names the languages found and says how many roles they
ask for: one per boundary in a repository with several languages or in a monorepo. With a single
boundary, `dev-front` and `dev-back` can be one `dev`. The same suggestion appears in the terminal
while the project has no agent. Sub-repositories that the root ignores and that have no stack file
(such as `package.json` or `go.mod`) only count here when graphify is in use.

What it writes about the team is the generic glossary, `.marvin/Contexto/Equipe.md` (role, when it
comes in, what it does not do and the starting model), read only when a task is planned.
