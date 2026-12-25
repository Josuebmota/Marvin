# Cost and work cycle

[Back to the README](../README.md) · [Português](economia.pt-BR.md)

The question behind every decision is: same result, spending less?

On this page, a **US** is a task. The **role** says who does each step (`tl` is the tech lead, `po`
is the product owner). **Time** (team) is the task table with role, model and effort per step.
**Rumo** (direction) is the section where changes of course are written.

## The four levers

| Lever | How Marvin uses it | Where it lives |
|---|---|---|
| **Model per step** | Refinement writes the task's *Time* as a table (step, role, model, effort, reason), starting from the cheapest model that does the job. Execution passes that model when delegating. A step without a model goes back to `/refinar` (refine) instead of inheriting the session model, which is usually the most expensive one. The main session opens on Sonnet (`"model": "sonnet"` in `.claude/settings.json`, written only when there is no `model`). Switch with `/model` when the conversation needs judgment. | `Contexto/Equipe.md`, the task's `Sobre.md` (about), the commands |
| **Code map** ([graphify](graphify.md), on by default) | At triage, to see what depends on what before deciding. To find a file, a text search is cheaper: about 18 tokens against about 1,650 through the graph. | `.marvin/ferramentas.md` |
| **Specialist catalog** ([ECC](tools.md), on by default with Claude) | Copies only the agent or skill the task asks for; the agent comes with model and effort from the cost table. Measured on one task, with no cost gain. | `.claude/agents/`, `.claude/skills/` |
| **Simplicity ladder** (`ponytail`, optional, off) | Makes whoever implements stop at the first rung that solves the problem. Measured with no cost gain. | `.marvin/ferramentas.md` |

## What was measured

Measured on real work in Claude Code, with a hidden acceptance test, written outside the agent:

- Sonnet delivered the **same result** as Opus for **37% to 50% of the cost**, on two tasks.
- Coordinating the session on Sonnet, with Opus only for judgment (the `tl` role), cost **31% less**
  than coordinating on Opus.
- Haiku, the cheapest model, failed an acceptance case in implementation. It is good for finding
  things, not for building them.

These are few measurements. The comparison is between models doing the same task; the project with
and without Marvin was not measured. Neither were other providers, other tools or other kinds of
task.

`ponytail` was measured on two pairs in the `dev-back` role: cost +22% and -9% (+8% combined, a
technical tie), a smaller diff in both and acceptance equal or worse in both.

## What keeps it from drifting

- The notice shown when a session opens (`marvin --status --curto`) reports: fixed context above
  the limit, a memory note that turned into a report, a task without a model per step, an outdated
  base, memory turned off and an old code map.
- `marvin --status` reports a subagent with no role that ran on the most expensive model and an
  agent without `model:`.
- `marvin --regenerar` (regenerate) brings old commands and guides to the current version's text
  without touching tasks, the note, decisions or your agents. See [upgrading](upgrading.md).

## The work cycle

| When | Command | What it does |
|---|---|---|
| open the session | the automatic notice (`marvin --status --curto --html`), then `/retomar` (resume) | reads the note, follows the pointers, checks them against `git log` and offers two doors: develop the current island or refine |
| refine | `/refinar` (uses `marvin --us <path> --refinada`) | the `tl` and `po` roles turn a rough note into a task with *Pronto quando* (done when) and *Código tocado* (code touched). It is born `refinada` (refined): in the queue, not in the note. No code |
| start | `/us <path>` (uses `marvin --us`) | creates the chain of `Sobre.md` files and the pointer; the agent maps the code and proposes the team and the skills |
| autonomous round | `/continuar` (continue), in a new chat, started by you | takes the first task in the note that is not stuck, works until *Pronto quando* or until stuck, and records in Rumo what it decided on its own. No commit; you validate through the diff |
| close | `/fechar` (close) | writes the Rumo of each task touched, rewrites the note as pointers, updates the agents, runs `--status` and says whether it is time for a new chat |
| release | `marvin --release <v>` | writes `Releases/<v>.md` with the finished tasks and removes them from the note |

`/retomar` and `/fechar` are the pair. `--status` is the check between the two.

These commands are for Claude Code. For long unsupervised runs there are separate options,
mentioned in [tools](tools.md).

## Islands

`--status` groups the refined and active tasks by the file they share in *Código tocado*. Each
group is an **island** (*ilha*): what one development session does in sequence without changing
files. A file touched by three or more tasks from at least two features is the **core** (*núcleo*)
and is left out of the grouping, otherwise it joins everything into a single island; a change to it
always goes through the `tl`. One island at a time and one development session at a time: the
island sets the order, it does not parallelize. No branch or worktree per island (a real project
tried that and undid it the same day, because three state files maintained by hand diverged before
the first island ran).
