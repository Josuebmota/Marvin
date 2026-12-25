# Tools

[Back to the README](../README.md) · [Português](ferramentas.pt-BR.md)

The AI tools that get a pointer file (`--tools`) are listed in
[installation](installation.md). This page is about what your project chooses to use on top of that.

## The `.marvin/ferramentas.md` record

Marvin notes there whether each tool is used: `sim` (yes) or `não` (no). Later runs read the
record instead of asking. A `não` written there is never overwritten unless you ask (`--use=`).

- **`graphify` and `ecc` are on by default and can be turned off.** A new record already says
  `sim`, with no question, and Marvin installs what is missing. If the install fails, it warns and
  goes on. If you write `não`, it respects that and warns that the default is `sim`. `ecc` only
  applies with `claude` in `--tools`. To refuse before the first run, see
  [installation](installation.md#what-changes-on-your-machine). Turning a tool off later does not
  remove what was already installed (the map hook is covered in
  [graphify](graphify.md#automatic-updates)).
- The reason for this default is cost. The graphify gain shows up in
  [structure questions](graphify.md#is-it-worth-it). ECC was measured on one task, with no cost
  gain.
- **`ponytail`, `playwright`, `impeccable` and `watch` are optional.** Marvin asks once, and only
  with a terminal. Without a terminal, it notes `não` and warns. If `ponytail` or `impeccable` is
  not found, it also notes `não`. `playwright` and `impeccable` are only offered when a
  `package.json` has a front end; `watch`, when its plugin exists in Claude Code.
- `--use=<tool>` changes it to `sim`. It takes a list (`marvin --use=graphify,ponytail`).
- `--no-questions` notes `não` for the optional tools it would ask about, even with a terminal.
- `--install` also installs `ponytail`, but only where the record says `sim`.

| Tool | What it does | Where it works | How to turn it on |
|---|---|---|---|
| `graphify` | builds the [code map](graphify.md) | any agent reads the result | on by default |
| `ecc` | copies ready-made agents and skills | Claude Code only | on by default; copies when asked |
| `ponytail` | asks the implementer for the simplest solution | Claude Code, Codex, Copilot CLI and others | `--use=ponytail` |
| `playwright` | requires proof in the browser for screen tasks | web front end and PWA | `--use=playwright` or answer the question |
| `impeccable` | points to a design kit you installed | projects with a front end, except Flutter | `npx impeccable install` and `--use=impeccable` |
| `watch` | tells agents to use the video analysis plugin | Claude Code only | install the plugin and use `--use=watch` |

In the record, the **Alcance** (reach) column says who can use what the tool produces.

**`graphify`.** Builds `graphify-out/graph.json`. Any agent reads the JSON and the markdown. The
hook that graphify itself offers works only with Claude and is not installed.

**`ponytail`.** Makes the implementer stop at the first step that solves the problem. It creates a
`## Ferramentas` (tools) section in `AGENTS.md` and a table of roles in `.claude/agents/README.md`
(dev yes; `tl`, `po` and `scout` no), only in a file generated now; a file that already existed
only gets a warning. It does not replace the invariants, reading the diff, or the tests.
Confidence **low**. Measured with no cost gain. It is a plugin with hooks, with one install per
tool, and Marvin only detects the Claude one: installed in
`~/.claude/plugins/installed_plugins.json`, active in `~/.claude/.ponytail-active`. In Cursor it
is hooks in `~/.cursor/hooks.json` or the rule file, and Marvin generates neither. In the other
tools, copy the rule file from the ponytail repository.

**`playwright`.** Puts this rule in an `AGENTS.md` generated now: a task that touches a screen
only closes with Playwright proof (a script of the flow and an image or
`playwright-cli snapshot`). A file that already existed only gets a warning. It is offered when a
`package.json` (at the root or in a subfolder, up to 3 levels) has a web front end. The install is
not detected. It does not cover React Native or Expo without `react-dom`, nor Flutter. Confidence
**low**: not measured.

**`impeccable`.** With `--use=impeccable`, an `AGENTS.md` generated now gets a short section; one
that already existed only gets a warning. Marvin **never installs or copies** it. It detects the
`SKILL.md` in `skills/impeccable/` under `.claude/`, `.agents/` or `.github/` (in the project), or
in `~/.claude/skills/impeccable/` (in the user profile), or in an `impeccable@…` plugin (user or
this project). `~/.impeccable/` does not count. The *live* and *Apply* modes are left out,
`PRODUCT.md` and `DESIGN.md` stay yours, and no agent is told to use it. Confidence **low**: not
measured.

**`watch`.** With `--use=watch`, an `AGENTS.md` generated now gets one paragraph ("to analyze
video, use `watch`"); one that already existed only gets a warning. The order of engines (local;
if it fails, Google; whichever exist; private video only on local) is written in the record line,
so you can edit it. It is only offered when a `watch@…` plugin is installed for the user or for
this project. Marvin does not install it, does not configure it, and does not touch
`~/.config/watch`. Confidence **low**: not measured.

## ECC catalog

[ECC](https://github.com/affaan-m/ECC) is a third-party catalog of ready-made agents and skills.
With `claude` in `--tools`, Marvin downloads it to `~/.claude/plugins/` with the command
`claude plugin marketplace add`; only the declaration stays in the project. By default the install
**copies nothing** into the project:

```bash
marvin --ecc                 # lists what the project suggests (language, framework, database and authentication)
marvin --ecc <id>            # copies only that agent or skill
```

- To go back to copying by language and framework at install time, write this on its own line in
  `ferramentas.md`: `ecc modo: tudo` (mode: all).
- `ecc fora: <id>, <id>` (ECC out) in the same file excludes an item. If you delete a copy by
  hand, write this line so that Marvin does not copy it again.
- To remove, use `marvin --ecc --remover <id>` or `--todos` (all). It writes the `ecc fora:` line
  for you. The rules are in [commands](commands.md).
- Hooks, always-loaded rules and commands are never copied, because they cost context in every
  session. ECC's own installer brings, with one `--with`, 67 agents, 94 commands and 122 rules;
  that is why Marvin copies only the files.
- The copy gets `model` and `effort` from the cost table in the glossary, without the
  "MUST BE USED" and "Use PROACTIVELY" lines, so that nothing calls itself. An agent that already
  exists is not touched.

## AI inventory

The activity guides the roles, the skills and the choice of model and effort. A role does not
force a vendor.

With a terminal, Marvin asks which tool runs the session, which AIs you have, how you access each
one, and whether they are already configured in that tool. The starting list is Claude,
Codex/OpenAI, MiniMax, DeepSeek, Gemini, Grok and Jev. New entries are up to you. One capable AI
can take on several roles.

The answers are saved in `.marvin/.local/disponibilidade.json`, kept out of git by a local
`.gitignore`, even with `--no-git`. Here `.marvin/` is the folder of the knowledge base; in an old
project it may be `Docs/` or `.docs/`. There are no credentials, no authentication and no model
calls. Choices that already exist are never overwritten: to change them, edit the JSON. Declaring
something does not prove that it works, so check before you use it. A missing file means
**not informed**, not "no access".

Without a terminal or with `--no-questions`, the questions stay pending. In a script:

```bash
marvin --tools=codex --executor=codex --ai=codex:subscription:yes
marvin --tools=opencode --executor=opencode --ai=deepseek:api:yes --ai=minimax:api:unknown
```

`--executor` says which tool the session runs in. `--tools` generates the files. Neither one
connects a provider. Access: `subscription`, `api`, `local` or `unknown`. Configured: `yes`, `no`
or `unknown`. `--ai=none` says there is no access to any. `--dry-run` never asks and never writes;
what comes from flags appears in the plan. An invalid value fails before anything is written.

The `Contexto/IA.md` file (`IA.md` in the old knowledge base) holds the procedure and the policy
for choosing: activity, roles, skills, capabilities, and then the possible model, tool and effort.
It is read when needed, without loading the catalog in every session. It does not promise a fixed
vendor, an automatic switch when a quota runs out, or a measured saving. Each capability (text,
image, video) is checked separately.

## Related third-party tools

Marvin does not detect or configure any of these.

- **[`claude-code-setup`](https://github.com/anthropics/claude-plugins-official/tree/main/plugins/claude-code-setup)**,
  an official Anthropic plugin. It reads the code and **recommends** automations (MCP servers,
  skills, hooks, subagents, commands), without writing anything. It answers "what should I
  adopt?". Marvin writes the structure, and not only for Claude. The two complement each other.
- **[Superpowers](https://github.com/obra/superpowers).** Runs a plan with a new subagent per task
  and a review after each one. Good for long runs without supervision. It keeps specs and plans in
  `docs/superpowers/`, so use it to execute and keep the decisions in the `Sobre.md` (about) note
  of each task.
- **[Agent Skills](https://github.com/addyosmani/agent-skills).** Skills per stage (spec, plan,
  build, test, review, security) for Claude Code, Codex, Cursor and others. Its spec and plan
  overlap with `Sobre.md` and with the `po` and `tl` roles, so the decisions stay in the task. It
  is stronger on security (`security-and-hardening`: threat model, secrets, SSRF, dependencies).
