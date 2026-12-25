# Commands and flags

[Back to the README](../README.md) · [Português](comandos.pt-BR.md)

`marvin` assumes a global install (`npm i -g marvin-kb`). Without it, use `npx marvin-kb`. Run it
at the project root. `marvin --help` prints the same list and writes nothing.

Here, **US** is a task, and **Rumo** (course) is the section of its note where changes of
direction go.

## Setup

```
--tools=<list>    files to generate. default: claude
                  valid: claude, codex, copilot, cursor, aider, zed, opencode
                  running again with another list adds what is missing
--dry-run         shows everything it would do, without writing
--check           checks the memory link and exits with a non-zero code if it is broken.
                  Writes nothing. Run it after moving the folder
--no-git          does not run git init or create .gitignore
--regenerar       recreates the generated commands, Planejamento/README.md, the team glossary
                  and agents/README.md with the text of the current version, with a copy in
                  99_Backup first (checked byte by byte); lists the lines of yours that the new
                  text does not have. Combine with --dry-run to see the plan. See upgrading
--migrar          old layout (08_Memoria/, 10_Decisoes/) to the current one. Makes a copy,
                  moves, rewrites paths; what needs judgment is listed at the end
--clean-legacy    removes leftovers of old orchestration tools
```

## Status and gates

```
--status          report, read-only: active USs with their last Rumo, progress per Epic,
                  last release, fixed context, tokens spent, age of the code map. Exits
                  non-zero when there is something to fix: broken pointer in the note, a done
                  US still in the note, a note that became a report, two active USs in the same
                  function of the map, invalid state, paused without "espera:" (waiting for),
                  code map without the update hook, or a knowledge base in the old layout.
                  It also warns, without changing the exit code, about broken .md links in
                  other notes, a done US without Evidência (evidence) outside the note, a
                  repeated US id and an item left to fill in
   --curto        only active USs and warnings, no header, always exits 0. It is what the
                  session opening notice runs; it also warns about fixed context above the
                  limit and a note that became a report
   --html         also writes .marvin/.status/index.html and records one point per commit in
                  historico.jsonl. See panel
--painel          live panel on 127.0.0.1, read-only, until Ctrl+C. See panel
   --porta=<n>    another port (0 = any free one); the default is fixed by the folder name
--higiene         read-only, for continuous integration or a hook: exits 1, with one line per
                  finding (file:line: reason and what to do), when the note lists a concluida
                  (done) or cancelada (cancelled) US, points to a file that does not exist,
                  keeps the sample _(uma frase)_ (one sentence), or there is an ativa (active)
                  US outside the note. Ends with "marvin higiene: N problema(s)". Old layout or
                  no .marvin: warns and exits 0
--higiene-hook    optional: records "hook de higiene: ligado" (hygiene hook: on) in
                  .marvin/ferramentas.md and installs .git/hooks/pre-push, which runs
                  --higiene and blocks the push only when it failed (exit 1 and the line
                  "marvin higiene: N problema(s)", N > 0). Any other failure (no node, old
                  marvin, error) warns and lets the push go. MARVIN_SKIP_HIGIENE=1 skips it
                  once. It reads the working folder, not what goes in the push. It does not
                  overwrite a pre-push you already have (it prints the line to paste); with
                  core.hooksPath (husky) or in a worktree it does not write the hook
--no-higiene-hook removes the line from the record; the hook file stays (without the line it
                  exits 0)
```

## Tasks

```
--us <path>       opens a US: Novos|Manutencao/<Epic>/<Feature>/<US>. Creates the missing
                  Sobre.md (about) notes and puts the pointer in the note
   --refinada     born as "estado: refinada" (state: refined): in the queue, outside the note.
                  /refinar uses it
   --anotada      born as "estado: anotada" (noted): one per annotation, outside the note and
                  outside the queue. --status and --html list them (--curto only counts them).
                  Cannot be combined with --refinada, --ativa or --pausar
   --pausar "<w>" on a US that already exists: "estado: pausada" (paused), "espera: <w>" and
                  "desde:" (since) with today's date, plus one line in Rumo. Same wait: writes
                  nothing; a different one: only "espera:" changes in the header, and Rumo gets
                  another line. Never creates the US
   --ativa        back to "estado: ativa", removes espera and desde, adds a line in Rumo
--prontas         read-only: the refined USs that can already start, those waiting for one US,
                  those waiting for two or more, and invalid dependencies (unknown id, cycle).
                  Reads "**Depende de:** US-1, US-2" or free text ("Depende da US-108",
                  "Espera a US-76")
--fechar          read-only: code that changed in git (uncommitted and today's commits) and is
                  not in the "Código tocado" (code touched) of any US that is active or was
                  done today. /fechar runs it
--release <v>     every done US that is not in any Releases/*.md goes into Releases/<v>.md
                  (requires Evidência) and leaves the note. No tag and no commit; it prints
                  the git tag for you to run
--worktrees       read-only, removes nothing: the git worktrees except the main one. Separates
                  those you can remove (clean and already in the main HEAD; prints the
                  git worktree remove), those with uncommitted changes, and the clean ones with
                  commits outside HEAD. Locked, missing from disk, the current one, those with
                  ignored files and those whose path has a special character are listed apart,
                  with no command. Then it lists the local branches already merged into the
                  main one, each with git branch -d "<branch>" (up to 20, then "e mais N",
                  meaning "and N more"; never the current, the main or a worktree's branch,
                  never -D, never remote). --status --curto reminds you from 10 worktrees or
                  20 merged branches
```

## Code map

Details in [graphify](graphify.md).

```
--graphify          builds the map (needs graphify on PATH). Without the flag, the record
                    decides. Sub-repositories ignored by the root are read separately and merged
--graphify-label    names the groups of the map using the claude CLI on PATH. Off by default:
                    one call at a time, it costs minutes and quota. On an existing map, add
                    --graphify-rebuild
--graphify-rebuild  rebuilds an existing map (the default does not overwrite)
--graphify-git-hook forces the .git/hooks/post-commit that updates the map. It is already
                    installed by default; the flag also undoes a recorded opt-out
--no-graph-hook     does not install that hook and records "hook do grafo: desligado" (graph
                    hook: off). Does not delete a hook already installed
--graph-docs        puts the notes back into graph.json and exits; honors --dry-run
```

## Tools and AIs

Details in [tools](tools.md).

```
--use=<tool>        records "sim" (yes) without asking; takes a comma-separated list
--no-questions      does not ask: records "não" (no) for optional tools and leaves the AIs
                    pending
--install           accepted, but not needed for graphify and ECC, which install themselves.
                    Installs ponytail only where the record says "sim". A failure becomes a
                    warning and exits 0
--executor=<id>     tool the session runs in (those of --tools, or other)
--ai=<id>:<access>:<configured>
                    available AI; repeat for several. --ai=none declares none. Requires
                    --executor
--track=<list>      versions in git what is generated: grafo (graphify-out/), status
--untrack=<list>    (.marvin/.status/). --untrack undoes it. Saved in ferramentas.md
--ecc [<id>[,<id>]] ECC catalog: without an id, lists what the project suggests (model, effort,
                    copied or not, "ecc fora:"); with an id (or --ecc=<id>), copies it to
                    .claude/ and exits without setting up anything else. Without the catalog,
                    warns and exits 0. Honors --dry-run
--ecc --remover <id>[,<id>] | --todos
                    removes copies made from ECC, with no backup (the catalog recreates them),
                    and notes the id in "ecc fora:". A copy that differs from the catalog
                    (edited, old, or a project skill with the same name) is listed and kept;
                    only --forcar (force) with a named id removes it (--todos never forces).
                    One with a symbolic link, unreadable, or that did not come from ECC is
                    never removed. Honors --dry-run
--help, -h          help; writes nothing
```

## Old names

`--ferramentas=`, `--limpar-legado`, `--limpar-ruflo`, `--sem-git`, `--sem-perguntas` and
`--usar=` still work, so that nobody's script breaks.
