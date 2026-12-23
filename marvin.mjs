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
import { execSync, execFileSync } from 'node:child_process';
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
                    fixed per project folder name; if it is taken, it says by whom and exits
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
const computeSpend = (nodes = []) => {
  const dir = path.dirname(MEM);   // ~/.claude/projects/<slug>/
  let files = []; try { files = fs.readdirSync(dir).filter(f => f.endsWith('.jsonl')); } catch {}
  const byId = new Map();
  // Sub-agents live in <session>/subagents/agent-<id>.jsonl, with agent-<id>.meta.json beside it
  // ({agentType, model, effort}). Main transcripts go first, so a turn recorded in both places
  // counts once, labelled with the role.
  const sources = files.map(f => ({ file: path.join(dir, f), name: f, meta: null }));
  try {
    for (const s of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!s.isDirectory()) continue;
      const sd = path.join(dir, s.name, 'subagents');
      let subs = []; try { subs = fs.readdirSync(sd).filter(f => /^agent-.*\.jsonl$/.test(f)); } catch {}
      for (const f of subs) {
        let meta = {}; try { meta = JSON.parse(fs.readFileSync(path.join(sd, f.replace(/\.jsonl$/, '.meta.json')), 'utf8')) || {}; } catch {}
        sources.push({ file: path.join(sd, f), name: f, meta });
      }
    }
  } catch {}
  // US-65: a main-session turn belongs to the US whose window it falls in (see usKeyOf); a sub-agent
  // inherits the window of the Agent/Task tool_use whose id is its meta.toolUseId. No signal → null.
  const agentWin = new Map();
  for (const { file, name: f, meta } of sources) {
    let txt; try { txt = fs.readFileSync(file, 'utf8'); } catch { continue; }
    const objs = [];
    for (const line of txt.split('\n')) {
      if (!line.includes('"usage"') && !(!meta && (line.includes('"tool_use"') || line.includes('"tool_result"')))) continue;
      try { objs.push(JSON.parse(line)); } catch {}
    }
    const failed = new Set();   // a command whose tool_result is an error opens no window
    for (const o of objs) if (o.type === 'user' && Array.isArray(o.message && o.message.content))
      for (const b of o.message.content) if (b && b.type === 'tool_result' && b.is_error) failed.add(b.tool_use_id);
    let cur = null;
    for (const o of objs) {
      let turnUs = cur;
      if (!meta && o.type === 'assistant' && Array.isArray(o.message && o.message.content)) for (const b of o.message.content) {
        if (!b || b.type !== 'tool_use') continue;
        const cmd = b.input && b.input.command;
        if (b.name === 'Agent' || b.name === 'Task') agentWin.set(b.id, cur);
        else if (b.name === 'Bash' && typeof cmd === 'string') for (const seg of cmd.split(/&&|\|\||[;|(\n]/)) {
          // only a command that STARTS with marvin counts (not `git commit -m "… --us …"`); `$var` or a non-US name is no signal
          if (!/^\s*(?:(?:do|then)\s+)?(?:\w+=\S*\s+)*(?:node\s+\S*marvin\.mjs|npx\s+marvin-kb|marvin)(?:\s|$)/.test(seg) || /--dry-run/.test(seg)) continue;
          const op = seg.match(/--us(?:=|\s+)["']?([^\s"']+)/);
          if (/--fechar\b/.test(seg)) cur = null;   // the closing turn still belongs to the window it closes
          else if (op && !/--status|--refinada|--pausar|--ativa\b/.test(seg) && !failed.has(b.id) && /^US-\d+$/.test(usKeyOf(op[1]))) cur = turnUs = usKeyOf(op[1]);
        }
      }
      const m = o.message; if (!m || !m.usage || o.type !== 'assistant') continue;
      const u = m.usage;
      byId.set(m.id || o.uuid, { us: meta ? agentWin.get(meta.toolUseId) || null : o.isSidechain ? null : turnUs, modelo: m.model || '?', dia: (o.timestamp || '').slice(0, 10), sessao: o.sessionId || f, sub: !!(o.isSidechain || meta),
        papel: meta ? (meta.agentType || 'sem papel') : null,
        esforco: [o.effort, meta && meta.effort].find(e => typeof e === 'string' && e) || null,   // US-64: the turn says it; meta is the fallback
        in: u.input_tokens || 0, out: u.output_tokens || 0, cw: u.cache_creation_input_tokens || 0, cr: u.cache_read_input_tokens || 0 });
    }
  }
  const zero = () => ({ in: 0, out: 0, cw: 0, cr: 0, msgs: 0 });
  const add = (a, b) => { a.in += b.in; a.out += b.out; a.cw += b.cw; a.cr += b.cr; a.msgs++; };
  const total = zero(), sub = zero(), byModel = {}, byDay = {}, byRole = {}, sessions = new Set();
  // US-64: per role × model (a role on mixed models gets one line each), the main session as a role,
  // and every general-purpose / role-less turn as a deviation, grouped by session + day + model.
  const byRM = new Map(), desvios = new Map();
  let contextSum = 0;
  const byUs = new Map();   // US-65: key (or null = "sem US") → turns and cost; never apportioned, so the buckets sum to the total
  for (const r of byId.values()) {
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
  return { total, sub, porModelo: byModel, porDia: byDay, porPapel: byRole, porPapelModelo: [...byRM.values()], desvios: [...desvios.values()], porUs: [...byUs.values()], semMedicao, sessoes: sessions.size, custo: cost, contextoMedio: avgContext, transcricoes: files.length };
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
    const gitOut = (cwd, args) => { try { return execSync('git ' + args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
    const repos = repoDirs().filter(r => { try { return fs.statSync(path.join(ROOT, r, '.git')).isDirectory(); } catch { return false; } }).map(r => {
      const cwd = path.join(ROOT, r), cur = gitOut(cwd, 'branch --show-current');
      const names = gitOut(cwd, 'branch --format=%(refname:short)').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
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
  const pointers = [...note.matchAll(/^- \[([^\]]+)\]\(([^)]+)\)(?:\s*[—-]+\s*(.*))?$/gm)];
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
//    The data is a projection of the same state --status prints; the server only answers GET/HEAD on 127.0.0.1.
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
const scrub = (text) => [[ROOT, '.'], [os.homedir(), '~']].reduce((s, [dir, mark]) => [dir, realOf(dir)].filter(Boolean).reduce((t, d) =>
  t.replace(new RegExp(d.split(/[\\/]+/).map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\\\/]+') + '(?![\\w-])', process.platform === 'win32' ? 'gi' : 'g'), () => mark), s), String(text));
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
const panelState = (st, { completo, git, base }) => {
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
  const us = ordered.map(n => {
    const arq = path.resolve(n.arq), up = ancestors(arq), rumo = tree.get(arq)?.rumo;
    const of = (tipo) => { const p = up.find(x => x.tipo === tipo); return p ? chaveOf(p.arq) : null; };
    const stage = n.etapas.find(e => e.estado !== 'feito' && e.estado !== 'reprovado');
    return { chave: chaveOf(n.arq), id: n.id, titulo: n.titulo, estado: n.estado, espera: n.espera, epico: of('epic'), feature: of('feature'), ilha: ilhaOf.get(arq) || null,
      etapas: n.etapas.map(e => ({ etapa: e.nome, papel: e.papel, modelo: e.modelo, estado: e.estado })),
      etapaAtual: stage ? { etapa: stage.nome, papel: stage.papel } : null, rumo: rumo || null, proximo: nextOf.get(arq) || null,
      parada: stalled.has(arq), comEvidencia: n.comEvidencia, perguntas: n.perguntas.length, alertas: count.get(arq) || 0, caminho: relSafe(n.arq) };
  });
  const below = (e) => usNodes.filter(n => ancestors(n.arq).includes(e));
  const group = (e) => { const contagem = countByState(below(e)); return { chave: chaveOf(e.arq), titulo: e.titulo, estado: e.estado, caminho: relSafe(e.arq), contagem, pct: pctOf(contagem) }; };
  const epicos = st.arvore.filter(n => n.tipo === 'epic').map(e => ({ ...group(e), features: st.arvore.filter(f => f.tipo === 'feature' && ancestors(f.arq).includes(e)).map(group) }));
  const keys = new Map(usNodes.map(n => [path.resolve(n.arq), chaveOf(n.arq)]));
  const alertas = st.alertas.map(a => ({ tipo: a.tipo, nivel: a.nivel, us: a.nos.map(x => keys.get(path.resolve(x))).filter(Boolean), texto: scrub(a.texto), dica: null }));
  if (base && base.why.length) alertas.push({ tipo: 'base-desatualizada', nivel: 'aviso', us: [], texto: scrub('Base desatualizada (' + base.why.join('; ') + '): o /retomar sincroniza'), dica: null });
  const g = st.grafo;
  const grafo = !completo ? null : g && st.impacto
    ? { situacao: 'ok', nos: g.nos, docs: g.docs, extraidoEm: g.mtime, idade: g.idade, velho: st.grafoAlerta ? st.grafoAlerta.velho : null }
    : { situacao: g ? 'ilegivel' : 'sem-grafo', nos: null, docs: null, extraidoEm: null, idade: null, velho: null };
  return { completo, projeto: path.basename(ROOT), marvin: SELF_VERSION, git, release: st.release, contagem: countByState(usNodes), us, epicos,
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
  const body = (k) => (sec.get(k) || []).join('\n');
  const html = (k) => body(k).replace(/_\([^)]*\)_/g, '').trim() ? mdToHtml(body(k), card.caminho, links) : null;
  const byId = new Map();
  for (const n of st.nodes) if (n.tipo === 'us' && n.id && !byId.has(n.id)) byId.set(n.id, n);
  return { us: card, porqueHtml: html('*Por quê'), prontoHtml: html('*Pronto quando'), timeHtml: html('Time'), rumoHtml: html('Rumo'),
    evidenciaHtml: node.comEvidencia ? mdToHtml(body('Evidência'), card.caminho, links) : null, perguntas: node.perguntas,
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
  const files = [...panelFiles(), path.join(ROOT, 'AGENTS.md'), path.join(ROOT, 'CLAUDE.md'), ...agents, path.join(ROOT, 'graphify-out', 'graph.json')];
  // The local day is part of it, so the ages turn at midnight.
  return { git, files, all: [days(new Date(2000, 0, 1)), git, ...files.map(stamp)].join('\n') };
};

const PANEL_HEADERS = {
  'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
};
const PANEL_CLIENTS = 32;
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
  let version = 0, gate = '', body = '', etag = '', last = null, seen = '', gitSeen = null, git = null, reread = 0;
  const clients = new Set();
  let timers = null, settling = false, partial = true, lastError = '', failedAt = null;
  const event = (name) => `event: ${name}\ndata: {"versao":${version}}\n\n`;
  const recompute = (sig, completo = true) => {
    seen = sig.all;
    if (completo) partial = false;
    try {
      const before = textReads;
      repoDirsCache = undefined;
      if (sig.git !== gitSeen) { git = gitDirs ? readGit() : null; gitSeen = sig.git; }
      const st = computeStatus({ gastos: false, grafo: completo, base: completo, dentro: insideProject });
      const data = panelState(st, { completo, git, base: completo ? staleBase() : null });
      // The gate covers the notes' text too: a new *Por quê* changes an open US page without changing the state.
      const next = sha1(JSON.stringify(data) + st.nodes.map(n => { try { return readText(n.arq); } catch { return ''; } }).join('\0'));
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
    if (route === '/api/saude') return json(JSON.stringify({ marvin: SELF_VERSION, projeto: path.basename(ROOT), raiz: rootId }));
    if (route === '/api/estado') {
      refresh();
      if (!last) return noState();
      // The first screen goes out before the graph and the base are computed; a moment later, so an open US page is served too.
      if (partial) res.on('finish', () => setTimeout(() => { if (partial) recompute(panelSignature(gitDirs)); }, 100));
      const extra = { ETag: etag, 'X-Marvin-Lidos': String(reread) };
      if (req.headers['if-none-match'] === etag) return send(res, 304, null, undefined, { ...cache, ...extra });
      return json(body, extra);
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
    info('observaria: os .md de ' + (path.relative(ROOT, DOCS) || '.') + ', AGENTS.md, CLAUDE.md, .claude/agents, graphify-out/graph.json e o git');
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
<header class="topo">
  <div class="linha1">
    <p class="projeto" id="projeto">Marvin</p>
    <nav class="abas" aria-label="Visões">
      <a href="#/quadro" data-aba="quadro">Quadro</a>
      <a href="#/epicos" data-aba="epicos">Por épico</a>
      <a href="#/alertas" data-aba="alertas">Alertas <span class="contador" id="n-alertas">…</span></a>
    </nav>
    <p class="ramo" id="ramo"></p>
    <p class="ligacao" id="ligacao">conectando…</p>
    <button type="button" id="tema" class="botao">Tema: auto</button>
  </div>
  <p class="linha2" id="meta"></p>
</header>
<div id="aviso" class="faixa" hidden></div>
<main id="conteudo" tabindex="-1" aria-busy="true">
  <h1>Painel</h1>
  <p>Carregando o projeto…</p>
  <div class="esqueleto"></div>
  <div class="esqueleto"></div>
  <div class="esqueleto"></div>
</main>
<div id="anuncio" class="so-leitor" aria-live="polite"></div>
<noscript><p class="faixa warn">O painel precisa de JavaScript.</p></noscript>
<script src="/painel.js"></script>
</body>
</html>`;
}
function panelCss() {
  return String.raw`:root{color-scheme:light;--bg:#f4f5f7;--surface:#fff;--surface2:#eaecf0;--text:#171a1f;--muted:#4a515c;--subtle:#5a616d;--border:#d3d7de;--control:#7a828f;--accent:#1f54c9;--on-accent:#fff;--ok:#146c36;--okbg:#e2f3e7;--warn:#855300;--warnbg:#fdf0d5;--err:#b4232a;--errbg:#fce8e8;--info:#1f54c9;--infobg:#e6edfb;
--sans:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--mono:ui-monospace,"Cascadia Mono",Menlo,Consolas,monospace;
--f-xs:.75rem;--f-sm:.875rem;--f-md:1rem;--f-lg:1.0625rem;--f-xl:1.5rem;--margem:24px}
@media (prefers-color-scheme:dark){:root:not([data-tema=claro]){color-scheme:dark;--bg:#14161a;--surface:#1d2026;--surface2:#272b33;--text:#eceef2;--muted:#bcc2cc;--subtle:#a2a9b5;--border:#363b45;--control:#737b89;--accent:#8db0ff;--on-accent:#0d1526;--ok:#6fd391;--okbg:#16301f;--warn:#f0bd5a;--warnbg:#352a10;--err:#ff9b95;--errbg:#3b1d1f;--info:#8db0ff;--infobg:#1b2744}}
:root[data-tema=escuro]{color-scheme:dark;--bg:#14161a;--surface:#1d2026;--surface2:#272b33;--text:#eceef2;--muted:#bcc2cc;--subtle:#a2a9b5;--border:#363b45;--control:#737b89;--accent:#8db0ff;--on-accent:#0d1526;--ok:#6fd391;--okbg:#16301f;--warn:#f0bd5a;--warnbg:#352a10;--err:#ff9b95;--errbg:#3b1d1f;--info:#8db0ff;--infobg:#1b2744}
*,*::before,*::after{box-sizing:border-box}
html{overflow-wrap:anywhere;overflow-anchor:none}
body{margin:0;background:var(--bg);color:var(--text);font:400 var(--f-md)/1.6 var(--sans)}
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

/* header */
.topo{background:var(--surface);border-bottom:1px solid var(--border);padding:8px var(--margem) 6px}
.linha1{display:flex;flex-wrap:wrap;align-items:center;gap:4px 16px}
.projeto{font-size:var(--f-lg);font-weight:700;line-height:1.3}
.abas{display:flex;gap:4px}
.abas a{display:flex;align-items:center;justify-content:center;gap:6px;min-height:36px;padding:4px 14px;border-radius:6px;color:var(--muted);text-decoration:none;font-size:var(--f-sm);font-weight:600}
.abas a:hover{background:var(--surface2)}
.abas a[aria-current=page]{background:var(--accent);color:var(--on-accent)}
.contador{font-size:var(--f-xs);min-width:22px;padding:0 6px;border-radius:10px;background:var(--surface2);color:var(--text);text-align:center}
.ramo{margin-left:auto;font:500 var(--f-xs)/1.4 var(--mono);color:var(--muted)}
.ligacao{font-size:var(--f-xs);color:var(--muted)}
.linha2{display:flex;flex-wrap:wrap;gap:0 16px;font-size:var(--f-xs);color:var(--subtle);margin-top:2px}
.linha2 .alto{color:var(--warn);font-weight:600}

.faixa{padding:8px var(--margem);font-size:var(--f-sm);background:var(--infobg);border-bottom:1px solid var(--info);display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center}
.faixa.warn{background:var(--warnbg);border-color:var(--warn)}
.faixa.err{background:var(--errbg);border-color:var(--err)}
.fixa{position:sticky;top:0;z-index:20}
main{padding:16px var(--margem) 48px}
.esqueleto{height:96px;margin-top:12px;border-radius:8px;background:var(--surface2)}
.caixa{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:16px;max-width:640px}
.caixa.err{border-color:var(--err);background:var(--errbg)}
.vazio{color:var(--subtle);font-size:var(--f-sm);padding:12px 4px;text-align:center}
.invalidos{border:2px solid var(--err);background:var(--errbg);border-radius:8px;padding:10px 12px;margin-bottom:12px;font-size:var(--f-sm)}
.invalidos ul{list-style:none;display:flex;flex-wrap:wrap;gap:4px 20px}

/* board */
.quadro{display:grid;gap:12px;align-items:start;grid-template-columns:minmax(0,1.5fr) minmax(0,1.15fr) minmax(0,1fr) minmax(0,1fr) minmax(0,.9fr)}
.quadro>*{min-width:0}
.col{background:var(--surface2);border-radius:8px;padding:8px;border-top:3px solid var(--border)}
.col-ativa{border-top-color:var(--accent)}
.col-refinada{border-top-color:var(--control)}
.col>h2,.col>summary{padding:4px 4px 8px}
.col>summary{cursor:pointer}
.col>summary h2{display:inline}
.n{color:var(--subtle);font-weight:500}
.sub{font-size:var(--f-xs);color:var(--subtle);padding:0 4px 8px;margin-top:-6px}
.cards{list-style:none;display:flex;flex-direction:column;gap:8px}
.fila{counter-reset:fila}
.fila>li{counter-increment:fila}
.fila .id::before{content:counter(fila);display:inline-block;min-width:22px;margin-right:8px;padding:0 4px;text-align:center;border-radius:11px;background:var(--text);color:var(--surface);font-weight:700}

.card{position:relative;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:12px;font-size:var(--f-sm);line-height:1.45;transition:border-color .15s}
.card:hover{border-color:var(--accent)}
.card:focus-within{outline:2px solid var(--accent);outline-offset:2px}
.card.parada{border-left:4px solid var(--warn)}
.card .cab{display:flex;justify-content:space-between;gap:8px;font-size:var(--f-xs);color:var(--subtle)}
.id{font-family:var(--mono);font-weight:600;color:var(--muted)}
.card h3{margin:4px 0 2px;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
.card h3 a{color:var(--text);text-decoration:none}
.card h3 a::after{content:"";position:absolute;inset:0;border-radius:8px}
.card h3 a:focus-visible{outline:none}
.col-ativa .card h3{font-size:var(--f-md)}
.trilha{font-size:var(--f-xs);color:var(--subtle)}
.segs{display:flex;gap:2px;align-items:center;height:12px;margin:8px 0 2px}
.segs span{flex:1;min-width:2px;height:8px;border-radius:2px;border:1px solid var(--control)}
.segs span.feito{background:var(--ok);border-color:var(--ok)}
.segs span.atual{background:var(--accent);border-color:var(--accent);height:12px}
.segs span.reprovado{border-color:var(--err);background:repeating-linear-gradient(45deg,var(--err),var(--err) 2px,transparent 2px,transparent 4px)}
.etapa{font-size:var(--f-xs);color:var(--muted)}
.prox{margin-top:8px;padding:8px 10px;border-radius:6px;background:var(--infobg)}
.prox b{display:block;font-size:var(--f-xs);color:var(--accent)}
.prox p{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;overflow:hidden}
.prox.sem{background:var(--surface2);color:var(--muted);font-size:var(--f-xs)}
.chips{list-style:none;display:flex;flex-wrap:wrap;gap:4px;margin-top:8px}
.chip{display:inline-block;font-size:var(--f-xs);line-height:1.4;font-weight:500;padding:2px 8px;border-radius:4px;background:var(--surface2);color:var(--text)}
.chip.warn{background:var(--warnbg);color:var(--warn)}
.chip.erro{background:var(--errbg);color:var(--err)}
.chip.aviso{background:var(--warnbg);color:var(--warn)}
.chip.info{background:var(--infobg);color:var(--info)}
.chip.ok{background:var(--okbg);color:var(--ok)}
.mais{width:100%;margin-top:8px}

.encerradas{background:transparent;padding:0;border:0}
.encerradas>h2{padding:7px 4px 8px}
.pilha{margin-bottom:12px}
.pilha>summary{cursor:pointer;background:var(--surface);border:1px solid var(--control);border-radius:8px;padding:10px 12px;font-weight:600;font-size:var(--f-sm);box-shadow:3px 3px 0 var(--surface2),4px 4px 0 var(--control),7px 7px 0 var(--surface2),8px 8px 0 var(--control);margin:0 8px 10px 0}
.pilha[open]>summary{box-shadow:none;margin:0 0 6px}
.linhas{list-style:none}
.linhas li{border-bottom:1px solid var(--border);background:var(--surface)}
.linhas a{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px;padding:6px 8px;text-decoration:none;color:var(--text);font-size:var(--f-sm);line-height:1.45}
.linhas a:hover{background:var(--infobg)}
.linhas .nome{flex:1 1 12ch;min-width:0}
.linhas .meta{font-size:var(--f-xs);color:var(--subtle)}

/* epics */
.epicos{display:grid;grid-template-columns:300px minmax(0,1fr);gap:24px;align-items:start}
.lista-epicos ul{list-style:none;display:flex;flex-direction:column;gap:6px}
.lista-epicos a{display:block;background:var(--surface);border:1px solid var(--border);border-left:4px solid var(--border);border-radius:8px;padding:8px 12px;text-decoration:none;color:var(--text);font-size:var(--f-sm);line-height:1.45}
.lista-epicos a:hover{border-color:var(--accent)}
.lista-epicos a[aria-current=true]{border-left-color:var(--accent);background:var(--infobg)}
.lista-epicos strong{display:block}
.lista-epicos .meta{display:flex;justify-content:space-between;gap:8px;font-size:var(--f-xs);color:var(--muted)}
.barra{display:block;height:6px;border-radius:3px;background:var(--surface2);border:1px solid var(--control);overflow:hidden;margin:4px 0}
.barra i{display:block;height:100%;background:var(--ok)}
.barra.grande{height:12px;border-radius:6px;margin:10px 0 6px}
.dist{display:flex;flex-wrap:wrap;gap:4px;margin:8px 0 16px}
.feature{background:var(--surface);border:1px solid var(--border);border-radius:8px;margin-bottom:8px}
.feature>summary{cursor:pointer;padding:10px 12px}
.feature>summary h2{display:inline;font-size:var(--f-md)}
.feature>summary .meta{font-size:var(--f-xs);color:var(--subtle);margin-left:8px}
.feature .corpo{padding:0 12px 10px}
.sub-enc>summary{cursor:pointer;font-size:var(--f-sm);color:var(--muted);padding:6px 8px}
.voltar{display:inline-block;font-size:var(--f-sm);padding:6px 0;margin-bottom:4px}

/* alerts */
.alertas{max-width:900px}
.alertas h2{margin:16px 0 8px}
.alertas summary{cursor:pointer}
.alertas summary h2{display:inline-block}
.alertas ul.grupo{list-style:none;display:flex;flex-direction:column;gap:8px}
.alerta{border:1px solid var(--border);border-left:4px solid var(--info);background:var(--infobg);border-radius:8px;padding:10px 14px;font-size:var(--f-sm)}
.alerta.erro{border-left-color:var(--err);background:var(--errbg)}
.alerta.aviso{border-left-color:var(--warn);background:var(--warnbg)}
.alerta h3{font-size:var(--f-md)}
.alerta .dica{font-family:var(--mono);font-size:var(--f-xs);margin-top:4px;color:var(--muted)}
.alerta .quem{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:4px;font-family:var(--mono);font-weight:600}
.nota{padding:10px 14px;border:1px dashed var(--control);border-radius:8px;font-size:var(--f-sm);margin-top:12px}

/* US page */
.us-cab{margin-bottom:16px}
.us-cab h1{margin:4px 0}
.us-cab .meta{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:var(--f-sm);color:var(--muted);align-items:center}
.us-cab .segs{max-width:640px;height:18px;margin:12px 0 4px}
.us-cab .segs span{height:12px}
.us-cab .segs span.atual{height:18px}
.estado{font-size:var(--f-sm)}
.us{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:16px;align-items:start}
.us>div,.us>aside{min-width:0;display:flex;flex-direction:column;gap:12px}
.secao{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:16px;min-width:0}
.secao>h2{margin-bottom:8px}
.secao h3{margin:12px 0 4px}
.secao aside{font-size:var(--f-sm)}
aside .secao{font-size:var(--f-sm)}
.lista{list-style:none}
.lista li{padding:5px 0;border-bottom:1px solid var(--border)}
.lista li:last-child{border-bottom:0}
.md{max-width:72ch;overflow-wrap:anywhere}
.md>*{margin:0 0 10px}
.md>*:last-child{margin-bottom:0}
.md ul,.md ol{padding-left:22px}
.md li{margin-bottom:4px}
.md code{font-family:var(--mono);font-size:.875em;background:var(--surface2);border-radius:4px;padding:1px 4px}
.md pre{margin:0;padding:10px 12px;background:var(--surface2);border-radius:6px;font-size:var(--f-sm);line-height:1.5}
.md pre code{padding:0;background:none;overflow-wrap:normal}
.md table{border-collapse:collapse;font-size:var(--f-sm);line-height:1.45;min-width:100%}
.md th,.md td{border:1px solid var(--border);padding:5px 8px;text-align:left;vertical-align:top;overflow-wrap:normal;min-width:7ch}
.md th{background:var(--surface2)}
.md td code{white-space:nowrap}
.rolagem{overflow-x:auto;max-width:100%}

.mudou{outline:2px solid var(--accent);outline-offset:1px}

@media (max-width:1279px){.quadro{grid-template-columns:repeat(3,minmax(0,1fr))}}
@media (max-width:999px){.us{grid-template-columns:minmax(0,1fr)}}
@media (max-width:899px){
  .epicos{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:719px){
  .alerta .quem a{display:inline-flex;align-items:center;min-height:44px}
  :root{--margem:12px}
  .quadro{grid-template-columns:minmax(0,1fr)}
  .projeto{flex:1 1 auto;min-width:0}
  #tema{order:1;min-height:44px}
  .abas{order:2;width:100%}
  .abas a{flex:1;min-height:44px;padding:4px}
  .ramo{order:3;margin-left:0}
  .ligacao{order:4}
  .col>summary,.pilha>summary,.feature>summary,.sub-enc>summary,.alertas summary{min-height:44px;padding-top:11px;padding-bottom:11px}
  .linhas a,.botao,.lista-epicos a,.voltar{min-height:44px}
  .voltar{padding-top:10px}
  .encerradas>h2{padding-top:0}
}
@media (prefers-reduced-motion:reduce){*,*::before,*::after{transition:none !important;animation:none !important;scroll-behavior:auto !important}}`;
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
  const LEVELS = [['erro', '✕', 'Erros'], ['aviso', '▲', 'Avisos'], ['info', '●', 'Informações']];
  const PAGE = 30;
  const NO_EPIC = '-';

  const $ = id => document.getElementById(id);
  const main = $('conteudo');
  const narrow = window.matchMedia('(max-width: 719px)');
  const oneColumn = window.matchMedia('(max-width: 899px)');

  let data = null, etag = null, dataAt = null, reqSeq = 0, applied = 0;
  let usData = null, usKey = null, usSeq = 0, usMissing = false, usError = null;
  let source = null, retryTimer = null, offline = false, loadError = null;
  let route = parseRoute(), hash = location.hash;
  let pointer = null;

  // Screen state (open items, page sizes, scroll) survives F5; it belongs to the browser only.
  const ui = { open: {}, more: {}, scroll: {} };
  try { Object.assign(ui, JSON.parse(sessionStorage.getItem('painel') || '{}')); } catch (e) { /* private mode */ }
  function persist() { try { sessionStorage.setItem('painel', JSON.stringify(ui)); } catch (e) { /* private mode */ } }

  // ---------- DOM helpers ----------
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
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
  const age = rumo => !rumo || rumo.idade === null || rumo.idade === undefined ? 'sem Rumo' : rumo.idade === 0 ? 'hoje' : 'há\u00a0' + rumo.idade + '\u00a0d';
  const clean = s => String(s || '').replace(/\*\*|`/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');
  const usHref = key => '#/us/' + encodeURIComponent(key);
  const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);

  function epicTitle(key) { const e = data.epicos.find(x => x.chave === key); return e ? e.titulo : key; }
  function trail(u) {
    const parts = [];
    if (!u.epico) parts.push('Sem épico');
    else {
      const e = data.epicos.find(x => x.chave === u.epico);
      const f = e && e.features.find(x => x.chave === u.feature);
      parts.push((e ? e.titulo : u.epico) + (f ? ' › ' + f.titulo : ''));
    }
    if (u.ilha) parts.push('ilha ' + u.ilha);
    return parts.join(' · ');
  }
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
  function segments(s) {
    return s.classes.length ? h('div', { class: 'segs', role: 'img', 'aria-label': s.label }, s.classes.map(c => h('span', { class: c }))) : null;
  }

  // ---------- cards and rows ----------
  function cardModel(u) {
    const chips = [];
    if (u.parada) chips.push(['warn', '⏲ parada' + (u.rumo ? ' há ' + u.rumo.idade + ' d' : ', sem Rumo')]);
    if (u.alertas > 0) {
      const mine = data.alertas.filter(a => a.us.includes(u.chave));
      const level = LEVELS.map(l => l[0]).find(l => mine.some(a => a.nivel === l)) || 'aviso';
      chips.push([level, LEVELS.find(l => l[0] === level)[1] + ' ' + plural(u.alertas, 'alerta', 'alertas')]);
    }
    if (u.estado === 'ativa' && u.comEvidencia) chips.push(['ok', 'Evidência preenchida']);
    if (u.perguntas > 0) chips.push(['info', '❓ ' + plural(u.perguntas, 'pergunta', 'perguntas')]);
    if (u.estado === 'pausada' && u.espera) chips.push(['', 'espera: ' + clean(u.espera)]);
    return {
      key: u.chave, id: u.id, name: usName(u.titulo), age: age(u.rumo), trail: trail(u), steps: steps(u), late: !!u.parada, chips,
      next: u.estado === 'ativa' ? (u.proximo ? clean(u.proximo) : '') : null
    };
  }
  function cardItem(u) {
    const m = cardModel(u);
    return {
      k: 'us:' + m.key, sig: m, flash: true,
      make: () => h('li', { class: 'card' + (m.late ? ' parada' : ''), 'data-a': true },
        h('article', null,
          h('div', { class: 'cab' }, h('span', { class: 'id', text: m.id || '' }), h('span', { text: m.age })),
          h('h3', null, h('a', { href: usHref(m.key), 'data-f': 'link', text: m.name })),
          h('p', { class: 'trilha', text: m.trail }),
          segments(m.steps),
          h('p', { class: 'etapa', text: m.steps.text }),
          m.next === null ? null : m.next
            ? h('div', { class: 'prox' }, h('b', { text: 'Próximo passo' }), h('p', { text: m.next }))
            : h('div', { class: 'prox sem', text: 'Próximo passo: não está na nota' }),
          m.chips.length ? h('ul', { class: 'chips' }, m.chips.map(c => h('li', { class: 'chip ' + c[0], text: c[1] }))) : null))
    };
  }
  function rowItem(u, full) {
    const s = full ? steps(u) : null;
    const m = { key: u.chave, id: u.id, name: usName(u.titulo), meta: full ? [stateName(u.estado), u.etapaAtual ? u.etapaAtual.etapa : s.text, age(u.rumo)].join(' · ') : '', late: full && !!u.parada };
    return {
      k: 'us:' + m.key, sig: m, flash: true,
      make: () => h('li', { 'data-a': true }, h('a', { href: usHref(m.key), 'data-f': 'link' },
        h('span', { class: 'id', text: m.id || '' }), h('span', { class: 'nome', text: m.name }),
        m.meta ? h('span', { class: 'meta', text: m.meta }) : null,
        m.late ? h('span', { class: 'chip warn', text: '⏲ parada' }) : null))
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
        type: 'button', class: 'botao mais', 'data-f': 'more', text: 'Mostrar mais ' + Math.min(PAGE, p.rest) + ' (' + p.rest + ' restantes)',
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
      !items.length && emptyText ? { k: 'vazio:' + listKey, make: () => h('p', { class: 'vazio', text: emptyText }) } : null,
      moreItem(listKey, p)
    ];
  }

  // ---------- board ----------
  function column(state, title, cardsOf, live, opts) {
    const n = data.contagem[state] || 0;
    const key = 'col:' + state;
    const isNarrow = narrow.matches;
    return {
      k: key,
      sig: isNarrow,
      make: () => {
        const head = h('h2', { tabindex: '-1' }, title, ' ', h('span', { class: 'n' }));
        const body = h('div', { class: 'corpo' });
        return isNarrow
          ? details(key, state === 'ativa' || state === 'refinada', { class: 'col col-' + state }, h('summary', { 'data-f': 'sum' }, head), body)
          : h('section', { class: 'col col-' + state }, head, body);
      },
      update: el => {
        setText(el.querySelector('h2 .n'), '· ' + n);
        sync(el.querySelector('.corpo'), [
          opts.sub && cardsOf.length ? { k: 'sub', make: () => h('p', { class: 'sub', text: opts.sub }) } : null,
          ...listItems(key, opts.ordered ? 'ol' : 'ul', 'cards' + (opts.ordered ? ' fila' : ''), cardsOf.map(u => ({ item: () => cardItem(u) })), opts.empty, live)
        ], false);
      }
    };
  }
  function stack(state, label, list, live) {
    const key = 'pilha:' + state;
    return {
      k: key,
      make: () => details(key, false, { class: 'pilha' }, h('summary', { 'data-f': 'sum' }), h('div', { class: 'corpo' })),
      update: el => {
        setText(el.querySelector('summary'), label + ' (' + (data.contagem[state] || 0) + ')');
        sync(el.querySelector('.corpo'), el.open ? listItems(key, 'ul', 'linhas', list.map(u => ({ item: () => rowItem(u, false) })), 'Nada aqui', live) : [], false);
      }
    };
  }
  function viewBoard(live) {
    const by = {};
    for (const s of STATES) by[s] = [];
    const invalid = [];
    for (const u of data.us) (by[u.estado] || invalid).push(u);
    const total = data.contagem.total;
    sync(main, [
      { k: 'h1', make: () => h('h1', { class: 'so-leitor', tabindex: '-1', text: 'Quadro' }) },
      !total ? { k: 'sem-us', make: () => h('div', { class: 'caixa' }, h('p', null, 'Nenhuma US ainda. Crie a primeira com ', h('code', { class: 'mono', text: 'marvin --us <caminho>' }), '.')) } : null,
      invalid.length ? {
        k: 'invalidos', sig: invalid.map(u => [u.chave, u.id, u.titulo, u.estado]),
        make: () => h('div', { class: 'invalidos' }, h('strong', { text: '✕ ' + plural(invalid.length, 'US com estado inválido', 'US com estado inválido') }),
          h('ul', null, invalid.map(u => h('li', { 'data-k': 'us:' + u.chave },
            h('a', { href: usHref(u.chave), 'data-f': 'link', text: usLabel(u) }), ' · estado escrito: ', h('code', { class: 'mono', text: u.estado || '(vazio)' })))))
      } : null,
      total ? {
        k: 'quadro',
        make: () => h('div', { class: 'quadro' }),
        update: el => sync(el, [
          column('ativa', 'Em andamento', by.ativa, live, { empty: 'Nada em andamento' }),
          column('refinada', 'Fila', by.refinada, live, { empty: 'Fila vazia', sub: 'a seguir', ordered: true }),
          column('pausada', 'Pausadas', by.pausada, live, { empty: 'Nenhuma pausada' }),
          column('anotada', 'Anotadas', by.anotada, live, { empty: 'Nenhuma anotada' }),
          {
            k: 'encerradas',
            make: () => h('section', { class: 'col encerradas' }, h('h2', { tabindex: '-1', text: 'Encerradas' }), h('div', { class: 'corpo' })),
            update: e => sync(e.querySelector('.corpo'), [
              stack('concluida', 'Concluídas', by.concluida, live),
              stack('cancelada', 'Canceladas', by.cancelada, live)
            ], false)
          }
        ], false)
      } : null
    ], false);
  }

  // ---------- epics ----------
  function countOf(list) {
    const c = { total: list.length, invalida: 0 };
    for (const s of STATES) c[s] = 0;
    for (const u of list) if (STATES.includes(u.estado)) c[u.estado]++; else c.invalida++;
    return c;
  }
  function epicList() {
    // Work in progress first, then what still has open US, then the finished ones; the server order breaks ties.
    const rank = c => c.ativa ? 0 : c.refinada || c.pausada || c.anotada ? 1 : 2;
    const list = data.epicos.map(e => ({ key: e.chave, title: e.titulo, contagem: e.contagem, pct: e.pct, features: e.features }))
      .sort((a, b) => rank(a.contagem) - rank(b.contagem));
    const orphans = data.us.filter(u => !u.epico);
    if (orphans.length) {
      const c = countOf(orphans);
      const div = c.total - c.cancelada;
      list.push({ key: NO_EPIC, title: 'Sem épico', contagem: c, pct: div ? Math.round(100 * c.concluida / div) : 0, features: [] });
    }
    return list;
  }
  // Only cancelled USs (or none) is not a delay: no "0 de 0 · 0%".
  const progress = (c, pct) => c.total > c.cancelada ? done(c) + ' · ' + pct + '%' : c.total ? 'só canceladas' : 'sem US';
  function bar(pct, label, big) {
    const fill = h('i');
    fill.style.width = pct + '%';
    return h('span', { class: 'barra' + (big ? ' grande' : ''), role: 'progressbar', 'aria-valuenow': pct, 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-label': 'Progresso de ' + label }, fill);
  }
  const done = c => c.concluida + ' de ' + (c.total - c.cancelada);
  const distribution = c => STATES.concat('invalida').filter(s => c[s]).map(s => c[s] + ' ' + (c[s] === 1 && s !== 'refinada' ? (s === 'invalida' ? 'inválida' : NAMES[s]) : PLURAL[s]));

  function usList(listKey, list, live) {
    const open = list.filter(u => u.estado !== 'concluida' && u.estado !== 'cancelada');
    const closed = list.filter(u => u.estado === 'concluida' || u.estado === 'cancelada');
    const rank = u => { const i = ['ativa', 'refinada', 'pausada', 'anotada'].indexOf(u.estado); return i < 0 ? -1 : i; };
    open.sort((a, b) => rank(a) - rank(b));
    const sub = 'enc:' + listKey;
    return [
      ...(open.length ? listItems(listKey, 'ul', 'linhas', open.map(u => ({ item: () => rowItem(u, true) })), '', live) : []),
      closed.length ? {
        k: sub,
        make: () => details(sub, false, { class: 'sub-enc' }, h('summary', { 'data-f': 'sum' }), h('div', { class: 'corpo' })),
        update: el => {
          setText(el.querySelector('summary'), 'Encerradas (' + closed.length + ')');
          sync(el.querySelector('.corpo'), el.open ? listItems(sub, 'ul', 'linhas', closed.map(u => ({ item: () => rowItem(u, true) })), '', live) : [], false);
        }
      } : null
    ];
  }
  function viewEpics(live) {
    const list = epicList();
    const wanted = route.key;
    const single = oneColumn.matches;
    let cur = list.find(e => e.key === wanted);
    if (!cur && !single) cur = list.find(e => e.contagem.ativa > 0) || list[0];
    const showList = !single || !wanted;
    const showDetail = cur && (!single || wanted);

    sync(main, [
      !list.length ? { k: 'sem', make: () => h('div', { class: 'caixa' }, h('h1', { tabindex: '-1', text: 'Por épico' }), h('p', { text: 'Nenhuma US ainda.' })) } : null,
      list.length ? {
        k: 'epicos',
        make: () => h('div', { class: 'epicos' }),
        update: box => sync(box, [
          showList ? {
            k: 'lista',
            make: () => h('nav', { class: 'lista-epicos', 'aria-label': 'Épicos' }, single ? h('h1', { tabindex: '-1', text: 'Épicos' }) : null, h('ul', { 'data-c': 'epicos' })),
            update: nav => sync(nav.querySelector('ul'), list.map(e => {
              const m = { key: e.key, title: e.title, c: e.contagem, pct: e.pct, on: !!(showDetail && cur.key === e.key) };
              return {
                k: 'ep:' + e.key, sig: m, flash: true,
                make: () => h('li', { 'data-a': true }, h('a', { href: '#/epicos/' + encodeURIComponent(m.key), 'data-f': 'link', 'aria-current': m.on ? 'true' : null },
                  h('strong', { text: m.title }), bar(m.pct, m.title),
                  h('span', { class: 'meta' }, h('span', { text: progress(m.c, m.pct) }), m.c.ativa ? h('span', { class: 'chip info', text: plural(m.c.ativa, 'ativa', 'ativas') }) : null)))
              };
            }), live)
          } : null,
          showDetail ? {
            k: 'det:' + cur.key,
            make: () => h('div', { class: 'detalhe' }),
            update: el => {
              const mine = data.us.filter(u => cur.key === NO_EPIC ? !u.epico : u.epico === cur.key);
              const direct = mine.filter(u => !cur.features.some(f => f.chave === u.feature));
              const c = cur.contagem;
              sync(el, [
                single ? { k: 'volta', make: () => h('a', { class: 'voltar', href: '#/epicos', 'data-f': 'link', text: '← Épicos' }) } : null,
                {
                  k: 'resumo', sig: [cur.title, c, cur.pct],
                  make: () => h('div', null, h('h1', { tabindex: '-1', text: cur.title }), bar(cur.pct, cur.title, true),
                    h('p', { text: c.total > c.cancelada ? cur.pct + '% · ' + done(c) + ' concluídas (canceladas fora da conta)' : progress(c, cur.pct) }),
                    h('div', { class: 'dist' }, distribution(c).map(t => h('span', { class: 'chip', text: t }))))
                },
                ...cur.features.map(f => {
                  const us = mine.filter(u => u.feature === f.chave);
                  const key = 'ft:' + f.chave;
                  return {
                    k: key,
                    make: () => details(key, us.some(u => u.estado === 'ativa' || u.estado === 'refinada'), { class: 'feature' },
                      h('summary', { 'data-f': 'sum' }, h('h2', { text: f.titulo }), h('span', { class: 'meta' })), h('div', { class: 'corpo' })),
                    update: d => {
                      const active = countOf(us).ativa;
                      setText(d.querySelector('summary .meta'), progress(f.contagem, f.pct) + (active ? ' · ' + plural(active, 'ativa', 'ativas') : ''));
                      sync(d.querySelector('.corpo'), d.open ? usList(key, us, live) : [], false);
                    }
                  };
                }),
                direct.length ? {
                  k: 'direto',
                  make: () => h('section', { class: 'feature' }, h('div', { class: 'corpo' }, h('h2', { text: cur.key === NO_EPIC ? 'US sem épico' : 'Direto no épico' }), h('div'))),
                  update: s => sync(s.querySelector('.corpo>div'), usList('direto:' + cur.key, direct, live), false)
                } : null
              ], false);
            }
          } : null
        ], false)
      } : null
    ], false);
  }

  // ---------- alerts ----------
  function alertItem(a) {
    const who = a.us.map(k => { const u = data.us.find(x => x.chave === k); return { key: k, label: u ? usLabel(u) : k }; });
    const m = { a, who };
    return {
      k: 'al:' + a.tipo + '|' + a.us.join(',') + '|' + a.texto, sig: m, flash: true,
      make: () => h('li', { class: 'alerta ' + a.nivel, 'data-a': true },
        h('h3', { text: ALERT_TITLES[a.tipo] || a.tipo }),
        h('p', { text: a.texto }),
        a.dica ? h('p', { class: 'dica', text: a.dica }) : null,
        who.length ? h('p', { class: 'quem' }, who.map((w, i) => h('a', { href: usHref(w.key), 'data-f': 'us' + i, text: w.label }))) : null)
    };
  }
  function viewAlerts(live) {
    const complete = data.completo;
    const noGraph = complete && (!data.grafo || data.grafo.situacao !== 'ok');
    sync(main, [{
      k: 'alertas',
      make: () => h('div', { class: 'alertas' }),
      update: box => sync(box, [
        { k: 'h1', make: () => h('h1', { tabindex: '-1', text: 'Alertas' }) },
        !complete ? { k: 'calc', make: () => h('p', { class: 'nota', text: 'Calculando alertas e grafo… a lista abaixo ainda está incompleta.' }) } : null,
        noGraph ? { k: 'sem-grafo', make: () => h('p', { class: 'nota', text: 'Colisão entre US não foi calculada: sem grafo.' }) } : null,
        complete && !data.alertas.length ? { k: 'nenhum', make: () => h('p', { class: 'nota', text: '✓ Nenhum alerta' }) } : null,
        ...LEVELS.map(([level, icon, title]) => {
          const list = data.alertas.filter(a => a.nivel === level);
          if (!list.length) return null;
          const key = 'nivel:' + level;
          return {
            k: key,
            make: () => {
              const head = h('h2', { tabindex: '-1' }, h('span', { 'aria-hidden': 'true', text: icon + ' ' }), title, ' ', h('span', { class: 'n' }));
              const ul = h('ul', { class: 'grupo', 'data-c': key });
              return level === 'info' ? details(key, false, null, h('summary', { 'data-f': 'sum' }, head), ul) : h('section', null, head, ul);
            },
            update: el => { setText(el.querySelector('h2 .n'), '· ' + list.length); sync(el.querySelector('ul'), list.map(alertItem), live); }
          };
        })
      ], false)
    }], false);
  }

  // ---------- US page ----------
  function section(key, title, sigValue, body) {
    return {
      k: key, sig: sigValue, flash: true,
      make: () => h('section', { class: 'secao', 'data-a': true }, h('h2', { tabindex: '-1', text: title }), body())
    };
  }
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
  function mdSection(key, title, html, emptyText) {
    return section(key, title, html, () => html ? markdown(html, title) : h('p', { class: 'fraco', text: emptyText || 'Não preenchido' }));
  }
  function rumoSection(html, chave) {
    const moreKey = 'rumo:' + chave;
    const all = !!ui.more[moreKey];
    return section('rumo', 'Rumo', [html, all], () => {
      if (!html) return h('p', { class: 'fraco', text: 'Não preenchido' });
      const box = markdown(html, 'Rumo');
      const list = box.querySelector('ul, ol');
      const items = list ? Array.from(list.children) : [];
      if (items.length <= 5) return box;
      if (!all) items.slice(0, -5).forEach(li => li.remove());
      return h('div', null,
        h('button', { type: 'button', class: 'botao', 'data-f': 'more', 'aria-expanded': String(all), text: all ? 'Mostrar só os 5 últimos' : 'Ver anteriores (' + (items.length - 5) + ')', onclick: () => { ui.more[moreKey] = all ? 0 : 1; persist(); render(false); } }),
        box);
    });
  }
  // Short list with "ver mais".
  function capped(listKey, list, size, row) {
    const all = !!ui.more[listKey];
    const ul = h('ul', { class: 'lista' }, (all ? list : list.slice(0, size)).map(row));
    if (list.length <= size) return ul;
    return h('div', null, ul, h('button', {
      type: 'button', class: 'botao mais', 'data-f': listKey, 'aria-expanded': String(all), text: all ? 'ver menos' : 'ver mais ' + (list.length - size),
      onclick: () => { ui.more[listKey] = all ? 0 : 1; persist(); render(false); }
    }));
  }
  const symbol = s => h('li', null, h('span', { class: 'mono', text: s.rotulo }), ' ', h('span', { class: 'fraco mono', text: s.arquivo + (s.linha ? ':' + String(s.linha).replace(/^L/, '') : '') }));

  function neighbourhood(v, chave) {
    const moreState = Object.keys(ui.more).filter(k => k.startsWith('viz:' + chave)).map(k => k + ui.more[k]);
    return section('vizinhanca', 'Vizinhança no grafo', [v, moreState], () => {
      const p = text => h('p', { class: 'fraco', text });
      if (v.situacao === 'calculando') return p('Calculando a vizinhança…');
      if (v.situacao === 'sem-grafo') return h('p', null, h('strong', { text: 'Sem grafo.' }), ' Rode ', h('code', { class: 'mono', text: 'marvin --graphify' }), ' para ver quem depende deste código.');
      if (v.situacao === 'ilegivel') return h('p', null, 'O grafo existe, mas não pôde ser lido (', h('code', { class: 'mono', text: 'graphify-out/graph.json' }), ').');
      if (v.situacao === 'sem-mapa') return h('p', null, 'Sem mapa: o ', h('em', { text: 'Código tocado' }), ' está vazio ou fora do grafo.');
      const levels = Array.from(new Set(v.dependentes.map(d => d.nivel))).sort((a, b) => a - b);
      const others = v.outrasUs.slice().sort((a, b) => b.comum - a.comum);
      return h('div', null,
        h('p', { class: 'fraco', text: graphAge(v.idade) }),
        v.velho ? h('p', { class: 'chip warn', text: '▲ O grafo é mais velho que o último commit' }) : null,
        h('h3', { text: 'Ela toca (' + v.tocados.length + ')' }),
        capped('viz:' + chave + ':toca', v.tocados, 10, symbol),
        h('h3', { text: 'Quem depende disso (' + v.dependentes.length + ')' }),
        !v.dependentes.length ? p('Nada depende: folha do grafo') : levels.map(n => h('div', null,
          h('p', { class: 'fraco', text: n === 1 ? 'direto' : 'a ' + n + ' passos' }),
          capped('viz:' + chave + ':n' + n, v.dependentes.filter(d => d.nivel === n), 10, symbol))),
        h('h3', { text: 'Outras US no mesmo código (' + others.length + ')' }),
        !others.length ? p('Nenhuma') : capped('viz:' + chave + ':outras', others, 8, o => h('li', null,
          h('a', { href: usHref(o.chave), 'data-f': 'o:' + o.chave, text: (o.id ? o.id + ' · ' : '') + usName(o.titulo) }),
          h('div', { class: 'fraco', text: stateName(o.estado) + ' · ' + plural(o.comum, 'nó em comum', 'nós em comum') }))));
    });
  }
  function graphAge(idade) { return idade === null || idade === undefined ? 'grafo sem data' : idade === 0 ? 'grafo de hoje' : 'grafo com ' + plural(idade, 'dia', 'dias'); }

  const backTarget = () => ui.lastList || '#/quadro';

  function viewUs(live) {
    const back = { k: 'volta', sig: backTarget(), make: () => h('a', { class: 'voltar', href: backTarget(), 'data-f': 'link', text: '← ' + (backTarget().startsWith('#/epicos') ? 'Por épico' : backTarget().startsWith('#/alertas') ? 'Alertas' : 'Quadro') }) };
    if (usMissing || usError || !usData || usKey !== route.key) {
      const msg = usMissing ? 'Essa US não existe mais (foi movida ou renomeada).' : usError ? usError : 'Carregando a US…';
      sync(main, [back, {
        k: 'msg', sig: msg,
        make: () => h('div', { class: 'caixa' }, h('h1', { tabindex: '-1', text: usMissing ? 'US não encontrada' : 'US' }), h('p', { text: msg }),
          usMissing ? h('p', null, h('a', { href: '#/quadro', text: 'Ir para o Quadro' })) : null,
          usError ? h('button', { type: 'button', class: 'botao', text: 'Tentar de novo', onclick: () => loadUs() }) : null)
      }], false);
      return;
    }
    const d = usData, u = d.us, key = u.chave;
    const s = steps(u);
    const head = { id: u.id, name: usName(u.titulo), state: u.estado, trail: trail(u), age: u.rumo ? 'último Rumo ' + age(u.rumo) : 'sem Rumo', path: u.caminho, s, late: u.parada, wait: u.espera, next: u.estado === 'ativa' ? clean(u.proximo) : '' };
    sync(main, [
      back,
      {
        k: 'cab', sig: head, flash: true,
        make: () => h('div', { class: 'us-cab', 'data-a': true },
          h('h1', { tabindex: '-1' }, head.id ? h('span', { class: 'id', text: head.id + ' · ' }) : null, head.name),
          h('p', { class: 'meta' },
            h('span', { class: 'chip estado ' + (STATES.includes(head.state) ? (head.state === 'ativa' ? 'info' : head.state === 'concluida' ? 'ok' : '') : 'erro'), text: stateName(head.state) }),
            head.late ? h('span', { class: 'chip warn', text: '⏲ parada' }) : null,
            h('span', { text: head.trail }), h('span', { text: head.age }),
            head.wait ? h('span', { text: 'espera: ' + clean(head.wait) }) : null,
            h('a', { href: '/api/arquivo?caminho=' + encodeURIComponent(head.path), target: '_blank', rel: 'noopener', 'data-f': 'arquivo' }, 'Abrir arquivo ', h('span', { 'aria-hidden': 'true', text: '↗' }), h('span', { class: 'so-leitor', text: '(abre em nova aba)' }))),
          segments(head.s),
          h('p', { class: 'etapa', text: head.s.text }),
          head.next ? h('div', { class: 'prox' }, h('b', { text: 'Próximo passo' }), h('p', { text: head.next })) : null)
      },
      {
        k: 'grade',
        make: () => h('div', { class: 'us' }, h('div', { 'data-c': 'principal' }), h('aside', { 'data-c': 'lado', 'aria-label': 'Ligações' })),
        update: grid => {
          sync(grid.firstElementChild, [
            d.perguntas && d.perguntas.length ? section('perguntas', 'Perguntas em aberto (' + d.perguntas.length + ')', d.perguntas, () => h('ul', { class: 'lista' }, d.perguntas.map(q => h('li', { text: '❓ ' + q })))) : null,
            mdSection('porque', 'Por quê', d.porqueHtml),
            mdSection('pronto', 'Pronto quando', d.prontoHtml),
            mdSection('time', 'Time', d.timeHtml),
            rumoSection(d.rumoHtml, key),
            mdSection('evidencia', 'Evidência', d.evidenciaHtml, 'Vazia: não concluiu')
          ], live);
          sync(grid.lastElementChild, [
            section('depende', 'Depende de', d.dependeDe, () => d.dependeDe && d.dependeDe.length
              ? h('ul', { class: 'lista' }, d.dependeDe.map((x, i) => h('li', null, x.chave ? h('a', { href: usHref(x.chave), 'data-f': 'd' + i, text: x.id || x.chave }) : h('span', { text: x.id }), ' · ', stateName(x.estado))))
              : h('p', { class: 'fraco', text: 'Nada declarado' })),
            section('codigo', 'Código tocado', d.codigo, () => d.codigo && d.codigo.length
              ? h('ul', { class: 'lista' }, d.codigo.map(c => h('li', null, h('span', { class: 'mono', text: c.caminho }), c.existe ? null : h('span', { class: 'chip warn', text: 'não existe no disco' }))))
              : h('p', { class: 'fraco', text: 'Não preenchido' })),
            neighbourhood(d.vizinhanca, key)
          ], live);
        }
      }
    ], false);
  }

  // ---------- header and banners ----------
  function header() {
    for (const a of document.querySelectorAll('.abas a')) {
      if (a.dataset.aba === route.view) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    const view = { quadro: 'Quadro', epicos: 'Por épico', alertas: 'Alertas' }[route.view]
      || (usData && usKey === route.key ? usLabel(usData.us) : 'US');
    const project = data ? data.projeto : 'Marvin';
    document.title = view + ' · ' + project + ' · Marvin';
    setText($('ligacao'), offline ? '✕ sem conexão' : data ? '● ao vivo' : 'conectando…');
    if (!data) return;
    setText($('projeto'), project);
    setText($('n-alertas'), data.completo ? String(data.alertas.filter(a => a.nivel !== 'info').length) : '…');
    setText($('ramo'), data.git ? data.git.ramo + '@' + data.git.commit : 'sem git');

    const parts = [];
    if (data.release) parts.push(['release ' + data.release.nome + ' · ' + data.release.us + ' US']);
    const g = data.grafo;
    parts.push([!g ? 'grafo: calculando' : g.situacao === 'sem-grafo' ? 'sem grafo' : g.situacao === 'ilegivel' ? 'grafo ilegível' : graphAge(g.idade) + (g.velho ? ' (atrás do último commit)' : ''), g && g.velho]);
    const c = data.contexto;
    if (c) parts.push(['contexto ' + c.total + ' / ' + c.teto + ' tk' + (c.total > c.teto ? ' (acima do teto)' : ''), c.total > c.teto]);
    sync($('meta'), parts.map((p, i) => ({ k: 'm' + i, sig: p, make: () => h('span', { class: p[1] ? 'alto' : null, text: p[0] }) })), false);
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
    const add = el => {
      const a = el && el.closest && el.closest('[data-a]');
      if (!a || !main.contains(a)) return;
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
  const byKey = k => main.querySelector('[data-k="' + CSS.escape(k) + '"]');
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
    if (!el || el === main || !main.contains(el)) return null;
    const owner = el.closest('[data-k]');
    const box = el.closest('section, details, .col, .secao');
    return { el, k: owner && owner.dataset.k, f: el.getAttribute('data-f'), box: box && box.closest('[data-k]') && box.closest('[data-k]').dataset.k };
  }
  function restoreFocus(mark) {
    if (!mark || document.activeElement === mark.el) return;
    let target = null;
    if (mark.el.isConnected) target = mark.el;
    else if (mark.k) {
      const owner = byKey(mark.k);
      if (owner) target = mark.f ? (owner.getAttribute('data-f') === mark.f ? owner : owner.querySelector('[data-f="' + CSS.escape(mark.f) + '"]')) : owner;
    }
    if (!target) {
      const box = mark.box && byKey(mark.box);
      target = (box && box.querySelector('h2, summary')) || main.querySelector('h1') || main;
      if (target.tagName === 'H1' || target.tagName === 'H2') target.tabIndex = -1;
    }
    target.focus({ preventScroll: true });
  }
  function scrollLefts() {
    return Array.from(main.querySelectorAll('.rolagem')).filter(e => e.scrollLeft).map(e => [e.closest('[data-k]').dataset.k, e.getAttribute('data-f'), e.scrollLeft]);
  }
  function restoreLefts(list) {
    for (const [k, f, left] of list) {
      const owner = byKey(k);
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
    ({ quadro: viewBoard, epicos: viewEpics, alertas: viewAlerts, us: viewUs })[route.view](live);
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
    const seq = ++reqSeq;
    try {
      const r = await fetch('/api/estado', { cache: 'no-store', headers: etag && data ? { 'If-None-Match': etag } : {} });
      // Drop only what is older than what is already on screen: under a burst of events nothing would ever land otherwise.
      if (seq < applied) return;
      if (r.status === 304) { applied = seq; dataAt = clock(); offline = false; if (loadError) { loadError = null; } header(); banners(); return; }
      const body = await r.json();
      if (seq < applied) return;
      applied = seq;
      if (!r.ok) throw new Error(body.mensagem || body.erro || 'erro ' + r.status);
      const before = data;
      etag = r.headers.get('ETag');
      data = body;
      dataAt = clock();
      offline = false;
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
  async function loadUs() {
    if (route.view !== 'us') return;
    const key = route.key;
    const seq = ++usSeq;
    try {
      const r = await fetch('/api/us?chave=' + encodeURIComponent(key), { cache: 'no-store' });
      if (seq !== usSeq) return;
      const body = await r.json();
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
    if (offline === value) return;
    offline = value;
    if (data) announce(value ? 'Sem conexão com o painel' : 'Conexão recuperada');
    header();
    banners();
  }
  function connect() {
    disconnect();
    if (document.hidden) return;
    source = new EventSource('/api/eventos');
    const update = () => { setOffline(false); refresh(); loadUs(); };
    source.addEventListener('ola', update);
    source.addEventListener('mudou', update);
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
    const m = /^#\/(quadro|epicos|alertas|us)(?:\/(.*))?$/.exec(location.hash);
    if (!m || (m[1] === 'us' && !m[2])) return { view: 'quadro', key: null };
    let key = null;
    if (m[2]) { try { key = decodeURIComponent(m[2]); } catch (e) { key = m[2]; } }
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
    window.scrollTo(0, arriveScroll);
  }
  window.addEventListener('hashchange', () => {
    ui.scroll[hash] = window.scrollY;
    const previous = route;
    if (previous.view !== 'us') ui.lastList = hash || '#/quadro';
    hash = location.hash;
    route = parseRoute();
    arriveScroll = previous.view === 'us' && route.view !== 'us' ? ui.scroll[hash] || 0 : 0;
    if (route.view === 'us') { usData = null; usMissing = false; usError = null; }
    persist();
    main.replaceChildren();
    render(false);
    arrive(true);
    if (route.view === 'us') loadUs();
  });
  let scrollTimer = null;
  window.addEventListener('scroll', () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => { if (data && location.hash === hash) { ui.scroll[hash] = window.scrollY; persist(); } }, 150);
  }, { passive: true });
  window.addEventListener('pointermove', e => { pointer = e.pointerType === 'mouse' ? [e.clientX, e.clientY] : null; }, { passive: true });
  history.scrollRestoration = 'manual';
  for (const q of [narrow, oneColumn]) q.addEventListener('change', () => { main.replaceChildren(); render(false); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) disconnect(); else connect(); });
  document.querySelector('.pular').addEventListener('click', e => { e.preventDefault(); main.focus(); });

  // ---------- theme ----------
  const THEMES = ['auto', 'claro', 'escuro'];
  let theme = 'auto';
  try { const saved = localStorage.getItem('tema'); if (THEMES.includes(saved)) theme = saved; } catch (e) { /* private mode */ }
  function applyTheme() {
    if (theme === 'auto') document.documentElement.removeAttribute('data-tema');
    else document.documentElement.setAttribute('data-tema', theme);
    $('tema').textContent = 'Tema: ' + theme;
  }
  $('tema').addEventListener('click', () => {
    theme = THEMES[(THEMES.indexOf(theme) + 1) % THEMES.length];
    try { localStorage.setItem('tema', theme); } catch (e) { /* private mode */ }
    applyTheme();
  });

  applyTheme();
  header();
  refresh();
  loadUs();
  connect();
}
