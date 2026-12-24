#!/usr/bin/env node
/**
 * marvin — scaffolds a project's knowledge architecture.
 *
 * The script's OUTPUT is in English (the repo is public); the knowledge base it
 * writes, the agents and the commits stay in Portuguese.
 *
 * Run it FROM the project root:
 *     marvin --help       ← exits without writing anything
 *     marvin --dry-run    ← shows the plan, writes nothing
 *     marvin
 *     marvin --tools=claude,codex
 *     marvin --clean-legacy
 *     marvin --no-git
 *     marvin --graphify
 *
 * The architecture:
 *
 *     <project>/
 *     ├── AGENTS.md               source of truth — read by ANY tool
 *     ├── CLAUDE.md               only what is specific to Claude Code
 *     ├── .claude/
 *     │   ├── agents/             the team (you write it)
 *     │   ├── skills/             shared procedures (you write them)
 *     │   └── commands/retomar.md entry point: /retomar in a new chat
 *     └── .marvin/                ← knowledge base, organized as a GRAPH
 *         ├── Contexto/           what the project IS
 *         │   ├── Sobre.md        root node — links to the flows
 *         │   ├── Fluxos/         one .md per flow, born when a flow is analyzed
 *         │   ├── Arquitetura/    how it was designed; structural decisions live here
 *         │   └── Design/         only if there is a front end
 *         ├── Planejamento/       what is being DONE: Epic/ → Feature/ → US/
 *         │   ├── Manutencao/     every node has a Sobre.md with state, parent and Rumo
 *         │   └── Novos/
 *         ├── Fontes/             support material (Externas.md: what lives outside)
 *         ├── Releases/           <version>.md — index of what shipped, with evidence
 *         └── Memoria/            ← memory, REAL FILES under version control
 *             └── onde_paramos.md the single entry point; only pointers to active USs
 *
 *     The previous layout (08_Memoria/, 10_Decisoes/…) is still detected and NOT
 *     moved — moving is the human's decision. The script only warns. The reason for
 *     the change is in .marvin/10_Decisoes/organizacao-por-grafo.md of this repository.
 *
 * PORTABILITY: the durable part (AGENTS.md + .marvin/ + memory) is plain markdown and
 * migrates whole to Codex, Cursor, Aider, Zed, opencode. Only the agents' frontmatter,
 * the slash commands and the memory auto-load belong to Claude Code — and of those,
 * only the auto-load is lost: the memory files stay, because they live in the repo.
 *
 * The central trick is the INVERTED JUNCTION:
 *
 *     ~/.claude/projects/<path>/memory  ──junction──►  .marvin/Memoria/
 *
 * Claude writes to its default path and the files are born inside the repository.
 * Plain-markdown memory in the repository, a single source.
 *
 * What it does NOT do — on purpose:
 *   It does not write the agents nor the CLAUDE.md. That requires knowing the
 *   project's traps, and a generic agent is worse than no agent. Use the companion
 *   prompt: https://github.com/Josuebmota/Marvin/blob/main/PROMPT.md
 *
 * A project that came from another tool (claude-flow/ruflo, etc.) has an extra
 * cleanup step — it only shows up if the script detects the artifacts.
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { execSync, execFile, execFileSync } from 'node:child_process';
import readline from 'node:readline/promises';
import { fileURLToPath } from 'node:url';

const ROOT = process.cwd();

// Flags in English (the repo is public). The old Portuguese names still work as
// aliases: renaming a flag without an alias would break whoever already has a script
// or a shell alias built — exactly the backward compatibility step 10 defends.
const hasFlag = (...names) => names.some(n => process.argv.includes(n));
const CLEAN = hasFlag('--clean-legacy', '--limpar-legado', '--limpar-ruflo');
const NO_GIT = hasFlag('--no-git', '--sem-git');
// Shows everything it would do and writes nothing — no file, no junction, no git init.
const DRY = hasFlag('--dry-run');
// Optional and never required: builds graphify's code graph for structural queries.
// Does NOT use `graphify hook install` — see step 8b for why (the post-commit is Marvin's own, US-80).
// `let`: without the flag, the decision comes from the `.marvin/ferramentas.md` record (block 0b).
let GRAPHIFY = hasFlag('--graphify');
// Ponytail (Claude Code plugin): has no flag of its own — only the record decides (block
// 0b, `--use=ponytail`). Turns on the section in AGENTS.md and the roles table in agents/README.
let PONYTAIL = false;
// Playwright CLI (US-34): no flag of its own either — the record (block 0b, `--use=playwright`)
// decides. Turns on the browser-evidence rule in the generated AGENTS.md.
let PLAYWRIGHT = false;
// Impeccable (US-106): the owner installs it; Marvin only detects, offers and records (`--use=impeccable`).
// Turns on a short section in the generated AGENTS.md.
let IMPECCABLE = false;
// watch (US-113): video-analysis plugin the owner installs; same rule as Impeccable (`--use=watch`).
let WATCH = false;
// ECC (US-60): the catalog the team's agents/skills come from; the record decides, like ponytail.
let ECC = false;
// Names the communities using the `claude` on PATH (graphify's claude-cli backend, which
// asks for no key). Off by default on purpose: that backend is forced to ONE call at a
// time, so on a graph of ~130 communities the run takes minutes and burns the subscription
// quota of whoever ran it. Spending time and quota without asking is not a default.
const GRAPHIFY_LABEL = hasFlag('--graphify-label');
// Rebuilds the graph even if it already exists. Without it, running twice does not
// rebuild (invariant 2). It exists because in a monorepo `graphify update .` does NOT
// work: it re-extracts only the root, and the root is exactly what has no code inside.
const GRAPHIFY_REBUILD = hasFlag('--graphify-rebuild');
// Writes `.git/hooks/post-commit` so the graph refreshes itself after the commit.
// Does NOT use `graphify hook install`: that one rebuilds the repository ROOT, which in
// a monorepo is precisely the path that drops the sub-repos from the graph — it would automate the bug.
// US-80: ON by default whenever graphify is in use and the project is a git repository, because a graph that
// ages silently was measured in the field (11 days behind). The cost stays visible: a hook lives in `.git/`, is
// not versioned and fires invisibly, so the install says so in a line and `--no-graph-hook` turns it off and
// records the choice in ferramentas.md (the next run does not re-enable it). `--graphify-git-hook` is the
// force: it also lifts a recorded opt-out. Someone else's post-commit is never touched (invariant 1).
const GRAPHIFY_GIT_HOOK = hasFlag('--graphify-git-hook');
const NO_GRAPH_HOOK = hasFlag('--no-graph-hook');
// US-150: the pre-push that runs the `--higiene` gate. OPT-IN (the owner's call, 22/12/2026): `--higiene-hook` records the
// consent line `hook de higiene: ligado` in ferramentas.md and installs `.git/hooks/pre-push`; `--no-higiene-hook` removes
// the line and leaves the hook file alone. Same rules as the graph hook: someone else's pre-push is never touched (invariant 1).
// (flags match exactly, so neither of these two runs the `--higiene` gate itself.)
const HIGIENE_HOOK = hasFlag('--higiene-hook');
const NO_HIGIENE_HOOK = hasFlag('--no-higiene-hook');
// Only diagnoses the mount and exits non-zero if it is broken.
// Writes nothing — neither in the repository nor in the profile.
const CHECK = hasFlag('--check');
// --use=graphify  [alias: --usar=]  flips the record to `sim` without asking.
// --no-questions  [alias: --sem-perguntas]  assumes `não` even with a terminal (CI, script).
// accepts --use=a,b and also --use=a --use=b — the repeated flag was swallowed by find (15/09)
const USE = new Set(process.argv.filter(a => a.startsWith('--use=') || a.startsWith('--usar='))
  .flatMap(a => a.split('=').slice(1).join('=').split(',')).map(s => s.trim().toLowerCase()).filter(Boolean));
const NO_QUESTIONS = hasFlag('--no-questions', '--sem-perguntas');
// --install (US-50): runs the install commands of tools the record says `sim` but the machine lacks.
// US-59/US-71: graphify and ecc are mandatory (cost) and install themselves WITHOUT the flag; it stays accepted.
// Ponytail is optional again (US-68 measured no gain): the flag installs it only where the record says `sim`.
const INSTALL = hasFlag('--install');
// --regenerar (US-58): backs up and removes the generated command/glossary files so the normal blocks recreate them from the current template.
const REGENERAR = hasFlag('--regenerar');

// --tools=claude,codex,cursor  (default: claude)   [alias: --ferramentas=]
// Running again with a different list ADDS the missing adapter; nothing is removed.
const VALID_TOOLS = ['claude', 'codex', 'copilot', 'cursor', 'aider', 'zed', 'opencode'];
const argTools = process.argv.find(a => a.startsWith('--tools=') || a.startsWith('--ferramentas='));
const TOOLS = (argTools ? argTools.split('=').slice(1).join('=') : 'claude')
  .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
const invalidTools = TOOLS.filter(f => !VALID_TOOLS.includes(f));

// --curto is hook output: no header and no color — it goes straight into the agent's context.
const SHORT_HOOK = process.argv.includes('--curto');
const log = (s = '') => console.log(SHORT_HOOK ? String(s).replace(/\x1b\[[0-9;]*m/g, '') : s);
const ok = (s) => log('  \x1b[32m✓\x1b[0m ' + s);
const warn = (s) => log('  \x1b[33m!\x1b[0m ' + s);
const err = (s) => log('  \x1b[31m✗\x1b[0m ' + s);
const info = (s) => log('    ' + s);
const okReal = ok, infoReal = info, warnReal = warn;

// ── --help / -h. Exits BEFORE anything else: a script that writes to the repo and
// creates a link in the user's profile cannot scaffold the project when someone types
// the flag everyone uses to "see what this does".
if (hasFlag('--help', '-h')) {
  log(`
marvin — scaffolds a project's knowledge base for working with AI agents.

Run it FROM the project root:
    marvin [flags]                      after  npm i -g marvin-kb
    npx marvin-kb [flags]               without installing
    node <path>/marvin.mjs [flags]      from a clone

Flags:
  --tools=<list>    adapters to generate. Default: claude
                    valid: ${VALID_TOOLS.join(', ')}
                    running again with a different list ADDS what is missing
  --check           diagnose the memory mount and exit non-zero if it is broken.
                    Writes nothing. Use it after moving or renaming the project
  --dry-run         print everything it would do, write nothing
  --no-git          skip git init and .gitignore
  --clean-legacy    remove leftovers from old orchestration tools
  --graphify        build a code graph for structural queries (needs graphify on PATH).
                    Without the flag, graphify found on PATH is recorded as \`sim\` in
                    .marvin/ferramentas.md without asking; later runs read the record.
                    indexes gitignored sub-repos separately and merges them, so a
                    monorepo does not end up with a graph missing all of its code
  --graphify-label  name the graph communities using the \`claude\` CLI on PATH.
                    Off by default: one call at a time, so it costs minutes and quota
  --graphify-rebuild  rebuild an existing graph (the default never overwrites one)
  --graphify-git-hook  force the post-commit hook (.git/hooks/post-commit) that refreshes the graph.
                    It is already installed by default when graphify is in use and the
                    project is a git repository; this flag also lifts a recorded opt-out.
                    Never overwrites a post-commit you already have, except an old one
                    Marvin wrote itself (signature "marvin — atualiza o grafo"), which
                    is rewritten to also run --graph-docs
  --no-graph-hook   do not install the post-commit hook, and record the choice in
                    .marvin/ferramentas.md (\`hook do grafo: desligado\`) so later runs do not
                    re-enable it. To turn it back on:  marvin --graphify-git-hook
  --graph-docs      put the knowledge base back into graphify-out/graph.json and exit
                    (what the post-commit hook runs after \`graphify update .\`);
                    needs an existing graph, honors --dry-run
  --use=<tool>      record \`sim\` for an optional tool without asking (alias: --usar=)
  --install         graphify and ecc are MANDATORY (cost): the ones this machine lacks
                    install themselves, no flag needed (the ecc catalog at project scope,
                    graphify via uv in the user profile, by nature). The flag is accepted
                    and also installs other tools the record says \`sim\` (ponytail is optional:
                    only where the record says \`sim\`). A failure warns, exits 0
  --ecc [<id>[,<id>]]  ECC catalog, on demand. Without id: read-only list of what the project's
                    stack suggests (model · effort, copied or not, \`ecc fora:\`). With id(s) (or
                    --ecc=<id>): copies the agent/skill into .claude/; an existing one is never
                    touched. Exits without assembling anything else; honors --dry-run. The install
                    copies nothing from the catalog unless ferramentas.md has \`ecc modo: tudo\`
  --ecc --remover <id>[,<id>] | --todos   removes copies made from the ECC (an agent with the
                    \`# origem: ECC\` mark, a skill whose id is in the catalog), no backup (the catalog
                    recreates it), and records the id in \`ecc fora:\`. A copy that differs from the
                    catalog (edited, an older copy, or a project skill named like a catalog one)
                    is listed and kept; only --forcar WITH a named id removes it (--todos never
                    forces). One with a symlink (in it or above it), unreadable, or without the
                    mark is never removed. Honors --dry-run
  --regenerar       rebuild the files Marvin generates from the current template: the
                    /retomar /us /fechar /refinar /continuar commands, Planejamento/README.md,
                    the team glossary and .claude/agents/README.md. Each existing one is
                    copied to <docs>/99_Backup/regenerar-<version>/, the copy is verified
                    byte-identical, and only then the original is removed and recreated.
                    Never touches AGENTS.md, CLAUDE.md, the note, USs, agents or other Contexto/.
                    Lists the lines of yours that are not in the new text. Works with --dry-run
  --no-questions    assume \`não\` for every OPTIONAL tool (playwright, impeccable, watch), even with a terminal
                    skip AI availability questions; undeclared access stays unknown
  --executor=<id>   declare the session tool (${VALID_TOOLS.join(', ')}, other)
  --ai=<id>:<access>:<configured>  declare available AI; repeat for multiple options
                    ids: claude,codex,minimax,deepseek,gemini,grok,jev
                    access: subscription,api,local,unknown; configured: yes,no,unknown
                    requires --executor; --ai=none declares no access
                    local inventory only: no authentication, inference or routing
  --track=<list>    version the derived output instead of git-ignoring it: grafo (graphify-out/),
  --untrack=<list>  status (.marvin/.status/). Recorded in .marvin/ferramentas.md as
                    \`versiona: grafo=sim, status=não\`; the flag wins over the record, and with
                    neither the derived output is NOT versioned. A line already in .gitignore
                    is reported, never removed
  --status          dashboard, read-only: active USs with their last Rumo, progress per
                    Epic, last release, fixed context, graph age. Exits non-zero when the
                    note and the nodes disagree. Run it when you open a session
     --curto        only active USs and warnings, always exit 0 — for the session hook
     --html         also writes .marvin/.status/index.html and records one point per
                    commit in historico.jsonl: the trend of fixed context, USs, graph age
  --higiene         read-only gate for CI or a hook: exits 1 with one line per finding
                    (\`file:line: reason — fix\`) when the note lists a concluida or cancelada
                    US, points to a missing file, keeps the \`_(uma frase)_\` placeholder, or
                    an ativa US is outside the note. Always ends with \`marvin higiene: N
                    problema(s)\`. Old layout and no .marvin: warns, exits 0
  --painel          serves this project's panel on http://127.0.0.1:<port>/, read-only, until
                    Ctrl+C: board by state, epics, alerts and a page per US with the graph around
                    it. Updates by itself when a note, a commit or the graph changes. The port is
                    fixed per project folder name; if it is taken, it says by whom and exits.
                    Also who is working now, read from this project's Claude Code records: role,
                    action, US and times, never the content of a conversation
     --porta=<n>    another port (0 = any free one)
  --higiene-hook    opt-in: records \`hook de higiene: ligado\` in .marvin/ferramentas.md and installs
                    .git/hooks/pre-push, which runs --higiene and blocks the push ONLY when the gate
                    failed (exit 1 plus the \`marvin higiene: N problema(s)\` line, N > 0); any other
                    failure (no node, old marvin, crash) warns and lets the push go. Skip once with
                    MARVIN_SKIP_HIGIENE=1. Never overwrites a pre-push you already have (prints the
                    line to paste); with core.hooksPath (husky) or in a worktree it writes nothing
  --no-higiene-hook removes that line from ferramentas.md; the hook file stays (delete it by hand
                    if you want — without the line it exits 0 without running the gate)
  --prontas         read-only: the refinada USs that can start (no open dependency), the ones
                    waiting for exactly one US, the ones waiting for 2+, and invalid
                    dependencies (unknown id, cycle). Reads \`**Depende de:** US-1, US-2\` or
                    the free text ("Depende da US-108", "Espera a US-76")
  --worktrees       read-only: the git worktrees but the main one — safe to remove (clean and
                    already in the main HEAD; prints the \`git worktree remove\`), with
                    uncommitted changes, or clean with commits outside HEAD. Locked, prunable,
                    the current one, those with ignored files and those whose path has a special
                    character go apart, without command. Removes nothing. Prints each one as
                    it is classified, then a group "ramos já juntados (N)": the local branches
                    already merged into the main one, each with its \`git branch -d "<branch>"\`
                    (20 at most, then "e mais N"; never the current, the main or a worktree's
                    branch, never -D, never remote). --status --curto reminds of it once there
                    are 10+ worktrees or 20+ merged branches
  --us <caminho>    open a US: Novos|Manutencao/<Epic>/<Feature>/<US> — creates the
                    Sobre.md chain that is missing and adds the pointer to the note
     --refinada     the US is born \`estado: refinada\` — refined, in the queue, NOT in the
                    note; /refinar uses it. --status groups refined USs into ilhas by file
     --anotada      the US is born \`estado: anotada\` — one file per annotation, NOT in the
                    note and NOT in the queue; --status counts it, --html lists it. Cannot
                    go with --refinada/--ativa/--pausar
     --pausar "<w>" on an existing US: estado: pausada + espera: <w> + desde: today in the
                    frontmatter, and a line in the Rumo. Same espera = nothing written;
                    another espera = only espera changes. Never creates the US
     --ativa        the way back: estado: ativa, espera/desde removed, line in the Rumo
  --fechar          read-only: what changed in git (uncommitted + today's commits) and is
                    in NO active US's "Código tocado" — the map is incomplete or the work
                    leaked. /fechar runs it
  --release <v>     close the cycle: every US with estado: concluida that is in no
                    Releases/*.md goes into Releases/<v>.md (Evidência required) and
                    leaves the note. No tag, no commit — it prints the git tag to run
  --migrar          old layout (08_Memoria/, 10_Decisoes/) → graph layout. Backs up,
                    moves, rewrites paths; what takes judgment is listed at the end
  --help, -h        this message

What it writes:
  <project>/AGENTS.md, the tool adapters, .claude/{agents,skills,commands},
  and a knowledge base (.marvin/ or an existing Docs/).

What it touches OUTSIDE the project:
  ~/.claude/projects/<path>/memory  becomes a junction pointing INTO the repo,
  so agent memory is versioned in git instead of living in your user profile.
  Existing notes are copied and counted before anything is removed.

Use --dry-run first if you want to see all of that before it happens.

Docs: README.md (English) · README.pt-BR.md (Português)
`);
  process.exit(0);
}

// --track / --untrack (US-21): whether the DERIVED output (graph, status page) is versioned is
// the repository owner's call. Validated here, before any write, like --ai/--executor.
const TRACKABLE = ['grafo', 'status'];
const trackFlag = {};   // item -> true (--track) | false (--untrack); absent = no flag
try {
  for (const [flag, val] of [['--track', true], ['--untrack', false]]) {
    for (const a of process.argv.filter(a => a === flag || a.startsWith(flag + '='))) {
      const items = a.slice(flag.length + 1).split(',').map(s => s.trim().toLowerCase());
      if (!items.length || items.some(i => !TRACKABLE.includes(i)))
        throw new Error('use ' + flag + '=' + TRACKABLE.join(',') + ' (see --help)');
      for (const i of items) {
        if (i in trackFlag && trackFlag[i] !== val) throw new Error(i + ' is in both --track and --untrack');
        trackFlag[i] = val;
      }
    }
  }
} catch (e) { err('versioning: ' + e.message); process.exit(1); }
// The record lives in the frontmatter of ferramentas.md: `versiona: grafo=sim, status=não`.
const trackRecord = () => {
  let t = ''; try { t = fs.readFileSync(RECORD_FILE, 'utf8'); } catch { return {}; }
  const fm = (t.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
  const line = (fm.match(/^versiona:[ \t]*(.+)$/m) || [])[1] || '';
  return Object.fromEntries([...line.matchAll(/(grafo|status)[ \t]*=[ \t]*(sim|n[aã]o)/gi)]
    .map(m => [m[1].toLowerCase(), /^sim$/i.test(m[2])]));
};
// flag > record > false (the pre-US-21 behavior: git-ignore it)
const tracks = (item) => item in trackFlag ? trackFlag[item] : (trackRecord()[item] ?? false);
const trackAssumed = (item) => !(item in trackFlag) && !(item in trackRecord());

// Availability is a declaration, not an operational router configuration. Validate
// even in dry-run, before ANY write. Closed values also keep secrets out of prompts.
const AI_IDS = ['claude', 'codex', 'minimax', 'deepseek', 'gemini', 'grok', 'jev'];
const AI_EXECUTORS = [...VALID_TOOLS, 'other'];
const AI_ACCESS = ['subscription', 'api', 'local', 'unknown'];
const AI_CONFIGURED = ['yes', 'no', 'unknown'];
const validAvailability = r => r && r.schema === 1 && AI_EXECUTORS.includes(r.executor)
  && ['flags', 'prompt'].includes(r.source) && Array.isArray(r.providers)
  && r.providers.every(p => p && AI_IDS.includes(p.id) && AI_ACCESS.includes(p.access)
    && AI_CONFIGURED.includes(p.configured) && p.tested === 'not-confirmed')
  && new Set(r.providers.map(p => p.id)).size === r.providers.length;
const parseAI = (values) => {
  if (values.length === 1 && values[0] === 'none') return [];
  if (!values.length) throw new Error('choose AI ids or none');
  const providers = values.map(v => {
    const [id, access, configured, ...extra] = v.split(':');
    if (extra.length || !AI_IDS.includes(id) || !AI_ACCESS.includes(access) || !AI_CONFIGURED.includes(configured))
      throw new Error('use --ai=<id>:<subscription|api|local|unknown>:<yes|no|unknown> (see --help)');
    return { id, access, configured, tested: 'not-confirmed' };
  });
  if (new Set(providers.map(p => p.id)).size !== providers.length) throw new Error('declare each AI only once');
  return providers;
};
let availabilityFlags = null;
try {
  const executors = process.argv.filter(a => a === '--executor' || a.startsWith('--executor='));
  const ais = process.argv.filter(a => a === '--ai' || a.startsWith('--ai='));
  if (executors.length || ais.length) {
    const executor = executors[0]?.slice('--executor='.length);
    if (executors.length !== 1 || !AI_EXECUTORS.includes(executor) || !ais.length)
      throw new Error('provide one --executor=<id> and --ai declarations (see --help)');
    availabilityFlags = { schema: 1, executor, source: 'flags', providers: parseAI(ais.map(a => a.slice('--ai='.length))) };
  }
} catch (e) { err('AI availability: ' + e.message); process.exit(1); }

// ── --dry-run. Every operation that CHANGES the disk goes through `fsw` / `exec`;
// reads stay on `fs` directly. A new write that bypasses this makes the dry-run
// lie — and a dry-run that lies is worse than having no dry-run.
const plan = [];
const rel = (p) => {
  const s = String(p);
  const r = path.relative(ROOT, s);
  if (!r) return '.';                 // the project directory itself
  if (r.startsWith('..')) return s;   // OUTSIDE the project: absolute is more honest than ../../..
  return r;
};
const fsw = !DRY ? fs : {
  // `mkdirSync` runs with recursive:true on a directory that almost always exists, and
  // in that case the real run creates nothing. Listing it anyway filled the plan with
  // false lines — on an already scaffolded project the dry-run announced 9 operations
  // and the "nothing to do" message was unreachable. A plan that exaggerates has the
  // same disease as a plan that hides: both make you stop reading.
  mkdirSync:      (p) => { if (!fs.existsSync(p)) plan.push('create dir    ' + rel(p)); },
  // An existing file is REWRITTEN, not created — the stamp (US-17) is the first write that edits
  // a file the user already has, and "create" there would read as data loss.
  writeFileSync:  (p) => plan.push((fs.existsSync(p) ? 'rewrite file  ' : 'create file   ') + rel(p)),
  appendFileSync: (p) => plan.push('append to     ' + rel(p)),
  cpSync:         (a, b) => plan.push('copy          ' + a + '  →  ' + rel(b)),
  rmSync:         (p) => plan.push('REMOVE        ' + p),
  // Only the LINK, never the content — the distinction AGENTS.md repeats and the plan
  // has to show in those words, otherwise whoever reads the dry-run gets scared.
  rmdirSync:      (p) => plan.push('REMOVE        ' + rel(p) + '  (empty dir)'),
  unlinkSync:     (p) => plan.push('remove link   ' + p + '  (only the link)'),
  symlinkSync:    (target, link) => plan.push('junction      ' + link + '  →  ' + rel(target)),
  copyFileSync:   (a, b) => plan.push('copy          ' + rel(a) + '  →  ' + rel(b)),
};
const exec = (cmd, opts) => {
  if (DRY) { plan.push('run           ' + cmd); return ''; }
  return execSync(cmd, opts);
};

// native memory: cwd with : \ / turned into -
const MEM = path.join(os.homedir(), '.claude', 'projects', ROOT.replace(/[:\\/]/g, '-'), 'memory');

// ── Where the vault and the memory live. READ-ONLY, and it sits up here because
// --check needs both before any write happens.
// Prefers a vault that ALREADY exists (identified by the markers), else `.marvin`.
// The name says whose folder it is: in most repositories it is the WORKING MATERIAL
// of whoever uses the tool, not a project deliverable. A generic `.docs` suggested
// the opposite. `.docs` stays on the list so a project scaffolded by the old version
// keeps being recognized — detection is by marker, not by name, which is why changing
// the default does NOT require migrating anyone (invariant 2).
const CANDIDATES = ['.marvin', '.docs', 'Docs', 'docs', 'doc'].map(d => path.join(ROOT, d));
// `.obsidian` still counts as a READ marker: the script no longer writes Obsidian
// config, but whoever already had a vault of theirs in one of these folders keeps
// being reused instead of getting a second knowledge base next to it.
const isVault = (d) => fs.existsSync(path.join(d, 'Memoria')) || fs.existsSync(path.join(d, '08_Memoria'))
  || fs.existsSync(path.join(d, '.obsidian'));
const DOCS = CANDIDATES.find(isVault) || path.join(ROOT, '.marvin');
// Old layout: folders numbered by type (08_Memoria/, 10_Decisoes/). Since the graph
// organization the memory lives in Memoria/. A project scaffolded before keeps working
// where it is — the junction points to where the notes ARE, and moving is the human's
// decision (invariant 1). Step 5 warns; nothing more.
const OLD_LAYOUT = fs.existsSync(path.join(DOCS, '08_Memoria')) && !fs.existsSync(path.join(DOCS, 'Memoria'));
const DEST = path.join(DOCS, OLD_LAYOUT ? '08_Memoria' : 'Memoria');
// Worktree: `.git` is a FILE (`gitdir: …`), not a folder. Memory follows the cwd, so each
// worktree has its own — and it travels with the branch, on purpose (US-13). What cannot
// happen is a session opening there before anyone ran `marvin`: then Claude Code creates a
// real, empty directory at the new path and memory vanishes silently. The --status --curto hook flags it.
const WORKTREE = (() => { try { return fs.statSync(path.join(ROOT, '.git')).isFile(); } catch { return false; } })();
const isJunction = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };

// ── The script's own version, and the one stamped on the base (US-17). The stamp lives in
// the frontmatter of `.marvin/ferramentas.md` — the record of "this project uses X", and
// marvin is one of the X. `marvin_montado` is written once and never again; `marvin` is the
// last run, rewritten only when it changes. Step 10 finds missing blocks by marker, one by
// one; the stamp answers the question the markers cannot: FROM which version am I migrating.
const SELF_VERSION = (() => { try { return JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'package.json'), 'utf8')).version || '?'; } catch { return '?'; } })();
// Numeric dotted compare (non-numeric part counts as 0); <0 when a is older than b. A newer base is never downgraded (US-30).
const cmpVer = (a, b) => { const p = String(a).replace(/["']/g, '').trim().split('.'), q = String(b).replace(/["']/g, '').trim().split('.'); for (let i = 0; i < Math.max(p.length, q.length); i++) { const d = (parseInt(p[i], 10) || 0) - (parseInt(q[i], 10) || 0); if (d) return d; } return 0; };
const RECORD_FILE = path.join(DOCS, 'ferramentas.md');
const stampOf = () => {
  let t = ''; try { t = fs.readFileSync(RECORD_FILE, 'utf8'); } catch { return null; }
  const fm = t.match(/^---\r?\n([\s\S]*?)\r?\n---/); if (!fm) return null;
  const f = (k) => { const m = fm[1].match(new RegExp('^' + k + ':[ \\t]*(.+)$', 'm')); return m ? m[1].trim().replace(/^["']|["']$/g, '') : null; };
  return { montado: f('marvin_montado'), ultima: f('marvin') };
};
// US-80: the opt-out of the graph's post-commit hook is a loose line in ferramentas.md (`hook do grafo: desligado`),
// written by `--no-graph-hook`. Tolerant like `ecc fora:`: backticks, list item or quote around it, `hook do grafo`
// with spaces or hyphens, and `desligado`/`não`/`off` as the value. Read-only here; the write goes through fsw below.
const HOOK_OPT_OUT_LINE = /^[ \t>*-]*`?hook[ \t-]+do[ \t-]+grafo`?:[ \t]*`?(?:desligado|n[aã]o|off)\b[^\n]*(?:\r?\n|(?![\s\S]))/mi;
const hookOptedOut = () => { try { return HOOK_OPT_OUT_LINE.test(fs.readFileSync(RECORD_FILE, 'utf8')); } catch { return false; } };
// US-150: the opposite polarity. The pre-push gate is opt-in, so the loose line `hook de higiene: ligado` IS the consent
// (written by `--higiene-hook`, removed by `--no-higiene-hook`). Same tolerance as above; `[ \t]` inside the line, never `\s*`.
// The generated hook greps the same shape, so a hand-written variant (backticks, list item) counts for both.
const HIGIENE_ON_LINE = /^[ \t>*-]*`?hook[ \t-]+de[ \t-]+higiene`?:[ \t]*`?(?:ligado|sim|on)\b[^\n]*(?:\r?\n|(?![\s\S]))/mi;
const higieneConsent = () => { try { return HIGIENE_ON_LINE.test(fs.readFileSync(RECORD_FILE, 'utf8')); } catch { return false; } };
let STAMP_BEFORE = null;   // what the record said BEFORE this run rewrote it — step 10 reports the migration from it

// ── What loads in EVERY session, unasked: the source (AGENTS.md), the adapter
// (CLAUDE.md, which does @AGENTS.md) and the note (through the junction). Measured in
// three real projects: the source was twice the note in one, and FIVE times in another —
// and the old ruler only measured the note. The ceiling is for what loads by itself; the
// rest of the base grows freely and costs zero per session. ~4 chars per token: an
// estimate, good for order of magnitude. Lives up here because --check prints the same math.
const toTokens = (chars) => Math.round(chars / 4);
const NOTE_CEILING = 6 * 1024;      // twice a well-formed reference note (3.3 KB)
const NOTE_ITEMS_CEILING = 15;      // US-120: US lines in the note before --status names what to pause
const FIXED_TK_CEILING = 6000;       // the three combined; above this the session starts heavy
const overCeiling = (tk) => tk > FIXED_TK_CEILING;   // the one rule: printFixedContext, --curto and the `contexto` alert
// US-78: ceilings for ANY document of the base (read on demand, not at session start). Whole-file size
// counts, `## Impacto` included: it is what the LLM reads. Either limit trips the notice; no config file.
const DOC_BYTES_CEILING = 15 * 1024;
const DOC_LINES_CEILING = 300;
const STALE_DAYS = 14;              // US-90: an ativa whose last Rumo is older than this is flagged as stalled, in the note or not
const ANNOTATED_LIST_CEILING = 10;  // US-85: annotations named in the full --status; the rest is "… e mais N"
const MERGED_LIST_CEILING = 20;     // US-147: merged branches named (with their `git branch -d`) in --worktrees; the rest is "e mais N"
const WORKTREES_REMINDER_CEILING = 10;  // US-147: worktrees besides the main one that make --status --curto remind about --worktrees
const MERGED_REMINDER_CEILING = 20;     // US-147: merged branches that do the same
const TABLE_LINE_CEILING = 600;    // one table row above this chars is a paragraph in disguise
// Every href inside Releases/*.md, resolved: the USs that already shipped. `onUnparsed(file)` is called for a
// release that names USs but has no "- [US](path)" line (--release warns; --status stays silent).
function shippedHrefs(relDir, onUnparsed) {
  const shipped = new Set();
  let relFiles = []; try { relFiles = fs.readdirSync(relDir).filter(f => f.endsWith('.md') && f !== 'README.md'); } catch {}
  for (const f of relFiles) {
    const txt = fs.readFileSync(path.join(relDir, f), 'utf8');
    const hrefs = [...txt.matchAll(/^- \[[^\]]*\]\(([^)\s#]+)/gm)].map(m => m[1]);
    if (!hrefs.length && onUnparsed && /\bUS-\d+/.test(txt)) onUnparsed(f);
    for (const h of hrefs) shipped.add(path.resolve(relDir, h));
  }
  return shipped;
}
// Five sources, not three — the second measurement (11/09) found two the first one ignored:
// MEMORY.md (the memory index, which Claude Code loads whole through the junction) and the
// GLOBAL level (~/.claude/CLAUDE.md + rules/**/*.md), which enters EVERY project. In a
// real project those were 2,900 invisible tk out of 11,700.
const fixedContext = () => {
  const globalDir = path.join(os.homedir(), '.claude');
  const files = [['AGENTS.md', path.join(ROOT, 'AGENTS.md')],
                ['CLAUDE.md', path.join(ROOT, 'CLAUDE.md')],
                ['onde_paramos.md', path.join(DEST, 'onde_paramos.md')],
                ['MEMORY.md (memory index)', path.join(DEST, 'MEMORY.md')],
                ['~/.claude/CLAUDE.md (GLOBAL)', path.join(globalDir, 'CLAUDE.md')]];
  const lines = [];
  for (const [name, p] of files) {
    let bytes = 0; try { bytes = fs.statSync(p).size; } catch { continue; }
    lines.push({ nome: name, bytes, tk: toTokens(bytes) });
  }
  // rules/**/*.md: read in every session of every project — EXCEPT those with `paths:`
  // in the frontmatter, which only enter when a matching file is touched. Counting those
  // would inflate the bill with what does not load; the ruler is only worth it if fair.
  let rules = 0, nRules = 0, nCond = 0;
  (function walk(d, depth = 0) {
    if (depth > 4) return;
    let entries; try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const q = path.join(d, e.name);
      if (e.isDirectory()) { walk(q, depth + 1); continue; }
      if (!e.name.endsWith('.md')) continue;
      let txt = ''; try { txt = fs.readFileSync(q, 'utf8'); } catch { continue; }
      const fm = txt.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (fm && /^paths:/m.test(fm[1])) { nCond++; continue; }
      rules += Buffer.byteLength(txt); nRules++;
    }
  })(path.join(globalDir, 'rules'));
  if (nRules) lines.push({ nome: `~/.claude/rules/**/*.md (GLOBAL, ${nRules} always-on${nCond ? `; ${nCond} path-scoped not counted` : ''})`, bytes: rules, tk: toTokens(rules) });
  // US-137: name + description of every project agent and skill is loaded in EVERY session (the body only on demand).
  // ECC-origin: a file carrying `# origem: ECC`; a skill (copied whole, no mark) whose id exists in the ECC catalog clone
  // (ECC_PLAN is not initialized yet when --check calls this, so the catalog folder is the lookup).
  const front = (txt) => {
    const m = txt.match(/^---\r?\n([\s\S]*?)\r?\n---/); if (!m) return null;
    const val = (k) => {
      const km = m[1].match(new RegExp('^' + k + ':[ \\t]*(.*)$', 'm')); if (!km) return '';
      let v = km[1].trim();
      if (/^[>|][+-]?$/.test(v) || !v) {   // block scalar or plain value continued on indented lines
        const rest = m[1].slice(km.index + km[0].length).split(/\r?\n/).slice(1), cont = [];
        for (const l of rest) { if (/^[ \t]+\S/.test(l)) cont.push(l.trim()); else if (l.trim() === '' && cont.length) continue; else break; }
        v = cont.join(' ');
      }
      return v.replace(/^(["'])([\s\S]*)\1$/, '$2');
    };
    return Buffer.byteLength(val('name') + val('description'));
  };
  const sums = { ecc: [0, 0], proj: [0, 0] };   // [chars, count]
  const add = (p, ecc) => {
    let txt; try { txt = fs.readFileSync(p, 'utf8'); } catch { return; }
    const n = front(txt); if (n === null) return;
    const s = sums[ecc || /^# origem: ECC/m.test(txt.match(/^---\r?\n([\s\S]*?)\r?\n---/)[1]) ? 'ecc' : 'proj']; s[0] += n; s[1]++;
  };
  const claude = path.join(ROOT, '.claude');
  let ags = []; try { ags = fs.readdirSync(path.join(claude, 'agents')).filter(f => f.endsWith('.md') && f !== 'README.md'); } catch {}
  for (const f of ags) add(path.join(claude, 'agents', f), false);
  let sks = []; try { sks = fs.readdirSync(path.join(claude, 'skills')); } catch {}
  for (const d of sks) add(path.join(claude, 'skills', d, 'SKILL.md'), fs.existsSync(path.join(ECC_ROOT, 'skills', d)));
  for (const [k, label] of [['ecc', 'from the ECC'], ['proj', 'from the project']])
    if (sums[k][1]) lines.push({ nome: `.claude/agents + skills descriptions (${label}, ${sums[k][1]} files)`, bytes: sums[k][0], tk: toTokens(sums[k][0]) });
  return { linhas: lines, total: lines.reduce((a, l) => a + l.tk, 0) };
};
const printFixedContext = () => {
  const { linhas: lines, total } = fixedContext();
  if (!lines.length) return;
  for (const l of lines) info(`${String(l.tk).padStart(6)} tk  ${l.nome}`);
  info(`${String(total).padStart(6)} tk  loads in EVERY session, before the first word`);
  const globalTk = lines.filter(l => /GLOBAL/.test(l.nome)).reduce((a, l) => a + l.tk, 0);
  if (globalTk > 1000) warn(`~${globalTk} tk of that is GLOBAL — paid in every session of EVERY project. Rules you do not use there are the cheapest cut you have.`);
  if (overCeiling(total)) warn(`~${total} tk of fixed context — above ~${FIXED_TK_CEILING}. What is not needed at the START of a session has a home elsewhere:`);
  if (overCeiling(total)) {   // US-139: where to start cutting; sorts a COPY, GLOBAL is covered by the warning above
    const cut = (n) => /^(AGENTS|CLAUDE)\.md$/.test(n) ? 'move one subject\'s rule to Contexto/Fluxos or Contexto/Arquitetura (by hand)'
      : n === 'onde_paramos.md' ? 'leave one pointer line per US (by hand)'
      : /^MEMORY\.md/.test(n) ? 'prune the memory index (by hand)'
      : /from the ECC/.test(n) ? 'marvin --ecc --remover <id>'
      : /from the project/.test(n) ? 'shorten the description: of the agent or skill (by hand)' : null;
    const top = [...lines].filter(l => !/GLOBAL/.test(l.nome) && cut(l.nome)).sort((a, b) => b.tk - a.tk).slice(0, 3);
    if (top.length) {
      info('  biggest cuts, where to start:');
      for (const l of top) info(`${String(l.tk).padStart(6)} tk  ${l.nome} → ${cut(l.nome)}`);
    }
  }
  const note = lines.find(l => l.nome === 'onde_paramos.md');
  if (note && note.bytes > NOTE_CEILING) {
    warn(`onde_paramos.md is ${Math.round(note.bytes / 1024)} KB (~${note.tk} tk) — it is a list of pointers, not a report`);
    info(OLD_LAYOUT
      ? '  it answers three questions and no more: where we stopped · what to do now · what is stuck.'
      : '  one line per active US, linking to its Sobre.md. The state of the US lives in the US.');
  }
  if (overCeiling(total) || (note && note.bytes > NOTE_CEILING)) {
    const d = (x) => path.relative(ROOT, path.join(DOCS, x)).replace(/\\/g, '/');
    if (OLD_LAYOUT) {
      info(`    a decision that still explains a choice  → ${d('10_Decisoes')}/<slug>.md`);
    } else {
      info(`    how a flow works                         → ${d('Contexto/Fluxos')}/<fluxo>.md`);
      info(`    how the project is built, and why        → ${d('Contexto/Arquitetura')}/`);
      info(`    the state and the decisions of one US    → its Sobre.md under ${d('Planejamento')}/`);
    }
    info('    a log of what was done                   → git log');
  }
};
const countNotes = (d) => { try { return fs.readdirSync(d).filter(f => f.endsWith('.md')).length; } catch { return 0; } };

if (!SHORT_HOOK) {
  log('\n\x1b[1mmarvin\x1b[0m — ' + ROOT);
  log('agent memory: ' + MEM + '\n');
}

// ECC catalog clone (US-60), the record (`ferramentas.md`) and the `ecc fora:` list (US-69). Declared before
// `--check` because the check reads them too (US-63).
const ECC_ROOT = path.join(os.homedir(), '.claude', 'plugins', 'marketplaces', 'ecc');
const RECORD = path.join(DOCS, 'ferramentas.md');
const RECORD_REL = path.relative(ROOT, RECORD).replace(/\\/g, '/');
// US-69: `ecc fora: <id>, <id>` — a loose line in ferramentas.md, written by the human; the only write Marvin makes is `--ecc --remover`, which adds the ids it removed.
// Ids in it are neither copied from the ECC catalog nor counted as "missing". Applies to agents and skills.
const ECC_OUT = (() => {
  let t = ''; try { t = fs.readFileSync(RECORD, 'utf8'); } catch {}
  // Tolerates the way the templates show it: in backticks, as a list item or quoted (a silent miss would recopy the agent).
  const m = t.match(/^[ \t>*-]*`?ecc fora:[ \t]*(.*)$/m);
  return new Set(m ? m[1].replace(/`/g, '').split(/[,\s]+/).filter(Boolean) : []);
})();
// US-136: `ecc modo: sob demanda|tudo` — a loose line, same tolerance as `ecc fora:`. Absent (or anything but `tudo`) = on demand:
// the install copies nothing from the catalog and `marvin --ecc <id>` brings one item. `tudo` = copy by stack on install.
const ECC_ALL = (() => {
  let t = ''; try { t = fs.readFileSync(RECORD, 'utf8'); } catch {}
  const m = t.match(/^[ \t>*-]*`?ecc modo:[ \t]*([^\r\n]*)/m);
  return !!m && /^tudo\b/i.test(m[1].replace(/`/g, '').trim());
})();

// US-63: skills the project's own instructions cite as `/<id>` (between backticks, nothing else) and that
// `.claude/skills/<id>/` lacks. Pure read. Not a citation of a missing skill: Marvin's own commands (static list —
// on the first run the files are not written yet when this is read), any file in `.claude/commands/`, Claude Code
// built-ins, a name that is a folder at the project root (`/src`), and an id the human put in `ecc fora:`.
const CITE_OWN = new Set(['retomar', 'us', 'fechar', 'refinar', 'continuar',
  'model', 'clear', 'compact', 'help', 'init', 'config', 'memory', 'agents', 'status', 'cost', 'review', 'resume', 'permissions', 'hooks', 'mcp', 'login', 'logout', 'doctor',
  'plugin', 'context', 'exit', 'add-dir', 'usage', 'rewind', 'export', 'security-review']);
const citedSkills = () => {
  let cmds = []; try { cmds = fs.readdirSync(path.join(ROOT, '.claude', 'commands')).filter(f => f.endsWith('.md')); } catch {}
  const first = new Map();
  for (const f of ['CLAUDE.md', 'AGENTS.md', ...cmds.map(c => '.claude/commands/' + c)]) {
    let t; try { t = fs.readFileSync(path.join(ROOT, f), 'utf8'); } catch { continue; }
    for (const m of t.matchAll(/`\/([a-z][a-z0-9-]*)`/g)) if (!first.has(m[1])) first.set(m[1], f);
  }
  const own = new Set(cmds.map(c => c.replace(/\.md$/, '')));
  return [...first].filter(([id]) => !CITE_OWN.has(id) && !own.has(id) && !ECC_OUT.has(id)
      && !fs.existsSync(path.join(ROOT, id)) && !fs.existsSync(path.join(ROOT, '.claude', 'skills', id)))
    .map(([id, file]) => ({ id, file, ecc: fs.existsSync(path.join(ECC_ROOT, 'skills', id, 'SKILL.md')) }));
};

// ── --check. Diagnoses the mount and exits. It exists because the junction breaks
// SILENTLY: moving or renaming the project folder leaves it pointing at the old path,
// and at the new path Claude Code creates a genuinely empty directory. Everything looks
// normal, the agent writes, and none of it reaches the repository.
//
// Exits non-zero on purpose — a warning that only prints text is a warning nobody
// reads. This way it works in a hook, in CI and in a shell alias.
if (CHECK) {
  log('\x1b[1mcheck\x1b[0m — read-only: nothing is written in this mode\n');
  let problems = 0;
  const fail = (s) => { err(s); problems++; };

  if (fs.existsSync(DOCS)) ok('vault      ' + path.relative(ROOT, DOCS));
  else fail('vault      not found — run marvin without --check to create it');

  if (!fs.existsSync(MEM)) {
    fail('junction   missing — the agent memory path does not exist');
    info('the notes, if there are any, are in ' + path.relative(ROOT, DEST));
  } else if (!isJunction(MEM)) {
    fail('junction   it is a REAL directory, not a link:');
    info(MEM);
    info('this is what a moved or renamed project folder leaves behind.');
    info('memory written there does NOT reach this repository.');
    info('run marvin without --check to fix it.');
  } else {
    const target = fs.readlinkSync(MEM);
    if (path.resolve(target) !== path.resolve(DEST)) {
      fail('junction   points somewhere else: ' + target);
      info('expected: ' + DEST);
    } else if (!fs.existsSync(DEST)) {
      fail('junction   its target is gone: ' + path.relative(ROOT, DEST));
    } else {
      ok('junction   profile → ' + path.relative(ROOT, DEST));
      ok('notes      ' + countNotes(MEM) + ' visible through the agent path');
    }
  }

  // US-63: a skill the instructions cite and the project lacks ends in `Unknown skill` at run time.
  // warn, not fail: the exit code of --check is the memory wiring's (tl, US-63).
  for (const c of citedSkills())
    warn('skill      `/' + c.id + '` citado no ' + c.file + ', ausente em .claude/skills; ' + (c.ecc ? 'o ECC tem: rode `marvin`' : 'o ECC não tem: crie a skill e registre a origem'));

  log('');
  printFixedContext();

  // A junction from ANOTHER project left pointing at nothing. Not a problem of THIS
  // repository — hence it warns and does not change the exit code —, but it is junk
  // in the profile nobody will look at again, and it drops off the radar precisely
  // when the project moves.
  const orphans = [];
  try {
    const projects = path.join(os.homedir(), '.claude', 'projects');
    for (const e of fs.readdirSync(projects, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const m = path.join(projects, e.name, 'memory');
      if (!isJunction(m)) continue;
      let target; try { target = fs.readlinkSync(m); } catch { continue; }
      if (!fs.existsSync(target)) orphans.push([m, target]);
    }
  } catch {}
  if (orphans.length) {
    log('');
    warn(orphans.length + ' orphan junction(s) in the profile — the target no longer exists:');
    orphans.forEach(([m, a]) => info(m + '\n      → ' + a));
    info('remove ONLY the link — rm -rf on a junction can follow it and delete the target:');
    info('  [System.IO.Directory]::Delete("<path>", $false)   (PowerShell)');
  }

  log('\n' + (problems
    ? '\x1b[31m' + problems + ' problem(s)\x1b[0m — the memory is NOT wired to this repository'
    : '\x1b[32mall good\x1b[0m — memory is wired into the repository') + '\n');
  process.exit(problems ? 1 : 0);
}

// ── Repos under the root (`.git` at depth 1-2), filesystem only: --status runs without
// --graphify, so no git call and no SUBREPOS. Lets a "Código tocado" path be written with
// or without the repo prefix and still be ONE file (US-23b). Lazy: only a vault with a
// Sobre.md that lists "Código tocado" pays the scan.
// US-144: one state, computed more than once by a long-running process. A text is re-read only when its signature
// changed (`textReads` counts the real reads); any error drops the entry and is rethrown.
const textCache = new Map();
let textReads = 0;
const textSig = (s) => s.mtimeMs + ':' + s.ctimeMs + ':' + s.size;   // ctime: the docs append restores the mtime
const readText = (p) => {
  try {
    const s = fs.statSync(p), sig = textSig(s);
    let hit = textCache.get(p);
    if (!hit || hit.sig !== sig) { textReads++; textCache.set(p, hit = { sig, txt: fs.readFileSync(p, 'utf8') }); }
    return hit.txt;
  } catch (e) { textCache.delete(p); throw e; }
};
// `existsSync` is the biggest cost on a large vault, so computeStatus memoizes it for the duration of ONE computation.
// Outside it this is plain fs: --us creates files and reads again, and a remembered `false` would drop the link.
let existsMemo = null;
const exists = (p) => {
  if (!existsMemo) return fs.existsSync(p);
  let v = existsMemo.get(p);
  if (v === undefined) existsMemo.set(p, v = fs.existsSync(p));
  return v;
};
let graphMemo = null;
const graphJson = () => {
  const p = path.join(ROOT, 'graphify-out', 'graph.json');
  try {
    const s = fs.statSync(p), sig = textSig(s);
    if (!graphMemo || graphMemo.sig !== sig) graphMemo = { sig, g: JSON.parse(fs.readFileSync(p, 'utf8')) };
    return graphMemo.g;
  } catch (e) { graphMemo = null; throw e; }
};
let repoDirsCache;
const repoDirs = () => repoDirsCache || (repoDirsCache = (() => {
  const dirs = (rel) => { try { return fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true })
    .filter(e => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules')
    .map(e => rel ? rel + '/' + e.name : e.name); } catch { return []; } };
  const hasGit = (r) => fs.existsSync(path.join(ROOT, r, '.git'));
  return dirs('').flatMap(t => hasGit(t) ? [t] : dirs(t).filter(hasGit));
})());
const canonFile = (f) => {
  const repos = repoDirs();
  if (!repos.length || repos.some(r => f.startsWith(r + '/')) || exists(path.join(ROOT, f))) return f;
  const hits = repos.filter(r => exists(path.join(ROOT, r, f)));
  return hits.length === 1 ? hits[0] + '/' + f : f;   // zero or ambiguous: leave it, docsGraph warns
};

// ── Reading nodes. Every Sobre.md has frontmatter (tipo, estado, pai), a title and a
// Rumo section with "- **dd/mm/yyyy** — …" entries. That is all --status and --us need.
const readNode = (file) => {
  let txt; try { txt = readText(file); } catch { return null; }
  const fm = txt.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  // `espera:` is free text ("issue #12"): no trailing-comment cut, unlike the closed-vocabulary fields (US-79).
  const field = (k) => { const m = fm && fm[1].match(new RegExp('^' + k + ':[ \\t]*(.+)$', 'm')); return m ? (k === 'espera' ? m[1].trim() : m[1].trim().replace(/\s+#.*$/, '')) : null; };
  const title = ((txt.match(/^#\s+(.+)$/m) || [])[1] || path.basename(path.dirname(file))).trim();
  const rumo = [...txt.matchAll(/^- \*\*(\d{2})\/(\d{2})\/(\d{4})[^*]*\*\*[ —-]*(.*)$/gm)]
    .map(m => ({ data: new Date(+m[3], +m[2] - 1, +m[1]), texto: m[4].trim() }));
  const evidence = (txt.match(/^##\s+Evidência\s*\n([\s\S]*?)(?=^##\s|(?![\s\S]))/m) || [])[1] || '';
  // US-146: "_(sem evidência: <reason>)_" with a real reason is the recorded decision --release asks for; keep it.
  const cleanEvidence = evidence.replace(/<!--[\s\S]*?-->/g, '').replace(/_\([^)]*\)_/g, m => {
    const reason = (m.match(/^_\(sem\s+evidência:([\s\S]*)\)_$/) || [])[1];
    return reason && reason.trim() && reason.trim() !== '<motivo>' ? m : '';
  }).replace(/^[ \t]*[-*][ \t]*$/gm, '').trim();   // a bullet left empty by the strip is not evidence
  const touched = (txt.match(/^##\s+Código tocado\s*\n([\s\S]*?)(?=^##\s|(?![\s\S]))/m) || [])[1] || '';
  const tocados = [...new Set([...touched.matchAll(/^[ \t]*[-*][ \t]*`([^`]+)`/gm)].map(m => canonFile(m[1].trim().replace(/\\/g, '/'))))];
  // US-36: open questions are "- ❓ text" bullets (answered ones are "- ~~❓ …~~", which do not match);
  // the team is the roles named in "## Time", template placeholders "_( … )_" stripped first.
  const bare = txt.replace(/<!--[\s\S]*?-->/g, '').replace(/```[\s\S]*?```/g, '');
  const perguntas = [...bare.matchAll(/^[ \t]*[-*][ \t]*❓[ \t]*(.+)$/gm)].map(m => m[1].trim());
  // US-77: the "Pronto quando" text (until the next bold label, heading or end), one line; the template placeholder is not text.
  const pronto = (((bare.match(/\*\*Pronto quando:\*\*([\s\S]*?)(?=^\*\*[^*\n]+:\*\*|^##\s|(?![\s\S]))/m) || [])[1] || '').replace(/_\([^)]*\)_/g, '').replace(/\s+/g, ' ').trim());
  const timeSec = (bare.match(/^##\s+Time\s*\n([\s\S]*?)(?=^##\s|(?![\s\S]))/m) || [])[1] || '';
  const timeTxt = timeSec.replace(/_\([^)]*\)_/g, '');
  const time = TEAM_ROLES.filter(r => new RegExp('(?<![\\w-])' + r + '(?![\\w-])', 'i').test(timeTxt));
  // US-57: the Time is a table `| etapa | papel | modelo · esforço | motivo | estado |`; a stage with no model
  // is a lock. Strict: at least one data row (header and separator ignored) and EVERY data row has a real 3rd cell.
  // Prose naming a model does not count — only the table is read by the execution.
  const rows = timeSec.replace(/<!--[\s\S]*?-->/g, '').replace(/_\([^)]*\)_/g, '').split(/\r?\n/).map(l => l.trim()).filter(l => l.startsWith('|'))
    .map(l => l.replace(/^\||\|$/g, '').split('|').map(s => s.trim()))
    .filter(c => !c.every(x => /^:?-+:?$/.test(x)) && !/^etapa$/i.test(c[0]));
  const comModelo = rows.length > 0 && rows.every(c => c.length >= 3 && /\S/.test(c[2]) && !/^(\?|—|-|a definir|tbd)$/i.test(c[2].trim()));
  // US-64: roles named in the table's "papel" column (2nd cell), for the "sem medição" line in --status.
  // A human row (3rd cell "humano", or role "dono") is not an LLM role and has no turn to measure.
  const papeis = [...new Set(rows.filter(c => !/^humano\b/i.test(c[2] || '') && !/^dono$/i.test((c[1] || '').trim())).flatMap(c => (c[1] || '').split('·')[0].split(/[\/,+&]|\s+e\s+/).map(s => s.replace(/`/g, '').trim().toLowerCase()).filter(s => /^[a-z][\w-]*$/.test(s))))];
  // US-89: per-row stage, role, state (first word of the 5th cell) and whether the reason opens with `sobe:` (a step up).
  const etapas = rows.map(c => ({ etapa: (c[0] || '').replace(/`/g, '').toLowerCase(), nome: (c[0] || '').replace(/`/g, '').trim(), papel: (c[1] || '').split('·')[0].replace(/`/g, '').trim().toLowerCase(),
    modelo: (c[2] || '').trim(),
    estado: ((c[4] || '').match(/^[a-zçãé]+/i) || [''])[0].toLowerCase(), sobe: /^sobe:/i.test((c[3] || '').trim()) }));
  // US-122: ids this US waits for, read from the body only (frontmatter and "## Impacto" cut). Two shapes: the structured
  // line `**Depende de:** US-1, US-2` (every id on the line) and the free text the USs already use ("Depende da US-108",
  // "Espera a US-76", "Depois da US-73"), where the phrase must be followed right away by an id and only the ids in that same sentence count, never every mention of a US.
  const depBody = bare.replace(/^---[\s\S]*?\n---/, '').replace(/^[ \t]*[-*][ \t]*~~❓[^\n]*$/gm, '').replace(/~~[^\n]*?~~/g, '').replace(/^##[ \t]+Impacto[ \t]*\n[\s\S]*?(?=^##\s|(?![\s\S]))/m, '');
  const idsIn = (s) => [...s.matchAll(/US-\d+[a-z]?(?![a-z\d])/g)].map(m => m[0]);
  const myId = (path.basename(path.dirname(file)).match(/^US-\d+[a-z]?(?![a-z\d])/) || [null])[0];
  const depende = [...new Set([
    ...[...depBody.matchAll(/^[ \t]*\*\*Depende de:\*\*(.*)$/gm)].flatMap(m => idsIn(m[1])),
    ...[...depBody.matchAll(/(?<!n[ãa]o )\b(?:depende(?:m)? d[aeo]s?|espera(?:m)?|depois d[aeo]s?|bloquead[ao] por)[ \t]+(?:(?:a|o|as|os)[ \t]+)?[\[*(]*(?=US-\d)([^\n]*?)(?:[.;!?](?=\s|$)|$)/gim)].flatMap(m => idsIn(m[1]))
  ])].filter(d => d !== myId);
  return { arq: file, id: myId, depende, tipo: field('tipo'), estado: field('estado'), espera: field('espera'), desde: field('desde'), pai: field('pai'), titulo: title, rumo, papeis, etapas,
           evidencia: cleanEvidence, comEvidencia: /\S/.test(cleanEvidence), tocados, perguntas, pronto, time, comModelo };
};
// US-73: the one list of valid `estado:` values. stateMark, roadmap, epics, the history and the
// state warning read it; the template comment in the Planejamento README must list the same.
const US_STATES = ['anotada', 'refinada', 'ativa', 'pausada', 'concluida', 'cancelada'];
// Suggestions for the wrong values seen in the field (issue #7); anything else gets the full list.
const STATE_FIX = { feita: 'concluida', feito: 'concluida', done: 'concluida', 'em andamento': 'ativa', andamento: 'ativa', 'em progresso': 'ativa', parada: 'pausada', travada: 'pausada', bloqueada: 'pausada' };
// Role vocabulary = base + optional of suggestTeam() (below); a constant because suggestTeam
// reads `stacks`, which --status never builds. Keep the two in sync.
const TEAM_ROLES = ['tl', 'po', 'dev', 'dev-front', 'dev-back', 'qa', 'scout', 'design', 'dba', 'sec', 'infra'];
// ── Ilhas (US-16): the USs in the queue (refinada + ativa) grouped by the FILE they share in
// "Código tocado". An ilha is what one development session attacks in sequence, without
// changing files midway — it orders, it does not parallelize. Measured in a real project
// (Sept 2026): the files that collided most were touched by every feature; a file touched
// by 3+ USs FROM 2+ FEATURES is "núcleo" and leaves the grouping, otherwise it swallows
// everything into one ilha and says nothing. Same feature does not count: three USs of one
// feature on one file are that feature's ilha, not a hub — measured on a 29-US queue, the
// absolute rule turned 14 files into núcleo and left 4 USs with nothing to group by.
// No graph needed: the file is the cut, as the human measured it.
const NUCLEO_MIN = 3;
const ilhasOf = (nodes) => {
  const cand = nodes.filter(n => n.tipo === 'us' && (n.estado === 'refinada' || n.estado === 'ativa'));
  const count = new Map(), feats = new Map();
  for (const n of cand) for (const f of n.tocados) { count.set(f, (count.get(f) || 0) + 1); if (!feats.has(f)) feats.set(f, new Set()); feats.get(f).add(path.dirname(path.dirname(n.arq))); }
  const nucleo = [...count].filter(([f, c]) => c >= NUCLEO_MIN && feats.get(f).size >= 2).map(([f]) => f).sort();
  const isCore = new Set(nucleo);
  const parent = new Map(cand.map((n, i) => [i, i]));
  const find = (i) => { while (parent.get(i) !== i) { parent.set(i, parent.get(parent.get(i))); i = parent.get(i); } return i; };
  const owner = new Map();   // file → first US index that touched it
  cand.forEach((n, i) => { for (const f of n.tocados) { if (isCore.has(f)) continue; if (owner.has(f)) parent.set(find(i), find(owner.get(f))); else owner.set(f, i); } });
  const groups = new Map();
  cand.forEach((n, i) => { if (!n.tocados.some(f => !isCore.has(f))) return; const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(n); });
  const short = (n) => n.titulo.split(' — ')[0].trim();
  const ilhas = [...groups.values()].map(us => {
    const local = new Map();
    for (const n of us) for (const f of n.tocados) if (!isCore.has(f)) local.set(f, (local.get(f) || 0) + 1);
    const top = [...local].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
    us.sort((a, b) => (a.estado === 'ativa' ? 0 : 1) - (b.estado === 'ativa' ? 0 : 1) || short(a).localeCompare(short(b)));
    return { nome: path.basename(top).replace(/(?!^)\.[^.]+$/, ''), arquivo: top, us: us.map(n => ({ id: short(n), titulo: n.titulo, estado: n.estado, arq: n.arq })), ativa: us.some(n => n.estado === 'ativa') };
  }).sort((a, b) => (b.ativa ? 1 : 0) - (a.ativa ? 1 : 0) || b.us.length - a.us.length || a.nome.localeCompare(b.nome));
  const semMapa = cand.filter(n => !n.tocados.length).map(short).sort();
  const soNucleo = cand.filter(n => n.tocados.length && !n.tocados.some(f => !isCore.has(f))).map(short).sort();
  return { ilhas, nucleo, semMapa, soNucleo, fila: cand.filter(n => n.estado === 'refinada').length };
};
// US-122: what in the queue (refinada) can start. "Open" = the cited US exists and is not concluida/cancelada.
// A cited id that does not exist, or a cycle, never blocks: it goes to `invalidas` with the reason.
const prontasOf = (nodes) => {
  const us = nodes.filter(n => n.tipo === 'us');
  const byId = new Map();
  for (const n of us) if (n.id && !byId.has(n.id)) byId.set(n.id, n);
  const closed = (n) => n.estado === 'concluida' || n.estado === 'cancelada';
  const cycleOf = (start) => {
    const seen = new Set();
    const walk = (n, trail) => {
      for (const d of n.depende) {
        const t = byId.get(d);
        if (!t || closed(t)) continue;
        if (t === start) return [...trail, d];
        if (seen.has(t)) continue;
        seen.add(t);
        const r = walk(t, [...trail, d]);
        if (r) return r;
      }
      return null;
    };
    return walk(start, [start.id]);
  };
  const out = { livres: [], uma: [], varias: [], invalidas: [] };
  const cand = us.filter(n => n.estado === 'refinada').sort((a, b) => a.titulo.localeCompare(b.titulo, 'en', { numeric: true }));
  for (const n of cand) {
    const missing = n.depende.filter(d => !byId.has(d));
    if (missing.length) { out.invalidas.push({ n, motivo: 'id inexistente: ' + missing.join(', ') }); continue; }
    const cyc = n.id ? cycleOf(n) : null;
    if (cyc) { out.invalidas.push({ n, motivo: 'ciclo: ' + cyc.join(' → ') }); continue; }
    const aberta = n.depende.filter(d => !closed(byId.get(d)));
    if (!aberta.length) out.livres.push({ n });
    else if (aberta.length === 1) out.uma.push({ n, espera: aberta[0] });
    else out.varias.push({ n, espera: aberta });
  }
  return out;
};
const planningNodes = () => {
  const nodes = [];
  (function walk(d, depth = 0) {
    if (depth > 8) return;
    let entries; try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.name === 'Sobre.md') { const n = readNode(p); if (n && n.tipo) nodes.push(n); }
    }
  })(path.join(DOCS, 'Planejamento'));
  return nodes;
};
const days = (d) => Math.floor((Date.now() - d.getTime()) / 86400000);  // display only; --status writes nothing

// ── Tokens SPENT, per model — read from the Claude Code transcripts. 4b measures what
// loads; this measures what was paid. The data is fact: every agent reply sits in
// ~/.claude/projects/<project>/*.jsonl with `model` and `usage`. Only the conversion to
// money is an estimate, and the table below ages — hence it is dated and the output says "check".
//
// Dedupe by message id: the same reply is recorded more than once while streaming
// (3× per id in this repository), and the last one has the complete usage. Sub-agents
// (`isSidechain`) count — they were paid for — and show up separately.
const PRICES_DATE = '2026-09';   // USD per million tokens: input · output · cache write · cache read
const PRICES = [
  [/fable|mythos/, { in: 10, out: 50, cw: 12.5, cr: 1 }],
  [/opus/,         { in: 5,  out: 25, cw: 6.25, cr: 0.5 }],
  [/sonnet/,       { in: 2,  out: 10, cw: 2.5,  cr: 0.2 }],
  [/haiku/,        { in: 1,  out: 5,  cw: 1.25, cr: 0.1 }],
];
const priceOf = (model) => (PRICES.find(([re]) => re.test(model)) || PRICES[1])[1];
const costOf = (t, model) => { const p = priceOf(model); return (t.in * p.in + t.out * p.out + t.cw * p.cw + t.cr * p.cr) / 1e6; };
// US-65: `Manutencao/…/US-65-custo-por-us` or `US-65` → `US-65` (the US-<n> prefix is the key; no number → the segment).
// US-83: accepts what the note and --status show (absolute, `.marvin/Planejamento/…`, `../Planejamento/…`, `\`, trailing
// `Sobre.md` or `/`) and returns the bare `Novos|Manutencao/<Epic>/<Feature>/<US>`; anything else passes through untouched.
const normUsPath = (p) => String(p).replace(/\\/g, '/').replace(/^(?:.*\/)?Planejamento\//, '').replace(/\/Sobre\.md$/, '').replace(/\/+$/, '');
const usKeyOf = (p) => { const s = normUsPath(p).split('/').pop(); const m = s.match(/^US-\d+/i); return m ? m[0].toUpperCase() : s; };
const SEGMENTS = /&&|\|\||[;|(\n]/;
// US-65: what the `marvin` calls of a shell command say about the current US, in order: null closes the window, `US-n`
// opens it (the caller drops an opening whose command failed). Shared by the spend and the panel's activity.
// The id keeps its letter (US-02b is another card than US-02); the spend reduces it to the number with usKeyOf.
const usSignals = (cmd) => cmd.split(SEGMENTS).flatMap(seg => {
  // only a command that STARTS with marvin counts (not `git commit -m "… --us …"`); `$var` or a non-US name is no signal
  if (!/^\s*(?:(?:do|then)\s+)?(?:\w+=\S*\s+)*(?:node\s+\S*marvin\.mjs|npx\s+marvin-kb|marvin)(?:\s|$)/.test(seg) || /--dry-run/.test(seg)) return [];
  if (/--fechar\b/.test(seg)) return [null];
  const op = seg.match(/--us(?:=|\s+)["']?([^\s"']+)/);
  const id = op && !/--status|--refinada|--pausar|--ativa\b/.test(seg) && normUsPath(op[1]).split('/').pop().match(/^US-(\d+[a-z\d]*)/i);
  return id ? ['US-' + id[1].toLowerCase()] : [];
});
// US-151: the same records feed --status (computeSpend) and the panel's /api/custos: one reader and one rule for both.
// Nothing here may use what the panel section declares below: --status runs before it exists.
const SPEND = { block: 1 << 20, line: 64 << 20 };
// The records of the given log folders, main sessions first. A link or junction is never followed.
const spendSources = (dirs) => {
  const mains = [], agents = [];
  const list = (folder) => { try { return fs.readdirSync(folder, { withFileTypes: true }); } catch { return []; } };
  const realDir = (p) => { try { return fs.lstatSync(p).isDirectory(); } catch { return false; } };
  const agentsIn = (folder, session) => {
    for (const f of list(folder)) if (f.isFile() && /^agent-.*\.jsonl$/.test(f.name)) agents.push({ file: path.join(folder, f.name), kind: 'agent', session });
  };
  for (const dir of dirs) for (const e of list(dir)) {
    if (e.isFile() && e.name.endsWith('.jsonl')) mains.push({ file: path.join(dir, e.name), kind: 'main', session: path.join(dir, e.name.slice(0, -6)) });
    else if (e.isDirectory()) {
      const session = path.join(dir, e.name), sub = path.join(session, 'subagents'), flows = path.join(sub, 'workflows');
      if (!realDir(sub)) continue;
      agentsIn(sub, session);
      if (realDir(flows)) for (const run of list(flows)) if (run.isDirectory()) agentsIn(path.join(flows, run.name), session);
    }
  }
  return [...mains, ...agents];
};
const freshSpend = (kind) => ({ kind, cwd: undefined, ev: [], failed: new Set(), bad: 0 });
// One line into compact events: ids, times, numbers, US ids and skill names. No text, command or path of a record is kept.
const spendLine = (st, line) => {
  const main = st.kind === 'main';
  if (!line.includes('"usage"') && !line.includes('"tool_use"') && !(main && (line.includes('"is_error"') || line.includes('<command-name>')))
    && !(st.cwd === undefined && line.includes('"cwd"'))) return;
  let o; try { o = JSON.parse(line); } catch { st.bad++; return; }
  if (!o || typeof o !== 'object') return;
  if (st.cwd === undefined && typeof o.cwd === 'string') st.cwd = o.cwd;
  const content = o.message && o.message.content, blocks = Array.isArray(content) ? content.filter(b => b && typeof b === 'object') : [];
  if (o.type === 'user') {
    for (const b of blocks) if (b.type === 'tool_result' && b.is_error) st.failed.add(b.tool_use_id);
    if (!main || o.isMeta) return;
    // a command record opens with its own tag; a request that only quotes one is not a use
    const text = typeof content === 'string' ? content : blocks.filter(b => b.type === 'text').map(b => b.text).join('');
    const name = /^\s*<command-(?:name|message)>/.test(text) && text.match(/<command-name>\/?([\w:.-]{1,100})<\/command-name>/);
    if (name) st.ev.push({ ops: [{ use: name[1], id: o.uuid }], turn: null });
    return;
  }
  if (o.type !== 'assistant') return;
  const ops = [];
  for (const b of blocks) {
    if (b.type !== 'tool_use') continue;
    const input = b.input || {};
    if (b.name === 'Agent' || b.name === 'Task') ops.push({ agent: b.id, side: !!o.isSidechain });
    else if (b.name === 'Skill') { if (typeof input.skill === 'string') ops.push({ use: input.skill.slice(0, 100), id: b.id }); }
    else if (main && b.name === 'Bash' && typeof input.command === 'string') { const us = usSignals(input.command); if (us.length) ops.push({ us, id: b.id }); }
  }
  const m = o.message, u = m && m.usage;
  const turn = u ? { id: m.id || o.uuid, at: o.timestamp || '', model: m.model || '?', session: o.sessionId, side: !!o.isSidechain,
    effort: o.effort, in: u.input_tokens || 0, out: u.output_tokens || 0, cw: u.cache_creation_input_tokens || 0, cr: u.cache_read_input_tokens || 0 } : null;
  if (turn || ops.length) st.ev.push({ ops, turn });
};
// Whole lines out of successive blocks, cut on the newline BYTE: a half-written line waits for the next block. A line
// above the ceiling is dropped and counted. `end` takes what is left without its newline.
const lineFeed = (st) => {
  let parts = [], size = 0, skip = false;
  const drop = () => { st.bad++; parts = []; size = 0; skip = true; };
  const take = (tail) => {
    if (!skip && size + tail.length > SPEND.line) drop();
    if (!skip && size + tail.length) spendLine(st, (parts.length ? Buffer.concat([...parts, tail]) : tail).toString('utf8'));
    parts = []; size = 0; skip = false;
  };
  return {
    push: (buf) => {
      let i = 0;
      for (let j; (j = buf.indexOf(10, i)) >= 0; i = j + 1) take(buf.subarray(i, j));
      if (i >= buf.length || skip) return;
      if (size + buf.length - i > SPEND.line) return drop();
      size += buf.length - i; parts.push(Buffer.from(buf.subarray(i)));
    },
    end: () => take(Buffer.alloc(0)),
  };
};
const spendMeta = (file) => {
  try {
    const meta = file.replace(/\.jsonl$/, '.meta.json'), s = fs.lstatSync(meta);
    return s.isFile() && s.size <= 65536 && JSON.parse(fs.readFileSync(meta, 'utf8')) || {};
  } catch { return {}; }
};
// Pure. `files` = [{ kind, name, meta, ev, failed }], main sessions first. A main-session turn belongs to the US whose
// window it falls in (see usKeyOf); a sub-agent inherits the window of the Agent/Task tool_use whose id is its
// meta.toolUseId. No signal → null. One record per id, the last write wins.
const spendRows = (files) => {
  const turns = new Map(), uses = new Map(), calls = { main: new Set(), team: new Set() }, windows = new Map();
  for (const { kind, name, meta, ev, failed } of files) {
    const main = kind === 'main';
    let cur = null;
    for (const { ops, turn } of ev) {
      let turnUs = cur;
      for (const op of ops) {
        if (op.agent !== undefined) { calls[main && !op.side ? 'main' : 'team'].add(op.agent); if (main) windows.set(op.agent, cur); }
        else if (op.use !== undefined) uses.set(op.id, op.use);
        else for (const s of op.us) {
          if (s === null) cur = null;   // the closing turn still belongs to the window it closes
          else if (!failed.has(op.id)) cur = turnUs = usKeyOf(s);   // a command that failed opens nothing
        }
      }
      if (turn) turns.set(turn.id, { ...turn, name, meta, us: meta ? windows.get(meta.toolUseId) || null : turn.side ? null : turnUs });
    }
  }
  return { turns, uses, calls };
};
const computeSpend = (nodes = []) => {
  const dir = path.dirname(MEM);   // ~/.claude/projects/<slug>/
  const sources = spendSources([dir]), block = Buffer.allocUnsafe(SPEND.block);
  // Sub-agents live in <session>/subagents/[workflows/<run>/]agent-<id>.jsonl, with agent-<id>.meta.json beside it
  // ({agentType, model, effort}). Main transcripts go first, so a turn recorded in both places counts once, labelled
  // with the role.
  const files = [];
  for (const { file, kind } of sources) {
    const st = freshSpend(kind), feed = lineFeed(st);
    try {
      const fd = fs.openSync(file, 'r');
      try { for (let n; (n = fs.readSync(fd, block, 0, block.length, null)) > 0;) feed.push(block.subarray(0, n)); }
      finally { fs.closeSync(fd); }
    } catch { continue; }
    feed.end();
    files.push({ ...st, name: path.basename(file), meta: kind === 'agent' ? spendMeta(file) : null });
  }
  const zero = () => ({ in: 0, out: 0, cw: 0, cr: 0, msgs: 0 });
  const add = (a, b) => { a.in += b.in; a.out += b.out; a.cw += b.cw; a.cr += b.cr; a.msgs++; };
  const total = zero(), sub = zero(), byModel = {}, byDay = {}, byRole = {}, sessions = new Set();
  // US-64: per role × model (a role on mixed models gets one line each), the main session as a role,
  // and every general-purpose / role-less turn as a deviation, grouped by session + day + model.
  const byRM = new Map(), desvios = new Map();
  let contextSum = 0;
  const byUs = new Map();   // US-65: key (or null = "sem US") → turns and cost; never apportioned, so the buckets sum to the total
  for (const t of spendRows(files).turns.values()) {
    const r = { us: t.us, modelo: t.model, dia: String(t.at).slice(0, 10), sessao: t.session || t.name, sub: !!(t.side || t.meta),
      papel: t.meta ? (t.meta.agentType || 'sem papel') : null,
      esforco: [t.effort, t.meta && t.meta.effort].find(e => typeof e === 'string' && e) || null,   // US-64: the turn says it; meta is the fallback
      in: t.in, out: t.out, cw: t.cw, cr: t.cr };
    add(total, r); if (r.sub) add(sub, r);
    if (!byUs.has(r.us)) byUs.set(r.us, { us: r.us, msgs: 0, subMsgs: 0, custo: 0 });
    const bu = byUs.get(r.us); bu.msgs++; bu.custo += costOf(r, r.modelo); if (r.sub) bu.subMsgs++;
    // main session apart from the sub-agents; a sidechain turn with no meta falls in "sem papel"
    const role = r.papel || (r.sub ? 'sem papel' : null);
    const rm = (role || 'sessão principal') + '\u0000' + r.modelo;
    if (!byRM.has(rm)) byRM.set(rm, { papel: role || 'sessão principal', modelo: r.modelo, ...zero(), custo: 0, esforcos: new Set() });
    const q = byRM.get(rm); add(q, r); q.custo += costOf(r, r.modelo); if (r.esforco) q.esforcos.add(r.esforco);
    if (role === 'general-purpose' || role === 'sem papel') {
      const dk = r.sessao + '\u0000' + r.dia + '\u0000' + r.modelo + '\u0000' + role;
      if (!desvios.has(dk)) desvios.set(dk, { sessao: String(r.sessao).slice(0, 8), dia: r.dia, modelo: r.modelo, papel: role, msgs: 0, custo: 0 });
      const d = desvios.get(dk); d.msgs++; d.custo += costOf(r, r.modelo);
    }
    if (role) {
      const p = (byRole[role] = byRole[role] || { ...zero(), custo: 0, opusMsgs: 0, opusCusto: 0, modelos: new Set(), esforcos: new Set() });
      add(p, r); p.custo += costOf(r, r.modelo); p.modelos.add(r.modelo); if (r.esforco) p.esforcos.add(r.esforco);
      if (/opus/.test(r.modelo)) { p.opusMsgs++; p.opusCusto += costOf(r, r.modelo); }
    }
    (byModel[r.modelo] = byModel[r.modelo] || zero()); add(byModel[r.modelo], r);
    (byDay[r.dia] = byDay[r.dia] || zero()); add(byDay[r.dia], r);
    sessions.add(r.sessao);
    contextSum += r.in + r.cw + r.cr;
  }
  let cost = 0; for (const [m, t] of Object.entries(byModel)) cost += costOf(t, m);
  const avgContext = total.msgs ? Math.round(contextSum / total.msgs) : 0;
  const medidos = new Set([...byRM.values()].map(q => q.papel));
  const semMedicao = [...new Set(nodes.filter(n => n.tipo === 'us').flatMap(n => n.papeis || []))].filter(p => !medidos.has(p)).sort();
  return { total, sub, porModelo: byModel, porDia: byDay, porPapel: byRole, porPapelModelo: [...byRM.values()], desvios: [...desvios.values()], porUs: [...byUs.values()], semMedicao, sessoes: sessions.size, custo: cost, contextoMedio: avgContext, transcricoes: sources.filter(s => s.kind === 'main').length };
};
// US-89: the ladder read from the Time rows (no transcript): steps up by role (rows whose reason opens with `sobe:`),
// stages solved at the first try over the recorded ones (a `feito`/`reprovado` row), and the cost of the concluded USs.
// A US with no recorded stage counts nowhere: an old US is not a first-try hit.
const ladderOf = (nodes, gastos) => {
  const us = nodes.filter(n => n.tipo === 'us'), done = (e) => e.estado === 'feito' || e.estado === 'reprovado';
  const comRegistro = us.filter(n => (n.etapas || []).some(done));
  const subidas = {}; let registradas = 0, primeira = 0;
  for (const n of us) for (const e of n.etapas || []) if (e.sobe) subidas[e.papel || '?'] = (subidas[e.papel || '?'] || 0) + 1;
  for (const n of comRegistro) {
    const por = new Map();
    for (const e of n.etapas) { if (!done(e) && !e.sobe) continue; por.set(e.etapa, (por.get(e.etapa) || false) || e.estado === 'reprovado' || e.sobe); }
    registradas += por.size; primeira += [...por.values()].filter(v => !v).length;
  }
  const concl = us.filter(n => n.estado === 'concluida'), porUs = new Map((gastos.porUs || []).filter(u => u.us).map(u => [u.us, u.custo]));
  const medidas = concl.filter(n => porUs.has(usKeyOf(path.dirname(n.arq))));
  return { us: us.length, comRegistro: comRegistro.length, subidas, registradas, primeira, concluidas: concl.length, medidas: medidas.length,
           custo: medidas.reduce((t, n) => t + porUs.get(usKeyOf(path.dirname(n.arq))), 0) };
};
const printLadder = (l) => {
  if (!l.comRegistro && !l.concluidas) return;
  log('\n\x1b[1mEscada\x1b[0m  (do Time das US — linhas `feito`/`reprovado` e motivo `sobe:`; não lê transcrição)');
  info(`${l.comRegistro} de ${l.us} US com registro; as antigas, sem registro, não contam como acerto de primeira`);
  info(`etapas de primeira: ${l.primeira} de ${l.registradas} registradas` + (l.registradas ? ` (${Math.round(100 * l.primeira / l.registradas)}%)` : ''));
  const sub = Object.entries(l.subidas);
  info('subidas por papel: ' + (sub.length ? sub.sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} ${n}`).join(', ') : 'nenhuma'));
  info(`${l.concluidas} US concluídas; ${l.medidas} com turno medido ≈ $${l.custo.toFixed(2)} (janelas de \`marvin --us\`)`);
};
const kTk = (n) => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n);
const printSpend = (g, fixedTk) => {
  log('\n\x1b[1mTokens spent\x1b[0m  (from the Claude Code transcripts of this project — measured, not estimated)');
  if (!g.total.msgs) { info('none found in ' + path.dirname(MEM)); return; }
  info(`${g.sessoes} session(s), ${g.total.msgs} model turns` + (g.sub.msgs ? ` (${g.sub.msgs} by subagents)` : ''));
  for (const [m, t] of Object.entries(g.porModelo).sort((a, b) => b[1].cr + b[1].in - (a[1].cr + a[1].in)))
    info(`${m.padEnd(18)} ${kTk(t.in).padStart(6)} in  ${kTk(t.cw).padStart(6)} cache-write  ${kTk(t.cr).padStart(7)} cache-read  ${kTk(t.out).padStart(6)} out  ≈ $${costOf(t, m).toFixed(2)}`);
  const roles = Object.entries(g.porPapel);
  if (g.porPapelModelo.length) {
    info('by role (main session and subagents; one line per role × model):');
    for (const q of [...g.porPapelModelo].sort((a, b) => b.custo - a.custo))
      info(`  ${q.papel.padEnd(16)} ${q.modelo}  effort ${[...q.esforcos].join('/') || 'não registrado'}  ${q.msgs} turns  ≈ $${q.custo.toFixed(2)}`);
    if (g.desvios.length) {
      info('outside the Time (general-purpose / no role), by session · day · model:');
      const ds = [...g.desvios].sort((a, b) => b.custo - a.custo);
      for (const d of ds.slice(0, 15)) info(`  ${d.sessao}  ${d.dia || '?'}  ${d.papel}  ${d.modelo}  ${d.msgs} turns  ≈ $${d.custo.toFixed(2)}`);
      if (ds.length > 15) info(`  … +${ds.length - 15} more (≈ $${ds.slice(15).reduce((t, d) => t + d.custo, 0).toFixed(2)})`);
    }
    if (g.semMedicao.length) info('sem medição (declared in a Time, no turn measured): ' + g.semMedicao.join(', '));
    // A role with no agent file runs as a generic subagent: with no `model:` it inherits the session's.
    let have = []; try { have = fs.readdirSync(path.join(ROOT, '.claude', 'agents')).filter(f => /\.md$/.test(f)).map(f => f.replace(/\.md$/, '')); } catch {}
    const semArq = roles.filter(([r, p]) => p.opusMsgs && (r === 'general-purpose' || r === 'sem papel' || !have.includes(r)));
    if (semArq.length) {
      const n = semArq.reduce((t, [, p]) => t + p.opusMsgs, 0), c = semArq.reduce((t, [, p]) => t + p.opusCusto, 0);
      warn(`${n} turno(s) de subagente sem papel no Opus (≈ $${c.toFixed(2)}) — a execução herdou o modelo da sessão: crie o arquivo do papel com \`model:\` ou passe o modelo ao delegar (Equipe.md)`);
    }
  }
  // US-65: cost per US from the --us windows; what has no signal stays in "sem US", in plain sight.
  const ui = process.argv.findIndex(a => a === '--us' || a.startsWith('--us='));
  const want = ui < 0 ? null : usKeyOf(process.argv[ui].startsWith('--us=') ? process.argv[ui].slice(5) : process.argv[ui + 1] || '');
  const line = (u) => `${((u && u.us) || 'sem US').padEnd(8)} ${u ? u.msgs : 0} turns` + (u && u.subMsgs ? ` (${u.subMsgs} by subagents)` : '') + `  ≈ $${(u ? u.custo : 0).toFixed(2)}`;
  const semUs = g.porUs.find(u => !u.us), withUs = g.porUs.filter(u => u.us).sort((a, b) => a.us.localeCompare(b.us, 'en', { numeric: true }));
  if (want) { info('by US (windows opened by `marvin --us`; a turn outside one is "sem US", never apportioned):'); info('  ' + line(withUs.find(u => u.us === want) || { us: want, msgs: 0, subMsgs: 0, custo: 0 })); info('  ' + line(semUs)); }
  else if (withUs.length) { info('by US (windows opened by `marvin --us`):'); for (const u of [...withUs, ...(semUs ? [semUs] : [])]) info('  ' + line(u)); }
  info(`≈ $${g.custo.toFixed(2)} total at ${PRICES_DATE} list prices — an estimate; check the current price table`);
  if (fixedTk && g.contextoMedio) {
    const share = Math.min(100, Math.round(100 * fixedTk / g.contextoMedio));
    info(`each turn re-reads ~${kTk(g.contextoMedio)} tk of context; the fixed context is ~${share}% of it — that is what the 4b measures, paid every turn`);
  }
};

// Sub-repos as the graph itself records them (`repo` on each node, '/' written as '__'), for the
// callers that read graph.json without the --graphify detection (--us, --status --html).
// ponytail: assumes no '__' in a sub-repo path; the node's own `repo` is the real key.
const subReposOfGraph = (nodes) => [...new Set([...nodes].map(n => n.repo).filter(r => r && r !== '_root'))].map(r => r.replace(/__/g, '/'));

// ── The docs side of the graph, as a function: 8b appends it to graph.json, --status --html
// draws it. `ids` are the code nodes that exist (empty without graphify: then only doc↔doc).
const docsGraph = (ids, subRepos = []) => {
  const idOf = (rel) => rel.replace(/\\/g, '/').replace(/\.[^./]+$/, '')
    .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();
  // In a multi-repo graph code ids are `<repo>::<local id>` (what merge-graphs writes; repo =
  // the destination dir name, '/' -> '__', '_root' for the root). A path with the repo prefix
  // names it; without, the repo(s) where the file EXISTS decide — one hit links, two or more
  // is ambiguous and links nothing. Without sub-repos nothing changes.
  const resolveCode = (codeFile) => {
    const rel = codeFile.replace(/\\/g, '/');
    const plain = { fileId: idOf(rel), abs: path.join(ROOT, rel) };
    if (!subRepos.length) return plain;
    const mk = (repo, local) => ({ fileId: (repo === '.' ? '_root' : repo.replace(/\//g, '__')) + '::' + idOf(local),
      abs: path.join(ROOT, repo, local) });
    const pre = subRepos.find(r => rel.startsWith(r + '/'));
    if (pre) return mk(pre, rel.slice(pre.length + 1));
    const hits = [...subRepos, '.'].filter(r => exists(path.join(ROOT, r, rel)));
    if (hits.length > 1) return { ambiguous: hits };
    return hits.length ? mk(hits[0], rel) : plain;
  };
  const strip = (txt) => txt.replace(/```[\s\S]*?```/g, '').replace(/<!--[\s\S]*?-->/g, '');
  const docs = [];
  (function walkDocs(dir, depth = 0) {
    if (depth > 8) return;
    let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      // 99_Backup/ and historico/ stay out of the read path — and out of the graph.
      if (e.name.startsWith('.') || e.name === '99_Backup' || e.name === 'historico') continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { walkDocs(p, depth + 1); continue; }
      if (e.name.endsWith('.md')) docs.push(p);
    }
  })(DOCS);

  const newNodes = [], newEdges = [], warnings = [], byName = new Map();
  const relOf = (abs) => path.relative(ROOT, abs).replace(/\\/g, '/');

  for (const file of docs) {
    const rel = relOf(file);
    const id = idOf(rel);
    let txt; try { txt = readText(file); } catch { continue; }
    const fm = txt.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    const field = (k) => { const m = fm && fm[1].match(new RegExp('^' + k + ':[ \\t]*(.+)$', 'm')); return m ? m[1].trim().replace(/\s+#.*$/, '') : null; };
    const title = (txt.match(/^#\s+(.+)$/m) || [])[1] || path.basename(file, '.md');
    const node = { id, label: title.trim(), file_type: 'doc', source_file: rel, source_location: 'L1', _origin: 'marvin' };
    const type = field('tipo'), state = field('estado');
    if (type) node.tipo = type;
    if (state) node.estado = state;
    newNodes.push(node);
    ids.add(id);
    // [[wikilink]] resolves by file name or by the frontmatter `name:` —
    // that is how a notes vault links, and a base migrated from one is full of them.
    byName.set(path.basename(file, '.md').toLowerCase(), id);
    const name = field('name'); if (name) byName.set(name.replace(/^["']|["']$/g, '').toLowerCase(), id);
  }

  for (const file of docs) {
    const rel = relOf(file);
    const id = idOf(rel);
    const edge = (source, target, relation) => newEdges.push({ source, target, relation, confidence: 'EXTRACTED',
      source_file: rel, source_location: 'L1', weight: 1, _origin: 'marvin' });
    let txt; try { txt = readText(file); } catch { continue; }
    const body = strip(txt);
    const fm = body.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    const parent = fm && (fm[1].match(/^pai:[ \t]*(.+)$/m) || [])[1];
    if (parent) {
      const target = path.resolve(path.dirname(file), parent.trim());
      if (exists(target)) edge(id, idOf(relOf(target)), 'child_of');
      else warnings.push(rel + ': pai → ' + parent.trim() + ' does not exist');
    }
    // relative links
    for (const m of body.matchAll(/\[[^\]]*\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) {
      const href = m[1];
      if (/^[a-z]+:/i.test(href)) continue;           // http, mailto…
      const target = path.resolve(path.dirname(file), href);
      if (!exists(target)) continue;             // a broken link is another step's business
      const targetRel = relOf(target);
      if (targetRel.startsWith('..')) continue;
      const targetId = idOf(targetRel);
      if (target.endsWith('.md') && targetRel.startsWith(relOf(DOCS))) edge(id, targetId, 'references');
      else if (ids.has(targetId)) edge(id, targetId, 'touches');
    }
    for (const m of body.matchAll(/\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]/g)) {
      const targetId = byName.get(m[1].trim().toLowerCase());
      if (targetId && targetId !== id) edge(id, targetId, 'references');
    }
    // ## Código tocado
    // A bullet is `path` — `symbol`: the symbol NARROWS the file, it never replaces it.
    // Until 1.8.0 a symbol the graph does not hold dropped the whole FILE from the US, with
    // no fallback — `Impacto` then printed "folha do grafo" and "no other US on this code"
    // for a US that shared a core file with twenty others. Measured on a real vault:
    // removing three pairs of backticks took one US from "0 other US" to 20, and another
    // to 35. The graph indexes top-level symbols only, so every local const, nested field
    // and config key hit this. A symbol that does not resolve now costs GRANULARITY, and
    // never the file.
    const section = body.match(/^##\s+Código tocado\s*\n([\s\S]*?)(?=^##\s|(?![\s\S]))/m);
    if (section) {
      const bullet = /^[ \t]*[-*][ \t]*`([^`]+)`(?:[ \t]*[—-]+[ \t]*`([^`]+)`)?/;
      for (const line of section[1].split('\n')) {
        const m = line.match(bullet);
        if (!m) continue;
        const codeFile = m[1].trim(), fn = m[2] && m[2].trim().replace(/\(\)$/, '');
        const res = resolveCode(codeFile);
        if (res.ambiguous) {
          warnings.push(rel + ': `' + codeFile + '` is ambiguous — it exists in ' + res.ambiguous.join(' and ') + '; write it with the repo prefix. Linked to none');
          continue;
        }
        const fileId = res.fileId;
        const targetId = fn ? fileId + '_' + fn.replace(/[^A-Za-z0-9]+/g, '_').toLowerCase() : fileId;
        if (ids.has(targetId)) edge(id, targetId, 'touches');
        else if (!exists(res.abs)) {
          // "does not exist" is the NORMAL state of a refined US whose code is not written
          // yet, so on its own it cannot mean error. A typo does mean error, and the two
          // printed the same sentence: on one vault 3 wrong paths hid among 54 future
          // files. Same basename elsewhere in the graph = say so, and the typo surfaces.
          const alike = [...ids].filter((x) => x !== fileId && x.endsWith('_' + idOf(path.basename(codeFile))));
          warnings.push(rel + ': `' + codeFile + '` does not exist in the repository'
            + (alike.length ? ' — but the graph has ' + alike.slice(0, 2).join(', ') + '; wrong path?' : ''));
        }
        else if (!ids.has(fileId)) warnings.push(rel + ': `' + codeFile + '` is not in the graph — rebuild it (' + (subRepos.length ? 'marvin --graphify --graphify-rebuild' : 'graphify update .') + ')');
        else {
          // The FILE is in the graph: keep it. And stop guessing "renamed?" — that word
          // sends the reader hunting for dead code when the symbol is merely local.
          edge(id, fileId, 'touches');
          warnings.push(rel + ': `' + fn + '` is not a node in `' + codeFile + '` — local symbol (only top-level is indexed), or renamed. The file still counts.');
        }
        // Only the FIRST path of a bullet is read. Until 1.8.0 the others vanished without
        // a word, so `a.ts` / `b.ts` in one bullet mapped half the US in silence. Only the
        // part before the em-dash is scanned: a path cited in the prose after it is a
        // reference, not a second touched file.
        const head = line.slice(0, m[0].length).split(/[ \t]+[—-]+[ \t]+/)[0];
        for (const t of head.matchAll(/`([^`]+)`/g)) {
          const other = t[1].trim();
          if (other !== codeFile) warnings.push(rel + ': `' + other + '` shares a bullet with `' + codeFile + '` — one path per bullet; this one is NOT in the graph');
        }
      }
    }
  }

  return { novosNos: newNodes, novasArestas: newEdges, avisos: warnings };
};

// ── The graph in Marvin's service. Measured on 14/09: in 23,745 agent turns across the four
// projects, the graph was queried TWICE — both times in a test. "Query, never hook"
// became "never". The structural question does not show up as a question while working;
// so the script is the one asking, at the moments it already controls:
//   --us       Impact: who calls what the US touches, and which other USs pass through there
//   --status   Collision: two active USs on the same function/file · Dispersion: US across N communities
//   --fechar   Drift: the diff touched a file that is in no active US's "Código tocado"
// All deterministic, zero LLM. graphify did the extraction; the script ties the answer to the node.
const loadGraph = () => {
  const p = path.join(ROOT, 'graphify-out', 'graph.json');
  let g; try { g = graphJson(); } catch { return null; }
  const nodes = new Map((g.nodes || []).map(n => [n.id, n]));
  const edges = g.links || g.edges || [];
  const callers = new Map();   // target → [who calls/imports/extends it]
  const containedIn = new Map();    // function → file
  for (const e of edges) {
    if (/^(calls|indirect_call|imports|imports_from|uses|extends|inherits|implements|requires)$/.test(e.relation)) {
      if (!callers.has(e.target)) callers.set(e.target, []);
      callers.get(e.target).push(e.source);
    }
    if (e.relation === 'contains') containedIn.set(e.target, e.source);
  }
  return { nos: nodes, arestas: edges, chamadores: callers, contidoEm: containedIn, mtime: fs.statSync(p).mtime };
};
// Which code nodes each US touches — through the same parser as 8b. Returns Map usId → {no, ids}.
const touchedByUS = (graph) => {
  const ids = new Set(graph ? graph.nos.keys() : []);
  const { novosNos: newNodes, novasArestas: newEdges } = docsGraph(ids, subReposOfGraph(graph ? graph.nos.values() : []));
  const us = new Map();
  for (const n of newNodes) if (n.tipo === 'us') us.set(n.id, { no: n, ids: new Set() });
  for (const e of newEdges) if (e.relation === 'touches' && us.has(e.source)) us.get(e.source).ids.add(e.target);
  return us;
};
const nodeLabel = (graph, id) => { const n = graph && graph.nos.get(id); return n ? (n.label || id) + (n.source_file ? '  ' + n.source_file + (n.source_location ? ':' + n.source_location : '') : '') : id; };

// Impact of a US: who depends on what it touches (2 levels), and which other USs touch the same.
const usImpact = (graph, all, usId) => {
  const target = all.get(usId); if (!target || !graph) return null;
  const dependents = new Map();   // id → level
  let frontier = [...target.ids];
  for (let level = 1; level <= 2 && frontier.length; level++) {
    const next = [];
    for (const id of frontier) for (const c of graph.chamadores.get(id) || []) {
      if (target.ids.has(c) || dependents.has(c)) continue;
      dependents.set(c, level); next.push(c);
    }
    frontier = next;
  }
  const others = [];
  for (const [id, o] of all) {
    if (id === usId) continue;
    const shared = [...o.ids].filter(x => target.ids.has(x) || dependents.has(x));
    if (shared.length) others.push({ us: o.no, comum: shared });
  }
  const communities = new Set([...target.ids].map(id => (graph.nos.get(id) || {}).community).filter(c => c !== undefined));
  return { tocados: [...target.ids], dependentes: [...dependents], outras: others, comunidades: [...communities] };
};

// ── --status --html. A single `index.html`, regenerated every run, with the series embedded
// (`file://` blocks fetch, so no separate JSON read by the page). The history lives in
// `.marvin/.status/historico.jsonl`, one line per COMMIT — the date comes from
// `git log -1 --format=%cI`, not from `Date.now()`, so two runs on the same commit do not
// duplicate. All in a git-ignored folder: it is derived, and derived ages silently.
// SVG pre-rendered here, no JS on the page: opens with no network, no lib, on anything.
const writeStatusHtml = (st, quiet = false) => {
  const ok = quiet ? () => {} : okReal, info = quiet ? () => {} : infoReal, warn = quiet ? () => {} : warnReal;
  const dir = path.join(DOCS, '.status');
  const jsonl = path.join(dir, 'historico.jsonl');
  fsw.mkdirSync(dir, { recursive: true });
  // .gitignore: the same discipline as graphify-out/
  const relStatus = path.relative(ROOT, dir).replace(/\\/g, '/') + '/';
  const gi = path.join(ROOT, '.gitignore');
  if (fs.existsSync(gi)) {
    const txt = fs.readFileSync(gi, 'utf8');
    const listed = txt.split(/\r?\n/).some(l => l.trim() === relStatus || l.trim() === relStatus.replace(/\/$/, ''));
    if (tracks('status')) {   // US-21: the owner versions it — never add the line, never remove it either
      if (listed) warn(relStatus + ' is in .gitignore but you chose to version it — remove the line');
    } else if (!listed) {
      fsw.appendFileSync(gi, (txt.endsWith('\n') ? '' : '\n') + '\n# status do marvin: DERIVADO, não versionar\n' + relStatus + '\n');
      ok(relStatus + ' added to .gitignore' + (trackAssumed('status') ? ' (no `versiona:` choice recorded — assumed `não`; --track=status to version it)' : ''));
    }
  }
  // the series
  let commit = null, data = null;
  try {
    const out = execSync('git log -1 --format=%h%x09%cI', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    [commit, data] = out.split('\t');
  } catch {}
  let history = [];
  try { history = fs.readFileSync(jsonl, 'utf8').split(/\r?\n/).filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean); } catch {}
  const tk = Object.fromEntries(st.contexto.linhas.map(l => [l.nome.replace(/\s.*$/, ''), l.tk]));
  const point = { commit, data, total: st.contexto.total, tk, us_ativas: st.ativas.filter(a => a.estado === 'ativa').length,
                  us_concluidas: st.nos.concluidas, us_total: st.nos.us, problemas: st.problemas,
                  grafo_nos: st.grafo ? st.grafo.nos : null, grafo_mtime: st.grafo ? st.grafo.mtime : null,
                  gasto_tk: st.gastos.total.in + st.gastos.total.cw + st.gastos.total.cr + st.gastos.total.out, custo: +st.gastos.custo.toFixed(2), turnos: st.gastos.total.msgs };
  if (!commit) warn('no git here — the series is not recorded (the page is built from what exists)');
  else if (history.length && history[history.length - 1].commit === commit) info('historico.jsonl — this commit is already recorded (' + history.length + ' point(s))');
  else {
    history.push(point);
    if (history.length > 500) history = history.slice(-500);
    fsw.writeFileSync(jsonl, history.map(p => JSON.stringify(p)).join('\n') + '\n');
    ok('historico.jsonl — point recorded for ' + commit + ' (' + history.length + ' total)');
  }
  const pts = history.length ? history : [point];

  // charts: pre-rendered polyline. One function, several uses.
  const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const chart = (title, series, fmt = (v) => v) => {
    const W = 640, H = 200, PL = 46, PR = 12, PT = 18, PB = 28;
    const n = pts.length;
    const vals = series.flatMap(s => s.v).filter(v => v !== null && v !== undefined);
    const max = Math.max(1, ...vals), min = 0;
    const x = (i) => n < 2 ? (PL + W - PR) / 2 : PL + (i / (n - 1)) * (W - PL - PR);
    const y = (v) => PT + (1 - (v - min) / (max - min)) * (H - PT - PB);
    const ticks = [0, 0.5, 1].map(f => min + f * (max - min));
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">`;
    for (const t of ticks) svg += `<line x1="${PL}" y1="${y(t).toFixed(1)}" x2="${W - PR}" y2="${y(t).toFixed(1)}" class="grid"/><text x="${PL - 6}" y="${(y(t) + 4).toFixed(1)}" class="tick" text-anchor="end">${esc(fmt(Math.round(t)))}</text>`;
    series.forEach((s, k) => {
      const p = s.v.map((v, i) => v === null || v === undefined ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`).filter(Boolean);
      if (p.length > 1) svg += `<polyline points="${p.join(' ')}" class="s${k}"/>`;
      p.forEach(q => { const [cx, cy] = q.split(','); svg += `<circle cx="${cx}" cy="${cy}" r="2.5" class="s${k}"/>`; });
    });
    const rot = (i) => (pts[i].data || '').slice(5, 10) + (pts[i].commit ? ' ' + pts[i].commit : '');
    if (n) svg += `<text x="${PL}" y="${H - 8}" class="tick">${esc(rot(0))}</text>`;
    if (n > 1) svg += `<text x="${W - PR}" y="${H - 8}" class="tick" text-anchor="end">${esc(rot(n - 1))}</text>`;
    svg += '</svg>';
    const legend = series.map((s, k) => `<span class="lg s${k}">${esc(s.nome)}</span>`).join(' ');
    return `<figure><figcaption>${esc(title)} ${legend}</figcaption>${svg}</figure>`;
  };
  const graphAge = (p) => p.grafo_mtime && p.data ? Math.max(0, Math.round((new Date(p.data) - new Date(p.grafo_mtime)) / 86400000)) : null;
  const gContext = chart('Contexto fixo por commit (tk)', [
    { nome: 'total', v: pts.map(p => p.total) },
    { nome: 'AGENTS.md', v: pts.map(p => p.tk && p.tk['AGENTS.md'] != null ? p.tk['AGENTS.md'] : null) },
    { nome: 'nota', v: pts.map(p => p.tk && p.tk['onde_paramos.md'] != null ? p.tk['onde_paramos.md'] : null) },
  ]);
  const gUS = chart('US ativas × concluídas', [
    { nome: 'ativas (na nota)', v: pts.map(p => p.us_ativas) },
    { nome: 'concluídas (nos nós)', v: pts.map(p => p.us_concluidas) },
  ]);
  const gGraph = chart('Idade do grafo no commit (dias)', [{ nome: 'dias desde a extração', v: pts.map(graphAge) }]);
  const gCost = chart('Custo acumulado por commit (USD, estimado)', [{ nome: 'USD', v: pts.map(p => p.custo == null ? null : p.custo) }]);
  // per day: what was read (in + cache) and what was written — from the transcript, not the series
  const days = Object.keys(st.gastos.porDia).filter(Boolean).sort();
  const g = st.gastos;
  const bars = (() => {
    if (!days.length) return '';
    const W = 640, H = 200, PL = 46, PR = 12, PT = 18, PB = 28;
    const vals = days.map(d => g.porDia[d].in + g.porDia[d].cw + g.porDia[d].cr);
    const max = Math.max(1, ...vals);
    const bw = (W - PL - PR) / days.length;
    const y = (v) => PT + (1 - v / max) * (H - PT - PB);
    let svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="tokens lidos por dia">`;
    [0, 0.5, 1].forEach(f => { svg += `<line x1="${PL}" y1="${y(f * max).toFixed(1)}" x2="${W - PR}" y2="${y(f * max).toFixed(1)}" class="grid"/><text x="${PL - 6}" y="${(y(f * max) + 4).toFixed(1)}" class="tick" text-anchor="end">${kTk(Math.round(f * max))}</text>`; });
    days.forEach((d, i) => { const v = vals[i]; svg += `<rect x="${(PL + i * bw + 1).toFixed(1)}" y="${y(v).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${(H - PB - y(v)).toFixed(1)}" class="s0"><title>${esc(d)}: ${kTk(v)} lidos · ${kTk(g.porDia[d].out)} escritos · ${g.porDia[d].msgs} turnos</title></rect>`; });
    svg += `<text x="${PL}" y="${H - 8}" class="tick">${esc(days[0])}</text>`;
    if (days.length > 1) svg += `<text x="${W - PR}" y="${H - 8}" class="tick" text-anchor="end">${esc(days[days.length - 1])}</text>`;
    return `<figure><figcaption>Tokens lidos por dia (input + cache) <span class="lg s0">passe o mouse para ver o dia</span></figcaption>${svg}</svg></figure>`;
  })();
  const fixedShare = g.contextoMedio ? Math.min(100, Math.round(100 * st.contexto.total / g.contextoMedio)) : null;
  const modelsTable = Object.entries(g.porModelo).sort((a, b) => b[1].cr + b[1].in - (a[1].cr + a[1].in)).map(([m, t]) =>
    `<tr><td></td><td>${esc(m)}</td><td>${kTk(t.in)}</td><td>${kTk(t.cw)}</td><td>${kTk(t.cr)}</td><td>${kTk(t.out)}</td><td>${t.msgs}</td><td>≈ $${costOf(t, m).toFixed(2)}</td><td>${t.msgs ? '$' + (costOf(t, m) / t.msgs).toFixed(3) : '—'}</td></tr>`).join('');

  // ── The network: the knowledge base as a graph, colored by state. Doc nodes come from
  // the same `grafoDosDocs` that 8b appends; code nodes enter only when a US touches them
  // (the whole graph.json has thousands — it would be noise). Force layout in inline JS, no
  // lib, deterministic initial positions (spiral), so the page always opens the same.
  const network = (() => {
    const GRAPH_R = path.join(ROOT, 'graphify-out', 'graph.json');
    let code = new Map();
    try { const gj = JSON.parse(fs.readFileSync(GRAPH_R, 'utf8')); for (const n of gj.nodes || []) if (n._origin !== 'marvin') code.set(n.id, n); } catch {}
    const { novosNos: newNodes, novasArestas: newEdges } = docsGraph(new Set(code.keys()), subReposOfGraph(code.values()));
    const relDocs = path.relative(ROOT, DOCS).replace(/\\/g, '/');
    const nodes = new Map();
    for (const n of newNodes) {
      const rel = n.source_file;
      let cat = 'doc';
      if (n.tipo === 'epic' || n.tipo === 'feature' || n.tipo === 'us') cat = n.tipo;
      else if (rel.startsWith(relDocs + '/Contexto/Fluxos/')) cat = 'fluxo';
      else if (rel.startsWith(relDocs + '/Contexto/Arquitetura/')) cat = 'arquitetura';
      else if (rel.endsWith('/Contexto/Sobre.md')) cat = 'raiz';
      else if (rel.startsWith(relDocs + '/Releases/')) cat = 'release';
      else if (rel.startsWith(relDocs + '/Memoria/')) cat = 'nota';
      if (/README\.md$/.test(rel) && cat === 'doc') continue;   // format READMEs: not knowledge
      nodes.set(n.id, { id: n.id, rotulo: n.label.replace(/\s+—.*$/, '').slice(0, 40), cat, estado: n.estado || null, arq: rel });
    }
    const edges = [];
    for (const e of newEdges) {
      if (!nodes.has(e.source)) continue;
      if (!nodes.has(e.target)) {
        const c = code.get(e.target); if (!c) continue;
        nodes.set(c.id, { id: c.id, rotulo: (c.label || c.id).slice(0, 40), cat: /\(\)$/.test(c.label || '') ? 'funcao' : 'arquivo', estado: null, arq: c.source_file || '' });
      }
      edges.push({ s: e.source, t: e.target, r: e.relation });
    }
    const degree = {}; for (const a of edges) { degree[a.s] = (degree[a.s] || 0) + 1; degree[a.t] = (degree[a.t] || 0) + 1; }
    return { nos: [...nodes.values()].map(n => ({ ...n, grau: degree[n.id] || 0 })), arestas: edges };
  })();
  const networkJson = JSON.stringify(network).replace(/<\/script/gi, '<\\/script');
  const networkHtml = `<details class="rede" id="rede-sec"><summary>A rede <span class="dim">— ${network.nos.length} nós · ${network.arestas.length} ligações · arraste · passe o mouse · duplo clique abre o arquivo em outra aba</span></summary>
<div class="legenda"><span class="lg c-epic">epic</span><span class="lg c-feature">feature</span><span class="lg c-us">US</span><span class="lg c-fluxo">fluxo</span><span class="lg c-arquitetura">arquitetura</span><span class="lg c-raiz">raiz</span><span class="lg c-arquivo">arquivo</span><span class="lg c-funcao">função</span>
<span class="dim">· anel: <span class="ok">■</span> ativa <span style="color:var(--s0)">■</span> concluída <span class="err">■</span> cancelada</span>
<label><input type="checkbox" id="mostrarCodigo" checked> mostrar código</label></div>
<svg id="rede" viewBox="0 0 960 560"><defs><radialGradient id="cerebro" cx="50%" cy="50%" r="70%"><stop offset="0" stop-color="var(--acc)" stop-opacity=".10"/><stop offset=".6" stop-color="var(--acc)" stop-opacity=".03"/><stop offset="1" stop-color="var(--bg)" stop-opacity="0"/></radialGradient></defs><rect width="960" height="560" fill="url(#cerebro)"/></svg>
<script id="rede-dados" type="application/json">${networkJson}</script>
<script>
(function(){
  var D=JSON.parse(document.getElementById('rede-dados').textContent), svg=document.getElementById('rede');
  var W=960,H=560,N=D.nos,E=D.arestas,byId={};
  N.forEach(function(n,i){ var a=i*2.399963, r=12*Math.sqrt(i+1); n.x=W/2+r*Math.cos(a); n.y=H/2+r*Math.sin(a); n.vx=0; n.vy=0; byId[n.id]=n; n.raio=4+Math.min(10,n.grau*1.2); });
  E=E.filter(function(e){return byId[e.s]&&byId[e.t];});
  var NS='http://www.w3.org/2000/svg', g=function(t,a){var el=document.createElementNS(NS,t);for(var k in a)el.setAttribute(k,a[k]);return el;};
  var gl=g('g',{}),gn=g('g',{}); svg.appendChild(gl); svg.appendChild(gn);
  var linhas=E.map(function(e){var l=g('line',{'class':'aresta '+e.r});gl.appendChild(l);return l;});
  var circulos=N.map(function(n){
    var c=g('g',{'class':'no c-'+n.cat+(n.estado?' e-'+n.estado:'')});
    var ci=g('circle',{r:n.raio}); c.appendChild(ci);
    var t=g('text',{dy:-n.raio-3,'text-anchor':'middle'}); t.textContent=n.rotulo; c.appendChild(t);
    var ti=g('title',{}); ti.textContent=n.rotulo+(n.estado?' · '+n.estado:'')+'\\n'+n.arq; c.appendChild(ti);
    c.addEventListener('mousedown',function(ev){arrasto=n;ev.preventDefault();});
    c.addEventListener('click',function(ev){ev.stopPropagation();focar(n.id);});
    c.addEventListener('dblclick',function(){ if(n.arq) window.open('../../'+n.arq,'_blank'); });
    gn.appendChild(c); return c;
  });
  var arrasto=null, alfa=1;
  svg.addEventListener('mousemove',function(ev){ if(!arrasto)return; var p=pt(ev); arrasto.x=p.x; arrasto.y=p.y; arrasto.vx=arrasto.vy=0; alfa=Math.max(alfa,0.3); });
  window.addEventListener('mouseup',function(){arrasto=null;});
  function pt(ev){ var r=svg.getBoundingClientRect(); return {x:(ev.clientX-r.left)*W/r.width, y:(ev.clientY-r.top)*H/r.height}; }
  document.getElementById('mostrarCodigo').addEventListener('change',function(ev){ svg.classList.toggle('sem-codigo',!ev.target.checked); alfa=0.5; });
  function passo(){
    var i,j,a,b,dx,dy,d,f;
    for(i=0;i<N.length;i++){a=N[i]; if(a.escondido)continue; for(j=i+1;j<N.length;j++){b=N[j]; if(b.escondido)continue; dx=b.x-a.x;dy=b.y-a.y;d=Math.sqrt(dx*dx+dy*dy)+0.1; if(d>420)continue; f=Math.min(8,5000/(d*d)); dx=dx/d*f;dy=dy/d*f;a.vx-=dx;a.vy-=dy;b.vx+=dx;b.vy+=dy;}}
    E.forEach(function(e){a=byId[e.s];b=byId[e.t]; if(a.escondido||b.escondido)return; dx=b.x-a.x;dy=b.y-a.y;d=Math.sqrt(dx*dx+dy*dy)||1; var ideal=e.r==='touches'?80:110; f=(d-ideal)*0.04; dx=dx/d*f;dy=dy/d*f;a.vx+=dx;a.vy+=dy;b.vx-=dx;b.vy-=dy;});
    N.forEach(function(n){ if(n===arrasto)return; n.vx+=(W/2-n.x)*0.003; n.vy+=(H/2-n.y)*0.003; n.vx*=0.55;n.vy*=0.55; n.x+=n.vx*alfa;n.y+=n.vy*alfa; n.x=Math.max(20,Math.min(W-20,n.x)); n.y=Math.max(20,Math.min(H-20,n.y)); });
    alfa=Math.max(0.02,alfa*0.985);
  }
  function desenhar(){
    var semCodigo=svg.classList.contains('sem-codigo');
    N.forEach(function(n){ n.escondido=semCodigo&&(n.cat==='arquivo'||n.cat==='funcao'); });
    E.forEach(function(e,i){ var a=byId[e.s],b=byId[e.t],l=linhas[i]; l.style.display=(a.escondido||b.escondido)?'none':''; l.setAttribute('x1',a.x);l.setAttribute('y1',a.y);l.setAttribute('x2',b.x);l.setAttribute('y2',b.y); });
    N.forEach(function(n,i){ circulos[i].style.display=n.escondido?'none':''; circulos[i].setAttribute('transform','translate('+n.x+','+n.y+')'); });
  }
  function focar(id){
    var n=byId[id]; svg.classList.remove('foco'); circulos.forEach(function(c){c.classList.remove('viz','alvo');}); linhas.forEach(function(l){l.classList.remove('viz');});
    if(!n||focoAtual===id){focoAtual=null;return;}
    focoAtual=id; svg.classList.add('foco'); var viz={}; viz[id]=1;
    E.forEach(function(e,i){ if(e.s===id||e.t===id){viz[e.s]=1;viz[e.t]=1;linhas[i].classList.add('viz');} });
    N.forEach(function(m,i){ if(viz[m.id]) circulos[i].classList.add('viz'); if(m.id===id) circulos[i].classList.add('alvo'); });
  }
  var focoAtual=null;
  svg.addEventListener('click',function(){ if(focoAtual) focar(focoAtual); });
  document.querySelectorAll('.foca').forEach(function(b){ b.addEventListener('click',function(){
    var arq=b.getAttribute('data-arq'), no=N.filter(function(m){return m.arq===arq;})[0]; if(!no){b.title='este nó não está na rede';return;} var id=no.id;
    document.getElementById('rede-sec').open=true; if(focoAtual!==id) focar(id); acordar(); svg.scrollIntoView({behavior:'smooth',block:'center'});
  }); });
  var rodando=false;
  function laco(){ passo(); desenhar(); if(alfa>0.03||arrasto) requestAnimationFrame(laco); else rodando=false; }
  function acordar(){ alfa=Math.max(alfa,0.3); if(!rodando){rodando=true;laco();} }
  svg.addEventListener('mousedown',acordar); document.getElementById('mostrarCodigo').addEventListener('change',acordar);
  rodando=true; laco();
})();
</script></details>`;

  const usRow = (a) => `<tr class="${esc(a.estado)}"><td><span class="badge ${esc(a.estado)}">${esc(a.estado)}</span></td><td><strong>${esc(a.titulo)}</strong>${a.cadeia.length ? `<div class="dim">${esc(a.cadeia.join(' › '))}</div>` : ''}${a.proximo ? `<div>${esc(a.proximo.replace(/\*\*|`/g, ''))}</div>` : ''}${a.avisos.map(w => `<div class="warn">! ${esc(w)}</div>`).join('')}</td><td>${a.rumo ? `<span class="dim">${a.idade}d</span> ${esc(a.rumo.slice(0, 120))}` : '<span class="dim">sem Rumo datado</span>'}</td><td>${a.time && a.time.length ? esc(a.time.join(' · ')) : '<span class="dim">—</span>'}</td></tr>`;
  // first fold: the previous point gives the cards' delta; the Corrigir list joins the page
  // warnings with each US's (linking to the file) — it is the reason to open the page
  const prev = pts.length > 1 ? pts[pts.length - 2] : null;
  const delta = (a, b, uni, good, fmt = (v) => String(v)) => { if (a == null || b == null) return '<span class="delta">—</span>'; const d = +(b - a).toFixed(2); const cls = d > 0 ? 'up' : d < 0 ? 'down' : ''; return `<span class="delta ${cls}${good ? ' bom' : ''}">${d === 0 ? '= igual' : (d > 0 ? '▲ +' : '▼ −') + fmt(Math.abs(d)) + uni} desde o último commit</span>`; };
  const card = (rot, val, sub, href) => `<a class="card" href="${href}"><span class="rot">${esc(rot)}</span><span class="val">${val}</span><span class="delta-wrap">${sub}</span></a>`;
  const fileLink = (abs) => abs ? `<a href="${esc(path.relative(dir, abs).replace(/\\/g, '/'))}">${esc(path.basename(path.dirname(abs)))}</a>` : '';
  const items = [...st.avisos.filter(w => w.nivel !== 'info').map(w => `<li>${esc(w.texto)}</li>`), ...st.ativas.flatMap(a => a.avisos.map(w => `<li>${fileLink(a.arq)} — ${esc(w)}</li>`))];
  const fixList = items.length ? `<section class="corrigir" id="corrigir"><h2>Corrigir <span class="dim">— ${items.length} item(ns)</span></h2><ul>${items.join('')}</ul></section>` : '<p class="tudo-ok">✓ tudo consistente — nada a corrigir</p>';
  const DARK = '--fg:#f6f4f2;--fg2:#b4b1af;--dim:#93908d;--bg:#1c1b1a;--bg2:#252423;--bg3:#302e2d;--line:#3a3938;--ok:#3fb950;--warn:#d4a72c;--err:#ff6b5b;--acc:#3fb950;--acc2:#2c5a34;--s0:#4d9cff;--s1c:#ff7d36;--s2c:#3fb950;--grade:rgba(255,255,255,.05);--c-epic:#7c85ff;--c-feature:#4d9cff;--c-us:#ff7d36;--c-fluxo:#26f2d5;--c-arq:#cfcc3a;--c-release:#8dff55';
  const relRoot = (abs) => path.relative(ROOT, abs).replace(/\\/g, '/');   // the same `arq` the network node carries
  const treeHtml = (() => {
    const children = (parent) => st.arvore.filter(n => n.pai === parent);
    const badge = (n) => `<span class="badge ${esc(n.estado || '')}">${esc(n.estado || '?')}</span>`;
    const rumo = (n) => n.rumo ? `<span class="dim">${n.rumo.idade}d</span> ${esc(n.rumo.texto.slice(0, 140))}` : '<span class="dim">sem Rumo datado</span>';
    const line = (n) => `<span class="no-arv">${badge(n)} <a href="${esc(path.relative(dir, n.arq).replace(/\\/g, '/'))}" target="_blank"><strong>${esc(n.titulo)}</strong></a> <button class="foca" type="button" data-arq="${esc(relRoot(n.arq))}" title="focar na rede">◎</button><span class="rumo">${rumo(n)}</span></span>`;
    const branch = (n, depth, up = []) => {   // `up`: a cycle in `pai:` that includes the epic would recurse forever
      const kids = children(n.arq).filter(c => c !== n && !up.includes(c));
      const isOpen = n.estado === 'ativa' || kids.some(c => c.estado === 'ativa');
      if (!kids.length) return `<li class="p${depth}">${line(n)}</li>`;
      return `<li class="p${depth}"><details${isOpen ? ' open' : ''}><summary>${line(n)}</summary><ul>${kids.map(c => branch(c, depth + 1, [...up, n])).join('')}</ul></details></li>`;
    };
    const roots = st.arvore.filter(n => n.tipo === 'epic');
    return roots.length ? `<ul class="arvore">${roots.map(e => branch(e, 0)).join('')}</ul>` : '<p class="dim">sem Planejamento</p>';
  })();
  const handSvg = (() => {
    const A = ['..#######..', '.#########.', '.#########.', '.#########.', '..#######..', '..#.#.#.#..', '..#.#.#.#..', '.#..#..#.#.'];
    const B = ['..#######..', '.#########.', '.#########.', '.#########.', '..#######..', '..#.#.#.#..', '.#..#.#..#.', '#...#.#...#'];
    const q = (rows, cls) => `<g class="${cls}">${rows.flatMap((r, y) => [...r].map((c, x) => c === '#' ? `<rect x="${x}" y="${y}" width="1" height="1"/>` : '')).join('')}</g>`;
    return `<svg viewBox="0 0 11 8" width="33" height="24" shape-rendering="crispEdges">${q(A, 'qa')}${q(B, 'qb')}</svg>`;
  })();
  // ── "Visão do dono" tab (US-76): the same `st`, in words. No US code is ever visible here — the
  // code only goes into `title=` (a tooltip). Each block is its own <section class="bloco">, so a
  // new block is one more entry in `blocos` below. Queue order = the ilhas order of the text --status.
  const plain = (s) => esc(String(s).replace(/\*\*|`/g, '')
    .replace(/^US-\d+[a-z]?(?:\s*[—–-]\s*|\s+)/i, '').replace(/\bUS-\d+[a-z]?\b/gi, 'outra US'));
  const codeOf = (titulo) => String(titulo).split(' — ')[0].trim();
  const usLink = (r) => `<a href="${esc(path.relative(dir, r.arq).replace(/\\/g, '/'))}" target="_blank" title="${esc(codeOf(r.titulo))}">${plain(r.titulo)}</a>`;
  const donoBlocks = (() => {
    const rm = st.roadmap;
    const LABEL = { ativa: 'em andamento', refinada: 'na fila', pausada: 'pausada', anotada: 'anotada', concluida: 'concluída', cancelada: 'cancelada' };
    const count = Object.fromEntries(US_STATES.map(s => [s, rm[s].length]));
    const doubts = ['ativa', 'refinada', 'pausada', 'anotada'].flatMap(s => rm[s].filter(r => r.perguntas.length));
    const nQ = doubts.reduce((t, r) => t + r.perguntas.length, 0);
    const res = (rot, val) => `<div class="res"><span class="rot">${esc(rot)}</span><span class="val">${val}</span></div>`;
    const segs = US_STATES.filter(s => count[s]).map(s => `<span class="seg e-${s}" style="flex:${count[s]}" title="${count[s]} ${esc(LABEL[s])}"></span>`).join('');
    const legend = US_STATES.filter(s => count[s]).map(s => `<span class="lgd"><i class="seg e-${s}"></i>${esc(LABEL[s])} ${count[s]}</span>`).join('');
    const resumo = `<section class="bloco" id="dono-resumo"><h2>Resumo</h2><div class="resumo">${res('em andamento', count.ativa)}${res('na fila', count.refinada)}${res('concluídas', count.concluida)}${res('perguntas', nQ)}${res('total', st.nos.us)}</div>${segs ? `<div class="barra" role="img" aria-label="US por estado">${segs}</div><div class="legenda-barra">${legend}</div>` : ''}</section>`;
    const andamento = `<section class="bloco" id="dono-andamento"><h2>Em andamento</h2>${rm.ativa.length ? `<ul class="lista">${rm.ativa.map(r => `<li><strong>${usLink(r)}</strong>${r.cadeia.length ? `<div class="dim">${plain(r.cadeia.join(' › '))}</div>` : ''}${r.rumo ? `<div>${plain(r.rumo.slice(0, 200))}</div>` : ''}</li>`).join('')}</ul>` : '<p class="dim">nada em andamento</p>'}</section>`;
    const fila = `<section class="bloco" id="dono-fila"><h2>Na fila <span class="dim">— na ordem em que o Marvin vai pegar</span></h2>${rm.refinada.length ? `<ol class="lista">${rm.refinada.map(r => `<li>${usLink(r)}${r.cadeia.length ? ` <span class="dim">${plain(r.cadeia.join(' › '))}</span>` : ''}</li>`).join('')}</ol>` : '<p class="dim">fila vazia</p>'}</section>`;
    const depende = `<section class="bloco" id="dono-depende"><h2>Depende de você <span class="dim">— ${nQ} pergunta(s) em aberto</span></h2>${doubts.length ? `<ul class="lista">${doubts.map(r => `<li><strong>${usLink(r)}</strong> <span class="chip">${esc(LABEL[r.estado])}</span><ul>${r.perguntas.map(q => `<li>${plain(q)}</li>`).join('')}</ul></li>`).join('')}</ul>` : '<p class="dim">nada depende de você agora</p>'}</section>`;
    // US-77: one block per epic (bar + open USs per feature; the done ones only counted). The USs come from
    // `rm` (queue order inside each state); the epic and feature names are the `cadeia` the text --status uses.
    const OPEN = ['ativa', 'pausada', 'refinada', 'anotada'];
    const byEpic = new Map();
    for (const s of [...OPEN, 'concluida', 'cancelada']) for (const r of rm[s]) {
      const ep = r.cadeia[0] || 'Sem épico', ft = r.cadeia.slice(1).join(' › ');
      if (!byEpic.has(ep)) byEpic.set(ep, new Map());
      if (!byEpic.get(ep).has(ft)) byEpic.get(ep).set(ft, []);
      byEpic.get(ep).get(ft).push(r);
    }
    const epicOrder = [...byEpic.keys()].sort((a, b) => { const ia = st.epics.findIndex(e => e.titulo === a), ib = st.epics.findIndex(e => e.titulo === b); return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib); });
    const usItem = (r) => {
      const tip = `${codeOf(r.titulo)}${r.pronto ? ' — Pronto quando: ' + r.pronto.replace(/\*\*|`/g, '') : ''}`;
      const txt = `${r.titulo} ${r.cadeia.join(' ')}`.replace(/\*\*|`/g, '').toLowerCase();
      return `<li class="us-item" data-estado="${esc(r.estado)}" data-txt="${esc(txt)}"><span class="chip">${esc(LABEL[r.estado])}</span> <a href="${esc(path.relative(dir, r.arq).replace(/\\/g, '/'))}" target="_blank" title="${esc(tip)}">${plain(r.titulo)}</a>${r.perguntas.length ? ` <span class="duvida" title="${esc(r.perguntas.map(q => q.replace(/\*\*|`/g, '')).join(' | '))}">❓ ${r.perguntas.length}</span>` : ''}</li>`;
    };
    const epicos = epicOrder.map((ep, i) => {
      const feats = byEpic.get(ep), all = [...feats.values()].flat();
      const n = (s) => all.filter(r => r.estado === s).length;
      const live = all.length - n('cancelada'), done = n('concluida');
      const pct = live ? Math.round(100 * done / live) : 0;
      const eSegs = US_STATES.filter(s => n(s)).map(s => `<span class="seg e-${s}" style="flex:${n(s)}" title="${n(s)} ${esc(LABEL[s])}"></span>`).join('');
      const body = [...feats.entries()].map(([ft, us]) => {
        const open = us.filter(r => OPEN.includes(r.estado)), nDone = us.filter(r => r.estado === 'concluida').length, nCanc = us.filter(r => r.estado === 'cancelada').length;
        return `<div class="feature">${ft ? `<h3>${plain(ft)}</h3>` : ''}${open.length ? `<ul class="lista">${open.map(usItem).join('')}</ul>` : ''}${nDone || nCanc ? `<div class="dim feitas">${nDone ? `✓ ${nDone} concluída${nDone > 1 ? 's' : ''}` : ''}${nDone && nCanc ? ' · ' : ''}${nCanc ? `${nCanc} cancelada${nCanc > 1 ? 's' : ''}` : ''}</div>` : ''}</div>`;
      }).join('');
      return `<section class="bloco epico" id="dono-epico-${i}"><h2>${plain(ep)} <span class="dim">— ${done} de ${live} concluídas · ${pct}%</span></h2><div class="barra" role="img" aria-label="${pct}% concluído">${eSegs}</div>${body}</section>`;
    });
    const filtro = epicos.length ? `<section class="bloco" id="dono-filtro"><h2>Por épico <span class="dim">— só o que está aberto</span></h2><div class="filtro"><label>estado <select id="f-estado"><option value="">todas as abertas</option>${OPEN.filter(s => count[s]).map(s => `<option value="${s}">${esc(LABEL[s])}</option>`).join('')}</select></label> <input type="search" id="f-busca" placeholder="buscar no texto" aria-label="buscar"> <span class="dim" id="f-conta"></span></div></section>` : '';
    // US-77: repositories under the root (`repoDirs`), read only. `.git` as a file is a worktree: skipped. The base
    // is `main` (else `master`, else the current branch); the other local branches come after it. No repo, no block.
    // gitRead, not a shell string: sh rejects the bare parentheses of --format=%(...) and the list came back empty.
    const gitOut = (cwd, ...args) => (gitRead(cwd, ...args) || '').trim();
    const repos = repoDirs().filter(r => { try { return fs.statSync(path.join(ROOT, r, '.git')).isDirectory(); } catch { return false; } }).map(r => {
      const cwd = path.join(ROOT, r), cur = gitOut(cwd, 'branch', '--show-current');
      const names = gitOut(cwd, 'branch', '--format=%(refname:short)').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      const base = ['main', 'master'].find(b => names.includes(b)) || cur || names[0] || '';
      return { nome: r, base, atual: cur, outras: names.filter(b => b !== base) };
    });
    const repoBlock = repos.length ? `<section class="bloco" id="dono-repos"><h2>Repositórios <span class="dim">— ${repos.length}</span></h2><ul class="lista">${repos.map(r => `<li><strong>${esc(r.nome)}</strong> <span class="chip">${esc(r.base || 'sem commit')}</span>${r.atual && r.atual !== r.base ? ` <span class="dim">atual: ${esc(r.atual)}</span>` : ''}${r.outras.length ? `<div class="dim">fora dela: ${r.outras.map(esc).join(', ')}</div>` : ''}</li>`).join('')}</ul></section>` : '';
    return [resumo, andamento, fila, depende, filtro, ...epicos, repoBlock].filter(Boolean);
  })();

  const html = `<!doctype html>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600&family=JetBrains+Mono:wght@500;600&display=swap">
<script>(function(){try{var t=localStorage.getItem('marvin-tema');if(t)document.documentElement.setAttribute('data-theme',t);}catch(e){}})();</script>
<title>${esc(path.basename(ROOT))} — marvin status</title>
<style>
:root{color-scheme:light dark;--s1:.25rem;--s2:.5rem;--s3:.75rem;--s4:1rem;--s5:1.5rem;--s6:2rem;--s7:3rem;--f0:.75rem;--f1:.875rem;--f2:1rem;--f3:1.25rem;--f5:2.5rem;--r:.25rem;--mono:ui-monospace,"Cascadia Mono","JetBrains Mono",Menlo,Consolas,monospace;
--fg:#1c1b1a;--fg2:#484543;--dim:#615e5b;--bg:#f6f4f2;--bg2:#ffffff;--bg3:#edeae6;--line:#d5d3d1;--ok:#1a7f37;--warn:#9a6700;--err:#cf222e;--acc:#1a7f37;--acc2:#bfe3c6;--s0:#0969da;--s1c:#c2571a;--s2c:#1a7f37;--grade:rgba(0,0,0,.05);--c-epic:#5b63d6;--c-feature:#0969da;--c-us:#c2571a;--c-fluxo:#0f8b8d;--c-arq:#8a6d3b;--c-release:#3f8f2a}
@media(prefers-color-scheme:dark){:root:not([data-theme=light]){${DARK}}}:root[data-theme=dark]{${DARK}}
.ui,.tema,.card .rot,.badge,h2 .dim,th,.tick,figcaption,.legenda,.delta,.card .delta-wrap{font-family:var(--mono);font-size:var(--f0);font-weight:600;text-transform:uppercase;letter-spacing:.01em}
.mao{position:relative;height:26px;margin:0 0 var(--s2)}.mao svg{position:absolute;bottom:0;left:0;width:33px;height:24px;fill:var(--fg2);animation:anda 48s linear infinite}.mao .qb{opacity:0}.mao svg .qa,.mao svg .qb{animation:passo .5s steps(1) infinite}.mao svg .qb{animation-delay:.25s}
@keyframes passo{0%,49%{opacity:1}50%,100%{opacity:0}}@keyframes anda{0%{left:0;transform:scaleX(1)}49.5%{left:calc(100% - 33px);transform:scaleX(1)}50%{transform:scaleX(-1)}99.5%{left:0;transform:scaleX(-1)}100%{transform:scaleX(1)}}
@media(prefers-reduced-motion:reduce){.mao svg,.mao svg .qa,.mao svg .qb{animation:none}.mao .qb{opacity:0}}
.tema{float:right;color:var(--dim);background:transparent;border:1px solid var(--line);border-radius:var(--r);padding:var(--s1) var(--s3);cursor:pointer}.tema:hover{border-color:var(--acc);color:var(--acc)}
body{margin:0 auto;background:var(--bg);color:var(--fg);font:15px/1.5 -apple-system,"Segoe UI",Inter,Helvetica,Arial,sans-serif;padding:var(--s6) var(--s4) var(--s7);max-width:1080px;font-feature-settings:"tnum"}a{color:inherit}header .dim{font-family:var(--mono);font-size:var(--f0);letter-spacing:.01em}
h1{font-size:var(--f3);margin:0;letter-spacing:-.0125em}h1 .dim{font-weight:400}h2{font-size:var(--f2);font-weight:600;margin:var(--s7) 0 var(--s3);padding-bottom:var(--s2);border-bottom:1px solid var(--line);display:flex;gap:var(--s3);align-items:baseline;flex-wrap:wrap}h2 .dim{font-weight:600}
.corrigir{margin:var(--s5) 0;border:1px solid var(--err);border-radius:var(--r);background:var(--bg2);padding:var(--s3) var(--s4)}.corrigir h2{border:0;margin:0 0 var(--s2);padding:0;color:var(--err);font-family:var(--mono);font-size:var(--f0);text-transform:uppercase;letter-spacing:.01em}.corrigir ul{margin:0;padding-left:var(--s4)}.corrigir li{margin:var(--s1) 0}.corrigir a{color:var(--s0);text-decoration:none;font-family:var(--mono);font-size:var(--f1)}.corrigir a:hover{text-decoration:underline}
.tudo-ok{margin:var(--s5) 0;color:var(--ok);font-family:var(--mono);font-size:var(--f0);font-weight:600;text-transform:uppercase;letter-spacing:.01em}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:1px;margin:var(--s4) 0;background:var(--line);border:1px solid var(--line);border-radius:var(--r);overflow:hidden}
.card{display:block;padding:var(--s4);background:var(--bg2);background-image:linear-gradient(var(--grade) 1px,transparent 1px),linear-gradient(90deg,var(--grade) 1px,transparent 1px);background-size:.5rem .5rem;text-decoration:none;color:inherit;position:relative;transition:background-color .15s}.card:hover{background-color:var(--bg3)}.card::after{content:"→";position:absolute;right:var(--s4);top:var(--s4);color:var(--dim);font-family:var(--mono);font-size:var(--f1)}.card:hover::after{color:var(--acc)}
.card .rot{color:var(--dim)}.card .val{display:block;font-family:var(--mono);font-size:var(--f5);font-weight:500;line-height:1.1;margin:var(--s2) 0 var(--s2);font-variant-numeric:tabular-nums;letter-spacing:-.025em}.card .val small{font-size:var(--f2);color:var(--dim);font-weight:400}
.card .delta-wrap,.delta{color:var(--dim);font-weight:500;text-transform:none}.delta.up{color:var(--err)}.delta.down{color:var(--ok)}.delta.up.bom{color:var(--ok)}.delta.down.bom{color:var(--err)}
.arvore,.arvore ul{list-style:none;margin:0;padding:0}.arvore ul{margin-left:var(--s5);border-left:1px solid var(--line);padding-left:var(--s3)}.arvore li{margin:var(--s1) 0}.arvore summary{cursor:pointer;list-style:none}.arvore summary::-webkit-details-marker{display:none}.arvore summary::before{content:"▸";display:inline-block;width:1em;color:var(--dim);font-family:var(--mono)}.arvore details[open]>summary::before{content:"▾"}.arvore li>.no-arv{padding-left:1em}.no-arv a{text-decoration:none}.no-arv a:hover{text-decoration:underline}.no-arv .rumo{display:block;color:var(--fg2);font-size:var(--f1);margin-left:calc(1em + var(--s2))}
.foca{font:inherit;font-family:var(--mono);color:var(--dim);background:none;border:1px solid transparent;border-radius:var(--r);cursor:pointer;padding:0 var(--s1)}.foca:hover{color:var(--acc);border-color:var(--acc)}
#rede.foco .no{opacity:.12}#rede.foco .no.viz{opacity:1}#rede.foco .aresta{opacity:.04}#rede.foco .aresta.viz{opacity:1;stroke:var(--acc)}#rede .no.alvo circle{stroke:var(--acc);stroke-width:4}
.tendencia>input{position:absolute;opacity:0;pointer-events:none}.tendencia .abas{display:flex;gap:1px;background:var(--line);border:1px solid var(--line);border-radius:var(--r);overflow:hidden;width:max-content;margin:var(--s3) 0 0}.tendencia .abas label{padding:var(--s1) var(--s3);background:var(--bg2);color:var(--dim);cursor:pointer;font-family:var(--mono);font-size:var(--f0);font-weight:600;text-transform:uppercase;letter-spacing:.01em}.tendencia .abas label:hover{color:var(--fg)}
.tendencia>div[class^=f]{display:none}#tend0:checked~.f0,#tend1:checked~.f1,#tend2:checked~.f2,#tend3:checked~.f3{display:block}#tend0:checked~.abas label[for=tend0],#tend1:checked~.abas label[for=tend1],#tend2:checked~.abas label[for=tend2],#tend3:checked~.abas label[for=tend3]{background:var(--bg3);color:var(--acc)}.tendencia figure{margin-top:var(--s2)}
.badge{display:inline-block;padding:0 var(--s2);border-radius:var(--r);border:1px solid var(--line);color:var(--dim);line-height:1.7}.badge.ativa{color:var(--ok);border-color:var(--ok)}.badge.pausada{color:var(--warn);border-color:var(--warn)}.badge.concluida{color:var(--s0);border-color:var(--s0)}.badge.cancelada{color:var(--err);border-color:var(--err)}
details.rede>summary{cursor:pointer;font-size:var(--f2);font-weight:600;margin:var(--s7) 0 var(--s3);border-bottom:1px solid var(--line);padding-bottom:var(--s2)}details.rede>summary .dim{font-weight:600}
.dim{color:var(--dim)}.warn{color:var(--warn)}.err{color:var(--err)}.ok{color:var(--ok)}
table{border-collapse:collapse;width:100%;font-size:var(--f1)}td,th{padding:var(--s2) var(--s3);vertical-align:top;border-bottom:1px solid var(--line);text-align:left}th{color:var(--dim);font-weight:600}td:first-child{width:1.5em}td:nth-child(n+3):not(:has(span)){font-variant-numeric:tabular-nums}
figure{margin:var(--s3) 0 var(--s5);border:1px solid var(--line);border-radius:var(--r);padding:var(--s3);background:var(--bg2);background-image:linear-gradient(var(--grade) 1px,transparent 1px),linear-gradient(90deg,var(--grade) 1px,transparent 1px);background-size:.5rem .5rem}figcaption{color:var(--dim);margin-bottom:var(--s2)}svg{width:100%;height:auto;display:block}
.grid{stroke:var(--line);stroke-width:1}.tick{fill:var(--dim);font-size:10px;font-weight:500}
polyline{fill:none;stroke-width:2}.s0{stroke:var(--s0);fill:var(--s0)}.s1{stroke:var(--s1c);fill:var(--s1c)}.s2{stroke:var(--s2c);fill:var(--s2c)}
polyline.s0,polyline.s1,polyline.s2{fill:none}.lg{font-size:12px;padding-left:10px;position:relative}.lg::before{content:"";position:absolute;left:0;top:6px;width:7px;height:7px;border-radius:50%;background:currentColor}
.lg.s0{color:var(--s0)}.lg.s1{color:var(--s1c)}.lg.s2{color:var(--s2c)}
.legenda{display:flex;gap:var(--s3);flex-wrap:wrap;align-items:center;margin:var(--s2) 0;color:var(--dim)}.legenda label{margin-left:auto;font-weight:500;text-transform:none}
.c-epic{color:var(--c-epic)}.c-feature{color:var(--c-feature)}.c-us{color:var(--c-us)}.c-fluxo{color:var(--c-fluxo)}.c-arquitetura{color:var(--c-arq)}.c-raiz{color:var(--fg)}.c-release{color:var(--c-release)}.c-nota{color:var(--dim)}.c-doc{color:var(--dim)}.c-arquivo{color:var(--fg2)}.c-funcao{color:var(--dim)}
#rede{background:var(--bg2);background-image:linear-gradient(var(--grade) 1px,transparent 1px),linear-gradient(90deg,var(--grade) 1px,transparent 1px);background-size:.5rem .5rem;border:1px solid var(--line);border-radius:var(--r)}#rede .no circle{fill:currentColor;stroke:var(--bg);stroke-width:1.5;cursor:grab;filter:drop-shadow(0 0 4px currentColor)}#rede .no.c-arquivo circle,#rede .no.c-funcao circle{filter:none;opacity:.7}
#rede .no.e-ativa circle{animation:respira 2.4s ease-in-out infinite}@keyframes respira{0%,100%{filter:drop-shadow(0 0 3px var(--ok))}50%{filter:drop-shadow(0 0 12px var(--ok))}}
#rede .aresta{stroke-linecap:round}#rede .aresta.touches{stroke-dasharray:4 10;animation:sinapse 1.6s linear infinite}@keyframes sinapse{to{stroke-dashoffset:-14}}@media(prefers-reduced-motion:reduce){#rede *{animation:none!important}}#rede .no.e-ativa circle{stroke:var(--ok);stroke-width:3}#rede .no.e-pausada circle{stroke:var(--warn);stroke-width:3}#rede .no.e-concluida circle{stroke:var(--s0);stroke-width:3}#rede .no.e-cancelada circle{stroke:var(--err);stroke-width:3}
#rede .no text{font-size:9px;fill:var(--fg);pointer-events:none;opacity:.85}#rede .no.c-arquivo text,#rede .no.c-funcao text{opacity:.55;font-size:8px}
#rede .aresta{stroke:var(--line);stroke-width:1.2}#rede .aresta.touches{stroke:#c2571a;opacity:.5}#rede .aresta.child_of{stroke:#7c3aed;opacity:.5}#rede .aresta.references{stroke:var(--dim);opacity:.45}
.aba-in{position:absolute;opacity:0;pointer-events:none}.abas-nav{display:flex;gap:1px;background:var(--line);border:1px solid var(--line);border-radius:var(--r);overflow:hidden;width:max-content;max-width:100%;margin:var(--s4) 0 0}.abas-nav label{padding:var(--s2) var(--s4);background:var(--bg2);color:var(--dim);cursor:pointer;font-family:var(--mono);font-size:var(--f0);font-weight:600;text-transform:uppercase;letter-spacing:.01em}.abas-nav label:hover{color:var(--fg)}
.painel{display:none}#aba0:checked~.p0,#aba1:checked~.p1{display:block}#aba0:checked~.abas-nav label[for=aba0],#aba1:checked~.abas-nav label[for=aba1]{background:var(--bg3);color:var(--acc)}#aba0:focus-visible~.abas-nav label[for=aba0],#aba1:focus-visible~.abas-nav label[for=aba1]{outline:2px solid var(--acc);outline-offset:-2px}
.p1{font-family:Inter,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif}.p1 .rot,.p1 .chip,.p1 .legenda-barra{font-family:"JetBrains Mono",var(--mono)}
.resumo{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:1px;background:var(--line);border:1px solid var(--line);border-radius:var(--r);overflow:hidden}.res{padding:var(--s3) var(--s4);background:var(--bg2)}.res .rot{display:block;color:var(--dim);font-size:var(--f0);font-weight:600;text-transform:uppercase;letter-spacing:.01em}.res .val{display:block;font-family:"JetBrains Mono",var(--mono);font-size:var(--f5);font-weight:500;line-height:1.1;font-variant-numeric:tabular-nums}
.barra{display:flex;height:10px;margin:var(--s3) 0 var(--s2);border-radius:var(--r);overflow:hidden;background:var(--bg3)}.seg{display:block;min-width:3px}i.seg{display:inline-block;width:8px;height:8px;min-width:0;border-radius:50%;margin-right:var(--s1)}.e-ativa{background:var(--ok)}.e-refinada{background:var(--c-epic)}.e-pausada{background:var(--warn)}.e-anotada{background:var(--dim)}.e-concluida{background:var(--s0)}.e-cancelada{background:var(--err)}
[hidden]{display:none!important}.epico h3{font-size:var(--f1);margin:var(--s4) 0 var(--s1)}.filtro{display:flex;gap:var(--s3);flex-wrap:wrap;align-items:center}.filtro select,.filtro input{font:inherit;padding:var(--s1) var(--s2);border:1px solid var(--line);border-radius:var(--r);background:var(--bg2);color:var(--fg)}.feitas{font-size:var(--f1);margin-top:var(--s1)}.duvida{font-size:var(--f1)}
.legenda-barra{display:flex;gap:var(--s4);flex-wrap:wrap;color:var(--dim);font-size:var(--f0)}.lgd{white-space:nowrap}
.bloco{margin:0}.lista{margin:0;padding-left:var(--s5)}.lista li{margin:var(--s2) 0}.lista a{text-decoration:none}.lista a:hover{text-decoration:underline}.lista ul{margin:var(--s1) 0 0;padding-left:var(--s4);color:var(--fg2)}.chip{font-size:var(--f0);font-weight:600;color:var(--dim);border:1px solid var(--line);border-radius:var(--r);padding:0 var(--s2)}
</style>
<button class="tema" id="tema" title="tema: automático / claro / escuro">◐ tema</button>
<div class="mao" aria-hidden="true">${handSvg}</div>
<header><h1>${esc(path.basename(ROOT))} <span class="dim">— marvin status</span></h1>
<div class="dim">${commit ? `commit ${esc(commit)} · ${esc((data || '').slice(0, 10))}` : 'sem git'}${prev ? ` · anterior ${esc(prev.commit)} (${esc((prev.data || '').slice(0, 10))})` : ''} · derivado, nunca versionado</div></header>
<input class="aba-in" type="radio" name="aba" id="aba0" checked><input class="aba-in" type="radio" name="aba" id="aba1">
<nav class="abas-nav"><label for="aba0">painel</label><label for="aba1">visão do dono</label></nav>
<div class="painel p0">
${fixList}
<div class="cards">
${card('contexto fixo', st.contexto.total + ' tk', delta(prev && prev.total, st.contexto.total, ' tk', false), '#contexto')}
${card('US ativas', point.us_ativas, delta(prev && prev.us_ativas, point.us_ativas, '', false), '#andamento')}
${card('US concluídas', `${point.us_concluidas}<small> / ${point.us_total}</small>`, delta(prev && prev.us_concluidas, point.us_concluidas, '', true), '#epics')}
${card('equivalente na API', '$' + g.custo.toFixed(2), delta(prev && prev.custo, g.custo, '', false, (v) => '$' + v.toFixed(2)) + ` · ${g.total.msgs} turnos`, '#tokens')}
</div>
<h2 id="andamento">Em andamento <span class="dim">— ${st.release ? 'última release ' + esc(st.release.nome) : 'sem release'}${st.grafo ? ' · grafo com ' + st.grafo.nos + ' nós, ' + st.grafo.idade + 'd' : ''}</span></h2>
<table><tr><th></th><th>US</th><th>último Rumo</th><th>Time</th></tr>${st.ativas.map(usRow).join('')}</table>
<h2 id="perguntas">Perguntas abertas <span class="dim">— ${st.perguntas.length} ❓ em US ativas e refinadas</span></h2>
${st.perguntas.length ? `<ul>${st.perguntas.map(p => `<li>${esc(p.texto)} <a href="${esc(path.relative(dir, p.arq).replace(/\\/g, '/'))}" target="_blank"><span class="dim">${esc(p.titulo.split(' — ')[0])}</span></a></li>`).join('')}</ul>` : '<p class="dim">nenhuma ❓ aberta</p>'}
<h2 id="tendencia">Tendência <span class="dim">— ${pts.length} ponto(s), um por commit</span></h2>
<div class="tendencia">
<input type="radio" name="tend" id="tend0" checked><input type="radio" name="tend" id="tend1"><input type="radio" name="tend" id="tend2"><input type="radio" name="tend" id="tend3">
<div class="abas"><label for="tend0">contexto fixo</label><label for="tend1">US</label><label for="tend2">idade do grafo</label><label for="tend3">custo</label></div>
<div class="f0">${gContext}</div><div class="f1">${gUS}</div><div class="f2">${gGraph}</div><div class="f3">${gCost}</div>
</div>
<h2 id="tokens">Tokens gastos <span class="dim">— medido nas transcrições do Claude Code, ${g.sessoes} sessão(ões) · ${g.total.msgs ? '$' + (g.custo / g.total.msgs).toFixed(3) + ' por turno' : ''}${days.length ? ' · $' + (g.custo / days.length).toFixed(2) + ' por dia (' + days.length + ' dia(s))' : ''}</span></h2>
${bars}
${Object.keys(g.porPapel).length ? `<table><tr><th>papel (subagente)</th><th>modelo</th><th>esforço</th><th>turnos</th><th>custo</th></tr><tr><td>(sessão principal)</td><td></td><td></td><td>${g.total.msgs - g.sub.msgs}</td><td>≈ $${(g.custo - Object.values(g.porPapel).reduce((t, p) => t + p.custo, 0)).toFixed(2)}</td></tr>${Object.entries(g.porPapel).sort((a, b) => b[1].custo - a[1].custo).map(([r, p]) => `<tr><td>${esc(r)}</td><td>${esc([...p.modelos].join(' / '))}</td><td>${esc([...p.esforcos].join(' / ') || '—')}</td><td>${p.msgs}</td><td>≈ $${p.custo.toFixed(2)}</td></tr>`).join('')}</table>` : ''}
${st.herdam.length ? `<p class="dim">Agente sem <code>model:</code> (herda o modelo da sessão): ${esc(st.herdam.join(', '))} — declare o modelo ou registre na US por que herda.</p>` : ''}
<table><tr><th></th><th>modelo</th><th>input</th><th>cache write</th><th>cache read</th><th>output</th><th>turnos</th><th>custo</th><th>por turno</th></tr>${modelsTable}</table>
<p class="dim">Tokens são medidos nas transcrições; o valor é o que os mesmos tokens <strong>custariam na API</strong>, pela tabela de ${PRICES_DATE} (input · output · cache write ≈ 1,25× · cache read ≈ 0,1×) — confira os preços vigentes. Num plano fixo (Max) o gasto real é a mensalidade — este número diz o quanto ele rende.${fixedShare != null ? ` Cada turno relê ~${kTk(g.contextoMedio)} tk de contexto; o contexto fixo (${st.contexto.total} tk) é <strong>~${fixedShare}%</strong> disso — o resto é a conversa. Sessão longa custa mais que arquivo grande.` : ''}</p>
<h2 id="roadmap">Roadmap <span class="dim">— derivado de estado e ilhas; nada escrito à mão</span></h2>
${(() => { const li = (r) => r.length ? `<ul>${r.map(i => `<li><a href="${esc(path.relative(dir, i.arq).replace(/\\/g, '/'))}" target="_blank">${esc(i.titulo)}</a> <span class="dim">${esc(i.cadeia.join(' › '))}</span></li>`).join('')}</ul>` : '<p class="dim">nenhuma</p>';
  return `<h3>Em andamento</h3>${li(st.roadmap.ativa)}<h3>Na fila</h3>${li(st.roadmap.refinada)}<h3>Pausadas</h3>${li(st.roadmap.pausada)}<h3>Anotadas</h3>${li(st.roadmap.anotada)}<details><summary>Concluídas (${st.roadmap.concluida.length})</summary>${li(st.roadmap.concluida)}</details>`; })()}
<h2 id="epics">Planejamento <span class="dim">— ${st.epics.length} epic(s) · clique para abrir · ◎ foca na rede</span></h2>
${treeHtml}
<h2 id="decisoes">Decisões <span class="dim">— Contexto/Arquitetura</span></h2>
${st.decisoes.length ? `<ul>${st.decisoes.map(d => `<li><a href="${esc(path.relative(dir, d.arq).replace(/\\/g, '/'))}" target="_blank">${esc(d.titulo)}</a></li>`).join('')}</ul>` : '<p class="dim">nenhuma nota em Contexto/Arquitetura</p>'}
<h2 id="contexto">Contexto fixo <span class="dim">— o que carrega em toda sessão</span></h2>
<table>${st.contexto.linhas.map(l => `<tr><td></td><td>${esc(l.nome)}</td><td>${l.tk} tk</td></tr>`).join('')}<tr><td></td><td><strong>total</strong></td><td><strong>${st.contexto.total} tk</strong></td></tr></table>
${networkHtml}
</div>
<div class="painel p1" id="dono">
${donoBlocks.join('\n')}
</div>
<script>(function(){try{var s=localStorage.getItem('marvin-aba');if(s==='1'||location.hash==='#dono')document.getElementById('aba1').checked=true;}catch(e){if(location.hash==='#dono')document.getElementById('aba1').checked=true;}[].forEach.call(document.querySelectorAll('input[name=aba]'),function(i){i.addEventListener('change',function(){try{localStorage.setItem('marvin-aba',i.id==='aba1'?'1':'0');}catch(e){}});});})();</script>
<script>(function(){var se=document.getElementById('f-estado'),sb=document.getElementById('f-busca'),sc=document.getElementById('f-conta');if(!se||!sb)return;function q(s){return [].slice.call(document.querySelectorAll(s));}function ap(){var e=se.value,t=sb.value.trim().toLowerCase(),on=!!(e||t),n=0;q('#dono .us-item').forEach(function(li){var ok=(!e||li.getAttribute('data-estado')===e)&&(!t||li.getAttribute('data-txt').indexOf(t)>-1);li.hidden=!ok;if(ok)n++;});q('#dono .feature').forEach(function(f){f.hidden=on&&!f.querySelector('.us-item:not([hidden])');});q('#dono .epico').forEach(function(s){s.hidden=on&&!s.querySelector('.us-item:not([hidden])');});sc.textContent=on?n+' encontrada(s)':'';}se.addEventListener('change',ap);sb.addEventListener('input',ap);})();</script>
<script>(function(){var b=document.getElementById('tema'),r=document.documentElement,ordem=['','light','dark'],rot={'':'◐ tema: auto',light:'☀ tema: claro',dark:'☾ tema: escuro'};function pinta(){b.textContent=rot[r.getAttribute('data-theme')||''];}b.addEventListener('click',function(){var t=ordem[(ordem.indexOf(r.getAttribute('data-theme')||'')+1)%3];if(t)r.setAttribute('data-theme',t);else r.removeAttribute('data-theme');try{t?localStorage.setItem('marvin-tema',t):localStorage.removeItem('marvin-tema');}catch(e){}pinta();});pinta();})();</script>
<script type="application/json" id="historico">${JSON.stringify(pts)}</script>
`;
  fsw.writeFileSync(path.join(dir, 'index.html'), html);
  ok(relStatus + 'index.html — open it in any browser, no server');
};

// Computation separate from printing: the text, the hook's `--curto` and `--html` read the
// same structure. Nothing here writes.
// The line every post-commit hook written by Marvin carries (and nobody else's does).
// Declared above computeStatus: --status exits before the later blocks of the file run.
const HOOK_SIGNATURE = /#\s+marvin\s+—\s+atualiza\s+o\s+grafo/;
// US-82: `core.hooksPath` (husky and friends) makes git ignore .git/hooks. Returns the configured value when it
// resolves somewhere else, otherwise null (unset, unreadable, or pointing at .git/hooks). Read only, fine in --dry-run.
const divertedHooksPath = () => {
  let v = '';
  try { v = execSync('git config --path --get core.hooksPath', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch {}
  if (!v) return null;
  const norm = p => process.platform === 'win32' ? p.toLowerCase() : p;
  return norm(path.resolve(ROOT, v)) === norm(path.join(ROOT, '.git', 'hooks')) ? null : v;
};
// The line Marvin tells the user to paste has no HOOK_SIGNATURE: recognise it by what it runs.
// husky 9 sets core.hooksPath to the generated `.husky/_` (it has the script `h`, which runs the versioned
// `.husky/post-commit`): the file the user edits is one level up.
// US-150: the same lookup for any hook name (the pre-push gate reads `pre-push`).
const userHook = (v, name) => {
  const dir = path.resolve(ROOT, v);
  const file = path.basename(dir) === '_' && fs.existsSync(path.join(dir, 'h')) ? path.join(path.dirname(dir), name) : path.join(dir, name);
  const rel = path.relative(ROOT, file);
  return { file, rel: (rel && !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : file).replace(/\\/g, '/') };
};
// Only an uncommented line counts: a commented-out paste still leaves the graph ageing.
const hooksPathRunsRefresh = (v) => {
  try { return /^[ \t]*[^#\s][^\n]*(--graph-docs|--graphify-rebuild)/m.test(fs.readFileSync(userHook(v, 'post-commit').file, 'utf8')); } catch { return false; }
};
// How a hook calls this script. Forward slash on Windows too: inside `sh` quotes the backslash only avoids becoming an
// escape by luck, and node accepts both. A script run from the npx cache has no stable path: ask npx for the installed
// package instead. Shared by the graph hook (8b) and the pre-push gate (8c).
const SELF_PATH = String(process.argv[1] || '').replace(/\\/g, '/');
const marvinCmd = /_npx/.test(SELF_PATH) ? 'npx --no-install marvin-kb' : 'node "' + SELF_PATH + '"';
// US-144: the two graph alert texts, shared by the printer and by st.alertas.
const graphAlertTexts = (ga) => ({
  velhoTxt: 'o grafo é mais velho que o último commit — refaça com: marvin --graphify --graphify-rebuild',
  hookTxt: ga.desvio
    ? `core.hooksPath=${ga.desvio}: o git não roda .git/hooks, então o grafo envelhece a cada commit — cole a linha do marvin --graphify em ${ga.alvo}`
    : 'sem o hook de post-commit do Marvin — o grafo envelhece a cada commit: marvin --graphify --graphify-git-hook',
});
// US-144: the switches drop slices for a caller that needs a fast first answer; with no argument everything is computed.
// The `exists` memo lives only while this runs.
const computeStatus = (opts) => {
  existsMemo = new Map();
  try { return buildStatus(opts); } finally { existsMemo = null; }
};
// `dentro` (the panel only): a predicate for "this path belongs to the project". What it rejects is dropped here, before
// alerts and roadmap are derived. Without it --status reads exactly what it always read.
const buildStatus = ({ gastos = true, grafo = true, base = true, dentro = null } = {}) => {
  const keep = dentro || (() => true);
  const found = planningNodes(), nodes = found.filter(n => keep(n.arq));
  const byFile = new Map(nodes.map(n => [path.resolve(n.arq), n]));
  const parentOf = (n) => n.pai ? byFile.get(path.resolve(path.dirname(n.arq), n.pai)) || null : null;
  // Ancestors, nearest first, once per node. A cycle in `pai:` (one dot missing is enough) stops at the repeated node:
  // without the guard the loop never ends, and in the panel that hangs the server.
  const upsOf = new Map();
  const ups = (n) => {
    if (!upsOf.has(n)) { const seen = new Set([n]); for (let p = parentOf(n); p && !seen.has(p); p = parentOf(p)) seen.add(p); upsOf.set(n, [...seen].slice(1)); }
    return upsOf.get(n);
  };
  const chain = (n) => ups(n).map(p => p.titulo).reverse();
  const st = { ativas: [], avisos: [], contextoPonteiros: [], problemas: 0, epics: [], release: null, contexto: fixedContext(), grafo: null, gastos: gastos ? computeSpend(nodes) : null, ilhas: ilhasOf(nodes), nodes, impacto: null, alertas: [],
               nos: { us: nodes.filter(n => n.tipo === 'us').length, concluidas: nodes.filter(n => n.tipo === 'us' && n.estado === 'concluida').length } };
  // US-144: typed alerts for the panel, pushed right where the warning is decided, so no condition is written twice.
  // `nos` are the Sobre.md paths of the USs concerned.
  const alerta = (tipo, nivel, nos, texto) => st.alertas.push({ tipo, nivel, nos, texto });
  const curto = (titulo) => titulo.split(' — ')[0];
  if (overCeiling(st.contexto.total)) alerta('contexto', 'aviso', [], `O contexto fixo tem ~${st.contexto.total} tk, acima do teto de ~${FIXED_TK_CEILING}`);
  if (found.length > nodes.length) alerta('fora-do-projeto', 'aviso', [], `${found.length - nodes.length} nota(s) de Planejamento ficam fora da pasta do projeto (atalho ou junction) e não entram no painel`);
  let note = ''; try { if (keep(path.join(DEST, 'onde_paramos.md'))) note = fs.readFileSync(path.join(DEST, 'onde_paramos.md'), 'utf8'); } catch {}
  const pointers = [...note.matchAll(/^- \[([^\]]+)\]\(([^)]+)\)(?:[ \t]*(?:\r?\n[ \t]+)?[—-]+[ \t]*(?:\r?\n[ \t]+)?(.*))?$/gm)];
  // US-120: read only. Count the US the note lists (paused ones too) and flag a paused US linked outside "Pausadas".
  const headings = [...note.matchAll(/^##\s+(.+)$/gm)].map(h => ({ at: h.index, nome: h[1].trim() }));
  let usListed = 0; const pausarCand = [], pausadaFora = [];
  // US-148: the closed list that --higiene fails on (five reasons only), apart from st.problemas, which mixes judgement calls.
  st.portao = [];
  const noteRel = path.relative(ROOT, path.join(DEST, 'onde_paramos.md')).replace(/\\/g, '/');
  const lineOf = (idx) => note.slice(0, idx).split('\n').length;
  const portaoNote = (idx, motivo, conserto) => st.portao.push({ arq: noteRel, linha: lineOf(idx), motivo, conserto });
  for (const pm of pointers) {
    const [, label, href, rest] = pm;
    const abs = path.resolve(DEST, href);
    if (!keep(abs)) continue;
    const n = byFile.get(abs) || readNode(abs);
    if (!n) { st.avisos.push({ nivel: 'err', texto: label + ' → ' + href + '  (file not found)' }); alerta('ponteiro-quebrado', 'erro', [], `A nota aponta para um arquivo que não existe: ${label} → ${href}`); st.problemas++; portaoNote(pm.index, `ponteiro para arquivo que não existe (${href})`, 'corrija o caminho ou tire a linha da nota'); continue; }
    // A pointer to a file that is not a planning node (Contexto/, an ADR) is not a US: no ✗, no problem.
    if (!['us', 'epic', 'feature'].includes(n.tipo)) { st.contextoPonteiros.push(path.basename(abs, '.md')); continue; }
    // US-73: a paused US pointed from the note ("Pausadas" section) is not work in progress.
    if (n.tipo === 'us') {
      usListed++;
      const sec = headings.filter(h => h.at < pm.index).pop();
      if (n.estado === 'pausada' && !(sec && /^Pausad/i.test(sec.nome))) {
        pausadaFora.push(n.titulo.split(' — ')[0]);
        alerta('pausada-fora-da-secao', 'aviso', [abs], `${curto(n.titulo)} está pausada e ligada fora da seção Pausadas da nota`);
      }
    }
    if (n.estado === 'pausada') continue;
    const last = n.rumo.length ? n.rumo[n.rumo.length - 1] : null;
    if (n.tipo === 'us' && n.estado === 'ativa') pausarCand.push({ rel: path.relative(ROOT, abs).replace(/\\/g, '/'), idade: last ? days(last.data) : null });
    const item = { titulo: n.titulo, arq: abs, cadeia: chain(n), estado: n.estado, proximo: (rest || '').trim(),
                   rumo: last ? last.texto : null, rumoData: last ? last.data : null, idade: last ? days(last.data) : null, avisos: [], time: n.time };
    if (n.estado === 'concluida') { item.avisos.push('concluida but still in the note — it belongs in Releases/<versao>.md, and out of here'); alerta('concluida-na-nota', 'aviso', [abs], `${curto(n.titulo)} está concluída e ainda na nota: ela vai para Releases/`); st.problemas++; }
    if (n.estado === 'concluida') portaoNote(pm.index, `${n.titulo.split(' — ')[0]} está concluída e ainda na nota`, 'tire da nota; ela vai para Releases/');
    if (n.estado === 'cancelada') portaoNote(pm.index, `${n.titulo.split(' — ')[0]} está cancelada e ainda na nota`, 'tire da nota');
    if (n.estado === 'concluida' && !n.comEvidencia) { item.avisos.push('concluida without Evidência'); alerta('concluida-sem-evidencia', 'aviso', [abs], `${curto(n.titulo)} está concluída sem Evidência`); st.problemas++; }
    // US-99: warnings only (not counted in st.problemas, so the exit code stays): a cancelada still in the note, and the placeholder `--us` writes.
    if (n.estado === 'cancelada') {
      item.avisos.push('cancelada but still in the note — out of here: it is not work in progress');
      alerta('cancelada-na-nota', 'aviso', [abs], `${curto(n.titulo)} está cancelada e ainda na nota`);
    }
    if (/_\(uma frase\)_/.test(rest || '')) {
      item.avisos.push('next step is still the placeholder "_(uma frase)_" — write the next step, or take the line out of the note');
      alerta('proximo-de-exemplo', 'aviso', [abs], `${curto(n.titulo)}: o próximo passo na nota ainda é o texto de exemplo`);
    }
    if (item.idade !== null && item.idade > STALE_DAYS && n.estado === 'ativa') {
      item.avisos.push(item.idade + ' days without a Rumo entry — stalled, or done and not recorded?');
      alerta('parada', 'aviso', [abs], `${curto(n.titulo)} está há ${item.idade} dias sem Rumo`);
    }
    if (n.estado === 'ativa' && n.comEvidencia) {
      item.avisos.push('ativa with Evidência filled — looks done: close it or clear the Evidência');
      alerta('evidencia-em-ativa', 'aviso', [abs], `${curto(n.titulo)} está ativa com Evidência preenchida: feche ou limpe a Evidência`);
    }
    st.ativas.push(item);
  }
  if (!pointers.length) st.avisos.push({ nivel: 'info', texto: 'the note has no "- [US](path)" lines' });
  if (usListed > NOTE_ITEMS_CEILING) {
    st.avisos.push({ nivel: 'warn', texto: `onde_paramos.md lists ${usListed} US (ceiling ${NOTE_ITEMS_CEILING}) — pause the ones not in progress` });
    alerta('nota-cheia', 'aviso', [], `A nota lista ${usListed} US (teto ${NOTE_ITEMS_CEILING}): pause as que não estão em andamento`);
    pausarCand.sort((x, y) => (y.idade ?? -1) - (x.idade ?? -1));
    for (const c of pausarCand.slice(0, ANNOTATED_LIST_CEILING)) st.avisos.push({ nivel: 'info', texto: `  marvin --us ${c.rel} --pausar "<motivo>"` });
    if (pausarCand.length > ANNOTATED_LIST_CEILING) st.avisos.push({ nivel: 'info', texto: '  … e mais ' + (pausarCand.length - ANNOTATED_LIST_CEILING) });
  }
  if (pausadaFora.length) st.avisos.push({ nivel: 'warn', texto: `${pausadaFora.length} pausada linked outside the Pausadas section of the note: ${pausadaFora.slice(0, ANNOTATED_LIST_CEILING).join(', ')}${pausadaFora.length > ANNOTATED_LIST_CEILING ? ' … e mais ' + (pausadaFora.length - ANNOTATED_LIST_CEILING) : ''}` });
  const sections = [...note.matchAll(/^##\s+(.+)$/gm)].map(m => m[1].trim());
  const odd = sections.filter(s => !/^(Em andamento|Travado|Estado|Próxima|Depende|Primeira frase|Anotaç|Refin|Pausad|Contexto)/i.test(s));
  if (odd.length) { st.avisos.push({ nivel: 'warn', texto: `the note has ${odd.length} section(s) that look like a report: ${odd.slice(0, 3).map(s => '"' + s + '"').join(', ')}${odd.length > 3 ? '…' : ''} → Rumo of the US` }); alerta('nota-com-relato', 'aviso', [], `A nota tem ${odd.length} seção(ões) com cara de relato (${odd.slice(0, 3).map(s => '"' + s + '"').join(', ')}${odd.length > 3 ? '…' : ''}): o relato vai no Rumo da US`); st.problemas++; }
  // Every link counts, not only the first of a line: one line may group USs waiting on the same thing.
  const linkedInNote = new Set([...note.matchAll(/\]\(([^)\s#]+)/g)].map(m => path.resolve(DEST, m[1])));
  const notInNote = nodes.filter(n => n.tipo === 'us' && n.estado === 'ativa' && !linkedInNote.has(path.resolve(n.arq)));
  if (notInNote.length) st.avisos.push({ nivel: 'warn', texto: `${notInNote.length} US marked ativa but not in the note: ${notInNote.map(n => n.titulo.split(' — ')[0]).join(', ')}` });
  for (const n of notInNote) {
    st.portao.push({ arq: path.relative(ROOT, n.arq).replace(/\\/g, '/'), linha: 1, motivo: `${n.titulo.split(' — ')[0]} está ativa e fora da nota`, conserto: 'rode `marvin --us <caminho>` ou pause (`marvin --us <caminho> --pausar "<motivo>"`)' });
    alerta('ativa-fora-da-nota', 'aviso', [n.arq], `${curto(n.titulo)} está ativa e fora da nota`);
  }
  // The placeholder on ANY line of the note (a pointer to a paused US skips the loop above, the line is still residue).
  for (const m of note.matchAll(/^.*_\(uma frase\)_.*$/gm)) portaoNote(m.index, 'o próximo passo ainda é o texto de exemplo _(uma frase)_', 'troque pelo próximo passo, em uma frase, ou tire a linha');
  // US-90: stalled / looks-done also hold for an ativa outside the note. Warnings only: not counted in st.problemas.
  const idadeRumo = (n) => n.rumo.length ? days(n.rumo[n.rumo.length - 1].data) : null;
  const paradasFora = notInNote.filter(n => idadeRumo(n) !== null && idadeRumo(n) > STALE_DAYS), prontasFora = notInNote.filter(n => n.comEvidencia);
  st.foraParadas = paradasFora.map(n => ({ titulo: n.titulo.split(' — ')[0], idade: idadeRumo(n) }));
  st.foraConcluidas = prontasFora.map(n => n.titulo.split(' — ')[0]);
  for (const n of paradasFora) alerta('parada', 'aviso', [n.arq], `${curto(n.titulo)} está há ${idadeRumo(n)} dias sem Rumo`);
  for (const n of prontasFora) alerta('evidencia-em-ativa', 'aviso', [n.arq], `${curto(n.titulo)} está ativa com Evidência preenchida: feche ou limpe a Evidência`);
  // ── The graph in the status: collision and dispersion. Two active USs on the same function
  // is the conflict two parallel sessions discover at the merge — here it shows up before.
  // A US spread across many communities is too wide a scope for one US.
  const graphSt = grafo && keep(path.join(ROOT, 'graphify-out', 'graph.json')) ? loadGraph() : null;
  if (graphSt) {
    const all = touchedByUS(graphSt);
    if (dentro) for (const [id, t] of all) if (!byFile.has(path.resolve(ROOT, t.no.source_file))) all.delete(id);
    st.impacto = { graph: graphSt, all };
    const arqOf = (t) => path.resolve(ROOT, t.no.source_file);
    const active = [...all.entries()].filter(([, t]) => t.no.estado === 'ativa' && t.ids.size);
    const name = (t) => t.no.label.split(' — ')[0];
    for (let i = 0; i < active.length; i++) for (let j = i + 1; j < active.length; j++) {
      const [, a] = active[i], [, b] = active[j];
      const shared = [...a.ids].filter(x => b.ids.has(x));
      if (shared.length) { st.avisos.push({ nivel: 'warn', texto: `${name(a)} and ${name(b)} both touch ${shared.map(x => (graphSt.nos.get(x) || {}).label || x).slice(0, 3).join(', ')}${shared.length > 3 ? '…' : ''} — agree before the merge, not at it` }); alerta('colisao', 'aviso', [arqOf(a), arqOf(b)], `${name(a)} e ${name(b)} tocam ${shared.map(x => (graphSt.nos.get(x) || {}).label || x).slice(0, 3).join(', ')}${shared.length > 3 ? '…' : ''}: combinem antes do merge`); st.problemas++; }
    }
    for (const [id, t] of active) {
      const imp = usImpact(graphSt, all, id);
      for (const o of imp.outras) {
        const other = all.get([...all.keys()].find(k => all.get(k).no === o.us));
        if (!other || other.no.estado !== 'ativa') continue;
        const direct = [...t.ids].some(x => other.ids.has(x));
        if (!direct) {
          st.avisos.push({ nivel: 'warn', texto: `${name(other)} touches code that depends on what ${name(t)} touches (${o.comum.length} node(s)) — one can break the other` });
          alerta('dependencia', 'aviso', [arqOf(other), arqOf(t)], `${name(other)} toca código que depende do que ${name(t)} toca (${o.comum.length} nó(s))`);
        }
      }
      if (imp.comunidades.length >= 4) st.avisos.push({ nivel: 'info', texto: `${name(t)} spans ${imp.comunidades.length} communities of the graph — wide scope for one US; worth slicing?` });
    }
  }
  // US-73: state warnings (read only). `desde:` is dd/mm/yyyy or yyyy-mm-dd; the age is display only, like days().
  const parseDesde = (s) => { const m = (s || '').match(/^(\d{2})\/(\d{2})\/(\d{4})$/) || (s || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? (m[1].length === 4 ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(+m[3], +m[2] - 1, +m[1])) : null; };
  st.pausadas = [];
  for (const n of nodes.filter(x => ['us', 'epic', 'feature'].includes(x.tipo) && x.estado)) {
    const id = n.titulo.split(' — ')[0];
    if (!US_STATES.includes(n.estado)) {
      const fix = STATE_FIX[n.estado.toLowerCase()];
      st.avisos.push({ nivel: 'warn', texto: `${id}: estado "${n.estado}" is not valid — ${fix ? 'use "' + fix + '"' : 'valid: ' + US_STATES.join(' | ')}` }); st.problemas++;
      alerta('estado-invalido', 'aviso', [n.arq], `${id}: o estado "${n.estado}" não é válido (${fix ? 'use "' + fix + '"' : 'válidos: ' + US_STATES.join(' | ')})`);
    }
    if (n.tipo === 'us' && n.estado === 'pausada') {
      if (!n.espera) { st.avisos.push({ nivel: 'warn', texto: `${id}: pausada without "espera:" — say in the frontmatter what it is waiting for` }); alerta('pausada-sem-espera', 'aviso', [n.arq], `${id} está pausada sem "espera:" no frontmatter`); st.problemas++; }
      const d = parseDesde(n.desde);
      st.pausadas.push({ titulo: n.titulo, arq: n.arq, espera: n.espera, idade: d ? days(d) : null });
    }
  }
  st.pausadas.sort((a, b) => a.titulo.split(' — ')[0].localeCompare(b.titulo.split(' — ')[0]));
  st.arvore = nodes.map(n => ({ arq: n.arq, tipo: n.tipo, estado: n.estado, titulo: n.titulo, pai: parentOf(n) ? parentOf(n).arq : null,
                               rumo: n.rumo.length ? { texto: n.rumo[n.rumo.length - 1].texto, idade: days(n.rumo[n.rumo.length - 1].data) } : null, comEvidencia: n.comEvidencia }));
  st.perguntas = nodes.filter(n => n.tipo === 'us' && (n.estado === 'ativa' || n.estado === 'refinada'))
    .flatMap(n => n.perguntas.map(texto => ({ titulo: n.titulo, arq: n.arq, estado: n.estado, texto })));
  // US-57: ativa/refinada whose Time names no model per stage — execution refuses it, /refinar fixes it.
  st.semModelo = nodes.filter(n => n.tipo === 'us' && (n.estado === 'ativa' || n.estado === 'refinada') && !n.comModelo)
    .map(n => n.titulo.split(' — ')[0]).sort();
  // Roadmap: read-only view of estado + ilha order. Open USs outside any ilha come after, by short id.
  const idOf = (n) => n.titulo.split(' — ')[0];
  const ilhaPos = new Map(st.ilhas.ilhas.flatMap(i => i.us).map((u, k) => [path.resolve(u.arq), k]));
  const rm = (estado) => nodes.filter(n => n.tipo === 'us' && n.estado === estado).map(n => ({ titulo: n.titulo, arq: n.arq, estado: n.estado, cadeia: chain(n), perguntas: n.perguntas, pronto: n.pronto, rumo: n.rumo.length ? n.rumo[n.rumo.length - 1].texto : null }));
  const byOpen = (a, b) => { const pa = ilhaPos.get(path.resolve(a.arq)), pb = ilhaPos.get(path.resolve(b.arq));
    return (pa === undefined ? Infinity : pa) === (pb === undefined ? Infinity : pb) ? idOf(a).localeCompare(idOf(b)) : (pa === undefined ? 1 : pb === undefined ? -1 : pa - pb); };
  // US-73: one key per valid state (US_STATES); only concluida is ordered by chain instead of ilha.
  st.roadmap = Object.fromEntries(US_STATES.map(s => [s, rm(s).sort(s === 'concluida'
    ? (a, b) => a.cadeia.join(' › ').localeCompare(b.cadeia.join(' › ')) || idOf(a).localeCompare(idOf(b)) : byOpen)]));
  const arqDir = path.join(DOCS, 'Contexto', 'Arquitetura');
  let decisoes = []; try { decisoes = fs.readdirSync(arqDir).filter(f => f.endsWith('.md') && f !== 'README.md').sort(); } catch {}
  st.decisoes = decisoes.map(f => ({ arq: path.join(arqDir, f), titulo: ((fs.readFileSync(path.join(arqDir, f), 'utf8').match(/^#[ \t]+(.+)$/m) || [])[1] || f.replace(/\.md$/, '')).trim() }));
  for (const e of nodes.filter(n => n.tipo === 'epic')) {
    const desc = nodes.filter(n => n !== e && ups(n).includes(e));
    const us = desc.filter(n => n.tipo === 'us'), feats = desc.filter(n => n.tipo === 'feature');
    const count = us.length ? us : feats;
    const c = (s) => count.filter(n => n.estado === s).length;
    st.epics.push({ titulo: e.titulo, estado: e.estado, rotulo: us.length ? 'US' : 'features', total: count.length, concluidas: c('concluida'), canceladas: c('cancelada'), ativas: c('ativa'), refinadas: c('refinada'), anotadas: c('anotada'), pausadas: c('pausada') });
  }
  const rel = path.join(DOCS, 'Releases');
  let releases = []; try { releases = fs.readdirSync(rel).filter(f => f.endsWith('.md') && f !== 'README.md' && keep(path.join(rel, f))).sort(); } catch {}
  if (releases.length) { const u = releases[releases.length - 1]; st.release = { nome: u.replace(/\.md$/, ''), us: (fs.readFileSync(path.join(rel, u), 'utf8').match(/^- \[/gm) || []).length }; }
  // US-42: an agent without `model:` (or `model: inherit`) runs on the session model. Allowed, so
  // it is a notice near the cost, never a problem (no exit code change). Read only.
  st.herdam = [];
  try {
    for (const f of fs.readdirSync(path.join(ROOT, '.claude', 'agents')).filter(f => f.endsWith('.md') && f !== 'README.md').sort()) {
      const fm = (fs.readFileSync(path.join(ROOT, '.claude', 'agents', f), 'utf8').replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
      const m = fm.match(/^model:[ \t]*["']?([^\s"']*)/m);
      if (!m || !m[1] || m[1] === 'inherit') st.herdam.push(f.replace(/\.md$/, ''));
    }
  } catch {}
  // US-78: oversized documents and orphan fragments (read only; notices, never a problem/exit code).
  // docsGraph with no code ids gives the doc↔doc edges. A doc is connected when something points to it
  // (link, [[wikilink]] or another doc's `pai:`) or it declares its own `pai:`. Roots by rule: README.md and
  // onde_paramos.md, anything in Memoria/ (the junction), Releases/ (closed history, nobody links it) and Fontes/
  // (raw sources, same as Releases/). Ceiling exemption (US-87): a node with `estado: cancelada`, or `concluida`
  // and linked from a Releases/*.md, is closed history and does not count as oversized.
  st.documentos = { grandes: [], orfaos: [] };
  // US-128: does what the base says still hold? Read only, full status only, never counted in st.problemas.
  const inNote = new Set(st.ativas.map(a => a.arq));
  const usNodes = nodes.filter(n => n.tipo === 'us');
  const porId = new Map();
  for (const n of usNodes) {
    const dir = path.dirname(n.arq), id = (path.basename(dir).match(/^US-\d+[a-z]?(?![a-z\d])/i) || [''])[0].toUpperCase();
    if (id) porId.set(id, [...(porId.get(id) || []), path.relative(ROOT, dir).replace(/\\/g, '/')]);
  }
  const semEvid = !base ? [] : usNodes.filter(n => n.estado === 'concluida' && !n.comEvidencia && !inNote.has(path.resolve(n.arq)));
  st.base = { links: [], porPreencher: [],
    semEvidencia: semEvid.map(n => path.relative(ROOT, n.arq).replace(/\\/g, '/')).sort(),
    duplicadas: !base ? [] : [...porId].filter(([, d]) => d.length > 1).map(([id, d]) => id + ': ' + d.sort().join(' e ')).sort() };
  for (const n of semEvid) alerta('concluida-sem-evidencia', 'aviso', [n.arq], `${curto(n.titulo)} está concluída sem Evidência`);
  // A link or a placeholder quoted in code (fence, backticks) or in a comment is an example, not the base speaking.
  const semCodigo = (t) => t.replace(/^[ \t]*(`{3,}|~{3,})[\s\S]*?(?:^[ \t]*\1|(?![\s\S]))/gm, '').replace(/(`+)(?:(?!\n[ \t]*\r?\n)[\s\S])*?\1/g, '')
    .replace(/<!--[\s\S]*?-->/g, '');
  if (base) try {
    const dg = docsGraph(new Set());
    const shipped = shippedHrefs(path.join(DOCS, 'Releases'));
    const inbound = new Set(dg.novasArestas.filter(e => e.source !== e.target).map(e => e.target));
    const memRel = path.relative(ROOT, DEST).replace(/\\/g, '/') + '/', relDocs = path.relative(ROOT, DOCS).replace(/\\/g, '/') + '/';
    for (const nd of dg.novosNos) {
      const rel = nd.source_file, base = path.posix.basename(rel);
      let txt; try { txt = readText(path.join(ROOT, rel)); } catch { continue; }
      const bytes = Buffer.byteLength(txt), lines = txt.split('\n').length;
      const tabela = Math.max(0, ...txt.split('\n').filter(l => l.trimStart().startsWith('|')).map(l => l.length));
      const fm = (txt.match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
      const estado = (fm.match(/^estado:[ \t]*["']?([^\s"']+)/m) || [])[1];
      const closed = estado === 'cancelada' || (estado === 'concluida' && shipped.has(path.resolve(ROOT, rel)));
      if (!closed && (bytes > DOC_BYTES_CEILING || lines > DOC_LINES_CEILING || tabela > TABLE_LINE_CEILING)) st.documentos.grandes.push({ rel, bytes, lines, tabela });
      const hasPai = /^pai:[ \t]*\S/m.test(fm);
      const root = base === 'README.md' || base === 'onde_paramos.md' || rel.startsWith(memRel) || rel.startsWith(relDocs + 'Releases/') || rel.startsWith(relDocs + 'Fontes/');
      if (!root && !hasPai && !inbound.has(nd.id)) st.documentos.orfaos.push(rel);
      if (!rel.startsWith(relDocs)) continue;
      const inDocs = rel.slice(relDocs.length), prosa = semCodigo(txt);
      if (!inDocs.startsWith('Fontes/')) for (const m of prosa.matchAll(/\[[^\]]*\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) {
        const href = m[1];
        if (/^[a-z]+:/i.test(href) || /[<>]/.test(href) || !/\.md$/i.test(href)) continue;   // <caminho> is a placeholder
        let alvo = href; try { alvo = decodeURIComponent(href); } catch {}
        // a leading "/" means the repository root, not the disk root
        if (exists(alvo.startsWith('/') ? path.join(ROOT, alvo) : path.resolve(ROOT, path.posix.dirname(rel), alvo))) continue;
        // a broken pointer line of the note is already an error above
        if (rel === memRel + 'onde_paramos.md' && pointers.some(p => p[2] === href)) continue;
        st.base.links.push(rel + ' → ' + href);
      }
      if (!/^(Planejamento|Releases|99_Backup)\//.test(inDocs)) {
        const secao = [...prosa.matchAll(/^##[ \t]+A preencher[^\n]*\n([\s\S]*?)(?=^##\s|(?![\s\S]))/gm)];
        if (prosa.includes('_(preencher)_') || secao.some(x => /^[ \t]*[-*][ \t]+\[ \]/m.test(x[1]))) st.base.porPreencher.push(rel);
      }
    }
    st.documentos.grandes.sort((a, b) => a.rel.localeCompare(b.rel));
    st.documentos.orfaos.sort();
    st.base.links = [...new Set(st.base.links)].sort();
    st.base.porPreencher.sort();
  } catch {}
  const GRAPH_ST = path.join(ROOT, 'graphify-out', 'graph.json');
  if (grafo && exists(GRAPH_ST) && keep(GRAPH_ST)) {
    let n = 0, d = 0, me = 0; try { const g = graphJson(); n = (g.nodes || []).length; d = (g.nodes || []).filter(x => x._origin === 'marvin').length; me = (g.edges || g.links || []).filter(x => x._origin === 'marvin').length; } catch {}
    const mtime = fs.statSync(GRAPH_ST).mtime;
    st.grafo = { nos: n, docs: d, mtime: mtime.toISOString(), idade: days(mtime), orfao: d === 0 && me > 0 };
    // US-74: read only, and silent without a real `.git` directory (a worktree has a `.git` FILE and its hooks live
    // elsewhere; a project without git has no "last commit"). A graph.json is what says the project uses graphify.
    // The age comes from the mtime: the docs append restores it (utimesSync), so it is still the EXTRACTION time.
    // A failed restore only makes the mtime newer, which hides the alert and never invents one.
    let hookOk = false, commitSec = null;
    try {
      if (fs.statSync(path.join(ROOT, '.git')).isDirectory()) {
        const desvio = divertedHooksPath();   // US-82: git does not run .git/hooks, so a hook there is dead
        if (desvio) hookOk = hooksPathRunsRefresh(desvio);
        else try { hookOk = HOOK_SIGNATURE.test(fs.readFileSync(path.join(ROOT, '.git', 'hooks', 'post-commit'), 'utf8')); } catch {}
        try { commitSec = parseInt(execSync('git log -1 --format=%ct', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(), 10); } catch {}
        const velho = Number.isFinite(commitSec) && Math.floor(mtime.getTime() / 1000) < commitSec;
        // Counts as a problem only without the Marvin hook. With it, a graph older than the commit is the hook's
        // background run still going (or about to), so it is shown but does not flip the exit code.
        // US-80: whoever turned the hook off on purpose (`hook do grafo: desligado` in ferramentas.md) is not a problem.
        const semHook = !hookOk && !hookOptedOut();
        st.grafoAlerta = { velho, semHook, desvio: semHook ? desvio : null, alvo: semHook && desvio ? userHook(desvio, 'post-commit').rel : null };
        if (velho) alerta('grafo-velho', 'aviso', [], graphAlertTexts(st.grafoAlerta).velhoTxt);
        if (semHook) { st.problemas++; alerta('grafo-sem-hook', 'aviso', [], graphAlertTexts(st.grafoAlerta).hookTxt); }
      }
    } catch {}
  }
  return st;
};

// US-73: keyed by US_STATES; `cancelada` and any unknown value get the red ✗ (the unknown one also gets a warning).
const STATE_MARK = { ativa: '\x1b[32m●\x1b[0m', concluida: '\x1b[34m✓\x1b[0m', refinada: '\x1b[2m○\x1b[0m', anotada: '\x1b[2m·\x1b[0m', pausada: '\x1b[33m‖\x1b[0m' };
const stateMark = (e) => STATE_MARK[e] || '\x1b[31m✗\x1b[0m';
// One line per ilha: what /retomar reads to offer "the ilha of the moment". In --curto it is
// capped so the hook stays under its budget; the full list is in --status.
const printIlhas = (il, short) => {
  // Silent when there is nothing to choose from: one ilha of active USs is what "Em andamento" already shows.
  if (!il.fila && il.ilhas.length < 2 && !il.semMapa.length) return;
  // --curto has a budget (~200 tk): three ilhas, and lists become counts past four names.
  const cap = (arr, what) => (short && arr.length > 4) ? arr.length + ' ' + what + ' — marvin --status' : arr.join(', ');
  log('\x1b[1mIlhas\x1b[0m  (' + il.fila + ' US refinada(s) na fila · agrupadas pelo arquivo do Código tocado — uma ilha por vez, as US dela em ordem)');
  const shown = short ? il.ilhas.slice(0, 3) : il.ilhas;
  for (const i of shown) log(`  ${i.ativa ? '\x1b[32m▶\x1b[0m' : '▹'} ${i.nome}  \x1b[2m${i.us.length} US:\x1b[0m ${i.us.map(u => (u.estado === 'ativa' ? '●' : '○') + ' ' + u.id).join(' · ')}`);
  if (il.ilhas.length > shown.length) info('  … +' + (il.ilhas.length - shown.length) + ' ilha(s) — marvin --status');
  if (il.nucleo.length) info('  núcleo (≥' + NUCLEO_MIN + ' US, 2+ features): ' + cap(il.nucleo.map(f => path.basename(f)), 'arquivos') + ' — tl no diff, sempre');
  if (il.soNucleo.length) info('  só núcleo: ' + cap(il.soNucleo, 'US') + ' — toca só arquivo de núcleo; sem ilha, com tl');
  if (il.semMapa.length) warn('  sem mapa: ' + cap(il.semMapa, 'US') + ' — Código tocado vazio; sem arquivo, sem ilha');
};
const printStatus = (st, short) => {
  log('\x1b[1mEm andamento\x1b[0m  (onde_paramos.md → Sobre.md)');
  for (const a of st.ativas) {
    log(`  ${stateMark(a.estado)} ${a.titulo}${a.cadeia.length ? '   \x1b[2m(' + a.cadeia.join(' › ') + ')\x1b[0m' : ''}`);
    if (a.proximo) info('  ' + a.proximo);
    if (!short) info(a.rumo ? `  last Rumo: ${a.idade}d ago — ${a.rumo.slice(0, 90)}${a.rumo.length > 90 ? '…' : ''}` : '  no dated Rumo entry');
    a.avisos.forEach(w => warn('  ' + w));
  }
  for (const w of st.avisos) (w.nivel === 'err' ? err : w.nivel === 'warn' ? warn : info)(w.texto);
  // US-90: an ativa outside the note, stalled or with Evidência filled. The full status names them (capped, like the annotations);
  // the hook (--curto) stays as it was — the US left it out of scope.
  const capped = (arr, fmt) => arr.slice(0, ANNOTATED_LIST_CEILING).map(fmt).join(', ') + (arr.length > ANNOTATED_LIST_CEILING ? ' … e mais ' + (arr.length - ANNOTATED_LIST_CEILING) : '');
  if (!short && st.foraParadas && st.foraParadas.length) warn(`${st.foraParadas.length} ativa outside the note with no Rumo for more than ${STALE_DAYS} days — stalled, or done and not recorded?: ${capped(st.foraParadas, p => p.titulo + ' (' + p.idade + 'd)')}`);
  if (!short && st.foraConcluidas && st.foraConcluidas.length) warn(`${st.foraConcluidas.length} ativa outside the note with Evidência filled — looks done: close it or clear the Evidência: ${capped(st.foraConcluidas, t => t)}`);
  if (!short && st.contextoPonteiros.length) info(`${st.contextoPonteiros.length} ponteiro(s) para contexto (não US) na nota: ${st.contextoPonteiros.join(', ')}`);
  // The hook runs only --curto, so the ceilings (same constants as printFixedContext) must speak here, one line each.
  if (short) {
    if (overCeiling(st.contexto.total)) warn(`contexto fixo ~${st.contexto.total} tk (teto ~${FIXED_TK_CEILING}) — enxugue: o que não é de toda sessão vai para onde é lido (marvin --status mostra o quê)`);
    const noteLine = st.contexto.linhas.find(l => l.nome === 'onde_paramos.md');
    if (noteLine && noteLine.bytes > NOTE_CEILING) warn(`onde_paramos.md ${Math.round(noteLine.bytes / 1024)} KB — é lista de ponteiros: o estado de cada US mora no Sobre.md dela`);
  }
  printIlhas(st.ilhas, short);
  // US-52: anotada is outside the queue; the hook gets only the number, never the list.
  if (short && st.roadmap.anotada.length) info(st.roadmap.anotada.length + ' anotada(s) fora da fila — /refinar');
  // US-73: pausada is not in progress. The hook gets only the number; the full status lists each with what it waits for.
  if (short && st.pausadas.length) info(st.pausadas.length + ' pausada(s)');
  if (!short && st.pausadas.length) {
    log('\n\x1b[1mPausadas\x1b[0m  (' + st.pausadas.length + ' — fora de "Em andamento")');
    for (const p of st.pausadas) log(`  ${stateMark('pausada')} ${p.titulo}  \x1b[2m${p.espera ? 'espera: ' + p.espera : 'sem espera:'}${p.idade !== null ? ' · há ' + p.idade + 'd' : ''}\x1b[0m`);
  }
  if (st.semModelo.length) info(short ? st.semModelo.length + ' US sem modelo por etapa no Time — /refinar'
    : `${st.semModelo.length} US sem modelo por etapa no Time — /refinar antes de executar: ${st.semModelo.join(', ')}`);
  // US-74: graph older than the last commit, and graphify without Marvin's post-commit hook. --curto sums both in one line.
  const ga = st.grafoAlerta;
  if (ga && (ga.velho || ga.semHook)) {
    const { velhoTxt, hookTxt } = graphAlertTexts(ga);
    if (short) warn('grafo: ' + [ga.velho && 'mais velho que o último commit', ga.semHook && (ga.desvio ? 'core.hooksPath desvia o post-commit' : 'sem o hook de post-commit')].filter(Boolean).join(' e ') + ' — marvin --status');
    else { if (ga.velho) warn(velhoTxt); if (ga.semHook) warn(hookTxt); }
  }
  if (short) return;
  // US-85: the full status names each annotation (the hook keeps only the number), capped like the other lists.
  if (st.roadmap.anotada.length) {
    log('\n\x1b[1mAnotadas\x1b[0m  (' + st.roadmap.anotada.length + ' — fora da fila, /refinar)');
    for (const u of st.roadmap.anotada.slice(0, ANNOTATED_LIST_CEILING)) log(`  ${stateMark('anotada')} ${path.relative(ROOT, u.arq).replace(/\\/g, '/')}`);
    if (st.roadmap.anotada.length > ANNOTATED_LIST_CEILING) info('  … e mais ' + (st.roadmap.anotada.length - ANNOTATED_LIST_CEILING));
  }
  // US-78: only the full status; the hook (--curto) keeps talking just about what loads by itself.
  const dc = st.documentos;
  if (dc.grandes.length) {
    log('\n\x1b[1mDocumentos grandes\x1b[0m  (teto ~' + Math.round(DOC_BYTES_CEILING / 1024) + ' KB, ' + DOC_LINES_CEILING + ' linhas, linha de tabela ' + TABLE_LINE_CEILING + ' caracteres)');
    for (const d of dc.grandes) warn(`${d.rel}  ${Math.round(d.bytes / 1024)} KB · ${d.lines} linhas` + (d.tabela > TABLE_LINE_CEILING ? ` · linha de tabela com ${d.tabela} caracteres` : ''));
    info('quebre em índice curto + um arquivo por assunto, cada pedaço com link para o pai (pai: no frontmatter)');
  }
  if (dc.orfaos.length) {
    log('\n\x1b[1mFragmentos órfãos\x1b[0m  (' + dc.orfaos.length + ' — ninguém aponta para eles e não têm pai:)');
    for (const o of dc.orfaos) warn(o);
    info('ligue cada um ao pai: link no índice ou pai: no frontmatter');
  }
  for (const [titulo, itens, dica] of [
    ['Links quebrados', st.base.links, 'corrija o destino ou tire o link'],
    ['US concluídas sem Evidência', st.base.semEvidencia, 'preencha a seção Evidência ou reveja o estado'],
    ['Ids de US repetidos', st.base.duplicadas, 'renumere uma delas'],
    ['Por preencher', st.base.porPreencher, 'preencha, ou apague o item que não se aplica']]) {
    if (!itens.length) continue;
    log('\n\x1b[1m' + titulo + '\x1b[0m  (' + itens.length + ')');
    for (const i of itens.slice(0, ANNOTATED_LIST_CEILING)) warn(i);
    if (itens.length > ANNOTATED_LIST_CEILING) info('… e mais ' + (itens.length - ANNOTATED_LIST_CEILING));
    info(dica);
  }
  if (st.epics.length) {
    log('\n\x1b[1mEpics\x1b[0m');
    for (const e of st.epics) {
      const m = { ativa: '●', concluida: '✓', refinada: '○', anotada: '·', pausada: '‖' }[e.estado] || '✗';   // ✗ only for an unknown state
      if (!e.total) { log(`  ${m} ${e.titulo}  \x1b[2mno children yet\x1b[0m`); continue; }
      log(`  ${m} ${e.titulo}  \x1b[2m${e.concluidas}/${e.total} ${e.rotulo} concluídas` + (e.canceladas ? ` · ${e.canceladas} cancelada(s)` : '') + (e.ativas ? ` · ${e.ativas} ativa(s)` : '') + (e.refinadas ? ` · ${e.refinadas} refinada(s)` : '') + (e.anotadas ? ` · ${e.anotadas} anotada(s)` : '') + (e.pausadas ? ` · ${e.pausadas} pausada(s)` : '') + '\x1b[0m');
    }
  }
  log('\n\x1b[1mReleases\x1b[0m');
  info(st.release ? `last: ${st.release.nome} — ${st.release.us} US` : 'none yet');
  log('\n\x1b[1mFixed context\x1b[0m');
  printFixedContext();
  printSpend(st.gastos, st.contexto.total);
  printLadder(ladderOf(st.nodes, st.gastos));
  if (st.herdam.length) warn('agent(s) without model: (inherit the session model): ' + st.herdam.join(', ') + ' — declare model: or record in the US why it inherits');
  log('\n\x1b[1mGraph\x1b[0m');
  info(st.grafo ? `${st.grafo.nos} nodes (${st.grafo.docs} from the knowledge base) — extracted ${st.grafo.idade}d ago` + (st.grafo.idade > 7 ? '  → marvin --graphify --graphify-rebuild' : '') : 'none — marvin --graphify builds it');
  if (st.grafo && st.grafo.orfao) warn('graphify refresh replaced the docs side of the graph — run marvin --graphify');
};

// Read-only definitions the --status hook (US-62) needs; they sit ABOVE it so --status exits before any block that writes
// (0a availability, --us, --fechar, --release, --migrar).
const AI_GUIDE = OLD_LAYOUT ? 'IA.md' : 'Contexto/IA.md';
const TEAM_GUIDE = OLD_LAYOUT ? 'Equipe.md' : 'Contexto/Equipe.md';
// ── Stack walk, hoisted above 0b: the Playwright adapter's `aplica()` reads HAS_WEB_FRONT there.
// Printing the result stays in step 1 below.
const MARK = {
  'package.json': 'Node/JS', 'tsconfig.json': 'TypeScript', 'requirements.txt': 'Python',
  'pyproject.toml': 'Python', 'go.mod': 'Go', 'Cargo.toml': 'Rust',
  'pom.xml': 'Java/Maven', 'build.gradle': 'Gradle', 'Gemfile': 'Ruby', 'composer.json': 'PHP',
  'pubspec.yaml': 'Flutter/Dart',
};
const IGNORE = new Set(['node_modules', 'dist', 'build', 'bin', 'obj', '__pycache__', '.git', 'venv', '.venv']);
const stacks = new Map();
(function walk(dir, depth = 0) {
  if (depth > 3) return;
  let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (IGNORE.has(e.name) || (e.name.startsWith('.') && e.isDirectory())) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p, depth + 1); continue; }
    const t = MARK[e.name] || (/\.(csproj|sln)$/.test(e.name) ? '.NET/C#' : null);
    if (t) {
      const rel = path.relative(ROOT, dir) || '.';
      if (!stacks.has(rel)) stacks.set(rel, new Set());
      stacks.get(rel).add(t);
    }
  }
})(ROOT);
// Is there a front end? Read from the dependencies of the package.json files found — fact, not guess.
// HAS_FRONT only decides whether the Contexto/Design/ folder is born in step 5.
// Dependencies of every package.json the walk found — root and sub-repos alike (depth ≤ 3).
const pkgDeps = [...stacks.keys()].flatMap(d => {
  try { const pj = JSON.parse(fs.readFileSync(path.join(ROOT, d, 'package.json'), 'utf8'));
        return [Object.keys({ ...pj.dependencies, ...pj.devDependencies })]; } catch { return []; }
});
const FRONT_RE = /^(react|react-dom|vue|@angular\/core|svelte|next|nuxt|solid-js|@remix-run\/react|astro)$/;
const HAS_FRONT = pkgDeps.some(deps => deps.some(x => FRONT_RE.test(x)));
// A WEB front is what a browser can drive (US-34). React Native and Expo list `react` too:
// without `react-dom` (their web target) they are native apps, which Playwright does not cover.
const HAS_WEB_FRONT = pkgDeps.some(deps => deps.some(x => /^(react-native|expo)$/.test(x))
  ? deps.includes('react-dom')
  : deps.some(x => FRONT_RE.test(x) || x === 'vite'));

// ── US-60. Which ECC agents/skills this project USES. Pure read of the stack markers, the manifests
// and a few folders — fact, not guess. The ECC installer (`install-apply.js --with lang:x`) brings the
// whole MODULE (every agent, ~100 commands, ~120 always-loaded rules): measured, so Marvin copies only
// the agent/skill files listed here, straight from the catalog clone, and nothing else.
const ECC_PLAN = (() => {
  const MANIFESTS = new Set(['package.json', 'requirements.txt', 'pyproject.toml', 'go.mod', 'Cargo.toml', 'Gemfile', 'composer.json', 'pom.xml', 'build.gradle', 'pubspec.yaml']);
  const dirs = [...stacks.keys()];
  const text = dirs.flatMap(d => {
    let names = []; try { names = fs.readdirSync(path.join(ROOT, d)); } catch {}
    return names.filter(n => MANIFESTS.has(n) || /\.csproj$/.test(n)).map(n => { try { return fs.readFileSync(path.join(ROOT, d, n), 'utf8'); } catch { return ''; } });
  }).join('\n');
  const has = (...t) => [...stacks.values()].some(s => t.some(x => s.has(x)));
  const dirHas = (...names) => dirs.some(d => names.some(n => fs.existsSync(path.join(ROOT, d, n))));
  const dep = (name) => new RegExp('"' + name + '"\\s*:').test(text);
  // US-69: no `<lang>-reviewer` and no `code-reviewer` — there is no "language review" stage in the matrix until a
  // measured pair exists. A build-resolver answers the stage "build error", so it needs a build to exist: JS ones
  // only with `scripts.build` in some package.json (JSON.parse, never regex); compiled stacks always have one.
  const hasBuildScript = dirs.some(d => { try { return !!JSON.parse(fs.readFileSync(path.join(ROOT, d, 'package.json'), 'utf8')).scripts?.build; } catch { return false; } });
  // Criteria for the two capability agents (deterministic, from manifests and folders only — the code is never read):
  //  - security-reviewer: an auth/secret library in a manifest (passport, jsonwebtoken, next-auth, @auth/*, bcrypt,
  //    argon2, clerk, firebase-admin, pyjwt, python-jose, authlib, allauth, JwtBearer, AspNetCore.Identity, devise).
  //  - database-reviewer (the agent targets Postgres/Supabase): a Postgres/SQL data layer in a manifest (pg, postgres,
  //    @supabase/supabase-js, prisma, knex, drizzle, typeorm, sequelize, sqlalchemy, psycopg, alembic, EntityFramework)
  //    or a migrations folder (migrations, Migrations, alembic, prisma, drizzle, db/migrate, supabase/migrations).
  const pick = [
    ['agent:tdd-guide', true, ['tdd-guide'], []],
    ['lang:typescript', (has('TypeScript', 'Node/JS') || dep('typescript')) && hasBuildScript, ['build-error-resolver'], []],
    ['lang:python', has('Python'), [], ['python-patterns', 'python-testing']],
    ['lang:csharp', has('.NET/C#'), [], ['dotnet-patterns', 'csharp-testing']],
    ['lang:go', has('Go'), ['go-build-resolver'], ['golang-patterns', 'golang-testing']],
    ['lang:rust', has('Rust'), ['rust-build-resolver'], ['rust-patterns', 'rust-testing']],
    // Anything under android/ whose parent has package.json or pubspec.yaml is the Android shell of a
    // JS (RN/Capacitor) or Flutter app, not Java.
    ['lang:java', dirs.some(d => { const st = stacks.get(d); if (!st || !(st.has('Java/Maven') || st.has('Gradle'))) return false;
      const seg = d.split(/[\\/]/), i = seg.map(x => x.toLowerCase()).lastIndexOf('android');
      if (i < 0) return true;
      const app = path.join(ROOT, ...seg.slice(0, i));
      return !(fs.existsSync(path.join(app, 'package.json')) || fs.existsSync(path.join(app, 'pubspec.yaml'))); }), ['java-build-resolver'], ['java-coding-standards']],
    ['framework:flutter', has('Flutter/Dart'), ['dart-build-resolver'], ['dart-flutter-patterns']],
    ['framework:react', dep('react'), hasBuildScript ? ['react-build-resolver'] : [], ['react-patterns', 'react-testing']],
    ['framework:vue', dep('vue'), [], ['vue-patterns']],
    ['framework:django', /\bdjango\b/i.test(text), [], ['django-patterns', 'django-tdd']],
    ['framework:fastapi', /\bfastapi\b/i.test(text), [], ['fastapi-patterns']],
    ['capability:database', dirHas('migrations', 'Migrations', 'alembic', 'prisma', 'drizzle', path.join('db', 'migrate'), path.join('supabase', 'migrations'))
      || dep('pg') || dep('postgres') || dep('@supabase/supabase-js')
      || /prisma|typeorm|sequelize|knex|drizzle|sqlalchemy|psycopg|alembic|EntityFramework/i.test(text), ['database-reviewer'], ['database-migrations']],
    ['capability:security', /passport|jsonwebtoken|next-auth|"@auth\/|bcrypt|argon2|clerk|firebase-admin|pyjwt|python-jose|authlib|allauth|JwtBearer|AspNetCore\.Identity|devise/i.test(text), ['security-reviewer'], ['security-review']],
  ];
  return pick.filter(p => p[1]).map(([component, , agents, skills]) => ({ component, agents, skills }));
})();

// ── Canonical commands. Step 1 knew WHICH manifest exists and never opened it: the
// `AGENTS.md` came out with "_(como rodar teste e build)_" for the human to fill in,
// while `scripts` is one `JSON.parse` away. Reading a manifest is FACT, not judgment —
// it belongs to the script (invariant 4 protects what requires knowing the project,
// not what is written on disk).
//
// Why this matters more than it seems: an agent that guesses the command runs `npm i`
// in a pnpm project and dirties the lockfile. The manager comes from the LOCKFILE, never from a guess.
//
// Every line carries its ORIGIN. That is what keeps the block from aging silently when
// the manifest changes: the source can be checked without leaving the file.
const readJSON = (p) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } };
const inRoot = (n) => fs.existsSync(path.join(ROOT, n));
const COMMANDS = [];
const put = (label, command, origin) => {
  if (command && !COMMANDS.some(c => c.rotulo === label)) COMMANDS.push({ rotulo: label, comando: command, origem: origin });
};

(function detectCommands() {
  // Node: the manager comes from the LOCKFILE. `<pm> install` and `<pm> run <script>` are
  // valid in all four, so one form serves them all — fewer special cases.
  const pkg = readJSON(path.join(ROOT, 'package.json'));
  if (pkg) {
    const pm = inRoot('pnpm-lock.yaml') ? 'pnpm'
      : inRoot('yarn.lock') ? 'yarn'
      : (inRoot('bun.lockb') || inRoot('bun.lock')) ? 'bun'
      : 'npm';
    const lock = pm === 'pnpm' ? 'pnpm-lock.yaml' : pm === 'yarn' ? 'yarn.lock'
      : pm === 'bun' ? 'bun.lock*'
      : inRoot('package-lock.json') ? 'package-lock.json' : 'no lockfile — npm is the default';
    put('Instalar', pm + ' install', lock);
    const s = (pkg.scripts && typeof pkg.scripts === 'object') ? pkg.scripts : {};
    for (const [label, names] of [
      ['Lint', ['lint']], ['Typecheck', ['typecheck', 'type-check', 'tsc']],
      ['Testar', ['test']], ['Build', ['build']], ['Rodar', ['dev', 'start']],
    ]) {
      const found = names.find(n => typeof s[n] === 'string');
      if (found) put(label, pm + ' run ' + found, 'package.json > scripts.' + found);
    }
  }

  // Python: pytest.ini / tox.ini / [tool.pytest] in pyproject are an explicit declaration
  // that the suite is pytest. Without one of those, do not invent the runner.
  const pyproj = inRoot('pyproject.toml');
  let pyprojTxt = '';
  if (pyproj) { try { pyprojTxt = fs.readFileSync(path.join(ROOT, 'pyproject.toml'), 'utf8'); } catch {} }
  if (inRoot('pytest.ini')) put('Testar', 'pytest', 'pytest.ini');
  else if (inRoot('tox.ini')) put('Testar', 'pytest', 'tox.ini');
  else if (/\[tool\.pytest/.test(pyprojTxt)) put('Testar', 'pytest', 'pyproject.toml > [tool.pytest]');
  if (inRoot('requirements.txt')) put('Instalar', 'pip install -r requirements.txt', 'requirements.txt');
  else if (pyproj) put('Instalar', 'pip install -e .', 'pyproject.toml');

  if (inRoot('go.mod')) { put('Testar', 'go test ./...', 'go.mod'); put('Build', 'go build ./...', 'go.mod'); }
  if (inRoot('Cargo.toml')) { put('Testar', 'cargo test', 'Cargo.toml'); put('Build', 'cargo build', 'Cargo.toml'); }
  if (inRoot('pubspec.yaml')) { put('Instalar', 'flutter pub get', 'pubspec.yaml'); put('Testar', 'flutter test', 'pubspec.yaml'); }

  // .NET: the marker is usually in a subdirectory — step 1 already scanned for it.
  if ([...stacks.values()].some(t => t.has('.NET/C#'))) {
    put('Testar', 'dotnet test', '*.csproj / *.sln'); put('Build', 'dotnet build', '*.csproj / *.sln');
  }

  // Makefile last: it only fills what nobody filled before. `^target:` at column zero
  // is what tells a target from a variable and from a recipe line.
  if (inRoot('Makefile')) {
    let mk = ''; try { mk = fs.readFileSync(path.join(ROOT, 'Makefile'), 'utf8'); } catch {}
    for (const [label, target] of [['Testar', 'test'], ['Build', 'build'], ['Lint', 'lint'], ['Instalar', 'install']])
      if (new RegExp('^' + target + '[ \\t]*:(?!=)', 'm').test(mk)) put(label, 'make ' + target, 'Makefile');
  }
})();

// ── git reads shared by --worktrees and the --status --curto reminder (US-147). Read-only: --no-optional-locks keeps
//     a plain read from rewriting an index. null = git said no (or is not there).
const gitRead = (cwd, ...args) => { try { return execFileSync('git', ['--no-optional-locks', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
// allow-list: what survives inside double quotes in bash, PowerShell and cmd (no $ ` % ! \ or curly quotes)
const QUOTABLE = /^[\p{L}\p{M}\p{N} _.\/:@+,=~()'&-]+$/u;
// Every worktree as an object (the main one first); undefined = not a git repository. -z keeps a newline inside a path
// in one field; git < 2.36 has no -z.
const worktreeList = () => {
  const list = gitRead(ROOT, 'worktree', 'list', '--porcelain', '-z') ?? gitRead(ROOT, 'worktree', 'list', '--porcelain')?.replace(/\r?\n/g, '\0');
  if (list === undefined || list === null) return undefined;
  return list.split('\0\0').filter(b => b.trim()).map(b => Object.fromEntries(
    b.split('\0').filter(Boolean).map(l => { const [k, ...v] = l.split(' '); return [k, v.join(' ')]; })));
};
// Branches already merged into the main worktree's branch, safe to name in a `git branch -d`: not the current one, not the
// main one, not one a live worktree has checked out, no name the shell interprets. Squash-merge shows up as not merged.
const mergedBranches = (wts) => {
  const main = wts[0];
  if (!main || !main.branch) return [];
  const live = new Set(wts.map(w => w.branch).filter(Boolean));
  const cur = (gitRead(ROOT, 'branch', '--show-current') || '').trim();
  if (cur) live.add('refs/heads/' + cur);
  const out = gitRead(ROOT, 'branch', '--merged', main.branch, '--format=%(refname)');
  if (out === null) return [];
  return out.split(/\r?\n/).filter(r => r.startsWith('refs/heads/') && !live.has(r)).map(r => r.slice(11)).filter(n => QUOTABLE.test(n));
};

// US-144: what is behind in the base, shared by --status and the panel. `maisNova` is the stamp when the base was
// written by a NEWER marvin than this one (never "stale", US-30); `why` lists the reasons it is stale. Pure read.
const staleBase = () => {
  const stamp = stampOf();
  const maisNova = stamp && stamp.ultima && cmpVer(stamp.ultima, SELF_VERSION) > 0 ? stamp : null;
  const pl = (n, one, many) => n + ' ' + (n === 1 ? one : many);
  const why = [];
  if (SELF_VERSION !== '?' && stamp && stamp.ultima && cmpVer(stamp.ultima, SELF_VERSION) < 0) why.push('Marvin ' + SELF_VERSION + ' > base ' + stamp.ultima);
  let rec = ''; try { rec = fs.readFileSync(RECORD, 'utf8'); } catch {}
  const usa = (f) => new RegExp('^\\|\\s*' + f + '\\s*\\|\\s*sim\\s*\\|', 'mi').test(rec);
  // Same gate as the installer (US-60): record says `sim`, catalog on the machine; a name the catalog lacks is not "missing".
  // US-136: on demand (the default) nothing is expected to be copied, so nothing is "missing".
  if (TOOLS.includes('claude') && usa('ecc') && ECC_ALL && fs.existsSync(path.join(ECC_ROOT, 'agents'))) {
    const lacks = (kind, ids, ext) => ids.filter(id => !ECC_OUT.has(id) && fs.existsSync(path.join(ECC_ROOT, kind, id + ext)) && !fs.existsSync(path.join(ROOT, '.claude', kind, id + ext))).length;
    const na = lacks('agents', [...new Set(ECC_PLAN.flatMap(c => c.agents))], '.md'), ns = lacks('skills', [...new Set(ECC_PLAN.flatMap(c => c.skills))], '');
    if (na) why.push(pl(na, 'agente do ECC faltando', 'agentes do ECC faltando'));
    if (ns) why.push(pl(ns, 'skill do ECC faltando', 'skills do ECC faltando'));
  }
  const nu = pendingUpdates(GRAPHIFY || usa('graphify'), usa('ponytail'), usa('playwright'), COMMANDS, usa('impeccable'), usa('watch')).length;
  if (nu) why.push(pl(nu, 'seção nova', 'seções novas'));
  return { maisNova, why };
};

// ── --status. The dashboard the graph organization made possible: every node has a state
// in the frontmatter and a dated Rumo, so the project state is a READ. It is the command
// you run when opening a session, and where the ruler catches things before they become a
// problem. It exists because a real project's note reached nine report sections and 52 KB
// without anyone running --check: measuring on demand is not enough; it has to be on the path.
//
//   --curto   only what the session hook needs (≤ 200 tk): active USs and warnings. ALWAYS exits 0
//             — in a hook, exit != 0 becomes a visible error and takes the session down.
//   --html    writes .marvin/.status/index.html and appends a line to historico.jsonl —
//             the only form of --status that writes, and only that. The text is a photo;
//             "measurement" is a film: without the series nobody can answer "did the fixed
//             context grow since the release?".
if (hasFlag('--status')) {
  const SHORT = hasFlag('--curto'), HTML = hasFlag('--html');
  if (!SHORT) log('\x1b[1mstatus\x1b[0m — ' + (HTML ? 'writes .marvin/.status/ only' : 'read-only') + '\n');
  if (OLD_LAYOUT) { if (!SHORT) warn('old layout — --status reads Planejamento/<Epic>/<Feature>/<US>/Sobre.md. Run `marvin --migrar` first.'); process.exit(SHORT ? 0 : 1); }
  const st = computeStatus();
  printStatus(st, SHORT);
  // US-147: the residue reminder, one line, only the hook. Just `worktree list` and `branch --merged` (no `git status` per
  // worktree); a git failure or a folder outside a repository is silence. Reads only.
  if (SHORT && fs.existsSync(DOCS)) {
    const wts = worktreeList();
    if (wts && wts.length) {
      const nWt = wts.length - 1, nMerged = mergedBranches(wts).length;
      if (nWt >= WORKTREES_REMINDER_CEILING || nMerged >= MERGED_REMINDER_CEILING)
        log(`  ${nWt} worktree(s) fora da principal e ${nMerged} ramo(s) já juntado(s) — limpe com: marvin --worktrees`);
    }
  }
  if (Object.keys(trackFlag).length && !SHORT) warn('--track/--untrack in --status holds for this run only — run marvin --track=' + Object.keys(trackFlag).join(',') + ' (or --untrack=) without --status to record it');
  // The session opened at a path with no junction (worktree, fresh clone, moved folder):
  // everything the agent writes to memory lands in a real directory and never reaches the
  // repository. Warned here because it is the only place that runs in EVERY session; --check is on demand.
  if (fs.existsSync(DOCS) && !isJunction(MEM))
    log('  ! memória DESLIGADA deste repositório' + (WORKTREE ? ' (git worktree)' : '') + ' — rode `marvin` daqui antes de escrever qualquer nota; `marvin --check` explica');
  // US-62: the owner never runs `marvin` by hand — the session hook is the only place a stale base is
  // noticed. ONE line, only when something is behind (the hook has a budget); pure read, writes nothing.
  // A base NEWER than this marvin is never "stale" (US-30): it keeps its own line, asking to update the marvin.
  {
    const { maisNova, why } = staleBase();
    if (maisNova)
      log('  ! base montada com marvin ' + (maisNova.montado || '?') + ', última passada ' + maisNova.ultima + ' — este é ' + SELF_VERSION + ' (mais velho): atualize o marvin (npm i -g marvin-kb@latest)');
    if (why.length) warn('base desatualizada (' + why.join('; ') + ') — o /retomar sincroniza');
  }
  if (HTML) { if (!SHORT) log(''); writeStatusHtml(st, SHORT); }
  if (!SHORT) log('\n' + (st.problemas ? `\x1b[33m${st.problemas} thing(s) to fix\x1b[0m` : '\x1b[32mall consistent\x1b[0m') + '\n');
  process.exit(SHORT ? 0 : st.problemas ? 1 : 0);
}

// ── --higiene (US-148): read-only gate. Fails (exit 1) only for the closed list in st.portao (five reasons about the note),
//     one line per finding `<file>:<line>: <reason> — <fix>`, and ALWAYS ends with the stable mark `marvin higiene: N problema(s)`
//     (the pre-push of the US-150 matches it). Old layout and no .marvin: a short warning, exit 0 (unlike --status).
if (hasFlag('--higiene')) {
  const mark = (n) => log(`marvin higiene: ${n} problema(s)`);
  if (OLD_LAYOUT) { warn('layout antigo — o --higiene lê Planejamento/<Epic>/<Feature>/<US>/Sobre.md. Rode `marvin --migrar` antes.'); mark(0); process.exit(0); }
  if (!fs.existsSync(DOCS)) { warn('sem .marvin neste repositório — nada a conferir.'); mark(0); process.exit(0); }
  const { portao } = computeStatus();
  for (const p of portao) log(`${p.arq}:${p.linha}: ${p.motivo} — ${p.conserto}`);
  mark(portao.length);
  process.exit(portao.length ? 1 : 0);
}

// ── --painel (US-144): a local, read-only web view of computeStatus. Nothing below writes: no fsw, no exec, no fs write.
//    The data is a projection of the same state --status prints, plus who is working, read from this project's Claude
//    Code records (US-158, see activityReader); the server only answers GET/HEAD on 127.0.0.1.
const sha1 = (s) => createHash('sha1').update(s).digest('hex');
const inside = (base, p) => { const r = path.relative(base, p); return r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r); };
const realOf = (p) => { try { return fs.realpathSync.native(p); } catch { return null; } };
// Lexically inside ROOT and, following links and junctions, inside its real path. Outside lexically: not even a stat.
const insideProject = (p) => {
  const abs = path.resolve(p);
  if (!inside(ROOT, abs)) return false;
  for (let q = abs; ; q = path.dirname(q)) {
    const real = realOf(q);
    if (real) return inside(realOf(ROOT) || ROOT, real);
    if (path.dirname(q) === q) return false;
  }
};
// Alert texts and graph labels carry paths (core.hooksPath, a pointer href): the project becomes `.`, the home `~`.
// Case is ignored on every system: the role column of a note arrives lowercased.
// The rules are built on the first call only: realOf touches the disk, and one state scrubs thousands of strings.
let scrubRules;
const scrub = (text) => (scrubRules ||= [[ROOT, '.'], [os.homedir(), '~']].flatMap(([dir, mark]) => [dir, realOf(dir)].filter(Boolean).map(d =>
  [new RegExp(d.split(/[\\/]+/).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\\\/]+') + '(?![\\w-])', 'gi'), mark])))
  .reduce((t, [re, mark]) => t.replace(re, () => mark), String(text));
const cut = (text, max) => text.length > max ? text.slice(0, max - 1) + '…' : text;
// A path from a note or from the graph: relative to ROOT, or only the file name when it points outside.
const relSafe = (f) => {
  const s = String(f), abs = path.resolve(ROOT, s);
  const foreign = !path.isAbsolute(s) && /^[A-Za-z]:|^[\\/]{2}/.test(s);
  return foreign || !inside(ROOT, abs) ? path.posix.basename(s.replace(/\\/g, '/')) : path.relative(ROOT, abs).replace(/\\/g, '/');
};
const chaveOf = (arq) => path.relative(path.join(DOCS, 'Planejamento'), path.dirname(arq)).replace(/\\/g, '/');
const countByState = (nodes) => {
  const c = Object.fromEntries([...US_STATES, 'invalida'].map(s => [s, 0]));
  for (const n of nodes) c[US_STATES.includes(n.estado) ? n.estado : 'invalida']++;
  return { ...c, total: nodes.length };
};
const pctOf = (c) => c.total - c.cancelada > 0 ? Math.round(100 * c.concluida / (c.total - c.cancelada)) : 0;
// Pure projection of computeStatus into the /api/estado contract (without `versao`, which belongs to the server).
const panelState = (st, { completo, git, base, equipe }) => {
  const tree = new Map(st.arvore.map(n => [path.resolve(n.arq), n]));
  const upsOf = new Map();   // once per note; a cycle in `pai:` stops at the repeated one
  const ancestors = (arq) => {
    const key = path.resolve(arq);
    if (!upsOf.has(key)) { const seen = new Set([tree.get(key)]); for (let n = tree.get(key); n && n.pai;) { n = tree.get(path.resolve(n.pai)); if (!n || seen.has(n)) break; seen.add(n); } upsOf.set(key, [...seen].slice(1)); }
    return upsOf.get(key);
  };
  const usNodes = st.nodes.filter(n => n.tipo === 'us');
  const byArq = new Map(usNodes.map(n => [path.resolve(n.arq), n]));
  const ordered = [...US_STATES.flatMap(s => st.roadmap[s].map(r => byArq.get(path.resolve(r.arq)))), ...usNodes.filter(n => !US_STATES.includes(n.estado))];
  const ilhaOf = new Map(st.ilhas.ilhas.flatMap(i => i.us.map(u => [path.resolve(u.arq), i.nome])));
  const nextOf = new Map(st.ativas.map(a => [path.resolve(a.arq), a.proximo]));
  const count = new Map(), stalled = new Set();
  for (const a of st.alertas) for (const p of a.nos.map(x => path.resolve(x))) { count.set(p, (count.get(p) || 0) + 1); if (a.tipo === 'parada') stalled.add(p); }
  const byId = new Map();   // the first node of an id wins, as in panelUs
  for (const n of usNodes) if (n.id && !byId.has(n.id)) byId.set(n.id, n);
  const paused = new Map(st.pausadas.map(p => [path.resolve(p.arq), p.idade]));
  const core = new Set(st.ilhas.nucleo);
  const said = (t) => t ? scrub(t) : null;   // free text of a note
  const us = ordered.map(n => {
    const arq = path.resolve(n.arq), up = ancestors(arq), rumo = tree.get(arq)?.rumo;
    const of = (tipo) => { const p = up.find(x => x.tipo === tipo); return p ? chaveOf(p.arq) : null; };
    const stage = n.etapas.find(e => e.estado !== 'feito' && e.estado !== 'reprovado');
    const queued = n.estado === 'ativa' || n.estado === 'refinada', open = queued || n.estado === 'pausada' || n.estado === 'anotada';
    const junto = !queued ? null : !n.tocados.length ? 'sem-codigo' : ilhaOf.has(arq) ? 'ilha' : 'nucleo';
    const age = paused.get(arq);
    return { chave: chaveOf(n.arq), id: n.id, titulo: said(n.titulo), estado: n.estado, espera: said(n.espera), epico: of('epic'), feature: of('feature'), ilha: ilhaOf.get(arq) || null,
      etapas: n.etapas.map(e => ({ etapa: scrub(e.nome), papel: scrub(e.papel), modelo: scrub(e.modelo), estado: e.estado })),
      etapaAtual: stage ? { etapa: scrub(stage.nome), papel: scrub(stage.papel) } : null, rumo: rumo ? { ...rumo, texto: scrub(rumo.texto) } : null, proximo: said(nextOf.get(arq)),
      parada: stalled.has(arq), comEvidencia: n.comEvidencia, perguntas: n.perguntas.length, alertas: count.get(arq) || 0, caminho: relSafe(n.arq),
      perguntasTexto: open ? n.perguntas.slice(0, 10).map(q => cut(scrub(q), 1000)) : [],
      depende: [...new Set(n.depende.map(id => byId.get(id)).filter(d => d && d !== n).map(d => chaveOf(d.arq)))],
      pausadaHa: Number.isFinite(age) ? Math.max(0, age) : null,
      junto, nucleo: junto ? n.tocados.filter(f => core.has(f)).map(relSafe) : [] };
  });
  const below = (e) => usNodes.filter(n => ancestors(n.arq).includes(e));
  const group = (e) => { const contagem = countByState(below(e)); return { chave: chaveOf(e.arq), titulo: said(e.titulo), estado: e.estado, caminho: relSafe(e.arq), contagem, pct: pctOf(contagem) }; };
  const epicos = st.arvore.filter(n => n.tipo === 'epic').map(e => ({ ...group(e), features: st.arvore.filter(f => f.tipo === 'feature' && ancestors(f.arq).includes(e)).map(group) }));
  const keys = new Map(usNodes.map(n => [path.resolve(n.arq), chaveOf(n.arq)]));
  const alertas = st.alertas.map(a => ({ tipo: a.tipo, nivel: a.nivel, us: a.nos.map(x => keys.get(path.resolve(x))).filter(Boolean), texto: scrub(a.texto), dica: null }));
  if (base && base.why.length) alertas.push({ tipo: 'base-desatualizada', nivel: 'aviso', us: [], texto: scrub('Base desatualizada (' + base.why.join('; ') + '): o /retomar sincroniza'), dica: null });
  const g = st.grafo;
  const grafo = !completo ? null : g && st.impacto
    ? { situacao: 'ok', nos: g.nos, docs: g.docs, extraidoEm: g.mtime, idade: g.idade, velho: st.grafoAlerta ? st.grafoAlerta.velho : null }
    : { situacao: g ? 'ilegivel' : 'sem-grafo', nos: null, docs: null, extraidoEm: null, idade: null, velho: null };
  return { completo, projeto: path.basename(ROOT), marvin: SELF_VERSION, git, release: st.release, contagem: countByState(usNodes), us, epicos, equipe,
    ilhas: st.ilhas.ilhas.map(i => ({ nome: i.nome, arquivo: relSafe(i.arquivo), ativa: i.ativa, us: i.us.map(u => keys.get(path.resolve(u.arq))).filter(Boolean) })),
    nucleo: st.ilhas.nucleo.map(relSafe), alertas, grafo,
    contexto: { total: st.contexto.total, teto: FIXED_TK_CEILING, linhas: st.contexto.linhas.map(l => ({ nome: l.nome, tk: l.tk })) } };
};

// ── Markdown to HTML, for the US page. Every piece of text is escaped before it enters the output, so the only tags are
//    the ones written here. Links are an allow list on the raw target: http(s), or a .md of the served index.
const escHtml = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// The emphasis patterns are quadratic: a block above the ceiling is only escaped, so one odd note cannot hold the server.
const mdEmphasis = (s) => s.length > 20000 ? escHtml(s) : escHtml(s)
  .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
  .replace(/(?<![\w*])\*(?=[^\s*])([^*]*?[^\s*])\*(?![\w*])/g, '<em>$1</em>')
  .replace(/(?<!\w)_(?=[^\s_])([\s\S]*?[^\s_])_(?!\w)/g, '<em>$1</em>')
  .replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>');
// `links` = { md: Set|Map of ROOT-relative paths the server serves, us: Map path → chave }. null = not a link.
const mdLink = (target, origin, links) => {
  if (/[\x00-\x20\x7f"<>\\]/.test(target)) return null;
  if (/^https?:\/\//i.test(target)) return 'href="' + escHtml(target) + '" target="_blank" rel="noopener noreferrer"';
  let t = target.split('#')[0]; try { t = decodeURIComponent(t); } catch { return null; }
  if (!/\.md$/i.test(t) || /^\/|:/.test(t)) return null;
  const rel = path.posix.join(path.posix.dirname(origin), t);
  if (links.us.has(rel)) return 'href="#/us/' + escHtml(encodeURIComponent(links.us.get(rel))) + '"';
  return links.md.has(rel) ? 'href="/api/arquivo?caminho=' + escHtml(encodeURIComponent(rel)) + '" target="_blank" rel="noopener noreferrer"' : null;
};
const mdInline = (raw, origin, links) => {
  const kept = [], hold = (html) => '\0' + (kept.push(html) - 1) + '\0';   // NUL never comes from the input (stripped)
  let s = raw.replace(/(`+)((?:(?!\1)[\s\S])+?)\1/g, (_, t, code) => hold('<code>' + escHtml(code) + '</code>'));
  s = s.replace(/!?\[((?:[^[\]]|\[[^[\]]*\])*)\]\(((?:[^()]|\([^()]*\))*)\)/g, (_, label, target) => {
    const attrs = mdLink(target, origin, links);
    return attrs ? hold('<a ' + attrs + '>' + mdEmphasis(label) + '</a>') : label;
  });
  s = mdEmphasis(s);
  while (/\0\d+\0/.test(s)) s = s.replace(/\0(\d+)\0/g, (_, n) => kept[+n]);
  return s;
};
const mdToHtml = (text, origin, links) => {
  const lines = String(text).replace(/\0/g, '').replace(/<!--[\s\S]*?(?:-->|(?![\s\S]))/g, '').split(/\r?\n/);
  const inline = (s) => mdInline(s, origin, links);
  const FENCE = /^[ \t]*(`{3,}|~{3,})/, ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])[ \t]+(.*)$/, BLOCK = /^[ \t]*(`{3,}|~{3,}|#{1,6}[ \t]|\||([-*+]|\d{1,9}[.)])[ \t])/;
  let out = '', i = 0;
  while (i < lines.length) {
    const line = lines[i], fence = line.match(FENCE), head = line.match(/^(#{1,6})[ \t]+(.*)$/);
    if (!line.trim()) { i++; continue; }
    if (fence) {
      const code = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(fence[1]); i++) code.push(lines[i]);
      i++; out += '<pre><code>' + escHtml(code.join('\n')) + '</code></pre>';
    } else if (head) {
      const tag = head[1].length > 3 ? 'h4' : 'h3';
      out += `<${tag}>${inline(head[2])}</${tag}>`; i++;
    } else if (/^[ \t]*\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^[ \t]*\|/.test(lines[i])) rows.push(lines[i++].trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|')));
      const headed = rows.length > 1 && rows[1].every(c => /^:?-+:?$/.test(c));
      const tr = (cells, tag) => '<tr>' + cells.map(c => `<${tag}>${inline(c)}</${tag}>`).join('') + '</tr>';
      out += '<table>' + (headed ? '<thead>' + tr(rows[0], 'th') + '</thead>' : '') + '<tbody>' + rows.slice(headed ? 2 : 0).map(r => tr(r, 'td')).join('') + '</tbody></table>';
    } else if (ITEM.test(line)) {
      const items = [];
      for (; i < lines.length; i++) {
        const m = lines[i].match(ITEM);
        if (m) items.push({ deep: m[1].length >= 2, tag: /\d/.test(m[2]) ? 'ol' : 'ul', text: m[3] });
        else if (/^[ \t]+\S/.test(lines[i]) && !FENCE.test(lines[i])) items[items.length - 1].text += '\n' + lines[i].trim();
        else if (lines[i].trim() || !ITEM.test(lines[i + 1] || '')) break;
      }
      const li = (text) => { const box = text.match(/^\[([ xX])\][ \t]+([\s\S]*)$/); return box ? '<input type="checkbox" disabled' + (box[1] === ' ' ? '' : ' checked') + '> ' + inline(box[2]) : inline(text); };
      let top = null, sub = null;
      for (const it of items) {
        if (it.deep && top) { if (!sub) out += `<${sub = it.tag}>`; out += '<li>' + li(it.text) + '</li>'; continue; }
        if (sub) { out += `</${sub}>`; sub = null; }
        if (top) out += '</li>';
        if (top !== it.tag) { if (top) out += `</${top}>`; out += `<${top = it.tag}>`; }
        out += '<li>' + li(it.text);
      }
      out += (sub ? `</${sub}>` : '') + `</li></${top}>`;
    } else {
      const para = [line];
      for (i++; i < lines.length && lines[i].trim() && !BLOCK.test(lines[i]); i++) para.push(lines[i]);
      out += '<p>' + inline(para.join('\n')) + '</p>';
    }
  }
  return out;
};
// The parts of a US file: the bold labels before the first `##` (keys `*Label`) and the `##` sections. A `##` inside a
// code fence is not a section.
const usSections = (txt) => {
  const out = new Map();
  let key = '', fence = null;
  for (const line of txt.replace(/^---\r?\n[\s\S]*?\r?\n---/, '').replace(/<!--[\s\S]*?(?:-->|(?![\s\S]))/g, '').split(/\r?\n/)) {
    const mark = line.match(/^[ \t]*(`{3,}|~{3,})/);
    let m;
    if (mark) fence = !fence ? mark[1] : line.trim().startsWith(fence) ? null : fence;
    else if (!fence && (m = line.match(/^##[ \t]+(.+?)[ \t]*$/))) { out.set(key = m[1], []); continue; }
    else if (!fence && (!key || key[0] === '*') && (m = line.match(/^\*\*([^*\n]+):\*\*[ \t]*(.*)$/))) { out.set(key = '*' + m[1], [m[2]]); continue; }
    if (key) out.get(key).push(line);
  }
  return out;
};
// The graph around the *Código tocado*: what usImpact says, as the *Impacto* section of --us does.
const panelImpact = (st, card, grafo, cards) => {
  const none = (situacao) => ({ situacao, idade: grafo ? grafo.idade : null, velho: grafo ? grafo.velho : null, tocados: [], dependentes: [], outrasUs: [] });
  if (!grafo) return none('calculando');
  if (grafo.situacao !== 'ok') return none(grafo.situacao);
  const { graph, all } = st.impacto;
  const id = [...all.keys()].find(k => all.get(k).no.source_file === card.caminho);
  const imp = id && usImpact(graph, all, id);
  if (!imp || !imp.tocados.length) return none('sem-mapa');
  const node = (nid) => { const n = graph.nos.get(nid) || {}; return { rotulo: scrub(n.label || nid), arquivo: n.source_file ? scrub(relSafe(n.source_file)) : null, linha: n.source_location || null }; };
  const outrasUs = imp.outras.map(o => { const c = cards.get(o.us.source_file); return c && { chave: c.chave, id: c.id, titulo: c.titulo, estado: c.estado, comum: o.comum.length }; }).filter(Boolean).sort((a, b) => b.comum - a.comum);
  return { ...none('ok'), tocados: imp.tocados.map(node), dependentes: imp.dependentes.map(([nid, nivel]) => ({ ...node(nid), nivel })), outrasUs };
};
// Pure projection for /api/us. `data` is the panelState output; `texto` is the US file, already read by the server.
const panelUs = (st, chave, { data, texto, links }) => {
  const card = data.us.find(u => u.chave === chave);
  const node = st.nodes.find(n => n.tipo === 'us' && chaveOf(n.arq) === chave);
  const sec = usSections(texto);
  const body = (k) => scrub((sec.get(k) || []).join('\n'));
  const html = (k) => body(k).replace(/_\([^)]*\)_/g, '').trim() ? mdToHtml(body(k), card.caminho, links) : null;
  const byId = new Map();
  for (const n of st.nodes) if (n.tipo === 'us' && n.id && !byId.has(n.id)) byId.set(n.id, n);
  return { us: card, porqueHtml: html('*Por quê'), prontoHtml: html('*Pronto quando'), timeHtml: html('Time'), rumoHtml: html('Rumo'),
    evidenciaHtml: node.comEvidencia ? mdToHtml(body('Evidência'), card.caminho, links) : null, perguntas: node.perguntas.map(q => scrub(q)),
    dependeDe: node.depende.map(id => { const d = byId.get(id); return { id, chave: d ? chaveOf(d.arq) : null, estado: d ? d.estado : null }; }),
    // Outside the project: no stat at all (insideProject is lexical first), so `existe` never answers about a file not ours.
    codigo: node.tocados.map(f => ({ caminho: relSafe(f), existe: insideProject(path.resolve(ROOT, f)) && fs.existsSync(path.resolve(ROOT, f)) })),
    vizinhanca: panelImpact(st, card, data.grafo, new Map(data.us.map(u => [u.caminho, u]))) };
};

// ── Files the panel watches and serves. Same exclusions as docsGraph (dot names cover `.status/`, so the hook's
//    --status --html does not trigger a recompute).
const panelFiles = () => {
  const out = [];
  (function walk(d, depth = 0) {
    if (depth > 8) return;
    let entries; try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name.startsWith('.') || e.name === '99_Backup' || e.name === 'historico') continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.name.endsWith('.md')) out.push(p);
    }
  })(DOCS);
  return out;
};
// /api/arquivo serves only what is EXACTLY a key here: the .md of Planejamento/, Contexto/ and Releases/.
const panelIndex = () => new Map(panelFiles().filter(p => /^(Planejamento|Contexto|Releases)[\\/]/.test(path.relative(DOCS, p)))
  .map(p => [path.relative(ROOT, p).replace(/\\/g, '/'), p]));
// A symlink .md must still land inside the same folder of the base, inside the project.
const panelAllowed = (abs) => {
  const real = realOf(abs), folder = realOf(path.join(DOCS, path.relative(DOCS, abs).split(path.sep)[0]));
  return !!real && !!folder && /\.md$/i.test(real) && inside(folder, real) && insideProject(abs);
};
// US-151: who is in this project, for the panel. Read only; any failure is an empty list, never an exception.
const ownAgents = () => {
  try { return fs.readdirSync(path.join(ROOT, '.claude', 'agents')).filter(f => f.endsWith('.md') && f !== 'README.md').map(f => f.slice(0, -3)); } catch { return []; }
};
// A folder that is a link or junction could point anywhere.
const realFolder = (p) => { try { return fs.lstatSync(p).isDirectory() && insideProject(p); } catch { return false; } };
const MARVIN_COMMANDS = ['retomar', 'us', 'fechar', 'refinar', 'continuar'];
// Commands and skills of the project, sorted as the screen shows them. Only real files and folders, inside the project.
const skillList = () => {
  const out = [];
  const stat = (p) => { try { return fs.lstatSync(p); } catch { return null; } };
  const entries = (kind) => {
    const folder = path.join(ROOT, '.claude', kind);
    return realFolder(folder) ? fs.readdirSync(folder).map(f => [f, path.join(folder, f)]) : [];
  };
  const add = (nome, tipo, file) => {
    const s = stat(file);
    if (s?.isFile() && /^[a-z0-9][a-z0-9._-]{0,63}$/i.test(nome) && !/^readme$/i.test(nome))
      out.push({ nome, tipo, origem: tipo === 'comando' && MARVIN_COMMANDS.includes(nome) ? 'marvin' : 'projeto', file, size: s.size });
  };
  try {
    for (const [f, p] of entries('commands')) if (f.endsWith('.md')) add(f.slice(0, -3), 'comando', p);
    for (const [f, p] of entries('skills')) if (stat(p)?.isDirectory()) add(f, 'skill', path.join(p, 'SKILL.md'));
  } catch { return []; }
  return out.sort((a, b) => (a.origem === 'marvin' ? 0 : 1) - (b.origem === 'marvin' ? 0 : 1) || a.nome.localeCompare(b.nome));
};
// The tables of a note: each a list of rows of clean cells, the separator row left out. Above 256 KB, or outside what the
// panel serves: none.
const mdTables = (file) => {
  try {
    if (!panelAllowed(file) || fs.statSync(file).size > 256 * 1024) return [];
    const tables = [[]];
    for (const line of readText(file).split(/\r?\n/)) {
      if (!/^[ \t]*\|/.test(line)) { if (tables.at(-1).length) tables.push([]); continue; }
      const cells = line.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map(c => c.replace(/`|\*\*/g, '').replace(/\\\|/g, '|').trim());
      if (!cells.every(c => /^:?-+:?$/.test(c))) tables.at(-1).push(cells);
    }
    return tables.filter(t => t.length);
  } catch { return []; }
};
const lowerCells = (row) => row.map(c => c.toLowerCase());
// The first table of Contexto/Equipe.md with the columns "Papel" and "Dono de"; columns are found by name.
const teamRoles = () => {
  for (const [head, ...rows] of mdTables(path.join(DOCS, 'Contexto', 'Equipe.md'))) {
    const names = lowerCells(head);
    const at = { papel: names.indexOf('papel'), cuida: names.indexOf('dono de'), quando: names.indexOf('quando entra'), naoFaz: names.indexOf('o que não faz'),
      partida: names.findIndex(c => c.startsWith('partida')) };
    if (at.papel < 0 || at.cuida < 0) continue;
    const cell = (row, k) => scrub(row[at[k]] || '').slice(0, 300);
    return rows.map(r => ({ papel: cell(r, 'papel').toLowerCase(), cuida: cell(r, 'cuida'), quando: cell(r, 'quando'), naoFaz: cell(r, 'naoFaz'), partida: cell(r, 'partida') }))
      .filter(r => r.papel === 'sessão principal' || /^[a-z0-9][a-z0-9-]{0,39}$/.test(r.papel)).slice(0, 30);
  }
  return [];
};
const frontmatter = (text) => (text.replace(/^\uFEFF/, '').match(/^---\r?\n([\s\S]*?)\r?\n---/) || [])[1] || '';
const skillDescription = (skill) => {
  if (skill.size > 256 * 1024) return null;
  const fm = frontmatter(readText(skill.file));
  const text = ((fm.match(/^description:[ \t]*(.*)$/m) || [])[1] || '').trim().replace(/^["']+|["']+$/g, '');
  return !text || /^[>|][+-]?$/.test(text) ? null : cut(scrub(text), 200);
};
const EFFORT_PT = new Map([['low', 'baixo'], ['medium', 'médio'], ['high', 'alto'], ['xhigh', 'xhigh'], ['max', 'max']]);
// What an agent file declares. No `tools:` line, or "*", means every tool, Skill included; `disallowedTools` takes it away.
const agentCard = (nome) => {
  const file = path.join(ROOT, '.claude', 'agents', nome + '.md');
  let fm = '';
  try { const s = fs.lstatSync(file); if (s.isFile() && s.size <= 256 * 1024) fm = frontmatter(readText(file)); } catch {}
  const value = (key) => ((fm.match(new RegExp('^' + key + ':[ \\t]*(.*)$', 'm')) || [])[1] || '').replace(/[ \t]+#.*$/, '').trim().replace(/^["']+|["']+$/g, '');
  const listOf = (key) => { const m = fm.match(new RegExp('^' + key + ':(.*(?:\\r?\\n[ \\t]*-[ \\t].*)*)', 'm')); return m ? m[1].replace(/#.*$/gm, '') : null; };
  const model = value('model'), tools = listOf('tools'), names = (t) => /(?<![\w-])Skill(?![\w-])/.test(t);
  const allowed = tools === null || names(tools) || tools.split(/[\s,[\]]+/).some(t => /^["']?\*["']?$/.test(t));
  return { nome, modelo: model !== 'inherit' && /^[a-z0-9][a-z0-9.-]{0,59}$/i.test(model) ? model : null,
    esforco: EFFORT_PT.get(value('effort').toLowerCase()) || null, skill: allowed && !names(listOf('disallowedTools') || '') };
};
// Which agent and skill files git tracks; null without git.
const trackedClaude = () => {
  const out = gitRead(ROOT, 'ls-files', '-z', '--', '.claude/agents', '.claude/commands', '.claude/skills');
  return out === null ? null : new Set(out.split('\0').filter(Boolean));
};
// `tracked` = trackedClaude(). With nothing tracked at all, nothing is called local: the project may not version `.claude`.
const panelTeam = (tracked = null) => {
  const skills = { itens: [], cortados: 0 };
  let listed = [];
  try {
    const all = skillList();
    listed = all.slice(0, 100);
    skills.itens = listed.map(s => ({ nome: s.nome, tipo: s.tipo, origem: s.origem, descricao: skillDescription(s) }));
    skills.cortados = all.length - skills.itens.length;
  } catch {}
  const agentes = (realFolder(path.join(ROOT, '.claude', 'agents')) ? ownAgents() : []).filter(a => /^[a-z0-9][a-z0-9-]{0,39}$/i.test(a)).sort().slice(0, 60);
  const local = (file) => !tracked.has(path.relative(ROOT, file).replace(/\\/g, '/'));
  const known = tracked && tracked.size;
  const locais = { agentes: known ? agentes.filter(a => local(path.join(ROOT, '.claude', 'agents', a + '.md'))) : [],
    skills: known ? [...new Set(listed.filter(s => local(s.file)).map(s => s.nome))] : [] };
  let ecc = null;
  try { ecc = fs.readdirSync(path.join(ECC_ROOT, 'skills'), { withFileTypes: true }).filter(e => e.isDirectory()).length; } catch {}
  return { papeis: teamRoles(), agentes, fichas: agentes.map(agentCard), skills, locais, ecc };
};
// Change detection by polling (no fs.watch: not recursive on Linux node 18). `git` is apart so `git log` only runs when it moved.
const panelSignature = (gitDirs) => {
  const stamp = (p) => { try { return p + ' ' + textSig(fs.statSync(p)); } catch { return p; } };
  let agents = []; try { agents = fs.readdirSync(path.join(ROOT, '.claude', 'agents')).map(f => path.join(ROOT, '.claude', 'agents', f)); } catch {}
  let git = '';
  if (gitDirs) {
    const [own, common] = gitDirs;
    let head = ''; try { head = fs.readFileSync(path.join(own, 'HEAD'), 'utf8').trim(); } catch {}
    const ref = (head.match(/^ref:[ \t]*(refs\/\S+)/) || [])[1];
    git = [head, ...[path.join(own, 'HEAD'), path.join(own, 'logs', 'HEAD'), ref && path.join(common, ref), path.join(common, 'packed-refs'),
      path.join(common, 'reftable', 'tables.list'), path.join(common, 'hooks', 'post-commit')].filter(Boolean).map(stamp)].join('\n');
  }
  const files = [...panelFiles(), path.join(ROOT, 'AGENTS.md'), path.join(ROOT, 'CLAUDE.md'), ...agents, ...skillList().map(s => s.file), path.join(ROOT, 'graphify-out', 'graph.json'), path.join(DOCS, '.local', 'disponibilidade.json')];
  // The local day is part of it, so the ages turn at midnight.
  return { git, files, all: [days(new Date(2000, 0, 1)), git, ...files.map(stamp)].join('\n') };
};

const PANEL_HEADERS = {
  'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
const PANEL_CLIENTS = 32;

// ── Activity (US-158): who worked and who is working now, from this project's Claude Code records, kept in memory only.
//    Only closed values leave: no text, command, file name, path or id of a record reaches an answer or the terminal.
//    This project's folder under either name (see activityReader), three fixed shapes, no link followed. A session counts
//    if it started at ROOT, and a record if its cwd is inside ROOT: two paths can share one folder name, and a session can `cd`.
const ACT = { head: 256 << 10, tail: 256 << 10, tailMax: 4 << 20, stepMax: 4 << 20, files: 50, live: 2 * 60000, recent: 30 * 60000, tick: 2000 };
const ACT_TOOLS = new Map([['Read', 'lendo'], ['Grep', 'procurando'], ['Glob', 'procurando'], ['ToolSearch', 'procurando'], ['Edit', 'editando'], ['Write', 'editando'],
  ['NotebookEdit', 'editando'], ['WebFetch', 'pesquisando'], ['WebSearch', 'pesquisando'], ['Agent', 'delegando'], ['Task', 'delegando'], ['Workflow', 'delegando'],
  ['SendMessage', 'delegando'], ['AskUserQuestion', 'perguntando'], ['SubagentHandback', 'entregando'], ['StructuredOutput', 'entregando']]);
const ACT_TEST = /^\s*(?:(?:do|then)\s+)?(?:\w+=\S*\s+)*(?:node\s+(?:--test\b|(?:\S*[\\/])?teste\.mjs\b)|(?:npm|pnpm|yarn)\s+(?:run\s+)?test\b|pytest\b|(?:go|cargo|dotnet)\s+test\b|(?:npx\s+)?(?:vitest|jest)\b)/;
const ACT_BUILTIN = ['Explore', 'Plan', 'claude', 'claude-code-guide', 'statusline-setup'];
const actionOf = (name, input) => {
  if (name !== 'Bash' && name !== 'PowerShell') return ACT_TOOLS.get(name) || 'outra';
  const cmd = input && typeof input.command === 'string' ? input.command.slice(0, 20000) : '';
  return cmd.split(SEGMENTS).some(s => ACT_TEST.test(s)) ? 'testando' : 'comandando';
};
// The US of a sub-agent: exactly one distinct id, else none.
const oneUs = (ids) => new Set(ids).size === 1 ? ids[0] : null;
const usIds = (text) => String(text).match(/\bUS-\d+[a-z]?(?![a-z\d])/g) || [];
// At most 8 folders between Planejamento and the US: without a ceiling, a long repeated path takes quadratic time.
const usOfPrompt = (text) => oneUs([...text.matchAll(/Planejamento(?:[\\/][^\\/\s"'`()[\]]+){0,8}?[\\/](US-\d+[a-z]?)(?![a-z\d])/g)].map(m => m[1])) || oneUs(usIds(text));
// What the user (or the caller of an agent) asked: the text of a `user` record, minus what the tool wrote by itself.
const requestOf = (content) => (typeof content === 'string' ? [content] : Array.isArray(content) ? content.filter(b => b && b.type === 'text').map(b => b.text) : [])
  .filter(t => typeof t === 'string' && !/^<(?:command-name|local-command|system-reminder|bash-)/.test(t.trimStart()));
const freshActivity = () => ({ last: null, turn: null, end: null, action: null, us: null, pending: new Map(), windows: new Map() });
// One record into the state of one file. `end`: 'reply' (end_turn), 'delivered' (a sub-agent's hand-back), 'cut'.
const feedActivity = (st, o, main) => {
  const at = Date.parse(o.timestamp);
  if (!Number.isFinite(at) || main && o.isSidechain) return;
  const content = o.message && o.message.content;
  const blocks = Array.isArray(content) ? content.filter(b => b && typeof b === 'object') : [];
  if (o.type === 'assistant') {
    const stop = o.message && o.message.stop_reason;
    st.last = at; st.end = stop === 'end_turn' ? 'reply' : stop && stop !== 'tool_use' ? 'cut' : null;
    for (const b of blocks) if (b.type === 'tool_use' && typeof b.name === 'string') {
      st.pending.set(b.id, b.name);
      st.action = actionOf(b.name, b.input);
      const cmd = main && b.name === 'Bash' && b.input && b.input.command;
      if (typeof cmd === 'string') { const signals = usSignals(cmd); if (signals.length) st.windows.set(b.id, signals); }
    }
    return;
  }
  const results = blocks.filter(b => b.type === 'tool_result');
  if (results.length) {
    st.last = at;
    for (const b of results) {
      const name = st.pending.get(b.tool_use_id);
      st.end = !b.is_error && (name === 'SubagentHandback' || name === 'StructuredOutput') ? 'delivered' : null;
      for (const s of st.windows.get(b.tool_use_id) || []) if (s === null) st.us = null; else if (!b.is_error) st.us = s;
      st.pending.delete(b.tool_use_id); st.windows.delete(b.tool_use_id);
      if (name === 'AskUserQuestion') st.action = null;   // answered: it is no longer asking
    }
    return;
  }
  const asked = o.isCompactSummary ? [] : requestOf(content);
  if (!asked.length) return;
  st.last = at; st.pending.clear(); st.windows.clear();
  if (asked.some(t => t.startsWith('[Request interrupted'))) { st.end = 'cut'; return; }
  st.end = null; st.turn = at; st.action = null;
};
// Claude Code turns every non-alphanumeric of the path into '-'; MEM only turns ':', '\\' and '/'. Both are read.
const logDirs = () => [...new Set([path.dirname(MEM), path.join(os.homedir(), '.claude', 'projects', ROOT.replace(/[^A-Za-z0-9]/g, '-'))])];
// Where a record's cwd is: 2 = ROOT, 1 = inside it, 0 = anywhere else.
const cwdPlace = () => {
  const places = new Map();
  return (cwd) => {
    if (typeof cwd !== 'string' || !path.isAbsolute(cwd)) return 0;
    let p = places.get(cwd);
    if (p === undefined) {
      const abs = realOf(cwd) || path.resolve(cwd), roots = [ROOT, realOf(ROOT)].filter(Boolean);
      places.set(cwd, p = roots.some(r => !path.relative(r, abs)) ? 2 : roots.some(r => inside(r, abs)) ? 1 : 0);
    }
    return p;
  };
};
// The name a role may be shown under; `roles` is the closed list.
const roleLabel = (type, roles) => !type || type === 'workflow-subagent' || type === 'general-purpose' ? 'ajudante sem papel'
  : /^[a-z0-9][a-z0-9-]{0,39}$/i.test(type) && roles.has(type) ? type : 'outro';
// Incremental reader: per file it remembers size, mtime and the offset of the last whole line.
const activityReader = () => {
  const dirs = logDirs(), place = cwdPlace();
  const states = new Map(), numbers = new Map(), owners = new Map();
  let read = 0;
  // Whole lines of [from, to): cut on the newline BYTE, so a half-written line (or character) waits for the next read.
  const linesOf = (file, from, to) => {
    const at = from > 0 ? from - 1 : 0, buf = Buffer.alloc(to - at);
    const fd = fs.openSync(file, 'r');
    let n = 0;
    try { for (let got; n < buf.length && (got = fs.readSync(fd, buf, n, buf.length - n, at + n)) > 0;) n += got; }
    finally { fs.closeSync(fd); }
    read += n;
    const first = from > 0 ? buf.indexOf(10) + 1 : 0, last = buf.lastIndexOf(10, n - 1);
    if (from > 0 && !first || last < first) return { lines: [], end: at + first };
    return { lines: buf.toString('utf8', first, last).split('\n'), end: at + last + 1 };
  };
  // A broken line is skipped and the error dropped: a JSON.parse message carries a piece of the record.
  const recordsOf = (lines) => lines.flatMap(line => {
    if (!line.includes('"type":"assistant"') && !line.includes('"type":"user"')) return [];
    try { const o = JSON.parse(line); return o && (o.type === 'assistant' || o.type === 'user') && !o.isMeta && typeof o.timestamp === 'string' && place(o.cwd) ? [o] : []; } catch { return []; }
  });
  // Where the session started, from its first record with a cwd; null while no whole line says. That record can be a
  // request with a pasted screenshot, bigger than the head: then the read widens, once, up to the ceiling.
  const startedHere = (file, size) => {
    for (const span of [ACT.head, ACT.tailMax]) {
      for (const line of linesOf(file, 0, Math.min(size, span)).lines) {
        if (!line.includes('"cwd"')) continue;
        try { const o = JSON.parse(line); if (o && typeof o.cwd === 'string') return place(o.cwd) === 2; } catch {}
      }
      if (size <= span) break;
    }
    return null;
  };
  // Kept per file: true or false once a record says; until then the size already read, so it is read again only if it changes.
  const owned = (key, file) => {
    const known = owners.get(key);
    if (typeof known === 'boolean') return known;
    const { size } = fs.statSync(file);
    if (known === size) return false;
    const here = startedHere(file, size);
    owners.set(key, here ?? size);
    return here === true;
  };
  // Only real folders and files: a link or junction could point at another project.
  const entries = (folder) => { try { return fs.lstatSync(folder).isDirectory() ? fs.readdirSync(folder, { withFileTypes: true }) : []; } catch { return []; } };
  const isDir = (p) => { try { return fs.lstatSync(p).isDirectory(); } catch { return false; } };
  const isFile = (p) => { try { return fs.lstatSync(p).isFile(); } catch { return false; } };
  // An agent's head: when it was asked and, from that request, its US. The LAST request before the first reply: the file of
  // a workflow agent opens with the owner's own request, at the hour the workflow was launched.
  const readHead = (st, file, size) => {
    const found = recordsOf(linesOf(file, 0, Math.min(size, ACT.head)).lines);
    const reply = found.findIndex(o => o.type === 'assistant');
    const asked = found.slice(0, reply < 0 ? found.length : reply).filter(o => Number.isFinite(Date.parse(o.timestamp)) && requestOf(o.message && o.message.content).length).pop();
    st.first = asked ? Date.parse(asked.timestamp) : found.map(o => Date.parse(o.timestamp)).find(Number.isFinite) ?? null;
    st.asked = asked ? usOfPrompt(requestOf(asked.message.content).join('\n')) : null;
    st.headDone = size >= ACT.head || reply >= 0;
  };
  // The main session reads the whole ceiling at once: the turn's request, and the `marvin --us` before it, can sit
  // megabytes before the end. An agent's start comes from its head, so its tail stops at the first record.
  const readTail = (st, file, size, main) => {
    for (let span = main ? ACT.tailMax : ACT.tail; ; span *= 2) {
      const from = Math.max(0, size - span), chunk = linesOf(file, from, size);
      Object.assign(st, freshActivity());
      for (const o of recordsOf(chunk.lines)) feedActivity(st, o, main);
      st.offset = chunk.end;
      if (st.last !== null || !from || span >= ACT.tailMax) return;
    }
  };
  const update = (st, file, s, main) => {
    if (s.size === st.size && s.mtimeMs === st.mtimeMs) return;
    const shrunk = s.size < st.offset;
    if (!main && (shrunk || !st.headDone)) readHead(st, file, s.size);
    if (st.size < 0 || shrunk || s.size - st.offset > ACT.stepMax) readTail(st, file, s.size, main);
    else {
      const chunk = linesOf(file, st.offset, s.size);
      for (const o of recordsOf(chunk.lines)) feedActivity(st, o, main);
      st.offset = chunk.end;
    }
    st.size = s.size; st.mtimeMs = s.mtimeMs;
  };
  const readMeta = (st, file) => {
    if (st.meta) return;
    try {
      const meta = file.replace(/\.jsonl$/, '.meta.json'), s = fs.lstatSync(meta);
      if (!s.isFile() || s.size > 65536) return;
      const m = JSON.parse(fs.readFileSync(meta, 'utf8')) || {};
      st.meta = true;
      st.type = typeof m.agentType === 'string' ? m.agentType.slice(0, 41) : null;
      st.described = oneUs(usIds(typeof m.description === 'string' ? m.description : ''));
    } catch {}
  };
  // Files touched today (or in the last 30 min, over midnight), newest first, at most ACT.files.
  const scan = (now) => {
    read = 0;
    const out = (situacao, files = [], cortados = 0) => ({ situacao, files, cortados, read });
    const found = [];
    let unreadable = false;
    for (const dir of dirs) {
      let top; try { top = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { unreadable ||= e.code !== 'ENOENT'; continue; }
      const realDir = realOf(dir) || dir;
      for (const e of top) {
        if (e.isFile() && e.name.endsWith('.jsonl')) found.push({ dir, realDir, file: path.join(dir, e.name), tipo: 'principal', session: e.name.slice(0, -6) });
        else if (e.isDirectory() && e.name !== 'memory') {
          const sub = path.join(dir, e.name, 'subagents'), flows = path.join(sub, 'workflows');
          if (!isDir(sub)) continue;
          const agents = (folder, tipo) => { for (const f of entries(folder)) if (f.isFile() && /^agent-.*\.jsonl$/.test(f.name)) found.push({ dir, realDir, file: path.join(folder, f.name), tipo, session: e.name }); };
          agents(sub, 'subagente');
          for (const run of entries(flows)) if (run.isDirectory()) agents(path.join(flows, run.name), 'workflow');
        }
      }
    }
    const since = Math.min(new Date(now).setHours(0, 0, 0, 0), now - ACT.recent);
    const ours = [];
    let touched = 0;
    for (const f of found) {
      try {
        f.stat = fs.statSync(f.file);
        if (f.stat.mtimeMs < since) continue;
        const real = realOf(f.file);
        if (!real || !inside(f.realDir, real)) continue;
        touched++;
        // an agent belongs to its session; with no session file, to where the agent itself started
        const session = path.join(f.dir, f.session + '.jsonl');
        if (f.tipo === 'principal' || isFile(session) ? owned(session, session) : owned(f.file, f.file)) ours.push(f);
      } catch {}
    }
    ours.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs || (a.file < b.file ? -1 : 1));
    const files = [], kept = new Set();
    for (const f of ours.slice(0, ACT.files)) {
      try {
        const main = f.tipo === 'principal';
        let st = states.get(f.file);
        if (!st) states.set(f.file, st = { size: -1, mtimeMs: -1, offset: 0, ...freshActivity() });
        if (!numbers.has(f.file)) numbers.set(f.file, numbers.size + 1);
        update(st, f.file, f.stat, main);
        if (!main) readMeta(st, f.file);
        kept.add(f.file);
        files.push({ n: numbers.get(f.file), tipo: f.tipo, type: st.type || null, last: st.last, touched: f.stat.mtimeMs, start: main ? st.turn : st.first, end: st.end, action: st.action, us: main ? st.us : st.described || st.asked });
      } catch {}
    }
    for (const k of states.keys()) if (!kept.has(k)) states.delete(k);
    // Touched today, but by nobody of this project: is there an older session of ours, or none at all?
    const none = touched && !ours.length && !found.some(f => { try { return f.tipo === 'principal' && owned(f.file, f.file); } catch { return false; } });
    return out(!found.length && unreadable ? 'ilegivel' : !found.length || none ? 'sem-registro' : 'ok', files, Math.max(0, ours.length - ACT.files));
  };
  return { scan };
};
// Pure projection of a scan into the items of /api/atividade, field by field. `ids`: the US ids with exactly one card;
// `roles`: the agent names that may be shown. 'trabalhando' only with a record younger than ACT.live and no proof of end.
const activityState = (files, now, ids, roles) => {
  const iso = (ms) => Number.isFinite(ms) ? new Date(Math.min(ms, now)).toISOString() : null;
  const rank = { trabalhando: 0, 'sem-sinal': 1, respondeu: 2, terminou: 2 };
  const rows = [];
  for (const f of files) {
    if (f.last === null) continue;
    // a record ahead of the clock says nothing about now: then the file's own time does
    const at = Math.min(f.last > now + 60000 ? f.touched : f.last, now), main = f.tipo === 'principal';
    const done = f.end === 'reply' || !main && f.end === 'delivered';
    const estado = done ? (main ? 'respondeu' : 'terminou') : f.end !== 'cut' && now - at < ACT.live ? 'trabalhando' : 'sem-sinal';
    // today only, except who may still be in the screen's "now"
    if (new Date(at).toDateString() !== new Date(now).toDateString() && (done || now - at > ACT.recent)) continue;
    const papel = main ? 'sessão principal' : roleLabel(f.type, roles);
    rows.push({ at, item: { n: f.n, tipo: f.tipo, papel, estado, acao: done ? null : f.action || 'comecando', us: ids.has(f.us) ? f.us : null,
      inicio: iso(f.start > at ? at : f.start), fim: done ? iso(at) : null, sinal: estado === 'sem-sinal' ? iso(at) : null } });
  }
  return rows.sort((a, b) => rank[a.item.estado] - rank[b.item.estado] || b.at - a.at || a.item.n - b.item.n).map(r => r.item);
};

// ── US-151: the data of the other screens (/api/roadmap, /api/ias, /api/custos). Read only, like the rest of the panel.
const localDay = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
// What `git log -p` of the planning notes says: where one turned `concluida`, and where one was born that way. Newest first.
const parseConclusions = (out) => {
  const found = [];
  let day = null, file = null, born = false, first = true, old = null, m;
  for (const line of out.split('\n')) {
    if (line.startsWith('\x01')) { day = line.split(' ')[1].trim(); file = null; }
    else if (line.startsWith('diff --git ')) { m = line.match(/ b\/(.*\/Sobre\.md)\r?$/); file = m ? m[1] : null; born = false; first = true; old = null; }
    else if (!file) continue;
    else if (line.startsWith('new file mode')) born = true;
    else if (line.startsWith('@@')) old = null;
    else if (m = line.match(/^-estado:[ \t]*(\S*)/)) old = m[1];
    else if (m = line.match(/^\+estado:[ \t]*(\S*)/)) {
      // a switch is in one hunk; in a new note only the first `estado:` is the frontmatter's
      if (m[1] === 'concluida' && (born ? first : old !== null && old !== 'concluida')) found.push({ file, day, born });
      first = false;
    }
  }
  return found;
};
// One asynchronous git call for every conclusion date; null when git fails.
const conclusionLog = () => new Promise((done) => {
  // in a partial clone, `log -p` fetches the missing blobs from the remote and stores them: the panel stays offline and writes nothing
  if (gitRead(ROOT, 'config', '--get-regexp', '^(remote\\..*\\.promisor|extensions\\.partialclone)$')) return done(null);
  execFile('git', ['--no-optional-locks', '-c', 'core.quotepath=off', 'log', '--format=%x01%h %cs', '-p', '-U0', '--no-renames', '--relative',
    '--no-ext-diff', '--no-textconv', '--no-color', '--no-show-signature', '--src-prefix=a/', '--dst-prefix=b/', '-G^estado:[ \t]*concluida',
    '--', path.relative(ROOT, path.join(DOCS, 'Planejamento')).replace(/\\/g, '/')],
  { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 15000, windowsHide: true }, (e, out) => done(e ? null : parseConclusions(out)));
});
// Releases/<version>.md with the date of its first `# ` line; without one it is left out.
const releaseDates = () => {
  let names = []; try { names = fs.readdirSync(path.join(DOCS, 'Releases')); } catch {}
  return names.filter(f => f.endsWith('.md')).flatMap(f => {
    const file = path.join(DOCS, 'Releases', f);
    try {
      const date = panelAllowed(file) && ((readText(file).match(/^#[ \t].*$/m) || [''])[0].match(/\d{4}-\d\d-\d\d/) || [])[0];
      return date ? [{ nome: cut(scrub(f.slice(0, -3)), 200), data: date }] : [];
    } catch { return []; }
  }).sort((a, b) => a.data.localeCompare(b.data) || cmpVer(a.nome, b.nome));
};
// Dates of each US, the releases and how long a US usually takes. `history` = parseConclusions(), or null without git.
const roadmapData = (nodes, history) => {
  const cards = nodes.filter(n => n.tipo === 'us'), folder = (n) => path.basename(path.dirname(n.arq));
  const repeated = new Set(cards.map(folder).filter((name, i, all) => all.indexOf(name) !== i));
  const base = path.relative(ROOT, path.join(DOCS, 'Planejamento')).replace(/\\/g, '/') + '/';
  const byPath = new Map(), byName = new Map();
  for (const event of history || []) for (const [map, key] of [[byPath, event.file], [byName, path.posix.basename(path.posix.dirname(event.file))]]) {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(event);
  }
  const durations = [];
  const us = Object.fromEntries(cards.map(n => {
    const key = chaveOf(n.arq), days = n.rumo.map(r => r.data).filter(d => d.getFullYear() >= 2000).map(localDay).sort();   // an earlier year is a typo (NaN fails too)
    let inicio = days[0] || null, fim = null, registro = false;
    if (n.estado === 'concluida') {
      // the folder name finds it, so a moved note keeps its date; two folders of one name go by the whole path
      const events = (repeated.has(folder(n)) ? byPath.get(base + key + '/Sobre.md') : byName.get(folder(n))) || [];
      const turned = events.find(e => !e.born);
      fim = turned ? turned.day : events.map(e => e.day).sort()[0] || null;
      registro = !turned && !!fim;
      if (fim && inicio > fim) inicio = fim;
      // only a switch seen in git says how long it took: a note born concluded proves no duration
      if (fim && inicio && !registro) durations.push((Date.parse(fim) - Date.parse(inicio)) / 86400000 + 1);
    }
    return [key, { inicio, ultima: days.at(-1) || null, fim, registro }];
  }));
  durations.sort((a, b) => a - b);
  const count = durations.length, quartile = durations[Math.ceil(.75 * count) - 1], valid = count >= 10;
  const previsao = { dias: valid ? quartile : 2, base: count, dentro: 0, vale: valid };
  if (count) previsao.dentro = Math.floor(100 * durations.filter(d => d <= previsao.dias).length / count);
  return { us, versoes: releaseDates(), previsao };
};

const providerOf = (text) => /claude/i.test(text) ? 'claude' : /codex|gpt/i.test(text) ? 'codex' : /gemini|agy/i.test(text) ? 'gemini'
  : /opencode/i.test(text) ? 'opencode' : /^[a-z0-9-]{1,30}$/.test(text.toLowerCase()) ? text.toLowerCase() : 'outro';
// Who the AIs of this project are: the local declaration, the capability map and the two tables of the AI guide.
const panelAI = () => {
  const said = (text) => cut(scrub(text || ''), 200);
  // built here: the AVAILABILITY const of step 0a does not exist yet while the panel runs
  const file = path.join(DOCS, '.local', 'disponibilidade.json');
  let record = null;
  try {
    if (insideProject(file) && fs.statSync(file).size <= 256 * 1024) {
      const read = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (validAvailability(read)) record = read;
    }
  } catch {}
  const modelos = mdTables(path.join(DOCS, 'Contexto', 'mapa-capacidades.md')).flatMap(([head, ...rows]) => {
    const names = lowerCells(head), tool = names.indexOf('ferramenta'), model = names.findIndex(c => c.startsWith('modelo concreto'));
    if (tool < 0 || model < 0) return [];
    const good = names.findIndex(c => c.startsWith('capacidade'));
    return rows.flatMap(row => {
      const modelo = said((row[model] || '').replace(/-\{[^}]*\}$/, ''));
      return modelo ? [{ provedor: providerOf(row[tool] || ''), modelo, bom: said(row[good]) || null, medido: !row.some(c => /não medido/i.test(c)) }] : [];
    });
  }).slice(0, 40);
  const guide = mdTables(path.join(DOCS, 'Contexto', 'IA.md'));
  let auxiliares = [], matriz = null;
  for (const [head, ...rows] of guide) {
    const names = lowerCells(head), at = ['auxiliar', 'comando', 'papel', 'situação'].map(c => names.indexOf(c));
    if (at.every(i => i >= 0)) {
      auxiliares = rows.filter(r => r[at[0]]).slice(0, 10).map(r => {
        const [nome, comando, papel, situacao] = at.map(i => said(r[i]));
        return { nome, provedor: providerOf(nome), comando, papel, situacao };
      });
      break;
    }
  }
  const degrees = guide.find(t => t[0][0].toLowerCase() === 'degrau');
  if (degrees) {
    const [head, ...rows] = degrees, providers = head.slice(1).map(providerOf);
    const columns = [...new Set(providers)];
    matriz = { colunas: columns, linhas: rows.filter(r => ['achar', 'fazer', 'julgar'].includes((r[0] || '').toLowerCase())).map(r => ({ degrau: r[0].toLowerCase(),
      modelos: Object.fromEntries(columns.map(p => [p, said(r[providers.indexOf(p) + 1])]).filter(([, model]) => model && !/^[-–—]$/.test(model))) })) };
  }
  return { pai: record ? record.executor : null, provedores: record ? record.providers.map(p => ({ id: p.id, acesso: p.access, configurado: p.configured })) : [],
    modelos, auxiliares, matriz };
};

// The panel's side of the spend: both log folders, only the sessions that started at ROOT, read in blocks with a breath
// between them. Per file it remembers size, mtime, position and the events; a file that shrank is read again. Each call
// resolves to { situacao, turns, uses, calls, falhas }.
const spendReader = () => {
  const states = new Map(), place = cwdPlace(), block = Buffer.allocUnsafe(SPEND.block);
  return async (step) => {
    await new Promise(r => setImmediate(r));   // the request that asked is answered first
    const dirs = logDirs(), sources = spendSources(dirs), stats = new Map();
    const unreadable = dirs.some(d => { try { fs.readdirSync(d); return false; } catch (e) { return e.code !== 'ENOENT'; } });
    let total = 0, lidos = 0, failed = 0;
    for (const { file, kind } of sources) {
      try {
        const info = fs.statSync(file);
        let st = states.get(file);
        if (!st || info.size < st.pos) {
          st = { ...freshSpend(kind), pos: 0, size: -1, mtimeMs: -1, meta: null };
          st.feed = lineFeed(st);
          states.set(file, st);
        }
        stats.set(file, info);
        if (info.size !== st.size || info.mtimeMs !== st.mtimeMs) total += info.size - st.pos;
      } catch { failed++; }
    }
    for (const file of states.keys()) if (!stats.has(file)) states.delete(file);
    const mains = new Map(sources.filter(s => s.kind === 'main').map(s => [s.session, s.file]));
    const files = [];
    for (const { file, kind, session } of sources) {
      const info = stats.get(file), st = states.get(file);
      if (!info) continue;
      // an agent belongs to its session; with no session file, to where the agent itself started
      const owner = states.get(mains.get(session)) || st, foreign = () => owner.cwd !== undefined && place(owner.cwd) !== 2;
      if (info.size !== st.size || info.mtimeMs !== st.mtimeMs) {
        if (foreign()) lidos += info.size - st.pos;
        else try {
          const handle = await fs.promises.open(file, 'r');
          try {
            while (st.pos < info.size && !foreign()) {
              const { bytesRead } = await handle.read(block, 0, Math.min(block.length, info.size - st.pos), st.pos);
              if (!bytesRead) break;
              st.feed.push(block.subarray(0, bytesRead));
              st.pos += bytesRead; lidos += bytesRead;
              step(lidos, total);
              await new Promise(r => setImmediate(r));
            }
          } finally { await handle.close(); }
          // nothing of another project stays in memory
          if (kind === 'main' && foreign()) { st.ev = []; st.failed.clear(); st.feed = lineFeed(st); st.pos = info.size; }
          st.size = info.size; st.mtimeMs = info.mtimeMs;
        } catch { failed++; continue; }
      }
      if (place(owner.cwd) !== 2) continue;
      if (kind === 'agent' && !st.meta?.agentType) st.meta = spendMeta(file);
      files.push({ kind, name: path.basename(file), meta: st.meta, ev: st.ev, failed: st.failed });
      failed += st.bad;
    }
    const situacao = files.length ? 'ok' : unreadable || failed ? 'ilegivel' : 'sem-registro';
    return { situacao, ...spendRows(files), falhas: failed };
  };
};
// Turns into the lines of /api/custos, one per day × model × role × US, in dollars. `preco` = the price of re-reading one
// token summed over the main session's turns: the answer multiplies it by today's fixed context.
const spendLines = ({ situacao, turns, uses, calls, falhas }, roles, skills) => {
  const lines = new Map(), used = new Map();
  let bad = falhas, first = null;
  for (const t of turns.values()) {
    if (!(t.in || t.out || t.cw || t.cr)) continue;
    const at = new Date(t.at);
    if (!Number.isFinite(at.getTime())) { bad++; continue; }
    const dia = localDay(at), papel = !t.meta && !t.side ? 'sessão principal' : roleLabel(t.meta && typeof t.meta.agentType === 'string' ? t.meta.agentType : null, roles);
    // an id that may not leave gives only the family word PRICES charged it by, in the same order
    const modelo = /^[a-z0-9][a-z0-9.-]{0,59}$/i.test(t.model) ? t.model : ['fable', 'mythos', 'opus', 'sonnet', 'haiku'].find(f => String(t.model).includes(f)) || 'outro', price = priceOf(t.model);
    const key = [dia, modelo, papel, t.us].join('\0');
    if (!lines.has(key)) lines.set(key, { dia, modelo, papel, us: t.us, turnos: 0, entrada: 0, resposta: 0, gravar: 0, reler: 0, preco: 0 });
    const line = lines.get(key);
    line.turnos++;
    line.entrada += t.in * price.in / 1e6; line.resposta += t.out * price.out / 1e6; line.gravar += t.cw * price.cw / 1e6; line.reler += t.cr * price.cr / 1e6;
    if (papel === 'sessão principal') line.preco += price.cr;
    if (!first || dia < first) first = dia;
  }
  for (const name of uses.values()) if (skills.has(name)) used.set(name, (used.get(name) || 0) + 1);
  const linhas = [...lines.values()].map(l => ({ ...l, entrada: +l.entrada.toFixed(6), resposta: +l.resposta.toFixed(6), gravar: +l.gravar.toFixed(6), reler: +l.reler.toFixed(6) }));
  return { situacao, primeiroDia: first, linhas, uso: Object.fromEntries(used), chamadas: { principal: calls.main.size, equipe: calls.team.size }, falhas: bad };
};

const startPanel = async (port) => {
  const http = (await import('node:http')).default;
  const rootId = sha1(process.platform === 'win32' ? ROOT.toLowerCase() : ROOT).slice(0, 12);
  const dirs = (gitRead(ROOT, 'rev-parse', '--absolute-git-dir', '--git-common-dir') || '').split(/\r?\n/).filter(Boolean);
  const gitDirs = dirs.length === 2 ? [dirs[0], path.resolve(ROOT, dirs[1])] : null;
  const readGit = () => {
    const out = gitRead(ROOT, 'log', '-1', '--format=%h%n%cI');
    if (!out) return null;
    const [commit, data] = out.trim().split(/\r?\n/);
    return { ramo: (gitRead(ROOT, 'branch', '--show-current') || '').trim() || null, commit, data };
  };
  let version = 0, gate = '', body = '', etag = '', last = null, seen = '', gitSeen = null, git = null, reread = 0, tracked, namesSeen = '';
  const clients = new Set();
  let images = null;
  let timers = null, settling = false, partial = true, lastError = '', failedAt = null;
  const event = (name) => `event: ${name}\ndata: {"versao":${version}}\n\n`;
  const recompute = (sig, completo = true) => {
    seen = sig.all;
    if (completo) partial = false;
    try {
      const before = textReads;
      repoDirsCache = undefined;
      if (sig.git !== gitSeen) { git = gitDirs ? readGit() : null; gitSeen = sig.git; tracked = undefined; }
      // git ls-files runs only when git moved or an agent or skill came, went or was renamed
      const names = [...ownAgents(), ...skillList().map(s => s.file)].join('\n');
      if (tracked === undefined || names !== namesSeen) { tracked = gitDirs ? trackedClaude() : null; namesSeen = names; }
      const st = computeStatus({ gastos: false, grafo: completo, base: completo, dentro: insideProject });
      const data = panelState(st, { completo, git, base: completo ? staleBase() : null, equipe: panelTeam(tracked) });
      // The gate covers the notes' text too: a new *Por quê* changes an open US page without changing the state.
      // And what /api/ias answers and the release dates of /api/roadmap: those screens reload on the same event.
      const next = sha1(JSON.stringify(data) + JSON.stringify(panelAI()) + JSON.stringify(releaseDates()) + st.nodes.map(n => { try { return readText(n.arq); } catch { return ''; } }).join('\0'));
      reread = textReads - before;
      last = { st, data }; lastError = ''; failedAt = null;
      if (completo) { const live = new Set(sig.files); for (const p of textCache.keys()) if (!live.has(p)) textCache.delete(p); }   // renamed or deleted notes
      if (next !== gate) {
        gate = next; version++;
        body = JSON.stringify({ versao: version, ...data }); etag = '"' + sha1(body) + '"';
        for (const c of clients) c.write(event('mudou'));
      }
    } catch (e) {
      failedAt = performance.now();   // tried again later even if no file changes (see `due`); the same message is printed once
      const why = scrub(e.message);
      if (why !== lastError) console.error('painel: o cálculo falhou, ' + (last ? 'mantendo o último estado' : 'ainda sem estado para mostrar') + ' — ' + why);
      lastError = why;
    }
  };
  // US-158: the activity has its own cycle. It never touches the state, its version, gate or ETag.
  const reader = activityReader();
  let actBody = null, actSent = '', actWarned = false;
  const activity = () => {
    const answer = (situacao, cortados, itens) => JSON.stringify({ situacao, projeto: path.basename(ROOT), cortados, itens });
    try {
      const now = Date.now(), scan = reader.scan(now);
      const count = new Map();
      for (const u of last ? last.data.us : []) if (u.id) count.set(u.id, (count.get(u.id) || 0) + 1);
      const ids = new Set([...count].filter(([, c]) => c === 1).map(([id]) => id));
      actBody = answer(scan.situacao, scan.cortados, activityState(scan.files, now, ids, new Set([...TEAM_ROLES, ...ACT_BUILTIN, ...ownAgents()])));
      return { body: actBody, read: scan.read };
    } catch (e) {
      // Fixed text plus the error code only: a message could carry a path or a piece of a record.
      if (!actWarned) console.error('painel: não foi possível ler a atividade' + (/^[A-Z]+$/.test(e && e.code) ? ' (' + e.code + ')' : ''));
      actWarned = true;
      return { body: actBody || answer('ilegivel', 0, []), read: 0 };
    }
  };
  const pushActivity = () => {
    const sig = sha1(activity().body);
    if (sig === actSent) return;
    actSent = sig;
    for (const c of clients) c.write('event: atividade\ndata: {}\n\n');
  };
  // US-151: the git history of the conclusions, read once per git move; two requests share the same call.
  let history = null;
  const conclusions = () => {
    if (history && history.git === gitSeen) return history.promise;
    const asked = history = { git: gitSeen, promise: conclusionLog() };
    asked.promise.then(found => { if (!found && history === asked) history = null; });   // a failure is tried again
    return asked.promise;
  };
  const roadmap = async () => {
    const versao = version, nodes = last.st.nodes, found = gitDirs ? await conclusions() : null;
    const situacao = !gitDirs ? 'sem-git' : found ? 'ok' : 'sem-historico';
    return { versao, hoje: localDay(new Date()), git: situacao, ...roadmapData(nodes, found) };
  };
  // US-151: the spend is measured only when asked, one job at a time, and kept in memory. `owed`: someone was told
  // `calculando`, so they get the progress and the end; after that only a change is announced.
  const scanSpend = spendReader();
  const spend = { result: null, sent: '', at: null, doneAt: -Infinity, running: false, progress: null, owed: false, pushed: 0, warned: false };
  const pushSpend = () => { for (const c of clients) c.write('event: custos\ndata: {}\n\n'); };
  const measure = async () => {
    spend.running = true; spend.progress = { lidos: 0, total: 0 }; spend.pushed = performance.now();
    try {
      const scan = await scanSpend((lidos, total) => {
        spend.progress = { lidos, total };
        if (spend.owed && performance.now() - spend.pushed >= 700) { spend.pushed = performance.now(); pushSpend(); }
      });
      spend.result = spendLines(scan, new Set([...TEAM_ROLES, ...ACT_BUILTIN, ...ownAgents()]), new Set(skillList().map(s => s.nome)));
      spend.at = new Date().toISOString();
      spend.doneAt = performance.now();
    } catch (e) {
      // Fixed text plus the error code only, as in activity(). The last good answer stays.
      if (!spend.warned) console.error('painel: não foi possível medir o custo' + (/^[A-Z]+$/.test(e && e.code) ? ' (' + e.code + ')' : ''));
      spend.warned = true;
      spend.result ||= { situacao: 'ilegivel', primeiroDia: null, linhas: [], uso: {}, chamadas: { principal: 0, equipe: 0 }, falhas: 0 };
      spend.doneAt = -Infinity;
    }
    const answer = JSON.stringify(spend.result), tell = spend.owed || answer !== spend.sent;
    spend.sent = answer; spend.running = false; spend.owed = false;
    if (tell) pushSpend();
  };
  const spendAnswer = () => {
    const r = spend.result, fixed = last ? last.data.contexto.total : 0;
    return { situacao: r ? r.situacao : 'calculando', progresso: r ? null : spend.progress, medidoEm: r ? spend.at : null, precosDe: PRICES_DATE,
      primeiroDia: r ? r.primeiroDia : null, hoje: localDay(new Date()), linhas: r ? r.linhas.map(({ preco, ...l }) => ({ ...l, fixo: +(preco * fixed / 1e6).toFixed(6) })) : [],
      uso: r ? r.uso : {}, chamadas: r ? r.chamadas : { principal: 0, equipe: 0 }, falhas: r ? r.falhas : 0 };
  };

  // Something changed, or the last try failed: 10 s apart, so a lasting failure does not keep the server busy.
  const due = (sig) => sig.all !== seen || failedAt !== null && performance.now() - failedAt > 10000;
  const refresh = () => { const sig = panelSignature(gitDirs); if (!last || due(sig)) recompute(sig, !partial); };
  // Debounce: wait until the signature repeats 250 ms later (4 tries at most) so a half-written save is not read.
  const settle = (prev, tries) => setTimeout(() => {
    const sig = panelSignature(gitDirs);
    if (sig.all !== prev.all && tries < 3) return settle(sig, tries + 1);
    settling = false;
    if (due(sig)) recompute(sig);
  }, 250);
  const watch = () => {
    if (timers) return;
    timers = [
      setInterval(() => { if (settling) return; const sig = panelSignature(gitDirs); if (due(sig)) { settling = true; settle(sig, 0); } }, 1500),
      setInterval(() => { for (const c of clients) c.write(': vivo\n\n'); }, 15000),
      setInterval(pushActivity, ACT.tick),
    ];
  };
  const unwatch = () => { if (timers) for (const t of timers) clearInterval(t); timers = null; };

  const send = (res, status, type, data, extra = {}) => { res.writeHead(status, { ...PANEL_HEADERS, ...(type ? { 'Content-Type': type } : {}), ...extra }); res.end(data); };
  const JSON_TYPE = 'application/json; charset=utf-8', NO_STORE = { 'Cache-Control': 'no-store' };
  const handle = (req, res) => {
    const q = req.url.indexOf('?'), route = q < 0 ? req.url : req.url.slice(0, q);
    const api = route.startsWith('/api/'), cache = api ? NO_STORE : {};
    const fail = (status, erro, mensagem, extra = {}) => send(res, status, JSON_TYPE, JSON.stringify({ erro, mensagem }), { ...cache, ...extra });
    const json = (data, extra = {}) => send(res, 200, JSON_TYPE, data, { ...cache, ...extra });
    const { port: here } = server.address();
    const hosts = ['127.0.0.1:' + here, 'localhost:' + here];
    if (!hosts.includes(req.headers.host)) return fail(403, 'host-invalido', 'este painel só responde em 127.0.0.1 e localhost');
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405, 'metodo', 'o painel é só leitura', { Allow: 'GET, HEAD' });
    if (!req.url.startsWith('/') || req.url.startsWith('//')) return fail(400, 'url-invalida', 'endereço inválido');
    // Another site's page can reach 127.0.0.1: it must not read, nor hold the event slots.
    const { origin } = req.headers, fetchSite = req.headers['sec-fetch-site'];
    if (api && (origin !== undefined && !hosts.some(h => origin === 'http://' + h) || fetchSite !== undefined && fetchSite !== 'same-origin' && fetchSite !== 'none'))
      return fail(403, 'origem-invalida', 'pedido de outra origem recusado');
    const query = new URLSearchParams(q < 0 ? '' : req.url.slice(q + 1));
    const one = (name) => query.getAll(name).length === 1 ? query.get(name) : null;
    const notFound = () => fail(404, 'nao-encontrado', 'não encontrado');
    const noState = () => fail(500, 'interno', 'não foi possível calcular o estado do projeto; o motivo está no terminal do painel');
    if (route === '/') return send(res, 200, 'text/html; charset=utf-8', panelHtml());
    if (route === '/painel.css') return send(res, 200, 'text/css; charset=utf-8', panelCss());
    if (route === '/painel.js') return send(res, 200, 'text/javascript; charset=utf-8', '(' + panelClient.toString() + ')();');
    if (route === '/favicon.ico') return send(res, 204, null);
    // A closed list, compared whole: no path is ever built from the URL.
    const image = route === '/img/fundo.png' ? 'fundo' : route === '/img/moveis.png' ? 'moveis' : route === '/img/gente.png' ? 'gente' : null;
    if (image) return send(res, 200, 'image/png', (images ||= panelImages())[image]);
    if (route === '/api/saude') return json(JSON.stringify({ marvin: SELF_VERSION, projeto: path.basename(ROOT), raiz: rootId }));
    if (route === '/api/atividade') {
      const a = activity();
      return json(a.body, { 'X-Marvin-Lidos': String(a.read) });   // bytes of the records read by this request
    }
    if (route === '/api/estado') {
      refresh();
      if (!last) return noState();
      // The first screen goes out before the graph and the base are computed; a moment later, so an open US page is served too.
      if (partial) res.on('finish', () => setTimeout(() => { if (partial) recompute(panelSignature(gitDirs)); }, 100));
      const extra = { ETag: etag, 'X-Marvin-Lidos': String(reread) };
      if (req.headers['if-none-match'] === etag) return send(res, 304, null, undefined, { ...cache, ...extra });
      return json(body, extra);
    }
    if (route === '/api/ias') { refresh(); return json(JSON.stringify({ versao: version, ...panelAI() })); }
    if (route === '/api/custos') {
      refresh();
      // HEAD starts nothing: it has no body to show for the work
      if (req.method === 'GET') {
        if (!spend.running && (!spend.result || performance.now() - spend.doneAt > 30000)) measure();
        if (!spend.result) spend.owed = true;
      }
      return json(JSON.stringify(spendAnswer()));
    }
    if (route === '/api/roadmap') {
      refresh();
      if (!last) return noState();
      // asynchronous: the catch of the request handler does not reach it
      const open = () => !res.destroyed && !res.writableEnded;
      roadmap().then(data => { if (open()) json(JSON.stringify(data)); }).catch(e => {
        console.error('painel: não foi possível montar o roadmap' + (/^[A-Z]+$/.test(e && e.code) ? ' (' + e.code + ')' : ''));
        if (open()) fail(500, 'interno', 'não foi possível montar o roadmap');
      });
      return;
    }
    if (route === '/api/us') {
      const chave = one('chave');
      if (chave === null) return fail(400, 'url-invalida', 'informe uma chave');
      refresh();
      if (!last) return noState();
      if (!new Map(last.data.us.map(u => [u.chave, u])).has(chave)) return notFound();
      const node = last.st.nodes.find(n => n.tipo === 'us' && chaveOf(n.arq) === chave);
      if (!panelAllowed(path.resolve(node.arq))) return notFound();
      const links = { md: panelIndex(), us: new Map(last.data.us.map(u => [u.caminho, u.chave])) };
      return json(JSON.stringify({ versao: version, ...panelUs(last.st, chave, { data: last.data, texto: readText(node.arq), links }) }));
    }
    if (route === '/api/arquivo') {
      const wanted = one('caminho');
      if (wanted === null) return fail(400, 'url-invalida', 'informe um caminho');
      const abs = panelIndex().get(wanted);
      if (!abs || !panelAllowed(abs)) return notFound();
      return send(res, 200, 'text/plain; charset=utf-8', fs.readFileSync(abs), cache);
    }
    if (route === '/api/eventos') {
      if (clients.size >= PANEL_CLIENTS) return fail(503, 'muitos-clientes', 'há abas demais abertas no painel');
      res.writeHead(200, { ...PANEL_HEADERS, ...NO_STORE, 'Content-Type': 'text/event-stream; charset=utf-8' });
      if (req.method === 'HEAD') return res.end();
      res.write('retry: 2000\n\n' + event('ola'));
      clients.add(res); watch();
      res.on('error', () => {});
      res.on('close', () => { clients.delete(res); if (!clients.size) unwatch(); });
      return;
    }
    return notFound();
  };

  // Warm the text cache in parallel before listening: the first screen of a large base must not wait on 600 serial reads.
  const files = panelFiles();
  for (let i = 0; i < files.length; i += 64) await Promise.all(files.slice(i, i + 64).map(async (p) => {
    try { const s = await fs.promises.stat(p); textCache.set(p, { sig: textSig(s), txt: await fs.promises.readFile(p, 'utf8') }); textReads++; } catch {}
  }));
  const server = http.createServer((req, res) => {
    try { handle(req, res); }
    catch (e) {
      console.error('painel: erro ao responder — ' + scrub(e.message));
      if (res.headersSent) res.destroy();
      else send(res, 500, JSON_TYPE, JSON.stringify({ erro: 'interno', mensagem: 'erro interno' }), NO_STORE);
    }
  });
  // Who holds the port? The answer is untrusted: bounded, timed, never redirected, control characters removed.
  const whoIsThere = () => new Promise((done) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/api/saude', agent: false }, (res) => {
      let data = ''; res.setEncoding('utf8');
      res.on('data', (d) => { data += d; if (data.length > 4096) { req.destroy(); done(null); } });
      res.on('end', () => { try { done(JSON.parse(data)); } catch { done(null); } });
      res.on('error', () => done(null));
    });
    req.on('error', () => done(null));
    setTimeout(() => { req.destroy(); done(null); }, 2000).unref();
  });
  server.once('error', async (e) => {
    if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') { err('o painel não subiu: ' + e.message); process.exit(1); }
    const who = await whoIsThere();
    if (who && who.raiz === rootId) { ok(`o painel deste projeto já está rodando em http://127.0.0.1:${port}/`); process.exit(0); }
    const name = who && typeof who.projeto === 'string' ? who.projeto.replace(/[\x00-\x1f\x7f-\x9f]/g, '').slice(0, 80) : '';
    err(`a porta ${port} está ocupada ${name ? 'pelo painel do projeto ' + name : 'por outro programa'} — escolha outra: marvin --painel --porta=<n>`);
    process.exit(1);
  });
  server.listen({ host: '127.0.0.1', port, exclusive: true }, () => {
    recompute(panelSignature(gitDirs), false);   // first screen: no graph, no base; the rest comes after the first /api/estado
    log(`marvin painel: http://127.0.0.1:${server.address().port}/`);
  });
  const stop = () => { unwatch(); for (const c of clients) c.end(); server.close(); server.closeAllConnections?.(); process.exit(0); };
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, stop);
};

if (hasFlag('--painel')) {
  const arg = process.argv.find(a => a === '--porta' || a.startsWith('--porta='));
  const value = arg ? arg.slice(8) : null;
  if (arg && !(/^\d{1,5}$/.test(value) && +value <= 65535)) { err('--porta=<n>: um número de 0 a 65535 (0 = uma porta livre)'); process.exit(2); }
  if (OLD_LAYOUT) { warn('layout antigo — o --painel lê Planejamento/<Epic>/<Feature>/<US>/Sobre.md. Rode `marvin --migrar` antes.'); process.exit(1); }
  if (!fs.existsSync(DOCS)) { warn('sem .marvin neste repositório — rode `marvin` antes de abrir o painel.'); process.exit(1); }
  // A fixed address per project (below the usual ephemeral ranges); it never moves by itself.
  const port = arg ? +value : 21000 + parseInt(sha1(path.basename(ROOT).toLowerCase()).slice(0, 8), 16) % 11000;
  if (DRY) {
    info(`--dry-run: o painel escutaria em http://127.0.0.1:${port}/ (só leitura)`);
    const base = path.relative(ROOT, DOCS).replace(/\\/g, '/');
    info('observaria: os .md de ' + (base || '.') + ', AGENTS.md, CLAUDE.md, .claude/agents, .claude/commands, .claude/skills, graphify-out/graph.json, '
      + base + '/.local/disponibilidade.json, ' + base + '/Contexto/IA.md, o git e o histórico do git');
    info('e, com uma aba aberta, os registros do Claude Code deste projeto (só leitura; nenhum conteúdo vai para a tela), inclusive para o custo');
    process.exit(0);
  }
  await startPanel(port);
  await new Promise(() => {});   // the server owns the process: nothing below (the install) may run
}

// ── --prontas (US-122): read-only. Of the refinada USs: the ones with no open dependency, the ones waiting for
//     exactly one US ("libera quando X fechar"), the ones waiting for 2+ (count and ids) and the invalid ones
//     (unknown id, cycle), apart. `ativa` is out of the lists: it already started; it only counts as an open dependency.
if (hasFlag('--prontas')) {
  log('\x1b[1mprontas\x1b[0m — read-only\n');
  if (OLD_LAYOUT) { warn('old layout — --prontas reads Planejamento/<Epic>/<Feature>/<US>/Sobre.md. Run `marvin --migrar` first.'); process.exit(1); }
  const p = prontasOf(planningNodes());
  const nome = (n) => n.titulo.length > 110 ? n.titulo.slice(0, 109) + '…' : n.titulo;
  log(`  sem dependência aberta (${p.livres.length}):`);
  for (const x of p.livres) info(nome(x.n));
  log(`\n  esperam uma US (${p.uma.length}):`);
  for (const x of p.uma) info(nome(x.n) + ' — libera quando ' + x.espera + ' fechar');
  log(`\n  esperam 2 ou mais (${p.varias.length}):`);
  for (const x of p.varias) info((x.n.id || nome(x.n)) + ' — ' + x.espera.length + ' abertas: ' + x.espera.join(', '));
  if (p.invalidas.length) {
    log(`\n  dependência inválida (${p.invalidas.length}):`);
    for (const x of p.invalidas) info((x.n.id || nome(x.n)) + ' — ' + x.motivo);
  }
  process.exit(0);
}

// ── --worktrees (US-124): read-only. Every worktree but the main one (git lists it first), in three groups;
//     only the safe one gets the remove command, and nothing is ever removed here. The rest without command go apart.
if (hasFlag('--worktrees')) {
  const git = gitRead;   // --no-optional-locks: a plain `git status` may rewrite the worktree's index
  const wts = worktreeList();
  if (wts === undefined) { log('worktrees: aqui não é um repositório git.'); process.exit(0); }
  const [main, ...others] = wts;
  // US-147: merged branches are listed even with no extra worktree (that is where a residue of 500 of them hides)
  const merged = mergedBranches(wts);
  const printMerged = () => {
    log(`\n  ramos já juntados (${merged.length}):`);
    for (const b of merged.slice(0, MERGED_LIST_CEILING)) info('git branch -d "' + b + '"');
    if (merged.length > MERGED_LIST_CEILING) info('… e mais ' + (merged.length - MERGED_LIST_CEILING));
  };
  if (!others.length) {
    log('worktrees: nenhuma além da principal.');
    if (merged.length) printMerged();
    process.exit(0);
  }
  // US-147: the header and one line per worktree come out while git works (47 worktrees took 100 s on Windows in silence)
  log('\x1b[1mworktrees\x1b[0m — read-only\n');
  const safe = [], dirty = [], ahead = [], apart = [];
  const real = (p) => { try { p = fs.realpathSync.native(p); } catch {} return process.platform === 'win32' ? p.toLowerCase() : p; };
  const here = real((git(ROOT, 'rev-parse', '--show-toplevel') ?? ROOT).replace(/\r?\n$/, ''));
  // QUOTABLE is the allow-list; an unknown key is a path cut by a newline (the plain porcelain of an old git)
  const unquotable = (w) => !QUOTABLE.test(w.worktree) || Object.keys(w).some(k => !/^(worktree|HEAD|branch|bare|detached|locked|prunable)$/.test(k));
  let n = 0;
  for (const w of others) {
    const dir = w.worktree;
    info(`[${++n}/${others.length}] ${dir}`);
    if ('locked' in w) { apart.push(dir + ' — travada' + (w.locked ? ': ' + w.locked : '')); continue; }
    if ('prunable' in w || !fs.existsSync(dir)) { apart.push(dir + ' — ausente do disco (prunable)'); continue; }
    // explicit flags: a `status.showUntrackedFiles=no` in the config must not turn a dirty worktree into a safe one
    const status = git(dir, 'status', '--porcelain', '--ignored', '--untracked-files=normal', '--ignore-submodules=none');
    if (status === null) apart.push(dir + ' — git status falhou');
    else if (status.split('\n').some(l => l && !l.startsWith('!! '))) dirty.push(dir);
    else if (git(ROOT, 'merge-base', '--is-ancestor', w.HEAD, main.HEAD) === null) ahead.push(dir);
    else {
      // `git worktree remove` deletes ignored files (.env, local memory) without asking
      const ignored = status.split('\n').filter(Boolean).map(l => l.slice(3));
      if (ignored.length) apart.push(dir + ' — limpa, mas com arquivos ignorados: ' + ignored.slice(0, 3).join(', ') + (ignored.length > 3 ? ' e mais ' + (ignored.length - 3) : ''));
      else if (real(dir) === here) apart.push(dir + ' — é a atual (o comando está rodando nela)');
      else if (unquotable(w)) apart.push(JSON.stringify(dir) + ' — caminho com caractere especial; remova à mão');
      else safe.push(dir);
    }
  }
  log(`\n  seguras para remover (${safe.length}):`);
  for (const d of safe) info('git worktree remove "' + d + '"');
  log(`\n  com alterações não commitadas (${dirty.length}):`);
  for (const d of dirty) info(d);
  log(`\n  limpas, com commits fora do HEAD da principal (${ahead.length}):`);
  for (const d of ahead) info(d);
  if (apart.length) {
    log(`\n  à parte (${apart.length}):`);
    for (const d of apart) info(d);
  }
  printMerged();
  process.exit(0);
}

// ── --us <Epic>/<Feature>/<US>. The physical trigger of the "before any US" rule: creates
// the folder with the Sobre.md in the format, creates the Epic and the Feature if missing,
// and puts the line in the note. Without this the rule depends on someone remembering — and
// the US is born crooked to be fixed later. Idempotent: an existing node is not touched.
const argUS = process.argv.find(a => a.startsWith('--us='));
if (argUS || hasFlag('--us')) {
  const target = argUS ? argUS.slice(5) : process.argv[process.argv.indexOf('--us') + 1];
  if (!target || target.startsWith('--')) { err('usage: marvin --us Novos/<Epic>/<Feature>/<US-nome>   (or Manutencao/…)'); process.exit(2); }
  if (OLD_LAYOUT) { err('old layout — run `marvin --migrar` first'); process.exit(1); }
  const parts = normUsPath(target).replace(/^\/+/, '').split('/');
  if (parts.length !== 4 || !['Novos', 'Manutencao'].includes(parts[0])) { err('expected 4 parts: Novos|Manutencao / <Epic> / <Feature> / <US>, e.g. Novos/Pagamentos/Estorno/US-01-parcial (the path of its Sobre.md under Planejamento/ also works)'); process.exit(2); }
  // US-79: --pausar "<wait>" / --ativa edit the frontmatter of an EXISTING US and leave. Own branch: nothing
  // below applies (no chain created, no pointer in the note, no Impacto regenerated — the rest of the file is the human's).
  const pausarArg = process.argv.find(a => a === '--pausar' || a.startsWith('--pausar='));
  const ATIVA = hasFlag('--ativa');
  const ANNOTATED = hasFlag('--anotada');   // US-81: born annotated — one file per annotation, outside the note and the queue
  if (ANNOTATED && (hasFlag('--refinada') || ATIVA || pausarArg)) { err('--anotada is the birth state of a new US — it cannot go with --refinada, --ativa or --pausar'); process.exit(2); }
  if (pausarArg || ATIVA) {
    if (pausarArg && ATIVA) { err('--pausar and --ativa are opposites — pass one'); process.exit(2); }
    const wait = pausarArg ? (pausarArg.startsWith('--pausar=') ? pausarArg.slice(9) : process.argv[process.argv.indexOf('--pausar') + 1] || '').replace(/\s+/g, ' ').trim() : '';
    if (pausarArg && (!wait || wait.startsWith('--'))) { err('usage: marvin --us <caminho> --pausar "<what it is waiting for>"'); process.exit(2); }
    const usFile = path.join(DOCS, 'Planejamento', ...parts, 'Sobre.md');
    let txt; try { txt = fs.readFileSync(usFile, 'utf8'); } catch { err('US not found: ' + target + ' — --pausar/--ativa never create one'); process.exit(1); }
    const fmM = txt.match(/^---(\r?\n)([\s\S]*?)\r?\n---/);
    const node = readNode(usFile);
    if (!fmM || !node || node.tipo !== 'us') { err(target + ' is not a US (frontmatter tipo: us) — only the US level can be paused'); process.exit(1); }
    if (node.estado === 'concluida' || node.estado === 'cancelada') { err(target + ' is ' + node.estado + ' — --pausar/--ativa do not reopen a closed US'); process.exit(1); }
    const today = (() => { const d = new Date(); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); })();
    const eol = fmM[1];
    const keep = fmM[2].split(/\r?\n/).filter(l => !/^(espera|desde):/.test(l));   // estado/espera/desde are rewritten below
    const rawWait = (fmM[2].match(/^espera:[ \t]*(.+?)[ \t]*$/m) || [])[1];   // raw frontmatter value, not node.espera
    const sameWait = pausarArg && node.estado === 'pausada' && rawWait === wait;
    const estado = pausarArg ? 'pausada' : 'ativa';
    const desde = pausarArg ? (node.estado === 'pausada' && node.desde ? node.desde : today) : null;   // changing only the wait keeps `desde`
    const stateLines = ['estado: ' + estado, ...(pausarArg ? ['espera: ' + wait, 'desde: ' + desde] : [])];
    const ix = keep.findIndex(l => /^estado:/.test(l));
    if (ix >= 0) keep.splice(ix, 1, ...stateLines); else keep.push(...stateLines);
    const rumoLine = pausarArg ? `- **${today}** — pausada: ${wait}` : `- **${today}** — volta a ativa`;
    const noop = pausarArg ? sameWait && node.desde : node.estado === 'ativa' && !node.espera && !node.desde;
    if (noop) { info(target + ' already ' + (pausarArg ? 'pausada with this espera' : 'ativa') + ' — nothing written'); process.exit(0); }
    let out = txt.slice(0, fmM.index) + '---' + eol + keep.join(eol) + eol + '---' + txt.slice(fmM.index + fmM[0].length);
    const rm = out.match(/^##[ \t]+Rumo[ \t]*\r?\n([\s\S]*?)(?=^##\s|(?![\s\S]))/m);
    if (rm) {
      const body = rm[1].replace(/\s+$/, ''), tail = rm[1].slice(body.length);
      out = out.slice(0, rm.index) + rm[0].slice(0, rm[0].length - rm[1].length) + body + (body ? eol : '') + rumoLine + (tail || eol) + out.slice(rm.index + rm[0].length);
    } else {
      const ev = out.match(/^##[ \t]+Evidência/m);
      out = ev ? out.slice(0, ev.index) + '## Rumo' + eol + rumoLine + eol + eol + out.slice(ev.index) : out.replace(/\s*$/, '') + eol + eol + '## Rumo' + eol + rumoLine + eol;
    }
    fsw.writeFileSync(usFile, out);
    ok(path.relative(ROOT, usFile).replace(/\\/g, '/') + ' — ' + (pausarArg ? 'pausada: ' + wait : 'estado: ativa (espera/desde removed)'));
    if (ATIVA && node.estado === 'refinada') info('the US was refinada — run `marvin --us ' + target + '` (no flag) to put the pointer in the note');
    process.exit(0);
  }
  const REFINED = hasFlag('--refinada');   // born in the queue, not in the note (US-16)
  log('\x1b[1m--us\x1b[0m — ' + target + (REFINED ? '  (refinada)' : ANNOTATED ? '  (anotada)' : '') + '\n');
  const today = (() => { const d = new Date(); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); })();
  // US-102: a NEW US whose US-NN prefix already lives at another path gets a warning with both paths; it is still
  // written (exit 0). Local Planejamento only: no network, no git, no suggested number.
  if (!fs.existsSync(path.join(DOCS, 'Planejamento', ...parts, 'Sobre.md')) && /^US-\d+$/.test(usKeyOf(target))) {
    const mine = parts.join('/'), key = usKeyOf(target);
    for (const n of planningNodes()) if (n.tipo === 'us' && usKeyOf(n.arq) === key && normUsPath(n.arq) !== mine) warn(key + ' already exists at ' + normUsPath(n.arq) + ' — creating ' + mine + ' too; check the number');
  }
  const types = ['epic', 'feature', 'us'];
  for (let i = 1; i <= 3; i++) {
    const dir = path.join(DOCS, 'Planejamento', ...parts.slice(0, i + 1));
    const sobre = path.join(dir, 'Sobre.md');
    const type = types[i - 1], name = parts[i];
    if (fs.existsSync(sobre)) { info(type + ': ' + parts.slice(0, i + 1).join('/') + ' already exists'); continue; }
    fsw.mkdirSync(dir, { recursive: true });
    const header = `---\ntipo: ${type}\nestado: ${type === 'us' && REFINED ? 'refinada' : type === 'us' && ANNOTATED ? 'anotada' : 'ativa'}\npai: ${i === 1 ? '../../README.md' : '../Sobre.md'}\n---\n# ${name}\n\n**Por quê:** _(uma linha)_\n**Pronto quando:** _(critério verificável)_\n`;
    const body = type === 'us' ? `
## Fluxos ligados
_(link para ${path.relative(dir, path.join(DOCS, 'Contexto', 'Fluxos')).replace(/\\/g, '/')}/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Código tocado
_(crase com o caminho a partir da raiz, e a função depois de um traço — é o que liga a US ao grafo)_

## Time
_(uma linha por etapa. Papéis: base tl · po · dev-front · dev-back · qa · scout; mais design/dba/sec/infra se a atividade pede, e o que ela não usa não entra. Modelo: a partida está no Equipe.md, o degrau mais barato que serve; subir exige motivo. Quem decide, tl/po, não é quem executa. Papel = agente do \`.claude/agents\`, com a skill da etapa depois do \`·\` quando houver. Etapa sem modelo trava a execução.)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Rumo
- **${today}** — aberta.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
` : `
## Filhos
- [${parts[i + 1]}](${parts[i + 1]}/Sobre.md)

## Rumo
- **${today}** — aberta${type === 'epic' ? '' : ', com a primeira US'}.
`;
    fsw.writeFileSync(sobre, header + body);
    ok(type + ': ' + parts.slice(0, i + 1).join('/') + '/Sobre.md');
  }
  // Parent that already existed: adds the new child to the Filhos section, if not there.
  for (let i = 1; i <= 2; i++) {
    const sobre = path.join(DOCS, 'Planejamento', ...parts.slice(0, i + 1), 'Sobre.md');
    const child = parts[i + 1];
    let t; try { t = fs.readFileSync(sobre, 'utf8'); } catch { continue; }
    if (t.includes('](' + child + '/Sobre.md)')) continue;
    const line = '- [' + child + '](' + child + '/Sobre.md)';
    const newContent = /^##\s+Filhos\s*$/m.test(t) ? t.replace(/^(##\s+Filhos\s*\n)([\s\S]*?)(?=^##\s|(?![\s\S]))/m, (m, h, b) => h + b.replace(/\s+$/, '') + '\n' + line + '\n\n') : t + '\n## Filhos\n' + line + '\n';
    fsw.writeFileSync(sobre, newContent);
    ok(parts.slice(0, i + 1).join('/') + '/Sobre.md — child added: ' + child);
  }
  // The line in the note.
  const NOTE_US = path.join(DEST, 'onde_paramos.md');
  const relSobre = path.relative(DEST, path.join(DOCS, 'Planejamento', ...parts, 'Sobre.md')).replace(/\\/g, '/');
  let note = ''; try { note = fs.readFileSync(NOTE_US, 'utf8'); } catch {}
  // In --dry-run the Sobre.md was not written: fall back to the state this run would give it.
  const usState = (readNode(path.join(DOCS, 'Planejamento', ...parts, 'Sobre.md')) || {}).estado || (ANNOTATED ? 'anotada' : REFINED ? 'refinada' : undefined);
  if (!note) warn('onde_paramos.md not found — run marvin first');
  else if (usState && usState !== 'ativa') info('onde_paramos.md — not pointed to: the US is ' + usState + (usState === 'refinada' ? ' (in the queue; when work starts, set estado: ativa and run --us again for the pointer)' : usState === 'anotada' ? ' (annotated, listed by --status; /refinar turns it into refinada in the same file)' : ''));
  else if (note.includes('](' + relSobre + ')')) info('onde_paramos.md already points to it');
  else {
    const line = `- [${parts[3]}](${relSobre}) — aberta ${today}; próximo passo: _(uma frase)_`;
    // Goes at the END of the section's list; the template placeholder leaves on the first US.
    const m = note.match(/^##\s+Em andamento[ \t]*\r?\n([\s\S]*?)(?=^##\s|(?![\s\S]))/m);
    let newText;
    if (m) {
      const body = m[1].replace(/^_\(.*\)_[ \t]*$/gm, '').replace(/<!--[\s\S]*?-->[ \t]*/g, '');
      const lines = body.split(/\r?\n/).filter(l => l.startsWith('- ['));
      const rest = body.split(/\r?\n/).filter(l => !l.startsWith('- [') && l.trim()).join('\n');
      newText = note.slice(0, m.index) + '## Em andamento\n\n' + [...lines, line].join('\n') + '\n' + (rest ? '\n' + rest + '\n' : '') + '\n' + note.slice(m.index + m[0].length);
    } else newText = note + '\n## Em andamento\n\n' + line + '\n';
    fsw.writeFileSync(NOTE_US, newText);
    ok('onde_paramos.md — pointer added');
  }
  // ── Impacto: the graph answers "what will this US break" BEFORE coding. Only once
  // "Código tocado" is filled in — on the first call it is empty, and /us says to run
  // again after filling it. The section is DERIVED and regenerated every run; the mark in
  // the header says so, so nobody hand-edits what the next run overwrites.
  {
    const usFile = path.join(DOCS, 'Planejamento', ...parts, 'Sobre.md');
    const graph = loadGraph();
    if (!graph) info('no graph — `marvin --graphify` gives this US an Impacto section (who depends on what it touches)');
    else {
      const all = touchedByUS(graph);
      const usId = [...all.keys()].find(id => path.resolve(ROOT, all.get(id).no.source_file) === path.resolve(usFile));
      const imp = usId ? usImpact(graph, all, usId) : null;
      if (!imp || !imp.tocados.length) info('Impacto: fill "Código tocado" first, then run this again — the graph will say who depends on it');
      else {
        const lines = ['## Impacto', '', '<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->', '',
          `Toca ${imp.tocados.length} nó(s) de código em ${imp.comunidades.length} comunidade(s)${imp.comunidades.length >= 4 ? ' — **escopo largo**: vale fatiar?' : ''}.`, ''];
        if (imp.dependentes.length) {
          lines.push(`**Quem depende do que ela toca** (${imp.dependentes.length}, até 2 níveis) — é o que o QA precisa cobrir:`);
          for (const [id, level] of imp.dependentes.slice(0, 25)) lines.push(`- ${level === 2 ? '  ' : ''}\`${nodeLabel(graph, id)}\``);
          if (imp.dependentes.length > 25) lines.push(`- … e mais ${imp.dependentes.length - 25}`);
        } else lines.push('Nada depende do que ela toca — folha do grafo.');
        lines.push('');
        if (imp.outras.length) {
          lines.push('**Outras US no mesmo código** — combine antes, não no merge:');
          for (const o of imp.outras.slice(0, 25)) lines.push(`- [${o.us.label}](${path.relative(path.dirname(usFile), path.join(ROOT, o.us.source_file)).replace(/\\/g, '/')}) — ${o.comum.length} nó(s) em comum`);
          if (imp.outras.length > 25) lines.push(`- … e mais ${imp.outras.length - 25}`);
        } else lines.push('Nenhuma outra US passa por este código.');
        lines.push('');
        let txt = fs.readFileSync(usFile, 'utf8');
        const block = lines.join('\n');
        const re = /^## Impacto\s*\n[\s\S]*?(?=^## |(?![\s\S]))/m;
        const newContent = re.test(txt) ? txt.replace(re, block + '\n') : txt.replace(/(^## Rumo)/m, block + '\n$1');
        if (newContent !== txt) { fsw.writeFileSync(usFile, newContent); ok('Impacto — ' + imp.dependentes.length + ' dependent(s), ' + imp.outras.length + ' other US on the same code' + (imp.outras.length ? ': ' + imp.outras.map(o => o.us.label.split(' — ')[0]).join(', ') : '')); }
        else info('Impacto unchanged');
      }
    }
  }
  log('');
  info('now the pass that the rule asks for, in ' + path.relative(ROOT, path.join(DOCS, 'Planejamento', 'README.md')).replace(/\\/g, '/') + ':');
  info('  map what it touches → fill Fluxos ligados and Código tocado · propose the team → Time · propose skills → Skills');
  log('');
  process.exit(0);
}

// ── Gitignored sub-repos (the monorepo case), shared by the step-8b scaffold and --graph-docs.
// Exits != 0 from `git check-ignore` when NOT ignored — and also when there is no git here.
const detectSubRepos = () => {
  const found = [];
  try {
    const subdirs = (rel) => fs.readdirSync(path.join(ROOT, rel), { withFileTypes: true })
      .filter(e => e.isDirectory() && !e.name.startsWith('.') && !IGNORE.has(e.name))
      .map(e => rel ? rel + '/' + e.name : e.name);
    // Depth 2: `repos/<x>` (a parent folder holding the repos) is as common as `<x>`.
    // A top-level dir that is itself a repo is not descended into — its children are its own.
    const consider = (rel) => {
      try {
        execSync('git check-ignore -q "' + rel + '"', { cwd: ROOT, stdio: 'ignore' });
        found.push(rel);
      } catch {}
    };
    for (const top of subdirs('')) {
      if (fs.existsSync(path.join(ROOT, top, '.git'))) { consider(top); continue; }
      try {
        for (const child of subdirs(top)) {
          if (fs.existsSync(path.join(ROOT, child, '.git'))) consider(child);
        }
      } catch {}
    }
  } catch {}
  return found;
};

// ── The docs side of graph.json: Marvin's doc nodes and edges, appended by regex (zero LLM).
// Used by step 8b and by --graph-docs (the post-commit hook, after `graphify update .`).
// `_origin: 'marvin'` marks what is ours: removed and regenerated every run, so it is idempotent.
function mergeDocs(GRAPH, subRepos) {
  if (!fs.existsSync(GRAPH) || !fs.existsSync(DOCS)) return;
  let g = null;
  try { g = JSON.parse(fs.readFileSync(GRAPH, 'utf8')); } catch {}
  if (!g || !Array.isArray(g.nodes)) return;
  // `extract` writes `edges`; after `cluster-only` the file comes out in networkx
  // format, with `links`. The append respects whatever it finds.
  const KEY = Array.isArray(g.links) ? 'links' : 'edges';
  g.edges = g[KEY] || [];
  const before = JSON.stringify({ n: g.nodes.filter(n => n._origin === 'marvin'), e: g.edges.filter(e => e._origin === 'marvin') });
  g.edges = g.edges.filter(e => e._origin !== 'marvin');
  // US-66: graphify >= 0.9.37 indexes the .md itself, with the SAME id docsGraph generates
  // (and a foreign `_origin`). docsGraph runs first and every node whose id it generates is
  // dropped, so a graphify doc node never survives next to ours as a duplicate.
  const ids = new Set(g.nodes.filter(n => n._origin !== 'marvin').map(n => n.id));
  const { novosNos: newNodes, novasArestas: newEdges, avisos: warnings } = docsGraph(ids, subRepos);
  const newIds = new Set(newNodes.map(n => n.id));
  const nMarvin = g.nodes.filter(n => n._origin === 'marvin').length;
  const kept = g.nodes.filter(n => n._origin !== 'marvin' && !newIds.has(n.id));
  // Foreign doc nodes dropped here (an already-duplicated graph) must reach the disk too.
  const dropped = g.nodes.length - kept.length - nMarvin;
  g.nodes = kept;
  g.nodes.push(...newNodes);
  g.edges.push(...newEdges);
  if (KEY !== 'edges') { g[KEY] = g.edges; delete g.edges; }
  const after = JSON.stringify({ n: newNodes, e: newEdges });
  const docsChanged = before !== after || dropped > 0;
  if (docsChanged) {
    // Preserves the mtime: the freshness check compares code against the
    // EXTRACTION TIME, and appending docs re-extracted nothing.
    let st = null; try { st = fs.statSync(GRAPH); } catch {}
    fsw.writeFileSync(GRAPH, JSON.stringify(g, null, 1));
    if (!DRY && st) { try { fs.utimesSync(GRAPH, st.atime, st.mtime); } catch {} }
  }
  ok('knowledge base in the graph — ' + newNodes.length + ' doc node(s), ' + newEdges.length + ' edge(s)' + (docsChanged ? '' : ' (unchanged)'));
  if (warnings.length) {
    warn(warnings.length + ' link(s) from docs to code did not land on a node:');
    warnings.slice(0, 8).forEach(a => info('  ' + a));
    if (warnings.length > 8) info('  … and ' + (warnings.length - 8) + ' more');
  }
  info('  try:  graphify affected "<function>"   — which US and which code depend on it');
}


// ── --graph-docs. Only the docs side of an existing graph.json: what the post-commit hook runs
// after `graphify update .`, which rewrites the graph and drops these nodes. No scaffold.
if (hasFlag('--graph-docs')) {
  const GRAPH = path.join(ROOT, 'graphify-out', 'graph.json');
  if (!fs.existsSync(GRAPH)) {
    info('--graph-docs: no graphify-out/graph.json here — nothing to do (build one with `marvin --graphify`)');
    process.exit(0);
  }
  mergeDocs(GRAPH, detectSubRepos());
  process.exit(0);
}

// ── --fechar. The drift: what changed in git and is NOT in any active US's "Código
// tocado". Either the US map is incomplete, or the US leaked out of scope — both are things
// to record before closing, and nobody sees them without checking the diff against the
// graph. Read-only; /fechar calls this and then --status. "Changed" = uncommitted + today's commits.
if (hasFlag('--fechar')) {
  log('\x1b[1m--fechar\x1b[0m — drift between the diff and the active USs (read-only)\n');
  if (OLD_LAYOUT) { warn('old layout — run `marvin --migrar` first'); process.exit(1); }
  // US-24: git runs at the root AND in every sub-repo (a nested .git hides its files from the
  // root's status). null = git refused (not '' = clean): a silent "clean" is the failure this guards.
  const git = (r, args) => { try { return execSync('git ' + args, { cwd: path.join(ROOT, r), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; } };
  const changed = new Map();   // file (prefixed with the sub-repo) → repo ('' = root)
  for (const r of ['', ...repoDirs()]) {
    // a broken/empty .git is skipped by git, which then walks UP to the parent repo: --show-prefix
    // is non-empty exactly then, so the folder is not a repo of its own
    if (r && git(r, 'rev-parse --show-prefix') !== '\n') { warn(r + ' has a .git that git does not accept as a repository — its changes are NOT checked'); continue; }
    const pre = r ? r + '/' : '';
    // -z: NUL-separated and never quoted (plain output quotes names with spaces/non-ASCII, and the
    // quote hid the extension). A rename/copy is "XY new\0old\0": the origin record is skipped.
    const st = (git(r, 'status --porcelain -z --untracked-files=all') || '').split('\0');
    for (let i = 0; i < st.length; i++) { const f = st[i].slice(3); if (/[RC]/.test(st[i].slice(0, 2))) i++; if (f && !f.endsWith('/')) changed.set(pre + f, r); }
    for (const f of (git(r, 'log --since=midnight --name-only --format= -z') || '').split('\0')) if (f.trim()) changed.set(pre + f, r);
  }
  const CODE_EXT_F = /\.(js|mjs|cjs|jsx|ts|tsx|py|go|rs|java|kt|rb|php|cs|c|h|cpp|hpp|swift|scala|ex|exs|lua|sh|sql)$/i;
  const changedCode = [...changed.keys()].filter(f => CODE_EXT_F.test(f) && !f.startsWith(path.relative(ROOT, DOCS).replace(/\\/g, '/') + '/'));
  if (!changed.size) { ok('nothing changed since midnight and nothing uncommitted'); process.exit(0); }
  info(changed.size + ' file(s) changed (uncommitted + commits since midnight), ' + changedCode.length + ' of them code');
  const graph = loadGraph();
  const all = touchedByUS(graph);
  // Counts the active US AND the one concluded TODAY (last Rumo dated today): today's
  // work does not become "drift" just because the release already went out.
  const todayStr = (() => { const d = new Date(); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); })();
  const concludedToday = (t) => { const n = readNode(path.join(ROOT, t.no.source_file)); const u = n && n.rumo.length ? n.rumo[n.rumo.length - 1].data : null; return !!u && String(u.getDate()).padStart(2, '0') + '/' + String(u.getMonth() + 1).padStart(2, '0') + '/' + u.getFullYear() === todayStr; };
  const active = [...all.values()].filter(t => t.no.estado === 'ativa' || (t.no.estado === 'concluida' && concludedToday(t)));
  // files each active US declares: the graph node (source_file) plus the backtick paths of its
  // Sobre.md (readNode → canonFile, the US-23b resolution), so it works without a graph too
  const filesOf = (t) => {
    const s = new Set(); for (const id of t.ids) { const n = graph && graph.nos.get(id); if (n && n.source_file) s.add(canonFile(n.source_file.replace(/\\/g, '/'))); }
    const rn = readNode(path.join(ROOT, t.no.source_file));
    for (const f of rn ? rn.tocados : []) {
      s.add(f);
      if (repoDirs().length && !repoDirs().some(r => f.startsWith(r + '/')) && !fs.existsSync(path.join(ROOT, f)) && repoDirs().filter(r => fs.existsSync(path.join(ROOT, r, f))).length > 1)
        warn(t.no.label.split(' — ')[0] + ': `' + f + '` is ambiguous (exists in 2+ repos) — it covers nothing; write it with the repos/<x>/ prefix');
    }
    return s;
  };
  const covered = new Map();
  for (const t of active) for (const f of filesOf(t)) covered.set(f, t);
  const outside = changedCode.filter(f => !covered.has(f));
  const inside = changedCode.filter(f => covered.has(f));
  if (inside.length) { ok(inside.length + ' changed file(s) are in an active US:'); inside.forEach(f => info('  ' + f + '  → ' + covered.get(f).no.label.split(' — ')[0])); }
  if (!active.length) warn('no active US with "Código tocado" — the diff belongs to nobody on record');
  if (outside.length) {
    warn(outside.length + ' changed code file(s) are in NO active US — the map is incomplete, or the work leaked out of scope:');
    outside.sort((x, y) => (changed.get(x) || '').localeCompare(changed.get(y) || '') || x.localeCompare(y));   // grouped by repo; '' (root) first
    let lastRepo;
    outside.slice(0, 15).forEach(f => {
      if (repoDirs().length && changed.get(f) !== lastRepo) { lastRepo = changed.get(f); info((lastRepo || '(root)') + ':'); }
      // hint: does some active US depend on this file (2 levels)? then it is probably hers.
      let hint = '';
      if (graph) {
        const fileIdOf = f.replace(/\.[^./]+$/, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();
        for (const t of active) { const imp = usImpact(graph, all, [...all.keys()].find(k => all.get(k) === t)); if (imp && imp.dependentes.some(([id]) => id === fileIdOf || (graph.contidoEm.get(id) === fileIdOf))) { hint = '  (depends on what ' + t.no.label.split(' — ')[0] + ' touches — hers?)'; break; } }
      }
      info('  ' + f + hint);
    });
    if (outside.length > 15) info('  … and ' + (outside.length - 15) + ' more');
    info('add them to "Código tocado" of the US that did it, or open the US that was missing (marvin --us)');
    log('');
    process.exit(1);
  }
  ok('every changed code file is declared by an active US');
  log('');
  process.exit(0);
}

// ── --release <version>. Closes the cycle US → Rumo → Evidência → Release, the only step
// that was still manual — and where the note inflates again. Reads every `concluida` US
// that is in no Releases/*.md, REQUIRES Evidência (no escape hatch: whoever wants to mark
// without one writes `_(sem evidência: hotfix)_` in the node and the decision is on record),
// writes the index and removes the lines from the note. No tag, commit or bump — that is
// the human's decision; it suggests the tag.
//
// Invariant 1 here: the release is written BEFORE the note (if it dies midway, what is left
// is a "dirty" note that --status flags — never a US gone without record); only the line
// whose href matches EXACTLY the US that went in leaves the note; and the count is checked
// before writing. Date from git, not from `new Date()`: the index has to be reproducible.
const argRelease = process.argv.find(a => a.startsWith('--release='));
if (argRelease || hasFlag('--release')) {
  const version = argRelease ? argRelease.slice(10) : process.argv[process.argv.indexOf('--release') + 1];
  if (!version || version.startsWith('--')) { err('usage: marvin --release <versao>'); process.exit(2); }
  if (OLD_LAYOUT) { err('old layout — run `marvin --migrar` first'); process.exit(1); }
  log('\x1b[1m--release\x1b[0m — ' + version + '\n');
  const relDir = path.join(DOCS, 'Releases');
  const target = path.join(relDir, version + '.md');
  if (fs.existsSync(target)) { err('Releases/' + version + '.md already exists — nothing touched (a release is written once)'); process.exit(1); }

  // USs that already shipped: every href inside Releases/*.md, resolved.
  // A release from before USs existed (no "US-<n>" at all) has nothing to protect — warn only when it names USs in another format.
  const shipped = shippedHrefs(relDir, f => warn('Releases/' + f + ' names USs but has no "- [US](path)" line — not in the expected format, so it protects nothing'));
  const nodes = planningNodes();
  let noFrontmatter = 0;
  (function walk(d, depth = 0) {
    if (depth > 8) return;
    let entries; try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.name === 'Sobre.md' && !(readNode(p) || {}).tipo) noFrontmatter++;
    }
  })(path.join(DOCS, 'Planejamento'));
  if (noFrontmatter) warn(noFrontmatter + ' Sobre.md without `tipo:` in the frontmatter — invisible to --release');

  const concluded = nodes.filter(n => n.tipo === 'us' && n.estado === 'concluida' && !shipped.has(path.resolve(n.arq)))
    .sort((a, b) => a.arq.localeCompare(b.arq));
  if (!concluded.length) { ok('no US with estado: concluida outside a release — nothing to write'); process.exit(0); }
  const noEvidence = concluded.filter(n => !n.comEvidencia);
  if (noEvidence.length) {
    err(noEvidence.length + ' concluida US without Evidência — nothing written:');
    noEvidence.forEach(n => info('  ' + n.titulo + '  (' + path.relative(ROOT, n.arq).replace(/\\/g, '/') + ')'));
    info('fill the Evidência section (PR, test, screenshot). No flag skips this: write `_(sem evidência: <motivo>)_` in the node if that is the decision.');
    process.exit(1);
  }

  // Date of the last commit — reproducible; without git, it is left to the human.
  let data = '_(data)_';
  try { data = execSync('git log -1 --format=%cs', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || data; } catch {}
  const lineOf = (n) => '- [' + n.titulo + '](' + path.relative(relDir, n.arq).replace(/\\/g, '/') + ') — evidência: ' + n.evidencia.split(/\r?\n/)[0].replace(/^- /, '').trim();
  const content = '# ' + version + ' — ' + data + '\n\n' + concluded.map(lineOf).join('\n') + '\n';

  // The note: only the line whose href resolves to a US that went in leaves. Checked before writing.
  const NOTE_R = path.join(DEST, 'onde_paramos.md');
  let note = ''; try { note = fs.readFileSync(NOTE_R, 'utf8'); } catch {}
  const included = new Set(concluded.map(n => path.resolve(n.arq)));
  const lines = note.split(/\r?\n/);
  const leaves = (l) => { const m = l.match(/^- \[[^\]]*\]\(([^)\s#]+)/); return !!m && included.has(path.resolve(DEST, m[1])); };
  const removed = lines.filter(leaves).length;
  const newNote = lines.filter(l => !leaves(l)).join('\n');
  if (lines.length - newNote.split('\n').length !== removed) { err('line count mismatch while editing the note — nothing written'); process.exit(1); }

  log('  Releases/' + version + '.md' + (DRY ? '  (dry-run — this is what it would contain)' : '') + ':');
  content.trimEnd().split('\n').forEach(l => info('  ' + l));
  fsw.mkdirSync(relDir, { recursive: true });
  fsw.writeFileSync(target, content);
  ok('Releases/' + version + '.md — ' + concluded.length + ' US');
  if (removed) { fsw.writeFileSync(NOTE_R, newNote); ok('onde_paramos.md — ' + removed + ' pointer(s) removed'); }
  else info('onde_paramos.md — none of these US was in the note');
  const inNote = concluded.length - removed;
  if (inNote) info(inNote + ' of them were not in the note (fine — they were never pointed to)');
  log('');
  info('not done, on purpose — yours to run:');
  info('  git add -A && git commit -m "chore: ' + version + '" && git tag -a v' + version + ' -m "' + version + '"');
  log('');
  process.exit(0);
}

// ── --migrar. Old layout (08_Memoria/, 10_Decisoes/…) → graph layout. Done three times
// by hand on real projects the same day, always in the same order: backup → memory →
// decisions → sources → leftovers → links. What takes judgment (the note's content, which
// file is an Epic) stays out and is said at the end. Invariant 1 at every step: copy,
// check, only then delete. After it, the normal run creates the templates and repoints the junction.
if (hasFlag('--migrar')) {
  log('\x1b[1m--migrar\x1b[0m — old layout → graph layout\n');
  if (!OLD_LAYOUT) { ok('nothing to migrate: this base is already on the graph layout'); process.exit(0); }
  const dest = path.join(DOCS, '99_Backup', 'antes-do-grafo');
  if (fs.existsSync(dest) && !DRY) { err('99_Backup/antes-do-grafo already exists — a previous --migrar stopped halfway. Look at it before running again.'); process.exit(1); }
  const countFiles = (d) => { let n = 0; (function w(x) { let es; try { es = fs.readdirSync(x, { withFileTypes: true }); } catch { return; } for (const e of es) e.isDirectory() ? w(path.join(x, e.name)) : n++; })(d); return n; };
  // 1. backup of everything, except 99_Backup itself
  let n = 0;
  (function cp(dir, rel = '') {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (rel === '' && e.name === '99_Backup') continue;
      const p = path.join(dir, e.name), r = path.join(rel, e.name);
      if (e.isDirectory()) { fsw.mkdirSync(path.join(dest, r), { recursive: true }); cp(p, r); }
      else { fsw.mkdirSync(path.dirname(path.join(dest, r)), { recursive: true }); fsw.copyFileSync(p, path.join(dest, r)); n++; }
    }
  })(DOCS);
  if (!DRY && countFiles(dest) !== n) { err('backup copied ' + countFiles(dest) + ' of ' + n + ' files — aborting, nothing moved'); process.exit(1); }
  ok('backup: ' + n + ' files → ' + path.relative(ROOT, dest).replace(/\\/g, '/'));
  const move = (src, dst) => {
    if (!fs.existsSync(src)) return false;
    if (fs.existsSync(dst)) { warn('exists, left alone: ' + path.relative(DOCS, dst)); return false; }
    fsw.mkdirSync(path.dirname(dst), { recursive: true });
    fsw.copyFileSync(src, dst);
    if (!DRY && fs.statSync(src).size !== fs.statSync(dst).size) { err('size differs after copy: ' + src); process.exit(1); }
    fsw.unlinkSync(src);
    info(path.relative(DOCS, src).replace(/\\/g, '/') + '  →  ' + path.relative(DOCS, dst).replace(/\\/g, '/'));
    return true;
  };
  // 2. the whole memory (the junction is repointed by the normal run, which sees 08_Memoria vanish)
  const m8 = path.join(DOCS, '08_Memoria');
  for (const f of fs.readdirSync(m8)) move(path.join(m8, f), path.join(DOCS, 'Memoria', f));
  if (!DRY) fs.rmdirSync(m8);
  ok('08_Memoria/ → Memoria/');
  // 3. decisions → Contexto/Arquitetura (the old README goes to the backup: the new layout has its own)
  const d10 = path.join(DOCS, '10_Decisoes');
  if (fs.existsSync(d10)) {
    for (const f of fs.readdirSync(d10)) {
      const p = path.join(d10, f);
      if (f === 'README.md') { move(p, path.join(DOCS, '99_Backup', '10_Decisoes-README.md')); continue; }
      if (fs.statSync(p).isDirectory()) { warn('10_Decisoes/' + f + '/ is a folder — left for you: features go to Planejamento/, reports to Fontes/'); continue; }
      move(p, path.join(DOCS, 'Contexto', 'Arquitetura', f));
    }
    try { if (!DRY) fs.rmdirSync(d10); ok('10_Decisoes/ → Contexto/Arquitetura/'); } catch { warn('10_Decisoes/ not empty — see above'); }
  }
  // 4. sources and the old index
  move(path.join(DOCS, '00_Fontes_Externas.md'), path.join(DOCS, 'Fontes', 'Externas.md'));
  move(path.join(DOCS, '00_Inicio.md'), path.join(DOCS, '99_Backup', '00_Inicio.md'));
  // 5. empty leftovers
  for (const d of ['11_Sessoes', '90_Anexos']) {
    const p = path.join(DOCS, d);
    if (!fs.existsSync(p)) continue;
    if (fs.readdirSync(p).length) { warn(d + '/ is not empty — left for you'); continue; }
    if (!DRY) fs.rmdirSync(p); info(d + '/ removed (empty)');
  }
  // 6. links: the paths that changed, in the base .md files and in the root pointers
  const swaps = [[/08_Memoria\//g, 'Memoria/'], [/10_Decisoes\/README\.md/g, '99_Backup/10_Decisoes-README.md'], [/10_Decisoes\//g, 'Contexto/Arquitetura/'], [/00_Fontes_Externas\.md/g, 'Fontes/Externas.md']];
  const targets = [];
  (function w(d, depth = 0) { if (depth > 6) return; let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== '99_Backup') w(p, depth + 1); } else if (e.name.endsWith('.md')) targets.push(p); } })(DOCS);
  for (const f of ['AGENTS.md', 'CLAUDE.md']) if (fs.existsSync(path.join(ROOT, f))) targets.push(path.join(ROOT, f));
  (function w(d) { let es; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const e of es) { const p = path.join(d, e.name); e.isDirectory() ? w(p) : e.name.endsWith('.md') && targets.push(p); } })(path.join(ROOT, '.claude'));
  let files = 0, refs = 0;
  for (const f of targets) {
    let t; try { t = fs.readFileSync(f, 'utf8'); } catch { continue; }
    let newContent = t, k = 0;
    for (const [re, sub] of swaps) newContent = newContent.replace(re, () => { k++; return sub; });
    if (k) { fsw.writeFileSync(f, newContent); files++; refs += k; }
  }
  ok(refs + ' path reference(s) rewritten in ' + files + ' file(s)');
  log('');
  info('left for you — it takes judgment, not a script:');
  info('  · the note: it is a list of pointers now. What it says today goes to the Rumo of the node that owns it');
  info('  · specs and feature files at the root of the base: one folder per Epic/Feature under Planejamento/');
  info('  · then run:  marvin          (creates the templates, re-points the junction)');
  info('               marvin --status (shows what is still inconsistent)');
  log('');
  process.exit(0);
}

// Cost matrix (team glossary): planner/architect on Opus · medium; locate/explore on Haiku · low;
// everything else Sonnet · medium. Applied to every agent THIS run installs, never to one that already existed.
const eccCost = (id) => /^(planner|architect|code-architect)$/.test(id) ? ['opus', 'medium']
  : /^(code-explorer|docs-lookup)$/.test(id) ? ['haiku', 'low'] : ['sonnet', 'medium'];
// Rewrites the frontmatter of an ECC agent (model/effort from the matrix, the phrases that make it call itself dropped)
// and appends the hand-back and minimal-scope blocks to the end of the body.
const eccAgent = (txt, id) => {
  const m = txt.match(/^(---\r?\n)([\s\S]*?)(\r?\n---)/);
  if (!m) return txt;
  const nl = m[1].slice(3), [model, effort] = eccCost(id);
  let head = m[2];
  const setKey = (k, v) => { const re = new RegExp('^' + k + ':[ \\t]*.*$', 'm'); head = re.test(head) ? head.replace(re, () => k + ': ' + v) : head + nl + k + ': ' + v; };
  setKey('model', model); setKey('effort', effort);
  // Mapped on the whole catalog (67 agents, 65 trigger sentences: "MUST BE USED", "Use for all…", "Use
  // proactively…", "Use when <lang>…", "Automatically detects…"): the FIRST sentence says what the agent
  // is; every later one says when to call it. Only the first stays — the Time row decides the call.
  head = head.replace(/^description:[ \t]*(.*)$/m, (all, d) => {
    if (/^[>|]/.test(d) || !d) return all;   // block scalar: not rewritten blindly
    const plain = /^(["'])(.*)\1\s*$/.test(d) ? d.replace(/^(["'])(.*)\1\s*$/, '$2') : d;
    let first = plain.split(/(?<=[.!?])\s+/)[0].trim();
    if (/must be used|proactiv|automatically|immediately|^use\b|^invoke\b|^call\b/i.test(first)) first = '';
    return 'description: ' + (first ? first + ' ' : '') + 'Chame quando a linha do Time indicar este papel.';
  });
  // MIT asks for attribution: the copy says where it came from (a YAML comment, ignored by the loader).
  if (!/^# origem: ECC/m.test(head)) head += nl + '# origem: ECC (MIT) — https://github.com/affaan-m/ECC — model/effort pela matriz do Marvin';
  let out = txt.slice(0, m.index) + m[1] + head + m[3] + txt.slice(m.index + m[0].length);
  // The copy also carries the hand-back and minimal-scope rules every executing agent follows (the ECC
  // original has neither). Each block is appended once: a text that already has it is left alone.
  const blocks = [];
  if (!txt.includes('etapa mais difícil que o Time previu')) blocks.push([
    '## Devolução: etapa mais difícil que o Time previu', '',
    'Seu esforço vem fixado na chamada e você não o muda. Se, no meio, a etapa bater num sinal alto que o *Time* não listou (spec ambígua, toca invariante fora do combinado, escopo maior que o pedido), **pare e devolva** a quem chamou: `etapa mais difícil que o Time previu: <sinal>`, com o `git diff --stat` do que já mexeu ou "não alterei nada". Não tente resolver; quem chamou leva ao `tl`, que decide a subida.'].join(nl));
  if (!txt.includes('## Escopo mínimo')) blocks.push([
    '## Escopo mínimo', '',
    'Faça só o que o *Pronto quando* da etapa pede; reutilize o que já existe antes de escrever; diff pequeno é meta. **Nunca corte caso de borda que o *Pronto quando* lista ou que a idempotência exige.**',
    'Ao depurar: reproduza a falha, ache a causa, corrija na origem (não no sintoma) e deixe um teste.',
    'Ao entregar, liste o que passou do pedido e por quê; legado só se o dono mandar. Antes de dar por pronto, releia o *Pronto quando* item a item.'].join(nl));
  if (blocks.length) out += (out.endsWith('\n') ? '' : nl) + nl + blocks.join(nl + nl) + nl;
  return out;
};

// Copies ONE item from the ECC catalog (kind 'agent' | 'skill'): shared by the install (`ecc modo: tudo`) and `--ecc <id>`.
// A destination that exists is the human's (invariant 2): never touched. Writes go through fsw (honest --dry-run).
const eccPut = (kind, id) => {
  const agent = kind === 'agent', sub = agent ? 'agents' : 'skills';
  const src = path.join(ECC_ROOT, sub, agent ? id + '.md' : id), outDir = path.join(ROOT, '.claude', sub);
  const dest = path.join(outDir, agent ? id + '.md' : id), rel = '.claude/' + sub + '/' + id + (agent ? '.md' : '');
  if (!fs.existsSync(src)) { info('ecc: ' + kind + ' ' + id + ' not in the catalog — skipped'); return false; }
  if (fs.existsSync(dest)) { info(rel + ' already exists'); return false; }
  fsw.mkdirSync(outDir, { recursive: true });
  if (agent) { fsw.writeFileSync(dest, eccAgent(fs.readFileSync(src, 'utf8'), id)); ok(rel + ' ← ecc (' + eccCost(id).join(' · ') + ')'); }
  else { fsw.cpSync(src, dest, { recursive: true }); ok(rel + ' ← ecc'); }
  return true;
};

// US-136C: the id of an ECC item is one path segment; this regex runs BEFORE any path is built from it (no traversal).
const ECC_ID = /^[a-z0-9][a-z0-9._-]*$/i;
// Files and folders of a copied skill, relative, folders as `name/`; `linked` = a symlink/junction anywhere inside (lstat).
const eccTree = (dir) => {
  const out = []; let linked = false;
  (function walk(d, pre) {
    for (const e of fs.readdirSync(d)) {
      const p = path.join(d, e), r = pre + e, st = fs.lstatSync(p);
      if (st.isSymbolicLink()) { linked = true; continue; }
      if (st.isDirectory()) { out.push(r + '/'); walk(p, r + '/'); } else out.push(r);
    }
  })(dir, '');
  return { files: out.sort(), linked };
};
// State of one copy in `.claude/`: absent | project (not an ECC copy: never touched) | link (symlink at the copy, inside it, or
// in `.claude` / `.claude/<agents|skills>` above it) | removable (identical to what the catalog would give now) |
// edited (marked/known, but differs: edited, or the catalog changed) | unreadable (a read failed: never removed, not even forced).
const eccState = (kind, id) => {
  const agent = kind === 'agent', sub = agent ? 'agents' : 'skills';
  const dest = path.join(ROOT, '.claude', sub, agent ? id + '.md' : id), src = path.join(ECC_ROOT, sub, agent ? id + '.md' : id);
  let st; try { st = fs.lstatSync(dest); } catch { return 'absent'; }
  // a link ABOVE the copy would send the removal outside the project (ROOT itself being a link is fine)
  for (const up of [path.join(ROOT, '.claude'), path.join(ROOT, '.claude', sub)]) { try { if (fs.lstatSync(up).isSymbolicLink()) return 'link'; } catch { return 'unreadable'; } }
  if (st.isSymbolicLink()) return 'link';
  try {
    if (agent) {
      if (!st.isFile()) return 'project';
      const txt = fs.readFileSync(dest, 'utf8'), fm = txt.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (!fm || !/^# origem: ECC/m.test(fm[1])) return 'project';
      return fs.existsSync(src) && txt === eccAgent(fs.readFileSync(src, 'utf8'), id) ? 'removable' : 'edited';
    }
    if (!fs.existsSync(src) || !st.isDirectory()) return 'project';
    const a = eccTree(dest), b = eccTree(src);
    if (a.linked) return 'link';
    if (b.linked || a.files.join('\n') !== b.files.join('\n')) return 'edited';
    for (const f of a.files) if (!f.endsWith('/') && !fs.readFileSync(path.join(dest, f)).equals(fs.readFileSync(path.join(src, f)))) return 'edited';
    return 'removable';
  } catch { return 'unreadable'; }
};
// Every copy in `.claude/` that is marked ECC (agent: the `# origem: ECC` mark; skill: the id exists in the catalog).
const eccCopies = () => {
  const out = [];
  let ags = []; try { ags = fs.readdirSync(path.join(ROOT, '.claude', 'agents')).filter(f => f.endsWith('.md') && f !== 'README.md').map(f => f.slice(0, -3)); } catch {}
  for (const id of ags) { const s = eccState('agent', id); if (s !== 'project' && s !== 'absent') out.push({ kind: 'agent', id, state: s }); }
  let sks = []; try { sks = fs.readdirSync(path.join(ROOT, '.claude', 'skills')); } catch {}
  for (const id of sks) { const s = ECC_ID.test(id) ? eccState('skill', id) : 'project'; if (s !== 'project' && s !== 'absent') out.push({ kind: 'skill', id, state: s }); }
  return out;
};
// Adds ids to the `ecc fora:` line of the record (same tolerance as ECC_OUT, style and line ending kept), or appends the line.
// The record is never created here. Writes only through fsw. Ids go in lowercase (`ECC_OUT` compares case-sensitively and the
// catalog ids are lowercase). Returns false only when the write failed.
const eccNoteOut = (ids) => {
  ids = [...new Set(ids.map(s => s.toLowerCase()))];
  let t; try { t = fs.readFileSync(RECORD, 'utf8'); } catch { warn(RECORD_REL + ' not found — ' + ids.join(', ') + ' not recorded in `ecc fora:` (the install may offer it again)'); return true; }
  const m = t.match(/^([ \t>*-]*`?ecc fora:[ \t]*)([^\r\n]*)/m);
  const nl = t.includes('\r\n') ? '\r\n' : '\n';
  let next;
  if (m) {
    const have = new Set(m[2].replace(/`/g, '').split(/[,\s]+/).filter(Boolean)), add = ids.filter(id => !have.has(id));
    if (!add.length) return true;
    const [, body, tail] = m[2].match(/^(.*?)([ \t]*`?[ \t]*)$/);
    const sep = body ? ', ' : /[ \t]$/.test(m[1]) ? '' : ' ';
    next = t.slice(0, m.index) + m[1] + body + sep + add.join(', ') + tail + t.slice(m.index + m[0].length);
  } else next = t + (t === '' || /\n$/.test(t) ? '' : nl) + 'ecc fora: ' + ids.join(', ') + nl;
  try { fsw.writeFileSync(RECORD, next); } catch (e) { err(RECORD_REL + ' not written (' + e.message + ') — copies were removed; note by hand in `ecc fora:`: ' + ids.join(', ')); return false; }
  ok(RECORD_REL + ': `ecc fora:` ← ' + ids.join(', ') + (DRY ? ' (dry-run)' : ''));
  return true;
};

// ── --ecc (US-136). Read-only list of what the project's plan suggests, or `--ecc <id>[,<id>]` / `--ecc=<id>` copies from
// the catalog; `--ecc --remover <id>[,<id>] | --todos [--forcar]` removes copies (US-136C). Exits here: nothing else of the
// base is assembled or changed. Catalog absent = warning, exit 0.
if (process.argv.some(a => a === '--ecc' || a.startsWith('--ecc='))) {
  const i = process.argv.indexOf('--ecc'), eq = process.argv.find(a => a.startsWith('--ecc='));
  const next = i >= 0 ? process.argv[i + 1] : undefined;
  const ri = process.argv.indexOf('--remover'), req = process.argv.find(a => a.startsWith('--remover='));
  const REMOVE = ri >= 0 || !!req, ALL = hasFlag('--todos'), FORCE = hasFlag('--forcar');
  const rnext = ri >= 0 ? process.argv[ri + 1] : undefined;
  const ids = [...new Set((REMOVE ? (req ? req.slice(10) : rnext && !rnext.startsWith('-') ? rnext : '')
    : eq ? eq.slice(6) : next && !next.startsWith('-') ? next : '').split(',').map(s => REMOVE ? s.trim().toLowerCase() : s.trim()).filter(Boolean))];
  log('\x1b[1m--ecc\x1b[0m — ' + (REMOVE ? 'remove ECC copies' : ids.length ? 'copy from the ECC catalog' : 'what this project suggests (read-only)') + (DRY ? ' (dry-run)' : '') + '\n');
  if (REMOVE && !ids.length && !ALL) { err('usage: marvin --ecc --remover <id>[,<id>]   or   marvin --ecc --remover --todos   (--forcar only with a named id, for an edited copy)'); process.exit(1); }
  if (!fs.existsSync(path.join(ECC_ROOT, 'agents'))) {
    warn('ecc: catalog not found at ' + ECC_ROOT + ' — add it by hand (claude plugin marketplace add affaan-m/ECC) and rerun' + (REMOVE ? '; without it a copy cannot be compared, so nothing is removed' : ''));
    process.exit(0);
  }
  if (REMOVE) {
    // `--todos` never forces: an edited copy is only listed, and `--forcar` is for an id NAMED on the command line.
    if (ALL && ids.length) warn('ecc: --todos given, so the named id(s) ' + ids.join(', ') + ' were ignored — name them without --todos to remove one');
    const targets = ALL ? eccCopies() : [];
    if (!ALL) for (const id of ids) {
      if (!ECC_ID.test(id)) { warn('ecc: "' + id + '" is not a valid id — skipped'); continue; }
      const found = ['agent', 'skill'].map(kind => ({ kind, id, state: eccState(kind, id) })).filter(c => c.state !== 'absent');
      if (!found.length) { ECC_OUT.has(id) ? info('ecc: ' + id + ' — already removed') : warn('ecc: ' + id + ' has no copy in .claude/agents nor .claude/skills — nothing to remove'); continue; }
      targets.push(...found);
    }
    if (ALL && !targets.length) info('no ECC copy in this project');
    const gone = [];
    for (const { kind, id, state } of targets) {
      const agent = kind === 'agent', rel = '.claude/' + (agent ? 'agents/' + id + '.md' : 'skills/' + id), dest = path.join(ROOT, rel);
      if (state === 'project') { warn(rel + ' is not an ECC copy (no `# origem: ECC` mark / id not in the catalog) — it is the project\'s, never removed'); continue; }
      if (state === 'link') { warn(rel + ' is or contains a symlink/junction — not removed (remove it by hand)'); continue; }
      if (state === 'unreadable') { warn(rel + ' could not be read — not removed, not even with --forcar'); continue; }
      if (state === 'edited' && (!FORCE || ALL)) { warn(rel + ' — edited, or the catalog changed since the copy — not removed; to remove anyway:  marvin --ecc --remover ' + id + ' --forcar'); continue; }
      if (DRY) { info('would remove ' + rel + (state === 'edited' ? ' (edited, --forcar)' : '')); gone.push(id); continue; }
      try { fsw.rmSync(dest, { recursive: true }); } catch (e) { err(rel + ' not removed: ' + e.message); continue; }
      if (fs.existsSync(dest)) { err(rel + ' still exists after the removal — not recorded in `ecc fora:`'); continue; }
      ok(rel + ' removed' + (state === 'edited' ? ' (edited, --forcar)' : ''));
      gone.push(id);
    }
    if (gone.length && !eccNoteOut(gone)) process.exit(1);
    process.exit(0);
  }
  if (!ids.length) {
    const seen = new Set();
    for (const c of ECC_PLAN) for (const [kind, list] of [['agent', c.agents], ['skill', c.skills]]) for (const id of list) {
      if (seen.has(kind + id)) continue; seen.add(kind + id);
      const agent = kind === 'agent', sub = agent ? 'agents' : 'skills';
      const state = ECC_OUT.has(id) ? 'in `ecc fora:`'
        : !fs.existsSync(path.join(ECC_ROOT, sub, agent ? id + '.md' : id)) ? 'not in the catalog'
        : fs.existsSync(path.join(ROOT, '.claude', sub, agent ? id + '.md' : id)) ? 'already copied' : 'not copied';
      info(kind.padEnd(5) + ' ' + id + (agent ? ' (' + eccCost(id).join(' · ') + ')' : '') + ' — ' + state + '   [' + c.component + ']');
    }
    if (!seen.size) info('the plan suggests nothing for this project');
    info('copy with:  marvin --ecc <id>[,<id>]');
    // US-136C: what is already copied from the ECC (each loads name + description in every session).
    const have = eccCopies();
    if (have.length) {
      log('');
      info('copied from the ECC in this project:');
      for (const c of have) info(c.kind.padEnd(5) + ' ' + c.id + ' — ' + (c.state === 'removable' ? 'removable' : c.state === 'link' ? 'symlink in or above it (not removable by the script)' : c.state === 'unreadable' ? 'unreadable (not removable)' : 'edited or catalog changed'));
      const line = fixedContext().linhas.find(l => /from the ECC/.test(l.nome));
      info(have.length + ' cop' + (have.length === 1 ? 'y' : 'ies') + (line ? ', ~' + line.tk + ' tk of descriptions loaded in every session' : ''));
      info('remove with:  marvin --ecc --remover <id>[,<id>]   or   --remover --todos   (an edited one only by id: --remover <id> --forcar)');
    }
    process.exit(0);
  }
  for (const id of ids) {
    if (!ECC_ID.test(id)) { warn('ecc: "' + id + '" is not a valid id — skipped'); continue; }
    if (ECC_OUT.has(id)) { warn('ecc: ' + id + ' is in `ecc fora:` of ' + RECORD_REL + ' — skipped (remove it from the list to copy)'); continue; }
    const inAgents = fs.existsSync(path.join(ECC_ROOT, 'agents', id + '.md')), inSkills = fs.existsSync(path.join(ECC_ROOT, 'skills', id));
    if (!inAgents && !inSkills) { warn('ecc: ' + id + ' is neither an agent nor a skill in the catalog — skipped'); continue; }
    if (inAgents) eccPut('agent', id);
    if (inSkills) eccPut('skill', id);
  }
  process.exit(0);
}

// ── US-134. Install only (every subcommand has exited above): a folder with no base under one that has a base is
// usually a sub-repo of it, and installing would plant a second, empty base. Refused before any write, dry-run included.
// "This folder has a base" is, in any candidate, the script's own criterion (isVault) or ferramentas.md (Memoria/ may be git-ignored).
// An ancestor needs a Marvin mark: `.obsidian` or a bare Memoria/ in some `docs/` is not one. A linked worktree installs
// (US-13); a submodule also has a `.git` file but is a sub-repo, so only `gitdir: …/worktrees/<name>` is exempt —
// except `…/modules/worktrees/<name>`, which is a submodule living in a folder called worktrees.
// The climb stops before the home directory, which does not count.
{
  const linked = (() => { try { return WORKTREE && /(?<![\\/]modules)[\\/]worktrees[\\/][^\\/\r\n]+[\\/]?\s*$/.test(fs.readFileSync(path.join(ROOT, '.git'), 'utf8')); } catch { return false; } })();
  if (!linked && !CANDIDATES.some(d => isVault(d) || fs.existsSync(path.join(d, 'ferramentas.md')))) {
    const key = (p) => { let r = path.resolve(p); try { r = fs.realpathSync.native(r); } catch {} return process.platform === 'win32' ? r.toLowerCase() : r; };
    const home = key(os.homedir());
    const marks = ['.marvin/Memoria', '.marvin/08_Memoria', '.marvin/ferramentas.md',
      ...['.docs', 'Docs', 'docs', 'doc'].flatMap(d => [d + '/Memoria/onde_paramos.md', d + '/08_Memoria/onde_paramos.md'])];
    for (let dir = ROOT; key(dir) !== home && path.dirname(dir) !== dir;) {
      dir = path.dirname(dir);
      if (key(dir) === home) break;
      const mark = marks.find(m => fs.existsSync(path.join(dir, m)));
      if (!mark) continue;
      err('a parent folder already has a Marvin base: ' + dir + '  (found ' + mark + ')');
      info('nothing was written. Run marvin from there:  cd "' + dir + '"');
      process.exit(1);
    }
  }
}

// ── 0a. AI availability: local declarations only, no credential discovery or calls.
const AVAILABILITY = path.join(DOCS, '.local', 'disponibilidade.json');
const AVAILABILITY_REL = path.relative(ROOT, AVAILABILITY).replace(/\\/g, '/');
const ignoreAvailability = () => {
  fsw.mkdirSync(path.dirname(AVAILABILITY), { recursive: true });
  const ignore = path.join(path.dirname(AVAILABILITY), '.gitignore');
  const ignored = fs.existsSync(ignore) ? fs.readFileSync(ignore, 'utf8') : '';
  if (ignored.trimEnd().split(/\r?\n/).at(-1) !== '/disponibilidade.json') {
    if (fs.existsSync(ignore)) fsw.appendFileSync(ignore, (ignored.endsWith('\n') ? '' : '\n') + '/disponibilidade.json\n');
    else fsw.writeFileSync(ignore, '/disponibilidade.json\n');
  }
};
{
  if (fs.existsSync(AVAILABILITY)) {
    try {
      if (!validAvailability(JSON.parse(fs.readFileSync(AVAILABILITY, 'utf8')))) throw new Error('invalid schema');
    } catch { err(AVAILABILITY_REL + ' is invalid — repair it locally; nothing overwritten'); process.exit(1); }
    info(AVAILABILITY_REL + ' already exists — choices preserved; reconfirm before use');
    if (availabilityFlags) warn('AI flags do not overwrite existing choices; edit ' + AVAILABILITY_REL + ' locally');
    ignoreAvailability();
    try {
      const tracked = execFileSync('git', ['ls-files', '--', AVAILABILITY_REL], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
      if (tracked) warn(AVAILABILITY_REL + ' is already tracked — ignore does not untrack it; remove it from the index yourself');
    } catch { /* A project without git still has the local exclusion. */ }
  } else {
    let record = availabilityFlags;
    if (!record && !NO_QUESTIONS && process.stdin.isTTY && !DRY) {
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      const cancellation = new AbortController();
      rl.once('close', () => cancellation.abort());
      rl.once('SIGINT', () => rl.close());
      let cancelled = false;
      // Retry invalid closed choices; never persist partial answers or ask for keys.
      const choose = async (question, accepted) => {
        for (;;) {
          const value = (await rl.question(question, { signal: cancellation.signal })).trim().toLowerCase();
          if (accepted(value)) return value;
          warn('choose one of the listed values; do not enter credentials');
        }
      };
      try {
        log('\n  AI availability — declarations only; no connection or paid calls.');
        const executor = await choose('  Session tool (' + AI_EXECUTORS.join(', ') + '): ', v => AI_EXECUTORS.includes(v));
        const selected = await choose('  Available AI (' + AI_IDS.join(', ') + '; comma-separated, none, or Enter to skip): ',
          v => !v || v === 'none' || (v.split(',').every(id => AI_IDS.includes(id.trim()))
            && new Set(v.split(',').map(id => id.trim())).size === v.split(',').length));
        if (selected) {
          const providers = [];
          for (const id of selected === 'none' ? [] : selected.split(',').map(id => id.trim())) {
            const access = await choose('  ' + id + ' access (' + AI_ACCESS.join(', ') + '): ', v => AI_ACCESS.includes(v));
            const configured = await choose('  ' + id + ' already configured in ' + executor + '? (yes,no,unknown): ', v => AI_CONFIGURED.includes(v));
            providers.push({ id, access, configured, tested: 'not-confirmed' });
          }
          record = { schema: 1, executor, source: 'prompt', providers };
        }
      } catch (e) {
        if (e.name === 'AbortError') cancelled = true;
        else throw e;
      } finally { rl.close(); }
      if (cancelled) { err('AI setup cancelled — no availability saved'); process.exit(1); }
    }
    if (record) {
      ignoreAvailability();
      fsw.writeFileSync(AVAILABILITY, JSON.stringify(record, null, 2) + '\n');
      ok(AVAILABILITY_REL + ' — declared only, execution not confirmed; local ignore written');
    } else warn('AI availability not declared — use an interactive run or --executor=<id> --ai=<id>:<access>:<configured>');
  }
}

// ── 0b. Optional tools: the `.marvin/ferramentas.md` record.
//
// Nobody discovers a flag that only exists in --help. So, without `--graphify`, the
// script detects the binary on PATH. graphify found → `sim` without asking (US-38); the
// other tools ASK once, only with a terminal (without a TTY: `não` and a warning). The answer goes to the record, and from then on the record
// rules: running again does not ask (invariant 2). `--use=graphify` flips the record
// later. The record is the missing "this project uses X" place — any agent reads it.
// Lives before step 1 because SUBREPOS (right below) and the generated CLAUDE.md depend
// on GRAPHIFY being decided already.

// `detecta()` returns false or the state found (string) — it goes into the message.
// Ponytail is not a binary on PATH: it is a Claude Code plugin. INSTALLED lives in
// ~/.claude/plugins/installed_plugins.json; ACTIVE on this machine is the file
// ~/.claude/.ponytail-active (the SessionStart hook writes the level there). Installed
// without being active is the misleading half: the plugin exists and does nothing.
// US-67: `enabledPlugins` (settings.local.json > settings.json of the project > user
// settings.json) can turn it off; the first file with a `ponytail@...` key decides.
const CLAUDE_HOME = path.join(os.homedir(), '.claude');
const onPath = (cmd) => { try { execSync(cmd, { stdio: 'ignore' }); return 'on PATH'; } catch { return false; } };
// US-55: each entry has a scope. `project`/`local` count only for THIS project (projectPath
// is its root); `user` is global. Missing file, bad JSON or another project's entry: not installed.
const samePath = (a, b) => {
  const n = (p) => { let r = path.resolve(String(p)); try { r = fs.realpathSync.native(r); } catch {} return process.platform === 'win32' ? r.toLowerCase() : r; };
  return n(a) === n(b);
};
// Scope at which a plugin whose key matches `re` is installed: 'user', 'project' (this ROOT) or ''.
const pluginScope = (re) => {
  let scope = '';
  try {
    const plugins = JSON.parse(fs.readFileSync(path.join(CLAUDE_HOME, 'plugins', 'installed_plugins.json'), 'utf8')).plugins || {};
    for (const [key, entries] of Object.entries(plugins)) {
      if (!re.test(key) || !Array.isArray(entries)) continue;
      for (const e of entries) {
        if (!e || typeof e !== 'object') continue;
        if (e.scope === 'project' || e.scope === 'local') { if (e.projectPath && samePath(e.projectPath, ROOT)) scope = scope || 'project'; }
        else if (!e.scope || e.scope === 'user') scope = 'user';
      }
    }
  } catch {}
  return scope;
};
const detectPonytail = () => {
  const scope = pluginScope(/^ponytail@/i);
  if (!scope) return false;
  // US-67: enabledPlugins false disables it. First file with a ponytail@ key decides:
  // project local > project > user. Missing file or bad JSON: skip, never throws.
  for (const [file, label] of [
    [path.join(ROOT, '.claude', 'settings.local.json'), '.claude/settings.local.json'],
    [path.join(ROOT, '.claude', 'settings.json'), '.claude/settings.json'],
    [path.join(CLAUDE_HOME, 'settings.json'), '~/.claude/settings.json'],
  ]) {
    let ep; try { ep = JSON.parse(fs.readFileSync(file, 'utf8')).enabledPlugins; } catch { continue; }
    if (!ep || typeof ep !== 'object') continue;
    const k = Object.keys(ep).find(x => /^ponytail@/i.test(x));
    if (k === undefined) continue;
    if (ep[k] === false) return 'installed but DISABLED (enabledPlugins in ' + label + ')';
    break;
  }
  const where = scope === 'user' ? ' — user scope (global, loads in every project; no reinstall here)' : '';
  let level = ''; try { level = fs.readFileSync(path.join(CLAUDE_HOME, '.ponytail-active'), 'utf8').trim(); } catch {}
  return (level ? 'installed and active (' + level + ')' : 'installed but NOT active — run /ponytail in a Claude session') + where;
};
// Ponytail's reach depends on WHERE it loads (plugin README, 4.10.0): a plugin with hooks
// in Claude Code, Codex and Copilot CLI — each with ITS OWN install; in Cursor, hooks in
// ~/.cursor/hooks.json (`node scripts/cursor-hooks.js install`) OR the rule file; elsewhere,
// a rule file copied from its repository. DETECTION reads only ~/.claude: installed only
// through codex/copilot comes out as "not found" and records `não` — with the install
// instruction, so it is not silence; `--use=ponytail` flips it.
const ponytailReach = () => {
  const p = [];
  if (TOOLS.some(f => ['claude', 'codex', 'copilot'].includes(f))) p.push('plugin com hooks no Claude Code/Codex/Copilot CLI (install próprio em cada um; aqui só o do Claude é detectado)');
  if (TOOLS.includes('cursor')) p.push('no Cursor, hooks em ~/.cursor/hooks.json ou a regra .mdc do repositório dele — nenhum dos dois é gerado, confira');
  if (TOOLS.some(f => !['claude', 'codex', 'copilot', 'cursor'].includes(f))) p.push('no resto, só o arquivo de regra copiado do repositório dele');
  return 'escada de simplicidade para quem IMPLEMENTA — ' + p.join('; ') + '. Confiança baixa: não medido';
};
// Impeccable (US-106): the owner installs it (`npx impeccable install`, asks project or global). Marvin never
// installs or copies it. Project scope = its SKILL.md under the project's skills folders; global scope = the
// user's ~/.claude/skills or a user-scope `impeccable@…` plugin. `~/.impeccable/` (engine cache) is NOT a signal.
const detectImpeccable = () => {
  for (const d of ['.claude', '.agents', '.github']) {
    if (fs.existsSync(path.join(ROOT, d, 'skills', 'impeccable', 'SKILL.md'))) return 'installed (project scope)';
  }
  const scope = pluginScope(/^impeccable@/i);
  if (scope === 'project') return 'installed (project scope)';
  if (scope === 'user' || fs.existsSync(path.join(CLAUDE_HOME, 'skills', 'impeccable', 'SKILL.md'))) return 'installed — user scope (global, loads in every project)';
  return false;
};
// watch (US-113): a Claude Code plugin (video analysis) the owner installs. Marvin only reads the plugin
// registry; it never writes ~/.config/watch, keys or any machine setting.
const detectWatch = () => {
  const scope = pluginScope(/^watch@/i);
  if (scope === 'project') return 'installed (project scope)';
  if (scope === 'user') return 'installed — user scope (global, loads in every project)';
  return false;
};
const PENDING_INSTALL = [];   // US-50: tools whose --install commands run late, once the settings.json hook is written
const OPTIONAL_TOOLS = [
  // US-59: `obrigatorio` = mandatory for cost (graphify, ecc). A new record is born `sim`, a missing tool installs itself
  // (no flag), and an explicit `não` from the owner is respected, with a warning that the default is mandatory.
  // US-71: ponytail is NOT mandatory (US-68 measured +22% cost, no gain): the pre-US-59 branches decide.
  { nome: 'graphify', padrao: true, obrigatorio: true, detecta: () => onPath('graphify --version'), instalar: 'uv tool install graphifyy  ·  pipx install graphifyy',
    instalarProjeto: ['uv tool install graphifyy'], global: true,   // US-50: lands in the user profile by nature (owner-accepted exception)
    alcance: 'saída JSON/markdown em graphify-out/ — qualquer agente lê; só o hook é do Claude, e não é usado' },
  { nome: 'ponytail', detecta: detectPonytail, instalar: 'claude plugin marketplace add DietrichGebert/ponytail  ·  claude plugin install ponytail',
    // US-50: --scope project verified on the installed CLI (user|project|local); no -y/--accept-command
    instalarProjeto: ['claude plugin marketplace add DietrichGebert/ponytail --scope project', 'claude plugin install ponytail --scope project'],
    get alcance() { return ponytailReach(); } },
  // US-60: ECC is the source of the team. Detection is the catalog clone; what the project USES is copied later (installEcc).
  { nome: 'ecc', obrigatorio: true, aplica: () => TOOLS.includes('claude'),
    detecta: () => fs.existsSync(path.join(ECC_ROOT, 'agents')) ? 'catalog present' : false,
    instalar: 'claude plugin marketplace add affaan-m/ECC --scope project',
    instalarProjeto: ['claude plugin marketplace add affaan-m/ECC --scope project'],
    get alcance() { return 'componentes: ' + ECC_PLAN.map(c => c.component).join(', ') + ' — sob demanda (padrão): o marvin não copia na instalação; `marvin --ecc` lista o que a stack sugere e `marvin --ecc <id>` copia só aquele agente ou skill (sem hook, regra nem comando), com model/effort pela matriz de custo. A linha `ecc modo: tudo` neste arquivo volta a copiar por stack na instalação; `ecc fora: <id>` exclui um id'; } },
  // Playwright CLI (US-34): installation is not detectable (it may run through npx), so the trigger
  // is the project, not the machine. Outside a web front: no line, no warning — a backend needs no browser.
  { nome: 'playwright', aplica: () => HAS_WEB_FRONT, detecta: () => 'suggested (web front in package.json)',
    alcance: 'navegador real dirigido pelo playwright-cli (screenshot e snapshot em arquivo) — qualquer agente com shell roda e lê; cobre web/PWA, não app mobile nativo (React Native/Expo/Flutter). Confiança baixa: não medido' },
  // Impeccable (US-106): offered only where there is a front; the trigger is the project AND the machine. No `instalarProjeto`:
  // the owner installs it (`semInstalador`), so the "record says sim but not installed" branch only informs.
  { nome: 'impeccable', semInstalador: true, aplica: () => HAS_FRONT || HAS_WEB_FRONT, detecta: detectImpeccable,
    instalar: 'npx impeccable install (pergunta projeto ou global)',
    alcance: 'kit de design e front instalado pelo dono; o marvin só detecta e registra, não instala nem copia; live/Apply fora; confiança baixa, não medido' },
  // watch (US-113): offered only where the plugin exists. The engine order lives in this cell, which marvin never rewrites.
  { nome: 'watch', semInstalador: true, aplica: () => TOOLS.includes('claude') && !!detectWatch(), detecta: detectWatch,
    instalar: 'plugin watch (claude-video), pelo /plugin do Claude Code',
    alcance: 'só Claude Code — plugin de análise de vídeo instalado pelo dono; o marvin só detecta e registra, não instala nem configura. O motor local vê quadros e transcrição sem o vídeo sair da máquina; o Google recebe o vídeo. **Ordem dos motores (edite aqui):** local; se falhar, Google; usando os que existirem. Vídeo privado ou de cliente: só o motor local. Confiança baixa, não medido' },
];
{
  let rec = ''; try { rec = fs.readFileSync(RECORD, 'utf8'); } catch {}
  const recordLine = (f) => rec.match(new RegExp('^\\|\\s*' + f + '\\s*\\|\\s*(sim|n[aã]o)\\s*\\|', 'mi'));
  // Date of the last commit — reproducible, as in --release; without git, it is left to the human.
  let recordDate = '_(data)_';
  try { recordDate = execSync('git log -1 --format=%cs', { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || recordDate; } catch {}
  const newOnes = [];
  const deferred = [];
  for (const f of OPTIONAL_TOOLS) {
    const m = recordLine(f.nome);
    if (!m && !USE.has(f.nome) && f.aplica && !f.aplica()) continue;
    let uses;
    if (USE.has(f.nome)) {
      uses = true;
      if (!m) newOnes.push('| ' + f.nome + ' | sim | ' + f.alcance + ' | ' + recordDate + ' |');
      else if (!/^sim$/i.test(m[1])) {
        rec = rec.replace(m[0], m[0].replace(m[1], 'sim'));   // keep rec current: a second --use reads it (US-31)
        fsw.writeFileSync(RECORD, rec);
        ok(RECORD_REL + ': ' + f.nome + ' → sim');
      }
    } else if (m) {
      uses = /^sim$/i.test(m[1]);
      if (!uses && f.obrigatorio) warn(f.nome + ' is `não` in ' + RECORD_REL + ' — kept as your explicit choice, but the default is MANDATORY (cost). To adopt it:  marvin --use=' + f.nome);
    } else {
      const state = f.detecta();
      if (f.obrigatorio) {
        uses = true;   // US-59: a new record is born `sim`; a missing tool is installed below, without a flag
        if (state) ok(f.nome + ' is ' + state + ' — recording `sim` (mandatory; flip with `marvin --use=` or by editing ' + RECORD_REL + ')');
        else info(f.nome + ' not found — recording `sim` (mandatory); installing it below');
      } else if (!state) {
        uses = false;
        // US-106: a tool Marvin does not install is offered, never run: the owner installs it, then flips the record.
        info(f.nome + ' not found — recording `não`. '
          + (f.semInstalador ? 'To adopt it later, install it yourself (marvin does not):  ' + f.instalar + '  — then  marvin --use=' + f.nome
            : 'To adopt it later:  marvin --use=' + f.nome + ' --install'));
      } else if (f.padrao) {
        uses = true;   // US-38: found on PATH → `sim` without asking (TTY or not); an existing record never gets here
        ok(f.nome + ' ' + state + ' — recording `sim` (flip with `marvin --use=` or by editing ' + RECORD_REL + ')');
      } else if (NO_QUESTIONS || !process.stdin.isTTY) {
        uses = false;
        deferred.push([f.nome, state]);
      } else {
        const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
        const r = (await rl.question('  ' + f.nome + ' is ' + state + '. Use it in this project? [y/N] ')).trim();
        await rl.close();
        uses = /^[ys]/i.test(r);
      }
      newOnes.push('| ' + f.nome + ' | ' + (uses ? 'sim' : 'não') + ' | ' + f.alcance + ' | ' + recordDate + ' |');
    }
    // US-50: the record says `sim` but the machine lacks the tool. Detected → no exec (invariant 2).
    const installedState = uses && f.instalarProjeto ? f.detecta() : null;
    if (uses && f.instalarProjeto && !installedState) {
      if (!INSTALL && !f.obrigatorio) {
        info(f.nome + ' not found — the record says `sim` but it is not installed' + (f.global ? ' (global — user profile, not project)' : ' (project scope)')
          + '. To install:  ' + f.instalarProjeto.join('  &&  ') + '  — or rerun with  marvin --install');
      } else {
        PENDING_INSTALL.push(f);   // runs AFTER the settings.json block: the plugin CLI creates that file (see below)
      }
    }
    // US-55: installed at USER scope loads in every project — say so even when the record already says `sim`.
    else if (installedState && /user scope/i.test(installedState)) info(f.nome + ' ' + installedState);
    // US-67: disabled via enabledPlugins while the record says `sim` — needs action, so warn.
    else if (installedState && /DISABLED/.test(installedState)) warn(f.nome + ' ' + installedState + ' — the record says `sim` but it does not load');
    // US-106: the record says `sim` for a tool Marvin does not install and the machine lacks it. Detection only, no exec.
    else if (uses && f.semInstalador && !f.detecta()) info(f.nome + ' not found — the record says `sim` but it is not installed. To install (your call, marvin does not):  ' + f.instalar);
    if (f.nome === 'graphify' && uses) GRAPHIFY = true;
    if (f.nome === 'ponytail' && uses) PONYTAIL = true;
    if (f.nome === 'playwright' && uses) PLAYWRIGHT = true;
    if (f.nome === 'impeccable' && uses) IMPECCABLE = true;
    if (f.nome === 'watch' && uses) WATCH = true;
    if (f.nome === 'ecc' && uses) ECC = true;
  }
  // One tool: the same text as before. Two or more: one line — --use already takes a comma list (US-32).
  if (deferred.length) warn(deferred.map(([n, s]) => n + ' is ' + s).join(', ') + ' but '
    + (NO_QUESTIONS ? '--no-questions' : 'no interactive terminal') + ' — recording `não`. Flip '
    + (deferred.length > 1 ? 'them' : 'it') + ' with  marvin --use=' + deferred.map(([n]) => n).join(','));
  if (newOnes.length) {
    if (rec) {
      // Right after the last row of the registry table, not at EOF: a project may have added its
      // own sections after the table, and an appended row would land outside it. No table → EOF.
      const hdr = rec.search(/^\|[ \t]*ferramenta[ \t]*\|/mi);
      const at = hdr < 0 ? rec.length : hdr + rec.slice(hdr).match(/^(?:\|[^\n]*(?:\n|$))+/)[0].length;
      const head = rec.slice(0, at);
      const nl = /\r\n/.test(rec) ? '\r\n' : '\n';   // keep the file's line endings
      rec = head + (head && !head.endsWith('\n') ? nl : '') + newOnes.join(nl) + nl + rec.slice(at);
      fsw.writeFileSync(RECORD, rec);
    } else {
      fsw.mkdirSync(DOCS, { recursive: true });
      fsw.writeFileSync(RECORD, `---
name: ferramentas
description: Ferramentas opcionais que ESTE projeto usa — e o que cada uma alcança
tags: [referencia]
---
# Ferramentas opcionais

Registro de "este projeto usa X". O \`marvin\` detecta e escreve aqui (graphify no PATH
entra como \`sim\`, sem perguntar; as opcionais perguntam uma vez, se detectadas e com terminal — sem isso, \`não\`); para mudar, edite a coluna **usa** ou rode \`marvin --use=<ferramenta>\`. **Alcance** diz
quem consegue ler o que a ferramenta produz — nem tudo é de todo agente.

**Obrigatórias (custo):** graphify e ecc entram como \`sim\` e o \`marvin\` instala o
que faltar na máquina, sem flag. Um \`não\` escrito aqui é respeitado, mas o \`marvin\` avisa que o
padrão é obrigatório.

**ECC sob demanda (padrão):** a instalação não copia agente nem skill do catálogo do ECC. A triagem
da atividade traz o item: \`marvin --ecc\` lista o que a stack sugere e \`marvin --ecc <id>\` copia
só aquele para \`.claude/\`. Para voltar a copiar por stack na instalação, escreva numa linha solta
deste arquivo \`ecc modo: tudo\` (sem a linha, vale \`sob demanda\`); \`ecc fora: <id>, <id>\` exclui um id.
Para tirar uma cópia já feita: \`marvin --ecc --remover <id>\` (ou \`--todos\`, só as intactas) remove
sem backup, porque o catálogo recria, e anota o id em \`ecc fora:\`. A cópia editada, a antiga e a skill
do projeto com o nome de uma do catálogo só saem com \`--forcar\` e o id nomeado (\`--todos\` nunca força).

**Versionar o derivado:** por padrão o grafo (\`graphify-out/\`) e a página de status
(\`.marvin/.status/\`) vão para o \`.gitignore\`. Para versioná-los, rode
\`marvin --track=grafo,status\` (ou \`--untrack=\` para voltar): a escolha fica na linha
\`versiona:\` do cabeçalho deste arquivo e o \`marvin\` passa a ler dela. Linha que já está no
\`.gitignore\` o \`marvin\` avisa, nunca remove.

| ferramenta | usa | alcance | data |
|---|---|---|---|
` + newOnes.join('\n') + '\n');
    }
    ok(RECORD_REL + (rec ? ' updated' : ''));
  }
  // The version stamp (US-17). A record that already existed without a stamp was scaffolded
  // by a version that did not stamp: `montado` is recorded as "< <this version>" — the truth,
  // not a guess. `marvin:` (last run) is rewritten only when it differs, so a run on the same
  // version writes nothing (invariant 2).
  STAMP_BEFORE = stampOf();
  let cur = ''; try { cur = fs.readFileSync(RECORD, 'utf8'); } catch {}
  const fm = cur.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (fm && SELF_VERSION !== '?') {
    let head = fm[1];
    if (!/^marvin_montado:/m.test(head)) head += '\nmarvin_montado: ' + (rec ? '"< ' + SELF_VERSION + '"' : SELF_VERSION);
    const last = (head.match(/^marvin:[ \t]*(.+)$/m) || [])[1];
    if (!last) head += '\nmarvin: ' + SELF_VERSION;
    else if (cmpVer(last, SELF_VERSION) < 0) head = head.replace(/^marvin:[ \t]*.+$/m, 'marvin: ' + SELF_VERSION);
    else if (cmpVer(last, SELF_VERSION) > 0) warn(RECORD_REL + ': base ' + last.trim() + ', este marvin é ' + SELF_VERSION + ' (mais velho) — atualize: npm i -g marvin-kb@latest');
    if (head !== fm[1]) {
      fsw.writeFileSync(RECORD, cur.replace(fm[0], '---\n' + head + '\n---'));
      ok(RECORD_REL + ': ' + (last && cmpVer(last, SELF_VERSION) >= 0 ? 'marvin_montado registrado' : 'marvin ' + (last ? last.trim() + ' → ' : '') + SELF_VERSION));
    }
  }
  // Versioning choice (US-21): only a flag writes it, and only when it changes the line.
  if (Object.keys(trackFlag).length) {
    const merged = { ...trackRecord(), ...trackFlag };
    const value = TRACKABLE.filter(i => i in merged).map(i => i + '=' + (merged[i] ? 'sim' : 'não')).join(', ');
    let t = ''; try { t = fs.readFileSync(RECORD, 'utf8'); } catch {}
    const m = t.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!t) info(RECORD_REL + ': would record versiona: ' + value);   // dry-run: the template is not on disk yet
    else if (!m) warn(RECORD_REL + ' has no frontmatter — `versiona: ' + value + '` not recorded; the flag only holds for this run');
    else if ((m[1].match(/^versiona:[ \t]*(.+)$/m) || [])[1]?.trim() !== value) {
      const head = /^versiona:/m.test(m[1]) ? m[1].replace(/^versiona:[ \t]*.+$/m, () => 'versiona: ' + value) : m[1] + '\nversiona: ' + value;
      fsw.writeFileSync(RECORD, t.replace(m[0], () => '---\n' + head + '\n---'));
      ok(RECORD_REL + ': versiona: ' + value);
    }
  }
  // Graph hook choice (US-80): only a flag writes it. `--no-graph-hook` appends the loose line `hook do grafo:
  // desligado` (once); `--graphify-git-hook` removes it — the force also lifts a recorded opt-out. Both through fsw.
  if (NO_GRAPH_HOOK || GRAPHIFY_GIT_HOOK) {
    let t = ''; try { t = fs.readFileSync(RECORD, 'utf8'); } catch {}
    if (NO_GRAPH_HOOK && GRAPHIFY_GIT_HOOK) warn('--no-graph-hook and --graphify-git-hook together: the opt-out wins');
    if (NO_GRAPH_HOOK) {
      if (!t) info(RECORD_REL + ': would record `hook do grafo: desligado`');   // dry-run: the template is not on disk yet
      else if (!HOOK_OPT_OUT_LINE.test(t)) {
        const nl = /\r\n/.test(t) ? '\r\n' : '\n';
        const gap = /\n[ \t]*\r?\n$/.test(t) ? '' : t.endsWith('\n') ? nl : nl + nl;   // one blank line before it, never a growing stack
        fsw.writeFileSync(RECORD, t + gap + 'hook do grafo: desligado — escolha do dono; para religar: marvin --graphify-git-hook' + nl);
        ok(RECORD_REL + ': hook do grafo: desligado (the next run does not re-enable it)');
      }
    } else if (t && HOOK_OPT_OUT_LINE.test(t)) {
      fsw.writeFileSync(RECORD, t.replace(new RegExp(HOOK_OPT_OUT_LINE.source, 'gmi'), () => ''));
      ok(RECORD_REL + ': hook do grafo: opt-out removed');
    }
  }
  // Pre-push gate choice (US-150): opt-in, so the loose line is the CONSENT and only a flag writes it. `--higiene-hook`
  // appends `hook de higiene: ligado` (once, keeping the file's line ending); `--no-higiene-hook` removes it. Both through fsw.
  // The line is not in the generated template (no UPDATES mark): it belongs to whoever opted in.
  if (NO_HIGIENE_HOOK || HIGIENE_HOOK) {
    let t = ''; try { t = fs.readFileSync(RECORD, 'utf8'); } catch {}
    if (NO_HIGIENE_HOOK && HIGIENE_HOOK) warn('--higiene-hook and --no-higiene-hook together: the opt-out wins');
    if (NO_HIGIENE_HOOK) {
      if (t && HIGIENE_ON_LINE.test(t)) {
        fsw.writeFileSync(RECORD, t.replace(new RegExp(HIGIENE_ON_LINE.source, 'gmi'), () => ''));
        ok(RECORD_REL + ': hook de higiene: consentimento removido');
      }
    } else if (!t) info(RECORD_REL + ': would record `hook de higiene: ligado`');   // dry-run: the template is not on disk yet
    else if (!HIGIENE_ON_LINE.test(t)) {
      const nl = /\r\n/.test(t) ? '\r\n' : '\n';
      const gap = /\n[ \t]*\r?\n$/.test(t) ? '' : t.endsWith('\n') ? nl : nl + nl;   // one blank line before it, never a growing stack
      fsw.writeFileSync(RECORD, t + gap + 'hook de higiene: ligado — escolha do dono; para desligar: marvin --no-higiene-hook' + nl);
      ok(RECORD_REL + ': hook de higiene: ligado');
    }
  }
}

// ═══════════════════════════════════════════ 1. STACK
log('\x1b[1m1. Stack detected\x1b[0m');

// ── Ignored sub-repos: the case where the graph was born useless IN SILENCE.
// In a monorepo each sub-repository is usually in the root .gitignore, because it is
// versioned on its own. graphify respects .gitignore, so extracting only from the root
// indexes everything EXCEPT the product code. Measured in a monorepo of four sub-repos:
// 2,783 of the 2,854 nodes came from `.claude/` and ZERO from the product — and nothing warned.
// A sub-repo that is NOT ignored is already scanned with the root and stays off this list,
// otherwise it would enter the graph twice. Only computed with --graphify: it is one git
// call per directory, and without the flag nobody uses the result.
// Lives up here because the generated CLAUDE.md (step 7) needs it so as not to tell the
// agent to run `graphify update .`, which in a monorepo destroys the graph.
const SUBREPOS = GRAPHIFY ? detectSubRepos() : [];

if (stacks.size) for (const [d, t] of stacks) info(d.padEnd(40) + [...t].join(' + '));
else warn('no stack marker found');

// Team suggestion DERIVED from the diagnosis. A frontier is a DIRECTORY with a stack marker
// (stacks.size) or an ignored sub-repo — not a marker type: package.json + tsconfig.json in
// one folder is one frontier. Pure read; the generated agents/README.md and the closing
// terminal output both call it, so the number can never differ between them.
function suggestTeam() {
  const list = [...new Set([...stacks.values()].flatMap(s => [...s]))];
  // A sub-repo with a marker inside is already a key of `stacks` (walk does not skip it):
  // count only the ones without. Keys use the OS separator, SUBREPOS always '/'.
  const dirs = [...stacks.keys()].map(d => d.replace(/\\/g, '/'));
  const frontiers = stacks.size + SUBREPOS.filter(r => !dirs.some(d => d === r || d.startsWith(r + '/'))).length;
  const base = frontiers > 1
    ? ['tl', 'po', 'dev-front', 'dev-back', 'qa', 'scout']
    : ['tl', 'po', 'dev', 'qa', 'scout'];
  return { list, frontiers, base, optional: ['design', 'dba', 'sec', 'infra'] };
}

if (COMMANDS.length) {
  log('\n\x1b[1m1b. Canonical commands (read from the manifest, not guessed)\x1b[0m');
  for (const c of COMMANDS) info(c.rotulo.padEnd(11) + c.comando.padEnd(34) + '\x1b[2m' + c.origem + '\x1b[0m');
}

// Step 7's `AGENTS.md` is a template literal. Building the block HERE, as a string,
// avoids backtick inside backtick — which is exactly how this file broke while writing
// this feature. Array + join keeps every line visible in the diff.
const COMMANDS_BLOCK = COMMANDS.length ? [
  '## Comandos canônicos',
  '',
  'Use **exatamente** estes — não adivinhe. Agente que adivinha roda `npm install` num',
  'projeto pnpm e suja o lockfile.',
  '',
  '| O quê | Comando | De onde saiu |',
  '|---|---|---|',
  ...COMMANDS.map(c => '| ' + c.rotulo + ' | `' + c.comando + '` | `' + c.origem + '` |'),
  '',
  'A coluna da direita existe para este bloco **não envelhecer em silêncio**: o marvin leu',
  'do manifesto no dia da montagem. Mudou o manifesto, é aqui que se confere.',
  '', '',
].join('\n') : '';
const TEST_BUILD_LINE = COMMANDS.length ? '' : '- _(como rodar teste e build)_\n';

// ═══════════════════════════════════════════ 2. EMPTY DIRECTORIES
log('\n\x1b[1m2. Directories that look like a service but are empty\x1b[0m');
log('   (an agent written for an empty folder invents code — this is the warning not to)');
let emptyCount = 0;
for (const e of fs.readdirSync(ROOT, { withFileTypes: true })) {
  if (!e.isDirectory() || e.name.startsWith('.') || IGNORE.has(e.name)) continue;
  const files = fs.readdirSync(path.join(ROOT, e.name));
  if (files.length && files.every(a => /^(LICENSE|README|\.git.*)/i.test(a))) {
    warn(e.name + ' — only ' + files.join(', ')); emptyCount++;
  }
}
if (!emptyCount) ok('none');

// ═══════════════════════════════════════════ 3. JUNK IN THE ROOT
log('\n\x1b[1m3. Junk in the root\x1b[0m');
log('   (a strangely named file is almost always a malformed shell command)');
// A character the shell interprets, at ANY position of the name.
const METACHAR = /[`(){}\[\]!|<>;&$]/;
const isJunk = (n, empty) => (
  /^.$/.test(n) ||
  /^[`'"(){}[\],;|&<>~^$]/.test(n) ||
  /^-/.test(n) ||
  /^(nul|NUL|con|CON)$/.test(n) ||
  /\.(tmp|temp|rej|swp)$/i.test(n) ||
  /^~\$/.test(n) ||
  // The tests above anchor on the FIRST character and let through things like
  // `0\`` and `!!obj.id)).toBe(true)` — the pattern showed up in a real repository:
  // a leftover test line the shell interpreted as a redirect.
  // A 0-byte file with a metacharacter in the name is shell junk, not content:
  // a legitimate empty name with a backtick or a parenthesis practically does not exist.
  (empty && METACHAR.test(n))
);
const junk = fs.readdirSync(ROOT, { withFileTypes: true })
  .filter(e => e.isFile())
  .filter(e => {
    let empty = false;
    try { empty = fs.statSync(path.join(ROOT, e.name)).size === 0; } catch {}
    return isJunk(e.name, empty);
  })
  .map(e => e.name);
if (junk.length) {
  junk.forEach(f => warn(JSON.stringify(f) + '  ' + fs.statSync(path.join(ROOT, f)).size + ' bytes'));
  info('check the contents before deleting — it may be output you actually wanted');
  info('to delete:  rm -f ' + junk.map(f => JSON.stringify(f)).join(' '));
} else ok('none');

// A declared backup is NOT shell junk — `.bak`, `.orig`, `name~` are someone keeping a
// version on purpose. This step called them "malformed shell command", and in a real
// repository (`firestore.rules.bak`) the warning taught the wrong thing. The right
// question is another: is this meant to be versioned? If so, git already keeps versions;
// if not, it goes to .gitignore. Its own warning, without the "rm -f" — the human decides.
const BACKUP = /(\.(bak|orig|old|backup)$|~$)/i;
const backups = fs.readdirSync(ROOT, { withFileTypes: true }).filter(e => e.isFile() && BACKUP.test(e.name)).map(e => e.name);
if (backups.length) {
  backups.forEach(f => warn(JSON.stringify(f) + '  backup file in the root — not shell junk, but is it meant to be versioned?'));
  info('git already keeps every version; a .bak next to the file is a second truth that ages in silence.');
  info('keep it → move it out of the root or add it to .gitignore · done with it → delete');
}

// ═══════════════════════════════════════════ 4. FIXED CONTEXT
//
// The `description` of every agent, skill and command enters the prompt of EVERY
// session, used or not. It is a per-request cost, not a one-time cost — and at the GLOBAL
// level you pay it in every project. A stack skill you do not use is pure dead weight.
//
// The script MEASURES and shows the bill. It does not say what to delete: deciding
// requires knowing which stacks are really yours, and that is the human's (invariant 4).
log('\n\x1b[1m4. Fixed context — what loads in every session\x1b[0m');
log('   (every agent/skill/command description enters the prompt always, used or not)');

const descriptionOf = (file) => {
  try {
    const m = fs.readFileSync(file, 'utf8').match(/^description:[ \t]*(.+)$/mi);
    return m ? m[1].trim() : '';
  } catch { return ''; }
};
const mdsOf = (dir) => {
  try {
    return fs.readdirSync(dir, { recursive: true })
      .filter(f => String(f).endsWith('.md')).map(f => path.join(dir, String(f)));
  } catch { return []; }
};
const weigh = (base) => {
  const r = { agents: 0, skills: 0, commands: 0, chars: 0 };
  for (const a of mdsOf(path.join(base, 'agents')))   { r.agents++;   r.chars += descriptionOf(a).length; }
  for (const c of mdsOf(path.join(base, 'commands'))) { r.commands++; r.chars += descriptionOf(c).length; }
  try {
    for (const e of fs.readdirSync(path.join(base, 'skills'), { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const s = path.join(base, 'skills', e.name, 'SKILL.md');
      if (fs.existsSync(s)) { r.skills++; r.chars += descriptionOf(s).length; }
    }
  } catch {}
  return r;
};

const levels = [];
const globalBase = path.join(os.homedir(), '.claude');
for (let cur = ROOT; ; cur = path.dirname(cur)) {
  const base = path.join(cur, '.claude');
  // Project inside the home: the climb would find ~/.claude and it would be counted
  // again right below, doubling the total. Skip here, not there — the global level
  // has its own label and is what the user needs to see.
  if (fs.existsSync(base) && path.resolve(base) !== path.resolve(globalBase)) {
    levels.push([cur, weigh(base), false]);
  }
  if (path.dirname(cur) === cur) break;
}
if (fs.existsSync(globalBase)) levels.push([globalBase + ' (GLOBAL)', weigh(globalBase), true]);

let totalTokens = 0;
for (const [d, p, global] of levels) {
  const t = toTokens(p.chars);
  totalTokens += t;
  if (!p.agents && !p.skills && !p.commands) continue;
  info(`${String(p.agents).padStart(3)} agents  ${String(p.skills).padStart(3)} skills  ` +
       `${String(p.commands).padStart(3)} commands  ~${String(t).padStart(5)} tk  ${global ? '⟵ paid in EVERY project  ' : ''}${d}`);
}
if (totalTokens) info(`${''.padStart(46)}~${totalTokens} tk fixed per session (estimate)`);

const withAgents = levels.filter(([, p]) => p.agents > 0).length;
if (withAgents > 2)
  warn('more than 2 levels with agents → the most specific one wins silently.');
const gl = levels.find(([, , g]) => g);
if (gl && toTokens(gl[1].chars) > 2000) {
  warn(`the GLOBAL level alone costs ~${toTokens(gl[1].chars)} tokens in every session of every project`);
  info('  the three-bucket rule:');
  info('    used in >1 project  → global (that is real capability)');
  info('    used in 1 project   → <project>/.claude/skills/');
  info('    used in 0 projects  → out — it is pure weight');
}

// ── 4b. The three files that ALWAYS load — and the total.
//
// Step 4 measured agent, skill and command and stopped there. The first version of this
// block measured only the note, because it is the file that grows the most. But what
// enters every session is THREE: the source, the adapter and the note — and measured in
// real projects AGENTS.md weighed more than the note in all of them. We spent a day cutting the smaller one.
//
// The warning is only useful with a DESTINATION. "It is big" is moralizing; "this belongs
// in such file" is an action. That is why the two go together — in `imprimirContextoFixo`.
log('');
printFixedContext();

// ═══════════════════════════════════════════ 4b. --regenerar (US-58)
// The generated files are born only when missing (invariant 2), so a base scaffolded by an older
// version never gets the new text. This block makes them "missing" on purpose — but only after a
// byte-identical copy sits in 99_Backup (invariant 1); the normal blocks below then recreate them.
// Deterministic: no clock — a different backup already at the destination gets -2, -3…
const regen = [];
const sameBytes = (a, b) => { try { return fs.readFileSync(a).equals(fs.readFileSync(b)); } catch { return false; } };
const BACKUP_BASE = path.join(DOCS, '99_Backup');
const madeDirs = [];   // directories THIS run created (recursive mkdirSync returns the first one): the only ones it may prune
if (REGENERAR) {
  log('\n\x1b[1m4b. --regenerar\x1b[0m');
  const relOf = (p) => path.relative(ROOT, p).replace(/\\/g, '/');
  const targets = [
    '.claude/commands/retomar.md',
    ...(OLD_LAYOUT ? [] : ['us', 'fechar', 'refinar', 'continuar'].map(c => `.claude/commands/${c}.md`)),
    ...(OLD_LAYOUT ? [] : [relOf(path.join(DOCS, 'Planejamento', 'README.md'))]),
    relOf(path.join(DOCS, TEAM_GUIDE)),
    '.claude/agents/README.md',
  ];
  const bkRoot = path.join(BACKUP_BASE, 'regenerar-' + SELF_VERSION.replace(/[^\w.-]/g, '_'));
  const pending = [];
  for (const r of targets) {
    const src = path.join(ROOT, r);
    let isFile = false; try { isFile = fs.statSync(src).isFile(); } catch {}
    if (!isFile) continue;
    // flattened: a nested `.claude/` inside the backup could be discovered as live commands
    const flat = r.split('/').map(s => s.replace(/^\./, '')).join('/');
    const ext = path.extname(flat), stem = flat.slice(0, flat.length - ext.length);
    let dest, created = true;
    for (let n = 1; ; n++) {
      dest = path.join(bkRoot, n === 1 ? flat : `${stem}-${n}${ext}`);
      if (!fs.existsSync(dest)) break;
      if (sameBytes(src, dest)) { created = false; break; }   // already backed up, identical: do not copy again
    }
    if (created) { const made = fsw.mkdirSync(path.dirname(dest), { recursive: true }); if (made) madeDirs.push(path.normalize(made.replace(/^\\\\\?\\/, ''))); /* Windows returns a \\?\ long path */ fsw.copyFileSync(src, dest); }
    pending.push({ r, src, dest, created });
  }
  // Every copy is conferred BEFORE any original is removed; one mismatch aborts the whole run.
  if (!DRY) for (const p of pending) if (!sameBytes(p.src, p.dest)) {
    err(p.r + ': the backup copy differs from the original — aborting, nothing was removed');
    process.exit(1);
  }
  for (const p of pending) {
    fsw.rmSync(p.src);
    if (DRY) plan.push('rewrite file  ' + p.r);
    ok(p.r + '  → backup ' + relOf(p.dest) + ', regenerated below');
    regen.push(p);
  }
  if (!pending.length) info('nothing to regenerate: none of the generated files exists yet');
}

// ═══════════════════════════════════════════ 5. KNOWLEDGE BASE IN .marvin/
log('\n\x1b[1m5. Knowledge base (a single folder — plain markdown, organized as a graph)\x1b[0m');
// DOCS was detected up top, before any write, because --check needs it.
const newVault = !fs.existsSync(DOCS);
fsw.mkdirSync(DOCS, { recursive: true });
info('vault: ' + path.relative(ROOT, DOCS) + (newVault ? '  (created now)' : '  (already existed)'));
const productDocs = CANDIDATES.find(d => fs.existsSync(d) && !isVault(d) && path.resolve(d) !== path.resolve(DOCS));
if (productDocs) info('living next to ' + path.relative(ROOT, productDocs) + '/ from the product — untouched');
// No tool config is written here: they are just .md files in a folder, and that is
// the point. Any editor opens them. Whoever wants a notes app on top points it at this
// folder — the base does not depend on that to work.

// Writes a file only if it does not exist (invariant 2) and records it in the output.
const writeIfMissing = (rel, content) => {
  const p = path.join(DOCS, rel);
  if (fs.existsSync(p)) { info(rel + ' already exists'); return false; }
  fsw.mkdirSync(path.dirname(p), { recursive: true });
  fsw.writeFileSync(p, content);
  ok(rel);
  return true;
};

writeIfMissing(AI_GUIDE, `# Disponibilidade de IA e glossário

O usuário controla quais opções estudar. Foco inicial: Claude, Codex/OpenAI, MiniMax,
DeepSeek, Gemini, Grok e Jev. Acrescente opções somente por inclusão confirmada;
aprofundar evidência de uso não autoriza ampliar a lista sozinho. Consulte apenas
as entradas pertinentes à atividade, sem carregar todo o catálogo em cada sessão.

## Inventário local

Leia \`${AVAILABILITY_REL}\` quando precisar selecionar capacidades. Ausente significa
**não informado**, não ausência de acesso. O Marvin pergunta uma vez com terminal;
sem terminal/--no-questions deixa pendente, ou aceita --executor e --ai (ver --help).
Edite o JSON local para mudar escolhas; reexecutar preserva o arquivo, mesmo com flags.
Ele registra ferramenta da sessão, opções, modalidade e configuração **declaradas**;
tested: not-confirmed não é prova de execução. Reconfirme antes de usar: acesso muda.
Não guardar credenciais, orçamento pessoal ou dados de conta na base versionada.
Assinatura no cliente oficial, API e execução local não são intercambiáveis;
login, skill instalada e marca do fornecedor não comprovam modelo/modalidade acessível.
O inventário não configura adaptadores, modelos, esforço ou chamadas. --tools escolhe
adaptadores; --executor declara a sessão. Fora do Claude Code, a mesma base/AGENTS.md
vale, mas delegação entre fornecedores exige integração efetiva no executor escolhido.

## Pesquisa e escolha por atividade

Atividade/domínio → papéis → skills → capacidades → modelo/ferramenta/esforço elegíveis.
Uma opção capaz pode assumir vários papéis; ter todas não exige usar todas. Sem marca
fixa, registrar em Time/Skills da US etapa, capacidade, fornecedor/modelo concreto,
integração, esforço solicitado/aplicado e motivo. Verificar pelo risco; esforço menor
nunca reduz revisão/testes. Documentado, declarado e testado são estados diferentes.
Sem capacidade/integração, orientar configuração e realizar só as etapas possíveis.
Indisponibilidade refaz a seleção preservando objetivo, restrições, resultados e checks;
não repetir efeito externo sem conferir estado. Sem opção elegível, manter pendente.
Não há router de inferência nem migração automática da sessão quando sua quota acaba.
Não declarar economia sem comparação completa em atividades reais.
A escolha visa o mesmo resultado com o menor gasto: parta da opção elegível mais barata.
O degrau sobe só com motivo registrado no Time da US. Se o \`tl\` já decidiu,
quem executa não precisa do modelo do \`tl\`.
Teto de 2 subidas por etapa (o esforço conta como subida): a subida repete a etapa com o
erro do check, e no teto a etapa volta para o dono, sem subir mais.

## Entradas do glossário

Registre sob demanda modelo concreto, modalidades, controle de esforço e seu alcance,
integração, fonte oficial/data, limitações, acesso reconfirmado e evidência da atividade
(check, resultado, retrabalho e métricas disponíveis). Preserve evidência anterior.
Sem pesquisa, marque não confirmado; nomes iguais de esforço não provam equivalência.
Fonte da API não comprova suporte no app/CLI. Nenhum ranking é preenchido pelo script.

Referências iniciais pesquisadas em 05–06/10/2026; suporte documentado, acesso e execução
não confirmados. Confira atualidade e modelo concreto antes de usar:
- Claude: [modelos](https://platform.claude.com/docs/en/models/overview) e
  [subagentes/controles](https://code.claude.com/docs/en/sub-agents).
- Codex/OpenAI: [reasoning](https://developers.openai.com/api/docs/guides/reasoning) e
  [subagentes](https://learn.chatgpt.com/docs/agent-configuration/subagents).
- MiniMax: [geração de vídeo](https://platform.minimax.io/docs/guides/video-generation).
  Acesso ao chat não comprova acesso a vídeo; roteiro e geração podem exigir etapas distintas.
- DeepSeek: [thinking](https://api-docs.deepseek.com/guides/thinking_mode/).
- Gemini: [thinking](https://ai.google.dev/gemini-api/docs/generate-content/thinking).
- Grok: [reasoning](https://docs.x.ai/developers/model-capabilities/text/reasoning).
- Jev/TypeSafe: [skill/API](https://docs.typesafe.ai/agent-skill) e
  [limitações](https://docs.typesafe.ai/model-jaggedness/jev-1.13).
  Decisões estruturadas; não gera texto/código/vídeo. Candidato a triagem é hipótese
  a validar, não dependência obrigatória. Schema correto não garante decisão correta.
`);

// US-44: the generic team glossary — same in every project (no stack, path or trap), so the
// script may write it. Read at triage only: never in .claude/agents/, never imported with `@`.
writeIfMissing(TEAM_GUIDE, `# Glossário da equipe

Lido na **triagem** (\`tl\` + \`po\`), não em toda sessão. Nunca vai para \`.claude/agents/\`
nem é importado com \`@\`. Não é lista do que criar: um papel só vira arquivo de agente
com uma armadilha concreta do código; skill, na segunda execução.

| Papel | Dono de | Quando entra | O que não faz | Partida no Claude: modelo · esforço |
|---|---|---|---|---|
| sessão principal | dividir a atividade, delegar, juntar e registrar | sempre — é quem conversa com o dono | implementar o que um papel faz; julgar invariante (é do \`tl\`) | Sonnet · médio |
| \`tl\` | invariantes, diff, decisão de rumo | mudança que toca invariante, escreve no disco de alguém ou mexe em atualização/release | implementar a feature; achar arquivo | Opus · médio |
| \`po\` | o porquê, o critério de pronto, a prioridade | ao abrir ou refinar uma US | decidir como o código é feito | Opus · médio |
| \`dev-front\` | tela e componente | a atividade muda a interface | serviço, schema, deploy | Sonnet · médio |
| \`dev-back\` | serviço, regra, integração | a atividade muda regra ou integração | tela; fechar a própria revisão | Sonnet · médio |
| \`qa\` | evidência: teste, cenário, o que ainda não foi provado | antes de fechar qualquer US | corrigir o código que reprova | Sonnet · baixo |
| \`scout\` | achar arquivo, símbolo, uso — e só isso | leitura delimitada, sem julgamento | decidir, editar, concluir | Haiku · baixo |
| \`design\` | a tela nova: fluxo, estado, acessibilidade | há tela nova | implementar o componente | Sonnet · médio |
| \`dba\` | schema e migração | há schema ou migração | regra de negócio da aplicação | Sonnet · médio |
| \`sec\` | auth e dado sensível | há auth, segredo ou dado pessoal | aprovar a própria correção | Sonnet · médio |
| \`infra\` | deploy e CI | há deploy, pipeline ou ambiente | regra de negócio | Sonnet · baixo |

\`dev\` serve de fusão de \`dev-front\` + \`dev-back\` quando o projeto tem uma fronteira só.

**É isto que barateia — quem decide não é quem executa.** O \`tl\` e o \`po\` julgam no Opus;
a sessão principal coordena no Sonnet (ela relê o contexto inteiro a cada turno, então o
modelo dela pesa mais que o de qualquer papel); quem executa começa no degrau abaixo
(\`dev-back\` no Sonnet, esforço médio), e quem só
localiza vai no Haiku. Spec clara faz o pensamento antes: o esforço parte do que a tabela diz, nunca acima.

**Regra do sênior:** começa no degrau mais barato que serve (Haiku para tarefa mecânica
bem especificada); a verificação (\`qa\`, teste) confere; **sobe só se falhar** — esforço
antes de modelo —, com o motivo no *Time* da US. Tarefa trivial vai direto, sem triagem.
**Teto de 2 subidas por etapa** (subir o esforço conta como subida). A subida repete a etapa
com o erro do check na tarefa, num degrau acima; cada uma é uma linha nova no *Time*: a anterior
fica \`reprovado\` e o \`motivo\` da nova começa com \`sobe:\` e diz o check que falhou. No teto, a
etapa volta para o dono: \`marvin --us <caminho> --pausar "dono"\`.
A última coluna é ponto de partida no Claude, não regra fixa: com outro fornecedor,
consulte o guia de IA em [\`IA.md\`](IA.md).

**Papel sem arquivo de agente:** ao delegar, passe na chamada o modelo da tabela (o parâmetro \`model\` do subagente); sem isso ele herda o modelo da sessão — e a execução sai no Opus. Ao criar o arquivo do papel, declare \`model:\` e \`effort:\`.

**A sessão principal abre no Sonnet** (\`.claude/settings.json\`); troque com \`/model\` quando a
conversa pedir julgamento.

**O ECC é a fonte do time, sob demanda.** O Marvin não copia nada do ECC na instalação: a triagem
traz o item que a etapa pede com \`marvin --ecc <id>\` (\`marvin --ecc\` lista o que a stack sugere), que
copia para \`.claude/agents/\` ou \`.claude/skills/\` com \`model\`/\`effort\` desta tabela e sem as
frases que fazem o agente se chamar sozinho (\`MUST BE USED\`, \`Use PROACTIVELY\`). A linha
\`ecc modo: tudo\` no \`ferramentas.md\` volta a copiar por stack na instalação. Para tirar uma cópia
já feita: \`marvin --ecc --remover <id>\` (ou \`--todos\`, só as intactas), que anota o id em \`ecc fora:\`;
a editada só sai com \`--forcar\` e o id nomeado.

**Precisa de agente ou skill que o projeto não tem? Procure primeiro no ECC** (\`<ecc>/agents\`,
\`<ecc>/skills\`, com \`<ecc>\` = \`~/.claude/plugins/marketplaces/ecc\`) e instale só aquele: copie
\`<ecc>/agents/<id>.md\` para \`.claude/agents/\` ou \`<ecc>/skills/<id>/\` para \`.claude/skills/\`.
Não use o \`install-apply.js\`: cada \`--with\`/\`--skills\` traz o módulo inteiro (dezenas de agentes,
comandos e regras sempre carregadas). Depois ajuste \`model\`/\`effort\` por esta tabela e troque na
\`description\` o que faz o agente se chamar sozinho por "Chame quando a linha do Time indicar este
papel." Só escreva do zero se o ECC não tiver.

**\`Unknown skill /x\` → \`cp -r ~/.claude/plugins/marketplaces/ecc/skills/x .claude/skills/\`**; se o ECC
não tiver, crie a skill e registre a origem. Skill citada entre crases em \`CLAUDE.md\`, \`AGENTS.md\` ou
\`.claude/commands/\` que o ECC tem, o \`marvin\` avisa o comando (\`marvin --ecc <id>\`); o \`marvin --check\` lista a que falta.

**Agente do ECC entra quando a etapa casa com o verbo dele:** teste-primeiro → \`tdd-guide\`; erro de
build → \`*-build-resolver\`; segurança (\`sec\`) → \`security-reviewer\`; banco (\`dba\`) →
\`database-reviewer\`. O casamento vai na linha do *Time*. Agente copiado que não casa com nenhuma etapa
sai: apague o arquivo e anote o id em \`ecc fora: <id>, <id>\` (linha solta no \`ferramentas.md\`, escrita
por você), senão o \`marvin --ecc\` o oferece de novo (e, em \`ecc modo: tudo\`, a instalação o copia). O \`tl\` lê o diff
mesmo depois de um revisor do ECC.
`);

if (OLD_LAYOUT) {
  // ── Layout by file type (08_Memoria/, 10_Decisoes/…). Keeps working where it is:
  // the junction points to the notes, /retomar reads the same note. What changed is
  // the organization — and moving content is the human's decision, not the script's.
  warn('old layout: ' + path.relative(ROOT, DEST).replace(/\\/g, '/') + ' — the base is organized as a graph since 1.2 (Contexto/ · Planejamento/ · Releases/ · Memoria/)');
  info('  nothing was moved. To migrate: create Memoria/ next to 08_Memoria/, move the note,');
  info('  run marvin again (the junction is re-pointed), then place the rest by hand.');
  info('  why, and what goes where: https://github.com/Josuebmota/Marvin/blob/main/.marvin/Contexto/Arquitetura/organizacao-por-grafo.md');
  for (const d of ['10_Decisoes', '99_Backup']) fsw.mkdirSync(path.join(DOCS, d), { recursive: true });

  // README of 10_Decisoes. The folder was born empty and without a line explaining what
  // it is for, and an empty folder teaches nobody: the result was everyone piling
  // history into `onde_paramos.md` until it became a changelog.
  writeIfMissing('10_Decisoes/README.md', [
  '# Decisões',
  '',
  'Uma decisão por arquivo, nome em `slug-curto.md`. **Acrescenta, nunca sobrescreve** —',
  'é o oposto do `onde_paramos.md`, e essa é a razão desta pasta existir.',
  '',
  '| Arquivo | Responde | Regime |',
  '|---|---|---|',
  '| `08_Memoria/onde_paramos.md` | **onde estamos agora** | sobrescrito, sempre um |',
  '| `10_Decisoes/<slug>.md` | **por que escolhemos isto** | imutável, um por decisão |',
  '',
  'São perguntas diferentes. A segunda não cabe numa nota sobrescrita: assim que você',
  'escreve o porquê de uma escolha dentro do `onde_paramos.md`, ele começa a virar',
  'changelog — e nota longa carrega em TODA sessão, usada ou não.',
  '',
  '## Quando escrever uma',
  '',
  'Quando a escolha ainda vai ser questionada daqui a três meses: troca de arquitetura,',
  'dependência adotada ou recusada, caminho descartado e por quê. Se ninguém for',
  'perguntar "por que assim?", é `git log`, não decisão.',
  '',
  '## O formato mínimo',
  '',
  '```markdown',
  '# <a decisão, em uma frase>',
  '',
  '**Quando:** <data>   ·   **Estado:** aceita | substituída por <slug>',
  '',
  '## O problema',
  '## O que foi decidido',
  '## O que foi descartado, e por quê',
  '```',
  '',
  'O descarte é a parte que mais paga: sem ele a mesma alternativa é relitigada todo ano.',
  '',
  '## Publicar ou não',
  '',
  'Esta pasta é versionada. Decisão que não pode sair do seu computador vai em',
  '`10_Decisoes/privado/`, e essa linha entra no `.gitignore` — sem config, sem flag.',
  '',
  ].join('\n'));
} else {
  // ── Graph organization. Two axes: what the project IS (Contexto/) and what is being
  // DONE in it (Planejamento/). Every node has a Sobre.md; a link is a markdown link,
  // because that is what becomes an edge in the graph (step 8b) — a mention in prose is not an edge.
  //
  // Every folder is born with the file that says what goes in it. An empty folder
  // teaches nobody, and the result of a mute folder was measured: reports piled into
  // the note that loads in every session (18 sections in a real project).
  const dirs = ['Contexto/Fluxos', 'Contexto/Arquitetura', 'Planejamento/Manutencao', 'Planejamento/Novos', 'Fontes', 'Releases', 'Memoria'];
  if (HAS_FRONT) dirs.push('Contexto/Design');
  for (const d of dirs) fsw.mkdirSync(path.join(DOCS, d), { recursive: true });
  info('Contexto/ (what it IS) · Planejamento/ (what is being DONE) · Fontes/ · Releases/ · Memoria/' + (HAS_FRONT ? ' · Contexto/Design/ (front detected)' : ''));

  writeIfMissing('Contexto/Sobre.md', `---
tipo: projeto
---
# ${path.basename(ROOT)}

_(três linhas: o que é, para quem, o que NÃO é)_

## Fluxos

_(um fluxo entra aqui quando é analisado numa atividade — não antes. Uma linha e um link:)_
<!-- - [checkout](Fluxos/checkout.md) — cobrança e estorno -->

## Arquitetura

_(como foi projetado e com o quê. Decisão estrutural — a que não pertence a uma US — mora aqui.)_
<!-- - [visao-geral](Arquitetura/visao-geral.md) -->
${HAS_FRONT ? `
## Design

_(o design do front: telas, componentes, onde mora o Figma)_
<!-- - [telas](Design/telas.md) -->
` : ''}
## Em andamento

Ver [onde_paramos](../Memoria/onde_paramos.md) — só ponteiros para as US ativas.

## Como esta base está organizada

| Pasta | Responde | Regime |
|---|---|---|
| \`Contexto/\` | o que o projeto **é** | cresce quando um fluxo é analisado |
| \`Planejamento/\` | o que está sendo **feito**: Epic → Feature → US | todo nó tem um \`Sobre.md\` |
| \`Releases/\` | o que **subiu** para main | índice, um arquivo por versão |
| \`Fontes/\` | apoio e o que vive fora deste repositório | |
| \`Memoria/onde_paramos.md\` | as US **em andamento** | só ponteiros; sobrescrito |

Ligação é **link markdown** — é o que vira aresta no grafo. Menção em prosa não conta.
Nada muda de pasta ao concluir: a US ganha \`estado: concluida\` e entra numa release.
Mudar esta organização é uma entrada no Rumo abaixo.

## Portabilidade

| Item | Migra? |
|---|---|
| \`AGENTS.md\`, esta pasta inteira, a memória | ✅ é só markdown |
| Persona dos agentes (o corpo do \`.md\`) | ✅ copiar e colar |
| Definição de modelo/tools no frontmatter | ❌ formato de cada ferramenta |
| Slash commands | ❌ vira prompt manual |
| Auto-load da memória | ❌ **só o carregamento; os arquivos ficam** |

A memória foi montada de propósito **dentro do repositório**, não no perfil do usuário.

## Rumo

- **_(data)_** — base criada com esta organização.
`);

  writeIfMissing('Contexto/Fluxos/README.md', `# Fluxos

Um arquivo por fluxo do produto (\`checkout.md\`, \`login.md\`…). **Incremental:** o fluxo
entra quando uma atividade exige analisá-lo, e o que se descobriu fica aqui em vez de
ser redescoberto na próxima. Link para cá a partir do [Sobre.md](../Sobre.md) e da US.

Formato mínimo:

\`\`\`markdown
# Fluxo <nome>

<o que ele faz, em três linhas>

## Passos
1. <passo> — \`src/<arquivo>\` — \`<função>\`

## Regras que não podem quebrar
- <invariante do fluxo>

## US que passaram por aqui
- [US-12](../../Planejamento/Novos/<Epic>/<Feature>/US-12/Sobre.md)
\`\`\`
`);

  writeIfMissing('Planejamento/README.md', `# Planejamento

O que está sendo **feito**, em três níveis: \`<Epic>/<Feature>/<US>/\`, cada um com o seu
\`Sobre.md\`. \`Manutencao/\` para o que já existe; \`Novos/\` para o que ainda não.

## Antes de qualquer US — mapear, montar o time, propor skills

**Nenhuma US começa sem esta passada, e ela se repete a cada atividade nova.** É o que
faz o time crescer em camadas em vez de nascer genérico.

1. **Mapear o que a atividade toca:** o fluxo, a arquitetura, o código. Fluxo que ainda
   não tem nota em \`../Contexto/Fluxos/\` ganha uma agora — é assim que ela cresce.
2. **Propor o time desta atividade** e registrar na seção *Time* do \`Sobre.md\` da US.
   Consulte \`../${AI_GUIDE}\` e o inventário local antes de escolher modelo/esforço:
   atividade, domínio, papéis, skills e capacidades vêm antes da marca. Registre por
   etapa modelo/integração, motivo e solicitado/aplicado; declaração não prova acesso.
   O que a atividade não usa **não é criado**. Os papéis, o que cada um faz e quando entra
   estão no [glossário da equipe](../${TEAM_GUIDE}) — lido aqui, na triagem.

   **Quem faz a triagem:** o \`tl\` junto com o \`po\`, com o contexto inteiro da US. Eles
   definem quem toca, quais agentes e skills (só os que a atividade usa), esforço e modelo,
   e registram em *Time*/*Skills* da US. Agente ou skill novos nascem aqui: o agente só vira
   arquivo com uma armadilha concreta; a skill, na segunda execução.
   **Na primeira rodada depois de instalar**, a LLM só **propõe** o time e as skills, a partir
   do [glossário da equipe](../${TEAM_GUIDE}) e do código: só papel ligado a fronteira detectada no código (stack, schema,
   CI), nunca o catálogo inteiro. A proposta fica em *Time*/*Skills* e o arquivo nasce pela
   regra acima.
   **O grafo é opcional:** se existir, a triagem parte do *Impacto*; se não, use Grep e
   registre "grafo ausente" na US.
3. **Atualizar os agentes em camadas:** \`.claude/agents/<papel>.md\` recebe as armadilhas
   descobertas **nesta** atividade — acrescenta, não reescreve o que já valia. Um papel só
   existe como arquivo depois de ter uma armadilha concreta para carregar.
4. **Propor skills:** procedimento que esta atividade vai repetir (rodar migração, gerar
   release, subir ambiente) entra na seção *Skills* da US como proposta — e vira
   \`.claude/skills/<nome>/SKILL.md\` na **segunda** vez que rodar, não na primeira.

Regras:

- **Decisão mora no nó que a tomou.** Da US, na US; da feature, na feature. Estrutural,
  em \`Contexto/Arquitetura/\`.
- **Mudar de rumo é normal e fica explícito.** Registra no *Rumo* e segue. Se preciso,
  cancela os filhos e abre novos — a entrada fica no Rumo do pai.
- **Nada muda de pasta.** US concluída fica onde está, com \`estado: concluida\` e a
  evidência preenchida. Reabrir é outra release.
- **Refinada não é ativa.** US que passou pelo crivo e ainda não começou é \`estado: refinada\`:
  fica na fila, fora da nota; vira \`ativa\` quando alguém a pega (\`marvin --us\` de novo põe o
  ponteiro). O \`--status\` agrupa as refinadas em **ilhas** pelo arquivo do *Código tocado* —
  a ilha é o que uma sessão ataca em sequência, uma por vez.
- **Pausada não é ativa.** US parada que não acabou é \`estado: pausada\`, com \`espera:\` (o que ou
  quem destrava) e \`desde:\` no frontmatter; o \`--status\` a lista à parte, fora de "Em andamento".
  Pausa-se com \`marvin --us <caminho> --pausar "<espera>"\` (a volta é \`--ativa\`), sem editar o
  frontmatter à mão. Codada e falta só conferir: \`marvin --us <caminho> --pausar "qa"\` (o \`qa\`
  em lote destrava).
- **Aresta é link.** Fluxo ligado, código tocado e pai são links/caminhos — é o que o
  grafo lê.

## O formato — um só para Epic, Feature e US

\`\`\`markdown
---
tipo: us            # epic | feature | us
estado: ativa       # anotada | refinada | ativa | pausada | concluida | cancelada
pai: ../Sobre.md
---
# US-12 — <título em uma frase>

**Por quê:** <uma linha>
**Pronto quando:** <critério verificável>

## Filhos
<!-- Epic e Feature: links para os Sobre.md abaixo. US: não tem. -->

## Fluxos ligados
- [checkout](../../../../Contexto/Fluxos/checkout.md)

## Código tocado
- \`src/checkout/pagamento.ts\` — \`calcularEstorno\`

## Time
<!-- proposto ANTES de começar, pela regra do AGENTS.md. Uma linha por ETAPA, com o modelo.
     Partida no Equipe.md: o degrau mais barato que serve; subir exige motivo. Quem decide
     (tl/po) não é quem executa. Papel = agente do \`.claude/agents\`, com a skill da etapa depois do \`·\`
     quando houver. Etapa sem modelo trava a execução e volta ao /refinar.
     Subida (teto de 2 por etapa): linha nova da mesma etapa logo abaixo; a anterior fica \`reprovado\`
     e o motivo da nova começa com \`sobe:\` e diz o check que falhou. Ex.:
     | implementar | dev-back | Haiku · baixo | partida | reprovado |
     | implementar | dev-back | Sonnet · baixo | sobe: teste X falhou | feito | -->
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| mapear o código | scout | Haiku · baixo | recuperação | pendente |
| implementar | dev-back · dotnet-patterns | Sonnet · médio | partida | pendente |
| migrar o schema de pagamentos | dba | Sonnet · médio | partida | pendente |
| verificar | qa | Sonnet · baixo | partida | pendente |
| ler o diff | tl | Opus · médio | toca invariante | pendente |

## Skills
<!-- procedimento que esta atividade vai repetir; vira SKILL.md na segunda vez -->
- rodar-migracao — proposta

## Rumo
- **<data>** — aberta.
- **<data>** — vimos que <x>; decidido <y>, descartado <z> porque <w>.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
\`\`\`

*Código tocado* usa crase com o caminho a partir da raiz do repositório, e o nome da
função depois de um traço — é assim que o grafo liga a US ao nó de código.
`);

  writeIfMissing('Releases/README.md', `# Releases

Um arquivo por versão que subiu para main: \`<versao>.md\`. É um **índice**, não um
relato — uma linha por US, com link e evidência. O relato já está no \`git log\`.

\`\`\`markdown
# 1.4.0 — <data>

- [US-12 — título](../Planejamento/Novos/<Epic>/<Feature>/US-12/Sobre.md) — evidência: PR #88
\`\`\`

Ao entrar aqui, a US sai do \`onde_paramos.md\`. Reaberta depois? É outra release.
`);

  writeIfMissing('Fontes/README.md', `# Fontes

Apoio e suporte: o que ajuda a trabalhar mas não é contexto nem planejamento —
referência de API, esquema de banco, glossário, transcrição de reunião.
\`Externas.md\` diz onde a verdade do produto vive **fora** deste repositório.
`);
}

// a vault in a separate folder is this script's old layout
const LEGACY = path.join(ROOT, 'Obsidian');
if (fs.existsSync(LEGACY) && path.resolve(LEGACY) !== path.resolve(DOCS)) {
  warn('a separate Obsidian/ folder exists — old layout. The knowledge base is .marvin/ now.');
  for (const e of fs.readdirSync(LEGACY, { withFileTypes: true })) {
    const p = path.join(LEGACY, e.name);
    let type = e.isFile() ? 'file' : 'folder';
    try { if (fs.lstatSync(p).isSymbolicLink()) type = 'junction → ' + fs.readlinkSync(p); } catch {}
    info('  · ' + e.name.padEnd(18) + type);
  }
  info('  migrate the content and delete it. Junction: remove ONLY the link —');
  info('    [System.IO.Directory]::Delete("<path>", $false)   (PowerShell)');
  info('  rm -rf on a junction can follow the link and delete the target.');
}

// ═══════════════════════════════════════════ 6. MEMORY — inverted junction
log('\n\x1b[1m6. Memory (inverted junction — the step that versions it)\x1b[0m');
if (WORKTREE) info('git worktree — this checkout gets its own junction; notes written here travel with this branch');
// DEST, ehJunction and contarNotas live up top — --check uses all three.

if (isJunction(MEM)) {
  const target = fs.readlinkSync(MEM);
  // The junction outlives its target: moving or deleting the vault leaves it pointing at
  // nothing, with no warning (it is the AGENTS.md trap). Without recreating it here, the
  // next steps blow up with ENOENT when writing the canonical note.
  if (!fs.existsSync(DEST)) {
    warn('the junction exists but its target is gone — recreating ' + path.relative(ROOT, DEST));
    fsw.mkdirSync(DEST, { recursive: true });
  }
  if (path.resolve(target) === path.resolve(DEST)) {
    ok('already inverted — ' + countNotes(DEST) + ' notes in ' + path.relative(ROOT, DEST));
  } else if (!fs.existsSync(target)) {
    // Points SOMEWHERE ELSE AND that place does not exist: it is orphaned, not someone
    // else's mount. Telling the two apart is what was missing — renaming the vault (or
    // accepting `.docs` -> `.marvin`) lands exactly here, and before the script only
    // warned. Two real occurrences on the same day are what brought this branch.
    //
    // Repointing is safe because there is nothing at the old target to lose: only the
    // link dies, and the live content is in DEST. Invariant 1 holds without drama.
    warn('the junction pointed somewhere that no longer exists: ' + target);
    fsw.unlinkSync(MEM);
    fsw.symlinkSync(DEST, MEM, 'junction');
    ok('repointed to ' + path.relative(ROOT, DEST) + ' — ' + countNotes(DEST) + ' notes');
  } else {
    // The other target EXISTS: then it is someone else's mount (or another project's),
    // and undoing it is not this script's call.
    warn('already a junction, but it points elsewhere: ' + target);
    info('the memory of this project is landing outside this repository.');
    info('nothing was touched — undoing someone else`s mount is not this script`s call.');
  }
} else {
  fsw.mkdirSync(DEST, { recursive: true });

  // The memory path may exist as a REAL directory, for two very different reasons:
  // old native memory, with notes to migrate; or the project folder moved and Claude
  // Code created an empty directory at the new path.
  //
  // The second is the common case from the second run on, and it was what knocked down
  // the junction creation with EEXIST — the script warned and exited 0, leaving the
  // memory disconnected from the repository. Silence that looks like success is the
  // worst way to fail this project knows.
  const items = fs.existsSync(MEM) ? fs.readdirSync(MEM) : [];
  if (items.length) {
    const origin = countNotes(MEM);
    fsw.cpSync(MEM, DEST, { recursive: true, force: true });
    // In --dry-run the copy did not happen, so the count would be 0 and the check would
    // abort reporting a loss that does not exist. Invariant 1 holds for the real run;
    // here we only announce what would be done.
    const copied = DRY ? origin : countNotes(DEST);
    // Counting only the notes is not enough: the directory may have a subfolder or an
    // attachment, and deleting what did not reach the destination is exactly what invariant 1 forbids.
    const notCopied = DRY ? [] : items.filter(n => !fs.existsSync(path.join(DEST, n)));
    if (copied < origin || notCopied.length) {
      err(`ABORTED — copied ${copied} of ${origin} notes. Nothing was deleted.`);
      notCopied.forEach(n => info('missing at the destination: ' + n));
      process.exit(1);
    }
    ok(`${copied} notes copied to ${path.relative(ROOT, DEST)} (verified)`);
    fsw.rmSync(MEM, { recursive: true, force: true });
  } else if (fs.existsSync(MEM)) {
    // Empty: nothing to check and nothing to lose — and it is what blocks the junction.
    fsw.rmSync(MEM, { recursive: true, force: true });
    ok('empty directory removed from the profile — it was blocking the junction');
  }
  fsw.mkdirSync(path.dirname(MEM), { recursive: true });
  try {
    fsw.symlinkSync(DEST, MEM, 'junction');
    ok('junction created: profile → ' + path.relative(ROOT, DEST));
    ok('check: ' + countNotes(MEM) + ' notes visible through the agent path');
  } catch (e) {
    err('junction failed: ' + e.message);
    warn('the notes are saved in ' + DEST + ' — nothing was lost');
    warn('but the memory is NOT wired to the repository. Diagnose with:  marvin --check');
    // Exiting 0 here is how the memory ends up disconnected without anyone noticing.
    process.exitCode = 1;
  }
}

// 00_Inicio.md was the root node of the old layout. In the graph layout the root node is
// Contexto/Sobre.md (step 5), and the junction setup is already in the CLAUDE.md.
const idx = path.join(DOCS, '00_Inicio.md');
if (!OLD_LAYOUT) { /* nothing: Contexto/Sobre.md is the root */ }
else if (!fs.existsSync(idx)) {
  fsw.writeFileSync(idx, `---
name: inicio
aliases: ["Início", "Home", "MOC"]
tags: [moc]
---

# ${path.basename(ROOT)} — Base de Conhecimento

> **Esta pasta é a base de conhecimento** deste projeto: \`${path.relative(ROOT, DOCS)}\`.
> Markdown puro, arquivo real, sem depender de ferramenta nenhuma para ser lido.

## Montagem

Existe **uma junction só**, e ela é invertida:

\`\`\`
~/.claude/projects/${ROOT.replace(/[:\\/]/g, '-')}/memory  ──►  ${path.relative(ROOT, DEST)}/
\`\`\`

O Claude escreve no caminho padrão dele; os arquivos nascem dentro do repositório.

⚠️ Abrir o Claude Code sempre de \`${ROOT}\` — a memória é derivada do caminho.
⚠️ A memória guarda decisão de produto e id de cliente. **Repo privado, sempre.**
⚠️ Mover ou renomear esta pasta quebra a junction **em silêncio**: ela fica apontando para
o caminho antigo e um diretório vazio nasce no novo. As notas não se perdem — moram aqui.
Depois de mover, rode \`marvin --check\` (diagnostica) e \`marvin\` (conserta).

## Retomar

Num chat novo: **\`/retomar\`**. Ele lê [[onde-paramos]], confere contra o código e
te diz onde parou. Essa nota é a **única** porta — sempre sobrescrita, nunca duplicada.

## Onde mora o que não está aqui

US, backlog, tickets e design: [[fontes-externas]].

## Higiene

Nada de arquivo que ninguém pediu. Antes de fechar qualquer trabalho:
\`git status --short\` e uma justificativa por arquivo novo — sem justificativa, apaga.
Arquivo de nome estranho na raiz (\`,\` \`{\` \`i\` \`-x\`) é comando de shell mal-formado,
não conteúdo.

## A preencher

- [ ] Os invariantes deste produto (o que nunca pode quebrar)
- [ ] As armadilhas do codebase (o que já mordeu)
- [ ] Decisões que não se reabrem
`);
  ok('00_Inicio.md');
} else info('00_Inicio.md already exists');

// ═══════════════════════════════════════════ 6b. EXTERNAL SOURCES
log('\n\x1b[1m6b. External sources (where user stories, tickets and specs live)\x1b[0m');
const SOURCES = path.join(DOCS, OLD_LAYOUT ? '00_Fontes_Externas.md' : 'Fontes/Externas.md');
const SOURCES_NAME = path.relative(DOCS, SOURCES).replace(/\\/g, '/');
const PATTERNS = [
  [/https?:\/\/[\w.-]*notion\.(so|site)\/\S+/gi, 'Notion'],
  [/https?:\/\/[\w.-]*atlassian\.net\/\S+/gi, 'Jira/Confluence'],
  [/https?:\/\/(www\.)?linear\.app\/\S+/gi, 'Linear'],
  [/https?:\/\/(app\.)?clickup\.com\/\S+/gi, 'ClickUp'],
  [/https?:\/\/trello\.com\/\S+/gi, 'Trello'],
  [/https?:\/\/(www\.)?figma\.com\/\S+/gi, 'Figma'],
  [/https?:\/\/github\.com\/\S+\/(issues|projects)\S*/gi, 'GitHub Issues'],
];
const foundItems = new Map();
(function grepDocs(dir, depth = 0) {
  if (depth > 2) return;
  let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (IGNORE.has(e.name) || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { grepDocs(p, depth + 1); continue; }
    if (!/\.(md|txt|json)$/i.test(e.name)) continue;
    let txt; try { txt = fs.readFileSync(p, 'utf8'); } catch { continue; }
    for (const [re, name] of PATTERNS) {
      const m = txt.match(re);
      if (m) {
        if (!foundItems.has(name)) foundItems.set(name, new Set());
        m.slice(0, 3).forEach(u => foundItems.get(name).add(u.replace(/[)\].,]+$/, '')));
      }
    }
  }
})(DOCS);
if (foundItems.size) {
  ok('found references already cited in the docs:');
  for (const [name, urls] of foundItems) { info(name + ':'); [...urls].slice(0, 2).forEach(u => info('  ' + u)); }
} else info('no tool URLs found in the docs');

// A project migrated from the old layout still has the file under the old name: same
// content, so it counts as existing — otherwise a blank one is born on top (it happened).
const SOURCES_OLD = path.join(DOCS, '00_Fontes_Externas.md');
if (fs.existsSync(SOURCES)) {
  info(SOURCES_NAME + ' already exists — not overwriting');
} else if (!OLD_LAYOUT && fs.existsSync(SOURCES_OLD)) {
  warn('00_Fontes_Externas.md is the old name — move it to ' + SOURCES_NAME + ' (nothing written)');
} else {
  let answers = null;
  if (process.stdin.isTTY && !NO_QUESTIONS && !DRY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    log('');
    log('  Outside this repo memory and docs, where does the product truth live?');
    log('  (user stories, backlog, tickets, specs, design. Blank Enter skips.)');
    const q = async (rot) => (await rl.question('    ' + rot.padEnd(26))).trim();
    answers = {
      backlog: await q('user stories / backlog:'),
      roadmap: await q('roadmap / status:'),
      design: await q('design (Figma?):'),
      tickets: await q('tickets / bugs:'),
      outro: await q('other:'),
    };
    await rl.close();
  } else {
    warn('no interactive terminal — writing the file with blanks for you to fill in');
  }
  const line = (rot, v) => '| ' + rot + ' | ' + (v || '_(preencher)_') + ' | |';
  fsw.writeFileSync(SOURCES, `---
name: fontes-externas
aliases: ["Fontes Externas"]
description: Onde mora a verdade do produto fora deste repositório
tags: [moc, referencia]
---

# Fontes externas

O que **não** vive neste repositório, e onde encontrar. Mantenha atualizado: fonte
externa que ninguém sabe onde fica vira decisão perdida.

| O quê | Onde | Quem mantém |
|---|---|---|
${line('US / backlog', answers?.backlog)}
${line('Roadmap / status', answers?.roadmap)}
${line('Design', answers?.design)}
${line('Tickets / bugs', answers?.tickets)}
${line('Outro', answers?.outro)}
${foundItems.size ? `
## Detectado automaticamente nos docs

${[...foundItems].map(([n, u]) => '- **' + n + '**: ' + [...u].slice(0, 3).join(' · ')).join('\n')}
` : ''}
## Precedência

Defina **qual lado vence** quando os dois discordarem. Sem isso, a divergência
vira decisão tomada por acidente. Sugestão: o repositório vence para cenário e
achado (tem commit e data); a ferramenta externa vence para roadmap e prioridade
(é onde tu decide).

## Regra

Quando uma decisão for tomada **lá fora**, registre aqui **o link e a data** — e o que
mudou em uma linha.
`);
  ok(SOURCES_NAME + (answers ? ' (filled in)' : ' (blank — fill it in)'));
}

// ═══════════════════════════════════════════ 7. .claude/agents
log('\n\x1b[1m7. .claude/agents\x1b[0m');
const agentsDir = path.join(ROOT, '.claude', 'agents');
fsw.mkdirSync(agentsDir, { recursive: true });
const readme = path.join(agentsDir, 'README.md');
if (!fs.existsSync(readme)) {
  fsw.writeFileSync(readme, `# Time deste projeto

Um \`.md\` por papel:

\`\`\`yaml
---
name: qa
description: quando usar este papel — é isto que decide se ele é chamado
tools: Read, Grep, Glob, Bash
# model: <modelo válido nesta ferramenta> — declare; sem esta linha o agente herda a sessão
---
\`\`\`

Sem \`model:\`, o agente herda o modelo da sessão. Declare o modelo ou registre na US
por que ele herda; o \`marvin --status\` avisa o agente que herda.

## Modelo por atividade

Papel define responsabilidade. Atividade, capacidade e acesso determinam modelo e
esforço; consulte \`${path.relative(ROOT, path.join(DOCS, AI_GUIDE)).replace(/\\/g, '/')}\`.
Registre solicitado/aplicado em Time e Skills da US; não fixe fornecedor pelo plugin.
O papel \`tl\` lê diff e é dono dos invariantes, com capacidade adequada ao risco.

## O que ESTE projeto sugere

${(() => {
  // Recommendation DERIVED from the diagnosis, never a menu. Marvin does not write the
  // agent (invariant 4), but staying silent in front of an empty folder does not help
  // either: "how many roles?" has a different answer in a single-stack repo and in a monorepo.
  const { list, frontiers } = suggestTeam();
  const detected = list.length ? list.join(', ') : 'nenhum marcador de stack';
  return `Detectado aqui: **${detected}**` +
    (SUBREPOS.length ? `, mais ${SUBREPOS.length} sub-repositório(s) ignorado(s) pela raiz` : '') + `.

` + (frontiers > 1
  ? `- **Um papel por fronteira, não um revisor universal.** São ${frontiers} fronteiras aqui.
  Um único revisor que atravessa todas não segura o invariante de nenhuma — ele vira
  genérico, que é o modo de falhar deste arquivo.`
  : frontiers === 0
  ? `- **Nenhum marcador de stack encontrado:** um \`dev\` único até aparecer um. O resto da base
  (\`tl\`, \`po\`, \`qa\`, \`scout\`) vale igual.`
  : `- **Uma fronteira só:** \`dev-front\` e \`dev-back\` da base do \`AGENTS.md\` podem ser um
  \`dev\` único aqui. O resto da base (\`tl\`, \`po\`, \`qa\`, \`scout\`) vale igual.`);
})()}
- **Não crie papel vazio para preencher a pasta.** Um \`.md\` sem as armadilhas concretas
  deste código entra no contexto de toda sessão e não devolve nada. Genérico é pior que
  ausente — é por isso que o marvin gera esta pasta e não os agentes.
${PONYTAIL ? `
### Ponytail: em que papel entra

Este projeto usa o ponytail (\`${RECORD_REL}\`). A escada dele vale para quem
**implementa** sem convenção escrita — não para quem lê diff ou decide requisito. Sugestão,
não regra; o corpo de cada agente é seu:

| papel | ponytail | por quê |
|---|---|---|
| \`dev-back\` / \`dev-front\` | **sim** | implementação: o menor diff que funciona |
| \`qa\` | talvez | o "um check executável" dele conflita com suíte real |
| \`tl\` | **não** | lê diff; precisa do porquê, não do mais curto |
| \`po\` | **não** | questiona requisito — a escada começa depois disso |
| \`scout\` | **não** | recuperação em haiku; não escreve código |
` : ''}

## Subagente NÃO tem memória

Cada um nasce com contexto limpo: não vê a conversa, não vê a memória do
projeto, não vê o que outro agente fez. Ele sabe só (1) o próprio .md,
(2) o prompt que recebe, (3) o que ler do disco.

**Por isso o .md dele É a memória dele.** Escreva as armadilhas concretas
lá dentro. Genérico ("você é um dev sênior de React") não vale nada;
concreto ("\`conta.saldo\` é a abertura, não o saldo exibido") evita bug.

Escreva os agentes **depois** de conhecer o projeto, nunca antes.

## Devolução — coloque isto em TODO agente que executa

O subagente não lê este README nem o fluxo de delegação: a regra tem que estar no \`.md\` dele.

\`\`\`
Seu esforço vem fixado na chamada e você não o muda. Se, no meio, a etapa bater num sinal
alto que o Time não listou (spec ambígua, toca invariante fora do combinado, escopo maior
que o pedido), pare e devolva a quem chamou: "etapa mais difícil que o Time previu: <sinal>",
com o \`git diff --stat\` do que já mexeu ou "não alterei nada". Não tente resolver; quem
chamou leva ao \`tl\`, que decide a subida.
\`\`\`

## Higiene — coloque isto em TODO agente que escreve arquivo

\`\`\`
NUNCA deixe lixo no repositório:
- não crie arquivo que a tarefa não pediu — nem README, nem resumo, nem relatório
- não crie arquivo "temporário" na raiz do projeto; use o diretório de scratchpad
- prefira editar arquivo existente a criar um novo
- se um comando falhar, confira se ele não deixou arquivo de nome estranho
  (um caractere só, começando com \\\`, {, ,, -) — é redirect de shell mal-formado
- ao terminar, rode \`git status --short\` e explique cada arquivo novo.
  Se não souber justificar, apague.
\`\`\`

Não é preciosismo: um \`.gitignore\` pega os padrões conhecidos, a regra pega o resto.
Arquivo vazio commitado passa despercebido por meses.
`);
  ok('README.md (guide on what to write)');
} else info('README.md já existe');

// There used to be a warning here that CLAUDE.md did not exist — one step before 7c
// creates it, and telling you to write in it what belongs to AGENTS.md. It said the
// opposite of the architecture this script builds: the source is AGENTS.md, and CLAUDE.md is a pointer.

// ═══════════════════════════════════════════ 7a. .claude/skills
log('\n\x1b[1m7a. .claude/skills\x1b[0m');
const skDir = path.join(ROOT, '.claude', 'skills');
fsw.mkdirSync(skDir, { recursive: true });
const skReadme = path.join(skDir, 'README.md');
if (!fs.existsSync(skReadme)) {
  fsw.writeFileSync(skReadme, `# Skills deste projeto

Uma pasta por skill, com \`SKILL.md\` dentro:

\`\`\`
.claude/skills/
└── medir-invariante/
    └── SKILL.md
\`\`\`

\`\`\`yaml
---
name: medir-invariante
description: quando invocar — é ISTO que decide se a skill entra em cena
---
\`\`\`

## Skill, agente ou command? O discriminador

|  | Onde o texto carrega | Quem usa |
|---|---|---|
| **Agente** | contexto **próprio e limpo** | spawnado, isolado |
| **Skill** | contexto **atual** | quem invoca |
| **Command** | contexto atual | **tu** dispara |

> **Fato que o subagente precisa saber** → no \`.md\` do agente.
> **Procedimento que 2+ papéis executam, ou que o loop principal executa sem spawnar** → skill.
> **Coisa que tu dispara** → command.

## A pegadinha que muda o desenho

**Subagente nasce com contexto limpo.** Ele não lê \`AGENTS.md\`, não lê \`CLAUDE.md\`,
e não lê skill nenhuma — a menos que tenha a tool \`Skill\` na lista dele.

Consequência: **repetir um fato crítico dentro do \`.md\` de cada agente que precisa dele
não é descuido, é a única forma.** O que não deve ser repetido é *procedimento* — isso
vira skill.

Se quiser que um agente invoque skill, acrescente \`Skill\` ao \`tools:\` dele. Sem isso,
a skill só serve ao loop principal.

## Custo

A **descrição** de toda skill carrega em toda sessão. Três skills de projeto é barato;
trinta vira o problema que a skill deveria resolver.

**Regra:** skill nova só depois do procedimento ter sido executado **duas vezes**.
Antes disso é especulação, e especulação vira contexto morto.

## Portabilidade

O formato \`SKILL.md\` é do Claude Code. O **corpo** (o procedimento em si) é markdown
puro e migra por copiar e colar — igual à persona dos agentes.
`);
  ok('README.md (skill vs. agent vs. command — the discriminator)');
} else info('README.md já existe');


// ═══════════════════════════════════════════ 7b. ENTRY POINT
log('\n\x1b[1m7b. Entry point (/retomar + the canonical note)\x1b[0m');
const cmdDir = path.join(ROOT, '.claude', 'commands');
fsw.mkdirSync(cmdDir, { recursive: true });
const cmdResume = path.join(cmdDir, 'retomar.md');
if (!fs.existsSync(cmdResume)) {
  fsw.writeFileSync(cmdResume, `---
description: Retoma o trabalho a partir do estado corrente registrado — a porta de entrada do projeto
---

Retome o trabalho neste projeto.
${OLD_LAYOUT ? '' : `
Se o resumo de abertura disser \`base desatualizada\`, rode o \`marvin\` neste projeto
(\`npx marvin-kb --no-questions\`; de dentro do clone do Marvin, \`node marvin.mjs --no-questions\`)
ANTES de oferecer as portas, e diga em até 3 linhas o que entrou (agentes/skills do ECC, seções,
carimbo). Não commite por isso à parte: entra no commit da sessão. Nunca push.
`}
1. Leia \`${path.relative(ROOT, DEST).replace(/\\/g, '/')}/onde_paramos.md\` — é a **única**
   porta de entrada, sempre atualizada. Se não existir, leia o \`MEMORY.md\` e diga que a
   nota canônica está faltando.${OLD_LAYOUT ? '' : `
   Ela é uma lista de ponteiros: **siga o link** de cada US ativa e leia o \`Sobre.md\` dela —
   o estado e o Rumo moram lá, não na nota. Não abra o resto da base sem necessidade.`}

2. Confira o estado real antes de confiar no registro: \`git log --oneline -3\` e
   \`git status --short\` nos repositórios que importam. Se o registro disser que algo foi
   corrigido, confirme no código.

3. Me diga, em no máximo 10 linhas:
   - **onde paramos** (uma frase)
   - **o próximo passo** e qual papel do time faz
   - **o que está travado** e por quê
   - se o registro divergir do código, **diga a divergência** — não escolha em silêncio
${OLD_LAYOUT ? '' : `
4. As **duas portas** — em palavras, não em número de US. O hook já imprimiu as ilhas
   (\`marvin --status\` mostra todas): grupos de US refinadas que tocam o mesmo arquivo.
   - **Desenvolver** — a ilha da vez (a que tem US ativa; senão a primeira) e as US dela, em
     ordem. Uma ilha por vez, uma sessão de desenvolvimento por vez: sem branch nem worktree
     por ilha. Ao pegar uma US \`refinada\`: \`estado: ativa\` no Sobre.md e \`marvin --us <caminho>\`
     para o ponteiro na nota. Cada etapa roda no modelo da sua linha do *Time*: delegue ao agente
     da linha com a skill da linha, passando \`model\` e \`effort\` na chamada — isso vale mais que o arquivo
     do papel e que o modelo da sessão. Etapa sem linha com modelo é trava: não executa; registre "refinar: falta
     o modelo por etapa" e proponha o \`/refinar\` dela.
   - **Refinar** — anotações sem US (as linhas ⚪ da nota): \`/refinar\`. Pode correr ao lado de
     um chat de desenvolvimento — escreve em arquivos diferentes.
   Pergunte: **"qual? (1 ou 2)"**.
`}
Não comece a trabalhar. Espere eu confirmar por onde ir.

$ARGUMENTS

---

## Ao fechar — quando sugerir um chat novo

Contexto acumulado custa em **toda** requisição, não só uma vez. Conversa longa que já
mudou de assunto carrega peso morto no resto da sessão inteira.

**Sugira um chat novo quando as três forem verdade:**

1. O assunto mudou — outra tarefa, outro subsistema, outro projeto
2. A sessão já está longa
3. **O estado está registrado** em \`onde_paramos.md\` — sem isso, o chat novo começa cego

**NÃO sugira quando:** o trabalho novo depende de algo descoberto agora e **ainda não
escrito**; está no meio de algo (correção feita, falta validar); a sessão é curta — recomeçar
custa mais do que continuar, porque o contexto fixo recarrega inteiro.

**A regra que fecha:** registrar **antes** de sugerir. Ao sugerir, diga **o que já está salvo**
e **qual seria a primeira frase** do chat novo.
`);
  ok('.claude/commands/retomar.md  → type /retomar in a new chat');
} else info('/retomar already exists');

// /us and /fechar: the two missing triggers. The "before any US" rule and the close-session
// rule existed as text; text depends on someone remembering. A command fires.
// /us calls `marvin --us`, which creates the Sobre.md chain and the pointer — the agent
// only fills what takes judgment. /fechar is the pair of /retomar. Graph layout only.
if (!OLD_LAYOUT) {
  const relDocs = path.relative(ROOT, DOCS).replace(/\\/g, '/');   // 7c declares its own later
  const cmdUs = path.join(cmdDir, 'us.md');
  if (!fs.existsSync(cmdUs)) {
    fsw.writeFileSync(cmdUs, `---
description: Abre uma US — cria o Sobre.md, aponta na nota, e faz a passada de mapear, time e skills
---

Abra a US **$ARGUMENTS** neste projeto. O caminho é \`Novos|Manutencao/<Epic>/<Feature>/<US-nome>\`;
se eu passei só o nome, pergunte em qual Epic e Feature ela entra (liste os que existem em
\`${relDocs}/Planejamento/\`) antes de criar qualquer coisa.

1. Rode \`marvin --us <caminho>\`. Ele cria a cadeia de \`Sobre.md\` que faltar e põe a linha em
   \`${path.relative(ROOT, DEST).replace(/\\/g, '/')}/onde_paramos.md\`. Se \`marvin\` não estiver no PATH:
   \`npx marvin-kb --us <caminho>\`.

2. A passada que a regra pede — está em \`${relDocs}/Planejamento/README.md\`, leia antes:
   - **Mapear** o que a US toca: fluxo, arquitetura, código. Fluxo que ainda não tem nota em
     \`${relDocs}/Contexto/Fluxos/\` ganha uma agora. Preencha *Fluxos ligados* e *Código tocado*
     (crase com o caminho, e a função depois de um traço — é o que liga a US ao grafo).
   - **Propor o time** desta US, a partir da base do \`AGENTS.md\`: só os papéis que ela usa,
     mais a camada da atividade (design, dba, sec, infra) se ela pede. Escreva em *Time* como
     a tabela \`| etapa | papel | modelo · esforço | motivo | estado |\`, uma linha por etapa: para cada etapa, o refino escolhe o agente, a skill (se houver), o modelo e o esforço
     — o menor custo que entrega o mesmo resultado (\`agente · skill\` na coluna papel); modelo e esforço
     partem do glossário (\`${relDocs}/${TEAM_GUIDE}\`), no degrau mais barato que serve; subir exige
     motivo; quem decide (\`tl\`/\`po\`) não é quem executa. Etapa sem modelo trava a execução.
   - **Propor skills**: procedimento que a US vai repetir vai em *Skills* como proposta.
   - **Precisa de agente ou skill que o projeto não tem? Procure primeiro no ECC** (\`<ecc>/agents\`,
     \`<ecc>/skills\`; \`<ecc>\` = \`~/.claude/plugins/marketplaces/ecc\`) e instale só aquele, copiando o
     arquivo (receita no glossário \`${relDocs}/${TEAM_GUIDE}\`); depois ajuste \`model\`/\`effort\` pela tabela.
     Só escreva do zero se o ECC não tiver.
   - **Agente do ECC entra quando a etapa casa com o verbo dele**: teste-primeiro → \`tdd-guide\`; erro de
     build → \`*-build-resolver\`; segurança (\`sec\`) → \`security-reviewer\`; banco (\`dba\`) →
     \`database-reviewer\`. O casamento vai na linha do *Time*. Agente copiado que não casa com nenhuma etapa
     sai: apague o arquivo e anote o id em \`ecc fora:\` no \`ferramentas.md\`, senão o \`marvin --ecc\` o oferece de novo.
     O \`tl\` lê o diff mesmo depois de um revisor do ECC.
   - **Escolher capacidades**: consulte \`${relDocs}/${AI_GUIDE}\` e o inventário local;
     registre modelo/integração/esforço solicitado e aplicado, sem fornecedor fixo.
   - **Por quê** e **Pronto quando** — se eu não disse, pergunte; não invente.
   - Com o *Código tocado* preenchido, rode \`marvin --us <caminho>\` **de novo**: o grafo escreve a
     seção *Impacto* — quem depende do que a US toca, e que outras US passam por ali.

3. Me mostre o \`Sobre.md\` preenchido e a linha da nota. **Não comece a implementar.**
`);
    ok('.claude/commands/us.md  → /us <caminho> opens a US the right way');
  } else info('/us already exists');

  const cmdClose = path.join(cmdDir, 'fechar.md');
  if (!fs.existsSync(cmdClose)) {
    fsw.writeFileSync(cmdClose, `---
description: Fecha a sessão — registra o Rumo da US, atualiza a nota, confere a árvore, e diz se é hora de um chat novo
---

Feche a sessão. O par do \`/retomar\`: nada do que foi descoberto hoje pode ficar só na conversa.

1. \`git status --short\` e \`git log --oneline -3\`. Arquivo novo sem justificativa → me pergunte.

2. Para cada US que mexemos hoje (as da seção *Em andamento* de
   \`${path.relative(ROOT, DEST).replace(/\\/g, '/')}/onde_paramos.md\`): uma entrada no **Rumo** do \`Sobre.md\`
   dela, datada, com o que se viu e o que se decidiu — e o que foi descartado, se houve. Concluiu
   e foi validada? *Evidência* preenchida, \`estado: concluida\`, linha em \`${relDocs}/Releases/<versao>.md\`,
   e **sai da nota**.

3. Reescreva a linha de cada US na nota: **o próximo passo numa frase**. A nota é lista de
   ponteiros — **não** escreva relato nela; o relato acabou de ir para o Rumo.

4. Armadilha nova que um papel sofreu hoje → o \`.md\` daquele agente em \`.claude/agents/\`,
   acrescentando. Procedimento que rodou pela **segunda** vez → skill.

5. Rode \`marvin --fechar\` — ele cruza o diff com o *Código tocado* das US ativas e acusa o que
   mudou sem dono. Ele confere o diff por repo (a raiz e cada sub-repo em \`repos/\`). Corrija o *Código tocado* (ou abra a US que faltava) e rode \`marvin --us <caminho>\`
   de novo: o *Impacto* é regerado. Depois \`marvin --status\` — se acusar algo, conserte antes de fechar.

6. Diga se é hora de um chat novo — a regra está no rodapé do \`/retomar\` — e, se for, **qual
   seria a primeira frase** dele.

## Passou do pedido

Antes de encerrar, liste o que foi alterado ou criado além do pedido original e o motivo de cada item (se nada passou, diga "nada"). Legado só entra se o dono mandar.

$ARGUMENTS
`);
    ok('.claude/commands/fechar.md  → /fechar closes the session; the pair of /retomar');
  } else info('/fechar already exists');

  // /refinar: between an annotation and a US there was no trigger — the US was born when
  // someone started coding, or never. Refining is a session of its own (tl + po, no code);
  // the US is born `refinada`, in the queue, and --status groups it into an ilha. Ran three
  // times by hand in a real project on the day it was written (US-16).
  const cmdRefine = path.join(cmdDir, 'refinar.md');
  if (!fs.existsSync(cmdRefine)) {
    fsw.writeFileSync(cmdRefine, `---
description: Sessão de refino — eu + tl + po transformam anotações (print, frase, bug) em US refinada, com Pronto quando e Código tocado, na fila; nada de código
---

Sessão de **refino**. Aqui não se implementa: a saída é US com \`estado: refinada\`, na fila.
Entrada: **$ARGUMENTS** (uma anotação, um print, uma linha ⚪ de
\`${path.relative(ROOT, DEST).replace(/\\/g, '/')}/onde_paramos.md\`, ou "tudo que está ⚪").

**Entrada = US que já existe (um id, um caminho, ou "sem modelo") → só a triagem de custo.**
Não refaça *Por quê*, *Pronto quando* nem *Código tocado*: preencha só a tabela do *Time*
(\`| etapa | papel | modelo · esforço | motivo | estado |\`) pelo glossário da equipe, partindo do
degrau mais barato que serve; subir exige motivo. Para cada etapa, o refino escolhe o agente, a skill (se houver),
o modelo e o esforço — o menor custo que entrega o mesmo resultado (\`agente · skill\` na coluna papel). "sem modelo" = as US que o \`marvin --status\`
lista sem modelo por etapa — **em lote, só as da próxima ilha** (refinar a fila inteira de uma
vez gasta mais do que economiza). É trabalho de tabela: faça na sessão, sem \`tl\`+\`po\`, e
confira com \`marvin --status\` que elas saíram da contagem.

1. Leia a nota (as linhas ⚪ e as anotações sem US) e \`marvin --status\` (a fila e as ilhas que
   já existem). Se um chat de desenvolvimento estiver aberto, ele escreve só a linha da US
   dele na nota — você escreve só as suas. **Releia antes de salvar.**
   **Anotação nova** (ainda sem refinar) não vai para um arquivo que cresce: vira uma US com
   \`marvin --us <caminho> --anotada\` — um arquivo por anotação, fora da nota e fora da fila. O índice
   das abertas é o bloco *Anotadas* do \`marvin --status --html\` (o \`--status\` mostra a contagem por Epic).

2. Para cada anotação, o **crivo \`tl\` + \`po\` em paralelo**:
   - \`tl\`: causa com arquivo:linha (ler o código, não chutar) · risco (dado, invariante) ou zero ·
     manutenção ou nova · escopo mínimo e o que NÃO entra · tamanho (1 chat / dividir).
   - \`po\`: o que eu quero, nas minhas palavras · critério de aceite verificável · em que Epic e
     Feature entra (existente ou nova, e por quê) · o que funde com o quê · ordem.
   Onde os dois discordarem, me traga a divergência — não escolha em silêncio.

3. Com os dois pareceres: \`marvin --us <caminho> --refinada\` (a US nasce na fila, fora da nota)
   e preencha o \`Sobre.md\`: **Por quê** · **Pronto quando** · **Não entra** · **Código tocado**
   (o arquivo:linha do \`tl\` é isto — é o que define a ilha) · **Time**. Depois
   \`marvin --us <caminho>\` de novo: o *Impacto* sai do grafo, se houver.
   **A anotação já é uma US \`anotada\`? Não crie outra:** troque \`estado: anotada\` por \`refinada\` no
   **mesmo** \`Sobre.md\` (ela sai do bloco *Anotadas* e da contagem; nada é movido nem apagado). A linha ⚪
   da nota que a originou **sai da nota**, e a origem (de onde veio a anotação) fica no *Rumo* da US.
   O *Time* é a tabela \`| etapa | papel | modelo · esforço | motivo | estado |\`, uma linha por etapa,
   preenchida pelo \`tl\` e pelo \`po\` a partir do glossário (\`${relDocs}/${TEAM_GUIDE}\`): partida no
   degrau mais barato que serve; subir exige motivo; quem decide não é quem executa. Para cada etapa, o refino
   escolhe o agente, a skill (se houver), o modelo e o esforço — o menor custo que entrega o mesmo resultado
   (\`agente · skill\` na coluna papel). É a economia
   decidida aqui — a execução obedece (\`/continuar\`, \`/retomar\`); etapa sem modelo trava.
   **Precisa de agente ou skill que o projeto não tem? Procure primeiro no ECC** (\`<ecc>/agents\`,
   \`<ecc>/skills\`; \`<ecc>\` = \`~/.claude/plugins/marketplaces/ecc\`) e instale só aquele, copiando o
   arquivo (receita no glossário); depois ajuste \`model\`/\`effort\` pela tabela. Só escreva do zero se
   o ECC não tiver. **Agente do ECC entra quando a etapa casa com o verbo dele**: teste-primeiro →
   \`tdd-guide\`; erro de build → \`*-build-resolver\`; segurança (\`sec\`) → \`security-reviewer\`; banco
   (\`dba\`) → \`database-reviewer\`; o casamento vai na linha do *Time*. Copiado que não casa com nenhuma
   etapa sai: apague o arquivo e anote o id em \`ecc fora:\` no \`ferramentas.md\`, senão o \`marvin --ecc\` o
   oferece de novo. O \`tl\` lê o diff mesmo depois de um revisor do ECC.

4. Pergunta que só eu respondo fica na US como \`❓\` — não invente a resposta.

5. Me mostre, em uma tabela: US · ilha (o \`marvin --status\` diz) · o que bloqueia. **Não comece
   a implementar** — desenvolver é outro chat: \`/retomar\` e a porta 1.
`);
    ok('.claude/commands/refinar.md  → /refinar turns an annotation into a refined US, in the queue');
  } else info('/refinar already exists');

  // /continuar: /retomar waits for the human to confirm, so an unattended round had no
  // command — the prompt was retyped by hand, twice in this repo (US-36, US-37). One round =
  // one US, until done or stuck. The budget is NOT written here: it is the owner's, from AGENTS.md.
  const cmdContinue = path.join(cmdDir, 'continuar.md');
  if (!fs.existsSync(cmdContinue)) {
    fsw.writeFileSync(cmdContinue, `---
description: Sessão autônoma — escolhe a próxima US, executa até o "Pronto quando" ou até travar, registra e sai. Uma rodada por chat novo, disparada pelo dono.
---

Continue o roadmap **sem esperar confirmação**. Este é o \`/retomar\` sem o "espere eu confirmar" —
o humano não está olhando e vai validar depois pelo diff e pelo Rumo. Tudo o que você decidir
tem de estar escrito de um jeito que ele entenda **sem abrir a conversa**.

## 1. Escolher

Leia \`${path.relative(ROOT, DEST).replace(/\\/g, '/')}/onde_paramos.md\` e \`git log --oneline -5\`. Anote o custo total que o
\`marvin --status\` mostra agora: é o começo da rodada. Voltando do passo 2 para pegar outra US, confira o custo
de novo: passou do teto do passo 4 → vá direto ao passo 4. Das US em *Em andamento*,
pegue a **primeira que não está em *Travado*** e que tem *Pronto quando* preenchido e
verificável. Sem nenhuma que sirva → escreva na nota "nada elegível para sessão autônoma:
<motivo>" e **pare aqui**. Não abra US nova: abrir US é decisão do humano.

Leia o \`Sobre.md\` dela inteiro — *Por quê*, *Pronto quando*, *Código tocado*, *Time*, *Rumo*.
Se o Rumo tem entrada de sessão autônoma anterior, continue dela.

## 2. Executar — com as travas

Trabalhe **só** dentro do *Código tocado* da US. Arquivo fora dele que precisa mudar → é
dependência (trava abaixo), não licença. **Nunca apague, mova ou renomeie** nada; nunca rode
\`git reset\`, \`git checkout --\`, \`git stash\`, \`rm -rf\`; nunca \`push\`, merge, publish nem tag.
Nunca destruir dado vale dobrado sem ninguém olhando.

**Cada etapa roda no modelo da sua linha do *Time*:** delegue ao agente da linha com a skill da linha,
passando \`model\` e \`effort\` na chamada — isso vale mais que o arquivo do papel e que o modelo da sessão.
Etapa sem linha com modelo é trava: não executa; registre "refinar: falta o modelo por etapa" e
siga para outra US.

**Estado por etapa, ao fechar cada uma — não só no passo 3.** A cota pode acabar no meio e
quem assume (outro executor, a pedido do humano) só tem o *Time* e o *Rumo*. Ao terminar
cada etapa, atualize a coluna \`estado\` da linha dela no *Time* (\`feita\` com a evidência) e, ao começar, marque
\`em andamento\`; o passo 3 é o fechamento, não o único registro.

**Trava = qualquer coisa que o *Pronto quando* não decide.** Escolha de produto, nome de coisa
que aparece para o usuário, dúvida sobre requisito, mudança fora do *Código tocado*, teste que
falha por motivo que você não entende em 2 tentativas. Ao travar:

- **não invente a resposta para não parar** — é a brecha óbvia desta sessão, e é o que o humano
  vai procurar depois;
- registre (passo 3) e volte ao passo 1 para pegar **outra** US, se o teto do passo 4 permitir. Só quando nenhuma sobrar, saia.

O comando de teste do \`AGENTS.md\` antes de dar qualquer coisa por pronta.
**Sem commit.** O humano commita depois de validar; o diff é a evidência dele.

## 3. Registrar — o que o humano lê depois

No **Rumo** do \`Sobre.md\`, uma entrada datada, marcada \`(sessão autônoma)\`, com quatro partes
— didática, porque quem lê não estava aqui:

1. **O que era a atividade**, em duas frases, para quem esqueceu.
2. **O que foi feito** e onde (arquivos, funções).
3. **Decisões tomadas sozinho** e o porquê de cada uma — e o que foi descartado.
4. **Onde parou e por quê**: concluiu (com a evidência do *Pronto quando*), ou travou (a pergunta
   exata que precisa do humano, e o que você faria com cada resposta possível).

Na nota: a linha da US vira o próximo passo numa frase. Travou → linha em *Travado* com a
pergunta. Concluiu → \`estado: concluida\`, mas **não** tira da nota nem escreve Release — isso
é validação, e validação é do humano.

## 4. Sair

Rode \`marvin --status\` e registre no Rumo o custo da rodada (o total agora menos o do passo 1).
**Teto: o que o dono declarou no \`AGENTS.md\`.** Sem teto declarado, uma US por rodada. Passou do
teto → não pegue outra US; saia. Se acusar algo, registre no Rumo e não tente "arrumar" — arrumar fora
da US é trava. Termine com uma linha: \`US <nome>: concluída|travada|nada elegível — <motivo>\`.
É o que o dono lê para decidir se dispara outra rodada.

$ARGUMENTS
`);
    ok('.claude/commands/continuar.md  → /continuar runs one autonomous round: one US, until done or stuck');
  } else info('/continuar already exists');

  // ── Session-start hook. `--status` exits != 0 when the note lies, but only whoever runs
  // it sees — and a real project's note reached 52 KB without anyone running it. Claude
  // Code's SessionStart hook injects the output into the context: the agent cannot ignore it.
  // `--curto` always exits 0 (exit != 0 in a hook becomes a visible error) and costs ~150 tk.
  // `--html` alongside regenerates the dashboard on every session start, silently — that is how it stays fresh.
  // MEDIUM confidence: hook conventions change fast — the warning says to check (invariant 3).
  // An existing settings.json is someone else's: NO merge of the hook — prints the block; only `model` is added later when absent (US-61).
  const settings = path.join(ROOT, '.claude', 'settings.json');
  // The command points to THE SCRIPT THAT SCAFFOLDED, not to `npx marvin-kb`: npx downloads
  // the published version, and a version that does not know `--status` would ignore the
  // flag and run the whole scaffold on every session start. Same choice as 8b's post-commit.
  const hookCommand = fs.existsSync(path.join(ROOT, 'marvin.mjs')) ? 'node marvin.mjs --status --curto --html'
    : 'node "' + process.argv[1].replace(/\\/g, '/') + '" --status --curto --html';
  const hookBlock = { hooks: { SessionStart: [{ matcher: '', hooks: [{ type: 'command', command: hookCommand }] }] } };
  if (!fs.existsSync(settings)) {
    fsw.writeFileSync(settings, JSON.stringify({ model: 'sonnet', ...hookBlock }, null, 2) + '\n');   // US-61: the main session opens on Sonnet
    ok('.claude/settings.json — "model": "sonnet" + SessionStart hook: `' + hookCommand + '` (confidence: medium — check the hook format in the current Claude Code docs)');
  } else {
    let txt = ''; try { txt = fs.readFileSync(settings, 'utf8'); } catch {}
    if (/--status --curto/.test(txt)) info('.claude/settings.json already runs the status hook');
    else {
      warn('.claude/settings.json exists — not merged (it is yours). To get the status at session start, add:');
      JSON.stringify(hookBlock, null, 2).split('\n').forEach(l => info('  ' + l));
    }
  }
}

// US-50: --install runs here, after the hook above. `claude plugin … --scope project` creates
// .claude/settings.json; running it earlier made the hook block see "the human's file" and skip.
// Every command but the last is best-effort (a repeated `marketplace add` must not block the install).
for (const f of PENDING_INSTALL) {
  if (f.global) info(f.nome + ': this install is GLOBAL (user profile), not project scope.');
  f.instalarProjeto.forEach((cmd, i) => {
    const last = i === f.instalarProjeto.length - 1;
    try { exec(cmd, { cwd: ROOT, stdio: 'pipe' }); if (!DRY) ok(f.nome + ': ' + cmd); }
    catch (e) { warn(f.nome + ': `' + cmd + '` failed (' + String(e.message).split('\n').filter(Boolean).pop().trim() + ')' + (last ? ' — install it by hand; continuing.' : ' — trying the next step.')); }
  });
}

// US-60: bring ONLY the agents and skills this project uses from the ECC catalog clone. Hooks, rules and
// commands never come (they cost context in every session). A file that already exists is the human's
// (invariant 2): it is not touched, so the cost matrix only reaches what THIS run installed.
if (ECC) {
  const eccAgents = path.join(ECC_ROOT, 'agents');
  const wantAgents = [...new Set(ECC_PLAN.flatMap(c => c.agents))].filter(id => !ECC_OUT.has(id)),
        wantSkills = [...new Set(ECC_PLAN.flatMap(c => c.skills))].filter(id => !ECC_OUT.has(id));
  // US-63: a skill the instructions cite (`/council`) comes from the catalog when it has it; when it does not, only a warning.
  const cited = citedSkills();
  for (const c of cited) if (c.ecc && !wantSkills.includes(c.id)) wantSkills.push(c.id);
  if (!fs.existsSync(eccAgents)) {
    if (DRY) info('ecc: catalog not on this machine yet — a real run installs it' + (ECC_ALL ? ', then copies ' + wantAgents.length + ' agent(s) and ' + wantSkills.length + ' skill(s)' : ' (on demand: `marvin --ecc <id>` copies items afterwards)'));
    else warn('ecc: catalog not found at ' + ECC_ROOT + ' — ' + (ECC_ALL ? 'agents and skills not installed' : 'nothing to copy on demand yet') + '; add it by hand (claude plugin marketplace add affaan-m/ECC) and rerun');
  } else {
    // US-136: on demand (default) copies nothing; the catalog is ready and the human (or the triage) asks for an item.
    if (!ECC_ALL) {
      info('ecc: catalog ready (on demand) — `marvin --ecc` lists what this project suggests, `marvin --ecc <id>` copies one item');
      for (const c of cited) if (c.ecc) warn('`/' + c.id + '` cited in ' + c.file + ' and the ECC has it — copy it with:  marvin --ecc ' + c.id);
      // US-136C: copies from an earlier install still load in every session. Only information: nothing is removed here,
      // and it stays quiet once every copy is in `ecc fora:` (the human already decided).
      const stay = eccCopies().filter(c => !ECC_OUT.has(c.id));
      if (stay.length) {
        const line = fixedContext().linhas.find(l => /from the ECC/.test(l.nome));
        const na = stay.filter(c => c.kind === 'agent').length, ns = stay.length - na;
        info('ecc: ' + [na ? na + ' agent(s)' : '', ns ? ns + ' skill(s)' : ''].filter(Boolean).join(' / ') + ' copied from the ECC load in every session' + (line ? ' (~' + line.tk + ' tk)' : '') + '; see/remove:  marvin --ecc  /  marvin --ecc --remover <id>');
      }
    }
    for (const id of ECC_ALL ? wantAgents : []) eccPut('agent', id);
    for (const id of ECC_ALL ? wantSkills : []) eccPut('skill', id);
    for (const c of cited) if (!c.ecc) warn('`/' + c.id + '` cited in ' + c.file + ' but there is no such skill in .claude/skills nor in the ECC — create it and record where it came from');
  }
}

// US-61: the main session opens on Sonnet (it rereads the whole context every turn, so its model weighs
// more than any role's). A new settings.json is born with the key (hook block above); an existing one gets
// it only when it has NO `model` and is valid JSON — a `model` already there is the owner's choice.
{
  const cfgPath = path.join(ROOT, '.claude', 'settings.json');
  if (fs.existsSync(cfgPath)) {
    // A BOM (Windows editors write one) is not invalid JSON — JSON.parse just refuses it.
    let cfg = null; try { cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8').replace(/^\uFEFF/, '')); } catch {}
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) warn('.claude/settings.json is not a valid JSON object — "model": "sonnet" not added (add it by hand)');
    else if (cfg.model === undefined) {
      fsw.writeFileSync(cfgPath, JSON.stringify({ ...cfg, model: 'sonnet' }, null, 2) + '\n');
      ok('.claude/settings.json: "model": "sonnet" added (switch with /model when the conversation asks for judgment)');
    } else info('.claude/settings.json already defines model (' + JSON.stringify(cfg.model) + ') — left as is');
  }
}

const whereWeStopped = path.join(DEST, 'onde_paramos.md');
if (fs.existsSync(whereWeStopped)) {
  info('onde_paramos.md already exists');
} else if (!OLD_LAYOUT) {
  // The graph-layout note is pointers only. Each US's state lives in its Sobre.md and
  // only loads when followed — it is the difference between 1 KB and 19 KB per session.
  fsw.writeFileSync(whereWeStopped, `---
name: onde-paramos
aliases: ["onde-paramos", "ONDE PARAMOS"]
description: "ÚNICA porta de entrada. Só ponteiros para as US em andamento — sempre sobrescrita."
tags: [moc, entrada]
metadata:
  type: project
---

# ▶ ONDE PARAMOS

> **Uma linha por US em andamento, com link.** O estado, as decisões e o rumo de cada
> uma moram no \`Sobre.md\` dela — **não aqui**. Esta nota carrega em TODA sessão; o que
> ela aponta só carrega quando é seguido. É assim que a memória fica barata.
>
> - Concluiu e foi validada → entra em \`Releases/<versao>.md\` com a evidência, e **sai daqui**.
> - Duas sessões em paralelo editam **linhas diferentes**; nenhuma reescreve a outra.
> - Criar \`onde_paramos_<data>.md\` **ou uma seção de relato aqui dentro** é o mesmo erro:
>   o histórico já está no \`git log\`, e o porquê já está no Rumo da US.

**Atualizado:** _(data)_

## Em andamento

_(uma por linha — link para o Sobre.md, e o próximo passo numa frase)_
<!-- - [US-12](../Planejamento/Novos/<Epic>/<Feature>/US-12/Sobre.md) — falta o teste do estorno -->

## Travado

_(só o que trava TODAS as US — acesso, ambiente, decisão de fora. O que é de uma US vai no Rumo dela. Se nada, "nada".)_

`);
  ok('onde_paramos.md (pointers only — one line per active US)');
} else {
  fsw.writeFileSync(whereWeStopped, `---
name: onde-paramos
aliases: ["onde-paramos", "ONDE PARAMOS"]
description: "ÚNICA porta de entrada. Estado corrente — sempre sobrescrita, nunca duplicada."
tags: [moc, entrada]
metadata:
  type: project
---

# ▶ ONDE PARAMOS

> **Esta nota é a única porta de entrada.** Sempre este nome, sempre sobrescrita.
> Criar \`onde_paramos_<data>.md\` é **erro**: o histórico já está no \`git log\`.
> Duas portas viram duas verdades, e uma delas fica velha em silêncio.
>
> **E ela é CURTA por desenho:** *onde paramos · o que fazer agora · o que está travado.*
> Nada além dessas três. Ela carrega em TODA sessão, e nota longa é lida na diagonal.
>
> Quando crescer, não resuma — **cada tipo de transbordo tem um destino**:
>
> | O que você ia escrever aqui | Onde ele mora |
> |---|---|
> | armadilha do código, convenção, invariante | \`AGENTS.md\` (é durável, não é estado) |
> | o porquê de uma escolha | \`10_Decisoes/<slug>.md\` |
> | relato do que foi feito | \`git log\` |

**Atualizado:** _(preencher)_

## Estado corrente

_(uma frase: onde paramos)_

## Próximo passo

_(o que fazer, e qual papel do time faz)_

## Travado

_(o que não anda, e por quê — se nada, escreva "nada")_

`);
  ok('onde_paramos.md (skeleton — fill it in at the end of each session)');
}

// ═══════════════════════════════════════════ 7c. SINGLE SOURCE + ADAPTERS
log('\n\x1b[1m7c. Portability — 1 source, N thin adapters\x1b[0m');
const relDocs = path.relative(ROOT, DOCS).replace(/\\/g, '/');
const relMem = path.relative(ROOT, DEST).replace(/\\/g, '/');
const NAME = path.basename(ROOT);

if (invalidTools.length) {
  warn('unknown tool ignored: ' + invalidTools.join(', '));
  info('valid: ' + VALID_TOOLS.join(', '));
}
info('tools: ' + TOOLS.join(', '));

// ── THE SOURCE. All durable content lives here and nowhere else.
const AGENTS = path.join(ROOT, 'AGENTS.md');
if (!fs.existsSync(AGENTS)) {
  fsw.writeFileSync(AGENTS, `# ${NAME}

> **Fonte de verdade deste projeto, independente de ferramenta.**
> Estrutura, invariantes, armadilhas e convenções moram **aqui e em nenhum outro lugar**.
> Os arquivos de cada ferramenta (\`CLAUDE.md\`, \`.cursor/rules/\`, \`CONVENTIONS.md\`…)
> são **ponteiros** — não copiam conteúdo. Conteúdo repetido em dois lugares vira duas
> verdades, e uma envelhece em silêncio.
>
> Estado corrente e próximo passo **não moram aqui** — ficam em
> [\`${relMem}/onde_paramos.md\`](${relMem}/onde_paramos.md), sempre sobrescrita.
> Documento durável misturado com estado corrente é como um projeto passa semanas
> afirmando o que já não é verdade.

## O que é este projeto

_(uma frase — o que faz e para quem)_

## Estrutura real

_(tabela: diretório → stack → o que é. Marque diretório vazio como vazio —
agente criado para pasta sem código inventa arquitetura.)_

## Invariantes

_(o que NUNCA pode quebrar. Se manipula dinheiro, dado de usuário ou integração
externa, escreva a regra de conservação aqui. Sem isso nenhum agente — nem humano —
consegue julgar se uma mudança é segura.)_

## Armadilhas do codebase

_(o que já mordeu: campo que parece uma coisa e é outra, valor derivado que parece
persistido, efeito colateral não óbvio, UI que promete o que o código não faz)_

${COMMANDS_BLOCK}## Convenções

- _(idioma do código / comentário / commit)_
- _(limite de tamanho de arquivo)_
${TEST_BUILD_LINE}- Nunca commitar secret, \`.env\` ou credencial
- **Nada de arquivo que ninguém pediu.** Antes de fechar: \`git status --short\` e uma
  justificativa por arquivo novo — sem justificativa, apaga.

## O time

| Papel | Dono de | Precisa de |
|---|---|---|
| _(preencher)_ | | julgamento / implementação / recuperação |

A coluna **"precisa de"** descreve a responsabilidade. O modelo e o esforço dependem
da capacidade exigida em cada etapa, do risco e dos acessos disponíveis; consulte
o guia de IA abaixo. Não fixar um degrau por papel nem escolher marca pelo plugin.

Na primeira rodada com a LLM depois de instalar, ela só **propõe** o time e as skills, a
partir do glossário da equipe (\`${relDocs}/${TEAM_GUIDE}\`) e do código: só papel ligado a
fronteira detectada no código (stack, schema, CI), nunca o catálogo inteiro. A proposta fica registrada; o arquivo nasce quando
houver armadilha concreta (agente) ou na segunda execução (skill).

Regra: mudança que toque um invariante passa pelo papel de revisão **antes** de fechar.
Relatório verde de agente não substitui ler o diff.

## Disponibilidade de IA

Antes de escolher modelo/esforço por atividade, consulte
[\`${relDocs}/${AI_GUIDE}\`](${relDocs}/${AI_GUIDE}) e seu inventário local.
Declare acessos uma vez no onboarding; reconfirme antes de executar. Papel/skill não
fixam fornecedor; uma opção pode cobrir vários papéis. Sem integração, informe o limite.

## Conhecimento e memória

\`${relDocs}/\` é a base de conhecimento — markdown puro, arquivo real${OLD_LAYOUT ? '' : ', **organizada como grafo**'}.
**Legível por qualquer ferramenta**, e por nenhuma também: é só uma pasta com \`.md\` dentro.
${OLD_LAYOUT ? `
- \`${relMem}/onde_paramos.md\` — a única porta de entrada
- \`${relDocs}/00_Fontes_Externas.md\` — o que vive fora deste repositório
- \`${relDocs}/10_Decisoes/<slug>.md\` — **por que** escolhemos cada coisa (ver o README de lá)

**A nota é curta; a decisão é imutável.** O \`onde_paramos.md\` responde *onde estamos agora* e é
sobrescrito. Quando você escrever o *porquê* de uma escolha dentro dele, ele começou a virar
changelog — e ele carrega em toda sessão. O porquê vai para \`10_Decisoes/\`; o relato do que foi
feito já está no \`git log\`.
` : `
- \`${relDocs}/Contexto/Sobre.md\` — o nó raiz: o que o projeto é, e a tabela de como a base é organizada
- \`${relDocs}/Planejamento/\` — Epic → Feature → US, cada um com \`Sobre.md\`; decisão mora no nó que a tomou
- \`${relMem}/onde_paramos.md\` — as US **em andamento**; só ponteiros; sobrescrito
- \`${relDocs}/ferramentas.md\` — quais ferramentas opcionais ESTE projeto usa (graphify…) e o que cada uma alcança

**A nota aponta; o nó guarda.** O \`onde_paramos.md\` carrega em toda sessão, por isso é uma
lista de links — o estado, as decisões e o Rumo de cada US moram no \`Sobre.md\` dela e só
carregam quando são seguidos. O relato do que foi feito já está no \`git log\`.
**Ligação é link markdown** — é o que vira aresta no grafo (\`marvin --graphify\`). Menção em prosa não conta.
`}
**Quando registrar: no commit.** É o momento em que uma unidade de trabalho fecha, e é o
gatilho que faz a regra ser lembrada em vez de decorada. Sem gatilho, "sempre atualizar a
memória" não dispara nunca — ou dispara sempre, que é pior.

- Commit que muda o **estado** do projeto — decisão tomada, subsistema novo, armadilha
  descoberta, algo que travou — pede uma passada ${OLD_LAYOUT ? 'no \`onde_paramos.md\`' : 'no \`Sobre.md\` da US (e na nota, se uma US abriu ou fechou)'} **antes**.
- Commit de typo, formatação ou renomeação não pede nada.
- A nota é **sobrescrita**, não acrescentada: o histórico é o \`git log\`. Criar
  \`onde_paramos_<data>.md\` **ou uma seção de relato dentro dela** é o mesmo erro.

## Antes de qualquer US

**Nenhuma US começa sem a passada de \`${relDocs}/Planejamento/README.md\`:** mapear o que a
atividade toca, propor o time dela em camadas (\`tl\`, \`po\` · \`dev-front\`, \`dev-back\`, \`qa\` ·
\`scout\`, mais a camada da atividade), propor as skills que ela vai repetir. A regra inteira
mora lá porque é lá que ela dispara — aqui só o lembrete. A triagem do \`tl\` com o \`po\`
(quem toca, agentes e skills, esforço e modelo) é registrada em *Time*/*Skills* da US.

${PONYTAIL || PLAYWRIGHT || IMPECCABLE || WATCH ? `## Ferramentas

` : ''}${PONYTAIL ? `**Ponytail** (confiança **baixa** — plugin instalado e README lido, não medido): escada de
simplicidade que faz o agente parar no primeiro degrau que resolve (não existir → reutilizar →
stdlib → …). Vale para quem **implementa**. Ele **não substitui**: os invariantes deste arquivo,
o \`tl\` lendo diff, o \`po\` questionando requisito, nem a suíte de testes — o "um check" dele
é o piso, não o teto. Quais papéis o carregam: \`.claude/agents/README.md\`. Ativo nesta máquina
= \`~/.claude/.ponytail-active\`; instalado sem ativo não faz nada.

` : ''}${PLAYWRIGHT ? `**Playwright CLI** (confiança **baixa** — registrado em \`${RECORD_REL}\`, não medido aqui):
é a evidência do \`qa\` para tela. **US que toca tela só fecha com evidência do Playwright** —
o roteiro do fluxo percorrido (passos e dados usados) e o screenshot ou o snapshot
(\`playwright-cli snapshot\`), anexados ou referenciados na evidência da US. "O teste passou"
sem navegador não prova que o botão funciona: narração não é prova. Cobre **web/PWA**; app
mobile nativo (React Native, Expo, Flutter) **não** é coberto e fica sem ferramenta de
evidência até o projeto escolher uma. Instalar o Playwright CLI é de cada máquina; o
\`marvin\` não instala nem confere.

` : ''}${IMPECCABLE ? `**Impeccable** (confiança **baixa** — registrado em \`${RECORD_REL}\`, não medido aqui): kit de
design e front que o dono instala; o \`marvin\` só detecta e registra, não instala nem copia.
Ficam **fora** o modo *live* e o *Apply*. \`PRODUCT.md\` e \`DESIGN.md\` são do humano: o \`marvin\`
não os escreve nem os confere. Este arquivo não manda nenhum agente usá-lo.

` : ''}${WATCH ? `**watch** (só Claude Code; confiança **baixa** — registrado em \`${RECORD_REL}\`, não medido aqui):
para analisar vídeo use o \`watch\`; a ordem dos motores está em \`${RECORD_REL}\`.

` : ''}## Higiene de sessão

Contexto acumulado custa em **toda** requisição. Quando sugerir um chat novo, e o que dizer
ao sugerir, está no rodapé de \`/retomar\` (\`.claude/commands/retomar.md\`) — é o comando que
abre a sessão, então é onde a regra de fechar mora. **A regra que fecha:** registrar antes de sugerir.

`);
  ok('AGENTS.md — the source (fill it in; it is the only place with content)');
} else info('AGENTS.md already exists');

// ── THE ADAPTERS. Each points to the source; none carries content of its own.
const POINTER = `A fonte de verdade deste projeto é **[AGENTS.md](AGENTS.md)** — estrutura, invariantes,
armadilhas e convenções estão lá. **Leia AGENTS.md antes de qualquer coisa.**
Este arquivo não duplica nada: só acrescenta o que é específico desta ferramenta.

Estado corrente e próximo passo: \`${relMem}/onde_paramos.md\`.`;

const CONVENTION_NOTICE = (tool) => `<!-- ATENÇÃO: a convenção de arquivo do ${tool} pode ter mudado desde 31/07/2026.
     Confira na documentação atual se este caminho ainda é lido. Adaptador que não
     carrega falha em silêncio — pior que adaptador ausente. -->`;

const adapters = {
  claude: {
    arquivo: 'CLAUDE.md',
    confianca: 'alta',
    conteudo: () => `# ${NAME} — Claude Code

@AGENTS.md

> ${POINTER.split('\n').join('\n> ')}

## Onde parou

\`/retomar\` num chat novo — lê \`${relMem}/onde_paramos.md\` e confere contra o \`git log\`
antes de acreditar no que está escrito.

## Modelo por atividade

Papéis e skills não fixam fornecedor/modelo. Consulte \`${relDocs}/${AI_GUIDE}\`,
confira acesso e integração nesta sessão e registre esforço solicitado/aplicado na US.
O frontmatter de \`.claude/agents/*.md\` usa controles próprios do Claude Code;
suporte em outra API/CLI não prova execução aqui. Plugin instalado não fixa o revisor.
A escolha visa o mesmo resultado com o menor gasto; o degrau sobe só com motivo
registrado no Time da US. Se o \`tl\` já decidiu, quem executa não precisa do modelo do \`tl\`.

## Memória

\`~/.claude/projects/${ROOT.replace(/[:\\/]/g, '-')}/memory\` é uma **junction** para
\`${relMem}/\`. O Claude escreve no caminho padrão e os arquivos nascem no repositório.

⚠️ Abra sempre de \`${ROOT}\` — a memória é derivada do caminho. De um subdiretório, cai
numa memória diferente e vazia, sem aviso.

⚠️ **Mover ou renomear a pasta do projeto quebra essa junction em silêncio.** Ela continua
apontando para o caminho antigo, e no caminho novo o Claude Code cria um diretório vazio de
verdade: o agente escreve memória e nada daquilo chega ao repositório. As notas antigas
seguem intactas em \`${relMem}/\` — o que quebrou foi só o link.

\`\`\`bash
marvin --check   # diagnostica e sai != 0 se estiver quebrada; não escreve nada
marvin           # conserta: remove o diretório vazio e recria a junction
\`\`\`
${GRAPHIFY ? `
## Grafo de código

\`graphify-out/graph.json\` existe e é **derivado** — pode estar velho. **Não há hook
instalado, de propósito:** o hook do graphify responde \`MANDATORY\` a cada Read e Grep
sobre um grafo que ele não garante fresco.

- \`graphify query "<pergunta>"\` para pergunta **estrutural** — o que chama o quê,
  hierarquia de tipo, dependência entre pacotes. É onde ele ganha do Grep.
- Para **localizar** arquivo ou símbolo, Grep/Glob é mais barato.
- Ele **não avisa quando está velho**. Depois de mexer no código, atualize antes de
  confiar numa resposta — ou leia o arquivo direto, que sempre é a verdade:
  \`\`\`bash
  ${SUBREPOS.length ? 'marvin --graphify --graphify-rebuild   # monorepo: refaz o ciclo inteiro'
                    : 'graphify update .'}
  \`\`\`${SUBREPOS.length ? `
- **Este projeto é um monorepo.** ${SUBREPOS.length} sub-repositório(s) estão no \`.gitignore\` da raiz
  e foram indexados separadamente: ${SUBREPOS.join(', ')}. **Não rode \`graphify update .\`** —
  ele re-extrai só a raiz e joga fora todos eles, deixando um grafo sem o código dentro.` : ''}
- \`graphify-out/GRAPH_REPORT.md\` e \`graph.html\` existem. As comunidades se chamam
  \`Community N\` porque nomeá-las exige LLM — isso é esperado, não é falha.
` : ''}`,
  },
  codex: {
    arquivo: null, // Codex reads AGENTS.md directly — needs no adapter
    confianca: 'alta',
    nota: 'reads AGENTS.md natively — no adapter needed',
  },
  opencode: {
    arquivo: null,
    confianca: 'alta',
    nota: 'reads AGENTS.md natively — no adapter needed',
  },
  // GitHub Copilot. Path checked against the official docs on 03/08/2026:
  // the repository-wide instruction is `.github/copilot-instructions.md`.
  // Its agent also reads `AGENTS.md` anywhere in the repository — but chat and
  // completion do not, which is why the pointer is generated anyway.
  copilot: {
    arquivo: '.github/copilot-instructions.md',
    confianca: 'alta',
    conteudo: () => `# ${NAME}

${POINTER}

<!-- Repository-wide instructions: GitHub Copilot reads this file automatically.
     Copilot's agent also reads AGENTS.md anywhere in the repo; chat and code
     completion do not, which is why this pointer exists. -->
`,
  },
  cursor: {
    arquivo: '.cursor/rules/projeto.mdc',
    confianca: 'média',
    conteudo: () => `---
description: Contexto do projeto ${NAME}
alwaysApply: true
---
${CONVENTION_NOTICE('Cursor')}

${POINTER}
`,
  },
  aider: {
    arquivo: 'CONVENTIONS.md',
    confianca: 'média',
    conteudo: () => `${CONVENTION_NOTICE('Aider')}
<!-- O Aider não lê este arquivo automaticamente: rode com --read CONVENTIONS.md
     ou registre em .aider.conf.yml -->

# Convenções — ${NAME}

${POINTER}
`,
  },
  zed: {
    arquivo: 'AGENT.md',
    confianca: 'baixa',
    conteudo: () => `${CONVENTION_NOTICE('Zed')}
<!-- O Zed usa AGENT.md (singular) e/ou .rules. Se este não carregar, tente .rules -->

# ${NAME}

${POINTER}
`,
  },
};

for (const f of TOOLS) {
  const a = adapters[f];
  if (!a) continue;
  if (!a.arquivo) { ok(f.padEnd(9) + '— ' + a.nota); continue; }
  const destination = path.join(ROOT, a.arquivo);
  if (fs.existsSync(destination)) {
    const txt = fs.readFileSync(destination, 'utf8');
    if (!/AGENTS\.md/i.test(txt)) warn(f.padEnd(9) + '— ' + a.arquivo + ' exists but does NOT point to AGENTS.md');
    else info(f.padEnd(9) + '— ' + a.arquivo + ' already exists and points correctly');
    continue;
  }
  fsw.mkdirSync(path.dirname(destination), { recursive: true });
  fsw.writeFileSync(destination, a.conteudo());
  const seal = a.confianca === 'alta' ? '' : '  ⚠ ' + a.confianca + ' confidence — verify the convention';
  ok(f.padEnd(9) + '— ' + a.arquivo + seal);
}

const notChosen = VALID_TOOLS.filter(f => !TOOLS.includes(f));
if (notChosen.length) {
  info('not generated: ' + notChosen.join(', '));
  info('to add later:  --tools=' + [...TOOLS, notChosen[0]].join(','));
}

// ═══════════════════════════════════════════ 8. GIT
if (!NO_GIT) {
  log('\n\x1b[1m8. Git\x1b[0m');
  const isRepo = fs.existsSync(path.join(ROOT, '.git'));
  if (!isRepo) { exec('git init -q', { cwd: ROOT }); ok('git init'); }
  else info('already a repository');

  const gi = path.join(ROOT, '.gitignore');
  if (!fs.existsSync(gi)) {
    const subRepos = fs.readdirSync(ROOT, { withFileTypes: true })
      .filter(e => e.isDirectory() && fs.existsSync(path.join(ROOT, e.name, '.git')))
      .map(e => e.name + '/');
    fsw.writeFileSync(gi, [
      ...(subRepos.length ? ['# sub-repositórios (versionados por conta própria)', ...subRepos, ''] : []),
      '# dependências e build', 'node_modules/', 'dist/', 'build/', '__pycache__/', '*.pyc', '',
      '# segredos e dados — NUNCA', '**/credentials/', '**/data/', '.env', '.env.*', '*.pem', '*.key', '',
      '# artefatos de ferramenta de orquestração', '.swarm/', '.claude-flow/', '.hive-mind/',
      '*.rvf', '*.rvf.lock', 'ruvector.db', '.claude/settings.local.json', '',
      ...(tracks('grafo') ? [] : [
        '# grafo de código: DERIVADO. Versionar artefato derivado é como ele fica velho',
        '# em silêncio e passa a mentir com a autoridade de quem foi commitado.',
        'graphify-out/', '']),
      '# lixo — shell mal-formado, temporários, locks',
      '*.log', '*.tmp', '*.temp', '*.bak', '*.orig', '*.rej', '*.swp', '~$*',
      'nul', 'NUL', 'Thumbs.db', '.DS_Store', '',
      '# tarball do npm pack', '*.tgz', '',
    ].join('\n'));
    ok('.gitignore' + (subRepos.length ? ` (${subRepos.length} sub-repos ignored)` : ''));
  } else info('.gitignore already exists — check by hand that it covers secrets and sub-repos');

  warn('memory enters git from now on. Keep the repo PRIVATE, always.');

  try {
    const tracked = execSync('git ls-files --full-name', { cwd: ROOT, encoding: 'utf8' })
      .split('\n').filter(f => f && !f.includes('/'));
    const trackedEmpty = tracked.filter(f => {
      try { return fs.statSync(path.join(ROOT, f)).size === 0; } catch { return false; }
    });
    if (trackedEmpty.length) {
      warn(trackedEmpty.length + ' EMPTY file(s) tracked in the root — probably committed junk:');
      trackedEmpty.forEach(f => info('  ' + JSON.stringify(f)));
      info('  to drop them from the index without deleting from disk:');
      info('    git rm --cached -- ' + trackedEmpty.map(f => JSON.stringify(f)).join(' '));
    } else ok('no empty files tracked in the root');
  } catch {}
}

// ═══════════════════════════════════════════ 8b. CODE GRAPH (only with --graphify)
//
// Why query only, no hook:
//
// The graph is a DERIVED artifact. Measured on 02/08/2026 on a repo of 195 Python
// files: without a rebuild, `graphify query` returns a deleted function with file, line
// and the [EXTRACTED] tag — its highest-confidence one — while hiding the code that is
// there. `graphify claude install` adds a PreToolUse that answers
// "MANDATORY: you MUST run graphify before reading" on every Read and Grep, and its
// freshness check looks only at the mtime of the TARGET FILE: it relaxes on the file you
// just edited and hardens on everything else, including Grep, which is how you would
// discover the change. That is invariant 3 backwards — an adapter that fails silently.
//
// So: build the graph, ignore it in git, and compare the mtime against the WHOLE TREE
// to tell the human when it is stale. A warning, never an order.
//
// Gain measured on the same repo: 9.3× by the author's benchmark (not the advertised
// 71×), and that 9.3× is against "read the whole repository". Against a targeted Grep
// the graph only wins on STRUCTURAL questions; to locate a file it is more expensive.
if (GRAPHIFY) {
  log('\n\x1b[1m8b. Code graph (--graphify)\x1b[0m');

  let version = null;
  try {
    version = execSync('graphify --version', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {}

  const OUT_DIR = path.join(ROOT, 'graphify-out');
  const GRAPH = path.join(OUT_DIR, 'graph.json');

  // No graphify on PATH but a graph already built (CI, another machine): the docs side
  // can still be appended — it is just JSON. Only the code extraction needs the binary.
  if (!version && !fs.existsSync(GRAPH)) {
    warn('graphify not found on PATH — step skipped, nothing else changed');
    info('install it in isolation (no need to go global):');
    info('  uv tool install graphifyy    ·    pipx install graphifyy');
    info('then run again with --graphify');
  } else {
    if (version) info(version);
    else warn('graphify not found on PATH — using the existing graph.json; code will not be re-extracted');

    // An existing .gitignore is not rewritten by step 8 — the line is guaranteed here.
    const gi2 = path.join(ROOT, '.gitignore');
    if (fs.existsSync(gi2)) {
      const txt = fs.readFileSync(gi2, 'utf8');
      const listed = /^graphify-out\/?\s*$/m.test(txt);
      if (tracks('grafo')) {   // US-21: the owner versions it — never add the line, never remove it either
        if (listed) warn('graphify-out/ is in .gitignore but you chose to version it — remove the line');
      } else if (!listed) {
        fsw.appendFileSync(gi2, (txt.endsWith('\n') ? '' : '\n') +
          '\n# grafo de código: DERIVADO, não versionar\ngraphify-out/\n');
        ok('graphify-out/ added to .gitignore' + (trackAssumed('grafo') ? ' (no `versiona:` choice recorded — assumed `não`; --track=grafo to version it)' : ''));
      } else info('graphify-out/ is already in .gitignore');
    }

    const subRepos = SUBREPOS;   // detected at the top: step 7 needs it too
    const countNodes = (g) => {
      try { return (JSON.parse(fs.readFileSync(g, 'utf8')).nodes || []).length; } catch { return 0; }
    };

    // Idempotence: an existing graph is not rebuilt. A rebuild is the human's decision.
    let built = false;
    if (!version) {
      /* no binary: nothing to extract */
    } else if (fs.existsSync(GRAPH) && !GRAPHIFY_REBUILD) {
      info('graph.json already exists — not rebuilding (running twice must not overwrite)');
      info('to rebuild after code changes:  marvin --graphify --graphify-rebuild');
    } else {
      // `.agents/` mirrors `.claude/` (same skills, ~2.8k duplicate nodes). The script's
      // IGNORE never reaches `graphify extract`; `.graphifyignore` is what it reads.
      const gfi = path.join(ROOT, '.graphifyignore');
      if (!fs.existsSync(gfi) && fs.existsSync(path.join(ROOT, '.agents'))) {
        fsw.writeFileSync(gfi, '# espelho de .claude/ — duplica o grafo sem acrescentar código\n.agents/\n');
        ok('.graphifyignore written (.agents/ stays out of the extraction)');
      }
      if (subRepos.length) {
        info(subRepos.length + ' gitignored sub-repo(s) — the root scan would MISS these,');
        info('so each one is indexed on its own and merged at the end:');
        subRepos.forEach(s => info('  ' + s));
      }
      // --code-only: local AST only. Without it, it demands a paid LLM key for the .md files.
      try {
        const parts = [];
        if (!subRepos.length) {
          exec('graphify . --code-only --no-viz', { cwd: ROOT, stdio: 'inherit' });
        } else {
          // Each extraction's output lands inside graphify-out/, which is already in
          // .gitignore. Writing inside the sub-repo would dirty someone else's repository —
          // none of them has `graphify` in its own .gitignore.
          for (const target of ['.', ...subRepos]) {
            const name = target === '.' ? '_root' : target.replace(/\//g, '__');
            const destination = path.join(OUT_DIR, 'repos', name);
            // try PER SUB-REPO, not around the loop: `graphify extract` exits != 0
            // when the target produces no node at all — a still-empty sub-repo (only
            // LICENSE and README, every monorepo's placeholder) is a common case, and
            // it took the whole build down with it: no merge, no backup.
            try {
              exec('graphify extract "' + path.join(ROOT, target) + '" --code-only --out "' + destination + '"',
                   { cwd: ROOT, stdio: 'inherit' });
            } catch {}
            const g = path.join(destination, 'graphify-out', 'graph.json');
            if (DRY || fs.existsSync(g)) parts.push(g);
            else warn(name + ' produced no nodes — left out of the merge');
          }
          // Invariant 1: the previous graph is not deleted, it becomes .bak, and both
          // counts go to the screen. Here FEWER nodes is legitimate — the scope changed —
          // so the right thing is to show the number, not abort as in the migration.
          if (!DRY && fs.existsSync(GRAPH)) {
            fsw.copyFileSync(GRAPH, path.join(OUT_DIR, 'graph.bak.json'));
            info('previous graph kept as graphify-out/graph.bak.json (' + countNodes(GRAPH) + ' nodes)');
          }
          if (parts.length > 1) {
            exec('graphify merge-graphs ' + parts.map(p => '"' + p + '"').join(' ') +
                 ' --out "' + GRAPH + '"', { cwd: ROOT, stdio: 'inherit' });
          } else if (parts.length === 1) {
            fsw.copyFileSync(parts[0], GRAPH);   // merge-graphs requires two
          }
        }
        if (!DRY) {
          if (fs.existsSync(GRAPH)) { ok('graph built — ' + countNodes(GRAPH) + ' nodes in graphify-out/'); built = true; }
          else err('no graph was produced');
        } else built = true;
      } catch {
        err('the graph build failed — nothing else changed');
      }

    }

    // ── Report and HTML. `extract` stops at graph.json ON PURPOSE: the report and the
    // community names are a separate step, which is why so many people think the
    // install broke when they cannot find the graph.html the graphify README shows.
    // Without --graphify-label it runs --no-label: deterministic, free, no key — the
    // html comes out the same, just with "Community 0/1/2" as names.
    // Runs BEFORE the docs side, and only when the code was just extracted: cluster-only
    // rebuilds the graph from the CODE extraction (it knows nothing of the doc nodes) and
    // graphify refuses to overwrite a graph.json with a smaller one — so run after the
    // append it always failed and the html never updated. The html comes from the code;
    // a docs-only change needs no report.
    if (version && built && (DRY || fs.existsSync(GRAPH))) {
      let mode = '--no-label';
      if (GRAPHIFY_LABEL) {
        let hasClaude = false;
        try { execSync('claude --version', { stdio: 'ignore' }); hasClaude = true; } catch {}
        if (hasClaude) mode = '--backend claude-cli';
        else warn('--graphify-label ignored: no `claude` on PATH — using --no-label');
      }
      try {
        exec('graphify cluster-only . ' + mode, { cwd: ROOT, stdio: 'inherit' });
        ok('GRAPH_REPORT.md and graph.html written — open the html in any browser');
      } catch {
        warn('the report step failed — graph.json is fine, only the html is missing');
      }
    }

    // ── The docs side: the knowledge base enters the SAME graph, generated HERE.
    //
    // Measured on 10/09/2026 before deciding: graphify only indexes `.md` through an LLM —
    // 93 K tokens for three sample files, non-deterministic, and the doc→code edge was
    // DISCARDED by itself ("out-of-scope"). And `merge-graphs` prefixes ids per
    // repository, which breaks any cross edge. So Marvin writes the doc nodes and the
    // edges by regex and appends them straight into graph.json: zero LLM, zero cost, the
    // same result every run. It is what makes `path`, `affected` and `query` answer
    // "which US touches this function" in both directions.
    //
    // Edge rules, all read from the markdown:
    //   [x](path.md) relative                    → references  (doc → doc)
    //   [x](../../src/a.js) relative to code     → touches     (doc → file)
    //   `pai:` in the frontmatter                → child_of
    //   backtick in "## Código tocado":  `src/a.js`           → touches (file)
    //                                    `src/a.js` — `fn`    → touches (function)
    // Code blocks and HTML comments are ignored: the READMEs carry the format as an
    // example, and an example is not an edge.
    //
    // Idempotent: everything this block writes carries `_origin: 'marvin'`, and is removed
    // and regenerated every run. A code node that does not exist in the graph becomes a
    // WARNING, never a ghost node — a renamed function is exactly what the ruler should flag.
    mergeDocs(GRAPH, subRepos);

    // ── Freshness: the check graphify's hook lacks — the whole tree, not 1 file.
    if (fs.existsSync(GRAPH)) {
      const CODE_EXT = /\.(js|mjs|cjs|jsx|ts|tsx|py|go|rs|java|kt|rb|php|cs|c|h|cpp|hpp|swift|scala|ex|exs|lua|sh)$/i;
      const graphTs = fs.statSync(GRAPH).mtimeMs;
      const newer = [];
      (function walkSources(dir, depth = 0) {
        if (depth > 8) return;
        let entries; try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const e of entries) {
          if (IGNORE.has(e.name) || e.name === 'graphify-out' || e.name.startsWith('.')) continue;
          const p = path.join(dir, e.name);
          if (e.isDirectory()) { walkSources(p, depth + 1); continue; }
          if (!CODE_EXT.test(e.name)) continue;
          try { if (fs.statSync(p).mtimeMs > graphTs) newer.push(path.relative(ROOT, p)); } catch {}
        }
      })(ROOT);

      if (newer.length) {
        warn(newer.length + ' source file(s) newer than the graph — it is STALE');
        newer.slice(0, 5).forEach(f => info('  ' + f));
        if (newer.length > 5) info('  … e mais ' + (newer.length - 5));
        // In a monorepo `graphify update .` re-extracts ONLY the root and throws away the
        // sub-repos — the right command is to redo the whole cycle.
        info(subRepos.length ? 'refresh with:  marvin --graphify --graphify-rebuild'
                             : 'refresh with:  graphify update .');
      } else ok('graph is newer than all source — it is fresh');
    }

    // ── post-commit: the graph refreshes itself after the commit (US-80: by default; `--no-graph-hook`
    // or the recorded `hook do grafo: desligado` turns it off; `--graphify-git-hook` forces it).
    // It is NOT `graphify hook install`. That one rebuilds the repository ROOT, and in a
    // monorepo the root is what does NOT have the code inside — it would automate, on
    // every commit, exactly the damage the step above exists to avoid.
    const hookOff = NO_GRAPH_HOOK || (hookOptedOut() && !GRAPHIFY_GIT_HOOK);
    if (hookOff) {
      info('post-commit hook off (' + (NO_GRAPH_HOOK ? '--no-graph-hook' : '`hook do grafo: desligado` in ' + RECORD_REL) + ') — the graph will age; to turn it on:  marvin --graphify-git-hook');
    } else {
      // Monorepo: the full cycle already merges the docs. Otherwise `graphify update .` drops
      // them, so the same subshell puts them back with --graph-docs (US-70). `marvinCmd` (module level)
      // carries the forward-slash path and the npx case.
      const command = subRepos.length
        ? marvinCmd + ' --graphify --graphify-rebuild'
        : 'graphify update . && ' + marvinCmd + ' --graph-docs';
      const script = `#!/bin/sh
# marvin — atualiza o grafo de código depois do commit.
# O grafo é DERIVADO: envelhece a cada commit e não avisa. Isto é o que fecha essa lacuna.
# Instalado por: marvin   ·   remover: apague este arquivo e rode marvin --no-graph-hook.

[ "\${MARVIN_SKIP_GRAPH_HOOK:-0}" = "1" ] && exit 0

# Rebase, merge e cherry-pick deixam a árvore em trânsito: reconstruir ali disputa com
# o --continue. git exporta GIT_DIR para o hook; o rev-parse só roda em chamada à mão.
GIT_DIR=\${GIT_DIR:-$(git rev-parse --git-dir 2>/dev/null)}
[ -d "$GIT_DIR/rebase-merge" ] && exit 0
[ -d "$GIT_DIR/rebase-apply" ] && exit 0
[ -f "$GIT_DIR/MERGE_HEAD" ] && exit 0
[ -f "$GIT_DIR/CHERRY_PICK_HEAD" ] && exit 0

# Sem isto o louvain do networkx troca as comunidades a cada run, e o grafo deixa de ser
# reprodutível — a mesma doença que o marvin evita não usando Date.now() nem Math.random().
export PYTHONHASHSEED=0

# Em segundo plano: num monorepo o ciclo inteiro leva perto de um minuto, e ninguém
# aceita esperar isso a cada commit.
LOG="\${TMPDIR:-/tmp}/marvin-graph-refresh.log"
echo "[marvin] atualizando o grafo em segundo plano (log: $LOG)"
{ ${command} ; } >"$LOG" 2>&1 &
`;
      const hooksDir = path.join(ROOT, '.git', 'hooks');
      const target = path.join(hooksDir, 'post-commit');
      let gitDir = false; try { gitDir = fs.statSync(path.join(ROOT, '.git')).isDirectory(); } catch {}
      const hp = gitDir ? divertedHooksPath() : null;
      if (!gitDir) {
        // A worktree has a `.git` FILE (its hooks live in the main repository): mkdir under it would throw. Not an error by default.
        const why = fs.existsSync(path.join(ROOT, '.git')) ? 'this is a git worktree (its hooks live in the main repository)' : 'this is not a git repository';
        (GRAPHIFY_GIT_HOOK ? warn : info)('post-commit hook skipped: ' + why);
      } else if (hp) {
        // US-82: git runs the hooks of core.hooksPath, never .git/hooks. Writing there would be a dead hook plus a
        // false `ok`. Nothing is written (.husky/ is the team's versioned folder) and a dead Marvin hook is not deleted.
        if (hooksPathRunsRefresh(hp)) {
          info(`${userHook(hp, 'post-commit').rel} already runs the refresh — nothing to do`);
        } else {
          warn(`core.hooksPath=${hp} — git does not run .git/hooks, so the post-commit hook was NOT installed`);
          info(`  to get the refresh, add this line to ${userHook(hp, 'post-commit').rel} by hand:`);
          info('    ' + command);
          info('  or silence this for good:  marvin --no-graph-hook');
        }
        // The dead-hook warning stays in both cases: a Marvin hook in .git/hooks is dead weight either way.
        let dead = ''; try { dead = fs.readFileSync(target, 'utf8'); } catch {}
        if (HOOK_SIGNATURE.test(dead)) warn('.git/hooks/post-commit (Marvin) is dead with this core.hooksPath — left untouched; delete it by hand if you want');
      } else if (fs.existsSync(target)) {
        let current = '';
        try { current = fs.readFileSync(target, 'utf8'); } catch {}
        if (HOOK_SIGNATURE.test(current)) {
          // Ours. Up to date = already runs --graph-docs (or the monorepo full cycle).
          if (/--graph-docs|--graphify-rebuild/.test(current)) {
            info('.git/hooks/post-commit already runs the docs refresh — nothing to do');
            // An older header says "delete this file to remove it" — now the next run reinstalls it.
            if (!/--no-graph-hook/.test(current)) info('  turn it off for good: marvin --no-graph-hook');
          } else {
            fsw.writeFileSync(target, script);
            try { if (!DRY) fs.chmodSync(target, 0o755); } catch {}   // no-op on Windows
            ok('.git/hooks/post-commit — updated: it now also puts the knowledge base back into the graph');
            info('  it runs:  ' + command);
          }
        } else {
          // Invariant 1: someone else's hook is not overwritten. An existing post-commit
          // may be the CI, the lint or someone else's changelog generator.
          warn('a post-commit hook already exists — left untouched');
          info('  to get the refresh, add this line to it by hand:');
          info('    ' + command);
        }
      } else {
        fsw.mkdirSync(hooksDir, { recursive: true });
        fsw.writeFileSync(target, script);
        try { if (!DRY) fs.chmodSync(target, 0o755); } catch {}   // no-op on Windows
        ok('.git/hooks/post-commit — the graph refreshes itself after each commit');
        info('  it runs:  ' + command);
        info('  NOT versioned: it lives in .git/, so it does not reach the team');
        info('  skip it once with:  MARVIN_SKIP_GRAPH_HOOK=1 git commit …   ·   turn it off for good:  marvin --no-graph-hook');
      }
    }

    log('');
    info('How to use it — and what was NOT installed:');
    info('  · no `graphify hook install`, and graphify made no change to CLAUDE.md.');
    info('    `graphify claude install` answers MANDATORY on every Read/Grep about a');
    info('    graph it does not guarantee is fresh. Do not run it.');
    info('  · graphify-out/graph.html is ready — open it in any browser, no server.');
    info('    Communities are named "Community N" because naming needs an LLM.');
    info('    `--graphify-label` names them with the claude CLI, one call at a time.');
    if (subRepos.length) {
      info('  · this is a monorepo: ' + subRepos.length + ' gitignored sub-repo(s) were indexed');
      info('    separately and merged. Do NOT run `graphify update .` here — it');
      info('    re-extracts the root only and throws the sub-repos away.');
    }
    info('  · `graphify query "<question>"` — for STRUCTURAL questions (what calls');
    info('    what, type hierarchy, cross-package deps). That is where it beats Grep.');
    info('  · to LOCATE a file or symbol, Grep/Glob is cheaper than the graph.');
    info('  · the graph does not warn when it is stale — refresh it before trusting');
    info('    an answer after you have touched the code:');
    info(subRepos.length ? '      marvin --graphify --graphify-rebuild' : '      graphify update .');
  }
}

// ═══════════════════════════════════════════ 8c. PRE-PUSH GATE (opt-in, US-150)
//
// Outside the `if (GRAPHIFY)` above: the gate has nothing to do with the graph. The CONSENT is the loose line `hook de higiene:
// ligado` in ferramentas.md (`--higiene-hook` writes it in block 0b). Without it this step writes NOTHING, not even in --dry-run.
// The hook runs `<marvinCmd> --higiene --dry-run --no-questions` and blocks only on exit 1 AND the mark `marvin higiene: N
// problema(s)` with N > 0; anything else (node missing, crash, a marvin older than --higiene, which ignores the unknown flag
// and would run the whole install: that is why --dry-run) warns and lets the push go. Never overwrites someone else's pre-push.
const HIGIENE_HOOK_VERSION = 1;
const HIGIENE_SIGNATURE = /#\s+marvin\s+—\s+portão\s+de\s+higiene\s+\(v(\d+)\)/;
{
  const on = !NO_HIGIENE_HOOK && (HIGIENE_HOOK || higieneConsent());
  const hooksDir = path.join(ROOT, '.git', 'hooks');
  const target = path.join(hooksDir, 'pre-push');
  let existing = ''; try { existing = fs.readFileSync(target, 'utf8'); } catch {}
  if (!on) {
    // Turning it off never deletes the file (invariant 1): a hook of ours without the consent line exits 0 on its own.
    if (NO_HIGIENE_HOOK && HIGIENE_SIGNATURE.test(existing)) {
      log('\n\x1b[1m8c. Pre-push (--no-higiene-hook)\x1b[0m');
      info('.git/hooks/pre-push fica onde está e sai 0 sem rodar o portão; apague o arquivo à mão se quiser');
    }
  } else {
    log('\n\x1b[1m8c. Pre-push (--higiene-hook)\x1b[0m');
    // The line the user pastes into a pre-push that is not ours (it has no signature): like our hook, it blocks only when the
    // marker line says N > 0, so a moved clone or a crash never traps every push (|| true keeps the hook's exit status 0).
    const line = 'o=$(' + marvinCmd + " --higiene --dry-run --no-questions </dev/null 2>/dev/null); printf '%s\\n' \"$o\" | grep -Eq '^marvin higiene: [1-9]' && { printf '%s\\n' \"$o\" >&2; exit 1; } || true";
    const script = `#!/bin/sh
# marvin — portão de higiene (v${HIGIENE_HOOK_VERSION})
# Trava o push enquanto a nota do projeto estiver desatualizada: US concluída ou cancelada ainda
# listada, ponteiro para arquivo que não existe, US ativa fora da nota ou próximo passo no texto de exemplo.
# Instalado por: marvin --higiene-hook (escolha do dono, gravada em ${RECORD_REL}).
#   pular uma vez:  MARVIN_SKIP_HIGIENE=1 git push …
#   desligar:       marvin --no-higiene-hook   (este arquivo fica; apague-o à mão se quiser)
# O portão lê a ÁRVORE DE TRABALHO, não o que vai no push: conserto ainda não commitado passa,
# e árvore suja derruba um push que estava limpo. O --no-verify do git também pula.
# Só bloqueia (sai 1) quando o marvin sai 1 E imprime "marvin higiene: N problema(s)" com N > 0.
# Node ou marvin ausente, módulo não achado, crash ou marvin antigo (sem a marca): só avisa e sai 0.

[ "\${MARVIN_SKIP_HIGIENE:-0}" = "1" ] && exit 0

# Sem a linha de consentimento no ferramentas.md, este hook não faz nada.
grep -Eiq '^[[:blank:]>*-]*\`?hook[[:blank:]-]+de[[:blank:]-]+higiene\`?:[[:blank:]]*\`?(ligado|sim|on)([^[:alnum:]_]|$)' "${RECORD_REL}" 2>/dev/null || exit 0

# </dev/null: o git passa as refs no stdin do pre-push. --dry-run --no-questions: um marvin anterior
# ao --higiene ignora a flag desconhecida e roda a instalação inteira; assim ele não escreve nada.
OUT=$(${marvinCmd} --higiene --dry-run --no-questions </dev/null 2>/dev/null)
CODE=$?
N=$(printf '%s\\n' "$OUT" | tr -d '\\r' | sed -En 's/^marvin higiene: ([0-9]+) problema[(]s[)]$/\\1/p' | tail -n 1)

if [ "$CODE" = "1" ] && [ -n "$N" ] && [ "$N" -gt 0 ]; then
  printf '%s\\n' "$OUT" | tr -d '\\r' | grep -E '^.+:[0-9]+: |^marvin higiene: ' >&2
  echo "[marvin] push bloqueado pelo portão de higiene: ajuste a nota e tente de novo (pular uma vez: MARVIN_SKIP_HIGIENE=1 git push)." >&2
  exit 1
fi
[ "$CODE" = "0" ] && [ "$N" = "0" ] && exit 0
echo "[marvin] o portão de higiene não rodou direito (saída $CODE, sem a marca esperada): push liberado. Para ver: marvin --higiene" >&2
exit 0
`;
    let gitDir = false; try { gitDir = fs.statSync(path.join(ROOT, '.git')).isDirectory(); } catch {}
    const hp = gitDir ? divertedHooksPath() : null;
    let tell = false;   // say today's answer: only when turning it on (the flag) or when this run wrote the hook
    const write = () => {
      fsw.mkdirSync(hooksDir, { recursive: true });
      fsw.writeFileSync(target, script);
      try { if (!DRY) fs.chmodSync(target, 0o755); } catch {}   // no-op on Windows
      tell = true;
    };
    if (!gitDir) {
      // A worktree has a `.git` FILE (its hooks live in the main repository): mkdir under it would throw.
      warn('pre-push não instalado: ' + (fs.existsSync(path.join(ROOT, '.git')) ? 'esta é uma worktree do git (os hooks ficam no repositório principal); rode --higiene-hook lá' : 'isto não é um repositório git'));
    } else if (hp) {
      // US-82 mold: git runs the hooks of core.hooksPath, never .git/hooks. Nothing is written (.husky/ is the team's versioned folder).
      const mine = userHook(hp, 'pre-push');
      let there = ''; try { there = fs.readFileSync(mine.file, 'utf8'); } catch {}
      if (/^[ \t]*[^#\s][^\n]*--higiene(?![-\w])/m.test(there)) info(`${mine.rel} já roda o portão — nada a fazer`);
      else {
        warn(`core.hooksPath=${hp} — o git não roda .git/hooks, então o pre-push NÃO foi instalado`);
        info(`  para ter o portão, acrescente esta linha a ${mine.rel} à mão:`);
        info('    ' + line);
      }
      if (HIGIENE_SIGNATURE.test(existing)) warn('.git/hooks/pre-push (Marvin) está morto com este core.hooksPath — deixado como está; apague à mão se quiser');
    } else if (fs.existsSync(target)) {
      const m = existing.match(HIGIENE_SIGNATURE);
      if (!m) {
        // Invariant 1: someone else's hook is never overwritten.
        warn('já existe um pre-push — deixado como está');
        info('  para ter o portão, acrescente esta linha a ele à mão:');
        info('    ' + line);
      } else if (Number(m[1]) < HIGIENE_HOOK_VERSION) {
        write();
        ok('.git/hooks/pre-push — atualizado para a versão ' + HIGIENE_HOOK_VERSION + ' do portão');
      } else {
        tell = HIGIENE_HOOK;
        info('.git/hooks/pre-push já tem o portão (v' + m[1] + ') — nada a fazer');
      }
    } else {
      write();
      ok('.git/hooks/pre-push — o push só passa com a nota em ordem (US concluída na nota, ponteiro quebrado, ativa fora da nota)');
      info('  NÃO versionado: mora em .git/, não chega ao time');
      info('  pular uma vez:  MARVIN_SKIP_HIGIENE=1 git push …   ·   desligar:  marvin --no-higiene-hook');
    }
    // Say today's answer now, not at the first push. Read-only child (--dry-run), and it exits before reaching this step.
    if (tell) {
      let out = '';
      try { out = execFileSync(process.execPath, [process.argv[1], '--higiene', '--dry-run', '--no-questions'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
      catch (e) { out = String((e && e.stdout) || ''); }
      const n = Number((out.replace(/\r/g, '').match(/^marvin higiene: (\d+) problema\(s\)$/m) || [])[1]);
      if (n > 0) warn(`hoje o push seria bloqueado: ${n} problema(s) — veja com  marvin --higiene`);
      else if (n === 0) info('hoje o portão passa: 0 problema(s)');
    }
  }
}

// ═══════════════════════════════════════════ 9. LEGACY (only if detected)
const ORCHESTRATORS = [
  { arquivos: ['.swarm', '.claude-flow', '.hive-mind', 'agentdb.rvf', 'agentdb.rvf.lock', 'ruvector.db'],
    nome: 'claude-flow / ruflo' },
];
const legacy = ORCHESTRATORS
  .map(o => ({ ...o, presentes: o.arquivos.filter(f => fs.existsSync(path.join(ROOT, f))) }))
  .filter(o => o.presentes.length);

if (legacy.length) {
  log('\n\x1b[1m9. Leftovers from an old orchestration tool\x1b[0m');
  for (const o of legacy) {
    warn(o.nome + ':');
    o.presentes.forEach(f => info('  ' + f));
  }
  if (!CLEAN) {
    info('run with --clean-legacy to remove them (the database is backed up first)');
  } else {
    const bak = path.join(DOCS, '99_Backup');
    fsw.mkdirSync(bak, { recursive: true });
    const db = path.join(ROOT, '.swarm', 'memory.db');
    if (fs.existsSync(db)) {
      fsw.copyFileSync(db, path.join(bak, 'orquestrador-memory.db.bak'));
      ok('database backed up to ' + path.relative(ROOT, bak));
      warn('BEFORE deleting, rescue the memory — it will not come out the official way:');
      info('  1. stop the daemon (the shutdown is what checkpoints the WAL)');
      info('  2. claude-flow`s `memory export` reports 0 even with data —');
      info('     it reads a different table than it writes. Do not trust it.');
      info('  3. real rescue: node --experimental-sqlite reading the table');
      info('     memory_entries, column `content`');
    }
    for (const o of legacy) for (const f of o.presentes) {
      fsw.rmSync(path.join(ROOT, f), { recursive: true, force: true });
      ok('removed ' + f);
    }
  }
}

// ═══════════════════════════════════════════ 10. UPDATES SINCE THE SCAFFOLD
//
// The problem this step solves: every write block is guarded by
// `if (!fs.existsSync(...))` — that is invariant 2, and without it running twice
// would duplicate everything. The side effect is that a file that ALREADY exists is
// frozen at the version that created it. Whoever scaffolded the project in July and
// runs the August version gets nothing: the script says "already exists" and moves on.
//
// Here it checks, in every file it generates but does not overwrite, whether the
// blocks newer versions added are present — and warns about the missing ones. It does
// NOT rewrite: the file is the human's and may have been edited on purpose.
//
// There is no version file. The check reads the actual content, because a recorded
// version number is one more derived artifact — and derived artifacts age in silence,
// which is the disease this whole project fights.
// Pure read, callable from the --status hook (US-62): the flags that gate entries come as parameters.
function pendingUpdates(GRAPHIFY, PONYTAIL, PLAYWRIGHT, COMMANDS, IMPECCABLE, WATCH) {
const UPDATES = [
  { arquivo: path.relative(ROOT, path.join(DOCS, AI_GUIDE)).replace(/\\/g, '/'),
    marca: /##\s+Inventário\s+local[\s\S]*?##\s+Pesquisa\s+e\s+escolha\s+por\s+atividade[\s\S]*?##\s+Entradas\s+do\s+glossário/,
    desde: '2.0.0', o_que: 'the local inventory, activity selection and glossary sections' },
  { arquivo: 'AGENTS.md', marca: /Disponibilidade\s+de\s+IA/, desde: '2.0.0',
    o_que: 'the AI availability pointer — declaration is not verified access' },
  { arquivo: '.claude/agents/README.md', marca: /Modelo\s+por\s+atividade/, desde: '2.0.0',
    o_que: 'activity-based model/effort selection without a fixed provider' },
  { arquivo: 'CLAUDE.md', marca: /Modelo\s+por\s+atividade/, desde: '2.0.0',
    o_que: 'activity-based model/effort selection in Claude Code' },
  { arquivo: '.claude/commands/us.md', marca: /Escolher\s+capacidades/, soCom: !OLD_LAYOUT, desde: '2.0.0',
    o_que: 'the availability/glossary selection step' },
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Planejamento', 'README.md')).replace(/\\/g, '/'),
    marca: /declaração\s+não\s+prova\s+acesso/, soCom: !OLD_LAYOUT, desde: '2.0.0',
    o_que: 'activity-based availability selection when proposing the team' },
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Planejamento', 'README.md')).replace(/\\/g, '/'),
    marca: /grafo\s+é\s+opcional/, soCom: !OLD_LAYOUT, desde: '2.1.0',
    o_que: 'the triage by tl + po (who works, which agents/skills, effort and model) and the optional graph rule' },
  { arquivo: 'AGENTS.md', marca: /triagem\s+do\s+`tl`\s+com\s+o\s+`po`/, desde: '2.1.0',
    o_que: 'the pointer to the tl + po triage in "Antes de qualquer US"' },
  // US-21: the versioning choice is recorded in ferramentas.md (`versiona:`); an older record does
  // not explain --track/--untrack, so nobody learns the derived output can be versioned.
  { arquivo: path.relative(ROOT, RECORD).replace(/\\/g, '/'), marca: /Versionar\s+o\s+derivado/, desde: '2.2.0',
    o_que: 'the "Versionar o derivado" note — --track/--untrack and the `versiona:` line' },
  // US-38: graphify on PATH is recorded as `sim` by default; the record's intro says so.
  { arquivo: path.relative(ROOT, RECORD).replace(/\\/g, '/'), marca: /graphify\s+no\s+PATH\s+entra\s+como/, desde: '2.9.0',
    o_que: 'the record intro: graphify on PATH is recorded as `sim` by default (no question)' },
  { arquivo: '.claude/skills/README.md', marca: /Skill, agente ou command/i,
    o_que: 'the skill vs. agent vs. command discriminator (and the 2x rule)' },
  // A rule lives where it fires (11/09): closing a session → /retomar; portability → Sobre.md;
  // before a US → Planejamento/README. AGENTS.md loads in every session and kept only the
  // one-line reminder. Whoever scaffolded before has the full sections in AGENTS.md — still valid.
  { arquivo: '.claude/commands/retomar.md', marca: /Ao fechar/,
    o_que: 'the "Ao fechar" footer — when to suggest a new chat (moved here from AGENTS.md)' },
  { arquivo: 'AGENTS.md', marca: /Higiene de sessão/i,
    o_que: 'the "Higiene de sessão" pointer' },
  { arquivo: 'CLAUDE.md', marca: /Grafo de código/i, soCom: GRAPHIFY,
    o_que: 'the "Grafo de código" section (appears with --graphify)' },
  // A canonical command only enters when there IS a readable manifest — `soCom` avoids
  // demanding the block from whoever scaffolds a repo with no detectable stack and would
  // be stuck with an impossible warning. Whoever scaffolded before this version filled it by hand (or did not).
  { arquivo: 'AGENTS.md', marca: /Comandos canônicos/, soCom: COMMANDS.length > 0,
    o_que: 'the "Comandos canônicos" table — install/test/build read from the manifest' },
  // The decisions folder has always existed and was born EMPTY. Whoever scaffolded
  // before this version has the folder and no clue what it is — and is precisely who is
  // already piling history into onde_paramos.md without knowing there was another place.
  { arquivo: path.relative(ROOT, path.join(DOCS, '10_Decisoes', 'README.md')).replace(/\\/g, '/'),
    marca: /por que escolhemos isto/i, soCom: OLD_LAYOUT,
    o_que: 'the decisions README — what belongs there instead of in onde_paramos.md' },
  { arquivo: 'AGENTS.md', marca: /A nota é curta; a decisão é imutável/, soCom: OLD_LAYOUT,
    o_que: 'the "note is short, decision is immutable" rule — where overflow goes' },
  // Graph organization (1.2). Whoever scaffolded on the new layout with a version older
  // than some new section finds out here; whoever is on the old layout gets step 5's
  // warning, not these marks — demanding a graph section in an old AGENTS.md would be noise.
  { arquivo: '.claude/commands/fechar.md', marca: /--fechar/, soCom: !OLD_LAYOUT,
    o_que: 'the `marvin --fechar` step — drift between the diff and the active USs' },
  // US-24: --fechar runs git in each sub-repo; the step that says so is new in the template.
  { arquivo: '.claude/commands/fechar.md', marca: /por\s+repo\b/, soCom: !OLD_LAYOUT, desde: '2.3.0',
    o_que: 'the `marvin --fechar` check of the diff per repo (the root and each repos/<x> sub-repo)' },
  { arquivo: '.claude/commands/us.md', marca: /Impacto/, soCom: !OLD_LAYOUT,
    o_que: 'the second `marvin --us` run that writes the Impacto section from the graph' },
  { arquivo: '.claude/settings.json', marca: /--status --curto/, soCom: !OLD_LAYOUT,
    o_que: 'the SessionStart hook running `marvin --status --curto` (the note cannot lie unnoticed)' },
  { arquivo: 'AGENTS.md', marca: /Antes de qualquer US/,
    o_que: 'the "Antes de qualquer US" pointer — the rule itself lives in Planejamento/README.md' },
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Contexto', 'Sobre.md')).replace(/\\/g, '/'),
    marca: /##\s*Portabilidade/, soCom: !OLD_LAYOUT,
    o_que: 'the "Portabilidade" table (moved here from AGENTS.md)' },
  { arquivo: 'AGENTS.md', marca: /A nota aponta; o nó guarda/, soCom: !OLD_LAYOUT,
    o_que: 'the "note points, node keeps" rule — the knowledge base as a graph' },
  { arquivo: 'AGENTS.md', marca: /seção\s+de\s+relato/, soCom: !OLD_LAYOUT,
    o_que: 'the rule naming the loophole: a report SECTION inside the note is the same error as a new file' },
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Contexto', 'Sobre.md')).replace(/\\/g, '/'),
    marca: /Como esta base está organizada/, soCom: !OLD_LAYOUT,
    o_que: 'the "how this base is organized" section — changing it is an entry in Rumo' },
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Planejamento', 'README.md')).replace(/\\/g, '/'),
    marca: /Código tocado/, soCom: !OLD_LAYOUT,
    o_que: 'the Sobre.md format for Epic/Feature/US — "Código tocado" is what links a US to code in the graph' },
  // A new block in an existing file is exactly what this step exists to catch.
  // Without this mark, whoever scaffolded before this version keeps looking at an
  // agents folder with no clue of HOW MANY roles their repository asks for.
  { arquivo: '.claude/agents/README.md', marca: /O que ESTE projeto sugere/,
    o_que: 'the "O que ESTE projeto sugere" section — how many roles this repo implies' },
  // Without this mark, whoever scaffolded before --check existed never learns it
  // exists — and is precisely who may already have a broken junction.
  { arquivo: 'CLAUDE.md', marca: /--check/,
    o_que: 'the `marvin --check` note — a junction broken by a moved folder is silent' },
  // Step 8 only writes the .gitignore when it does NOT exist, so a project scaffolded
  // by an old version goes without the secrets block forever — and without warning.
  // It is the worst variant of backward compatibility: what keeps `.env` out of a
  // commit is one line, and its absence does not show until the day it does.
  { arquivo: '.gitignore', marca: /^\.env\s*$/m,
    o_que: 'the secrets block (.env, *.pem, *.key, **/credentials/)' },
  // The record is born on its own (block 0b) — but an AGENTS.md generated before it does
  // not point there, and a record nobody reads is the same as none.
  { arquivo: 'AGENTS.md', marca: /ferramentas\.md/, soCom: !OLD_LAYOUT,
    o_que: 'the pointer to .marvin/ferramentas.md — which optional tools THIS project uses' },
  // Ponytail only enters when the record says `sim` — demanding the section from who does not use it is noise.
  { arquivo: 'AGENTS.md', marca: /## Ferramentas[\s\S]*?\*\*Ponytail\*\*/, soCom: PONYTAIL,
    o_que: 'the "Ferramentas" section on ponytail — what it does not replace (appears with --use=ponytail)' },
  { arquivo: '.claude/agents/README.md', marca: /Ponytail: em que papel entra/, soCom: PONYTAIL,
    o_que: 'the ponytail role table — which roles carry the ladder (dev yes, tl/po/scout no)' },
  // Playwright only enters when the record says `sim` (US-34) — same rule as ponytail.
  { arquivo: 'AGENTS.md', marca: /## Ferramentas[\s\S]*?\*\*Playwright\s+CLI\*\*[\s\S]*?só\s+fecha\s+com\s+evidência/, soCom: PLAYWRIGHT, desde: '2.4.0',
    o_que: 'the "Ferramentas" section on Playwright — a US that touches a screen closes only with browser evidence (appears with --use=playwright)' },
  // Impeccable only enters when the record says `sim` (US-106) — a generated AGENTS.md has the section; an existing one only gets this warning.
  { arquivo: 'AGENTS.md', marca: /##\s+Ferramentas[\s\S]*?\*\*Impeccable\*\*[\s\S]*?\*live\*/, soCom: IMPECCABLE, desde: '3.4.5',
    o_que: 'the "Ferramentas" section on Impeccable — low confidence, *live*/*Apply* out, PRODUCT.md and DESIGN.md are the human\'s (appears with --use=impeccable)' },
  // watch (US-113): same rule as Impeccable — only with the record `sim`.
  { arquivo: 'AGENTS.md', marca: /##\s+Ferramentas[\s\S]*?para\s+analisar\s+vídeo\s+use\s+o\s+`watch`/, soCom: WATCH, desde: '3.6.0',
    o_que: 'the "Ferramentas" paragraph on watch — use it to analyse video; the engine order is in the tools record (appears with --use=watch)' },
  // Refined USs and ilhas (US-16). /refinar itself is created by 7b when missing; what an
  // older base lacks is the door in /retomar and the fourth state in the planning README.
  { arquivo: '.claude/commands/retomar.md', marca: /duas portas/i, soCom: !OLD_LAYOUT, desde: '1.8.0',
    o_que: 'the "duas portas" step — develop the ilha of the moment, or /refinar' },
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Planejamento', 'README.md')).replace(/\\/g, '/'),
    marca: /refinada/, soCom: !OLD_LAYOUT, desde: '1.8.0',
    o_que: 'the `estado: refinada` — a refined US waits in the queue, not in the note; --status groups them into ilhas' },
  // A /continuar that already exists is the owner's (e.g. hand-written): only a file without the generated text is flagged.
  { arquivo: '.claude/commands/continuar.md', marca: /sem\s+esperar\s+confirmação/, soCom: !OLD_LAYOUT, desde: '2.6.0',
    o_que: 'the generated /continuar text — one autonomous round: one US, until done or stuck' },
  // US-42: the cost criterion, and the end of "omit model to inherit".
  { arquivo: path.relative(ROOT, path.join(DOCS, AI_GUIDE)).replace(/\\/g, '/'),
    marca: /mesmo\s+resultado\s+com\s+o\s+menor\s+gasto/, desde: '2.8.0',
    o_que: 'the cost criterion — same result at the lowest spend; the step up needs a reason recorded in the Time' },
  { arquivo: 'CLAUDE.md', marca: /mesmo\s+resultado\s+com\s+o\s+menor\s+gasto/, desde: '2.8.0',
    o_que: 'the cost criterion in the Claude Code model section' },
  { arquivo: '.claude/agents/README.md', marca: /herda\s+o\s+modelo\s+da\s+sessão/, desde: '2.8.0',
    o_que: 'the "without model: the agent inherits the session model" note (declare it or record why)' },
  // US-39: the first round only PROPOSES the team (invariant 4 kept).
  { arquivo: 'AGENTS.md', marca: /primeira\s+rodada\s+com\s+a\s+LLM\s+depois\s+de\s+instalar/, desde: '2.9.0',
    o_que: 'the first round only proposes the team and skills (roles tied to a detected boundary; the file is born by the usual rule)' },
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Planejamento', 'README.md')).replace(/\\/g, '/'),
    marca: /primeira\s+rodada\s+depois\s+de\s+instalar/, desde: '2.9.0',
    o_que: 'the same proposal rule in the Planejamento triage step' },
  // US-44: the role table left this README for the team glossary (Equipe.md is a new file, so
  // writeIfMissing creates it on an old base; only this pointer needs the warning).
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Planejamento', 'README.md')).replace(/\\/g, '/'),
    marca: /\[glossário\s+da\s+equipe\]/, soCom: !OLD_LAYOUT, desde: '3.0.0',
    o_que: 'the link to the team glossary (Contexto/Equipe.md) in place of the role table' },
  // US-52: the state comment lists `anotada`; --status, the roadmap and the hook count them.
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Planejamento', 'README.md')).replace(/\\/g, '/'),
    marca: /anotada\s+\|\s+refinada/, soCom: !OLD_LAYOUT, desde: '3.0.0',
    o_que: 'the `estado: anotada` in the state comment — an annotated US outside the queue; --status counts it, --curto shows only the number' },
  // US-73: `pausada` joins the state comment (with `espera:` and `desde:` in the frontmatter); --status lists it apart.
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Planejamento', 'README.md')).replace(/\\/g, '/'),
    marca: /ativa\s+\|\s+pausada/, soCom: !OLD_LAYOUT, desde: '3.4.3',
    o_que: 'the `estado: pausada` in the state comment — a US not being worked on but not finished (`espera:` and `desde:` in the frontmatter); --status lists it apart from "Em andamento", and an invalid estado gets a warning' },
  // US-79: the Pausada rule now says how to pause without hand-editing the frontmatter.
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Planejamento', 'README.md')).replace(/\\/g, '/'),
    marca: /--pausar\s+"/, soCom: !OLD_LAYOUT, desde: '3.4.3',
    o_que: 'in the "Pausada não é ativa" rule, the command `marvin --us <caminho> --pausar "<espera>"` (back: `--ativa`) instead of editing the frontmatter by hand' },
  // US-90: the Pausada rule gives the "coded, only needs checking" example (`--pausar "qa"`).
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Planejamento', 'README.md')).replace(/\\/g, '/'),
    marca: /Codada\s+e\s+falta\s+só\s+conferir/, soCom: !OLD_LAYOUT, desde: '3.4.4',
    o_que: 'in the "Pausada não é ativa" rule, the example for a US that is coded and only needs checking: `marvin --us <caminho> --pausar "qa"` (the batch `qa` unlocks it)' },
  // US-92: the agents README teaches the return rule (effort is fixed per call; a harder-than-planned signal goes back to the caller).
  { arquivo: '.claude/agents/README.md', marca: /Devolução\s+—\s+coloque\s+isto\s+em\s+TODO\s+agente\s+que\s+executa/, desde: '3.4.4',
    o_que: 'the "Devolução" section: a subagent whose effort is fixed by the call stops and hands back "etapa mais difícil que o Time previu: <sinal>" (with the `git diff --stat`) instead of resolving it, so the `tl` decides the escalation' },
  // US-81: an annotation is a US `anotada` (one file each); /refinar switches the state in the same file.
  { arquivo: '.claude/commands/refinar.md', marca: /marvin\s+--us\s+<caminho>\s+--anotada/, soCom: !OLD_LAYOUT, desde: '3.4.3',
    o_que: 'the /refinar rule that a new annotation becomes `marvin --us <caminho> --anotada` (never a growing aggregate file) and, when refined, the state changes in the same file and the note line leaves' },
  // A role with no agent file inherits the session model (Opus) unless the delegation passes `model`.
  { arquivo: path.relative(ROOT, path.join(DOCS, TEAM_GUIDE)).replace(/\\/g, '/'),
    marca: /Papel\s+sem\s+arquivo\s+de\s+agente/, desde: '3.2.0',
    o_que: 'the "role without an agent file" rule — pass the table model when delegating, or the subagent inherits the session model (Opus)' },
  // US-57: the Time becomes a table, one row per stage with its model; execution obeys it.
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Planejamento', 'README.md')).replace(/\\/g, '/'),
    marca: /etapa\s+\|\s+papel\s+\|\s+modelo/, soCom: !OLD_LAYOUT, desde: '3.2.0',
    o_que: 'the Time as a table `| stage | role | model · effort | reason |` in the US example — the model is chosen per stage at refinement' },
  { arquivo: '.claude/commands/refinar.md', marca: /etapa\s+\|\s+papel\s+\|\s+modelo/, soCom: !OLD_LAYOUT, desde: '3.2.0',
    o_que: 'the /refinar step that fills the Time table (stage, role, model · effort, reason) from the team glossary' },
  // A US that already exists (refined before 3.2.0, no model per stage) had no path: /refinar only took annotations.
  { arquivo: '.claude/commands/refinar.md', marca: /só\s+a\s+triagem\s+de\s+custo/, soCom: !OLD_LAYOUT, desde: '3.2.1',
    o_que: 'an existing US (id, path or "sem modelo") gets only the cost triage — the Time table — not a full re-refinement; in batch, only the next ilha' },
  { arquivo: '.claude/commands/us.md', marca: /etapa\s+\|\s+papel\s+\|\s+modelo/, soCom: !OLD_LAYOUT, desde: '3.2.0',
    o_que: 'the /us step that fills the Time table (stage, role, model · effort, reason) from the team glossary' },
  { arquivo: '.claude/commands/continuar.md', marca: /Cada\s+etapa\s+roda\s+no\s+modelo/, soCom: !OLD_LAYOUT, desde: '3.2.0',
    o_que: 'the rule that each stage runs on the model of its Time row (passed as `model`/`effort` when delegating); a stage with no model is a lock' },
  { arquivo: '.claude/commands/retomar.md', marca: /Cada\s+etapa\s+roda\s+no\s+modelo/, soCom: !OLD_LAYOUT, desde: '3.2.0',
    o_que: 'the rule that each stage runs on the model of its Time row (passed as `model`/`effort` when delegating); a stage with no model sends the US back to /refinar' },
  // US-62: the skill is assigned per stage with the role (`agent · skill`); the table format is unchanged.
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Planejamento', 'README.md')).replace(/\\/g, '/'),
    marca: /skill\s+da\s+etapa\s+depois\s+do/, soCom: !OLD_LAYOUT, desde: '3.4.1',
    o_que: 'the "role = agent, with the stage skill after the `·`" note in the US example' },
  { arquivo: '.claude/commands/us.md', marca: /o\s+refino\s+escolhe\s+o\s+agente,\s+a\s+skill/, soCom: !OLD_LAYOUT, desde: '3.4.1',
    o_que: 'the /us step that picks agent, skill, model and effort per stage' },
  { arquivo: '.claude/commands/refinar.md', marca: /o\s+refino\s+escolhe\s+o\s+agente,\s+a\s+skill/, soCom: !OLD_LAYOUT, desde: '3.4.1',
    o_que: 'the /refinar step that picks agent, skill, model and effort per stage' },
  { arquivo: '.claude/commands/continuar.md', marca: /com\s+a\s+skill\s+da\s+linha/, soCom: !OLD_LAYOUT, desde: '3.4.1',
    o_que: 'the rule to delegate to the agent of the Time row with the skill of the row, passing model and effort' },
  { arquivo: '.claude/commands/retomar.md', marca: /com\s+a\s+skill\s+da\s+linha/, soCom: !OLD_LAYOUT, desde: '3.4.1',
    o_que: 'the rule to delegate to the agent of the Time row with the skill of the row, passing model and effort' },
  // US-62: the hook flags a stale base; /retomar is what syncs it (the owner never runs marvin by hand).
  { arquivo: '.claude/commands/retomar.md', marca: /disser\s+`base\s+desatualizada`/, soCom: !OLD_LAYOUT, desde: '3.4.1',
    o_que: 'the /retomar step that runs marvin when the opening summary says `base desatualizada` (before the doors)' },
  // US-60/61: ECC is the source of the team's agents/skills; the main session opens on Sonnet.
  { arquivo: path.relative(ROOT, path.join(DOCS, TEAM_GUIDE)).replace(/\\/g, '/'),
    marca: /Procure\s+primeiro\s+no\s+ECC/, desde: '3.3.0',
    o_que: 'the rule "need an agent or skill the project lacks? look in the ECC first and install only that one" (replaces "Catálogo de referência, não instalação")' },
  { arquivo: path.relative(ROOT, path.join(DOCS, TEAM_GUIDE)).replace(/\\/g, '/'),
    marca: /sessão\s+principal\s+abre\s+no\s+Sonnet/, desde: '3.3.0',
    o_que: 'the note that the main session opens on Sonnet (.claude/settings.json) and is switched with /model' },
  { arquivo: '.claude/commands/us.md', marca: /Procure\s+primeiro\s+no\s+ECC/, soCom: !OLD_LAYOUT, desde: '3.3.0',
    o_que: 'the /us step that sends a missing agent or skill to the ECC catalog before writing one from scratch' },
  { arquivo: '.claude/commands/refinar.md', marca: /Procure\s+primeiro\s+no\s+ECC/, soCom: !OLD_LAYOUT, desde: '3.3.0',
    o_que: 'the /refinar step that sends a missing agent or skill to the ECC catalog before writing one from scratch' },
  // US-69: the triage calls an ECC agent when the stage matches its verb; a copied agent that matches none leaves via `ecc fora:`.
  { arquivo: path.relative(ROOT, path.join(DOCS, TEAM_GUIDE)).replace(/\\/g, '/'),
    marca: /etapa\s+casa\s+com\s+o\s+verbo/, desde: '3.4.2',
    o_que: 'the rule "an ECC agent enters when the stage matches its verb; one that matches no stage leaves, listed in `ecc fora:` of ferramentas.md"' },
  { arquivo: '.claude/commands/us.md', marca: /etapa\s+casa\s+com\s+o\s+verbo/, soCom: !OLD_LAYOUT, desde: '3.4.2',
    o_que: 'the /us rule "an ECC agent enters when the stage matches its verb; one that matches no stage leaves, listed in `ecc fora:` of ferramentas.md"' },
  { arquivo: '.claude/commands/refinar.md', marca: /etapa\s+casa\s+com\s+o\s+verbo/, soCom: !OLD_LAYOUT, desde: '3.4.2',
    o_que: 'the /refinar rule "an ECC agent enters when the stage matches its verb; one that matches no stage leaves, listed in `ecc fora:` of ferramentas.md"' },
  // US-63: the trigger that links `Unknown skill /x` to the ECC catalog (the old "Procure primeiro" text stays as its own mark).
  { arquivo: path.relative(ROOT, path.join(DOCS, TEAM_GUIDE)).replace(/\\/g, '/'),
    marca: /Unknown\s+skill\s+\/x/, desde: '3.4.2',
    o_que: 'the trigger "`Unknown skill /x` → copy the skill from the ECC catalog (`cp -r ~/.claude/plugins/marketplaces/ecc/skills/x .claude/skills/`); if the ECC lacks it, create it and record the origin"' },
  { arquivo: path.relative(ROOT, RECORD).replace(/\\/g, '/'), marca: /Obrigatórias\s+\(custo\)/, desde: '3.3.0',
    o_que: 'the note that graphify and ecc are mandatory (installed by marvin; an explicit `não` is respected with a warning)' },
  // US-71: ponytail left the mandatory list; the header of a record written in 3.3.0-3.4.1 still names it.
  { arquivo: path.relative(ROOT, RECORD).replace(/\\/g, '/'), marca: /graphify\s+e\s+ecc\s+entram/, desde: '3.4.2',
    soCom: (() => { try { return /Obrigatórias\s+\(custo\)/.test(fs.readFileSync(RECORD, 'utf8')); } catch { return false; } })(),
    o_que: 'the note that only graphify and ecc are mandatory — ponytail is optional again (US-68 measured no gain); the old header still lists it' },
  // US-70: the hook Marvin wrote runs only `graphify update .`, which drops the doc nodes at every
  // commit. `soCom` = Marvin's own signature: someone else's hook (or none) gets no warning.
  { arquivo: '.git/hooks/post-commit', marca: /--graph-docs|--graphify-rebuild/,
    soCom: (() => { try { return HOOK_SIGNATURE.test(fs.readFileSync(path.join(ROOT, '.git', 'hooks', 'post-commit'), 'utf8')); } catch { return false; } })(),
    desde: '3.4.2',
    o_que: 'the docs refresh (`--graph-docs`): the graph loses the knowledge base at every commit — rewrite it with `marvin --graphify --graphify-git-hook`' },
  // US-89: the step-up ceiling (2 per stage, effort counts), "repeat with the check's error", back to the owner at the ceiling,
  // and the Time row format for a step up (previous row `reprovado`, new reason `sobe:`).
  { arquivo: path.relative(ROOT, path.join(DOCS, TEAM_GUIDE)).replace(/\\/g, '/'),
    marca: /Teto\s+de\s+2\s+subidas/, desde: '3.4.5',
    o_que: 'the step-up ceiling in the "Regra do sênior" — 2 per stage (effort counts), repeat the stage with the check\'s error, back to the owner at the ceiling' },
  { arquivo: path.relative(ROOT, path.join(DOCS, AI_GUIDE)).replace(/\\/g, '/'),
    marca: /Teto\s+de\s+2\s+subidas/, desde: '3.4.5',
    o_que: 'the step-up ceiling — 2 per stage (effort counts), repeat the stage with the check\'s error, back to the owner at the ceiling' },
  { arquivo: path.relative(ROOT, path.join(DOCS, 'Planejamento', 'README.md')).replace(/\\/g, '/'),
    marca: /motivo\s+da\s+nova\s+começa\s+com\s+`sobe:`/, soCom: !OLD_LAYOUT, desde: '3.4.5',
    o_que: 'the Time example of a step up — previous row `reprovado`, the new row\'s reason starts with `sobe:` (--status counts them)' },
  // US-121: /fechar closes with a "Passou do pedido" section listing anything beyond the request and why.
  { arquivo: '.claude/commands/fechar.md', marca: /##\s+Passou\s+do\s+pedido/i, soCom: !OLD_LAYOUT, desde: '3.4.6',
    o_que: 'the "Passou do pedido" section — list what went beyond the original request and the reason for each item' },
  // US-136: the ECC is on demand by default — the install copies nothing, `marvin --ecc <id>` brings one item, `ecc modo: tudo` restores the copy by stack.
  { arquivo: path.relative(ROOT, RECORD).replace(/\\/g, '/'), marca: /ECC\s+sob\s+demanda/, desde: '3.5.0',
    soCom: (() => { try { return /^\|\s*ecc\s*\|\s*sim\s*\|/mi.test(fs.readFileSync(RECORD, 'utf8')); } catch { return false; } })(),
    o_que: 'the "ECC sob demanda" note: the install no longer copies from the ECC catalog — `marvin --ecc <id>` does; `ecc modo: tudo` in this file brings the old copy by stack back' },
  { arquivo: path.relative(ROOT, path.join(DOCS, TEAM_GUIDE)).replace(/\\/g, '/'),
    marca: /marvin\s+--ecc\s+<id>/, desde: '3.5.0',
    o_que: 'the note "O ECC é a fonte do time, sob demanda": the install copies nothing from the ECC, the triage brings the item with `marvin --ecc <id>`' },
];

const out = UPDATES.filter(a => {
  if (a.soCom === false) return false;
  const p = path.join(ROOT, a.arquivo);
  if (!fs.existsSync(p)) return false; // does not exist: the steps above already create it
  try { return !a.marca.test(fs.readFileSync(p, 'utf8')); } catch { return false; }
});
// US-97/126/121: an agent this script copied from the ECC (frontmatter says `# origem: ECC`) before a
// block or rule existed lacks it. Hand-written agents are the human's: no warning. Pure read, never rewritten.
try {
  const dir = path.join(ROOT, '.claude', 'agents');
  for (const f of fs.readdirSync(dir).sort()) {
    if (!/\.md$/i.test(f) || f.toLowerCase() === 'readme.md') continue;
    let txt;
    try { txt = fs.readFileSync(path.join(dir, f), 'utf8'); } catch { continue; }   // one unreadable entry must not silence the rest
    const fm = txt.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!fm || !/^# origem: ECC/m.test(fm[1])) continue;
    if (!txt.includes('etapa mais difícil que o Time previu'))
      out.push({ arquivo: '.claude/agents/' + f, desde: '3.4.4',
        o_que: 'the "Devolução" block: this ECC agent copy lacks it, so a subagent with fixed effort cannot hand back "etapa mais difícil que o Time previu"' });
    if (!/reproduza\s+a\s+falha[\s\S]*?corrija\s+na\s+origem/i.test(txt))
      out.push({ arquivo: '.claude/agents/' + f, desde: '3.4.6',
        o_que: 'the debugging rule: add to its "## Escopo mínimo": "Ao depurar: reproduza a falha, ache a causa, corrija na origem (não no sintoma) e deixe um teste."' });
    if (!/passou\s+do\s+pedido/i.test(txt))
      out.push({ arquivo: '.claude/agents/' + f, desde: '3.4.6',
        o_que: 'the "passou do pedido" line: add to its "## Escopo mínimo": "Ao entregar, liste o que passou do pedido e por quê; legado só se o dono mandar."' });
  }
} catch { /* no agents dir: nothing to check */ }
return out;
}
const missing = pendingUpdates(GRAPHIFY, PONYTAIL, PLAYWRIGHT, COMMANDS, IMPECCABLE, WATCH);

if (missing.length) {
  log('\n\x1b[1m10. Updates this project does not have yet\x1b[0m');
  log('   (the file already existed, so no step above touched it — that is deliberate)');
  { const stamp = STAMP_BEFORE; if (stamp && (stamp.montado || stamp.ultima)) info('base montada com marvin ' + (stamp.montado || '?') + ' · última passada ' + (stamp.ultima || '?') + ' · este é ' + SELF_VERSION + (stamp.ultima && cmpVer(stamp.ultima, SELF_VERSION) > 0 ? ' (base à frente)' : '')); }
  for (const f of missing) warn(f.arquivo + ' — missing ' + f.o_que + (f.desde ? '  (desde ' + f.desde + ')' : ''));
  info('nothing was rewritten: these files are yours and may have been edited on purpose.');
  info('to see the current text of each block, generate a clean project in a throwaway');
  info('directory:  mkdir /tmp/marvin-ref && cd /tmp/marvin-ref && node <path>/marvin.mjs --no-git');
}

// --regenerar report: the lines of the old file that the new template does not have — what may have
// been the project's own customization. A backup identical to the new file (nothing changed, e.g. a
// second run) is dropped when this run created it, so running twice leaves no duplicate.
if (regen.length && !DRY) {
  let titled = false;
  for (const p of regen) {
    let neu, old;
    try { neu = fs.readFileSync(p.src); old = fs.readFileSync(p.dest); } catch { continue; }
    if (neu.equals(old)) {
      if (!p.created) continue;
      fsw.rmSync(p.dest);
      for (let d = path.dirname(p.dest); d !== BACKUP_BASE && madeDirs.some(m => d === m || d.startsWith(m + path.sep)) && fs.readdirSync(d).length === 0; d = path.dirname(d)) fsw.rmdirSync(d);
      info(p.r + ' — identical to the new template, backup dropped');
      continue;
    }
    const have = new Set(neu.toString('utf8').split(/\r?\n/).map(l => l.trim()));
    const lost = old.toString('utf8').split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 20 && !have.has(l));
    if (!lost.length) continue;
    if (!titled) { log('\n\x1b[1mlinhas suas que não estão no template novo (confira se eram customização):\x1b[0m'); titled = true; }
    info(p.r + '  (backup: ' + path.relative(ROOT, p.dest).replace(/\\/g, '/') + ')');
    lost.slice(0, 8).forEach(l => info('    ' + l));
    if (lost.length > 8) info('    … +' + (lost.length - 8) + ' more in the backup');
  }
}

if (DRY) {
  log('\n\x1b[1m--dry-run — nothing was written\x1b[0m');
  if (!plan.length) log('   nothing to do: this project is already set up.');
  else {
    log('   ' + plan.length + ' operation(s) a real run would perform:\n');
    plan.forEach(p => info(p));
  }
  log('\n   run without --dry-run to apply.');
}

// What is left to the human. AGENTS.md first, and CLAUDE.md off the list on purpose:
// it is a pointer and has already been generated. Telling them to write structure and
// invariants in it would teach the opposite of the architecture built here.
// --graphify is suggested nowhere during the normal run, and a feature that only exists
// in --help is a feature nobody discovers. The mention comes AFTER what matters, is one
// line, and says to read the caveats before adopting: the graph is a derived artifact
// and ages in silence, so pushing it would contradict the rest of the script.
// US-38: no graphify on PATH is a strong warning, never an abort or a different exit code.
if (!onPath('graphify --version')) {
  log('');
  warn('graphify NOT found on PATH — the code graph (structural queries) will not exist.');
  warn('Install it:  uv tool install graphifyy  ·  pipx install graphifyy');
  warn((GRAPHIFY ? 'the record says `sim`: the graph step is skipped until graphify is on PATH.' : 'then  marvin --use=graphify  (the record says `não`).') + ' Everything else works without it.');
} else if (!GRAPHIFY) {
  log('\n\x1b[1mOptional, and never required:\x1b[0m');
  log('  graphify builds a code graph for STRUCTURAL questions — what calls what,');
  log('  type hierarchy, cross-package deps. For finding a file, grep is cheaper.');
  log('  It needs graphify on PATH:  uv tool install graphifyy  ·  pipx install graphifyy');
  log('  then  marvin --use=graphify  (recorded in ' + RECORD_REL + ').');
  log('  Read the trade-offs in the README first — a stale graph answers with confidence.');
  if (!PONYTAIL) log('  Using ponytail too? One flag turns both on:  marvin --use=graphify,ponytail');
}

// Team suggestion, read-only: printed only while the agents folder holds nothing but the
// README (afterwards it would be noise on every run). The folder may not exist in --dry-run.
{
  let hasAgents = false;
  try { hasAgents = fs.readdirSync(agentsDir).some(f => /\.md$/i.test(f) && f.toLowerCase() !== 'readme.md'); } catch {}
  if (!hasAgents) {
    const t = suggestTeam();
    log('\n\x1b[1mSuggested team for this project:\x1b[0m');
    info(t.frontiers === 0 ? 'no stack marker found — single dev until one appears'
      : t.frontiers + ' frontier(s) detected' + (t.frontiers > 1 ? ' — one dev role per frontier, not a universal reviewer' : ' — dev-front and dev-back can be a single dev'));
    info('base roles: ' + t.base.join(', '));
    info('optional layer (' + t.optional.join(' / ') + ') enters when the activity asks for it');
  }
}

log('\n\x1b[1mLeft for you to write by hand:\x1b[0m');
log('  • AGENTS.md — real structure, invariants, traps, the team (the SOURCE)');
log("  • .claude/agents/*.md — the roles, with the scars of THIS codebase");
log("  • .claude/skills/*/SKILL.md — only procedures already run twice (see its README)");
log(OLD_LAYOUT ? '  • ' + relMem + '/onde_paramos.md — the current state'
                  : '  • ' + relDocs + '/Contexto/Sobre.md — what the project IS; then one Sobre.md per US as work starts');
log('  Companion prompt: https://github.com/Josuebmota/Marvin/blob/main/PROMPT.md\n');

// ── --painel assets (US-144): the screen. Function declarations, so the --painel block far above sees them.
//    No backtick nor ${ in HTML/CSS; panelClient is served as its own source and must not use anything from outside itself.
function panelHtml() {
  return String.raw`<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Painel · Marvin</title>
<link rel="stylesheet" href="/painel.css">
</head>
<body>
<a class="pular" href="#conteudo">Pular para o conteúdo</a>
<div id="conexao" class="faixa warn fixa" hidden></div>
<div class="app v-inicio">
<header class="trilho">
  <span class="marca" aria-hidden="true">M</span>
  <nav aria-label="Visões">
    <a class="nav" href="#/inicio" data-aba="inicio"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/></svg><span class="dica">Início</span></a>
    <a class="nav" href="#/roadmap" data-aba="roadmap"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6h7a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h10M5 6h.01M19 18h.01"/></svg><span class="dica">Roadmap</span></a>
    <a class="nav" href="#/quadro" data-aba="quadro"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v6h-4z"/></svg><span class="dica">Quadro</span></a>
    <a class="nav" href="#/equipe" data-aba="equipe"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 11a3 3 0 1 0 0-.01M17 10.5a2.5 2.5 0 1 0 0-.01M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16.5 14c2.7 0 4.5 2 4.5 5"/></svg><span class="dica">Equipe</span></a>
    <a class="nav" href="#/ias" data-aba="ias"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 8h8v8H8zM10 4v4M14 4v4M10 16v4M14 16v4M4 10h4M4 14h4M16 10h4M16 14h4"/></svg><span class="dica">IAs</span></a>
    <a class="nav" href="#/custos" data-aba="custos"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v16M16 7.5C15 6 9 5.5 8.5 8.5S16 12 15.8 15.5 9 18.5 7.5 16"/></svg><span class="dica">Custos</span></a>
    <a class="nav" href="#/escritorio" data-aba="escritorio"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21V5a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v16M3 21h18M9 8h2M13 8h2M9 12h2M13 12h2M10 21v-4h4v4"/></svg><span class="dica">Escritório</span></a>
    <a class="nav" href="#/alertas" data-aba="alertas"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4"/></svg><span class="dica">Alertas</span><span class="bolha" id="n-alertas">…</span></a>
  </nav>
  <span class="espaco"></span>
  <button type="button" id="tema" class="nav"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4 6.5 6.5 0 0 0 20 14.5z"/></svg><span class="dica" id="tema-nome">Tema: auto</span></button>
  <a id="anel" class="pe-anel" href="#/contexto" hidden></a>
</header>
<div class="corpo-app">
  <div id="aviso" class="faixa" hidden></div>
  <main id="conteudo" tabindex="-1" aria-busy="true">
    <h1>Painel</h1>
    <p>Carregando o projeto…</p>
    <div class="esqueleto"></div>
    <div class="esqueleto"></div>
    <div class="esqueleto"></div>
  </main>
  <footer class="situ">
    <p id="projeto">Marvin</p>
    <p id="ligacao">conectando…</p>
    <p id="ramo"></p>
    <p id="meta"></p>
  </footer>
</div>
</div>
<aside id="gaveta" class="gav" role="dialog" aria-labelledby="gav-titulo" hidden></aside>
<div id="anuncio" class="so-leitor" aria-live="polite"></div>
<noscript><p class="faixa warn">O painel precisa de JavaScript.</p></noscript>
<script src="/painel.js"></script>
</body>
</html>`;
}
function panelCss() {
  return String.raw`/* US-151: theme tokens (day, and the space night of the dark theme). Change colours here. */
:root{color-scheme:light;--bg:#f1f2f9;--card:#fff;--soft:#f5f6fb;--line:#e3e6f1;--text:#14183a;--muted:#525a7a;--track:#e4e7f2;--rail-on:#e6ebff;--sombra:0 1px 2px rgba(25,30,80,.05),0 10px 28px rgba(25,30,80,.06);
--azul:#2f54e0;--azul-f:#e7ecff;--azul-t:#2643b8;--roxo:#7655e6;--roxo-f:#efeaff;--roxo-t:#5a3cc4;--ambar:#d98e04;--ambar-f:#fff3d3;--ambar-t:#855300;--rosa:#ee7b22;--rosa-f:#ffeddd;--rosa-t:#98440a;--erro:#d93a4f;--erro-f:#ffe6e9;--erro-t:#a91f35;--verde:#12a06d;--verde-f:#dff6ec;--verde-t:#0b6a48;--ceu:#1f93d6;--ceu-f:#e0f2fd;--ceu-t:#0f618f;--cinza:#737b9c;--cinza-f:#eaecf4;--cinza-t:#4d5574;
--s0:#ffe3d3;--tinta:#1b1440;--vidro:rgba(255,255,255,.9);--vb:rgba(255,255,255,.95);
--surface:var(--card);--surface2:var(--soft);--subtle:var(--muted);--border:var(--line);--control:var(--cinza);--accent:var(--azul);--on-accent:#fff;--ok:var(--verde-t);--okbg:var(--verde-f);--warn:var(--ambar-t);--warnbg:var(--ambar-f);--err:var(--erro-t);--errbg:var(--erro-f);--info:var(--azul-t);--infobg:var(--azul-f);
--serifa:"Sitka Display","Iowan Old Style","Palatino Nova","Palatino Linotype",Palatino,"Noto Serif",Georgia,serif;--sans:"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,Roboto,sans-serif;--mono:"Cascadia Mono",ui-monospace,Menlo,Consolas,monospace;
--f-xs:.75rem;--f-sm:.875rem;--f-md:1rem;--f-lg:1.0625rem;--f-xl:1.5rem;--margem:24px}
:root[data-tema=escuro]{color-scheme:dark;--bg:#050508;--card:#0e0e15;--soft:#16161f;--line:#262633;--text:#f3f3f8;--muted:#a6a6b8;--track:#262633;--rail-on:#20202c;--sombra:0 0 0 1px #1d1d28;
--azul:#7d97ff;--azul-f:color-mix(in srgb,#7d97ff 13%,#0e0e15);--azul-t:#b5c4ff;--roxo:#a78bfa;--roxo-f:color-mix(in srgb,#a78bfa 13%,#0e0e15);--roxo-t:#cfc0ff;--ambar:#ffc53d;--ambar-f:color-mix(in srgb,#ffc53d 13%,#0e0e15);--ambar-t:#ffd987;--rosa:#ff9a52;--rosa-f:color-mix(in srgb,#ff9a52 13%,#0e0e15);--rosa-t:#ffc095;--erro:#ff6b78;--erro-f:color-mix(in srgb,#ff6b78 13%,#0e0e15);--erro-t:#ffa9b1;--verde:#3dd6a0;--verde-f:color-mix(in srgb,#3dd6a0 13%,#0e0e15);--verde-t:#8ceaca;--ceu:#5bbcf5;--ceu-f:color-mix(in srgb,#5bbcf5 13%,#0e0e15);--ceu-t:#a6dbfb;--cinza:#8b8ba0;--cinza-f:color-mix(in srgb,#8b8ba0 9%,#0e0e15);--cinza-t:#c3c3d1;
--s0:#030306;--tinta:#fff;--vidro:rgba(9,9,15,.78);--vb:rgba(255,255,255,.14);--on-accent:#0e0e15}
/* before the script resolves the theme */
@media (prefers-color-scheme:dark){:root:not([data-tema]){color-scheme:dark;--bg:#050508;--card:#0e0e15;--soft:#16161f;--line:#262633;--text:#f3f3f8;--muted:#a6a6b8}}
/* colour classes: --c line, --f wash, --t text, --p2 solid, --pt text on solid (every class sets it: inside another one it would inherit) */
.c-azul{--c:var(--azul);--f:var(--azul-f);--t:var(--azul-t);--p2:#2f54e0;--pt:#fff}.c-roxo{--c:var(--roxo);--f:var(--roxo-f);--t:var(--roxo-t);--p2:#6a48dc;--pt:#fff}.c-ambar{--c:var(--ambar);--f:var(--ambar-f);--t:var(--ambar-t);--p2:#ffc53d;--pt:#2a1f00}.c-rosa{--c:var(--rosa);--f:var(--rosa-f);--t:var(--rosa-t);--p2:#ff9445;--pt:#2a1400}.c-erro{--c:var(--erro);--f:var(--erro-f);--t:var(--erro-t);--p2:#a91f35;--pt:#fff}.c-verde{--c:var(--verde);--f:var(--verde-f);--t:var(--verde-t);--p2:#0b7a52;--pt:#fff}.c-ceu{--c:var(--ceu);--f:var(--ceu-f);--t:var(--ceu-t);--p2:#0f6ca3;--pt:#fff}.c-cinza{--c:var(--cinza);--f:var(--cinza-f);--t:var(--cinza-t);--p2:#4d5574;--pt:#fff}
.c-coral{--c:#e2703a;--f:#ffeadf;--t:#96400f;--p2:#b34a14;--pt:#fff}.c-oliva{--c:#8a9a1e;--f:#f0f4d3;--t:#55610a;--p2:#5f6c0c;--pt:#fff}.c-petro{--c:#2a8f96;--f:#dcf3f4;--t:#0f5f65;--p2:#136970;--pt:#fff}.c-magenta{--c:#d6488f;--f:#ffe6f2;--t:#a01f63;--p2:#b02e72;--pt:#fff}.c-orquidea{--c:#b061c9;--f:#f8e8fc;--t:#84369c;--p2:#9442ac;--pt:#fff}.c-ardosia{--c:#64749c;--f:#e8ecf6;--t:#445072;--p2:#55638a;--pt:#fff}
[data-tema=escuro] .c-azul{--p2:#3f5bdc}[data-tema=escuro] .c-roxo{--p2:#6a4bd0}[data-tema=escuro] .c-rosa{--p2:#ff9a52;--pt:#241000}[data-tema=escuro] .c-verde{--p2:#1d7a5a}[data-tema=escuro] .c-ceu{--p2:#22709f}[data-tema=escuro] .c-ambar{--p2:#ffc53d;--pt:#241a00}[data-tema=escuro] .c-cinza{--p2:#5b5b70}
[data-tema=escuro] .c-coral{--c:#ff9a78;--f:color-mix(in srgb,#ff9a78 13%,#0e0e15);--t:#ffc2ac;--p2:#a4502f}[data-tema=escuro] .c-oliva{--c:#c5d36a;--f:color-mix(in srgb,#c5d36a 12%,#0e0e15);--t:#dbe5a0;--p2:#626b2a}[data-tema=escuro] .c-petro{--c:#5cc9cf;--f:color-mix(in srgb,#5cc9cf 13%,#0e0e15);--t:#a3e3e6;--p2:#27737a}
[data-tema=escuro] .c-magenta{--c:#ff9cc9;--f:color-mix(in srgb,#ff9cc9 13%,#0e0e15);--t:#ffcbe2;--p2:#a34476}[data-tema=escuro] .c-orquidea{--c:#dda3ee;--f:color-mix(in srgb,#dda3ee 13%,#0e0e15);--t:#efd0f8;--p2:#8a4c9e}[data-tema=escuro] .c-ardosia{--c:#a9b7da;--f:color-mix(in srgb,#a9b7da 13%,#0e0e15);--t:#d1dbf3;--p2:#5c6990}
*,*::before,*::after{box-sizing:border-box;font-variant-numeric:lining-nums !important}
html{overflow-wrap:anywhere;overflow-anchor:none}
body{margin:0;background:var(--bg);color:var(--text);font:400 14px/1.5 var(--sans)}
[hidden]{display:none !important}
a{color:var(--accent);text-underline-offset:2px}
h1,h2,h3,h4,p{margin:0}
h1{font-size:var(--f-xl);line-height:1.25;font-weight:650}
h2{font-size:var(--f-lg);line-height:1.3;font-weight:600}
h3{font-size:var(--f-sm);line-height:1.4;font-weight:600}
ul,ol{margin:0;padding:0}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
h1:focus,h2:focus,main:focus{outline:none}
h1:focus-visible,h2:focus-visible{outline:2px solid var(--accent)}
.so-leitor{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.pular{position:absolute;left:8px;top:-60px;background:var(--surface);padding:8px 12px;border:1px solid var(--control);border-radius:4px;z-index:30}
.pular:focus{top:8px}
.botao{font:500 var(--f-sm)/1.4 var(--sans);color:var(--text);background:var(--surface);border:1px solid var(--control);border-radius:6px;padding:5px 12px;cursor:pointer}
.botao:hover{border-color:var(--accent)}
.mono{font-family:var(--mono);font-size:.93em}
.fraco{color:var(--subtle)}

/* shell: rail, situation line and content */
.app{display:grid;grid-template-columns:68px minmax(0,1fr);gap:22px;padding:14px;align-items:start;max-width:1720px;margin:auto}
.app.v-inicio .situ{display:none}
.corpo-app{min-width:0}
.trilho{position:sticky;top:14px;height:calc(100vh - 28px);display:flex;flex-direction:column;align-items:center;gap:8px;padding:12px 0;background:var(--card);border-radius:22px;box-shadow:var(--sombra);z-index:9}
.trilho nav{display:flex;flex-direction:column;align-items:center;gap:8px}
.espaco{flex:1}
.situ{display:flex;flex-wrap:wrap;justify-content:center;gap:2px 0;padding:0 0 18px;font-size:12px;color:var(--muted);text-align:center}
.situ>p:not(:last-child)::after,#meta>:not(:last-child)::after{content:"·";margin:0 8px}
.situ>p:empty{display:none}
#meta{display:flex;flex-wrap:wrap;justify-content:center}
.situ a{color:inherit}
.situ .alto{color:var(--ambar-t);font-weight:600}

.faixa{padding:8px var(--margem);font-size:var(--f-sm);background:var(--infobg);border-bottom:1px solid var(--info);display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center}
.faixa.warn{background:var(--warnbg);border-color:var(--warn)}
.faixa.err{background:var(--errbg);border-color:var(--err)}
.fixa{position:sticky;top:0;z-index:20}
#aviso{border-radius:8px;margin-bottom:12px}
main{min-width:0;padding:0 0 30px}
.esqueleto{height:96px;margin-top:12px;border-radius:8px;background:var(--surface2)}
.caixa{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:16px;max-width:640px}
.caixa.err{border-color:var(--err);background:var(--errbg)}
/* US-151: pages of two columns (title, board, epics, alerts, US and "you") */
.larga{display:flex;flex-direction:column;gap:18px;max-width:1480px;margin:0 auto}
.centro>.volta{align-self:flex-start}
/* the buttons of a title go under it when they would squeeze it */
.centro .tit{flex-wrap:wrap}
.centro .tit>div:first-child{flex:1 1 280px}
.tit p{color:var(--muted);max-width:62ch;margin-top:4px}
.tit .dir{display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
.pils{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.calmo{display:flex;gap:14px;align-items:center;padding:6px 0}
.calmo h2{font-size:19px}
.pergs{list-style:decimal;padding-left:20px}
.pergs li{margin-bottom:8px}
.sub-enc>summary{cursor:pointer;font-size:var(--f-sm);color:var(--muted);padding:6px 8px}
.mais{display:block;width:100%;margin-top:6px;padding:9px;border:0;border-radius:12px;background:var(--card);color:var(--text);font:600 13px var(--sans);cursor:pointer}
.mais:hover{background:var(--soft)}

/* board */
.atv{background:var(--card);border-radius:16px;box-shadow:var(--sombra);padding:10px 16px}
.atv>summary{cursor:pointer;font-weight:600}
.atv[open]>summary{margin-bottom:8px}
.atv a{color:var(--azul-t);text-decoration:underline}
.atv .lista{list-style:none}
.atv .lista li{padding:5px 0;border-bottom:1px solid var(--line)}
.atv .lista li:last-child{border-bottom:0}
.quadro{display:flex;gap:12px;align-items:flex-start}
.coluna{flex:1 1 0;min-width:0;background:var(--f);border-radius:20px;padding:12px}
.coluna.vazia{flex:0 0 46px;padding:14px 0;min-height:200px;display:flex;justify-content:center}
.coluna h2{display:flex;justify-content:space-between;margin:2px 4px 10px;font:650 14px/1.3 var(--sans);letter-spacing:0;color:var(--t)}
.coluna.vazia h2{writing-mode:vertical-rl;margin:0;gap:8px}
.us{position:relative;display:block;background:var(--card);border:1px solid transparent;border-radius:16px;padding:12px 13px;margin-bottom:9px;box-shadow:0 1px 3px rgba(25,30,80,.07)}
a.us:hover{border-color:var(--c)}
[data-tema=escuro] .coluna{background:var(--card);box-shadow:inset 0 2px 0 var(--c),0 0 0 1px var(--line)}
[data-tema=escuro] .coluna .us{background:var(--soft)}
.us .topo{display:flex;justify-content:space-between;gap:6px;align-items:center;margin-bottom:7px}
.us .topo .pil{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.us strong{display:block;font-weight:600;line-height:1.35}
.us .pe{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 8px;font-size:12px;color:var(--muted);margin-top:7px}
.us .pe .corta{flex:1 1 8em;min-width:0}
.us .quando{flex:none;margin-left:auto}
.us>.mini{display:block;margin-top:4px}
.us .pils{margin-top:8px;gap:4px}
.us .pils .pil{border-radius:10px;white-space:nowrap}
.us .esp{margin-top:8px;padding-top:8px;border-top:1px solid var(--line);font-size:12.5px;color:var(--muted)}
.us .esp:not(.corta){display:block}
.segs{display:flex;gap:4px;margin-top:10px}
.segs i{flex:1;height:6px;border-radius:4px;background:var(--track)}
.segs i.f{background:var(--verde)}
.segs i.a{background:var(--c);height:8px;margin-top:-1px}
.segs i.r{background:var(--erro)}
.pilha{position:relative;margin-bottom:16px}
.pilha>summary{list-style:none;cursor:pointer;background:var(--card);border-radius:16px;padding:12px 14px;font-weight:600;box-shadow:0 7px 0 -3px color-mix(in srgb,var(--card) 70%,var(--c)),0 13px 0 -6px color-mix(in srgb,var(--card) 45%,var(--c))}
.pilha summary b{float:right;font:400 22px/1 var(--serifa)}
.pilha[open]>summary{box-shadow:none;margin-bottom:8px}
.pilha li a{display:block;padding:7px 10px;border-radius:10px;font-size:12.5px;line-height:1.35}
.pilha li a:hover{background:var(--soft)}
.eps>li>.us{margin:0;height:100%}
.eps+.fim,.mudo+.fim{margin-top:16px}

/* alerts, US page */
.item>.pil,.item>.ico{flex:none}
.item .pils{margin-top:6px}
.item>.id{flex:1;min-width:0;white-space:normal;overflow-wrap:anywhere}
.infos>summary{cursor:pointer;font-weight:600;color:var(--muted);padding:10px 0;border-top:1px solid var(--line)}
.duas{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:18px;align-items:start}
.duas>*{display:flex;flex-direction:column;gap:18px;min-width:0}

/* text of a note, in the US page and in the drawer */
.md{overflow-wrap:anywhere;font-size:14.5px;line-height:1.62}
.md>*{margin:0 0 10px}
.md>*:last-child{margin-bottom:0}
.md ul,.md ol{padding-left:20px}
.md ul{list-style:disc}
.md ol{list-style:decimal}
.md li{margin-bottom:6px}
.md a{color:var(--azul-t);text-decoration:underline}
.md code{font:.87em var(--mono);background:var(--soft);border-radius:5px;padding:1px 5px}
.md pre{margin:0;padding:10px 12px;background:var(--soft);border-radius:6px;font-size:var(--f-sm);line-height:1.5}
.md pre code{padding:0;background:none;overflow-wrap:normal}
.md table{border-collapse:collapse;width:100%;font-size:13px}
.md th,.md td{text-align:left;padding:8px 10px;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:normal;min-width:7ch}
.md td code{white-space:nowrap}
.rolagem{overflow-x:auto;max-width:100%}
.cartao .botao+.md{margin-top:12px}

.mudou{outline:2px solid var(--accent);outline-offset:1px}

/* US-151: element rules of the new screens, kept out of the text of the other ones */
:where(.inicio,.larga,.escritorio,.gav,.trilho) ul,:where(.inicio,.larga,.escritorio,.gav,.trilho) ol{list-style:none}
:where(.inicio,.larga,.escritorio,.gav,.trilho) a{color:inherit;text-decoration:none}
:where(.inicio,.larga,.escritorio,.gav,.trilho) button{font:inherit;color:inherit;cursor:pointer;border:0;background:none}
:where(.inicio,.larga,.escritorio,.gav) h1,:where(.inicio,.larga,.escritorio,.gav) h2{font-family:var(--serifa);font-weight:400;letter-spacing:-.015em}
:where(.inicio,.larga,.escritorio,.gav) .id{font:600 11.5px/1.4 var(--mono);color:var(--muted);white-space:nowrap}
.mudo{color:var(--muted)}
.mini{font-size:12px}
.corta{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.uma{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* rail */
.marca{width:44px;height:44px;border-radius:50%;background:var(--azul);color:#fff;display:grid;place-items:center;font:400 23px/1 var(--serifa);margin-bottom:10px;flex:none}
[data-tema=escuro] .marca{background:#3f5bdc}
.nav{position:relative;width:44px;height:44px;padding:0;border-radius:14px;display:grid;place-items:center;color:var(--muted);flex:none}
.nav:hover{background:var(--soft)}
.nav[aria-current]{background:var(--rail-on);color:var(--azul-t)}
.nav svg{width:21px;height:21px;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round}
.nav .dica{position:absolute;left:52px;background:var(--text);color:var(--bg);font-size:12px;font-weight:600;padding:4px 10px;border-radius:8px;white-space:nowrap;opacity:0;pointer-events:none;z-index:9}
.nav:hover .dica,.nav:focus-visible .dica{opacity:1}
.nav .bolha{position:absolute;top:4px;right:2px;min-width:17px;height:17px;border-radius:9px;background:var(--rosa-t);color:var(--card);font:700 10.5px/17px var(--sans);text-align:center}
.pe-anel{display:flex;flex-direction:column;align-items:center;width:56px;border-radius:12px;padding:4px 0;margin-top:4px}
.pe-anel:hover{background:var(--soft)}
.pe-anel[aria-current]{background:var(--rail-on)}
.pe-anel .av{position:relative;display:block;width:42px;height:42px}
.pe-anel .av svg{width:100%;height:100%}
.pe-anel b{position:absolute;inset:0;display:grid;place-items:center;font-size:12.5px;font-weight:650}
.pe-anel small{font-size:11.5px;font-weight:600;color:var(--muted);line-height:1.2;margin-top:2px}

/* home: cards */
.inicio{display:grid;grid-template-columns:minmax(0,1fr) 312px;gap:22px;align-items:start}
.centro{display:flex;flex-direction:column;gap:18px;min-width:0;width:100%;max-width:1180px;margin:0 auto}
.cartao{background:var(--card);border-radius:22px;box-shadow:var(--sombra);padding:20px 22px;min-width:0}
.tcab{display:flex;gap:12px;align-items:flex-start;margin-bottom:16px}
.tcab h2{font-size:23px;line-height:1.15}
.tcab p{color:var(--muted);font-size:13px;margin-top:2px}
.tcab .dir{margin-left:auto;text-align:right;flex:none}
.ico{width:36px;height:36px;flex:none;border-radius:11px;background:var(--f);color:var(--t);display:grid;place-items:center}
.ico svg,.selao svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.ico.cheio{background:var(--p2);color:var(--pt,#fff)}
.pil{display:inline-block;background:var(--f);color:var(--t);border-radius:99px;padding:2px 10px;font-size:12px;font-weight:600;line-height:1.5}
.medidor{display:block;height:6px;border-radius:6px;background:var(--track);overflow:hidden}
.medidor i{display:block;height:100%;border-radius:6px;background:var(--c)}
.volta{color:var(--muted);font-weight:600;font-size:13px}
.volta:hover{color:var(--text)}

/* home: opening */
.so-dia{--s1:#ffb99c;--s2:#f3868f;--s3:#a660c4;--s4:#4a46bd;--sol:#ff9a62;--sol2:#ffcdb0}
.abre{position:relative;overflow:hidden;border-radius:26px;background:var(--s0);color:var(--tinta);min-height:262px;padding:22px 28px;display:flex;align-items:center;gap:24px;box-shadow:var(--sombra)}
.abre>svg.ceu{position:absolute;inset:0;width:100%;height:100%}
.abre>div,.abre>a{position:relative}
.abre .txt{flex:1;min-width:0}
.sol{fill:var(--sol)}.sol2{fill:var(--sol2)}.on1{fill:var(--s1)}.on2{fill:var(--s2)}.on3{fill:var(--s3)}.on4{fill:var(--s4)}.sombra{fill:#1b1440;opacity:.13}
.so-noite{display:none}[data-tema=escuro] .so-noite{display:inline}[data-tema=escuro] .so-dia{display:none}
[data-tema=escuro] .estrela{fill:#fff;opacity:.45}[data-tema=escuro] .estrela.viva{opacity:.95}[data-tema=escuro] .orbita{fill:none;stroke:#b9b4ff;stroke-width:.7;opacity:.17}[data-tema=escuro] .sat{fill:#ffc9a3}[data-tema=escuro] .sat.b{fill:#b9b4ff}[data-tema=escuro] .planeta{fill:#06060b}
[data-tema=escuro] .abre{box-shadow:0 0 0 1px #1d1d28}
.vivo{font-size:12px;font-weight:650;display:flex;gap:8px;align-items:baseline}
.vivo i{width:8px;height:8px;flex:none;border-radius:50%;background:#12a06d}
.vivo.fora i{background:var(--ambar)}
.abre h1{font-size:clamp(34px,3.5vw,50px);line-height:1.04;margin:6px 0 4px}
.abre h1 em{display:block}
.abre .frase{font-size:15px;font-weight:500}
.vidros{display:flex;gap:10px;margin-top:16px;flex-wrap:wrap}
.vidro{min-width:128px;background:var(--vidro);border:1px solid var(--vb);border-radius:16px;padding:8px 13px 10px}
.vidro span{font-size:12px;font-weight:600}
.vidro b{display:block;font:400 25px/1.15 var(--serifa)}
.vidro b small{font:500 12.5px var(--sans)}
.vidro .medidor{height:4px;margin-top:4px;background:color-mix(in srgb,var(--tinta) 18%,transparent)}
.vidro .medidor i{background:var(--tinta)}
.anel{width:222px;height:222px;flex:none;border-radius:50%;background:var(--vidro);border:1px solid var(--vb);box-shadow:0 14px 30px rgba(27,20,64,.22)}
.anel svg{width:100%;height:100%;display:block}
.tique{stroke:var(--tinta);stroke-width:.5;opacity:.45}
.falta{opacity:.3}
.anel .meio{position:absolute;inset:43px;border-radius:50%;background:var(--card);color:var(--text);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;font-size:12px;line-height:1.25;padding:8px}
.anel strong{font-weight:650;font-size:13.5px;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.anel .meio b{font:400 24px/1.1 var(--serifa);margin-top:3px}
.olho{font-size:12px;font-weight:650;color:var(--azul-t)}

/* home: blocks */
.blocos{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:14px}
.bloco{position:relative;overflow:hidden;display:block;background:var(--f);border:1px solid color-mix(in srgb,var(--c) 26%,transparent);border-radius:20px;padding:14px 16px 16px}
.bloco::after{content:"";position:absolute;width:86px;height:86px;border-radius:50%;right:-20px;top:-22px;background:var(--c);opacity:.2}
.bloco .rot{display:flex;gap:9px;align-items:center;font-weight:650;font-size:13px;color:var(--t);line-height:1.2}
.bloco .ico{width:30px;height:30px;border-radius:9px;background:var(--t);color:var(--card)}
.bloco .ico svg{width:16px;height:16px}
.bloco b{display:block;font:400 34px/1.1 var(--serifa);margin-top:7px}
.bloco b small{font:500 13px var(--sans);color:var(--muted)}
.bloco p{font-size:12.5px;color:var(--muted);line-height:1.35;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bloco .medidor{margin-top:11px;background:color-mix(in srgb,var(--c) 20%,var(--card))}
a.bloco:hover,.ep:hover{border-color:var(--c)}
[data-tema=escuro] .bloco{background:var(--card);border-color:var(--line)}[data-tema=escuro] .bloco::after{display:none}[data-tema=escuro] .bloco .rot{color:var(--text)}[data-tema=escuro] .bloco .ico{background:var(--f);color:var(--c)}[data-tema=escuro] .bloco .medidor{background:var(--track)}[data-tema=escuro] a.bloco:hover{border-color:var(--c)}

/* home: stages */
.etapas{display:flex;flex-direction:column;gap:12px}
.lin{display:grid;grid-template-columns:minmax(0,190px) minmax(0,1fr);gap:16px;align-items:center}
.lin .q strong{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;font-weight:600;line-height:1.3}
.tr{display:flex;gap:5px;min-width:0;align-items:stretch}
.et{flex:1 1 0;min-width:0;min-height:70px;border-radius:14px;border:1px solid transparent;background:var(--f);color:var(--t);padding:8px 9px;font-size:12px;line-height:1.3;overflow:hidden}
.et b{display:block;font-weight:650;overflow-wrap:break-word;line-height:1.25}
.et .nu{font-size:12px;font-weight:650}
.et .oque{display:block;margin-top:2px;line-height:1.3}
.et.feito{background:var(--t);color:var(--card)}
.et.atual{flex:2.4 1 0;background:var(--p2);color:var(--pt,#fff);box-shadow:0 8px 18px color-mix(in srgb,var(--c) 34%,transparent)}
.et.atual b{font-size:14px}
.et.atual+.et{flex-grow:1.7}
.et.reprovado{background:var(--rosa-f);color:var(--rosa-t);border:1px dashed var(--rosa)}
[data-tema=escuro] .et{background:transparent;border-color:var(--line);color:var(--muted)}[data-tema=escuro] .et b{color:var(--t)}[data-tema=escuro] .et.feito{background:var(--soft);border-color:transparent;color:var(--t)}[data-tema=escuro] .et.atual{background:var(--p2);color:var(--pt,#fff);border-color:transparent;box-shadow:0 0 26px color-mix(in srgb,var(--c) 26%,transparent)}[data-tema=escuro] .et.atual b{color:inherit}[data-tema=escuro] .et.reprovado{background:var(--rosa-f);color:var(--rosa-t);border-color:var(--rosa)}
.rodape{display:flex;gap:6px 12px;align-items:center;flex-wrap:wrap;border-top:1px solid var(--line);margin-top:16px;padding-top:13px}
.rodape .volta{margin-left:auto}

/* home: epics and latest notes */
.dois{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,1fr);gap:18px;align-items:start}
.eps{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:12px}
.ep{display:flex;gap:12px;align-items:flex-start;border:1px solid var(--line);background:var(--card);border-radius:18px;padding:14px 16px}
.ep.cheio{background:var(--f);border-color:color-mix(in srgb,var(--c) 26%,transparent)}
.ep .m{flex:1;min-width:0}
.ep .l{display:flex;justify-content:space-between;gap:10px;align-items:baseline}
.ep strong{font-weight:650}
.ep .pc{white-space:nowrap;font:400 22px/1 var(--serifa);color:var(--t)}
.ep p{font-size:12.5px;color:var(--muted);margin:3px 0 9px}
.selao{width:42px;height:42px;border-radius:13px;background:var(--p2);color:var(--pt,#fff);display:grid;place-items:center;flex:none}
.selao svg{width:21px;height:21px}
.quads{display:flex;gap:4px;flex-wrap:wrap}
.quads i{font:650 11.5px/1 var(--sans);font-style:normal;background:var(--card);color:var(--t);border:1.5px solid var(--c);border-radius:7px;padding:4px 6px}
.item{display:flex;gap:12px;align-items:flex-start;padding:11px 0;border-top:1px solid var(--line)}
.item:first-child{border-top:0}
.item .m{flex:1;min-width:0}
.item strong{font-weight:600;display:block;line-height:1.35}
.item a:hover strong{text-decoration:underline}
.item p{font-size:12.5px;color:var(--muted);line-height:1.4;margin-top:2px}

/* home: the "next" column */
.lado{position:sticky;top:14px;height:calc(100vh - 28px);min-width:0;display:flex;flex-direction:column;overflow:auto;scrollbar-width:thin;scrollbar-color:var(--line) transparent;padding:18px 16px;background:var(--card);border-radius:22px;box-shadow:var(--sombra)}
.lado .tcab{margin-bottom:12px}
.lado .tcab h2{font-size:25px}
.lado h3{display:flex;justify-content:space-between;color:var(--text);font-size:13.5px;font-weight:650;margin:16px 0 8px}
.passo{display:flex;gap:11px;align-items:flex-start;background:var(--soft);border-radius:15px;padding:10px 11px;margin-bottom:7px}
.passo.on{background:var(--rail-on)}
.passo .b{width:4px;border-radius:4px;background:var(--c);flex:none;align-self:stretch}
.passo .m{flex:1;min-width:0}
.passo strong{display:block;font-weight:600;font-size:13.5px;line-height:1.35}
.passo strong.corta{display:-webkit-box}
.passo p{font-size:12.5px;color:var(--muted)}
.passo .pil{flex:none;font-size:11.5px;padding:1px 8px}
.atalho{display:block;font-weight:600;font-size:13px;color:var(--muted);padding:6px 4px}

/* side drawer and people */
.ava{width:22px;height:22px;flex:none;border-radius:50%;background:var(--p2);color:var(--pt,#fff);font-size:9.5px;font-weight:700;display:grid;place-items:center;box-shadow:0 0 0 2px var(--card)}
.gav{position:fixed;z-index:1000;right:14px;top:14px;bottom:14px;width:min(430px,calc(100vw - 28px));background:var(--card);color:var(--text);border-radius:22px;box-shadow:0 18px 60px rgba(12,16,58,.34);border:1px solid var(--line);display:flex;flex-direction:column;overflow:hidden;animation:gav .18s ease-out}
@keyframes gav{from{transform:translateX(24px);opacity:0}}
.gvt{display:flex;align-items:center;gap:9px;padding:12px 13px 10px 20px;border-bottom:1px solid var(--line)}
.gvt .olho{margin:0}
.gvt .espaco{flex:1 1 auto;display:block}
.gvb{width:36px;height:36px;border-radius:50%;flex:none;padding:0}
.gav .gvb{background:var(--soft)}
.gav .gvb:hover{background:var(--line)}
.gvt .gvb:first-child{margin-left:-8px}
.gav .inteira{font-size:13px;font-weight:600;color:var(--azul-t);text-decoration:underline;text-underline-offset:3px;white-space:nowrap}
.gvc{overflow:auto;padding:16px 20px 26px;font-size:14px;line-height:1.5;overscroll-behavior:contain}
.gvc h2{font:400 24px/1.2 var(--serifa);margin-bottom:9px}
.gvc .pils{display:flex;gap:7px;flex-wrap:wrap;align-items:center}
.gvs{margin-top:18px}
.gvs h3{font-size:12.5px;font-weight:650;color:var(--muted);margin-bottom:6px}
.gvs.pede{background:var(--rosa-f);border-radius:14px;padding:11px 13px}
.gvs.pede h3{color:var(--rosa-t)}
.gvs.pede p{margin-top:5px;font-size:14px}
.gvs.pede ol{list-style:decimal;padding-left:19px;margin-top:5px}
.gvs.pede li{margin-bottom:5px}
.gvc .md{font-size:14px;overflow-wrap:anywhere}
.etq{display:flex;gap:10px;align-items:center}
.etq>:first-child{flex:1}
.gvu{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:10px;align-items:center;padding:8px 0;border-top:1px solid var(--line)}
.gvu:hover{text-decoration:underline}
.gve{margin-top:9px}
.gve li{display:grid;grid-template-columns:18px minmax(0,1fr) auto;grid-auto-flow:column;gap:8px;align-items:center;padding:6px 0}
.gve li>*{grid-row:1}
.gve .mk{color:var(--muted);text-align:center}
.gve .gvok .mk{color:var(--verde-t);font-weight:700}
.gve .gvag{font-weight:650}
.gve .gvag .mk{color:var(--azul)}
.gve .gvno .mk{color:var(--erro-t);font-weight:700}
.gve small{font-weight:500;color:var(--muted)}
.gve button{padding:0;border-radius:50%}
.gve .ava{width:27px;height:27px;font-size:10.5px}
.gvk li{font:500 12.5px/1.5 var(--mono);overflow-wrap:anywhere;padding:3px 0}
.gvf li{padding:7px 0;border-top:1px solid var(--line)}
.gvf li:first-child{border-top:0}
.gvf a:hover{text-decoration:underline}
.gvp{display:flex;gap:14px;align-items:center}
.gvp>div{flex:1;min-width:0}
.gvp h2{margin:0}
.gvp .ava{width:52px;height:52px;font-size:16px}
.moe{display:inline-flex;align-items:center;gap:6px;font-weight:650}
.moe i{width:15px;height:15px;border-radius:50%;background:#f5c542;border:2px solid #a87400;flex:none}
.soct{display:flex;justify-content:space-between;align-items:center;gap:10px}
.bord{font:400 17px/1.3 var(--serifa);font-style:italic;margin:3px 0 8px}
.socr{display:flex;gap:6px 14px;flex-wrap:wrap;margin-top:9px;font-size:13px}
.socr>span{display:inline-flex;align-items:center;gap:6px}
.socr button.pil{background:var(--f);color:var(--t)}
.et.et-feitas,.et.et-mais,.et.atual+.et.et-mais{flex:0 0 auto;white-space:nowrap}
.et .oque{overflow-wrap:break-word}
/* US page: every stage with its text */
.lin.so{grid-template-columns:minmax(0,1fr)}
.lin.so .tr{flex-wrap:wrap}
.lin.so .et{flex:1 1 84px}
.lin.so .et.atual{flex:2.4 1 150px}

/* the office */
.escritorio{display:flex;flex-direction:column;gap:18px;width:100%;max-width:1480px;margin:0 auto;padding-bottom:30px}
.tit{display:flex;gap:16px;align-items:flex-end;padding-top:10px}
.tit>div:first-child{flex:1;min-width:0}
.tit h1{font-size:clamp(32px,3.6vw,46px);line-height:1.05}
.tit .olho{color:var(--muted);margin:0 0 2px}
.tit .dir{margin-left:auto;align-self:center}
.minis{display:flex;gap:10px;flex-wrap:wrap}
.mini2{display:flex;gap:10px;align-items:center;background:var(--card);border-radius:16px;box-shadow:var(--sombra);padding:9px 16px 9px 11px;text-align:left;font-size:12.5px;color:var(--muted);line-height:1.3}
.mini2 b{display:block;color:var(--text);font-size:14.5px;font-weight:650}
.mini2 b small{font-size:12px;font-weight:500;color:var(--muted)}
.mini2 .ico{width:32px;height:32px}
.mini2 .ico svg{width:17px;height:17px}
.gbar{display:flex;gap:10px 16px;align-items:center;flex-wrap:wrap;padding:0 20px 14px}
.gbar .filtros{margin:0}
.gbar .espaco{flex:1}
.g0{padding:0 0 12px}
.filtros{display:flex;gap:6px;flex-wrap:wrap;background:var(--soft);border-radius:99px;padding:4px;margin-bottom:8px;width:fit-content;max-width:100%}
.filtros a,.filtros button{display:inline-flex;align-items:center;justify-content:center;border-radius:99px;padding:5px 13px;font-weight:600;font-size:13px;color:var(--muted);min-height:32px;text-decoration:none}
.filtros a[aria-current],.filtros button[aria-pressed=true]{background:#14183a;color:#fff}
[data-tema=escuro] .filtros a[aria-current],[data-tema=escuro] .filtros button[aria-pressed=true]{background:#f3f3f8;color:#0e0e15}
.escritorio select{font:600 13px var(--sans);color:var(--text);background:var(--card);border:1px solid var(--line);border-radius:99px;padding:6px 12px;min-height:34px;max-width:100%}
.par2{display:flex;flex-direction:column;gap:18px}
.par2>*{min-width:0}
.par2.lado2{display:grid;grid-template-columns:minmax(0,1fr) 372px;align-items:start}
.lado2 .palco{min-width:0}
.cartao.escr{padding:16px 0 14px;overflow:hidden}
.chamada{display:flex;gap:10px;align-items:center;width:fit-content;margin:0 20px 13px;background:var(--rosa-f);color:var(--rosa-t);border-radius:13px;padding:9px 14px;font-size:13.5px}
.escritorio a.chamada{color:var(--rosa-t)}
.chamada svg{width:19px;height:19px;fill:none;stroke:currentColor;stroke-width:1.8;flex:none}
.chamada:hover span{text-decoration:underline}
.rolmapa{overflow-x:auto}
.palco{position:relative;z-index:1;min-width:900px;overflow:clip}   /* the people stack inside: under the bar and the drawer */
.palco canvas{display:block;width:100%;height:auto;image-rendering:pixelated}
.mapa{position:absolute;inset:0}
.semdesenho{padding:12px 20px}
.semestante{padding:0 20px}
.pemapa{padding:12px 20px 0}
.placa{position:absolute;transform:translate(-50%,-50%);background:#14183a;color:#fff;font-size:12px;font-weight:650;border-radius:8px;padding:2px 10px;white-space:nowrap;z-index:1}
.placa i{display:inline-block;font-style:normal;background:#fff;color:#14183a;border-radius:99px;min-width:17px;text-align:center;font-size:11px;padding:0 5px;margin-left:6px}
[data-tema=escuro] .placa{background:#0e0e15;box-shadow:0 0 0 1px rgba(255,255,255,.18)}
.escritorio .pers{position:absolute;width:40px;height:62px;padding:0;transform:translate(-50%,-92%)}
.escritorio .pers:focus-visible{outline:3px solid var(--azul);border-radius:10px}
:where(.pers) .nome{position:absolute;left:50%;top:100%;transform:translate(-50%,-4px);display:flex;flex-direction:column;align-items:center;gap:1px;color:#fff;font-size:11.5px;line-height:1.3;white-space:nowrap}
:where(.pers) .nome b{display:flex;align-items:center;gap:4px;background:rgba(20,24,58,.9);border-radius:7px;padding:1px 7px;font-weight:650}
:where(.pers) .nome b.com{padding-left:4px}
:where(.pers) .quem-e{max-width:96px;overflow:hidden;text-overflow:ellipsis}
.pers:hover .quem-e,.pers:focus-visible .quem-e,.pers.escolhida .quem-e{max-width:none}
/* the whole name on hover and focus; near a wall it grows inwards */
:where(.pers) .longo,.pers:hover .curto,.pers:focus-visible .curto,.pers.escolhida .curto{display:none}
.pers:hover .longo,.pers:focus-visible .longo,.pers.escolhida .longo{display:inline}
.pers.bdir:hover .nome,.pers.bdir:focus-visible .nome,.pers.bdir.escolhida .nome{left:auto;right:0;transform:translateY(-4px)}
.pers.besq:hover .nome,.pers.besq:focus-visible .nome,.pers.besq.escolhida .nome{left:0;transform:translateY(-4px)}
:where(.pers) .nome em{font-style:normal;font-weight:600;opacity:.85}
:where(.pers) .nome i{font-style:normal;font-size:11px;font-weight:650;background:var(--p2);color:var(--pt,#fff);border-radius:6px;padding:0 6px;box-shadow:0 0 0 1.5px rgba(255,255,255,.75);display:flex;max-width:76px}
:where(.pers) .nome i span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lp{display:inline-grid;place-items:center;width:13px;height:13px;border-radius:50%;font:700 9px/1 var(--sans);flex:none;background:#ffb070;color:#3a1c00}
.pers:hover .nome b,.pers.escolhida .nome b{background:#2f54e0}
.pers:hover .nome i,.pers.escolhida .nome i{max-width:none}
[data-tema=escuro] :where(.pers) .nome b{background:rgba(9,9,15,.94)}
.pers.chama .nome b,[data-tema=escuro] .pers.chama .nome b{background:#ffcf4d;color:#2d1d00}
.balao{position:absolute;left:50%;bottom:calc(100% - 6px);transform:translateX(-50%);background:#fff;color:#14183a;border-radius:10px;font-size:12px;font-weight:600;line-height:1.35;padding:3px 9px;white-space:nowrap;box-shadow:0 3px 8px rgba(15,18,60,.28);display:none}
.balao::after{content:"";position:absolute;left:50%;top:100%;margin-left:-5px;border:5px solid transparent;border-top-color:#fff}
.pers.ativo .balao{display:block}
.pers.anda .balao{display:none}
.pers.chama .balao{background:#ff9445;color:#2a1400}
.pers.chama .balao::after{border-top-color:#ff9445}
.pers.fala .balao,.pers.anda.fala .balao{display:block;background:#fff;color:#14183a}
.pers.fala .balao::after{border-top-color:#fff}
.pers.alto .balao{bottom:calc(100% + 20px)}
.pers.alto .balao::after{border-width:26px 5px 0;margin-left:-5px}
.mapa.cheio .pers.alto .balao{bottom:calc(100% - 6px)}
.mapa.cheio .pers.alto .balao::after{border-width:5px}
.mapa.cheio .balao{font-size:11.5px;padding:1px 7px}
.pers.bdir .balao{left:auto;right:0;transform:none}
.pers.bdir .balao::after{left:auto;right:15px}
.pers.besq .balao{left:0;transform:none}
.pers.besq .balao::after{left:20px}
.pers.fala{z-index:700 !important}
.pers:hover,.pers:focus-visible,.pers.escolhida{z-index:800 !important}
.soh .pers:not(.ativo) .nome,.pers.aperto .nome{opacity:0}
.soh .pers:hover .nome,.soh .pers:focus-visible .nome,.pers.aperto:hover .nome,.pers.aperto:focus-visible .nome,.pers.aperto.escolhida .nome{opacity:1}
.escritorio .estante{position:absolute;z-index:5;padding:0;border-radius:8px}
.estante span{position:absolute;left:50%;bottom:-9px;transform:translateX(-50%);background:#14183a;color:#fff;font-size:11.5px;font-weight:650;border-radius:99px;padding:1px 9px;white-space:nowrap}
.estante:hover,.estante:focus-visible{box-shadow:0 0 0 3px #ffd36b}
.ficha{position:absolute;top:9%;width:min(360px,46%);max-height:82%;overflow:auto;z-index:900;background:var(--card);color:var(--text);border-radius:18px;box-shadow:0 14px 40px rgba(12,16,58,.42);padding:15px 17px;font-size:13.5px;line-height:1.45}
.fc{display:flex;gap:11px;align-items:center;margin-bottom:11px}
.fc>div{flex:1;min-width:0}
.fc .ava{width:36px;height:36px;font-size:12px}
.fc strong{display:block;font:400 20px/1.15 var(--serifa)}
.fc small,.fl>small{font-size:12.5px;color:var(--muted)}
.escritorio .fx1{width:32px;height:32px;border-radius:50%;background:var(--soft);flex:none;padding:0}
.fl{display:grid;grid-template-columns:104px minmax(0,1fr);gap:8px;padding:6px 0;border-top:1px solid var(--line)}
.fl .pils{display:flex;gap:6px;flex-wrap:wrap}
.pede{background:var(--rosa-f);border-radius:14px;padding:11px 13px;margin-bottom:10px}
.pede small{display:block;font-size:12.5px;font-weight:600;margin-bottom:4px}
.pede p{margin-top:5px;font-size:14px}
.escritorio .pede ol{list-style:decimal;padding-left:19px;margin-top:5px}
.pede li{margin-bottom:5px}
.peds li{margin:8px 0}
.ficha .volta{display:inline-block;margin-top:8px}
.escritorio .skl{display:flex;justify-content:space-between;gap:10px;align-items:center;width:100%;text-align:left;padding:0}
.skl b,.skl small{display:block}
.skl small{color:var(--muted);font-size:12.5px}
.skl>span:first-child{flex:1;min-width:0}
.skl .pil{flex:none;white-space:nowrap}
.skl .corta{display:-webkit-box;-webkit-line-clamp:1}
.skl:hover b{text-decoration:underline}
.soc{background:var(--soft);border-radius:14px;padding:10px 13px;margin:9px 0}
.soc .pils{display:flex;gap:6px;flex-wrap:wrap}
.soc>small{font-size:12.5px}
.decs{overflow:auto;max-height:560px;margin:0 -8px 10px 0;padding-right:8px}
.decs>li{border-top:1px solid var(--line);padding:13px 0;font-size:13.5px;line-height:1.45}
.decs>li:first-child{border-top:0;padding-top:0}
.decs .pils{display:flex;gap:6px;flex-wrap:wrap}
.dt{display:flex;gap:11px;align-items:center;margin-bottom:7px}
.escritorio .dt button{padding:0;border-radius:50%;flex:none}
.dt .ava{width:34px;height:34px;font-size:12px}
.dt strong{display:block;font-weight:650;line-height:1.3}
.dt small{font-size:12.5px;color:var(--muted)}
.dt a:hover strong{text-decoration:underline}
.decs p{margin-top:7px}
.escritorio .decs ol{list-style:decimal;padding-left:19px;margin-top:7px}
.decs ol li{margin-bottom:5px}
.paral .tcab{flex-wrap:wrap}
.fx{display:grid;grid-template-columns:170px minmax(0,1fr);gap:16px;align-items:center;padding:6px 0}
.pes{display:flex;gap:11px;align-items:center;min-width:0}
.pes .ava{width:30px;height:30px;font-size:11px}
.pes strong{display:block;font-weight:600;line-height:1.25}
.pes small{display:block;font-size:12px;color:var(--muted)}
.fxg{display:flex;flex-direction:column;gap:4px;min-width:0}
.fxt{position:relative;height:28px;border-radius:9px;background:var(--soft);overflow:hidden}
.fxt i{position:absolute;top:2px;bottom:2px;border-radius:8px;background:color-mix(in srgb,var(--c) 34%,var(--card));color:var(--text);font-style:normal;font-size:12px;font-weight:600;line-height:24px;padding:0 9px;white-space:nowrap;overflow:hidden;border:1px solid color-mix(in srgb,var(--c) 45%,transparent)}
.fxt i:empty,.fxt i>.so-leitor:only-child{padding:0}
.fxt i.correndo{border-right:3px solid var(--c)}
.fxh .fxt{background:none;height:20px;font-size:12px;color:var(--muted);overflow:visible}
.fxh .fxt span{position:absolute;transform:translateX(-50%);white-space:nowrap}
.fxh .fxt span:first-child{transform:none}
.fxh .fxt span:last-child{transform:translateX(-100%)}
.aviso2{display:flex;gap:12px;align-items:center;background:var(--f);border-radius:14px;padding:10px 14px;font-size:13.5px;margin:0 0 12px}
.aviso2 svg{width:19px;height:19px;flex:none;fill:none;stroke:var(--t);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.paral>.mudo{margin-top:8px}
.grs{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:14px;align-items:start}
.gr{background:var(--soft);border-radius:18px;padding:13px}
.gr h3{font-size:14px;font-weight:650;margin-bottom:9px}
.gr>p{margin:-5px 0 9px}
.esp2{border:1.5px dashed var(--line);background:none}
.escritorio .jt{display:block;background:var(--card);border-radius:13px;border-left:4px solid var(--c);padding:9px 12px;margin-bottom:8px}
.jt strong{display:block;font-weight:600;line-height:1.3}
.jt small{font-size:12px;color:var(--muted)}
.jt:hover strong{text-decoration:underline}
.dois.escd{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr)}
.escd>*{min-width:0}
.escd .tcab{flex-wrap:wrap}
.pres{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 26px}
.pres li{display:flex;gap:11px;align-items:center;padding:9px 0;border-top:1px solid var(--line)}
.pres li:nth-child(-n+2){border-top:0}
.escritorio .pres button{display:flex;gap:11px;align-items:center;width:100%;text-align:left;padding:0}
.pres button:hover strong{text-decoration:underline}
.pres .m{display:block;flex:1;min-width:0}
.pres strong{display:block;font-weight:600;line-height:1.25}
.pres small{font-size:12.5px;color:var(--muted)}
.pres .ava{width:32px;height:32px;font-size:11.5px}
.pres .cg{font-weight:500;color:var(--muted)}
.pres .copa{grid-column:1/-1}
.hist2{max-height:380px;overflow:auto;padding-right:6px}
.hgr{border:1px solid var(--line);border-radius:16px;margin-bottom:10px;overflow:hidden}
.hgt{display:flex;justify-content:space-between;gap:12px;align-items:baseline;background:var(--soft);padding:9px 13px;font-size:13px}
.hgt strong{display:block;font-weight:650;line-height:1.3}
.hgt small{font-size:12.5px;color:var(--muted)}
.hgt a:hover strong{text-decoration:underline}
.hgr li{display:grid;grid-template-columns:42px 28px minmax(82px,.8fr) minmax(0,1.2fr) auto;gap:10px;align-items:center;padding:6px 13px;font-size:13.5px}
.hgr li+li{border-top:1px solid var(--line)}
.hgr time,.hd{font-size:12.5px;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.rosto{display:inline-grid;place-items:center;flex:none}
.cara{width:33px;height:36px;image-rendering:pixelated;border-radius:10px;background:var(--soft);flex:none}
.cara.g{width:52px;height:56px;border-radius:14px}
.hgr .cara{width:28px;height:30px;border-radius:8px}
.hq strong{font-weight:650}
.hq small{font-size:12.5px;color:var(--muted)}
.ha i{font-style:normal;margin-right:7px}
.plac{display:grid;gap:4px}
.escritorio .plac button{display:flex;gap:12px;align-items:center;width:100%;text-align:left;padding:6px 8px;border-radius:12px}
.escritorio .plac button:hover{background:var(--soft)}
.plac button>span:nth-child(2){flex:1;min-width:0}
.plac strong{font-weight:650}
.plac small{color:var(--muted);font-size:12.5px}
.plac .medidor{margin:4px 0}
.h3d{font-size:14px;font-weight:650;margin-top:12px}
.rivs li{display:grid;grid-template-columns:1fr auto 1fr;gap:2px 14px;align-items:center;padding:9px 0;border-top:1px solid var(--line)}
.rivs li:first-child{border-top:0}
.rivs span:first-child{text-align:right}
.rivs b{font:400 19px var(--serifa)}
.rivs .ga{font-weight:650}
.rivs small{grid-column:1/-1;text-align:center;font-size:12.5px;color:var(--muted)}
.nota-c{color:var(--muted);font-size:13px}
.escritorio .nota-c a{text-decoration:underline}
/* US-151: roadmap */
/* the first lines bring the scrollbar: with its room kept, the card keeps its width and no line is drawn again */
html:has(.v-roadmap){scrollbar-gutter:stable}
.minis .mini2>svg{width:32px;height:32px;flex:none}
.cartao.gantt{padding:16px 0 14px}
.nave{display:flex;border:1px solid var(--line);border-radius:99px;overflow:hidden}
.nave button{padding:5px 13px;min-height:34px;font-weight:600;font-size:13px}
.nave button:hover{background:var(--soft)}
.nave button+button{border-left:1px solid var(--line)}
.chave{display:flex;gap:8px;align-items:center;font-size:13px;font-weight:600;color:var(--muted);min-height:34px}
.chave i{width:34px;height:20px;border-radius:99px;background:var(--cinza);position:relative}
.chave i::after{content:"";position:absolute;left:3px;top:3px;width:14px;height:14px;border-radius:50%;background:#fff}
.chave[aria-pressed=true]{color:var(--text)}
.chave[aria-pressed=true] i{background:#14183a}
[data-tema=escuro] .chave[aria-pressed=true] i{background:var(--azul)}
.chave[aria-pressed=true] i::after{left:17px}
.rm{overflow-x:auto;border-top:1px solid var(--line)}
.grade{position:relative;min-width:900px}
.gl{position:relative;display:grid;grid-template-columns:300px minmax(0,1fr)}
.gantt .gn{display:flex;align-items:center;gap:10px;padding:0 14px 0 20px;min-width:0;text-align:left;border-right:1px solid var(--line);background:var(--card);height:100%;width:100%}
.gt{position:relative;height:100%;overflow:hidden}
.gh{height:62px}
.gantt .gh .gn{justify-content:space-between;align-items:flex-end;padding-bottom:10px;border-bottom:1px solid var(--line)}
.gh strong{font-size:15px;font-weight:650}
.gh .gt{border-bottom:1px solid var(--line)}
.gantt .sm{position:absolute;top:8px;padding-left:8px;font-size:12px;font-weight:600;white-space:nowrap}
.gantt .dia{position:absolute;bottom:5px;text-align:center;font-size:12px;line-height:1.15}
.gantt .dia small{display:block;font-size:10.5px;color:var(--muted)}
.gantt .dia b{font-weight:600;display:inline-block;min-width:22px;border-radius:99px;padding:2px 3px}
.gantt .dia.f{color:var(--muted)}
.gantt .dia.h b{background:#14183a;color:#fff}
[data-tema=escuro] .gantt .dia.h b{background:#fff;color:#14183a}
.gs{position:absolute;top:0;bottom:0;width:1px;background:var(--line)}
.fds{position:absolute;top:0;bottom:0;background:color-mix(in srgb,var(--line) 32%,transparent)}
.gm{height:36px;font-size:12.5px}
.gantt .los{display:inline-block;width:10px;height:10px;transform:rotate(45deg);border:1.6px solid var(--roxo);border-radius:2.5px;background:var(--roxo-f);flex:none}
.marco{position:absolute;top:8px;min-height:18px;margin-left:-6px;display:flex;gap:8px;align-items:center;font-size:12px;white-space:nowrap}
.marco b{font-weight:600}
.marco.esq{flex-direction:row-reverse;transform:translateX(calc(-100% + 13px))}
.gg{height:34px}
.gantt .gg .gn{background:color-mix(in srgb,var(--f) 55%,var(--card));color:var(--t);font-size:13px}
.gg .gt{background:color-mix(in srgb,var(--f) 55%,transparent)}
.gg strong{font-weight:650}
.gantt .gg .ponto{width:10px;height:10px;border-radius:50%;background:var(--c);flex:none;margin:0 3px 0 4px}
.gg .mudo{white-space:nowrap;flex:none}
.gg .dobra{margin-left:auto;color:var(--muted)}
.gu{height:44px}
.gu .gn{font-size:13.5px}
.gu .gn:hover .uma{text-decoration:underline}
.gu .gn:focus-visible,.gg .gn:focus-visible{outline-offset:-2px}
.gu .gn>svg{width:20px;height:20px;flex:none}
.gu .gn .uma{flex:1;min-width:0}
.gu .gn .id{font-size:11.5px}
.gantt .ok{width:20px;height:20px;border-radius:50%;background:var(--p2);color:var(--pt,#fff);font-size:11.5px;font-weight:700;display:grid;place-items:center;flex:none}
.gantt .gu.sel .gn,.gantt .gu.sel .gt{background:var(--rail-on)}
.gu.apaga .gt>.gb,.gu.apaga .gf{opacity:.28}
.gb{position:absolute;top:7px;height:30px;border-radius:11px;background:color-mix(in srgb,var(--c) 30%,var(--card));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--c) 40%,transparent),0 2px 0 color-mix(in srgb,var(--c) 38%,transparent),0 6px 12px color-mix(in srgb,var(--c) 16%,transparent);display:flex;align-items:center;gap:7px;padding:0 5px;overflow:hidden;margin:0 1.5px;color:var(--text);font-size:12.5px}
.gb>*{position:relative;flex:none}
.gb b{font-weight:600}
.gb>b.uma{flex:1;min-width:0;padding-left:4px}
.gantt .gb .ok,.gb .pf{margin-left:auto}
.gb .pf{padding-right:6px}
.gb .pg{position:absolute;inset:0 auto 0 0;background:color-mix(in srgb,var(--c) 34%,transparent)}
.gb.prev{background:color-mix(in srgb,var(--c) 10%,var(--card));box-shadow:none;border:1.5px dashed color-mix(in srgb,var(--c) 75%,var(--card))}
.gb.corta-e{border-radius:0 11px 11px 0;margin-left:0}
.gb.corta-d{border-radius:11px 0 0 11px;margin-right:0}
.gb.corta-e.corta-d{border-radius:0}
.gf{position:absolute;top:13px;padding-left:9px;font-size:12px;white-space:nowrap;color:var(--muted);line-height:18px}
.gf b{font-weight:600;color:var(--text)}
.gf b span{font-weight:500;color:var(--muted)}
.deps{display:flex}
.deps i{width:14px;height:14px;border-radius:50%;background:var(--c);box-shadow:0 0 0 2px var(--card);margin-left:-4px}
.gantt .fundo{position:absolute;left:300px;right:0;top:62px;bottom:0;pointer-events:none}
.verts{position:absolute;left:300px;right:0;top:62px;bottom:0;pointer-events:none}
.vm{position:absolute;top:26px;bottom:0;border-left:1.5px dashed var(--line)}
.vh{position:absolute;top:0;bottom:0;border-left:2px solid var(--text);margin-left:-1px;font-style:normal}
.vh span{position:absolute;left:-1px;top:8px;transform:translateX(-50%);background:#14183a;color:#fff;border-radius:99px;font-size:11.5px;font-weight:600;padding:1px 9px;white-space:nowrap;overflow-wrap:normal}
[data-tema=escuro] .vh span{background:#fff;color:#14183a}
.fios{position:absolute;left:0;top:0;pointer-events:none;overflow:visible}
.fio{fill:none;stroke:var(--muted);stroke-width:1.6}
.ponta{fill:var(--muted)}
.fio.on{stroke:var(--azul);stroke-width:2.4}
.ponta.on{fill:var(--azul)}
.fio.off,.ponta.off{opacity:.2}
.pe-sel{display:flex;gap:8px 26px;align-items:center;flex-wrap:wrap;margin:12px 20px 0;background:var(--card);border:1px solid var(--line);border-radius:16px;box-shadow:0 10px 30px rgba(20,24,58,.18);padding:11px 16px}
.pe-sel .m{flex:1 1 240px;min-width:0}
.pe-sel strong{font-weight:650}
.pe-sel .pil{margin-left:4px}
.gantt>.foco-pe{position:sticky;bottom:12px;z-index:5}
.recado{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:12px 20px 0}
.nota-g{padding:12px 20px 0}
@media (max-width:1180px){.par2.lado2{display:flex;align-items:stretch}.lado2 .palco{min-width:900px}.decs{max-height:none}}
@media (max-width:719px){
  .escritorio{padding-bottom:10px}
  .tit{flex-wrap:wrap}
  .minis{width:100%}
  .mini2{flex:1;min-width:0;padding:8px;flex-direction:column;align-items:flex-start;gap:6px;overflow-wrap:normal}
  .gbar{padding:0 14px 12px}
  .gbar .espaco{display:none}
  .g0{padding:0 0 12px}
  .filtros a,.filtros button{min-height:44px}
  .escr .filtros{flex-wrap:nowrap;overflow-x:auto}
  .escr .filtros a{white-space:nowrap;flex:none}
  .escritorio select,.escritorio .fx1{min-height:44px}
  .escritorio .fx1{width:44px}
  .lado2 .paral{order:-1}
  .ficha{position:fixed;left:10px !important;right:10px !important;width:auto;top:auto;bottom:84px;max-height:62vh}
  .fl{grid-template-columns:90px minmax(0,1fr)}
  .fx{grid-template-columns:96px minmax(0,1fr);gap:8px}
  .fx .pes .ava{display:none}
  .fxh .fxt{overflow:hidden}
  .dois.escd,.pres{grid-template-columns:minmax(0,1fr)}
  .pres li:nth-child(2){border-top:1px solid var(--line)}
  .hgr li{grid-template-columns:40px 28px minmax(0,1fr) auto}
  .ha{grid-column:3;grid-row:2}
  .hgr li>time,.hgr li>.rosto,.hd{grid-row:1/3}
}

/* US-151: context, team and AIs */
.ponto{width:10px;height:10px;border-radius:50%;background:var(--c);flex:none;margin-top:5px}
.don{position:relative;width:196px;margin:0 auto 14px}.don svg{display:block}.don>div{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;line-height:1.3;color:var(--muted);font-size:13px}.don b{font:400 32px/1.1 var(--serifa);color:var(--text)}
.lm li{display:flex;gap:12px;padding:9px 0}.lm li>div{flex:1;min-width:0}.lm .l{display:flex;justify-content:space-between;gap:10px;margin-bottom:6px}.lm strong{font-weight:650}.lm small{font-size:12.5px;font-weight:400;color:var(--muted)}.lm .l>span{color:var(--muted);white-space:nowrap}.lm .l>span b{color:var(--text);font-weight:650}
.ctxt{display:flex;gap:22px;align-items:center;margin-bottom:12px}.ctxt .don{margin:0;width:120px;flex:none}.ctxt .don b{font-size:27px}.ctxt h2{font-size:26px}.ctx .lm small{display:block;margin-top:5px}
.tcards{display:grid;grid-template-columns:1.35fr 1fr 1fr 1fr;gap:16px}.tcard{position:relative;background:var(--card);border-radius:20px;box-shadow:var(--sombra);padding:16px 18px;min-height:142px;display:flex;flex-direction:column;justify-content:flex-end;overflow:hidden;font-size:13px;color:var(--muted)}.tcard>.ico{position:absolute;left:18px;top:16px}.tcard .canto{position:absolute;right:16px;top:18px;display:flex}.tcard .canto>*+*{margin-left:3px}.tcard b{font:400 32px/1.1 var(--serifa);color:var(--text)}.tcard b small{font:500 13.5px var(--sans);color:var(--muted)}.tcard p{font-size:12.5px}
.tcard.cheio{background:#5a3cc4;color:#fff;justify-content:flex-start}.tcard.cheio b{color:#fff;font-size:46px;margin:4px 0 8px}.tcard.cheio em{font-style:normal;font-weight:600;background:rgba(255,255,255,.2);border-radius:99px;padding:2px 10px}.tcard.cheio::after{content:"";position:absolute;right:-34px;top:-46px;width:190px;height:190px;border-radius:50%;background:rgba(255,255,255,.1)}[data-tema=escuro] .tcard.cheio{background:#4b3aa8}
.mb{position:absolute;right:22px;top:24px;height:58px;display:flex;gap:7px;align-items:flex-end;z-index:1}.mb i{width:9px;border-radius:5px;background:rgba(255,255,255,.45)}.mb i:last-child{background:#fff}
.canto .ava{width:26px;height:26px}.logo{width:26px;height:26px;border-radius:50%;background:var(--p2);color:var(--pt,#fff);display:grid;place-items:center;font-size:12px;font-weight:700;box-shadow:0 0 0 2px var(--card);flex:none}
.col2{display:flex;flex-direction:column;gap:18px;min-width:0}.col2.lado3{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr)}
.legc{display:flex;gap:4px 16px;flex-wrap:wrap;align-items:center;font-size:12.5px;color:var(--muted);margin-bottom:8px}.qd{display:inline-block;width:10px;height:10px;border-radius:3.5px;background:var(--c);margin-right:7px}
.orgc .tcab,.carga .tcab,.pai .tcab,.larga .tcab{flex-wrap:wrap}.orgc .tcab .legc{margin-left:auto}.carga .filtros{margin:0 0 0 auto}
.cl{display:grid;grid-template-columns:176px 92px minmax(0,1fr) 72px;gap:16px;align-items:center;width:100%;text-align:left;padding:10px 6px;border-radius:12px}button.cl:hover{background:var(--soft)}.carga li{border-top:1px solid var(--line)}.clh{padding:0 6px 4px;font-size:12px;color:var(--muted)}.reg{position:relative;height:16px}.reg i{position:absolute;transform:translateX(-50%);font-style:normal;white-space:nowrap}
.cl .pes .ava{width:34px;height:34px;font-size:12px}.cl .pes small{display:flex;align-items:center;gap:6px}.cl .pes .ponto{width:7px;height:7px;margin:0}
.esfq{display:flex;gap:4px}.esfq i{width:14px;height:14px;border-radius:5px;background:var(--track)}.esfq i.on{background:color-mix(in srgb,var(--verde) 55%,var(--card))}
.trk{display:flex;gap:2px;height:20px;border-radius:8px;background:var(--track);overflow:hidden}.trk i{background:var(--c);height:100%}.num{text-align:right;line-height:1.2}.num b{font-size:16px;font-weight:650}.num small{display:block;font-size:12px;color:var(--muted)}
.abre2{padding:4px 6px 16px 52px}.abre2 dl{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin:0 0 10px}.abre2 dt{font-size:12px;color:var(--muted)}.abre2 dd{margin:0;font-size:13px;line-height:1.4}.etl li{border-top:1px solid var(--line);padding:7px 0;font-size:13px}.etl a:hover{text-decoration:underline}
.orbc{background:color-mix(in srgb,var(--roxo-f) 60%,var(--card))}.orbe{position:relative;height:292px;margin:-4px 0 6px}.orbe svg{position:absolute;inset:0;width:100%;height:100%}.orbe ellipse{fill:none;stroke:var(--roxo);vector-effect:non-scaling-stroke;stroke-width:1.2;opacity:.5}.orbe .o3{stroke-dasharray:4 4}.orbe .o1{fill:color-mix(in srgb,var(--roxo) 9%,transparent)}
.sol3{position:absolute;left:50%;top:51.1%;transform:translate(-50%,-50%);width:58px;height:58px;border-radius:50%;background:#6a48dc;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:11.5px;line-height:1.1;font-weight:600}.sol3 b{font:400 24px/1 var(--serifa)}
.plan{position:absolute;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center}.plan i{width:28px;height:28px;border-radius:50%;background:var(--p2);color:var(--pt,#fff);font-style:normal;font-weight:700;font-size:12px;display:grid;place-items:center;box-shadow:0 0 0 3px var(--card),0 5px 12px rgba(30,20,90,.2)}.plan small{font-size:11.5px;font-weight:600;background:var(--card);border-radius:99px;padding:0 7px;margin-top:2px;white-space:nowrap}.plan.de-lista i,.plan.de-mapa i{background:var(--card);color:var(--t);border:2px solid var(--c)}
.degs{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;text-align:center}.deg b{font:400 21px/1.2 var(--serifa)}.deg .col{height:96px;border-radius:12px;background:var(--soft);display:flex;align-items:flex-end;overflow:hidden;margin:4px 0 7px}.deg .col i{width:100%;background:var(--c);border-radius:12px}.deg strong{display:block;font-weight:650}.deg small{font-size:12px;color:var(--muted)}.degs+p{margin-top:10px}
.tia{width:100%;border-collapse:collapse;min-width:760px;overflow-wrap:normal}.tia td:nth-child(2),.mtx thead th{white-space:nowrap}.tia thead th{font-size:12px;color:var(--muted);font-weight:600;text-align:left;padding:6px 12px;border-bottom:1px solid var(--line)}.tia tbody th,.tia td{padding:10px 12px;border-bottom:1px solid var(--line);text-align:left;font-weight:400}.tia tbody th{font-weight:600;white-space:nowrap}.tia tbody th .logo{display:inline-grid;margin-right:10px;vertical-align:middle}.tia tbody tr:hover{background:var(--soft)}.tia .nu{font-weight:600}.tia .pil{white-space:nowrap}.avs{display:flex;align-items:center}.avs .ava+.ava{margin-left:3px}.avs small{margin-left:6px;color:var(--muted)}
.larga .aviso2{margin:14px 0 0}
.lf{display:inline-block;width:16px;height:12px;border-radius:4px;border:2px solid var(--azul);margin-right:7px;vertical-align:-1px}.lf.vez{border:2px dashed var(--muted)}
.arv{--linha2:color-mix(in srgb,var(--muted) 45%,var(--card));display:flex;flex-direction:column;align-items:center;padding:4px 0 14px}.op{display:flex;align-items:center;gap:11px;text-align:left;background:var(--card);border:2px solid var(--azul);border-radius:16px;padding:8px 13px;color:var(--text);min-width:0}.larga .op{background:var(--card);border:2px solid var(--azul);color:var(--text)}.larga .op.vez{border:2px dashed color-mix(in srgb,var(--muted) 60%,transparent)}.larga .op:hover{background:var(--soft)}.op.g{border-radius:20px;padding:11px 20px 11px 14px;box-shadow:var(--sombra)}.op.g strong{font:400 21px/1.15 var(--serifa)}.op strong{display:block;font-weight:650;line-height:1.25}.op small{display:block;font-size:12.5px;color:var(--muted);line-height:1.35}.op .ot{min-width:0;flex:1}.op .ob{display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:5px;flex-wrap:wrap}.op .esfq{gap:3px}.op .esfq i{width:9px;height:9px;border-radius:3px}
.arv>.op.g+.op.g{margin-top:26px;position:relative}.arv>.op.g+.op.g::before,.arv>.op.g+.op.g::after{content:"";position:absolute;left:50%;height:26px;border-left:2px solid var(--linha2)}.arv>.op.g+.op.g::before{top:-28px}.arv>.op.g+.op.g::after{bottom:-28px}
.alas{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr) minmax(0,2fr);width:100%;margin-top:26px}.ala{position:relative;padding:24px 9px 0;display:flex;flex-direction:column}.ala::before{content:"";position:absolute;top:0;left:0;right:0;border-top:2px solid var(--linha2)}.ala:first-child::before{left:50%}.ala:last-child::before{right:50%}.ala::after{content:"";position:absolute;top:0;left:50%;height:24px;border-left:2px solid var(--linha2)}
.rt{text-align:center;background:var(--soft);border-radius:12px 12px 0 0;padding:9px 8px 3px;font-size:13px;color:var(--muted)}.rt b{color:var(--text);font-size:14px}.rg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;background:var(--soft);border-radius:0 0 18px 18px;padding:9px}.ala:first-child .rg{grid-template-columns:minmax(0,1fr)}.alas .op{width:100%}.larga .alas .op:hover{background:color-mix(in srgb,var(--azul) 8%,var(--card))}
.skis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}.skis li{position:relative;background:var(--soft);border-radius:16px;padding:13px 15px;display:flex;flex-direction:column;gap:7px}.skis li:hover{background:color-mix(in srgb,var(--c) 10%,var(--card))}.skis strong{font-weight:650;overflow-wrap:anywhere}.skis p{font-size:13px;line-height:1.4;color:var(--muted);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;margin-bottom:auto}.skis .trk{height:7px;border-radius:5px}.skis .sp{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}.skis small{font-size:12.5px;color:var(--muted)}.larga .skb{font-weight:650;text-align:left;padding:0}.skb::after{content:"";position:absolute;inset:0;border-radius:16px}
.cracha{display:inline-flex;align-items:center;gap:6px;background:var(--soft);border-radius:99px;padding:3px 10px 3px 4px;font-size:12px;font-weight:600;color:var(--text);white-space:nowrap}a.cracha:hover{text-decoration:underline}.op .cracha{font-size:11.5px;padding:2px 8px 2px 3px}
.lp.codex{background:#7ee0b0;color:#05301d}.lp.gemini{background:#9fcbff;color:#06264d}.lp.opencode{background:#cfd3e6;color:#1c2140}.lp.vaz{background:#14183a;color:#ffb070;box-shadow:inset 0 0 0 1.5px currentColor}.lp.vaz.codex{color:#7ee0b0}.lp.vaz.gemini{color:#9fcbff}.lp.vaz.opencode{color:#cfd3e6}.cracha .lp,.legc .lp,.tia .lp{width:15px;height:15px;font-size:10px}.lp.xl{width:46px;height:46px;font-size:22px}.elx .lp{width:28px;height:28px;font-size:14px}
.pai .tcab .dir{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.elo{--linha2:color-mix(in srgb,var(--muted) 45%,var(--card));display:grid;grid-template-columns:auto 46px minmax(230px,300px) minmax(0,1fr);align-items:center;padding:8px 0 16px}.elv{display:flex;flex-direction:column;align-items:center;gap:2px;font-size:13px}.elv strong{font-weight:650;margin-top:5px}.elv small,.elp small{color:var(--muted);font-size:12.5px}.ell{border-top:2px solid var(--linha2)}
.elp{display:flex;gap:15px;align-items:center;border:2px solid var(--azul);border-radius:22px;padding:18px;background:var(--card);box-shadow:var(--sombra)}.elp>div{min-width:0}.elp strong{display:block;font:400 24px/1.15 var(--serifa)}.elp p{font-size:13px;color:var(--muted);line-height:1.35;margin-top:3px}
.ela{position:relative}.ela::before{content:"";position:absolute;left:0;top:50%;width:44px;border-top:2px solid var(--linha2)}.ela li{position:relative;display:grid;grid-template-columns:210px minmax(0,1fr);align-items:center;padding:8px 0}.ela li::before{content:"";position:absolute;left:44px;width:166px;top:50%;border-top:2px solid var(--linha2)}.ela li::after{content:"";position:absolute;left:44px;top:0;bottom:0;border-left:2px solid var(--linha2)}.ela li:first-child::after{top:50%}.ela li:last-child::after{bottom:50%}.ela li.off::before{border-top-style:dashed}
.elo>p{margin-left:20px}.elc{position:relative;z-index:1;justify-self:center;margin-left:44px;background:var(--card);border:1.5px solid var(--linha2);border-radius:99px;padding:3px 11px;font-size:12px;font-weight:600;white-space:nowrap}.elc:empty{visibility:hidden}.elx{display:flex;gap:12px;align-items:center;border:1.5px dashed var(--linha2);border-radius:16px;padding:10px 14px;background:var(--card)}.elx>div{flex:1;min-width:0}.elx strong{font-weight:650}.elx p{font-size:13px;color:var(--muted);line-height:1.35}.elx p.mini{font-size:12px}.off .elx strong{color:var(--muted)}
.mtx td .mudo{white-space:nowrap}.mtx th small,.mtx td small{display:block;font-size:12px;font-weight:400;color:var(--muted)}.mtx thead th .lp{vertical-align:-2px;margin-right:4px}.mtx thead th small{display:inline;margin-left:6px}.mtx .sel{background:color-mix(in srgb,var(--azul) 9%,var(--card))}.mtx thead .sel{color:var(--text)}.mtx td b{font-weight:650;font-size:15px}.mcg{display:flex;flex-wrap:wrap;gap:6px}.mcg span{background:var(--soft);border-radius:10px;padding:3px 9px;font-size:12.5px;font-weight:600}.mcg span small{display:inline;margin-left:5px;font-size:11.5px}
@media (min-width:981px){.alas{grid-template-columns:minmax(0,1fr) minmax(0,3fr) minmax(0,2fr)}.ala:nth-child(2) .rg{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:1180px){.col2{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}.tcards{grid-template-columns:1fr 1fr}.skis{grid-template-columns:repeat(2,minmax(0,1fr))}.elo{grid-template-columns:auto 26px minmax(200px,1fr)}.ela,.elo>p{grid-column:1/-1;margin-top:14px}.ela::before{display:none}}
@media (max-width:980px){.alas{grid-template-columns:minmax(0,1fr)}.ala{padding:20px 0 0}.ala::before{display:none}.ala::after{height:20px}.ala:first-child .rg{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:719px){.tcards{gap:10px}.tcard{padding:13px;min-height:132px}.tcard>.ico{left:13px;top:13px}.tcard.cheio,.tcard:nth-child(4){grid-column:span 2}.cl{grid-template-columns:minmax(0,1fr) auto;gap:8px 12px}.cl .esfq{justify-self:end;grid-column:2;grid-row:1}.cl .trk{grid-column:1;grid-row:2}.cl .num{grid-column:2;grid-row:2}.clh{display:none}.abre2{padding-left:6px}.abre2 dl{grid-template-columns:minmax(0,1fr);gap:8px}.col2,.col2.lado3{grid-template-columns:minmax(0,1fr)}.ctxt{flex-wrap:wrap}.elo{grid-template-columns:minmax(0,1fr);justify-items:center}.ell{border:0;border-left:2px solid var(--linha2);height:20px}.elp{width:100%}.ela{width:100%}.ela li{grid-template-columns:minmax(0,1fr);gap:6px}.ela li::before,.ela li::after{display:none}.elc{margin:0;justify-self:start}.elc:empty{display:none}.elx{flex-wrap:wrap}.elx>div{flex:1 1 180px}}
@media (max-width:560px){.ala .rg,.ala:first-child .rg,.skis{grid-template-columns:minmax(0,1fr)}}

/* US-151: costs */
.mp{display:grid;grid-template-columns:minmax(0,1.28fr) minmax(0,1fr) minmax(0,.86fr);gap:18px;align-items:start}.mpc{display:flex;flex-direction:column;gap:18px;min-width:0}
.mph{padding:12px 6px 6px}.mph .olho2{font-size:12.5px;font-weight:650;color:var(--muted)}.mph h1{font-size:clamp(32px,3.3vw,46px);line-height:1.06;margin:6px 0 16px}.mph h1 em{display:block;color:var(--azul-t)}.mph .filtros{background:var(--card);box-shadow:var(--sombra);margin:0}
.mpk{border-radius:22px;padding:20px 22px;color:#fff;box-shadow:var(--sombra);min-width:0}.mpk.rosa{background:linear-gradient(120deg,#35142f,#7d1f55 62%,#a32c68)}.mpk.roxa{background:linear-gradient(120deg,#2b2273,#5130b4)}.mpk.azul{background:linear-gradient(180deg,#161a56,#2443cc)}.mpk.verd{background:linear-gradient(140deg,#142f38,#155a5b)}
[data-tema=escuro] .mpk.rosa,[data-tema=escuro] .mpk.roxa,[data-tema=escuro] .mpk.azul,[data-tema=escuro] .mpk.verd{background:#12121b;box-shadow:inset 0 0 0 1px var(--line),inset 0 -70px 90px -70px var(--luz)}[data-tema=escuro] .mpk.rosa{--luz:rgba(255,154,98,.5)}[data-tema=escuro] .mpk.roxa{--luz:rgba(139,92,246,.6)}[data-tema=escuro] .mpk.azul{--luz:rgba(84,110,255,.6)}[data-tema=escuro] .mpk.verd{--luz:rgba(61,214,160,.4)}
.mpt{display:flex;justify-content:space-between;gap:12px;align-items:baseline;margin-bottom:12px;font-size:13px}.mpt h2{font-size:22px;line-height:1.2}
.graf{position:relative}.graf svg{display:block;width:100%;height:auto}.gbx{stroke:rgba(255,255,255,.3);fill:none;stroke-linecap:round}.gbx.mx{stroke:rgba(255,255,255,.8)}.gbx:hover{stroke:#fff}.gln{fill:none;stroke:#fff;stroke-width:2.600;stroke-linejoin:round}.gln.prv{stroke-dasharray:2 6;stroke-linecap:round}.gar{fill:rgba(255,255,255,.1)}.gpt{fill:#fff;stroke:rgba(255,255,255,.35);stroke-width:9}
.gdica{position:absolute;transform:translateX(-50%);background:#fff;color:#35142f;border-radius:99px;font-size:12px;padding:3px 11px;white-space:nowrap;box-shadow:0 6px 16px rgba(0,0,0,.25)}.eixo{position:relative;display:flex;justify-content:space-between;font-size:12.5px;padding:0 5%;margin-top:-6px}.eixo .ho{position:absolute;transform:translateX(-50%);font-weight:650}.nk{font-size:12px;margin-top:10px;color:rgba(255,255,255,.86)}
.cort{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));column-gap:12px}.cort>div{display:grid;grid-row:span 4;grid-template-rows:subgrid;background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.2);border-radius:16px;padding:13px}.cort strong{font-weight:650;line-height:1.3;font-size:13.5px}.cort b{font:400 25px/1.2 var(--serifa);margin:6px 0 2px}.cort small{font-size:12px;line-height:1.35;color:rgba(255,255,255,.88)}.mini3 svg{width:34px;height:34px;display:block;margin-bottom:8px}
.azl{display:flex;justify-content:space-between;align-items:center;gap:12px}.gde{font:400 56px/1 var(--serifa)}.azl p{font-size:13px;margin-top:6px}.anz{position:relative;width:122px;height:122px;flex:none}.anz>span{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:12px;line-height:1.2}.anz b{font:400 27px/1 var(--serifa)}
.fi4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-top:18px}.fi4>div{background:rgba(12,16,70,.38);border:1px solid rgba(255,255,255,.2);border-radius:13px;padding:8px 9px;font-size:11.5px;line-height:1.25;display:flex;flex-direction:column;justify-content:space-between}.fi4 b{font-size:15px;font-weight:650;margin-top:4px}
.don em{font-family:var(--serifa);font-size:14.5px}
.lus li{display:grid;grid-template-columns:54px minmax(0,1fr) auto;gap:10px;align-items:center;padding:12px 4px;border-top:1px solid var(--line)}.lus strong{font-weight:600;line-height:1.3}.lus b{font-weight:650}.lus .pri{background:var(--rail-on);border:0;border-radius:15px;padding:14px 12px;margin:0 -8px 4px}.lus .pri+li{border-top:0}.lus .sem{border-top-style:dashed}.lus .sem strong{color:var(--muted);font-weight:500}
.lpp li{display:flex;gap:11px;align-items:center;background:rgba(255,255,255,.1);border-radius:14px;padding:9px 12px;margin-bottom:8px}.lpp li:last-child{margin:0}.lpp .ava{width:32px;height:32px;font-size:11.5px;box-shadow:none;flex:none}.lpp div{flex:1;min-width:0;line-height:1.3}.lpp strong{font-weight:650;display:block}.lpp small{font-size:12px;color:rgba(255,255,255,.86)}.lpp b{font-weight:650}
.nota-c{font-size:12.5px;color:var(--muted);max-width:100ch}
@media (max-width:1180px){.mp{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.mpc:last-child{grid-column:1/-1;display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:719px){.mp,.mpc:last-child{grid-template-columns:minmax(0,1fr)}.mpk{padding:17px 15px}.cort{grid-template-columns:minmax(0,1fr)}.cort>div+div{margin-top:12px}.fi4{grid-template-columns:repeat(2,minmax(0,1fr))}.gde{font-size:46px}.mpt{flex-wrap:wrap;gap:2px 12px}}
@media (max-width:1240px){.inicio{grid-template-columns:minmax(0,1fr)}.lado{position:static;height:auto}}
@media (min-width:1241px) and (max-width:1500px){
  .app{grid-template-columns:64px minmax(0,1fr);gap:16px}
  .inicio{grid-template-columns:minmax(0,1fr) 274px;gap:16px}
  .anel{width:210px;height:210px}
  .anel .meio{inset:41px}
  .bloco{padding:12px 13px 14px}
  .duas{grid-template-columns:minmax(0,1fr) 260px}
}
@media (max-width:1000px){
  .blocos{grid-template-columns:repeat(6,minmax(0,1fr))}
  .bloco{grid-column:span 2}
  .bloco:nth-child(n+4){grid-column:span 3}
  .dois,.duas{grid-template-columns:minmax(0,1fr)}
  .quadro{flex-wrap:wrap}
  .coluna{flex:1 1 300px}
  .coluna.vazia{flex:1 1 100%;min-height:0;padding:10px 14px;order:9;justify-content:flex-start}
  .coluna.vazia h2{writing-mode:horizontal-tb}
}
@media (max-width:719px){
  :root{--margem:12px}
  body{padding-bottom:84px}
  .app{display:block;padding:10px 10px 0}
  .trilho{position:fixed;inset:auto 10px 10px;height:62px;flex-direction:row;justify-content:space-around;overflow-x:auto;gap:0;padding:0 4px;z-index:15}
  .trilho nav{display:contents}
  .marca,.trilho .espaco,.pe-anel{display:none !important}
  .nav{flex:1 1 0;width:auto;min-width:34px;max-width:52px;height:48px}
  .nav .dica{left:0;top:0;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%)}
  .nav .bolha{top:6px;right:calc(50% - 20px)}
  .atv>summary,.pilha>summary,.sub-enc>summary,.infos>summary{min-height:44px;padding-top:11px;padding-bottom:11px}
  .botao,.mais,.pilha li a,.centro>.volta{min-height:44px}
  .centro>.volta{display:flex;align-items:center}
  .inicio{gap:18px}
  .abre{padding:22px 18px;flex-wrap:wrap;border-radius:22px}
  .abre .txt{flex-basis:100%}
  .anel{width:206px;height:206px;margin:6px auto 0}
  .anel .meio{inset:40px}
  .vidro{flex:1;min-width:0;padding:8px 10px}
  .vidro b small{display:block;line-height:1.2}
  .blocos{gap:10px}
  .bloco,.bloco:nth-child(n+4){grid-column:span 3}
  .bloco:first-child{grid-column:span 6}
  .cartao{padding:16px}
  .lin{grid-template-columns:minmax(0,1fr);gap:7px}
  .tr{flex-wrap:wrap}
  .et,.et.atual+.et{flex:1 1 72px !important;min-height:0;padding:5px 6px}
  .et.atual{flex:1 1 100% !important;order:-1}
  .et.et-mais,.et.atual+.et.et-mais{flex:0 0 auto !important}
  .et:not(.atual) .nu{display:block}
  .et .oque{display:none}
  .et.atual .oque{display:block}
  .gav{left:0;right:0;top:auto;bottom:0;width:auto;height:82vh;border-radius:22px 22px 0 0}
  .gvb{width:44px;height:44px}
  .gve button{min-width:44px;min-height:44px;display:grid;place-items:center}
  .gl{grid-template-columns:150px minmax(0,1fr)}
  .gantt .fundo,.verts{left:150px}
  .gantt .gn{padding:0 8px;position:sticky;left:0;z-index:4}
  .grade{min-width:820px}
  .gu .gn .id,.gantt .gh .gn .mudo{display:none}
  .gantt .gg .gn{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-content:center;gap:0 6px;line-height:15px}
  .gg .ponto{grid-row:1/3}.gg strong{grid-column:2;grid-row:1}.gg .mudo{grid-column:2;grid-row:2;font-size:11px;overflow:hidden;text-overflow:ellipsis}.gg .dobra{grid-column:3;grid-row:1/3}
  .nave button,.chave{min-height:44px}
  .gantt>.foco-pe{bottom:84px}
  .larga>.tit>div:first-child{flex:1 1 100%}
  .larga>.tit>.dir{flex:1 1 100%;margin-left:0}
  .minis.road .mini2{flex-direction:row;align-items:center;gap:8px;padding:9px 12px 9px 9px}
  .pe-sel{margin:12px 12px 0}
}
@media (prefers-reduced-motion:no-preference){.inicio a,.nav{transition:background .15s,border-color .15s}}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition:none !important;animation:none !important;scroll-behavior:auto !important}}`;
}
// US-151: the office figures, served as PNG. A function declaration, like the other assets below.
function panelImages() {
  /* Office figures generated from Habblaud (https://github.com/marmottajr/habblaud).

MIT License

Copyright (c) 2026 Márcio Junior

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
  */
  const png = (text) => Buffer.from(text, 'base64');   // line breaks are ignored by the decoder
  return {
    fundo: png(String.raw`
iVBORw0KGgoAAAANSUhEUgAAAgAAAAFECAMAAABmh3YvAAADAFBMVEUAAABBRlVCRVRTj0ZVkEhXkktYkkxZk0xak01ZmEtclU5elk9bmUxemFBfmFBfmVBc
mk1fnU5fnFBgmVBgnk9gnVFinVJin1BjoFFjn1NjoFJkolNloVNlolRmolRlolVno1Voo1ZmpVRmp1RppFZOUl5QVGRqpVhpplZrplhspllqp1dsp1ptp1pu
qFtPVWZaX2tgaHxjaHphaX1tc4FkpZh1pptti7xoqVVrqVhtqlluq1pwql1vrFxxql5wrV5yq19zrGByrl90rGB0rWF1rWF1rWJ2rmJ3r2N3rmR3r2R4rWV5
rmV4sGR5sGV6rmh5sWZ6sWZ7smd8r2p8smh9sGt/smyBsm6Bs2+CtHCEtHGFtHKGtHSGtnOHtnWJuHWJt3aKuXeLuHmPunyQu32TvX+UvoF/s6aPtauqZD2t
Zzuya0C1aj60bj67c0S9cUG9dkLBckPAekush17AhFXCh1PDekvGhFTFi1y7jWbEj2HGkl/LlGbJlmjImWzKm2rywU730VTNn3PPn3K5n3rBmnXHpoPHtJXN
sZGZwrakycCoxbypzcStzsW4saXFu63JwLPOxbnTqH7yj7DPyLzTzcLVz8XY0siKpsijudumvdWnvd6swd6xxeGyxuC3yuSy0ciy0sm31cy41My4vczEzNW5
zOO+0Oa92NDA2dHC2tPC0+fIzdLN0dXHy9bKztnP0tzM09rF3dXH3tfP3dnZ1MvQ1N3X2t3S2N7Z3N7E1efH1+nJ2erW4/PY3eLY4+Da3N/Z3OPb3eDc3uHd
3+La7Oje2dHd4OLe4ePf4uTu4c7r4tTy6Njv6N3z69307eD17uH17+Pg4+Xh4+bi5Obj5efk5ujy7eT28OT28eb38uj38unm6Orn7uvn7uzo7uzi8O3o7+zq
8O7s7u/s8e/s8vDn8/Dq9PHr9PLs9fPt8vDv9PLt9vP18uvv8/L48+r49Ozw9PLv9vTv9/Xw9/Xx+Pby+Pby+Pf09/bz+ffx9vvz9/v0+fj0+Pz1+Pz///+v
a7ZDAAABAHRSTlMA////////////////////////////////////////////////////////////////////////////////////////////////////////
////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
////////////////////////////////////////////////////////////////////////////////////////////////////////////////////Cpf0
PAAAQR1JREFUeNrtfXucXNV937SDIRWJnYtByHq4i0QrS1jquxV6gIReSLZegwEhWQKxkloQRIUi1Y3BBtKkLWXZXQN2KTvYa9cgr+9tK1aus+ttu52ZemZq
RJKdWeWFbdxrk6RNmzTPpk3rfM77d849995z7r0zd2Tm92G0j7Mz/HG+9/f+fX+FPXv27DmxR8huRW5nshz9c/T2nUw+SL7cosgNQj6C/lm0aNFPLgIyoMjX
ZHnum7I8p55/Vpbn4t4f9/ftdrvV9BoNr9Fqt/1Ll+bRz36z1Wpjcdttr93CP7WwNJvNZoNJs+k2m+jd6Fv6R+i8yd4/714iMo/k0qVLbyEhv8Lfuk8DefjT
dnL2M3Zy+umgFNCl38tu/9Y9K5YrADiOb790+3GKg51Hdkqi3P/BG244KCBQwgC4QgeAXSUKgBclee6bn8MySv95Tj3/7AuSyOcj/P1Mov/+xRefa1crldmp
qamp2Uq1Vm806rVqZXZ2tlKp1pC4frVarVQq6F+/UqmgM/znUx56z6zbpD/it1SrFW8WC/qhVqvVXY8gpo6k0WzOIWlimZuba7XcJ4A8/OlPWsnZz/yMlZx+
+hNEwP+zAB7+PStWAA1wAv2zafdRdOvO7Q7+CjWABIAS0AAf4ffv3ODcsEgRBgBnwBEAGOE3GLjAEAAMh11oCABC/76N7pQCoI4BUKMXTgDQrlarCATVilep
UARMMQEAmCIAwOhBACD3X3cvUZVRr9d9CQBzAgDsWggAzhBRb1vzaw6Ax4moF67++vTTTwSkgC4dm4F7hQnAd3909+7dpeXUBBS5JdACwLnFueWWgwQAPwaM
QPEGPQBKuwYGiqoGGAEXOBoHgBcsAcBgEPj7VoVfWQ0DACGAXX/NwwDAUmESCgD6Z1QB1HyvXm8QADS5ycAA8ObmfHz9rZb7KJCH/76dnP2HdnL60aBwDXAv
8AHQ3e9evnu3s9thPsDx26kRQJdeOr6TWoINBAA3FW+55Zb7uQ8AjIAWAOzpjzABMQAYTgYA6e8J4JpUY6NH1m+QR7VW82tU3HZNBUBldtabmvKjAVBFcKo3
Gu6lBkcAf/ARBohH0XKfjhFbv+DUp+ykQG2/3gksciewhNQ/BYCz0xGeIL71hdj8cwBgI1A6GAoA+vRflxwAHAMaAIwaAIDbnOca2HpXvCpRABQCdQwDDwMA
IsCXVMDs7KzbggCoCQDgT/MQAOjNN5s+UP0cAE/EyMMmtgD8+tSnfprJY0R+WhH51xgApRVxUYBzuwNMQDHcCbwF2n+kCxYtWlTCN/+xRdgfpA/+VeR1UABg
xBIAIU+0/P5R3d+PwM9rTPncY6s3hCAAEA1QoxAQKsDnAKgQAPjUiaxRBFSIQ9loSAAAvh8XV/LInoAeQTLHEADASBAAnD1ObBhInYCAE7ghNAwsEl2w6Ced
RQ66+9u4BrhOBIG7Bp7LWRr02fWJyqamuskQQADAlABX8tzxd1sVZBAkAHg6ACCzDwBAgsxW2300Rmz9glM/ZSeFPXtW7CniEEAGQGn3JjkPwDTAB/nll5AN
0ACAuIHUGVx0xaKiYgKu0uQBrOP5tPkAdsAAICkA7LZ7GABeAAAMAbMUAP4sRQMDAHEo6vhzEAC46WcqoIURQDRAWMxuG+Pb+gqnYR5gTzAR5Ox2lusBwIW4
AtT3K6ka4CPQCfwYufzbQBh4kCoCporjnblhSZWnigZeeIGfN2e1FoA6g0QDkDiwCuMB6jkiAHgUDhXgLFZrXAM0mwEAABvghsXstjG+ralgIaEAQEnWAEUp
EQQBcJwhALsCxPdz7ndQMCBnAikArkA3fwV0Aq/Dyv8qDoARIwC8oAPAcCoAjH7uc60KvX8KAB8AoF733LZXDQr1BarVqsvDyFm/Uq3yP6af1qQAIPfvQRXQ
arXm5ubcsBAeAcAwvCcAMEsd8F+f/oQCAOYIwDQQDglvv/32DeL+eQC4k4eBGAHFm2gwEAQAlhIEALQB5hrghQQaYDQCAOSszYN+qAF8hgGRB/D43dN34F+5
7QpPJPgUFECfNFEmkEZ+c8AN9PH1+3NzbljMbhvj2/oKp9U8AHEEOACOQidwuQDAUdkH/OBO/NizSBAC4McgAKgjqKkFsBRuXiagzYN+CgCvUfeYP+ghAFQq
XkV69tEFEwNBAcAQwMw//jD8EU33knr9BAEeuv9ms+kamHfb0N7KfSgoeSARBRzdHeMD0ChgIff/brpFqwFwLaioLwbt6rAGiATAKAUAu/86ffLr9Pa8RoMA
oFKpelXqCmIDj49xzpCeAxBUaz5NJNQRAN5SAIBu3Re/cQ3M+6lPGUX0XKzch6ATuFyGgHz9gTDwOAgAFgYA8BHiA9zGbv9jixZhB+CqjEzAcHoNME8DfhAF
MgCgYIABoAqDAeTg0UARmwiAAOL/aQHg00wQtwko2HQN7LxtaK8AIPr/AAEwSDTA0UAe4Hi4BjgSmgf4iJIKvoKEAXIQOJB7HsDz6zVoAryGz++fAKDK759C
oIbrek1cOCI+AkolVmgGqArunwLAky1AE+gE18C824b2Vu5DYYuQQ+ifbUgOb9s2iL9Zsg3fMrhx1SSQtw7yD/kwlZ/A/x798I2KrFYkLD5P2g9g+3k00YMR
4JFqELs8dMm0FkCfaowAHOFhAPgAAJWKcAEEABquJ6UBffxOHAgSBLgJSvhRYps+OAsBsIUBYD3BABa1+qcHwKEAAIjcGQqAEgNAiGpOWg1Ui0Vxn9cWSR7m
vLHnHz+hXo3ev0gPM3dRMQHABwQAgKlgURKkQeDcnBujrHUV3Cg5+xmr4PFn9ABYsk0Ib/45ogKAGIYth7bcvAX9JwHgKIcAuvQFCgCWrl7trHY6BYBhq88T
F6gEcPhBbbrzdXblOD0YBgBPpAZqIAqou/N1JcHUaMBEgASARzQ9HIEODk29APzaNn+EAbBYBcA2BQA6DbCJVge3bFm8GH4Ee/IJBpAG+OhT7PIXUABcvXr1
6iJFwmdfkG5M6giKA8BwqAYwB0CL+m8+f4BJBEAsddO9VK+T68ePcL0uAEAzhVV6936FZQuET4nyCBwNPvEvIQBaLTdBCT9KbNMHeg2gAIBm/4/g7D979pdL
JuCpoAa4s8Q0wFNP3ViiEDgEfICrP46QIF/YcBINMJISALO0jYt1ctVF68YcAgBv5iJ+X82jl0sBUBXaX5gS5gegc/ETDQ3I/ZOew442/EUJzS4AACyO1QDO
EWcnCQZFZEAB8JQAwE8QDeB82GEm4EnnRocA4KPQCbwjUxMwkhwARDwWxskAwE8tUwgN4N/VFR+gqgKAaIAqcAvrpDFsrtXy27TpNMOGPztvgQaXBAA3Kxpg
/TbuBkr6v4g1wHIGAgqAwS2DW56kb7+ZaAD09Be5D3DjjUVdFHC1FgCj8QAY1sf/IyEAGBUZ4dHn5B7EF59r+dgAcBWANYCvAqBBs/kgSUAQwKIAXw8AHzeV
UgB4XANQExAEAMjeqwCATtwjml9zAHzCzG3AAHjssQJ9+AcHIQCW6DQA8QJFXrjEAHAIBAGLseXHT/+dHAAfvZFbgBuR3YeSdx5AaACSy2V1vGYThe9NCgDi
uc81iQoAFUPaMYTe6PNkgaIB1EqjxxDgt1puRxv+ooRmFzAASlu2lA6F+gDHZQAwoU1C7MmXfYAijwIOibvHSCDPPYsDl65OGv+b1vvj+glayv1XQRiAwsBL
zAXATnuzAXIEOMybr4sEoRYAtapy//hzPdIZ1nJtc/cJWgUivQMEAGeL42xxQgFwBHd+BPMAReADUAeipOYBPvxh9vSzr8Tyszjw6tU6Wz0a6/0P61K9w1G2
P6yW0IL3L3I+JBAIAACVB+qwyQtpiJoP7t8PAKCGdYqUEOJh5pxrm7tHoZt5mI9/fTrKKGANUNyyuPg8B0BJBQBoAgUAKJE64ZbF6NoJCBCM5Ewg9QHQ7Zck
H+DjJA5cvTqp8xcKgOHA+WgUAJrcAfQrVSWKJ0+4AEALOwHg/rGP0CA6oMZKhDX2PQgD5bZAjiIKAKvrfPzxTN1DHgU8/zzxArY52xx88yXhAxQ1GoC1iWIF
wj6kiDTAX5Q0ADP/LBCAEQCyARkC4IUkGqDJg0CexfFZpMcB4GsBgJ/gt5oEADU5W4wB4GEAeDUxEkJrQMwbbM65trn7BK0Ckd5BgRvvJw9RDVDEF89wEJYI
Wl5cjoNBcu1btshhYBAAHy1qawFXa57YbACgRBOfHY7SAGCaqybpgIAGoDeHKnscAHUVAFWQByAawBMAwGakxgDwdJfi/dC5gMX6RNCSbUUcCqxXqr871fKw
mkhSfYC4YlCsBhghDSPRABhNoQFIP1c0ABrcCQzTAPTOa3yuCAKg0SBeHysCcw3QdD9h2/uVMN4P6x8ogBAOAmA9A4JS/d0JcwDACeQFQaUWBAGwgAPgapoH
DgXAaIdMgCgSMY3QlFxA6seRkJ3m8n2RB5hrwgkvkipmPkAVFIwFAhAA+FQgawhoYBgRJ/OJpBbdMNx/IqabAGgAmgm8Qc4EwCjwODUBJ+hLAsAhYw2wHuSB
cs8DuDnLo12K90PnAlYeXinJ2vevlQQ2A6Bv9+7du/c++kKyW+kh27Fjx/odQLYSGaRftyJwrQdRRlz8bvuzLd8AGuVncxpkpJ8M8tORfnd+nv8Ci8cm+8mc
vzs/T0Y8+Eegj/PQTx7mB2Bv5rQA8k9uZPN+pwcDTz/9dGHlPnD7H1i5cq0ich6QAACKOkm0Y8eOJRoAHEL/LD6EASCVmz8rFfeCqlvz82jYuS5/8M3PSeVF
6XwED4di3e9JCRzRGUZ8APo7Hvzh20YuoUcbRmBHAI8ovFrNd+fJG31u/Rs0pJjzELWEG9m8bzsvbts8dvrpJwrS478AA6CkA8BOHQBWKAA4gQGwQwOArUAD
SBJnu2N/jqkdSH8/+rlA7aApO38gaScBgPaLsbb+dttvt+Ya9WBDiBxT1sFoGPP+sEPpkZhSAEB7y5HTHg9qBgPNO0fxLwkASrIJWOusdUIAsEGvATbRWTJs
BUIBUEL/rN+qJprCBjb0FzwaBojRKACMRgAEAsCPAgDPABIAtH0GgIrm/rlPqXQEcQAQBdJouJHN+50eDDz96KOFlc5KRwbA2mKYBli2c+fOE/zqTzAALKez
ZMwEHAkCYP1WZ7GDjMDWbc4Sx1IDjKbVANEAmFU0QD0MAL4EgHarGQTAbAAA88B24PohRQDTAAlH+zLzDgorVxYVDaD3AZgOuI8D4D7ZB6CzZPL1MwAs3rq1
yEwASTTRrlNLEzAaaxKiTMCoHgB+RWkL9HGuxlcBUJcB4CsAmIXC6gruPBovaHAFQPLCpCkUAyA42mdk8h/+tLlnoPUOmGUorJS8wGgAlJYt2wkCgBIDwA/p
KPGm3bIJKKk+wCD3AZawrtPUPoAFANj5CO8IGMEagBRzA62hng4ApIpHfECvXqU+AGoL8+T79/BHEQ3AyocUACSr0Gw2fB0AjCQ1bcADLA8ghQAEAPeFAAAV
hY4L6+/sdRgAfugs37189yZkC0AI4OxwFAAcYgAQcUDeeQAfTHXRvr6qSAYiABBz4EsAoCocdQT5cGAYlJWriGCkhgAEJ44pDQFvEnYTjvZl5h0UpBDgA/sQ
AO7CN38XeUH7X9y58wjw/4rcBDy5ezfzBaAGKJpEAYbz/bb9Aab9AE3QDzartgcjAEjTQiQFKABQZcOjGAC+dP8YRLQr2AesI1KbsJto+i8pGYCuH2AlDAMW
CBPwfhoOSi5ASYkC7tPmAajyNwoD15uOdql8gLamI2y0rEmI/3xvFk548vZ+7MUrAGA93c26AEAVBIAVUFemJkSinQGZBWoCbIl9rMkAwpPGhZU4DBDpwLu4
8ifh4E7FBuy9lQcAYYkgqvxJRkg2AFsP8asnTuBgIgBE1wZQD6BVMUhwPqEL9AIA8AMaAIXxKApUADA1KzwKyjI2r3SRgo5hDABc7LFN4Dx8xo4NIKKAhDRA
cQFwBIEPUIQaYBltDEDJH+gGqgA4wpU/zgkfYRkAkgvcupU6/yXqBB4O4+/7ptTPYV8eDgcAbimFAAC0f4Ehb2wCPD4wxspAWAH4Og3gUc4xTjRJK0usVqyo
ADfR9F9SMgBdP8BKRbgPsJZUBaIygcgNPKHTALQaQDSAs9UBamCJ1G2wbZteA4xY8wWqHUBmGmD4hQYhfRUI8CoVX3iCIgqo1XzmvWGaRwqAVgU4AZINwR/i
+vCZB9/S5LLbvQmA0DwAk30wDLwrLBEk+QDFvXuP0kQgGypmN79e+ABFjQ9Q3BYJgBdTN4iYmoAGv32fET9VRWdQzW3TkBD/gvUK+nRIoEoBwDqDK76UFqwg
Agm1V1jOK7q4AdxqnI8WhD9hPDQWaWB0GmAtMwM3yAA4ggGwQq4GLN+9XOMELuEVIaH89VFAegAMS4QPYSnieABQFUC0P+vtdH2519ev+z6L4xu1asX1CMec
SiXI2AKIifBAYCFGC3BP4JkzZ7oyAhLmXCIA7FsgFICkAd6/du1dkcWgMCeQy0ldFHArBEAP8AROTX3964L6scIJYDhZtNzzTV2BJgoCKlgDSK0ggFIaM4lK
EyNipITmFNzuTQCE5AGWAblr2bJlq1atOrwKyHZFDljJsQP7FRGMhETi4v24n233A6h/30DX/3WEAI/QPfqU4QE/+sLJAxggydwmZpZ3m5QSgmOAEUoTMmG3
BQwCAYDXoH1l3lwEV3DGrX8BYX8vAWAbAcAdZgA4duBAif9QEr/EcpId7L81AAAoJwhbVzg7uObnESty6JFo01L7OhVB+l7Deb8aJYEKcMSha2z6egDUBACI
uE2fD4+jP6QsdHU2JR7KFZyi9c8ol8D+XgJAiQBgFQTB9kF87xt0GsA54JBvbqPfrYPooABYd+zWCADcq7X1IyoARkIBEej+tSKPGgUagPF9VkngRp5nxBNI
ygTUGcCWnKT2IQBoObnqywDw3KbEHQFygMiTRAB4SO/ACQCw3z4U6e3ZphI4AN4j7t9Z5nAACA1wGN/7Uq0JKNKv69B35KFfd/IA1AzIBJRUAJTAioI4Zy/u
Z9sNISqbeENxARnJD7XpTAPIrjwHQBX4AFXZB5hSTUAVEJKzztJWKFdwxq1/ATklfIBrOAKKyzQA2L6dKoEIH2DdbeKhPwY0w4F1B/bvd/Y7MgCcPU6JU9Pp
ARDyxI8kAkCkyWjI1w9nPAEAKIMQKRFCQnE6/FkDTJJ0cQzdJ9ACxsPn7eY+byvvLCNw/N8XiOIXXuCqw6tKKgAOs9s/TAGwTkXAbVDrE81Q4hqgCDUAWk1Q
BPzk0RpgJJ0GGI4PL2ktQNTwpfuv0vl+lUi44cPBjxrcJ0BhgBHgVdx2TRWiQDzAE2ieBrCuGsf2DBSQ4t8GAXCHs8phjsCSw9AJHKQa4JhGBTAUBPwD6fL3
r9uPQ4Bbi3u6AgCD/EKLxGweXRrB7Tx9nukF+sRtl1q7sEOHpoM9ofhZEplsokL7BNo1MDNUYz5k04YoMgoA6CIfDL/ieMAUlr2nKIUBq1atKvLHf8EdEABY
EZwMD/nWlTT+Ab37dcfQPyXqBIJAMO88QBtQP0vxPAQAL+GL4T76SzwdzF1/sW0MqwAMgLroLqkxmklOHt5w7VIA2bcNFK4BUQD6Xg4ClTCwtH37sfCgX5j+
A5ITyAV5A3sUBCTl+8+KL5B39dLprjAAAIbHZtOrs18GAIA/hQCAZAIFN4gAgC+YQtNF8+m3CsAoYNl7ZCewtGoBAcCGQaL/ne3OdlXv64IClgo4pgAAeQMq
Na2W62ckIVfwSPh6ubDu4TZngCb1P6oC/HAN4FGuKKEBapQkBhmSKuYKrpHqYKXKawl1uo7Mhxqg0ZDzAJ9IyQqbYKtAgT/6VEQOgPgCOAY8jP7bvn17cXD7
gYC1D5F1x5gGWKfNA9waAoB42z4cRxY9YkYWNcIAUIU9HDW8LIr5AtQH8KTFP6K5DxFBepxFujJLl09hpQABQIoLnGmY+YCeAoBANB+X0jlrV0Z6XACAeQkF
fP3vkQDApKiYgBJyA7B/vw6me07Kqb8DMkQ0qWBgBU6cMFv+ZM8WbsoW1q4Gc71A8OQPDwIIu0uzIcjC3Eu4UEj3i4JKArEKPgaAZFYY0yxlGEkXzaffKlCg
mj8AgAUBHwAZABQFAFN/UiT9ZN/gNgaR24j3L+IAoP1v3bPn3nuHEy6A7AQAqlLN1hPFIN0+mbqYG4BJYA6Aqk/KweTMAzyidYAAt0NzAMalhILkAGgSQUsF
AookDFxXBI5/mP7n3+yXbMA6CACkA1aEqXC1vKuWf7MDgK8gANTsGQ0cI3wIgoA3jLBnnvMEQB+iSsgoKx77H/hMnbiGk39JVwLFkstKtQAGgCWpqoG3hUYB
x/YbOIGGK1+sATBqoAFgzsfjTJ+Q8cNXejxRyxdz8SkAyE8e4QzAAPDIfmq6WKwG6ahdmzmAMKw8GPx1AAAPhfUE6gCwQNz/ALv4++nXdXK1l8gG6em/NQwA
2Ac4IQPg3c4P0KE5AONSQqAjaI0s7+V74elOEJUShpSKRLUABvnorlUAKPsodtvy+6XtF1B/bqsC2QDm5138O4/yBggh/AHttttu+/Qn/n5y5hEq2DYdI8SP
vAc4CMj/xbVv8cu2HhANgIE1a+gymJsYDBCRCF8PUaIAYNWCwxgAe+BCaun21+3fL66e9BLaUr8YVQtHwp1J9ec24HehDDFsFhxTxLRrci+IJNAEYLpAiUqe
9xMQC8CWi8I59Kb7+OO2lX9tOvhM0nRwYDxc3P7RNWveSwEgloLdAtdDIII41UdQbfz+k7ITIACwPB4Ao/ENHuTCR4xrBRoA1DQsn6Rnr+G782olB3R510nT
qO97oOcXm3avwfsJqrQ47HEfgCSEaB5BbfGL7/WULvRBqzFCDVQC4+FM9a9Zcyf+Rt0JtAWyQhWxBliKMgRUlip7KPfsPyb3AwgAlMIBMJpSA1gBwKPMflIa
iCV/MVOovq2XRAnzarM/5YKgcQBdLDkFtsuSiJFqC9e+xS/begAYD18gAHBU6AG2Dg7J/QwAiBt08BD3AUiGgGmAE8gHcE7Qgu/+/c5JRwEAJBRQ2b/jGD4T
A4B0nmk1gAQAj5fsOAsYhoCvEP/7LAz0azXIMEzZxAgAKi6cPKKVIpgxcDsxCGDz96oP8AF863euWTNQ4gBYyHzAgxQAmBv0EHMCN5AMwSDRA2wFISv4gn6A
0jFJAxStfQDEEfw1ycSTCycWYMRYA4yqAKhBDSCV7MhsYJ0zwSkaoM7JomucPoLRinvoot0mnTiY8jEAfForpr1ndbcTfeA2f88BUCI6YAF78p01TqgJGCzC
KICmig4TPQAbPlGyjz35J2lnkOwC6gAwCss2sTl/rU9g6QPI+p8BYG4O7fS51OQA8CEdaE0FQL0BFkOTllEGAFUD0KEBzCEkUvaPhGby8YWaD4I8YfP3DADc
E+C6vzgQCoBDahhIM4WDMgDuRREh8P+KwAdYzsZJcu8H8NX0vydrAA4AT+crokxgzavyaQEIgBo2AeEAwPwBnRgEsPn7ApsKKwon8Cj3AzEAbpIAcOhmTR4A
dIwEogAlDoQ+IEoJZBXPJ+0PCLZsVWUfwBcWQCkYwVqAfP+EVBiHgS3qAvgcAFUKAB9pFDeXfUEPh+UBDq88vIa5/9wJXCjtBgY7IlUAbOBhYEmk+5kBIIlg
rAE2QVIpi/7/0dEIW67vDxiJrQ205Se/yrdI4iHABtkYUq958hLxGu3v9LCPUIdbhsg6OFYzdsFCCjp1Vq0KKsGaqw3R0gyLmah+wD9YkIhC963cp2QC71R3
A1P9z63ABgGApQwAoOdzj6gC8ChgOSSVMvDmR0xseWxtYFgPAF9U/z115Q/b+1cDJX95OyReDOnDfbBiKSheM0hJpCAdOR0lJzPIbvzCKIOSv+z1PWSTSyqQ
kcDnNYmgkqQBSvQfNRW8VJcIKkom4Jg+D4BdgRNZxfMJqoNke7hf830WneMKrk+SgSThwxJBEgeABICmWAc+Nzfnw2XhfqMur5ZF8GI7psiPbi77gh6W8gBI
8z///AcoURQ3/zQMoE+/c4tD/tHWAlQA3CvqvYFagEwocNQEACPZAmBYNgE+1wCwnkvTP7QjiPSI0XkP7MB7NdoQwjbBtsTl83XRqGtYDAyyKVEP4MGNHNzr
FGcQ8DEK1Ad8cgFNBgkNUJSigCL9R5CL3xwOACAnY4pBI93QACNRPoAnpvrg+nfeEUQruyh9Sxw6f7ZCZzwwAITnJy4ff2EAoAgQdISQP0Db9mVNGWPZLXBW
GBQ1EaT4AEcjUsGLZQAM8kwgLAbuOaYCQBEez3fVBAxrnMCqsv0bagCfmQBY1GEmwJuD908QQMihmx4AAGWOqXoKAEIH94z4ojgAbIgjgY8BATDIfYD3ch9w
jVILumWLsi5cnhrYfpjrf/qNagKIAtjAAdADcwFVPt1VUbJ9ft2d98XoNzUB3izgELpEh/y8OX8OeIKs7VcyAQEVUK26kYN7neIMAj4G3B2ML3WjIjQ85DKg
yB3KChglKNguegbxAOEBQDmFv9jyAcb9bLtPoFURCR7eEkbHv+j6dzHXU2Ejf7yLGBNJikEfGQIIAG2a+8ezR3TOGAKg8xX/aOLggrLxBQCgJACwjzGI7CMA
uIpc/sGBgYHVGgAsVVrIjoFGQbZ7iEnEaJh2FWzw52ErriAdWzhp1UPOgGj4QltefNT33+QsYRwBjAqK9PyBFk9PBwBiOzwxfAidANeo4t9B3tgCW/x5SAWA
s9HhAAA6YGBg4Dr68Jd2AQBcTbfBxfUQyusnIgEg2e7hUACEF5NGIQBG9Z/f4ONcsOvTa/DFkHzLD277YxumGB8YIoEieSAx9M3dAQwAGD4GbYCrS9g8fMaO
B/DhT1t5ADoAiM1BGzd+iCKgyDTAU+jRLwkAXEUUgDPgyBrg47IJIJ6hHgA7rQHwQgIAmGiABivT19X9rmR59FssoMM9HlWZE3y24raUnvEwADD2CZJuIlBA
AOp8xT+aOLigxvUbNy7cuPFu/B8HwFOgWDRw1XUDA7swAooDMgDugAAoUc9QHhYLB8CoISVs9gCYYgAgzz3Y8MwAwPJ69QAA8Px/TbQJUwD4lEmwgQFQEa6D
3IKMAJCNVbctHpwK+gDCBJS4FfjQxo0fwkmClaJYxB0AKjofYPsG0SOiNhHrADBqogGGSfimzvzJ/QKZaQC2GpBqAA/jgo38AVZg16/yRn9AJsuniBkAZoHv
iANBNnuoV9LBEa5o3W67fVYYgQLo7yQAoLZ/48aN9y/cuHGh2jSqRgH85ksAAEvpFInWByh12ASMWq2UIRoAMwIogx/QB2hSAPgVXyYDpZtB4UYBj4cEZH18
YJEMDAndbNw62+pREADOIdrkg23/QgyAu4UTuI93jQzAMAAAwFntXC37ACVcH6QkYnxybKdzxIGLyHLnCfSmZsXacEb+QXqCG42GAoAqIYGoSFSynkL/OSf8
xprb5tfvCegAAGRj1W2LB6eCPkCRqIBBbR5ggegaMdEAh1mj4NLtS1XmAMQ4vQGogazif1M+ALXfoEFUM0wBSi1fOgBQHimSCiYhoi/tlWJRA+ISFiHD7GyQ
TdjtVKxv6hVwANAd4Ie0AGBSlE1AaeDgLqAB8NfDnFGoCEyAGCfcgPM/YiM9a/6MK94kcwbj+Qcbgh5KRgCpEeBMHwBAlY5/sUVAKE9AO0LoPAHYDUGaQqcY
xDACphgESP7JNY3euFEwDPhMjUKBx4BFNRGkAYDsAzgDzi6hAYpqJpCIyiiyjGyfK7J0kHpBIwltf5wvEAMAQe7i82FP3LAxj816k6aDcMGA9v/R5dGk+0uZ
Hq1T1gjaEsYBAOjIiOPhGm4EVL2CB+PrPdABfCTUL1TCwENbPqQBwL4QJ7CITcBSXSqYE4sduK2k5gGWwW2kls7fcNJwMIxuDtHFy9vjxf2jVC1b+oQw4AMA
0N4PBQB15f5n3QbPHesB0KlY39QrKMA0MBLi/228+0MCAPsCGuAg9AGuDqkFkBYxlTlI2UK3U9nmZeP9DycGwItRAOBMQThT59d5YoB0+tIGYAEAjwIADA4D
AGg0wBTYK+R2dRBQ4yoUpNLeoDABCykS9ulMwC4BgdVKKnC7VA1CmcCixB4sAWDZMhsNMJw8IcTX0Y+oAGgqy6I4UxAFQLvOIIC7/DzaLwhNgC+5jdz/Q40/
s2gwhNcOBABYRFh1bQcB44kBP2kzOni2oFgAUx9glwqApTQVKHsAIBNInIGTaiJIuSB2RYEevrQZwa/R4ZGRIACUHQ8EAFUGAJwgkLaJArqYOfctmjv0AQI4
ACoV2hRKPtsL7KapujEtnJG8AJpfWycQCrfeqqaCAwC4hneM6hJB15Gbv5omg7dv336zXAyS3MBjKgDe7fwAXR0E1LgKhRUrZN6uzYoMDAxcCS/8WkVYToiV
CGFlCTWNqYxi0u74bdu2pd0XYBv/q39P1sC2/Xa71UIPcxP9TGb9Wy2/5dJzQBpAiAMQAwCa7yc/v8UZAtDg/zz51m+1GD8AFl5ngJnGTvX7m3oMBc7XtoIQ
O/CbL5EvuxQEBABAU4MHBQA4BtC/B9YJFYAaAtSVMWnZwm2dP/Xv25wcgJVsqpDzCbN9Vz2SJfTF6Ged9wSydhCxFtIXJoCkitUlAmBNkRuZtE9NHRDfSFCQ
eFtLAgDOZodpgIEIDbD3oOIUqNVFtRag3P/gN+G2v9FcAMBaAqWGv6qHe7cJ3Tut+NEGYAGAehAANZFGiAfA1JRrOvBhNOpnv4IaAUC0caOBjs2b7ycIKG7G
3+oBsJe+rt2ALv6HpDpQwgAYlBqMBABOPh8EQGnb4eQaYIQQQg6HAWDUGgCzHAB+FWqAIAAaIBXMAUC3SQgA+HEA8KbcTvX7m3oMBdjAiQY6Nm++ZzN5kS80
5ysDYO8GdPfcBPzwh6JBRJ0cEu7f88/LAFiCtweGAWDEcGLINgMYAABoCsa88TgjyFt3iQlghSIKAPy4hwCAhgFQA/Cm4Fl1Q9nsbDw/QPJSv5EU1D5+4f4t
pCbg7ivJ1RJfAN/6BmYBNlyL0LHrSdEgAtU/9gGoC7DugPOko2qAorEPMBJhAoZNTcBIOAD47keeD2AAqJJF4GB5OJn8I7lhCgA2DkyJXxqEGJoSRVYBmfTs
LOsNIIGgGzv4RZP6xpywljMFEQAgOgBbd3y1A9dIPkCJfNnF0AF8gMWgyUDlkmZLo/VO4Gh2PsCooQbwJSJXuW8TLn6ECOAVPw+lij3cBNZkGoAkDPjCCdAV
jkcCK1JvQDxBhHWp33iagOwNZCMcK/QAAD7AlTgY2Evv37nWoSagCIJAWQM4i50wJ3BJr+wNnOc2mk5u4sZtqeGjzifAG00ZAWS3cBMDwKt7tWrNI3/UYNzw
8mygWCvJU8GxyfrkpX4jkZzAKAAwN4Br/+K1e0s8DLxKCwBUYQwDQAmvjuZ5AOv5/7T7AtkfzjNz7dN1AXLLDqeBUxDA9kaguYCmpAEaFBtw5xC7d1/SLni9
fPYbAe2SAQUwzK8C4CYAAKzor5TDQKwE1CghKgzkeYBBsT1a7d0b1fXyaejiEq+KUahn5iHLry9yuLRLCLN9NyQA0N3RDAB+o+m3vJYRACoyAPx63Y0P7rlR
NxwVo7GgYf64QIf5T8gAKFEv8KbNsPQLfYANWAmEAqAkAHCSrZZcRzTAIH7y2fbosOZNNZwLD/d0ABg2Zh9HAPCrfCy4hlf/eQEN4JGeQR8M/6gagBYFaUuQ
FgBVRQPU6+5DsTF+wKt7IMtJ0QId5r9XAgDLAm1eGJcICgEA7S8CUQCrCuPbBxIPAP0TrjuHdHNmGmD4hTYb3gQTgqLxjwOgptC8yz7AHAdAnfME1iFTaHA2
kLLOudlvBLRLBhSk/Q0YADfRLBDKAjAA7FIB8BdUAPBawCHYXwRMAKkK34YUQKcAEGcCdJQybXVNlBjj4Xz/AADy4pAGAwAZAhB94RwBrqfcP/if4Zazjq0M
PJU4D7CQ5wD0qeAN11LtLwHgKrNU8DqqAAZZKCAuXNPOPWoJAL0GGIkyASTM82pg7wvdI1iho19SHNgAt0+6hkFoCJiCmrQojLqC8fJgcOmQbspNvO4nzsYb
5gNEMSgqCrhGlwomclBnAogWuPmQrhZAAHDYQgOMZqUB9ACo1pj775Gn3wNtOzgRhADiAZZ/UNITAODTwZwkirWFA+UvEZGpAIjO9SSYADXxGgvKNncGgHsk
AFypAoAHg9fuCo8CFhsUg3LPA7RoM7DPBv/kTbJ4N7BmdlQCQBNyQ7RaAAEyAGrqVipDnsBEKwMNXYeCct+b1yryQUWuZ1IiX1QAKP0kd+9QhP+faM0pLf9/
Wn7BltgWTQDgKwDwNAAgxSANAABbDIkFKQA0G6kINZGbNpf/qZS+QUFV+VEAuAYCYBP5wuw/MwULZQAsDAUA/eZrEh1geOp3JESVx70/zrkMAID17XmzoBYg
A8Cn/p4OAEIDQAB41SAZJQkzI6a2zOJ+a9Mgf6AAwD2RALgSvdA/118BEFD68evZk7/rKa0G2KgCgGaYOA5Miz/hAEjHLdTi8yBi8pN5ANL28FpgaxQDgC82
isI0IfQB4EayGs41yAAA5j8NQZRJ8kf5/GgNUBoAGuCakmQCrr/+eud6hwNg4KmnKABK4QA4TgCwEPz/0vL/qxtCrMmiaa2XAMADo78gly9xx0heoNAAID70
xGwY6SfgjDJ8g2yFJJsqbtpc/k+l9A0KvAHs/iAAnLUOAIDzQUcCwI9ff33xegGAAVITFtPFpSAAjiAAlCTApQPAaPqFETgjSwu4gfZg8gQLBKiZIBoF+LxE
DHwEkghqSU4gAwD/v7gdyABYdRAUeAOYzgQUJR+gKGuAK6gPILpFkB+wcSFiFlnIKWbg/ZeQCeBZxvQAGM3ABLRZhofXBPj1ezyOZ8+v2CCLbtyHYWAT7BOt
i22huC2cZZY9oWo4wUSihb8ZzooX7gGpPwqAgYAPcBd9KSYAAwCViUoiXyiUf5FrgCXk/p31zpEd4H9lDYCRSB/AYGGEfmNIXQDAU59WNN/vCwSQGTGR7IEA
IHxydH2QT/NKZC6AYoqrGtEb4lpnAOLtPAQAev8jUX0kBcUk37N27dr3BQCwg750ABgoDsCeEL0TWML/FqkTCAPP3HkCIQBEPwiODFCu36tCTDSkNfKKBqhz
ojHRY8RMAGotrjJVA8INtwMZAKsOggJs/wqYgPsCeYAdQQAM7Boo7pIAsFAFgLPDYU6A6nSG9evbxvO2P7MPprn+Bln9A1c818nauCpI49QJiTw1AU3SEiZl
/+uCZbTKlkYJI1JvAACQruBM+vttcwdnAz4AjALeJ0zAnRGJIJQJKkEnkGQE9BqgeASGgRxwN23erIyDD6up3BFDWx63GyhiebQgB5Y2SDcoAKS1woA/CE0L
S8UgaaFgje0NBFEg4Q+o16qeAEBUf7/xSFggdIxJIZwVJqeAvP+SBIDS+9Cjf2cgEXSNDAAUA27adP2AMi5skgcoib7T+3W9esMGuXyVAEJdNm1KFsUHQ0B+
FlBG4aZOZWkcBQF2+gh/gCj/SCvFyPZxuF5AoprCANA2AqRhfjTpHIBcwZvvkf1yHPvh638fBUCJZoKulAGwqYiTgQO7kO+3ixcExdXfj3nGNACA/797jAEw
aqIBRu0AMPLiiy2Yp1emfBuU7VteKQSGwGlDSJNxg7PxUb/u1VkiqMqpR9hOagkAmfT32+YOzio+QBG4Zfeh2A8LBQAO/+9STcAVwAdQawGUWuBu7A2s5xmA
HTvWUw0A4wAZAMPMCFAAjBiGc6PhDKExGqDlAxPNYjiR8ePr4blm92t+DWwOnedkAR5AAGeKICYEEpDRPACtOrgWIXtHNgkFfIA7qe0XUUCRhwBXEgBsUpxA
FQALgQrYiELAJccJCpZQANwTCoBsfYDQHkMAgCaP0mq+L6d5PezlywCoSik9vDo20CtO7t/DC2QJAGp1j/MMsUQQ1QAWIbv1JiGTLXMyAO6xqAaGA4BXArkP
cET2ATAC7gcA0DCCGid0yCopa4AECCKYky6Ywmmql1+/x5eHsaS+DwEw50sAIDfuttkOMkg5HADAIyZNAWeNh0PIr41GSwvK/ScHwC5zJxAmAt7t/AAWIXtH
NgkV/geRb/0HIl9mX9nvO33+DVle/qosL3X6/HVZnv2KLM90+jwXww99gF8m8q2fJ/Jl9pX9vtPn3/j8a699/jUk+JuXv/rKK9OvvPLKq/T1kub81SzPX//i
uXNfPIcEf/PsV4a+8KUvfIG/nqHn4/z8C9rzc+Hn45HnmRt+S0qBzgDgPD2/CM/PRwGA3dHLX31Vkpfiz2dSvZ9eILujZ7/yJUmeMT0fjzqfDH9/vOG3YoHm
ht901bAOAOe7qgHIs1mmdxS8QPbsduj8dfZskjsKXmCHz3Mx/NAHgBd0PicTAO4IqWioo1+yPx/DZ9Mx5+z9rwP9TFU01NHPdPpcZ5c7bfelnUE95wPoVbjV
+ZjF+18H+jtCxdPz8Zhz+f0TMefo/TotndDuGy+Yp5ljXBfoFQBE2fCy/nza0EdI7ANMaH2AiTAfYTxwwUORPsQQej2jc8zOPm63/8HW8ZN2Bn2LypcV+ZYi
nTr/xmvsgpmNlnS8xobbnpcjz4M2WtLRQRs+FHNOfj8Uc87fr7PLnbb70s6gbsf96nnARgee4PJrM5rzMfCElwWGtBpA/vwxrj6YBmB3NBliAkzPzyU4z7TJ
P1aC3kKh2ypfPe+ED/CqrQ9wztQHyP48ZrQ7piXAtodcNhbINegiAC5GAYDe0czLX5XyNBobnvF5wEZLeRqNDc/4PN0W6FO87eMBo26QoLcQBYDzXdEAHY7z
E+UBhqLi+CElzp9MlQfItMk/VoLeQoHF/3magFAfYExnw1+FXsBLJj5E1HlaG572PLVZt3UbTve6D5Bxrt+mFjCeKNef7ty4vctgNMyoh/D001JmoFcAIGz0
mG0tIPZ8phu1gPjzcW2iKHBlMgDiB0Rt3QbFDSh0O+5Xz19W5CVFOn3+rCLPKNLp89Rm3dZtUNyA3PMA3a7/q+fdrv+r58wW2+bzbesFYa5C7iYgsU2fycYn
yNSmT4Dz8aj3T55jJoGpYtt0rm29IMxS5A8AY5s+PRZxPp3UZ4iw6eOd9QnORQKAO2oP6X+tACC2XVACAHALewoAYyni+rGEeYEO1f8nTd/PbLFtPt+2XhDm
KtgA4CI5v5gdAM5jE5Cy/p/u3K5+P5R5f0CMqU9T6jcqDvSqCehA7n9Me/6VL0mpvWe6UhsA/Qcxpl6yDAYF/1OP2bHFn76MfIAU59OJfIBz3fABHopu3lBd
g4csSv1G1aHc8wC6+v5M6v6AsvH7tfX/cYv+gJDzccP3x5j6NKV+o+JA7nMBgSe4rK3fR9T3tfX/GdP+gNjc/VBnawPpyQHSLRfMvSUsQx9gLHBejn9/t+v/
6nnQoKOAzWJZ7Cdt3QQ5I5A/AJLU98vZ9QeQ+vyEVX1/PMP+gLjtjw/aJveNt0sSMPWeBgj0CGri+HLS+v+Ycj6TbR5gKOx8KDYPkJwcIN1ywULk5M7FfEyA
gY3P7DyVDR/n50Nx7x8CbeJ6HyCr7H7EomBdLSB/E9Dd+v83yvy8HF4LmOxY/V/rA2ADnSy7b+4t6KsBvWMCpmkquBN5gJhawJBpHD/BzyezrgWA7D5m9ouf
DLDeFK1FSu5zAd2u/6vn3a7/q+fZZ/cjFgXragF9foDe4AfodNI/7O97kR/g1Vz5AcJstlLfH8rIJ5Dn+4zH+5449Sm7rH9YjtgMABdF9S49AM5nzA9gdl7u
YE/gJD8fN3z/hMwPkIDYQbrQB+KT/vjvNeDIXwOkiut7kx9gIgE/QKeT/mF/Hw0AqzzA+WQAmOH6udyN+r96njc/QGIyoIzSBgVyz/kSRGhz+2OB3P2MdX/A
WFdnA8ft3j8kmQBrMiAQNT6eImq8HPgBMu0BjPYBxtPX/4fs3s/v6uxn9Df5SMgFJ+wKDSyP7gF+AIv5/3Lm/AGSjR5PXv9Pep6YDCijtMFlwA/Q2fOI3P9Q
xvX/yXh+gMThvDkhwGXFDzCd3sZTGrlIH2DSzMZPJvcRxuG51INo2cKVjhBAxxNodYGZVAcvSlGDRf2+bFP/n446H+sdfgCLBk4kkN+J/ckDEe+EAFDSSQ/1
yHBodnF+GdX3e5AncNycHyBxOG9OCKDjB/j5XuIHGDOx4WPSebkzPkBU/T+zHsEuUQOGfn5PEER0vBZQTloLGNLl8jFP2ER8rn/IpBagGfUzCeyFajcrH4QG
jb3HD5BJLWAs7v1jzMk05wHszJxAwlnPFLOkMr76/AA58wN0iRow9PP7/AA9wg/QpfJ/sB/gsuUHMD2f7iI/QNKeQMvqb5b5gstxNrBs5xOMJeUHONc1foB4
R+5UBvkC7TvziAIuhgJgrPP1f35eTsMPMB5+PmmXN+hy+T/YD9ANDcAAdlFvAmLr99M9ww9geD5u/v7sKvvJhgctAHAx2CJ2WfEDWM4Gjlv2B0wkmw1UCrsm
OYCUxHBpagGXKz9Aeh9golM+QOLKvvlESGS/aU/yA6TeHzDzWjp+gA7W/+H55Llzz2ZX2U82PNh7/ABG9f1yWv6Az0dRxCj8AEOd5Aewrd+npAs81XNzAVJq
VqjomagLDtj4aTsfYCbaB5jMbv4/fsfQY5b1+5R0gSI/QEPBHuUHKKeY/y9b8wNMZFXfH9KeT4AdMs+8Pi5iSHSua+AwHw8JACDOiQwkiPJYG3dePx4+nT7O
HzPkFxAcEy/Hze+n5QGMO7et36ekCzxlNxfwy9nMBVz8UeUHyIYjqNN5gMjPTweAmBaxi4n5AcqBXP+YNpc/Y1krGOtwLWAoSS0gK9rfMIn8/F4licoxDzCe
mP//S7F7AoPnKjPEI/GG/GEbCqlPfvLM2ajP6/MD5M8P0Ok8QOTn9/kBcuYHSE37l3LH0GXKDzDdfX6AqPPJrHYGnTlzJrjaL6ZQnHDFzJkomrjzvTgbWO6I
T/D6F+W4PNP6/0T8+1PT/kW2fjwQuWQq9XDoxUgCiIuxYeJFxg8QG7fP8Lg9g/6AMcu5gEnd+VC6uQFeXEpN+5dyx1BPmIAM6vt0NKD88ldfme5VfoBx3Xlm
+wAT/n3v+QA57A4eT5n7Hxc9IJbvH3om1HhzVW0Y9Fmzxn26l/gBZjoc95dT7g0c71iPoMlCSAsaQPPsAP37y4wfQDofM+0PKJvyA5DdwF3tD8hsH2DCv+/z
A7BnczKf3cH2LQDZLhfuRX6A6W77AHobPdGZ/QFDqglIF/el3S3bQ7OBNM5/ZQzrdrP6/5jNfoAZ3Xmi+v9EfH/AkOF+AQEA0y6AFNulNR5BBwFwPrSr+GJn
+AHE+VjE+bR1HiB6DiAlf4B9C0C2y4V7hx+g3DMcQal7AIcs3q/aZFsLn7YpsPd8gCxmBcc6XAsYsu4fmIyrBTDdbKvgbYcK1BmzHyV+gJn0PIGdnwWMqwWc
str7+NhjybtCKQD6/AD58gOoNtnWwqdtCuzzA+TMD5BJMJ9imWDv8wOMac9njHyCcrzPkDc/QJJYLu08YO6zgRfNZgPLPTQbGHc+FHU+FEwsSXMBBqsfbEtD
p582TCtkC4CLGQyHZp8XmA7fG5iMH2DcKO4fTzIXkFVlwDi5EAWA810yASKvZzPfX47vH5hJxw8wfm6y8/sDknXzm0z9mXkVvToebpvbH8ucHyCE398o9z9u
Xhsw7OaPD/ETZogvD36A6fx9gKHw86E0PkSoVbcO8C1ZhBgAepAfYCY1P4DpeTlffgB0nqyb32Tqz8yr6FV+gLJlbn/ahlv4tZm0s4GTafsDJgFHUFZbgRI1
FvTqaFicDS93nCMoq/p/zHmEbbcd/VZi/9g48FRu/ACQNcxg/n/Mjh/gNWt+gC8MMW7nxPwAE0n5BUzWQqXiD34ourOk0O3Ej0YDTGeWBzDnGSynyQNkcM56
RJ7NcCtQosaCKABcDFyw6ebQ8+aJId0KmFz4ASas6//jsT7AZLyPkLK7P/UOoR6giOkUV3DZ6P02ufyJDtQClADQNuefeodQnx8gPE4fz6r+PxTx+fpxDeOs
/ym74P+xAAdRnx8gZ36AlN39qXcI9fkBcuYHyKSxL0Xj4OXCD1AOno/1Dj+A9nzC6P28sc9wBTDs6zIoI9PGwQiKmC7Sw5835weY1tvsmY7wA+TaExjo7EzS
2GfTOdoDJFEST2Dn9gOMJd4bOGSx9y/9XEAGjX0pGgd/VPgBEp93kR9Ae94hCmBjp6BgQvQYk+i52B1+gHLUWrgOzAYmye1PWr8/awpgW5vQK05gdnH/tPn7
x4APMJmTD6Cv24gLMvMNTz1mN04AAHAZ8wMk2g8Qzw+gr9+PS+cTBvX/obj+ADRf9EyHKICNnYJ3ET9AOVQDaGYDJ7rFDyDb/kxpgI1aBnqRH0C6oKjz6Qz6
B6CNHu9s/X883gfIlAbYqGJc6GDcrw37AgAoZ1vf15/PhJ4zGz2eZD9A1PmQ2fvlZg0IACnp/6D+1xwAhmmk4Pqg/DVARJw+lmAPoG0ewT6OH4KJgkB9X/v+
8fDPl21/pjTARi0DvcMPEMEEauoDlOn5WNz7pyP5AQKLIDPwASbDaOIyWQCcgivABgAXA3sDz/coP0BP1AJizydYLSAsWlOi+9jUPzYIFjUFFDz2GD/AzMvd
7g/INM4fz5An0GYDdHzKPzR91OcHyJkfIJMFwCm4Avr8ADnzA2S/IsjOc+h9fgB2Np3W5iv9A2WDnsDxKJs+nolPYLAiyIYA9syZM3aGI9ny6BTlX+1soDT7
V05n82eMfYJyhvwAKnm09nxI8/4Eu6IftOoTjXEdC2nn+zMfDjWJ+8vZ9Q/Y1e8njOv/k6Hn49L7s18RZOc59IIJSFDfn4k5Lxv3B0j1+aGE9f2hyPMhzfvH
dbOBtnF/FnmCaACc7/MDdPpcjsutWrwfC1j7GHV/VmNrepAfYCbehpezyAvMGPIDDHW0P8CgreOBTuYJepEf4LWu8QO8lj8/QJqqfhZ5gl7lB7j8dgdPJHu/
eea+M32CPTUaNtaF/QA6H0AZ3ZrMyweIlrNmMwP812YGoqMAMFseDXc7J6r/T4MdMsn4Aezq/+OJ+gM055MIAMbFG2DBH7FqFI10DQvd9vpjh0M7NidgmgcY
7wY/gEUeICldgJmH0JPTwaE2fKxzPsBEdj2A46HnExE+QLargIzZgzMFwPme4gf4fBmeT2fGFTyZaX9A4tZ+2xLBaT1fUA9qAH0tYCyT+v9YEp5AAx7AocR5
AG7mGQBMJz4j+0cfNKaP7vMD5MwPkJbnLy17cOGv5yx/410ufy1nKfzlnOWv9CVX6QPg3Q6AP5+z/Lm+5CqF/5Kz/Puc5T/nLP8xZym88ebv/m6er/+fs7z9
zp/+aZ6v/0XkQl5f+wDIGQD/nciFvL7mDoD/l7O8/c6f/Emer/9J5EJeXwtvvPk7v5Pn690OgP9G5EJeX3MHwP/NWd5+54//OM/XhZylD4B3/uiP8nz975yl
8Mabv/7reb7yB8Af/mGerzzVP/qn8Mabv/Zreb7+T87SB0AfALkC4Ac/+MGFHxDJ5WvuAPinOcvb7/zBH+T5+v73v3/h+0Ry+Zo7AH4uZ8kbAD0QBfzqr+b5
+kc5y9vv/P7v5/nqgSggZwD83M/+bJ6vt9/5vd/L85Wn+kdfC2+8+Su/kucrfwD89m/n+fqvRC7k9bUPgD4A+gDoA6APgNxePRAF/NIv5fnKHwC/9Vt5vnog
CvjFX8zz9W4HwPe+970L3yOSy9c+AN75zd/M8/Xd7373wneJ5PK1D4CcAfCd73znwneI5PK1D4CcAfDtb3/7wreJ5PK18Mabv/ALeb7yB8Bv/Eaerx6IAvoA
yPOVexTwT3KWf5mz/LOc5Z/nLIV/nLP8i5zl7+Ysfy9nKfyDnOXv5Cx/K2f52zlLoS996cu7Wf5mztK/gZzlr+Ys/RvoA6AvfQD0pQ+AvuQjfyln6d9AzvKv
c5b+DeQs/ymd/Lu07+/fQM7yb3OW/g1c3hogtfRvoA+AvvRNQF/6GqAvfQD0JQf5NzlL/wZyln+Vs/RvoC996Utf+tKXvvSlL33pS1/60pe+9KUvfelLX/rS
l770pS996Utf+tKXvvSlL33pS1+ykj8DRz3R7nOrN6wAAAAASUVORK5CYII=
`),
    moveis: png(String.raw`
iVBORw0KGgoAAAANSUhEUgAAAQAAAADtCAMAAABnAVu8AAADAFBMVEUAAAAdITQcIDQcIDQfIzUUIT0VFx0ZHSgcHywdIiwXQCkgICwiJDEfIzsiJy8lKTok
KkQnLjklMVUmUzsnYT4vJS84KCwuKjc9LDMtMEIwND8xNkkzOE4zLmA8PUQ1PFI3PFk6QVUxYz0xaUAxcEo4fUo7jFdGMy1EQURFR0lFSVdPNCxSQDlWRTpo
PCxbRjZiRzVcQDh6Q1SDND5HTlNLUV9QV25BeGFyVDxyV0J6WkVWXWt+XklWXW5LjGxImVdHtF1PimpMrmpPrmpfr2VSs2h0wWOuNh+PXTa0YjikNkG0SkqM
ak+NT1+gWmvJKjW5NkfXJzPJSlLgXha5VjbiYE/GZ2XWVFTgWlrEcxjAg0DChUateEvJcUqNcFeGoE/EiVOshF7Im1zJml7Mj2HrkxXonx7ikDLvkz7ouD/y
wU7wp2TquGr2zlPqyWYjPnkcOJVHNIE2UoY6UJZaY3QpUpsjUbc4WbdEZKxbP5pXnnwscoxOd7hHd8VCgtg+is1SjtxlbH56WopxeYh6g5KnY3KFjpusbXrF
iXxjQLqLachbf71egL9fhsShg61nks11lsd9mtCOmKaxkOJLonBprIk2sLBpuX9uv4FW6nuboq2fpa6Ex5iP1ZlcqvBrot+LqdCOrNFQycKA18t0y/WOv+qL
6f2ep7ejq7ih1Lagtc+bxeudx+rErIXDvpzJuaO8ubC2xrSpsr+3ub6wuMXAw8W5wc27xtjDydTJ0Ni/3/D////OtJXOysnP5vvQrHXQzLLPyr3Q1NzP1d7R
rHfRz8jQ2ufWcHXSpXbV0cjUz+LV2uHbRpfZg4LbrX3ZirXZuI7YuY/awpLX1Mja083b2dLY3eXigXvmsXzkeqjkqaThyKXgyabo17rh3dLh3tfg4ePf4unm
5uXl7PPzr3n2ho/spcD/ecb1voHwwLDz0ITz0Zzy17D14JHv27Du5s/p5Nfq5uT37L748N307+Ls7ePu6+Xu7/D79aX79MD/8sL39ufz8/H09PH29vT7+/wd
hINvAAABAHRSTlMAIzM8WP////////////////////////////////////////////////////////////////////v/////////////////////////////
//////////////////////////////////////////////////////////////r8//////////////////////7//////////////////8f+////////////
///x////////////////////OP//6///////////////////////////////////////////////////////////////////////////////////////VZNN
PwAAICRJREFUeNrtnQ9gFNWdx2cv9V6SJYGQzR8IbsjC5s9iwFpQ9CxzBwt2e/FoRGDbux7t1fAnNHjaXORAUvlz1uQ8sKIXjEauIge1gVakGLXeXVvPAnKV
OyuURjAVexY4lETDakmz19/7N++9ndmZsLuYGL7WOG/e6+z8Pvt7v/nNe29nNE3TtBFUGhWiYmW1PoOKlXOoNFFXjpc0xrpOqnJ8jOR9iobupqIWo2upaNm9
gIrVP0RFy9mPUrmhVEh15KSkPWPofmhxRKkSz5O0sDtGBdGVMS1ohaapdfKnQAtu/0qmO7FFKMBUhMvuP2f6PKkvZZqIy9n3Mm1wa1rhYar6I6L21LP9hYVK
3Z568Uz3kBY2x6joplJbsP0VFUqd8ind3RUCgLs3Yd3NAFy7FutaBmDBfVgLGICHWrAeYgAefQbrUQygk6r+yHN7+D/P7aln+wsLlbo99fXieZIWNseo6KNS
W7D9FRVKnfIpfX0SACoOgIoDoOIAqDgAKhWAIPbtcQBilXimKgCpYWdnJz6IBEBqQb5/DsDyUy4VAOJwz5l4gFglnKkJAPkYbTEeILVQPMDyUy4VgCNHotEj
e+jJn8DyUgBCVf0RfqIUAI8B6jHmdJbqMQCEFn19P8AqoACsPiWlAKSThx5HTr4fSwDAq+qP8BM18QDxGJ2dc3TqASwIyi368If8WABg/ikpBRCZHGEnvweL
Ati3b58AQKiC3klLDIDFMTq7urq6CIDI5AjzAKFFX/+OHTsEAFafklIAb8+fX93ZWb9HEgGwjwKQq+qldhjA2draxbHHOHy4q6vraRIE4VP6+tQWGMAOCiDO
pwgAkJgHICgLeQAuC3kALgt5AC4beQBCAGD+/Oq5nZ31ijoPYJEgGEcEQG1tTY3JMcADniYeAJ/S16e2ICHgx8+MqYitk9pxAKjeeztXvReheu8ILlL+DBcp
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
`),
    gente: png(String.raw`
iVBORw0KGgoAAAANSUhEUgAAAtAAAALsCAMAAAD9MXB4AAADAFBMVEUAAAAcIDQcIDQDAwMFCgoUERYcDgoTFB4hFhIlEw5MEzsYGB0zGhMyGhkdGiQbHikK
HDgSGF0UHYkbGLQcHyscIDIfIC0nIC9DHyRVHiwaIwMjISMHIyshISwlIiwjJy4qJTAsIi4fIzgoKTMgJT8hKEc/JBozJCw0JS4uKTQ7KTA/LCJBJBlDJS9L
JCtXJigXPDAqNUorLzsuMUQ5ODo7OkY9PEg+PkkfMFckMmQtN1VQLyNaNiNaOSdGNTZWOi5DOUo6SAhcQzJLQkUNRE4uPl48QVxCQ1AHVT8JWEc0Ykc6SmNL
UzZLUFtaTmMMe1cPn2Rasj4LS34kRXovTH0zSnU9TW9NVXQ+VH9VW2seLZcmQ7hNM6s+XYwpXcYdNMkzS9QvVOBMMOITaXA/X4w9aKAUbaorZM5Kc6Q/Y6hS
ZskZj5MTjchTgb4fk9YSoG0XxH4f5YtMg9s6q95bwN5mJQZhNgBsJiBhNyZfPChmHy12GD1tLy9pQCpvRy96SjFrSTl4UD2KRgGOOyuERTOLLDV/VDaCTzie
OBSxUDa1UTPVSx6XIEaEI1utNzqSSz66KkbRP0+KVwCHWTqTXTxfaER6WkOGXUCZVT2aZESoWjelWUhfbAxfaEWPblmxa0h2gw+fb0Snc0hzfVSpiFqFkBB8
xFq2ZgXCVhqyeQDIbj7hcCTicDq1c1K9gl/NfljcX0rhdVPZjgTbnwH6sQzNkEPtlyP6xzTvtki9hWDnkF5haHSjLGhtdIBeaYxjPsR7g4+lf2NmhLqKj5mQ
mKRoRNB2VeaNZs+Path/nMR/m8WYeet0qOGYsc/DNXbaWGvYbmncgGb/jGa0nHLkmXHlnXXymnHXrWjWn3jGo4XPsJvsnoX/oHrzs47ibaSvjduvj+GqsLv5
tJ/NtOfMs+ub0HzE0ZretpTQyL/ixYvquJTm17Hyz2z0xof/xKP8yqfr3LD2zLF90uWsxd3Y19fe18nZ3ePm4dby7Nfx7+ns6u7948v65ND08u749vD/+/g7
xz4sAAABAHRSTlMAM0X/////////////////////////////////////////////////////////////////////////////////////////////////////
////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////
////////////////////////////////////////////////////////////////////////////////////////////////////////////////////KAF5
AwAAlfFJREFUeNrsvQ+QHcV97zuLjL0VKWonXgmrYtlCErDoINlEUZwgxQ8WgupFvlaBkbHh2QSB9agbP0gUR7Xat+JwX5U5qSC4sqRr17GJq0wSVHaxhdEz
9VwBJ8QVK7rXxHlxsiX5Oq7E9eIgHftmUS6+IJ2S993unpnTf36/mfnO9Gh3pWnDcfGd7/nNb6Y/0/3rWak3iprWtKY1rWlNa1rTFmATqjX+pl0UIAqxSjXq
yKXlv1h5mKsHGMwnUEeKVasW3XjjjTfKIwvUf2MQ/8LHmeZhrh5gNJ9AoCj5Ax9QBy4X89t/I+m/MbFX8y94nhkeWE7mWT6BQJHwK7vS7QPzzE+CmGAr5Ur+
hV4ScDywnFwInoF8QoEi9a4e0Vdd7uih/IvC+EkQJbc3pv58cDl/KeAwHS8JgPiZ95PipObFNJxPQBC7U92u18Nl/By4aavkZ8HthvCXqfkwHS4JoPhZPFB6
3YtvOJ9wIF7e1W3Vqm41PwtuIJ0BN8mmKOi0v2TNV1yHSwIrzkqREz+DB1Kve7EO5xMOxETvdruV/PmAXl7Jz4AoTL28v0zNh+hlpmAjzlRX0PET0vP7y9br
XtyXyCcQiPK/l8YfnW4FPwNi19TL+3kQu92lnW738m5RcGk/ClwZHZmCnTjdjqDjJ6Tn8nD+/Pnz+INUYc2Wx6ethwOx0+12P9jVH51OBT8DbudyQy/vZ0FM
0uk6JSLoLwMcqENTsBPnwH5Bx09IZ/sr0fft23feGYBqfRmQl4+jBwNRfmFK4z/V7eTH5/0siJdfntyGKv4McOOEPBny48CBOjYFO3FMoK34yQGWh0T/yle+
csrUA74MIP15+bhchQIxfgQ2b+52PRn0kyAq/+WqdSr6SRAj0d2s07TtqB8HrqxebAp24hhA2/EHB5j+SvSp7vlTnTrWYNwiLycfj6tQIEYirja7HVEkfpaf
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
`),
  };
}

function panelClient() {
  'use strict';

  const STATES = ['anotada', 'refinada', 'ativa', 'pausada', 'concluida', 'cancelada'];
  const NAMES = { anotada: 'anotada', refinada: 'refinada', ativa: 'ativa', pausada: 'pausada', concluida: 'concluída', cancelada: 'cancelada' };
  const PLURAL = { anotada: 'anotadas', refinada: 'na fila', ativa: 'ativas', pausada: 'pausadas', concluida: 'concluídas', cancelada: 'canceladas', invalida: 'inválidas' };
  const ALERT_TITLES = {
    'parada': 'US parada sem Rumo', 'evidencia-em-ativa': 'Ativa com Evidência preenchida', 'colisao': 'US tocando o mesmo código',
    'contexto': 'Contexto fixo acima do teto', 'base-desatualizada': 'Base desatualizada', 'dependencia': 'Uma US pode quebrar a outra',
    'grafo-velho': 'Grafo desatualizado', 'grafo-sem-hook': 'Grafo sem hook de commit', 'ponteiro-quebrado': 'Ponteiro quebrado na nota',
    'nota-cheia': 'Nota com US demais', 'pausada-fora-da-secao': 'Pausada fora da seção', 'nota-com-relato': 'Nota com relato',
    'ativa-fora-da-nota': 'Ativa fora da nota', 'concluida-na-nota': 'Concluída ainda na nota', 'concluida-sem-evidencia': 'Concluída sem Evidência',
    'cancelada-na-nota': 'Cancelada ainda na nota', 'proximo-de-exemplo': 'Próximo passo não escrito', 'estado-invalido': 'Estado inválido',
    'pausada-sem-espera': 'Pausada sem motivo de espera', 'fora-do-projeto': 'Notas fora da pasta do projeto'
  };
  // level, sign, colour, word
  const LEVELS = [['erro', '✕', 'erro', 'erro'], ['aviso', '▲', 'ambar', 'aviso'], ['info', '●', 'ceu', 'informação']];
  const PAGE = 30;
  const NO_EPIC = '-';

  const $ = id => document.getElementById(id);
  const main = $('conteudo');
  const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

  let data = null, etag = null, dataAt = null, reqSeq = 0, applied = 0;
  let usData = null, usKey = null, usSeq = 0, usMissing = false, usError = null;
  let source = null, retryTimer = null, offline = false, drops = 0, loadError = null;
  let act = null, actAt = null, actStamp = 0, actSeq = 0, actError = false;
  let route = parseRoute(), hash = location.hash;
  let pointer = null;

  // Screen state (open items, page sizes, scroll) survives F5; it belongs to the browser only.
  const ui = { open: {}, more: {}, scroll: {}, office: { jan: 60, us: '', quem: '', aba: 'ativ' }, team: { modo: 'falta', ab: null },
    road: { vista: 'us', sem: 4, desl: 0, feitas: true, fios: true, sel: null, selE: null, fec: [] }, spend: 30 };
  try { Object.assign(ui, JSON.parse(sessionStorage.getItem('painel') || '{}')); } catch (e) { /* private mode */ }
  function persist() { try { sessionStorage.setItem('painel', JSON.stringify(ui)); } catch (e) { /* private mode */ } }

  // ---------- DOM helpers ----------
  const SVG_TAGS = /^(svg|path|circle|g|ellipse|rect|defs|stop|linearGradient|radialGradient|title)$/;
  function h(tag, attrs, ...kids) {
    const el = SVG_TAGS.test(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') el.textContent = v;
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) el.append(kid);
    return el;
  }
  function setText(el, text) { if (el.textContent !== text) el.textContent = text; }

  // Keyed reconciler: a node is rebuilt only when its signature changes; containers update in place.
  function sync(parent, items, live) {
    const old = new Map();
    for (const c of Array.from(parent.children)) old.set(c.dataset.k === undefined ? c : c.dataset.k, c);
    let ref = parent.firstElementChild;
    for (const it of items) {
      if (!it) continue;
      let node = old.get(it.k);
      old.delete(it.k);
      const sig = it.sig === undefined ? '' : JSON.stringify(it.sig);
      if (!node || node.__sig !== sig) {
        const fresh = it.make();
        fresh.dataset.k = it.k;
        fresh.__sig = sig;
        if (live && it.flash) flash(fresh);
        if (node) { if (node === ref) ref = fresh; node.replaceWith(fresh); }
        node = fresh;
      }
      if (node === ref) ref = ref.nextElementSibling;
      else parent.insertBefore(node, ref);
      if (it.update) it.update(node);
    }
    for (const n of old.values()) n.remove();
  }
  function flash(el) { el.classList.add('mudou'); setTimeout(() => el.classList.remove('mudou'), 2000); }

  function details(key, defaultOpen, attrs, ...kids) {
    const el = h('details', attrs, ...kids);
    el.open = key in ui.open ? ui.open[key] : defaultOpen;
    let was = el.open;
    el.addEventListener('toggle', () => {
      if (el.open === was) return;
      was = el.open;
      ui.open[key] = el.open;
      persist();
      render(false);
    });
    return el;
  }

  // ---------- text rules ----------
  function usName(title) {
    let s = clean(title).replace(/^US-\d+[a-z]?(\s*[—–:-]\s*|\s+)/, '');
    if (s.indexOf(' ') < 0) s = s.replace(/-/g, ' ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  const usLabel = u => u.id || usName(u.titulo);
  const stateName = s => NAMES[s] || ('estado inválido: ' + (s || 'vazio'));
  const clean = s => String(s || '').replace(/\*\*|`/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  const usHref = key => '#/us/' + encodeURIComponent(key);
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

  function trail(u) { return epicTag(u)[1] + (u.ilha ? ' · ilha ' + u.ilha : ''); }
  function steps(u) {
    const list = u.etapas || [];
    const cur = u.etapaAtual;
    let at = -1;
    if (cur) at = list.findIndex(e => e.etapa === cur.etapa && e.papel === cur.papel && e.estado !== 'feito' && e.estado !== 'reprovado');
    const classes = list.map((e, i) => i === at ? 'atual' : e.estado === 'feito' ? 'feito' : e.estado === 'reprovado' ? 'reprovado' : 'pendente');
    const done = list.filter(e => e.estado === 'feito').length;
    let text, label;
    if (!list.length) { text = 'sem Time'; label = 'sem Time'; }
    else if (at < 0) { text = done + '/' + list.length + ' · etapas encerradas'; label = done + ' de ' + list.length + ' etapas feitas; etapas encerradas'; }
    else {
      text = (at + 1) + '/' + list.length + ' · ' + cur.papel + ' · ' + cur.etapa;
      label = done + ' de ' + list.length + ' etapas feitas; atual: ' + cur.etapa + ', ' + cur.papel;
    }
    return { classes, text, label };
  }
  // ---------- cards and rows ----------
  const SEG = { feito: 'f', atual: 'a', reprovado: 'r' };
  function segments(s) {
    return s.classes.length ? h('span', { class: 'segs', role: 'img', 'aria-label': s.label }, s.classes.map(c => h('i', { class: SEG[c] }))) : null;
  }
  // "Épico › Feature" in the colour the epic has on the home screen.
  function epicTag(u) {
    const e = data.epicos.find(x => x.chave === u.epico);
    if (!e) return ['cinza', 'Sem épico', 'Sem épico'];
    const f = e.features.find(x => x.chave === u.feature), name = usName(e.titulo);
    return [epicColor(u), name + (f ? ' › ' + featureName(f) : ''), name + (f ? ' › ' + usName(f.titulo) : '')];
  }
  // `place` is the position in the queue (0 outside it).
  function cardItem(u, place) {
    const s = steps(u), at = s.classes.indexOf('atual'), n = u.etapas.length;
    const days = u.rumo && typeof u.rumo.idade === 'number' ? u.rumo.idade : null;
    const pills = [];
    if (!STATES.includes(u.estado)) pills.push(['erro', '✕ ' + stateName(u.estado)]);
    if (u.perguntas > 0) pills.push(['rosa', '? ' + plural(u.perguntas, 'pergunta', 'perguntas')]);
    if (u.parada) pills.push(['ambar', '⏲ parada' + (days === null ? ', sem Rumo' : ' há ' + days + ' d')]);
    if (u.alertas > 0) {
      const mine = data.alertas.filter(a => a.us.includes(u.chave));
      const [, sign, color] = LEVELS.find(l => mine.some(a => a.nivel === l[0])) || LEVELS[1];
      pills.push([color, sign + ' ' + plural(u.alertas, 'alerta', 'alertas')]);
    }
    if (u.estado === 'ativa' && u.comEvidencia) pills.push(['verde', 'Evidência preenchida']);
    const m = {
      state: u.estado, id: (place ? place + 'ª ' : '') + (u.id || ''), name: usName(u.titulo), tag: epicTag(u), s,
      foot: !n ? 'sem Time' : at < 0 ? 'etapas encerradas' : (at + 1) + ' de ' + n + ' · ' + clean(u.etapaAtual.papel) + ' · ' + clean(u.etapaAtual.etapa),
      since: u.estado === 'pausada' && typeof u.pausadaHa === 'number' ? 'pausada há ' + u.pausadaHa + ' d' : when(days),
      island: u.ilha, pills, next: u.estado === 'ativa' ? clean(u.proximo) || 'não está na nota' : '', wait: clean(u.espera)
    };
    return {
      k: 'us:' + u.chave, sig: m, flash: true,
      make: () => h('li', { 'data-a': true }, h('a', { class: 'us c-' + (STATE_COLORS[m.state] || 'cinza'), href: usHref(u.chave), 'data-f': 'link' },
        h('span', { class: 'topo' }, h('span', { class: 'pil c-' + m.tag[0], title: m.tag[2], text: m.tag[1] }), h('span', { class: 'id', text: m.id })),
        h('strong', { text: m.name }),
        segments(m.s),
        h('span', { class: 'pe' }, h('span', { class: 'corta', title: m.foot, text: m.foot }), h('span', { class: 'quando', text: m.since })),
        m.island ? h('span', { class: 'mini mudo', text: 'ilha ' + m.island }) : null,
        m.pills.length ? h('span', { class: 'pils' }, m.pills.map(([color, text]) => h('span', { class: 'pil c-' + color, text }))) : null,
        m.next ? h('span', { class: 'esp' }, h('b', { text: 'Próximo: ' }), m.next) : null,
        m.wait ? h('span', { class: 'esp corta', text: 'Espera: ' + m.wait }) : null))
    };
  }
  function closedRow(u, told) {
    const m = { id: u.id, name: usName(u.titulo) + (told && u.estado === 'cancelada' ? ' (cancelada)' : '') };
    return {
      k: 'us:' + u.chave, sig: m, flash: true,
      make: () => h('li', { 'data-a': true }, h('a', { href: usHref(u.chave), 'data-f': 'link' }, h('span', { class: 'id', text: m.id || '' }), ' ' + m.name))
    };
  }
  function paged(listKey, items) {
    const limit = ui.more[listKey] || PAGE;
    return { shown: items.slice(0, limit), rest: items.length - Math.min(limit, items.length), limit };
  }
  function moreItem(listKey, p) {
    if (p.rest <= 0) return null;
    return {
      k: 'mais:' + listKey, sig: [p.rest, p.limit],
      make: () => h('button', {
        type: 'button', class: 'mais', 'data-f': 'more', text: 'Mostrar mais ' + Math.min(PAGE, p.rest) + ' (' + p.rest + ' restantes)',
        onclick: () => {
          const before = p.limit;
          ui.more[listKey] = before + PAGE;
          persist();
          render(false);
          const box = main.querySelector('[data-list="' + CSS.escape(listKey) + '"]');
          const link = box && box.children[before] && box.children[before].querySelector('a');
          if (link) link.focus({ preventScroll: true });
        }
      })
    };
  }
  // A list plus its empty message and "show more" button, inside a stable container.
  function listItems(listKey, tag, cls, items, emptyText, live) {
    const p = paged(listKey, items);
    return [
      { k: 'ul:' + listKey, make: () => h(tag, { class: cls, 'data-list': listKey, 'data-c': listKey }), update: el => sync(el, p.shown.map(x => x.item()), live) },
      !items.length && emptyText ? { k: 'vazio:' + listKey, make: () => h('p', { class: 'mudo', text: emptyText }) } : null,
      moreItem(listKey, p)
    ];
  }

  // ---------- activity (US-158) ----------
  const ACTIONS = {
    comecando: 'começando', lendo: 'lendo arquivos', procurando: 'procurando', editando: 'editando arquivos', testando: 'testando',
    comandando: 'rodando um comando', pesquisando: 'pesquisando na internet', delegando: 'passando tarefa para a equipe',
    perguntando: 'fazendo uma pergunta para você', entregando: 'entregando o resultado', outra: 'usando uma ferramenta'
  };
  const RECENT = 30 * 60000;   // how long a silent one stays under "Agora"
  const hm = t => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const spent = ms => { const m = Math.max(0, Math.floor(ms / 60000)); return m < 1 ? 'menos de 1 min' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h ' + (m % 60) + ' min'; };
  function actLine(x, now) {
    const start = x.inicio && Date.parse(x.inicio), end = x.fim && Date.parse(x.fim), last = x.sinal && Date.parse(x.sinal);
    const who = x.papel === 'sessão principal' || x.papel === 'ajudante sem papel' ? x.papel.charAt(0).toUpperCase() + x.papel.slice(1) : x.papel;
    const action = ACTIONS[x.acao] || ACTIONS.outra;
    let state, time = null;
    if (x.estado === 'trabalhando') {
      state = offline ? 'sem conexão' : action;
      if (start) time = 'começou ' + hm(start) + (offline ? '' : ', há ' + spent(now - start));
    } else if (x.estado === 'sem-sinal') {
      state = now - last > RECENT ? 'sem sinal desde ' + hm(last) : 'sem sinal há ' + spent(now - last) + ' · por último: ' + action;
      if (start) time = 'começou ' + hm(start);
    } else {
      state = x.estado === 'respondeu' ? 'respondeu' : 'terminou';
      time = start ? hm(start) + ' às ' + hm(end) + ', ' + spent(end - start) : 'às ' + hm(end);
    }
    return { who, state, time };
  }
  function actItem(x, now) {
    const p = actLine(x, now);
    const card = x.us && data.us.find(u => u.id === x.us);
    return {
      k: 'at' + x.n, sig: [p, card ? card.chave : null],
      make: () => h('li', null, p.who + ' · ' + p.state,
        card ? [' · ', h('a', { href: usHref(card.chave), 'data-f': 'link', text: x.us })] : null,
        p.time ? ' · ' + p.time : null)
    };
  }
  // The situation sentence, the limit of what is read and the split between now and earlier.
  function activityNote(now) {
    const failed = actError || !!act && act.situacao === 'ilegivel';
    const items = act && !failed ? act.itens : [];
    const current = [], earlier = [];
    for (const x of items) (x.estado === 'trabalhando' || x.estado === 'sem-sinal' && now - Date.parse(x.sinal) <= RECENT ? current : earlier).push(x);
    earlier.sort((a, b) => Date.parse(b.fim || b.sinal) - Date.parse(a.fim || a.sinal));
    const working = current.filter(x => x.estado === 'trabalhando').length;
    const latest = earlier.length ? earlier[0].fim || earlier[0].sinal : null;
    const note = failed ? 'Não foi possível ler a atividade. O resto do painel continua funcionando.'
      : !act ? 'Lendo a atividade…'
      : offline ? 'Sem conexão: atividade das ' + actAt
      : act.situacao === 'sem-registro' ? 'Ainda não há registro do Claude Code para este projeto.'
      : !items.length ? 'Nenhuma atividade hoje.'
      : !current.length ? 'Ninguém trabalhando agora.' + (latest ? ' Último sinal às ' + hm(latest) + '.' : '')
      : null;
    const limit = 'Só as sessões do Claude Code abertas na pasta do projeto ' + data.projeto + '. Sessões em worktree ou subpasta e outras ferramentas não aparecem aqui.';
    return { failed, items, current, earlier, working, note, limit };
  }
  function fillActivity(el) {
    const now = Date.now();
    const { failed, items, current, earlier, working, note, limit } = activityNote(now);
    const title = 'Agora' + (offline ? '' : ' · ' + (current.length > working ? working + ' trabalhando, ' + (current.length - working) + ' sem sinal' : working));
    const all = !!ui.more.atv, silent = current.length - working;
    setText(el.querySelector('summary'), failed ? 'Atividade: não foi possível ler' : !act ? 'Atividade: lendo…' : offline ? 'Atividade: sem conexão, dados das ' + actAt
      : act.situacao === 'sem-registro' ? 'Atividade: sem registro do Claude Code'
      : (working ? working + ' trabalhando agora' : 'Ninguém trabalhando agora') + (silent ? ', ' + silent + ' sem sinal' : ''));
    sync(el.querySelector('.corpo'), el.open ? [
      note ? { k: 'nota', sig: note, make: () => h('p', { class: 'fraco', text: note }) } : null,
      items.length ? { k: 'agora', make: () => h('h3'), update: e => setText(e, title) } : null,
      current.length ? { k: 'lista', make: () => h('ul', { class: 'lista' }), update: e => sync(e, current.map(x => actItem(x, now)), false) } : null,
      earlier.length ? {
        k: 'cedo',
        make: () => details('atv:cedo', false, { class: 'sub-enc' }, h('summary', { 'data-f': 'sum' }), h('div', { class: 'corpo' })),
        update: e => {
          setText(e.querySelector('summary'), 'Mais cedo hoje · ' + earlier.length);
          sync(e.querySelector('.corpo'), [
            { k: 'ul', make: () => h('ul', { class: 'lista' }), update: ul => sync(ul, (all ? earlier : earlier.slice(0, 10)).map(x => actItem(x, now)), false) },
            earlier.length > 10 ? {
              k: 'mais', sig: [all, earlier.length],
              make: () => h('button', { type: 'button', class: 'botao mais', 'data-f': 'more', 'aria-expanded': String(all), text: all ? 'ver menos' : 'ver mais ' + (earlier.length - 10), onclick: () => { ui.more.atv = all ? 0 : 1; persist(); render(false); } })
            } : null
          ], false);
        }
      } : null,
      act && !failed && act.cortados > 0 ? { k: 'corte', make: () => h('p', { class: 'fraco', text: 'Mostrando os 50 mais recentes de hoje.' }) } : null,
      { k: 'limite', sig: data.projeto, make: () => h('p', { class: 'fraco', text: limit }) }
    ] : [], false);
  }
  // Activity alone repaints only its own section (or the office): no announcement, and focus and scroll stay where they were.
  function renderActivity(fresh) {
    if (data && route.view === 'escritorio') return updateOffice(fresh);
    const el = data && route.view === 'quadro' && main.querySelector('[data-k="atividade"]');
    if (!el) return;
    const anchors = anchorList(), focus = focusMark();
    fillActivity(el);
    restoreFocus(focus);
    restoreAnchor(anchors);
  }

  // ---------- shell of the pages (US-151) ----------
  // Two columns: the page in the middle and the "next" column beside it.
  function twoCols(name, items, live) {
    sync(main, [{
      k: 'pg:' + name,
      make: () => h('div', { class: 'inicio' }, h('div', { class: 'centro' }), h('aside', { class: 'lado', 'aria-label': 'A seguir' })),
      update: el => { sync(el.firstElementChild, items, live); sync(el.lastElementChild, asideItems(), live); }
    }], false);
  }
  // One wide column, for the screens without the "next" one.
  function wide(name, items, live) {
    sync(main, [{ k: 'pg:' + name, make: () => h('div', { class: 'larga' }), update: el => sync(el, items, live) }], false);
  }
  function pageHead(k, eyebrow, title, em, sub, extra, sig) {
    return {
      k, sig: [eyebrow, title, em, sub, sig],
      make: () => h('header', { class: 'tit' },
        h('div', null, eyebrow ? h('p', { class: 'olho', text: eyebrow }) : null,
          h('h1', { tabindex: '-1', 'data-f': 'titulo' }, title, em ? ' ' : null, em ? h('em', { text: em }) : null),
          sub ? h('p', { text: sub }) : null),
        extra ? h('div', { class: 'dir' }, extra()) : null)
    };
  }
  const noUsItem = () => ({ k: 'sem-us', make: () => h('div', { class: 'cartao' }, h('p', null, 'Nenhuma US ainda. Crie a primeira com ', h('code', { class: 'mono', text: 'marvin --us <caminho>' }), '.')) });
  const calmItem = (k, title, sub) => ({ k, make: () => h('div', { class: 'calmo c-verde' }, h('span', { class: 'ico' }, icon('ok')), h('div', null, h('h2', { text: title }), sub ? h('p', { class: 'mudo', text: sub }) : null)) });

  // ---------- board ----------
  // One closed line under the title; open, it shows everything the activity section has.
  function activityItem() {
    return { k: 'atividade', make: () => details('atv', false, { class: 'atv' }, h('summary', { 'data-f': 'sum' }), h('div', { class: 'corpo' })), update: fillActivity };
  }
  function column(state, title, list, live) {
    const key = 'col:' + state, queue = state === 'refinada';
    return {
      k: key,
      make: () => h('section', { class: 'coluna c-' + STATE_COLORS[state] }, h('h2', { tabindex: '-1' }, title, h('span')), h('div', { class: 'corpo' })),
      update: el => {
        el.classList.toggle('vazia', !list.length);
        setText(el.querySelector('h2 span'), String(list.length));
        sync(el.querySelector('.corpo'), listItems(key, queue ? 'ol' : 'ul', null, list.map((u, i) => ({ item: () => cardItem(u, queue ? i + 1 : 0) })), '', live), false);
      }
    };
  }
  // A folded pile of closed USs, the most recent note first; `told` writes which one was cancelled.
  function stack(key, label, list, live, told) {
    const days = u => u.rumo && typeof u.rumo.idade === 'number' ? u.rumo.idade : Number.MAX_SAFE_INTEGER;
    return {
      k: key,
      make: () => details(key, false, { class: 'pilha' }, h('summary', { 'data-f': 'sum' }, h('span', { text: label }), h('b')), h('div', { class: 'corpo' })),
      update: el => {
        setText(el.querySelector('summary b'), String(list.length));
        sync(el.querySelector('.corpo'), el.open ? listItems(key, 'ul', null, [...list].sort((a, b) => days(a) - days(b)).map(u => ({ item: () => closedRow(u, told) })), 'Nada aqui', live) : [], false);
      }
    };
  }
  function viewBoard(live) {
    const by = {};
    for (const s of STATES) by[s] = [];
    const invalid = [];
    for (const u of data.us) (by[u.estado] || invalid).push(u);
    const total = data.contagem.total;
    const open = OPEN.reduce((n, s) => n + by[s].length, 0);
    twoCols('quadro', [
      pageHead('tit', 'Quadro', 'Tudo no', 'seu estado', plural(open, 'aberta', 'abertas') + ' de ' + (total - data.contagem.cancelada) + '. Coluna vazia fica recolhida até ter o que mostrar.'),
      activityItem(),
      !total ? noUsItem() : null,
      invalid.length ? {
        k: 'invalidos', sig: invalid.map(u => [u.chave, u.id, u.titulo, u.estado]),
        make: () => h('section', { class: 'cartao c-erro' }, h('strong', { text: '✕ ' + plural(invalid.length, 'US com estado inválido', 'US com estado inválido') }),
          h('ul', null, invalid.map(u => h('li', { 'data-k': 'us:' + u.chave },
            h('a', { href: usHref(u.chave), 'data-f': 'link', text: usLabel(u) }), ' · estado escrito: ', h('code', { class: 'mono', text: u.estado || '(vazio)' })))))
      } : null,
      total ? {
        k: 'quadro',
        make: () => h('div', { class: 'quadro' }),
        update: el => sync(el, [
          column('ativa', 'Em andamento', by.ativa, live),
          column('refinada', 'Fila', by.refinada, live),
          column('pausada', 'Pausadas', by.pausada, live),
          column('anotada', 'Anotadas', by.anotada, live),
          {
            k: 'encerradas',
            make: () => h('section', { class: 'coluna c-verde' }, h('h2', { tabindex: '-1' }, 'Encerradas', h('span')), h('div', { class: 'corpo' })),
            update: e => {
              setText(e.querySelector('h2 span'), String(by.concluida.length + by.cancelada.length));
              sync(e.querySelector('.corpo'), [
                stack('pilha:concluida', 'Concluídas', by.concluida, live),
                stack('pilha:cancelada', 'Canceladas', by.cancelada, live)
              ], false);
            }
          }
        ], false)
      } : null
    ], live);
  }

  // ---------- epics ----------
  function countOf(list) {
    const c = { total: list.length, invalida: 0 };
    for (const s of STATES) c[s] = 0;
    for (const u of list) if (STATES.includes(u.estado)) c[u.estado]++; else c.invalida++;
    return c;
  }
  // Floor, as on the home screen: one epic, one number.
  const floorPct = c => c.total > c.cancelada ? Math.floor(100 * c.concluida / (c.total - c.cancelada)) : null;
  // Only cancelled USs (or none) is not a delay: no "0 de 0".
  const tally = c => c.total > c.cancelada ? c.concluida + ' de ' + (c.total - c.cancelada) + ' concluídas' : c.total ? 'só canceladas' : 'sem US';
  const distribution = c => STATES.concat('invalida').filter(s => c[s]).map(s => c[s] + ' ' + (c[s] === 1 && s !== 'refinada' ? (s === 'invalida' ? 'inválida' : NAMES[s]) : PLURAL[s]));

  // A feature is named by what comes before the dash; the sentence after it does not fit a pill.
  function featureName(f) { return usName(f.titulo).split(' — ')[0]; }

  // One feature (or the USs straight under the epic): the open ones as cards, the closed ones in a pile.
  function epicGroup(k, title, us, sub, color, live) {
    return {
      k: 'ft:' + k,
      make: () => h('section', { class: 'cartao' }),
      update: el => {
        const open = us.filter(u => !isClosed(u)).sort((a, b) => OPEN.indexOf(a.estado) - OPEN.indexOf(b.estado));
        const shut = us.filter(isClosed);
        sync(el, [
          { k: 'cab', sig: [title, sub], make: () => cardHead(color, 'epicos', title, sub) },
          open.length ? { k: 'eps', make: () => h('ul', { class: 'eps', 'data-c': 'ft:' + k }), update: ul => sync(ul, open.map(u => cardItem(u, 0)), live) }
            : line('vazio', us.length, 'mudo', us.length ? 'Nenhuma aberta.' : 'Sem US.'),
          shut.length ? { k: 'fim', make: () => h('div', { class: 'fim c-verde' }), update: d => sync(d, [stack('enc:' + k, 'Encerradas', shut, live, true)], false) } : null
        ], false);
      }
    };
  }
  function epicShelf(k, color, ic, title, list, live) {
    return list.length ? {
      k, make: () => h('section', { class: 'cartao' }),
      update: el => sync(el, [
        { k: 'cab', make: () => cardHead(color, ic, title) },
        { k: 'eps', make: () => h('div', { class: 'eps' }), update: box => sync(box, list.map(e => ({ k: 'ep:' + e.key, sig: e, flash: true, make: () => epicCard(e) })), live) }
      ], false)
    } : null;
  }
  function viewEpics(live) {
    const groups = epicGroups(data.epicos, data.us);
    const orphans = data.us.filter(u => groups.semEpico.includes(u.chave));
    const key = route.key;
    if (!key) {
      const all = epicsData();
      const pick = keys => all.filter(e => keys.includes(e.key)).sort((a, b) => b.open.length - a.open.length);
      twoCols('epicos', [
        pageHead('tit', 'Épicos', 'Cada frente,', 'até onde foi', plural(groups.abertas.length, 'com US aberta', 'com US abertas') + ', ' + plural(groups.prontos.length, 'pronto', 'prontos') + '.'),
        !data.epicos.length && !orphans.length ? noUsItem() : null,
        epicShelf('abertas', 'azul', 'play', 'Com US aberta', pick(groups.abertas), live),
        epicShelf('prontos', 'verde', 'ok', 'Prontos', pick(groups.prontos), live),
        epicShelf('nada', 'cinza', 'lista', 'Sem nada concluído', pick(groups.nada), live),
        epicShelf('sem', 'cinza', 'lista', 'Sem épico', orphans.length ? [epicModel(NO_EPIC, 'Sem épico', 'cinza', countOf(orphans), orphans)] : [], live)
      ], live);
      return;
    }
    const orphan = key === NO_EPIC;
    const at = data.epicos.findIndex(e => e.chave === key);
    const epic = orphan ? (orphans.length ? { titulo: 'Sem épico', features: [] } : null) : data.epicos[at];
    const back = { k: 'volta', make: () => h('a', { class: 'volta', href: '#/roadmap', 'data-f': 'link', text: '← Roadmap' }) };
    if (!epic) {
      twoCols('epico', [back, { k: 'msg', make: () => h('section', { class: 'cartao' }, h('h1', { tabindex: '-1', text: 'Épico não encontrado' })) }], live);
      return;
    }
    const mine = orphan ? orphans : data.us.filter(u => u.epico === key);
    const direct = mine.filter(u => !epic.features.some(f => f.chave === u.feature));
    const c = orphan ? countOf(mine) : epic.contagem, pct = floorPct(c);
    const color = at < 0 ? 'cinza' : EPIC_COLORS[at % EPIC_COLORS.length];
    const hasOpen = f => mine.some(u => u.feature === f && !isClosed(u));
    twoCols('epico', [
      back,
      pageHead('tit', '', usName(epic.titulo), '', tally(c) + (pct === null ? '' : ' · ' + pct + '%')),
      { k: 'barra', sig: [color, pct], make: () => h('div', { class: 'c-' + color }, fill(pct || 0)) },
      { k: 'dist', sig: c, make: () => h('div', { class: 'pils' }, distribution(c).map(t => h('span', { class: 'pil c-cinza', text: t })), c.cancelada ? h('span', { class: 'mudo mini', text: 'canceladas fora da conta' }) : null) },
      // what is still open comes first
      ...[...epic.features].sort((a, b) => hasOpen(b.chave) - hasOpen(a.chave)).map(f => epicGroup(f.chave, featureName(f), mine.filter(u => u.feature === f.chave), tally(f.contagem), color, live)),
      direct.length ? epicGroup('direto:' + key, orphan ? 'US sem épico' : 'Direto no épico', direct, tally(countOf(direct)), color, live) : null
    ], live);
  }

  // ---------- alerts ----------
  function alertItem(a) {
    const who = a.us.map(k => { const u = data.us.find(x => x.chave === k); return { key: k, label: u ? usLabel(u) : k }; });
    const [, , color, word] = LEVELS.find(l => l[0] === a.nivel) || LEVELS[1];
    return {
      k: 'al:' + a.tipo + '|' + a.us.join(',') + '|' + a.texto, sig: { a, who }, flash: true,
      make: () => h('li', { class: 'item c-' + color, 'data-a': true },
        h('span', { class: 'ico' }, icon('alerta')),
        h('div', { class: 'm' }, h('strong', { text: ALERT_TITLES[a.tipo] || a.tipo }), h('p', { text: a.texto }),
          who.length ? h('div', { class: 'pils' }, who.map((w, i) => h('a', { class: 'pil c-cinza', href: usHref(w.key), 'data-f': 'us' + i, text: w.label }))) : null),
        h('span', { class: 'pil c-' + color, text: word }))
    };
  }
  function viewAlerts(live) {
    const complete = data.completo;
    const noGraph = complete && (!data.grafo || data.grafo.situacao !== 'ok');
    const rank = a => LEVELS.findIndex(l => l[0] === a.nivel);
    const loud = data.alertas.filter(a => a.nivel !== 'info').sort((a, b) => rank(a) - rank(b));
    const quiet = data.alertas.filter(a => a.nivel === 'info');
    const rows = (k, list) => ({ k, make: () => h('ul', { 'data-c': k }), update: ul => sync(ul, list.map(alertItem), live) });
    twoCols('alertas', [
      pageHead('tit', 'Alertas', 'A saúde', 'da base', 'O que o marvin --status aponta, em ordem de gravidade.'),
      {
        k: 'alertas', make: () => h('section', { class: 'cartao' }),
        update: box => sync(box, [
          !complete ? line('calc', 'calc', 'mudo', 'Calculando alertas e grafo… a lista abaixo ainda está incompleta.') : null,
          loud.length ? rows('graves', loud) : null,
          quiet.length ? {
            k: 'infos',
            make: () => details('nivel:info', false, { class: 'infos' }, h('summary', { 'data-f': 'sum' }), h('div', { class: 'corpo' })),
            update: d => { setText(d.querySelector('summary'), 'Informações (' + quiet.length + ')'); sync(d.querySelector('.corpo'), [rows('leves', quiet)], false); }
          } : null,
          complete && !data.alertas.length ? calmItem('nenhum', 'Tudo certo por aqui', 'Nenhum alerta na última leitura.') : null,
          noGraph ? line('sem-grafo', 'sem', 'mudo mini', 'Colisão entre US não foi calculada: sem grafo.') : null
        ], false)
      }
    ], live);
  }

  // ---------- waiting for you ----------
  function voceItem(u) {
    const w = waitOf(u), questions = questionsOf(u.perguntasTexto, clean);
    const state = (STATE_TITLES[u.estado] || stateName(u.estado)).toLowerCase();
    const m = {
      color: w.action ? 'ambar' : 'rosa', icon: w.action ? 'pausa' : 'voce', name: usName(u.titulo),
      sub: [u.id, state, w.after ? 'depois da ' + w.after : ''].filter(Boolean).join(' · '),
      action: w.action ? clean(u.espera) : '', questions, more: u.perguntas > 10 ? u.perguntas - questions.length : 0
    };
    return {
      k: 'vo:' + u.chave, sig: m, flash: true,
      make: () => h('section', { class: 'cartao', 'data-a': true },
        cardHead(m.color, m.icon, m.name, m.sub, h('a', { class: 'volta', href: usHref(u.chave), 'data-f': 'link', text: 'Abrir →' })),
        m.action ? h('p', null, h('b', { text: 'Ação sua: ' }), m.action) : null,
        m.questions.length ? h('ol', { class: 'pergs' }, m.questions.map(q => h('li', { text: q }))) : null,
        m.more > 0 ? h('p', { class: 'mudo mini', text: 'e mais ' + m.more + ' na US' }) : null)
    };
  }
  function viewVoce(live) {
    const queue = ownerQueue(data.us);
    twoCols('voce', [
      pageHead('tit', 'Decisões', 'Esperando', 'você', queue.length ? plural(queue.length, 'US só anda', 'US só andam') + ' com uma resposta ou ação sua.' : ''),
      ...queue.map(voceItem),
      queue.length ? line('pe', 'pe', 'mudo mini', 'Só leitura: responda no chat.') : { k: 'nada', make: () => h('section', { class: 'cartao' }, calmItem('nada', 'Nada espera por você.').make()) }
    ], live);
  }

  // ---------- US page ----------
  function section(key, title, sigValue, body, color, ic, sub) {
    return {
      k: key, sig: [sigValue, sub], flash: true,
      make: () => h('section', { class: 'cartao', 'data-a': true }, cardHead(color, ic, title, sub), body())
    };
  }
  const note = text => h('p', { class: 'mudo', text });
  // Server-rendered Markdown: only *Html fields ever reach innerHTML.
  function markdown(html, name) {
    const box = h('div', { class: 'md' });
    box.innerHTML = html;
    let i = 0;
    for (const el of Array.from(box.querySelectorAll('table, pre'))) {
      const wrap = h('div', { class: 'rolagem', tabindex: '0', role: 'region', 'aria-label': (el.tagName === 'PRE' ? 'Código em ' : 'Tabela em ') + name, 'data-f': 'rol' + (i++) });
      el.replaceWith(wrap);
      wrap.append(el);
    }
    for (const a of box.querySelectorAll('a')) if ((a.getAttribute('href') || '').startsWith('/api/arquivo')) a.target = '_blank';
    let f = 0;
    for (const a of box.querySelectorAll('a')) a.setAttribute('data-f', 'md' + (f++));
    return box;
  }
  function mdSection(key, title, html, color, ic, emptyText) {
    return section(key, title, html, () => html ? markdown(html, title) : note(emptyText || 'Não preenchido.'), color, ic);
  }
  function rumoSection(html, chave) {
    const moreKey = 'rumo:' + chave;
    const all = !!ui.more[moreKey];
    return section('rumo', 'Rumo', [html, all], () => {
      if (!html) return note('Não preenchido.');
      const box = markdown(html, 'Rumo');
      const list = box.querySelector('ul, ol');
      const items = list ? Array.from(list.children) : [];
      if (items.length <= 5) return box;
      if (!all) items.slice(0, -5).forEach(li => li.remove());
      return h('div', null,
        h('button', { type: 'button', class: 'botao', 'data-f': 'more', 'aria-expanded': String(all), text: all ? 'Mostrar só os 5 últimos' : 'Ver anteriores (' + (items.length - 5) + ')', onclick: () => { ui.more[moreKey] = all ? 0 : 1; persist(); render(false); } }),
        box);
    }, 'azul', 'play');
  }
  // Short list with "ver mais".
  function capped(listKey, list, size, row) {
    const all = !!ui.more[listKey];
    const ul = h('ul', null, (all ? list : list.slice(0, size)).map(row));
    if (list.length <= size) return ul;
    return h('div', null, ul, h('button', {
      type: 'button', class: 'mais', 'data-f': listKey, 'aria-expanded': String(all), text: all ? 'ver menos' : 'ver mais ' + (list.length - size),
      onclick: () => { ui.more[listKey] = all ? 0 : 1; persist(); render(false); }
    }));
  }
  const fileAt = s => (s.arquivo || '') + (s.linha ? ':' + String(s.linha).replace(/^L/, '') : '');
  const symbol = s => h('li', { class: 'item' }, h('div', { class: 'm' }, h('strong', { text: s.rotulo }), h('p', { class: 'mono', text: fileAt(s) })));
  const dependent = d => h('li', { class: 'item' }, h('div', { class: 'm' }, h('strong', { text: d.rotulo }),
    h('p', { text: 'depende disso, ' + (d.nivel === 1 ? 'direto' : 'a ' + d.nivel + ' passos') + (d.arquivo ? ' · ' + fileAt(d) : '') })));

  function neighbourhood(v, chave) {
    const moreState = Object.keys(ui.more).filter(k => k.startsWith('viz:' + chave)).map(k => k + ui.more[k]);
    return section('vizinhanca', 'Vizinhança no grafo', [v, moreState], () => {
      if (v.situacao === 'calculando') return note('Calculando a vizinhança…');
      if (v.situacao === 'sem-grafo') return h('p', null, h('strong', { text: 'Sem grafo.' }), ' Rode ', h('code', { class: 'mono', text: 'marvin --graphify' }), ' para ver quem depende deste código.');
      if (v.situacao === 'ilegivel') return h('p', null, 'O grafo existe, mas não pôde ser lido (', h('code', { class: 'mono', text: 'graphify-out/graph.json' }), ').');
      if (v.situacao === 'sem-mapa') return h('p', null, 'Sem mapa: o ', h('em', { text: 'Código tocado' }), ' está vazio ou fora do grafo.');
      const near = v.dependentes.slice().sort((a, b) => a.nivel - b.nivel);
      const others = v.outrasUs.slice().sort((a, b) => b.comum - a.comum);
      return h('div', null,
        v.velho ? h('p', { class: 'pil c-ambar', text: '▲ O grafo é mais velho que o último commit' }) : null,
        !near.length ? note('Nada depende: folha do grafo') : capped('viz:' + chave + ':dep', near, 5, dependent),
        !others.length ? note('Nenhuma outra US no mesmo código.') : capped('viz:' + chave + ':outras', others, 8, o => h('li', { class: 'item' },
          h('a', { class: 'm', href: usHref(o.chave), 'data-f': 'o:' + o.chave }, h('strong', { text: usName(o.titulo) }),
            h('p', { text: [o.id, stateName(o.estado), plural(o.comum, 'nó em comum', 'nós em comum')].filter(Boolean).join(' · ') })))),
        details('viz:' + chave + ':tocados', false, { class: 'sub-enc' }, h('summary', { 'data-f': 'sum', text: 'Ela toca (' + v.tocados.length + ')' }), capped('viz:' + chave + ':toca', v.tocados, 10, symbol)));
    }, 'roxo', 'epicos', v.situacao === 'ok' ? graphAge(v.idade) : '');
  }
  function graphAge(idade) { return idade === null || idade === undefined ? 'grafo sem data' : idade === 0 ? 'grafo de hoje' : 'grafo com ' + plural(idade, 'dia', 'dias'); }

  const backTarget = () => ui.lastList || '#/inicio';
  const backName = () => ([['#/quadro', 'Quadro'], ['#/roadmap', 'Roadmap'], ['#/epicos', 'Épicos'], ['#/alertas', 'Alertas'], ['#/voce', 'Esperando você'], ['#/escritorio', 'Escritório'], ['#/equipe', 'Equipe'], ['#/ias', 'IAs'], ['#/custos', 'Custos'], ['#/contexto', 'Contexto']].find(([prefix]) => backTarget().startsWith(prefix)) || [0, 'Início'])[1];
  // "Espera" and "Próximo passo": one short card each.
  const callOut = (k, color, ic, label, text) => ({
    k, sig: text, flash: true,
    make: () => h('section', { class: 'cartao c-' + color, 'data-a': true }, h('div', { class: 'calmo' }, h('span', { class: 'ico' }, icon(ic)), h('p', null, h('b', { text: label + ': ' }), text)))
  });

  function viewUs(live) {
    const back = { k: 'volta', sig: backTarget(), make: () => h('a', { class: 'volta', href: backTarget(), 'data-f': 'link', text: '← ' + backName() }) };
    if (usMissing || usError || !usData || usKey !== route.key) {
      const msg = usMissing ? 'Essa US não existe mais (foi movida ou renomeada).' : usError ? usError : 'Carregando a US…';
      twoCols('us', [back, {
        k: 'msg', sig: msg,
        make: () => h('section', { class: 'cartao' }, h('h1', { tabindex: '-1', text: usMissing ? 'US não encontrada' : 'US' }), h('p', { text: msg }),
          usMissing ? h('p', null, h('a', { class: 'volta', href: '#/quadro', text: 'Ir para o Quadro' })) : null,
          usError ? h('button', { type: 'button', class: 'botao', text: 'Tentar de novo', onclick: () => loadUs() }) : null)
      }], false);
      return;
    }
    const d = usData, u = d.us, key = u.chave;
    const done = u.etapas.filter(e => e.estado === 'feito').length;
    const last = u.rumo && typeof u.rumo.idade === 'number' ? 'Último Rumo ' + when(u.rumo.idade) : 'sem Rumo';
    const paused = u.estado === 'pausada' && typeof u.pausadaHa === 'number' ? ' · pausada há ' + u.pausadaHa + ' d' : '';
    const extra = () => [
      h('span', { class: 'pil c-' + (STATE_COLORS[u.estado] || 'erro'), text: STATE_TITLES[u.estado] || stateName(u.estado) }),
      u.parada ? h('span', { class: 'pil c-ambar', text: '⏲ parada' }) : null,
      h('a', { class: 'volta', href: '/api/arquivo?caminho=' + encodeURIComponent(u.caminho), target: '_blank', rel: 'noopener', 'data-f': 'arquivo' }, 'Abrir arquivo ', h('span', { 'aria-hidden': 'true', text: '↗' }), h('span', { class: 'so-leitor', text: '(abre em nova aba)' }))
    ];
    twoCols('us', [
      back,
      pageHead('tit', [u.id, trail(u)].filter(Boolean).join(' · '), usName(u.titulo), '', last + paused, extra, [u.estado, u.parada, u.caminho]),
      u.espera ? callOut('espera', 'ambar', 'pausa', 'Espera', clean(u.espera)) : null,
      u.estado === 'ativa' ? callOut('proximo', 'azul', 'play', 'Próximo passo', clean(u.proximo) || 'não está na nota') : null,
      section('etapas', 'Etapas', [u.etapas, u.etapaAtual], () => u.etapas.length ? fullStages(u) : note('Ainda sem Time'), 'azul', 'quadro', u.etapas.length ? done + ' de ' + u.etapas.length + ' feitas' : ''),
      {
        k: 'duas',
        make: () => h('div', { class: 'duas' }, h('div', { 'data-c': 'principal' }), h('aside', { 'data-c': 'lado', 'aria-label': 'Ligações' })),
        update: grid => {
          sync(grid.firstElementChild, [
            d.perguntas && d.perguntas.length ? section('perguntas', isClosed(u) ? 'Perguntas em aberto' : 'Perguntas para você', d.perguntas,
              () => h('ol', { class: 'pergs' }, questionsOf(d.perguntas, clean).map(q => h('li', { text: q }))), 'rosa', 'voce') : null,
            mdSection('porque', 'Por quê', d.porqueHtml, 'roxo', 'lista'),
            mdSection('pronto', 'Pronto quando', d.prontoHtml, 'verde', 'ok'),
            rumoSection(d.rumoHtml, key),
            mdSection('evidencia', 'Evidência', d.evidenciaHtml, 'ceu', 'quadro', 'Vazia: não concluiu'),
            mdSection('time', 'Time', d.timeHtml, 'ambar', 'voce')
          ], live);
          sync(grid.lastElementChild, [
            section('depende', 'Depende de', d.dependeDe, () => d.dependeDe && d.dependeDe.length
              ? h('ul', null, d.dependeDe.map(x => h('li', { class: 'item' }, h(x.chave ? 'a' : 'div', { class: 'm', href: x.chave ? usHref(x.chave) : null, 'data-f': 'd:' + (x.chave || x.id) },
                h('strong', { text: x.id || x.chave }), h('p', { text: x.chave ? STATE_TITLES[x.estado] || stateName(x.estado) : 'não encontrada' })))))
              : note('Nada declarado'), 'ambar', 'pausa'),
            section('codigo', 'Código tocado', d.codigo, () => d.codigo && d.codigo.length
              ? h('ul', null, d.codigo.map(c => h('li', { class: 'item' }, h('span', { class: 'id', text: c.caminho }), c.existe ? null : h('span', { class: 'pil c-ambar', text: 'não existe no disco' }))))
              : note('Não preenchido.'), 'ceu', 'lista'),
            neighbourhood(d.vizinhanca, key)
          ], live);
        }
      }
    ], live);
  }

  // ---------- rules of the home screen and of the drawer (US-151) ----------
  // pure:start
  // Everything here gets what it needs as arguments: the tests run this block on its own.
  const OPEN = ['ativa', 'refinada', 'pausada', 'anotada'];
  function isOpen(u) { return OPEN.includes(u.estado); }
  function isClosed(u) { return u.estado === 'concluida' || u.estado === 'cancelada'; }
  // Which pile of the epic list each epic goes to; an invalid state counts as open.
  function epicGroups(epicos, us) {
    const out = { abertas: [], prontos: [], nada: [], semEpico: us.filter(u => !u.epico).map(u => u.chave) };
    for (const e of epicos) {
      const mine = us.filter(u => u.epico === e.chave);
      out[mine.some(u => !isClosed(u)) ? 'abertas' : mine.some(u => u.estado === 'concluida') ? 'prontos' : 'nada'].push(e.chave);
    }
    return out;
  }
  // The questions of a US as the screens show them. A leading number goes only when it reads as numbering:
  // "1. x", "1) x", "1 - x", bold or not. A bare number or a range is part of the sentence: "1 dia basta?" and "30 - 60" stay whole.
  function questionsOf(list, tidy) {
    return (list || []).map(q => tidy(q).replace(/^\d+(?:[.)]|[ \t]*[—–-](?=[ \t])(?![ \t]*\d))[ \t]+/, ''));
  }
  // The one rule of "waits for you": the opening, the block, the column and the drawer all count with it.
  function waitOf(u) {
    const m = /^US-\d+[a-z]?/i.exec(String(u.espera || '').replace(/[*`\[]/g, '').trim());
    const after = m ? m[0] : null, action = !!u.espera && !after;
    return { own: isOpen(u) && (u.perguntas > 0 || action), action, after };
  }
  function unlocks(list, chave) { return list.filter(u => isOpen(u) && (u.depende || []).includes(chave)); }
  function ownerQueue(list) {
    return list.map((u, i) => ({ u, i, w: waitOf(u), n: unlocks(list, u.chave).length })).filter(x => x.w.own)
      .sort((a, b) => b.n - a.n || (b.u.estado === 'ativa') - (a.u.estado === 'ativa') || !!a.w.after - !!b.w.after
        || (b.u.pausadaHa ?? -1) - (a.u.pausadaHa ?? -1) || a.i - b.i)
      .map(x => x.u);
  }
  function roleParts(papel) {
    const out = [];
    for (const raw of String(papel || '').replace(/`/g, '').toLowerCase().split(/\s*(?:[+,/&]|\se\s)\s*/)) {
      const p = raw.trim(), name = p === 'humano' || p === 'você' ? 'dono' : p;
      if ((name === 'sessão principal' || /^[a-z0-9][a-z0-9-]{0,39}$/.test(name)) && !out.includes(name)) out.push(name);
    }
    return out;
  }
  function coinsOf(us) {
    const coins = new Map();
    for (const u of us) for (const e of u.etapas || []) if (e.estado === 'feito') for (const p of roleParts(e.papel)) coins.set(p, (coins.get(p) || 0) + 1);
    return coins;
  }
  function contextPct(c) { return Math.floor(100 * c.total / c.teto); }   // floor: 100% only when the ceiling is reached
  // A row with more than 8 stages keeps the done ones in one box, up to 3 pending after the current one, and counts the rest.
  function stageGroups(classes) {
    if (classes.length <= 8) return classes.map((c, i) => ({ i }));
    const done = [], rest = [], shown = [], at = classes.indexOf('atual');
    let pending = 0;
    classes.forEach((c, i) => {
      if (c === 'feito') done.push(i);
      else if (c !== 'pendente' || i > at && pending++ < 3) shown.push({ i });
      else rest.push(i);
    });
    return [...(done.length ? [{ feitas: done }] : []), ...shown, ...(rest.length ? [{ mais: rest }] : [])];
  }

  // ----- the office (US-151) -----
  // Coordinates inside the figures (generated once from Habblaud, see panelImages).
  const PLAN = {"CW":24,"CH":34,"ax":12,"ay":31,"pisos":{"grass":[0,0],"calcada":[128,0],"corredor":[256,0],"comando":[384,0],"xadrez":[0,128],"oficina":[128,128],"lab":[256,128],"lounge":[384,128]},"faces":{"comando":[0,256],"oficina":[128,256],"lab":[256,256],"copa":[384,256]},"sul":[0,290,16],"cells":[[0,0,16,25,8,24],[16,0,16,25,8,24],[32,0,16,25,8,24],[48,0,16,25,8,24],[64,0,16,25,8,24],[80,0,34,25,17,24],[114,0,34,25,17,24],[148,0,34,25,17,24],[182,0,34,25,17,24],[216,0,34,25,17,24],[0,25,34,25,17,24],[34,25,34,25,17,24],[68,25,34,25,17,24],[102,25,34,25,17,24],[136,25,34,40,17,38],[170,25,34,40,17,38],[204,25,18,40,9,38],[222,25,16,25,8,24],[238,25,18,29,9,28],[0,65,28,41,14,40],[28,65,18,35,9,34],[46,65,27,40,13,39],[73,65,15,18,7,17],[88,65,14,41,7,41],[102,65,18,41,9,40],[120,65,16,35,8,34],[136,65,16,25,8,24],[152,65,16,29,8,28],[168,65,18,41,9,40],[186,65,16,18,8,17],[202,65,12,24,6,23],[214,65,12,24,6,23],[0,106,50,29,25,28],[50,106,32,16,16,16],[82,106,16,40,8,39],[98,106,16,14,8,14],[114,106,16,14,8,14],[130,106,16,14,8,14],[146,106,16,14,8,14],[162,106,50,40,25,40],[212,106,33,21,16,28],[0,146,18,28,9,27],[18,146,15,37,7,36],[33,146,50,38,25,37],[83,146,12,13,6,12],[95,146,32,24,16,28],[127,146,47,23,23,28],[174,146,16,15,8,29],[190,146,32,25,16,29],[222,146,29,20,14,28],[0,184,15,19,7,29],[15,184,15,19,7,29],[30,184,15,19,7,29],[45,184,15,19,7,29],[60,184,15,19,7,29],[75,184,84,40,0,0],[159,184,88,40,0,0],[0,224,11,13,5,13]],"key":{"ch-blue":0,"ch-black":1,"ch-red":2,"ch-green":3,"ch-gray":4,"mesa-wood0":5,"mesa-wood1":6,"mesa-wood2":7,"mesa-white0":8,"mesa-white1":9,"mesa-white2":10,"mesa-dark0":11,"mesa-dark1":12,"mesa-dark2":13,"estante":14,"estante2":15,"pastas":16,"arquivo":17,"impressora":18,"palma":19,"ficus":20,"monstera":21,"flor":22,"lumi":23,"geladeira":24,"cafe":25,"pia":26,"micro":27,"maquina":28,"mesinha":29,"cad-d":30,"cad-e":31,"sofa":32,"centro":33,"fliper":34,"puff-y":35,"puff-b":36,"puff-r":37,"puff-g":38,"pingue":39,"tv":40,"polt":41,"agua":42,"grande":43,"lixo":44,"janela":45,"quadro":46,"relogio":47,"prat":48,"pint":49,"p-code":50,"p-bug":51,"p-ship":52,"p-rocket":53,"p-coffee":54,"tap-v":55,"tap-g":56,"ampulheta":57},"linhas":["dono","sessão principal","po","tl","dev-back","dev-front","qa","scout","design","dba","sec","infra","tdd-guide","security-reviewer","g0","g1","g2","g3","g4","g5","g6","g7"],"poses":{"stand":[0,2],"walk-down":[2,4],"walk-up":[6,4],"walk-left":[10,4],"type":[14,4],"wait":[18,2],"raise_hand":[20,2],"drink":[22,2],"read":[24,2],"sit":[26,2],"talk":[28,2]}};
  const NM_P = { dono: 'Você', 'sessão principal': 'Marvin', po: 'Téo', tl: 'Lívia', 'dev-back': 'Caio', 'dev-front': 'Nina', design: 'Duda', dba: 'Íris', infra: 'Davi', qa: 'Rafa', scout: 'Beto', sec: 'Alma', 'tdd-guide': 'Bia', 'security-reviewer': 'Otto' };
  const hashP = p => [...p].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
  const DESK_MS = 30 * 60000;   // how long a silent one stays at the desk
  const FIXED_CAST = ['dono', 'sessão principal', 'po', 'tl'];
  // action -> short verb, pose, icon, colour
  const OFFICE_ACTS = {
    comecando: ['Começando', 'wait', '', 'cinza'], lendo: ['Lendo', 'read', '📖', 'ceu'], procurando: ['Procurando', 'read', '🔎', 'ceu'], editando: ['Editando', 'type', '✏️', 'azul'],
    testando: ['Testando', 'wait', '🧪', 'roxo'], comandando: ['Comandando', 'type', '\u2328\uFE0F', 'azul'], pesquisando: ['Pesquisando', 'read', '\u{1F310}', 'ceu'],
    delegando: ['Delegando', 'talk', '👥', 'azul'], perguntando: ['Precisa de você', 'raise_hand', '✋', 'rosa'], entregando: ['Entregando', 'stand', '\u{1F4E6}', 'verde'], outra: ['Usando ferramenta', 'type', '\u{1F527}', 'cinza']
  };
  function areaDe(p) { return FIXED_CAST.includes(p) ? 'comando' : /^(qa|scout|sec)$|review|audit|test|tdd|e2e|hunter|security/.test(p) ? 'lab' : 'oficina'; }
  function figureOf(p) { const i = PLAN.linhas.indexOf(p); return i < 0 ? PLAN.linhas.indexOf('g' + hashP(p) % 8) : i; }

  // Who is in the building: the four fixed ones, the roles of the stages, the project agents and whoever has a record today.
  // At most 30: the ones with activity, then a current stage, then a pending one. Who already came in stays.
  function castOf(data, itens, before) {
    const agents = new Set((data.equipe && data.equipe.agentes) || []), local = new Set((data.equipe && data.equipe.locais && data.equipe.locais.agentes) || []), score = new Map();
    const add = (p, n) => score.set(p, Math.max(score.get(p) || 0, n));
    for (const p of FIXED_CAST) add(p, 100);
    for (const u of data.us) {
      const open = isOpen(u);
      for (const e of u.etapas || []) for (const p of roleParts(e.papel)) if (open || Object.hasOwn(NM_P, p) || agents.has(p)) add(p, open && e.estado !== 'feito' && e.estado !== 'reprovado' ? 20 : 0);
      if (open && u.etapaAtual) for (const p of roleParts(u.etapaAtual.papel)) add(p, 30);
    }
    for (const p of agents) if (!local.has(p)) add(p, 0);   // only on this machine: in for what it does, not for existing
    for (const x of itens) add(x.papel, x.estado === 'trabalhando' ? 50 : 40);
    for (const p of before) add(p, 0);
    const pos = p => FIXED_CAST.includes(p) ? FIXED_CAST.indexOf(p) : PLAN.linhas.includes(p) ? 100 + PLAN.linhas.indexOf(p) : 1000;
    const order = (a, b) => pos(a) - pos(b) || a.localeCompare(b);
    const all = [...score.keys()].sort(order), rank = p => score.get(p) + (before.includes(p) ? 5 : 0);
    const kept = new Set([...all].sort((a, b) => rank(b) - rank(a) || order(a, b)).slice(0, 30));
    return { roles: all.filter(p => kept.has(p)), rest: all.filter(p => !kept.has(p)) };
  }

  // Where each person is and what the screen may say about it: only what the records or the notes prove.
  function officeRows(tab, data, act, cast, now, offline) {
    const items = (act && act.itens) || [], queue = ownerQueue(data.us), compact = cast.length > 18;
    const line = (icon, verb, us) => (compact ? [icon, us || verb] : [icon, verb]).filter(Boolean).join(' ') + (!compact && us ? ' · ' + us : '');
    const ids = list => [...new Set(list.filter(Boolean))];
    const row = (papel, more) => ({ papel, place: 'copa', pose: 'sit', still: false, balloon: '', hand: false, count: 0, us: [], items: [], ...more });
    const desk = (papel, more) => row(papel, { place: 'mesa', count: 1, ...more });
    const now1 = p => {
      const mine = items.filter(x => x.papel === p);   // the server sends the most recent first inside each state
      const working = mine.filter(x => x.estado === 'trabalhando');
      const silent = mine.filter(x => x.estado === 'sem-sinal' && now - Date.parse(x.sinal) <= DESK_MS);
      const valid = working.length ? working : silent;
      if (!valid.length) return row(p);
      const asking = !working.length && silent.find(x => x.acao === 'perguntando');
      const x = asking || valid[0], act1 = OFFICE_ACTS[x.acao] || OFFICE_ACTS.outra;
      const base = { count: valid.length, us: ids(valid.map(v => v.us)), items: valid };
      if (working.length) return desk(p, { ...base, pose: act1[1], hand: x.acao === 'perguntando', balloon: line(act1[2], act1[0], x.us) });
      if (asking) return desk(p, { ...base, pose: 'raise_hand', hand: true, balloon: '✋ Perguntou a você' });
      return desk(p, { ...base, pose: 'stand', still: true, balloon: 'Sem sinal há ' + Math.max(1, Math.floor((now - Date.parse(x.sinal)) / 60000)) + ' min' });
    };
    const waiting = p => {
      const raised = queue.filter(u => u.etapaAtual && roleParts(u.etapaAtual.papel).includes(p));
      return raised.length ? desk(p, { pose: 'raise_hand', hand: true, balloon: line('✋', 'Precisa de você', raised[0].id), count: raised.length, us: ids(raised.map(u => u.id)) }) : row(p);
    };
    const stopped = p => {
      const here = data.us.filter(u => isOpen(u) && u.etapaAtual && roleParts(u.etapaAtual.papel).includes(p));
      if (!here.length) return row(p);
      const asked = queue.filter(u => here.includes(u)), u = asked[0] || here.find(x => x.estado === 'ativa') || here[0];
      const stage = String(u.etapaAtual.etapa).replace(/\*\*|`/g, '').replace(/^\d+\s+/, ''), short = stage.length > 22 ? stage.slice(0, 21).trimEnd() + '…' : stage;
      return desk(p, { pose: asked.length ? 'raise_hand' : 'stand', still: !asked.length, hand: asked.length > 0, count: here.length, us: ids([u, ...here].map(x => x.id)), stages: [u, ...here.filter(x => x !== u)],
        balloon: line(asked.length ? '✋' : '', (u.estado === 'pausada' ? 'Pausada na etapa ' : 'Etapa: ') + short, u.id) });
    };
    const view = tab === 'agora' ? now1 : tab === 'parou' ? stopped : waiting;
    return cast.map(p => {
      if (p === 'dono') return desk(p, { pose: 'read', still: offline, balloon: queue.length ? '📋 Suas decisões' : '' });
      const r = view(p);
      return offline ? { ...r, pose: 'stand', still: true, hand: false, balloon: r.place === 'mesa' ? 'Sem conexão' : '' } : r;   // a frozen screen never looks alive
    });
  }

  // "What can go side by side": only active and queued USs, one column per part of the code.
  function partsOf(data) {
    const open = new Set(data.us.filter(isOpen).map(u => u.chave));
    const queued = data.us.filter(u => u.estado === 'ativa' || u.estado === 'refinada');
    const esperam = queued.filter(u => (u.depende || []).some(k => open.has(k)));
    const free = queued.filter(u => !esperam.includes(u));
    const partes = (data.ilhas || []).map(i => ({ list: free.filter(u => i.us.includes(u.chave)), arquivo: i.arquivo })).filter(i => i.list.length)
      .map(i => ({ us: i.list.map(u => u.chave), arquivo: i.arquivo, nucleo: [...new Set(i.list.flatMap(u => u.nucleo || []))] }));
    for (const p of partes) p.divide = p.nucleo.filter(f => partes.some(q => q !== p && q.nucleo.includes(f))).sort();
    const comum = partes.flatMap(p => p.divide).sort()[0] || null;
    const titulo = !partes.length ? 'Nada para separar agora.' : partes.length === 1 ? 'Tudo na mesma parte do código: uma por vez'
      : comum ? partes.length + ' partes, mas mais de uma mexe em ' + comum + ': combine antes' : 'Até ' + partes.length + ' ao mesmo tempo, uma de cada parte';
    const keys = junto => free.filter(u => u.junto === junto).map(u => u.chave);
    const count = estado => data.us.filter(u => u.estado === estado).length;
    return { partes, comum, titulo, umaPorVez: keys('nucleo'), esperam: esperam.map(u => u.chave), semSaber: keys('sem-codigo'), fora: { pausada: count('pausada'), anotada: count('anotada') } };
  }

  // Bars of the records between `from` and now. Two of one role at the same time go to separate lanes.
  function timeline(itens, now, from, us) {
    const roles = new Map(), edges = [];
    let agora = 0, semInicio = 0;
    for (const x of itens) {
      if (us && x.us !== us) continue;
      const vivo = x.estado === 'trabalhando';
      if (vivo) agora++;
      const fim = vivo ? now : Date.parse(x.fim || x.sinal);
      if (!(fim >= from)) continue;
      const start = Date.parse(x.inicio);
      if (!Number.isFinite(start)) { semInicio++; continue; }
      const ini = Math.max(from, Math.min(start, fim));
      if (!roles.has(x.papel)) roles.set(x.papel, []);
      roles.get(x.papel).push({ ini, fim, vivo, item: x });
      if (x.tipo === 'subagente' || x.tipo === 'workflow') edges.push([ini, 1], [fim, -1]);
    }
    const linhas = [...roles].map(([papel, bars]) => {
      const faixas = [];
      for (const b of bars.sort((a, c) => a.ini - c.ini)) {
        const lane = faixas.find(f => f[f.length - 1].fim <= b.ini);
        if (lane) lane.push(b); else faixas.push([b]);
      }
      return { papel, faixas };
    }).sort((a, b) => figureOf(a.papel) - figureOf(b.papel) || a.papel.localeCompare(b.papel));
    let open = 0, ate = 0;
    for (const [, d] of edges.sort((a, b) => a[0] - b[0] || a[1] - b[1])) ate = Math.max(ate, open += d);
    return { linhas, agora, ate, semInicio };
  }
  // Two working records on different USs that declare the same part of the code.
  function riskOf(data, itens) {
    const work = itens.filter(x => x.estado === 'trabalhando' && x.us), of = id => data.us.find(u => u.id === id);
    for (let i = 0; i < work.length; i++) for (let j = i + 1; j < work.length; j++) {
      const a = of(work[i].us), b = of(work[j].us);
      if (!a || !b || a === b) continue;
      if ((data.ilhas || []).some(p => p.us.includes(a.chave) && p.us.includes(b.chave)) || (a.nucleo || []).some(f => (b.nucleo || []).includes(f))) return [a.id, b.id];
    }
    return null;
  }

  // One desk and one spot in the pantry per person; the building grows downwards. Numbers only: paintFloor draws it.
  function officeLayout(roles) {
    const W = 688, X0 = 8, WL = 8, CH = 36, Y1 = 26, LN = 50, M = 440, gr = { comando: [], oficina: [], lab: [] };
    for (const n of roles) gr[areaDe(n)].push(n);
    const r1 = Math.max(1, Math.ceil((gr.comando.length - 1) / 5));
    let r2 = 1, c1 = 5;
    for (;; r2++) {
      const ok = [2, 3, 4, 5, 6].filter(c => Math.ceil(gr.oficina.length / c) <= r2 && Math.ceil(gr.lab.length / (8 - c)) <= r2);
      if (!ok.length) continue;
      const q = 8 * gr.oficina.length / ((gr.oficina.length + gr.lab.length) || 1);
      c1 = ok.sort((a, b) => Math.abs(a - q) - Math.abs(b - q))[0];
      break;
    }
    const F1 = 80 + (r1 - 1) * LN, k = Math.max(3, Math.ceil((roles.length - 1) / 5)), hc = 46 + k * 60;
    const F2 = Math.max(80 + (r2 - 1) * LN, hc - F1 - CH - 32), YC = Y1 + 32 + F1, Y2 = YC + CH, H = Y2 + 32 + F2 + 44;
    const w1 = 32 + c1 * 46, w2 = M - WL - w1, cx = X0 + WL + M + WL, cw = W - 16 - cx, xl = X0 + WL + w1 + WL;
    const rooms = {
      comando: { x: X0 + WL, y: Y1 + 32, w: M, h: F1, px: X0 + WL + M - 28 }, oficina: { x: X0 + WL, y: Y2 + 32, w: w1, h: F2, px: X0 + WL + w1 - 16 },
      lab: { x: xl, y: Y2 + 32, w: w2, h: F2, px: xl + w2 - 16 }, copa: { x: cx, y: Y1 + 32, w: cw, h: F1 + CH + 32 + F2 }
    };
    const PA = (rooms.copa.h - 46) / k, its = [], seats = {}, lug = [];
    const put = (id, x, y) => its.push([PLAN.key[id], Math.round(x), Math.round(y), Math.round(y)]);
    const chairs = ['blue', 'red', 'green', 'gray', 'black'], woods = ['white', 'wood', 'dark'];
    const desk = (sala, n, dx, dy, i) => {
      const q = rooms[sala], boss = n === 'dono';
      put('ch-' + (boss ? 'black' : chairs[i % 5]), q.x + dx, q.y + dy - 14);
      put('mesa-' + (boss ? 'dark' : woods[i % 3]) + i % 3, q.x + dx, q.y + dy);
      seats[n] = { sala, x: q.x + dx, y: q.y + dy - 16 };
    };
    if (gr.comando.includes('dono')) desk('comando', 'dono', 68, 62, 1);
    gr.comando.filter(n => n !== 'dono').forEach((n, i) => desk('comando', n, 160 + i % 5 * 62, 62 + Math.floor(i / 5) * LN, i));
    gr.oficina.forEach((n, i) => desk('oficina', n, 34 + i % c1 * 46, 64 + Math.floor(i / c1) * LN, i));
    gr.lab.forEach((n, i) => desk('lab', n, 34 + i % (8 - c1) * 46, 64 + Math.floor(i / (8 - c1)) * LN, i + 1));
    const at = (sala, id, dx, dy) => put(id, rooms[sala].x + dx, rooms[sala].y + dy);
    for (const [id, dx, dy] of [['monstera', 12, 20], ['estante', 30, 16], ['ficus', 122, 72], ['impressora', 220, 18], ['pastas', 350, 18], ['flor', 384, 20], ['lumi', 426, 60]]) at('comando', id, dx, dy);
    at('oficina', 'estante2', 20, 16);
    if (c1 > 3) at('oficina', 'palma', 84, 20);
    if (c1 > 4) at('oficina', 'pastas', 168, 18);
    at('lab', 'arquivo', 10, 18); at('lab', 'arquivo', 26, 18);
    if (w2 > 150) at('lab', 'ficus', 44, 20);
    for (const [id, dx, dy] of [['geladeira', 10, 17], ['cafe', 26, 16], ['pia', 42, 16], ['micro', 58, 16], ['agua', 78, 18], ['fliper', 180, 18], ['maquina', 198, 18]]) at('copa', id, dx, dy);
    // pantry corners: furniture (a) and where someone stands or sits (s)
    const CANTO = {
      cafe: (a, s) => { a('mesinha', 50, 0); a('cad-d', 30, 0); a('cad-e', 70, 0); s(30, -2); s(70, -2); },
      estar: (a, s) => { a('sofa', 50, 0); a('polt', 15, 8); a('polt', 85, 8); a('centro', 50, 24); s(50, 1); s(15, 7); s(85, 7); },
      jogos: (a, s) => { a('pingue', 50, 16); a('puff-r', 15, 4); a('puff-g', 86, 4); s(15, 5); s(86, 5); },
      mesa: (a, s) => { a('grande', 27, 22); a('grande', 74, 22); s(16, -13); s(50, -13); s(84, -13); },
      pufes: (a, s) => { a('puff-y', 16, -2); a('puff-b', 84, -2); a('puff-g', 50, 14); a('flor', 50, -6); s(16, -1); s(84, -1); s(50, 15); },
      leitura: (a, s) => { a('estante2', 50, 0); a('polt', 16, 6); a('polt', 84, 6); a('lixo', 50, 16); s(16, 5); s(84, 5); }
    };
    const corners = [['cafe', 'estar'], ['jogos', 'mesa'], ['pufes', 'leitura']];
    for (let i = 0; i < k; i++) corners[i % 3].forEach((m, j) => {
      const ox = (j + (i / 3 | 0)) % 2 ? 108 : 0, y = Math.round(46 + PA * (i + .4));
      CANTO[m]((id, dx, dy) => at('copa', id, ox + dx, y + dy), (dx, dy) => lug.push([ox + dx, y + dy]));
    });
    return { W, H, rooms, seats, its, lug, cor: [YC, CH], k, PA, corners, walls: { X0, WL, CH, Y1, M, YC, Y2, cx, cw } };
  }
  // Agent names share long prefixes: cut the middle, so they can still be told apart.
  const shortName = name => name.length > 14 ? name.slice(0, 4) + '…' + name.slice(-8) : name;
  // Which boxes would cover one that came before and stayed.
  function covered(boxes) {
    const kept = [];
    return boxes.map(b => {
      const hit = kept.some(k => b.left < k.right && k.left < b.right && b.top < k.bottom && k.top < b.bottom);
      if (!hit) kept.push(b);
      return hit;
    });
  }
  // ----- team and AIs (US-151): who takes which step, and on which model -----
  const EFFORTS = ['baixo', 'médio', 'alto', 'xhigh', 'max'];
  const FAMILIES = ['Opus', 'Sonnet', 'Haiku', 'Fable'];
  const DEGREE_OF = { Haiku: 'achar', Sonnet: 'fazer', Opus: 'julgar', Fable: 'julgar' };
  function familyOf(text) { const m = /opus|sonnet|haiku|fable/i.exec(String(text || '')); return m ? FAMILIES.find(f => f.toLowerCase() === m[0].toLowerCase()) : null; }
  // The agent file first; what it does not say comes from the starting point of the glossary ("Opus · médio").
  function roleCard(p, equipe) {
    const card = (equipe.fichas || []).find(f => f.nome === p), def = (equipe.papeis || []).find(x => x.papel === p);
    const start = String(def ? def.partida : '').toLowerCase().split('·');
    const modelo = familyOf(card && card.modelo || start[0]);
    const written = (start[1] || '').trim().split(/[ \t,;(]/)[0];
    return { modelo, degrau: modelo ? DEGREE_OF[modelo] : null, esforco: card && card.esforco || (EFFORTS.includes(written) ? written : null) };
  }
  // The roles of the glossary and the agents of the project; an agent only on this machine is not of the team.
  function roster(equipe) {
    const local = new Set(equipe.locais && equipe.locais.agentes);
    return [...new Set([...(equipe.papeis || []).map(x => x.papel), ...(equipe.agentes || []).filter(a => !local.has(a))])];
  }
  const stageOf = (u, e) => ({ chave: u.chave, id: u.id, epico: u.epico, estado: u.estado, etapa: e.etapa, papeis: roleParts(e.papel), i: (u.etapas || []).indexOf(e),
    n: (u.etapas || []).slice(0, (u.etapas || []).indexOf(e)).filter(x => x.etapa === e.etapa).length });   // tells two stages of one name apart
  // Stages of the open USs that are neither done nor rejected, one per stage.
  function stagesAhead(us) {
    return us.filter(isOpen).flatMap(u => (u.etapas || []).filter(e => !/^(feit|reprovad)[oa]$/.test(e.estado)).map(e => stageOf(u, e)));
  }
  // Role -> its stages: what is ahead, or what is done in concluded USs. A stage of two roles counts for both.
  function loadOf(us, modo) {
    const stages = modo === 'feito' ? us.filter(u => u.estado === 'concluida').flatMap(u => (u.etapas || []).filter(e => /^feit[oa]$/.test(e.estado)).map(e => stageOf(u, e))) : stagesAhead(us);
    const load = new Map();
    for (const s of stages) for (const p of s.papeis) { if (!load.has(p)) load.set(p, []); load.get(p).push(s); }
    return load;
  }
  // Stages of every US by the model written in the Time.
  function modelUse(us) {
    const families = new Map();
    let semModelo = 0;
    for (const u of us) for (const e of u.etapas || []) {
      const f = familyOf(e.modelo);
      if (!f) { semModelo++; continue; }
      if (!families.has(f)) families.set(f, { etapas: 0, papeis: new Map() });
      const x = families.get(f);
      x.etapas++;
      for (const p of roleParts(e.papel)) x.papeis.set(p, (x.papeis.get(p) || 0) + 1);
    }
    return { families, semModelo };
  }
  // "claude-opus-5-5" and "Opus 5.5" are [5, 5], "claude-3-5-sonnet" is [3, 5]; a date at the end is not a version.
  function versionOf(text) {
    const s = String(text || ''), m = /opus|sonnet|haiku|fable/i.exec(s);
    if (!m) return null;
    const found = /^[- ]?(\d{1,2}(?!\d)(?:[.-]\d{1,2}(?!\d))*)/.exec(s.slice(m.index + m[0].length)) || /(?<!\d)(\d{1,2}(?:[.-]\d{1,2})*)[- ]$/.exec(s.slice(0, m.index));
    return found ? found[1].split(/[.-]/).map(Number) : null;
  }
  // Families whose newest model in the records is ahead of the newest one in the map, number by number.
  function newerThanMap(vistos, mapa) {
    const order = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) - (b[i] || 0); return 0; };
    const top = (list, f) => list.filter(t => familyOf(t) === f).map(versionOf).filter(Boolean).sort(order).pop();
    return FAMILIES.map(f => {
      const ran = top(vistos, f), mapped = top(mapa, f);
      return ran && mapped && order(ran, mapped) > 0 ? { familia: f, rodou: ran.join('.'), mapa: mapped.join('.') } : null;
    }).filter(Boolean);
  }
  // Ruler of the load bars: steps of 2 up to 20, then 20, and wider when it would pass 10 marks.
  function rulerOf(max) {
    const step = max <= 20 ? 2 : [20, 50, 100].find(s => max / s <= 10) || 200;
    return { step, end: Math.max(step, Math.ceil(max / step) * step) };
  }
  // Colour of the situation written for a helper in the AI guide.
  const auxColor = s => /não usar/i.test(s) ? 'cinza' : /não medido/i.test(s) ? 'ambar' : /medido/i.test(s) ? 'verde' : 'ambar';
  // ----- roadmap (US-151): whole days counted by UTC, so no time zone moves a date -----
  const DAY_MS = 864e5;
  const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const dayOf = iso => Date.parse(iso) / DAY_MS;   // "AAAA-MM-DD" reads as UTC midnight
  const dayOfMonth = d => new Date(d * DAY_MS).getUTCDate();
  const monthOf = d => MONTHS[new Date(d * DAY_MS).getUTCMonth()];
  const dayText = d => dayOfMonth(d) + ' ' + monthOf(d);
  const spanText = (a, b) => a === b ? dayText(a) : monthOf(a) === monthOf(b) ? dayOfMonth(a) + ' – ' + dayText(b) : dayText(a) + ' – ' + dayText(b);
  const mondayOf = d => d - (d + 3) % 7;   // day 0 was a Thursday
  // key -> { de, ate, corte, tipo, registro }: what the dates and what each US needs allow to draw. A cancelled US has none.
  function forecast(us, road) {
    const today = dayOf(road.hoje), days = road.previsao.dias, byKey = new Map(us.map(u => [u.chave, u]));
    const out = new Map(), walking = new Set();
    const at = iso => iso ? dayOf(iso) : null;
    const of = u => {
      if (out.has(u.chave)) return out.get(u.chave);
      const d = road.us[u.chave] || {};
      let x = null;
      if (u.estado === 'concluida') {
        const end = at(d.fim) ?? at(d.ultima);
        if (end !== null) x = { de: at(d.inicio) ?? end, ate: end, tipo: d.fim ? 'feita' : 'sem-fim' };
      } else if (u.estado === 'ativa') {
        x = { de: Math.min(at(d.inicio) ?? today, today), ate: today + days - 1, corte: today, tipo: 'ativa' };
      } else if (isOpen(u)) {
        // the one that closes a cycle skips that dependency and starts tomorrow
        walking.add(u.chave);
        let last = today;
        for (const k of needsOf(u, us)) {
          const dep = byKey.get(k);
          if (dep && isOpen(dep) && !walking.has(k)) last = Math.max(last, of(dep).ate);
        }
        walking.delete(u.chave);
        x = { de: last + 1, ate: last + days, tipo: 'prevista' };
      }
      if (x) {
        x.corte = x.corte ?? null;
        x.registro = x.tipo === 'feita' && !!d.registro;
        out.set(u.chave, x);
      }
      return x;
    };
    us.forEach(of);
    return out;
  }
  function situationOf(u, us) {
    if (u.estado === 'ativa') return 'andando';
    if (!isOpen(u)) return '';
    const dep = (u.depende || []).map(k => us.find(x => x.chave === k && isOpen(x))).filter(Boolean).pop();
    if (dep) return 'espera a ' + (dep.id || 'outra US');
    const w = waitOf(u);
    if (w.after && us.some(x => isOpen(x) && String(x.id).toUpperCase() === w.after.toUpperCase())) return 'espera a ' + w.after;
    if (w.own) return 'espera você';
    return u.estado === 'refinada' ? 'pronta' : u.estado === 'pausada' ? 'pausada' : 'falta refinar';
  }
  // What a US needs: its `depende`, and the open US its `espera` names.
  function needsOf(u, us) {
    const w = waitOf(u), named = w.after && us.find(x => isOpen(x) && String(x.id).toUpperCase() === w.after.toUpperCase());
    return [...new Set((u.depende || []).concat(named && isOpen(u) ? [named.chave] : []))].filter(k => k !== u.chave);
  }
  // What a bar may write: a forecast with no base has no date, and a last note is not a conclusion.
  function barText(f, vale) {
    if (f.tipo === 'sem-fim') return 'última nota ' + dayText(f.ate);
    if (f.tipo === 'prevista') return vale ? spanText(f.de, f.ate) : '';
    if (f.tipo === 'ativa' && !vale) return f.de < f.corte ? 'desde ' + dayText(f.de) : '';
    return spanText(f.de, f.ate);
  }
  // The line of the selected US. Only a switch seen in git is a conclusion; `registro` is a note born concluded.
  function footText(u, f, us) {
    if (u.estado === 'concluida') {
      if (!f || f.tipo === 'sem-fim') return 'sem data de conclusão no git' + (f ? '; última nota em ' + dayText(f.ate) : '');
      return (f.registro ? 'registrada já concluída em ' : 'concluída em ') + dayText(f.ate);
    }
    return situationOf(u, us) || (u.estado === 'cancelada' ? 'cancelada' : 'estado inválido');
  }
  // Four weeks start two before this one, two weeks start one before.
  function ganttWindow(hoje, sem, desl) { return { de: mondayOf(hoje) + desl * 7 - (sem === 4 ? 14 : 7), dias: sem * 7 }; }
  // From the oldest date of each epic to today (something open) or to its newest date, and the epics it needs.
  function epicSpans(epicos, us, road) {
    const today = dayOf(road.hoje), byKey = new Map(us.map(u => [u.chave, u]));
    return epicos.map(e => {
      const mine = us.filter(u => u.epico === e.chave && u.estado !== 'cancelada');
      const starts = [], ends = [];
      let open = false;
      for (const u of mine) {
        const d = road.us[u.chave] || {}, start = d.inicio || d.fim, end = d.fim || d.ultima;
        if (start) starts.push(dayOf(start));
        if (isOpen(u)) open = true;
        else if (end) ends.push({ day: dayOf(end), note: !d.fim });
      }
      const de = starts.length ? Math.min(...starts) : null;
      const ate = de === null ? null : Math.max(de, ...(open ? [today] : ends.map(x => x.day)));
      return {
        chave: e.chave, de, ate, aberto: open,
        porNota: !open && ends.some(x => x.note && x.day === ate),
        deps: [...new Set(mine.flatMap(u => needsOf(u, us).map(k => byKey.get(k)?.epico)).filter(k => k && k !== e.chave))]
      };
    });
  }
  // A history where no note was ever seen turning concluded (shallow clone, notes born that way): no full bar ends
  // at a conclusion. It proves no duration either, but that the server already settles: those stay out of `previsao`.
  function trusted(road) {
    if (Object.values(road.us).some(x => x.fim && !x.registro) || !Object.values(road.us).some(x => x.fim)) return road;
    return { ...road, semTroca: true };
  }
  // What the foot of the screen says about the bars: never a source or a number the data does not have.
  function roadNote(road) {
    const p = road.previsao;
    if (road.semTroca) return 'Barra cheia: do primeiro Rumo até o registro no git, que aqui não é a data de conclusão. Barra tracejada: só a ordem.';
    const full = road.git === 'ok' ? 'Barra cheia: data real, do git e das notas.'
      : (road.git === 'sem-git' ? 'Sem git' : 'Sem o histórico do git') + ': a barra cheia vai até a última nota, que não é a data de conclusão.';
    const dashed = p.vale ? 'Barra tracejada: previsão de ' + p.dias + (p.dias === 1 ? ' dia' : ' dias') + ' por US, porque ' + p.dentro + '% das ' + p.base + ' concluídas terminaram nesse prazo, contando que você destrave hoje.'
      : 'Barra tracejada: só a ordem. Ainda há poucas US concluídas para estimar prazo.';
    return full + ' ' + dashed;
  }
  // ----- costs (US-151): the lines of /api/custos added up for one period -----
  const lineValue = l => l.entrada + l.resposta + l.gravar + l.reler;
  const usNumber = id => Number((/\d+/.exec(id || '') || [0])[0]);
  // under one cent is not nothing; from 100 up, no cents
  const dollars = v => v > 0 && v < .01 ? '< $0,01' : '$' + (v >= 100 ? Math.round(v).toLocaleString('pt-BR') : v.toFixed(2).replace('.', ','));
  // a slice that exists is never "0%"
  const shareText = (v, total) => v > 0 && v < total / 100 ? '< 1%' : Math.round(100 * v / total) + '%';
  function spendView(linhas, n, hoje, primeiroDia) {
    const end = dayOf(hoje), start = end - n + 1, first = primeiroDia ? dayOf(primeiroDia) : null;
    const dias = Array.from({ length: n }, (_, i) => ({ dia: start + i, v: 0 }));
    const partes = [['Ler do cache', 'reler'], ['Gravar no cache', 'gravar'], ['Escrever resposta', 'resposta'], ['Entrada nova', 'entrada']].map(([nome, campo]) => ({ nome, campo, v: 0 }));
    const models = new Map(), roles = new Map(), cards = new Map();
    const add = (map, k, v) => map.set(k, (map.get(k) || 0) + v);
    let total = 0, antes = 0, semUs = 0, semPreco = 0, costly = 0, fixed = 0, loose = 0;
    for (const l of linhas) {
      const d = dayOf(l.dia), v = lineValue(l);
      if (!(d >= start - n && d <= end)) continue;
      if (d < start) { antes += v; continue; }
      dias[d - start].v += v;
      total += v;
      for (const p of partes) p.v += l[p.campo];
      const family = familyOf(l.modelo);
      add(models, family || 'Outros', v);
      if (!family && !/mythos/i.test(l.modelo)) semPreco += v;   // mythos has its own price
      add(roles, l.papel, v);
      if (l.us) {
        const num = usNumber(l.us), card = cards.get(num) || { num, id: l.us, v: 0 };
        card.v += v;
        cards.set(num, card);
      } else semUs += v;
      if (l.papel === 'sessão principal' && (family === 'Opus' || family === 'Fable' || /mythos/i.test(l.modelo))) costly += v;
      if (l.papel === 'ajudante sem papel') loose += v;
      fixed += Math.min(l.fixo, l.reler);   // priced with today's size: never above what was really re-read
    }
    const top = (a, b) => b.v - a.v;
    // compared only when the records reach the start of the period before and something was spent in it
    const semBase = first === null || first >= start ? 'inicio' : first > start - n ? 'parcial' : antes > 0 ? null : 'zerado';
    return {
      dias, total, antes, semBase,
      dif: semBase ? null : Math.round(100 * (total / antes - 1)),
      media: total / Math.max(1, end - Math.max(start, first === null ? start : first) + 1),
      caro: total > 0 ? dias.reduce((a, x) => x.v > a.v ? x : a) : null,
      partes,
      modelos: [...FAMILIES, 'Outros'].filter(k => models.get(k) > 0).map(nome => ({ nome, v: models.get(nome) })),
      papeis: [...roles].map(([nome, v]) => ({ nome, v })).sort(top),
      us: [...cards.values()].sort(top), semUs,
      cortes: [{ tipo: 'principal', v: costly }, { tipo: 'contexto', v: fixed }, { tipo: 'sem-papel', v: loose }].sort(top),
      semPreco
    };
  }
  // Mean cost, over all their records, of the US git saw concluded in the period. Two cards with one number cannot be told apart.
  function spendPerDone(linhas, cards, road, n, hoje) {
    if (road.semTroca) return null;
    const end = dayOf(hoje), cost = new Map(), count = new Map();
    for (const l of linhas) if (l.us) cost.set(usNumber(l.us), (cost.get(usNumber(l.us)) || 0) + lineValue(l));
    for (const u of cards) count.set(usNumber(u.id), (count.get(usNumber(u.id)) || 0) + 1);
    const done = cards.filter(u => {
      const d = u.estado === 'concluida' && road.us[u.chave];
      return !!d && !!d.fim && dayOf(d.fim) > end - n && dayOf(d.fim) <= end;
    });
    const measured = done.filter(u => count.get(usNumber(u.id)) === 1 && cost.has(usNumber(u.id)));
    return measured.length ? { media: measured.reduce((t, u) => t + cost.get(usNumber(u.id)), 0) / measured.length, k: measured.length, n: done.length } : null;
  }
  // pure:end

  // Screen tables: colours, icons and the names the people carry on screen.
  const ROLE_COLORS = [[/^dono/, 'rosa'], [/^(sess|po|tl)/, 'roxo'], [/^(dev|design|dba|infra)/, 'azul'], [/^(qa|scout|sec|tdd)|review/, 'petro']];
  const roleColor = p => (ROLE_COLORS.find(([re]) => re.test(String(p).toLowerCase())) || [0, 'cinza'])[1];
  const STATE_COLORS = { ativa: 'azul', refinada: 'roxo', pausada: 'cinza', anotada: 'ceu', concluida: 'verde', cancelada: 'cinza' };
  const STATE_TITLES = { ativa: 'Em andamento', refinada: 'Na fila', pausada: 'Pausada', anotada: 'Anotada', concluida: 'Concluída', cancelada: 'Cancelada' };
  const EPIC_COLORS = ['roxo', 'ceu', 'magenta', 'verde', 'ambar', 'azul', 'orquidea', 'ardosia', 'petro'];
  const ICONS = {
    play: 'M8 5l11 7-11 7z', fila: 'M4 6h16M4 12h16M4 18h10', pausa: 'M9 5v14M15 5v14', voce: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
    ok: 'M5 12.5l4.5 4.5L19 7.5', quadro: 'M4 5h4v14H4zM10 5h4v9h-4zM16 5h4v6h-4z', epicos: 'M12 3 3 8l9 5 9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5',
    lista: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01', alerta: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4'
  };
  const SIGLAS = { 'sessão principal': 'SP', dono: 'EU', 'dev-back': 'DB', 'dev-front': 'DF', design: 'DS', scout: 'SC', qa: 'QA', dba: 'BD', tl: 'TL', po: 'PO', 'security-reviewer': 'SR' };
  const SOC = {
    'sessão principal': ['Divide que rende.', ['Organização', 'Fala pouco'], 'scout', ''], po: ['Mas isso resolve o quê?', ['Perguntas', 'Café'], 'tl', 'design'],
    tl: ['Cadê o teste?', ['Regras', 'Xadrez'], 'po', 'dev-back'], 'dev-back': ['Na minha máquina passa.', ['Competição', 'Pingue-pongue'], 'infra', 'qa'],
    'dev-front': ['Só mais um pixel.', ['Capricho', 'Música'], 'design', 'dev-back'], design: ['Tem referência disso?', ['Cores', 'Plantas'], 'dev-front', 'po'],
    dba: ['Fez backup?', ['Cautela', 'Palavras cruzadas'], 'infra', 'dev-back'], infra: ['Já tentou reiniciar?', ['Calma', 'Fliperama'], 'dba', 'sec'],
    qa: ['Quebrei de novo.', ['Competição', 'Desconfiança'], 'tdd-guide', 'dev-back'], scout: ['Achei! Linha 512.', ['Curiosidade', 'Corrida'], 'sessão principal', 'sec'],
    sec: ['Essa senha é 1234?', ['Segredos', 'Sonecas'], 'security-reviewer', 'infra'], 'tdd-guide': ['Primeiro o teste, depois o café.', ['Disciplina', 'Leitura'], 'qa', 'dev-back'],
    'security-reviewer': ['Não clique nisso.', ['Vigilância', 'Silêncio'], 'sec', 'dev-front']
  };
  const FRASE = ['Cheguei agora, onde fica o café?', 'Deixa comigo.', 'Li tudo, inclusive o rodapé.', 'Isso já existe, quer ver?'];
  const TRACO = [['Novidade', 'Café'], ['Foco', 'Fones'], ['Leitura', 'Detalhes'], ['Bom humor', 'Fliperama']];
  const personName = p => p === 'ajudante sem papel' ? 'Ajudante' : p === 'outro' ? 'Outro agente' : Object.hasOwn(NM_P, p) ? NM_P[p] : p;
  const cargoOf = p => p === 'dono' ? 'dono' : p === 'sessão principal' ? 'coordena' : p === 'ajudante sem papel' ? 'sem papel' : p === 'outro' ? 'nome fora da lista' : p;

  // ---------- small pieces ----------
  const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
  const when = n => n === null || n === undefined ? 'sem Rumo' : n < 0 ? 'com data futura' : n === 0 ? 'hoje' : n === 1 ? 'ontem' : 'há ' + n + ' d';
  const numberOf = u => Number((/\d+/.exec(u.id || '') || [0])[0]);
  const gitText = () => data.git ? data.git.ramo + '@' + data.git.commit : 'sem git';
  const releaseText = () => data.release ? 'release ' + data.release.nome + ', ' + data.release.us + ' US' : '';
  const icon = name => h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: ICONS[name] }));
  const badge = p => {
    const first = roleParts(p)[0] || String(p);
    return h('span', { class: 'ava c-' + roleColor(first), title: p, text: Object.hasOwn(SIGLAS, first) ? SIGLAS[first] : first.slice(0, 2).toUpperCase() });
  };
  function fill(pct) {
    const bar = h('i');
    bar.style.width = pct + '%';
    return h('span', { class: 'medidor' }, bar);
  }
  const cardHead = (color, name, title, sub, extra) => h('div', { class: 'tcab c-' + color }, h('span', { class: 'ico' }, icon(name)), h('div', null, h('h2', { text: title }), sub ? h('p', { text: sub }) : null), extra ? h('div', { class: 'dir' }, extra) : null);
  function arc(r, width, from, to, stroke, linecap) {
    const len = 2 * Math.PI * r;
    return h('circle', { cx: 50, cy: 50, r, fill: 'none', stroke, 'stroke-width': width, 'stroke-linecap': linecap || 'butt', 'stroke-dasharray': Math.max(.01, (to - from) * len) + ' ' + len, 'stroke-dashoffset': -from * len, transform: 'rotate(-90 50 50)' });
  }

  // Fixed context ring at the foot of the rail.
  function ring() {
    const el = $('anel'), c = data.contexto;
    el.hidden = !c;
    if (!c) return;
    const pct = contextPct(c), over = c.total > c.teto;
    const label = 'Contexto fixo: ' + c.total + ' de ' + c.teto + ' tokens, ' + (over ? 'acima do teto' : pct + '% do teto') + '. Ver o que ocupa';
    el.className = 'pe-anel c-' + (over ? 'erro' : pct > 85 ? 'ambar' : 'verde');
    el.setAttribute('aria-label', label);
    el.setAttribute('title', label);
    sync(el, [
      { k: 'av', sig: [c.total, c.teto], make: () => h('span', { class: 'av' }, h('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }, arc(42, 9, 0, 1, 'var(--track)'), arc(42, 9, 0, Math.min(1, c.total / c.teto), 'var(--c)', 'round')), h('b', { text: pct + '%' })) },
      { k: 'palavra', make: () => h('small', { text: 'contexto' }) }
    ], false);
  }

  // ---------- home: opening ----------
  // Day: sun and hills. Night: stars at fixed places (same sum every time, no draw), orbits and a planet edge.
  function sky() {
    const svg = h('svg', { class: 'ceu', viewBox: '0 0 1000 280', preserveAspectRatio: 'xMidYMax slice', 'aria-hidden': 'true' });
    const day = h('g', { class: 'so-dia' }), night = h('g', { class: 'so-noite' });
    svg.append(day, night);
    day.append(h('circle', { class: 'sol2', cx: 655, cy: 128, r: 92 }), h('circle', { class: 'sol', cx: 655, cy: 128, r: 62 }));
    ['M0 214C120 196 240 214 380 192S600 118 760 128 930 104 1000 92V280H0z', 'M0 232C150 214 260 238 420 214S640 160 790 172 940 150 1000 146V280H0z',
      'M0 246C130 236 300 256 460 236S700 196 830 208 950 196 1000 190V280H0z', 'M0 260C160 250 320 270 520 254S780 230 880 238 960 232 1000 228V280H0z']
      .forEach((d, i) => day.append(h('path', { d, class: 'sombra', transform: 'translate(0 -5)' }), h('path', { d, class: 'on' + (i + 1) })));
    const stops = (grad, list) => { for (const [offset, color, alpha] of list) grad.append(h('stop', { offset, 'stop-color': color, 'stop-opacity': alpha })); return grad; };
    const radial = (id, cx, cy, r, list) => stops(h('radialGradient', { id, gradientUnits: 'userSpaceOnUse', cx, cy, r }), list);
    const edge = stops(h('linearGradient', { id: 'gBorda', gradientUnits: 'userSpaceOnUse', x1: 180, y1: 0, x2: 1000, y2: 0 }),
      [[0, '#6d5cff', 0], [.28, '#8b5cf6', .9], [.52, '#ff9a62', 1], [.6, '#fff1e2', 1], [.68, '#ff9a62', 1], [.88, '#a660c4', .8], [1, '#6d5cff', 0]]);
    night.append(h('defs', null, radial('gHalo', 600, 760, 660, [[.84, '#5a45d6', .34], [.9, '#5a45d6', .12], [1, '#5a45d6', 0]]), edge,
      radial('gLuz', 680, 196, 250, [[0, '#ff9a62', .5], [.28, '#c45fb0', .26], [.62, '#5a45d6', .12], [1, '#5a45d6', 0]])));
    for (let i = 0; i < 90; i++) {
      const x = (i * 197.3 + 31) % 1000, y = (i * 83.7 + i * i * 3.1) % 230;
      night.append(h('circle', { class: 'estrela' + (i % 11 === 0 ? ' viva' : ''), cx: x.toFixed(1), cy: y.toFixed(1), r: i % 11 === 0 ? 1.3 : i % 3 ? .55 : .85 }));
    }
    for (const r of [620, 672, 730]) night.append(h('circle', { class: 'orbita', cx: 600, cy: 760, r }));
    night.append(h('circle', { class: 'sat', cx: 438, cy: 161.4, r: 3.2 }), h('circle', { class: 'sat b', cx: 905, cy: 159.6, r: 2.4 }),
      h('circle', { cx: 600, cy: 760, r: 660, fill: 'url(#gHalo)' }), h('rect', { x: 400, y: 0, width: 560, height: 280, fill: 'url(#gLuz)' }),
      h('circle', { class: 'planeta', cx: 600, cy: 760, r: 560 }), h('circle', { cx: 600, cy: 760, r: 560, fill: 'none', stroke: 'url(#gBorda)', 'stroke-width': 2.4 }));
    return svg;
  }
  // The round dial: the stages of the first active US, or of the first in the queue.
  function dialModel() {
    const u = data.us.find(x => x.estado === 'ativa') || data.us.find(x => x.estado === 'refinada');
    return u ? { key: u.chave, id: usLabel(u), many: data.contagem.ativa > 1, now: u.estado === 'ativa', stages: u.etapas.map(e => [e.etapa, e.papel]), s: steps(u) } : null;
  }
  function dial(m) {
    const ticks = h('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' });
    for (let i = 0; i < 48; i++) ticks.append(h('path', { d: 'M50 1.5V' + (i % 4 ? 3 : 4.6), class: 'tique', transform: 'rotate(' + i * 7.5 + ' 50 50)' }));
    if (!m || !m.stages.length) return h('div', { class: 'anel' }, ticks, h('div', { class: 'meio' }, h('b', { text: '–' }), h('span', { text: 'sem etapa agora' })));
    const n = m.stages.length, at = m.s.classes.indexOf('atual'), gap = .012;
    m.stages.forEach((stage, i) => {
      const state = m.s.classes[i];
      const a = arc(39, i === at ? 9.5 : 7, i / n + gap, (i + 1) / n - gap, 'var(--c)');
      a.setAttribute('class', 'c-' + (state === 'reprovado' ? 'erro' : roleColor(stage[1])) + (state === 'feito' || i === at ? '' : ' falta'));
      ticks.append(a);
    });
    if (at >= 0) ticks.append(h('circle', { cx: 50, cy: 11, r: 2.6, fill: '#fff', transform: 'rotate(' + 360 * (at + .5) / n + ' 50 50)' }));
    const name = at < 0 ? 'etapas encerradas' : cap(clean(m.stages[at][0]));
    return h('a', { class: 'anel', href: usHref(m.key), 'data-f': 'mostrador', 'aria-label': (m.now ? 'Agora' : 'A seguir') + ', ' + m.id + ': ' + (at < 0 ? name : name + ', etapa ' + (at + 1) + ' de ' + n) },
      ticks, h('div', { class: 'meio' }, h('span', { class: 'olho', text: (m.now ? 'Agora' : 'A seguir') + (m.many ? ' · ' + m.id : '') }),
        h(at < 0 ? 'span' : 'strong', { text: name }), h('b', { text: (at < 0 ? n : at + 1) + ' de ' + n })));
  }
  function glasses() {
    const known = data.completo, warn = data.alertas.filter(a => a.nivel !== 'info').length;
    const list = [['Alertas', known ? String(warn) : '…', !known ? 'calculando' : warn ? 'para ver' : 'nenhum', null]];
    const c = data.contexto;
    list.push(['Contexto fixo', c ? contextPct(c) + '%' : '…', !c ? 'calculando' : c.total > c.teto ? 'acima do teto' : 'de ' + c.teto.toLocaleString('pt-BR') + ' tk', c ? Math.min(100, contextPct(c)) : null]);
    const g = data.grafo;
    const graph = !known || !g ? ['calculando', ''] : g.situacao === 'sem-grafo' ? ['sem grafo', ''] : g.situacao === 'ilegivel' ? ['ilegível', ''] :
      [g.idade === null || g.idade === undefined ? 'sem data' : g.idade === 0 ? 'hoje' : 'há ' + g.idade + ' d', g.velho ? 'atrás do último commit' : 'em dia'];
    list.push(['Grafo', graph[0], graph[1], null]);
    return list;
  }
  function openingText(m) {
    return h('div', { class: 'txt' },
      h('p', { class: 'vivo' + (m.off ? ' fora' : '') }, h('i', { 'aria-hidden': 'true' }), h('span', { text: m.live })),
      h('h1', { tabindex: '-1', 'data-f': 'titulo' }, m.project + ', ', h('em', { text: m.title })),
      h('p', { class: 'frase', text: m.sentence }),
      h('div', { class: 'vidros' }, m.glasses.map(([label, value, small, pct]) => h('div', { class: 'vidro' }, h('span', { text: label }),
        h('b', null, value, small ? h('small', { text: ' ' + small }) : null), pct === null ? null : fill(pct)))));
  }
  function openingItem() {
    const on = data.contagem.ativa || 0, queued = data.contagem.refinada || 0, mine = ownerQueue(data.us).length;
    const date = new Date().toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' });
    const m = {
      off: offline, project: data.projeto,
      live: [offline ? 'Sem conexão, dados das ' + dataAt : 'Ao vivo', date, gitText(), releaseText()].filter(Boolean).join(' · '),
      title: on === 0 ? 'nada andando agora.' : on === 1 ? 'uma US andando.' : on + ' US andando.',
      sentence: (mine ? plural(mine, 'US depende', 'US dependem') + ' de você.' : 'Nada espera por você.') + ' ' + (queued ? queued + ' US na fila.' : 'A fila está vazia.'),
      glasses: glasses()
    };
    const d = dialModel();
    return {
      k: 'abre',
      make: () => h('section', { class: 'abre' }),
      update: el => sync(el, [
        { k: 'ceu', make: sky },
        { k: 'txt', sig: m, make: () => openingText(m) },
        { k: 'mostrador', sig: d, make: () => dial(d) }
      ], false)
    };
  }

  // ---------- home: the five blocks ----------
  function blocksItem() {
    const c = data.contagem, open = OPEN.reduce((a, s) => a + (c[s] || 0), 0) || 1;
    const first = s => data.us.find(u => u.estado === s);
    const paused = data.us.filter(u => u.estado === 'pausada');
    const ages = paused.map(u => u.pausadaHa).filter(n => n !== null && n !== undefined);
    const mine = ownerQueue(data.us), asked = mine.reduce((a, u) => a + u.perguntas, 0);
    const valid = c.total - c.cancelada, pct = valid ? Math.floor(100 * c.concluida / valid) : 0;
    const a = first('ativa'), f = first('refinada');
    // key, colour, icon, title, number, unit, line, link, bar
    const list = [
      ['ativa', 'azul', 'play', 'Em andamento', c.ativa, '', a ? usLabel(a) : 'nenhuma', '#/quadro', 100 * c.ativa / open],
      ['fila', 'roxo', 'fila', 'Na fila', c.refinada, '', f ? 'próxima: ' + usLabel(f) : 'refine uma anotada', '#/quadro', 100 * c.refinada / open],
      ['pausada', 'cinza', 'pausa', 'Pausadas', c.pausada, '', !paused.length ? 'nenhuma' : ages.length ? 'a mais antiga, há ' + Math.max(...ages) + ' d' : 'sem data de pausa', '#/quadro', 100 * c.pausada / open],
      ['voce', 'rosa', 'voce', 'Esperando você', mine.length, 'US', plural(asked, 'pergunta aberta', 'perguntas abertas'), '#/voce', 100 * mine.length / open],
      ['feitas', 'verde', 'ok', 'Concluídas', c.concluida, 'de ' + valid, valid ? pct + '% do total' : 'nenhuma ainda', '#/epicos', pct]
    ];
    return {
      k: 'blocos',
      make: () => h('section', { class: 'blocos', 'aria-label': 'Resumo' }),
      update: el => sync(el, list.map(m => ({
        k: 'bl:' + m[0], sig: m,
        make: () => h('a', { class: 'bloco c-' + m[1], href: m[7], 'data-f': 'link', 'data-a': true },
          h('span', { class: 'rot' }, h('span', { class: 'ico' }, icon(m[2])), m[3]),
          h('b', null, String(m[4]), m[5] ? h('small', { text: ' ' + m[5] }) : null), h('p', { text: m[6] }), fill(Math.min(100, m[8])))
      })), false)
    };
  }

  // ---------- home: who does each part ----------
  // The done or the further stages in one box; the list stays in the title and for screen readers.
  function stageBox(u, g) {
    const done = !!g.feitas, at = g.feitas || g.mais, n = at.length;
    const list = at.map(i => (i + 1) + ' ' + clean(u.etapas[i].papel) + ' · ' + clean(u.etapas[i].etapa));
    return h('li', { class: done ? 'et c-verde feito et-feitas' : 'et c-cinza et-mais', title: list.join('\n') },
      h('b', { 'aria-hidden': 'true', text: done ? '✓ ' + plural(n, 'feita', 'feitas') : '+' + n }),
      h('span', { class: 'so-leitor', text: (done ? plural(n, 'etapa feita', 'etapas feitas') : plural(n, 'outra etapa', 'outras etapas')) + ': ' + list.join('; ') }));
  }
  function stageRow(u) {
    const s = steps(u), at = s.classes.indexOf('atual');
    return h('div', { class: 'lin', 'data-a': true },
      h('a', { class: 'q', href: usHref(u.chave), 'data-f': 'link' }, h('span', { class: 'id', text: (u.id || '') + (u.estado === 'pausada' ? ' · pausada' : '') }), h('strong', { text: usName(u.titulo) })),
      u.etapas.length ? h('ol', { class: 'tr' }, stageGroups(s.classes).map(g => {
        return g.i === undefined ? stageBox(u, g) : stageCell(u, s, g.i, at, at >= 0 && (g.i === at || g.i === at + 1));
      })) : h('p', { class: 'mudo', text: 'Ainda sem Time' }));
  }
  // One stage as a cell: done, failed, current or ahead; `told` writes what it is.
  function stageCell(u, s, i, at, told) {
    const e = u.etapas[i], state = s.classes[i], done = state === 'feito', failed = state === 'reprovado', role = clean(e.papel);
    return h('li', { class: 'et c-' + roleColor(role) + (done ? ' feito' : failed ? ' reprovado' : i === at ? ' atual' : ''), title: role + ' · ' + clean(e.etapa) + ' · ' + e.estado },
      h('span', { class: 'nu', text: done ? '✓' : failed ? '✕' : String(i + 1) }), h('b', { text: role === 'sessão principal' ? 'sessão' : role }),
      told ? h('span', { class: 'oque', text: clean(e.etapa) }) : null);
  }
  function fullStages(u) {
    const s = steps(u), at = s.classes.indexOf('atual');
    return h('div', { class: 'lin so' }, h('ol', { class: 'tr' }, u.etapas.map((e, i) => stageCell(u, s, i, at, true))));
  }
  function stagesItem(live) {
    const going = data.us.filter(u => u.estado === 'ativa').concat(data.us.filter(u => u.estado === 'refinada'));
    const paused = data.us.filter(u => u.estado === 'pausada');
    const shown = going.length ? going : paused.slice(0, 1);
    const sub = going.length ? 'Quem faz cada parte do que está andando ou na fila' : paused.length ? 'Nada andando; esta está pausada' : 'Nada andando agora.';
    const foot = paused.map(u => usLabel(u));
    return {
      k: 'etapas',
      make: () => h('section', { class: 'cartao' }),
      update: el => sync(el, [
        { k: 'etapas-cab', sig: sub, make: () => cardHead('azul', 'quadro', 'Etapas', sub) },
        { k: 'linhas', make: () => h('div', { class: 'etapas' }), update: box => sync(box, shown.map(u => ({ k: 'fx:' + u.chave, sig: [u.id, u.titulo, u.estado, u.etapas, u.etapaAtual], flash: true, make: () => stageRow(u) })), live) },
        foot.length ? { k: 'rodape', sig: foot, make: () => h('a', { class: 'rodape', href: '#/quadro', 'data-f': 'link' }, h('span', { class: 'pil c-cinza', text: plural(foot.length, 'pausada', 'pausadas') }), foot.map(id => h('span', { class: 'id', text: id })), h('span', { class: 'volta', text: 'ver no quadro →' })) } : null
      ], false)
    };
  }

  // ---------- home: epics with open US and the latest notes ----------
  // What one epic card shows: the counts and its USs that are still open.
  function epicModel(key, title, color, c, us) {
    return { key, name: usName(title), color, done: c.concluida, total: c.total, valid: c.total - c.cancelada, pct: floorPct(c), open: us.filter(u => !isClosed(u)).map(u => [u.chave, u.id, u.estado]) };
  }
  function epicsData() {
    return data.epicos.map((e, i) => epicModel(e.chave, e.titulo, EPIC_COLORS[i % EPIC_COLORS.length], e.contagem, data.us.filter(u => u.epico === e.chave)));
  }
  function epicCard(e) {
    const open = e.open.length > 0;
    return h('a', { class: 'ep ' + (open ? 'cheio ' : '') + 'c-' + e.color, href: '#/epicos/' + encodeURIComponent(e.key), 'data-f': 'link', 'data-a': true },
      h('span', { class: 'selao' }, icon(open ? 'epicos' : e.done ? 'ok' : 'lista')),   // a tick only when something was concluded
      h('div', { class: 'm' }, h('div', { class: 'l' }, h('strong', { text: e.name }), h('span', { class: 'pc', text: e.pct === null ? '–' : e.pct + '%' })),
        h('p', { text: e.valid ? e.done + ' de ' + e.valid + ' concluídas' : e.total ? 'só canceladas' : 'sem US' }),
        open ? h('div', { class: 'quads', 'aria-label': plural(e.open.length, 'aberta', 'abertas') }, e.open.map(([, id, state]) => h('i', { class: 'c-' + (STATE_COLORS[state] || 'cinza'), title: (id || 'US') + ' · ' + (STATE_TITLES[state] || state), text: id ? id.replace(/^US-/i, '') : '·' })))
          : fill(e.pct || 0)));
  }
  function epicsItem(live) {
    const groups = epicGroups(data.epicos, data.us), ready = groups.prontos.length;
    const open = epicsData().filter(e => groups.abertas.includes(e.key)).sort((a, b) => b.open.length - a.open.length);
    const sub = plural(open.length, 'com US aberta', 'com US abertas') + '; cada número é uma US';
    return {
      k: 'epicos',
      make: () => h('section', { class: 'cartao' }),
      update: el => sync(el, [
        { k: 'epicos-cab', sig: [sub, ready], make: () => cardHead('verde', 'epicos', 'Épicos', sub, h('a', { class: 'volta', href: '#/epicos', 'data-f': 'link', text: plural(ready, 'pronto', 'prontos') + ' →' })) },
        open.length ? { k: 'eps', make: () => h('div', { class: 'eps' }), update: box => sync(box, open.map(e => ({ k: 'ep:' + e.key, sig: e, flash: true, make: () => epicCard(e) })), live) }
          : { k: 'eps-vazio', make: () => h('p', { class: 'mudo', text: 'Nenhum épico com US aberta.' }) }
      ], false)
    };
  }
  function notesItem(live) {
    const last = data.us.filter(u => u.rumo && u.rumo.idade !== null && u.rumo.idade !== undefined)
      .sort((a, b) => a.rumo.idade - b.rumo.idade || numberOf(b) - numberOf(a)).slice(0, 4);
    return {
      k: 'rumos',
      make: () => h('section', { class: 'cartao' }),
      update: el => sync(el, [
        { k: 'rumos-cab', make: () => cardHead('ceu', 'lista', 'Últimos Rumos', 'O que mudou por último nas notas') },
        last.length ? { k: 'notas', make: () => h('ul'), update: box => sync(box, last.map(u => ({
          k: 'ru:' + u.chave, sig: [u.titulo, u.rumo], flash: true,
          make: () => h('li', { class: 'item', 'data-a': true }, h('a', { class: 'm', href: usHref(u.chave), 'data-f': 'link' }, h('strong', { text: usName(u.titulo) }), h('p', { class: 'uma', text: clean(u.rumo.texto) })), h('span', { class: 'pil c-cinza', text: when(u.rumo.idade) }))
        })), live) } : { k: 'notas-vazio', make: () => h('p', { class: 'mudo', text: 'Nenhum Rumo datado.' }) }
      ], false)
    };
  }

  // ---------- home: the "next" column ----------
  const noOwner = text => clean(text).replace(/^(o )?dono:? /i, '');
  const pendingAction = u => waitOf(u).action ? noOwner(u.espera).replace(/;.*| \(parada.*/, '')
    : questionsOf(u.perguntasTexto, clean)[0] || '';
  function step(k, cls, href, title, sub, pill, cut) {
    return {
      k, sig: [cls, title, sub, pill], flash: true,
      make: () => h('a', { class: 'passo ' + cls, href, 'data-f': 'link', 'data-a': true }, h('i', { class: 'b' }),
        h('span', { class: 'm' }, h('strong', { class: cut ? 'corta' : null, text: title }), h('p', { text: sub })), pill ? h('span', { class: 'pil', text: pill }) : null)
    };
  }
  function asideItems() {
    const active = data.us.filter(u => u.estado === 'ativa'), queued = data.us.filter(u => u.estado === 'refinada').slice(0, 3);
    const mine = ownerQueue(data.us), noted = data.contagem.anotada || 0;
    const note = (k, text) => ({ k, sig: text, make: () => h('p', { class: 'atalho', text }) });
    return [
      { k: 'lado-cab', make: () => h('div', { class: 'tcab c-azul' }, h('span', { class: 'ico cheio' }, icon('play')), h('div', null, h('h2', null, 'A ', h('em', { text: 'seguir' })), h('p', { text: 'Próximo passo e o que falta de você' }))) },
      ...active.map(u => {
        const at = steps(u).classes.indexOf('atual'), over = u.etapas.length > 0 && at < 0;   // too long for the pill
        return step('lado:' + u.chave, 'on c-azul', usHref(u.chave), cap(clean(u.proximo)) || 'Próximo passo não está na nota', usLabel(u) + (over ? ' · etapas encerradas' : ''), at < 0 ? '' : (at + 1) + '/' + u.etapas.length);
      }),
      active.length ? null : note('lado-parado', 'Nada em andamento.'),
      ...queued.map((u, i) => step('lado:' + u.chave, 'c-roxo', usHref(u.chave), usName(u.titulo), usLabel(u), (i + 1) + 'ª')),
      queued.length ? null : noted ? { k: 'lado-vazia', sig: noted, make: () => h('a', { class: 'atalho', href: '#/quadro', 'data-f': 'link', text: 'Fila vazia. ' + plural(noted, 'anotada', 'anotadas') + ' para refinar →' }) } : note('lado-vazia', 'Fila vazia.'),
      { k: 'lado-voce', sig: mine.length, make: () => h('h3', null, 'Esperando você', h('span', { text: String(mine.length) })) },
      ...mine.slice(0, 5).map(u => {
        const w = waitOf(u);
        return step('dec:' + u.chave, w.action ? 'c-ambar' : 'c-rosa', usHref(u.chave), cap(pendingAction(u)), usLabel(u) + (w.after ? ' · depois da ' + w.after : ''), w.action ? 'ação' : plural(u.perguntas, 'pergunta', 'perguntas'), true);
      }),
      mine.length ? null : note('lado-nada', 'Nada espera por você.'),
      mine.length > 5 ? { k: 'lado-todas', sig: mine.length, make: () => h('a', { class: 'atalho', href: '#/voce', 'data-f': 'link', text: 'Ver as ' + mine.length + ' →' }) } : null
    ];
  }

  function viewInicio(live) {
    const none = !data.contagem.total;
    twoCols('inicio', [
      openingItem(),
      none ? noUsItem() : blocksItem(),
      none ? null : stagesItem(live),
      { k: 'dois', make: () => h('div', { class: 'dois' }), update: box => sync(box, [epicsItem(live), notesItem(live)], false) }
    ], live);
  }

  // ---------- the office (US-151) ----------
  const TABS = [['voce', 'Esperando você'], ['agora', 'Agora'], ['parou', 'Onde parou']];
  const TAB_LINE = { voce: 'Quem está de mão levantada espera uma decisão sua', agora: 'Quem o Claude Code registrou trabalhando neste projeto', parou: 'Em que etapa está cada US, e com quem' };
  const ROOM_NAMES = { comando: 'Comando', oficina: 'Oficina', lab: 'Laboratório', copa: 'Copa' };
  const RIVALS = [['dev-back', 'qa', 'quem faz contra quem quebra'], ['tl', 'dev-back', 'a regra contra o atalho'], ['po', 'design', 'o motivo contra a beleza']];
  const FRAME_MS = { stand: 650, walk: 140, type: 130, wait: 480, raise_hand: 320, drink: 700, read: 1100, sit: 800, talk: 300 };
  const SOURCE = 'https://github.com/marmottajr/habblaud';
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const office = { cast: [], people: new Map(), sel: null, opener: null, cv: null, key: null, plan: null, floor: null, raf: 0, last: 0, tab: null, baseline: null, stale: false };
  const art = { state: 'idle', img: {}, done: null };

  function loadArt() {
    if (art.done) return art.done;
    art.state = 'loading';
    art.done = Promise.all(['fundo', 'moveis', 'gente'].map(name => new Promise((ok, no) => {
      const img = new Image();
      img.onload = () => { art.img[name] = img; ok(); };
      img.onerror = no;
      img.src = '/img/' + name + '.png';
    }))).then(() => { art.state = 'ok'; }, () => { art.state = 'fail'; });
    return art.done;
  }
  // The face of a role, cut from the figures; while they are not there, the initials.
  function face(p, cls) {
    const box = h('span', { class: 'rosto', 'aria-hidden': 'true' }, badge(p));
    const paint = () => {
      if (art.state !== 'ok') return;
      const c = h('canvas', { width: 48, height: 52, class: 'cara' + (cls || '') }), x = c.getContext('2d');
      x.imageSmoothingEnabled = false;
      x.drawImage(art.img.gente, PLAN.poses.stand[0] * PLAN.CW, figureOf(p) * PLAN.CH, PLAN.CW, 26, 0, 0, 48, 52);
      box.firstChild.replaceWith(c);
    };
    if (art.state === 'ok') paint(); else loadArt().then(paint);
    return box;
  }

  const officeItems = () => act && !actError && act.situacao !== 'ilegivel' ? act.itens : [];
  // Why the numbers that come from the records cannot be shown; null when they can.
  const noActivity = () => actError || !!act && act.situacao === 'ilegivel' ? 'ilegível' : !act ? 'carregando' : offline ? 'sem conexão' : act.situacao === 'sem-registro' ? 'sem registro' : null;
  const pc = (v, total) => 100 * v / total + '%';
  const usById = id => id ? data.us.find(u => u.id === id) : null;
  const epicColor = u => { const i = data.epicos.findIndex(e => e.chave === u.epico); return i < 0 ? 'cinza' : EPIC_COLORS[i % EPIC_COLORS.length]; };
  const skillList = () => (data.equipe && data.equipe.skills) || { itens: [], cortados: 0 };
  const skillName = s => (s.tipo === 'comando' ? '/' : '') + s.nome;
  const simpleHead = (k, title, sub, extra, sig) => ({ k, sig: [title, sub, sig], make: () => h('div', { class: 'tcab' }, h('div', null, h('h2', { tabindex: '-1', text: title }), sub ? h('p', { text: sub }) : null), extra ? h('div', { class: 'dir' }, extra()) : null) });
  const line = (k, sig, cls, text) => ({ k, sig, make: () => h('p', { class: cls, text }) });
  const moneyOf = n => h('span', { class: 'moe', title: plural(n, 'moeda', 'moedas') }, h('i', { 'aria-hidden': 'true' }), String(n), h('span', { class: 'so-leitor', text: ' moedas' }));
  // Jokes, apart from the facts. `open` shows the pair or the rival.
  function playBlock(p, open, has) {
    const coins = coinsOf(data.us), mine = coins.get(p) || 0;
    const [motto, traits, pair, rival] = Object.hasOwn(SOC, p) ? SOC[p] : [FRASE[hashP(p) % 4], TRACO[hashP(p) % 4], '', ''];
    const other = rival ? coins.get(rival) || 0 : 0;
    return h('div', null,
      h('div', { class: 'soct' }, h('p', { class: 'bord', text: '“' + motto + '”' }), moneyOf(mine)),
      h('div', { class: 'pils' }, traits.map(t => h('span', { class: 'pil c-roxo', text: t }))),
      h('div', { class: 'socr' }, [['Dupla', pair], ['Rival', rival]].map(([label, who]) => who && has(who) ? h('span', null, label + ' ',
        h('button', { type: 'button', class: 'pil c-cinza', 'data-f': label, text: personName(who), onclick: e => open(who, e.currentTarget) }),
        label === 'Rival' && mine && other ? h('small', { class: 'mudo', text: mine + ' × ' + other }) : null) : null)));
  }

  // ----- the floor: drawn once per layout on its own canvas -----
  function paintFloor(plan) {
    const { X0, WL, CH, Y1, M, YC, Y2, cx, cw } = plan.walls, { W, H, rooms: R, k, PA, corners } = plan;
    const c = h('canvas', { width: W, height: H }), g = c.getContext('2d'), tiles = art.img.fundo, wall = '#3d4356';
    const floor = (name, x, y, w, tall) => {
      const [sx, sy] = PLAN.pisos[name];
      for (let yy = y; yy < y + tall;) {
        const oy = yy % 128, part = Math.min(128 - oy, y + tall - yy);
        for (let xx = x; xx < x + w;) {
          const ox = xx % 128, wide = Math.min(128 - ox, x + w - xx);
          g.drawImage(tiles, sx + ox, sy + oy, wide, part, xx, yy, wide, part);
          xx += wide;
        }
        yy += part;
      }
    };
    const rect = (x, y, w, tall, colour) => { g.fillStyle = colour; g.fillRect(x, y, w, tall); };
    const front = (name, x, y, w) => { for (let i = 0; i < w; i += 16) { const wide = Math.min(16, w - i); g.drawImage(tiles, PLAN.faces[name][0] + (i / 16 % 8) * 16, PLAN.faces[name][1], wide, 32, x + i, y, wide, 32); } };
    const cell = (id, x, y) => { const q = PLAN.cells[PLAN.key[id]]; g.drawImage(art.img.moveis, q[0], q[1], q[2], q[3], Math.round(x - q[4]), Math.round(y - q[5]), q[2], q[3]); };
    floor('grass', 0, 0, W, H);
    floor('calcada', 0, H - 20, W, 20);
    floor('calcada', 0, YC + 8, X0 + WL, CH - 16);
    rect(X0, Y1, W - 16, H - 36 - Y1, wall);
    floor('corredor', X0, YC + 8, WL, CH - 16);
    floor('corredor', X0 + WL, YC, M, CH);
    for (const n of ['comando', 'oficina', 'lab']) { const q = R[n]; floor(n, q.x, q.y, q.w, q.h); front(n, q.x, q.y - 32, q.w); }
    floor('lounge', cx, R.copa.y, cw, R.copa.h);
    floor('xadrez', cx, R.copa.y, 100, Math.round(40 + PA / 2));
    front('copa', cx, Y1, cw);
    rect(R.comando.x - WL, YC, R.comando.w - 42 + WL, 5, wall);
    rect(R.comando.x + R.comando.w - 14, YC, 14 + WL, 5, wall);
    for (const n of ['oficina', 'lab']) {
      const q = R[n];
      floor('corredor', q.px - 10, Y2, 20, 33);
      rect(q.px - 12, Y2, 2, 32, '#6d5a4a'); rect(q.px + 10, Y2, 2, 32, '#6d5a4a'); rect(q.px - 12, Y2 - 1, 24, 3, '#6d5a4a');
    }
    floor('corredor', cx - WL, YC + 6, WL, CH - 12);
    rect(cx - WL, YC + 4, WL, 2, '#2c3142'); rect(cx - WL, YC + CH - 6, WL, 2, '#2c3142');
    for (let i = 0; i < W - 16; i += 16) g.drawImage(tiles, PLAN.sul[0] + (i / 16 % 8) * 16, PLAN.sul[1], 16, PLAN.sul[2], X0 + i, H - 44, 16, PLAN.sul[2]);
    const wallItems = {
      comando: [['janela', 58], ['pint', 100], ['quadro', 170], ['relogio', 204], ['janela', 250], ['p-rocket', 282], ['prat', 318], ['janela', 364]],
      oficina: [['janela', 60], ['quadro', 114], ['p-code', 150], ['janela', 184], ['p-ship', 212]], lab: [['janela', 62], ['p-bug', 90], ['relogio', 110], ['prat', 138]],
      copa: [['janela', 84], ['p-coffee', 112], ['tv', 142], ['relogio', 168]]
    };
    for (const [n, list] of Object.entries(wallItems)) for (const [id, dx] of list) if (dx < R[n].w - (n === 'comando' || n === 'copa' ? 0 : 34)) cell(id, R[n].x + dx, R[n].y);
    cell('tap-v', R.comando.x + 26, R.comando.y + 32);
    for (let i = 0; i < k; i++) corners[i % 3].forEach((m, j) => {
      const ox = cx + ((j + (i / 3 | 0)) % 2 ? 108 : 0), y = R.copa.y + Math.round(46 + PA * (i + .4));
      if (m === 'estar') cell('tap-g', ox + 7, y - 10);
      if (m === 'pufes') cell('tap-v', ox + 9, y - 14);
    });
    return c;
  }

  // ----- walking: room -> corridor -> destination; who takes or delivers a task passes by Marvin's desk -----
  function walkTo(plan, p, d) {
    const cp = plan.rooms.copa, corY = plan.cor[0] + 19, out = [];
    const roomAt = (x, y) => x >= cp.x - 4 ? 'copa' : (Object.entries(plan.rooms).find(([n, r]) => n !== 'copa' && x >= r.x && x <= r.x + r.w && y >= r.y - 2 && y <= r.y + r.h) || [])[0];
    const up = (r, x, y) => y > r.y + 60 ? [[x + 23, y], [x + 23, r.y + 27]] : [[x, r.y + 27]];
    const down = (r, x, y) => y > r.y + 60 ? [[x + 23, r.y + 27], [x + 23, y], [x, y]] : [[x, r.y + 27], [x, y]];
    const a = roomAt(p.x, p.y), b = roomAt(d.x, d.y);
    if (a === b && a && a !== 'copa') return [...up(plan.rooms[a], p.x, p.y), ...down(plan.rooms[a], d.x, d.y)];
    if (a === 'copa') out.push([cp.x + 104, p.y + 4], [cp.x + 104, corY]);
    else if (a) { const r = plan.rooms[a]; out.push(...up(r, p.x, p.y), [r.px, r.y + 27], [r.px, corY]); }
    if (b === 'copa') out.push([cp.x + 104, corY], [cp.x + 104, d.y + 4], [d.x, d.y]);
    else if (b) { const r = plan.rooms[b]; out.push([r.px, corY], [r.px, r.y + 27], ...down(r, d.x, d.y)); }
    else out.push([d.x, corY]);
    return out;
  }
  // Puts each person where the rows say. Walking only happens on a new answer of the records, on the Now tab.
  function movePeople(tab, rows, items, fresh) {
    const plan = office.plan, base = office.baseline, seats = Object.keys(plan.seats);
    const walk = fresh && !!base && !office.stale && !offline && !document.hidden && tab === 'agora' && office.tab === tab && !calm.matches;
    const force = office.moved || office.tab !== tab || offline || calm.matches;
    const byRole = new Map(rows.map(r => [r.papel, r]));
    for (const p of Array.from(office.people.keys())) if (!office.cast.includes(p)) office.people.delete(p);
    let spot = 0;
    office.cast.forEach((p, index) => {
      const row = byRole.get(p), seat = plan.seats[p];
      const l = p === 'dono' ? [0, 0] : plan.lug[spot++ % plan.lug.length];
      const dest = row.place === 'mesa' ? { x: seat.x, y: seat.y } : { x: plan.rooms.copa.x + l[0], y: plan.rooms.copa.y + l[1] };
      let g = office.people.get(p);
      if (!g) office.people.set(p, g = { papel: p, i: figureOf(p), x: dest.x, y: dest.y, path: [], dir: 'down', carry: '', carry2: '', dest, row });
      const before = g.row, same = Math.abs(g.dest.x - dest.x) < 1 && Math.abs(g.dest.y - dest.y) < 1;
      g.row = row;
      g.dest = dest;
      g.alto = seats.filter(n => plan.seats[n].y === seat.y).indexOf(p) % 2 === 1;
      if (force || !walk && !same) { g.x = dest.x; g.y = dest.y; g.path = []; g.carry = g.carry2 = ''; return; }
      if (same) return;
      const boss = plan.seats['sessão principal'], desk = { x: boss.x + 26 + index % 4 * 25, y: plan.rooms.comando.y + 27 };
      const mine = p === 'sessão principal' ? [] : items.filter(x => x.papel === p && x.tipo === 'subagente');
      const arriving = before.place === 'copa' && row.place === 'mesa' && mine.some(x => !base.seen.has(x.n));
      const handed = before.place === 'mesa' && row.place === 'copa' && mine.find(x => x.estado === 'terminou' && !base.done.has(x.n));
      g.carry = handed ? '📦 Entregando' + (handed.us ? ' · ' + handed.us : '') : '';
      g.carry2 = arriving ? '📨 Nova tarefa' : '';
      g.path = arriving || handed ? [...walkTo(plan, g, desk), [desk.x, desk.y, 900], ...walkTo(plan, desk, dest)] : walkTo(plan, g, dest);
    });
    office.tab = tab;
    office.moved = false;
    if (offline || !act || actError) return;
    if (fresh || !base && !office.stale) {
      office.baseline = { seen: new Set(items.map(x => x.n)), done: new Set(items.filter(x => x.estado === 'terminou').map(x => x.n)) };
      office.stale = false;
    }
  }
  function paintPerson(g) {
    const el = g.el;
    if (!el) return;
    const walking = g.path.length > 0, text = walking ? g.carry : g.row.balloon, W = office.plan.W;
    setText(el.querySelector('.balao'), text);
    el.className = 'pers' + (walking ? ' anda' : '') + (walking && text ? ' fala' : '') + (!walking && text ? ' ativo' : '') + (g.row.hand ? ' chama' : '')
      + (office.sel === g.papel ? ' escolhida' : '') + (g.alto ? ' alto' : '') + (g.covered && g.row.place === 'copa' && !walking ? ' aperto' : '') + (g.x > W - 62 ? ' bdir' : g.x < 56 ? ' besq' : '');
    el.setAttribute('aria-label', personName(g.papel) + ', ' + cargoOf(g.papel) + ': ' + (g.row.balloon || (g.row.place === 'copa' ? 'na copa' : 'na mesa')));
  }
  function stepPeople(dt) {
    for (const g of office.people.values()) {
      const p = g.path[0];
      if (!p) continue;
      const dx = p[0] - g.x, dy = p[1] - g.y, dist = Math.hypot(dx, dy), step = 74 * dt;
      if (dist <= step) {
        g.x = p[0];
        g.y = p[1];
        if (p[2] > 0) { p[2] -= dt * 1000; g.dir = 'left'; continue; }
        g.path.shift();
        if (p.length === 3) { g.carry = g.carry2; g.carry2 = ''; paintPerson(g); }
        if (!g.path.length) { g.carry = g.carry2 = ''; office.arrived = true; paintPerson(g); }
      } else {
        g.x += dx / dist * step;
        g.y += dy / dist * step;
        g.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
      }
    }
  }
  // In the pantry, a name that would cover another stays hidden until hover or focus; who has a record today goes first.
  function declutter() {
    const list = Array.from(office.people.values()).filter(g => g.el && g.row.place === 'copa' && !g.path.length)
      .sort((a, b) => !!b.el.querySelector('.com') - !!a.el.querySelector('.com'));
    const hide = covered(list.map(g => g.el.querySelector('.nome').getBoundingClientRect()));
    list.forEach((g, i) => { g.covered = hide[i]; paintPerson(g); });
  }
  // One frame. `t` null = a still picture (reduced motion).
  function drawOffice(t) {
    const cv = office.cv, plan = office.plan;
    if (!cv || !plan || !office.floor) return;
    const g = cv.getContext('2d');
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.imageSmoothingEnabled = false;
    g.drawImage(office.floor, 0, 0);
    const cell = (k, x, y) => { const c = PLAN.cells[k]; g.drawImage(art.img.moveis, c[0], c[1], c[2], c[3], x - c[4], y - c[5], c[2], c[3]); };
    const scene = plan.its.map(([k, x, y, z]) => [z, () => cell(k, x, y)]);
    const people = Array.from(office.people.values());
    for (const p of people) {
      const walking = p.path.length > 0, seated = !walking && p.row.place === 'mesa';
      const pose = walking ? 'walk-' + (p.dir === 'right' ? 'left' : p.dir) : p.row.pose;
      const [first, count] = PLAN.poses[pose] || PLAN.poses.stand;
      const f = t === null || p.row.still && !walking ? 0 : Math.floor(t / (FRAME_MS[pose.split('-')[0]] || 500) + p.i) % count;
      const x = Math.round(p.x), y = Math.round(p.y);
      scene.push([seated ? y + 4 : y, () => {
        g.save();
        g.translate(x, y);
        if (walking && p.dir === 'right') g.scale(-1, 1);
        g.drawImage(art.img.gente, (first + f) * PLAN.CW, p.i * PLAN.CH, PLAN.CW, PLAN.CH, -PLAN.ax, -PLAN.ay, PLAN.CW, PLAN.CH);
        g.restore();
        if (!walking && pose === 'wait' && p.row.items.some(i => i.acao === 'testando')) cell(PLAN.key.ampulheta, x + 13, y - 25);
      }]);
    }
    scene.sort((a, b) => a[0] - b[0]).forEach(s => s[1]());
    const busy = r => people.some(p => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y - 2 && p.y <= r.y + r.h);
    if (document.documentElement.getAttribute('data-tema') === 'escuro') {
      // Night, as in Habblaud: a room with people is warm, an empty one blue, the garden dark with lamp light.
      const paint = (colour, x, y, w, tall) => { g.fillStyle = colour; g.fillRect(x, y, w, tall); };
      g.globalCompositeOperation = 'multiply';
      paint('#23233a', 0, 0, plan.W, 26); paint('#23233a', 0, 26, 8, plan.H - 26); paint('#23233a', plan.W - 8, 26, 8, plan.H - 26); paint('#23233a', 8, plan.H - 44, plan.W - 16, 44);
      paint('#cfc4c6', 8, plan.cor[0], plan.rooms.copa.x - 8, plan.cor[1]);
      for (const r of Object.values(plan.rooms)) paint(busy(r) ? '#f3d8b4' : '#7d84bd', r.x, r.y - 32, r.w, r.h + 32);
      g.globalCompositeOperation = 'lighter';
      const lamp = (x, y, q) => { const s = g.createRadialGradient(x, y, 2, x, y, q); s.addColorStop(0, 'rgba(255,196,110,.34)'); s.addColorStop(1, 'rgba(255,196,110,0)'); g.fillStyle = s; g.fillRect(x - q, y - q, 2 * q, 2 * q); };
      if (busy(plan.rooms.comando)) lamp(plan.rooms.comando.x + 426, plan.rooms.comando.y + 24, 62);
      g.save();
      g.beginPath();
      g.rect(0, plan.H - 28, plan.W, 28);
      g.clip();
      for (let x = 70; x < plan.W; x += 137) lamp(x, plan.H - 14, 44);
      g.restore();
      g.globalCompositeOperation = 'source-over';
    } else {
      for (const [name, r] of Object.entries(plan.rooms)) if (name !== 'copa' && !busy(r)) { g.fillStyle = 'rgba(30,34,80,.3)'; g.fillRect(r.x, r.y - 32, r.w, r.h + 32); }
    }
    for (const p of people) {
      if (!p.el) continue;
      p.el.style.left = pc(p.x, plan.W);
      p.el.style.top = pc(p.y, plan.H);
      p.el.style.zIndex = Math.round(p.y);
    }
  }
  // One loop at most: a second start while it runs does nothing.
  function officeFrame(t) {
    office.raf = 0;
    if (route.view !== 'escritorio' || !office.cv || !office.cv.isConnected) return;
    office.raf = requestAnimationFrame(officeFrame);
    if (t - office.last < 45) return;
    const dt = Math.min(.12, (t - office.last) / 1000);
    office.last = t;
    stepPeople(dt);
    drawOffice(t);
    if (office.arrived) { office.arrived = false; declutter(); }
  }
  function officeStart() {
    if (office.raf || calm.matches || document.hidden || art.state !== 'ok' || route.view !== 'escritorio' || !office.cv) return;
    office.raf = requestAnimationFrame(officeFrame);
  }
  function officeStop() { cancelAnimationFrame(office.raf); office.raf = 0; }
  function officeRedraw() { if (route.view === 'escritorio') drawOffice(calm.matches ? null : performance.now()); }
  function leaveOffice() {
    officeStop();
    office.people.clear();
    Object.assign(office, { cast: [], sel: null, opener: null, cv: null, key: null, plan: null, floor: null, tab: null, baseline: null, stale: false });
    if (art.state === 'fail') { art.state = 'idle'; art.done = null; }
  }

  // ----- the card inside the building -----
  function openCard(who, from) {
    if (who !== 'estante' && (art.state === 'fail' || !office.cast.includes(who))) return openDrawer('pessoa', who, from);
    office.sel = office.sel === who && from.matches('.pers,.estante') ? null : who;
    office.opener = from;
    render(false);
    const card = main.querySelector('.ficha');
    if (!card) return;
    card.querySelector('.fx1').focus({ preventScroll: true });
    card.scrollIntoView({ block: 'nearest' });
  }
  function closeCard() {
    const who = office.sel, from = office.opener;
    office.sel = office.opener = null;
    render(false);
    const target = from && from.isConnected ? from : byKey(who === 'estante' ? 'estante' : 'p:' + who) || main.querySelector('h1') || main;
    target.focus({ preventScroll: true });
  }
  const closeButton = () => h('button', { type: 'button', class: 'fx1', 'data-f': 'fechar', 'aria-label': 'Fechar', text: '✕', onclick: closeCard });
  const cardLine = (k, label, sig, body) => ({ k, sig, make: () => h('div', { class: 'fl' }, h('small', { text: label }), h('div', null, body())) });
  const usPill = (u, f) => h('a', { class: 'pil c-azul', href: usHref(u.chave), 'data-f': f, text: usLabel(u) });
  function shelfItems() {
    const skills = skillList(), total = skills.itens.length + skills.cortados;
    return [
      { k: 'c-head', sig: ['estante', total], make: () => h('div', { class: 'fc' }, h('div', null, h('strong', { text: 'Biblioteca de skills' }), h('small', { text: plural(total, 'skill', 'skills') })), closeButton()) },
      skills.itens.length ? { k: 'c-skills', sig: skills.itens, make: () => h('ul', { class: 'peds' }, skills.itens.map(s => h('li', null,
        h('button', { type: 'button', class: 'skl', 'data-f': 'sk:' + s.tipo + ':' + s.nome, onclick: e => openDrawer('skill', s.tipo + ':' + s.nome, e.currentTarget) },
          h('span', null, h('b', { text: skillName(s) }), h('small', { class: 'corta', text: s.descricao || 'Sem descrição.' })),
          h('span', { class: 'pil c-' + (s.origem === 'marvin' ? 'azul' : 'verde'), text: s.origem === 'marvin' ? 'Marvin' : 'projeto' }))))) }
        : line('c-nada', 'nada', 'mudo', 'Este projeto não tem skills.'),
      skills.cortados ? line('c-mais', skills.cortados, 'mudo mini', 'e mais ' + skills.cortados) : null,
      { k: 'c-equipe', make: () => h('a', { class: 'volta', href: '#/equipe', 'data-f': 'equipe', text: 'Ver em Equipe →' }) }
    ];
  }
  function cardItems(p, now) {
    const head = { k: 'c-head', sig: p, make: () => h('div', { class: 'fc' }, badge(p), h('div', null, h('strong', { text: personName(p) }), h('small', { text: cargoOf(p) })), closeButton()) };
    const queue = ownerQueue(data.us);
    if (p === 'dono') {
      const first = queue.slice(0, 4);
      return [head, { k: 'c-dono', sig: [queue.length, first.map(u => [u.id, u.titulo, pendingAction(u)])], make: () => h('div', null,
        h('p', { text: queue.length ? plural(queue.length, 'US espera', 'US esperam') + ' uma resposta ou ação sua:' : 'Nada espera por você.' }),
        h('ul', { class: 'peds' }, first.map(u => h('li', null, usPill(u, 'u:' + u.chave), ' ', cap(pendingAction(u))))),
        queue.length ? h('a', { class: 'volta', href: '#/voce', 'data-f': 'todas', text: 'Ver todas →' }) : null) }];
    }
    const current = activityNote(now).current.filter(x => x.papel === p);
    const here = data.us.filter(u => isOpen(u) && u.etapaAtual && roleParts(u.etapaAtual.papel).includes(p));
    const asked = queue.filter(u => here.includes(u));
    const all = [...new Set([...current.map(x => usById(x.us)), ...here].filter(Boolean))], shown = all[0];
    const said = current.map(x => actLine(x, now).state + (x.us ? ' · ' + x.us : ''));
    const none = noActivity() ? activityNote(now).note : 'Sem atividade agora';
    const tasks = current.filter(x => x.tipo !== 'principal' && x.inicio).map(x => (x.tipo === 'workflow' ? 'de um fluxo' : 'da sessão principal') + ', desde ' + hm(Date.parse(x.inicio)));
    const stage = shown && shown.etapas.find(e => e.estado !== 'feito' && e.estado !== 'reprovado' && roleParts(e.papel).includes(p));
    const done = shown ? shown.etapas.filter(e => e.estado === 'feito').length : 0;
    return [
      head,
      ...asked.map(u => {
        const w = waitOf(u), questions = questionsOf(u.perguntasTexto, clean);
        return { k: 'c-pede:' + u.chave, sig: [u.id, u.titulo, u.espera, questions], make: () => h('div', { class: 'pede' },
          h('small', null, usPill(u, 'p:' + u.chave), ' ', usName(u.titulo)),
          w.action ? h('p', null, h('b', { text: 'Ação sua: ' }), cap(pendingAction(u))) : null,
          questions.length ? h('ol', null, questions.map(q => h('li', { text: q }))) : null) };
      }),
      cardLine('c-agora', 'Agora', [said, none], () => said.length ? said.map(t => h('p', { text: t })) : h('p', { text: none })),
      all.length ? cardLine('c-us', 'US', all.map(u => [u.chave, u.id, u.titulo]), () => h('div', { class: 'pils' }, all.map(u => usPill(u, 'us:' + u.chave)))) : null,
      tasks.length ? cardLine('c-tarefa', 'Tarefa', tasks, () => tasks.map(t => h('p', { text: t }))) : null,
      shown && shown.etapas.length ? cardLine('c-etapa', 'Etapa', [shown.id, done, shown.etapas.length], () => [h('span', { class: 'etq c-verde' }, fill(100 * done / shown.etapas.length), h('b', { text: done + ' de ' + shown.etapas.length })), h('small', { text: 'feitas na ' + usLabel(shown) })]) : null,
      stage && stage.modelo ? cardLine('c-modelo', 'Modelo', stage.modelo, () => h('p', { text: 'previsto no Time: ' + clean(stage.modelo) })) : null,
      // "free" is a claim about what the person is doing: only with the activity read
      !all.length && !current.length ? line('c-livre', [p, !!noActivity()], 'mudo', (noActivity() ? 'Nenhuma' : 'Livre: nenhuma') + ' etapa atual é deste papel agora.') : null,
      { k: 'c-brinca', sig: [p, Array.from(coinsOf(data.us)), office.cast], make: () => h('div', { class: 'soc' }, h('small', { class: 'mudo', text: 'Brincadeira' }), playBlock(p, openCard, who => office.cast.includes(who))) }
    ];
  }
  function paintCard(el, now) {
    const plan = office.plan, g = office.people.get(office.sel);
    const x = g ? g.dest.x : plan.rooms.comando.x + 50, right = !!g && x > plan.W / 2;
    el.style.left = right ? 'auto' : pc(office.sel === 'estante' ? plan.rooms.comando.x + 72 : Math.max(10, x + 22), plan.W);
    el.style.right = right ? pc(Math.max(8, plan.W - x + 22), plan.W) : 'auto';
    sync(el, office.sel === 'estante' ? shelfItems() : cardItems(office.sel, now), false);
  }

  // ----- the building -----
  function makeBuilding() {
    const cv = h('canvas', { width: 2, height: 2, role: 'img', 'aria-label': 'Planta do escritório; a lista abaixo diz quem está fazendo o quê' });
    return h('section', { class: 'cartao escr' },
      h('div', { class: 'gbar' }, h('nav', { class: 'filtros', 'aria-label': 'O que ver' }, TABS.map(([k, label]) => h('a', { href: '#/escritorio/' + k, 'data-f': 'aba-' + k, text: label }))),
        h('span', { class: 'espaco' }), h('span', { class: 'mini mudo frase' })),
      h('a', { class: 'chamada', href: '#/escritorio/voce', 'data-f': 'chamada' }, icon('voce'), h('span', null, h('b'), ' Ver →')),
      h('div', { class: 'rolmapa' }, h('div', { class: 'palco' }, cv, h('div', { class: 'mapa' }))),
      h('p', { class: 'semdesenho mudo', text: 'Não foi possível desenhar o prédio. A lista abaixo tem tudo.' }),
      h('div', { class: 'semestante' }),
      h('div', { class: 'gbar pemapa' }, h('span', { class: 'mini mudo quantos' }), h('span', { class: 'espaco' }), h('span', { class: 'mini mudo so' })));
  }
  function personOnFloor(p) {
    return h('button', { type: 'button', class: 'pers', 'data-f': 'pers', onclick: e => openCard(p, e.currentTarget) },
      h('span', { class: 'balao' }),
      h('span', { class: 'nome' }, h('b', null, h('span', { class: 'lp', title: 'Claude Code', text: 'C' }), h('span', { class: 'quem-e', title: personName(p) }, h('span', { class: 'curto', text: shortName(personName(p)) }), h('span', { class: 'longo', text: personName(p) })), h('em')),
        // an agent with no person name is its own role: once is enough
        personName(p) === cargoOf(p) ? null : h('i', { class: 'c-' + roleColor(p), title: cargoOf(p) }, h('span', { text: cargoOf(p) }))));
  }
  function paintBuilding(el, tab, rows, items, cast, now, fresh) {
    const queue = ownerQueue(data.us).length, cv = el.querySelector('canvas'), map = el.querySelector('.mapa');
    if (office.cv !== cv) {   // a new visit: try again what failed, and follow what is still loading
      if (art.state === 'fail') { art.state = 'idle'; art.done = null; }
      if (art.state !== 'ok') loadArt().then(() => { if (route.view === 'escritorio') render(false); });
    }
    const key = cast.roles.join();
    if (office.cv !== cv || office.key !== key) {
      office.plan = officeLayout(cast.roles);
      office.cv = cv;
      office.key = key;
      office.floor = null;
      office.moved = true;   // another building: whoever was there goes straight to the new place
      cv.width = office.plan.W * 2;
      cv.height = office.plan.H * 2;
    }
    const plan = office.plan;
    if (!office.floor && art.state === 'ok') office.floor = paintFloor(plan);
    for (const a of el.querySelectorAll('nav a')) {
      const k = a.getAttribute('data-f').slice(4);
      if (k === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
      if (k === 'voce') setText(a, 'Esperando você (' + queue + ')');
    }
    setText(el.querySelector('.frase'), TAB_LINE[tab]);
    const call = el.querySelector('.chamada'), inCall = document.activeElement === call;
    call.hidden = tab === 'voce' || !queue;
    // the link that leads to the other tab hides there: the focus goes to that tab, not to the top of the page
    if (inCall && call.hidden) el.querySelector('[data-f="aba-' + tab + '"]').focus({ preventScroll: true });
    setText(call.querySelector('b'), plural(queue, 'US espera', 'US esperam') + ' uma decisão sua');
    el.querySelector('.rolmapa').hidden = art.state === 'fail';
    el.querySelector('.semdesenho').hidden = art.state !== 'fail';
    sync(el.querySelector('.semestante'), art.state === 'fail' ? shelfItems().slice(1) : [], false);   // all but the card head
    setText(el.querySelector('.quantos'), plural(cast.roles.length, 'pessoa', 'pessoas') + ', uma mesa para cada' + (cast.rest.length ? ', e mais ' + cast.rest.length + ' na lista abaixo' : ''));
    setText(el.querySelector('.so'), 'Só o projeto ' + data.projeto);
    movePeople(tab, rows, items, fresh);
    const count = { comando: 0, oficina: 0, lab: 0, copa: 0 }, byRole = new Map(rows.map(r => [r.papel, r]));
    for (const p of cast.roles) count[byRole.get(p).place === 'mesa' ? areaDe(p) : 'copa']++;
    const recorded = new Set(tab === 'agora' && !offline ? items.map(x => x.papel) : []);
    map.classList.toggle('soh', tab === 'voce');
    map.classList.toggle('cheio', cast.roles.length > 18);
    if (office.sel && office.sel !== 'estante' && !cast.roles.includes(office.sel)) office.sel = null;
    sync(map, [
      ...Object.entries(plan.rooms).map(([name, r]) => ({
        k: 'pl:' + name, make: () => h('span', { class: 'placa' }, ROOM_NAMES[name], h('i')),
        update: e => { e.style.left = pc(r.x + r.w / 2, plan.W); e.style.top = pc(r.y - 34, plan.H); setText(e.querySelector('i'), String(count[name])); }
      })),
      { k: 'estante', make: () => h('button', { type: 'button', class: 'estante', 'data-f': 'estante', 'aria-label': 'Biblioteca de skills', onclick: e => openCard('estante', e.currentTarget) }, h('span', { text: 'Skills' })),
        update: e => { const c = plan.rooms.comando; e.style.left = pc(c.x + 13, plan.W); e.style.top = pc(c.y - 22, plan.H); e.style.width = pc(34, plan.W); e.style.height = pc(40, plan.H); } },
      ...cast.roles.map(p => ({
        k: 'p:' + p, make: () => personOnFloor(p),
        update: e => {
          const g = office.people.get(p), r = g.row;
          g.el = e;
          e.querySelector('.lp').hidden = !recorded.has(p) || p === 'dono';
          e.querySelector('.nome b').classList.toggle('com', recorded.has(p) && p !== 'dono');
          const many = e.querySelector('.nome em');
          many.hidden = r.count < 2;
          setText(many, '×' + r.count);
          e.style.left = pc(g.x, plan.W);
          e.style.top = pc(g.y, plan.H);
          e.style.zIndex = Math.round(g.y);
          paintPerson(g);
        }
      })),
      office.sel ? { k: 'ficha', make: () => h('div', { class: 'ficha', role: 'dialog' }), update: e => { e.setAttribute('aria-label', office.sel === 'estante' ? 'Biblioteca de skills' : 'Detalhe da pessoa'); paintCard(e, now); } } : null
    ], false);
  }

  // ----- the panel beside the building, one per tab -----
  function decisionItem(u) {
    const w = waitOf(u), freed = unlocks(data.us, u.chave).map(usLabel);
    const q = u.etapaAtual ? roleParts(u.etapaAtual.papel)[0] || null : null;
    const questions = questionsOf(u.perguntasTexto, clean);
    const advice = (questions.flatMap(x => x.match(/[^.?!]*\b(?:recomend|proposta)[^.]*\./gi) || [])[0] || '').trim();
    return {
      k: 'dec:' + u.chave, sig: [u.id, u.titulo, u.estado, u.espera, questions, freed, q], flash: true,
      make: () => h('li', { 'data-a': true },
        h('div', { class: 'dt' },
          q ? h('button', { type: 'button', 'data-f': 'quem', 'aria-label': 'Ver ' + personName(q) + ' no prédio', onclick: e => openCard(q, e.currentTarget) }, badge(q)) : null,
          h('div', null, h('a', { href: usHref(u.chave), 'data-f': 'link' }, h('strong', { text: usName(u.titulo) })),
            h('small', { text: (u.id || '') + (q ? ' · com ' + personName(q) + ', ' + cargoOf(q) : '') }))),
        h('div', { class: 'pils' }, w.action ? h('span', { class: 'pil c-ambar', text: 'ação sua' }) : null,
          u.perguntas ? h('span', { class: 'pil c-rosa', text: plural(u.perguntas, 'pergunta', 'perguntas') }) : null,
          freed.length ? h('span', { class: 'pil c-verde', text: 'destrava ' + freed.join(', ') }) : null),
        w.action ? h('p', { text: cap(pendingAction(u)) }) : null,
        questions.length === 1 ? h('p', { text: questions[0] }) : questions.length ? h('ol', null, questions.map(x => h('li', { text: x }))) : null,
        h('p', { class: 'mini' }, h('b', { text: 'Recomendação: ' }), advice || 'nenhuma escrita na US'),
        w.after ? h('p', { class: 'mudo mini', text: 'Mesmo respondida, ainda espera a ' + w.after + '.' }) : null)
    };
  }
  function decisionsItems(live) {
    const queue = ownerQueue(data.us);
    return [
      simpleHead('paral-cab', 'O que você decide', 'Primeiro, o que destrava mais'),
      queue.length ? { k: 'decs', make: () => h('ul', { class: 'decs', tabindex: '0', 'aria-label': 'Decisões que esperam você', 'data-c': 'decs' }), update: ul => sync(ul, queue.map(decisionItem), live) }
        : line('decs-nada', 'nada', 'mudo', 'Nada espera por você.'),
      line('paral-pe', 'pe', 'mudo mini', 'Só leitura: responda no chat.')
    ];
  }
  const pick = (k, label, options, value, set) => ({
    k, sig: options,
    make: () => h('select', { 'aria-label': label, 'data-f': k, onchange: e => { set(e.target.value); persist(); render(false); } }, options.map(([v, t]) => h('option', { value: v, text: t }))),
    update: el => { const v = options.some(o => o[0] === value) ? value : ''; if (el.value !== v) el.value = v; }
  });
  const toggles = (name, options, current, set) => h('div', { class: 'filtros', role: 'group', 'aria-label': name },
    options.map(([k, label]) => h('button', { type: 'button', 'data-f': 'f:' + k, 'aria-pressed': String(k === current), text: label, onclick: () => { set(k); persist(); render(false); } })));
  const usOptions = items => [['', 'Todas as US'], ...[...new Set(items.map(x => x.us).filter(Boolean))].sort().map(id => [id, id])];
  function timelineItems(items, now) {
    const at = offline ? actStamp : now;
    const list = offline ? items.map(x => x.estado === 'trabalhando' ? { ...x, estado: 'sem-sinal', sinal: new Date(actStamp).toISOString() } : x) : items;
    const hour = ui.office.jan === 60, chosen = items.some(x => x.us === ui.office.us) ? ui.office.us : '';
    const starts = list.map(x => Date.parse(x.inicio)).filter(Number.isFinite);
    const from = hour ? at - 3600000 : new Date(starts.length ? Math.min(...starts) : at - 3600000).setMinutes(0, 0, 0);
    const tl = timeline(list, at, from, chosen), span = Math.max(1, at - from), why = noActivity();
    const risk = riskOf(data, list);
    const step = Math.max(1, Math.ceil(span / 3600000 / 5)) * 3600000;
    const marks = [];
    if (hour) for (const m of [0, 20, 40, 60]) marks.push([m / 60 * 100, hm(from + m * 60000)]);
    else { for (let t = from; t < at - step / 2; t += step) marks.push([(t - from) / span * 100, hm(t)]); marks.push([100, hm(at)]); }
    const pills = [why ? why : tl.agora + ' agora', tl.ate ? 'até ' + tl.ate + ' ao mesmo tempo' : ''];
    const rows = tl.linhas.map(r => {
      const lanes = r.faixas.map(f => f.map(b => {
        const x = b.item, what = b.vivo ? (OFFICE_ACTS[x.acao] || OFFICE_ACTS.outra)[0] : x.estado === 'sem-sinal' ? 'sem sinal' : x.estado;
        const left = (b.ini - from) / span * 100, wide = (b.fim - b.ini) / span * 100;
        const full = what + (x.us ? ' · ' + x.us : '');
        return { left: +left.toFixed(1), wide: +Math.max(.6, wide).toFixed(1), vivo: b.vivo, color: b.vivo ? (OFFICE_ACTS[x.acao] || OFFICE_ACTS.outra)[3] : roleColor(x.papel),
          text: wide > 20 ? full : wide > 8 && x.us ? x.us : '', title: full + ', ' + hm(b.ini) + (b.vivo ? ' até agora' : ' às ' + hm(b.fim)) };
      }));
      return {
        k: 'fxr:' + r.papel, sig: lanes,
        make: () => h('div', { class: 'fx', 'data-a': true }, h('span', { class: 'pes' }, badge(r.papel), h('span', null, h('strong', { text: personName(r.papel) }), h('small', { text: cargoOf(r.papel) }))),
          h('div', { class: 'fxg' }, lanes.map(f => h('div', { class: 'fxt' }, f.map(b => {
            const bar = h('i', { class: 'c-' + b.color + (b.vivo ? ' correndo' : ''), title: b.title, text: b.text }, h('span', { class: 'so-leitor', text: ' ' + b.title }));
            bar.style.left = b.left + '%';
            bar.style.width = b.wide + '%';
            return bar;
          })))))
      };
    });
    return [
      simpleHead('paral-cab', 'Ao mesmo tempo', 'Barras na mesma altura do tempo são trabalho em paralelo',
        () => h('div', { class: 'minis' }, pills.map((t, i) => t ? h('span', { class: 'pil c-' + (i ? 'cinza' : 'verde'), text: t }) : null)), pills),
      { k: 'paral-filtros', make: () => h('div', { class: 'gbar g0' }), update: box => sync(box, [
        { k: 'jan', sig: hour, make: () => toggles('Janela de tempo', [[60, '1 hora'], [0, 'Hoje']], hour ? 60 : 0, v => { ui.office.jan = v; }) },
        pick('sel-us', 'Filtrar por US', usOptions(items), chosen, v => { ui.office.us = v; })
      ], false) },
      risk ? { k: 'risco', sig: risk, make: () => h('p', { class: 'aviso2 c-ambar' }, icon('alerta'), h('span', null, h('b', { text: 'As ' + risk[0] + ' e ' + risk[1] + ' declaram a mesma parte do código. ' }), 'Combine antes de juntar.')) } : null,
      rows.length ? { k: 'regua', sig: marks, make: () => h('div', { class: 'fx fxh', 'aria-hidden': 'true' }, h('span'), h('div', { class: 'fxt' }, marks.map(([left, t]) => { const e = h('span', { text: t }); e.style.left = left + '%'; return e; }))) }
        : line('fx-nada', why || 'nada', 'mudo', why ? activityNote(now).note || 'Sem conexão.' : 'Nada registrado nesta janela.'),
      ...rows,
      tl.semInicio ? line('sem-inicio', tl.semInicio, 'mudo mini', tl.semInicio + ' sem hora de início') : null,
      line('nota-turno', 'turno', 'mudo mini', 'Marvin mostra só o turno atual.'),
      line('nota-retomado', 'retomado', 'mudo mini', 'Agente chamado de novo conta do primeiro pedido ao último registro, com o tempo parado no meio.')
    ];
  }
  function togetherItems() {
    const parts = partsOf(data), files = list => [...new Set(list.filter(Boolean).map(f => f.split('/').pop()))].slice(0, 3).join(', ');
    const group = (k, title, sub, keys, cls, extra) => {
      if (!keys.length) return null;
      const cards = keys.map(key => { const u = data.us.find(x => x.chave === key); return { key, id: u.id, name: usName(u.titulo), color: epicColor(u), files: files([extra, ...(u.nucleo || [])]) }; });
      return { k, sig: [title, sub, cards], make: () => h('div', { class: 'gr' + (cls ? ' ' + cls : '') }, h('h3', { text: title }), h('p', { class: 'mudo mini', text: sub }),
        cards.map(c => h('a', { class: 'jt c-' + c.color, href: usHref(c.key), 'data-f': 'jt:' + c.key }, h('span', { class: 'id', text: c.id || '' }), h('strong', { text: c.name }), c.files ? h('small', { text: c.files }) : null))) };
    };
    return [
      simpleHead('paral-cab', 'O que pode andar junto', parts.titulo),
      { k: 'grs', make: () => h('div', { class: 'grs' }), update: box => sync(box, [
        ...parts.partes.map((p, i) => group('parte:' + i, 'Parte ' + (i + 1), p.divide.length ? 'também mexe em ' + files(p.divide) + ': combine antes' : p.us.length > 1 || parts.partes.length < 2 ? 'mesma parte do código: uma por vez' : 'pode andar com as outras partes', p.us, '', p.arquivo)),
        group('uma', 'Uma por vez', 'só mexe em arquivo que muitas US usam', parts.umaPorVez, 'esp2'),
        group('esperam', 'Esperam outra terminar', 'só depois da US de que dependem', parts.esperam, 'esp2'),
        group('sem', 'Não dá para saber', 'sem Código tocado', parts.semSaber, 'esp2')
      ], false) },
      line('fora', parts.fora, 'mudo mini', plural(parts.fora.pausada, 'pausada', 'pausadas') + ' e ' + plural(parts.fora.anotada, 'anotada', 'anotadas') + ' ficam fora desta conta.')
    ];
  }

  // ----- who is here -----
  function presenceItems(tab, rows, now) {
    const row = (k, p, text, pill, color) => ({
      k, sig: [text, pill, color],
      make: () => h('li', { 'data-a': true }, h('button', { type: 'button', 'data-f': 'li', onclick: e => openCard(p, e.currentTarget) },
        badge(p), h('span', { class: 'm' }, h('strong', null, personName(p), ' ', h('small', { class: 'cg', text: cargoOf(p) })), h('small', { text })), pill ? h('span', { class: 'pil c-' + color, text: pill }) : null))
    });
    const queue = ownerQueue(data.us).length;
    const note = activityNote(now);
    const list = [], idle = [];
    if (tab === 'agora') {
      for (const x of note.current) {
        const p = actLine(x, now), acts = OFFICE_ACTS[x.acao] || OFFICE_ACTS.outra, live = x.estado === 'trabalhando' && !offline;
        list.push(row('li:' + x.papel + '#' + x.n, x.papel, [p.state, x.us, p.time].filter(Boolean).join(' · '), live ? acts[0] : offline ? 'sem conexão' : 'sem sinal', live ? acts[3] : 'cinza'));
      }
      const busy = new Set(note.current.map(x => x.papel));
      if (!noActivity()) idle.push(...rows.filter(r => r.papel !== 'dono' && !busy.has(r.papel)).map(r => personName(r.papel)));
    } else {
      for (const r of rows) {
        if (r.papel === 'dono') continue;
        if (r.place !== 'mesa') { idle.push(personName(r.papel)); continue; }
        if (tab === 'voce') { list.push(row('li:' + r.papel, r.papel, 'Precisa de você · ' + r.us.join(', '), 'ver pedido', 'rosa')); continue; }
        // one line per US: the stage and the state belong to that US only
        for (const u of r.stages) {
          const paused = u.estado === 'pausada', raised = waitOf(u).own;
          const text = (paused ? 'Pausada na etapa ' : 'Etapa: ') + clean(u.etapaAtual.etapa) + ' · ' + usLabel(u);
          list.push(row('li:' + r.papel + '#' + u.chave, r.papel, text, raised ? 'ver pedido' : paused ? 'pausada' : 'etapa', raised ? 'rosa' : paused ? 'ambar' : 'cinza'));
        }
      }
    }
    list.push(row('li:dono', 'dono', queue ? 'Suas decisões · ' + queue + ' US' : 'Nada espera por você.', queue ? 'ver' : '', 'rosa'));
    return [
      simpleHead('pres-cab', 'Quem está aqui', 'Só o papel, a ação, a US e o tempo'),
      tab === 'agora' && note.note ? line('pres-nota', note.note, 'mudo', note.note) : null,
      { k: 'pres', make: () => h('ul', { class: 'pres', 'data-c': 'pres' }), update: ul => sync(ul, [
        ...list,
        idle.length ? { k: 'li-copa', sig: [tab, idle], make: () => h('li', { class: 'copa' }, h('span', { class: 'm' }, h('strong', { text: tab === 'agora' ? 'Sem atividade agora' : 'Na copa' }), h('small', { text: idle.join(', ') }))) } : null
      ], false) },
      tab === 'agora' ? line('pres-limite', note.limit, 'mudo mini', note.limit) : null
    ];
  }

  // ----- today: the records and the score -----
  function todayItems(items, now) {
    const tab = ui.office.aba === 'placar' ? 'placar' : 'ativ';
    // One element for both views, so the button just pressed keeps the focus.
    const head = {
      k: 'hoje-cab',
      make: () => h('div', { class: 'tcab' }, h('div', null, h('h2', { tabindex: '-1', text: 'Hoje' }), h('p')),
        h('div', { class: 'dir' }, toggles('O que ver de hoje', [['ativ', 'Atividade'], ['placar', 'Placar']], tab, v => { ui.office.aba = v; }))),
      update: el => {
        setText(el.querySelector('p'), tab === 'placar' ? 'Uma moeda por etapa feita no Time' : 'Dos registros deste projeto');
        for (const b of el.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.getAttribute('data-f') === 'f:' + tab));
      }
    };
    if (tab === 'placar') {
      const coins = coinsOf(data.us), list = [...coins].filter(([p]) => p !== 'dono').sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      const rivals = RIVALS.filter(([a, b]) => coins.get(a) && coins.get(b));
      return [
        head,
        list.length ? { k: 'plac', sig: list, make: () => h('ol', { class: 'plac c-azul' }, list.map(([p, n]) => h('li', null, h('button', { type: 'button', 'data-f': 'pl:' + p, onclick: e => openCard(p, e.currentTarget) },
          face(p), h('span', null, h('strong', { text: personName(p) }), ' ', h('small', { text: cargoOf(p) }), fill(100 * n / list[0][1])), moneyOf(n))))) }
          : line('plac-nada', 'nada', 'mudo', 'Nenhuma etapa concluída ainda.'),
        rivals.length ? { k: 'rivais', sig: rivals.map(([a, b]) => [a, coins.get(a), b, coins.get(b)]), make: () => h('div', null, h('h3', { class: 'h3d', text: 'Brincadeira' }),
          h('ul', { class: 'rivs' }, rivals.map(([a, b, why]) => h('li', null, h('span', { class: coins.get(a) >= coins.get(b) ? 'ga' : '', text: personName(a) }), h('b', { text: coins.get(a) + ' × ' + coins.get(b) }),
            h('span', { class: coins.get(b) >= coins.get(a) ? 'ga' : '', text: personName(b) }), h('small', { text: why }))))) } : null
      ];
    }
    const roles = [...new Set(items.map(x => x.papel))];
    const who = roles.includes(ui.office.quem) ? ui.office.quem : '', chosen = items.some(x => x.us === ui.office.us) ? ui.office.us : '';
    const shown = items.filter(x => (!who || x.papel === who) && (!chosen || x.us === chosen));
    const timeOf = x => Date.parse(x.inicio || x.fim || x.sinal) || 0;
    const groups = new Map();
    for (const x of shown.slice().sort((a, b) => timeOf(b) - timeOf(a))) { const k = x.us || ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
    const ordered = [...groups].sort((a, b) => (a[0] === '') - (b[0] === '') || timeOf(b[1][0]) - timeOf(a[1][0]));
    const why = noActivity();
    const lines = list => list.map(x => {
      const p = actLine(x, now), acts = x.estado === 'trabalhando' || x.estado === 'sem-sinal' ? OFFICE_ACTS[x.acao] || OFFICE_ACTS.outra : null;
      const start = Date.parse(x.inicio), end = x.fim ? Date.parse(x.fim) : x.sinal ? Date.parse(x.sinal) : offline ? actStamp : now;
      return { n: x.n, at: timeOf(x) ? hm(timeOf(x)) : '–', papel: x.papel, icon: acts ? acts[2] : '', state: p.state, dur: Number.isFinite(start) ? spent(end - start) : '–' };
    });
    return [
      head,
      items.length ? { k: 'hoje-filtros', make: () => h('div', { class: 'gbar g0' }), update: box => sync(box, [
        pick('sel-quem', 'Filtrar por pessoa', [['', 'Todo mundo'], ...roles.map(p => [p, personName(p) + ' (' + cargoOf(p) + ')'])], who, v => { ui.office.quem = v; }),
        pick('sel-us2', 'Filtrar por US', usOptions(items), chosen, v => { ui.office.us = v; })
      ], false) } : null,
      why && why !== 'sem conexão' || !items.length ? line('hist-nota', why || 'nada', 'mudo', activityNote(now).note || 'Nada registrado hoje.') : null,
      offline ? line('hist-off', actAt, 'mudo mini', 'Sem conexão: atividade das ' + actAt) : null,
      ordered.length ? { k: 'hist', make: () => h('div', { class: 'hist2', tabindex: '0', role: 'region', 'aria-label': 'Atividade de hoje', 'data-c': 'hist' }), update: box => sync(box, ordered.map(([id, list]) => {
        const u = usById(id), rows = lines(list);
        return { k: 'hg:' + id, sig: [u && [u.chave, u.titulo], id, rows], make: () => h('section', { class: 'hgr', 'data-a': true },
          h('div', { class: 'hgt' }, u ? h('a', { href: usHref(u.chave), 'data-f': 'hg' }, h('strong', { text: usName(u.titulo) }), h('small', { text: id })) : h('strong', { text: id || 'Sem US' })),
          h('ul', null, rows.map(r => h('li', null, h('time', { text: r.at }), face(r.papel), h('span', { class: 'hq' }, h('strong', { text: personName(r.papel) }), ' ', h('small', { text: cargoOf(r.papel) })),
            h('span', { class: 'ha' }, r.icon ? h('i', { 'aria-hidden': 'true', text: r.icon }) : null, r.state), h('span', { class: 'hd', text: r.dur }))))) };
      }), false) } : items.length ? line('hist-vazio', 'filtro', 'mudo', 'Nada registrado com esse filtro.') : null,
      act && act.cortados > 0 ? line('hist-corte', act.cortados, 'mudo mini', 'Mostrando os 50 mais recentes de hoje.') : null
    ];
  }

  function viewOffice(live, fresh) {
    const tab = route.key, now = Date.now(), items = officeItems();
    const cast = castOf(data, items, office.cast);
    office.cast = cast.roles;
    const everyone = cast.roles.concat(cast.rest);
    const rows = officeRows(tab, data, { itens: items }, everyone, now, offline);
    const why = noActivity();
    const idle = officeRows('agora', data, { itens: items }, everyone, now, false).filter(r => r.papel !== 'dono' && r.place === 'copa').length;
    const numbers = [['verde', 'play', 'Trabalhando agora', why ? null : items.filter(x => x.estado === 'trabalhando').length],
      ['rosa', 'voce', 'Esperando você', ownerQueue(data.us).length], ['cinza', 'pausa', 'Sem atividade agora', why ? null : idle]];
    const panel = () => tab === 'agora' ? timelineItems(items, now) : tab === 'parou' ? togetherItems() : decisionsItems(live);
    sync(main, [{ k: 'escritorio', make: () => h('section', { class: 'escritorio' }), update: el => sync(el, [
      { k: 'tit', sig: [data.projeto, numbers, why], make: () => h('header', { class: 'tit' },
        h('div', null, h('p', { class: 'olho', text: 'Escritório' }), h('h1', { tabindex: '-1', 'data-f': 'titulo' }, 'O escritório do ', h('em', { text: data.projeto }))),
        h('div', { class: 'dir minis' }, numbers.map(([color, ic, label, n]) => h('div', { class: 'mini2 c-' + color }, h('span', { class: 'ico' }, icon(ic)),
          h('span', null, label, h('b', null, n === null ? '–' : String(n), n === null ? h('small', { text: ' ' + why }) : null)))))) },
      { k: 'par2', make: () => h('div', { class: 'par2' }), update: box => {
        box.classList.toggle('lado2', tab === 'voce');
        sync(box, [
          { k: 'predio', make: makeBuilding, update: b => paintBuilding(b, tab, rows, items, cast, now, fresh) },
          { k: 'painel:' + tab, make: () => h('section', { class: 'cartao paral' }), update: p => sync(p, panel(), live) }
        ], false);
      } },
      { k: 'escd', make: () => h('div', { class: 'dois escd' }), update: box => sync(box, [
        { k: 'presenca', make: () => h('section', { class: 'cartao' }), update: p => sync(p, presenceItems(tab, rows, now), false) },
        { k: 'hoje', make: () => h('section', { class: 'cartao' }), update: p => sync(p, todayItems(items, now), false) }
      ], false) },
      { k: 'credito', make: () => h('p', { class: 'nota-c' }, 'Personagens e móveis do ', h('a', { href: SOURCE, target: '_blank', rel: 'noopener', 'data-f': 'credito', text: 'Habblaud' }), ', de Márcio Junior, licença MIT.') }
    ], false) }], false);
    if (calm.matches) { officeStop(); drawOffice(null); } else { drawOffice(performance.now()); officeStart(); }
    declutter();
  }
  // A new answer of the records, or the 30 s clock: the screen is patched in place.
  function updateOffice(fresh) {
    const anchors = anchorList(), focus = focusMark();
    viewOffice(false, fresh);
    renderDrawer();
    restoreFocus(focus);
    restoreAnchor(anchors);
  }

  // ---------- context, team and AIs (US-151) ----------
  // What a screen asks for besides the state, only while it is open.
  const NEEDS = { equipe: ['custos'], ias: ['ias', 'custos'], custos: ['custos', 'roadmap'], roadmap: ['roadmap'] };
  const extra = { ias: { data: null, seq: 0, error: false }, custos: { data: null, seq: 0, error: false }, roadmap: { data: null, seq: 0, error: false } };
  async function loadExtra(name) {
    const x = extra[name], seq = ++x.seq;
    try {
      const r = await fetch('/api/' + name, { cache: 'no-store' });
      const body = await r.json();
      if (seq !== x.seq) return;
      if (!r.ok) throw new Error('erro');
      x.data = body; x.error = false;
    } catch (e) {
      if (seq !== x.seq || (e instanceof TypeError && x.data)) return;   // no connection: what is on screen stays
      x.error = true;
    }
    if (data) render(true);
  }
  const loadNeeds = () => (NEEDS[route.view] || []).forEach(loadExtra);
  const spendData = () => extra.custos.data && extra.custos.data.situacao === 'ok' ? extra.custos.data : null;

  // ----- context -----
  const HINTS = [[/GLOBAL/, 'Vale para todos os seus projetos. Regra que este não usa é o corte mais barato.'], [/^AGENTS/, 'Regra de um assunto pode morar no arquivo daquele assunto.'],
    [/onde_paramos/, 'Só ponteiros; o resto mora na US.'], [/project/, 'Uma linha por agente e por skill. Cargo que só nasce na atividade sai daqui.'], [/^CLAUDE/, 'Só o que é da ferramenta.']];
  const contextName = n => n.replace('(from the project, ', '(do projeto, ').replace('(from the ECC, ', '(do ECC, ').replace(' 1 files)', ' 1 arquivo)').replace(' files)', ' arquivos)')
    .replace('descriptions', '(descrições)').replace('memory index', 'índice').replace('always-on', 'sempre').replace('path-scoped not counted', 'por caminho, fora da conta');
  const decimal = v => v.toLocaleString('pt-BR');
  const ringlet = (pct, color) => h('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }, arc(40, 13, 0, 1, 'var(--track)'), pct > 0 ? arc(40, 13, 0, Math.min(1, pct / 100), 'var(--' + color + ')', 'round') : null);
  function contextCard(c, lines) {
    if (!lines.length) return h('section', { class: 'cartao ctx' }, h('p', { class: 'mudo', text: 'Nenhum arquivo de contexto encontrado.' }));
    const pct = contextPct(c), over = c.total > c.teto;
    return h('section', { class: 'cartao ctx' },
      h('div', { class: 'ctxt' }, h('div', { class: 'don' }, ringlet(pct, over ? 'erro' : pct > 85 ? 'ambar' : 'verde'), h('div', null, h('b', { text: pct + '%' }), h('span', { text: 'do teto' }))),
        h('div', null, h('h2', { text: decimal(c.total) + ' de ' + decimal(c.teto) + ' tokens' }),
          h('p', { class: 'mudo', text: over ? 'Passou do teto: corte antes de crescer.' : 'Sobram ' + decimal(c.teto - c.total) + ' tokens. Acima de 85% o anel fica laranja; acima do teto, vermelho.' }))),
      h('ul', { class: 'lm' }, lines.map((l, i) => {
        const hint = HINTS.find(([re]) => re.test(l.nome));
        return h('li', { class: i ? 'c-azul' : 'c-ambar' }, h('div', null,
          h('div', { class: 'l' }, h('strong', { text: contextName(l.nome) }), h('span', null, h('b', { text: decimal(l.tk) }), ' ' + Math.round(100 * l.tk / (c.total || 1)) + '%')),
          fill(100 * l.tk / (lines[0].tk || 1)), hint ? h('small', { text: hint[1] }) : null));
      })));
  }
  function viewContext(live) {
    const c = data.contexto, lines = c ? [...c.linhas].sort((a, b) => b.tk - a.tk) : [];
    wide('contexto', [
      pageHead('tit', 'Contexto fixo', 'O que o Claude lê', 'antes de você falar', 'Entra em toda sessão deste projeto, antes da primeira palavra.'),
      { k: 'ctx', sig: [c && c.total, c && c.teto, lines], make: () => contextCard(c, lines) }
    ], live);
  }

  // ----- team -----
  const DEGREES = { achar: ['Achar', 'localiza, sem decidir', 'ceu'], fazer: ['Fazer', 'constrói e verifica', 'azul'], julgar: ['Julgar', 'decide e lê o diff', 'roxo'] };
  const SOLID = ['dono', 'sessão principal', 'po', 'tl', 'scout'];   // in every project; the others come when the activity asks
  // area, title, what it does, colour, order
  const WINGS = [['comando', 'Decidem', 'o quê e como', 'roxo', ['po', 'tl']], ['oficina', 'Oficina', 'constrói', 'azul', ['dev-back', 'dev-front', 'design', 'dba', 'infra']],
    ['lab', 'Laboratório', 'confere', 'petro', ['scout', 'qa', 'sec', 'tdd-guide']]];
  const ORIGINS = { marvin: ['base do Marvin', 'azul'], projeto: ['deste projeto', 'verde'], local: ['só nesta máquina', 'cinza'] };
  const AI_NAMES = { claude: ['Claude Code', 'C', 'ambar'], codex: ['Codex', 'X', 'verde'], gemini: ['Gemini', 'G', 'ceu'], opencode: ['OpenCode', 'O'], minimax: ['MiniMax', 'M'],
    deepseek: ['DeepSeek', 'D'], grok: ['Grok', 'K'], jev: ['Jev', 'J'], other: ['Outra ferramenta', '?'], outro: ['Outra ferramenta', '?'] };
  const aiName = id => Object.hasOwn(AI_NAMES, id) ? AI_NAMES[id][0] : id;
  const aiLetter = id => Object.hasOwn(AI_NAMES, id) ? AI_NAMES[id][1] : String(id).charAt(0).toUpperCase();
  const aiColor = id => Object.hasOwn(AI_NAMES, id) && AI_NAMES[id][2] || 'cinza';
  // The letter of who occupies: full for the father, outlined (`vaz`) for a helper.
  const lp = (id, more) => h('span', { class: ['lp', id === 'claude' ? '' : id === 'codex' || id === 'gemini' ? id : 'opencode', more].filter(Boolean).join(' '), title: aiName(id), text: aiLetter(id) });
  const modelBadge = model => h('span', { class: 'cracha' }, lp('claude'), model);
  function effortDots(effort) {
    const n = EFFORTS.indexOf(effort) + 1;
    return n ? h('span', { class: 'esfq', role: 'img', 'aria-label': 'esforço ' + effort + ', ' + n + ' de 5', title: 'Esforço ' + effort }, EFFORTS.map((_, i) => h('i', { class: i < n ? 'on' : null })))
      : h('span', { class: 'esfq' });
  }
  const square = color => h('i', { class: 'qd c-' + color });
  function teamCards(team, roles) {
    const ahead = stagesAhead(data.us), load = loadOf(data.us, 'falta');
    const open = new Set(ahead.map(s => s.chave)).size, paused = ahead.filter(s => s.estado === 'pausada').length;
    const mine = load.get('dono') || [], ids = [...new Set(mine.map(s => s.id).filter(Boolean))];
    const bars = [...load.values()].map(x => x.length).sort((a, b) => a - b).slice(-7);
    const skills = team.skills, total = skills.itens.length + skills.cortados;
    const base = skills.itens.filter(s => s.origem === 'marvin' && !team.locais.skills.includes(s.nome)).length;
    const own = roles.filter(p => team.agentes.includes(p)).length, faces = ['tl', 'po', 'qa'].filter(p => roles.includes(p));
    const card = (color, ic, label, value, unit, foot, corner) => h('div', { class: 'tcard c-' + color }, h('span', { class: 'ico' }, icon(ic)),
      corner && corner.length ? h('div', { class: 'canto' }, corner.map(badge)) : null,
      h('span', { text: label }), h('b', null, String(value), unit ? h('small', { text: ' ' + unit }) : null), h('p', { text: foot }));
    return {
      k: 'cartoes', sig: [ahead.length, open, paused, bars, total, base, roles.length, own, faces, mine.length, ids],
      make: () => h('section', { class: 'tcards', 'aria-label': 'Resumo' },
        h('div', { class: 'tcard cheio' }, h('span', { text: 'Etapas pela frente' }), h('b', { text: String(ahead.length) }),
          h('p', null, h('em', { text: 'em ' + open + ' US ' + (open === 1 ? 'aberta' : 'abertas') }), paused ? ' ' + paused + (paused === 1 ? ' delas pausada' : ' delas pausadas') : null),
          h('div', { class: 'mb', 'aria-hidden': 'true' }, bars.map(n => { const i = h('i'); i.style.height = 100 * n / bars[bars.length - 1] + '%'; return i; }))),
        card('azul', 'quadro', 'Skills', total, '', base === 1 ? '1 é base do Marvin' : base + ' são base do Marvin'),
        card('roxo', 'voce', 'Papéis', roles.length, '', own + ' com agente próprio', faces),
        card('rosa', 'pausa', 'Só você pode fazer', mine.length, mine.length === 1 ? 'etapa' : 'etapas', ids.join(', ') || 'nenhuma', ['dono']))
    };
  }
  function personCard(p, big, team) {
    const owner = p === 'dono', card = owner ? null : roleCard(p, team);
    const sub = cargoOf(p) + (card && card.degrau ? ' · ' + DEGREES[card.degrau][0].toLowerCase() : '');
    const inner = [face(p, big ? ' g' : ''), h('span', { class: 'ot' }, h('strong', { text: personName(p) }), h('small', { text: sub }),
      big ? h('small', { text: owner ? 'decide e aprova' : 'divide o trabalho e chama os outros' }) : null,
      card && (card.esforco || card.modelo) ? h('span', { class: 'ob' }, effortDots(card.esforco), card.modelo ? modelBadge(card.modelo) : null) : null)];
    const cls = 'op' + (big ? ' g' : '') + (SOLID.includes(p) ? '' : ' vez');
    return owner ? h('a', { class: cls, href: '#/voce', 'data-f': 'op:' + p }, ...inner)
      : h('button', { type: 'button', class: cls, 'data-f': 'op:' + p, onclick: e => openDrawer('pessoa', p, e.currentTarget) }, ...inner);
  }
  function callsText(c, roles) {
    const total = c ? c.principal + c.equipe : 0;
    const said = !total ? 'Quem chama os outros é o Marvin.'
      : c.equipe ? 'Das ' + total + ' chamadas medidas, ' + c.principal + (c.principal === 1 ? ' saiu do Marvin.' : ' saíram do Marvin.')
      : total === 1 ? 'Na única chamada medida, ela saiu do Marvin.' : 'Nas ' + total + ' chamadas medidas, todas saíram do Marvin.';
    return roles.includes('po') && roles.includes('tl') ? said + ' O ' + NM_P.po + ' e a ' + NM_P.tl + ' decidem, mas não mandam nos outros.' : said;
  }
  function orgItem(team, roles) {
    const none = !team.papeis.length && !team.agentes.length, local = team.locais.agentes;
    const calls = spendData() ? spendData().chamadas : null;
    const rest = roles.filter(p => p !== 'dono' && p !== 'sessão principal');
    const wings = WINGS.map(([area, title, sub, color, order]) => {
      const at = p => order.includes(p) ? order.indexOf(p) : order.length;
      return { title, sub, color, roles: rest.filter(p => areaDe(p) === area).sort((a, b) => at(a) - at(b) || a.localeCompare(b)) };
    });
    return {
      k: 'org', sig: [none, wings, ['sessão principal', ...rest].map(p => roleCard(p, team)), local, calls],
      make: () => h('section', { class: 'cartao orgc' },
        h('div', { class: 'tcab' }, h('div', null, h('h2', { text: 'Quem chama quem' }), h('p', { text: 'A linha desce de quem chama para quem faz. Clique numa pessoa para ver do que ela cuida' })),
          h('div', { class: 'legc' }, h('span', null, h('i', { class: 'lf' }), 'fixo em todo projeto'), h('span', null, h('i', { class: 'lf vez' }), 'entra quando a atividade pede'),
            h('a', { class: 'cracha', href: '#/ias', 'data-f': 'ocupa' }, lp('claude'), 'ponto de partida'))),
        none ? h('p', { class: 'mudo' }, 'Sem glossário da equipe: falta ', h('code', { class: 'mono', text: 'Contexto/Equipe.md' }), '.') : h('div', { class: 'arv' },
          personCard('dono', true, team), personCard('sessão principal', true, team),
          h('div', { class: 'alas' }, wings.map(w => h('div', { class: 'ala' }, h('p', { class: 'rt' }, square(w.color), h('b', { text: w.title }), ' ' + w.sub),
            h('div', { class: 'rg' }, w.roles.length ? w.roles.map(p => personCard(p, false, team)) : h('span', { class: 'mudo mini', text: 'nenhum cargo aqui' })))))),
        none ? null : h('p', { class: 'mudo mini', text: callsText(calls, roles) }),
        local.length ? h('p', { class: 'mudo mini', text: 'Mais ' + local.length + ' só nesta máquina: ' + local.join(', ') + '.' }) : null)
    };
  }
  // One row of the load card: the bar split by epic and, open, what the role does and which stages wait for it.
  function loadRow(p, stages, team, ruler, modo) {
    const open = ui.team.ab === p, card = p === 'dono' ? null : roleCard(p, team), def = team.papeis.find(x => x.papel === p);
    const parts = [...data.epicos.map((e, i) => [e.chave, usName(e.titulo), EPIC_COLORS[i % EPIC_COLORS.length]]), [null, 'Sem épico', 'cinza']]
      .map(([key, name, color]) => [name, color, stages.filter(s => (data.epicos.some(e => e.chave === s.epico) ? s.epico : null) === key).length]).filter(x => x[2]);
    const about = def ? [['Cuida de', def.cuida], ['Entra quando', def.quando], ['Não faz', def.naoFaz]].filter(x => x[1]) : [];
    const n = stages.length, uses = new Set(stages.map(s => s.chave)).size;
    return {
      k: 'li:' + p, sig: [n, uses, parts, ruler.end, modo, card, open, open ? [about, stages] : null],
      make: () => h('li', { 'data-a': true },
        h('button', { type: 'button', class: 'cl', 'data-f': 'linha', 'aria-expanded': String(open), onclick: () => { ui.team.ab = open ? null : p; persist(); render(false); } },
          h('span', { class: 'pes' }, badge(p), h('span', null, h('strong', { text: p === 'dono' ? 'você (dono)' : p }),
            p === 'dono' ? h('small', { text: 'decide e aprova' }) : card.degrau ? h('small', null, h('i', { class: 'ponto c-' + DEGREES[card.degrau][2] }), DEGREES[card.degrau][0]) : null)),
          card ? effortDots(card.esforco) : h('span', { class: 'esfq' }),
          h('span', { class: 'trk' }, parts.map(([name, color, k]) => { const i = h('i', { class: 'c-' + color, title: name + ': ' + plural(k, 'etapa', 'etapas') }); i.style.width = 100 * k / ruler.end + '%'; return i; })),
          h('span', { class: 'num' }, h('b', { text: String(n) }), h('small', { text: n ? 'em ' + uses + ' US' : modo === 'falta' ? 'livre' : 'nenhuma' }))),
        open ? h('div', { class: 'abre2' }, about.length ? h('dl', null, about.map(([label, text]) => h('div', null, h('dt', { text: label }), h('dd', { text: cap(text) })))) : null,
          modo === 'falta' && n ? h('ul', { class: 'etl' }, stages.map(s => h('li', null, h('a', { href: usHref(s.chave), 'data-f': 'e:' + s.chave + ':' + s.n + ':' + s.etapa },
            h('span', { class: 'id', text: s.id || '' }), ' ' + cap(clean(s.etapa).replace(/^\d+\s+/, '')))))) : null) : null)
    };
  }
  function loadItem(team, roles) {
    const modo = ui.team.modo === 'feito' ? 'feito' : 'falta', load = loadOf(data.us, modo);
    const count = p => (load.get(p) || []).length;
    const all = [...new Set([...roles, ...load.keys()])].sort((a, b) => count(b) - count(a));
    const ruler = rulerOf(Math.max(0, ...all.map(count)));
    const stages = [...new Set([...load.values()].flat())];
    const epics = data.epicos.map((e, i) => [e.chave, usName(e.titulo), EPIC_COLORS[i % EPIC_COLORS.length]]).filter(([key]) => stages.some(s => s.epico === key));
    if (stages.some(s => !data.epicos.some(e => e.chave === s.epico))) epics.push([null, 'Sem épico', 'cinza']);
    const shared = stages.some(s => s.papeis.length > 1);
    const without = data.us.filter(u => (modo === 'feito' ? u.estado === 'concluida' : isOpen(u)) && !(u.etapas || []).length).length;
    return {
      k: 'carga',
      make: () => h('section', { class: 'cartao carga', 'data-a': true }),
      update: el => sync(el, [
        simpleHead('carga-head', 'Carga', modo === 'falta' ? 'Etapas que faltam, por papel e épico' : 'Etapas das US concluídas, por papel e épico',
          () => h('div', { class: 'filtros' }, [['falta', 'O que falta'], ['feito', 'Já feito']].map(([k, label]) => h('button', { type: 'button', 'data-f': 'modo-' + k, 'aria-pressed': String(modo === k), text: label,
            onclick: () => { ui.team.modo = k; ui.team.ab = null; persist(); render(false); } }))), modo),
        { k: 'carga-legenda', sig: epics, make: () => h('div', { class: 'legc' }, epics.map(([, name, color]) => h('span', { class: 'c-' + color }, h('i', { class: 'qd' }), name))) },
        all.length ? { k: 'carga-regua', sig: ruler, make: () => h('div', { class: 'cl clh', 'aria-hidden': 'true' }, h('span'), h('span', { text: 'esforço' }),
          h('span', { class: 'reg' }, Array.from({ length: ruler.end / ruler.step + 1 }, (_, i) => { const mark = h('i', { text: String(i * ruler.step) }); mark.style.left = 100 * i * ruler.step / ruler.end + '%'; return mark; })),
          h('span')) } : line('carga-vazia', 'vazia', 'mudo', 'Nenhum papel nem etapa para mostrar.'),
        { k: 'carga-linhas', make: () => h('ul'), update: ul => sync(ul, all.map(p => loadRow(p, load.get(p) || [], team, ruler, modo)), false) },
        shared ? line('carga-dois', 'dois', 'mudo mini', 'Etapa de dois papéis conta para os dois.') : null,
        without ? line('carga-sem', without, 'mudo mini', without === 1 ? '1 US sem Time não entra.' : without + ' US sem Time não entram.') : null
      ], false)
    };
  }
  function skillsItem(team) {
    const skills = team.skills, costs = extra.custos.data, spend = spendData();
    const counting = costs ? costs.situacao === 'calculando' : !extra.custos.error;
    const cards = skills.itens.map(s => ({ s, origin: team.locais.skills.includes(s.nome) ? 'local' : s.origem, n: spend ? Object.hasOwn(spend.uso, s.nome) ? spend.uso[s.nome] : 0 : null }))
      .sort((a, b) => (b.n || 0) - (a.n || 0));
    const max = Math.max(1, ...cards.map(c => c.n || 0));
    const own = team.agentes.filter(a => !team.locais.agentes.includes(a));
    const unused = own.length > 0 && !team.fichas.some(f => f.skill && own.includes(f.nome));
    return {
      k: 'skills', sig: [cards, counting, skills.cortados, unused, team.ecc],
      make: () => h('section', { class: 'cartao' },
        h('div', { class: 'tcab' }, h('div', null, h('h2', { text: 'Skills' }), h('p', { text: 'O passo a passo que se repete. Uma skill é um procedimento, não uma pessoa' })),
          h('div', { class: 'legc' }, Object.entries(ORIGINS).map(([key, [label, color]]) => {
            const n = cards.filter(c => c.origin === key).length;
            return n ? h('span', { class: 'c-' + color }, h('i', { class: 'qd' }), label + ' (' + n + ')') : null;
          }))),
        cards.length ? h('ul', { class: 'skis' }, cards.map(({ s, origin, n }) => {
          const bar = h('i');
          bar.style.width = 100 * (n || 0) / max + '%';
          return h('li', { class: 'c-' + ORIGINS[origin][1] },
            h('strong', null, h('button', { type: 'button', class: 'skb', 'data-f': 'sk:' + s.tipo + ':' + s.nome, text: skillName(s), onclick: e => openDrawer('skill', s.tipo + ':' + s.nome, e.currentTarget) })),
            h('p', { text: s.descricao || 'Sem descrição.' }),
            n === null ? null : h('span', { class: 'trk' }, bar),
            h('div', { class: 'sp' }, h('span', { class: 'pil c-' + ORIGINS[origin][1], text: ORIGINS[origin][0] }),
              n !== null ? h('small', { text: n ? 'usada ' + plural(n, 'vez', 'vezes') : 'sem uso registrado' }) : counting ? h('small', { text: 'contando…' }) : null));
        })) : h('p', { class: 'mudo', text: 'Este projeto não tem skills.' }),
        skills.cortados ? h('p', { class: 'mudo mini', text: 'e mais ' + skills.cortados }) : null,
        unused ? h('p', { class: 'aviso2 c-ambar' }, h('span', { class: 'ico' }, icon('alerta')), h('span', null, h('b', { text: 'A equipe ainda não usa skill. ' }),
          'Só você e o Marvin chamam: nenhum agente tem a ferramenta Skill.' + (team.ecc ? ' O catálogo do ECC tem ' + team.ecc + ' para servir de inspiração.' : ''))) : null)
    };
  }
  function viewTeam(live) {
    const team = data.equipe, roles = roster(team);
    wide('equipe', [
      pageHead('tit', 'Equipe', 'Quem faz', 'o quê', 'Os cargos, quem chama quem e o que cada um tem pela frente. A IA que ocupa cada cargo é trocável.'),
      teamCards(team, roles), orgItem(team, roles), loadItem(team, roles), skillsItem(team)
    ], live);
  }

  // ----- AIs -----
  const ACCESS = { subscription: 'assinatura', api: 'API', local: 'local', unknown: 'acesso não informado' };
  const CONFIGURED = { yes: 'configurada', no: 'não configurada', unknown: 'configuração não informada' };
  const SITUATIONS = { uso: ['em uso', 'verde'], mapa: ['no mapa, sem teste', 'cinza'], lista: ['listada, sem medição', 'ambar'] };
  const GOOD_AT = { Opus: 'julgar, planejar, ler diff', Sonnet: 'implementar e verificar', Haiku: 'achar arquivo e trecho' };
  // Where each model sits on the orbit (only drawing): the known ones, then a fixed sum.
  const ORBIT = { Opus: 178, Sonnet: 318, Haiku: 62, Fable: 8, 'GPT-6.1 Sol': 118, 'GPT-6 Luna': 218, 'GPT-6 Astra': 264, 'Gemini 4 Argon': 330, 'Gemini 3.8 Flash': 160 };
  const RINGS = { uso: [24, 20], mapa: [36, 30], lista: [45, 38] };
  let aiPick = null;   // the column lit on the matrix, when the user picks one
  function modelName(slug) {
    const s = String(slug), words = t => t.split('-').filter(Boolean).map(cap).join(' ');
    const gpt = /^gpt-([\d.]+)(?:-(.*))?$/i.exec(s);
    return gpt ? 'GPT-' + gpt[1] + (gpt[2] ? ' ' + words(gpt[2]) : '') : words(s);
  }
  function fatherItem(ai) {
    const father = ai.pai, declared = new Map(ai.provedores.map(p => [p.id, p]));
    const rows = ai.auxiliares.length ? ai.auxiliares.map(a => ({ id: a.provedor, name: a.nome, cable: a.comando, role: a.papel, status: a.situacao }))
      : ai.provedores.filter(p => p.id !== father).map(p => ({ id: p.id, name: aiName(p.id), cable: '', role: '', status: '' }));
    return {
      k: 'pai', sig: [father, rows, ai.provedores],
      make: () => h('section', { class: 'cartao pai' },
        h('div', { class: 'tcab' }, h('div', null, h('h2', { text: 'O pai e os auxiliares' }), h('p', { text: 'O pai é a ferramenta em que você abre a sessão. Ele chama os auxiliares, e eles devolvem a ele' })),
          father ? h('div', { class: 'dir' }, h('span', { class: 'pil c-cinza', text: 'declarado nesta máquina' })) : null),
        h('div', { class: 'elo' },
          h('div', { class: 'elv' }, face('dono', ' g'), h('strong', { text: 'Você' }), h('small', { text: 'abre a sessão' })),
          h('span', { class: 'ell', 'aria-hidden': 'true' }),
          h('div', { class: 'elp' }, father ? lp(father, 'xl') : h('span', { class: 'lp opencode xl', 'aria-hidden': 'true', text: '?' }),
            h('div', null, h('small', { text: 'provedor pai' }), h('strong', { text: father ? aiName(father) : 'não informado' }),
              father ? h('p', { text: 'Marvin e a equipe trabalham aqui dentro' }) : h('p', null, 'Declare com ', h('code', { class: 'mono', text: 'marvin --executor=<ferramenta>' })))),
          rows.length ? h('ul', { class: 'ela' }, rows.map(r => {
            const color = auxColor(r.status), mine = declared.get(r.id);
            return h('li', { class: color === 'cinza' ? 'off' : null }, h('span', { class: 'elc', text: r.cable }),
              h('div', { class: 'elx' }, lp(r.id, 'vaz'),
                h('div', null, h('strong', { text: r.name }), r.role ? h('p', { text: r.role }) : null,
                  mine ? h('p', { class: 'mini', text: 'nesta máquina: ' + ACCESS[mine.acesso] + ', ' + CONFIGURED[mine.configurado] + ', uso não confirmado' }) : null),
                r.status ? h('span', { class: 'pil c-' + color, text: r.status }) : null));
          })) : h('p', { class: 'mudo', text: 'Nenhum auxiliar anotado no guia de IA nem declarado nesta máquina.' })),
        h('p', { class: 'mudo mini', text: 'Um auxiliar nunca fala com outro. Letra cheia é o pai; letra só com contorno é auxiliar. É a mesma letra que aparece no Escritório.' }))
    };
  }
  function matrixItem(team, ai, use) {
    const base = ai.pai || 'claude', degrees = Object.keys(DEGREES);
    const cols = [...new Set([base, ...(ai.matriz ? ai.matriz.colunas : []), ...ai.auxiliares.map(a => a.provedor), ...ai.provedores.map(p => p.id)])].slice(0, 4);
    // cells[column][degree] = [model, what is known about it]
    const cells = cols.map(k => degrees.map(d => {
      const written = ai.matriz && ai.matriz.linhas.find(l => l.degrau === d);
      let model = written && Object.hasOwn(written.modelos, k) ? written.modelos[k] : '';
      if (!model && k === 'claude') model = [...new Set(team.papeis.map(x => familyOf(x.partida)).filter(f => f && DEGREE_OF[f] === d))].join(' e ');
      return [model, !model ? '' : k === 'claude' && FAMILIES.some(f => model.includes(f) && use.families.has(f)) ? 'em uso' : 'a confirmar'];
    }));
    const filled = cols.filter((k, i) => cells[i].some(c => c[0]));
    const lit = filled.includes(aiPick) ? aiPick : base;
    const roles = degrees.map(d => roster(team).filter(p => p !== 'dono' && roleCard(p, team).degrau === d));
    const column = k => k === lit ? 'sel' : null;
    return {
      k: 'matriz', sig: [ai.pai, cols, cells, lit, roles],
      make: () => h('section', { class: 'cartao' },
        h('div', { class: 'tcab' }, h('div', null, h('h2', { text: 'A matriz' }), h('p', { text: 'O cargo pede um degrau. O provedor diz qual modelo ocupa. Trocou o pai, muda só a coluna' })),
          filled.length > 1 ? h('div', { class: 'dir' }, h('span', { class: 'mudo mini', text: 'E se o pai fosse' }), h('div', { class: 'filtros' }, filled.map(k =>
            h('button', { type: 'button', 'data-f': 'pai-' + k, 'aria-pressed': String(k === lit), text: aiName(k) + (k === ai.pai ? ' (hoje)' : ''), onclick: () => { aiPick = k; render(false); } })))) : null),
        lit !== base ? h('p', { class: 'mudo', text: 'Os cargos continuam iguais; muda quem ocupa. É o ponto de partida anotado no guia de IA, ainda a confirmar.' }) : null,
        h('div', { class: 'rolagem', tabindex: '0', role: 'region', 'aria-label': 'Matriz de degrau por provedor', 'data-f': 'rol-matriz' }, h('table', { class: 'tia mtx' },
          h('thead', null, h('tr', null, h('th', { scope: 'col', text: 'Degrau' }), h('th', { scope: 'col', text: 'Cargos que pedem' }),
            cols.map(k => h('th', { scope: 'col', class: column(k) }, lp(k, k === base ? '' : 'vaz'), ' ' + aiName(k), k === ai.pai ? h('small', { text: 'pai' }) : null)))),
          h('tbody', null, degrees.map((d, j) => h('tr', null, h('th', { scope: 'row' }, DEGREES[d][0], h('small', { text: DEGREES[d][1] })),
            h('td', null, h('div', { class: 'mcg' }, roles[j].map(p => h('span', null, personName(p), personName(p) === cargoOf(p) ? null : h('small', { text: cargoOf(p) }))))),
            cols.map((k, i) => h('td', { class: column(k) }, cells[i][j][0] ? h('b', { text: cells[i][j][0] }) : h('span', { class: 'mudo', text: 'sem mapa ainda' }),
              cells[i][j][1] ? h('small', { text: cells[i][j][1] }) : null)))))))  ,
        h('p', { class: 'mudo mini', text: 'As colunas não são equivalentes entre si: são o ponto de partida de cada provedor. O esforço vem do cargo e da etapa, não da marca.' }))
    };
  }
  // One row per Claude family and per other model of the map.
  function modelRows(ai, use, seen) {
    const helper = id => (ai.auxiliares.find(a => a.provedor === id) || {}).papel;
    const families = FAMILIES.map(f => {
      const mapped = ai.modelos.filter(m => familyOf(m.modelo) === f), mine = use.families.get(f), ran = !!mine || seen.includes(f);
      if (!ran && !mapped.length) return null;
      return { name: f, provider: 'claude', good: GOOD_AT[f] || (mapped[0] && mapped[0].bom) || helper('claude') || '–',
        status: ran ? 'uso' : mapped.every(m => m.medido) ? 'mapa' : 'lista', n: mine ? mine.etapas : 0,
        roles: mine ? [...mine.papeis].sort((a, b) => b[1] - a[1]).map(x => x[0]) : [] };
    }).filter(Boolean);
    const others = ai.modelos.filter((m, i) => !familyOf(m.modelo) && ai.modelos.findIndex(x => x.modelo === m.modelo) === i)
      .map(m => ({ name: modelName(m.modelo), provider: m.provedor, good: m.bom || helper(m.provedor) || '–', status: m.medido ? 'mapa' : 'lista', n: 0, roles: [] }));
    return [...families, ...others];
  }
  function orbit(rows) {
    const svg = h('svg', { viewBox: '0 0 100 88', 'aria-hidden': 'true', preserveAspectRatio: 'none' },
      [['o3', 'lista'], ['o2', 'mapa'], ['o1', 'uso']].map(([cls, ring]) => h('ellipse', { cx: 50, cy: 45, rx: RINGS[ring][0], ry: RINGS[ring][1], class: cls })));
    return h('div', { class: 'orbe', role: 'img', 'aria-label': plural(rows.length, 'modelo', 'modelos') + '; a tabela abaixo diz quais' }, svg,
      h('div', { class: 'sol3' }, h('b', { text: String(rows.length) }), rows.length === 1 ? 'modelo' : 'modelos'),
      rows.slice(0, 12).map((m, i) => {
        const angle = (Object.hasOwn(ORBIT, m.name) ? ORBIT[m.name] : i * 137 % 360) * Math.PI / 180, [rx, ry] = RINGS[m.status];
        const dot = h('i', { text: aiLetter(m.provider) });
        if (m.n) dot.style.width = dot.style.height = 30 + Math.min(18, m.n / 10) + 'px';
        const planet = h('span', { class: 'plan c-' + aiColor(m.provider) + ' de-' + m.status, title: m.name + ' · ' + aiName(m.provider) + ' · ' + SITUATIONS[m.status][0] },
          dot, h('small', { text: m.name.replace(/^GPT-\S+ |^Gemini \S+ /, '') }));
        planet.style.left = 50 + rx * Math.cos(angle) + '%';
        planet.style.top = (45 + ry * Math.sin(angle)) / 88 * 100 + '%';
        return planet;
      }));
  }
  function degreeBars(use) {
    const list = [['achar', ['Haiku'], 'ceu'], ['fazer', ['Sonnet'], 'azul'], ['julgar', ['Opus', 'Fable'], 'roxo']].map(([degree, families, color]) => {
      const used = families.filter(f => use.families.has(f));
      return { degree, color, name: used.join(' e ') || families[0], n: used.reduce((t, f) => t + use.families.get(f).etapas, 0) };
    });
    const total = list.reduce((t, x) => t + x.n, 0), max = Math.max(...list.map(x => x.n));
    if (!total) return h('p', { class: 'mudo', text: 'Nenhuma etapa com modelo escrito ainda.' });
    return h('div', null, h('div', { class: 'degs' }, list.map(x => {
      const bar = h('i');
      bar.style.height = (x.n ? Math.max(6, 100 * x.n / max) : 0) + '%';
      return h('div', { class: 'deg c-' + x.color }, h('b', { text: Math.round(100 * x.n / total) + '%' }), h('div', { class: 'col' }, bar),
        h('strong', { text: x.name }), h('small', { text: x.degree + ' · ' + plural(x.n, 'etapa', 'etapas') }));
    })), use.semModelo ? h('p', { class: 'mudo mini', text: use.semModelo === 1 ? '1 etapa sem modelo escrito fica fora.' : use.semModelo + ' etapas sem modelo escrito ficam fora.' }) : null);
  }
  function orbitItem(rows, use) {
    const empty = !rows.length;
    return {
      k: 'orbita', sig: [rows, [...use.families].map(([f, x]) => [f, x.etapas]), use.semModelo],
      make: () => empty ? h('section', { class: 'cartao' }, h('p', { class: 'mudo', text: 'Sem etapa com modelo escrito nem mapa de capacidades: não há órbita nem degraus para desenhar.' }))
        : h('div', { class: 'col2 lado3' },
          h('section', { class: 'cartao c-roxo orbc' },
            h('div', { class: 'tcab' }, h('div', null, h('h2', { text: 'Órbita das IAs' }), h('p', { text: 'Quanto mais perto do centro, mais usada no projeto' }))),
            orbit(rows),
            h('div', { class: 'legc' }, [...new Set(rows.map(m => m.provider))].map(id => h('span', { class: 'c-' + aiColor(id) }, h('i', { class: 'qd' }), aiName(id)))),
            rows.length > 12 ? h('p', { class: 'mudo mini', text: 'e mais ' + (rows.length - 12) + ' na tabela' }) : null),
          h('section', { class: 'cartao' },
            h('div', { class: 'tcab' }, h('div', null, h('h2', { text: 'Degraus' }), h('p', { text: 'Começa no mais barato que resolve; sobe no máximo 2 vezes' }))),
            degreeBars(use)))
    };
  }
  function staleText(list) {
    const ran = list.map(x => x.familia + ' ' + x.rodou);
    const said = ran.length > 1 ? ran.slice(0, -1).join(', ') + ' e ' + ran[ran.length - 1] + ' já rodaram' : ran[0] + ' já rodou';
    const mapped = new Set(list.map(x => x.mapa)).size === 1 ? 'a versão ' + list[0].mapa : list.map(x => x.familia + ' ' + x.mapa).join(', ');
    return said + ' neste projeto, e o mapa de capacidades ainda descreve ' + mapped + '.';
  }
  function modelsItem(ai, rows, stale) {
    return {
      k: 'modelos', sig: [rows, stale, !ai.modelos.length],
      make: () => h('section', { class: 'cartao' },
        h('div', { class: 'tcab' }, h('div', null, h('h2', { text: 'IAs e modelos' }), h('p', { text: 'O que cada uma faz bem e quem usa' }))),
        ai.modelos.length ? null : h('p', { class: 'mudo', text: 'Sem mapa de capacidades neste projeto.' }),
        rows.length ? h('div', { class: 'rolagem', tabindex: '0', role: 'region', 'aria-label': 'Tabela de modelos', 'data-f': 'rol-modelos' }, h('table', { class: 'tia' },
          h('thead', null, h('tr', null, ['Modelo', 'Ferramenta', 'Bom para', 'Papéis', 'Etapas', 'Situação'].map(t => h('th', { scope: 'col', text: t })))),
          h('tbody', null, rows.map(m => h('tr', null, h('th', { scope: 'row' }, h('span', { class: 'logo c-' + aiColor(m.provider), 'aria-hidden': 'true', text: aiLetter(m.provider) }), m.name),
            h('td', { text: aiName(m.provider) }), h('td', { text: m.good }),
            h('td', null, m.roles.length ? h('span', { class: 'avs' }, m.roles.slice(0, 5).map(badge), m.roles.length > 5 ? h('small', { text: '+' + (m.roles.length - 5) }) : null) : h('span', { class: 'mudo', text: '–' })),
            h('td', { class: 'nu', text: String(m.n || '–') }),
            h('td', null, h('span', { class: 'pil c-' + SITUATIONS[m.status][1], text: SITUATIONS[m.status][0] }))))))) : null,
        stale.length ? h('p', { class: 'aviso2 c-ambar' }, h('span', { class: 'ico' }, icon('alerta')), h('span', null, h('b', { text: 'O mapa está atrasado. ' }), staleText(stale))) : null)
    };
  }
  function viewAIs(live) {
    const x = extra.ias, ai = x.data, head = pageHead('tit', 'IAs', 'Quem ocupa', 'os cargos', 'O provedor pai, os auxiliares e o modelo de cada degrau.');
    if (!ai) return wide('ias', [head, {
      k: 'espera', sig: x.error,
      make: () => h('section', { class: 'cartao' }, h('p', { text: x.error ? 'Não foi possível ler as IAs.' : 'Carregando…' }),
        x.error ? h('button', { type: 'button', class: 'botao', 'data-f': 'tentar', text: 'Tentar de novo', onclick: () => loadExtra('ias') }) : null)
    }], live);
    const use = modelUse(data.us), spend = spendData(), ran = spend ? [...new Set(spend.linhas.map(l => l.modelo))] : [];
    const rows = modelRows(ai, use, ran.map(familyOf));
    wide('ias', [head, fatherItem(ai), matrixItem(data.equipe, ai, use), orbitItem(rows, use), modelsItem(ai, rows, newerThanMap(ran, ai.modelos.map(m => m.modelo)))], live);
  }

  // ---------- costs (US-151) ----------
  const PERIODS = [7, 30, 90];
  // colour, second line and icon of each family on "Por modelo"
  const MODEL_LOOK = { Opus: ['roxo', 'julgar e decidir', 'voce'], Sonnet: ['azul', 'fazer e verificar', 'play'], Haiku: ['ceu', 'achar', 'lista'],
    Fable: ['ambar', 'julgar e decidir', 'voce'], Outros: ['cinza', 'sem preço na tabela, contado como Opus', 'lista'] };
  const CUTS = { principal: ['Conversa principal em modelo caro', () => 'Deixe o modelo caro só para julgar'],
    contexto: ['Contexto lido em toda sessão', () => (data.contexto ? decimal(data.contexto.total) + ' tokens antes da 1ª palavra; ' : '') + 'estimativa com o tamanho de hoje'],
    'sem-papel': ['Trabalho sem papel definido', () => 'Chame um papel do projeto'] };
  const NO_BASE = { inicio: 'Desde o começo da medição.', zerado: 'Nada gasto no período anterior.', parcial: 'Sem período anterior completo para comparar.' };
  const trendText = view => view.semBase ? NO_BASE[view.semBase] : view.dif === 0 ? 'Igual a antes.' : (view.dif < 0 ? 'Menos ' : 'Mais ') + Math.abs(view.dif) + '% que antes.';
  // The five dearest US and, always, what belongs to none.
  function spendUsRows(view, cards) {
    return view.us.slice(0, 5).map(x => {
      const mine = cards.filter(u => usNumber(u.id) === x.num);
      return { id: x.id, name: mine.length === 1 ? usName(mine[0].titulo) : mine.length ? '' : 'fora do plano', v: x.v };
    }).concat({ id: 'sem US', name: 'Conversa fora de uma US', v: view.semUs });
  }
  function spendNote(d) {
    const month = new Date(d.precosDe + '-01T00:00:00Z').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return 'Estimativa: o que esses tokens custariam na API, pela tabela de preços de ' + month + '. Quem usa assinatura não paga este valor. O consumo é medido nas transcrições do Claude Code; Codex e Gemini ficam de fora.'
      + (d.primeiroDia ? ' Só os registros que ainda estão nesta máquina, desde ' + d.primeiroDia.slice(8) + '/' + d.primeiroDia.slice(5, 7) + '.' : '')
      + (d.falhas ? ' ' + d.falhas + (d.falhas === 1 ? ' registro não pôde ser lido.' : ' registros não puderam ser lidos.') : '')
      + (d.medidoEm ? ' Medido às ' + new Date(d.medidoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) + '.' : '');
  }
  function spendHead(n, title, em) {
    return { k: 'head', sig: [n, title, em], make: () => h('header', { class: 'mph' }, h('p', { class: 'olho2', text: 'Custos' }),
      h('h1', { tabindex: '-1', 'data-f': 'titulo' }, title, em ? ' ' : null, em ? h('em', { text: em }) : null),
      h('div', { class: 'filtros' }, PERIODS.map(k => h('button', { type: 'button', 'data-f': 'dias-' + k, 'aria-pressed': String(k === n), text: k + ' dias', onclick: () => { ui.spend = k; persist(); render(false); } })))) };
  }
  // A card of the screen: without `body` it is only its frame, while the records are read.
  const darkCard = (k, color, title, aside, sig, body) => ({ k, sig: [!!body, aside, sig],
    make: () => h('section', { class: 'mpk ' + color }, h('div', { class: 'mpt' }, h('h2', { text: title }), aside ? h('span', { text: aside }) : null), body ? body() : null) });
  const lightCard = (k, title, sub, sig, body) => ({ k, sig: [!!body, sub, sig],
    make: () => h('section', { class: 'cartao' }, h('div', { class: 'tcab' }, h('div', null, h('h2', { text: title }), sub ? h('p', { text: sub }) : null)), body ? body() : null) });
  // Bar: the day. Line: the running sum. Dotted: if it goes on at that average.
  function dayChart(view) {
    const n = view.dias.length, W = 560, H = 200, PX = 30, next = Math.max(2, Math.round(n / 7)), slots = n + next, top = view.caro;
    const x = i => PX + (W - 2 * PX) * (i + .5) / slots, yb = v => H - 26 - v / top.v * 70;
    let sum = 0;
    const cum = view.dias.map(d => sum += d.v), end = sum + view.media * next, y = v => H - 40 - v / end * (H - 72);
    const points = cum.map((v, i) => x(i).toFixed(1) + ' ' + y(v).toFixed(1)), at = view.dias.indexOf(top), width = Math.max(2, (W - 2 * PX) / slots * .58);
    const svg = h('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Gasto por dia: total ' + dollars(view.total) + ', dia mais caro ' + dollars(top.v) + ' em ' + dayText(top.dia) },
      view.dias.map((d, i) => d.v > 0 && h('path', { d: 'M' + x(i) + ' ' + (H - 26) + 'V' + yb(d.v), class: i === at ? 'gbx mx' : 'gbx', 'stroke-width': width }, h('title', { text: dayText(d.dia) + ': ' + dollars(d.v) }))),
      h('path', { d: 'M' + points[0] + 'L' + points.join('L') + 'L' + x(n - 1) + ' ' + (H - 26) + 'L' + x(0) + ' ' + (H - 26) + 'Z', class: 'gar' }),
      h('path', { d: 'M' + points.join('L'), class: 'gln' }),
      h('path', { d: 'M' + points[n - 1] + 'L' + x(slots - 1) + ' ' + y(end), class: 'gln prv' }),
      h('circle', { cx: x(n - 1), cy: y(sum), r: 6, class: 'gpt' }));
    const tip = h('span', { class: 'gdica' }, 'Mais caro ', h('b', { text: dollars(top.v) }), ' ' + dayText(top.dia));
    tip.style.left = Math.min(74, Math.max(20, x(at) / W * 100)) + '%';
    tip.style.top = (yb(top.v) - 34) / H * 100 + '%';
    const today = h('span', { class: 'ho', text: 'Hoje' });
    today.style.left = x(n - 1) / W * 100 + '%';
    return [h('div', { class: 'graf' }, svg, tip), h('div', { class: 'eixo' }, h('span', { text: dayText(view.dias[0].dia) }), today),
      h('p', { class: 'nk', text: 'Barra: o dia. Linha: a soma. Pontilhado: se seguir nessa média.' })];
  }
  function cutBody(view) {
    return [h('div', { class: 'cort' }, view.cortes.map(c => h('div', null, h('span', { class: 'mini3' }, ringlet(100 * c.v / view.total, 'ambar')),
      h('strong', { text: CUTS[c.tipo][0] }), h('b', { text: dollars(c.v) }), h('small', { text: CUTS[c.tipo][1]() })))),
    h('p', { class: 'nk', text: 'Um pode estar dentro do outro: não some.' })];
  }
  function accountBody(view) {
    const read = view.partes[0].v, share = read / view.total;
    return [h('div', { class: 'azl' }, h('div', null, h('b', { class: 'gde', text: dollars(read) }), h('p', null, 'só relendo a conversa', h('br'), 'a cada resposta')),
      h('div', { class: 'anz' }, h('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }, arc(41, 8, 0, 1, 'rgba(255,255,255,.22)'), share > 0 ? arc(41, 8, 0, share, '#fff', 'round') : null),
        h('span', null, h('b', { text: shareText(read, view.total) }), 'da conta'))),
    h('div', { class: 'fi4' }, view.partes.map(p => h('div', null, h('span', { text: p.nome }), h('b', { text: dollars(p.v) }))))];
  }
  function modelBody(view) {
    let from = 0;
    const ring = h('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' }, arc(41, 9, 0, 1, 'var(--track)'), view.modelos.map(m => {
      const f = m.v / view.total, piece = arc(41, 9, from + .012, from + Math.max(.02, f - .012), 'var(--' + MODEL_LOOK[m.nome][0] + ')');
      from += f;
      return piece;
    }));
    return [h('div', { class: 'don' }, ring, h('div', null, h('b', { text: dollars(view.total) }), h('span', { text: view.dias.length + ' dias' }), h('em', { text: '≈ na API' }))),
      h('ul', { class: 'lm' }, view.modelos.map(m => {
        // "counted as Opus" only when the whole line was
        const [color, what, mark] = MODEL_LOOK[m.nome], note = m.nome === 'Outros' && view.semPreco !== m.v ? '' : what;
        return h('li', { class: 'c-' + color }, h('span', { class: 'ico' }, icon(mark)), h('div', null,
          h('div', { class: 'l' }, h('strong', null, m.nome, note ? h('small', { text: ' · ' + note }) : null), h('span', null, h('b', { text: dollars(m.v) }), ' ' + shareText(m.v, view.total))),
          fill(100 * m.v / view.total)));
      }))];
  }
  const usCostList = rows => h('ul', { class: 'lus' }, rows.map((r, i) => h('li', { class: r.id === 'sem US' ? 'sem' : i ? null : 'pri' },
    h('span', { class: 'id', text: r.id }), h('strong', { text: r.name }), h('b', { text: dollars(r.v) }))));
  // Six roles, and the rest in one line.
  function roleList(view) {
    const rest = view.papeis.slice(6), rows = view.papeis.slice(0, 6);
    if (rest.length) rows.push({ nome: 'outros ' + rest.length, v: rest.reduce((t, r) => t + r.v, 0), more: rest.length });
    return h('ul', { class: 'lpp' }, rows.map(r => h('li', null, r.more ? h('span', { class: 'ava c-cinza', text: '+' + r.more }) : badge(r.nome),
      h('div', null, h('strong', { text: r.nome }), h('small', { text: shareText(r.v, view.total) + ' do total' })), h('b', { text: dollars(r.v) }))));
  }
  function viewCosts(live) {
    const x = extra.custos, answer = x.data, state = answer && answer.situacao, n = PERIODS.includes(ui.spend) ? ui.spend : 30;
    const view = state === 'ok' ? spendView(answer.linhas, n, answer.hoje, answer.primeiroDia) : null;
    const retry = () => h('button', { type: 'button', class: 'botao', 'data-f': 'tentar', text: 'Tentar de novo', onclick: () => loadExtra('custos') });
    const message = (text, again, k = 'msg') => ({ k, sig: [text, again], make: () => h('section', { class: 'cartao' }, h('p', { text }), again ? retry() : null) });
    // no numbers to show: one line says why
    const why = x.error && !view ? ['Não foi possível ler os custos.', true]
      : state === 'ilegivel' ? ['Não foi possível ler os registros do Claude Code.', true]
        : state === 'sem-registro' ? ['Nenhum registro do Claude Code deste projeto nesta máquina.', false]
          : view && !view.total ? ['Nada medido neste período.', false] : null;
    const stale = x.error && view ? message('Não foi possível atualizar; estes são os números da última leitura.', true, 'velho') : null;
    if (why) return wide('custos', [spendHead(n, 'Custos', ''), stale, message(...why)], live);
    const read = answer && answer.progresso;
    const head = view ? spendHead(n, 'Os últimos ' + n + ' dias custaram ' + dollars(view.total) + '.', trendText(view))
      : spendHead(n, 'Os últimos ' + n + ' dias', 'Calculando: lendo os registros' + (read ? ', ' + (read.total ? Math.min(100, Math.floor(100 * read.lidos / read.total)) : 0) + '%' : ''));
    const road = view && extra.roadmap.data;
    const mean = road ? spendPerDone(answer.linhas, data.us, trusted(road), n, answer.hoje) : null;
    const meanText = mean ? 'Custo total médio de ' + dollars(mean.media) + ' por US concluída no período (' + mean.k + ' de ' + mean.n + ' medidas)' : '';
    const rows = view ? spendUsRows(view, data.us) : null;
    const mpc = (k, items) => ({ k, make: () => h('div', { class: 'mpc' }), update: el => sync(el, items, live) });
    wide('custos', [
      stale,
      { k: 'mp', make: () => h('div', { class: 'mp' }), update: el => sync(el, [
        mpc('c1', [head,
          darkCard('dia', 'rosa', 'Gasto por dia', view && 'média de ' + dollars(view.media) + ' por dia', view && [view.dias, view.media], view && (() => dayChart(view))),
          darkCard('corte', 'roxa', 'Onde dá para cortar', view && 'do maior para o menor', view && [view.cortes, view.total, data.contexto && data.contexto.total], view && (() => cutBody(view)))]),
        mpc('c2', [
          darkCard('conta', 'azul', 'Do que é feita a conta', '', view && [view.partes, view.total], view && (() => accountBody(view))),
          lightCard('modelo', 'Por modelo', 'Quem consumiu', view && [view.modelos, view.total, n, view.semPreco], view && (() => modelBody(view)))]),
        mpc('c3', [
          lightCard('caras', 'US mais caras', meanText, rows, view && (() => usCostList(rows))),
          darkCard('papel', 'verd', 'Por papel', '', view && [view.papeis, view.total], view && (() => roleList(view)))])
      ], live) },
      view ? { k: 'nota', sig: [answer.precosDe, answer.primeiroDia, answer.falhas, answer.medidoEm], make: () => h('p', { class: 'nota-c', text: spendNote(answer) }) } : null
    ], live);
  }

  // ---------- roadmap (US-151) ----------
  const phone = window.matchMedia('(max-width:719px)');
  const place = (el, left, width) => {
    el.style.left = left + '%';
    if (width !== undefined) el.style.width = width + '%';
    return el;
  };
  // rui: the choices of the screen; `sel` or `selE` pointing at what is gone counts as nothing
  function pickRoad(key) {
    const again = ui.road.sel === key;
    ui.road.sel = again ? null : key;
    persist();
    render(false);
    const button = byKey('ga:' + key)?.querySelector('button');
    if (!again) return openDrawer('us', key, button);
    const cur = top();
    if (cur && cur.tipo === 'us' && cur.chave === key) closeDrawer(false);
    if (button) button.focus({ preventScroll: true });
  }
  function setRoad(more) {
    Object.assign(ui.road, more);
    persist();
    render(false);
  }
  const foldRoad = k => setRoad({ fec: ui.road.fec.includes(k) ? ui.road.fec.filter(x => x !== k) : ui.road.fec.concat(k) });
  function roadHead() {
    const c = data.contagem, valid = c.total - c.cancelada;
    const open = data.us.filter(isOpen), needed = open.map(u => needsOf(u, data.us));
    const worst = open.map(u => ({ u, n: needed.filter(list => list.includes(u.chave)).length })).sort((a, b) => b.n - a.n)[0];
    const hold = worst && worst.n ? [worst.u.chave, usLabel(worst.u), worst.n, worst.u.epico || NO_EPIC] : null;
    return pageHead('tit', 'Roadmap', 'O que foi feito e', 'o que vem', '', () => h('div', { class: 'minis road' },
      valid ? h('div', { class: 'mini2 c-verde' }, ringlet(Math.floor(100 * c.concluida / valid), 'verde'), h('span', null, 'Concluídas', h('b', { text: c.concluida + ' de ' + valid }))) : null,
      hold ? h('button', { type: 'button', class: 'mini2 c-rosa', 'data-f': 'trava', onclick: () => setRoad({ vista: 'us', desl: 0, sel: hold[0], fec: ui.road.fec.filter(k => k !== hold[3]) }) },
        h('span', { class: 'ico' }, icon('pausa')), h('span', null, 'Segura mais gente', h('b', { text: hold[1] + ' trava ' + hold[2] }))) : null),
      [c.concluida, valid, hold]);
  }
  function roadBar() {
    const st = ui.road, epics = st.vista === 'epicos';
    const seg = (options, value, pick) => h('div', { class: 'filtros' }, options.map(([k, label]) => h('button', { type: 'button', 'data-f': 's:' + k, 'aria-pressed': String(k === value), text: label, onclick: () => pick(k) })));
    const toggle = (name, label) => h('button', { type: 'button', class: 'chave', 'data-f': name, 'aria-pressed': String(st[name]), onclick: () => setRoad({ [name]: !st[name] }) }, h('i'), label);
    const move = (label, text, desl, f) => h('button', { type: 'button', 'data-f': f, 'aria-label': label, text, onclick: () => setRoad({ desl: desl() }) });
    return h('div', { class: 'gbar' },
      seg([['us', 'US'], ['epicos', 'Épicos']], st.vista, k => setRoad({ vista: k, sel: null, selE: null })),
      epics ? null : h('div', { class: 'nave' }, move('Semana anterior', '‹', () => st.desl - 1, 'antes'), move(null, 'Hoje', () => 0, 'hoje'), move('Próxima semana', '›', () => st.desl + 1, 'depois')),
      h('span', { class: 'espaco' }),
      epics ? null : toggle('feitas', 'Concluídas'),
      epics ? null : toggle('fios', 'Dependências'),
      epics ? null : seg([[2, '2 semanas'], [4, '4 semanas']], st.sem, k => setRoad({ sem: k })));
  }
  // One bar from day `a` to day `b`, cut at the edges of the window.
  function roadPiece(w, color, a, b, cls, title, kids) {
    const left = 100 * (a - w.t0) / w.n, right = 100 * (b + 1 - w.t0) / w.n, x = Math.max(0, left);
    const el = h('span', { class: 'gb c-' + color + cls + (left < 0 ? ' corta-e' : '') + (right > 100 ? ' corta-d' : ''), title }, kids);
    return place(el, x, Math.max(.5, Math.min(100, right) - x));
  }
  const daysIn = (w, a, b) => Math.max(0, Math.min(b + 1, w.t0 + w.n) - Math.max(a, w.t0));
  // Text inside when it fits, else after the bar, with the situation beside it.
  function after(w, end, inside, text, sit) {
    const out = inside ? (sit ? [sit] : []) : text ? [h('b', null, text, sit ? h('span', { text: ' · ' + sit }) : null)] : sit ? [sit] : [];
    return out.length ? place(h('span', { class: 'gf' }, out), Math.min(100, 100 * (end + 1 - w.t0) / w.n)) : null;
  }
  // The pieces of one US: concluded is one solid bar, forecast one dashed, active solid up to today and dashed after.
  function usBars(w, m) {
    const active = m.tipo === 'ativa', ahead = m.tipo === 'prevista';
    const end = active ? m.corte : m.ate;
    const inside = !!m.text && daysIn(w, m.de, end) * w.pxd > 118;
    const bars = [];
    if (daysIn(w, m.de, end)) {
      const done = m.tipo === 'feita' || m.tipo === 'sem-fim';
      const pg = h('i', { class: 'pg' });
      pg.style.width = (done ? 100 : m.pct) + '%';
      bars.push(roadPiece(w, m.color, m.de, end, (ahead ? ' prev' : '') + (active && m.ate > end ? ' corta-d' : ''), m.hint, [
        pg,
        m.who ? h('span', { class: 'ava c-' + roleColor(m.who[0]), title: m.who[0] + ' · ' + m.who[1], text: m.who[2] }) : null,
        inside ? h('b', { class: 'uma', text: m.text }) : null,
        m.tipo === 'feita' ? h('span', { class: 'ok', 'aria-hidden': 'true', text: '✓' }) : null
      ]));
    }
    if (active && m.ate > end && daysIn(w, end + 1, m.ate)) bars.push(roadPiece(w, m.color, end + 1, m.ate, ' prev' + (bars.length ? ' corta-e' : ''), m.hint, []));
    bars.push(after(w, m.ate, inside, m.text, m.sit));
    return bars;
  }
  function usRowItem(w, u, f, color, vale, sel) {
    const open = isOpen(u), s = steps(u), at = s.classes.indexOf('atual');
    const role = open && at >= 0 ? roleParts(u.etapas[at].papel)[0] : null;
    const text = barText(f, vale), sit = open ? situationOf(u, data.us) : '';
    const near = sel && (u === sel || needsOf(sel, data.us).includes(u.chave) || needsOf(u, data.us).includes(sel.chave));
    const m = {
      key: u.chave, id: u.id || '', name: usName(u.titulo), color, tipo: f.tipo, de: f.de, ate: f.ate, corte: f.corte, text, sit,
      pct: u.etapas.length ? Math.round(100 * u.etapas.filter(e => e.estado === 'feito').length / u.etapas.length) : 0,
      who: role ? [role, clean(u.etapas[at].etapa), Object.hasOwn(SIGLAS, role) ? SIGLAS[role] : role.slice(0, 2).toUpperCase()] : null,
      hint: f.registro ? 'registrada já concluída' : f.tipo === 'sem-fim' ? 'sem data de conclusão no git' : f.tipo === 'feita' ? null : vale ? 'previsão' : 'só a ordem, sem data prevista',
      state: sel ? (u === sel ? 'sel' : near ? '' : 'apaga') : '',
      w: [w.t0, w.n, Math.round(w.pxd)]
    };
    const dates = f.tipo === 'sem-fim' ? 'sem data de conclusão no git, ' + text : f.registro ? 'registrada já concluída, ' + text : text && f.tipo !== 'feita' && vale ? 'previsão ' + text : text;
    const label = [m.id, m.name, dates, sit || (u.estado === 'concluida' ? 'concluída' : '')].filter(Boolean).join(', ');
    return {
      k: 'ga:' + u.chave, sig: m, flash: true,
      make: () => h('div', { class: 'gl gu c-' + color + (m.state ? ' ' + m.state : ''), 'data-a': true },
        h('button', { type: 'button', class: 'gn', 'data-f': 'linha', 'aria-pressed': String(u === sel), 'aria-label': label, onclick: () => pickRoad(m.key) },
          open ? ringlet(m.pct, 'c') : h('span', { class: 'ok', text: '✓' }), h('span', { class: 'uma', text: m.name }), h('span', { class: 'id', text: m.id.replace(/^US-/i, '') })),
        h('div', { class: 'gt' }, usBars(w, m)))
    };
  }
  function groupItem(k, name, color, count, undated) {
    const folded = ui.road.fec.includes(k);
    return {
      k: 'rg:' + k, sig: [name, color, count, undated, folded],
      make: () => h('div', { class: 'gl gg c-' + color },
        h('button', { type: 'button', class: 'gn', 'data-f': 'grupo', 'aria-expanded': String(!folded), onclick: () => foldRoad(k) },
          h('i', { class: 'ponto' }), h('strong', { class: 'uma', text: name }), h('span', { class: 'mudo', text: count + (undated ? ' · ' + undated + ' sem data' : '') }), h('span', { class: 'dobra', 'aria-hidden': 'true', text: folded ? '▸' : '▾' })),
        h('div', { class: 'gt' }))
    };
  }
  function usRows(w, plan, road, sel) {
    const groups = data.epicos.map((e, i) => ({ k: e.chave, name: usName(e.titulo), color: EPIC_COLORS[i % EPIC_COLORS.length], mine: data.us.filter(u => u.epico === e.chave) }));
    const opened = g => g.mine.filter(isOpen).length;
    groups.sort((a, b) => opened(b) - opened(a));
    groups.push({ k: NO_EPIC, name: 'Sem épico', color: 'cinza', mine: data.us.filter(u => !data.epicos.some(e => e.chave === u.epico)) });
    const rows = [];
    for (const g of groups) {
      const list = g.mine.filter(u => {
        const f = plan.get(u.chave);
        return f && f.ate >= w.t0 && f.de < w.t0 + w.n && (ui.road.feitas || isOpen(u));
      }).sort((a, b) => plan.get(a.chave).de - plan.get(b.chave).de || plan.get(a.chave).ate - plan.get(b.chave).ate);
      const undated = ui.road.feitas ? g.mine.filter(u => u.estado === 'concluida' && !plan.has(u.chave)).length : 0;
      if (!list.length && !undated) continue;
      rows.push(groupItem(g.k, g.name, g.color, list.length, undated));
      if (!ui.road.fec.includes(g.k)) rows.push(...list.map(u => usRowItem(w, u, plan.get(u.chave), g.color, road.previsao.vale, sel)));
    }
    return rows;
  }
  function epicRowItem(w, e, span, today, picked) {
    const before = !!picked && picked.deps.includes(e.chave), later = !!picked && span.deps.includes(picked.chave);
    const needs = span.deps.map(k => data.epicos.findIndex(x => x.chave === k)).filter(i => i >= 0).map(i => [usName(data.epicos[i].titulo), EPIC_COLORS[i % EPIC_COLORS.length]]);
    const m = {
      key: e.chave, name: e.name, color: e.color, pct: e.pct, de: span.de, ate: span.ate, open: span.aberto, note: span.porNota, needs,
      state: picked ? (picked.chave === e.chave ? 'sel' : before || later ? '' : 'apaga') : '',
      tie: picked && picked.chave !== e.chave && (before || later) ? (before && later ? 'vai e volta' : before ? 'vem antes' : 'vem depois') : '',
      tone: before ? 'azul' : 'verde', w: [w.t0, w.n, Math.round(w.pxd), today]
    };
    const text = m.de === null ? '' : m.open ? dayText(m.de) + ' – hoje' : spanText(m.de, m.ate);
    const bars = () => {
      if (m.de === null) return [place(h('span', { class: 'gf', text: 'sem data' }), 0)];
      const wide = daysIn(w, m.de, m.ate) * w.pxd, inside = wide > 150, room = wide >= 34, percent = (m.pct ?? 0) + '%';
      const pg = h('i', { class: 'pg' });
      pg.style.width = (m.pct || 0) + '%';
      return [roadPiece(w, m.color, m.de, m.ate, '', m.note ? 'termina na última nota, sem data de conclusão no git' : null,
        [pg, inside ? h('b', { class: 'uma', text }) : null, room ? h('b', { class: 'pf', text: percent }) : null]), after(w, m.ate, inside, text, room ? '' : percent)];
    };
    return {
      k: 'ge:' + e.chave, sig: m, flash: true,
      make: () => h('div', { class: 'gl gu c-' + m.color + (m.state ? ' ' + m.state : ''), 'data-a': true },
        h('button', { type: 'button', class: 'gn', 'data-f': 'linha', 'aria-pressed': String(m.state === 'sel'), 'aria-label': [m.name, m.pct === null ? '' : m.pct + '% concluído', text || 'sem data', m.tie].filter(Boolean).join(', '),
          onclick: () => setRoad({ selE: ui.road.selE === m.key ? null : m.key }) },
          ringlet(m.pct || 0, 'c'), h('span', { class: 'uma', text: m.name }),
          m.tie ? h('span', { class: 'pil c-' + m.tone, text: m.tie })
            : h('span', { class: 'deps', title: m.needs.length ? 'Precisa de ' + m.needs.map(x => x[0]).join(', ') : null }, m.needs.map(x => h('i', { class: 'c-' + x[1] })))),
        h('div', { class: 'gt' }, bars()))
    };
  }
  function epicRows(w, spans, today, selE) {
    const cards = epicsData(), piles = epicGroups(data.epicos, data.us), rows = [];
    const picked = selE && spans.find(s => s.chave === selE) || null;
    const groups = [['g1', 'Com US aberta', 'azul', piles.abertas], ['g2', 'Prontos', 'verde', piles.prontos], ['g3', 'Sem nada concluído', 'cinza', piles.nada]];
    for (const [k, name, color, keys] of groups) {
      const list = cards.filter(c => keys.includes(c.key));
      if (!list.length) continue;
      rows.push(groupItem(k, name, color, list.length, 0));
      if (ui.road.fec.includes(k)) continue;
      rows.push(...list.sort((a, b) => b.open.length - a.open.length)
        .map(c => epicRowItem(w, { chave: c.key, name: c.name, color: c.color, pct: c.pct }, spans.find(s => s.chave === c.key), today, picked)));
    }
    return rows;
  }
  // Day grid: weekends, week lines and release lines behind the rows; header, releases and today above.
  function gridItems(w, road, today, epics, rows) {
    const x = t => 100 * (t - w.t0) / w.n;
    const weeks = [];
    for (let t = w.t0; t < w.t0 + w.n; t += 7) weeks.push(t);
    const releases = (road ? road.versoes : []).map(r => ({ nome: r.nome, t: dayOf(r.data) }))
      .filter(r => r.t >= w.t0 && r.t < w.t0 + w.n && (!epics || /^\d+\.\d+\.0$/.test(r.nome)));
    const count = rows.filter(r => r.k.startsWith('ga:') || r.k.startsWith('ge:')).length;
    const key = [w.t0, w.n, today, Math.round(w.pxd), epics];
    const head = () => {
      if (!epics) {
        const top = weeks.map(t => place(h('span', { class: 'sm', text: spanText(t, t + 6) }), x(t)));
        const days = Array.from({ length: w.n }, (_, i) => {
          const t = w.t0 + i;
          return place(h('span', { class: 'dia' + (i % 7 > 4 ? ' f' : '') + (t === today ? ' h' : '') }, w.n <= 28 ? h('small', { text: 'STQQSSD'[i % 7] }) : null, h('b', { text: String(dayOfMonth(t)) })), x(t), 100 / w.n);
        });
        return [top, days];
      }
      // long ranges: one month name each, and a week number only where it has room
      const every = Math.max(2, Math.ceil(28 / Math.max(1, 7 * w.pxd)));
      const firsts = [...new Set(weeks.map(t => t - dayOfMonth(t) + 1))];
      return [firsts.map(m => place(h('span', { class: 'sm', text: monthOf(Math.max(m, w.t0)) }), x(Math.max(m, w.t0)))),
        weeks.map((t, i) => i % every ? null : place(h('span', { class: 'dia' }, h('b', { text: String(dayOfMonth(t)) })), x(t), 100 * 7 / w.n))];
    };
    // releases: the name goes left when the next one is close; one that does not fit there stays only in the title
    const marks = () => {
      let taken = 0;   // right edge of the last name written on the right; 0 is the edge of the window
      const now = todayX === null ? null : (today - w.t0) * w.px;
      const underToday = (from, to) => now !== null && to > now - 22 && from < now + 22;   // the "Hoje" pill over the line of today
      return releases.map((r, i) => {
        const at = (r.t - w.t0) * w.px, next = releases[i + 1] ? (releases[i + 1].t - r.t) * w.px : Infinity, previous = i ? (r.t - releases[i - 1].t) * w.px : Infinity;
        const left = next < 70 || underToday(at + 12, at + 46);
        // a name on the right never meets another: the next release is 70 px or more away
        const bare = left && (previous < 50 || at - 46 < taken || underToday(at - 46, at - 8));
        if (!left) taken = at + 46;
        return place(h('span', { class: 'marco' + (left && !bare ? ' esq' : ''), title: 'release ' + r.nome + ', ' + dayText(r.t) }, h('i', { class: 'los' }), bare ? null : h('b', { text: r.nome })), x(r.t) + 50 / w.n);
      });
    };
    const todayX = today >= w.t0 && today < w.t0 + w.n ? x(today) + 50 / w.n : null;
    const lines = releases.map(r => r.t);
    return [
      { k: 'fundo', sig: [key, lines], make: () => h('div', { class: 'fundo' },
        weeks.map(t => place(h('i', { class: 'gs' }), x(t))), epics ? null : weeks.map(t => place(h('i', { class: 'fds' }), x(t + 5), 200 / w.n)),
        lines.map(t => place(h('i', { class: 'vm' }), x(t) + 50 / w.n))) },
      { k: 'gh', sig: [key, count], make: () => h('div', { class: 'gl gh' },
        h('div', { class: 'gn' }, h('strong', { text: epics ? 'Épicos' : 'Roadmap' }), h('span', { class: 'mudo', text: count + (epics ? (count === 1 ? ' épico' : ' épicos') : ' US') })),
        h('div', { class: 'gt' }, ...head())) },
      { k: 'gm', sig: [key, releases], make: () => h('div', { class: 'gl gm' }, h('div', { class: 'gn mudo' }, h('i', { class: 'los' }), 'Versões'), h('div', { class: 'gt' }, marks())) },
      ...rows,
      { k: 'verts', sig: key, make: () => h('div', { class: 'verts' }, todayX === null ? null : place(h('i', { class: 'vh' }, h('span', { text: 'Hoje' })), todayX)) },
      { k: 'fios', make: () => h('svg', { class: 'fios', 'aria-hidden': 'true' }) }
    ];
  }
  // The foot of the selected line: what it is, what it needs and what it frees.
  function usFoot(u, plan) {
    const link = x => ({ key: x.chave, id: usLabel(x), color: STATE_COLORS[x.estado] || 'erro' });
    const needs = needsOf(u, data.us).map(k => data.us.find(x => x.chave === k)).filter(Boolean);
    const frees = data.us.filter(x => needsOf(x, data.us).includes(u.chave) && (isOpen(x) || !isOpen(u)));
    return { name: usName(u.titulo), line: [u.id, footText(u, plan.get(u.chave), data.us)].filter(Boolean).join(' · '), needs: needs.map(link), frees: frees.map(link), href: usHref(u.chave), us: true };
  }
  function epicFoot(key, spans) {
    const link = k => {
      const i = data.epicos.findIndex(e => e.chave === k);
      return { key: k, id: usName(data.epicos[i].titulo), color: EPIC_COLORS[i % EPIC_COLORS.length] };
    };
    const e = data.epicos.find(x => x.chave === key);
    return {
      name: usName(e.titulo), line: tally(e.contagem), needs: spans.find(s => s.chave === key).deps.filter(k => data.epicos.some(x => x.chave === k)).map(link),
      frees: spans.filter(s => s.deps.includes(key)).map(s => link(s.chave)), href: '#/epicos/' + encodeURIComponent(key), us: false
    };
  }
  function footBox(m) {
    const pick = k => {
      setRoad(m.us ? { sel: k } : { selE: k });
      const button = byKey((m.us ? 'ga:' : 'ge:') + k)?.querySelector('button');
      if (button) button.focus({ preventScroll: true });
    };
    const list = (label, items, f) => h('div', null, h('span', { class: 'mudo', text: label + ' ' }),
      items.length ? items.map(x => h('button', { type: 'button', class: 'pil c-' + x.color, 'data-f': f + ':' + x.key, text: x.id, onclick: () => pick(x.key) })) : 'nada');
    return h('div', { class: 'pe-sel' }, h('div', { class: 'm' }, h('strong', { text: m.name }), h('p', { class: 'mudo', text: m.line })),
      list('Precisa de', m.needs, 'p'), list('Libera', m.frees, 'l'), h('a', { class: 'volta', href: m.href, 'data-f': 'abrir', text: 'Abrir →' }));
  }
  function paintRoad(card, live) {
    const x = extra.roadmap, road = x.data && trusted(x.data), st = ui.road, epics = st.vista === 'epicos';
    const now = new Date(), today = road ? dayOf(road.hoje) : Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS;
    const sel = road && !epics && data.us.find(u => u.chave === st.sel) || null;
    const selE = road && epics && data.epicos.some(e => e.chave === st.selE) ? st.selE : null;
    const spans = road && epics ? epicSpans(data.epicos, data.us, road) : [];
    let t0, n;
    if (epics) {
      t0 = mondayOf(Math.min(today, ...spans.map(s => s.de).filter(d => d !== null)));
      n = Math.ceil((today + 10 - t0) / 7) * 7;
    } else ({ de: t0, dias: n } = ganttWindow(today, st.sem, st.desl));
    // as the approved prototype sizes it: the card less the name column and a margin
    const w = { t0, n, pxd: Math.max(.1, ((card.clientWidth || 1100) - (phone.matches ? 150 : 300) - 44) / n) };
    // a day as drawn: the grid never goes under its CSS min-width, so on a phone `pxd` is far from it
    w.px = (Math.max(card.clientWidth || 1100, phone.matches ? 820 : 900) - (phone.matches ? 150 : 300)) / n;
    const plan = road && !epics ? forecast(data.us, road) : new Map();
    const rows = !road ? [] : epics ? epicRows(w, spans, today, selE) : usRows(w, plan, road, sel);
    const message = !road ? (x.error ? 'Não foi possível ler as datas.' : 'Calculando as datas…')
      : x.error ? 'Não foi possível atualizar as datas; estas são as da última leitura.' : rows.length ? '' : 'Nada neste período.';
    const foot = sel ? usFoot(sel, plan) : selE ? epicFoot(selE, spans) : null;
    sync(card, [
      { k: 'gbar', sig: [st.vista, st.sem, st.feitas, st.fios], make: roadBar },
      // a flash says "changed now": the first lines drawn, when the dates arrive, changed nothing
      { k: 'rm', make: () => h('div', { class: 'rm' }, h('div', { class: 'grade' })), update: el => sync(el.firstElementChild, gridItems(w, road, today, epics, rows), live && !!el.querySelector('.gu')) },
      message ? { k: 'msg', sig: [message, x.error], make: () => h('div', { class: 'recado' }, h('p', { class: 'mudo', text: message }), x.error ? h('button', { type: 'button', class: 'botao', 'data-f': 'tentar', text: 'Tentar de novo', onclick: () => loadExtra('roadmap') }) : null) } : null,
      { k: 'pe', make: () => h('div', { class: 'foco-pe', 'aria-live': 'polite' }), update: el => sync(el, foot ? [{ k: 'sel', sig: foot, make: () => footBox(foot) }] : [], false) },
      road ? { k: 'nota', sig: [epics, road.git, road.previsao, road.semTroca], make: () => h('p', { class: 'mini mudo nota-g', text: epics ? 'As bolinhas mostram de quais épicos cada um precisa. Clique num épico: “vem antes” é do que ele precisa, “vem depois” é quem precisa dele.' : roadNote(road) }) } : null
    ], false);
    requestAnimationFrame(drawWires);
  }
  // The dependency wires, between the lines on screen: each line is measured once.
  function drawWires() {
    const grid = route.view === 'roadmap' && data && main.querySelector('.grade');
    if (!grid) return;
    const svg = grid.querySelector('.fios');
    svg.textContent = '';
    const all = grid.getBoundingClientRect();
    svg.style.width = all.width + 'px';
    svg.style.height = all.height + 'px';
    if (ui.road.vista !== 'us' || !ui.road.fios) return;
    const boxes = new Map();
    for (const row of grid.querySelectorAll('.gu')) {
      const bars = row.querySelectorAll('.gb');
      if (!bars.length) continue;
      const a = bars[0].getBoundingClientRect(), z = bars[bars.length - 1].getBoundingClientRect();
      boxes.set(row.dataset.k.slice(3), { left: a.left, right: z.right, top: a.top, bottom: a.bottom, height: a.height });
    }
    const sel = ui.road.sel, byKeyUs = new Map(data.us.map(u => [u.chave, u]));
    for (const u of data.us) {
      const b = boxes.get(u.chave);
      if (!b) continue;
      for (const k of needsOf(u, data.us)) {
        const a = boxes.get(k);
        if (!a || (!isOpen(u) && isOpen(byKeyUs.get(k)))) continue;
        const x1 = a.right - all.left - 9, x2 = b.left - all.left - 2;
        if (x2 - x1 < 7) continue;
        const up = b.top < a.top, y1 = (up ? a.top : a.bottom) - all.top, y2 = b.top - all.top + b.height / 2;
        const r = Math.min(7, x2 - x1), turn = up ? 1 : -1, lit = sel && (u.chave === sel || k === sel) ? ' on' : sel && byKeyUs.has(sel) ? ' off' : '';
        svg.append(h('path', { class: 'fio' + lit, d: 'M' + x1 + ' ' + y1 + 'V' + (y2 + turn * r) + 'Q' + x1 + ' ' + y2 + ' ' + (x1 + r) + ' ' + y2 + 'H' + x2 }),
          h('circle', { class: 'ponta' + lit, cx: x2, cy: y2, r: 2.6 }));
      }
    }
  }
  function viewRoadmap(live) {
    wide('roadmap', [
      roadHead(),
      !data.us.length ? noUsItem() : { k: 'gantt', make: () => h('section', { class: 'cartao gantt' }), update: card => paintRoad(card, live) }
    ], live);
  }

  // ---------- side drawer: a US, a person or a skill, without leaving the screen ----------
  const drawer = { stack: [], opener: null, data: null, missing: false, error: null, seq: 0 };
  const top = () => drawer.stack[drawer.stack.length - 1];
  function openDrawer(tipo, chave, from) {
    const box = $('gaveta');
    if (box.hidden || !box.contains(from)) { drawer.stack = []; drawer.opener = from; }
    drawer.stack.push({ tipo, chave });
    showTop();
  }
  function showTop() {
    drawer.data = null;
    drawer.missing = false;
    drawer.error = null;
    drawer.seq++;
    const box = $('gaveta');
    box.hidden = false;
    renderDrawer();
    const content = box.querySelector('.gvc'), title = box.querySelector('h2');
    if (content) content.scrollTop = 0;
    if (title) title.focus({ preventScroll: true });
    loadDrawer();
  }
  function closeDrawer(restore) {
    const box = $('gaveta');
    if (box.hidden) return;
    box.hidden = true;
    drawer.stack = [];
    drawer.seq++;
    sync(box, [], false);
    const from = drawer.opener;
    drawer.opener = null;
    if (!restore || !from) return;
    // the screen may have rebuilt the card that opened it (the cost arrived): the same button, found by its keys
    const owner = from.closest('[data-k]');
    restoreFocus({ el: from, root: main, k: owner && owner.dataset.k, f: from.getAttribute('data-f') });
  }
  async function loadDrawer() {
    const cur = top();
    if ($('gaveta').hidden || !cur || cur.tipo !== 'us') return;
    const seq = ++drawer.seq;
    try {
      const r = await fetchUs(cur.chave);
      if (seq !== drawer.seq) return;
      if (r.status === 404) { drawer.missing = true; drawer.data = null; }
      else if (!r.ok) throw new Error(r.body.mensagem || r.body.erro || 'erro ' + r.status);
      else { drawer.missing = false; drawer.data = r.body; }
      drawer.error = null;
    } catch (e) {
      if (seq !== drawer.seq) return;
      if (!drawer.data) drawer.error = e instanceof TypeError ? 'o servidor do painel não respondeu.' : e.message;
    }
    render(false);
  }
  const part = (k, title, sig, body, cls) => ({ k, sig, make: () => h('section', { class: 'gvs' + (cls ? ' ' + cls : '') }, h('h3', { text: title }), body()) });
  const titleItem = text => ({ k: 'g-titulo', sig: text, make: () => h('h2', { id: 'gav-titulo', tabindex: '-1', 'data-f': 'titulo', text }) });
  const personButton = (p, at) => h('button', { type: 'button', 'data-f': 'p:' + at + ':' + p, 'aria-label': 'Ver ' + personName(p), onclick: e => openDrawer('pessoa', p, e.currentTarget) }, badge(p));
  const usRow = (key, id, state) => {
    const u = key && data.us.find(x => x.chave === key);
    const shown = u ? u.estado : state;
    return h(key ? 'a' : 'div', { class: 'gvu', href: key ? usHref(key) : null, 'data-f': 'u:' + (key || id) },
      h('span', { class: 'id', text: (u ? u.id : id) || '' }), h('span', { text: u ? usName(u.titulo) : '' }),
      h('span', { class: 'pil c-' + (STATE_COLORS[shown] || 'cinza'), text: key ? STATE_TITLES[shown] || stateName(shown) : 'não encontrada' }));
  };
  function drawerUs(key) {
    const u = data.us.find(x => x.chave === key);
    if (!u) return { label: 'US', items: [titleItem('US não encontrada'), { k: 'g-msg', make: () => h('p', { class: 'mudo', text: 'Essa US não existe mais (foi movida ou renomeada).' }) }] };
    const w = waitOf(u), d = drawer.data && drawer.data.us.chave === key ? drawer.data : null;
    const epicAt = data.epicos.findIndex(e => e.chave === u.epico);
    const epic = epicAt < 0 ? null : usName(data.epicos[epicAt].titulo);
    const days = u.rumo ? u.rumo.idade : null;
    const s = steps(u), at = s.classes.indexOf('atual'), done = u.etapas.filter(e => e.estado === 'feito').length;
    const questions = u.perguntasTexto || [], freed = unlocks(data.us, key);
    const items = [
      titleItem(usName(u.titulo)),
      { k: 'g-pils', sig: [u.estado, epic, epicAt, days], make: () => h('div', { class: 'pils' },
        h('span', { class: 'pil c-' + (STATE_COLORS[u.estado] || 'erro'), text: STATE_TITLES[u.estado] || stateName(u.estado) }),
        epic ? h('span', { class: 'pil c-' + EPIC_COLORS[epicAt % EPIC_COLORS.length], text: epic }) : null,
        h('span', { class: 'mudo mini', text: days === null || days === undefined ? 'sem Rumo' : 'mexida ' + when(days) })) },
      w.own ? part('g-pede', 'Espera você', [w.action, u.espera, questions], () => h('div', null,
        w.action ? h('p', { text: cap(noOwner(u.espera)) }) : null,
        questions.length ? h('ol', null, questionsOf(questions, clean).map(q => h('li', { text: q }))) : null), 'pede') : null,
      w.after && isOpen(u) ? part('g-depois', 'Depois da ' + w.after, u.espera, () => h('p', { text: clean(u.espera) })) : null,
      u.etapas.length ? part('g-etapas', 'Etapas', u.etapas, () => h('div', null,
        h('div', { class: 'etq c-verde' }, fill(100 * done / u.etapas.length), h('b', { text: done + ' de ' + u.etapas.length })),
        h('ul', { class: 'gve' }, u.etapas.map((e, i) => {
          const state = s.classes[i], parts = roleParts(e.papel);
          return h('li', { class: state === 'feito' ? 'gvok' : state === 'reprovado' ? 'gvno' : i === at ? 'gvag' : '' },
            h('span', { class: 'mk', 'aria-hidden': 'true', text: state === 'feito' ? '✓' : state === 'reprovado' ? '✕' : i === at ? '●' : '○' }),
            h('span', null, cap(clean(e.etapa).replace(/^\d+\s+/, '')), i === at ? h('small', { text: ' agora' }) : null,
              h('span', { class: 'so-leitor', text: ' (' + clean(e.papel) + ', ' + e.estado + ')' })),
            parts.length ? parts.map(p => personButton(p, i)) : badge(clean(e.papel)));
        })))) : null
    ];
    if (!d) {
      const msg = drawer.missing ? 'Essa US não existe mais (foi movida ou renomeada).' : drawer.error || 'Carregando…';
      items.push({ k: 'g-msg', sig: [msg, !!drawer.error], make: () => h('section', { class: 'gvs' }, h('p', { class: 'mudo', text: msg }), drawer.error ? h('button', { type: 'button', class: 'botao', 'data-f': 'tentar', text: 'Tentar de novo', onclick: () => loadDrawer() }) : null) });
    } else {
      items.push(
        d.porqueHtml ? part('g-porque', 'Por quê', d.porqueHtml, () => markdown(d.porqueHtml, 'Por quê')) : null,
        d.prontoHtml ? part('g-pronto', 'Pronto quando', d.prontoHtml, () => markdown(d.prontoHtml, 'Pronto quando')) : null,
        d.dependeDe.length ? part('g-depende', 'Depende de', [d.dependeDe, d.dependeDe.map(x => data.us.find(y => y.chave === x.chave)?.titulo)], () => h('div', null, d.dependeDe.map(x => usRow(x.chave, x.id, x.estado)))) : null);
    }
    items.push(
      freed.length ? part('g-destrava', 'Quando terminar, destrava', freed.map(x => [x.chave, x.titulo, x.estado]), () => h('div', null, freed.map(x => usRow(x.chave, x.id, x.estado)))) : null,
      d && d.codigo.length ? part('g-codigo', 'Código tocado', d.codigo, () => h('ul', { class: 'gvk' }, d.codigo.map(c => h('li', { text: c.caminho + (c.existe ? '' : ' (não existe no disco)') })))) : null);
    // on the page of this very US the link would lead nowhere: no hash change, the drawer would just stay
    return { label: u.id || 'US', href: route.view === 'us' && route.key === key ? null : usHref(key), items };
  }
  function drawerPerson(p) {
    const team = (data.equipe && data.equipe.papeis) || [], def = team.find(x => x.papel === p);
    const ahead = stagesAhead(data.us).filter(s => s.papeis.includes(p));   // the same rule as the load card
    const card = p === 'dono' ? null : roleCard(p, data.equipe || {});
    const role = cargoOf(p) + (card && card.degrau ? ' · ' + DEGREES[card.degrau][0].toLowerCase() + (card.esforco ? ', esforço ' + card.esforco : '') : '');
    const about = (k, title, text) => text ? part(k, title, text, () => h('p', { text: cap(text) })) : null;
    return {
      label: personName(p),
      items: [
        { k: 'g-pessoa', sig: [p, card], make: () => h('div', { class: 'gvp' }, face(p, ' g'), h('div', null, h('h2', { id: 'gav-titulo', tabindex: '-1', 'data-f': 'titulo', text: personName(p) }), h('p', { class: 'mudo', text: role })),
          card && card.modelo ? modelBadge(card.modelo) : null) },
        def ? about('g-cuida', 'Cuida de', def.cuida) : null,
        def ? about('g-quando', 'Entra quando', def.quando) : null,
        def ? about('g-nao', 'Não faz', def.naoFaz) : null,
        part('g-frente', 'Pela frente' + (ahead.length ? ' (' + ahead.length + ')' : ''), [ahead, !!noActivity()], () => ahead.length
          ? h('ul', { class: 'gvf' }, ahead.map(({ chave, id, etapa, i }) => h('li', null, h('a', { href: usHref(chave), 'data-f': 'f:' + chave + ':' + i }, h('span', { class: 'id', text: id || '' }), ' ', cap(clean(etapa).replace(/^\d+\s+/, ''))))))
          : h('p', { class: 'mudo', text: noActivity() ? 'Nenhuma etapa aberta.' : 'Livre: nenhuma etapa aberta.' })),
        part('g-brinca', 'Brincadeira', [p, Array.from(coinsOf(data.us))], () => playBlock(p, (who, from) => openDrawer('pessoa', who, from), () => true))
      ]
    };
  }
  function drawerSkill(key) {
    const skill = skillList().itens.find(x => x.tipo + ':' + x.nome === key);
    if (!skill) return { label: 'Skill', items: [titleItem('Skill não encontrada')] };
    const where = skill.tipo === 'comando' ? '.claude/commands/' + skill.nome + '.md' : '.claude/skills/' + skill.nome + '/SKILL.md';
    const team = data.equipe, spend = spendData();
    const from = ORIGINS[team.locais.skills.includes(skill.nome) ? 'local' : skill.origem][0];
    const uses = spend ? Object.hasOwn(spend.uso, skill.nome) ? spend.uso[skill.nome] : 0 : null;
    const callers = team.fichas.filter(f => f.skill && !team.locais.agentes.includes(f.nome)).map(f => personName(f.nome));
    return {
      label: 'Skill',
      items: [
        titleItem(skillName(skill)),
        part('g-faz', 'O que faz', skill.descricao, () => h('p', { text: skill.descricao || 'Sem descrição.' })),
        part('g-origem', 'Origem', from, () => h('p', { text: from })),
        uses === null ? null : part('g-uso', 'Uso', uses, () => h('p', { text: uses ? 'Usada ' + plural(uses, 'vez', 'vezes') + ' neste projeto, pelo registro desta máquina.' : 'Sem uso registrado.' })),
        part('g-onde', 'Onde mora', where, () => h('ul', { class: 'gvk' }, h('li', { text: where }))),
        part('g-chama', 'Quem pode chamar', callers, () => h('p', { text: callers.length ? 'Você, o Marvin e: ' + callers.join(', ') + '.' : 'Só você e o Marvin.' }))
      ]
    };
  }
  // The frame stays; only the parts that changed are rebuilt, so the content keeps its own scroll.
  function renderDrawer() {
    const box = $('gaveta'), cur = top();
    if (box.hidden || !cur || !data) return;
    const view = cur.tipo === 'us' ? drawerUs(cur.chave) : cur.tipo === 'skill' ? drawerSkill(cur.chave) : drawerPerson(cur.chave);
    const button = (k, label, text, onclick) => ({ k, make: () => h('button', { type: 'button', class: 'gvb', 'data-f': k, 'aria-label': label, text, onclick }) });
    sync(box, [
      { k: 'gvt', make: () => h('div', { class: 'gvt' }), update: el => sync(el, [
        drawer.stack.length > 1 ? button('volta', 'Voltar', '←', () => { drawer.stack.pop(); showTop(); }) : null,
        { k: 'rot', sig: view.label, make: () => h('span', { class: 'olho', text: view.label }) },
        { k: 'espaco', make: () => h('span', { class: 'espaco' }) },
        view.href ? { k: 'inteira', sig: view.href, make: () => h('a', { class: 'inteira', href: view.href, 'data-inteira': true, 'data-f': 'inteira', text: 'Abrir inteira ↗' }) } : null,
        button('fechar', 'Fechar painel', '✕', () => closeDrawer(true))
      ], false) },
      { k: 'gvc', make: () => h('div', { class: 'gvc', tabindex: '0', role: 'region', 'aria-label': 'Detalhe' }), update: el => sync(el, view.items, false) }
    ], false);
  }
  // On every screen a link to a US opens the drawer; with a modifier key it stays a link.
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !data) return;
    const a = e.target.closest && e.target.closest('a[href^="#/us/"]');
    if (!a || a.hasAttribute('data-inteira')) return;
    e.preventDefault();
    let key = a.getAttribute('href').slice(5);
    try { key = decodeURIComponent(key); } catch (err) { /* kept as written */ }
    openDrawer('us', key, a);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (!$('gaveta').hidden) { e.preventDefault(); closeDrawer(true); }
    else if (office.sel) { e.preventDefault(); closeCard(); }
  });

  // ---------- header and banners ----------
  function header() {
    document.querySelector('.app').className = 'app v-' + route.view;
    const lit = route.view === 'us' ? 'quadro' : route.view === 'epicos' ? 'roadmap' : route.view;
    for (const a of document.querySelectorAll('.trilho a.nav')) {
      if (a.dataset.aba === lit) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    const view = { inicio: 'Início', roadmap: 'Roadmap', quadro: 'Quadro', epicos: 'Por épico', alertas: 'Alertas', voce: 'Esperando você', escritorio: 'Escritório', contexto: 'Contexto fixo', equipe: 'Equipe', ias: 'IAs', custos: 'Custos' }[route.view]
      || (usData && usKey === route.key ? usLabel(usData.us) : 'US');
    const project = data ? data.projeto : 'Marvin';
    document.title = view + ' · ' + project + ' · Marvin';
    setText($('ligacao'), offline ? '✕ sem conexão' : data ? '● ao vivo' : 'conectando…');
    if (!data) return;
    setText($('projeto'), project);
    const count = data.alertas.filter(a => a.nivel !== 'info').length;
    $('n-alertas').hidden = data.completo && !count;
    setText($('n-alertas'), data.completo ? String(count) : '…');
    setText($('ramo'), gitText());
    ring();
    if (route.view === 'contexto') $('anel').setAttribute('aria-current', 'page');
    else $('anel').removeAttribute('aria-current');

    const parts = [];
    if (data.release) parts.push(['release ' + data.release.nome + ' · ' + data.release.us + ' US']);
    const g = data.grafo;
    parts.push([!g ? 'grafo: calculando' : g.situacao === 'sem-grafo' ? 'sem grafo' : g.situacao === 'ilegivel' ? 'grafo ilegível' : graphAge(g.idade) + (g.velho ? ' (atrás do último commit)' : ''), g && g.velho]);
    const c = data.contexto;
    // on a phone the ring is gone: this is the way to the context screen
    if (c) parts.push(['contexto ' + c.total + ' / ' + c.teto + ' tk' + (c.total > c.teto ? ' (acima do teto)' : ''), c.total > c.teto, '#/contexto']);
    sync($('meta'), parts.map((p, i) => ({ k: 'm' + i, sig: p, make: () => h(p[2] ? 'a' : 'span', { class: p[1] ? 'alto' : null, href: p[2], 'data-f': 'meta', text: p[0] }) })), false);
  }
  function banners() {
    const lost = $('conexao');
    lost.hidden = !(offline && data);
    if (!lost.hidden) setText(lost, 'Sem conexão com o painel. Mostrando o estado das ' + dataAt + '. Tentando de novo…');
    const box = $('aviso');
    const text = data && loadError ? 'Não foi possível atualizar: ' + loadError : data && !data.completo ? 'Calculando alertas e grafo…' : '';
    box.hidden = !text;
    box.className = 'faixa' + (loadError ? ' warn' : '');
    if (text) setText(box, text);
  }

  // ---------- render: patch in place keeping focus, scroll and horizontal scroll ----------
  function anchorList() {
    if (window.scrollY <= 0) return [];
    const list = [];
    // The sticky column does not travel with the page: scrolling the window after one of its items would only move the centre.
    const pinned = el => { const side = el.closest('.lado'); return !!side && window.getComputedStyle(side).position === 'sticky'; };
    const add = el => {
      const a = el && el.closest && el.closest('[data-a]');
      if (!a || !main.contains(a) || pinned(a)) return;
      const r = a.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= window.innerHeight) return;
      const owner = a.closest('[data-k]');
      const box = a.parentElement.closest('[data-c]');
      if (owner) list.push({ k: owner.dataset.k, c: box ? box.dataset.c : '', top: r.top });
    };
    // What the user is on wins over document order.
    if (document.activeElement !== main) add(document.activeElement);
    if (pointer) add(document.elementFromPoint(pointer[0], pointer[1]));
    for (const el of main.querySelectorAll('[data-a]')) {
      if (list.length >= 12) break;
      if (el.getBoundingClientRect().top >= 0) add(el);
    }
    return list;
  }
  const roots = () => [main, $('gaveta')];
  const byKey = (k, root = main) => root.querySelector('[data-k="' + CSS.escape(k) + '"]');
  function restoreAnchor(list) {
    for (const a of list) {
      const el = byKey(a.k);
      if (!el) continue;
      const target = el.matches('[data-a]') ? el : el.querySelector('[data-a]') || el;
      const box = target.parentElement.closest('[data-c]');
      if ((box ? box.dataset.c : '') !== a.c) continue;
      const diff = target.getBoundingClientRect().top - a.top;
      if (Math.abs(diff) >= 1) window.scrollBy(0, diff);
      return;
    }
  }
  function focusMark() {
    const el = document.activeElement;
    const root = el && roots().find(r => r !== el && r.contains(el));
    if (!root) return null;
    const owner = el.closest('[data-k]');
    const box = el.closest('section, details');
    return { el, root, k: owner && owner.dataset.k, f: el.getAttribute('data-f'), box: box && box.closest('[data-k]') && box.closest('[data-k]').dataset.k };
  }
  function restoreFocus(mark) {
    if (!mark || document.activeElement === mark.el) return;
    let target = null;
    if (mark.el.isConnected) target = mark.el;
    else if (mark.k) {
      const owner = byKey(mark.k, mark.root);
      if (owner) target = mark.f ? (owner.getAttribute('data-f') === mark.f ? owner : owner.querySelector('[data-f="' + CSS.escape(mark.f) + '"]')) : owner;
    }
    if (!target) {
      const box = mark.box && byKey(mark.box, mark.root);
      target = (box && box.querySelector('h2, summary')) || mark.root.querySelector(mark.root === main ? 'h1' : 'h2') || mark.root;
      if (target.tagName === 'H1' || target.tagName === 'H2') target.tabIndex = -1;
    }
    target.focus({ preventScroll: true });
  }
  function scrollLefts() {
    return roots().flatMap(root => Array.from(root.querySelectorAll('.rolagem')).filter(e => e.scrollLeft).map(e => [root, e.closest('[data-k]').dataset.k, e.getAttribute('data-f'), e.scrollLeft]));
  }
  function restoreLefts(list) {
    for (const [root, k, f, left] of list) {
      const owner = byKey(k, root);
      const el = owner && owner.querySelector('[data-f="' + f + '"]');
      if (el) el.scrollLeft = left;
    }
  }

  function render(live) {
    header();
    banners();
    if (!data) {
      if (loadError) {
        main.removeAttribute('aria-busy');
        sync(main, [{ k: 'erro', sig: loadError, make: () => h('div', { class: 'caixa err' }, h('h1', { tabindex: '-1', text: 'Não foi possível carregar o painel' }), h('p', { text: loadError }), h('button', { type: 'button', class: 'botao', text: 'Tentar de novo', onclick: () => { connect(); refresh(); } })) }], false);
      }
      return;
    }
    main.removeAttribute('aria-busy');
    const anchors = live ? anchorList() : [];
    const focus = focusMark();
    const lefts = scrollLefts();
    ({ inicio: viewInicio, roadmap: viewRoadmap, quadro: viewBoard, epicos: viewEpics, alertas: viewAlerts, voce: viewVoce, escritorio: viewOffice, contexto: viewContext, equipe: viewTeam, ias: viewAIs, custos: viewCosts, us: viewUs })[route.view](live);
    renderDrawer();
    restoreLefts(lefts);
    restoreFocus(focus);
    if (live) restoreAnchor(anchors);
  }

  // ---------- announcements ----------
  let said = 0, pending = null, sayTimer = null;
  function announce(text) {
    pending = text;
    if (sayTimer) return;
    sayTimer = setTimeout(() => {
      sayTimer = null;
      said = Date.now();
      setText($('anuncio'), pending);
    }, Math.max(100, said + 5000 - Date.now()));
  }
  function describe(before, after) {
    const old = new Map(before.us.map(u => [u.chave, u]));
    const moved = [];
    let changed = 0;
    for (const u of after.us) {
      const o = old.get(u.chave);
      if (!o || JSON.stringify(o) !== JSON.stringify(u)) changed++;
      if (o && o.estado !== u.estado) moved.push(u);
      old.delete(u.chave);
    }
    changed += old.size;
    if (moved.length === 1 && changed === 1) return 'Painel atualizado: ' + usLabel(moved[0]) + ' passou para ' + stateName(moved[0].estado);
    return changed ? plural(changed, 'item mudou', 'itens mudaram') : 'Painel atualizado';
  }

  // ---------- data ----------
  async function refresh() {
    const seq = ++reqSeq, dropsAt = drops;
    try {
      const r = await fetch('/api/estado', { cache: 'no-store', headers: etag && data ? { 'If-None-Match': etag } : {} });
      // Drop only what is older than what is already on screen: under a burst of events nothing would ever land otherwise.
      if (seq < applied) return;
      if (r.status === 304) { applied = seq; dataAt = clock(); if (drops === dropsAt) setOffline(false); if (loadError) { loadError = null; } header(); banners(); return; }
      const body = await r.json();
      if (seq < applied) return;
      applied = seq;
      if (!r.ok) throw new Error(body.mensagem || body.erro || 'erro ' + r.status);
      const before = data;
      etag = r.headers.get('ETag');
      data = body;
      dataAt = clock();
      if (drops === dropsAt) offline = false;   // not an answer from before the connection fell
      loadError = null;
      render(!!before && before.completo);
      if (before && before.completo) announce(describe(before, data));
      else if (!before) arrive(false);
    } catch (e) {
      if (seq !== reqSeq) return;
      if (e instanceof TypeError) { setOffline(true); if (!data) loadError = 'o servidor do painel não respondeu.'; }
      else loadError = e.message;
      render(false);
    }
  }
  async function loadActivity() {
    const seq = ++actSeq;
    try {
      const r = await fetch('/api/atividade', { cache: 'no-store' });
      const body = await r.json();
      if (seq !== actSeq) return;
      if (!r.ok) throw new Error('erro');
      act = body; actAt = clock(); actStamp = Date.now(); actError = false;
    } catch (e) {
      if (seq !== actSeq || e instanceof TypeError) return;   // no connection: the last answer stays, marked as such
      actError = true;
    }
    renderActivity(!actError);
  }
  async function fetchUs(key) {
    const r = await fetch('/api/us?chave=' + encodeURIComponent(key), { cache: 'no-store' });
    return { status: r.status, ok: r.ok, body: await r.json() };
  }
  async function loadUs() {
    if (route.view !== 'us') return;
    const key = route.key;
    const seq = ++usSeq;
    try {
      const r = await fetchUs(key), body = r.body;
      if (seq !== usSeq) return;
      const first = usKey !== key || !usData;
      usError = null;
      if (r.status === 404) { usMissing = true; usData = null; usKey = key; }
      else if (!r.ok) throw new Error(body.mensagem || body.erro || 'erro ' + r.status);
      else { usMissing = false; usData = body; usKey = key; }
      render(!first);
      if (first && data) arrive(false);
    } catch (e) {
      if (seq !== usSeq) return;
      if (!(e instanceof TypeError) && !usData) usError = e.message;
      render(false);
    }
  }
  const clock = () => new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

  function setOffline(value) {
    if (value) { drops++; office.stale = true; }
    if (offline === value) return;
    offline = value;
    if (data) announce(value ? 'Sem conexão com o painel' : 'Conexão recuperada');
    header();
    banners();
    renderActivity();
    if (data && (route.view === 'inicio' || route.view === 'escritorio')) render(false);   // the live line says since when; nobody keeps working
  }
  function connect() {
    disconnect();
    if (document.hidden) return;
    source = new EventSource('/api/eventos');
    const update = () => { setOffline(false); refresh(); loadUs(); loadActivity(); loadDrawer(); };
    source.addEventListener('ola', () => { update(); loadNeeds(); });
    source.addEventListener('mudou', () => { update(); (NEEDS[route.view] || []).filter(name => name !== 'custos').forEach(loadExtra); });   // the cost has its own event
    source.addEventListener('custos', () => { if ((NEEDS[route.view] || []).includes('custos')) loadExtra('custos'); });
    source.addEventListener('atividade', () => { setOffline(false); loadActivity(); });
    source.onerror = () => {
      setOffline(true);
      if (source && source.readyState === 2) {
        disconnect();
        retryTimer = setTimeout(connect, 3000);
      }
    };
  }
  function disconnect() {
    clearTimeout(retryTimer);
    if (source) source.close();
    source = null;
  }

  // ---------- routes ----------
  function parseRoute() {
    const m = /^#\/(inicio|roadmap|quadro|epicos|alertas|voce|contexto|equipe|ias|custos|escritorio|us)(?:\/(.*))?$/.exec(location.hash);
    if (!m || (m[1] === 'us' && !m[2])) return { view: 'inicio', key: null };
    let key = null;
    if (m[2]) { try { key = decodeURIComponent(m[2]); } catch (e) { key = m[2]; } }
    if (m[1] === 'escritorio' && !['voce', 'agora', 'parou'].includes(key)) key = 'voce';
    return { view: m[1], key };
  }
  // Scroll and focus after a navigation (never after a live update).
  let arriveScroll = ui.scroll[location.hash] || 0;
  function arrive(focusTitle) {
    if (!data) return;
    if (focusTitle) {
      const title = main.querySelector('h1');
      if (title) title.focus({ preventScroll: true });
    }
    // on a phone the rail scrolls sideways: the lit icon stays in sight
    const lit = document.querySelector('.trilho a.nav[aria-current]');
    if (lit) lit.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    window.scrollTo(0, arriveScroll);
  }
  window.addEventListener('hashchange', () => {
    ui.scroll[hash] = window.scrollY;
    const previous = route;
    closeDrawer(false);
    if (previous.view !== 'us') ui.lastList = hash || '#/inicio';
    hash = location.hash;
    route = parseRoute();
    if (previous.view === 'escritorio') {
      // Changing tab keeps the building, the scroll and the focus.
      if (route.view === 'escritorio') { office.sel = null; persist(); render(false); return; }
      leaveOffice();
    }
    arriveScroll = previous.view === 'us' && route.view !== 'us' ? ui.scroll[hash] || 0 : 0;
    if (route.view === 'us') { usData = null; usMissing = false; usError = null; }
    persist();
    main.replaceChildren();
    render(false);
    arrive(true);
    if (route.view === 'us') loadUs();
    loadNeeds();
  });
  let scrollTimer = null;
  window.addEventListener('scroll', () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => { if (data && location.hash === hash) { ui.scroll[hash] = window.scrollY; persist(); } }, 150);
  }, { passive: true });
  window.addEventListener('pointermove', e => { pointer = e.pointerType === 'mouse' ? [e.clientX, e.clientY] : null; }, { passive: true });
  history.scrollRestoration = 'manual';
  let resizeTimer = null;
  window.addEventListener('resize', () => {
    if (route.view === 'escritorio') declutter();
    // the chart is measured from the card: draw it again at the new width
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (route.view === 'roadmap') render(false); }, 80);
  });
  calm.addEventListener('change', () => { officeStop(); if (route.view === 'escritorio') render(false); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { office.stale = true; officeStop(); disconnect(); } else { connect(); officeRedraw(); officeStart(); }
  });
  document.querySelector('.pular').addEventListener('click', e => { e.preventDefault(); main.focus(); });

  // ---------- theme ----------
  const THEMES = ['auto', 'claro', 'escuro'];
  let theme = 'auto';
  try { const saved = localStorage.getItem('tema'); if (THEMES.includes(saved)) theme = saved; } catch (e) { /* private mode */ }
  // data-tema carries the resolved theme, so one CSS rule is enough for the dark one.
  function applyTheme() {
    document.documentElement.setAttribute('data-tema', theme === 'auto' ? (systemDark.matches ? 'escuro' : 'claro') : theme);
    setText($('tema-nome'), 'Tema: ' + theme);
    officeRedraw();
  }
  systemDark.addEventListener('change', applyTheme);
  $('tema').addEventListener('click', () => {
    theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    try { localStorage.setItem('tema', theme); } catch (e) { /* private mode */ }
    applyTheme();
  });

  setInterval(() => { if (!document.hidden) renderActivity(); }, 30000);   // the minutes move with no new record
  applyTheme();
  header();
  refresh();
  loadUs();
  connect();
}
