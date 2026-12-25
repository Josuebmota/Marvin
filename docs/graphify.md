# Graphify: the code map

[Back to the README](../README.md) · [Português](graphify.pt-BR.md)

[graphify](https://github.com/Graphify-Labs/graphify) reads the code and builds a graph
(`graphify-out/graph.json`) to answer **structure** questions: what calls what, type hierarchy,
dependencies between packages. This is where it beats text search, which gives you the name but
not the relationship.

It is not a Marvin package. It is on by default, and Marvin installs it with `uv` when it is
missing. If that does not work, or if you write `não` (no) in the [record](tools.md), everything
else works the same.

## Is it worth it?

Yes, if you often ask structure questions: "who calls this", "what breaks if I change this
interface", "which packages depend on which". If your questions are "where is X" or "which file
has Y", text search is cheaper and is never out of date.

**Measured** on a repository of 195 Python files (2,640 nodes): a gain of **9.3 times** in
graphify's own test (not the advertised 71 times), and that compares it with *reading the whole
repository*. Against a targeted search, the graph only pays off for structure questions: to locate
a file it costs about 1,650 tokens, against about 18 for a glob.

## Install and use

It is a Python tool. Either one of these works:

```bash
uv tool install graphifyy
pipx install graphifyy
```

Check that it is on PATH (if this fails, the map step is skipped):

```bash
graphify --version
```

Build the map at the project root. With graphify recorded as `sim` (yes), a plain `marvin`
already does this; the flag forces it:

```bash
npx marvin-kb --graphify
graphify query "what calls the payment service"
```

## What it generates

Everything comes from reading the code locally, with no API key and no cost:

```
graphify-out/
├── graph.json        the graph, which graphify query reads
├── graph.html        opens in the browser, no server
├── GRAPH_REPORT.md   groups, central points, age
└── repos/            one extraction per sub-repository (monorepo only)
```

Naming the groups is the only part that needs an AI model, so by default they stay
`Community 0`, `Community 1`. `--graphify-label` names them using the `claude` CLI on your PATH,
with no API key, one call at a time: it costs minutes and quota. It only acts when the map is
built. `--graphify-rebuild` rebuilds an existing graph (use both to name it); the default never
overwrites. When extractions have to be merged in a monorepo, the previous graph is kept in
`graph.bak.json`.

## Monorepo

Sub-repositories are usually in the root `.gitignore`, because each one has its own git. graphify
respects `.gitignore`, so extracting from the root alone indexes everything **except** your code.
Measured in a monorepo with four sub-repositories: 2,783 of 2,854 nodes came from `.claude/` and
none from the product, with no warning.

Marvin finds the ignored sub-repositories (up to two levels down, so a folder with `repos/<x>`
also works), indexes each one and merges them all. If there is an `.agents/` folder, a copy of
`.claude/`, it also writes a `.graphifyignore` that leaves it out (an existing one does not
change). The path in the *Código tocado* (code touched) of a task may or may not include the
repository name (`repos/web/src/a.ts`): without it, the only repository that has the file wins; if
two have it, Marvin warns that it is ambiguous and links to neither.

**In a monorepo, do not run `graphify update .`**: it rereads only the root and erases the
sub-repositories from the graph. The right command is `marvin --graphify --graphify-rebuild`.
Marvin writes this warning in the generated `CLAUDE.md`.

## Notes go into the same graph

To link a note to code, graphify needs an AI model (measured: 93 thousand tokens for three tiny
files, with a result that changes every time, and the link between note and code was thrown away).
So Marvin reads the notes with fixed rules, without AI, and adds to `graph.json`:

- a relative link between notes becomes `references`;
- `pai:` (parent) in the header becomes `child_of`;
- a path in backticks in *Código tocado* becomes `touches` on the code.

A function that no longer exists becomes a warning, never an invented node. The gain:
`graphify affected "calculateRefund"` answers which task changes it and which code calls it.

## The map in Marvin commands

Measured on four real projects: in 23,745 agent turns, the graph was queried **twice**, both
times in a test. That is why Marvin itself queries the graph, without spending a model:

| When | What it answers |
|---|---|
| `marvin --us` (second time, with *Código tocado* filled in) | **Impact:** who depends on what the task touches (2 levels) and which other tasks go through the same code. It is written into the task |
| `marvin --status` | **Collision:** two active tasks in the same function, or one touching code that the other depends on. **Spread:** a task in 4 or more groups |
| `marvin --fechar` | **Drift:** uncommitted code or code committed today that is not in the *Código tocado* of any task that is active or was done today; applies to the root and each sub-repository (up to two levels down) |

## Automatic updates

The graph gets older with every commit and does not warn you. With graphify in use in a git
repository, `marvin` writes a `post-commit` that updates the graph in the background, and
`git commit` returns right away. It is on by default (a graph 11 days behind has been measured).
A project set up earlier gets it on the next `marvin`.

It is not `graphify hook install`, which rereads only the root and would erase the
sub-repositories. The Marvin hook runs `graphify update . && marvin --graph-docs` in a single
repository (`update` removes the notes from the graph and `--graph-docs` puts them back), and the
full cycle in a monorepo. If Marvin ran from the npx cache, the hook calls
`npx --no-install marvin-kb`, which only works with the package installed; otherwise the failure
only goes to the log.

- **It does not overwrite a `post-commit` that already exists.** It prints the line for you to add
  by hand. The only exception is an old hook written by Marvin itself, which is rewritten.
- With `core.hooksPath` (husky), git ignores `.git/hooks`: Marvin does not write there, warns and
  prints the line.
- In a git worktree it skips the hook.
- The hook lives in `.git/`, so it does not reach the team. Each clone gets its own when `marvin`
  runs.
- To turn it off: delete `.git/hooks/post-commit` (if the file is yours and you only pasted the
  line, delete the line) and run `marvin --no-graph-hook`. The flag only records the choice, so
  that the hook is not installed again; it does not delete the file. With the choice recorded,
  `--status` no longer reports the missing hook. Changing `graphify` to `não`
  in the record does not delete it either. Deleting only the file makes the next `marvin` write it
  again.
- To turn it back on: `marvin --graphify-git-hook`. `MARVIN_SKIP_GRAPH_HOOK=1 git commit …` skips
  it once.

Without the hook, update before you trust an answer, because the graph does not tell you it is out
of date. In a monorepo, use `marvin --graphify --graphify-rebuild`; in a single repository:

```bash
graphify update . && marvin --graph-docs
```

Running `marvin --graphify` again does not rebuild an existing graph, but it compares its date
with the code's date and warns if it got old.

## In git or not

By default `graphify-out/` and `.marvin/.status/` go into `.gitignore`, because a generated and
committed file gets old without warning and causes conflicts. To version them anyway, use
`marvin --track=grafo,status` (`--untrack=` undoes it). The choice is saved in
`.marvin/ferramentas.md` (`versiona: grafo=sim, status=não`, meaning graph yes, status no). The
flag wins over the record. With `sim`, Marvin does not add the line to `.gitignore`, and if the
line is already there it tells you to remove it, without editing.

## What it does not do

- **It does not run `graphify claude install`.** That command installs a hook that answers
  `MANDATORY: you MUST run graphify before reading` to every read and search, and checks the age
  of the target file only: it relaxes on the file you just edited and insists on everything else.
  An old graph that gives orders is worse than no graph. Marvin compares the graph with all the
  code and only warns.
- **It does not use graphify to read the notes.** Extraction runs with `--code-only`, with no AI
  key and no cost.
