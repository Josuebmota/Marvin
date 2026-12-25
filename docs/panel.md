# Panel

[Back to the README](../README.md) · [Português](painel.pt-BR.md)

There are two things: the **live panel** (a local server) and the **status page** (a file). Neither
of them changes the notes. To change something, edit the task `Sobre.md` (the task note).

On this page, a **US** is a task, and **Epic** and **Feature** are the groups above it.

The screens are in Portuguese. This page keeps the names as you see them, with the English meaning
in parentheses the first time.

## Live panel: `marvin --painel`

```bash
marvin --painel                 # prints http://127.0.0.1:<port>/ and serves until Ctrl+C
marvin --painel --porta=8123    # another port (0 = a free one)
```

It uses the same calculation as `marvin --status`. It updates by itself when a note, a commit or
the code map changes.

**Security.** It listens only on 127.0.0.1, refuses another `Host` name and another origin, and
writes nothing. It has no password: anyone on the same machine can read it.

**Port.** It is fixed, calculated from the name of the project folder. If it is taken, it says by
whom and exits, without switching on its own.

### Screens

- **Início** (home): what is in progress, what is waiting for you, and the steps of the active and
  queued tasks. The list of epics, with the features of each one, opens from here.
- **Quadro** (board): one column per open state; done and cancelled together in the last one. Each
  card says which step the task is in. Below, "O que pode andar junto" (what can move together)
  splits the active and queued tasks by the code they touch.
- **Roadmap:** a timeline by task or by epic. A solid bar is a real date (from git and from the
  notes). A dashed bar is a forecast, made from the time taken by the tasks that git saw being
  finished, chained by what each one needs (`depende`, or the task cited in `espera`). With fewer
  than 10 of them, it shows the order and no dates. A date that is not a finishing date is never
  called one.
- **Equipe** (team): the positions, who calls whom, the steps each role has ahead or has already
  done, and the skills, with how many times each one ran and how many calls came from outside the
  main session.
- **IAs** (AIs): the main provider, the helpers, the model of each tier and the models of the
  project.
- **Custos** (costs): what the records cost in the last 7, 30 or 90 days: spend per day, the four
  parts of the bill, where you can cut and the split by model, role and task. It is an estimate at
  API price, measured when the screen opens (the first time takes a few seconds) and never written
  to disk. The same data is at `/api/custos`.
- **Escritório** (office): one desk per role, in two views (**Esperando você**, waiting for you,
  and **Agora**, now), with the records of the day and the skills of the project. Nobody appears
  doing something that the records or the notes do not prove. Characters and furniture are from
  [Habblaud](https://github.com/marmottajr/habblaud), by Márcio Junior, MIT license, carried inside
  `marvin.mjs` with the license text.
- **Cérebro** (brain): the project as a sky. Each core is an epic or an area; each star is a task,
  a note or a function. Clicking a star leaves only what is linked to it, and the list beside it
  does the same from the keyboard. It includes the links of the notes, the code each task touches
  and the calls between functions from the graphify map (without it, only the files the tasks
  touch). Left out are the automatic list "Outras US no mesmo código" (other tasks in the same
  code), what git ignores (except when the whole base is outside git) and, in a large project, what
  goes over the screen limit, with the cuts written at the bottom. A note from outside the base
  (README, `docs/`) is read again when the screen opens or when something in the base changes.
- **Alertas** (alerts) and **Esperando você** (the tasks that only move with an answer or an action
  from you).
- One page per task, with the map around the *Código tocado* (code touched). A task link opens a
  side drawer on any screen.
- **Contexto fixo** (fixed context; the ring on the side rail, or the bottom of the page on a
  phone): what goes into every session and how much of the ceiling it takes.

### Who is working now

At the top of the board, the **Atividade** (activity) line says how many are working. When open, it
shows who worked today and who is working: the main session, the subagents and the workflow agents,
with role, current action, task (when it can be known), start, end and duration.

The data comes from the Claude Code records of this project (`~/.claude/projects/<this project>`),
read only while someone is looking at the panel, without writing anything. Atividade carries no
prompt, answer, command, file name, session id or cost. An agent with no role appears as
`ajudante sem papel` (helper with no role), and one that is not on the project team, as `outro`
(other). "Trabalhando" (working) requires a record less than 2 minutes old; with no proof that it
finished, the screen says how long it has been without a signal. Sessions opened in a worktree or a
subfolder, and other tools, do not appear.

## Status page: `marvin --status --html`

`--status` is the report in text. With `--html`, it writes the same measurement to
`.marvin/.status/index.html`: a single file, with no library, that opens directly in the browser
(`file://`). The only external resource is the Google Fonts stylesheet; without a network, the
system font is used. In Claude Code, the session opening notice generates the page again at each
session. The first time, `.marvin/.status/` goes into the project `.gitignore`, if it exists and
you do not version the folder.

The page has a tab called **painel** (panel; it is not the live panel). From top to bottom:

1. **Corrigir** (fix): each inconsistency found, with a link to the file. With none, a green line.
2. **Four cards:** fixed context, active tasks, done tasks and equivalent API cost, each with the
   difference since the previous commit. They are links to the sections below.
3. **Em andamento** (in progress): the tasks in the memory note, with state and last Rumo (direction) entry.
4. **Perguntas abertas** (open questions): the `- ❓` items of the active and queued tasks.
5. **Tendência** (trend): a chart with one tab per measure (fixed context, tasks, map age, cost)
   and one point per commit, kept in `historico.jsonl`.
6. **Tokens:** per day and per model, read from the Claude Code records of the project, with cost
   per turn and per day, and how much of each turn is fixed context (the rest is the conversation).
7. **Roadmap:** the tasks in lists, by state.
8. **Planejamento** (planning): the Epic, Feature and US tree, which opens and closes (open where
   there is something active). Each item shows the state, the last Rumo, the link to `Sobre.md` and
   the **◎** button, which focuses the item in the network.
9. **Decisões** (decisions): links to the notes in `Contexto/Arquitetura/`.
10. **Contexto fixo:** what loads in every session, in tokens.
11. **A rede** (the network): the base as a graph (Epic, Feature, US, flows and the code they
    touch), closed by default. One click lights up the neighbors and dims the rest; click the
    background to clear; double click opens the file.

The **visão do dono** (owner view) tab is the same measurement in words, with no task code on the
screen (the code appears when you hover): a summary with a bar by state, what is in progress, the
queue in the order of `--status`, **o que depende de você** (what depends on you: the open
questions of the unfinished tasks, `- ❓` items in `Sobre.md`) and one block per epic with a
progress bar, only the open tasks by feature (the done ones are just counted; hovering shows the
"Pronto quando", done when), a filter by state and a search. If there are repositories inside the
project (up to two folders down), it shows the `main` of each one and the other local branches.

Light and dark follow the system; the `tema` (theme) button pins one. The pixel art hand in the
header stops moving when the system asks for less motion.

### About the cost

The tokens are **measured**: they come from the usage recorded in each assistant message in
`~/.claude/projects/<project>/*.jsonl`. The dollar value is what those tokens **would cost on the
API price list** (a dated table inside the script; reading from the cache costs about 0.1×, writing
to the cache about 1.25×). On a flat plan, the real spend is the subscription: the number says how
much API usage it is giving you, not what you paid. Cache reads are usually about two thirds of it,
because each turn reads the whole context again.
