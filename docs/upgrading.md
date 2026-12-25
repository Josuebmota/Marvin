# Upgrading a project already set up

[Back to the README](../README.md) · [Português](atualizar.pt-BR.md)

## Step by step

**1. Upgrade Marvin.**

```bash
npm i -g marvin-kb@latest
```

Without a global install, use `npx marvin-kb@latest` in place of `marvin` in the steps below.

**2. See what will change and run it, at the root of the project.**

```bash
marvin --dry-run
marvin
```

Pass the same `--tools` as at installation. Without it the value is `claude`, and a `CLAUDE.md` is
created if it does not exist.

**3. Read the warnings at the end.** Each one names the file and the missing part; most also say
since which version.

**4. If you want the new text of the commands and guides, regenerate.**

```bash
marvin --regenerar --dry-run
marvin --regenerar
```

## What happens to your files

Marvin only creates a text file when it does not exist. The side effect is that a file that already
exists stays at the version that created it. So, when you run it again, it checks whether the
generated files have the parts that newer versions added and **warns** about what is missing. It
does not rewrite the text: the file is yours and may have been edited on purpose.

A few things are adjusted automatically, all in a way that running twice changes nothing more: the
version stamp and the registry lines in `.marvin/ferramentas.md`, the `graphify-out/` and
`.marvin/.status/` lines missing from `.gitignore`, `"model": "sonnet"` in a `settings.json`
without `model`, the memory link and an old `post-commit` written by Marvin itself.

To see the current text of a missing block, set up a clean project in a throwaway folder:

```bash
mkdir marvin-ref
cd marvin-ref
marvin --no-git
```

Create the folder outside a project that already has a base, otherwise Marvin stops. This also
creates the memory link of that folder in `~/.claude/projects/`.

## `--regenerar` (regenerate)

It recreates these files with the current version's text:

- `.claude/commands/`: `retomar`, `us`, `fechar`, `refinar`, `continuar`;
- `Planejamento/README.md` and the team glossary (`Contexto/Equipe.md`);
- `.claude/agents/README.md`.

Before touching each one, it copies it to `.marvin/99_Backup/regenerar-<version>/` and checks the
copy byte by byte. If one does not match, it stops without removing anything. Here `.marvin/` is
the base folder; in an old project it may be `Docs/` or `.docs/`. At the end it lists the lines of
yours that the new text does not have. It does not touch `AGENTS.md`, `CLAUDE.md`, the memory note,
the tasks, the agents or the rest of `Contexto/`.

To go back, copy the file from the backup folder to its original place. In the backup, folder names
lose the leading dot (`.claude/` becomes `claude/`).

## The version stamp

`.marvin/ferramentas.md` keeps two lines: `marvin_montado:` (set up with, written once) and
`marvin:` (the last run). The list of warnings shows which version set up the base and which one is
running. A Marvin older than the base does not lower the stamp and asks you to upgrade. This
protection only exists in the versions that already include it.

When a session opens, the `base desatualizada` (outdated base) notice gives the cause. Marvin prints
these messages in Portuguese:

| Cause | How to fix it |
|---|---|
| `Marvin <new> > base <old>`: Marvin is newer than the stamp | run Marvin on the project |
| `N seções novas` (new sections): parts are missing in files that already exist | `marvin --regenerar`, for the files it recreates, or edit the file by hand. Just running it again does not fix it |
| ECC agents or skills missing: only with `ecc modo: tudo` (ECC mode: everything) | run Marvin on the project |

## In Claude Code

When the opening summary says `base desatualizada`, `/retomar` runs `npx marvin-kb --no-questions`
on the project before offering the options and reports what came in. `npx` may use a version
different from the installed one. If your `retomar.md` is old and does not do this, step 3 warns
you, and `--regenerar` fixes it.

The opening notice calls the same Marvin file that set up the project. If the setup was done with
`npx`, it points to the npx cache and may keep running the old version. With a global install this
does not happen. To change it, edit the command in `.claude/settings.json`.

If the project already had `.claude/settings.json`, Marvin does not touch its hooks: it prints the
snippet for you to paste (it only adds `"model": "sonnet"` if there is no `model`). Without the
snippet there is no opening notice.

## Very old layout

A base with `08_Memoria/` or `10_Decisoes/`: run `marvin --migrar` (migrate). It copies everything
to `99_Backup/antes-do-grafo`, checks it, moves it and rewrites the paths. What needs judgment is
listed at the end.
