#!/usr/bin/env node
/**
 * marvin's smoke test. Zero dependencies:
 *
 *     node teste.mjs
 *
 * What it covers — and why only this:
 *
 * marvin writes into other people's repositories AND creates a link in the user's
 * profile. Those are the two places where a mistake is expensive, so the test covers
 * the invariants that protect both, not the formatting of the output.
 *
 *   1. --help writes nothing            (the flag everyone types first)
 *   2. --dry-run writes nothing         (the dry-run promise)
 *   3. a real run creates the structure
 *   4. running 2× does not duplicate    (invariant 2 — idempotence)
 *   5. existing memory is copied, verified, and only then the profile becomes a link
 *                                       (invariant 1 — never destroy without checking)
 *   6. a project inside the home does not count the global level twice  (regression)
 *   7. a junction broken by a moved folder is FIXED, not just reported
 *   8. --check reports the broken mount and writes nothing
 *   9. the Copilot adapter is born at the path from the official docs
 *  10. the canonical commands come from the MANIFEST — and the manager, from the lockfile
 *  11. the note promises three questions and delivers three, with a destination for the overflow
 *  12. git worktree: the hook reports memory disconnected before marvin runs there (needs git)
 *  13. --us --refinada is born in the queue, not in the note; --status groups the queue into
 *      ilhas by shared file, a file in 3+ USs is núcleo, an unmapped US is "sem mapa"
 *  14. the version stamp: written once, not rewritten on the same version, and the hook
 *      warns when the base is behind
 *
 * HERMETIC: every case runs with HOME and USERPROFILE pointing at a temporary
 * directory. Without that the test would create junctions in the real profile of
 * whoever ran it — exactly the damage marvin takes care not to cause.
 *
 * KNOWN GAP: the aborts of `--migrar` and of the regenerate step are not tested. Forcing a
 * partial copy there needs more than the `fs.copyFileSync` preload used for the memory migration
 * (case 5b). It is noted here instead of faked — a test that pretends to cover is worse than
 * a declared gap.
 */

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import http from 'node:http';
import net from 'node:net';
import vm from 'node:vm';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawnSync, spawn } from 'node:child_process';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.join(HERE, 'marvin.mjs');
const NLQ = String.fromCharCode(10);

let skipped = 0;  // checks a block skipped for lack of a tool — the README counts the whole suite
let passed = 0, failed = 0;
const green = (s) => '\x1b[32m' + s + '\x1b[0m';
const red = (s) => '\x1b[31m' + s + '\x1b[0m';

function check(description, condition, detail = '') {
  if (condition) { console.log('  ' + green('✓') + ' ' + description); passed++; }
  else { console.log('  ' + red('✗') + ' ' + description + (detail ? '\n      ' + detail : '')); failed++; }
}

/**
 * Creates an isolated (project, fake home) pair and returns the paths.
 *
 * `realpathSync` is not decoration. On macOS `os.tmpdir()` returns `/var/folders/…`,
 * which is a SYMLINK to `/private/var/folders/…`. The child process's `process.cwd()`
 * already comes resolved, so marvin derives the memory key from `/private/var/…`
 * while the test would look for it in `/var/…` — two paths to the same directory,
 * and the test failing for looking in the wrong place. Linux (`/tmp`) and Windows have
 * no such indirection, which is why only macOS flagged it.
 */
function arena(name, dir = 'projeto') {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'marvin-teste-' + name + '-')));
  const home = path.join(base, 'lar');
  // US-134: inside the fake home, so the install's climb stops there and never reads the real one.
  const proj = path.join(home, dir);
  fs.mkdirSync(proj, { recursive: true });
  fs.writeFileSync(path.join(proj, 'package.json'), '{"name":"cobaia"}\n');
  return { base, proj: proj, lar: home };
}

// `git commit` detaches `git maintenance run --auto`, whose lock file can vanish between the
// listing and the lstat of a snapshot. Set through the environment so every child git inherits it.
for (const [key, value] of [['maintenance.auto', 'false'], ['gc.auto', '0']]) {
  const n = Number(process.env.GIT_CONFIG_COUNT || 0);
  process.env['GIT_CONFIG_KEY_' + n] = key;
  process.env['GIT_CONFIG_VALUE_' + n] = value;
  process.env.GIT_CONFIG_COUNT = String(n + 1);
}

// US-38: with graphify on PATH marvin records `sim` and builds the graph. CI has none, so by
// default every case runs with a fake `graphify` that fails at the head of PATH (the key is
// `Path` on Windows — a second `PATH` would duplicate the variable). `arena.real = true` opts out.
const PATH_KEY = Object.keys(process.env).find(k => k.toUpperCase() === 'PATH') || 'PATH';
function fakeGraphify(dir, code) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'graphify'), '#!/bin/sh\nexit ' + code + '\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'graphify.cmd'), '@exit /b ' + code + '\r\n');
  // US-59: graphify, ponytail and ecc install themselves without a flag. Every case therefore also gets
  // `claude` and `uv` that FAIL at the head of PATH — a test must never reach the real ones.
  for (const bin of ['claude', 'uv']) {
    fs.writeFileSync(path.join(dir, bin), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    fs.writeFileSync(path.join(dir, bin + '.cmd'), '@exit /b 1\r\n');
  }
  return dir;
}
const NO_GRAPHIFY = fakeGraphify(fs.mkdtempSync(path.join(os.tmpdir(), 'marvin-teste-sem-graphify-')), 1);
// `arena.real` keeps the REAL graphify on PATH but must still never reach the real `claude`/`uv`.
const NO_INSTALL = fs.mkdtempSync(path.join(os.tmpdir(), 'marvin-teste-sem-install-'));
for (const bin of ['claude', 'uv']) {
  fs.writeFileSync(path.join(NO_INSTALL, bin), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  fs.writeFileSync(path.join(NO_INSTALL, bin + '.cmd'), '@exit /b 1\r\n');
}
process.on('exit', () => { for (const d of [NO_GRAPHIFY, NO_INSTALL]) try { fs.rmSync(d, { recursive: true, force: true }); } catch {} });
const pathWith = (dir) => ({ [PATH_KEY]: dir + path.delimiter + process.env[PATH_KEY] });
// Git config from outside the arena (system, XDG, global override) must not change a test's core.hooksPath.
const hermeticEnv = () => { const e = { ...process.env, GIT_CONFIG_NOSYSTEM: '1' }; delete e.XDG_CONFIG_HOME; delete e.GIT_CONFIG_GLOBAL; return e; };

/** Runs marvin with HOME/USERPROFILE redirected. A hang (an endless loop) throws instead of passing as `status !== 0`. */
function run({ proj: proj, lar: home, real, bin, nodeArgs = [], env = {} }, ...flags) {
  const r = spawnSync(process.execPath, [...nodeArgs, SCRIPT, ...flags], {
    cwd: proj,
    encoding: 'utf8',
    timeout: 120000,
    env: { ...hermeticEnv(), HOME: home, USERPROFILE: home, ...pathWith(bin || (real ? NO_INSTALL : NO_GRAPHIFY)), ...env },
  });
  if (r.error && r.error.code === 'ETIMEDOUT') throw new Error('marvin ' + flags.join(' ') + ' passou de 120 s');
  return r;
}

/** US-59: a machine that already has the mandatory tools (graphify on PATH, ponytail at user scope, ECC catalog),
 *  so a run has nothing to install. `fill` adds files to the fake ECC catalog (agents/<id>.md, skills/<id>/SKILL.md). */
function equipped(x, fill = {}, tudo = Object.keys(fill).length > 0) {
  // US-136: ECC is on demand by default. A case that fills the catalog expects the old copy by stack on install, so its
  // record declares `ecc modo: tudo` (pass `tudo = false` to test the default).
  if (tudo) {
    fs.mkdirSync(path.join(x.proj, '.marvin'), { recursive: true });
    // minimal record, carrying the version stamp and the notes step 10 looks for, so only the mode line differs from a born record
    const v = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8')).version;
    fs.writeFileSync(path.join(x.proj, '.marvin', 'ferramentas.md'), '---\nname: ferramentas\nmarvin_montado: ' + v + '\nmarvin: ' + v + '\n---\n'
      + 'graphify no PATH entra como `sim`.\n\n**Obrigatórias (custo):** graphify e ecc entram como `sim`.\n\n**Versionar o derivado:** `--track`.\n\n**ECC sob demanda (padrão):** `marvin --ecc <id>` copia um item.\n\necc modo: tudo\n');
  }
  const plug = path.join(x.lar, '.claude', 'plugins');
  fs.mkdirSync(path.join(plug, 'marketplaces', 'ecc', 'agents'), { recursive: true });
  fs.writeFileSync(path.join(plug, 'installed_plugins.json'), '{"plugins":{"ponytail@ponytail":[{"scope":"user"}]}}\n');
  fs.writeFileSync(path.join(x.lar, '.claude', '.ponytail-active'), 'full\n');
  for (const [rel, txt] of Object.entries(fill)) {
    const p = path.join(plug, 'marketplaces', 'ecc', rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, txt);
  }
  x.bin = fakeGraphify(path.join(x.base, 'bin'), 0);
  return x;
}

// Exercise real readline with a TTY marker and prompt-driven pipe input. No mocked
// answers API: a missing/repeated prompt or a hung question times out and fails.
function runInteractive({ proj, lar }, answers, ...flags) {
  return new Promise(resolve => {
    const driver = 'process.argv.splice(1, 0, ' + JSON.stringify(SCRIPT) + '); process.stdin.isTTY = true; await import('
      + JSON.stringify(pathToFileURL(SCRIPT).href) + ');';
    const child = spawn(process.execPath, ['--input-type=module', '--eval', driver, '--', ...flags], {
      cwd: proj, env: { ...hermeticEnv(), HOME: lar, USERPROFILE: lar, ...pathWith(NO_GRAPHIFY) },
    });
    let stdout = '', stderr = '', pending = '', index = 0;
    const timer = setTimeout(() => child.kill(), 30000);
    child.stdout.on('data', bytes => {
      const text = bytes.toString(); stdout += text; pending += text;
      while (index < answers.length && pending.includes(answers[index][0])) {
        const [prompt, answer] = answers[index++];
        pending = pending.slice(pending.indexOf(prompt) + prompt.length);
        if (answer === null) child.stdin.end();
        else child.stdin.write(answer + '\n');
      }
    });
    child.stderr.on('data', bytes => { stderr += bytes; });
    child.on('error', e => { clearTimeout(timer); resolve({ status: null, stdout, stderr: e.message }); });
    child.on('close', status => { clearTimeout(timer); resolve({ status, stdout, stderr }); });
  });
}

/** Counts files, ignoring the package.json the arena plants. */
function files(dir) {
  const found = [];
  (function walks(d) {
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walks(p);
      else found.push(path.relative(dir, p));
    }
  })(dir);
  return found.filter(f => f !== 'package.json');
}

/** The memory path marvin would derive for this project (US-159: every non-alphanumeric of the path is '-'). */
const memoryPath = (home, proj) =>
  path.join(home, '.claude', 'projects', proj.replace(/[^a-zA-Z0-9]/g, '-'), 'memory');
/** The one marvin used up to 3.6.0: only : \ / became '-'. */
const oldMemoryPath = (home, proj) =>
  path.join(home, '.claude', 'projects', proj.replace(/[:\\/]/g, '-'), 'memory');

/**
 * Removes the arena. The link has to go as a LINK: rm -rf on a Windows junction can
 * follow the link and delete the target — it is the AGENTS.md trap, and the test
 * would be a ridiculous way to discover it.
 */
function cleanup({ base, lar: home, proj: proj }) {
  for (const mem of [memoryPath(home, proj), oldMemoryPath(home, proj)]) try {
    if (fs.lstatSync(mem).isSymbolicLink()) {
      try { fs.unlinkSync(mem); } catch { fs.rmdirSync(mem); }
    }
  } catch { /* does not exist: nothing to undo */ }
  try { fs.rmSync(base, { recursive: true, force: true }); } catch {}
}

// ═══════════════════════════════════════════════════════════════════════
console.log('\n\x1b[1mmarvin — smoke test\x1b[0m');
console.log('node ' + process.version + ' · ' + process.platform + '\n');

// ── 1. --help writes nothing
{
  const a = arena('help');
  const r = run(a, '--help');
  check('--help sai com código 0', r.status === 0, 'saiu ' + r.status);
  check('--help imprime as flags', /--dry-run/.test(r.stdout));
  check('--help não cria arquivo', files(a.proj).length === 0,
        'criou: ' + files(a.proj).join(', '));
  check('--help não cria link no perfil', !fs.existsSync(memoryPath(a.lar, a.proj)));
  cleanup(a);
}

// ── 2. --dry-run writes nothing
{
  const a = arena('dry');
  const r = run(a, '--dry-run');
  check('--dry-run sai com código 0', r.status === 0, 'saiu ' + r.status);
  // Matches the plan's structure, not a specific word: that way the assertion
  // survives a text rewrite without becoming a false negative.
  check('--dry-run lista o plano', /create file\s+AGENTS\.md/.test(r.stdout),
        'não achou a linha do AGENTS.md no plano');
  check('--dry-run não cria arquivo', files(a.proj).length === 0,
        'criou: ' + files(a.proj).join(', '));
  check('--dry-run não cria link no perfil', !fs.existsSync(memoryPath(a.lar, a.proj)));
  check('--dry-run não roda git init', !fs.existsSync(path.join(a.proj, '.git')));
  cleanup(a);
}

// ── 3. a real run creates the structure
{
  const a = arena('real');
  const r = run(a, '--no-git');
  check('execução real sai com código 0', r.status === 0, r.stderr.slice(0, 300));
  const expected = [
    'AGENTS.md', 'CLAUDE.md',
    path.join('.claude', 'agents', 'README.md'),
    path.join('.claude', 'skills', 'README.md'),
    path.join('.claude', 'commands', 'retomar.md'),
    path.join('.marvin', 'Contexto', 'Sobre.md'),
    path.join('.marvin', 'Planejamento', 'README.md'),
    path.join('.marvin', 'Releases', 'README.md'),
    path.join('.marvin', 'Fontes', 'Externas.md'),
    path.join('.marvin', 'Memoria', 'onde_paramos.md'),
  ];
  const created = files(a.proj);
  for (const e of expected) check('cria ' + e, created.includes(e));

  const mem = memoryPath(a.lar, a.proj);
  let isLink = false;
  try { isLink = fs.lstatSync(mem).isSymbolicLink(); } catch {}
  // The detail exists for CI: when this fails on a platform that is not in front of
  // you, knowing WHICH path was checked is the difference between diagnosing and guessing.
  check('perfil vira link para o repositório', isLink, 'conferido em ' + mem);

  if (isLink) {
    // The real proof: writing through the agent's path has to land in the repository.
    fs.writeFileSync(path.join(mem, 'prova.md'), '# prova\n');
    check('escrita pelo perfil aparece dentro do repo',
          fs.existsSync(path.join(a.proj, '.marvin', 'Memoria', 'prova.md')));
  }
  cleanup(a);
}

// ── 4. running 2× does not duplicate (invariant 2)
{
  const a = arena('idem');
  run(a, '--no-git');
  const before = files(a.proj).sort();
  const contentBefore = fs.readFileSync(path.join(a.proj, 'AGENTS.md'), 'utf8');
  const r = run(a, '--no-git');
  const after = files(a.proj).sort();
  check('2ª execução sai com código 0', r.status === 0, r.stderr.slice(0, 300));
  check('2ª execução não cria arquivo novo',
        JSON.stringify(before) === JSON.stringify(after),
        'antes ' + before.length + ', depois ' + after.length);
  check('2ª execução não sobrescreve o AGENTS.md',
        fs.readFileSync(path.join(a.proj, 'AGENTS.md'), 'utf8') === contentBefore);
  cleanup(a);
}

// ── 5. memory migration (invariant 1)
{
  const a = arena('migra');
  const mem = memoryPath(a.lar, a.proj);
  fs.mkdirSync(mem, { recursive: true });
  const N = 5;
  for (let i = 1; i <= N; i++) fs.writeFileSync(path.join(mem, 'nota' + i + '.md'), '# nota ' + i + '\n');

  const r = run(a, '--no-git');
  check('migração sai com código 0', r.status === 0, r.stderr.slice(0, 300));

  const destination = path.join(a.proj, '.marvin', 'Memoria');
  const survivors = fs.existsSync(destination)
    ? fs.readdirSync(destination).filter(f => /^nota\d+\.md$/.test(f)).length : 0;
  check(`as ${N} notas sobrevivem no repositório`, survivors === N,
        'sobraram ' + survivors);

  let isLink = false;
  try { isLink = fs.lstatSync(mem).isSymbolicLink(); } catch {}
  check('perfil vira link DEPOIS de copiar', isLink);
  check('notas seguem visíveis pelo caminho do agente',
        isLink && fs.readdirSync(mem).filter(f => /^nota\d+\.md$/.test(f)).length === N);
  cleanup(a);
}

// ── 5b. the ABORT branch of the migration (invariant 1). A preload (`node --import`, written inside the
// arena, never in the repo) makes the copy skip the entry named in MARVIN_TESTE_SKIP: its folder is not created and
// its files are not copied. It works because marvin imports the default `fs` and `fsw === fs` in a real run.
for (const [label, skip] of [['nota sem copiar', 'nota3.md'], ['subpasta sem .md sem copiar', 'anexos']]) {
  const a = arena('aborta');
  const mem = memoryPath(a.lar, a.proj);
  fs.mkdirSync(path.join(mem, 'anexos'), { recursive: true });
  for (let i = 1; i <= 3; i++) fs.writeFileSync(path.join(mem, 'nota' + i + '.md'), '# nota ' + i + '\n');
  fs.writeFileSync(path.join(mem, 'anexos', 'foto.png'), 'bytes');
  const preload = path.join(a.base, 'preload-cp-parcial.mjs');
  fs.writeFileSync(preload, [
    "import fs from 'node:fs';",
    "import path from 'node:path';",
    'const copy = fs.copyFileSync, mkdir = fs.mkdirSync, rename = fs.renameSync;',
    'const skipped = (p) => String(p).replace(/\\.marvin-tmp$/, "").split(path.sep).includes(process.env.MARVIN_TESTE_SKIP);',
    'fs.copyFileSync = (a, b, m) => skipped(b) ? undefined : copy(a, b, m);',
    'fs.renameSync = (a, b) => skipped(b) ? undefined : rename(a, b);',
    'fs.mkdirSync = (p, o) => skipped(p) ? undefined : mkdir(p, o);',
    '',
  ].join(NLQ));
  const before = files(mem).sort().map(f => f + '=' + fs.readFileSync(path.join(mem, f), 'utf8'));

  const r = run({ ...a, nodeArgs: ['--import', pathToFileURL(preload).href], env: { MARVIN_TESTE_SKIP: skip } }, '--no-git');
  const out = r.stdout + r.stderr;
  check(`cópia parcial (${label}): sai com código 1`, r.status === 1, 'saiu ' + r.status + ' · ' + out.slice(0, 300));
  check(`cópia parcial (${label}): avisa ABORTED`, /ABORTED/.test(out), out.slice(0, 300));
  const after = files(mem).sort().map(f => f + '=' + fs.readFileSync(path.join(mem, f), 'utf8'));
  let isLink = false;
  try { isLink = fs.lstatSync(mem).isSymbolicLink(); } catch {}
  check(`cópia parcial (${label}): memória de origem intacta`,
        !isLink && before.length === 4 && JSON.stringify(before) === JSON.stringify(after));
  check(`cópia parcial (${label}): nenhuma junction criada`, !isLink);
  if (skip === 'anexos') check('a lista cita o item não copiado (a subpasta)', /missing at the destination: anexos/.test(out), out.slice(0, 300));
  cleanup(a);
}

// ── 6. a project INSIDE the home does not count the global level twice
// Regression: the tree climb found ~/.claude and added it, and right after the
// GLOBAL level was added again — doubling the displayed total. It showed up running
// in a temporary directory under the user profile, not in a test.
{
  // realpath for the same reason as the arena — see the comment there.
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'marvin-teste-home-')));
  const home = path.join(base, 'lar');
  const proj = path.join(home, 'projeto');   // <- project BELOW the home
  fs.mkdirSync(proj, { recursive: true });
  fs.writeFileSync(path.join(proj, 'package.json'), '{"name":"cobaia"}\n');
  // a global .claude with one agent, so the GLOBAL level has measurable weight
  const globalAgents = path.join(home, '.claude', 'agents');
  fs.mkdirSync(globalAgents, { recursive: true });
  fs.writeFileSync(path.join(globalAgents, 'x.md'), '---\ndescription: um agente global qualquer\n---\n');

  const r = run({ proj: proj, lar: home }, '--dry-run');
  const lines = r.stdout.split('\n').filter(l => /\bagents\b.*\bskills\b.*\bcommands\b/.test(l));
  const globals = lines.filter(l => /GLOBAL/.test(l));
  check('nível GLOBAL aparece uma vez só', globals.length === 1, 'apareceu ' + globals.length + 'x');
  // The assertion has to be exactly the regression: the fake home cannot show up
  // as a level of its own. Counting lines does not work — on Windows the tmpdir is
  // INSIDE the real profile, so the climb finds the real `~/.claude`, and listing
  // it is the correct behavior (it is the stacked-levels detection).
  const duplicatedHome = lines.filter(l => !/GLOBAL/.test(l) && l.trimEnd().endsWith(home));
  check('a home não é listada como nível separado', duplicatedHome.length === 0,
        duplicatedHome.join(' | '));
  cleanup({ base, lar: home, proj: proj });
}

// ── 7. a junction broken by a moved folder is FIXED
// A real regression, and the most likely of all: moving or renaming the project folder
// leaves the memory path existing as a REAL, empty directory — it is what Claude Code
// creates at the new path. That knocked the symlink down with EEXIST and the script
// still exited 0: the memory was disconnected from the repository while looking mounted.
{
  const a = arena('quebrada');
  run(a, '--no-git');
  const mem = memoryPath(a.lar, a.proj);
  try { fs.unlinkSync(mem); } catch { fs.rmdirSync(mem); }
  fs.mkdirSync(mem, { recursive: true });
  check('cenário montado: diretório real no lugar do link',
        fs.existsSync(mem) && !fs.lstatSync(mem).isSymbolicLink());

  const r = run(a, '--no-git');
  check('conserto sai com código 0', r.status === 0, r.stderr.slice(0, 300));
  let isLink = false;
  try { isLink = fs.lstatSync(mem).isSymbolicLink(); } catch {}
  check('junction recriada por cima do diretório vazio', isLink);
  if (isLink) {
    fs.writeFileSync(path.join(mem, 'prova2.md'), '# prova\n');
    check('a memória volta a cair dentro do repositório',
          fs.existsSync(path.join(a.proj, '.marvin', 'Memoria', 'prova2.md')));
  }
  cleanup(a);
}

// ── 8. --check: diagnoses, writes nothing, and the exit code is the message
{
  const a = arena('check');
  const r0 = run(a, '--check');
  check('--check acusa projeto não montado', r0.status !== 0, 'saiu ' + r0.status);
  check('--check não cria arquivo', files(a.proj).length === 0,
        'criou: ' + files(a.proj).join(', '));
  check('--check não cria link no perfil', !fs.existsSync(memoryPath(a.lar, a.proj)));

  run(a, '--no-git');
  const before = files(a.proj).sort();
  const r1 = run(a, '--check');
  check('--check sai 0 com a memória montada', r1.status === 0, r1.stdout.slice(-300));
  check('--check não mexe em projeto já montado',
        JSON.stringify(files(a.proj).sort()) === JSON.stringify(before));

  const mem = memoryPath(a.lar, a.proj);
  try { fs.unlinkSync(mem); } catch { fs.rmdirSync(mem); }
  fs.mkdirSync(mem, { recursive: true });
  const r2 = run(a, '--check');
  check('--check pega a junction virada em diretório', r2.status !== 0, 'saiu ' + r2.status);
  cleanup(a);
}

// ── 9c. the dry-run plan does not invent work
// On an already scaffolded project marvin would do nothing, and that is what the plan
// needed to say. It listed 9 "create dir" for existing folders — mkdir recursive on an
// existing directory creates nothing — and the "nothing to do" message never showed.
{
  const a = equipped(arena('planolimpo'));
  run(a, '--no-git');
  const r = run(a, '--dry-run', '--no-git');
  check('dry-run em projeto montado não promete trabalho',
        !/create dir/.test(r.stdout), 'ainda lista create dir');
  check('dry-run em projeto montado diz que não há o que fazer',
        /already set up/.test(r.stdout), r.stdout.slice(-200));
  cleanup(a);
}

// ── 9b. --check is announced where the person will look, and step 10 nags whoever
// scaffolded before it existed. A flag that only shows in --help is a flag nobody uses —
// and who needs it most is precisely who scaffolded the project on the previous version.
{
  const a = arena('anuncio');
  run(a, '--no-git');
  const claude = fs.readFileSync(path.join(a.proj, 'CLAUDE.md'), 'utf8');
  check('o CLAUDE.md gerado ensina o marvin --check', /--check/.test(claude));
  check('o 00_Inicio.md do layout antigo não nasce mais', !fs.existsSync(path.join(a.proj, '.marvin', '00_Inicio.md')));

  // Simulates a project scaffolded by an old version: CLAUDE.md without the section.
  fs.writeFileSync(path.join(a.proj, 'CLAUDE.md'), '# projeto\n\nAponta para AGENTS.md.\n');
  const r = run(a, '--no-git');
  check('o passo 10 cobra o CLAUDE.md que não tem a nota', /--check/.test(r.stdout) &&
        /CLAUDE\.md/.test(r.stdout), 'o aviso de atualização não apareceu');
  cleanup(a);
}

// ── 9d. --graphify is mentioned in the normal output, and goes away once in use
// Same disease as --check: a feature that only exists in --help nobody discovers. The
// mention has to be one line, after what matters, and say to read the caveats first.
{
  const a = arena('grafomencao');
  run(a, '--no-git');
  // US-59: graphify is mandatory, so the mention only shows for whoever wrote `não` on purpose.
  const recG = path.join(a.proj, '.marvin', 'ferramentas.md');
  fs.writeFileSync(recG, fs.readFileSync(recG, 'utf8').replace(/^\| graphify \| sim \|/m, '| graphify | não |'));
  const r = run(a, '--no-git');
  check('a saída normal menciona o graphify e o --use', /--use=graphify/.test(r.stdout));
  check('a menção ensina como instalar', /graphifyy/.test(r.stdout));
  const r2 = run(a, '--no-git', '--graphify');
  check('a menção some quando o --graphify já foi usado',
        !/Optional, and never required/.test(r2.stdout));
  cleanup(a);
}

// ── 9e. the .marvin/ferramentas.md record (US-11a)
// The test runs without a TTY, so the question never shows: it is the "assume não and
// warn" branch. With graphify on the machine's PATH the warning is "no interactive
// terminal"; without, "not on PATH" — both record `não`. The cases that matter for
// someone else's disk: born once, no duplicates, --use flips without rewriting the rest, --dry-run writes nothing.
{
  const a = arena('registro');
  const rec = path.join(a.proj, '.marvin', 'ferramentas.md');
  const r0 = run(a, '--no-git', '--dry-run');
  check('--dry-run não escreve o registro', !fs.existsSync(rec) && /ferramentas\.md/.test(r0.stdout));
  const r = run(a, '--no-git');
  check('US-59: sem TTY o registro nasce com `sim` (obrigatório), sem perguntar',
        fs.existsSync(rec) && /^\| graphify \| sim \|/m.test(fs.readFileSync(rec, 'utf8'))
        && /graphify not found — recording `sim` \(mandatory\)/.test(r.stdout), r.stdout.slice(-400));
  // US-59/US-38: graphify missing and the install failing (here a failing fake `uv`) → exit 0, warning, never an abort.
  check('US-59: sem graphify no PATH, o `uv` falhando: exit 0, aviso do install e aviso forte de como instalar',
        r.status === 0 && /graphify: `uv tool install graphifyy` failed/.test(r.stdout) && /graphify NOT found on PATH/.test(r.stdout) && /uv tool install graphifyy/.test(r.stdout), r.stdout.slice(-500));
  // The owner's explicit `não` is respected (invariant 2), with a warning that the default is mandatory.
  fs.writeFileSync(rec, fs.readFileSync(rec, 'utf8').replace(/^\| graphify \| sim \|/m, '| graphify | não |'));
  const before = fs.readFileSync(rec, 'utf8');
  const rNao = run(a, '--no-git');
  check('US-59: `não` explícito é respeitado, com aviso de que o padrão é obrigatório',
        fs.readFileSync(rec, 'utf8') === before && /graphify is `não`[^\n]*MANDATORY/.test(rNao.stdout) && !/graphify: `uv/.test(rNao.stdout), rNao.stdout.slice(-500));
  run(a, '--no-git');
  check('rodar de novo não pergunta nem duplica a linha', fs.readFileSync(rec, 'utf8') === before);
  check('sem TTY nada trava esperando resposta', !/Use it in this project/.test(r.stdout));
  const r3 = run(a, '--no-git', '--use=graphify', '--dry-run');
  check('--use no dry-run anuncia e não escreve', fs.readFileSync(rec, 'utf8') === before && /graphify → sim/.test(r3.stdout));
  run(a, '--no-git', '--use=graphify');
  const after = fs.readFileSync(rec, 'utf8');
  check('--use=graphify flipa a linha para `sim`', /^\| graphify \| sim \|/m.test(after));
  check('o flip muda só a coluna usa', after.replace('| sim |', '| não |') === before);
  check('a marca do AGENTS.md aponta para o registro',
        /ferramentas\.md/.test(fs.readFileSync(path.join(a.proj, 'AGENTS.md'), 'utf8')));
  cleanup(a);
  // --use on a project WITHOUT a record has to create the line, not just flip it (caught on 15/09).
  const b = arena('registro-use');
  run(b, '--no-git', '--use=graphify');
  const recB = path.join(b.proj, '.marvin', 'ferramentas.md');
  check('--use=graphify sem registro cria a linha com `sim`',
        fs.existsSync(recB) && /^\| graphify \| sim \|/m.test(fs.readFileSync(recB, 'utf8')));
  cleanup(b);
  // US-31: two --use in one run must both land (the second read a stale record and lost the first).
  for (const arg of ['--use=graphify --use=ponytail', '--use=graphify,ponytail']) {
    const c = arena('registro-use-duplo');
    run(c, '--no-git');
    const recC = path.join(c.proj, '.marvin', 'ferramentas.md');
    fs.writeFileSync(recC, fs.readFileSync(recC, 'utf8').replace(/^\| (graphify|ponytail) \| sim \|/mg, '| $1 | não |'));
    run(c, '--no-git', ...arg.split(' '));
    const t = fs.readFileSync(recC, 'utf8');
    check('`' + arg + '` grava as duas linhas com `sim`', /^\| graphify \| sim \|/m.test(t) && /^\| ponytail \| sim \|/m.test(t), t.slice(-400));
    cleanup(c);
  }
}

// ── 9e2. ponytail: installed ≠ active, and absent does not fail silently (US-11b)
// The plugin lives in HOME (~/.claude/plugins/installed_plugins.json, ~/.claude/.ponytail-active),
// and HOME here is the arena's `lar` — so the test plants both files and does not depend
// on the machine. Without a TTY it never asks: what is checked is the state MESSAGE and the record.
{
  const a = arena('ponytail');
  const r0 = run(a, '--no-git');
  check('US-59: ponytail ausente registra `não` (opcional), não tenta instalar e sai 0',
        /^\| ponytail \| não \|/m.test(fs.readFileSync(path.join(a.proj, '.marvin', 'ferramentas.md'), 'utf8'))
        && !/DietrichGebert/.test(r0.stdout) && r0.status === 0, r0.stdout.slice(-600));
  check('US-59: ponytail opcional: sem --use, AGENTS.md não ganha a seção e agents/README não ganha a tabela',
        !/ponytail/i.test(fs.readFileSync(path.join(a.proj, 'AGENTS.md'), 'utf8'))
        && !/Ponytail: em que papel entra/.test(fs.readFileSync(path.join(a.proj, '.claude', 'agents', 'README.md'), 'utf8')));
  cleanup(a);

  const b = arena('ponytail-inst');
  const cl = path.join(b.lar, '.claude', 'plugins'); fs.mkdirSync(cl, { recursive: true });
  fs.writeFileSync(path.join(cl, 'installed_plugins.json'), '{"version":2,"plugins":{"ponytail@ponytail":[{"scope":"user"}]}}');
  const r1 = run(b, '--no-git');
  check('instalado sem .ponytail-active avisa "NOT active"', /ponytail is installed but NOT active/.test(r1.stdout), r1.stdout.slice(-400));
  cleanup(b);

  const c = arena('ponytail-ativo');
  const cl2 = path.join(c.lar, '.claude', 'plugins'); fs.mkdirSync(cl2, { recursive: true });
  fs.writeFileSync(path.join(cl2, 'installed_plugins.json'), '{"plugins":{"ponytail@ponytail":[{"scope":"user"}]}}');
  fs.writeFileSync(path.join(c.lar, '.claude', '.ponytail-active'), 'full\n');
  const r2 = run(c, '--no-git', '--dry-run');
  check('ativo: a mensagem traz o nível', /ponytail is installed and active \(full\)/.test(r2.stdout), r2.stdout.slice(-400));
  check('o dry-run não cria o registro', !fs.existsSync(path.join(c.proj, '.marvin', 'ferramentas.md')));
  run(c, '--no-git', '--use=ponytail');
  const agent = fs.readFileSync(path.join(c.proj, 'AGENTS.md'), 'utf8');
  const rd = fs.readFileSync(path.join(c.proj, '.claude', 'agents', 'README.md'), 'utf8');
  check('--use=ponytail: AGENTS.md ganha a seção com selo baixa e o que ele não substitui',
        /## Ferramentas[\s\S]*confiança \*\*baixa\*\*[\s\S]*não substitui/.test(agent));
  check('--use=ponytail: agents/README sugere a tabela de papéis', /Ponytail: em que papel entra[\s\S]*\| `tl` \| \*\*não\*\*/.test(rd));
  check('o registro guarda o alcance por plataforma', /\| ponytail \| sim \| .*Claude Code\/Codex/.test(fs.readFileSync(path.join(c.proj, '.marvin', 'ferramentas.md'), 'utf8')));
  cleanup(c);

  // US-67: enabledPlugins in the settings files disables an installed plugin. Precedence: local > project > user.
  // The project's .claude/settings.json is planted BEFORE the run: marvin never overwrites an existing one.
  const plant = (name, userCfg, projFile, projCfg) => {
    const x = arena(name);
    const dir = path.join(x.lar, '.claude', 'plugins'); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'installed_plugins.json'), '{"plugins":{"ponytail@ponytail":[{"scope":"user"}]}}');
    fs.writeFileSync(path.join(x.lar, '.claude', '.ponytail-active'), 'full\n');
    if (userCfg !== null) fs.writeFileSync(path.join(x.lar, '.claude', 'settings.json'), userCfg);
    if (projFile) {
      fs.mkdirSync(path.join(x.proj, '.claude'), { recursive: true });
      fs.writeFileSync(path.join(x.proj, '.claude', projFile), projCfg);
    }
    return x;
  };
  const OFF = '{"enabledPlugins":{"ponytail@ponytail":false}}';
  const ON = '{"enabledPlugins":{"ponytail@ponytail":true}}';

  const d1 = plant('ponytail-desligado', OFF, null);
  const s1 = run(d1, '--no-git');
  check('US-67: enabledPlugins false no usuário: "installed but DISABLED", cita o arquivo, sem "loads in every project"',
        /installed but DISABLED/.test(s1.stdout) && /enabledPlugins in/.test(s1.stdout)
        && !/loads in every project/.test(s1.stdout) && !/run \/ponytail/.test(s1.stdout), s1.stdout.slice(-500));
  cleanup(d1);

  const d2 = plant('ponytail-local-vence', OFF, 'settings.local.json', ON);
  const s2 = run(d2, '--no-git');
  check('US-67: settings.local.json do projeto com true vence o false do usuário (não diz DISABLED)',
        !/DISABLED/.test(s2.stdout) && s2.status === 0, s2.stdout.slice(-500));
  cleanup(d2);

  const d3 = plant('ponytail-projeto-vence', OFF, 'settings.json', ON);
  const s3 = run(d3, '--no-git');
  check('US-67: settings.json do projeto com true vence o false do usuário (não diz DISABLED)',
        !/DISABLED/.test(s3.stdout) && s3.status === 0, s3.stdout.slice(-500));
  cleanup(d3);

  const d4 = plant('ponytail-json-ruim', '{ not json', null);
  const s4 = run(d4, '--no-git');
  check('US-67: settings.json do usuário com JSON inválido não quebra (exit 0) e não diz DISABLED',
        s4.status === 0 && !/DISABLED/.test(s4.stdout), s4.stdout.slice(-500));
  cleanup(d4);

  // US-67: project already has the record `sim` → the 2nd run must still warn DISABLED.
  const d5 = plant('ponytail-desligado-registrado', ON, null);
  run(d5, '--no-git', '--use=ponytail');
  fs.writeFileSync(path.join(d5.lar, '.claude', 'settings.json'), OFF);
  const s5 = run(d5, '--no-git');
  check('US-67: registro já `sim` + false no usuário: a 2ª rodada avisa DISABLED',
        /\| ponytail \| sim \|/.test(fs.readFileSync(path.join(d5.proj, '.marvin', 'ferramentas.md'), 'utf8'))
        && /ponytail installed but DISABLED/.test(s5.stdout), s5.stdout.slice(-500));
  cleanup(d5);

  // US-67: local false beats project true.
  const d6 = plant('ponytail-local-false', ON, 'settings.local.json', OFF);
  fs.writeFileSync(path.join(d6.proj, '.claude', 'settings.json'), ON);
  const s6 = run(d6, '--no-git');
  check('US-67: settings.local.json false vence settings.json true: DISABLED citando o local',
        /installed but DISABLED \(enabledPlugins in \.claude\/settings\.local\.json\)/.test(s6.stdout), s6.stdout.slice(-500));
  cleanup(d6);
}

// ── 9e3. Playwright adapter (US-34), one warning for two tools (US-32), Makefile target (US-35)
// KNOWN GAP: the TTY branch `y → sim` of Playwright is not tested — it is the same generic loop
// graphify and ponytail already go through; 9e covers it for them with no TTY here either.
// The trigger is the project (a web front in a package.json), not the machine: outside a web
// front the record gets no line and the output no word about it.
{
  const withDeps = (name, pkg, extra) => {
    const x = arena(name);
    fs.writeFileSync(path.join(x.proj, 'package.json'), JSON.stringify(pkg));
    if (extra) extra(x);
    return x;
  };
  const recOf = (x) => path.join(x.proj, '.marvin', 'ferramentas.md');
  const agentsOf = (x) => fs.readFileSync(path.join(x.proj, 'AGENTS.md'), 'utf8');

  const a = withDeps('pw-react', { dependencies: { react: '18' } });
  const r1 = run(a, '--no-git');
  check('US-34: front web sem TTY registra `não` e avisa com o comando',
        /^\| playwright \| não \|/m.test(fs.readFileSync(recOf(a), 'utf8'))
        && /playwright is suggested \(web front in package\.json\)[^\n]*no interactive terminal[^\n]*--use=[a-z,]*playwright/.test(r1.stdout), r1.stdout.slice(-500));
  check('US-34: registrado `não`, o AGENTS.md não ganha a regra', !/Playwright/.test(agentsOf(a)));
  const before = fs.readFileSync(recOf(a), 'utf8');
  run(a, '--no-git');
  check('US-34: segundo run deixa o registro igual', fs.readFileSync(recOf(a), 'utf8') === before);
  const r4 = run(a, '--no-git', '--use=playwright');
  check('US-34: base antiga + --use=playwright: o passo 10 acusa a seção faltando (desde 2.4.0)',
        /AGENTS\.md — missing the "Ferramentas" section on Playwright[^\n]*\(desde 2\.4\.0\)/.test(r4.stdout), r4.stdout.slice(-500));
  cleanup(a);

  const b = withDeps('pw-use', { dependencies: { react: '18' } });
  run(b, '--no-git', '--use=playwright', '--dry-run');
  check('US-34: --use=playwright --dry-run não cria o registro', !fs.existsSync(recOf(b)));
  run(b, '--no-git', '--use=playwright');
  check('US-34: --use=playwright grava `sim` com o alcance web/PWA',
        /^\| playwright \| sim \| .*web\/PWA/m.test(fs.readFileSync(recOf(b), 'utf8')));
  check('US-34: o AGENTS.md ganha a regra (selo baixa, só fecha com evidência, mobile nativo fora)',
        /## Ferramentas[\s\S]*\*\*Playwright CLI\*\*[\s\S]*confiança \*\*baixa\*\*[\s\S]*só\s+fecha\s+com\s+evidência[\s\S]*mobile\s+nativo/.test(agentsOf(b)));
  cleanup(b);

  const c = arena('pw-sem-front');
  const rc = run(c, '--no-git');
  check('US-34: sem front web, nada de playwright no registro, no AGENTS.md nem na saída',
        !/playwright/i.test(fs.readFileSync(recOf(c), 'utf8')) && !/playwright/i.test(agentsOf(c)) && !/playwright/i.test(rc.stdout), rc.stdout.slice(-400));
  cleanup(c);

  const d = withDeps('pw-nativo', { dependencies: { react: '18', 'react-native': '0.74' } });
  run(d, '--no-git');
  check('US-34: React Native sem react-dom é app nativo — nenhuma linha playwright',
        !/playwright/i.test(fs.readFileSync(recOf(d), 'utf8')));
  cleanup(d);

  const e = arena('pw-subrepo');
  fs.mkdirSync(path.join(e.proj, 'repos', 'web'), { recursive: true });
  fs.writeFileSync(path.join(e.proj, 'repos', 'web', 'package.json'), '{"dependencies":{"react":"18"}}');
  run(e, '--no-git');
  check('US-34: front só no sub-repo (repos/web) também oferece o playwright',
        /^\| playwright \| não \|/m.test(fs.readFileSync(recOf(e), 'utf8')));
  cleanup(e);

  // A new row goes inside the table, not at EOF after the project's own sections (14/10/2026).
  const s = arena('pw-secao');
  run(s, '--no-git');
  fs.appendFileSync(recOf(s), '\n## Painel do projeto\n\ntexto do projeto\n');
  run(s, '--no-git', '--use=playwright');
  const sAfter = fs.readFileSync(recOf(s), 'utf8');
  run(s, '--no-git', '--use=playwright');
  check('linha nova entra na tabela, antes da seção do projeto; 2º run não muda nada',
        /^\| ponytail \|[^\n]*\n\| ecc \|[^\n]*\n\| playwright \| sim \|[^\n]*\n\n## Painel do projeto\n\ntexto do projeto\n$/m.test(sAfter)
        && fs.readFileSync(recOf(s), 'utf8') === sAfter, sAfter.slice(-600));
  cleanup(s);

  // US-38: graphify on PATH is recorded as `sim` WITHOUT asking (no TTY here), ponytail still
  // defers to `não` with its warning. Hermetic: a fake `graphify` that succeeds at the head of PATH
  // and the ponytail planted in the arena's home. (Two tools deferring at once, the old US-32
  // "Flip them" line, cannot happen now that graphify never defers: that branch has no test.)
  const f = arena('juntos');
  fs.mkdirSync(path.join(f.lar, '.claude', 'plugins'), { recursive: true });
  fs.writeFileSync(path.join(f.lar, '.claude', 'plugins', 'installed_plugins.json'), '{"plugins":{"ponytail@ponytail":[{"scope":"user"}]}}');
  fs.writeFileSync(path.join(f.lar, '.claude', '.ponytail-active'), 'full\n');
  const bin = fakeGraphify(path.join(f.base, 'bin'), 0);
  const rf = spawnSync(process.execPath, [SCRIPT, '--no-git'], {
    cwd: f.proj, encoding: 'utf8',
    env: { ...hermeticEnv(), HOME: f.lar, USERPROFILE: f.lar, ...pathWith(bin) },
  });
  const recF = fs.readFileSync(recOf(f), 'utf8');
  check('US-38: graphify no PATH e sem TTY grava `sim` sem perguntar; ponytail instalado sem terminal grava `não` e avisa --use=ponytail (opcional)',
        /^\| graphify \| sim \|/m.test(recF) && /^\| ponytail \| não \|/m.test(recF) && /--use=ponytail/.test(rf.stdout) && rf.status === 0, rf.stdout.slice(-500));
  check('US-38: com graphify no PATH não há aviso de falta', !/graphify NOT found/.test(rf.stdout), rf.stdout.slice(-500));
  // an explicit `não` from the human survives graphify being on PATH (invariant 2)
  fs.writeFileSync(recOf(f), recF.replace(/^\| graphify \| sim \|/m, '| graphify | não |'));
  const noBefore = fs.readFileSync(recOf(f), 'utf8');
  spawnSync(process.execPath, [SCRIPT, '--no-git'], {
    cwd: f.proj, encoding: 'utf8',
    env: { ...hermeticEnv(), HOME: f.lar, USERPROFILE: f.lar, ...pathWith(bin) },
  });
  check('US-38: `não` gravado pelo humano não é sobrescrito com graphify no PATH', fs.readFileSync(recOf(f), 'utf8') === noBefore);
  cleanup(f);


  // US-35: `tests:` is not the `test` target; `test :` is.
  const mk = (name, text) => {
    const x = arena(name); fs.writeFileSync(path.join(x.proj, 'Makefile'), text); run(x, '--no-git'); return x;
  };
  const m1 = mk('mk-tests', 'tests:\n\techo x\n');
  check('US-35: Makefile só com `tests:` não vira `make test`', !/make test/.test(agentsOf(m1)));
  cleanup(m1);
  const m2 = mk('mk-espaco', 'test :\n\techo x\n');
  check('US-35: Makefile com `test :` vira `make test`', /make test/.test(agentsOf(m2)));
  cleanup(m2);
  // `build := ./out` is a variable (:=), not a target.
  const m3 = mk('mk-var', 'build := ./out\n');
  check('US-35: variável `build := …` não vira `make build`', !/make build/.test(agentsOf(m3)));
  cleanup(m3);
}

// ── 9e4. Impeccable adapter (US-106): offered only with a front, never installed or copied by marvin.
// KNOWN GAP: the TTY branch `y → sim` is not tested — same generic loop as playwright/ponytail (see 9e3).
// Hermetic: HOME redirected to the arena, so the owner's real Impeccable (project or global) is never seen.
{
  const withFront = (name) => {
    const x = arena(name);
    fs.writeFileSync(path.join(x.proj, 'package.json'), JSON.stringify({ dependencies: { react: '18', 'react-dom': '18' } }));
    return x;
  };
  const recOf = (x) => path.join(x.proj, '.marvin', 'ferramentas.md');
  const agentsOf = (x) => fs.readFileSync(path.join(x.proj, 'AGENTS.md'), 'utf8');
  const plantSkill = (root) => {
    const d = path.join(root, 'skills', 'impeccable'); fs.mkdirSync(d, { recursive: true });
    const f = path.join(d, 'SKILL.md'); fs.writeFileSync(f, '---\nname: impeccable\n---\n# plantada pelo teste\n');
    return f;
  };
  const plantPlugins = (x, json) => {
    const d = path.join(x.lar, '.claude', 'plugins'); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'installed_plugins.json'), json);
  };
  const IMP_OFFER = /impeccable not found[^\n]*npx impeccable install/;
  const IMP_FOUND = /impeccable is installed[^\n]*no interactive terminal[^\n]*--use=[a-z,]*impeccable/;

  // (a) no front: not a word about it in the record, AGENTS.md or output
  const a = arena('imp-sem-front');
  const ra = run(a, '--no-git');
  check('US-106: sem front, nada de impeccable no registro, no AGENTS.md nem na saída',
        !/impeccable/i.test(fs.readFileSync(recOf(a), 'utf8')) && !/impeccable/i.test(agentsOf(a)) && !/impeccable/i.test(ra.stdout), ra.stdout.slice(-400));
  cleanup(a);

  // (b) front, not installed: `não` row + the offer; marvin installs nothing
  const b = withFront('imp-oferta');
  const rb = run(b, '--no-git');
  check('US-106: com front e sem instalação, o registro ganha `não` e a saída oferece `npx impeccable install`',
        /^\| impeccable \| não \|/m.test(fs.readFileSync(recOf(b), 'utf8')) && IMP_OFFER.test(rb.stdout) && rb.status === 0, rb.stdout.slice(-500));
  check('US-106: registrado `não`, o AGENTS.md não ganha a seção e nada é instalado',
        !/Impeccable/.test(agentsOf(b)) && !fs.existsSync(path.join(b.proj, '.claude', 'skills', 'impeccable')) && !fs.existsSync(path.join(b.proj, '.codex')));
  cleanup(b);

  // (c) project scope: SKILL.md under the project's skills folder is detected; marvin touches none of it
  const c = withFront('imp-projeto');
  const skill = plantSkill(path.join(c.proj, '.claude'));
  const bytesC = fs.readFileSync(skill);
  const rc = run(c, '--no-git');
  check('US-106: SKILL.md em .claude/skills/impeccable do projeto: detecta e adia (sem TTY) com --use',
        IMP_FOUND.test(rc.stdout) && /^\| impeccable \| não \|/m.test(fs.readFileSync(recOf(c), 'utf8')), rc.stdout.slice(-500));
  check('US-106: instalado no projeto, os bytes ficam intactos e o marvin não cria .codex nem .github nem arquivo na pasta do Impeccable',
        fs.readFileSync(skill).equals(bytesC) && fs.readdirSync(path.dirname(skill)).join() === 'SKILL.md'
        && !fs.existsSync(path.join(c.proj, '.codex')) && !fs.existsSync(path.join(c.proj, '.github')));
  cleanup(c);
  for (const dir of ['.agents', '.github']) {
    const x = withFront('imp-projeto-' + dir.slice(1));
    plantSkill(path.join(x.proj, dir));
    check('US-106: SKILL.md em ' + dir + '/skills/impeccable também é detectada', IMP_FOUND.test(run(x, '--no-git').stdout));
    cleanup(x);
  }

  // (d) global scope: the user's skills folder, or a user-scope plugin entry
  const d1 = withFront('imp-global-skill');
  plantSkill(path.join(d1.lar, '.claude'));
  const rd1 = run(d1, '--no-git');
  check('US-106: ~/.claude/skills/impeccable/SKILL.md: detecta como escopo de usuário',
        IMP_FOUND.test(rd1.stdout) && /impeccable is installed — user scope/.test(rd1.stdout), rd1.stdout.slice(-500));
  cleanup(d1);
  const d2 = withFront('imp-global-plugin');
  plantPlugins(d2, '{"plugins":{"impeccable@impeccable":[{"scope":"user"}]}}');
  check('US-106: impeccable@… com scope user em installed_plugins.json: detecta', IMP_FOUND.test(run(d2, '--no-git').stdout));
  cleanup(d2);
  const d3 = withFront('imp-plugin-outro');
  plantPlugins(d3, '{"plugins":{"impeccable@impeccable":[{"scope":"project","projectPath":' + JSON.stringify(path.join(d3.base, 'outro-projeto')) + '}]}}');
  const rd3 = run(d3, '--no-git');
  check('US-106: scope project de OUTRO projeto não conta como instalado aqui',
        IMP_OFFER.test(rd3.stdout) && !IMP_FOUND.test(rd3.stdout), rd3.stdout.slice(-500));
  cleanup(d3);
  const d4 = withFront('imp-plugin-este');
  plantPlugins(d4, '{"plugins":{"impeccable@impeccable":[{"scope":"project","projectPath":' + JSON.stringify(d4.proj) + '}]}}');
  check('US-106: scope project deste projeto conta como instalado', IMP_FOUND.test(run(d4, '--no-git').stdout));
  cleanup(d4);

  // (e) ~/.impeccable/ is the engine cache, not an installation
  const e = withFront('imp-cache');
  fs.mkdirSync(path.join(e.lar, '.impeccable', 'bin'), { recursive: true });
  const re = run(e, '--no-git');
  check('US-106: só ~/.impeccable/bin (cache do motor) não é sinal de instalação',
        IMP_OFFER.test(re.stdout) && !IMP_FOUND.test(re.stdout), re.stdout.slice(-500));
  cleanup(e);

  // (f) --use: dry-run writes nothing; the real run records `sim` and writes the short section
  const f = withFront('imp-use');
  run(f, '--no-git', '--use=impeccable', '--dry-run');
  check('US-106: --use=impeccable --dry-run não cria o registro nem o AGENTS.md', !fs.existsSync(recOf(f)) && !fs.existsSync(path.join(f.proj, 'AGENTS.md')));
  run(f, '--no-git', '--use=impeccable');
  check('US-106: --use=impeccable grava `sim` com o alcance',
        /^\| impeccable \| sim \| .*não instala nem copia/m.test(fs.readFileSync(recOf(f), 'utf8')));
  check('US-106: o AGENTS.md gerado ganha a seção (selo baixa, live/Apply fora, PRODUCT.md e DESIGN.md do humano) e não manda usar',
        /## Ferramentas[\s\S]*\*\*Impeccable\*\*[\s\S]*confiança \*\*baixa\*\*[\s\S]*\*live\*[\s\S]*\*Apply\*[\s\S]*PRODUCT\.md[\s\S]*DESIGN\.md[\s\S]*do humano/.test(agentsOf(f))
        && !/use o Impeccable|use Impeccable/i.test(agentsOf(f)));
  // (g) idempotent: a 2nd --use and a plain run neither duplicate the row nor change a byte
  const recG = fs.readFileSync(recOf(f), 'utf8'), agG = agentsOf(f);
  run(f, '--no-git', '--use=impeccable');
  run(f, '--no-git');
  check('US-106: rodar de novo (com e sem --use) mantém uma linha só e os mesmos bytes no registro e no AGENTS.md',
        (fs.readFileSync(recOf(f), 'utf8').match(/^\| impeccable \|/gm) || []).length === 1
        && fs.readFileSync(recOf(f), 'utf8') === recG && agentsOf(f) === agG);
  // (i) record `sim` without an installation: informs, installs nothing, keeps `sim`
  const ri = run(f, '--no-git');
  check('US-106: registro `sim` sem instalação: informa que não está instalado e como instalar, sem instalar',
        /impeccable not found — the record says `sim` but it is not installed[^\n]*npx impeccable install/.test(ri.stdout)
        && /^\| impeccable \| sim \|/m.test(fs.readFileSync(recOf(f), 'utf8'))
        && !fs.existsSync(path.join(f.proj, '.claude', 'skills', 'impeccable')), ri.stdout.slice(-500));
  cleanup(f);

  // (h) old base (row `não`, AGENTS.md without the section) + --use: step 10 warns, AGENTS.md is the human's
  const h = withFront('imp-base-antiga');
  run(h, '--no-git');
  const agH = agentsOf(h);
  const rh = run(h, '--no-git', '--use=impeccable');
  check('US-106: base antiga + --use=impeccable: o passo 10 acusa a seção faltando (desde 3.4.5) e o AGENTS.md fica intocado',
        /AGENTS\.md — missing the "Ferramentas" section on Impeccable[^\n]*\(desde 3\.4\.5\)/.test(rh.stdout)
        && agentsOf(h) === agH && /^\| impeccable \| sim \|/m.test(fs.readFileSync(recOf(h), 'utf8')), rh.stdout.slice(-500));
  // dry-run with an existing `não` row leaves the record as it was
  const h2 = withFront('imp-dry-existente');
  run(h2, '--no-git');
  const recH2 = fs.readFileSync(recOf(h2), 'utf8');
  run(h2, '--no-git', '--use=impeccable', '--dry-run');
  check('US-106: --use=impeccable --dry-run sobre um registro `não` existente não o altera', fs.readFileSync(recOf(h2), 'utf8') === recH2);
  cleanup(h); cleanup(h2);
}

// ── 9e. monorepo: the sub-repo ignored by the root reaches the generated CLAUDE.md
// In a monorepo the graph was born useless IN SILENCE: the root ignores the sub-repos,
// graphify respects .gitignore, and what was left was a graph without the product code.
// Measured in a real monorepo: 2,783 of 2,854 nodes came from `.claude/` and zero from the product.
// The test does NOT need graphify installed — CI does not have it. Detection lives at the
// top of the script and the warning is written by step 7, which runs before step 8b gives up.
{
  const hasGit = spawnSync('git', ['--version'], { encoding: 'utf8' }).status === 0;
  if (!hasGit) {
    console.log('  - 9e pulado: git ausente nesta máquina');
  } else {
    const a = arena('monorepo');
    spawnSync('git', ['init', '-q', '.'], { cwd: a.proj });
    fs.mkdirSync(path.join(a.proj, 'svc-a'), { recursive: true });
    spawnSync('git', ['init', '-q', '.'], { cwd: path.join(a.proj, 'svc-a') });
    fs.writeFileSync(path.join(a.proj, '.gitignore'), 'svc-a/\n');
    run(a, '--no-git', '--graphify');
    const claude = path.join(a.proj, 'CLAUDE.md');
    const txt = fs.existsSync(claude) ? fs.readFileSync(claude, 'utf8') : '';
    check('o CLAUDE.md gerado avisa que o projeto é monorepo', /monorepo/i.test(txt));
    check('ele nomeia o sub-repo ignorado', /svc-a/.test(txt));
    check('ele desaconselha o `graphify update .`', /Não rode/.test(txt));
    cleanup(a);

    // 23a: the repos live under a parent folder (`repos/<x>`), two levels down.
    const n = arena('monorepo-aninhado'); n.real = true;
    spawnSync('git', ['init', '-q', '.'], { cwd: n.proj });
    for (const r of ['svc-a', 'svc-b']) {
      const dir = path.join(n.proj, 'repos', r, 'src');
      fs.mkdirSync(dir, { recursive: true });
      spawnSync('git', ['init', '-q', '.'], { cwd: path.join(n.proj, 'repos', r) });
      fs.writeFileSync(path.join(dir, r + '.ts'), 'export function f_' + r.replace('-', '_') + '() { return 1 }\n');
    }
    fs.writeFileSync(path.join(n.proj, '.gitignore'), 'repos/\n');
    run(n, '--no-git', '--graphify');
    const nt = fs.existsSync(path.join(n.proj, 'CLAUDE.md')) ? fs.readFileSync(path.join(n.proj, 'CLAUDE.md'), 'utf8') : '';
    check('sub-repos aninhados em repos/<x> são detectados e nomeados', /repos\/svc-a/.test(nt) && /repos\/svc-b/.test(nt));
    check('o CLAUDE.md aninhado desaconselha o `graphify update .`', /Não rode/.test(nt));
    // Real extraction needs the binary (CI does not have it) — same skip as 9f.
    if (spawnSync('graphify', ['--version'], { encoding: 'utf8', shell: true }).status !== 0) {
      console.log('  - 9e (grafo aninhado) pulado: graphify ausente no PATH (3 checks)'); skipped += 3;
    } else {
      fs.mkdirSync(path.join(n.proj, '.agents', 'x'), { recursive: true });
      fs.writeFileSync(path.join(n.proj, '.agents', 'x', 'espelho.py'), 'def espelho_unico(): return 1\n');
      fs.rmSync(path.join(n.proj, 'graphify-out'), { recursive: true, force: true });
      run(n, '--no-git', '--graphify');
      let nodes = [];
      try { nodes = JSON.parse(fs.readFileSync(path.join(n.proj, 'graphify-out', 'graph.json'), 'utf8')).nodes || []; } catch {}
      const has = (s) => nodes.filter(x => JSON.stringify(x).includes(s)).length;
      check('o grafo tem nós dos DOIS sub-repos aninhados', has('svc_a') > 0 && has('svc_b') > 0);
      check('.agents/ fica fora da extração', has('espelho_unico') === 0);
      check('.graphifyignore é criado', fs.existsSync(path.join(n.proj, '.graphifyignore')));
    }
    cleanup(n);
  }
}

// ── 9f. --graphify-git-hook: writes the post-commit and NEVER overwrites an existing one
// The graph ages with every commit and does not warn; the hook closes that gap. But
// post-commit is contested ground — it may already have someone's lint, changelog or CI.
// Overwriting there is destroying someone else's work, which is invariant 1 applied outside memory.
// Skips without graphify on PATH: the block lives after the version check, and CI does not have it.
{
  const hasGraphify = spawnSync('graphify', ['--version'], { encoding: 'utf8', shell: true }).status === 0;
  const hasGit = spawnSync('git', ['--version'], { encoding: 'utf8' }).status === 0;
  if (!hasGraphify || !hasGit) {
    console.log('  - 9f pulado: precisa de git e graphify no PATH (4 checks)'); skipped += 4;
  } else {
    const a = arena('githook'); a.real = true;
    spawnSync('git', ['init', '-q', '.'], { cwd: a.proj });
    run(a, '--no-git', '--graphify', '--graphify-git-hook');
    const hook = path.join(a.proj, '.git', 'hooks', 'post-commit');
    check('--graphify-git-hook escreve o post-commit', fs.existsSync(hook));
    const txt = fs.existsSync(hook) ? fs.readFileSync(hook, 'utf8') : '';
    check('o hook traz a válvula de escape', /MARVIN_SKIP_GRAPH_HOOK/.test(txt));
    check('o hook fixa PYTHONHASHSEED — grafo tem que ser reprodutível',
          /PYTHONHASHSEED=0/.test(txt));
    const mine = '#!/bin/sh\necho hook-de-outra-pessoa\n';
    fs.writeFileSync(hook, mine);
    run(a, '--no-git', '--graphify', '--graphify-git-hook');
    check('post-commit que já existe NÃO é sobrescrito',
          fs.readFileSync(hook, 'utf8') === mine);
    cleanup(a);
  }
}

// ── 9g. canonical commands: read from the manifest, never guessed. The manager comes
//     from the LOCKFILE — it is the most expensive mistake (npm install in a pnpm project dirties the lock).
{
  const a = arena('cmd');
  fs.writeFileSync(path.join(a.proj, 'package.json'),
    JSON.stringify({ name: 'cobaia', scripts: { test: 'vitest', build: 'tsc', dev: 'vite' } }));
  fs.writeFileSync(path.join(a.proj, 'pnpm-lock.yaml'), '');
  const r = run(a, '--no-git');
  const md = fs.readFileSync(path.join(a.proj, 'AGENTS.md'), 'utf8');
  check('o AGENTS.md ganha a tabela de comandos canônicos', /## Comandos canônicos/.test(md));
  // Assertion on the TABLE ROW, not a loose substring: `pnpm install` contains
  // `npm install`, and the block's own prose cites npm as the example of the mistake.
  check('o gerenciador vem do lockfile, não do palpite',
        /| Instalar | `pnpm install` |/.test(md));
  check('o script do package.json vira comando', /pnpm run test/.test(md));
  // The origin is what keeps the block from aging silently when the manifest changes.
  check('cada linha declara de onde saiu', /package.json > scripts.test/.test(md));
  check('a lacuna manual some quando o script preencheu', !/como rodar teste e build/.test(md));
  check('a saída anuncia o passo 1b', /1b. Canonical commands/.test(r.stdout));
  cleanup(a);
}

// ── 9h. without a readable manifest the script does NOT invent a command — the manual gap stays.
{
  const a = arena('cmd-vazio');
  fs.rmSync(path.join(a.proj, 'package.json'));
  run(a, '--no-git');
  const md = fs.readFileSync(path.join(a.proj, 'AGENTS.md'), 'utf8');
  check('sem manifesto, nenhuma tabela de comando é inventada', !/## Comandos canônicos/.test(md));
  check('sem manifesto, a lacuna manual permanece', /como rodar teste e build/.test(md));
  cleanup(a);
}
// ── 9i. the note is fixed context and has a ceiling. The warning is only useful with a
//     DESTINATION — so the test covers both halves: that it measures, and that it says where the overflow goes.
{
  const a = arena('nota');
  run(a, '--no-git');
  const note = path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md');
  const shortOne = run(a, '--dry-run');
  check('a nota entra na conta do contexto fixo', /tk  onde_paramos\.md/.test(shortOne.stdout));
  check('a fonte e o adaptador entram na mesma conta', /tk  AGENTS\.md/.test(shortOne.stdout) && /tk  CLAUDE\.md/.test(shortOne.stdout));
  check('e a conta fecha com o total do que carrega sempre', /loads in EVERY session/.test(shortOne.stdout));
  check('nota recém-criada não dispara aviso', !/not a report/.test(shortOne.stdout));

  // 12 KB: twice the ceiling, so the test does not depend on the exact value.
  fs.appendFileSync(note, '#'.repeat(12 * 1024));
  const longOne = run(a, '--dry-run');
  check('nota longa é acusada', /not a report/.test(longOne.stdout));
  check('o aviso aponta o destino do transbordo', longOne.stdout.includes('Contexto/Fluxos/<fluxo>.md') && /its Sobre\.md under/.test(longOne.stdout));
  check('o aviso lembra que o relato é git log', /→ git log/.test(longOne.stdout));
  cleanup(a);
}

// ── 9j. OLD LAYOUT (08_Memoria/, 10_Decisoes/): still detected, the junction goes to
//     where the notes ARE, nothing is moved, and the script warns. The decisions folder
//     is born explained — empty, it teaches nobody.
{
  const a = arena('dec');
  fs.mkdirSync(path.join(a.proj, '.marvin', '08_Memoria'), { recursive: true });
  const r = run(a, '--no-git');
  check('layout antigo é acusado, não migrado', /old layout/.test(r.stdout) && /nothing was moved/.test(r.stdout));
  check('Memoria/ NÃO nasce ao lado do 08_Memoria/', !fs.existsSync(path.join(a.proj, '.marvin', 'Memoria')));
  check('Contexto/ NÃO nasce no layout antigo', !fs.existsSync(path.join(a.proj, '.marvin', 'Contexto')));
  let target = null; try { target = fs.readlinkSync(memoryPath(a.lar, a.proj)); } catch {}
  check('a junction aponta para onde as notas estão',
        target !== null && path.resolve(target) === path.resolve(path.join(a.proj, '.marvin', '08_Memoria')), 'aponta para ' + target);
  const rd = path.join(a.proj, '.marvin', '10_Decisoes', 'README.md');
  check('10_Decisoes nasce com README', fs.existsSync(rd));
  const txt = fs.existsSync(rd) ? fs.readFileSync(rd, 'utf8') : '';
  check('o README contrasta os dois regimes', /sobrescrito, sempre um/.test(txt) && /imutável, um por decisão/.test(txt));
  check('o README ensina o descarte, que é a parte que paga', /descartado/i.test(txt));
  check('o README resolve publicar-ou-não sem config', txt.includes('10_Decisoes/privado/'));
  const md = fs.readFileSync(path.join(a.proj, 'AGENTS.md'), 'utf8');
  check('o AGENTS.md ensina para onde vai o transbordo da nota', /A nota é curta; a decisão é imutável/.test(md));
  cleanup(a);
}
// ── 9k. the note promises three questions and delivers three. It delivered FOUR, and the
//     fourth ("Contexto que economiza tempo") duplicated AGENTS.md's `## Armadilhas` by
//     design — it was 41% of this repository's note and the only section without a ceiling.
{
  const a = arena('tres');
  run(a, '--no-git');
  const note = fs.readFileSync(path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md'), 'utf8');
  const sections = note.split(NLQ).filter(l => l.startsWith('## '));
  check('a nota gerada tem exatamente duas seções', sections.length === 2, 'tem: ' + sections.join(' | '));
  check('e são: em andamento · travado', /## Em andamento/.test(note) && /## Travado/.test(note));
  check('a seção que duplicava o AGENTS.md saiu', !/Contexto que economiza tempo/.test(note));
  // The header has to say WHERE each thing goes — without a destination, "be brief" is
  // empty advice. And it has to NAME the loophole: everyone obeyed "do not create a new
  // file" by creating a new section inside the same file (18 of them in a real project).
  check('o cabeçalho manda o estado da US para o Sobre.md dela', /Sobre\.md/.test(note) && /não aqui/.test(note));
  check('o cabeçalho nomeia a brecha: seção de relato é o mesmo erro', /seção de relato/.test(note));
  check('o cabeçalho manda a US concluída para Releases', /Releases\/<versao>\.md/.test(note));
  check('o cabeçalho manda o histórico para o git log', /git log/.test(note));
  cleanup(a);
}
// ── 9l. an ORPHAN junction (points to a folder that no longer exists) is REPOINTED, not
//     just reported. Renaming the vault lands exactly here, and the script only warned —
//     two real occurrences in real projects on the same day brought this branch.
{
  const a = arena('orfa');
  run(a, '--no-git');
  const mem = memoryPath(a.lar, a.proj);
  const vault = path.join(a.proj, '.marvin');
  fs.writeFileSync(path.join(vault, 'Memoria', 'prova.md'), '# prova' + NLQ);
  // Simulates the rename: the junction target stops existing, the content goes to another name.
  fs.renameSync(vault, path.join(a.proj, '.docs'));
  fs.renameSync(path.join(a.proj, '.docs'), vault);
  // Points the junction at a dead path, as the rename would.
  try { fs.unlinkSync(mem); } catch {}
  fs.symlinkSync(path.join(a.proj, '.docs', 'Memoria'), mem, 'junction');

  const r = run(a, '--no-git');
  check('junction órfã é acusada', /no longer exists/.test(r.stdout), r.stdout.slice(-400));
  check('e é repontada para o vault vivo', /repointed to/.test(r.stdout));
  let target = null;
  try { target = fs.readlinkSync(mem); } catch {}
  check('a junction aponta para o vault de verdade',
        target !== null && path.resolve(target) === path.resolve(path.join(vault, 'Memoria')),
        'aponta para ' + target);
  check('a nota continua visível pelo caminho do agente',
        fs.existsSync(path.join(mem, 'prova.md')));
  cleanup(a);
}

// ── 9m. the pointer the person sees has to work for whoever installed through npm. The
//     clone path only works for whoever cloned — and the main route became the package.
{
  const a = arena('ponteiro');
  const h = run(a, '--help');
  check('o --help mostra o comando instalado primeiro', h.stdout.includes("    marvin [flags]"));
  check('o --help mostra o npx como alternativa', h.stdout.includes("npx marvin-kb [flags]"));
  check('o --help não ensina mais <path>/marvin/marvin.mjs',
        !h.stdout.includes('<path>/marvin/marvin.mjs'));
  const r = run(a, '--no-git');
  check('o rodapé aponta o PROMPT.md por URL, que serve a clone e npm',
        r.stdout.includes('github.com/Josuebmota/Marvin/blob/main/PROMPT.md'));
  cleanup(a);
}
// ── 9o. step 6's new branch GOES THROUGH the shim: --dry-run has to ANNOUNCE the
//     orphan fix and not execute it. A new write that calls fs directly makes the
//     dry-run lie silently — it is a trap declared in AGENTS.md.
{
  const a = arena('dry-orfa');
  run(a, '--no-git');
  const mem = memoryPath(a.lar, a.proj);
  try { fs.unlinkSync(mem); } catch {}
  const dead = path.join(a.proj, '.docs', 'Memoria');
  fs.symlinkSync(dead, mem, 'junction');

  const r = run(a, '--dry-run');
  check('o dry-run anuncia a remoção do link', /remove link/.test(r.stdout), r.stdout.slice(-300));
  check('e diz que é SÓ o link', /only the link/.test(r.stdout));
  let target = null;
  try { target = fs.readlinkSync(mem); } catch {}
  check('o dry-run NÃO mexeu na junction',
        target !== null && path.resolve(target) === path.resolve(dead),
        'aponta para ' + target);
  cleanup(a);
}
// ── 9p. graph organization: every folder is born with the file that says what goes in
//     it, AGENTS.md carries the rule repeated before every US, and Design/ is only born
//     when there is a front end — read from package.json, not guessed.
{
  const a = arena('grafo');
  fs.writeFileSync(path.join(a.proj, 'package.json'), '{"name":"x","dependencies":{"react":"18"}}');
  run(a, '--no-git');
  const m = path.join(a.proj, '.marvin');
  const sobre = fs.readFileSync(path.join(m, 'Contexto', 'Sobre.md'), 'utf8');
  check('Contexto/Sobre.md é o nó raiz e explica a organização', /Como esta base está organizada/.test(sobre) && /## Rumo/.test(sobre));
  check('Contexto/Design/ nasce quando há front', fs.existsSync(path.join(m, 'Contexto', 'Design')) && /## Design/.test(sobre));
  const plan = fs.readFileSync(path.join(m, 'Planejamento', 'README.md'), 'utf8');
  check('o formato da US tem Rumo, Código tocado, Time e Skills',
        /## Rumo/.test(plan) && /## Código tocado/.test(plan) && /## Time/.test(plan) && /## Skills/.test(plan));
  check('11_Sessoes/ e as pastas numeradas não nascem mais',
        !fs.existsSync(path.join(m, '11_Sessoes')) && !fs.existsSync(path.join(m, '10_Decisoes')) && !fs.existsSync(path.join(m, '08_Memoria')));
  const md = fs.readFileSync(path.join(a.proj, 'AGENTS.md'), 'utf8');
  check('o AGENTS.md só lembra a regra "antes de qualquer US"; ela mora no Planejamento/README', /## Antes de qualquer US/.test(md) && /## Antes de qualquer US/.test(plan) && /scout/.test(plan) && /em camadas/.test(plan));
  const ret = fs.readFileSync(path.join(a.proj, '.claude', 'commands', 'retomar.md'), 'utf8');
  check('a regra de fechar sessão mora no /retomar, onde dispara', /## Ao fechar/.test(ret) && /primeira frase/.test(ret) && !/## Higiene de sessão — quando/.test(md));
  check('a tabela de portabilidade mora no Sobre.md, não no AGENTS.md', /## Portabilidade/.test(sobre) && !/## Portabilidade/.test(md));
  check('o AGENTS.md ensina "a nota aponta; o nó guarda"', /A nota aponta; o nó guarda/.test(md));
  check('o AGENTS.md nomeia a brecha da seção de relato', /seção de relato dentro dela/.test(md));

  const b = arena('semfront');
  run(b, '--no-git');
  check('sem front, Design/ não nasce', !fs.existsSync(path.join(b.proj, '.marvin', 'Contexto', 'Design')));
  cleanup(a); cleanup(b);
}

// ── 9q. the docs side of the graph is generated by marvin, by regex, and appended
//     straight into graph.json — measured on 10/09: graphify only indexes .md through an
//     LLM and discards the doc→code edge. This test does not need graphify: with graph.json
//     present, the append runs even without the binary. With the binary, the result has to be the same.
{
  const a = arena('docgrafo');
  fs.mkdirSync(path.join(a.proj, 'src'), { recursive: true });
  fs.writeFileSync(path.join(a.proj, 'src', 'pag.js'), 'export function estornar(v) { return v; }' + NLQ);
  run(a, '--no-git');
  const us = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E1', 'F1', 'US-1');
  fs.mkdirSync(us, { recursive: true });
  fs.writeFileSync(path.join(us, 'Sobre.md'), [
    '---', 'tipo: us', 'estado: ativa', 'pai: ../Sobre.md', '---', '# US-1 — estorno',
    '## Fluxos ligados', '- [pag](../../../../../Contexto/Fluxos/pag.md)',
    '## Código tocado', '- `src/pag.js` — `estornar`', '- `src/pag.js` — `sumiu`', ''].join(NLQ));
  fs.writeFileSync(path.join(us, '..', 'Sobre.md'), '---' + NLQ + 'tipo: feature' + NLQ + '---' + NLQ + '# F1' + NLQ);
  fs.writeFileSync(path.join(a.proj, '.marvin', 'Contexto', 'Fluxos', 'pag.md'), '# Fluxo pag' + NLQ + '[US-1](../../Planejamento/Novos/E1/F1/US-1/Sobre.md)' + NLQ);
  // code graph as `graphify extract --code-only` writes it — predictable ids
  const output = path.join(a.proj, 'graphify-out');
  fs.mkdirSync(output, { recursive: true });
  const graph = { directed: true, nodes: [
    { id: 'src_pag', label: 'pag.js', file_type: 'code', source_file: 'src/pag.js', _origin: 'ast' },
    { id: 'src_pag_estornar', label: 'estornar()', file_type: 'code', source_file: 'src/pag.js', _origin: 'ast' }],
    edges: [{ source: 'src_pag', target: 'src_pag_estornar', relation: 'contains', _origin: 'ast' }] };
  fs.writeFileSync(path.join(output, 'graph.json'), JSON.stringify(graph));

  const r = run(a, '--no-git', '--graphify');
  check('o anexo dos docs roda e conta nós e arestas', /knowledge base in the graph — \d+ doc node\(s\), \d+ edge\(s\)/.test(r.stdout), r.stdout.slice(-600));
  const g = JSON.parse(fs.readFileSync(path.join(output, 'graph.json'), 'utf8'));
  const edges = g.edges || g.links || [];
  const has = (s, t, rel) => edges.some(e => e.source === s && e.target === t && e.relation === rel);
  const usId = 'marvin_planejamento_novos_e1_f1_us_1_sobre';
  check('US → função de código vira touches', has(usId, 'src_pag_estornar', 'touches'), JSON.stringify(edges.filter(e => e._origin === 'marvin').map(e => e.source + '>' + e.target)));
  check('US → fluxo vira references', has(usId, 'marvin_contexto_fluxos_pag', 'references'));
  check('pai: vira child_of', has(usId, 'marvin_planejamento_novos_e1_f1_sobre', 'child_of'));
  check('o nó da US carrega tipo e estado', g.nodes.some(n => n.id === usId && n.estado === 'ativa' && n.tipo === 'us'));
  check('função que não existe vira AVISO, não nó fantasma', /`sumiu` is not a node in `src\/pag\.js`/.test(r.stdout) && !g.nodes.some(n => n.id === 'src_pag_sumiu'));
  check('função que não existe NÃO derruba o arquivo da US', has(usId, 'src_pag', 'touches'), JSON.stringify(edges.filter(e => e._origin === 'marvin').map(e => e.source + '>' + e.target)));
  check('exemplo dentro de bloco de código não vira aresta', !edges.some(e => e.target === 'src_checkout_pagamento_calcularestorno'));
  const before = edges.filter(e => e._origin === 'marvin').length;
  run(a, '--no-git', '--graphify');
  const g2 = JSON.parse(fs.readFileSync(path.join(output, 'graph.json'), 'utf8'));
  check('rodar de novo não duplica o lado dos docs', (g2.edges || g2.links).filter(e => e._origin === 'marvin').length === before);
  cleanup(a);
}

// ── 9q-c. US-66: graphify 0.9.37 indexes .md itself and its doc file node has the SAME id
//      marvin generates. The merge only removed `_origin === 'marvin'`, so ids came out duplicated.
{
  const a = arena('docgrafo-colisao');
  run(a, '--no-git');
  const relUs = '.marvin/Planejamento/Novos/E1/F1/US-1/Sobre.md';
  const us = path.join(a.proj, ...relUs.split('/').slice(0, -1));
  fs.mkdirSync(us, { recursive: true });
  fs.writeFileSync(path.join(us, 'Sobre.md'), ['---', 'tipo: us', 'estado: ativa', '---', '# US-1 — colisão', ''].join(NLQ));
  // same id formula as `idOf` in marvin.mjs (docsGraph)
  const idOf = (rel) => rel.replace(/\\/g, '/').replace(/\.[^./]+$/, '')
    .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();
  const usId = idOf(relUs);
  const output = path.join(a.proj, 'graphify-out');
  fs.mkdirSync(output, { recursive: true });
  const graph = { directed: true, nodes: [
    { id: usId, label: 'Sobre.md', file_type: 'document', source_file: relUs, _origin: 'ast' },
    { id: usId + '_secao', label: 'US-1 — colisão', file_type: 'document', source_file: relUs, _origin: 'ast' }],
    edges: [{ source: usId, target: usId + '_secao', relation: 'contains', _origin: 'ast' }] };
  fs.writeFileSync(path.join(output, 'graph.json'), JSON.stringify(graph));
  const read = () => JSON.parse(fs.readFileSync(path.join(output, 'graph.json'), 'utf8'));
  const dups = (g) => { const seen = new Set(); return g.nodes.map(n => n.id).filter(id => seen.has(id) || !seen.add(id)); };

  run(a, '--no-git', '--graphify');
  const g1 = read();
  const mine = g1.nodes.filter(n => n.id === usId);
  check('US-66: nó do doc que o graphify já indexou não duplica o id', dups(g1).length === 0, 'duplicados: ' + dups(g1).join(', '));
  check('US-66: o nó do doc fica com _origin marvin e o tipo do frontmatter',
        mine.length === 1 && mine[0]._origin === 'marvin' && mine[0].tipo === 'us', JSON.stringify(mine));
  check('US-66: o nó de seção do graphify continua no grafo', g1.nodes.some(n => n.id === usId + '_secao'));

  run(a, '--no-git', '--graphify');
  const g2 = read();
  check('US-66: 2ª rodada deixa os nós idênticos (mesma contagem, ids únicos)',
        g2.nodes.length === g1.nodes.length && dups(g2).length === 0 &&
        JSON.stringify(g2.nodes.map(n => n.id).sort()) === JSON.stringify(g1.nodes.map(n => n.id).sort()),
        g1.nodes.length + ' -> ' + g2.nodes.length);

  // already-duplicated graph (left by the old merge) with the marvin nodes up to date: must be cleaned ON DISK
  const gp = path.join(output, 'graph.json');
  const g3 = read();
  g3.nodes.push({ id: usId, label: 'Sobre.md', file_type: 'document', source_file: relUs, _origin: 'ast' });
  fs.writeFileSync(gp, JSON.stringify(g3));
  const dirty = fs.readFileSync(gp, 'utf8');
  run(a, '--no-git', '--graphify');
  const clean = fs.readFileSync(gp, 'utf8');
  check('US-66: grafo já duplicado e docs em dia: a rodada seguinte limpa e escreve', dups(read()).length === 0 && clean !== dirty, 'dups: ' + dups(read()).join(', '));
  run(a, '--no-git', '--graphify');
  check('US-66: 3ª rodada não reescreve o grafo', fs.readFileSync(gp, 'utf8') === clean);
  check('US-66: a limpeza mantém o nó marvin e o de seção', read().nodes.filter(n => n.id === usId && n._origin === 'marvin').length === 1 && read().nodes.some(n => n.id === usId + '_secao'));

  // --status: every doc node is `ast` but marvin edges exist -> the doc side was never merged
  const alien = { directed: true, nodes: [
    { id: usId, label: 'Sobre.md', file_type: 'document', source_file: relUs, _origin: 'ast' },
    { id: 'src_x', label: 'x.js', file_type: 'code', source_file: 'src/x.js', _origin: 'ast' }],
    edges: [{ source: usId, target: 'src_x', relation: 'touches', _origin: 'marvin' }] };
  fs.writeFileSync(path.join(output, 'graph.json'), JSON.stringify(alien));
  const st = run(a, '--status').stdout.replace(/\x1b\[[0-9;]*m/g, '');
  check('US-66: --status avisa quando os nós-doc são todos do graphify e há arestas do marvin',
        /marvin --graphify/.test(st), st.slice(-400));
  cleanup(a);
}

// ── 9q-b. US-23b: "Código tocado" in a parent folder with repos/<x>. Needs git (sub-repo
//      detection) but not graphify: the graph.json is synthetic, ids as merge-graphs writes them.
{
  const hasGit = spawnSync('git', ['--version'], { encoding: 'utf8' }).status === 0;
  if (!hasGit) { console.log('  - 9q-b pulado: git ausente (7 checks)'); skipped += 7; }
  else {
    const a = arena('docgrafo-aninhado');
    spawnSync('git', ['init', '-q', '.'], { cwd: a.proj });
    fs.writeFileSync(path.join(a.proj, '.gitignore'), 'repos/\n');
    for (const [r, files] of [['svc-a', ['a.js', 'dup.js']], ['svc-b', ['b.js', 'dup.js']]]) {
      const dir = path.join(a.proj, 'repos', r);
      fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
      spawnSync('git', ['init', '-q', '.'], { cwd: dir });
      for (const f of files) fs.writeFileSync(path.join(dir, 'src', f), 'export const x = 1' + NLQ);
    }
    run(a, '--no-git');
    const feat = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E1', 'F1');
    fs.mkdirSync(feat, { recursive: true });
    fs.writeFileSync(path.join(feat, 'Sobre.md'), '---' + NLQ + 'tipo: feature' + NLQ + '---' + NLQ + '# F1' + NLQ);
    const mkUs = (n, est, lines) => {
      const d = path.join(feat, 'US-' + n); fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'Sobre.md'), ['---', 'tipo: us', 'estado: ' + est, 'pai: ../Sobre.md', '---', '# US-' + n + ' — teste',
        '## Código tocado', ...lines, '', '## Rumo', '- **07/10/2026** — teste', ''].join(NLQ));
    };
    mkUs(1, 'refinada', ['- `repos/svc-a/src/a.js`', '- `src/b.js`', '- `src/dup.js`', '- `src/nada.js`']);
    mkUs(2, 'refinada', ['- `repos/svc-b/src/b.js`']);
    const output = path.join(a.proj, 'graphify-out'); fs.mkdirSync(output, { recursive: true });
    const code = (repo, local, file) => ({ id: repo + '::' + local, repo, local_id: local, label: file, file_type: 'code', source_file: file, _origin: 'ast' });
    fs.writeFileSync(path.join(output, 'graph.json'), JSON.stringify({ directed: true, edges: [], nodes: [
      code('repos__svc-a', 'src_a', 'src/a.js'), code('repos__svc-b', 'src_b', 'src/b.js'),
      code('repos__svc-a', 'src_dup', 'src/dup.js'), code('repos__svc-b', 'src_dup', 'src/dup.js')] }));
    const r = run(a, '--no-git', '--graphify');
    const g = JSON.parse(fs.readFileSync(path.join(output, 'graph.json'), 'utf8'));
    const touched = new Set((g.edges || g.links || []).filter(e => e.relation === 'touches' && /us_1_sobre$/.test(e.source)).map(e => e.target));
    check('caminho COM prefixo resolve para o nó do sub-repo', touched.has('repos__svc-a::src_a'), [...touched].join(','));
    check('caminho SEM prefixo, achado em um só repo, liga', touched.has('repos__svc-b::src_b'), [...touched].join(','));
    check('caminho em dois repos é ambíguo: avisa e não liga a nenhum', /`src\/dup\.js` is ambiguous/.test(r.stdout) && ![...touched].some(t => /src_dup/.test(t)));
    check('caminho que não existe em nenhum cai no aviso de sempre', /`src\/nada\.js` does not exist/.test(r.stdout));
    const st = run(a, '--status').stdout.replace(/\x1b\[[0-9;]*m/g, '');
    const ilhas = st.slice(st.indexOf('Ilhas'));
    check('--status: o mesmo arquivo, com e sem prefixo, é uma ilha só', /[▹▶] \S+\s+2 US:.*US-1.*US-2/.test(ilhas), ilhas.slice(0, 400));
    const ru = run(a, '--us', 'Novos/E1/F1/US-1'); 
    const imp = fs.readFileSync(path.join(feat, 'US-1', 'Sobre.md'), 'utf8');
    check('--us: o Impacto enxerga os nós dos sub-repos (2 resolvidos)', /Toca 2 nó\(s\) de código/.test(imp), imp.slice(imp.indexOf('## Impacto')).slice(0, 300));
    check('o sub-repo não ganha arquivo novo do marvin', !fs.existsSync(path.join(a.proj, 'repos', 'svc-a', 'graphify-out')));
    cleanup(a);
  }
}

// ── 9r. --us: the physical trigger of the "before any US" rule. Creates the missing
//     Sobre.md chain, adds the child to the existing parent, puts the pointer in the note
//     — and running again duplicates nothing. /us and /fechar are born in 7b.
{
  const a = arena('us');
  run(a, '--no-git');
  check('/us nasce no 7b', fs.existsSync(path.join(a.proj, '.claude', 'commands', 'us.md')));
  check('/fechar nasce no 7b, o par do /retomar', fs.existsSync(path.join(a.proj, '.claude', 'commands', 'fechar.md')));
  const r = run(a, '--us', 'Novos/Pagamentos/Estorno/US-01-parcial');
  check('--us sai 0', r.status === 0, r.stdout.slice(-300));
  const P = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'Pagamentos');
  check('--us cria Epic, Feature e US', ['Sobre.md', 'Estorno/Sobre.md', 'Estorno/US-01-parcial/Sobre.md'].every(f => fs.existsSync(path.join(P, f))));
  const us = fs.readFileSync(path.join(P, 'Estorno', 'US-01-parcial', 'Sobre.md'), 'utf8');
  check('a US nasce no formato: Time, Skills, Código tocado, Rumo datado', /tipo: us/.test(us) && /## Time/.test(us) && /## Skills/.test(us) && /## Código tocado/.test(us) && /- \*\*\d\d\/\d\d\/\d{4}\*\*/.test(us));
  const note1 = fs.readFileSync(path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md'), 'utf8');
  check('o ponteiro entra na nota e o placeholder sai', note1.includes('](../Planejamento/Novos/Pagamentos/Estorno/US-01-parcial/Sobre.md)') && !/_\(uma por linha/.test(note1));
  run(a, '--us', 'Novos/Pagamentos/Estorno/US-02-total');
  const feat = fs.readFileSync(path.join(P, 'Estorno', 'Sobre.md'), 'utf8');
  check('a segunda US entra em Filhos da Feature que já existia', /US-01-parcial\/Sobre\.md/.test(feat) && /US-02-total\/Sobre\.md/.test(feat));
  const before = fs.readFileSync(path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md'), 'utf8');
  run(a, '--us', 'Novos/Pagamentos/Estorno/US-02-total');
  const after = fs.readFileSync(path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md'), 'utf8');
  check('--us duas vezes não duplica o ponteiro', before === after && (after.match(/^- \[US-02-total\]/gm) || []).length === 1);
  check('--us com caminho errado sai != 0 e não cria nada', run(a, '--us', 'Errado/x').status !== 0 && !fs.existsSync(path.join(a.proj, '.marvin', 'Planejamento', 'Errado')));

  { const a = arena('us83'); run(a, '--no-git');
  // US-83: the path the note and --status show works too. `../Planejamento/…` is the note's own form (relative to
  // .marvin/Memoria/); the script cuts up to `Planejamento/`, so the cwd does not matter and the test does not need one.
  const PL = path.join(a.proj, '.marvin', 'Planejamento');
  const tree = (d) => { const o = []; (function w(x) { for (const e of fs.readdirSync(x, { withFileTypes: true })) { const p = path.join(x, e.name); o.push(path.relative(d, p)); if (e.isDirectory()) w(p); } })(d); return o.sort().join('|'); };
  const ref = 'Novos/E83/F83/US-83x';
  const forms = [ref, '.marvin/Planejamento/' + ref + '/Sobre.md', path.join(PL, ...ref.split('/'), 'Sobre.md'), '../Planejamento/' + ref + '/Sobre.md',
                 '.marvin\\Planejamento\\' + ref.replace(/\//g, '\\') + '\\Sobre.md', path.join(PL, ...ref.split('/')) + path.sep];
  run(a, '--us', ref);
  const treeRef = tree(a.proj), noteRef = fs.readFileSync(path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md'), 'utf8');
  check('US-83: a US de referência nasceu no lugar certo', fs.existsSync(path.join(PL, 'Novos', 'E83', 'F83', 'US-83x', 'Sobre.md')));
  check('US-83: as formas do caminho (curta, .marvin/, absoluta, ../, com \\ e com / final) resolvem para a mesma US, sem pasta extra e sem ponteiro duplicado',
        forms.every(f => { const rr = run(a, '--us', f); return rr.status === 0 && tree(a.proj) === treeRef; }) && fs.readFileSync(path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md'), 'utf8') === noteRef);
  check('US-83: a forma --us=<caminho> também', run(a, '--us=.marvin/Planejamento/' + ref + '/Sobre.md').status === 0 && tree(a.proj) === treeRef);
  // a path form creates a NEW US in the right place (not under a duplicated chain)
  const rn = run(a, '--us', '.marvin/Planejamento/Novos/E83/F83/US-83n/Sobre.md');
  check('US-83: caminho com Sobre.md cria a US nova só no lugar certo', rn.status === 0 && fs.existsSync(path.join(PL, 'Novos', 'E83', 'F83', 'US-83n', 'Sobre.md')) && !fs.existsSync(path.join(PL, '.marvin')) && !fs.existsSync(path.join(PL, 'Planejamento')) && !fs.existsSync(path.join(a.proj, '.marvin', '.marvin')));
  const ra = run(a, '--us', '.marvin/Planejamento/Novos/E83/F83/US-83a/Sobre.md', '--anotada');
  check('US-83: com --anotada o caminho do Sobre.md cria a US anotada no lugar certo', ra.status === 0 && /estado: anotada/.test(fs.readFileSync(path.join(PL, 'Novos', 'E83', 'F83', 'US-83a', 'Sobre.md'), 'utf8')) && !fs.existsSync(path.join(PL, 'Planejamento')));
  const rr = run(a, '--us', '../Planejamento/Novos/E83/F83/US-83r/Sobre.md', '--refinada');
  check('US-83: com --refinada o caminho do Sobre.md cria a US refinada no lugar certo', rr.status === 0 && /estado: refinada/.test(fs.readFileSync(path.join(PL, 'Novos', 'E83', 'F83', 'US-83r', 'Sobre.md'), 'utf8')) && !fs.existsSync(path.join(PL, 'Planejamento')), rr.stdout.slice(-300) + rr.stderr.slice(-300));
  const t0 = tree(a.proj);
  const bad = [run(a, '--us', '/tmp/x/Novos/E/F/US-1/Sobre.md'), run(a, '--us', '.marvin/Memoria/Planejamento-x/Novos/E/F/US-1'), run(a, '--us', 'Outro/Planejamento/E/F/US-1/Sobre.md')];
  check('US-83: caminho fora de Planejamento/ recusa com código 2, mostra um exemplo e não cria nada', bad.every(b => b.status === 2 && /e\.g\. Novos\//.test(b.stdout + b.stderr)) && tree(a.proj) === t0);
  cleanup(a); }

  { const a = arena('us102'); run(a, '--no-git');
  // US-102: a new US with a US-NN prefix that exists at another path warns (both paths) and still writes, exit 0.
  const PL = path.join(a.proj, '.marvin', 'Planejamento');
  const first = run(a, '--us', 'Novos/E/F/US-77-a');
  check('US-102: sem colisão não avisa', first.status === 0 && !/already exists at/.test(first.stdout + first.stderr), first.stdout.slice(-300));
  const col = run(a, '--us', 'Manutencao/E2/F2/US-77-b');
  const colOut = col.stdout + col.stderr;
  check('US-102: colisão avisa com os dois caminhos, escreve a US e sai 0', col.status === 0 && /already exists at Novos\/E\/F\/US-77-a/.test(colOut) && /Manutencao\/E2\/F2\/US-77-b/.test(colOut) && fs.existsSync(path.join(PL, 'Manutencao', 'E2', 'F2', 'US-77-b', 'Sobre.md')), colOut.slice(-300));
  const again = run(a, '--us', 'Manutencao/E2/F2/US-77-b');
  check('US-102: repetir o mesmo caminho não avisa', again.status === 0 && !/already exists at/.test(again.stdout + again.stderr), again.stdout.slice(-300));
  cleanup(a); }

  // ── 9s. --status: reads the nodes, checks against the note, and the exit code is the message.
  const s1 = run(a, '--status');
  check('--status sai 0 quando nota e nós concordam', s1.status === 0, s1.stdout.slice(-400));
  check('--status lista as US com a cadeia Epic › Feature', /US-01-parcial/.test(s1.stdout) && /Pagamentos › Estorno/.test(s1.stdout));
  check('--status mostra o progresso por Epic', /0\/2 US concluídas/.test(s1.stdout));
  check('--status traz a conta do contexto fixo', /loads in EVERY session/.test(s1.stdout));
  check('--status não escreve nada', fs.readFileSync(path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md'), 'utf8') === after);
  // A concluded US still in the note: the most common loophole after closing a delivery.
  const usFile = path.join(P, 'Estorno', 'US-01-parcial', 'Sobre.md');
  fs.writeFileSync(usFile, fs.readFileSync(usFile, 'utf8').replace('estado: ativa', 'estado: concluida'));
  const s2 = run(a, '--status');
  check('--status acusa US concluída que ainda está na nota', s2.status !== 0 && /still in the note/.test(s2.stdout));
  check('--status acusa concluída sem Evidência', /without Evidência/.test(s2.stdout));
  // A report section inside the note: the loophole the text names and the status catches.
  fs.appendFileSync(path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md'), NLQ + '## Última rodada' + NLQ + NLQ + 'fizemos muita coisa' + NLQ);
  const s3 = run(a, '--status');
  check('--status acusa seção de relato na nota', /look like a report/.test(s3.stdout));
  cleanup(a);
}

// ── 9t. --migrar: old layout → graph, with the backup verified before moving, links
//     rewritten, and what takes judgment listed instead of guessed.
{
  const a = arena('migrar');
  const m = path.join(a.proj, '.marvin');
  fs.mkdirSync(path.join(m, '08_Memoria'), { recursive: true });
  fs.mkdirSync(path.join(m, '10_Decisoes'), { recursive: true });
  fs.mkdirSync(path.join(m, '11_Sessoes'), { recursive: true });
  fs.writeFileSync(path.join(m, '08_Memoria', 'onde_paramos.md'), '# nota' + NLQ + 'ver [x](../10_Decisoes/x.md)' + NLQ);
  fs.writeFileSync(path.join(m, '08_Memoria', 'MEMORY.md'), '- [nota](onde_paramos.md)' + NLQ);
  fs.writeFileSync(path.join(m, '10_Decisoes', 'x.md'), '# x' + NLQ + 'nota: `.marvin/08_Memoria/onde_paramos.md`' + NLQ);
  fs.writeFileSync(path.join(m, '10_Decisoes', 'README.md'), '# Decisões' + NLQ);
  fs.writeFileSync(path.join(m, '00_Fontes_Externas.md'), '# fontes' + NLQ);
  fs.writeFileSync(path.join(m, '00_Inicio.md'), '# inicio' + NLQ);
  run(a, '--no-git');   // scaffolds on the old layout: junction → 08_Memoria
  // readlinkSync on a junction may come with a trailing separator (it happened on CI's
  // windows-latest, not on the local machine): resolve before looking at the name, instead of a regex on raw text.
  const linkTarget = () => { try { return path.basename(path.resolve(fs.readlinkSync(memoryPath(a.lar, a.proj)))); } catch { return ''; } };
  check('cenário: junction aponta para 08_Memoria', linkTarget() === '08_Memoria', 'alvo: ' + linkTarget());
  const d = run(a, '--migrar', '--dry-run');
  check('--migrar --dry-run não move nada', fs.existsSync(path.join(m, '08_Memoria', 'onde_paramos.md')) && !fs.existsSync(path.join(m, 'Memoria')));
  const r = run(a, '--migrar');
  check('--migrar sai 0', r.status === 0, r.stdout.slice(-400));
  check('backup completo antes de mover', fs.existsSync(path.join(m, '99_Backup', 'antes-do-grafo', '08_Memoria', 'onde_paramos.md')) && fs.existsSync(path.join(m, '99_Backup', 'antes-do-grafo', '10_Decisoes', 'x.md')));
  check('memória inteira em Memoria/, 08_Memoria some', fs.existsSync(path.join(m, 'Memoria', 'onde_paramos.md')) && fs.existsSync(path.join(m, 'Memoria', 'MEMORY.md')) && !fs.existsSync(path.join(m, '08_Memoria')));
  check('decisão vai para Contexto/Arquitetura; o README antigo para o backup', fs.existsSync(path.join(m, 'Contexto', 'Arquitetura', 'x.md')) && fs.existsSync(path.join(m, '99_Backup', '10_Decisoes-README.md')) && !fs.existsSync(path.join(m, '10_Decisoes')));
  check('fontes e índice antigo', fs.existsSync(path.join(m, 'Fontes', 'Externas.md')) && fs.existsSync(path.join(m, '99_Backup', '00_Inicio.md')) && !fs.existsSync(path.join(m, '11_Sessoes')));
  check('links reescritos nos dois sentidos',
        /\.\.\/Contexto\/Arquitetura\/x\.md/.test(fs.readFileSync(path.join(m, 'Memoria', 'onde_paramos.md'), 'utf8')) &&
        /\.marvin\/Memoria\/onde_paramos\.md/.test(fs.readFileSync(path.join(m, 'Contexto', 'Arquitetura', 'x.md'), 'utf8')));
  check('--migrar diz o que ficou para o humano', /left for you/.test(r.stdout) && /the note/.test(r.stdout));
  const r2 = run(a, '--no-git');
  check('o run seguinte reponta a junction para Memoria/', linkTarget() === 'Memoria', 'alvo: ' + linkTarget() + ' | ' + r2.stdout.slice(-300));
  check('e cria os templates do layout novo', fs.existsSync(path.join(m, 'Contexto', 'Sobre.md')) && fs.existsSync(path.join(m, 'Planejamento', 'README.md')));
  check('--migrar de novo: nada a migrar, sai 0', run(a, '--migrar').status === 0);
  cleanup(a);
}

// ── 9u. step 3 tells a declared backup from shell junk. `firestore.rules.bak` in a real
//     repo was called "malformed shell command" — a warning that teaches the wrong thing.
{
  const a = arena('backup');
  fs.writeFileSync(path.join(a.proj, 'firestore.rules.bak'), 'x' + NLQ);
  fs.writeFileSync(path.join(a.proj, '{'), '');
  const r = run(a, '--no-git');
  check('.bak é acusado como backup, com a pergunta certa', /firestore\.rules\.bak.*backup file in the root/.test(r.stdout) && /meant to be versioned/.test(r.stdout));
  check('.bak NÃO entra na lista de lixo de shell nem no rm -f', !/rm -f.*firestore\.rules\.bak/.test(r.stdout));
  check('lixo de shell continua sendo acusado como lixo', /rm -f.*"\{"/.test(r.stdout));
  cleanup(a);
}

// ── 9v. --release closes the cycle. Invariant 1 in the script's most dangerous spot: it
//     REMOVES lines from the note — only the line whose US went in, with the count checked,
//     and the release written first. Without Evidência it writes nothing; running again refuses; dry-run does not touch the disk.
{
  const a = arena('release');
  run(a, '--no-git');
  for (const u of ['US-01-a', 'US-02-b', 'US-03-c']) run(a, '--us', 'Novos/E/F/' + u);
  const P = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E', 'F');
  const mark = (u, evid) => { const p = path.join(P, u, 'Sobre.md'); let s = fs.readFileSync(p, 'utf8').replace('estado: ativa', 'estado: concluida'); if (evid) s = s.replace(/## Evidência[\s\S]*$/, '## Evidência' + NLQ + '- ' + evid + NLQ); fs.writeFileSync(p, s); };
  mark('US-01-a', 'PR #1 verde');
  mark('US-02-b', null);   // concluded WITHOUT evidence
  const note = path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md');
  const before = fs.readFileSync(note, 'utf8');
  const r0 = run(a, '--release', '1.0.0');
  check('--release aborta sem Evidência, com o nome, e não escreve nada', r0.status !== 0 && /US-02-b/.test(r0.stdout) && !fs.existsSync(path.join(a.proj, '.marvin', 'Releases', '1.0.0.md')) && fs.readFileSync(note, 'utf8') === before);
  // US-146: only "sem evidência" with a real reason counts; an empty one, the literal placeholder or any other _(…)_ does not.
  for (const [label, evid] of [['motivo vazio', '_(sem evidência: )_'], ['literal <motivo>', '_(sem evidência: <motivo>)_'], ['outro _(…)_', '_(preencher depois)_']]) {
    mark('US-02-b', evid);
    const rb = run(a, '--release', '1.0.0');
    check('US-146: ' + label + ' continua barrado', rb.status !== 0 && /US-02-b/.test(rb.stdout) && !fs.existsSync(path.join(a.proj, '.marvin', 'Releases', '1.0.0.md')), rb.stdout.slice(-300));
  }
  mark('US-02-b', '_(sem evidência: hotfix (sem PR) urgente)_');
  const st = run(a, '--status');
  check('US-146: com motivo (e parênteses) o --status não avisa', !/without Evidência/.test(st.stdout), st.stdout.slice(-300));
  const d = run(a, '--release', '1.0.0', '--dry-run');
  check('--release --dry-run mostra o conteúdo e não escreve', /US-01-a/.test(d.stdout) && /US-02-b/.test(d.stdout) && !fs.existsSync(path.join(a.proj, '.marvin', 'Releases', '1.0.0.md')) && fs.readFileSync(note, 'utf8') === before);
  const r1 = run(a, '--release', '1.0.0');
  check('--release sai 0 e escreve o índice', r1.status === 0, r1.stdout.slice(-400));
  const rel = fs.readFileSync(path.join(a.proj, '.marvin', 'Releases', '1.0.0.md'), 'utf8');
  check('o índice tem as duas concluídas com evidência, e não a ativa', /US-01-a/.test(rel) && /US-02-b/.test(rel) && !/US-03-c/.test(rel) && /PR #1 verde/.test(rel));
  const after = fs.readFileSync(note, 'utf8');
  check('a nota perde exatamente as duas linhas e mantém a ativa e as seções', !/US-01-a/.test(after) && !/US-02-b/.test(after) && /US-03-c/.test(after) && /## Travado/.test(after));
  check('o --status volta a sair 0', run(a, '--status').status === 0);
  check('--release de novo com a mesma versão recusa', run(a, '--release', '1.0.0').status !== 0);
  const r2 = run(a, '--release', '1.0.1');
  check('versão nova sem US nova: nada a escrever, sai 0, sem arquivo', r2.status === 0 && !fs.existsSync(path.join(a.proj, '.marvin', 'Releases', '1.0.1.md')));
  check('--release não faz tag nem commit — sugere', /git tag -a v1\.0\.0/.test(r1.stdout));
  cleanup(a);
}

// ── 9w. --status --curto is hook output: no header, no color, and ALWAYS exits 0 — in a
//     hook, exit != 0 becomes a visible error and takes the session down. 7b generates the
//     hook; someone else's settings.json is untouched byte for byte.
{
  const a = arena('curto');
  run(a, '--no-git');
  const settings = path.join(a.proj, '.claude', 'settings.json');
  check('o 7b gera o settings.json com o hook SessionStart', fs.existsSync(settings) && /SessionStart/.test(fs.readFileSync(settings, 'utf8')) && /--status --curto/.test(fs.readFileSync(settings, 'utf8')));
  check('e ele é JSON válido', (() => { try { JSON.parse(fs.readFileSync(settings, 'utf8')); return true; } catch { return false; } })());
  run(a, '--us', 'Novos/E/F/US-1');
  const usFile = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E', 'F', 'US-1', 'Sobre.md');
  fs.writeFileSync(usFile, fs.readFileSync(usFile, 'utf8').replace('estado: ativa', 'estado: concluida'));
  check('--status acusa e sai 1', run(a, '--status').status === 1);
  const c = run(a, '--status', '--curto');
  check('--status --curto acusa a mesma coisa e sai 0', c.status === 0 && /still in the note/.test(c.stdout));
  check('--curto não tem cabeçalho nem cor', !/agent memory/.test(c.stdout) && !/\x1b\[/.test(c.stdout));
  check('--curto cabe no orçamento do hook (≤ 200 tk)', Buffer.byteLength(c.stdout) / 4 <= 200, Buffer.byteLength(c.stdout) + ' bytes');
  // someone else's settings.json
  const foreign = '{\n  "permissions": { "allow": ["Bash(ls)"] }\n}\n';
  fs.writeFileSync(settings, foreign);
  const r = run(a, '--no-git');
  // US-61: the only thing marvin adds to someone else's settings.json is `model` (when absent); the rest stays.
  check('settings.json alheio: só ganha o `model`, o resto fica igual, e o bloco do hook é impresso',
        JSON.stringify(JSON.parse(fs.readFileSync(settings, 'utf8'))) === JSON.stringify({ ...JSON.parse(foreign), model: 'sonnet' }) && /not merged/.test(r.stdout) && /SessionStart/.test(r.stdout));
  check('o passo 10 cobra o hook que falta', /settings\.json — missing/.test(r.stdout));
  cleanup(a);
}

// ── 9w2. US-78: --status flags a document above the ceiling and a fragment nobody points to;
//      a small linked one triggers neither; --curto stays silent about both.
{
  const a = arena('teto-doc');
  run(a, '--no-git');
  const ctx = path.join(a.proj, '.marvin', 'Contexto');
  fs.mkdirSync(ctx, { recursive: true });
  fs.writeFileSync(path.join(ctx, 'indice.md'), '# Índice\n\n- [ligado](ligado.md)\n- [grande](grande.md)\n');
  fs.writeFileSync(path.join(ctx, 'ligado.md'), '# Ligado\n\npequeno e apontado.\n');
  fs.writeFileSync(path.join(ctx, 'grande.md'), '# Grande\n\n' + 'linha de texto\n'.repeat(320));
  fs.writeFileSync(path.join(ctx, 'solto.md'), '# Solto\n\nninguém aponta para mim.\n');
  fs.writeFileSync(path.join(ctx, 'filho.md'), '---\npai: indice.md\n---\n# Filho\n\ntem pai declarado.\n');
  const before = fs.readFileSync(path.join(ctx, 'solto.md'), 'utf8');
  const s = run(a, '--status').stdout.replace(/\x1b\[[0-9;]*m/g, '');
  check('--status acusa documento acima do teto, com o caminho e como quebrar', /Documentos grandes[\s\S]*Contexto\/grande\.md[\s\S]*índice curto/.test(s), s.slice(0, 600));
  check('--status acusa fragmento órfão com o caminho', /Fragmentos órfãos[\s\S]*Contexto\/solto\.md/.test(s), s.slice(0, 600));
  check('documento ligado e pequeno não dispara nenhum aviso', !/! \.marvin\/Contexto\/(ligado|filho|indice)\.md/.test(s), s.slice(0, 600));
  check('o --status do teto não escreve nada', fs.readFileSync(path.join(ctx, 'solto.md'), 'utf8') === before);
  const c = run(a, '--status', '--curto').stdout;
  check('--curto não fala de documento grande nem de órfão', !/Documentos grandes|Fragmentos órfãos|grande\.md|solto\.md/.test(c), c.slice(0, 300));
  cleanup(a);
}

// ── 9w3. US-87: the ceiling skips a cancelled node and a concluded one cited in a release; Fontes/ is a root.
{
  const a = arena('teto-isenta');
  run(a, '--no-git');
  const m = path.join(a.proj, '.marvin');
  const big = '# Grande\n\n' + 'linha de texto\n'.repeat(320);
  const mk = (rel, estado) => {
    const d = path.join(m, 'Planejamento', 'Novos', rel);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'Sobre.md'), '---\ntipo: us\nestado: ' + estado + '\npai: ../Sobre.md\n---\n' + big + (estado === 'concluida' ? '\n## Evidência\nteste passou\n' : ''));
  };
  mk('US-1-noRelease', 'concluida'); mk('US-2-foraRelease', 'concluida'); mk('US-3-cancelada', 'cancelada'); mk('US-4-ativa', 'ativa');
  fs.mkdirSync(path.join(m, 'Releases'), { recursive: true });
  fs.writeFileSync(path.join(m, 'Releases', 'v1.md'), '# v1\n\n- [US-1](../Planejamento/Novos/US-1-noRelease/Sobre.md)\n');
  fs.mkdirSync(path.join(m, 'Fontes'), { recursive: true });
  fs.writeFileSync(path.join(m, 'Fontes', 'cru.md'), '# Cru\n\nsem link e sem pai.\n');
  fs.mkdirSync(path.join(m, 'Contexto'), { recursive: true });
  fs.writeFileSync(path.join(m, 'Contexto', 'cru.md'), '# Cru\n\nsem link e sem pai.\n');
  const s = run(a, '--status').stdout.replace(/\x1b\[[0-9;]*m/g, '');
  check('US concluída grande citada em release não avisa', !/US-1-noRelease/.test(s), s.slice(0, 800));
  check('US concluída grande fora de release avisa', /US-2-foraRelease/.test(s), s.slice(0, 800));
  check('US cancelada grande não avisa', !/US-3-cancelada/.test(s), s.slice(0, 800));
  check('US ativa grande avisa', /US-4-ativa/.test(s), s.slice(0, 800));
  check('arquivo sem link e sem pai em Fontes/ não é órfão', !/Fontes\/cru\.md/.test(s), s.slice(0, 800));
  check('o mesmo arquivo fora de Fontes/ é órfão', /Contexto\/cru\.md/.test(s), s.slice(0, 800));
  cleanup(a);
}

// ── 9w4. US-85: the full --status names each annotation (cap 10, then "… e mais N"); --curto keeps only the number.
{
  const a = arena('anotadas');
  run(a, '--no-git');
  const m = path.join(a.proj, '.marvin');
  const mk = (n) => {
    const d = path.join(m, 'Planejamento', 'Novos', 'US-' + n + '-nota');
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'Sobre.md'), '---\ntipo: us\nestado: anotada\npai: ../Sobre.md\n---\n# US-' + n + ' — nota\n');
  };
  mk(1);
  const strip = (r) => r.stdout.replace(/\x1b\[[0-9;]*m/g, '');
  const s1 = strip(run(a, '--status'));
  check('US-85: com 1 anotada o --status mostra o caminho do Sobre.md', /Anotadas[\s\S]*\.marvin\/Planejamento\/Novos\/US-1-nota\/Sobre\.md/.test(s1) && !/e mais/.test(s1), s1.slice(0, 500));
  for (let n = 2; n <= 11; n++) mk(n);
  const s11 = strip(run(a, '--status'));
  check('US-85: com 11 anotadas aparecem 10 caminhos e "… e mais 1"', (s11.match(/Novos\/US-\d+-nota\/Sobre\.md/g) || []).length === 10 && /… e mais 1\b/.test(s11), s11.slice(0, 900));
  const c = run(a, '--status', '--curto').stdout;
  check('US-85: o --curto não lista caminho de anotada, só o número', /11 anotada\(s\)/.test(c) && !/US-\d+-nota/.test(c), c.slice(0, 300));
  cleanup(a);
}

// ── 9w5. US-90: an ativa outside the note is flagged when stalled (> 14 days) and when it looks done (Evidência filled);
//     both are warnings only (exit code untouched); the template teaches the `--pausar "qa"` example (UPDATES mark).
{
  const a = arena('estado-envelhece');
  run(a, '--no-git');
  const m = path.join(a.proj, '.marvin');
  const fmt = (d) => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
  const mk = (nome, rumo, evidencia) => {
    const d = path.join(m, 'Planejamento', 'Novos', nome);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'Sobre.md'), '---\ntipo: us\nestado: ativa\npai: ../Sobre.md\n---\n# ' + nome + ' — x\n\n## Rumo\n\n- **' + rumo + '** — andou\n\n## Evidência\n\n' + evidencia + '\n');
  };
  const strip = (r) => r.stdout.replace(/\x1b\[[0-9;]*m/g, '');
  mk('US-901-velha', '01/01/2020', '');
  mk('US-902-nova', fmt(new Date()), '');
  const s1 = strip(run(a, '--status'));
  check('US-90: ativa fora da nota com Rumo de mais de 14 dias gera o aviso de parada', /no Rumo for more than 14 days[^\n]*US-901/.test(s1), s1.slice(0, 900));
  check('US-90: ativa fora da nota com Rumo recente não é citada como parada', !/no Rumo for more than 14 days[^\n]*US-902/.test(s1), s1.slice(0, 900));
  check('US-90: ativa sem Evidência não gera "looks done"', !/looks done/.test(s1), s1.slice(0, 900));
  const ex1 = run(a, '--status').status;
  mk('US-903-feita', fmt(new Date()), 'Rodei o teste e passou.');
  const s2 = strip(run(a, '--status'));
  check('US-90: ativa com Evidência gera "looks done" e cita só ela', /looks done[^\n]*US-903/.test(s2) && !/looks done[^\n]*US-90[12]/.test(s2), s2.slice(0, 900));
  check('US-90: os avisos novos não mudam o exit code do --status', run(a, '--status').status === ex1, String(ex1));
  fs.appendFileSync(path.join(m, 'Memoria', 'onde_paramos.md'), '\n- [US-903](../Planejamento/Novos/US-903-feita/Sobre.md) — em teste\n');
  const s2n = strip(run(a, '--status'));
  check('US-90: ativa NA nota com Evidência ganha "ativa with Evidência filled" no item', /US-903[\s\S]*?ativa with Evidência filled/.test(s2n), s2n.slice(0, 900));
  check('US-90: o --curto não ganha as linhas novas (fora do escopo)', !/fora da nota (sem Rumo|parece)/.test(strip(run(a, '--status', '--curto'))));
  for (let n = 10; n < 22; n++) mk('US-91' + n + '-velha', '01/01/2020', '');
  const s3 = strip(run(a, '--status'));
  check('US-90: a lista de paradas fora da nota tem teto de 10 e "… e mais N"', /… e mais 3\b/.test(s3), s3.slice(0, 1200));
  const pr = path.join(m, 'Planejamento', 'README.md');
  const tpl = fs.readFileSync(pr, 'utf8');
  check('US-90: o template do Planejamento ensina o --pausar "qa"', /Codada\s+e\s+falta\s+só\s+conferir/.test(tpl) && /--pausar\s+"qa"/.test(tpl));
  fs.writeFileSync(pr, tpl.replace(/\s*Codada\s+e\s+falta[\s\S]*?destrava\)\./, ''));
  const old = run(a, '--no-git', '--no-questions').stdout;
  check('US-90: base sem o exemplo no template ganha o aviso do passo 10', /10\. Updates/.test(old) && /--pausar "qa"/.test(old), old.slice(-600));
  cleanup(a);
}

// ── 9w6. US-99: a note pointing at a `cancelada` US, or keeping the `_(uma frase)_` placeholder, gets a warning
//     in --status, --curto and --html; warning only (exit code equal to the clean note's).
{
  const a = arena('nota-velha');
  run(a, '--no-git');
  const m = path.join(a.proj, '.marvin');
  const noteFile = path.join(m, 'Memoria', 'onde_paramos.md');
  const strip = (r) => r.stdout.replace(/\x1b\[[0-9;]*m/g, '');
  const mk = (nome, estado) => {
    const d = path.join(m, 'Planejamento', 'Novos', nome);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'Sobre.md'), '---\ntipo: us\nestado: ' + estado + '\npai: ../Sobre.md\n---\n# ' + nome + ' — x\n\n## Rumo\n\n- **01/01/2020** — andou\n');
  };
  mk('US-991-viva', 'ativa');
  mk('US-992-morta', 'cancelada');
  const base = fs.readFileSync(noteFile, 'utf8');
  fs.writeFileSync(noteFile, base + '\n- [US-991](../Planejamento/Novos/US-991-viva/Sobre.md) — seguir com o teste\n');
  const limpa = run(a, '--status');
  check('US-99: nota limpa não gera os avisos novos', !/cancelada but still|_\(uma frase\)_/.test(strip(limpa)), strip(limpa).slice(0, 600));
  fs.writeFileSync(noteFile, base + '\n- [US-992](../Planejamento/Novos/US-992-morta/Sobre.md) — seguir com o teste\n');
  const canc = run(a, '--status');
  check('US-99: nota que aponta US cancelada gera o aviso', /cancelada but still in the note/.test(strip(canc)), strip(canc).slice(0, 600));
  check('US-99: o aviso de cancelada não muda o exit code do --status', canc.status === limpa.status, canc.status + ' vs ' + limpa.status);
  check('US-99: o --curto e o --html também levam o aviso de cancelada e saem 0', /cancelada but still/.test(strip(run(a, '--status', '--curto'))) && run(a, '--status', '--curto').status === 0 && run(a, '--status', '--html').status === canc.status);
  fs.writeFileSync(noteFile, base + '\n- [US-991](../Planejamento/Novos/US-991-viva/Sobre.md) — próximo passo: _(uma frase)_\n');
  const ph = run(a, '--status');
  check('US-99: ponteiro com o placeholder _(uma frase)_ gera o aviso', /still the placeholder/.test(strip(ph)), strip(ph).slice(0, 600));
  check('US-99: o aviso do placeholder não muda o exit code do --status', ph.status === limpa.status, ph.status + ' vs ' + limpa.status);
  check('US-99: o --curto leva o aviso do placeholder', /still the placeholder/.test(strip(run(a, '--status', '--curto'))));
  cleanup(a);
}

// ── 9w6b. US-148: --higiene, the read-only gate. One case per reason, clean base, old layout, no .marvin, git status unchanged,
//      and --status/--curto keep their exit codes (the gate adds a list in computeStatus, not a warning or a problem).
{
  const a = arena('higiene');
  run(a, '--no-git');
  const m = path.join(a.proj, '.marvin');
  const noteFile = path.join(m, 'Memoria', 'onde_paramos.md');
  const strip = (r) => r.stdout.replace(/\x1b\[[0-9;]*m/g, '');
  const mk = (nome, estado) => {
    const d = path.join(m, 'Planejamento', 'Novos', nome);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'Sobre.md'), '---\ntipo: us\nestado: ' + estado + '\npai: ../Sobre.md\n---\n# ' + nome + ' — x\n\n## Rumo\n\n- **01/01/2020** — andou\n');
  };
  mk('US-481-viva', 'ativa'); mk('US-482-feita', 'concluida'); mk('US-483-morta', 'cancelada');
  const base = fs.readFileSync(noteFile, 'utf8').replace(/\s+$/, '') + '\n';
  const ptr = (n, nome, resto) => `- [${n}](../Planejamento/Novos/${nome}/Sobre.md) — ${resto}\n`;
  const viva = ptr('US-481', 'US-481-viva', 'seguir com o teste');
  const caso = (txt) => { fs.writeFileSync(noteFile, base + '\n' + txt); return run(a, '--higiene'); };
  const marca = (r) => (strip(r).match(/^marvin higiene: (\d+) problema\(s\)$/m) || [])[1];
  const codes = () => [run(a, '--status').status, run(a, '--status', '--curto').status];

  const limpa = caso(viva);
  check('US-148: base limpa sai 0 e termina com a marca de 0 problemas', limpa.status === 0 && marca(limpa) === '0' && strip(limpa).trim().split('\n').pop() === 'marvin higiene: 0 problema(s)' && !/:\d+: /.test(strip(limpa)), strip(limpa));
  const cLimpa = codes();

  const conc = caso(viva + ptr('US-482', 'US-482-feita', 'fechada'));
  check('US-148: US concluída na nota sai 1 com arquivo:linha, motivo e conserto', conc.status === 1 && marca(conc) === '1'
    && /^\.marvin\/Memoria\/onde_paramos\.md:\d+: US-482\S* está concluída e ainda na nota — tire da nota; ela vai para Releases\/$/m.test(strip(conc)), strip(conc));
  check('US-148: o --status e o --curto de concluída não mudam o código de saída', codes().join() === '1,0', codes().join());
  const canc = caso(viva + ptr('US-483', 'US-483-morta', 'morta'));
  check('US-148: US cancelada na nota sai 1 ("tire da nota")', canc.status === 1 && marca(canc) === '1' && /US-483\S* está cancelada e ainda na nota — tire da nota$/m.test(strip(canc)), strip(canc));
  check('US-148: o --status e o --curto de cancelada saem como a base limpa', codes().join() === cLimpa.join(), codes().join() + ' vs ' + cLimpa.join());
  const sumiu = caso(viva + ptr('US-484', 'US-484-nao-existe', 'sumiu'));
  check('US-148: ponteiro para arquivo inexistente sai 1', sumiu.status === 1 && marca(sumiu) === '1' && /ponteiro para arquivo que não existe/.test(strip(sumiu)), strip(sumiu));
  check('US-148: o --status e o --curto de ponteiro inexistente mantêm o código de saída', codes().join() === '1,0', codes().join());
  const fora = caso('');
  check('US-148: ativa fora da nota sai 1, cita o Sobre.md da US e o conserto', fora.status === 1 && marca(fora) === '1'
    && /^\.marvin\/Planejamento\/Novos\/US-481-viva\/Sobre\.md:1: US-481\S* está ativa e fora da nota — rode `marvin --us <caminho>` ou pause/m.test(strip(fora)), strip(fora));
  check('US-148: o --status e o --curto de ativa fora da nota mantêm o código de saída', codes().join() === cLimpa.join(), codes().join() + ' vs ' + cLimpa.join());
  const ph = caso(ptr('US-481', 'US-481-viva', 'aberta 22/12/2026; próximo passo: _(uma frase)_'));
  check('US-148: o placeholder _(uma frase)_ sai 1 e a linha da nota é citada', ph.status === 1 && marca(ph) === '1'
    && /^\.marvin\/Memoria\/onde_paramos\.md:\d+: o próximo passo ainda é o texto de exemplo _\(uma frase\)_ — troque pelo próximo passo, em uma frase, ou tire a linha$/m.test(strip(ph)), strip(ph));
  check('US-148: o --status e o --curto do placeholder mantêm o código de saída', codes().join() === cLimpa.join(), codes().join() + ' vs ' + cLimpa.join());
  const dois = caso(viva + ptr('US-482', 'US-482-feita', 'fechada') + ptr('US-483', 'US-483-morta', 'morta'));
  check('US-148: dois achados somam na marca', dois.status === 1 && marca(dois) === '2', strip(dois));

  // the ativa that came back from pausada by --ativa gets no pointer: the gate catches it
  run(a, '--us', 'Novos/E/F/US-485-volta');
  run(a, '--us', 'Novos/E/F/US-485-volta', '--pausar', 'o dono responder');
  fs.writeFileSync(noteFile, base + '\n' + viva);   // the note no longer lists it
  const pausada = run(a, '--higiene');
  check('US-148: pausada fora da nota não reprova', pausada.status === 0 && marca(pausada) === '0', strip(pausada));
  run(a, '--us', 'Novos/E/F/US-485-volta', '--ativa');
  const volta = run(a, '--higiene');
  check('US-148: a ativa que voltou de pausada pelo --ativa e ficou fora da nota reprova', volta.status === 1 && /US-485\S* está ativa e fora da nota/.test(strip(volta)) && marca(volta) === '1', strip(volta));

  // read only: git status is the same before and after
  fs.writeFileSync(noteFile, base + '\n' + viva + ptr('US-482', 'US-482-feita', 'fechada'));
  spawnSync('git', ['init', '-q'], { cwd: a.proj });
  const gs = () => spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: a.proj, encoding: 'utf8' }).stdout;
  const antes = gs(), snap = fs.readFileSync(noteFile, 'utf8');
  run(a, '--higiene');
  check('US-148: o --higiene não escreve nada (git status e a nota iguais antes e depois)', gs() === antes && fs.readFileSync(noteFile, 'utf8') === snap);
  cleanup(a);

  // old layout: a short warning, exit 0 (the --status exits 1 here, the gate does not repeat it)
  const o = arena('higiene-antigo');
  fs.mkdirSync(path.join(o.proj, '.marvin', '08_Memoria'), { recursive: true });
  const ro = run(o, '--higiene');
  check('US-148: layout antigo avisa e sai 0, sem repetir o desvio do --status', ro.status === 0 && /layout antigo/.test(strip(ro)) && marca(ro) === '0', strip(ro));
  check('US-148: o --status do layout antigo segue saindo 1', run(o, '--status').status === 1);
  cleanup(o);

  // no .marvin at all
  const s = arena('higiene-sem-base');
  const rs = run(s, '--higiene');
  check('US-148: repositório sem .marvin avisa e sai 0, sem criar nada', rs.status === 0 && marca(rs) === '0' && !fs.existsSync(path.join(s.proj, '.marvin')), strip(rs));
  cleanup(s);
}

// ── 9w7. US-120: a note listing more US than the ceiling (15) makes --status and --curto name what to pause, with the
//     command ready (oldest Rumo first); a pausada linked outside "Pausadas" is flagged. Read only: the note is untouched
//     and the exit code does not change.
{
  const a = arena('nota-teto');
  run(a, '--no-git');
  const m = path.join(a.proj, '.marvin');
  const noteFile = path.join(m, 'Memoria', 'onde_paramos.md');
  const strip = (r) => r.stdout.replace(/\x1b\[[0-9;]*m/g, '');
  const mk = (n, estado) => {
    const nome = 'US-' + (700 + n) + '-teto';
    const d = path.join(m, 'Planejamento', 'Novos', nome);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'Sobre.md'), '---\ntipo: us\nestado: ' + estado + '\n' + (estado === 'pausada' ? 'espera: o dono\n' : '') + 'pai: ../Sobre.md\n---\n# ' + nome + ' — x\n\n## Rumo\n\n- **' + String(n).padStart(2, '0') + '/01/2020** — andou\n');
  };
  const line = (n) => '- [US-' + (700 + n) + '](../Planejamento/Novos/US-' + (700 + n) + '-teto/Sobre.md) — seguir\n';
  const noteOf = (k) => '# Onde paramos\n\n## Em andamento\n' + Array.from({ length: k }, (_, i) => line(i + 1)).join('');
  for (let n = 1; n <= 16; n++) mk(n, 'ativa');
  fs.writeFileSync(noteFile, noteOf(15));
  const r15 = run(a, '--status');
  check('US-120: nota com 15 US não gera o aviso de teto', !/lists \d+ US/.test(strip(r15)), strip(r15).slice(0, 600));
  fs.writeFileSync(noteFile, noteOf(16));
  const before = fs.readFileSync(noteFile);
  const r16 = run(a, '--status'), s16 = strip(r16), c16 = strip(run(a, '--status', '--curto'));
  check('US-120: nota com 16 US avisa o teto', /onde_paramos\.md lists 16 US \(ceiling 15\)/.test(s16), s16.slice(0, 900));
  check('US-120: o aviso traz o comando --pausar pronto, a mais velha primeiro', /marvin --us \.marvin\/Planejamento\/Novos\/US-701-teto\/Sobre\.md --pausar "<motivo>"/.test(s16) && s16.indexOf('US-701-teto/Sobre.md --pausar') < s16.indexOf('US-702-teto/Sobre.md --pausar'), s16.slice(0, 900));
  check('US-120: o --curto também lista as candidatas, com teto de 10 e "… e mais 6"', /lists 16 US/.test(c16) && (c16.match(/--pausar "<motivo>"/g) || []).length === 10 && /… e mais 6\b/.test(c16), c16.slice(0, 1200));
  check('US-120: o aviso de teto não muda o exit code', r16.status === r15.status && run(a, '--status', '--curto').status === 0, r16.status + ' vs ' + r15.status);
  check('US-120: a nota fica byte a byte igual', Buffer.compare(fs.readFileSync(noteFile), before) === 0);
  mk(20, 'pausada');
  const pl = line(20);
  fs.writeFileSync(noteFile, '# Onde paramos\n\n## Em andamento\n' + line(1) + pl);
  const fora = strip(run(a, '--status'));
  check('US-120: pausada linkada em "Em andamento" gera aviso', /1 pausada linked outside the Pausadas section[^\n]*US-720/.test(fora), fora.slice(0, 700));
  fs.writeFileSync(noteFile, '# Onde paramos\n\n## Em andamento\n' + line(1) + '\n## Pausadas\n' + pl);
  const dentro = run(a, '--status');
  check('US-120: pausada na seção "Pausadas" não gera aviso e o exit code é o mesmo', !/linked outside/.test(strip(dentro)) && dentro.status === r15.status, strip(dentro).slice(0, 700));
  cleanup(a);
}

// ── 9w8. US-122: --prontas lists the refinada USs that can start. Free text ("Depende da US-n", "Espera a US-n",
//     "Depois da US-n") and the structured line `**Depende de:** US-a, US-b` are both read; only the ids in the
//     dependency sentence count. A cycle and an unknown id go apart, never block. Read only, exit 0.
{
  const a = arena('prontas');
  run(a, '--no-git');
  const m = path.join(a.proj, '.marvin');
  const strip = (r) => r.stdout.replace(/\x1b\[[0-9;]*m/g, '');
  const sobres = [];
  const mk = (n, estado, corpo = '') => {
    const nome = 'US-' + n + '-prontas';
    const d = path.join(m, 'Planejamento', 'Novos', nome);
    fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'Sobre.md'), '---\ntipo: us\nestado: ' + estado + '\npai: ../Sobre.md\n---\n# US-' + n + ' — t' + n + '\n\n' + corpo + '\n\n## Rumo\n\n- **01/01/2020** — andou\n');
    sobres.push(path.join(d, 'Sobre.md'));
  };
  mk(800, 'concluida');
  mk(801, 'refinada', 'Sem dependência.');
  mk(802, 'refinada', '**Depende de:** US-801');
  mk(803, 'refinada', 'Espera a US-801 e a US-802. Veja também a US-800.');
  mk(804, 'refinada', 'Depois da US-800.');
  mk(805, 'refinada', 'Depende da US-806.');
  mk(806, 'refinada', '**Depende de:** US-805');
  mk(807, 'refinada', 'Depende da [US-999](../x/Sobre.md).');
  mk(808, 'refinada', 'Segue o molde da US-801 e da US-802.');
  mk(809, 'ativa', '**Depende de:** US-801');
  mk(810, 'refinada', 'Não depende da US-801.');
  mk(811, 'refinada', '**Depende de:** US-800, US-801, US-802');
  const snap = () => sobres.map(f => fs.readFileSync(f)).concat(fs.readFileSync(path.join(m, 'Memoria', 'onde_paramos.md')));
  const before = snap();
  const r = run(a, '--prontas'), s = strip(r);
  const sec = (re) => (s.match(re) || [, ''])[1];
  const livres = sec(/sem dependência aberta \(\d+\):\n([\s\S]*?)\n\n/), uma = sec(/esperam uma US \(\d+\):\n([\s\S]*?)\n\n/), varias = sec(/esperam 2 ou mais \(\d+\):\n([\s\S]*?)\n\n/), inval = sec(/dependência inválida \(\d+\):\n([\s\S]*?)(?:\n\n|$)/);
  check('US-122: sem dependência, id concluído e prosa que só cita a US ficam livres', ['US-801', 'US-804', 'US-808', 'US-810'].every(x => livres.includes(x + ' — t')) && !/US-80[2356]|US-811/.test(livres), livres);
  check('US-122: a que espera uma (linha estruturada) diz "libera quando US-801 fechar"', /US-802 — t802 — libera quando US-801 fechar/.test(uma), uma);
  check('US-122: texto livre com duas US abertas vai para "2 ou mais" só com os ids da frase; o estruturado com um id fechado espera 2', /US-803 — 2 abertas: US-801, US-802/.test(varias) && /US-811 — 2 abertas: US-801, US-802/.test(varias), varias);
  check('US-122: ciclo e id inexistente saem à parte, com o motivo', /US-805 — ciclo: US-805 → US-806 → US-805/.test(inval) && /US-806 — ciclo/.test(inval) && /US-807 — id inexistente: US-999/.test(inval), inval);
  check('US-122: a US ativa não entra nas listas', !/US-809/.test(s));
  check('US-122: --prontas sai 0 e não escreve nada (Sobre.md e nota byte a byte)', r.status === 0 && snap().every((b, i) => Buffer.compare(b, before[i]) === 0));
  check('US-122: rodar de novo dá a mesma saída', strip(run(a, '--prontas')) === s);
  cleanup(a);
}

// ── 9w9. US-124: --worktrees groups every worktree but the main one and writes nothing. Needs git on PATH.
{
  const a = arena('worktrees');
  if (spawnSync('git', ['--version']).status !== 0) { console.log('  - 9w9 pulado: precisa de git no PATH (11 checks)'); skipped += 11; }
  else {
    const git = (cwd, ...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd, encoding: 'utf8' });
    const strip = (r) => r.stdout.replace(/\x1b\[[0-9;]*m/g, '');
    const oneLine = (r, re) => r.status === 0 && strip(r).split(/agent memory: .*\n/)[1].trim().split('\n').length === 1 && re.test(r.stdout);   // after the header every command prints
    const outside = run(a, '--worktrees');
    check('US-124: fora de um repositório git, uma linha e sai 0', oneLine(outside, /não é um repositório git/), outside.stdout + outside.stderr);
    // autocrlf off in the repo: marvin runs with a fake HOME and would not see the machine's global setting
    git(a.proj, 'init', '-q'); git(a.proj, 'config', 'core.autocrlf', 'false'); git(a.proj, 'add', '-A'); git(a.proj, 'commit', '-q', '-m', 'base');
    const only = run(a, '--worktrees');
    check('US-124: só a principal, uma linha e sai 0', oneLine(only, /nenhuma além da principal/), only.stdout + only.stderr);
    const add = (nome) => { const d = path.join(a.base, nome); git(a.proj, 'worktree', 'add', '-q', d, '-b', nome.replace(/ /g, '-')); return d; };
    const safe = add('wt segura'), dirty = add('wt-suja'), ahead = add('wt-frente'), locked = add('wt-travada'), gone = add('wt-sumida');
    fs.writeFileSync(path.join(dirty, 'novo.txt'), 'x\n');
    git(ahead, 'commit', '-q', '--allow-empty', '-m', 'frente');
    const ignored = add('wt-ignorada'), special = add('wt$especial'), percent = add('wt%USERNAME%');
    fs.appendFileSync(path.join(a.proj, '.git', 'info', 'exclude'), '.env\n');
    fs.writeFileSync(path.join(ignored, '.env'), 'x\n');
    git(a.proj, 'worktree', 'lock', locked);
    fs.rmSync(gone, { recursive: true, force: true });
    git(a.proj, 'config', 'status.showUntrackedFiles', 'no');
    // a stale stat in the index is what makes a plain `git status` rewrite it
    fs.utimesSync(path.join(safe, 'package.json'), new Date(2001, 0, 1), new Date(2001, 0, 1));
    const snap = (d) => fs.readdirSync(d, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name)).map(e => {
      const p = path.join(d, e.name);
      return e.isDirectory() ? p + '/\n' + snap(p) : p + ' ' + (e.isFile() ? crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex') : 'link');
    }).join('\n');
    const state = () => snap(a.base) + git(a.proj, 'worktree', 'list', '--porcelain').stdout;
    const before = state();
    const r = run(a, '--worktrees'), s = strip(r);
    const after = state();
    const sec = (title) => (s.match(new RegExp(title + ' \\(\\d+\\):\\n([\\s\\S]*?)(?:\\n\\n|$)')) || [, ''])[1];
    const only1 = (title, nome) => { const b = sec(title).trim().split('\n'); return b.length === 1 && b[0].includes(nome); };
    check('US-124: limpa e já no HEAD (caminho com espaço) sai como segura, com o comando entre aspas', only1('seguras para remover', '') && /git worktree remove "[^"\n]*\/wt segura"/.test(sec('seguras para remover')), s + r.stderr);
    check('US-124: arquivo não rastreado (mesmo com showUntrackedFiles=no) vai para "não commitadas"', only1('não commitadas', 'wt-suja'), s);
    check('US-124: commit fora do HEAD vai para o grupo 3', only1('fora do HEAD da principal', 'wt-frente'), s);
    check('US-124: travada e ausente do disco saem à parte', /wt-travada — travada/.test(sec('à parte')) && /wt-sumida — ausente do disco/.test(sec('à parte')), s);
    check('US-124: só o grupo 1 recebe o comando', (s.match(/git worktree remove/g) || []).length === 1, s);
    check('US-124: sai 0 e nada muda no disco nem na lista de worktrees', r.status === 0 && before === after);
    check('US-124: limpa com arquivo ignorado não é segura: sai à parte, dizendo qual', /wt-ignorada — limpa, mas com arquivos ignorados: \.env/.test(sec('à parte')), s);
    check('US-124: caminho com caractere especial não recebe comando', /wt\$especial" — caminho com caractere especial; remova à mão/.test(sec('à parte')) && /wt%USERNAME%" — caminho com caractere especial/.test(sec('à parte')), s);
    const inside = strip(run({ ...a, proj: safe }, '--worktrees'));
    check('US-124: a worktree atual não recebe comando', /wt segura — é a atual/.test(inside) && !/git worktree remove/.test(inside), inside);
    git(a.proj, 'worktree', 'unlock', locked);
  }
  cleanup(a);
}

// ── 9w10. US-147: --worktrees prints as it goes and names the merged branches (`git branch -d`, 20 at most); the --status --curto
//     hook reminds of it, one line, at 10 worktrees or 20 merged branches. All of it only reads. Needs git on PATH.
{
  if (spawnSync('git', ['--version']).status !== 0) { console.log('  - 9w10 pulado: precisa de git no PATH (14 checks)'); skipped += 14; }
  else {
    const strip = (r) => r.stdout.replace(/\x1b\[[0-9;]*m/g, '');
    const mk = (nome, install) => {
      const a = arena(nome);
      if (install) run(a);
      const git = (...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: a.proj, encoding: 'utf8' });
      git('init', '-q'); git('config', 'core.autocrlf', 'false'); git('add', '-A'); git('commit', '-q', '-m', 'base');
      // what must stay the same after any run: the branches and the worktrees
      const state = () => git('branch', '--list').stdout + git('worktree', 'list', '--porcelain').stdout;
      return { a, git, state };
    };

    // (a) merged vs not merged, live worktree, special name, progress, reads only
    {
      const { a, git, state } = mk('ramos-juntados');
      const mainBranch = git('branch', '--show-current').stdout.trim();
      git('branch', 'ja-juntado'); git('branch', 'juntado$especial');
      git('checkout', '-q', '-b', 'nao-juntado'); git('commit', '-q', '--allow-empty', '-m', 'frente'); git('checkout', '-q', mainBranch);
      const wt = path.join(a.base, 'wt-viva');
      git('worktree', 'add', '-q', wt, '-b', 'ramo-da-worktree');
      const before = state();
      const r = run(a, '--worktrees'), s = strip(r);
      const after = state();
      const grp = (s.match(/ramos já juntados \(\d+\):\n([\s\S]*?)(?:\n\n|$)/) || [, ''])[1];
      check('US-147: ramo já juntado sai com `git branch -d` entre aspas', /ramos já juntados \(1\):/.test(s) && /git branch -d "ja-juntado"/.test(grp), s + r.stderr);
      check('US-147: ramo não juntado fica fora do grupo', !/nao-juntado/.test(grp), s);
      check('US-147: ficam fora o principal, o ramo de worktree viva e o nome que o shell interpreta', !new RegExp('"' + mainBranch + '"').test(grp) && !/ramo-da-worktree/.test(grp) && !/especial/.test(grp), s);
      check('US-147: nunca `-D` nem ramo remoto', !/branch -D|push|--remote|origin/.test(s), s);
      check('US-147: o cabeçalho sai antes da primeira worktree classificada (progresso)', s.indexOf('worktrees — read-only') >= 0 && s.indexOf('worktrees — read-only') < s.indexOf('[1/1]') && s.indexOf('[1/1]') < s.indexOf('seguras para remover'), s);
      check('US-147: o --worktrees sai 0 e não muda `git branch` nem `git worktree list`', r.status === 0 && before === after && /ja-juntado/.test(after));
      cleanup(a);
    }

    // (b) the ceiling of the list: 23 merged -> 20 commands and "e mais 3", with no extra worktree at all
    {
      const { a, git, state } = mk('ramos-teto');
      for (let i = 1; i <= 23; i++) git('branch', 'juntado-' + String(i).padStart(2, '0'));
      const before = state();
      const r = run(a, '--worktrees'), s = strip(r);
      check('US-147: só a principal, mas com ramos juntados: o grupo aparece', /nenhuma além da principal/.test(s) && /ramos já juntados \(23\):/.test(s), s + r.stderr);
      check('US-147: no máximo 20 comandos e depois "e mais N"', (s.match(/git branch -d "/g) || []).length === 20 && /… e mais 3/.test(s) && r.status === 0 && before === state(), s);
      cleanup(a);
    }

    // (c) the hook line at 20 merged branches (needs a base; --curto without it stays silent)
    {
      const { a, git, state } = mk('lembrete-ramos', true);
      for (let i = 1; i <= 19; i++) git('branch', 'juntado-' + String(i).padStart(2, '0'));
      const low = run(a, '--status', '--curto');
      check('US-147: 19 ramos juntados e nenhuma worktree: o --curto não lembra', low.status === 0 && !/marvin --worktrees/.test(low.stdout), low.stdout);
      git('branch', 'juntado-20');
      const before = state();
      const high = run(a, '--status', '--curto');
      check('US-147: 20 ramos juntados: o --curto lembra com UMA linha e sai 0', high.status === 0 && (high.stdout.match(/marvin --worktrees/g) || []).length === 1 && /20 ramo\(s\) já juntado/.test(high.stdout), high.stdout);
      check('US-147: o lembrete não muda `git branch` nem `git worktree list`', state() === before && /juntado-20/.test(before));
      cleanup(a);
    }

    // (d) the hook line at 10 worktrees besides the main one; outside a repository it is silent
    {
      const { a, git } = mk('lembrete-worktrees', true);
      const add = (i) => git('worktree', 'add', '-q', path.join(a.base, 'wt' + i), '-b', 'wt' + i);
      for (let i = 1; i <= 9; i++) add(i);
      const low = run(a, '--status', '--curto');
      check('US-147: 9 worktrees fora da principal: o --curto não lembra', low.status === 0 && !/marvin --worktrees/.test(low.stdout), low.stdout);
      add(10);
      const high = run(a, '--status', '--curto');
      check('US-147: 10 worktrees: o --curto lembra com UMA linha e sai 0', high.status === 0 && (high.stdout.match(/marvin --worktrees/g) || []).length === 1 && /10 worktree\(s\)/.test(high.stdout), high.stdout);
      cleanup(a);
      const out = arena('lembrete-fora-do-git'); run(out);
      const silent = run(out, '--status', '--curto');
      check('US-147: fora de um repositório git o --curto fica em silêncio e sai 0', silent.status === 0 && !/marvin --worktrees/.test(silent.stdout), silent.stdout);
      cleanup(out);
    }
  }
}

// ── 9x. --status --html: the only form of --status that writes — and only in .marvin/.status/,
//     git-ignored. One point per COMMIT (git date, not Date.now()): two runs on the same
//     commit do not duplicate. Without --html the jsonl is not born. The HTML opens offline: inline JSON.
{
  const a = arena('html');
  run(a);   // with git init
  const git = (...args) => spawnSync('git', args, { cwd: a.proj, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  git('add', '-A'); git('commit', '-q', '-m', 'um');
  const dir = path.join(a.proj, '.marvin', '.status');
  run(a, '--status');
  check('--status sem --html não cria .status/', !fs.existsSync(dir));
  const h1 = run(a, '--status', '--html');
  check('--status --html sai 0 e escreve index.html + historico.jsonl', h1.status === 0 && fs.existsSync(path.join(dir, 'index.html')) && fs.existsSync(path.join(dir, 'historico.jsonl')), h1.stdout.slice(-300));
  run(a, '--status', '--html');
  const lines = () => fs.readFileSync(path.join(dir, 'historico.jsonl'), 'utf8').split(/\r?\n/).filter(Boolean);
  check('dois runs no mesmo commit: um ponto só', lines().length === 1);
  fs.appendFileSync(path.join(a.proj, 'AGENTS.md'), NLQ + '## Mais' + NLQ + 'x'.repeat(400) + NLQ);
  git('add', '-A'); git('commit', '-q', '-m', 'dois');
  run(a, '--status', '--html');
  check('commit novo: segundo ponto, e o contexto fixo cresceu', lines().length === 2 && JSON.parse(lines()[1]).total > JSON.parse(lines()[0]).total);
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  check('o HTML embute a série (file:// bloqueia fetch) e desenha SVG', /<script type="application\/json" id="historico">/.test(html) && /<polyline/.test(html) && !/<script src=/.test(html));
  // US-15: the first fold answers 'what to do' — Corrigir (or 'tudo consistente') and the 4 cards
  // come before everything; the network is the last section and is born collapsed; both themes are in the <style>
  const order = ['<div class="cards">', 'id="andamento"', 'id="tendencia"', 'id="tokens"', '<details class="rede"'].map(s => html.indexOf(s));
  check('HTML: Corrigir/ok antes dos cards, cards antes de tudo, rede colapsada por último', (html.indexOf('class="tudo-ok"') >= 0 || html.indexOf('class="corrigir"') >= 0) && Math.min(html.indexOf('class="tudo-ok"') < 0 ? Infinity : html.indexOf('class="tudo-ok"'), html.indexOf('class="corrigir"') < 0 ? Infinity : html.indexOf('class="corrigir"')) < order[0] && order.every((p, i) => p >= 0 && (i === 0 || p > order[i - 1])) && !/<details class="rede"[^>]*\sopen/.test(html));
  check('HTML: os cards trazem o delta desde o commit anterior', /class="delta (up|down|)/.test(html) && /desde o último commit/.test(html));
  check('HTML: tema claro e escuro por prefers-color-scheme, sem asset externo', html.includes(':root{color-scheme:light dark') && html.includes('@media(prefers-color-scheme:dark){:root:not([data-theme=light]){') && html.includes(':root[data-theme=dark]{') && html.includes('id="tema"') && !/<link(?![^>]*(fonts\.(googleapis|gstatic)\.com|rel="icon" href="data:))/.test(html) && !/@import/.test(html));   // US-76: Google Fonts is the one allowed exception
  const icon = (html.match(/<link rel="icon" href="data:image\/svg\+xml,([^"]+)">/) || [])[1] || '';
  check('US-160: a página de status leva a concha de 16 px no ícone, em data:', /^<svg [^>]*viewBox="0 0 64 64">/.test(decodeURIComponent(icon)) && decodeURIComponent(icon).includes('r="5.2"'), icon.slice(0, 120));
  // and with a real problem: a concluded US still in the note → enters Corrigir, with a link relative to the page
  run(a, '--us', 'Novos/P/F/US-01-x');
  const usX = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'P', 'F', 'US-01-x', 'Sobre.md');
  fs.writeFileSync(usX, fs.readFileSync(usX, 'utf8').replace('estado: ativa', 'estado: concluida'));
  run(a, '--status', '--html');
  const html2 = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  check('HTML: problema vira item de Corrigir, antes dos cards, com link para o Sobre.md', /class="corrigir"/.test(html2) && html2.indexOf('class="corrigir"') < html2.indexOf('<div class="cards">') && /href="\.\.\/Planejamento\/Novos\/P\/F\/US-01-x\/Sobre\.md"/.test(html2) && /still in the note/.test(html2));
  check('.marvin/.status/ entrou no .gitignore', /^\.marvin\/\.status\/$/m.test(fs.readFileSync(path.join(a.proj, '.gitignore'), 'utf8')));
  check('--status --html --dry-run não escreve', (() => { const before = lines().length; fs.rmSync(path.join(dir, 'index.html')); run(a, '--status', '--html', '--dry-run'); return !fs.existsSync(path.join(dir, 'index.html')) && lines().length === before; })());
  // US-36: Time column, open ❓ list and Decisões section — all derived, nothing new written
  const sobreOf = (id) => path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'P', 'F', id, 'Sobre.md');
  run(a, '--us', 'Novos/P/F/US-02-y');
  run(a, '--us', 'Novos/P/F/US-03-z');
  const s3 = sobreOf('US-03-z'); fs.writeFileSync(s3, fs.readFileSync(s3, 'utf8').replace('estado: ativa', 'estado: refinada') + NLQ + '- ❓ pergunta-refinada-w' + NLQ);
  const rowOf = (h, id) => (h.match(new RegExp('<tr class="ativa">(?:(?!</tr>)[\\s\\S])*' + id + '[\\s\\S]*?</tr>')) || [''])[0];
  run(a, '--status', '--html');
  const h3 = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  check('Time: o placeholder do template não vira papel (coluna vazia)', /<span class="dim">—<\/span><\/td><\/tr>$/.test(rowOf(h3, 'US-02-y')), rowOf(h3, 'US-02-y').slice(-200));
  const s2 = sobreOf('US-02-y');
  fs.writeFileSync(s2, fs.readFileSync(s2, 'utf8').replace(/^## Time\s*\n[^\n]*\n/m, () => '## Time' + NLQ + '- `dev-back`: o código' + NLQ + '- qa' + NLQ) + NLQ + '- ❓ pergunta-teste-x' + NLQ + '- ~~❓ respondida-y~~' + NLQ + '<!-- - ❓ comentada-c -->' + NLQ);
  fs.mkdirSync(path.join(a.proj, '.marvin', 'Contexto', 'Arquitetura'), { recursive: true });
  fs.writeFileSync(path.join(a.proj, '.marvin', 'Contexto', 'Arquitetura', 'decisao-x.md'), '# Título X' + NLQ + 'corpo' + NLQ);
  // US-36 roadmap fixture: ilha "zz" (2 refinadas: 05, 06) outranks ilha "aa" (1: 04) — opposite of alphabetical
  for (const [id, f] of [['US-04-a', 'aa'], ['US-05-b', 'zz'], ['US-06-c', 'zz']]) {
    run(a, '--us', 'Novos/P/F/' + id);
    const s = sobreOf(id); fs.writeFileSync(s, fs.readFileSync(s, 'utf8').replace('estado: ativa', 'estado: refinada').replace(/^## Código tocado\n/m, () => '## Código tocado' + NLQ + '- `src/' + f + '.js`' + NLQ));
  }
  run(a, '--status', '--html');   // first run after the edits; also adds nothing outside .status/ (checked below)
  const snap = () => { const o = []; (function w(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (p === dir || e.name === '.git') continue; e.isDirectory() ? w(p) : o.push(p + '\0' + fs.readFileSync(p, 'utf8')); } })(a.proj); return o.sort().join('\n'); };
  const before = snap(), textBefore = run(a, '--status').stdout, lastKeys = Object.keys(JSON.parse(lines()[lines().length - 1])).join(',');
  run(a, '--status', '--html');
  const h4 = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  check('Perguntas: ❓ aberta aparece com link para o Sobre.md; respondida e comentada não', h4.includes('pergunta-teste-x') && /href="\.\.\/Planejamento\/Novos\/P\/F\/US-02-y\/Sobre\.md"[^>]*><span class="dim">US-02/.test(h4) && !h4.includes('respondida-y') && !h4.includes('comentada-c'));
  check('Perguntas: US refinada também entra', h4.includes('pergunta-refinada-w'));
  check('Perguntas: a seção fica depois do Em andamento e antes da Tendência', h4.indexOf('id="andamento"') < h4.indexOf('id="perguntas"') && h4.indexOf('id="perguntas"') < h4.indexOf('id="tendencia"'));
  check('Time: dev-back e qa aparecem como "dev-back · qa" (dev não casa dentro de dev-back)', /dev-back · qa<\/td><\/tr>$/.test(rowOf(h4, 'US-02-y')), rowOf(h4, 'US-02-y').slice(-200));
  check('Decisões: nota de Contexto/Arquitetura linkada, entre Planejamento e Contexto fixo', /id="decisoes"[\s\S]*<a href="\.\.\/Contexto\/Arquitetura\/decisao-x\.md"[^>]*>Título X<\/a>/.test(h4) && h4.indexOf('id="epics"') < h4.indexOf('id="decisoes"') && h4.indexOf('id="decisoes"') < h4.indexOf('id="contexto"'));
  const rmap = h4.slice(h4.indexOf('id="roadmap"'), h4.indexOf('id="epics"')), at = (id) => rmap.indexOf('>' + id);
  check('Roadmap: seção existe, entre Perguntas e Planejamento', h4.includes('id="roadmap"') && h4.indexOf('id="perguntas"') < h4.indexOf('id="roadmap"') && h4.indexOf('id="roadmap"') < h4.indexOf('id="epics"'));
  check('Roadmap: ativa antes de refinada', at('US-02') > 0 && at('US-02') < at('US-03'));
  check('Roadmap: refinadas na ordem das ilhas (maior primeiro), não alfabética; sem mapa por último', at('US-05') > 0 && at('US-05') < at('US-06') && at('US-06') < at('US-04') && at('US-04') < at('US-03'));
  check('Roadmap: concluída dentro do <details>, com link para o Sobre.md', /<details><summary>Concluídas \(1\)<\/summary>[\s\S]*<a href="\.\.\/Planejamento\/Novos\/P\/F\/US-01-x\/Sobre\.md"[^>]*>US-01/.test(rmap) && rmap.indexOf('<details>') > at('US-03'));
  check('--status --html não escreve nada fora de .marvin/.status/', snap() === before);
  check('--status (texto) igual com e sem um --status --html no meio', run(a, '--status').stdout === textBefore);
  check('o ponto do historico.jsonl mantém exatamente as chaves de antes', lastKeys === Object.keys(JSON.parse(lines()[lines().length - 1])).join(',') && /^commit,data,total,tk,us_ativas,/.test(lastKeys), lastKeys);
  cleanup(a);
}

// ── US-76. --status --html: "Visão do dono" tab, in words, no US code visible (only in `title=`).
//     Queue = the ilhas order of the text --status; "Depende de você" = open ❓ of the unfinished USs.
{
  const a = arena('dono');
  run(a, '--no-git', '--no-questions');
  const sobre = (id) => path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'P', 'F', id, 'Sobre.md');
  const mk = (id, estado, titulo, extra = '', tocado = '', pronto = '') => {
    run(a, '--us', 'Novos/P/F/' + id);
    const s = sobre(id);
    let t = fs.readFileSync(s, 'utf8').replace('estado: ativa', 'estado: ' + estado).replace(/^# .*$/m, () => '# ' + titulo);
    if (pronto) t = t.replace('_(critério verificável)_', () => pronto);
    if (tocado) t = t.replace(/^## Código tocado\n/m, () => '## Código tocado' + NLQ + '- `src/' + tocado + '.js`' + NLQ);
    fs.writeFileSync(s, t + NLQ + extra + NLQ);
  };
  mk('US-01-alfa', 'ativa', 'US-01 — Alfa em curso', '- ❓ pergunta-da-ativa com a US-77 junto' + NLQ + '- ~~❓ pergunta-riscada~~');
  mk('US-02-bravo', 'refinada', 'US-02 — Bravo na fila', '- ❓ pergunta-da-fila', '', 'o bravo responde 200 (ver US-99)');
  mk('US-03-charlie', 'refinada', 'US-03 — Charlie na fila', '', 'zz');
  mk('US-04-delta', 'refinada', 'US-04 — Delta na fila', '', 'zz');
  mk('US-05-eco', 'concluida', 'US-05 — Eco feita', '- ❓ pergunta-da-concluida');
  const textBefore = run(a, '--status').stdout;
  run(a, '--status', '--html');
  const html = fs.readFileSync(path.join(a.proj, '.marvin', '.status', 'index.html'), 'utf8');
  const i0 = html.indexOf('<div class="painel p1"'), tab = html.slice(i0, html.indexOf('<script>', i0));
  const words = tab.replace(/<[^>]*>/g, ' ');
  const res = (rot) => (tab.match(new RegExp('<span class="rot">' + rot + '</span><span class="val">(\\d+)</span>')) || [])[1];
  check('US-76: a aba "Visão do dono" existe ao lado da atual, que segue no seu painel', i0 > 0 && /for="aba1">visão do dono</.test(html) && /<div class="painel p0">[\s\S]*id="andamento"[\s\S]*<details class="rede"/.test(html) && html.indexOf('class="painel p0"') < i0);
  check('US-76: nenhum código de US visível na aba (só no title)', !/\bUS-\d+/.test(words) && /title="US-01"/.test(tab) && /Alfa em curso/.test(words), words.replace(/\s+/g, ' ').slice(0, 500));
  check('US-76: resumo com as contagens (1 em andamento, 3 na fila, 1 concluída, 2 perguntas, 5 no total) e a barra por estado',
        res('em andamento') === '1' && res('na fila') === '3' && res('concluídas') === '1' && res('perguntas') === '2' && res('total') === '5' && /class="barra"/.test(tab) && /class="seg e-refinada" style="flex:3"/.test(tab), tab.slice(0, 700));
  const pos = (s) => words.indexOf(s);
  check('US-76: a fila segue a ordem das ilhas (a ilha de duas primeiro, depois a US sem mapa)', pos('Charlie') > 0 && pos('Charlie') < pos('Delta') && pos('Delta') < pos('Bravo na fila'), words.replace(/\s+/g, ' '));
  check('US-76: "Depende de você" tem a ❓ aberta de ativa e de refinada; a riscada e a da concluída não', words.includes('pergunta-da-ativa') && words.includes('pergunta-da-fila') && !words.includes('pergunta-riscada') && !words.includes('pergunta-da-concluida'));
  check('US-76: código de US dentro do texto de uma ❓ vira palavra, não código', /pergunta-da-ativa com a outra US junto/.test(words));
  check('US-76: abre em file:// — só o Google Fonts é externo, e localStorage da aba fica em try/catch',
        [...html.matchAll(/(?:href|src)="(https?:[^"]+)"/g)].every(m => /^https:\/\/fonts\.(googleapis|gstatic)\.com/.test(m[1])) && !/<script src=/.test(html) && /try\{var s=localStorage\.getItem\('marvin-aba'\)/.test(html));
  check('US-76: o --status em texto não muda com a aba', run(a, '--status').stdout === textBefore);
  // US-77: epic block (bar + counts), only the open USs listed, the done ones summarised, ❓ and "Pronto quando" per US
  const epico = (tab.match(/<section class="bloco epico"[\s\S]*?<\/section>/) || [''])[0];
  const epWords = epico.replace(/<[^>]*>/g, ' ');
  check('US-77: bloco do épico com barra e a contagem (1 de 5 concluídas, 20%)', /id="dono-epico-0"/.test(epico) && /class="barra"/.test(epico) && /1 de 5 concluídas · 20%/.test(epWords), epico.slice(0, 600));
  check('US-77: só as abertas listadas, com chip de estado; a concluída não aparece e vira "✓ 1 concluída"',
        (epico.match(/class="us-item"/g) || []).length === 4 && /class="chip">em andamento</.test(epico) && /class="chip">na fila</.test(epico) && !epWords.includes('Eco') && /✓ 1 concluída/.test(epWords), epico);
  check('US-77: ❓ só em US não concluída (2 marcas, nenhuma da concluída)', (epico.match(/❓/g) || []).length === 2 && !tab.includes('pergunta-da-concluida'));
  check('US-77: "Pronto quando" vai no title (e o texto dele não aparece solto)', /title="US-02 — Pronto quando: o bravo responde 200 \(ver US-99\)"/.test(epico) && !epWords.includes('o bravo responde'));
  check('US-77: filtro por estado e busca em JS inline, sem rede', /id="f-estado"/.test(tab) && /id="f-busca"/.test(tab) && /data-estado="refinada"/.test(tab) && /getElementById\('f-estado'\)/.test(html) && !/<script src=/.test(html));
  check('US-77: sem repos/ não há bloco de repositórios', !/id="dono-repos"/.test(html));
  check('US-77: nenhuma origem externa nova (só o Google Fonts)', [...html.matchAll(/(?:href|src)="(https?:[^"]+)"/g)].every(m => /^https:\/\/fonts\.(googleapis|gstatic)\.com/.test(m[1])));
  const hasGit = spawnSync('git', ['--version'], { encoding: 'utf8' }).status === 0;
  if (!hasGit) { console.log('  - US-77 repos pulado: git ausente (1 check)'); skipped += 1; } else {
    const rp =(...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: path.join(a.proj, 'repos', 'app') });
    fs.mkdirSync(path.join(a.proj, 'repos', 'app'), { recursive: true });
    spawnSync('git', ['init', '-q', '-b', 'main', '.'], { cwd: path.join(a.proj, 'repos', 'app') });
    rp('commit', '-q', '--allow-empty', '-m', 'x'); rp('branch', 'feat-solta');
    fs.mkdirSync(path.join(a.proj, 'repos', 'wt'), { recursive: true });
    fs.writeFileSync(path.join(a.proj, 'repos', 'wt', '.git'), 'gitdir: ../app/.git/worktrees/wt\n');   // a worktree: `.git` is a file
    run(a, '--status', '--html');
    const h2 = fs.readFileSync(path.join(a.proj, '.marvin', '.status', 'index.html'), 'utf8');
    const rb = (h2.match(/<section class="bloco" id="dono-repos">[\s\S]*?<\/section>/) || [''])[0];
    check('US-77: com repos/ o bloco mostra a main e as branches fora dela; worktree (.git arquivo) ignorada',
          /repos\/app/.test(rb) && /class="chip">main</.test(rb) && /fora dela: feat-solta/.test(rb) && !/repos\/wt/.test(rb), rb);
  }
  cleanup(a);
}

// ── 9y. tokens spent: read from the transcripts, deduplicated by message id (the same
//     reply is recorded more than once while streaming), per model, subagent apart.
//     The cost is an estimate and the output says so.
{
  const a = arena('gastos');
  run(a, '--no-git');
  const dir = path.dirname(memoryPath(a.lar, a.proj));
  const line = (id, model, usage, extra = {}) => JSON.stringify({ type: 'assistant', timestamp: '2026-09-11T10:00:00Z', sessionId: 's1', message: { id, model, usage }, ...extra });
  fs.writeFileSync(path.join(dir, 's1.jsonl'), [
    JSON.stringify({ type: 'user', message: { role: 'user', content: 'oi' } }),
    line('msg_1', 'claude-opus-5', { input_tokens: 10, cache_creation_input_tokens: 1000, cache_read_input_tokens: 0, output_tokens: 50 }),
    line('msg_1', 'claude-opus-5', { input_tokens: 10, cache_creation_input_tokens: 1000, cache_read_input_tokens: 0, output_tokens: 200 }),   // same msg, final usage
    line('msg_2', 'claude-sonnet-5', { input_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 1000, output_tokens: 100 }, { isSidechain: true }),
    ''].join(NLQ));
  const r = run(a, '--status');
  check('--status lê as transcrições e conta turnos deduplicados', /2 model turns/.test(r.stdout) && /1 by subagents/.test(r.stdout), r.stdout.slice(-600));
  check('o dedupe fica com o usage final da mensagem', /claude-opus-5.*200 out/.test(r.stdout));
  check('um bloco por modelo', /claude-sonnet-5/.test(r.stdout));
  // opus: 10*5 + 200*25 + 1000*6.25 = 50+5000+6250 = 11300 / 1e6 = $0.0113 ; sonnet: 5*2+100*10+1000*0.2 = 1210/1e6
  check('o custo é calculado pela tabela e declarado como estimativa', /≈ \$0\.01 total/.test(r.stdout) && /an estimate/.test(r.stdout));
  check('a fatia do contexto fixo é dita', /fixed context is ~\d+% of it/.test(r.stdout));
  // US-41: sub-agents live in <session>/subagents/agent-*.jsonl with a .meta.json beside them
  const sd = path.join(dir, 's1', 'subagents'); fs.mkdirSync(sd, { recursive: true });
  fs.writeFileSync(path.join(sd, 'agent-x.jsonl'), [
    line('msg_3', 'claude-sonnet-5', { input_tokens: 7, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: 70 }, { isSidechain: true }),
    line('msg_2', 'claude-sonnet-5', { input_tokens: 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 1000, output_tokens: 100 }, { isSidechain: true }),   // also in s1.jsonl: counts once
    ''].join(NLQ));
  fs.writeFileSync(path.join(sd, 'agent-x.meta.json'), JSON.stringify({ agentType: 'dev-back', model: 'sonnet', effort: 'medium' }));
  fs.writeFileSync(path.join(sd, 'agent-y.jsonl'), line('msg_4', 'claude-haiku-5', { input_tokens: 3, output_tokens: 30 }, { isSidechain: true }) + NLQ);   // no meta
  const r2 = run(a, '--status');
  check('subagents/ entra no total e a mesma mensagem nos dois lugares conta uma vez', /4 model turns/.test(r2.stdout) && /3 by subagents/.test(r2.stdout) && /sessão principal\s+claude-opus-5\s+effort não registrado\s+1 turns/.test(r2.stdout), r2.stdout.slice(-700));
  check('a linha do papel traz modelo, esforço, turnos e custo', /dev-back\s+claude-sonnet-5\s+effort medium\s+2 turns\s+≈ \$0\.00/.test(r2.stdout), r2.stdout.slice(-700));
  check('subagente sem meta vai para "sem papel" sem derrubar', r2.status === 0 && /sem papel\s+claude-haiku-5\s+effort não registrado\s+1 turns/.test(r2.stdout));
  // US-64: effort from the turn, main session as a role, deviations with session+day, mixed models, "sem medição"
  const sdz = path.join(dir, 'abcdef123456', 'subagents'); fs.mkdirSync(sdz, { recursive: true });
  const ex = { sessionId: 'abcdef123456' };
  const us = { input_tokens: 1, output_tokens: 10 };
  fs.writeFileSync(path.join(dir, 'abcdef123456.jsonl'), [
    line('m_a', 'claude-opus-5', us, { ...ex, effort: 'xhigh' }),
    line('m_b', 'claude-sonnet-5', us, { ...ex, effort: 'low' }),
    ''].join(NLQ));
  fs.writeFileSync(path.join(sdz, 'agent-g.jsonl'), line('m_c', 'claude-opus-5', us, { ...ex, isSidechain: true, effort: 'high', timestamp: '2026-09-12T10:00:00Z' }) + NLQ);
  fs.writeFileSync(path.join(sdz, 'agent-g.meta.json'), JSON.stringify({ agentType: 'general-purpose' }));
  fs.writeFileSync(path.join(sdz, 'agent-d.jsonl'), [
    line('m_d', 'claude-opus-5', us, { ...ex, isSidechain: true }),
    line('m_e', 'claude-sonnet-5', us, { ...ex, isSidechain: true }), ''].join(NLQ));
  fs.writeFileSync(path.join(sdz, 'agent-d.meta.json'), JSON.stringify({ agentType: 'dev-back', effort: 'medium' }));
  const usDir = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E', 'F', 'US-9-x'); fs.mkdirSync(usDir, { recursive: true });
  fs.writeFileSync(path.join(usDir, 'Sobre.md'), '---\ntipo: us\nestado: ativa\n---\n# US-9 — x\n\n## Time\n\n| etapa | papel | modelo · esforço | motivo | estado |\n|---|---|---|---|---|\n| a | dev-back · skill-x | Sonnet · médio | p | pendente |\n| b | dba | Sonnet · baixo | p | pendente |\n| c | dono | Humano | p | pendente |\n');
  const r3 = run(a, '--status');
  check('US-64: esforço vem do turno (xhigh/low na sessão principal) e meta.effort é reserva', /sessão principal\s+claude-opus-5\s+effort xhigh\s+2 turns/.test(r3.stdout) && /dev-back\s+claude-opus-5\s+effort medium/.test(r3.stdout), r3.stdout.slice(-1500));
  check('US-64: papel com modelos misturados sai uma linha por modelo', /dev-back\s+claude-opus-5/.test(r3.stdout) && /dev-back\s+claude-sonnet-5/.test(r3.stdout) && /sessão principal\s+claude-sonnet-5\s+effort low/.test(r3.stdout));
  check('US-64: turno de general-purpose em qualquer modelo vira linha de desvio com sessão curta, dia e custo', /abcdef12\s+2026-09-12\s+general-purpose\s+claude-opus-5\s+1 turns\s+≈ \$0\.00/.test(r3.stdout), r3.stdout.slice(-1500));
  check('US-64: o turno sem papel (haiku) também aparece como desvio', /s1\s+2026-09-11\s+sem papel\s+claude-haiku-5\s+1 turns/.test(r3.stdout));
  check('US-64: papel declarado no Time e sem turno sai como "sem medição" (o medido não)', /sem medição[^\n]*dba/.test(r3.stdout) && !/sem medição[^\n]*dev-back/.test(r3.stdout), r3.stdout.slice(-1500));
  check('US-64: papel humano (dono) no Time não sai em "sem medição"', !/sem medição[^\n]*dono/.test(r3.stdout), r3.stdout.slice(-1500));
  run(a, '--us', 'Novos/E/F/US-1');
  run(a, '--status', '--html');
  const html = fs.readFileSync(path.join(a.proj, '.marvin', '.status', 'index.html'), 'utf8');
  check('o HTML traz a tabela por modelo e o aviso de estimativa', /claude-sonnet-5/.test(html) && /custariam na API/.test(html));
  check('o HTML traz a tabela por papel', /papel \(subagente\)/.test(html) && /<td>dev-back<\/td>/.test(html) && /<td>sem papel<\/td>/.test(html) && /sessão principal/.test(html));
  check('o HTML desenha a rede da base — nós de doc com estado, sem lib', /id="rede-dados"/.test(html) && /"cat":"us"/.test(html) && /"estado":"ativa"/.test(html) && !/<script src=/.test(html));
  const short = run(a, '--status', '--curto', '--html');
  check('--curto --html regera o dashboard em silêncio (é o hook)', short.status === 0 && !/index\.html/.test(short.stdout) && fs.statSync(path.join(a.proj, '.marvin', '.status', 'index.html')).size > 1000);
  check('o hook gerado regera o HTML', /--status --curto --html/.test(fs.readFileSync(path.join(a.proj, '.claude', 'settings.json'), 'utf8')));
  cleanup(a);
}

// ── US-89: the step-up ladder read from the Time rows (no transcript) and the UPDATES marks for the new text.
{
  const a = arena('escada');
  const fresh = run(a, '--no-git', '--no-questions');
  check('US-89: base nova com o teto de subidas: o passo 10 não acusa', !/desde 3\.4\.5/.test(fresh.stdout), fresh.stdout.slice(-500));
  const eq = path.join(a.proj, '.marvin', 'Contexto', 'Equipe.md'), ia = path.join(a.proj, '.marvin', 'Contexto', 'IA.md');
  const eqTxt = fs.readFileSync(eq, 'utf8'), iaTxt = fs.readFileSync(ia, 'utf8');
  check('US-89: Equipe.md e IA.md gerados trazem o teto, a repetição com o erro do check e a volta ao dono',
        [eqTxt, iaTxt].every(t => /Teto\s+de\s+2\s+subidas/.test(t) && /erro\s+do\s+check/.test(t) && /volta\s+para\s+o\s+dono/.test(t)) && /`sobe:`/.test(eqTxt));
  const oldEq = eqTxt.replace(/\*\*Teto de 2 subidas[\s\S]*?pausar "dono"`\.\n/, () => ''), oldIa = iaTxt.replace(/Teto de 2 subidas[\s\S]*?sem subir mais\.\n/, () => '');
  fs.writeFileSync(eq, oldEq); fs.writeFileSync(ia, oldIa);
  const old = run(a, '--no-git', '--no-questions');
  check('US-89: base antiga recebe o aviso (desde 3.4.5) no Equipe.md e no IA.md, sem reescrever',
        /Equipe\.md — missing[^\n]*desde 3\.4\.5/.test(old.stdout) && /IA\.md — missing[^\n]*desde 3\.4\.5/.test(old.stdout)
        && fs.readFileSync(eq, 'utf8') === oldEq && fs.readFileSync(ia, 'utf8') === oldIa, old.stdout.slice(-600));
  const usDir = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E', 'F', 'US-9-x'); fs.mkdirSync(usDir, { recursive: true });
  fs.writeFileSync(path.join(usDir, 'Sobre.md'), '---\ntipo: us\nestado: ativa\n---\n# US-9 — x\n\n## Time\n\n| etapa | papel | modelo · esforço | motivo | estado |\n|---|---|---|---|---|\n'
    + '| implementar | dev-back | Haiku · baixo | partida | reprovado |\n| implementar | dev-back | Sonnet · baixo | sobe: teste X | feito |\n| verificar | qa | Sonnet · baixo | partida | pendente |\n');
  const antiga = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E', 'F', 'US-8-velha'); fs.mkdirSync(antiga, { recursive: true });
  fs.writeFileSync(path.join(antiga, 'Sobre.md'), '---\ntipo: us\nestado: concluida\n---\n# US-8 — velha\n\n## Time\n\n| etapa | papel | modelo · esforço | motivo | estado |\n|---|---|---|---|---|\n| implementar | dev-back | Sonnet · médio | partida | pendente |\n');
  const r = run(a, '--status');
  check('US-89: --status conta 1 subida no dev-back e a taxa de primeira é 0 de 1', /subidas por papel: dev-back 1\b/.test(r.stdout) && /etapas de primeira: 0 de 1 registradas \(0%\)/.test(r.stdout), r.stdout.slice(-900));
  check('US-89: a US antiga sem registro não conta como acerto de primeira ("1 de 2 US com registro")', /1 de 2 US com registro/.test(r.stdout), r.stdout.slice(-900));
  cleanup(a);
}

// ── 9y2. US-65: cost per US from the `--us` windows in the main session. A sub-agent inherits the
//      window of the Agent tool_use named by its meta.toolUseId; no signal → "sem US", never apportioned.
{
  const a = arena('gastos-us');
  run(a, '--no-git');
  const dir = path.dirname(memoryPath(a.lar, a.proj));
  const u = { input_tokens: 1, output_tokens: 10 };
  const turn = (id, blocks = [], extra = {}) => JSON.stringify({ type: 'assistant', timestamp: '2026-10-19T10:00:00Z', sessionId: 's65', message: { id, model: 'claude-sonnet-5', usage: u, content: blocks }, ...extra });
  const bash = (id, command) => ({ type: 'tool_use', id, name: 'Bash', input: { command } });
  const agent = (id) => ({ type: 'tool_use', id, name: 'Agent', input: { prompt: 'faça algo da US-01' } });
  const res = (id, isErr) => JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, is_error: !!isErr, content: 'x' }] } });
  fs.writeFileSync(path.join(dir, 's65.jsonl'), [
    turn('t0'),
    turn('tf', [bash('bf', 'marvin --us Novos/E/F/US-03-z')]), res('bf', true),                      // errored: opens nothing
    turn('tq', [bash('bq', 'marvin --status --us US-03')]), res('bq'),                               // --status: opens nothing
    turn('t1', [bash('b1', 'marvin --us Novos/E/F/US-01b-x')]), res('b1'),                          // a letter counts for its number
    turn('t1b', [agent('a1')]),
    turn('t2', [bash('b2', 'node marvin.mjs --us=Manutencao/E/F/US-02-y')]), res('b2'),
    turn('t2b', [agent('a2')]),
    turn('td', [bash('bd', 'marvin --fechar --dry-run')]), res('bd'),                                                  // dry-run closes nothing
    turn('t3', [bash('b3', 'marvin --fechar')]), res('b3'),
    turn('t4', [agent('a3')]),
    turn('l1', [bash('bl', 'for u in US-07-a US-08-b; do node marvin.mjs --us Novos/E/F/$u; done')]), res('bl'),   // $u: no signal
    turn('l2', [bash('bg', 'git commit -m "marvin --us Novos/E/F/US-09-g"')]), res('bg'),                          // not a marvin command
    turn('l3', [bash('br', 'marvin --us Novos/E/F/US-10-r --refinada')]), res('br'),                                // refinement opens nothing
    ''].join(NLQ));
  const sub = (name, id, toolUseId) => {
    const sd = path.join(dir, 's65', 'subagents'); fs.mkdirSync(sd, { recursive: true });
    fs.writeFileSync(path.join(sd, 'agent-' + name + '.jsonl'), turn(id, [], { isSidechain: true }) + NLQ);
    fs.writeFileSync(path.join(sd, 'agent-' + name + '.meta.json'), JSON.stringify({ agentType: 'dev-back', toolUseId }));
  };
  sub('1', 's1', 'a1'); sub('2', 's2', 'a2'); sub('3', 's3', 'a3'); sub('4', 's4', 'orfao');
  const r = run(a, '--status', '--us', 'Manutencao/E/F/US-01-x');
  check('US-65: duas US numa sessão — US-01 = t1 + Agent + subagente', /US-01\s+3 turns \(1 by subagents\)/.test(r.stdout), r.stdout.slice(-900));
  check('US-65: US-02 inclui o turno do --fechar que a fecha', /US-02\s+5 turns \(1 by subagents\)/.test(run(a, '--status', '--us=US-02').stdout));
  check('US-65: Agent depois do --fechar, id órfão, comando com erro e --status caem em "sem US"', /sem US\s+9 turns \(2 by subagents\)/.test(r.stdout), r.stdout.slice(-900));
  check('US-65: loop com $u, git commit com --us, --refinada e --fechar --dry-run não criam nem fecham janela', !/US-(0[7-9]|10)\s/.test(r.stdout) && !r.stdout.includes('$u'), r.stdout.slice(-900));
  check('US-65: a soma das US mais "sem US" é o total', /17 model turns/.test(r.stdout), r.stdout.slice(-900));
  const full = run(a, '--status', '--us', '.marvin\\Planejamento\\Manutencao\\E\\F\\US-01-x\\Sobre.md');
  check('US-83: --status --us com o caminho completo dá a mesma conta que o curto', full.status === r.status && /US-01\s+3 turns \(1 by subagents\)/.test(full.stdout) && /US-02\s+5 turns/.test(run(a, '--status', '--us=../Planejamento/Manutencao/E/F/US-02-y/Sobre.md').stdout), full.stdout.slice(-600));
  const sem = run(a, '--status');
  check('US-65: --status sem --us lista uma linha por US e "sem US"', /US-01\s+3 turns/.test(sem.stdout) && /US-02\s+5 turns/.test(sem.stdout) && /sem US\s+9 turns/.test(sem.stdout));
  cleanup(a);
}
{
  const a = arena('gastos-us2');
  run(a, '--no-git');
  const dir = path.dirname(memoryPath(a.lar, a.proj));
  const mk = (id, blocks) => JSON.stringify({ type: 'assistant', sessionId: 's9', timestamp: '2026-10-19T10:00:00Z', message: { id, model: 'claude-sonnet-5', usage: { input_tokens: 1, output_tokens: 10 }, content: blocks } });
  fs.writeFileSync(path.join(dir, 's9.jsonl'), [mk('x1', []), mk('x2', [{ type: 'tool_use', id: 'bb', name: 'Bash', input: { command: 'marvin --status --us US-01' } }]), ''].join(NLQ));
  const snap = () => { const o = []; (function w(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (p === dir || e.name === '.git') continue; e.isDirectory() ? w(p) : o.push(p + '\0' + fs.readFileSync(p, 'utf8')); } })(a.proj); return o.sort().join('\n'); };
  const before = snap();
  const r = run(a, '--status', '--us', 'US-01');
  check('US-65: sessão sem janela — US-01 = 0 e tudo em "sem US", sem erro', /US-01\s+0 turns\s+≈ \$0\.00/.test(r.stdout) && /sem US\s+2 turns/.test(r.stdout), r.stdout.slice(-700));
  check('US-65: --status --us só lê (não cria US nem arquivo)', snap() === before);
  cleanup(a);
}

// ── 9z. the graph in our favor. Measured: in 23,745 turns the agent queried the graph
//     twice. So the script asks: Impacto in --us, collision in --status, drift in --fechar.
//     Synthetic graph in graphify's format — the test does not need the binary.
{
  const a = arena('grafo-favor');
  fs.mkdirSync(path.join(a.proj, 'src'), { recursive: true });
  fs.writeFileSync(path.join(a.proj, 'src', 'pag.js'), 'export function cobrar(){}' + NLQ);
  fs.writeFileSync(path.join(a.proj, 'src', 'ui.js'), 'export function tela(){}' + NLQ);
  run(a);   // with git
  const git = (...args) => spawnSync('git', args, { cwd: a.proj, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
  // src/ committed YESTERDAY: --fechar counts "commits since midnight", and the base commit is not today's work
  git('add', '-A'); spawnSync('git', ['commit', '-q', '-m', 'base'], { cwd: a.proj, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_AUTHOR_DATE: '2020-01-01T00:00:00', GIT_COMMITTER_DATE: '2020-01-01T00:00:00' } });
  const output = path.join(a.proj, 'graphify-out'); fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'graph.json'), JSON.stringify({ directed: true, nodes: [
    { id: 'src_pag', label: 'pag.js', file_type: 'code', source_file: 'src/pag.js', community: 0, _origin: 'ast' },
    { id: 'src_pag_cobrar', label: 'cobrar()', file_type: 'code', source_file: 'src/pag.js', source_location: 'L1', community: 0, _origin: 'ast' },
    { id: 'src_ui', label: 'ui.js', file_type: 'code', source_file: 'src/ui.js', community: 1, _origin: 'ast' },
    { id: 'src_ui_tela', label: 'tela()', file_type: 'code', source_file: 'src/ui.js', source_location: 'L1', community: 1, _origin: 'ast' }],
    edges: [{ source: 'src_pag', target: 'src_pag_cobrar', relation: 'contains' }, { source: 'src_ui', target: 'src_ui_tela', relation: 'contains' },
            { source: 'src_ui_tela', target: 'src_pag_cobrar', relation: 'calls' }] }));
  const open = (u, touches) => { run(a, '--us', 'Novos/E/F/' + u); const p = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E', 'F', u, 'Sobre.md'); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/_\(crase com o caminho[^\n]*\n/, touches.map(x => '- ' + x).join(NLQ) + NLQ)); return p; };
  const usA = open('US-A', ['`src/pag.js` — `cobrar`']);
  const r1 = run(a, '--us', 'Novos/E/F/US-A');
  const sobreA = fs.readFileSync(usA, 'utf8');
  check('--us de novo escreve o Impacto a partir do grafo', /Impacto —/.test(r1.stdout) && /## Impacto/.test(sobreA) && /tela\(\)/.test(sobreA), r1.stdout.slice(-400));
  check('o Impacto é marcado como derivado', /gerado por `marvin --us`/.test(sobreA));
  run(a, '--us', 'Novos/E/F/US-A');
  check('rodar de novo não duplica a seção', (fs.readFileSync(usA, 'utf8').match(/## Impacto/g) || []).length === 1);
  open('US-B', ['`src/pag.js` — `cobrar`']);
  const s1 = run(a, '--status');
  check('--status acusa duas US ativas na mesma função', s1.status !== 0 && /US-A and US-B both touch cobrar/.test(s1.stdout), s1.stdout.slice(-600));
  // drift: a changed file no US declares
  fs.writeFileSync(path.join(a.proj, 'src', 'novo.js'), 'export const x = 1;' + NLQ);
  fs.appendFileSync(path.join(a.proj, 'src', 'pag.js'), '// mudou' + NLQ);
  const f1 = run(a, '--fechar');
  check('--fechar acusa o arquivo mudado sem US e sai != 0', f1.status !== 0 && /src\/novo\.js/.test(f1.stdout) && /in NO active US/.test(f1.stdout), f1.stdout.slice(-500));
  check('--fechar reconhece o arquivo coberto por uma US', /src\/pag\.js\s+→ US-[AB]/.test(f1.stdout));
  fs.unlinkSync(path.join(a.proj, 'src', 'novo.js'));
  const f2 = run(a, '--fechar');
  check('sem deriva, --fechar sai 0', f2.status === 0 && /every changed code file is declared/.test(f2.stdout), f2.stdout.slice(-300));
  check('/fechar chama o --fechar e /us pede a segunda rodada', /--fechar/.test(fs.readFileSync(path.join(a.proj, '.claude', 'commands', 'fechar.md'), 'utf8')) && /Impacto/.test(fs.readFileSync(path.join(a.proj, '.claude', 'commands', 'us.md'), 'utf8')));
  cleanup(a);
}

// ── 9z-c. US-75: the "Outras US no mesmo código" list is capped at 25, like the dependents.
{
  const a = arena('impacto-teto');
  fs.mkdirSync(path.join(a.proj, 'src'), { recursive: true });
  fs.writeFileSync(path.join(a.proj, 'src', 'pag.js'), 'export function cobrar(){}' + NLQ);
  run(a);
  const output = path.join(a.proj, 'graphify-out'); fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'graph.json'), JSON.stringify({ directed: true, nodes: [
    { id: 'src_pag', label: 'pag.js', file_type: 'code', source_file: 'src/pag.js', community: 0, _origin: 'ast' },
    { id: 'src_pag_cobrar', label: 'cobrar()', file_type: 'code', source_file: 'src/pag.js', source_location: 'L1', community: 0, _origin: 'ast' }],
    edges: [{ source: 'src_pag', target: 'src_pag_cobrar', relation: 'contains' }] }));
  const sobres = [];
  for (let i = 1; i <= 28; i++) {
    const u = 'US-T' + String(i).padStart(2, '0');
    run(a, '--us', 'Novos/E/F/' + u);
    const p = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E', 'F', u, 'Sobre.md');
    fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(/_\(crase com o caminho[^\n]*\n/, '- `src/pag.js` — `cobrar`' + NLQ));
    sobres.push(p);
  }
  run(a, '--us', 'Novos/E/F/US-T01');
  const t1 = fs.readFileSync(sobres[0], 'utf8');
  const bloco = t1.slice(t1.indexOf('**Outras US no mesmo código**'));
  check('US-75: com 27 outras US, a lista para em 25', (bloco.match(/^- \[US-T/gm) || []).length === 25, bloco.slice(0, 300));
  check('US-75: a lista fecha com "… e mais 2"', /^- … e mais 2$/m.test(bloco));
  run(a, '--us', 'Novos/E/F/US-T01');
  check('US-75: segundo --us deixa o Sobre.md byte-idêntico', fs.readFileSync(sobres[0], 'utf8') === t1);
  cleanup(a);
}

// ── 9z-b. US-24: --fechar looks at every sub-repo, not only the root. A nested .git hides its
//      files from the root's status, so with git at the root alone the drift passes silent.
{
  const hasGit = spawnSync('git', ['--version'], { encoding: 'utf8' }).status === 0;
  if (!hasGit) { console.log('  - 9z-b pulado: git ausente (10 checks)'); skipped += 10; }
  else {
    const a = arena('fechar-subrepo');
    spawnSync('git', ['init', '-q', '.'], { cwd: a.proj });
    fs.writeFileSync(path.join(a.proj, '.gitignore'), 'repos/\n');
    for (const [r, files] of [['svc-a', ['a.js', 'dup.js']], ['svc-b', ['b.js', 'dup.js']]]) {
      const dir = path.join(a.proj, 'repos', r);
      fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
      spawnSync('git', ['init', '-q', '.'], { cwd: dir });
      for (const f of files) fs.writeFileSync(path.join(dir, 'src', f), 'export const x = 1' + NLQ);
    }
    run(a, '--no-git');
    const feat = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E1', 'F1');
    fs.mkdirSync(feat, { recursive: true });
    fs.writeFileSync(path.join(feat, 'Sobre.md'), '---' + NLQ + 'tipo: feature' + NLQ + '---' + NLQ + '# F1' + NLQ);
    const mkUs = (n, est, lines) => {
      const d = path.join(feat, 'US-' + n); fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'Sobre.md'), ['---', 'tipo: us', 'estado: ' + est, 'pai: ../Sobre.md', '---', '# US-' + n + ' — teste',
        '## Código tocado', ...lines, '', '## Rumo', '- **07/10/2026** — teste', ''].join(NLQ));
    };
    const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
    const f0 = run(a, '--fechar'); const o0 = strip(f0.stdout);
    check('--fechar acusa código mudado num sub-repo fora de toda US, com o prefixo', f0.status !== 0 && /repos\/svc-a\/src\/a\.js/.test(o0) && /repos\/svc-b\/src\/b\.js/.test(o0) && /in NO active US/.test(o0), o0.slice(-500));
    mkUs(1, 'ativa', ['- `repos/svc-a/src/a.js`', '- `src/b.js`', '- `src/dup.js`']);
    const f1 = run(a, '--fechar'); const o1 = strip(f1.stdout);
    check('declarado COM prefixo cobre o arquivo do sub-repo', /repos\/svc-a\/src\/a\.js\s+→ US-1/.test(o1), o1.slice(-500));
    check('declarado SEM prefixo (um só repo o tem) resolve pelo canonFile', /repos\/svc-b\/src\/b\.js\s+→ US-1/.test(o1), o1.slice(-500));
    check('nome sem prefixo em dois repos é avisado como ambíguo e não cobre nada', /`src\/dup\.js` is ambiguous/.test(o1) && f1.status !== 0 && /repos\/svc-a\/src\/dup\.js/.test(o1), o1.slice(-500));
    mkUs(1, 'ativa', ['- `repos/svc-a/src/a.js`', '- `src/b.js`', '- `repos/svc-a/src/dup.js`', '- `repos/svc-b/src/dup.js`']);
    const f2 = run(a, '--fechar');
    check('tudo declarado, com e sem prefixo: sai 0', f2.status === 0 && /every changed code file is declared/.test(f2.stdout), strip(f2.stdout).slice(-500));
    fs.mkdirSync(path.join(a.proj, 'repos', 'ruim', '.git'), { recursive: true });
    fs.writeFileSync(path.join(a.proj, 'repos', 'ruim', 'x.js'), 'export const x = 1' + NLQ);
    const f3 = run(a, '--fechar'); const o3 = strip(f3.stdout);
    check('.git que o git recusa: avisa, não confere aquela pasta e não derruba o comando', /repos\/ruim has a \.git that git does not accept/.test(o3) && f3.status === 0 && !/repos\/ruim\/x\.js/.test(o3), o3.slice(-500));
    fs.rmSync(path.join(a.proj, 'repos', 'ruim'), { recursive: true, force: true });
    for (const r of ['', 'repos/svc-a', 'repos/svc-b']) {   // everything committed "yesterday": all three repos clean
      const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_AUTHOR_DATE: '2020-01-01T00:00:00', GIT_COMMITTER_DATE: '2020-01-01T00:00:00' };
      spawnSync('git', ['add', '-A'], { cwd: path.join(a.proj, r), env });
      spawnSync('git', ['commit', '-q', '-m', 'base'], { cwd: path.join(a.proj, r), env });
    }
    const f4 = run(a, '--fechar');
    check('sub-repos limpos e sem commit de hoje: "nothing changed" (só quando todos estão limpos)', f4.status === 0 && /nothing changed/.test(f4.stdout), strip(f4.stdout).slice(-300));
    fs.writeFileSync(path.join(a.proj, 'repos', 'svc-b', 'src', 'novo.js'), 'export const y = 2' + NLQ);
    const f5 = run(a, '--fechar');
    check('um só sub-repo sujo basta para acusar (exit != 0)', f5.status !== 0 && /repos\/svc-b\/src\/novo\.js/.test(f5.stdout) && !/nothing changed/.test(f5.stdout), strip(f5.stdout).slice(-300));
    // names with spaces: plain porcelain/log quote them and the quote hid the extension (drift passed silent)
    const svcA = path.join(a.proj, 'repos', 'svc-a'), envA = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_AUTHOR_DATE: '2020-01-01T00:00:00', GIT_COMMITTER_DATE: '2020-01-01T00:00:00' };
    for (const n of ['mod x.js', 'old name.js']) fs.writeFileSync(path.join(svcA, 'src', n), 'export const m = 1' + NLQ);
    spawnSync('git', ['add', '-A'], { cwd: svcA, env: envA }); spawnSync('git', ['commit', '-q', '-m', 'espacos'], { cwd: svcA, env: envA });
    fs.appendFileSync(path.join(svcA, 'src', 'mod x.js'), '// mudou' + NLQ);
    spawnSync('git', ['mv', 'src/old name.js', 'src/new name.js'], { cwd: svcA });
    const f6 = run(a, '--fechar');
    check('nome com espaço, alterado e renomeado, num sub-repo: os dois são acusados', f6.status !== 0 && /repos\/svc-a\/src\/mod x\.js/.test(f6.stdout) && /repos\/svc-a\/src\/new name\.js/.test(f6.stdout) && !/old name\.js/.test(f6.stdout), strip(f6.stdout).slice(-400));
    check('o template do /fechar diz "por repo"', /por repo/.test(fs.readFileSync(path.join(a.proj, '.claude', 'commands', 'fechar.md'), 'utf8')));
    cleanup(a);
  }
}

// ── 9aa. git worktree (US-13). Memory follows the cwd: in the worktree Claude Code creates
//     a real, empty directory, and nothing warns. The hook (--status --curto, runs in EVERY
//     session) has to flag it BEFORE marvin runs there; after, it goes quiet. Running marvin
//     in the worktree mounts its junction — the notes travel with the branch. Needs git on PATH.
{
  const a = arena('worktree');
  const hasGit = spawnSync('git', ['--version']).status === 0;
  // without git, the suite total drops by 5 and the last block would fail the READMEs: declared, not faked
  if (!hasGit) { console.log('  - 9aa pulado: precisa de git no PATH (5 checks)'); skipped += 5; }
  else {
    const git = (...args) => spawnSync('git', args, { cwd: a.proj, encoding: 'utf8',
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' } });
    run(a, '--no-questions');                       // scaffolds the main one, with .git
    git('add', '-A'); git('commit', '-q', '-m', 'base');
    const wt = path.join(a.base, 'wt');
    git('worktree', 'add', '-q', wt, '-b', 'ramo');
    const w = { proj: wt, lar: a.lar };
    check('a worktree tem .git como ARQUIVO', fs.statSync(path.join(wt, '.git')).isFile());
    const before = run(w, '--status', '--curto');
    check('o hook acusa memória desligada na worktree e ainda sai 0', before.status === 0 && /DESLIGADA.*git worktree/.test(before.stdout), before.stdout.slice(-300));
    const r = run(w, '--no-questions');
    check('marvin na worktree diz que é worktree e monta a junction DELA', /git worktree/.test(r.stdout) && /junction created/.test(r.stdout));
    const memWt = memoryPath(a.lar, wt);
    check('a junction aponta para o .marvin/Memoria da worktree, não do principal',
          fs.lstatSync(memWt).isSymbolicLink() && path.resolve(fs.readlinkSync(memWt)) === path.resolve(wt, '.marvin', 'Memoria'));
    const after = run(w, '--status', '--curto');
    check('depois de montar, o hook cala', after.status === 0 && !/DESLIGADA/.test(after.stdout));
    git('worktree', 'remove', '--force', wt);
  }
  cleanup(a);
}

// ── 13. Refined USs and ilhas (US-16). Five USs: 01+02 (F1) share a.js, 03 (F2) shares b.js
// with the active 05 (F2), core.js is in three of them across two features (núcleo), 04 has
// no Código tocado. The grouping is the one non-trivial logic added since the graph — this
// is its one runnable check.
{
  const a = arena('ilhas');
  run(a, '--no-git', '--no-questions');
  const feat = { 'US-01': 'F1', 'US-02': 'F1', 'US-03': 'F2', 'US-04': 'F1', 'US-05': 'F2' };
  for (const u of ['US-01', 'US-02', 'US-03', 'US-04']) run(a, '--us', 'Novos/E1/' + feat[u] + '/' + u, '--refinada');
  run(a, '--us', 'Novos/E1/F2/US-05');
  const sobre = (u) => path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E1', feat[u], u, 'Sobre.md');
  const note = fs.readFileSync(path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md'), 'utf8');
  check('--us --refinada nasce com estado: refinada', /^estado: refinada$/m.test(fs.readFileSync(sobre('US-01'), 'utf8')));
  check('US refinada NÃO entra na nota', !note.includes('US-01/Sobre.md'));
  check('US sem --refinada continua ativa e na nota', /^estado: ativa$/m.test(fs.readFileSync(sobre('US-05'), 'utf8')) && note.includes('US-05/Sobre.md'));
  const touch = (u, files) => {
    const t = fs.readFileSync(sobre(u), 'utf8').replace(/## Código tocado\n_\([^)]*\)_\n/, '## Código tocado\n' + files.map(f => '- `' + f + '`' + NLQ).join(''));
    fs.writeFileSync(sobre(u), t);
  };
  touch('US-01', ['src/a.js', 'src/core.js']); touch('US-02', ['src/a.js', 'src/core.js']);
  touch('US-03', ['src/b.js', 'src/core.js']); touch('US-05', ['src/b.js']);
  const out = run(a, '--status', '--curto').stdout;
  check('--curto imprime as ilhas', /Ilhas/.test(out) && /4 US refinada/.test(out));
  check('01 e 02 caem na mesma ilha (a.js)', /▹ a\s+2 US: ○ US-01 · ○ US-02/.test(out), out);
  check('a ilha com US ativa vem primeiro (▶ b)', /▶ b\s+2 US: ● US-05 · ○ US-03/.test(out), out);
  check('arquivo em 3 US de 2 features é núcleo e não engole as ilhas', /núcleo \(≥3 US, 2\+ features\): core\.js/.test(out), out);
  check('US sem Código tocado é "sem mapa"', /sem mapa[^\n]*US-04/.test(out), out);
  check('refinada não dispara "ativa but not in the note"', !/marked ativa but not in the note/.test(out), out);
  touch('US-04', ['.claude-plugin/']);
  const outDot = run(a, '--status', '--curto').stdout;
  check('US-54: ilha cujo arquivo começa com ponto mantém o nome (.claude-plugin), nunca fica sem nome', /▹ \.claude-plugin\s+1 US: ○ US-04/.test(outDot) && !/[▹▶]\s+\d+ US/.test(outDot), outDot);
  check('/refinar é gerado', fs.existsSync(path.join(a.proj, '.claude', 'commands', 'refinar.md')));
  check('/refinar aceita US existente e faz só a triagem de custo (a tabela do Time), em lote só a próxima ilha',
        /só a triagem de custo/.test(fs.readFileSync(path.join(a.proj, '.claude', 'commands', 'refinar.md'), 'utf8'))
        && /só as da próxima ilha/.test(fs.readFileSync(path.join(a.proj, '.claude', 'commands', 'refinar.md'), 'utf8')));
  const cont = path.join(a.proj, '.claude', 'commands', 'continuar.md');
  const contTxt = fs.readFileSync(cont, 'utf8');
  check('/continuar é gerado', /sem esperar confirmação/.test(contTxt));
  check('/continuar não leva link de delegacao nem teto fixo, e aponta a nota real', !/delegacao/.test(contTxt) && !contTxt.includes('$3') && contTxt.includes('.marvin/Memoria/onde_paramos.md'));
  run(a, '--no-git', '--no-questions');
  check('/continuar: 2ª passada não muda o arquivo', fs.readFileSync(cont, 'utf8') === contTxt);
  fs.writeFileSync(cont, 'meu /continuar\n');
  run(a, '--no-git', '--no-questions');
  check('/continuar editado pelo humano não é sobrescrito', fs.readFileSync(cont, 'utf8') === 'meu /continuar\n');
  check('/retomar tem as duas portas', /duas portas/.test(fs.readFileSync(path.join(a.proj, '.claude', 'commands', 'retomar.md'), 'utf8')));
  cleanup(a);
}

// ── 14. Version stamp (US-17). The record is the user's file: written once, rewritten only
// when the version changes, and the hook is where a base left behind gets noticed.
{
  const a = arena('carimbo');
  const version = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8')).version;
  run(a, '--no-git', '--no-questions');
  const rec = path.join(a.proj, '.marvin', 'ferramentas.md');
  const read = () => fs.readFileSync(rec, 'utf8');
  check('ferramentas.md carimba marvin_montado e marvin', new RegExp('^marvin_montado: ' + version + '$', 'm').test(read()) && new RegExp('^marvin: ' + version + '$', 'm').test(read()));
  const before = read();
  const again = run(a, '--no-git', '--no-questions');
  check('mesma versão: 2ª passada não reescreve o registro', read() === before && !/ferramentas\.md: marvin/.test(again.stdout));
  check('mesma versão: o hook cala', !/base montada com marvin/.test(run(a, '--status', '--curto').stdout));
  fs.writeFileSync(rec, read().replace(/^marvin: .+$/m, 'marvin: 0.0.1'));
  check('base atrás: o hook avisa em uma linha', /base desatualizada \(Marvin [0-9.]+ > base 0\.0\.1/.test(run(a, '--status', '--curto').stdout));
  const up = run(a, '--no-git', '--no-questions').stdout;
  check('base atrás: a passada avança o carimbo e diz de onde', /marvin 0\.0\.1 → /.test(up) && new RegExp('^marvin: ' + version + '$', 'm').test(read()));
  check('marvin_montado nunca é reescrito', new RegExp('^marvin_montado: ' + version + '$', 'm').test(read()));
  // US-30: a base ahead of this script is not downgraded; the run warns and the hook says to update.
  fs.writeFileSync(rec, read().replace(/^marvin: .+$/m, 'marvin: 99.0.0'));
  const ahead = run(a, '--no-git', '--no-questions').stdout;
  check('base à frente: o carimbo não é rebaixado', /^marvin: 99\.0\.0$/m.test(read()));
  check('base à frente: a passada avisa para atualizar', /atualize: npm i -g marvin-kb@latest/.test(ahead), ahead.slice(-300));
  const hook = run(a, '--status', '--curto').stdout;
  check('base à frente: o hook manda atualizar, não rodar `marvin`', /atualize o marvin/.test(hook) && !/rode `marvin`/.test(hook), hook);
  // A quoted YAML value is the same version: quotes must not make it compare as older.
  fs.writeFileSync(rec, read().replace(/^marvin: .+$/m, 'marvin: "99.0.0"'));
  run(a, '--no-git', '--no-questions');
  check('base à frente entre aspas: o carimbo não é rebaixado', /^marvin: "99\.0\.0"$/m.test(read()));
  cleanup(a);
}

// ── 9. Copilot adapter — path checked against the official docs
{
  const a = arena('copilot');
  run(a, '--no-git', '--tools=claude,copilot');
  const p = path.join(a.proj, '.github', 'copilot-instructions.md');
  check('gera .github/copilot-instructions.md', fs.existsSync(p));
  check('o adaptador aponta para o AGENTS.md',
        fs.existsSync(p) && /AGENTS\.md/.test(fs.readFileSync(p, 'utf8')));
  cleanup(a);
}

// ── 15. Availability declarations: no auth, no inference, no overwritten choices.
{
  const inventory = a => path.join(a.proj, '.marvin', '.local', 'disponibilidade.json');
  const a = arena('ai-one');
  const one = run(a, '--no-git', '--no-questions', '--executor=codex', '--ai=codex:subscription:yes');
  check('um acesso sem Claude cria inventário', one.status === 0 && fs.existsSync(inventory(a)), one.stderr);
  if (fs.existsSync(inventory(a))) {
    const first = fs.readFileSync(inventory(a), 'utf8');
    const record = JSON.parse(first);
    check('declaração não vira execução testada', record.executor === 'codex' && record.providers.length === 1
      && record.providers[0].id === 'codex' && record.providers[0].configured === 'yes'
      && record.providers[0].tested === 'not-confirmed');
    run(a, '--no-git', '--executor=other', '--ai=deepseek:api:no');
    check('rerun preserva escolhas', fs.readFileSync(inventory(a), 'utf8') === first);
    fs.writeFileSync(inventory(a), '{invalid');
    const badRecord = run(a, '--no-git');
    check('inventário inválido falha sem sobrescrever', badRecord.status !== 0 && fs.readFileSync(inventory(a), 'utf8') === '{invalid');
  } else {
    check('declaração não vira execução testada', false);
    check('rerun preserva escolhas', false);
    check('inventário inválido falha sem sobrescrever', false);
  }
  check('inventário tem exclusão local mesmo com --no-git', fs.existsSync(path.join(a.proj, '.marvin', '.local', '.gitignore'))
    && /^\/disponibilidade\.json$/m.test(fs.readFileSync(path.join(a.proj, '.marvin', '.local', '.gitignore'), 'utf8')));
  cleanup(a);

  const b = arena('ai-all');
  const ids = ['claude', 'codex', 'minimax', 'deepseek', 'gemini', 'grok', 'jev'];
  const all = run(b, '--executor=opencode', ...ids.map(id => '--ai=' + id + ':api:unknown'));
  check('todas as sete opções em outro executor', all.status === 0 && fs.existsSync(inventory(b))
    && JSON.parse(fs.readFileSync(inventory(b), 'utf8')).providers.length === 7, all.stderr);
  const ignored = spawnSync('git', ['check-ignore', '.marvin/.local/disponibilidade.json'], { cwd: b.proj, encoding: 'utf8' });
  check('git ignora inventário local', ignored.status === 0, ignored.stderr);
  cleanup(b);

  const c = arena('ai-unknown');
  const unknown = run(c, '--no-git', '--no-questions');
  check('sem TTY/perguntas não inventa disponibilidade', unknown.status === 0 && !fs.existsSync(inventory(c))
    && /availability not declared/.test(unknown.stdout), unknown.stderr);
  check('orientação gerada funciona por ponteiro', /Disponibilidade de IA/.test(fs.readFileSync(path.join(c.proj, 'AGENTS.md'), 'utf8'))
    && fs.existsSync(path.join(c.proj, '.marvin', 'Contexto', 'IA.md'))
    && !/^model:/m.test(fs.readFileSync(path.join(c.proj, '.claude', 'agents', 'README.md'), 'utf8')));
  const noQuestions = await runInteractive(c, [], '--no-git', '--no-questions');
  check('--no-questions com TTY não trava em perguntas', noQuestions.status === 0 && !fs.existsSync(inventory(c)), noQuestions.stderr);
  cleanup(c);

  const d = arena('ai-dry');
  const dry = run(d, '--dry-run', '--executor=other', '--ai=jev:api:no');
  check('dry-run planeja disponibilidade sem escrever', dry.status === 0 && /disponibilidade\.json/.test(dry.stdout)
    && files(d.proj).length === 0 && !fs.existsSync(memoryPath(d.lar, d.proj)));
  cleanup(d);

  for (const args of [ ['--executor=bad', '--ai=codex:api:yes'], ['--executor=codex', '--ai=bad:api:yes'],
    ['--executor=codex', '--ai=codex:password:yes'], ['--executor=codex', '--ai=codex:api:maybe'],
    ['--ai=codex:api:yes'], ['--executor=codex', '--ai=codex:api:yes', '--ai=codex:local:no'] ]) {
    const e = arena('ai-invalid');
    const invalid = run(e, ...args);
    check('entrada inválida falha antes de escrever: ' + args.join(' '), invalid.status !== 0 && files(e.proj).length === 0
      && !fs.existsSync(memoryPath(e.lar, e.proj)));
    cleanup(e);
  }
  const f = arena('ai-none');
  run(f, '--no-git', '--executor=other', '--ai=none');
  check('nenhum acesso declarado difere de não informado', fs.existsSync(inventory(f))
    && JSON.parse(fs.readFileSync(inventory(f), 'utf8')).providers.length === 0);
  cleanup(f);

  const g = arena('ai-ignore-existing');
  fs.writeFileSync(path.join(g.proj, '.gitignore'), '# user rules\n*.user\n');
  fs.mkdirSync(path.join(g.proj, '.marvin', '.local'), { recursive: true });
  fs.writeFileSync(path.join(g.proj, '.marvin', '.local', '.gitignore'), '!compartilhado.md\n');
  fs.writeFileSync(path.join(g.proj, '.marvin', '.local', 'compartilhado.md'), '# user file\n');
  run(g, '--no-questions', '--executor=codex', '--ai=codex:api:yes');
  check('ignore existente não é sobrescrito', fs.readFileSync(path.join(g.proj, '.gitignore'), 'utf8') === '# user rules\n*.user\n'
    && spawnSync('git', ['check-ignore', '.marvin/.local/disponibilidade.json'], { cwd: g.proj }).status === 0
    && spawnSync('git', ['check-ignore', '.marvin/.local/compartilhado.md'], { cwd: g.proj }).status === 1
    && fs.readFileSync(path.join(g.proj, '.marvin', '.local', '.gitignore'), 'utf8').startsWith('!compartilhado.md\n'));
  fs.unlinkSync(path.join(g.proj, '.marvin', '.local', '.gitignore'));
  run(g, '--no-git');
  check('inventário existente recupera exclusão ausente', fs.existsSync(path.join(g.proj, '.marvin', '.local', '.gitignore')));
  cleanup(g);

  const h = arena('ai-old-vault');
  fs.mkdirSync(path.join(h.proj, 'Docs', '08_Memoria'), { recursive: true });
  run(h, '--no-git', '--executor=other', '--ai=gemini:local:unknown');
  check('vault antigo reutilizado sem criar .marvin/Contexto', fs.existsSync(path.join(h.proj, 'Docs', '.local', 'disponibilidade.json'))
    && fs.existsSync(path.join(h.proj, 'Docs', 'IA.md')) && !fs.existsSync(path.join(h.proj, '.marvin'))
    && !fs.existsSync(path.join(h.proj, 'Docs', 'Contexto')));
  cleanup(h);

  const i = arena('ai-interactive');
  fs.mkdirSync(path.join(i.proj, '.marvin', 'Memoria'), { recursive: true });
  fs.writeFileSync(path.join(i.proj, '.marvin', 'ferramentas.md'), '| graphify | não | | |\n| ponytail | não | | |\n');
  fs.mkdirSync(path.join(i.proj, '.marvin', 'Fontes'), { recursive: true });
  fs.writeFileSync(path.join(i.proj, '.marvin', 'Fontes', 'Externas.md'), '# existing sources\n');
  const interactive = await runInteractive(i, [
    ['Session tool (', 'bad'], ['Session tool (', 'codex'], ['Available AI (', 'jev'],
    ['jev access (', 'password'], ['jev access (', 'api'], ['already configured in codex?', 'no'],
  ], '--no-git');
  check('perguntas TTY validam e registram sem configurar provedor', interactive.status === 0 && fs.existsSync(inventory(i))
    && JSON.parse(fs.readFileSync(inventory(i), 'utf8')).source === 'prompt'
    && JSON.parse(fs.readFileSync(inventory(i), 'utf8')).providers[0].configured === 'no', interactive.stderr + interactive.stdout.slice(-400));
  const hook = JSON.parse(fs.readFileSync(path.join(i.proj, '.claude', 'settings.json'), 'utf8')).hooks.SessionStart[0].hooks[0].command;
  check('driver TTY preserva o caminho real do hook', hook === 'node "' + SCRIPT.replace(/\\/g, '/') + '" --status --curto --html');
  cleanup(i);

  for (const answers of [ [['Session tool (', null]], [['Session tool (', 'codex'], ['Available AI (', 'jev'], ['jev access (', null]] ]) {
    const cancelledArena = arena('ai-cancelled');
    const cancelled = await runInteractive(cancelledArena, answers, '--no-git');
    check('EOF no onboarding aborta sem gravar respostas parciais', cancelled.status === 1
      && /AI setup cancelled/.test(cancelled.stdout) && !/unsettled top-level await/.test(cancelled.stderr)
      && files(cancelledArena.proj).length === 0 && !fs.existsSync(memoryPath(cancelledArena.lar, cancelledArena.proj)), cancelled.stderr);
    cleanup(cancelledArena);
  }

  const j = arena('ai-guide-existing');
  fs.mkdirSync(path.join(j.proj, '.marvin', 'Contexto'), { recursive: true });
  const guide = path.join(j.proj, '.marvin', 'Contexto', 'IA.md');
  fs.writeFileSync(guide, '# user guide\n');
  const existing = run(j, '--no-git', '--no-questions');
  check('guia existente preservado com aviso de atualização', fs.readFileSync(guide, 'utf8') === '# user guide\n'
    && /Contexto\/IA\.md — missing[\s\S]*desde 2\.0\.0/.test(existing.stdout));
  cleanup(j);
}

// ── 12. US-26: team suggestion printed in the terminal (read-only) + triage update mark
// Frontier = directory with a stack marker, not marker type. Printed only while
// .claude/agents has no *.md besides the README.
{
  const a = arena('time1');
  const r = run(a, '--no-git');
  check('uma fronteira (só package.json): sugere 1 e um dev único',
        /1 frontier\(s\) detected/.test(r.stdout) && /base roles: tl, po, dev, qa, scout/.test(r.stdout), r.stdout.slice(-600));
  cleanup(a);

  const b = arena('time2');
  fs.unlinkSync(path.join(b.proj, 'package.json'));
  fs.mkdirSync(path.join(b.proj, 'web')); fs.mkdirSync(path.join(b.proj, 'api'));
  fs.writeFileSync(path.join(b.proj, 'web', 'package.json'), '{"name":"web"}\n');
  fs.writeFileSync(path.join(b.proj, 'api', 'go.mod'), 'module api\n');
  const rb = run(b, '--no-git');
  check('package.json + go.mod em subpastas: 2 fronteiras, dev-front e dev-back separados',
        /2 frontier\(s\) detected/.test(rb.stdout) && /base roles: tl, po, dev-front, dev-back, qa, scout/.test(rb.stdout));
  cleanup(b);

  const c = arena('time3');
  fs.writeFileSync(path.join(c.proj, 'tsconfig.json'), '{}\n');
  const rc = run(c, '--no-git');
  check('package.json + tsconfig.json na raiz: 1 fronteira (regressão da contagem por marcador)',
        /1 frontier\(s\) detected/.test(rc.stdout) && !/2 frontier/.test(rc.stdout));
  cleanup(c);

  const d = arena('time4');
  const before = fs.readdirSync(d.proj).sort().join(',');
  const rd = run(d, '--no-git', '--dry-run');
  check('--dry-run imprime a sugestão e não cria arquivo',
        /Suggested team/.test(rd.stdout) && /design \/ dba \/ sec \/ infra/.test(rd.stdout)
        && fs.readdirSync(d.proj).sort().join(',') === before);
  cleanup(d);

  const e = arena('time5');
  fs.mkdirSync(path.join(e.proj, '.claude', 'agents'), { recursive: true });
  fs.writeFileSync(path.join(e.proj, '.claude', 'agents', 'algo.md'), '---\nname: algo\n---\n');
  const re = run(e, '--no-git');
  check('com um agente já escrito a sugestão não é impressa', !/Suggested team/.test(re.stdout));
  cleanup(e);

  // Ignored sub-repo WITH a marker inside is one frontier, not two (walk does not skip it).
  // Detection runs at the top and needs git only, not the graphify binary (same as 9e).
  if (spawnSync('git', ['--version'], { encoding: 'utf8' }).status !== 0) {
    console.log('  - 12 (sub-repo) pulado: git ausente nesta máquina (2 checks)'); skipped += 2;
  } else {
    const g = arena('time-subrepo');
    fs.unlinkSync(path.join(g.proj, 'package.json'));
    spawnSync('git', ['init', '-q', '.'], { cwd: g.proj });
    fs.mkdirSync(path.join(g.proj, 'app'));
    spawnSync('git', ['init', '-q', '.'], { cwd: path.join(g.proj, 'app') });
    fs.writeFileSync(path.join(g.proj, 'app', 'package.json'), '{"name":"app"}\n');
    fs.writeFileSync(path.join(g.proj, '.gitignore'), 'app/\n');
    const rg = run(g, '--no-git', '--graphify');
    check('sub-repo ignorado com package.json dentro: 1 fronteira no terminal, não 2',
          /1 frontier\(s\) detected/.test(rg.stdout) && !/2 frontier/.test(rg.stdout), rg.stdout.slice(-600));
    const ar = path.join(g.proj, '.claude', 'agents', 'README.md');
    check('o agents/README gerado também conta 1 fronteira',
          fs.existsSync(ar) && /Uma fronteira só/.test(fs.readFileSync(ar, 'utf8'))
          && /mais 1 sub-repositório/.test(fs.readFileSync(ar, 'utf8')));
    cleanup(g);
  }

  const z = arena('time0');
  fs.unlinkSync(path.join(z.proj, 'package.json'));
  const rz = run(z, '--no-git');
  check('nenhum marcador: o terminal não diz "0 frontier(s)"',
        /no stack marker found — single dev/.test(rz.stdout) && !/0 frontier/.test(rz.stdout));
  cleanup(z);

  // Triage text (desde 2.1.0): old base is flagged by step 10, new is not, twice does not duplicate.
  const f = arena('triagem');
  run(f, '--no-git');
  const plan = path.join(f.proj, '.marvin', 'Planejamento', 'README.md');
  const fresh = run(f, '--no-git');
  check('base nova com a triagem: o passo 10 não acusa', !/desde 2\.1\.0/.test(fresh.stdout));
  const txt = fs.readFileSync(plan, 'utf8');
  check('rodar duas vezes não duplica a triagem', (txt.match(/grafo é opcional/g) || []).length === 1);
  fs.writeFileSync(plan, txt.replace(/\*\*Quem faz a triagem:\*\*[\s\S]*?grafo ausente" na US\.\n/, ''));
  const old = run(f, '--no-git');
  check('base antiga sem a triagem: o passo 10 acusa com desde 2.1.0',
        /Planejamento\/README\.md — missing[\s\S]*desde 2\.1\.0/.test(old.stdout), old.stdout.slice(-500));
  cleanup(f);
}

// ── 9z. US-21: --track/--untrack — the owner decides whether the derived output is versioned.
//     The graph is synthetic (no graphify binary needed). Run the guards removed to see red.
{
  const gi = (x) => path.join(x.proj, '.gitignore');
  const readGi = (x) => fs.existsSync(gi(x)) ? fs.readFileSync(gi(x), 'utf8') : null;
  const withGraph = (x) => { fs.mkdirSync(path.join(x.proj, 'graphify-out'), { recursive: true }); fs.writeFileSync(path.join(x.proj, 'graphify-out', 'graph.json'), JSON.stringify({ directed: true, nodes: [], edges: [] })); };
  const derive = (x, ...f) => { run(x, '--no-git', '--graphify', ...f); return run(x, '--no-git', '--status', '--html', ...f); };

  // (a) no record, no flag → the line is added (compatibility)
  const a = arena('versiona-a'); run(a, '--no-git'); withGraph(a); fs.writeFileSync(gi(a), 'x\n');
  const ra = derive(a);
  check('US-21 (a): sem registro e sem flag, acrescenta graphify-out/ e .marvin/.status/', /^graphify-out\/$/m.test(readGi(a)) && /^\.marvin\/\.status\/$/m.test(readGi(a)));
  check('US-21 (a): a saída diz que assumiu `não`', /assumed `não`/.test(ra.stdout));
  cleanup(a);

  // (b) sim, in a project with NO .gitignore: step 8 creates it without the graph line; nothing is added afterwards
  const b = arena('versiona-b'); const rb0 = run(b, '--track=grafo,status'); withGraph(b);
  const giB = readGi(b);
  check('US-21 (b): o passo 8 cria o .gitignore sem graphify-out/', giB !== null && !/graphify-out/.test(giB), String(giB).slice(0, 200));
  const rec = () => fs.readFileSync(path.join(b.proj, '.marvin', 'ferramentas.md'), 'utf8');
  check('US-21: a escolha vai para o ferramentas.md', /^versiona: grafo=sim, status=sim$/m.test(rec()), rb0.stdout.slice(-300));
  const rb = derive(b);   // no flag: reads the record
  check('US-21 (b): --graphify e --status --html deixam o .gitignore byte a byte igual', readGi(b) === giB && !/chose to version/.test(rb.stdout));
  const before = rec(); run(b, '--track=grafo,status');
  check('US-21: repetir a flag não reescreve o registro', rec() === before);
  run(b, '--untrack=grafo');
  check('US-21: --untrack flipa só o item pedido', /^versiona: grafo=não, status=sim$/m.test(rec()));
  // graphify is mandatory (US-59), so the run that records `não` already builds the graph and git-ignores it: that line stays.
  const giU = readGi(b);
  run(b, '--no-git', '--graphify', '--track=grafo');
  check('US-21: a flag vence o registro', readGi(b) === giU && giU.startsWith(giB) && /^versiona: grafo=sim/m.test(rec()));
  cleanup(b);

  // (c) the line is already there and the owner chose sim → warning, nothing removed
  const c = arena('versiona-c'); run(c, '--no-git'); withGraph(c);
  const text = '# meu\ngraphify-out/\n.marvin/.status/\n'; fs.writeFileSync(gi(c), text);
  const rc = derive(c, '--track=grafo,status');
  check('US-21 (c): linha presente com sim → avisa e não remove', readGi(c) === text && /graphify-out\/ is in \.gitignore/.test(run(c, '--no-git', '--graphify').stdout));
  check('US-21 (c): o aviso do .status (writeStatusHtml) aparece sozinho, na saída do --status --html', /\.marvin\/\.status\/ is in \.gitignore but you chose to version it/.test(rc.stdout), rc.stdout.slice(-400));
  // --status --html --track holds for this run only: says so, and records nothing
  const recC = () => fs.readFileSync(path.join(c.proj, '.marvin', 'ferramentas.md'), 'utf8');
  const beforeC = recC(), rs = run(c, '--no-git', '--status', '--html', '--untrack=status');
  check('US-21: --status --html com --track avisa que vale só nesta execução e não grava', /holds for this run only/.test(rs.stdout) && recC() === beforeC, rs.stdout.slice(-300));
  // ferramentas.md without frontmatter: warns, does not record
  fs.writeFileSync(path.join(c.proj, '.marvin', 'ferramentas.md'), '# sem cabeçalho\n');
  const rn = run(c, '--no-git', '--track=grafo');
  check('US-21: ferramentas.md sem frontmatter avisa e não grava', /has no frontmatter/.test(rn.stdout) && !/versiona:/.test(fs.readFileSync(path.join(c.proj, '.marvin', 'ferramentas.md'), 'utf8')), rn.stdout.slice(-300));
  cleanup(c);

  // dry-run in a new project: the template is not on disk yet, so no false "not recorded"
  const e = arena('versiona-e'); const re = run(e, '--dry-run', '--track=grafo');
  check('US-21: dry-run com --track num projeto novo não diz "not recorded"', !/not recorded/.test(re.stdout) && /would record versiona: grafo=sim/.test(re.stdout), re.stdout.slice(-300));
  cleanup(e);

  // invalid arguments abort before ANY write
  const d = arena('versiona-d');
  const r1 = run(d, '--track=banana'), r2 = run(d, '--track=grafo', '--untrack=grafo'), r3 = run(d, '--track'), r4 = run(d, '--track=');
  check('US-21: argumento inválido, conflito, flag sem valor e --track= vazio abortam sem escrever', [r1, r2, r3, r4].every(r => r.status === 1) && files(d.proj).length === 0);
  cleanup(d);
}

// ── US-42. The cost criterion is in the generated text, "omit model to inherit" is gone, and
//     --status notices an agent that inherits the session model — a notice, never a problem.
{
  const a = arena('us42');
  run(a, '--no-git', '--no-questions');
  const rd = (...p) => fs.readFileSync(path.join(a.proj, ...p), 'utf8');
  const crit = /mesmo\s+resultado\s+com\s+o\s+menor\s+gasto/;
  check('US-42: IA.md, CLAUDE.md e README de agentes trazem o critério de custo e o fim do "omita"',
        crit.test(rd('.marvin', 'Contexto', 'IA.md')) && crit.test(rd('CLAUDE.md')) &&
        /herda\s+o\s+modelo\s+da\s+sessão/.test(rd('.claude', 'agents', 'README.md')) && !/Omita model/.test(rd('.claude', 'agents', 'README.md')));
  const ag = path.join(a.proj, '.claude', 'agents');
  const clean = run(a, '--status');
  check('US-42: sem agente, o --status não avisa', !/without model:/.test(clean.stdout));
  fs.writeFileSync(path.join(ag, 'dev.md'), '---\nname: dev\ndescription: x\ntools: Read\n---\ncorpo\n');
  fs.writeFileSync(path.join(ag, 'qa.md'), '---\nname: qa\ndescription: x\nmodel: sonnet\n---\ncorpo\n');
  fs.writeFileSync(path.join(ag, 'tl.md'), '---\nname: tl\ndescription: x\nmodel: inherit\n---\ncorpo\n');
  const w = run(a, '--status');
  check('US-42: --status avisa agente sem model: e com inherit, e não o que declara', /without model:[^\n]*\bdev\b[^\n]*\btl\b/.test(w.stdout) && !/without model:[^\n]*\bqa\b/.test(w.stdout), w.stdout.slice(-500));
  check('US-42: o aviso não muda o código de saída', w.status === clean.status);
  check('US-42: --status --curto não muda', !/without model:/.test(run(a, '--status', '--curto').stdout));
  fs.writeFileSync(path.join(ag, 'dev.md'), '---\nname: dev\nmodel: haiku\n---\n');
  fs.writeFileSync(path.join(ag, 'tl.md'), '---\nname: tl\nmodel: opus\n---\n');
  check('US-42: com model: em todos, não avisa', !/without model:/.test(run(a, '--status').stdout));
  // Base from before 2.8.0: step 10 flags the missing text, once, with desde 2.8.0.
  fs.writeFileSync(path.join(ag, 'README.md'), '# Time\n\nModelo por atividade\n');
  const old = run(a, '--no-git', '--no-questions');
  check('US-42: base antiga sem o texto novo: o passo 10 acusa com desde 2.8.0', /agents\/README\.md — missing[^\n]*desde 2\.8\.0/.test(old.stdout), old.stdout.slice(-500));
  cleanup(a);
}

// ── US-39. The first round only proposes the team: the text is generated, and an old base is flagged.
{
  const a = arena('us39');
  run(a, '--no-git', '--no-questions');
  const rd = (...p) => fs.readFileSync(path.join(a.proj, ...p), 'utf8');
  check('US-39: AGENTS.md e Planejamento/README gerados trazem a regra de proposta na primeira rodada',
        /primeira\s+rodada\s+com\s+a\s+LLM\s+depois\s+de\s+instalar/.test(rd('AGENTS.md')) &&
        /primeira\s+rodada\s+depois\s+de\s+instalar/.test(rd('.marvin', 'Planejamento', 'README.md')));
  fs.writeFileSync(path.join(a.proj, 'AGENTS.md'), '# Projeto\n');
  const old = run(a, '--no-git', '--no-questions');
  check('US-39: base antiga sem o texto novo: o passo 10 acusa com desde 2.9.0', /AGENTS\.md — missing[^\n]*desde 2\.9\.0/.test(old.stdout), old.stdout.slice(-500));
  cleanup(a);
}

// ── US-44. The generic team glossary is born once, at the layout's path, read at triage only.
{
  const a = arena('us44');
  run(a, '--no-git', '--no-questions');
  const eq = path.join(a.proj, '.marvin', 'Contexto', 'Equipe.md');
  const txt = fs.existsSync(eq) ? fs.readFileSync(eq, 'utf8') : '';
  const roles = ['tl', 'po', 'dev-front', 'dev-back', 'qa', 'scout', 'design', 'dba', 'sec', 'infra'];
  check('US-44: Contexto/Equipe.md nasce com uma linha por papel e as colunas "Quando entra" e "O que não faz"',
        roles.every(r => txt.includes('| `' + r + '` |')) && /Quando entra/.test(txt) && /O que não faz/.test(txt));
  check('US-44: o glossário traz modelo e esforço de partida por papel (dev-back no Sonnet, esforço médio)',
        /\| `dev-back` \|[^\n]*\| Sonnet · médio \|/.test(txt) && /sobe só se falhar/.test(txt));
  check('US-29: o glossário põe a sessão principal (coordenador) no Sonnet e o tl por risco, não em toda mudança',
        /\| sessão principal \|[^\n]*\| Sonnet · médio \|/.test(txt) && /\| `tl` \|[^\n]*escreve no disco de alguém/.test(txt));
  check('US-60: o glossário manda procurar primeiro no ECC e instalar só aquele agente/skill, e diz que a sessão abre no Sonnet',
        /Procure primeiro no ECC/.test(txt) && /só aquele/.test(txt) && /só escreva do zero se o ECC não tiver/i.test(txt)
        && !/Catálogo de referência, não instalação/.test(txt) && /sessão principal abre no Sonnet/.test(txt));
  const plan = fs.readFileSync(path.join(a.proj, '.marvin', 'Planejamento', 'README.md'), 'utf8');
  check('US-44: o Planejamento/README gerado não tem a tabela de papéis e linka o glossário da equipe',
        !plan.includes('| `scout` |') && /\[glossário\s+da\s+equipe\]\(\.\.\/Contexto\/Equipe\.md\)/.test(plan));
  const all = files(a.proj).filter(f => !f.startsWith('.git' + path.sep));
  const imported = all.filter(f => /@\S*Equipe\.md/.test(fs.readFileSync(path.join(a.proj, f), 'utf8')));
  check('US-44: nenhum arquivo gerado importa o glossário com @, e ele não cria nada em .claude/agents/',
        imported.length === 0 && !all.some(f => f.includes('Equipe') && f.startsWith('.claude')), imported.join(', '));
  check('US-44: o AGENTS.md gerado aponta o glossário por caminho, não por @',
        /glossário da equipe \(`\.marvin\/Contexto\/Equipe\.md`\)/.test(fs.readFileSync(path.join(a.proj, 'AGENTS.md'), 'utf8')));
  const again = run(a, '--no-git', '--no-questions');
  check('US-44: a segunda rodada numa base nova não imprime o passo 10 (nenhuma marca órfã)', !/10\. Updates/.test(again.stdout), again.stdout.slice(-400));
  // Old base: the glossary is a new file (created); the planning README is the owner's (only flagged, byte-identical).
  fs.rmSync(eq);
  const pr = path.join(a.proj, '.marvin', 'Planejamento', 'README.md');
  const oldPlan = '# Planejamento\n\ndeclaração não prova acesso\ngrafo é opcional\nCódigo tocado\nrefinada\nprimeira rodada depois de instalar\n';
  fs.writeFileSync(pr, oldPlan);
  const old = run(a, '--no-git', '--no-questions');
  check('US-44: base antiga recebe o glossário, só o aviso (desde 3.0.0) no Planejamento/README, que fica byte-idêntico',
        fs.existsSync(eq) && /Planejamento\/README\.md — missing[^\n]*desde 3\.0\.0/.test(old.stdout)
        && fs.readFileSync(pr, 'utf8') === oldPlan, old.stdout.slice(-500));
  cleanup(a);

  const b = arena('us44-antigo');
  fs.mkdirSync(path.join(b.proj, '.marvin', '08_Memoria'), { recursive: true });
  run(b, '--no-git', '--no-questions');
  check('US-44: no layout antigo o glossário nasce na raiz de .marvin/ e Contexto/ não nasce',
        fs.existsSync(path.join(b.proj, '.marvin', 'Equipe.md')) && !fs.existsSync(path.join(b.proj, '.marvin', 'Contexto')));
  cleanup(b);
}

// ── Role without an agent file: the glossary says to pass the model; --status warns about Opus turns.
{
  const a = arena('semarquivo');
  run(a, '--no-git', '--no-questions');
  const eq = path.join(a.proj, '.marvin', 'Contexto', 'Equipe.md');
  check('Equipe.md gerado traz "Papel sem arquivo de agente" com o parâmetro model',
        /\*\*Papel sem arquivo de agente:\*\*[^\n]*`model`[^\n]*herda o modelo da sessão/.test(fs.readFileSync(eq, 'utf8')));
  const oldTxt = '# Glossário da equipe\n\n**Regra do sênior:** começa no degrau mais barato.\n';
  fs.writeFileSync(eq, oldTxt);
  const old = run(a, '--no-git', '--no-questions');
  check('Equipe.md antigo: passo 10 acusa desde 3.2.0 e não reescreve',
        /Equipe\.md — missing[^\n]*desde 3\.2\.0/.test(old.stdout) && fs.readFileSync(eq, 'utf8') === oldTxt, old.stdout.slice(-500));
  const dir = path.dirname(memoryPath(a.lar, a.proj));
  const sd = path.join(dir, 's1', 'subagents'); fs.mkdirSync(sd, { recursive: true });
  const turn = (model) => JSON.stringify({ type: 'assistant', timestamp: '2026-09-11T10:00:00Z', sessionId: 's1', isSidechain: true,
    message: { id: 'msg_g', model, usage: { input_tokens: 10, output_tokens: 100 } } }) + NLQ;
  fs.writeFileSync(path.join(sd, 'agent-g.meta.json'), JSON.stringify({ agentType: 'general-purpose' }));
  fs.writeFileSync(path.join(sd, 'agent-g.jsonl'), turn('claude-opus-5'));
  const opus = run(a, '--status');
  check('--status avisa subagente sem papel no Opus', /1 turno\(s\) de subagente sem papel no Opus \(≈ \$0\.00\)[^\n]*Equipe\.md/.test(opus.stdout), opus.stdout.slice(-500));
  fs.writeFileSync(path.join(sd, 'agent-g.jsonl'), turn('claude-sonnet-5'));
  const son = run(a, '--status');
  check('--status não avisa quando o subagente sem papel está no Sonnet', !/subagente sem papel no Opus/.test(son.stdout) && /general-purpose/.test(son.stdout), son.stdout.slice(-500));
  cleanup(a);
}

// ── US-52. `estado: anotada` is visible: counted in --status, only a number in the hook.
{
  const a = arena('us52');
  run(a, '--no-git', '--no-questions');
  run(a, '--us', 'Novos/P/F/US-01-nota-x');
  const sb = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'P', 'F', 'US-01-nota-x', 'Sobre.md');
  fs.writeFileSync(path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md'), '# Onde paramos\n');   // an anotada is never in the note
  const orig = fs.readFileSync(sb, 'utf8');
  const nLines = (o) => o.stdout.split('\n').filter(l => l.trim()).length;
  fs.writeFileSync(sb, orig.replace('estado: ativa', 'estado: cancelada'));
  const semCurto = nLines(run(a, '--status', '--curto'));
  check('US-52: sem anotada, o --curto não tem a linha nova', !/anotada/.test(run(a, '--status', '--curto').stdout));
  fs.writeFileSync(sb, orig.replace('estado: ativa', 'estado: anotada'));
  const full = run(a, '--status').stdout, curto = run(a, '--status', '--curto');
  check('US-52: a US anotada aparece no --status completo (contagem por epic)', /1 anotada\(s\)/.test(full), full.slice(-500));
  check('US-52: no --curto só o número, numa linha; o nome da US não aparece', /1 anotada\(s\) fora da fila/.test(curto.stdout) && !/nota-x/.test(curto.stdout), curto.stdout);
  check('US-52: com anotada o --curto cresce exatamente uma linha', nLines(curto) === semCurto + 1, nLines(curto) + ' vs ' + semCurto);
  run(a, '--status', '--html');
  const html = fs.readFileSync(path.join(a.proj, '.marvin', '.status', 'index.html'), 'utf8');
  check('US-52: o painel tem o grupo Anotadas com link para a US', /<h3>Anotadas<\/h3><ul><li><a href="[^"]*US-01-nota-x\/Sobre\.md"/.test(html));
  cleanup(a);
}

// ── Ceilings in the hook + pointers to context files (not US).
{
  const a = arena('teto-hook');
  run(a, '--no-git', '--no-questions');
  const normal = run(a, '--status', '--curto').stdout;
  check('teto no hook: base normal não tem a linha do contexto fixo', !/contexto fixo/.test(normal) && !/onde_paramos\.md \d+ KB/.test(normal), normal);
  fs.appendFileSync(path.join(a.proj, 'AGENTS.md'), '\n' + 'x'.repeat(26000) + '\n');
  const big = run(a, '--status', '--curto');
  check('teto no hook: AGENTS.md grande → UMA linha de contexto fixo, sai 0', big.status === 0 && (big.stdout.match(/contexto fixo ~\d+ tk \(teto ~6000\)/g) || []).length === 1, big.stdout);
  fs.writeFileSync(path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md'), '# Onde paramos\n\n' + 'y'.repeat(7 * 1024) + '\n');
  const nota = run(a, '--status', '--curto').stdout;
  check('teto no hook: nota acima de NOTE_CEILING avisa', /onde_paramos\.md \d+ KB — é lista de ponteiros/.test(nota), nota);
  cleanup(a);
}
{
  const a = arena('ponteiro-contexto');
  run(a, '--no-git', '--no-questions');
  fs.mkdirSync(path.join(a.proj, '.marvin', 'Contexto'), { recursive: true });
  fs.writeFileSync(path.join(a.proj, '.marvin', 'Contexto', 'x.md'), '# Canal x\n\nso contexto\n');
  fs.writeFileSync(path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md'), '# Onde paramos\n\n- [canal x](../Contexto/x.md) — referência\n- [sumiu](../Contexto/nao-existe.md)\n');
  const full = run(a, '--status').stdout, curto = run(a, '--status', '--curto').stdout;
  check('ponteiro para contexto: sem ✗ para ele e com a linha agregada', !/✗[^\n]*Canal x/.test(full) && /1 ponteiro\(s\) para contexto \(não US\) na nota: x/.test(full), full);
  check('ponteiro para contexto: alvo inexistente continua erro', /nao-existe\.md/.test(full) && /not found/.test(full));
  check('ponteiro para contexto: o --curto não lista', !/ponteiro\(s\) para contexto/.test(curto), curto);
  cleanup(a);
}

// ── US-59. graphify, ponytail and ecc are mandatory: the ones the machine lacks install themselves, no flag.
// Dry-run honest, failure = warning + exit 0. Hermetic: fake `claude` and `uv` that log every call.
{
  const a = arena('us59');
  run(a, '--no-git', '--no-questions');   // the record is born `sim` for all three; the installs fail (failing fake claude/uv)
  const snap = () => JSON.stringify([files(a.proj), files(a.lar)]);
  const PT = 'claude plugin install ponytail --scope project';
  const before = snap();
  const dry = run(a, '--no-git', '--no-questions', '--dry-run');
  check('US-59: --dry-run (sem flag) lista os installs dos obrigatórios (graphify e o catálogo ECC) e não o do ponytail',
        dry.status === 0 && !/DietrichGebert\/ponytail/.test(dry.stdout) && !new RegExp('run +' + PT).test(dry.stdout)
        && /run +uv tool install graphifyy/.test(dry.stdout) && /run +claude plugin marketplace add affaan-m\/ECC --scope project/.test(dry.stdout), dry.stdout.slice(-700));
  check('US-59: --dry-run não escreve nada', snap() === before);
  // Fake `claude` and `uv` that log each call (a regression must never reach the REAL ones).
  const fake = fs.mkdtempSync(path.join(os.tmpdir(), 'marvin-teste-claude-'));
  const logf = path.join(fake, 'chamadas.log');
  const logging = () => {
    fs.writeFileSync(path.join(fake, 'claude'), '#!/bin/sh\necho "claude $@" >> "' + logf + '"\n', { mode: 0o755 });
    fs.writeFileSync(path.join(fake, 'claude.cmd'), '@echo claude %* >> "' + logf + '"\r\n');
    fs.writeFileSync(path.join(fake, 'uv'), '#!/bin/sh\necho "uv $@" >> "' + logf + '"\n', { mode: 0o755 });
    fs.writeFileSync(path.join(fake, 'uv.cmd'), '@echo uv %* >> "' + logf + '"\r\n');
  };
  logging();
  const calls = () => fs.existsSync(logf) ? fs.readFileSync(logf, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean) : [];
  const comFake = (...flags) => spawnSync(process.execPath, [SCRIPT, '--no-git', '--no-questions', ...flags], {
    cwd: a.proj, encoding: 'utf8', env: { ...hermeticEnv(), HOME: a.lar, USERPROFILE: a.lar, ...pathWith(fake + path.delimiter + NO_GRAPHIFY) },
  });
  const r1 = comFake();
  const c1 = calls();
  check('US-59: sem nenhuma flag o marvin instala o que falta, na ordem (graphify, catálogo ECC), sem ponytail',
        r1.status === 0 && c1.length === 2 && /^uv tool install graphifyy/.test(c1[0]) && /marketplace add affaan-m\/ECC --scope project/.test(c1[1])
        && !c1.some(l => /ponytail/.test(l)), r1.stdout.slice(-500) + JSON.stringify(c1));
  { const k = calls().length; const ri = comFake('--install'); const c2 = calls().slice(k);
    check('US-59: --install continua aceita e faz o mesmo (graphify e ECC; o `não` do ponytail é respeitado)', ri.status === 0 && c2.length === 2 && !c2.some(l => /ponytail/.test(l)), JSON.stringify(c2)); }

  // Missing commands: PATH with an empty directory, so neither `claude` nor `uv` exist (the shell itself is found by absolute path).
  const vazio = fs.mkdtempSync(path.join(os.tmpdir(), 'marvin-teste-vazio-'));
  const semClaude = spawnSync(process.execPath, [SCRIPT, '--no-git', '--no-questions'], {
    cwd: a.proj, encoding: 'utf8', env: { ...hermeticEnv(), HOME: a.lar, USERPROFILE: a.lar, [PATH_KEY]: vazio },
  });
  check('US-59: `claude` e `uv` ausentes do PATH: sai 0, um aviso por install, não aborta',
        semClaude.status === 0 && /graphify: `uv tool install graphifyy` failed/.test(semClaude.stdout) && /ecc: `claude plugin marketplace add affaan-m\/ECC[^\n]*failed/.test(semClaude.stdout),
        semClaude.status + ' ' + semClaude.stdout.slice(-600) + semClaude.stderr);
  fs.rmSync(vazio, { recursive: true, force: true });

  // Everything detected → the next run executes nothing. Detection is simulated inside the hermetic home.
  const n0 = calls().length;
  const plug = path.join(a.lar, '.claude');
  fs.mkdirSync(path.join(plug, 'plugins', 'marketplaces', 'ecc', 'agents'), { recursive: true });
  fs.writeFileSync(path.join(plug, 'plugins', 'installed_plugins.json'), '{"plugins":{"ponytail@x":[{"scope":"user"}]}}\n');
  fs.writeFileSync(path.join(plug, '.ponytail-active'), 'full\n');
  fakeGraphify(fake, 0);   // a graphify that works, ahead of everything; it also resets the claude/uv stubs, so log again
  logging();
  const r3 = comFake();
  check('US-59: com os três detectados, a execução seguinte não roda nenhum exec', r3.status === 0 && calls().length === n0, JSON.stringify(calls().slice(n0)) + r3.stdout.slice(-400));
  fs.rmSync(fake, { recursive: true, force: true });
  cleanup(a);

  // US-71: old `sim` record + plugin absent. Without --install nothing is installed (only the hint); with it, both steps run.
  {
    const u = arena('us71-sim');
    run(u, '--no-git', '--no-questions', '--use=ponytail');   // the record gets `sim` on request
    const fk2 = fs.mkdtempSync(path.join(os.tmpdir(), 'marvin-teste-claude-'));
    const lg = path.join(fk2, 'chamadas.log');
    fs.writeFileSync(path.join(fk2, 'claude'), '#!/bin/sh\necho "claude $@" >> "' + lg + '"\n', { mode: 0o755 });
    fs.writeFileSync(path.join(fk2, 'claude.cmd'), '@echo claude %* >> "' + lg + '"\r\n');
    fs.writeFileSync(path.join(fk2, 'uv'), '#!/bin/sh\necho "uv $@" >> "' + lg + '"\n', { mode: 0o755 });
    fs.writeFileSync(path.join(fk2, 'uv.cmd'), '@echo uv %* >> "' + lg + '"\r\n');
    const ct = () => fs.existsSync(lg) ? fs.readFileSync(lg, 'utf8').split(/\r?\n/).map(l => l.trim()).filter(Boolean) : [];
    const go = (...fl) => spawnSync(process.execPath, [SCRIPT, '--no-git', '--no-questions', ...fl], {
      cwd: u.proj, encoding: 'utf8', env: { ...hermeticEnv(), HOME: u.lar, USERPROFILE: u.lar, ...pathWith(fk2 + path.delimiter + NO_GRAPHIFY) },
    });
    const g1 = go();
    check('US-71: registro `sim` antigo + plugin ausente, sem --install: nenhum `claude plugin install ponytail` e a dica aparece',
          g1.status === 0 && !ct().some(l => /ponytail/.test(l)) && /ponytail not found/.test(g1.stdout) && /claude plugin install ponytail/.test(g1.stdout), g1.stdout.slice(-500) + JSON.stringify(ct()));
    const antes = ct().length;
    const g2 = go('--install');
    const novos = ct().slice(antes).filter(l => /ponytail/.test(l));
    check('US-71: registro `sim` + plugin ausente, com --install: os dois passos (marketplace add e plugin install)',
          g2.status === 0 && novos.length === 2 && /marketplace add DietrichGebert\/ponytail/.test(novos[0]) && /plugin install ponytail --scope project/.test(novos[1]), g2.stdout.slice(-500) + JSON.stringify(novos));
    fs.rmSync(fk2, { recursive: true, force: true });
    cleanup(u);

    const v = arena('us71-nao');
    const rv1 = run(v, '--no-git', '--no-questions');
    const rv2 = run(v, '--no-git', '--no-questions');
    check('US-71: registro `não` não imprime MANDATORY (nem na primeira rodada, nem na seguinte)',
          /^\| ponytail \| não \|/m.test(fs.readFileSync(path.join(v.proj, '.marvin', 'ferramentas.md'), 'utf8'))
          && !/MANDATORY/.test(rv1.stdout.split('\n').filter(l => /ponytail/i.test(l)).join('\n'))
          && !/MANDATORY/.test(rv2.stdout.split('\n').filter(l => /ponytail/i.test(l)).join('\n')), rv1.stdout.slice(-400) + rv2.stdout.slice(-400));
    cleanup(v);
  }

  // The plugin CLI creates .claude/settings.json: the install must run AFTER marvin's SessionStart hook is written.
  const b = arena('us59-hook');
  const fk = fs.mkdtempSync(path.join(os.tmpdir(), 'marvin-teste-claude-'));
  fs.writeFileSync(path.join(fk, 'claude'), '#!/bin/sh\n[ -f .claude/settings.json ] || { mkdir -p .claude; echo \'{"x":1}\' > .claude/settings.json; }\n', { mode: 0o755 });
  fs.writeFileSync(path.join(fk, 'claude.cmd'), '@if not exist .claude\\settings.json (mkdir .claude 2>nul & echo {"x":1}> .claude\\settings.json)\r\n');
  const rh = spawnSync(process.execPath, [SCRIPT, '--no-git', '--no-questions'], {
    cwd: b.proj, encoding: 'utf8', env: { ...hermeticEnv(), HOME: b.lar, USERPROFILE: b.lar, ...pathWith(fk + path.delimiter + NO_GRAPHIFY) },
  });
  let cfg = ''; try { cfg = fs.readFileSync(path.join(b.proj, '.claude', 'settings.json'), 'utf8'); } catch {}
  check('US-59: projeto novo: o settings.json final tem o hook SessionStart do marvin (o install do plugin não o atropela)',
        rh.status === 0 && /SessionStart/.test(cfg) && /--status --curto/.test(cfg), cfg + rh.stdout.slice(-500));
  fs.rmSync(fk, { recursive: true, force: true });
  cleanup(b);
}

// ── US-60. ECC is the source of the team: ONLY the agents/skills the project uses are copied from the catalog
// clone, with the cost matrix on top, and never what is already there. The ECC installer is NOT used: it brings
// the whole module (measured: 67 agents, 94 commands, 122 rules, 116 skills for one `--with`). Hermetic: a fake
// catalog whose `scripts/install-apply.js` leaves a marker if anyone runs it, plus commands/rules/hooks that must not arrive.
{
  const agent = (name, model, desc) => '---\nname: ' + name + '\ndescription: ' + desc + '\ntools: Read, Grep, Glob, Bash\nmodel: ' + model + '\n---\n\n# ' + name + '\n';
  const catalog = (marker) => ({
    'agents/code-reviewer.md': agent('code-reviewer', 'opus', 'Expert code review specialist. Proactively reviews code. Use immediately after writing code. MUST BE USED for all code changes.'),
    'agents/tdd-guide.md': agent('tdd-guide', 'opus', 'TDD specialist. Use PROACTIVELY when writing new features. Ensures 80%+ test coverage.'),
    'agents/typescript-reviewer.md': agent('typescript-reviewer', 'sonnet', 'TypeScript reviewer. Use for all TypeScript changes. MUST BE USED for TypeScript projects.'),
    'agents/build-error-resolver.md': agent('build-error-resolver', 'sonnet', 'Build error specialist. Use for all build failures. MUST BE USED for broken builds. Use PROACTIVELY when build fails.'),
    'agents/python-reviewer.md': agent('python-reviewer', 'sonnet', 'Python reviewer. MUST BE USED for Python projects.'),
    'agents/planner.md': agent('planner', 'opus', 'Planning. Use PROACTIVELY. Automatically activated for planning tasks.'),
    'skills/python-patterns/SKILL.md': '---\nname: python-patterns\ndescription: Python idioms\n---\n',
    'skills/python-patterns/ref/extra.md': 'extra\n',
    'commands/plan.md': 'a command that must not arrive\n',
    'rules/common.md': 'an always-loaded rule that must not arrive\n',
    'hooks/hooks.json': '{"hooks":{}}\n',
    'scripts/install-apply.js': 'require("fs").writeFileSync(' + JSON.stringify(marker) + ', process.argv.slice(2).join(" "));\n',
  });
  const rd = (x, ...p) => fs.readFileSync(path.join(x.proj, ...p), 'utf8');
  const has = (x, id) => fs.existsSync(path.join(x.proj, '.claude', 'agents', id + '.md'));

  // a TypeScript project
  const a = arena('us60-ts');
  fs.writeFileSync(path.join(a.proj, 'tsconfig.json'), '{}\n');
  fs.writeFileSync(path.join(a.proj, 'package.json'), '{"name":"cobaia","scripts":{"build":"tsc"}}\n');   // scripts.build is what brings the build-resolver (US-69)
  const marker = path.join(a.base, 'install-apply-invocado.txt');
  equipped(a, catalog(marker));
  const r = run(a, '--no-git', '--no-questions');
  check('US-60: projeto TS com scripts.build recebe tdd-guide e build-error-resolver, e só eles (US-69: sem code-reviewer nem typescript-reviewer)',
        r.status === 0 && ['tdd-guide', 'build-error-resolver'].every(id => has(a, id)) && !has(a, 'code-reviewer') && !has(a, 'typescript-reviewer') && !has(a, 'python-reviewer') && !has(a, 'planner'), r.stdout.slice(-600));
  const rec = rd(a, '.marvin', 'ferramentas.md');
  check('US-60: o registro ganha `| ecc | sim | componentes: … |` com os componentes escolhidos',
        /^\| ecc \| sim \| componentes: agent:tdd-guide, lang:typescript /m.test(rec), rec.slice(-500));
  const cr = rd(a, '.claude', 'agents', 'build-error-resolver.md');
  check('US-60: o agente instalado sai com model: sonnet, effort: medium e sem "MUST BE USED"/"Proactively"/"Use immediately"',
        /^model: sonnet$/m.test(cr) && !/^model: opus/m.test(cr) && /^effort: medium$/m.test(cr) && !/MUST BE USED|proactively|use immediately/i.test(cr)
        && /^description: Build error specialist\. Chame quando a linha do Time indicar este papel\.$/m.test(cr), cr);
  check('US-60: o corpo do agente fica como veio', /\n# build-error-resolver\n/.test(cr) && /^tools: Read, Grep, Glob, Bash$/m.test(cr));
  const tdd = rd(a, '.claude', 'agents', 'tdd-guide.md');
  check('US-60: tdd-guide também (opus vira sonnet · medium; a descrição fica só com a 1ª frase — o resto é gatilho)',
        /^model: sonnet$/m.test(tdd) && /^effort: medium$/m.test(tdd) && !/PROACTIVELY|Ensures 80%/.test(tdd), tdd);
  check('3.4.0: "Use for all …", "MUST BE USED …" e qualquer frase de gatilho depois da 1ª saem (mapeado no catálogo inteiro)',
        !/Use for all|build failures|broken builds/.test(cr) && /^description: Build error specialist\. Chame quando a linha do Time indicar este papel\.$/m.test(cr), cr);
  const outsiders = ['commands/plan.md', 'rules/common.md', 'hooks/hooks.json'].filter(p => fs.existsSync(path.join(a.proj, '.claude', ...p.split('/'))));
  const hookKeys = Object.keys(JSON.parse(rd(a, '.claude', 'settings.json')).hooks || {});
  check('US-60: nenhum comando, regra ou hook do ECC chega ao projeto; o instalador do ECC nunca é chamado',
        outsiders.length === 0 && hookKeys.join() === 'SessionStart' && !fs.existsSync(marker), outsiders.join(', ') + ' ' + hookKeys);
  const treeAgents = () => JSON.stringify(fs.readdirSync(path.join(a.proj, '.claude', 'agents')).sort().map(f => [f, rd(a, '.claude', 'agents', f)]));
  const t1 = treeAgents();
  const again = run(a, '--no-git', '--no-questions').stdout;
  check('US-60: rodar de novo não duplica nem reescreve nada', treeAgents() === t1);
  check('US-97: o agente recém-instalado do ECC traz a Devolução, então o passo 10 não o avisa',
        !/this ECC agent copy lacks it/.test(again), again.slice(-400));
  const count = (s, re) => (s.match(re) || []).length;
  check('US-96: o agente novo do ECC traz a Devolução e o Escopo mínimo, uma vez cada, no fim do corpo',
        [tdd, cr].every(s => count(s, /^## Devolução: etapa mais difícil que o Time previu$/gm) === 1 && count(s, /^## Escopo mínimo$/gm) === 1
          && s.indexOf('\n# ') < s.indexOf('## Devolução') && s.indexOf('## Devolução') < s.indexOf('## Escopo mínimo')
          && s.includes('**Nunca corte caso de borda que o *Pronto quando* lista ou que a idempotência exige.**')
          && s.endsWith('Antes de dar por pronto, releia o *Pronto quando* item a item.\n') && !/ecc fora:|--pausar|Marvin/.test(s.slice(s.indexOf('## Devolução')))), tdd);
  const tdd2 = rd(a, '.claude', 'agents', 'tdd-guide.md');
  check('US-96: segunda rodada não repete os blocos (mesma contagem, arquivo idêntico)',
        tdd2 === tdd && count(tdd2, /etapa mais difícil que o Time previu/g) === 2 && count(tdd2, /## Escopo mínimo/g) === 1, tdd2);
  check('US-126: o agente novo do ECC traz a regra de depuração no Escopo mínimo, uma vez só, e o passo 10 não o avisa',
        [tdd, cr].every(s => /Ao depurar: reproduza a falha, ache a causa, corrija na origem \(não no sintoma\) e deixe um teste\./.test(s)
          && count(s, /reproduza\s+a\s+falha/g) === 1)
        && tdd2 === tdd && count(tdd2, /reproduza\s+a\s+falha/g) === 1
        && !/debugging rule/.test(again), tdd);
  check('US-121: o agente novo do ECC traz a linha "passou do pedido" no Escopo mínimo, uma vez só, e o passo 10 não o avisa',
        [tdd, cr].every(s => /Ao entregar, liste o que passou do pedido e por quê; legado só se o dono mandar\./.test(s)
          && count(s, /passou\s+do\s+pedido/g) === 1)
        && tdd2 === tdd && count(tdd2, /passou\s+do\s+pedido/g) === 1
        && !/passou do pedido/.test(again), tdd);
  cleanup(a);

  // US-96: the end of line of the catalog file is kept, and a text that already carries a block does not get it again
  const e = arena('us96-crlf');
  fs.writeFileSync(path.join(e.proj, 'tsconfig.json'), '{}\n');
  equipped(e, { 'agents/tdd-guide.md': agent('tdd-guide', 'opus', 'TDD.').replace(/\n/g, '\r\n') + '\r\n## Escopo mínimo\r\n\r\nO do autor.\r\n' });
  run(e, '--no-git', '--no-questions');
  const crlf = rd(e, '.claude', 'agents', 'tdd-guide.md');
  check('US-96: o fim de linha CRLF fica, e o bloco que o agente já trazia não é duplicado',
        !/(^|[^\r])\n/.test(crlf) && count(crlf, /^## Escopo mínimo\r$/gm) === 1 && /O do autor\./.test(crlf) && count(crlf, /^## Devolução: etapa mais difícil/gm) === 1, JSON.stringify(crlf.slice(-500)));
  cleanup(e);

  // an agent that already existed is the human's
  const d = arena('us60-existente');
  fs.writeFileSync(path.join(d.proj, 'tsconfig.json'), '{}\n');
  equipped(d, catalog(path.join(d.base, 'm.txt')));
  fs.mkdirSync(path.join(d.proj, '.claude', 'agents'), { recursive: true });
  const mine = agent('tdd-guide', 'opus', 'O meu guia. MUST BE USED nas minhas regras.');
  fs.writeFileSync(path.join(d.proj, '.claude', 'agents', 'tdd-guide.md'), mine);
  const rdx = run(d, '--no-git', '--no-questions');
  check('US-60: agente que já existia não é tocado (continua opus e com a frase dele)',
        rd(d, '.claude', 'agents', 'tdd-guide.md') === mine && /tdd-guide\.md already exists/.test(rdx.stdout), rdx.stdout.slice(-500));
  check('US-96: o agente que já existia também não ganha a Devolução nem o Escopo mínimo', !/Devolução|Escopo mínimo/.test(rd(d, '.claude', 'agents', 'tdd-guide.md')));
  cleanup(d);

  // US-97/126/121: step 10 warns about an ECC copy without Devolução, debugging or "passou do pedido" (pure read); hand-written agents are the human's
  const u = arena('us97-aviso');
  const ag = (name, extra, body) => '---\nname: ' + name + '\ndescription: x\nmodel: sonnet\n' + extra + '---\n\n# ' + name + '\n' + body;
  const devol = '\n## Devolução: etapa mais difícil que o Time previu\n\nPare e devolva.\n';
  const regras = '\n## Escopo mínimo\n\nAo depurar: reproduza a falha, ache a causa, corrija na origem (não no sintoma) e deixe um teste.\nAo entregar, liste o que passou do pedido e por quê; legado só se o dono mandar.\n';
  fs.mkdirSync(path.join(u.proj, '.claude', 'agents'), { recursive: true });
  const wr = (n, s) => fs.writeFileSync(path.join(u.proj, '.claude', 'agents', n + '.md'), s);
  wr('ecc-sem', ag('ecc-sem', '# origem: ECC (MIT)\n', ''));
  wr('ecc-com', ag('ecc-com', '# origem: ECC (MIT)\n', devol + regras));
  wr('ecc-velho', ag('ecc-velho', '# origem: ECC (MIT)\n', devol));
  wr('mao-sem', ag('mao-sem', '', ''));
  const snapU = () => JSON.stringify(['ecc-sem', 'ecc-com', 'ecc-velho', 'mao-sem'].map(n => rd(u, '.claude', 'agents', n + '.md')));
  const bu = snapU();
  const ru = run(u, '--no-git', '--no-questions');
  check('US-97: agente copiado do ECC sem a Devolução: o passo 10 cita o arquivo, com desde 3.4.4, e não o reescreve',
        ru.status === 0 && /agents\/ecc-sem\.md — missing[^\n]*Devolução[^\n]*\(desde 3\.4\.4\)/.test(ru.stdout) && snapU() === bu, ru.stdout.slice(-700));
  check('US-97: o mesmo agente com a Devolução não gera aviso',
        !/agents\/ecc-com\.md — missing/.test(ru.stdout), ru.stdout.slice(-700));
  check('US-97: agente escrito à mão (sem `# origem: ECC`) e sem a Devolução não gera aviso',
        !/agents\/mao-sem\.md — missing/.test(ru.stdout), ru.stdout.slice(-700));
  check('US-126: cópia ECC sem regra de depuração: o passo 10 avisa com desde 3.4.6 e diz como receber, sem reescrever; com a regra ou à mão não avisa',
        /agents\/ecc-velho\.md — missing[^\n]*debugging rule: add to its[^\n]*Ao depurar: reproduza a falha[^\n]*\(desde 3\.4\.6\)/.test(ru.stdout)
        && !/agents\/ecc-com\.md — missing[^\n]*debugging rule/.test(ru.stdout)
        && !/agents\/mao-sem\.md — missing/.test(ru.stdout)
        && snapU() === bu, ru.stdout.slice(-900));
  check('US-121: cópia ECC sem "passou do pedido": o passo 10 avisa com desde 3.4.6, sem reescrever; com a linha ou à mão não avisa',
        /agents\/ecc-velho\.md — missing[^\n]*passou do pedido[^\n]*\(desde 3\.4\.6\)/.test(ru.stdout)
        && !/agents\/ecc-com\.md — missing[^\n]*passou do pedido/.test(ru.stdout)
        && !/agents\/mao-sem\.md — missing/.test(ru.stdout)
        && snapU() === bu, ru.stdout.slice(-900));
  cleanup(u);

  // skills are copied whole (the folder), and only the ones the stack asks for
  const p = arena('us60-py');
  fs.rmSync(path.join(p.proj, 'package.json'));   // the arena's Node marker would also bring the TypeScript pair
  fs.writeFileSync(path.join(p.proj, 'requirements.txt'), 'flask\n');
  equipped(p, catalog(path.join(p.base, 'm.txt')));
  run(p, '--no-git', '--no-questions');
  check('US-60: projeto Python recebe a skill python-patterns inteira (com subpasta); o python-reviewer saiu na US-69',
        !has(p, 'python-reviewer') && fs.existsSync(path.join(p.proj, '.claude', 'skills', 'python-patterns', 'ref', 'extra.md')) && !has(p, 'typescript-reviewer'));
  cleanup(p);

  // dry-run: the plan lists the copies and writes nothing
  const f = arena('us60-dry');
  fs.writeFileSync(path.join(f.proj, 'tsconfig.json'), '{}\n');
  equipped(f, catalog(path.join(f.base, 'm.txt')));
  const snapF = () => JSON.stringify([files(f.proj), files(f.lar).filter(x => !x.includes('marketplaces'))]);
  const bf = snapF();
  const df = run(f, '--no-git', '--no-questions', '--dry-run');
  check('US-60: --dry-run lista os agentes que viriam e não escreve nada',
        df.status === 0 && /create file +\.claude[\\/]agents[\\/]tdd-guide\.md/.test(df.stdout) && snapF() === bf && !fs.existsSync(path.join(f.proj, '.claude')), df.stdout.slice(-700));
  cleanup(f);

  // the catalog is missing and cannot be installed: a warning, not an abort, and nothing invented
  const g = arena('us60-sem-catalogo');
  const rg = run(g, '--no-git', '--no-questions');
  check('US-60: sem catálogo (e o install falhando) avisa, sai 0 e não cria agente nenhum',
        rg.status === 0 && /ecc: catalog not found/.test(rg.stdout) && !has(g, 'tdd-guide'), rg.stdout.slice(-500));
  cleanup(g);

  // capabilities follow what the project has
  const h = arena('us60-cap');
  fs.mkdirSync(path.join(h.proj, 'migrations'), { recursive: true });
  fs.writeFileSync(path.join(h.proj, 'package.json'), JSON.stringify({ dependencies: { jsonwebtoken: '9' } }));
  equipped(h, { ...catalog(path.join(h.base, 'm.txt')), 'agents/database-reviewer.md': agent('database-reviewer', 'sonnet', 'DB.'), 'agents/security-reviewer.md': agent('security-reviewer', 'sonnet', 'Sec. Use PROACTIVELY.') });
  run(h, '--no-git', '--no-questions');
  check('US-60: migrations/ traz o database-reviewer e jsonwebtoken traz o security-reviewer',
        has(h, 'database-reviewer') && has(h, 'security-reviewer') && /capability:database, capability:security/.test(rd(h, '.marvin', 'ferramentas.md')));
  cleanup(h);
}

// ── US-69. The triage calls ECC agents when the stage matches; ECC_PLAN stops installing what the stack does not ask for;
// `ecc fora: <id>` in ferramentas.md is the human's exclusion list (never recopied, never "missing").
{
  const agent = (name) => '---\nname: ' + name + '\ndescription: ' + name + ' agent.\ntools: Read, Grep, Glob, Bash\nmodel: sonnet\n---\n\n# ' + name + '\n';
  const ids = ['tdd-guide', 'code-reviewer', 'typescript-reviewer', 'build-error-resolver', 'python-reviewer', 'security-reviewer', 'database-reviewer'];
  const catalog = () => Object.fromEntries(ids.map(id => ['agents/' + id + '.md', agent(id)]));
  const has = (x, id) => fs.existsSync(path.join(x.proj, '.claude', 'agents', id + '.md'));
  const rd = (x, ...p) => fs.readFileSync(path.join(x.proj, ...p), 'utf8');
  const node = (name, pkg) => {
    const x = arena(name);
    fs.writeFileSync(path.join(x.proj, 'package.json'), JSON.stringify(pkg));
    return equipped(x, catalog());
  };

  // 1. plain Node
  const a = node('us69-puro', { name: 'cobaia' });
  const ra = run(a, '--no-git', '--no-questions');
  check('US-69: Node puro (sem typescript, sem scripts.build) recebe tdd-guide e NÃO recebe code-reviewer, typescript-reviewer nem build-error-resolver',
        ra.status === 0 && has(a, 'tdd-guide') && !has(a, 'code-reviewer') && !has(a, 'typescript-reviewer') && !has(a, 'build-error-resolver'),
        ['tdd-guide', 'code-reviewer', 'typescript-reviewer', 'build-error-resolver'].map(i => i + '=' + has(a, i)).join(' '));

  // 2. scripts.build vs a dependency named "build"
  const b = node('us69-build', { name: 'cobaia', scripts: { build: 'tsc' } });
  run(b, '--no-git', '--no-questions');
  check('US-69: Node com scripts.build recebe build-error-resolver', has(b, 'build-error-resolver'));
  const b2 = node('us69-build-dep', { name: 'cobaia', dependencies: { build: '1.0.0' } });
  run(b2, '--no-git', '--no-questions');
  check('US-69: "build" só como dependência não traz build-error-resolver (o critério é scripts.build)', !has(b2, 'build-error-resolver'));
  cleanup(b); cleanup(b2);

  // 3. Python
  const p = arena('us69-py');
  fs.rmSync(path.join(p.proj, 'package.json'));
  fs.writeFileSync(path.join(p.proj, 'requirements.txt'), 'flask\n');
  equipped(p, catalog());
  run(p, '--no-git', '--no-questions');
  check('US-69: projeto Python não recebe python-reviewer (não há etapa de revisão de linguagem)', !has(p, 'python-reviewer') && !has(p, 'code-reviewer'));
  cleanup(p);

  // 4. `ecc fora:`
  const ferr = path.join(a.proj, '.marvin', 'ferramentas.md');
  fs.rmSync(path.join(a.proj, '.claude', 'agents', 'tdd-guide.md'));
  fs.appendFileSync(ferr, '\necc fora: tdd-guide\n');
  const r4 = run(a, '--no-git', '--no-questions');
  check('US-69: `ecc fora: tdd-guide` — a 2ª rodada não recopia o agente', r4.status === 0 && !has(a, 'tdd-guide'), r4.stdout.slice(-400));
  const st = run(a, '--status', '--curto').stdout + run(a, '--status').stdout + run(a, '--check').stdout;
  check('US-69: id em `ecc fora:` não aparece como "agente do ECC faltando" no --status/--check', !/agentes? do ECC faltando/.test(st), st.slice(-500));

  // 4b. the line formatted as the templates show it (backticks, list item) excludes just the same
  for (const [nome, linha] of [['em crase', '`ecc fora: tdd-guide`'], ['com crase nos ids', 'ecc fora: `tdd-guide`, `outro`'], ['item de lista', '- ecc fora: tdd-guide']]) {
    const x = node('us69-fora', { name: 'cobaia' });
    run(x, '--no-git', '--no-questions');
    fs.rmSync(path.join(x.proj, '.claude', 'agents', 'tdd-guide.md'));
    fs.appendFileSync(path.join(x.proj, '.marvin', 'ferramentas.md'), '\n' + linha + '\n');
    const rx = run(x, '--no-git', '--no-questions');
    check('US-69: `ecc fora:` ' + nome + ' também exclui (não recopia)', rx.status === 0 && !has(x, 'tdd-guide'), rx.stdout.slice(-300));
    cleanup(x);
  }

  // 5. a second run with nothing to change writes nothing
  const snap = () => JSON.stringify(files(a.proj).map(f => [f, fs.statSync(path.join(a.proj, f)).mtimeMs]));
  const before = snap();
  run(a, '--no-git', '--no-questions');
  const dry = run(a, '--no-git', '--no-questions', '--dry-run');
  check('US-69: 2ª rodada sem mudança não escreve nada (--dry-run: nothing to do)', snap() === before && /nothing to do/.test(dry.stdout), dry.stdout.slice(-400));
  cleanup(a);

  // 6. the generic rule lands in the three generated templates
  const t = equipped(arena('us69-tpl'));
  run(t, '--no-git', '--no-questions');
  for (const rel of [['.marvin', 'Contexto', 'Equipe.md'], ['.claude', 'commands', 'refinar.md'], ['.claude', 'commands', 'us.md']]) {
    const txt = fs.existsSync(path.join(t.proj, ...rel)) ? rd(t, ...rel) : '';
    check('US-69: ' + rel.join('/') + ' traz a regra "etapa casa com o verbo" e o `ecc fora:`',
          /etapa\s+casa\s+com\s+o\s+verbo/.test(txt) && /ecc fora:/.test(txt), txt ? '' : 'arquivo ausente');
  }

  // 7. the ecc scope in the generated registry no longer claims "reference only"
  check('US-69: o alcance do `ecc` no ferramentas.md não diz "Catálogo de referência, não instalação"',
        !/Catálogo de referência, não instalação/.test(rd(t, '.marvin', 'ferramentas.md')) && /\| ecc \|/.test(rd(t, '.marvin', 'ferramentas.md')));
  cleanup(t);
}

// ── US-63. A skill cited as `/<id>` in CLAUDE.md/AGENTS.md/.claude/commands comes from the ECC catalog when the project lacks it.
{
  const skillDir = (x, id) => path.join(x.proj, '.claude', 'skills', id);
  const x = equipped(arena('us63'), { 'skills/council/SKILL.md': '---\nname: council\ndescription: council.\n---\n# council\n', 'skills/council/extra/nota.md': 'x\n' });
  run(x, '--no-git', '--no-questions');
  const claude = path.join(x.proj, 'CLAUDE.md');
  fs.appendFileSync(claude, '\nPara decidir, use `/council`; fluxo: `/retomar`; sem catálogo: `/fantasma`.\n');

  // --check names both citations (and not /retomar), exit != 0
  const ck = run(x, '--check');
  check('US-63: --check nomeia `/council` (ECC tem) e `/fantasma` (ECC não tem), não `/retomar`, e sai != 0',
        ck.status === 0 && /`\/council` citado no CLAUDE\.md, ausente[^\n]*o ECC tem: rode `marvin`/.test(ck.stdout + ck.stderr)
        && /`\/fantasma` citado no CLAUDE\.md[^\n]*o ECC não tem/.test(ck.stdout + ck.stderr) && !/`\/retomar` citado/.test(ck.stdout + ck.stderr),
        (ck.stdout + ck.stderr).slice(-600));

  const dry = run(x, '--no-git', '--no-questions', '--dry-run');
  check('US-63: --dry-run não copia a skill citada', dry.status === 0 && !fs.existsSync(skillDir(x, 'council')), dry.stdout.slice(-300));

  const r = run(x, '--no-git', '--no-questions');
  const out = r.stdout + r.stderr;
  check('US-63: a skill citada que o ECC tem é copiada inteira (com subpasta)',
        r.status === 0 && fs.existsSync(path.join(skillDir(x, 'council'), 'SKILL.md')) && fs.existsSync(path.join(skillDir(x, 'council'), 'extra', 'nota.md')), out.slice(-400));
  check('US-63: citação sem catálogo avisa pelo nome e não cria arquivo; `/retomar` não avisa',
        /`\/fantasma` cited/.test(out) && !fs.existsSync(skillDir(x, 'fantasma')) && !/`\/retomar` cited/.test(out), out.slice(-500));
  check('US-63: depois da cópia o --check só reclama da que o ECC não tem', !/`\/council` citado/.test(run(x, '--check').stdout));

  const snap = () => JSON.stringify(files(x.proj).map(f => [f, fs.statSync(path.join(x.proj, f)).mtimeMs]));
  const before = snap();
  run(x, '--no-git', '--no-questions');
  check('US-63: 2ª rodada não muda nada', snap() === before);

  // `ecc fora:` keeps the cited id out
  fs.rmSync(skillDir(x, 'council'), { recursive: true });
  fs.appendFileSync(path.join(x.proj, '.marvin', 'ferramentas.md'), '\necc fora: council\n');
  run(x, '--no-git', '--no-questions');
  check('US-63: id em `ecc fora:` não volta pela citação', !fs.existsSync(skillDir(x, 'council')));
  cleanup(x);

  // the generated glossary carries the trigger
  const t = equipped(arena('us63-tpl'));
  run(t, '--no-git', '--no-questions');
  const eq = fs.readFileSync(path.join(t.proj, '.marvin', 'Contexto', 'Equipe.md'), 'utf8');
  check('US-63: Equipe.md traz o gatilho `Unknown skill /x` com caminho `~/`, sem caminho absoluto',
        /Unknown\s+skill\s+\/x/.test(eq) && /cp -r ~\/\.claude\/plugins\/marketplaces\/ecc\/skills\/x/.test(eq) && !eq.includes(t.lar));
  cleanup(t);
}

// ── US-61. The main session opens on Sonnet:`.claude/settings.json` gets "model": "sonnet" when it has none.
{
  const setOf = (x) => path.join(x.proj, '.claude', 'settings.json');
  const n = arena('us61-novo');
  run(n, '--no-git', '--no-questions');
  const cfgN = JSON.parse(fs.readFileSync(setOf(n), 'utf8'));
  check('US-61: settings.json novo nasce com "model": "sonnet" e o hook', cfgN.model === 'sonnet' && !!cfgN.hooks?.SessionStart);
  cleanup(n);

  const s = arena('us61-sem-model');
  fs.mkdirSync(path.join(s.proj, '.claude'), { recursive: true });
  fs.writeFileSync(setOf(s), '{"permissions":{"allow":["Bash(ls)"]}}\n');
  run(s, '--no-git', '--no-questions');
  const cfgS = JSON.parse(fs.readFileSync(setOf(s), 'utf8'));
  check('US-61: settings.json existente sem `model` ganha a chave e mantém o resto', cfgS.model === 'sonnet' && cfgS.permissions.allow[0] === 'Bash(ls)');
  const bytes = fs.readFileSync(setOf(s), 'utf8');
  run(s, '--no-git', '--no-questions');
  check('US-61: rodar de novo não reescreve', fs.readFileSync(setOf(s), 'utf8') === bytes);
  cleanup(s);

  const m = arena('us61-com-model');
  fs.mkdirSync(path.join(m.proj, '.claude'), { recursive: true });
  const own = '{\n    "model": "opus",\n    "permissions": {}\n}\n';
  fs.writeFileSync(setOf(m), own);
  run(m, '--no-git', '--no-questions');
  check('US-61: settings.json com `model` definido não é alterado (escolha do dono)', fs.readFileSync(setOf(m), 'utf8') === own);
  cleanup(m);

  const i = arena('us61-invalido');
  fs.mkdirSync(path.join(i.proj, '.claude'), { recursive: true });
  fs.writeFileSync(setOf(i), '{not json');
  const ri = run(i, '--no-git', '--no-questions');
  check('US-61: JSON inválido: avisa e não toca no arquivo', ri.status === 0 && fs.readFileSync(setOf(i), 'utf8') === '{not json' && /not a valid JSON object/.test(ri.stdout), ri.stdout.slice(-400));
  cleanup(i);

  const dr = arena('us61-dry');
  fs.mkdirSync(path.join(dr.proj, '.claude'), { recursive: true });
  fs.writeFileSync(setOf(dr), '{"a":1}\n');
  run(dr, '--no-git', '--no-questions', '--dry-run');
  check('US-61: --dry-run não escreve o model', fs.readFileSync(setOf(dr), 'utf8') === '{"a":1}\n');
  cleanup(dr);
}

// ── US-55. Ponytail detection honors the entry scope (hermetic: plants installed_plugins.json in the arena home).
{
  const plant = (x, json) => {
    fs.mkdirSync(path.join(x.lar, '.claude', 'plugins'), { recursive: true });
    fs.writeFileSync(path.join(x.lar, '.claude', 'plugins', 'installed_plugins.json'), typeof json === 'string' ? json : JSON.stringify(json));
  };
  const mine = (x) => fs.realpathSync(x.proj);
  const entry = (scope, projectPath) => ({ plugins: { 'ponytail@ponytail': [{ scope, projectPath }] } });
  const state = (x) => run(x, '--no-git', '--no-questions').stdout;

  const a = arena('us55-proj');
  plant(a, entry('project', mine(a)));
  check('US-55: entrada `project` com o projectPath deste projeto conta como instalado', /ponytail is installed but NOT active/.test(state(a)) && !/user scope/.test(state(a)));
  cleanup(a);

  const l = arena('us55-local');
  plant(l, entry('local', process.platform === 'win32' ? mine(l).toUpperCase() : mine(l)));
  check('US-55: `local` conta, e no Windows a comparação ignora maiúsculas', /ponytail is installed but NOT active/.test(state(l)));
  cleanup(l);

  const u = arena('us55-user');
  plant(u, { plugins: { 'ponytail@ponytail': [{ scope: 'user' }] } });
  check('US-55: escopo de usuário conta e a mensagem diz que é global', /ponytail is installed[^\n]*user scope \(global/.test(state(u)));
  run(u, '--no-git', '--no-questions', '--use=ponytail');
  const again = state(u);
  check('US-55: com o registro já em `sim`, o escopo de usuário segue avisado como global (e nada é instalado)',
        /ponytail installed[^\n]*user scope \(global/.test(again) && !/run +claude plugin/.test(again), again.slice(-400));
  cleanup(u);

  const o = arena('us55-outro');
  plant(o, entry('project', path.join(path.dirname(mine(o)), 'outro-projeto')));
  const ro = state(o);
  check('US-55: só entrada de outro projeto = não instalado (registra `não`, opcional, e ensina a instalar)',
        /ponytail not found/.test(ro) && /^\| ponytail \| não \|/m.test(fs.readFileSync(path.join(o.proj, '.marvin', 'ferramentas.md'), 'utf8')), ro.slice(-400));
  cleanup(o);

  const d = arena('us55-dry');
  run(d, '--no-git', '--no-questions', '--use=ponytail');
  plant(d, entry('project', path.join(path.dirname(mine(d)), 'outro-projeto')));
  const rd = run(d, '--no-git', '--no-questions', '--install', '--dry-run');
  check('US-55: registro `sim` + só outro projeto: --install --dry-run lista o install em escopo de projeto',
        /run +claude plugin install ponytail --scope project/.test(rd.stdout), rd.stdout.slice(-500));
  cleanup(d);

  const m = arena('us55-ruim');
  const rm = run(m, '--no-git', '--no-questions');
  cleanup(m);
  const m2 = arena('us55-json');
  plant(m2, '{not json');
  const rb = run(m2, '--no-git', '--no-questions');
  check('US-55: arquivo ausente ou JSON inválido = não instalado, sem exceção',
        rm.status === 0 && rb.status === 0 && /ponytail not found/.test(rm.stdout) && /ponytail not found/.test(rb.stdout) && !/SyntaxError/.test(rb.stdout + rb.stderr), rm.stdout.slice(-300) + rb.stdout.slice(-300) + rb.stderr);
  cleanup(m2);

  const w = arena('us55-nome');
  plant(w, { plugins: { 'ponytail-x@y': [{ scope: 'user' }] } });
  check('US-55: outro plugin com prefixo `ponytail-x@y` não conta como ponytail', /ponytail not found/.test(state(w)));
  cleanup(w);
}

// ── The note: a "Contexto" section is not a report, and every link of a line counts as "in the note".
{
  const a = arena('nota-contexto');
  run(a, '--no-git', '--no-questions');
  run(a, '--us', 'Novos/epy/featy/US-01-a');
  run(a, '--us', 'Novos/epy/featy/US-02-b');
  const nota = path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md');
  let n = fs.readFileSync(nota, 'utf8').replace(/^## Em andamento[\s\S]*?(?=^## |(?![\s\S]))/m, '');
  n += '\n## Em andamento\n\n- [US-01](../Planejamento/Novos/epy/featy/US-01-a/Sobre.md) e [US-02](../Planejamento/Novos/epy/featy/US-02-b/Sobre.md) — esperam o mesmo bruto\n\n## Contexto — canais\n\n- [Sobre](../Contexto/Sobre.md) — ponteiro de contexto\n';
  fs.writeFileSync(nota, n);
  const out = run(a, '--status').stdout.replace(/\x1b\[[0-9;]*m/g, '');
  check('nota: seção "Contexto" não é relato, e a 2ª US da mesma linha conta como "na nota"',
        !/look like a report/.test(out) && !/marked ativa but not in the note/.test(out), out.slice(-700));
  cleanup(a);
}

// ── 3.3.1: android/build.gradle beside a package.json is a JS app's Android shell, not Java;
// and a settings.json with a BOM is valid JSON (Windows editors write one).
{
  const agent = (id) => `---\nname: ${id}\ndescription: ${id}. MUST BE USED.\nmodel: opus\n---\nbody\n`;
  const fill = { 'agents/code-reviewer.md': agent('code-reviewer'), 'agents/tdd-guide.md': agent('tdd-guide'),
    'agents/java-reviewer.md': agent('java-reviewer'), 'agents/java-build-resolver.md': agent('java-build-resolver') };
  const a = equipped(arena('ecc-android'), fill);
  fs.writeFileSync(path.join(a.proj, 'package.json'), '{"name":"app","dependencies":{"@capacitor/core":"6"}}');
  fs.mkdirSync(path.join(a.proj, 'android'), { recursive: true });
  fs.writeFileSync(path.join(a.proj, 'android', 'build.gradle'), 'apply plugin: "com.android.application"\n');
  run(a, '--no-git', '--no-questions');
  const ag = (x, id) => fs.existsSync(path.join(x.proj, '.claude', 'agents', id + '.md'));
  check('ECC: android/build.gradle de um app JS não traz os agentes de Java', ag(a, 'tdd-guide') && !ag(a, 'java-reviewer') && !ag(a, 'java-build-resolver'));
  check('ECC: o agente copiado cita a origem (MIT) no frontmatter',
        /^# origem: ECC \(MIT\)/m.test(fs.readFileSync(path.join(a.proj, '.claude', 'agents', 'tdd-guide.md'), 'utf8')));
  cleanup(a);
  const b = equipped(arena('ecc-java'), fill);
  fs.writeFileSync(path.join(b.proj, 'pom.xml'), '<project></project>\n');
  run(b, '--no-git', '--no-questions');
  check('ECC: projeto Java de verdade (pom.xml) traz o build-resolver de Java (o reviewer saiu na US-69)', ag(b, 'java-build-resolver') && !ag(b, 'java-reviewer'));
  cleanup(b);
  const fl = equipped(arena('ecc-flutter'), { ...fill, 'agents/flutter-reviewer.md': agent('flutter-reviewer'), 'agents/dart-build-resolver.md': agent('dart-build-resolver') });
  fs.writeFileSync(path.join(fl.proj, 'pubspec.yaml'), 'name: app\n');
  fs.mkdirSync(path.join(fl.proj, 'android', 'app'), { recursive: true });
  fs.writeFileSync(path.join(fl.proj, 'android', 'build.gradle'), '// shell\n');
  fs.writeFileSync(path.join(fl.proj, 'android', 'app', 'build.gradle'), '// shell\n');
  run(fl, '--no-git', '--no-questions');
  check('ECC: app Flutter (android/ e android/app/ com gradle) traz os agentes de Flutter e nenhum de Java',
        ag(fl, 'dart-build-resolver') && !ag(fl, 'flutter-reviewer') && !ag(fl, 'java-reviewer') && !ag(fl, 'java-build-resolver'));
  cleanup(fl);
  const c = equipped(arena('settings-bom'));
  fs.mkdirSync(path.join(c.proj, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(c.proj, '.claude', 'settings.json'), '﻿{\n  "hooks": {}\n}\n');
  run(c, '--no-git', '--no-questions');
  let cfg = {}; try { cfg = JSON.parse(fs.readFileSync(path.join(c.proj, '.claude', 'settings.json'), 'utf8').replace(/^﻿/, '')); } catch {}
  check('US-61: settings.json com BOM recebe "model": "sonnet" e mantém o que tinha', cfg.model === 'sonnet' && 'hooks' in cfg);
  cleanup(c);
}

// ── Epic marks: a known state never shows as ✗ (refinada/anotada epics did, before 3.0.0).
{
  const a = arena('epic-mark');
  run(a, '--no-git', '--no-questions');
  run(a, '--us', 'Novos/epx/featx/US-01-x', '--refinada');
  const ep = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'epx', 'Sobre.md');
  fs.writeFileSync(ep, fs.readFileSync(ep, 'utf8').replace(/^estado: \w+$/m, 'estado: anotada'));
  const out = run(a, '--status').stdout.replace(/\x1b\[[0-9;]*m/g, '');
  check('epic com estado anotada aparece com ·, não com ✗', /· epx/.test(out) && !/✗ epx/.test(out), out.slice(-600));
  cleanup(a);
}

// ── --graphify: `cluster-only` must run BEFORE the docs nodes are appended (graphify 0.9.37
// refuses to overwrite a graph.json with a smaller one). Hermetic: a fake `graphify` driven by a node script.
// Gap: the refusal itself is the real binary's behavior and is not reproduced; the check pins the ORDER.
{
  const a = arena('graphify-ordem');
  run(a, '--no-git', '--no-questions');
  run(a, '--us', 'Novos/epx/featx/US-01-x');
  const fk = fs.mkdtempSync(path.join(os.tmpdir(), 'marvin-teste-gfy-'));
  const logf = path.join(fk, 'cluster.log');
  fs.writeFileSync(path.join(fk, 'fake.mjs'), [
    "import fs from 'node:fs';",
    "const a = process.argv.slice(2);",
    "if (a[0] === '--version') console.log('graphify 0.9.37');",
    "else if (a[0] === 'cluster-only') {",
    "  const g = JSON.parse(fs.readFileSync('graphify-out/graph.json', 'utf8'));",
    "  fs.appendFileSync(" + JSON.stringify(logf) + ", g.nodes.length + ' docs=' + g.nodes.filter(n => n._origin === 'marvin').length + '\\n');",
    "} else if (a.includes('--code-only')) {",
    "  fs.mkdirSync('graphify-out', { recursive: true });",
    "  fs.writeFileSync('graphify-out/graph.json', JSON.stringify({ nodes: [{ id: 'a' }, { id: 'b' }, { id: 'c' }], edges: [] }));",
    "}",
  ].join('\n') + '\n');
  fs.writeFileSync(path.join(fk, 'graphify'), '#!/bin/sh\nexec "' + process.execPath + '" "' + path.join(fk, 'fake.mjs') + '" "$@"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(fk, 'graphify.cmd'), '@"' + process.execPath + '" "' + path.join(fk, 'fake.mjs') + '" %*\r\n');
  const rg = spawnSync(process.execPath, [SCRIPT, '--no-git', '--no-questions', '--graphify'], {
    cwd: a.proj, encoding: 'utf8', env: { ...hermeticEnv(), HOME: a.lar, USERPROFILE: a.lar, ...pathWith(fk + path.delimiter + NO_GRAPHIFY) },
  });
  const seen = fs.existsSync(logf) ? fs.readFileSync(logf, 'utf8').trim() : '(cluster-only não foi chamado)';
  let finalNodes = 0; try { finalNodes = JSON.parse(fs.readFileSync(path.join(a.proj, 'graphify-out', 'graph.json'), 'utf8')).nodes.length; } catch {}
  check('--graphify: cluster-only roda antes dos docs e vê só os nós de código', seen === '3 docs=0', seen + '\n' + rg.stdout.slice(-600));
  check('--graphify: sem "report step failed", e os nós de docs entram depois', !/report step failed/.test(rg.stdout) && finalNodes > 3, 'nós finais: ' + finalNodes);
  fs.rmSync(fk, { recursive: true, force: true });
  cleanup(a);
}

// ── US-57. The Time is a table with a model per stage; execution obeys it and --status flags the gap.
{
  const a = arena('us57');
  run(a, '--no-git', '--no-questions');
  run(a, '--us', 'Novos/epx/featx/US-01-x');
  const sobre = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'epx', 'featx', 'US-01-x', 'Sobre.md');
  const cmd = (n) => fs.readFileSync(path.join(a.proj, '.claude', 'commands', n + '.md'), 'utf8');
  const rule = /Cada\s+etapa\s+roda\s+no\s+modelo\s+da\s+sua\s+linha\s+do\s+\*Time\*/;
  check('US-57: Sobre.md novo traz o Time como tabela etapa/papel/modelo/motivo', /\| etapa \| papel \| modelo · esforço \| motivo \| estado \|/.test(fs.readFileSync(sobre, 'utf8')));
  check('US-57: /continuar e /retomar gerados têm a regra do modelo por etapa', rule.test(cmd('continuar')) && rule.test(cmd('retomar')) && /proponha\s+o\s+`\/refinar`/.test(cmd('retomar')) && /refinar: falta o modelo por etapa/.test(cmd('continuar')));
  check('US-57: /refinar e /us gerados mandam preencher a tabela', /etapa \| papel \| modelo/.test(cmd('refinar')) && /etapa \| papel \| modelo/.test(cmd('us')));
  const full = run(a, '--status').stdout, curto = run(a, '--status', '--curto').stdout;
  check('US-57: --status acusa a US sem modelo, com o id', /1 US sem modelo por etapa no Time — \/refinar antes de executar: US-01-x/.test(full), full.slice(-500));
  check('US-57: --curto só o número, numa linha', /1 US sem modelo por etapa no Time — \/refinar/.test(curto) && !/US-01-x\b[^\n]*sem modelo/.test(curto) && curto.split('\n').filter(l => /sem modelo/.test(l)).length === 1, curto);
  const txt = fs.readFileSync(sobre, 'utf8');
  const SEP = '|---|---|---|---|---|\n', ROW = '| implementar | dev-back | Sonnet · médio | partida | pendente |\n';
  fs.writeFileSync(sobre, txt.replace(SEP, () => SEP + ROW + '| verificar | qa |  | partida | pendente |\n'));
  check('US-57: uma linha preenchida e outra sem modelo conta como sem modelo', /1 US sem modelo por etapa/.test(run(a, '--status', '--curto').stdout));
  fs.writeFileSync(sobre, txt.replace(SEP, () => '').replace('| etapa | papel | modelo · esforço | motivo | estado |\n', () => 'Usar Sonnet aqui.\n'));
  check('US-57: prosa "usar Sonnet" sem tabela conta como sem modelo', /1 US sem modelo por etapa/.test(run(a, '--status', '--curto').stdout));
  fs.writeFileSync(sobre, txt.replace(SEP, () => SEP + ROW));
  const okFull = run(a, '--status').stdout, okCurto = run(a, '--status', '--curto').stdout;
  check('US-57: tabela preenchida não é acusada (nem no --curto)', !/sem modelo por etapa/.test(okFull) && !/sem modelo por etapa/.test(okCurto), okFull.slice(-500));
  cleanup(a);
  const b = arena('us57-antigo');
  run(b, '--no-git', '--no-questions');
  const old = path.join(b.proj, '.claude', 'commands', 'continuar.md');
  const oldTxt = 'Continue o roadmap sem esperar confirmação\n';
  fs.writeFileSync(old, oldTxt);
  const r = run(b, '--no-git', '--no-questions');
  check('US-57: base 3.1.0 só recebe o aviso desde 3.2.0 no /continuar, sem reescrever', /continuar\.md — missing[^\n]*desde 3\.2\.0/.test(r.stdout) && fs.readFileSync(old, 'utf8') === oldTxt, r.stdout.slice(-600));
  cleanup(b);
}

// ── US-58. --regenerar: backup byte-identical first, then the generated files are rebuilt from the template.
{
  const a = arena('regenerar');
  const BASE = ['--no-git', '--no-questions'];
  run(a, ...BASE);
  run(a, '--us', 'Novos/epx/featx/US-01-x');
  const read = (...p) => fs.readFileSync(path.join(a.proj, ...p));
  const snap = (dir) => { const out = []; (function w(d) { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((x, y) => x.name.localeCompare(y.name))) {
    const p = path.join(d, e.name); if (e.isSymbolicLink()) out.push('L ' + path.relative(dir, p)); else if (e.isDirectory()) { out.push('D ' + path.relative(dir, p)); w(p); } else out.push('F ' + path.relative(dir, p) + ' ' + fs.readFileSync(p).toString('base64')); } })(dir); return out.join('\n'); };
  const contRel = ['.claude', 'commands', 'continuar.md'];
  const oldCont = 'Continue o roadmap sem esperar confirmação\nlinha antiga do template, que o novo não tem\nlinha extra do projeto que o humano escreveu aqui\n';
  fs.writeFileSync(path.join(a.proj, ...contRel), oldCont);
  const untouched = [['AGENTS.md'], ['.marvin', 'Memoria', 'onde_paramos.md'], ['.marvin', 'Planejamento', 'Novos', 'epx', 'featx', 'US-01-x', 'Sobre.md']];
  const before = untouched.map(p => read(...p));
  const treeBefore = snap(a.proj), homeBefore = snap(a.lar);
  const flatRel = ['claude', 'commands', 'continuar.md'];
  const dry = run(a, ...BASE, '--dry-run', '--regenerar');
  check('US-58: --dry-run --regenerar não escreve nada e mostra backup e remoção', snap(a.proj) === treeBefore && snap(a.lar) === homeBefore && /copy[^\n]*continuar\.md[^\n]*99_Backup/.test(dry.stdout) && /REMOVE[^\n]*continuar\.md/.test(dry.stdout) && /rewrite file\s+\.claude[\\/]commands[\\/]continuar\.md/.test(dry.stdout), dry.stdout.slice(-800));
  const ver = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8')).version;
  const bk = path.join(a.proj, '.marvin', '99_Backup', 'regenerar-' + ver);
  const r = run(a, ...BASE, '--regenerar');
  check('US-58: backup do /continuar antigo é byte-idêntico, em caminho achatado (sem .claude aninhado)', fs.existsSync(path.join(bk, ...flatRel)) && fs.readFileSync(path.join(bk, ...flatRel), 'utf8') === oldCont && !fs.existsSync(path.join(bk, '.claude')), r.stdout.slice(-800));
  check('US-58: o /continuar novo tem a regra do modelo por etapa', /Cada\s+etapa\s+roda\s+no\s+modelo/.test(read(...contRel).toString('utf8')));
  check('US-58: a linha extra do projeto aparece no relatório, com o caminho do backup', /linhas suas que não estão no template novo[^\n]*\n[^\n]*continuar\.md[^\n]*99_Backup[\s\S]*linha extra do projeto que o humano escreveu aqui/.test(r.stdout), r.stdout.slice(-900));
  check('US-58: AGENTS.md, a nota e a US ficam byte-idênticos', untouched.every((p, i) => read(...p).equals(before[i])));
  check('US-58: os outros comandos regenerados saem do template (sem backup fantasma quando idênticos)', fs.existsSync(path.join(a.proj, '.claude', 'commands', 'retomar.md')) && !fs.existsSync(path.join(bk, 'claude', 'commands', 'retomar.md')));
  const bkTree = snap(path.join(a.proj, '.marvin', '99_Backup'));
  const again = run(a, ...BASE, '--regenerar');
  check('US-58: rodar --regenerar de novo não duplica nem altera o backup', again.status === 0 && snap(path.join(a.proj, '.marvin', '99_Backup')) === bkTree, again.stdout.slice(-600));
  check('US-58: sem a flag nada muda (segunda passada normal não reescreve)', (() => { const c = read(...contRel); run(a, ...BASE); return read(...contRel).equals(c); })());
  cleanup(a);
  // pruning never removes a 99_Backup that was already there, even empty, when every backup is identical
  const e = arena('regenerar-vazio');
  run(e, ...BASE);
  fs.mkdirSync(path.join(e.proj, '.marvin', '99_Backup'));
  const er = run(e, ...BASE, '--regenerar');
  check('US-58: 99_Backup vazio pré-existente sobrevive a um --regenerar com tudo idêntico', er.status === 0 && fs.existsSync(path.join(e.proj, '.marvin', '99_Backup')) && fs.readdirSync(path.join(e.proj, '.marvin', '99_Backup')).length === 0, er.stdout.slice(-600));
  cleanup(e);
}

// ── US-62. The owner never runs `marvin` by hand: the hook (--status --curto) must say, in ONE line and
// reading only, that the base is stale; /retomar is what syncs it. Silent when nothing is behind.
{
  const agent = (id) => `---\nname: ${id}\ndescription: ${id}. Use PROACTIVELY.\nmodel: opus\n---\nbody\n`;
  const a = equipped(arena('us62'), { 'agents/tdd-guide.md': agent('tdd-guide') });
  run(a, '--no-git', '--no-questions');
  const curto = () => run(a, '--status', '--curto').stdout;
  const linhas = (s) => s.split('\n').filter(l => /base desatualizada/.test(l));
  check('US-62: base atual e completa: o hook não diz "base desatualizada"', linhas(curto()).length === 0, curto());
  const rec = path.join(a.proj, '.marvin', 'ferramentas.md');
  const orig = fs.readFileSync(rec, 'utf8');
  fs.writeFileSync(rec, orig.replace(/^marvin: .+$/m, 'marvin: 0.0.1'));
  const velho = linhas(curto());
  check('US-62: carimbo velho: UMA linha "Marvin X > base 0.0.1 … o /retomar sincroniza"', velho.length === 1 && /Marvin [0-9.]+ > base 0\.0\.1/.test(velho[0]) && /o \/retomar sincroniza/.test(velho[0]) && !/base montada com marvin/.test(curto()), velho.join('|'));
  fs.writeFileSync(rec, orig.replace(/^marvin: .+$/m, 'marvin: 99.0.0'));
  check('US-62: base mais NOVA que o marvin não conta como desatualizada (US-30 segue valendo)', linhas(curto()).length === 0 && /base montada com marvin[^\n]*mais velho/.test(curto()), curto());
  fs.writeFileSync(rec, orig);
  // an agent of the plan that the catalog has and the project lacks
  fs.writeFileSync(path.join(a.proj, 'package.json'), '{"name":"cobaia","scripts":{"build":"tsc"}}\n');   // a build now exists: the plan asks for the resolver
  fs.writeFileSync(path.join(a.lar, '.claude', 'plugins', 'marketplaces', 'ecc', 'agents', 'build-error-resolver.md'), agent('build-error-resolver'));
  const ecc = linhas(curto());
  check('US-62: agente do plano que o catálogo tem e o projeto não: a linha cita agentes do ECC', ecc.length === 1 && /1 agente do ECC faltando/.test(ecc[0]), ecc.join('|'));
  // the hook writes nothing: same tree before and after
  const tree = (d) => fs.readdirSync(d, { withFileTypes: true }).filter(e => e.name !== '.git').flatMap(e => e.isDirectory() ? tree(path.join(d, e.name)) : [e.name + ':' + fs.readFileSync(path.join(d, e.name), 'utf8').length + ':' + fs.statSync(path.join(d, e.name)).mtimeMs]).sort().join('\n');
  const before = tree(a.proj);
  run(a, '--status', '--curto');
  check('US-62: --curto não escreve nada (a árvore do projeto fica idêntica)', tree(a.proj) === before);
  // the generated /retomar carries the rule; a 3.4.0 base gets the notice
  const ret = path.join(a.proj, '.claude', 'commands', 'retomar.md');
  const txt = fs.readFileSync(ret, 'utf8');
  check('US-62: /retomar gerado manda rodar o marvin quando o resumo diz "base desatualizada", antes das portas', /disser\s+`base\s+desatualizada`/.test(txt) && txt.indexOf('base desatualizada') < txt.indexOf('As **duas portas**') && /Nunca push/.test(txt));
  const antigo = txt.replace(/Se o resumo de abertura disser[\s\S]*?Nunca push\.\n/, () => '');
  fs.writeFileSync(ret, antigo);
  const r = run(a, '--no-git', '--no-questions');
  check('US-62: base 3.4.0 só recebe o aviso desde 3.4.1 no /retomar, sem reescrever', /retomar\.md — missing[^\n]*base desatualizada[^\n]*desde 3\.4\.1/.test(r.stdout) && fs.readFileSync(ret, 'utf8') === antigo, r.stdout.slice(-600));
  // skill per stage: `agent · skill` in the role column, the table format (3rd cell = model) untouched
  const plan = fs.readFileSync(path.join(a.proj, '.marvin', 'Planejamento', 'README.md'), 'utf8');
  check('US-62: o exemplo do Time traz "agente · skill" na coluna papel', /\| implementar \| dev-back · dotnet-patterns \| Sonnet · médio \|/.test(plan) && /skill\s+da\s+etapa\s+depois\s+do/.test(plan));
  const cmdTxt = (n) => fs.readFileSync(path.join(a.proj, '.claude', 'commands', n + '.md'), 'utf8');
  check('US-62: /refinar, /us, /continuar e /retomar gerados falam da skill por etapa', /o\s+refino\s+escolhe\s+o\s+agente,\s+a\s+skill/.test(cmdTxt('refinar')) && /o\s+refino\s+escolhe\s+o\s+agente,\s+a\s+skill/.test(cmdTxt('us')) && /com\s+a\s+skill\s+da\s+linha/.test(cmdTxt('continuar')) && /Cada\s+etapa\s+roda\s+no\s+modelo/.test(cmdTxt('continuar')));
  run(a, '--us', 'Novos/epx/featx/US-01-x');
  const sobre = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'epx', 'featx', 'US-01-x', 'Sobre.md');
  const s = fs.readFileSync(sobre, 'utf8'), SEP = '|---|---|---|---|---|\n';
  fs.writeFileSync(sobre, s.replace(SEP, () => SEP + '| implementar | dev-back · dotnet-patterns | Sonnet · médio | partida | pendente |\n'));
  check('US-62: linha com "agente · skill" no papel: o comModelo segue lendo a 3ª célula', !/sem modelo por etapa/.test(run(a, '--status', '--curto').stdout));
  fs.writeFileSync(sobre, s.replace(SEP, () => SEP + '| implementar | dev-back · dotnet-patterns |  | partida | pendente |\n'));
  check('US-62: com a 3ª célula vazia segue contando como sem modelo', /1 US sem modelo por etapa/.test(run(a, '--status', '--curto').stdout));
  // the hook sits BEFORE every block that writes (0a availability, --us …): it never creates, prompts or fails for them
  const loc = path.join(a.proj, '.marvin', '.local'), disp = path.join(loc, 'disponibilidade.json');
  fs.mkdirSync(loc, { recursive: true });
  fs.writeFileSync(disp, JSON.stringify({ schema: 1, executor: 'claude', source: 'flags', providers: [] }));
  const t0 = tree(a.proj), v = run(a, '--status', '--curto');
  check('US-62: --curto com disponibilidade.json válido e sem .local/.gitignore não cria arquivo', v.status === 0 && tree(a.proj) === t0 && !fs.existsSync(path.join(loc, '.gitignore')), v.stdout.slice(-300));
  fs.writeFileSync(disp, '{ não é json');
  const iv = run(a, '--status', '--curto');
  check('US-62: disponibilidade.json inválido: o --curto sai 0 (não derruba o hook)', iv.status === 0, iv.stdout.slice(-300));
  fs.rmSync(disp);
  const us = run(a, '--status', '--us', 'Novos/epz/featz/US-09-z');
  check('US-62: --status --us X sai antes do --us (não cria o Sobre.md)', us.status === 0 && !fs.existsSync(path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'epz')), us.stdout.slice(-300));
  cleanup(a);
}

// ── 9r. US-70: the post-commit hook refreshes the docs side of the graph too.
//     `graphify update .` rewrites graph.json and drops the marvin doc nodes; `--graph-docs` puts them back.
//     No real graphify needed: the graph is synthetic and `equipped` puts a fake one (exit 0) on PATH.
{
  const OLD_HOOK = [
    '#!/bin/sh',
    '# marvin — atualiza o grafo de código depois do commit.',
    '# O grafo é DERIVADO: envelhece a cada commit e não avisa. Isto é o que fecha essa lacuna.',
    '# Instalado por: marvin --graphify --graphify-git-hook   ·   remover: apague este arquivo.',
    '',
    '[ "${MARVIN_SKIP_GRAPH_HOOK:-0}" = "1" ] && exit 0',
    'export PYTHONHASHSEED=0',
    'LOG="${TMPDIR:-/tmp}/marvin-graph-refresh.log"',
    '{ graphify update . ; } >"$LOG" 2>&1 &', ''].join(NLQ);
  const idOf = (rel) => rel.replace(/\\/g, '/').replace(/\.[^./]+$/, '')
    .replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '').toLowerCase();
  const hookOf = (x) => path.join(x.proj, '.git', 'hooks', 'post-commit');
  const readHook = (x) => { try { return fs.readFileSync(hookOf(x), 'utf8'); } catch { return ''; } };
  // Minimal graph: the fake graphify prints no version, so step 8b only reaches the hook via an existing graph.json.
  const plantGraph = (x) => {
    fs.mkdirSync(path.join(x.proj, 'graphify-out'), { recursive: true });
    fs.writeFileSync(path.join(x.proj, 'graphify-out', 'graph.json'), JSON.stringify({ directed: true, nodes: [], edges: [] }));
  };
  const plantHook = (x, txt) => { fs.mkdirSync(path.dirname(hookOf(x)), { recursive: true }); fs.writeFileSync(hookOf(x), txt); };

  // 1-3. --graph-docs on a bare arena: only `.marvin/` docs and a graph without marvin doc nodes
  const a = arena('graphdocs');
  const relUs = '.marvin/Planejamento/Novos/E1/F1/US-1/Sobre.md';
  const usDir = path.join(a.proj, ...relUs.split('/').slice(0, -1));
  fs.mkdirSync(usDir, { recursive: true });
  fs.writeFileSync(path.join(usDir, 'Sobre.md'), ['---', 'tipo: us', 'estado: ativa', '---', '# US-1 — hook', ''].join(NLQ));
  const output = path.join(a.proj, 'graphify-out');
  fs.mkdirSync(output, { recursive: true });
  const gp = path.join(output, 'graph.json');
  fs.writeFileSync(gp, JSON.stringify({ directed: true,
    nodes: [{ id: 'src_x', label: 'x.js', file_type: 'code', source_file: 'src/x.js', _origin: 'ast' }], edges: [] }));
  const past = new Date('2020-01-01T00:00:00Z');
  fs.utimesSync(gp, past, past);
  const mtimeBefore = fs.statSync(gp).mtimeMs;

  const r1 = run(a, '--graph-docs');
  const g1 = JSON.parse(fs.readFileSync(gp, 'utf8'));
  const mine = g1.nodes.filter(n => n._origin === 'marvin');
  check('US-70: --graph-docs repõe os nós-doc (_origin marvin, com tipo) num grafo que não os tem',
        mine.some(n => n.id === idOf(relUs) && n.tipo === 'us'), r1.stdout.slice(-400) + r1.stderr.slice(-200));
  check('US-70: --graph-docs sai cedo: não roda o scaffold (AGENTS.md e .claude/ não nascem)',
        !fs.existsSync(path.join(a.proj, 'AGENTS.md')) && !fs.existsSync(path.join(a.proj, '.claude')));
  const bytes1 = fs.readFileSync(gp);
  const mtime1 = fs.statSync(gp).mtimeMs;
  check('US-70: --graph-docs preserva o mtime do graph.json (frescor da extração)',
        Math.abs(mtime1 - mtimeBefore) < 2000, mtimeBefore + ' -> ' + mtime1);
  run(a, '--graph-docs');
  check('US-70: 2ª rodada de --graph-docs deixa o graph.json byte a byte igual',
        Buffer.compare(bytes1, fs.readFileSync(gp)) === 0);
  check('US-70: 2ª rodada mantém o mtime do graph.json', Math.abs(fs.statSync(gp).mtimeMs - mtimeBefore) < 2000);

  // --dry-run: on a graph without the docs, nothing is written
  fs.writeFileSync(gp, JSON.stringify({ directed: true,
    nodes: [{ id: 'src_x', label: 'x.js', file_type: 'code', source_file: 'src/x.js', _origin: 'ast' }], edges: [] }));
  const bare = fs.readFileSync(gp);
  run(a, '--graph-docs', '--dry-run');
  check('US-70: --graph-docs --dry-run não escreve o graph.json', Buffer.compare(bare, fs.readFileSync(gp)) === 0);
  cleanup(a);

  // 4. new hook: `--graph-docs` chained with && right after `graphify update .`, same subshell
  const b = equipped(arena('graphdocs-hook'));
  fs.mkdirSync(path.join(b.proj, '.git'), { recursive: true });
  plantGraph(b);
  run(b, '--no-git', '--graphify', '--graphify-git-hook');
  const nh = readHook(b);
  check('US-70: hook novo roda `graphify update . && … --graph-docs` no mesmo subshell',
        /\{[^\n}]*graphify update \.\s*&&[^\n}]*--graph-docs[^\n}]*\}/.test(nh), nh.slice(-400));
  cleanup(b);

  // 5. old Marvin hook: rewritten with the flag, warned (step 10) without it
  const c = equipped(arena('graphdocs-velho'));
  fs.mkdirSync(path.join(c.proj, '.git'), { recursive: true });
  plantHook(c, OLD_HOOK);
  plantGraph(c);
  // US-80: without the opt-out the default install would already rewrite it, so the warn needs `--no-graph-hook`.
  const w = run(c, '--no-git', '--no-graph-hook');
  check('US-70: hook antigo do Marvin com o opt-out: o passo 10 avisa e cita --graphify-git-hook',
        /post-commit — missing[^\n]*/.test(w.stdout) && /--graphify-git-hook/.test(w.stdout), w.stdout.slice(-600));
  check('US-70: com o opt-out o hook antigo não é reescrito', readHook(c) === OLD_HOOK);
  run(c, '--no-git', '--graphify', '--graphify-git-hook');
  const rewritten = readHook(c);
  check('US-70: hook antigo do Marvin é reescrito com --graphify-git-hook e passa a conter --graph-docs',
        /--graph-docs/.test(rewritten) && /marvin\s+—\s+atualiza\s+o\s+grafo/.test(rewritten), rewritten.slice(-300));
  cleanup(c);

  // 6. someone else's hook: untouched with the flag, no UPDATES warning without it
  const d = equipped(arena('graphdocs-alheio'));
  fs.mkdirSync(path.join(d.proj, '.git'), { recursive: true });
  const alheio = '#!/bin/sh\necho lint\n';
  plantHook(d, alheio);
  plantGraph(d);
  const wd = run(d, '--no-git');
  check('US-70: hook alheio: o passo 10 não acusa o post-commit', !/post-commit/.test(wd.stdout.split('10. Updates')[1] || ''), wd.stdout.slice(-500));
  run(d, '--no-git', '--graphify', '--graphify-git-hook');
  check('US-70: hook alheio fica intocado byte a byte com --graphify-git-hook', readHook(d) === alheio);
  cleanup(d);
}

// ── US-73. `estado: pausada` (with `espera:` and `desde:`) is listed apart from "Em andamento";
// an invalid estado is a warning with a suggestion; the "Pausadas" note section is not a report.
{
  const a = arena('us73');
  run(a, '--no-git', '--no-questions');
  run(a, '--us', 'Novos/P/F/US-01-pausa-x');
  const sb = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'P', 'F', 'US-01-pausa-x', 'Sobre.md');
  const note = path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md');
  const orig = fs.readFileSync(sb, 'utf8');
  const setEstado = (fm) => fs.writeFileSync(sb, orig.replace('estado: ativa', fm));
  fs.writeFileSync(note, '# Onde paramos\n\n## Pausadas\n- [US-01](../Planejamento/Novos/P/F/US-01-pausa-x/Sobre.md) — esperando o dono\n');
  setEstado('estado: pausada\nespera: aprovação do dono\ndesde: 01/01/2026');
  const full = run(a, '--status').stdout;
  const emAnd = full.split('Pausadas')[0];
  check('US-73: a pausada aparece num bloco "Pausadas" com o espera e a idade', /Pausadas[\s\S]*US-01[\s\S]*espera: aprovação do dono · há \d+d/.test(full), full.slice(0, 700));
  check('US-73: a pausada não entra em "Em andamento", mesmo apontada pela nota', /Em andamento/.test(emAnd) && !/US-01/.test(emAnd), emAnd);
  check('US-73: a seção "Pausadas" da nota não é acusada como relato, e pausada com espera não gera aviso', !/look like a report/.test(full) && !/pausada without/.test(full) && !/not valid/.test(full), full);
  const curto = run(a, '--status', '--curto').stdout;
  check('US-73: no --curto só o número de pausadas, sem o nome da US', /1 pausada\(s\)/.test(curto) && !/pausa-x|aprovação/.test(curto), curto);
  run(a, '--status', '--html');
  const html = fs.readFileSync(path.join(a.proj, '.marvin', '.status', 'index.html'), 'utf8');
  check('US-73: o painel tem o grupo Pausadas com link para a US', /<h3>Pausadas<\/h3><ul><li><a href="[^"]*US-01-pausa-x\/Sobre\.md"/.test(html));
  setEstado('estado: pausada');
  const semEspera = run(a, '--status').stdout;
  check('US-73: pausada sem espera: gera aviso', /US-01-pausa-x: pausada without "espera:"/.test(semEspera), semEspera);
  setEstado('estado: feita');
  const feita = run(a, '--status').stdout;
  check('US-73: estado "feita" avisa e sugere concluida', /estado "feita" is not valid — use "concluida"/.test(feita), feita);
  setEstado('estado: em andamento');
  check('US-73: estado "em andamento" avisa e sugere ativa', /estado "em andamento" is not valid — use "ativa"/.test(run(a, '--status').stdout));
  setEstado('estado: qualquer-coisa');
  check('US-73: estado desconhecido lista os válidos', /not valid — valid: anotada \| refinada \| ativa \| pausada \| concluida \| cancelada/.test(run(a, '--status').stdout));
  // epic and feature get the same warning
  const ep = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'P', 'Sobre.md');
  const epOrig = fs.readFileSync(ep, 'utf8');
  setEstado('estado: ativa');
  fs.writeFileSync(ep, epOrig.replace(/^estado: \w+$/m, 'estado: feita'));
  check('US-73: epic com estado inválido também avisa', /not valid — use "concluida"/.test(run(a, '--status').stdout));
  fs.writeFileSync(ep, epOrig);
  check('US-73: estado válido não gera aviso de estado', !/not valid/.test(run(a, '--status').stdout));
  // UPDATES: a base whose state comment predates `pausada` is flagged; a new base is not.
  const pr = path.join(a.proj, '.marvin', 'Planejamento', 'README.md');
  check('US-73: o template novo lista pausada no comentário de estados', /ativa\s+\|\s+pausada/.test(fs.readFileSync(pr, 'utf8')));
  fs.writeFileSync(pr, fs.readFileSync(pr, 'utf8').replace(/ativa\s+\|\s+pausada\s+\|/, 'ativa |'));
  const old = run(a, '--no-git', '--no-questions').stdout;
  check('US-73: base sem pausada no comentário de estados ganha o aviso do passo 10', /10\. Updates/.test(old) && /estado: pausada/.test(old), old.slice(-600));
  cleanup(a);
}

// ── US-74. --status: graph older than the last commit, and graphify without Marvin's post-commit hook, are `!`.
{
  const hasGit = spawnSync('git', ['--version'], { encoding: 'utf8' }).status === 0;
  if (!hasGit) console.log('  (git ausente — US-74 pulado)');
  else {
    const a = arena('us74');
    run(a, '--no-git', '--no-questions');
    const git = (...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: a.proj, encoding: 'utf8',
      env: { ...process.env, GIT_COMMITTER_DATE: '2025-06-01T12:00:00Z', GIT_AUTHOR_DATE: '2025-06-01T12:00:00Z' } });
    git('init', '-q', '.'); git('add', '-A'); git('commit', '-q', '-m', 'x');
    const gp = path.join(a.proj, 'graphify-out', 'graph.json');
    fs.mkdirSync(path.dirname(gp), { recursive: true });
    fs.writeFileSync(gp, JSON.stringify({ directed: true, nodes: [], edges: [] }));
    const setAge = (iso) => { const t = new Date(iso); fs.utimesSync(gp, t, t); };
    const hookP = path.join(a.proj, '.git', 'hooks', 'post-commit');
    const putHook = (txt) => { fs.mkdirSync(path.dirname(hookP), { recursive: true }); fs.writeFileSync(hookP, txt); };
    const OURS = '#!/bin/sh\n# marvin — atualiza o grafo de código depois do commit.\ngraphify update .\n';
    const VELHO = /grafo é mais velho que o último commit — refaça com: marvin --graphify --graphify-rebuild/;
    const SEMHOOK = /sem o hook de post-commit do Marvin.*marvin --graphify --graphify-git-hook/;
    putHook(OURS);
    setAge('2025-01-01T00:00:00Z');
    let r = run(a, '--status');
    check('US-74: grafo mais velho que o último commit vira ! com o comando de conserto', VELHO.test(r.stdout), r.stdout.slice(-500));
    check('US-74: com o hook do Marvin, o grafo velho avisa mas não muda o exit code (o hook está refazendo)', r.status === 0 && !SEMHOOK.test(r.stdout), String(r.status));
    // The docs append restores the mtime (utimesSync): the extraction time, still older than the commit.
    const before = fs.statSync(gp).mtimeMs;
    run(a, '--graph-docs');
    check('US-74: o mtime restaurado pelo anexo de docs não engana (grafo velho segue velho)', Math.abs(fs.statSync(gp).mtimeMs - before) < 2000 && VELHO.test(run(a, '--status').stdout));
    setAge('2025-12-01T00:00:00Z');
    r = run(a, '--status');
    check('US-74: grafo mais novo que o último commit, com hook do Marvin: nenhum aviso de grafo', !VELHO.test(r.stdout) && !SEMHOOK.test(r.stdout) && r.status === 0, r.stdout.slice(-400));
    fs.rmSync(hookP);
    r = run(a, '--status');
    check('US-74: graphify sem hook vira ! com marvin --graphify-git-hook e muda o exit code', SEMHOOK.test(r.stdout) && r.status === 1 && !VELHO.test(r.stdout), r.stdout.slice(-400));
    putHook('#!/bin/sh\necho do-outro\n');
    check('US-74: hook de outra pessoa (sem a marca) também avisa', SEMHOOK.test(run(a, '--status').stdout));
    setAge('2025-01-01T00:00:00Z');
    const curto = run(a, '--status', '--curto').stdout.split('\n').filter(l => /grafo:/.test(l));
    check('US-74: --curto soma os dois numa linha só', curto.length === 1 && /mais velho que o último commit e sem o hook/.test(curto[0]), curto.join('|'));
    putHook(OURS); setAge('2025-12-01T00:00:00Z');
    check('US-74: --curto não diz nada quando nenhum dispara', !/grafo:/.test(run(a, '--status', '--curto').stdout));
    fs.rmSync(gp);
    fs.rmSync(hookP);
    check('US-74: sem graph.json (sem graphify) nenhum aviso', !VELHO.test(run(a, '--status').stdout) && !SEMHOOK.test(run(a, '--status').stdout));
    cleanup(a);
    const b = arena('us74b');
    run(b, '--no-git', '--no-questions');
    fs.mkdirSync(path.join(b.proj, 'graphify-out'), { recursive: true });
    fs.writeFileSync(path.join(b.proj, 'graphify-out', 'graph.json'), JSON.stringify({ nodes: [], edges: [] }));
    const sb = run(b, '--status').stdout;
    check('US-74: sem .git nenhum aviso de grafo', !VELHO.test(sb) && !SEMHOOK.test(sb), sb.slice(-300));
    cleanup(b);
  }
}

// ── US-79. --us <path> --pausar "<wait>" / --ativa: edits the frontmatter and the Rumo of an existing US, nothing else.
{
  const a = arena('us79');
  run(a, '--no-git');
  const key = 'Novos/E/F/US-1';
  run(a, '--us', key);
  const f = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E', 'F', 'US-1', 'Sobre.md');
  const rd = () => fs.readFileSync(f, 'utf8');
  const noteBefore = fs.readFileSync(path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md'), 'utf8');
  const orig = rd();
  const dry = run(a, '--us', key, '--pausar', 'o dono responder', '--dry-run');
  check('US-79: --dry-run não escreve', dry.status === 0 && rd() === orig, dry.stdout.slice(-300));
  const r1 = run(a, '--us', key, '--pausar', 'o dono responder');
  const t1 = rd();
  check('US-79: pausar grava estado, espera e desde no frontmatter', r1.status === 0 && /^estado: pausada$/m.test(t1) && /^espera: o dono responder$/m.test(t1) && /^desde: \d\d\/\d\d\/\d{4}$/m.test(t1) && (t1.match(/^---/gm) || []).length === 2, r1.stdout.slice(-300));
  check('US-79: pausar acrescenta a linha no Rumo', /^- \*\*\d\d\/\d\d\/\d{4}\*\* — pausada: o dono responder$/m.test(t1));
  check('US-79: o resto do arquivo fica intacto', t1.replace(/^estado:.*\nespera:.*\ndesde:.*\n/m, 'estado: ativa\n').replace(/^- \*\*[^\n]*pausada:[^\n]*\n/m, '') === orig, t1);
  check('US-79: pausar não mexe na nota', fs.readFileSync(path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md'), 'utf8') === noteBefore);
  run(a, '--us', key, '--pausar=o dono responder');
  check('US-79: pausar de novo com a mesma espera deixa o arquivo byte-idêntico (forma --pausar=)', rd() === t1);
  const desde1 = (t1.match(/^desde: (.*)$/m) || [])[1];
  run(a, '--us', key, '--pausar', 'outra coisa');
  const t2 = rd();
  check('US-79: espera diferente troca só a espera, mantém o desde e soma uma linha no Rumo',
        /^espera: outra coisa$/m.test(t2) && (t2.match(/^espera:/gm) || []).length === 1 && (t2.match(/^desde: (.*)$/m) || [])[1] === desde1 && (t2.match(/^- \*\*[^\n]*pausada:/gm) || []).length === 2, t2);
  check('US-79: --pausar sem espera, ou junto de --ativa, é erro de uso e não escreve',
        run(a, '--us', key, '--pausar').status === 2 && run(a, '--us', key, '--pausar', '').status === 2 && run(a, '--us', key, '--pausar', 'x', '--ativa').status === 2 && rd() === t2);
  run(a, '--us', key, '--ativa', '--dry-run');
  check('US-79: --ativa --dry-run não escreve', rd() === t2);
  run(a, '--us', key, '--ativa');
  const t3 = rd();
  check('US-79: --ativa põe ativa, tira espera e desde e escreve no Rumo', /^estado: ativa$/m.test(t3) && !/^(espera|desde):/m.test(t3) && /^- \*\*\d\d\/\d\d\/\d{4}\*\* — volta a ativa$/m.test(t3), t3);
  run(a, '--us', key, '--ativa');
  check('US-79: --ativa de novo não escreve nada', rd() === t3);
  // espera with " #": free text, not a comment — the same espera twice must stay byte-identical.
  run(a, '--us', key, '--pausar', 'issue #12');
  const t4 = rd();
  run(a, '--us', key, '--pausar', 'issue #12');
  check('US-79: espera com " #": pausar duas vezes é byte-idêntico', /^espera: issue #12$/m.test(t4) && rd() === t4 && (t4.match(/pausada: issue #12/g) || []).length === 1, t4);
  check('US-79: --status mostra a espera inteira, com o " #"', /espera: issue #12/.test(run(a, '--status').stdout.replace(/\x1b\[[0-9;]*m/g, '')));
  run(a, '--us', key, '--ativa');
  // CRLF is preserved.
  fs.writeFileSync(f, rd().replace(/\r?\n/g, '\r\n'));
  run(a, '--us', key, '--pausar', 'crlf');
  const t5 = rd();
  check('US-79: CRLF preservado no --pausar', /^estado: pausada\r$/m.test(t5) && !/[^\r]\n/.test(t5.replace(/^\n/, '')), JSON.stringify(t5.slice(0, 120)));
  run(a, '--us', key, '--ativa');
  // concluida and non-US paths refuse without writing.
  const conc = rd().replace(/^estado: ativa/m, 'estado: concluida');
  fs.writeFileSync(f, conc);
  const rc = run(a, '--us', key, '--pausar', 'x');
  check('US-79: US concluida dá erro e não escreve', rc.status !== 0 && rd() === conc);
  const ra = run(a, '--us', key, '--ativa');
  check('US-79: --ativa em US concluida dá erro e o arquivo fica byte-idêntico', ra.status === 1 && rd() === conc);
  const canc = conc.replace(/^estado: concluida/m, 'estado: cancelada');
  fs.writeFileSync(f, canc);
  check('US-79: cancelada recusa --pausar e --ativa sem escrever', run(a, '--us', key, '--pausar', 'x').status === 1 && run(a, '--us', key, '--ativa').status === 1 && rd() === canc);
  // UPDATES: the template teaches the command; a base without it is flagged, a new one is not.
  const pr79 = path.join(a.proj, '.marvin', 'Planejamento', 'README.md');
  const pt = fs.readFileSync(pr79, 'utf8');
  check('US-79: o template novo ensina o --pausar', /--pausar\s+"/.test(pt));
  fs.writeFileSync(pr79, pt.replace(/\s*Pausa-se com[\s\S]*?destrava\)\./, ''));
  const old79 = run(a, '--no-git', '--no-questions').stdout;
  check('US-79: base sem o --pausar no template ganha o aviso do passo 10', /10\. Updates/.test(old79) && /--pausar/.test(old79), old79.slice(-600));
  const feat = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E', 'F', 'US-2', 'Sobre.md');
  fs.mkdirSync(path.dirname(feat), { recursive: true });
  fs.writeFileSync(feat, '---\ntipo: feature\nestado: ativa\n---\n# x\n');
  const rf = run(a, '--us', 'Novos/E/F/US-2', '--pausar', 'x');
  check('US-79: caminho que não é US dá erro e não escreve', rf.status !== 0 && fs.readFileSync(feat, 'utf8') === '---\ntipo: feature\nestado: ativa\n---\n# x\n');
  const lost = run(a, '--us', 'Novos/E/F/US-9', '--pausar', 'x');
  check('US-79: US inexistente dá erro e não cria', lost.status !== 0 && !fs.existsSync(path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E', 'F', 'US-9')));
  cleanup(a);
}

// ── US-81. --us <path> --anotada: born `anotada`, outside the note and the queue; /refinar text carries the mark.
{
  const a = arena('us81');
  run(a, '--no-git');
  const noteF = path.join(a.proj, '.marvin', 'Memoria', 'onde_paramos.md');
  const noteBefore = fs.readFileSync(noteF, 'utf8');
  const key = 'Novos/E/F/US-7';
  const f = path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E', 'F', 'US-7', 'Sobre.md');
  const strip = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
  const r1 = run(a, '--us', key, '--anotada');
  const t1 = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
  check('US-81: --anotada cria a US com estado: anotada', r1.status === 0 && /^tipo: us\r?\nestado: anotada$/m.test(t1), r1.stdout.slice(-300));
  check('US-81: --anotada não põe ponteiro na nota', fs.readFileSync(noteF, 'utf8') === noteBefore && !/US-7/.test(fs.readFileSync(noteF, 'utf8')));
  const st = strip(run(a, '--status').stdout);
  check('US-81: a anotada é contada e não entra na fila', /1 anotada\(s\)/.test(st) && !/refinada\(s\)/.test(st) && !/Ilhas/.test(st), st.slice(-400));
  run(a, '--us', key, '--anotada');
  check('US-81: rodar de novo deixa a US e a nota byte-idênticas', fs.readFileSync(f, 'utf8') === t1 && fs.readFileSync(noteF, 'utf8') === noteBefore);
  const bad = ['--refinada', '--ativa'].map(x => run(a, '--us', 'Novos/E/F/US-8', '--anotada', x));
  const badP = run(a, '--us', 'Novos/E/F/US-8', '--anotada', '--pausar', 'x');
  check('US-81: --anotada com --refinada, --ativa ou --pausar recusa e não cria nada', bad.every(r => r.status === 2) && badP.status === 2 && !fs.existsSync(path.join(a.proj, '.marvin', 'Planejamento', 'Novos', 'E', 'F', 'US-8')));
  // Refining switches the state in the same file: it leaves the annotated count, nothing moves.
  fs.writeFileSync(f, t1.replace(/^estado: anotada/m, 'estado: refinada'));
  const st2 = strip(run(a, '--status').stdout);
  check('US-81: a anotada que virou refinada sai da contagem das anotadas', !/anotada\(s\)/.test(st2) && fs.existsSync(f), st2.slice(-400));
  // UPDATES: the generated /refinar teaches --anotada; a base without it is flagged.
  const rf = path.join(a.proj, '.claude', 'commands', 'refinar.md');
  const rt = fs.readFileSync(rf, 'utf8');
  check('US-81: o /refinar gerado ensina o --anotada', /marvin\s+--us\s+<caminho>\s+--anotada/.test(rt));
  fs.writeFileSync(rf, rt.replace(/marvin\s+--us\s+<caminho>\s+--anotada/g, 'marvin --us <caminho> --x'));
  const old81 = run(a, '--no-git', '--no-questions').stdout;
  check('US-81: refinar.md sem o --anotada ganha o aviso do passo 10', /10\. Updates/.test(old81) && /--anotada/.test(old81), old81.slice(-600));
  cleanup(a);
}

// ── US-92. The generated agents README teaches the return rule; a README without it is flagged by UPDATES.
{
  const a = arena('us92');
  run(a, '--no-git', '--no-questions');
  const rf = path.join(a.proj, '.claude', 'agents', 'README.md');
  const rt = fs.readFileSync(rf, 'utf8');
  check('US-92: o agents/README gerado traz a seção Devolução, antes da Higiene',
    /## Devolução[^\n]*\n(?:(?!## )[\s\S])*etapa mais difícil que o Time previu(?:(?!## )[\s\S])*## Higiene/.test(rt));
  fs.writeFileSync(rf, rt.replace(/## Devolução[\s\S]*?(?=## Higiene)/, ''));
  const old92 = run(a, '--no-git', '--no-questions').stdout;
  check('US-92: agents/README sem a Devolução ganha o aviso do passo 10', /10\. Updates/.test(old92) && /Devolução/.test(old92), old92.slice(-600));
  cleanup(a);
}

// ── US-121. /fechar carries "Passou do pedido" (with reason); older /fechar gets the step 10 warning (3.4.6);
//     running twice and --regenerar do not duplicate the section.
{
  const a = arena('us121-fechar');
  run(a, '--no-git', '--no-questions');
  const ff = path.join(a.proj, '.claude', 'commands', 'fechar.md');
  const ft = fs.readFileSync(ff, 'utf8');
  const count = (s, re) => (s.match(re) || []).length;
  check('US-121: /fechar gerado traz a seção Passou do pedido com o motivo, uma vez só',
    /##\s+Passou\s+do\s+pedido/.test(ft) && /motivo/.test(ft.slice(ft.indexOf('## Passou do pedido')))
    && count(ft, /##\s+Passou\s+do\s+pedido/gi) === 1);
  const r2 = run(a, '--no-git', '--no-questions');
  check('US-121: segunda rodada não altera nem duplica /fechar e não dispara aviso da 3.4.6',
    fs.readFileSync(ff, 'utf8') === ft && !/fechar\.md — missing[^\n]*Passou do pedido/.test(r2.stdout), r2.stdout.slice(-500));
  const oldFt = ft.replace(/\r?\n## Passou do pedido[\s\S]*?(?=\r?\n\$ARGUMENTS)/, '');
  fs.writeFileSync(ff, oldFt);
  const rOld = run(a, '--no-git', '--no-questions');
  check('US-121: /fechar antigo sem Passou do pedido ganha o aviso do passo 10 (desde 3.4.6) sem ser reescrito',
    /fechar\.md — missing[^\n]*Passou do pedido[^\n]*\(desde 3\.4\.6\)/.test(rOld.stdout)
    && fs.readFileSync(ff, 'utf8') === oldFt, rOld.stdout.slice(-600));
  run(a, '--no-git', '--no-questions', '--regenerar');
  const reg1 = fs.readFileSync(ff, 'utf8');
  run(a, '--no-git', '--no-questions', '--regenerar');
  const reg2 = fs.readFileSync(ff, 'utf8');
  check('US-121: --regenerar devolve a seção ao /fechar e repetir não duplica',
    count(reg1, /##\s+Passou\s+do\s+pedido/gi) === 1 && reg2 === reg1);
  cleanup(a);
}

// ── US-80. The post-commit hook of the graph is installed by default (graphify in use + git directory);
//     `--no-graph-hook` turns it off and records `hook do grafo: desligado` in ferramentas.md; `--graphify-git-hook` forces.
//     No real graphify: `equipped` puts a fake one (exit 0) on PATH and a synthetic graph.json makes step 8b reach the hook.
{
  const hookOf = (x) => path.join(x.proj, '.git', 'hooks', 'post-commit');
  const readHook = (x) => { try { return fs.readFileSync(hookOf(x), 'utf8'); } catch { return null; } };
  const recOf = (x) => { try { return fs.readFileSync(path.join(x.proj, '.marvin', 'ferramentas.md'), 'utf8'); } catch { return ''; } };
  const OFFLINE = /^hook do grafo: desligado/gm;
  const SEMHOOK = /sem o hook de post-commit do Marvin/;
  const mk = (name) => {
    const x = equipped(arena(name));
    fs.mkdirSync(path.join(x.proj, '.git'), { recursive: true });
    fs.mkdirSync(path.join(x.proj, 'graphify-out'), { recursive: true });
    fs.writeFileSync(path.join(x.proj, 'graphify-out', 'graph.json'), JSON.stringify({ directed: true, nodes: [], edges: [] }));
    return x;
  };

  // 1. no flag: installed; a second run leaves it byte-identical
  const a = mk('us80-padrao');
  const r1 = run(a, '--no-git', '--no-questions');
  const h1 = readHook(a);
  check('US-80: sem flag, graphify em uso e .git: o post-commit é instalado', h1 !== null && /marvin\s+—\s+atualiza\s+o\s+grafo/.test(h1) && /--graph-docs/.test(h1), r1.stdout.slice(-500));
  check('US-80: a instalação diz o que fez e como desligar', /graph refreshes itself after each commit/.test(r1.stdout) && /--no-graph-hook/.test(r1.stdout), r1.stdout.slice(-500));
  run(a, '--no-git', '--no-questions');
  check('US-80: duas rodadas não duplicam nem reescrevem o hook (byte-idêntico)', readHook(a) === h1);
  check('US-80: o --status não acusa hook ausente quando o hook está lá', !SEMHOOK.test(run(a, '--status').stdout));
  cleanup(a);

  // 2. opt-out: not installed, recorded once, the next run without the flag does not re-enable it
  const b = mk('us80-optout');
  const ro = run(b, '--no-git', '--no-questions', '--no-graph-hook');
  check('US-80: --no-graph-hook não instala o hook', readHook(b) === null && ro.status === 0, ro.stdout.slice(-400));
  check('US-80: --no-graph-hook registra `hook do grafo: desligado` no ferramentas.md, uma vez', (recOf(b).match(OFFLINE) || []).length === 1, recOf(b).slice(-300));
  run(b, '--no-git', '--no-questions');
  check('US-80: a rodada seguinte sem flag não religa o hook', readHook(b) === null);
  run(b, '--no-git', '--no-questions', '--no-graph-hook');
  check('US-80: repetir --no-graph-hook não duplica a linha no ferramentas.md', (recOf(b).match(OFFLINE) || []).length === 1);
  const st = run(b, '--status');
  check('US-80: com o opt-out o --status não acusa hook ausente', !SEMHOOK.test(st.stdout), st.stdout.slice(-400));
  // 3. --graphify-git-hook lifts the recorded opt-out
  run(b, '--no-git', '--no-questions', '--graphify-git-hook');
  check('US-80: --graphify-git-hook força: instala e tira a linha do opt-out', readHook(b) !== null && !/hook do grafo:\s*desligado/i.test(recOf(b)), recOf(b).slice(-300));
  cleanup(b);

  // 4. someone else's post-commit is untouched, by default and with the opt-out
  const c = mk('us80-alheio');
  const alheio = '#!/bin/sh\necho lint\n';
  fs.mkdirSync(path.dirname(hookOf(c)), { recursive: true });
  fs.writeFileSync(hookOf(c), alheio);
  const rc = run(c, '--no-git', '--no-questions');
  check('US-80: hook alheio fica intocado byte a byte, sem flag', readHook(c) === alheio);
  check('US-80: hook alheio: avisa e mostra a linha para acrescentar à mão', /a post-commit hook already exists/.test(rc.stdout) && /--graph-docs/.test(rc.stdout), rc.stdout.slice(-500));
  cleanup(c);

  // 5. --dry-run writes neither the hook nor the opt-out line
  const d = mk('us80-dry');
  run(d, '--no-git', '--no-questions');   // the base exists, the hook too: remove it so the dry-run has something to (not) write
  fs.rmSync(hookOf(d));
  const recBefore = recOf(d);
  run(d, '--no-git', '--no-questions', '--dry-run');
  check('US-80: --dry-run não escreve o hook', readHook(d) === null);
  run(d, '--no-git', '--no-questions', '--dry-run', '--no-graph-hook');
  check('US-80: --dry-run --no-graph-hook não registra o opt-out', recOf(d) === recBefore && readHook(d) === null);
  cleanup(d);

  // 6. a git worktree (`.git` is a FILE): no crash, no hook
  const e = mk('us80-worktree');
  fs.rmSync(path.join(e.proj, '.git'), { recursive: true });
  fs.writeFileSync(path.join(e.proj, '.git'), 'gitdir: ../elsewhere\n');
  const rw = run(e, '--no-git', '--no-questions');
  check('US-80: worktree (.git é arquivo): não quebra e avisa que pulou', rw.status === 0 && /post-commit hook skipped: this is a git worktree/.test(rw.stdout), rw.stdout.slice(-400) + rw.stderr.slice(-300));
  cleanup(e);
}

// ── US-82. With `core.hooksPath` (husky) git never runs .git/hooks: the Marvin does not install the graph hook
//     there, does not say `ok`, writes nothing in the hooksPath, and `--status` stops saying the hook is fine.
{
  const hookOf = (x) => path.join(x.proj, '.git', 'hooks', 'post-commit');
  const treeHash = (dir) => {   // names + contents of every file under dir
    const out = [];
    const walk = (d) => { for (const n of fs.readdirSync(d).sort()) { const p = path.join(d, n); const s = fs.statSync(p);
      if (s.isDirectory()) { out.push('D ' + path.relative(dir, p)); walk(p); } else out.push('F ' + path.relative(dir, p) + ' ' + fs.readFileSync(p, 'latin1').length + ' ' + fs.readFileSync(p, 'latin1')); } };
    walk(dir); return out.join('\n');
  };
  const mk = (name, hooksPath) => {
    const x = equipped(arena(name));
    spawnSync('git', ['init', '-q'], { cwd: x.proj });
    if (hooksPath !== undefined) spawnSync('git', ['config', 'core.hooksPath', hooksPath], { cwd: x.proj });
    fs.mkdirSync(path.join(x.proj, 'graphify-out'), { recursive: true });
    fs.writeFileSync(path.join(x.proj, 'graphify-out', 'graph.json'), JSON.stringify({ directed: true, nodes: [], edges: [] }));
    return x;
  };
  const exists = (x, ...p) => fs.existsSync(path.join(x.proj, ...p));
  const DESVIO = /core\.hooksPath=\.husky/;

  const a = mk('us82-husky', '.husky');
  const r1 = run(a, '--no-git', '--no-questions');
  check('US-82: core.hooksPath=.husky: nada em .git/hooks nem em .husky/', !exists(a, '.git', 'hooks', 'post-commit') && !exists(a, '.husky'), r1.stdout.slice(-500));
  check('US-82: avisa citando core.hooksPath, com a linha para colar e o --no-graph-hook, e sem o ok', DESVIO.test(r1.stdout) && /graphify update \./.test(r1.stdout) && /--no-graph-hook/.test(r1.stdout) && !/graph refreshes itself/.test(r1.stdout), r1.stdout.slice(-600));
  const s1 = run(a, '--status'), s2 = run(a, '--status', '--curto');
  check('US-82: --status completo alerta o desvio do core.hooksPath', DESVIO.test(s1.stdout) && !/sem o hook de post-commit do Marvin/.test(s1.stdout) && s1.status === 1, s1.stdout.slice(-500));
  check('US-82: --status --curto alerta o desvio do core.hooksPath', /core\.hooksPath desvia/.test(s2.stdout), s2.stdout.slice(-300));
  const t1 = treeHash(a.proj);
  run(a, '--no-git', '--no-questions');
  check('US-82: segunda rodada não escreve nada (árvore idêntica)', treeHash(a.proj) === t1);
  run(a, '--no-git', '--no-questions', '--dry-run');
  check('US-82: --dry-run não escreve nada', treeHash(a.proj) === t1);
  const rf = run(a, '--no-git', '--no-questions', '--graphify-git-hook');
  check('US-82: --graphify-git-hook com core.hooksPath também não escreve o hook', !exists(a, '.git', 'hooks', 'post-commit') && !exists(a, '.husky') && DESVIO.test(rf.stdout) && !/graph refreshes itself/.test(rf.stdout), rf.stdout.slice(-500));
  // the opt-out still silences everything
  const ro = run(a, '--no-git', '--no-questions', '--no-graph-hook');
  check('US-82: --no-graph-hook silencia o aviso e o --status', !DESVIO.test(ro.stdout) && !DESVIO.test(run(a, '--status').stdout), ro.stdout.slice(-300));
  cleanup(a);

  // a dead Marvin hook already in .git/hooks: warned about, not deleted
  const b = mk('us82-morto', '.husky');
  const morto = '#!/bin/sh\n# marvin — atualiza o grafo de código depois do commit.\ngraphify update . && node marvin.mjs --graph-docs\n';
  fs.mkdirSync(path.dirname(hookOf(b)), { recursive: true });
  fs.writeFileSync(hookOf(b), morto);
  const rb = run(b, '--no-git', '--no-questions');
  check('US-82: hook do Marvin morto em .git/hooks é avisado e não é apagado nem reescrito', fs.readFileSync(hookOf(b), 'utf8') === morto && /dead with this core\.hooksPath/.test(rb.stdout) && DESVIO.test(rb.stdout), rb.stdout.slice(-600));
  check('US-82: hook morto não engana o --status', DESVIO.test(run(b, '--status').stdout));
  cleanup(b);

  // the line Marvin tells the user to paste is recognised: no warn, --status does not alert, nothing written
  const p = mk('us82-colada', '.husky');
  fs.mkdirSync(path.join(p.proj, '.husky'));
  const colada = '#!/bin/sh\n{ graphify update . && node "/x/marvin.mjs" --graph-docs ; } &\n';
  fs.writeFileSync(path.join(p.proj, '.husky', 'post-commit'), colada);
  const rp = run(p, '--no-git', '--no-questions');
  check('US-82: linha colada no post-commit do hooksPath: sem warn do desvio, diz que nada há a fazer', !DESVIO.test(rp.stdout) && /already runs the refresh/.test(rp.stdout) && fs.readFileSync(path.join(p.proj, '.husky', 'post-commit'), 'utf8') === colada, rp.stdout.slice(-500));
  const sp = run(p, '--status');
  check('US-82: linha colada no post-commit do hooksPath: o --status não alerta', !DESVIO.test(sp.stdout) && !/sem o hook de post-commit do Marvin/.test(sp.stdout), sp.stdout.slice(-400));
  cleanup(p);

  // a commented-out paste does not count: the alert stays
  const q = mk('us82-comentada', '.husky');
  fs.mkdirSync(path.join(q.proj, '.husky'));
  fs.writeFileSync(path.join(q.proj, '.husky', 'post-commit'), '#!/bin/sh\n# { graphify update . && node "/x/marvin.mjs" --graph-docs ; } &\n');
  const rq = run(q, '--no-git', '--no-questions'), sq = run(q, '--status');
  check('US-82: linha colada mas comentada não conta: o warn e o alerta continuam', DESVIO.test(rq.stdout) && !/already runs the refresh/.test(rq.stdout) && DESVIO.test(sq.stdout), rq.stdout.slice(-400));
  cleanup(q);

  // husky 9: core.hooksPath=.husky/_ (generated, has the script `h`); the user's file is .husky/post-commit
  const h9 = mk('us82-husky9', '.husky/_');
  fs.mkdirSync(path.join(h9.proj, '.husky', '_'), { recursive: true });
  fs.writeFileSync(path.join(h9.proj, '.husky', '_', 'h'), '#!/bin/sh\n');
  const r9 = run(h9, '--no-git', '--no-questions'), s9 = run(h9, '--status');
  check('US-82: husky 9 (.husky/_): sem a linha, o aviso cita .husky/post-commit', /core\.hooksPath=\.husky\/_/.test(r9.stdout) && /add this line to \.husky\/post-commit/.test(r9.stdout) && /em \.husky\/post-commit/.test(s9.stdout), r9.stdout.slice(-500) + s9.stdout.slice(-300));
  fs.writeFileSync(path.join(h9.proj, '.husky', 'post-commit'), colada);
  const r9b = run(h9, '--no-git', '--no-questions'), s9b = run(h9, '--status');
  check('US-82: husky 9: com a linha em .husky/post-commit, sem warn e sem alerta', !/core\.hooksPath=/.test(r9b.stdout) && /\.husky\/post-commit already runs/.test(r9b.stdout) && !/core\.hooksPath=/.test(s9b.stdout), r9b.stdout.slice(-400) + s9b.stdout.slice(-300));
  cleanup(h9);

  // hooksPath pointing at .git/hooks itself, and no hooksPath at all: the US-80 behaviour
  const c = mk('us82-aponta-git-hooks', '.git/hooks');
  run(c, '--no-git', '--no-questions');
  check('US-82: core.hooksPath=.git/hooks instala o hook como antes', exists(c, '.git', 'hooks', 'post-commit'));
  cleanup(c);
  const d = mk('us82-sem-hookspath');
  const rd = run(d, '--no-git', '--no-questions');
  check('US-82: sem core.hooksPath o hook é instalado e o ok aparece', exists(d, '.git', 'hooks', 'post-commit') && /graph refreshes itself/.test(rd.stdout) && !/core\.hooksPath/.test(rd.stdout), rd.stdout.slice(-400));
  cleanup(d);
}

// ── US-150. The pre-push gate is opt-in: `--higiene-hook` records the consent line in ferramentas.md and installs
//     `.git/hooks/pre-push`; `--no-higiene-hook` removes the line and keeps the file. The hook is EXECUTED here, with `sh`, in
//     a temporary repository. It blocks only on exit 1 + the mark `marvin higiene: N problema(s)` with N > 0; every other failure
//     warns and lets the push go. A fake marvin stands in for each failure by swapping the command inside a copy of the hook.
//     Needs git and sh on PATH.
{
  if (spawnSync('git', ['--version']).status !== 0 || spawnSync('sh', ['-c', 'exit 0']).status !== 0) { console.log('  - US-150 pulado: precisa de git e sh no PATH (40 checks)'); skipped += 40; }
  else {
    const SELF = SCRIPT.replace(/\\/g, '/');
    const REL = '.git/hooks/pre-push';
    const ON = /^hook de higiene: ligado — escolha do dono; para desligar: marvin --no-higiene-hook\r?$/m;
    const count = (t) => (t.match(/^hook de higiene:/gm) || []).length;
    const strip = (r) => r.stdout.replace(/\x1b\[[0-9;]*m/g, '');
    const go = (x, ...flags) => run(x, '--no-git', '--no-questions', ...flags);
    const git = (x, ...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: x.proj, encoding: 'utf8' });
    const mk = (name) => { const x = arena(name); go(x); git(x, 'init', '-q'); return x; };
    const hookOf = (x) => path.join(x.proj, '.git', 'hooks', 'pre-push');
    const readHook = (x) => { try { return fs.readFileSync(hookOf(x), 'utf8'); } catch { return null; } };
    const recPath = (x) => path.join(x.proj, '.marvin', 'ferramentas.md');
    const recOf = (x) => { try { return fs.readFileSync(recPath(x), 'utf8'); } catch { return ''; } };
    const noteFile = (x) => path.join(x.proj, '.marvin', 'Memoria', 'onde_paramos.md');
    const porcelain = (x) => git(x, 'status', '--porcelain', '--untracked-files=all').stdout;
    const hookEnv = (x) => ({ ...hermeticEnv(), HOME: x.lar, USERPROFILE: x.lar, ...pathWith(NO_GRAPHIFY + path.delimiter + path.dirname(process.execPath)) });
    // stdin carries what git passes to a pre-push (refs); the hook must not depend on it
    const runHook = (x, file = REL, env = {}) => spawnSync('sh', [file], { cwd: x.proj, encoding: 'utf8', input: 'refs/heads/main 1 refs/heads/main 2\n', env: { ...hookEnv(x), ...env } });
    // a concluida US still listed in the note: the gate fails with exactly one problem
    const reprova = (x) => {
      const d = path.join(x.proj, '.marvin', 'Planejamento', 'Novos', 'US-901-feita');
      fs.mkdirSync(d, { recursive: true });
      fs.writeFileSync(path.join(d, 'Sobre.md'), '---\ntipo: us\nestado: concluida\npai: ../Sobre.md\n---\n# US-901 — x\n\n## Rumo\n\n- **01/01/2020** — andou\n');
      fs.appendFileSync(noteFile(x), '\n- [US-901](../Planejamento/Novos/US-901-feita/Sobre.md) — fechada\n');
    };

    // 1. consent: nothing without the line (also with --dry-run), the flag writes the line once and installs the hook
    const a = mk('us150-liga');
    const rec0 = recOf(a);
    const sem = go(a);
    check('US-150: sem consentimento o passo de instalação não escreve o pre-push, a linha nem fala do portão', readHook(a) === null && recOf(a) === rec0 && !/8c\./.test(strip(sem)), strip(sem).slice(-400));
    const dry = go(a, '--higiene-hook', '--dry-run');
    check('US-150: --higiene-hook --dry-run não escreve o hook nem a linha', dry.status === 0 && readHook(a) === null && recOf(a) === rec0, strip(dry).slice(-400));
    const r1 = go(a, '--higiene-hook');
    const h1 = readHook(a), rec1 = recOf(a);
    check('US-150: --higiene-hook grava a linha de consentimento, uma vez, com o texto combinado', ON.test(rec1) && count(rec1) === 1, rec1.slice(-300));
    check('US-150: o pre-push nasce com #!/bin/sh, assinatura própria (v1), sem \\r e fora do regex do hook do grafo',
      h1 !== null && h1.startsWith('#!/bin/sh\n') && /#\s+marvin\s+—\s+portão\s+de\s+higiene\s+\(v1\)/.test(h1) && !/\r/.test(h1) && !/#\s+marvin\s+—\s+atualiza\s+o\s+grafo/.test(h1), String(h1).slice(0, 200));
    check('US-150: o hook chama o marvin com --higiene --dry-run --no-questions </dev/null, caminho com /', h1 !== null && h1.includes('node "' + SELF + '" --higiene --dry-run --no-questions </dev/null 2>/dev/null'), String(h1).slice(-700));
    check('US-150: o cabeçalho ensina a pular uma vez, a desligar e diz que o portão lê a árvore de trabalho', /MARVIN_SKIP_HIGIENE=1/.test(h1) && /marvin --no-higiene-hook/.test(h1) && /ÁRVORE DE TRABALHO/.test(h1) && /não no que vai no push|não o que vai no push/.test(h1), String(h1).slice(0, 700));
    check('US-150: a instalação diz o que fez, como pular e como desligar, e que hoje o portão passa', /\.git\/hooks\/pre-push —/.test(strip(r1)) && /MARVIN_SKIP_HIGIENE=1/.test(strip(r1)) && /--no-higiene-hook/.test(strip(r1)) && /hoje o portão passa: 0 problema\(s\)/.test(strip(r1)), strip(r1).slice(-600));
    const mt = fs.statSync(hookOf(a)).mtimeMs;
    go(a, '--higiene-hook'); go(a);
    check('US-150: instalar de novo (com a flag e só pelo registro) não muda o hook nem a linha', readHook(a) === h1 && recOf(a) === rec1 && fs.statSync(hookOf(a)).mtimeMs === mt && count(recOf(a)) === 1);

    // 2. the hook, executed: a clean note passes, a concluida US in the note blocks, the skip works, nothing is written
    const pb0 = porcelain(a);
    const h0 = runHook(a);
    check('US-150: nota em ordem: o hook sai 0 e fica calado', h0.status === 0 && h0.stderr === '' && h0.stdout === '', h0.status + ' ' + h0.stderr);
    check('US-150: o hook não escreve nada com a nota em ordem (git status igual antes e depois)', porcelain(a) === pb0);
    const limpa = fs.readFileSync(noteFile(a));
    reprova(a);
    const pb1 = porcelain(a);
    const hb = runHook(a);
    check('US-150: US concluída na nota: o hook sai 1 mostrando o achado e a marca', hb.status === 1 && /onde_paramos\.md:\d+: US-901\S* está concluída e ainda na nota/.test(hb.stderr) && /^marvin higiene: 1 problema\(s\)$/m.test(hb.stderr) && /push bloqueado/.test(hb.stderr), hb.status + ' ' + hb.stderr);
    check('US-150: o hook que bloqueia também não escreve nada (git status igual antes e depois)', porcelain(a) === pb1);
    const hs = runHook(a, REL, { MARVIN_SKIP_HIGIENE: '1' });
    check('US-150: MARVIN_SKIP_HIGIENE=1 pula o portão (sai 0, sem barulho) com a nota reprovando', hs.status === 0 && hs.stderr === '', hs.status + ' ' + hs.stderr);
    const rl = go(a, '--higiene-hook');
    check('US-150: ao ligar com a nota reprovando, a instalação diz "hoje o push seria bloqueado: N problema(s)"', /hoje o push seria bloqueado: 1 problema\(s\)/.test(strip(rl)), strip(rl).slice(-500));

    // 3. turning it off: the line goes, the file stays, the hook then exits 0 on its own
    const off = go(a, '--no-higiene-hook');
    check('US-150: --no-higiene-hook tira a linha, não apaga o hook e manda apagá-lo à mão', count(recOf(a)) === 0 && readHook(a) === h1 && /apague o arquivo à mão/.test(strip(off)), strip(off).slice(-400));
    const hoff = runHook(a);
    check('US-150: sem a linha o hook que ficou sai 0 sem rodar o portão, mesmo com a nota reprovando', hoff.status === 0 && hoff.stderr === '', hoff.status + ' ' + hoff.stderr);
    go(a);
    check('US-150: a rodada seguinte, sem flag, não religa a linha nem reescreve o hook', count(recOf(a)) === 0 && readHook(a) === h1);
    const recOff = recOf(a);
    go(a, '--no-higiene-hook');
    check('US-150: repetir --no-higiene-hook não muda o ferramentas.md', recOf(a) === recOff);
    go(a, '--higiene-hook');
    check('US-150: --higiene-hook de novo religa: a linha volta uma vez e o hook segue o mesmo', count(recOf(a)) === 1 && ON.test(recOf(a)) && readHook(a) === h1);

    // 4. ferramentas.md with CRLF keeps only CRLF, on and off
    const c = mk('us150-crlf');
    fs.writeFileSync(recPath(c), recOf(c).replace(/\r?\n/g, '\r\n'));
    go(c, '--higiene-hook');
    const rc = recOf(c);
    check('US-150: ferramentas.md com CRLF ganha a linha uma vez e só com CRLF', ON.test(rc) && count(rc) === 1 && !/[^\r]\n/.test(rc), JSON.stringify(rc.slice(-200)));
    go(c, '--no-higiene-hook');
    check('US-150: ferramentas.md com CRLF perde a linha sem deixar LF solto', count(recOf(c)) === 0 && !/[^\r]\n/.test(recOf(c)), JSON.stringify(recOf(c).slice(-200)));
    cleanup(c);

    // 5. every other failure warns and lets the push go (fake marvins, swapped into a copy of the hook; the note is clean)
    fs.writeFileSync(noteFile(a), limpa);
    const fake = (nome, src) => { const f = path.join(a.base, nome + '.mjs'); fs.writeFileSync(f, src); return 'node "' + f.replace(/\\/g, '/') + '"'; };
    const via = (nome, cmd) => {
      const t = h1.replace('node "' + SELF + '"', () => cmd);
      fs.writeFileSync(path.join(a.proj, '.git', 'hooks', nome), t);
      return runHook(a, '.git/hooks/' + nome);
    };
    const avisa = (r) => r.status === 0 && /não rodou direito/.test(r.stderr) && /push liberado/.test(r.stderr);
    const f1 = via('f1', fake('f1', "console.log('boom'); process.exit(1);"));
    check('US-150: marvin que sai 1 sem a marca: o hook sai 0 com aviso', avisa(f1), f1.status + ' ' + f1.stderr);
    const f2 = via('f2', fake('f2', "console.log('marvin higiene: 0 problema(s)'); process.exit(1);"));
    check('US-150: sai 1 com a marca de 0 problemas: o hook sai 0', f2.status === 0, f2.status + ' ' + f2.stderr);
    const f3 = via('f3', fake('f3', "console.log('marvin higiene: 3 problema(s)'); process.exit(2);"));
    check('US-150: marca com N>0 mas código 2: o hook sai 0 (só o código 1 bloqueia)', f3.status === 0 && avisa(f3), f3.status + ' ' + f3.stderr);
    const f4 = via('f4', fake('f4', "console.log('xx marvin higiene: 5 problema(s)'); process.exit(1);"));
    check('US-150: a marca tem de ser a linha inteira: texto antes dela não bloqueia', f4.status === 0 && avisa(f4), f4.status + ' ' + f4.stderr);
    const f5 = via('f5', fake('f5', "process.stdout.write('.marvin/Memoria/onde_paramos.md:7: US-1 está concluída e ainda na nota — tire da nota\\r\\nmarvin higiene: 2 problema(s)\\r\\n'); process.exit(1);"));
    check('US-150: código 1 e a marca com N>0 (saída com CRLF) bloqueiam, mostrando o achado', f5.status === 1 && /onde_paramos\.md:7: US-1 está concluída/.test(f5.stderr) && /^marvin higiene: 2 problema\(s\)$/m.test(f5.stderr), f5.status + ' ' + JSON.stringify(f5.stderr));
    const f6 = via('f6', 'naoexiste-marvin-xyz');
    check('US-150: marvin ausente do PATH: o hook sai 0 com aviso', avisa(f6), f6.status + ' ' + f6.stderr);
    const f7 = via('f7', 'node "' + a.base.replace(/\\/g, '/') + '/nao/existe/marvin.mjs"');
    check('US-150: módulo não encontrado: o hook sai 0 com aviso', avisa(f7), f7.status + ' ' + f7.stderr);

    // 6. an old marvin ignores the unknown --higiene and would run the whole install: --dry-run keeps it from writing
    const src = fs.readFileSync(SCRIPT, 'utf8');
    const velho = path.join(a.base, 'marvin-velho.mjs');
    fs.writeFileSync(velho, src.replace("hasFlag('--higiene')", () => "hasFlag('--higiene-que-nao-existe')"));
    const pv0 = porcelain(a), recV = recOf(a), noteV = fs.readFileSync(noteFile(a), 'utf8');
    const rv = spawnSync(process.execPath, [velho, '--higiene', '--dry-run', '--no-questions'], { cwd: a.proj, encoding: 'utf8', input: '', env: hookEnv(a) });
    check('US-150: premissa: o marvin antigo ignora --higiene e roda a instalação inteira (sem a marca)', src.includes("hasFlag('--higiene')") && /1\. Stack detected/.test(rv.stdout) && !/marvin higiene:/.test(rv.stdout), rv.stdout.slice(0, 300));
    const fv = via('fv', 'node "' + velho.replace(/\\/g, '/') + '"');
    check('US-150: marvin antigo que ignora a flag não bloqueia: o hook sai 0 com aviso', avisa(fv), fv.status + ' ' + fv.stderr);
    check('US-150: o marvin antigo não escreve (git status, ferramentas.md e nota iguais antes e depois)', porcelain(a) === pv0 && recOf(a) === recV && fs.readFileSync(noteFile(a), 'utf8') === noteV);
    cleanup(a);

    // 7. someone else's pre-push is never touched: the line to paste is printed
    const b = mk('us150-alheio');
    const alheio = '#!/bin/sh\necho lint\n';
    fs.mkdirSync(path.dirname(hookOf(b)), { recursive: true });
    fs.writeFileSync(hookOf(b), alheio);
    const rb = go(b, '--higiene-hook'); go(b);
    check('US-150: pre-push alheio fica intocado byte a byte, na instalação e na rodada seguinte', readHook(b) === alheio);
    check('US-150: pre-push alheio: avisa e imprime a linha para colar', /já existe um pre-push/.test(strip(rb)) && strip(rb).includes('--higiene --dry-run --no-questions </dev/null 2>/dev/null)') && /grep -Eq/.test(strip(rb)) && !/\|\| exit 1/.test(strip(rb)), strip(rb).slice(-500));
    cleanup(b);

    // 8. core.hooksPath (husky): git never runs .git/hooks. Nothing is written, the line is printed (US-82 mold)
    const hp = mk('us150-hookspath');
    git(hp, 'config', 'core.hooksPath', '.husky');
    const rh = go(hp, '--higiene-hook');
    check('US-150: core.hooksPath=.husky: nada em .git/hooks nem em .husky/, só o aviso e a linha para colar', readHook(hp) === null && !fs.existsSync(path.join(hp.proj, '.husky')) && /core\.hooksPath=\.husky/.test(strip(rh)) && /grep -Eq/.test(strip(rh)) && !/\|\| exit 1/.test(strip(rh)) && !/o push só passa/.test(strip(rh)), strip(rh).slice(-500));
    fs.mkdirSync(path.join(hp.proj, '.husky'));
    fs.writeFileSync(path.join(hp.proj, '.husky', 'pre-push'), '#!/bin/sh\n' + 'o=$(node "' + SELF + '" --higiene --dry-run --no-questions </dev/null 2>/dev/null); printf \'%s\\n\' "$o" | grep -Eq \'^marvin higiene: [1-9]\' && { printf \'%s\\n\' "$o" >&2; exit 1; } || true' + '\n');
    // the pasted line, executed for real: blocks only on a marker with N > 0; a moved clone or a crash lets the push go
    const pasted = (m) => 'o=$(node "' + m + '" --higiene --dry-run --no-questions </dev/null 2>/dev/null); printf \'%s\\n\' "$o" | grep -Eq \'^marvin higiene: [1-9]\' && { printf \'%s\\n\' "$o" >&2; exit 1; } || true';
    const badM = path.join(hp.proj, 'bad.mjs'), okM = path.join(hp.proj, 'ok.mjs');
    fs.writeFileSync(badM, 'console.log("marvin higiene: 2 problema(s)"); process.exit(1);\n');
    fs.writeFileSync(okM, 'console.log("marvin higiene: 0 problema(s)");\n');
    const runPasted = (m) => spawnSync('sh', ['-c', pasted(m.split(path.sep).join('/'))], { encoding: 'utf8' }).status;
    check('US-150: a linha colada bloqueia (1) com a marca N>0 e deixa passar (0) com N=0, com clone movido e com crash', runPasted(badM) === 1 && runPasted(okM) === 0 && runPasted(path.join(hp.proj, 'nao-existe.mjs')) === 0, [runPasted(badM), runPasted(okM)].join(','));
    const rh2 = go(hp, '--higiene-hook');
    check('US-150: linha colada no pre-push do hooksPath: diz que já roda o portão e não avisa o desvio', /\.husky\/pre-push já roda o portão/.test(strip(rh2)) && !/core\.hooksPath=\.husky/.test(strip(rh2)), strip(rh2).slice(-400));
    cleanup(hp);
    const hd = mk('us150-hookspath-morto');
    git(hd, 'config', 'core.hooksPath', '.husky');
    const morto = '#!/bin/sh\n# marvin — portão de higiene (v1)\nexit 0\n';
    fs.mkdirSync(path.dirname(hookOf(hd)), { recursive: true });
    fs.writeFileSync(hookOf(hd), morto);
    const rd = go(hd, '--higiene-hook');
    check('US-150: hook do Marvin morto em .git/hooks com core.hooksPath: avisado e deixado como está', readHook(hd) === morto && /está morto com este core\.hooksPath/.test(strip(rd)), strip(rd).slice(-500));
    cleanup(hd);

    // 9. a git worktree (`.git` is a FILE): no crash, no hook, a warning
    const w = mk('us150-worktree');
    fs.rmSync(path.join(w.proj, '.git'), { recursive: true, force: true });
    fs.writeFileSync(path.join(w.proj, '.git'), 'gitdir: ../elsewhere\n');
    const rw = go(w, '--higiene-hook');
    check('US-150: worktree (.git é arquivo): não quebra, avisa que pulou e não escreve hook', rw.status === 0 && /worktree/.test(strip(rw)) && fs.statSync(path.join(w.proj, '.git')).isFile(), strip(rw).slice(-400) + rw.stderr.slice(-300));
    cleanup(w);

    // 10. versions: an older signature is rewritten; the same or a newer one is left alone (no byte comparison: the command
    //     changes between a clone and npx, and a byte comparison would erase the user's edit)
    const v = mk('us150-versao');
    go(v, '--higiene-hook');
    const novo = readHook(v);
    fs.writeFileSync(hookOf(v), novo.replace('(v1)', '(v0)') + '# editado pelo usuário\n');
    go(v);
    check('US-150: assinatura de versão menor é reescrita pela versão atual', readHook(v) === novo, String(readHook(v)).slice(0, 200));
    const editado = novo + '# editado pelo usuário\n';
    fs.writeFileSync(hookOf(v), editado);
    go(v);
    check('US-150: mesma versão: nada é reescrito, a edição do usuário fica', readHook(v) === editado);
    const maior = novo.replace('(v1)', '(v9)');
    fs.writeFileSync(hookOf(v), maior);
    go(v);
    check('US-150: versão maior que a deste marvin também fica como está', readHook(v) === maior);
    cleanup(v);
  }
}

// ── US-88: the commit lock (.claude/hooks/trava-commit.mjs), run with simulated stdin.
{
  const hook = path.join(HERE, '.claude', 'hooks', 'trava-commit.mjs');
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'marvin-us88-'));
  spawnSync('git', ['init', '-q', '.'], { cwd: repo });
  const files = ['marvin.mjs', 'teste.mjs', 'package.json'];
  for (const f of files) fs.writeFileSync(path.join(repo, f), f + ' v1\n');
  const markFile = path.join(repo, '.git', 'marvin-teste-passou');
  const hashOf = () => files.reduce((h, f) => h.update(fs.readFileSync(path.join(repo, f))), crypto.createHash('sha1')).digest('hex');
  const hookRun = (command, raw) => spawnSync('node', [hook], { input: raw ?? JSON.stringify({ tool_input: { command }, cwd: repo }), encoding: 'utf8' });

  check('US-88: comando sem git commit passa', hookRun('git status').status === 0);
  const noMark = hookRun('git commit -m x');
  check('US-88: git commit sem marca bloqueia (exit 2) e cita node teste.mjs', noMark.status === 2 && /node teste\.mjs/.test(noMark.stderr), noMark.status + ' ' + noMark.stderr);
  fs.writeFileSync(markFile, hashOf());
  check('US-88: git commit com a marca igual ao hash passa', hookRun('git commit -m x').status === 0);
  fs.writeFileSync(path.join(repo, 'marvin.mjs'), 'marvin.mjs v2\n');
  check('US-88: edição depois da marca bloqueia de novo', hookRun('git commit -m x').status === 2);
  check('US-88: JSON inválido no stdin libera (erro próprio nunca bloqueia)', hookRun('', 'isto não é json').status === 0);
  check('US-88: node teste.mjs && git commit passa (o teste gateia no mesmo comando)', hookRun('node teste.mjs && git commit -m x').status === 0);
  check('US-88: node teste.mjs ; git commit continua bloqueado', hookRun('node teste.mjs ; git commit -m x').status === 2);
  fs.rmSync(repo, { recursive: true, force: true });
}

// ── US-137. The fixed context counts name + description of .claude/agents and .claude/skills (body does not),
//     split in "from the ECC" (`# origem: ECC` mark; skill whose id is in the catalog clone) and "from the project".
{
  const a = arena('desc137');
  fs.mkdirSync(path.join(a.lar, '.claude', 'plugins', 'marketplaces', 'ecc', 'skills', 'python-patterns'), { recursive: true });   // catalog clone: a skill of the same id came from it
  run(a, '--no-git');
  const lineOf = (out, label) => { const m = out.match(new RegExp('^\\s*(\\d+) tk  \\.claude/agents \\+ skills descriptions \\(' + label, 'm')); return m ? Number(m[1]) : null; };
  const none = run(a, '--dry-run');
  check('US-137: sem .claude/ não aparece linha nem erro', none.status === 0 && lineOf(none.stdout, 'from') === null && !/descriptions/.test(none.stdout));

  const put = (rel, txt) => { const f = path.join(a.proj, '.claude', ...rel.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, txt); };
  const d = (n) => 'd'.repeat(n);
  const body = (n) => '\n# Corpo\n' + 'x'.repeat(n) + '\n';
  put('agents/alfa.md', `---\nname: alfa\ndescription: ${d(402)}\n---\n` + body(10));
  put('agents/beta.md', `---\nname: beta\ndescription: "${d(301)}"\n# origem: ECC (MIT) — fixture\n---\n` + body(10));
  put('agents/gama.md', '---\r\nname: gama\r\ndescription: >\r\n  linha um\r\n  linha dois\r\n---\r\n' + body(10));
  put('agents/README.md', `---\nname: leia\ndescription: ${d(900)}\n---\n`);
  put('skills/local-x/SKILL.md', `---\nname: local-x\ndescription: '${d(200)}'\n---\n` + body(10));
  put('skills/python-patterns/SKILL.md', `---\nname: python-patterns\ndescription: ${d(100)}\n---\n` + body(10));
  const tk = (n) => Math.round(n / 4);
  const out1 = run(a, '--dry-run').stdout;
  const wantProj = tk((4 + 402) + (4 + 'linha um linha dois'.length) + (7 + 200));
  const wantEcc = tk((4 + 301) + (15 + 100));
  check('US-137: "do projeto" soma name + description (CRLF, bloco dobrado, aspas)', lineOf(out1, 'from the project') === wantProj, out1.slice(-700));
  check('US-137: "do ECC" soma o agente com a marca e a skill do catálogo; README.md fica fora', lineOf(out1, 'from the ECC') === wantEcc, out1.slice(-700));
  const total1 = Number((out1.match(/^\s*(\d+) tk  loads in EVERY session/m) || [])[1]);
  put('agents/alfa.md', `---\nname: alfa\ndescription: ${d(402)}\n---\n` + body(40000));
  put('skills/local-x/SKILL.md', `---\nname: local-x\ndescription: '${d(200)}'\n---\n` + body(40000));
  const out2 = run(a, '--dry-run').stdout;
  check('US-137: corpo grande não muda o número', lineOf(out2, 'from the project') === wantProj && lineOf(out2, 'from the ECC') === wantEcc && Number((out2.match(/^\s*(\d+) tk  loads in EVERY session/m) || [])[1]) === total1);
  const st = run(a, '--status');
  check('US-137: --status traz as duas linhas e o total fecha', /descriptions \(from the ECC/.test(st.stdout) && /descriptions \(from the project/.test(st.stdout) && /loads in EVERY session/.test(st.stdout));
  cleanup(a);
}

// ── US-136. ECC on demand: the install copies nothing from the catalog (default) and `marvin --ecc [<id>]` lists / copies.
// `ecc modo: tudo` (a loose line in ferramentas.md) restores the copy by stack. Hermetic: fake catalog under the arena's HOME.
{
  const agent = (name, desc) => '---\nname: ' + name + '\ndescription: ' + desc + '\nmodel: opus\n---\n\n# ' + name + '\n';
  const cat = {
    'agents/tdd-guide.md': agent('tdd-guide', 'TDD specialist. Use PROACTIVELY when writing new features.'),
    'agents/build-error-resolver.md': agent('build-error-resolver', 'Build error specialist. MUST BE USED for broken builds.'),
    'agents/planner.md': agent('planner', 'Planning. Use PROACTIVELY.'),
    'skills/council/SKILL.md': '---\nname: council\n---\n',
    'skills/council/ref/extra.md': 'extra\n',
    'skills/python-patterns/SKILL.md': '---\nname: python-patterns\n---\n',
  };
  const mk = (name, modo) => {
    const x = arena(name);
    fs.writeFileSync(path.join(x.proj, 'tsconfig.json'), '{}\n');
    fs.writeFileSync(path.join(x.proj, 'package.json'), '{"name":"cobaia","scripts":{"build":"tsc"}}\n');
    equipped(x, cat, false);
    if (modo) { fs.mkdirSync(path.join(x.proj, '.marvin'), { recursive: true }); fs.writeFileSync(path.join(x.proj, '.marvin', 'ferramentas.md'), '---\nname: ferramentas\n---\n' + modo + '\n'); }
    return x;
  };
  const clau = (x) => path.join(x.proj, '.claude');
  const snap = (dir) => { const out = []; const walk = (d) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch {} for (const e of es.sort((p, q) => p.name < q.name ? -1 : 1)) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out.push(p + '=' + fs.readFileSync(p, 'utf8')); } }; walk(dir); return JSON.stringify(out); };
  const ag = (x, id) => fs.existsSync(path.join(clau(x), 'agents', id + '.md'));
  const sk = (x, id) => fs.existsSync(path.join(clau(x), 'skills', id));

  // default (no `ecc modo:` line): on demand
  const a = mk('us136-demanda');
  fs.writeFileSync(path.join(a.proj, 'CLAUDE.md'), 'Use `/council` para decidir.\n');
  const r1 = run(a, '--no-git', '--no-questions');
  check('US-136: sem a linha `ecc modo:` a instalação não copia agente nem skill do catálogo, e diz o comando',
        r1.status === 0 && !ag(a, 'tdd-guide') && !ag(a, 'build-error-resolver') && !sk(a, 'council')
        && /ecc: catalog ready \(on demand\)[^\n]*marvin --ecc/.test(r1.stdout), r1.stdout.slice(-600));
  check('US-136: a skill citada que o catálogo tem vira só aviso com o comando, sem copiar', /`\/council` cited in CLAUDE\.md[^\n]*marvin --ecc council/.test(r1.stdout) && !sk(a, 'council'));
  const recA = fs.readFileSync(path.join(a.proj, '.marvin', 'ferramentas.md'), 'utf8');
  check('US-136: o registro novo documenta o modo e o comando, e a linha solta não vem escrita',
        /ECC sob demanda/.test(recA) && /marvin --ecc <id>/.test(recA) && /ecc modo: tudo/.test(recA) && !/^[ \t>*-]*`?ecc modo:/m.test(recA), recA.slice(0, 900));
  const st = run(a, '--status', '--curto').stdout;
  check('US-136: --status em sob demanda não acusa agente nem skill do ECC faltando', !/do ECC faltando/.test(st), st);

  // --ecc list: read-only
  const before = snap(a.proj);
  const rl = run(a, '--ecc');
  check('US-136: `--ecc` lista o que o plano sugere, com model · effort e se está copiado, e não escreve nada',
        rl.status === 0 && /agent +tdd-guide \(sonnet · medium\) — not copied/.test(rl.stdout) && /agent +build-error-resolver \(sonnet · medium\) — not copied/.test(rl.stdout)
        && !/planner/.test(rl.stdout) && !/AI availability/.test(rl.stdout + (rl.stderr || '')) && snap(a.proj) === before, rl.stdout.slice(-600));

  // --ecc <id>[,<id>]: agent (matrix + blocks) and skill (whole folder)
  const rc = run(a, '--ecc', 'tdd-guide,council');
  const tdd = ag(a, 'tdd-guide') ? fs.readFileSync(path.join(clau(a), 'agents', 'tdd-guide.md'), 'utf8') : '';
  check('US-136: `--ecc <id>,<id>` copia o agente com model/effort da matriz e os blocos, e a skill inteira',
        rc.status === 0 && /^model: sonnet$/m.test(tdd) && /^effort: medium$/m.test(tdd) && !/PROACTIVELY/.test(tdd) && /## Devolução: etapa mais difícil/.test(tdd) && /## Escopo mínimo/.test(tdd)
        && fs.existsSync(path.join(clau(a), 'skills', 'council', 'ref', 'extra.md')) && !ag(a, 'build-error-resolver'), rc.stdout.slice(-500));
  check('US-136: depois de copiado, `--ecc` mostra "already copied"', /tdd-guide[^\n]*already copied/.test(run(a, '--ecc').stdout));
  const afterCopy = snap(a.proj);
  const rc2 = run(a, '--ecc', 'tdd-guide,council');
  check('US-136: `--ecc <id>` é idempotente: destino existente não é tocado', rc2.status === 0 && snap(a.proj) === afterCopy && /already exists/.test(rc2.stdout), rc2.stdout.slice(-400));
  fs.writeFileSync(path.join(clau(a), 'agents', 'tdd-guide.md'), 'do humano\n');
  run(a, '--ecc', 'tdd-guide');
  check('US-136: agente editado pelo humano não é reescrito', fs.readFileSync(path.join(clau(a), 'agents', 'tdd-guide.md'), 'utf8') === 'do humano\n');

  // ids: `ecc fora:`, outside the catalog, invalid, `--ecc=<id>`
  fs.appendFileSync(path.join(a.proj, '.marvin', 'ferramentas.md'), '\necc fora: build-error-resolver\n');
  const rf = run(a, '--ecc', 'build-error-resolver,nada,../x,planner');
  check('US-136: id em `ecc fora:`, fora do catálogo ou inválido vira aviso e segue; o id bom é copiado',
        rf.status === 0 && !ag(a, 'build-error-resolver') && /build-error-resolver is in `ecc fora:`/.test(rf.stdout) && /nada is neither an agent nor a skill/.test(rf.stdout)
        && /"\.\.\/x" is not a valid id/.test(rf.stdout) && ag(a, 'planner') && /^model: opus$/m.test(fs.readFileSync(path.join(clau(a), 'agents', 'planner.md'), 'utf8')), rf.stdout.slice(-600));
  check('US-136: a lista marca o id que está em `ecc fora:`', /build-error-resolver[^\n]*in `ecc fora:`/.test(run(a, '--ecc').stdout));
  const re = run(a, '--ecc=python-patterns');
  check('US-136: `--ecc=<id>` também copia', re.status === 0 && sk(a, 'python-patterns'), re.stdout.slice(-300));
  cleanup(a);

  // dry-run writes nothing; no catalog = warning and exit 0
  const d = mk('us136-dry');
  const rd = run(d, '--ecc', 'tdd-guide,council', '--dry-run');
  check('US-136: `--ecc <id> --dry-run` não escreve nada e sai 0', rd.status === 0 && !fs.existsSync(clau(d)) && !fs.existsSync(path.join(d.proj, '.marvin')), rd.stdout.slice(-400));
  cleanup(d);
  const n = arena('us136-sem-catalogo');
  const rn = [run(n, '--ecc'), run(n, '--ecc', 'tdd-guide')];
  check('US-136: sem catálogo, `--ecc` e `--ecc <id>` avisam e saem 0 sem escrever', rn.every(r => r.status === 0 && /ecc: catalog not found/.test(r.stdout)) && !fs.existsSync(clau(n)) && !fs.existsSync(path.join(n.proj, '.marvin')), rn[1].stdout.slice(-300));
  cleanup(n);

  // `tudo`: the old behavior, in the plain, backtick and list-item forms
  for (const [nome, linha] of [['simples', 'ecc modo: tudo'], ['em crase', '`ecc modo: tudo`'], ['item de lista', '- ecc modo: tudo']]) {
    const t = mk('us136-tudo', linha);
    const rt = run(t, '--no-git', '--no-questions');
    check('US-136: `ecc modo: tudo` (' + nome + ') copia por stack na instalação, como antes',
          rt.status === 0 && ag(t, 'tdd-guide') && ag(t, 'build-error-resolver') && !ag(t, 'planner') && !/catalog ready \(on demand\)/.test(rt.stdout), rt.stdout.slice(-500));
    if (nome === 'simples') {
      fs.rmSync(path.join(clau(t), 'agents', 'tdd-guide.md'));
      check('US-136: em `tudo`, o --status acusa o agente do ECC faltando, como hoje', /agente do ECC faltando/.test(run(t, '--status', '--curto').stdout));
    }
    cleanup(t);
  }
  const s = mk('us136-sobdemanda-explicito', 'ecc modo: sob demanda');
  run(s, '--no-git', '--no-questions');
  check('US-136: `ecc modo: sob demanda` explícito também não copia', !ag(s, 'tdd-guide') && !ag(s, 'build-error-resolver'));
  cleanup(s);

  // UPDATES: a record without the new note is warned (desde 3.5.0), a new one is not
  const u = mk('us136-updates');
  run(u, '--no-git', '--no-questions');
  const recU = path.join(u.proj, '.marvin', 'ferramentas.md');
  const novo = run(u, '--no-git', '--no-questions').stdout;
  fs.writeFileSync(recU, fs.readFileSync(recU, 'utf8').replace(/ECC\s+sob\s+demanda/g, 'ECC x'));
  const velho = run(u, '--no-git', '--no-questions').stdout;
  check('US-136: o passo 10 avisa o registro sem a nota (desde 3.5.0) e não avisa o novo',
        /ferramentas\.md — missing the "ECC sob demanda" note[^\n]*\(desde 3\.5\.0\)/.test(velho) && !/"ECC sob demanda" note/.test(novo), velho.slice(-500));
  cleanup(u);
}

// ── US-136C. `marvin --ecc --remover <id>[,<id>] | --todos [--forcar]`: removes ECC copies, records the id in `ecc fora:`.
{
  const agent = (name, desc) => '---\nname: ' + name + '\ndescription: ' + desc + '\nmodel: opus\n---\n\n# ' + name + '\n';
  const cat = {
    'agents/tdd-guide.md': agent('tdd-guide', 'TDD specialist. Use PROACTIVELY when writing new features.'),
    'agents/build-error-resolver.md': agent('build-error-resolver', 'Build error specialist.'),
    'agents/planner.md': agent('planner', 'Planning. Use PROACTIVELY.'),
    'skills/council/SKILL.md': '---\nname: council\ndescription: Decide with a council.\n---\n',
    'skills/council/ref/extra.md': 'extra\n',
    'skills/python-patterns/SKILL.md': '---\nname: python-patterns\ndescription: Python idioms.\n---\n',
  };
  const REC0 = '---\nname: ferramentas\n---\nTexto do registro.\n';
  const mk = (name, rec) => {
    const x = arena(name);
    fs.writeFileSync(path.join(x.proj, 'tsconfig.json'), '{}\n');
    fs.writeFileSync(path.join(x.proj, 'package.json'), '{"name":"cobaia","scripts":{"build":"tsc"}}\n');
    equipped(x, cat, false);
    if (rec !== null) { fs.mkdirSync(path.join(x.proj, '.marvin'), { recursive: true }); fs.writeFileSync(path.join(x.proj, '.marvin', 'ferramentas.md'), rec); }
    return x;
  };
  const clau = (x) => path.join(x.proj, '.claude');
  const recOf = (x) => path.join(x.proj, '.marvin', 'ferramentas.md');
  const rd = (x) => fs.readFileSync(recOf(x), 'utf8');
  const fora = (x) => (rd(x).match(/^ecc fora:.*$/gm) || []);
  const ag = (x, id) => fs.existsSync(path.join(clau(x), 'agents', id + '.md'));
  const sk = (x, id) => fs.existsSync(path.join(clau(x), 'skills', id));
  const snap = (dir) => { const out = []; const walk = (d) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch {} for (const e of es.sort((p, q) => p.name < q.name ? -1 : 1)) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out.push(p + '=' + fs.readFileSync(p, 'utf8')); } }; walk(dir); return JSON.stringify(out); };
  const rem = (x, ...a) => run(x, '--ecc', '--remover', ...a);

  const a = mk('us136c-a', REC0);
  run(a, '--ecc', 'tdd-guide,build-error-resolver,council,python-patterns,planner');
  fs.writeFileSync(path.join(clau(a), 'agents', 'meu.md'), '---\nname: meu\ndescription: do projeto\n---\n');
  fs.mkdirSync(path.join(clau(a), 'skills', 'minha'), { recursive: true });
  fs.writeFileSync(path.join(clau(a), 'skills', 'minha', 'SKILL.md'), '---\nname: minha\n---\n');

  // list: what is copied, removable or not, and the token line
  fs.appendFileSync(path.join(clau(a), 'agents', 'build-error-resolver.md'), '\nlinha local\n');
  const rl = run(a, '--ecc').stdout;
  check('US-136C: `--ecc` lista o que foi copiado do ECC, removível ou editado, com o total de tokens, sem listar o do projeto',
        /copied from the ECC in this project/.test(rl) && /agent +tdd-guide — removable/.test(rl) && /agent +build-error-resolver — edited or catalog changed/.test(rl)
        && /skill +council — removable/.test(rl) && /~\d+ tk of descriptions/.test(rl) && !/ meu —/.test(rl) && !/ minha —/.test(rl), rl.slice(-900));

  // intact agent: removed, line born at the end of the record
  const r1 = rem(a, 'tdd-guide');
  check('US-136C: remove o agente intacto e anota `ecc fora:` (linha ausente → linha nova no fim)',
        r1.status === 0 && !ag(a, 'tdd-guide') && rd(a) === REC0 + 'ecc fora: tdd-guide\n', r1.stdout.slice(-400) + rd(a));
  // intact skill: removed; the line grows without duplicating
  const r2 = rem(a, 'council');
  check('US-136C: remove a skill intacta (pasta inteira) e acrescenta o id na linha existente', r2.status === 0 && !sk(a, 'council') && fora(a).length === 1 && fora(a)[0] === 'ecc fora: tdd-guide, council', r2.stdout.slice(-400) + rd(a));
  const before = snap(a.proj), r3 = rem(a, 'tdd-guide');
  check('US-136C: idempotente: já removido vira info "already removed" e nada muda', r3.status === 0 && /tdd-guide — already removed/.test(r3.stdout) && snap(a.proj) === before, r3.stdout.slice(-300));
  const r4 = rem(a, 'nunca-copiado');
  check('US-136C: id sem cópia (e sem `ecc fora:`) é aviso, exit 0', r4.status === 0 && /nunca-copiado has no copy/.test(r4.stdout) && snap(a.proj) === before, r4.stdout.slice(-300));

  // the project's own: never removed
  const r5 = rem(a, 'meu,minha', '--forcar');
  check('US-136C: agente sem a marca e skill fora do catálogo são do projeto: nunca removidos, nem com --forcar',
        r5.status === 0 && ag(a, 'meu') && sk(a, 'minha') && (r5.stdout.match(/is not an ECC copy/g) || []).length === 2 && snap(a.proj) === before, r5.stdout.slice(-500));

  // edited: kept without --forcar, removed with it
  const r6 = rem(a, 'build-error-resolver');
  check('US-136C: agente editado não é removido sem --forcar, é listado, e o id não é anotado',
        r6.status === 0 && ag(a, 'build-error-resolver') && /edited, or the catalog changed[^\n]*--forcar/.test(r6.stdout) && !/build-error-resolver/.test(rd(a)), r6.stdout.slice(-400));
  const r7 = rem(a, 'build-error-resolver', '--forcar');
  check('US-136C: com --forcar o agente editado é removido e anotado', r7.status === 0 && !ag(a, 'build-error-resolver') && fora(a)[0] === 'ecc fora: tdd-guide, council, build-error-resolver', r7.stdout.slice(-300) + rd(a));

  // skill with an extra file: kept; `--todos`: only what is intact; `=` form with --forcar
  fs.writeFileSync(path.join(clau(a), 'skills', 'python-patterns', 'meu-extra.md'), 'a mão\n');
  const r8 = rem(a, '--todos');
  check('US-136C: `--todos` remove as cópias intactas (planner) e mantém a skill com arquivo extra',
        r8.status === 0 && !ag(a, 'planner') && sk(a, 'python-patterns') && /python-patterns — edited/.test(r8.stdout) && /planner/.test(fora(a)[0]) && ag(a, 'meu') && sk(a, 'minha'), r8.stdout.slice(-500));
  const r9 = run(a, '--ecc', '--remover=python-patterns', '--forcar');
  check('US-136C: `--remover=<ids>` com --forcar remove a skill editada', r9.status === 0 && !sk(a, 'python-patterns') && /python-patterns/.test(fora(a)[0]), r9.stdout.slice(-300));

  // invalid id (traversal): nothing outside the folders is touched
  fs.writeFileSync(path.join(clau(a), 'x.md'), 'fora da pasta\n');
  const before2 = snap(a.proj), r10 = rem(a, '../x,..,a/b');
  check('US-136C: id inválido (`../x`) é recusado antes de montar caminho, e nada é tocado', r10.status === 0 && (r10.stdout.match(/is not a valid id/g) || []).length === 3 && snap(a.proj) === before2, r10.stdout.slice(-400));
  const ru = rem(a);
  check('US-136C: sem id nem --todos é erro de uso (exit 1) e não escreve', ru.status === 1 && /usage: marvin --ecc --remover/.test(ru.stdout) && snap(a.proj) === before2, ru.stdout.slice(-300));
  check('US-136C: o remover não monta nada nem pergunta (sem aviso de disponibilidade)', !/AI availability/.test(r1.stdout + (r1.stderr || '')) && !fs.existsSync(path.join(a.proj, '.marvin', '.local')));
  cleanup(a);

  // `ecc fora:` styles and line endings
  const b = mk('us136c-crlf', '---\r\nname: ferramentas\r\n---\r\necc fora: x-antigo\r\ntexto\r\n');
  run(b, '--ecc', 'tdd-guide,council,planner');
  rem(b, 'tdd-guide');
  const tb = rd(b);
  check('US-136C: linha existente em CRLF: o id entra no fim da linha e nenhum LF solto aparece', /^ecc fora: x-antigo, tdd-guide\r$/m.test(tb) && !/(^|[^\r])\n/.test(tb), JSON.stringify(tb));
  fs.writeFileSync(recOf(b), rd(b).replace('x-antigo, tdd-guide', 'x-antigo, planner, tdd-guide'));
  const bs = snap(b.proj); rem(b, 'planner');
  check('US-136C: id que já estava na linha não é duplicado', !ag(b, 'planner') && /^ecc fora: x-antigo, planner, tdd-guide\r$/m.test(rd(b)) && snap(b.proj) !== bs);
  cleanup(b);
  const c = mk('us136c-crlf2', '---\r\nname: ferramentas\r\n---\r\nsem fim de linha');
  run(c, '--ecc', 'tdd-guide');
  rem(c, 'tdd-guide');
  check('US-136C: registro CRLF sem a linha e sem quebra final: a linha nova vem com CRLF', rd(c) === '---\r\nname: ferramentas\r\n---\r\nsem fim de linha\r\necc fora: tdd-guide\r\n', JSON.stringify(rd(c)));
  cleanup(c);
  const d = mk('us136c-crase', '---\nname: ferramentas\n---\n- `ecc fora: x-antigo`\n');
  run(d, '--ecc', 'tdd-guide');
  rem(d, 'tdd-guide');
  check('US-136C: linha em crase e item de lista: o id entra antes da crase final', /^- `ecc fora: x-antigo, tdd-guide`$/m.test(rd(d)), rd(d));
  cleanup(d);

  // registry absent: the removal happens, the record is NOT created, and it warns
  const g = mk('us136c-sem-registro', null);
  run(g, '--ecc', 'tdd-guide');
  const rg = rem(g, 'tdd-guide');
  check('US-136C: sem o registro remove, avisa e não cria `.marvin/ferramentas.md`', rg.status === 0 && !ag(g, 'tdd-guide') && /ferramentas\.md not found/.test(rg.stdout) && !fs.existsSync(path.join(g.proj, '.marvin')), rg.stdout.slice(-300));
  cleanup(g);

  // dry-run: says what it would remove, writes nothing
  const f = mk('us136c-dry', REC0);
  run(f, '--ecc', 'tdd-guide,council');
  const bf = snap(f.proj), rf = rem(f, '--todos', '--dry-run');
  check('US-136C: `--dry-run` diz o que removeria e não remove nem escreve o registro',
        rf.status === 0 && /would remove \.claude\/agents\/tdd-guide\.md/.test(rf.stdout) && /would remove \.claude\/skills\/council/.test(rf.stdout) && snap(f.proj) === bf, rf.stdout.slice(-500));
  cleanup(f);

  // symlink/junction inside a skill: not removed (only if the OS lets the test create one)
  const e = mk('us136c-link', REC0);
  run(e, '--ecc', 'council');
  const alvo = fs.mkdtempSync(path.join(os.tmpdir(), 'marvin-teste-alvo-'));
  fs.writeFileSync(path.join(alvo, 'precioso.txt'), 'nao apagar\n');
  const lnk = path.join(clau(e), 'skills', 'council', 'ref', 'ln');
  let linked = true; try { fs.symlinkSync(alvo, lnk, 'junction'); } catch { linked = false; }
  if (linked) {
    const re = rem(e, 'council', '--forcar');
    check('US-136C: skill com symlink/junction dentro não é removida (nem com --forcar) e o alvo do link fica intacto',
          re.status === 0 && sk(e, 'council') && fs.existsSync(path.join(alvo, 'precioso.txt')) && /symlink\/junction[^\n]*not removed/.test(re.stdout) && !/council/.test(rd(e)), re.stdout.slice(-300));
    try { fs.unlinkSync(lnk); } catch { try { fs.rmdirSync(lnk); } catch {} }
  } else check('US-136C: (SO sem permissão para criar symlink: caso pulado)', true);
  fs.rmSync(alvo, { recursive: true, force: true });
  cleanup(e);

  // link ABOVE the copy (`.claude/skills` is a junction/symlink to a folder outside the project) and AT the copy: never removed, even forced
  const k = mk('us136c-link-acima', REC0);
  run(k, '--ecc', 'council,tdd-guide');
  const fora2 = fs.mkdtempSync(path.join(os.tmpdir(), 'marvin-teste-fora-'));
  fs.renameSync(path.join(clau(k), 'skills'), path.join(fora2, 'skills'));
  let up = true; try { fs.symlinkSync(path.join(fora2, 'skills'), path.join(clau(k), 'skills'), 'junction'); } catch { up = false; }
  if (up) {
    const r1k = rem(k, "--todos"), r2k = rem(k, 'council', '--forcar');
    check('US-136C: `.claude/skills` como link para fora do projeto: nem `--todos` nem `--forcar` por id tocam o alvo',
          r1k.status === 0 && r2k.status === 0 && fs.existsSync(path.join(fora2, 'skills', 'council', 'SKILL.md')) && /symlink\/junction[^\n]*not removed/.test(r2k.stdout)
          && !/council/.test(rd(k)) && !ag(k, "tdd-guide"), r2k.stdout.slice(-300));
    try { fs.unlinkSync(path.join(clau(k), 'skills')); } catch { try { fs.rmdirSync(path.join(clau(k), 'skills')); } catch {} }
  } else check('US-136C: (SO sem permissão para criar symlink: caso pulado)', true);
  fs.rmSync(fora2, { recursive: true, force: true });
  cleanup(k);
  const k2 = mk('us136c-link-no-destino', REC0);
  const fora3 = fs.mkdtempSync(path.join(os.tmpdir(), 'marvin-teste-fora-'));
  fs.writeFileSync(path.join(fora3, 'SKILL.md'), 'do humano\n');
  fs.mkdirSync(path.join(clau(k2), 'skills'), { recursive: true });
  let at = true; try { fs.symlinkSync(fora3, path.join(clau(k2), 'skills', 'council'), 'junction'); } catch { at = false; }
  if (at) {
    const rk = rem(k2, 'council', '--forcar');
    check('US-136C: `--forcar` não remove o link no próprio destino `.claude/skills/<id>` e o alvo fica intacto',
          rk.status === 0 && fs.existsSync(path.join(fora3, 'SKILL.md')) && fs.lstatSync(path.join(clau(k2), 'skills', 'council')).isSymbolicLink() && !/council/.test(rd(k2)), rk.stdout.slice(-300));
    try { fs.unlinkSync(path.join(clau(k2), 'skills', 'council')); } catch { try { fs.rmdirSync(path.join(clau(k2), 'skills', 'council')); } catch {} }
  } else check('US-136C: (SO sem permissão para criar symlink: caso pulado)', true);
  fs.rmSync(fora3, { recursive: true, force: true });
  cleanup(k2);

  // `--forcar` only for a NAMED id: a project skill named like a catalog one survives `--todos --forcar`
  const m = mk('us136c-forcar', REC0);
  run(m, '--ecc', 'tdd-guide');
  fs.mkdirSync(path.join(clau(m), 'skills', 'council'), { recursive: true });
  fs.writeFileSync(path.join(clau(m), 'skills', 'council', 'SKILL.md'), 'skill do projeto\n');
  const rm1 = rem(m, '--todos', '--forcar');
  check('US-136C: `--todos --forcar` remove só o intacto; a skill do projeto com nome de uma do catálogo é listada com o comando por id e fica',
        rm1.status === 0 && !ag(m, 'tdd-guide') && sk(m, 'council') && /council — edited[^\n]*--remover council --forcar/.test(rm1.stdout) && !/council/.test(rd(m)), rm1.stdout.slice(-500));
  const rm2 = rem(m, 'council', '--todos');
  check('US-136C: `--remover <id> --todos` avisa que o id foi ignorado e não remove', rm2.status === 0 && /named id\(s\) council were ignored/.test(rm2.stdout) && sk(m, 'council'), rm2.stdout.slice(-300));
  const rm3 = rem(m, 'council', '--forcar');
  check('US-136C: `--remover <id> --forcar` nomeado remove a skill do projeto com nome de catálogo (decisão do dono, por id)', rm3.status === 0 && !sk(m, 'council') && /council/.test(rd(m)), rm3.stdout.slice(-300));
  cleanup(m);

  // skill with sub-folders 2+ levels deep, and an id in capitals
  const q = mk('us136c-fundo', REC0);
  fs.mkdirSync(path.join(q.lar, '.claude', 'plugins', 'marketplaces', 'ecc', 'skills', 'deep', 'a', 'b'), { recursive: true });
  fs.writeFileSync(path.join(q.lar, '.claude', 'plugins', 'marketplaces', 'ecc', 'skills', 'deep', 'SKILL.md'), '---\nname: deep\ndescription: d\n---\n');
  fs.writeFileSync(path.join(q.lar, '.claude', 'plugins', 'marketplaces', 'ecc', 'skills', 'deep', 'a', 'b', 'c.md'), 'fundo\n');
  run(q, '--ecc', 'deep,council');
  fs.appendFileSync(path.join(clau(q), 'skills', 'deep', 'a', 'b', 'c.md'), 'edit\n');
  const rq1 = rem(q, '--todos');
  check('US-136C: skill com subpasta de 2+ níveis editada no fundo é mantida', rq1.status === 0 && sk(q, 'deep') && /deep — edited/.test(rq1.stdout) && !sk(q, 'council'), rq1.stdout.slice(-300));
  fs.writeFileSync(path.join(clau(q), 'skills', 'deep', 'a', 'b', 'c.md'), 'fundo\n');
  const rq2 = rem(q, 'DEEP');
  check('US-136C: skill com subpasta funda intacta é removida; id em maiúscula é normalizado e anotado em minúsculas', rq2.status === 0 && !sk(q, 'deep') && /^ecc fora: council, deep$/m.test(rd(q)) && !/DEEP/.test(rd(q)), rq2.stdout.slice(-300) + rd(q));
  cleanup(q);

  // catalog absent: a copy cannot be compared, nothing is removed
  const n = arena('us136c-sem-catalogo');
  fs.mkdirSync(path.join(n.proj, '.claude', 'agents'), { recursive: true });
  fs.writeFileSync(path.join(n.proj, '.claude', 'agents', 'tdd-guide.md'), '---\nname: tdd-guide\n# origem: ECC (MIT)\n---\n');
  const bn = snap(n.proj), rn = rem(n, 'tdd-guide', '--forcar');
  check('US-136C: sem catálogo avisa, sai 0 e não remove', rn.status === 0 && /ecc: catalog not found/.test(rn.stdout) && snap(n.proj) === bn, rn.stdout.slice(-300));
  cleanup(n);

  // install notice: info only, nothing removed, quiet once every copy is in `ecc fora:`
  const h = mk('us136c-aviso', null);
  run(h, '--no-git', '--no-questions');
  run(h, '--ecc', 'tdd-guide,council');
  const i1 = run(h, '--no-git', '--no-questions');
  check('US-136C: o passo de instalação avisa (info) que as cópias do ECC carregam em toda sessão, com o comando, e não remove nada',
        i1.status === 0 && /1 agent\(s\) \/ 1 skill\(s\) copied from the ECC load in every session \(~\d+ tk\)[^\n]*marvin --ecc --remover <id>/.test(i1.stdout) && ag(h, 'tdd-guide') && sk(h, 'council'), i1.stdout.slice(-700));
  fs.appendFileSync(recOf(h), '\necc fora: tdd-guide, council\n');
  const i2 = run(h, '--no-git', '--no-questions');
  check('US-136C: com todas as cópias em `ecc fora:` o aviso some', i2.status === 0 && !/copied from the ECC load in every session/.test(i2.stdout), i2.stdout.slice(-500));
  cleanup(h);
}

// ── US-139. Above the fixed-context ceiling, printFixedContext lists the 3 biggest NON-GLOBAL sources with the action;
//     below it nothing is listed; GLOBAL stays out; the SessionStart hook (--curto) keeps one line.
{
  const a = arena('cortes139');
  run(a, '--no-git');
  const small = run(a, '--dry-run').stdout;
  check('US-139: abaixo do teto não aparece lista de cortes', !/biggest cuts/.test(small), small.slice(-400));
  fs.mkdirSync(path.join(a.lar, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(a.lar, '.claude', 'CLAUDE.md'), 'g'.repeat(40000));   // 10k tk of GLOBAL
  fs.writeFileSync(path.join(a.proj, 'AGENTS.md'), 'a'.repeat(26000));   // ~6.5k tk
  const big = run(a, '--dry-run').stdout;
  const at = big.indexOf('biggest cuts');
  const list = at < 0 ? '' : big.slice(at).split(/\r?\n/).slice(0, 4).join('\n');
  check('US-139: AGENTS.md acima de 24 KB lidera a lista com a ação de Fluxos', /biggest cuts[\s\S]*?\d+ tk  AGENTS\.md → move one subject's rule to Contexto\/Fluxos/.test(list), big.slice(-800));
  check('US-139: o CLAUDE.md global do HOME de teste não entra na lista', at >= 0 && !/GLOBAL/.test(list.split('\n').slice(1).join('\n')), list);
  const cur = run(a, '--status', '--curto');
  const tetoLines = cur.stdout.split(/\r?\n/).filter(l => /contexto fixo/.test(l));
  check('US-139: --status --curto segue com uma linha de teto e sem lista', cur.status === 0 && tetoLines.length === 1 && !/biggest cuts/.test(cur.stdout), cur.stdout.slice(0, 400));
  cleanup(a);
}

// ── US-113: the `watch` plugin — offered only where installed_plugins.json has it (HOME = the arena).
{
  const recOf = (x) => path.join(x.proj, '.marvin', 'ferramentas.md');
  const agentsOf = (x) => fs.readFileSync(path.join(x.proj, 'AGENTS.md'), 'utf8');
  const plant = (x, entry) => {
    const d = path.join(x.lar, '.claude', 'plugins'); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'installed_plugins.json'), '{"plugins":{"watch@claude-video":[' + JSON.stringify(entry) + ']}}');
  };
  const FOUND = /watch is installed[^\n]*no interactive terminal[^\n]*--use=[a-z,]*watch/;

  const a = arena('watch-ausente');
  const ra = run(a, '--no-git');
  check('US-113: plugin ausente, nada de watch no registro, no AGENTS.md nem na saída',
        !/\bwatch\b/i.test(fs.readFileSync(recOf(a), 'utf8')) && !/\bwatch\b/i.test(agentsOf(a)) && !/watch is|watch not found/.test(ra.stdout) && ra.status === 0, ra.stdout.slice(-400));
  cleanup(a);

  const b = arena('watch-presente');
  plant(b, { scope: 'user' });
  const rb = run(b, '--no-git');
  check('US-113: plugin no escopo de usuário e sem TTY: registro `não`, só Claude Code, ordem sem vidIQ, AGENTS.md sem a seção',
        FOUND.test(rb.stdout) && /^\| watch \| não \| só Claude Code.*local; se falhar, Google.*só o motor local/m.test(fs.readFileSync(recOf(b), 'utf8'))
        && !/vidiq/i.test(fs.readFileSync(recOf(b), 'utf8')) && !/`watch`/.test(agentsOf(b)), rb.stdout.slice(-500));
  cleanup(b);

  const other = arena('watch-outro-projeto');
  plant(other, { scope: 'project', projectPath: path.join(other.base, 'outro') });
  run(other, '--no-git');
  check('US-113: scope project de OUTRO projeto não conta', !/^\| watch \|/m.test(fs.readFileSync(recOf(other), 'utf8')));
  cleanup(other);

  const t = arena('watch-outra-ferramenta');
  plant(t, { scope: 'user' });
  run(t, '--no-git', '--tools=codex');
  check('US-113: sem o adaptador claude, watch não é oferecido', !/^\| watch \|/m.test(fs.readFileSync(recOf(t), 'utf8')));
  cleanup(t);

  const u = arena('watch-use');
  plant(u, { scope: 'user' });
  run(u, '--no-git', '--use=watch', '--dry-run');
  check('US-113: --use=watch --dry-run não escreve nada', !fs.existsSync(recOf(u)) && !fs.existsSync(path.join(u.proj, 'AGENTS.md')));
  run(u, '--no-git', '--use=watch');
  check('US-113: --use=watch grava `sim` e o AGENTS.md gerado ganha a seção curta',
        /^\| watch \| sim \|/m.test(fs.readFileSync(recOf(u), 'utf8'))
        && /## Ferramentas[\s\S]*\*\*watch\*\*[\s\S]*para analisar vídeo use o `watch`; a ordem dos motores está em `[^`]*ferramentas\.md`/.test(agentsOf(u)));
  const rec = fs.readFileSync(recOf(u), 'utf8'), ag = agentsOf(u);
  run(u, '--no-git', '--use=watch');
  const again = run(u, '--no-git');
  check('US-113: rodar de novo mantém uma linha só, os mesmos bytes e nenhum aviso do passo 10',
        (rec.match(/^\| watch \|/gm) || []).length === 1 && fs.readFileSync(recOf(u), 'utf8') === rec && agentsOf(u) === ag
        && !/paragraph on watch/.test(again.stdout) && !fs.existsSync(path.join(u.lar, '.config', 'watch')), again.stdout.slice(-400));
  cleanup(u);

  const old = arena('watch-base-antiga');
  plant(old, { scope: 'user' });
  run(old, '--no-git');
  const agOld = agentsOf(old);
  const rOld = run(old, '--no-git', '--use=watch');
  check('US-113: base antiga + --use=watch: o passo 10 acusa (desde 3.6.0) e o AGENTS.md fica intocado',
        /AGENTS\.md — missing the "Ferramentas" paragraph on watch[^\n]*\(desde 3\.6\.0\)/.test(rOld.stdout) && agentsOf(old) === agOld, rOld.stdout.slice(-500));
  cleanup(old);
}

// ── US-145: this repository's own marvin base is a dependency of its version. Bumping `version` in
// package.json without running `node marvin.mjs --no-questions` leaves the stamp in
// `.marvin/ferramentas.md` behind, and this check fails until the base is synced. It reads only files
// of this repo (hermetic). Skipped when the repo has no `.marvin/ferramentas.md` (the npm tarball).
{
  const recFile = path.join(HERE, '.marvin', 'ferramentas.md');
  if (!fs.existsSync(recFile)) skipped += 2;
  else {
    let version = null, stamp = null;
    try { version = JSON.parse(fs.readFileSync(path.join(HERE, 'package.json'), 'utf8')).version; } catch {}
    const fm = fs.readFileSync(recFile, 'utf8').match(/^---\r?\n([\s\S]*?)\r?\n---/);
    const m = fm && fm[1].match(/^marvin:[ \t]*(.+)$/m);
    if (m) stamp = m[1].trim().replace(/^["']|["']$/g, '');
    const behind = (a, b) => { const p = a.split('.'), q = b.split('.'); for (let i = 0; i < Math.max(p.length, q.length); i++) { const d = (parseInt(p[i], 10) || 0) - (parseInt(q[i], 10) || 0); if (d) return d < 0; } return false; };
    check('US-145: o carimbo `marvin:` de .marvin/ferramentas.md está legível', stamp !== null && /^\d+\.\d+\.\d+/.test(stamp), 'achei ' + JSON.stringify(stamp));
    check('US-145: a base deste repo não está atrás da versão do package.json (sincronize: node marvin.mjs --no-questions)',
          stamp !== null && version !== null && !behind(stamp, version), 'base ' + stamp + ', versão ' + version);
  }
}

// ── US-128: --status checks that what the base says still holds (broken .md link, concluida without Evidence,
// repeated US id, something left to fill in). Warnings only: the exit code stays.
{
  const a = arena('base-confere');
  run(a);
  const m = path.join(a.proj, '.marvin');
  const put = (rel, txt) => { const p = path.join(m, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, txt); };
  const us = (dir, estado, evid, body = '') => put('Planejamento/' + dir + '/Sobre.md', '---\ntipo: us\nestado: ' + estado + '\n---\n\n# ' + dir + '\n\n' + body + '\n\n## Evidência\n' + evid + '\n');
  const plain = (r) => r.stdout.replace(/\x1b\[[0-9;]*m/g, '');
  const antes = run(a, '--status');
  const sec = (s, nome) => (s.match(new RegExp('^' + nome + '  \\(\\d+\\)\\r?\\n([\\s\\S]*?)(?=\\r?\\n\\r?\\n|(?![\\s\\S]))', 'm')) || [])[1] || '';
  put('Contexto/nota-128.md', '# n\n\n[x](sumiu-128.md) [web](https://exemplo.invalid/web.md) [anc](#sec) `[c](em-crase.md)`\n\n```\n[b](em-bloco.md)\n```\n\nA marca `_(preencher)_` citada.\n\n[m](<caminho>/x-128.md) [n](<nome>.md) [ok](/AGENTS.md) [r](/raiz-sumiu-128.md)\n\n`<!--` [d](depois-crase-128.md) <!-- fim -->\n');
  put('Contexto/falta-128.md', '# f\n\nstack: _(preencher)_\n');
  put('Contexto/check-128.md', '# c\n\n## A preencher\n- [ ] dono\n');
  put('Contexto/outra-caixa-128.md', '# o\n\n## Tarefas\n- [ ] livre\n');
  put('Fontes/f-128.md', '# f\n\n[x](sumiu-fonte.md)\n');
  put('99_Backup/b-128.md', '# b\n\n[x](sumiu-backup.md) _(preencher)_\n');
  put('Releases/9.9.9.md', '# r\n\n_(preencher)_\n');
  us('Novos/US-136-a', 'concluida', '', '_(uma frase)_ _(preencher)_');
  us('Novos/US-136C-b', 'refinada', '');
  us('Novos/US-137-com', 'concluida', 'teste passou');
  us('Novos/US-138-um', 'refinada', '');
  us('Manutencao/US-138-dois', 'refinada', '');
  const r = run(a, '--status'), s = plain(r);
  check('US-128: link .md inexistente sai com arquivo e destino', /nota-128\.md → sumiu-128\.md/.test(sec(s, 'Links quebrados')) && /→ \/raiz-sumiu-128\.md/.test(sec(s, 'Links quebrados')) && /→ depois-crase-128\.md/.test(sec(s, 'Links quebrados')), s.slice(-1500));
  check('US-128: http, âncora, crase, bloco de código, Fontes/ e 99_Backup/ não viram link quebrado', !/web\.md|x-128|nome>|→ \/AGENTS|em-crase|em-bloco|sumiu-fonte|sumiu-backup/.test(sec(s, 'Links quebrados')), sec(s, 'Links quebrados'));
  check('US-128: concluida sem Evidência fora da nota é citada, a com Evidência não', /US-136-a/.test(sec(s, 'US concluídas sem Evidência')) && !/US-137/.test(sec(s, 'US concluídas sem Evidência')), s.slice(-1500));
  check('US-128: o mesmo id em duas pastas é citado; US-136 e US-136C não colidem', /US-138: .*US-138-dois e .*US-138-um/.test(sec(s, 'Ids de US repetidos')) && !/US-136/.test(sec(s, 'Ids de US repetidos')), sec(s, 'Ids de US repetidos'));
  const pp = sec(s, 'Por preencher');
  check('US-128: _(preencher)_ e caixa aberta em "A preencher" são citados', /falta-128/.test(pp) && /check-128/.test(pp), pp);
  check('US-128: crase, caixa em outra seção, Sobre.md de US, Releases/ e 99_Backup/ ficam fora do "Por preencher"', !/nota-128|outra-caixa|US-136|9\.9\.9|b-128/.test(pp), pp);
  check('US-128: os avisos não mudam o exit code do --status', r.status === antes.status, r.status + ' vs ' + antes.status);
  fs.appendFileSync(path.join(m, 'Memoria', 'onde_paramos.md'), '\n- [US-136](../Planejamento/Novos/US-136-a/Sobre.md) — x\n');
  check('US-128: a concluida sem Evidência que está na nota não repete na lista', !/US-136-a/.test(sec(plain(run(a, '--status')), 'US concluídas sem Evidência')));
  check('US-128: o --curto não ganha as seções novas', !/Links quebrados|Por preencher|Ids de US repetidos/.test(plain(run(a, '--status', '--curto'))));
  cleanup(a);
}

// ── US-134: install refuses a folder with no base under one that has it; nothing written in the child nor in HOME.
{
  const a = arena('us134');
  const put = (rel, txt = 'x\n') => { const p = path.join(a.base, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, txt); };
  const child = (name) => { const proj = path.join(a.proj, name); fs.mkdirSync(path.join(proj, '.git'), { recursive: true }); return { ...a, proj }; };
  const gitFile = (x, txt) => { fs.rmSync(path.join(x.proj, '.git'), { recursive: true }); fs.writeFileSync(path.join(x.proj, '.git'), txt); return x; };
  const snap = () => files(a.base).sort().join('|') + '#' + fs.readdirSync(a.lar).join('|');
  const refused = (x, flags = []) => { const before = snap(), r = run(x, ...flags); return { r, ok: r.status === 1 && r.stdout.includes(a.proj) && snap() === before && !fs.existsSync(path.join(x.proj, '.marvin')) }; };
  const installs = (x) => { const r = run(x, '--no-questions'); return { r, ok: r.status === 0 && fs.existsSync(path.join(x.proj, '.marvin', 'Memoria')) }; };

  put('lar/projeto/docs/.obsidian/app.json'); put('lar/projeto/doc/Memoria/nota.md');
  const lookalike = installs(child('parecido'));
  check('US-134: pai sem base (docs/.obsidian e Memoria/ solta não contam) instala', lookalike.ok, lookalike.r.stdout + lookalike.r.stderr);

  put('lar/projeto/.marvin/Memoria/onde_paramos.md');
  const sub = child('sub');
  const real = refused(sub);
  check('US-134: filho sem base sob pai com base sai com 1, mostra o pai e não escreve nada no filho nem na HOME', real.ok, real.r.stdout + real.r.stderr);
  const dry = refused(sub, ['--dry-run']);
  check('US-134: o --dry-run recusa igual', dry.ok, dry.r.stdout);
  const module = refused(gitFile(child('modulo'), 'gitdir: ../.git/modules/modulo\n'));
  check('US-134: submódulo (.git arquivo fora de worktrees/) também é recusado', module.ok, module.r.stdout);
  const inFolder = refused(gitFile(child('modulo-wt'), 'gitdir: ../.git/modules/worktrees/modulo-wt\n'));
  check('US-134: submódulo num caminho worktrees/<nome> também é recusado', inFolder.ok, inFolder.r.stdout);
  const wtOfModule = installs(gitFile(child('wt-de-modulo'), 'gitdir: ' + a.proj.replace(/\\/g, '/') + '/.git/modules/x/worktrees/y\n'));
  check('US-134: worktree de submódulo instala', wtOfModule.ok, wtOfModule.r.stdout + wtOfModule.r.stderr);
  const clone = child('clone-docs');
  put('lar/projeto/clone-docs/docs/ferramentas.md');
  const byDocs = run(clone, '--no-questions');
  check('US-134: filho com docs/ferramentas.md e sem Memoria/ não é recusado', byDocs.status === 0, byDocs.stdout + byDocs.stderr);
  const wt = installs(gitFile(child('wt'), 'gitdir: ' + a.proj.replace(/\\/g, '/') + '/.git/worktrees/wt\n'));
  check('US-134: worktree instala', wt.ok, wt.r.stdout + wt.r.stderr);

  const own = child('proprio');
  fs.mkdirSync(path.join(own.proj, '.marvin', 'Memoria'), { recursive: true });
  const kept = installs(own);
  check('US-134: filho com base própria continua rodando', kept.ok, kept.r.stdout + kept.r.stderr);
  const stamped = child('carimbo');
  put('lar/projeto/carimbo/.marvin/ferramentas.md', '---\nmarvin_montado: 1.0.0\nmarvin: 1.0.0\n---\n');
  const byStamp = installs(stamped);
  check('US-134: filho só com o carimbo (Memoria/ fora do git) continua rodando', byStamp.ok, byStamp.r.stdout);
  cleanup(a);

  const h = arena('us134-home');
  fs.mkdirSync(path.join(h.lar, '.marvin', 'Memoria'), { recursive: true });
  const under = { ...h, proj: path.join(h.lar, 'codigo', 'novo') };
  fs.mkdirSync(under.proj, { recursive: true });
  const r = run(under, '--no-questions');
  check('US-134: base na própria HOME não conta', r.status === 0 && fs.existsSync(path.join(under.proj, '.marvin', 'Memoria')), r.stdout + r.stderr);
  cleanup(h);
}

// ── US-144. --painel: the read-only local panel. Every case spawns the real server with --porta=0, waits on a condition
//     (30 s ceiling, never a fixed sleep) and kills only the process it started. The helpers are shared with US-158.
  const envOf = (x) => ({ ...hermeticEnv(), HOME: x.lar, USERPROFILE: x.lar, ...pathWith(NO_GRAPHIFY) });
  const until = async (fn, ms = 30000) => {
    for (const end = Date.now() + ms; ;) {
      const v = await fn();
      if (v || Date.now() > end) return v;
      await new Promise(r => setTimeout(r, 50));
    }
  };
  const children = new Set();
  const launch = (x, ...flags) => {
    const child = spawn(process.execPath, [SCRIPT, '--painel', ...flags], { cwd: x.proj, env: envOf(x), stdio: ['ignore', 'pipe', 'pipe'] });
    const s = { child, out: '', done: null };
    children.add(child);
    child.stdout.on('data', d => { s.out += d; });
    child.stderr.on('data', d => { s.out += d; });
    child.on('close', (code, signal) => { s.done = { code, signal }; children.delete(child); });
    return s;
  };
  const stop = async (s) => { if (!s.done) s.child.kill(); await until(() => s.done); };
  const serve = async (x, ready = true) => {
    const s = launch(x, '--porta=0');
    await until(() => s.done || /marvin painel: http:\/\/[^\s]+\//.test(s.out));
    const m = s.out.match(/marvin painel: http:\/\/([^:]+):(\d+)\//);
    s.host = m ? m[1] : ''; s.port = m ? Number(m[2]) : 0;
    if (ready) await until(async () => s.done || JSON.parse((await req(s.port, '/api/estado')).body || '{}').completo);
    return s;
  };
  const req = (port, route, { method = 'GET', headers = {} } = {}) => new Promise((done) => {
    const r = http.request({ host: '127.0.0.1', port, path: route, method, headers: { host: '127.0.0.1:' + port, ...headers }, agent: false }, (res) => {
      let body = ''; res.setEncoding('utf8');
      res.on('data', d => { body += d; });
      res.on('end', () => done({ status: res.statusCode, headers: res.headers, body }));
    });
    r.on('error', (e) => done({ status: 0, headers: {}, body: '', error: e.message }));
    r.setTimeout(30000, () => r.destroy());
    r.end();
  });
  const sse = (port, headers = {}) => new Promise((done) => {
    const r = http.request({ host: '127.0.0.1', port, path: '/api/eventos', headers: { host: '127.0.0.1:' + port, ...headers }, agent: false }, (res) => {
      const s = { status: res.statusCode, headers: res.headers, text: '', close: () => r.destroy() };
      res.setEncoding('utf8');
      res.on('data', d => { s.text += d; });
      res.on('error', () => {});
      done(s);
    });
    r.on('error', () => done({ status: 0, headers: {}, text: '', close: () => {} }));
    r.end();
  });
  const changes = (s) => (s.text.match(/event: mudou/g) || []).length;
  const state = async (port) => JSON.parse((await req(port, '/api/estado')).body);
  const usPage = async (port, key) => JSON.parse((await req(port, '/api/us?chave=' + encodeURIComponent(key))).body);
  const file = (x, rel, text) => { const p = path.join(x.proj, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
  const PL = '.marvin/Planejamento';
  const note = (lines) => '## Em andamento\n' + lines.join('\n') + '\n';
  const usText = (name, estado, { code = '`src/a.js`', evidence = '', rumo = '01/01/2020', why = 'porque sim', extra = '' } = {}) =>
    `---\ntipo: us\nestado: ${estado}\npai: ../Sobre.md\n---\n# ${name}\n\n**Por quê:** ${why}\n**Pronto quando:** funciona\n${extra}\n## Código tocado\n- ${code}\n\n## Time\n| etapa | papel | modelo · esforço | motivo | estado |\n|---|---|---|---|---|\n| um | tl | Opus · médio | x | feito |\n| dois | dev | Sonnet · médio | y | pendente |\n\n## Rumo\n- **${rumo}** — aberta.\n\n## Evidência\n${evidence}\n`;
  const US = (name) => `${PL}/Novos/Loja/Pag/${name}/Sobre.md`;
  const KEY = (name) => `Novos/Loja/Pag/${name}`;
  const GRAPH = (extraNodes = []) => JSON.stringify({ nodes: [{ id: 'src_a', label: 'a.js', source_file: 'src/a.js', source_location: 'L1' }, { id: 'src_b', label: 'b.js', source_file: 'src/b.js' }, ...extraNodes], links: [{ source: 'src_b', target: 'src_a', relation: 'imports' }] });
  const base = (x) => {
    file(x, `${PL}/Novos/Loja/Sobre.md`, '---\ntipo: epic\nestado: ativa\npai: ../../README.md\n---\n# Loja\n');
    file(x, `${PL}/Novos/Loja/Pag/Sobre.md`, '---\ntipo: feature\nestado: ativa\npai: ../Sobre.md\n---\n# Pag\n');
    file(x, US('US-01-um'), usText('US-01-um', 'ativa'));
    file(x, US('US-02-dois'), usText('US-02-dois', 'ativa'));
    file(x, US('US-03-tres'), usText('US-03-tres', 'concluida', { evidence: '- teste verde' }));
    file(x, US('US-04-quatro'), usText('US-04-quatro', 'cancelada'));
    file(x, '.marvin/Memoria/onde_paramos.md', note(['- [US-01](../Planejamento/Novos/Loja/Pag/US-01-um/Sobre.md) — seguir o passo']));
    file(x, '.marvin/Contexto/c.md', '# c\n');
    file(x, 'src/a.js', 'a\n'); file(x, 'src/b.js', 'b\n'); file(x, '.env', 'SEGREDO=1\n');
  };
  const hasGit = spawnSync('git', ['--version']).status === 0;
  const gitIn = (x, ...args) => spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.autocrlf=false', ...args], { cwd: x.proj, encoding: 'utf8', env: envOf(x) });
  const junction = (target, link) => { fs.mkdirSync(path.dirname(link), { recursive: true }); fs.symlinkSync(target, link, 'junction'); };

{
  // Hostile Markdown and traversal in *Código tocado*, on one US.
  const EVIL = '<script>alert(1)</script> <img src=x onerror=alert(1)> [x](javascript:alert(1)) [y](JaVaScRiPt:alert(1)) [z](java\tscript:alert(1)) [p](//evil) [d](data:text/html,1) [q](http://a" onmouseover="1) **[a](http://x/**) `[c](javascript:1)` [`k`](http://ok/) [o\0k](vbscript:1)';
  const EVIL_EXTRA = '\n- [ ] <b>\n- [x] _i_ ~~r~~ [us](../US-01-um/Sobre.md) [ctx](../../../../../Contexto/c.md) [env](../../../../../../.env)\n\n| a<img> | b |\n|---|---|\n| [x](javascript:1) | ![i](http://img/x.png) |\n\n### título <img onerror=1>\n\n```\n<script>2</script>\n```\n';

  const a = arena('painel');
  try {
    base(a);
    const xss = usText('US-05-xss', 'refinada', { why: EVIL + EVIL_EXTRA, code: '`src/a.js`\n- `../sentinela.txt`\n- `C:/Windows/win.ini`\n- `\\\\host\\share\\x`' });
    file(a, US('US-05-xss'), xss);
    fs.writeFileSync(path.join(a.lar, 'sentinela.txt'), 'x');
    let linked = false;
    try { fs.symlinkSync(path.join(a.proj, '.env'), path.join(a.proj, '.marvin', 'Contexto', 'vaza.md'), 'file'); linked = true; } catch {}
    if (hasGit) { gitIn(a, 'init', '-q'); gitIn(a, 'config', 'core.hooksPath', path.join(a.lar, 'ganchos').replace(/\\/g, '/')); gitIn(a, 'add', '-A'); gitIn(a, 'commit', '-q', '-m', 'um'); }
    const s = await serve(a);
    const port = s.port;
    check('US-144: o endereço impresso é 127.0.0.1', s.host === '127.0.0.1' && port > 0, s.out);

    let st = await state(port);
    const card = (d, name) => d.us.find(u => u.chave === KEY(name));
    check('US-144: estado traz os campos, as contagens e a ordem por estado',
      st.completo === true && st.contagem.total === 5 && st.contagem.ativa === 2 && st.contagem.concluida === 1 && st.contagem.cancelada === 1 && st.contagem.refinada === 1
      && st.us[0].estado === 'refinada' && st.epicos[0].chave === 'Novos/Loja' && st.epicos[0].pct === 25 && st.epicos[0].features[0].chave === 'Novos/Loja/Pag'
      && card(st, 'US-01-um').epico === 'Novos/Loja' && card(st, 'US-01-um').etapaAtual.etapa === 'dois' && card(st, 'US-01-um').proximo === 'seguir o passo' && card(st, 'US-01-um').etapas[1].modelo === 'Sonnet · médio', JSON.stringify(st).slice(0, 600));
    check('US-144: parada e ativa fora da nota vêm como alerta do mesmo cálculo',
      card(st, 'US-01-um').parada === true && st.alertas.some(x => x.tipo === 'parada') && st.alertas.some(x => x.tipo === 'ativa-fora-da-nota' && x.us[0] === KEY('US-02-dois')), JSON.stringify(st.alertas));
    check('US-144: sem grafo, a tela recebe sem-grafo', st.grafo.situacao === 'sem-grafo' && (await usPage(port, KEY('US-01-um'))).vizinhanca.situacao === 'sem-grafo', JSON.stringify(st.grafo));
    file(a, 'graphify-out/graph.json', '{quebrado');
    check('US-144: graph.json quebrado é ilegivel, não sem-grafo', (await state(port)).grafo.situacao === 'ilegivel');

    const events = await sse(port);
    const wait = async (before) => until(() => changes(events) > before);
    let seen = changes(events);
    file(a, 'graphify-out/graph.json', GRAPH());
    await wait(seen);
    st = await state(port);
    check('US-144: grafo legível: colisão entre as duas ativas', st.grafo.situacao === 'ok' && st.grafo.nos === 2 && st.alertas.some(x => x.tipo === 'colisao' && x.us.length === 2), JSON.stringify(st.alertas));
    const page = await usPage(port, KEY('US-01-um'));
    check('US-144: a página da US traz a vizinhança do Código tocado',
      page.vizinhanca.situacao === 'ok' && page.vizinhanca.tocados[0].arquivo === 'src/a.js' && page.vizinhanca.dependentes[0].rotulo === 'b.js' && page.vizinhanca.outrasUs.some(u => u.chave === KEY('US-02-dois')), JSON.stringify(page.vizinhanca));
    seen = changes(events);
    file(a, 'graphify-out/graph.json', GRAPH([{ id: 'src_c', label: 'c.js', source_file: 'src/c.js' }]));
    const graphSeen = await wait(seen);
    check('US-144: trocar o graph.json empurra mudou e muda a contagem de nós', graphSeen && (await state(port)).grafo.nos === 3, events.text);

    seen = changes(events);
    file(a, US('US-02-dois'), usText('US-02-dois', 'pausada'));
    const pushed = await wait(seen);
    check('US-144: mudar o estado: empurra mudou, sem pedido nenhum, e o estado novo aparece', pushed && card(await state(port), 'US-02-dois').estado === 'pausada', events.text);

    const before = (await state(port)).versao;
    file(a, '.marvin/.status/index.html', 'x');
    file(a, US('US-02-dois'), usText('US-02-dois', 'pausada'));
    fs.utimesSync(path.join(a.proj, US('US-02-dois')), new Date(), new Date());
    const same = (await state(port)).versao;
    file(a, US('US-02-dois'), usText('US-02-dois novo', 'pausada'));
    const bumped = await state(port);
    check('US-144: .status/ e regravar igual não sobem a versão; editar a nota sobe só 1', same === before && bumped.versao === before + 1, `${before} ${same} ${bumped.versao}`);

    file(a, US('US-04-quatro'), usText('US-04-quatro um pouco maior', 'cancelada'));
    const read = await req(port, '/api/estado');
    check('US-144: editar 1 nota relê no máximo 2 arquivos', Number(read.headers['x-marvin-lidos']) >= 1 && Number(read.headers['x-marvin-lidos']) <= 2, read.headers['x-marvin-lidos']);
    const cached = await req(port, '/api/estado', { headers: { 'if-none-match': read.headers.etag } });
    check('US-144: ETag igual responde 304', cached.status === 304 && cached.body === '', String(cached.status));

    seen = changes(events);
    file(a, US('US-01-um'), usText('US-01-um', 'ativa', { why: 'outro motivo' }));
    check('US-144: editar só o Por quê também empurra mudou', await wait(seen) && /outro motivo/.test((await usPage(port, KEY('US-01-um'))).porqueHtml), events.text);

    if (hasGit) {
      const old = (await state(port)).git.commit;
      seen = changes(events);
      gitIn(a, 'commit', '-q', '--allow-empty', '-m', 'dois');
      const committed = await wait(seen);
      st = await state(port);
      check('US-144: commitar empurra mudou e muda o commit', committed && st.git.commit !== old && !!st.git.ramo, JSON.stringify(st.git));
      const texts = st.alertas.filter(x => x.tipo === 'grafo-sem-hook').map(x => x.texto).join(' ');
      const slashes = (p) => [p, p.replace(/\\/g, '/'), JSON.stringify(p).slice(1, -1)];
      const json = (await req(port, '/api/estado')).body.toLowerCase();
      check('US-144: core.hooksPath dentro do HOME vira ~ e o JSON não tem ROOT nem HOME',
        texts.includes('~/ganchos') && ![...slashes(a.proj), ...slashes(a.lar)].some(p => json.includes(p.toLowerCase())), texts);
    } else { console.log('  - US-144 git pulado: git ausente (2 checks)'); skipped += 2; }
    events.close();

    const evil = await usPage(port, KEY('US-05-xss'));
    const htmls = Object.entries(evil).filter(([k, v]) => k.endsWith('Html') && v).map(([, v]) => v).join('\n');
    const TAG = /^(<\/?(p|h3|h4|ul|ol|li|table|thead|tbody|tr|th|td|pre|code|strong|em|del)>|<a href="(https?:\/\/|#\/us\/|\/api\/arquivo\?caminho=)[^"<>]*"( target="_blank" rel="noopener noreferrer")?>|<\/a>|<input type="checkbox" disabled( checked)?>)$/i;
    const strange = (htmls.match(/<[^>]*>?/g) || []).filter(t => !TAG.test(t));
    check('US-144: toda tag dos campos *Html está na lista de permissão', htmls.length > 100 && !strange.length && /&lt;script&gt;/.test(htmls), JSON.stringify(strange));
    const hrefs = [...htmls.matchAll(/href="([^"]*)"/g)].map(m => m[1]);
    check('US-144: link só http(s), US ou .md do índice; o resto vira texto',
      hrefs.every(h => /^(https?:\/\/|#\/us\/|\/api\/arquivo\?)/.test(h)) && hrefs.includes('#/us/' + encodeURIComponent(KEY('US-01-um'))) && hrefs.includes('/api/arquivo?caminho=' + encodeURIComponent('.marvin/Contexto/c.md')) && !hrefs.some(h => /script|evil|\.env|data:/i.test(h)), JSON.stringify(hrefs));
    const code = Object.fromEntries(evil.codigo.map(c => [c.caminho, c.existe]));
    check('US-144: Código tocado fora do projeto sai só com o nome e existe:false', code['src/a.js'] === true && code['sentinela.txt'] === false && code['win.ini'] === false && code.x === false && evil.codigo.length === 4, JSON.stringify(evil.codigo));

    const get = (p) => req(port, '/api/arquivo?caminho=' + p);
    const good = await get(encodeURIComponent(US('US-01-um')));
    check('US-144: /api/arquivo entrega o Markdown cru de uma US', good.status === 200 && /^text\/plain/.test(good.headers['content-type']) && /# US-01-um/.test(good.body), good.status + good.body.slice(0, 80));
    const refused = [];
    for (const p of ['../.env', '%2e%2e%2f.env', '.marvin/Planejamento/../../.env', '.env', encodeURIComponent(path.join(a.proj, '.env')), encodeURIComponent(path.join(a.proj, US('US-01-um'))), '.marvin/Memoria/onde_paramos.md', 'src/a.js'])
      if ((await get(p)).status !== 404) refused.push(p);
    check('US-144: /api/arquivo recusa .., %2e, absoluto, .env, Memoria e código', !refused.length, refused.join(' | '));
    if (linked) check('US-144: symlink .md para o .env é 404', (await get('.marvin/Contexto/vaza.md')).status === 404);
    else { console.log('  - US-144 symlink pulado: sem permissão para criar symlink de arquivo (1 check)'); skipped += 1; }

    const evilHost = await req(port, '/api/estado', { headers: { host: 'evil.test' } });
    const otherPort = await req(port, '/', { headers: { host: '127.0.0.1:1' } });
    check('US-144: Host de outro nome é 403', evilHost.status === 403 && /host-invalido/.test(evilHost.body) && otherPort.status === 403, evilHost.status + ' ' + otherPort.status);
    check('US-144: localhost:<porta> é aceito', (await req(port, '/api/estado', { headers: { host: 'localhost:' + port } })).status === 200);
    const post = await req(port, '/api/estado', { method: 'POST' });
    check('US-144: POST é 405 com Allow', post.status === 405 && post.headers.allow === 'GET, HEAD', String(post.status));
    check('US-144: //x/api/estado é 400', (await req(port, '//x/api/estado')).status === 400);
    const bad = [];
    for (const q of ['chave=%', 'chave=%ZZ', 'chave=__proto__', 'chave=constructor', 'chave=Novos%2FLoja', `chave=${encodeURIComponent(KEY('US-01-um'))}&chave=x`, '']) {
      const r = await req(port, '/api/us?' + q);
      if (r.status < 400 || r.status > 499) bad.push(q + ' → ' + r.status);
    }
    check('US-144: entrada malformada é 4xx e o servidor segue de pé', !bad.length && (await req(port, '/api/saude')).status === 200, bad.join(' | '));

    const foreign = [];
    for (const headers of [{ 'sec-fetch-site': 'cross-site' }, { 'sec-fetch-site': 'same-site' }, { origin: 'http://evil.test' }]) {
      const e = await sse(port, headers);
      foreign.push(e.status, (await req(port, '/api/estado', { headers })).status);
      e.close();
    }
    const own = await req(port, '/api/estado', { headers: { origin: 'http://127.0.0.1:' + port, 'sec-fetch-site': 'same-origin' } });
    check('US-144: outra origem é 403 em /api/*; a própria e / passam', foreign.every(x => x === 403) && own.status === 200 && (await req(port, '/', { headers: { 'sec-fetch-site': 'cross-site' } })).status === 200, foreign.join(' '));
    const open = [];
    // the slot of the events closed above may take a moment to be released
    await until(async () => { const e = await sse(port); if (e.status === 200) { open.push(e); } return open.length >= 32 || e.status !== 200 && open.length > 30; });
    const full = await sse(port);
    open.pop().close();
    const freed = await until(async () => { const e = await sse(port); if (e.status === 200) { open.push(e); return true; } return false; });
    check('US-144: 32 clientes de evento; o 33º é 503 e a vaga volta ao fechar', full.status === 503 && freed === true, full.status + ' ' + freed);
    for (const e of [...open, full]) e.close();

    const routes = [await req(port, '/'), await req(port, '/api/estado'), await get(encodeURIComponent(US('US-01-um'))), evilHost, await req(port, '/nada'), await req(port, '/painel.js'), post, await req(port, '/img/fundo.png'), await req(port, '/favicon.ico')];
    const e2 = await sse(port); routes.push(e2); e2.close();
    const naked = routes.filter(r => !(/default-src 'none'/.test(r.headers['content-security-policy']) && r.headers['x-content-type-options'] === 'nosniff' && r.headers['referrer-policy'] === 'no-referrer'
      && r.headers['cross-origin-resource-policy'] === 'same-origin' && r.headers['cache-control'] && !Object.keys(r.headers).some(h => h.startsWith('access-control'))));
    check('US-144: CSP e demais cabeçalhos em toda resposta, sem CORS', !naked.length, JSON.stringify(naked.map(r => r.status)));

    const [html, css, js] = [(await req(port, '/')).body, (await req(port, '/painel.css')).body, (await req(port, '/painel.js')).body];
    let parses = true; try { new vm.Script(js); } catch { parses = false; }
    check('US-144: /painel.js é JavaScript válido', parses && js.length > 0);
    check('US-144: CSS e HTML sem rede e sem style=', !!html && !!css && ![html, css].some(t => /http|@import|style=/i.test(t)), html + css.slice(0, 200));

    const connects = (host) => new Promise((done) => {
      const c = net.connect({ host, port });
      const end = (v) => { c.destroy(); done(v); };
      c.on('connect', () => end(true)); c.on('error', () => end(false)); c.setTimeout(2000, () => end(false));
    });
    const others = ['::1', ...Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address)];
    const reached = [];
    for (const h of others) if (await connects(h)) reached.push(h);
    check('US-144: escuta só em 127.0.0.1 (::1 e a rede não conectam)', await connects('127.0.0.1') && !reached.length, reached.join(' '));

    const twin = launch(a, '--porta=' + port);
    await until(() => twin.done);
    check('US-144: porta ocupada pelo mesmo projeto: diz que já roda e sai 0', twin.done?.code === 0 && /já está rodando/.test(twin.out), twin.out);
    await stop(twin);

    if (process.platform === 'win32') { console.log('  - US-144 SIGINT pulado: Windows não entrega o sinal ao filho (1 check)'); skipped += 1; await stop(s); }
    else { s.child.kill('SIGINT'); await until(() => s.done); check('US-144: SIGINT encerra com exit 0', s.done?.code === 0, JSON.stringify(s.done)); }

    for (const [name, answer] of [['outro programa', JSON.stringify({ projeto: '\x1b[31mmau', raiz: 'x' })], ['quem não responde', null]]) {
      const sockets = new Set();
      const squat = http.createServer((q, r) => { if (answer !== null) r.end(answer); });
      squat.on('connection', c => sockets.add(c));
      await new Promise(r => squat.listen(0, '127.0.0.1', r));
      const late = launch(a, '--porta=' + squat.address().port);
      await until(() => late.done);
      check(`US-144: porta ocupada por ${name}: avisa e sai 1`, late.done?.code === 1 && /ocupada/.test(late.out) && !late.out.includes('\x1b[31mmau') && (answer === null || late.out.includes('mmau')), late.out);
      await stop(late);
      for (const c of sockets) c.destroy();
      squat.close();
    }

    const wrong = ['--porta=65536', '--porta=abc', '--porta'].filter(f => run(a, '--painel', f).status !== 2);
    check('US-144: --porta inválida sai 2', !wrong.length, wrong.join(' '));
    const fixed = 21000 + parseInt(crypto.createHash('sha1').update('projeto').digest('hex').slice(0, 8), 16) % 11000;
    const dry = run(a, '--painel', '--dry-run');
    check('US-144: --painel --dry-run mostra a porta fixa do nome do projeto e sai 0 sem escutar', dry.status === 0 && dry.stdout.includes(`http://127.0.0.1:${fixed}/`), dry.stdout + dry.stderr);
  } finally {
    for (const c of children) c.kill();
    cleanup(a);
  }

  // First screen before the slow part, a first computation that fails, and a cycle in `pai:` saved with the panel open.
  const c = arena('painel-subida');
  let up;
  try {
    base(c);
    file(c, '.marvin/Releases/9.md/x.txt', 'x');   // a folder named like a release: the computation throws
    up = await serve(c, false);
    const [noState, noPage] = [await req(up.port, '/api/estado'), await req(up.port, '/api/us?chave=' + encodeURIComponent(KEY('US-01-um')))];
    fs.rmSync(path.join(c.proj, '.marvin', 'Releases'), { recursive: true });
    const peek = async () => JSON.parse((await req(up.port, '/api/estado')).body || '{}');
    const first = await peek();
    check('US-144: cálculo que falha na subida é 500 com mensagem, nunca 200 vazio, e se recupera', noState.status === 500 && noPage.status === 500 && /"interno"/.test(noState.body) && first.contagem?.total === 4, noState.status + ' ' + noState.body + ' ' + noPage.status);
    const later = await until(async () => { const d = await peek(); return d.completo && d; });
    check('US-144: a primeira tela sai sem esperar o grafo; o resto chega depois', first.completo === false && first.grafo === null && later?.grafo?.situacao === 'sem-grafo', JSON.stringify([first.completo, first.grafo]));
    file(c, US('US-02-dois'), usText('US-02-dois', 'ativa').replace('pai: ../Sobre.md', 'pai: ./Sobre.md'));
    const looped = await req(up.port, '/api/estado');
    check('US-144: ciclo no pai: não trava o painel', looped.status === 200 && JSON.parse(looped.body).us.find(u => u.chave === KEY('US-02-dois')).epico === null && (await req(up.port, '/api/saude')).status === 200, String(looped.status));
    file(c, `${PL}/Novos/Loja/Sobre.md`, '---\ntipo: epic\nestado: ativa\npai: ./Pag/US-01-um/Sobre.md\n---\n# Loja\n');
    const page = run(c, '--status', '--html');
    check('US-144: ciclo no pai: que inclui o épico não derruba o --status --html', /thing\(s\) to fix|all consistent/.test(page.stdout) && !/RangeError/.test(page.stderr), page.stdout.slice(-300) + page.stderr.slice(0, 300));
  } finally {
    if (up) await stop(up);
    cleanup(c);
  }

  const o = arena('painel-guardas');
  try {
    const none = run(o, '--painel', '--porta=0');
    check('US-144: sem .marvin sai 1 e não instala nada', none.status === 1 && !fs.existsSync(path.join(o.proj, '.marvin')), none.stdout);
    fs.mkdirSync(path.join(o.proj, '.marvin', '08_Memoria'), { recursive: true });
    const oldLayout = run(o, '--painel', '--porta=0');
    check('US-144: layout antigo sai 1', oldLayout.status === 1 && /--migrar/.test(oldLayout.stdout), oldLayout.stdout);
  } finally { cleanup(o); }

  // Nothing from outside the project gets in: a pointer in the note, junctions inside the base, and the base's own
  // Planejamento/ being a junction.
  for (const whole of [false, true]) {
    const x = arena('painel-fora');
    let s;
    try {
      const outside = path.join(x.base, 'fora');
      const put = (rel, text) => { const p = path.join(outside, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, text); return p; };
      const secret = usText('US-99-SENTINELA', 'ativa', { why: 'SENTINELA' });
      const pointed = put('ponteiro/US-99-x/Sobre.md', secret);
      put('us/Sobre.md', secret);
      put('plan/Novos/Loja/Pag/US-98-y/Sobre.md', secret);
      put('ctx/s.md', '# SENTINELA\n');
      if (!whole) {
        base(x);
        fs.rmSync(path.join(x.proj, '.marvin', 'Contexto'), { recursive: true });
        junction(path.join(outside, 'us'), path.join(x.proj, PL, 'x'));
      } else {
        junction(path.join(outside, 'plan'), path.join(x.proj, PL));
      }
      junction(path.join(outside, 'ctx'), path.join(x.proj, '.marvin', 'Contexto'));
      file(x, '.marvin/Memoria/onde_paramos.md', note(['- [SENTINELA-x](' + path.relative(path.join(x.proj, '.marvin', 'Memoria'), pointed).replace(/\\/g, '/') + ') — SENTINELA']));
      s = await serve(x);
      const st = await state(s.port);
      const answers = [JSON.stringify(st)];
      for (const key of ['x', 'Novos/Loja/Pag/US-98-y', 'Novos/Loja/Pag/US-01-um']) answers.push((await req(s.port, '/api/us?chave=' + encodeURIComponent(key))).body);
      for (const p of ['.marvin/Contexto/s.md', PL + '/x/Sobre.md', PL + '/Novos/Loja/Pag/US-98-y/Sobre.md']) answers.push((await req(s.port, '/api/arquivo?caminho=' + encodeURIComponent(p))).body);
      check(whole ? 'US-144: Planejamento/ como junction para fora não entra no painel' : 'US-144: ponteiro e junction para fora não entram no painel',
        !answers.some(t => t.includes('SENTINELA')) && st.contagem.total === (whole ? 0 : 4) && st.alertas.some(x => x.tipo === 'fora-do-projeto') === whole, answers.join('\n').slice(0, 600));
    } finally {
      if (s) await stop(s);
      cleanup(x);
    }
  }

  const r = arena('painel-leitura');
  let server;
  try {
    base(r);
    file(r, 'graphify-out/graph.json', GRAPH());
    if (hasGit) { gitIn(r, 'init', '-q'); gitIn(r, 'add', '-A'); gitIn(r, 'commit', '-q', '-m', 'um'); }
    const snapshot = () => files(r.base).sort().map(f => { const p = path.join(r.base, f); return f + ' ' + (fs.lstatSync(p).isSymbolicLink() ? 'link' : crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex')); }).join('\n');
    const was = snapshot();
    server = await serve(r);
    const events = await sse(server.port);
    for (const p of ['/', '/painel.css', '/painel.js', '/img/fundo.png', '/img/moveis.png', '/img/gente.png', '/favicon.ico', '/api/saude', '/api/estado', '/api/us?chave=' + encodeURIComponent(KEY('US-01-um')), '/api/arquivo?caminho=' + encodeURIComponent(US('US-01-um'))]) await req(server.port, p);
    events.close();
    await stop(server);
    check('US-144: o painel não escreve nada no projeto nem no HOME', snapshot() === was && was.length > 0);
  } finally {
    if (server) await stop(server);
    cleanup(r);
  }
}

// ── US-158. The panel shows who is working, from this project's Claude Code records. Every record here is invented and
//    lives in the fake HOME; timestamps are relative to now, with room, so no case depends on a sleep.
{
  const S = 1000, M = 60000;
  const ago = (ms) => new Date(Date.now() - ms).toISOString();
  const logsOf = (x) => path.dirname(memoryPath(x.lar, x.proj));
  const rows = (objs) => objs.map(o => typeof o === 'string' ? o : JSON.stringify(o)).join(NLQ) + NLQ;
  const put = (x, rel, objs, meta) => {
    const p = path.join(logsOf(x), rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, rows(objs));
    if (meta !== undefined) fs.writeFileSync(p.replace(/\.jsonl$/, '.meta.json'), typeof meta === 'string' ? meta : JSON.stringify(meta));
    return p;
  };
  const records = (cwd) => {
    const user = (at, content, more = {}) => ({ type: 'user', cwd, timestamp: at, message: { role: 'user', content }, ...more });
    const reply = (at, content, stop) => ({ type: 'assistant', cwd, timestamp: at, message: { role: 'assistant', model: 'claude-sonnet-5', stop_reason: stop, content } });
    const use = (at, name, input = {}, id = 't1') => reply(at, [{ type: 'tool_use', id, name, input }], 'tool_use');
    const result = (at, id = 't1', extra = {}) => user(at, [{ type: 'tool_result', tool_use_id: id, content: 'ok', ...extra }]);
    const say = (at, stop = 'end_turn') => reply(at, [{ type: 'text', text: 'feito' }], stop);
    return { user, use, result, say };
  };
  const activity = async (port) => { const r = await req(port, '/api/atividade'); return { ...r, data: JSON.parse(r.body || '{}'), bytes: Number(r.headers['x-marvin-lidos']) }; };
  const events = (s) => (s.text.match(/event: atividade/g) || []).length;
  const snapshot = (dir) => files(dir).sort().map(f => { const p = path.join(dir, f), s = fs.lstatSync(p); return f + ' ' + (s.isSymbolicLink() ? 'link' : s.size + ' ' + s.mtimeMs); }).join(NLQ);
  const KEYS = 'acao,estado,fim,inicio,n,papel,sinal,tipo,us';

  const a = arena('atividade');
  let s;
  try {
    base(a);
    const { user, use, result, say } = records(a.proj);
    s = await serve(a);
    const port = s.port;
    const none = await activity(port);
    check('US-158: sem pasta de registros, a resposta é sem-registro', none.status === 200 && none.data.situacao === 'sem-registro' && none.data.itens.length === 0, none.body);
    const stale = put(a, 'velha.jsonl', [user(ago(3 * 24 * 60 * M), 'oi'), say(ago(3 * 24 * 60 * M))]);
    const past = new Date(Date.now() - 3 * 24 * 60 * M);
    fs.utimesSync(stale, past, past);
    const old = await activity(port);
    check('US-158: registro só de dias atrás: ok e lista vazia', old.data.situacao === 'ok' && old.data.itens.length === 0, old.body);
    const away = records(path.join(a.lar, 'outro'));
    const foreign = put(a, 'alheia.jsonl', [away.user(ago(20 * S), 'x'), away.use(ago(5 * S), 'Edit')]);
    const mixed = await activity(port);
    check('US-158: hoje só há sessão alheia na pasta, mas este projeto tem registro antigo: ok, não sem-registro', mixed.data.situacao === 'ok' && mixed.data.itens.length === 0, mixed.body);
    fs.rmSync(foreign);

    put(a, 's1.jsonl', [user(ago(20 * S), 'pedido'), use(ago(10 * S), 'Agent')]);
    // one file per case, told apart by the first timestamp it wrote
    const starts = {};
    let k = 0;
    const agent = (name, tail, { type = 'tl', description = '', flow = false, prompt = 'faça' } = {}) => {
      const at = ago(20 * M + (k++) * S);
      starts[name] = at;
      return put(a, path.join('s1', 'subagents', ...(flow ? ['workflows', 'wf_1'] : []), `agent-${name}.jsonl`), [user(at, prompt), ...tail], { agentType: type, description });
    };
    agent('handback', [use(ago(9 * S), 'SubagentHandback'), result(ago(8 * S))]);
    agent('struct', [use(ago(9 * S), 'StructuredOutput'), result(ago(8 * S))]);
    agent('structErr', [use(ago(9 * S), 'StructuredOutput'), result(ago(8 * S), 't1', { is_error: true })]);
    agent('endTurn', [say(ago(8 * S))]);
    agent('bash5', [use(ago(5 * M), 'Bash', { command: 'sleep 1' })]);
    agent('under2', [use(ago(90 * S), 'Read')]);
    agent('over2', [use(ago(150 * S), 'Read')]);
    agent('plainResult', [use(ago(5 * M), 'Read'), result(ago(5 * M))]);
    agent('resumed', [use(ago(9 * M), 'SubagentHandback'), result(ago(9 * M)), user(ago(8 * S), 'mais uma coisa')]);
    agent('cut', [use(ago(9 * S), 'Read'), user(ago(8 * S), [{ type: 'text', text: '[Request interrupted by user]' }])]);
    agent('clock', [say(new Date(Date.UTC(2999, 0, 1)).toISOString(), 'tool_use'), say('x')]);
    agent('flow', [use(ago(9 * S), 'StructuredOutput'), result(ago(8 * S))], { flow: true, type: 'workflow-subagent' });
    agent('maxTokens', [say(ago(8 * S), 'max_tokens')]);
    // the clock was ahead and the file has been quiet: the file's own time says so
    const ahead = agent('ahead', [use(new Date(Date.UTC(2999, 0, 1)).toISOString(), 'Edit')]);
    const quiet = new Date(Date.now() - 20 * M), future = new Date(Date.UTC(2999, 0, 1)).toISOString();
    fs.utimesSync(ahead, quiet, quiet);
    fs.utimesSync(put(a, path.join('s1', 'subagents', 'agent-allAhead.jsonl'), [user(future, 'x'), say(future)], { agentType: 'dba' }), quiet, quiet);
    // a workflow agent's file opens with the owner's request, at the hour of the launch; its own request comes next
    const born = ago(40 * S);
    agent('late', [user(born, 'leia .marvin/Planejamento/Novos/Loja/Pag/US-01-um/Sobre.md'), use(ago(9 * S), 'StructuredOutput'), result(ago(8 * S))], { flow: true, type: 'po', prompt: 'faça a US-02' });
    const turn = ago(70 * S);
    put(a, 's2.jsonl', [user(ago(30 * M), 'antes'), say(ago(29 * M)), user(turn, 'agora'), say(ago(60 * S))]);
    const asking = ago(30 * S);
    put(a, 's3.jsonl', [user(asking, 'pergunte'), use(ago(10 * S), 'AskUserQuestion')]);

    let got = await activity(port);
    const by = (d, name) => d.data.itens.find(i => i.inicio === starts[name]) || {};
    const is = (name, estado, acao) => by(got, name).estado === estado && by(got, name).acao === acao;
    check('US-158: SubagentHandback e StructuredOutput sem erro, e end_turn, provam que o agente terminou, com início e fim',
      ['handback', 'struct', 'endTurn'].every(n => is(n, 'terminou', null) && by(got, n).fim && by(got, n).sinal === null), got.body);
    check('US-158: StructuredOutput com erro não termina nada', is('structErr', 'trabalhando', 'entregando'), got.body);
    check('US-158: o limite é de 2 min: antes trabalhando, depois sem sinal com o horário do último registro',
      is('under2', 'trabalhando', 'lendo') && is('over2', 'sem-sinal', 'lendo') && !!by(got, 'over2').sinal && by(got, 'over2').fim === null, got.body);
    check('US-158: comando parado há 5 min e resultado comum no fim são sem sinal, nunca trabalhando nem terminou',
      is('bash5', 'sem-sinal', 'comandando') && is('plainResult', 'sem-sinal', 'lendo'), got.body);
    check('US-158: agente retomado volta a trabalhar; interrompido é sem sinal', is('resumed', 'trabalhando', 'comecando') && is('cut', 'sem-sinal', 'lendo'), got.body);
    check('US-158: horário no futuro é limitado ao agora e horário inválido é ignorado',
      is('clock', 'trabalhando', 'comecando') && !got.body.includes('2999') && !got.body.includes('NaN'), got.body);
    check('US-158: resposta cortada no meio é sem sinal, nunca trabalhando', is('maxTokens', 'sem-sinal', 'comecando'), got.body);
    const allAhead = got.data.itens.find(i => i.papel === 'dba') || {};
    check('US-158: horário adiantado num arquivo parado há 20 min é sem sinal, e o início nunca passa do fim',
      is('ahead', 'sem-sinal', 'editando') && allAhead.estado === 'terminou' && allAhead.inicio <= allAhead.fim, got.body);
    const late = got.data.itens.find(i => i.papel === 'po') || {};
    check('US-158: o agente de workflow começa no pedido dele, não no lançamento, e a US é a do pedido dele', late.inicio === born && late.us === 'US-01' && !by(got, 'late').estado, got.body);
    check('US-158: agente de workflow entra, como ajudante sem papel', by(got, 'flow').tipo === 'workflow' && by(got, 'flow').papel === 'ajudante sem papel' && by(got, 'flow').estado === 'terminou', got.body);
    const mains = got.data.itens.filter(i => i.tipo === 'principal');
    check('US-158: sessão principal: end_turn é "respondeu" (nunca "terminou"), com o começo da resposta; pergunta pendente é a ação',
      mains.some(i => i.estado === 'respondeu' && i.inicio === turn && i.fim && i.acao === null && i.papel === 'sessão principal')
      && mains.some(i => i.inicio === asking && i.estado === 'trabalhando' && i.acao === 'perguntando')
      && mains.some(i => i.estado === 'trabalhando' && i.acao === 'delegando') && !mains.some(i => i.estado === 'terminou'), JSON.stringify(mains));
    check('US-158: trabalhando vem primeiro, depois sem sinal, depois o resto', /^(trabalhando,)+(sem-sinal,)+((respondeu|terminou),?)+$/.test(got.data.itens.map(i => i.estado).join()), got.data.itens.map(i => i.estado).join());
    check('US-158: a resposta e cada item têm só os campos do contrato', Object.keys(got.data).sort().join() === 'cortados,itens,projeto,situacao'
      && got.data.itens.every(i => Object.keys(i).sort().join() === KEYS) && got.data.projeto === 'projeto' && got.data.cortados === 0, got.body);

    // actions: the last tool used, from a closed list
    const ACTS = [['Read', 'lendo'], ['Grep', 'procurando'], ['Glob', 'procurando'], ['ToolSearch', 'procurando'], ['Edit', 'editando'], ['Write', 'editando'],
      ['WebSearch', 'pesquisando'], ['Task', 'delegando'], ['SendMessage', 'delegando'], ['Skill', 'outra'], ['constructor', 'outra'], ['mcp__x__y', 'outra']];
    ACTS.forEach(([tool], i) => agent('act' + i, [use(ago(9 * S), tool)]));
    const COMMANDS = [['node teste.mjs', 'testando'], ['cd x && npm run test', 'testando'], ['CI=1 pytest -q', 'testando'], ['echo "npm test"', 'comandando'], ['ls', 'comandando']];
    COMMANDS.forEach(([command], i) => agent('cmd' + i, [use(ago(9 * S), i % 2 ? 'PowerShell' : 'Bash', { command })]));
    got = await activity(port);
    check('US-158: cada ferramenta vira uma ação da lista fechada', ACTS.every(([, acao], i) => by(got, 'act' + i).acao === acao), JSON.stringify(ACTS.map((_, i) => by(got, 'act' + i).acao)));
    check('US-158: comando de teste é "testando"; o resto, "comandando"', COMMANDS.every(([, acao], i) => by(got, 'cmd' + i).acao === acao), JSON.stringify(COMMANDS.map((_, i) => by(got, 'cmd' + i).acao)));

    // US: only one distinct id, and only one that is a card of the board
    fs.rmSync(path.join(logsOf(a), 's1', 'subagents'), { recursive: true, force: true });
    agent('usDesc', [], { description: 'US-01 contrato', prompt: 'veja a US-02' });
    agent('usPath', [], { prompt: 'US-02 antes; leia .marvin/Planejamento/Novos/Loja/Pag/US-01-um/Sobre.md' });
    agent('usTwo', [], { prompt: 'US-01 e US-02' });
    agent('usGone', [], { description: 'US-999' });
    const win = (name, command, extra) => { starts[name] = ago(50 * S + (k++) * S); put(a, name + '.jsonl', [user(starts[name], 'abra'), use(ago(40 * S), 'Bash', { command }), result(ago(30 * S), 't1', extra)]); };
    win('winOk', 'node marvin.mjs --us Novos/Loja/Pag/US-02-dois');
    win('winFail', 'marvin --us Novos/Loja/Pag/US-02-dois', { is_error: true });
    win('winOut', 'marvin --us ../../cliente-x');
    got = await activity(port);
    check('US-158: a US do agente vem da descrição ou de um só caminho no pedido; ambígua ou fora do quadro é nula',
      by(got, 'usDesc').us === 'US-01' && by(got, 'usPath').us === 'US-01' && by(got, 'usTwo').us === null && by(got, 'usGone').us === null, got.body);
    check('US-158: a US da sessão principal vem do marvin --us que deu certo', by(got, 'winOk').us === 'US-02' && by(got, 'winFail').us === null && by(got, 'winOut').us === null, got.body);
    file(a, US('US-02b-outra'), usText('US-02b-outra', 'ativa'));
    await state(port);   // the board is read again, now with both US-02 and US-02b
    win('winLetter', 'node marvin.mjs --us Novos/Loja/Pag/US-02b-outra');
    win('winNoCard', 'marvin --us Novos/Loja/Pag/US-01b-sem-cartao');
    got = await activity(port);
    check('US-158: US com letra fica no próprio cartão, nunca no da US-mãe',
      by(got, 'winLetter').us === 'US-02b' && by(got, 'winOk').us === 'US-02' && by(got, 'winNoCard').estado !== undefined && by(got, 'winNoCard').us === null, got.body);

    // roles
    file(a, '.claude/agents/dev-loja.md', '---\nname: dev-loja\n---\n');
    const TYPES = [['tl', 'tl'], ['dev-loja', 'dev-loja'], ['Explore', 'Explore'], ['general-purpose', 'ajudante sem papel'], ['', 'ajudante sem papel'],
      ['<img src=x onerror=alert(1)>', 'outro'], ['nome-inventado', 'outro'], ['__proto__', 'outro'], ['x'.repeat(10000), 'outro']];
    TYPES.forEach(([type], i) => agent('role' + i, [], { type }));
    got = await activity(port);
    check('US-158: o papel sai só de uma lista permitida; o resto é "outro"', TYPES.every(([, papel], i) => by(got, 'role' + i).papel === papel), JSON.stringify(TYPES.map((_, i) => by(got, 'role' + i).papel)));
  } finally {
    if (s) await stop(s);
    cleanup(a);
  }

  // Leak, other project, broken input and links: every planted string carries CANARIO.
  const b = arena('atividade-vaza');
  s = null;
  try {
    base(b);
    const out = path.join(b.base, 'fora'), sub = path.join(b.proj, 'CANARIO-pasta');
    fs.mkdirSync(sub, { recursive: true });
    const { user, use, result } = records(b.proj);
    const ids = { sessionId: 'CANARIO-sessao-id', uuid: 'CANARIO-uuid' };
    put(b, 'CANARIO-sessao.jsonl', [
      { ...user(ago(30 * S), 'CANARIO-pedido'), ...ids },
      { ...records(sub).use(ago(20 * S), 'mcp__CANARIO__ferramenta', { command: 'CANARIO-comando', file_path: 'CANARIO-arquivo.js', prompt: 'CANARIO-prompt', description: 'CANARIO-desc' }, 'CANARIO-tool-id'), ...ids },
      { ...result(ago(15 * S), 'CANARIO-tool-id', { content: 'CANARIO-resultado' }), ...ids },
      { type: 'assistant', cwd: b.proj, timestamp: ago(10 * S), message: { model: 'CANARIO-modelo', stop_reason: 'tool_use', content: [{ type: 'thinking', thinking: 'CANARIO-pensamento' }, { type: 'text', text: 'CANARIO-resposta' }] } },
    ]);
    const good = (name, at, extra = []) => put(b, path.join('CANARIO-sessao', 'subagents', `agent-CANARIO-${name}.jsonl`), [user(at, 'CANARIO-pedido do agente'), ...extra, use(ago(9 * S), 'Read', { file_path: 'CANARIO-x' })], { agentType: 'qa', description: 'CANARIO-meta' });
    put(b, path.join('CANARIO-sessao', 'subagents', 'workflows', 'wf_CANARIO', 'journal.jsonl'), [{ type: 'result', result: 'CANARIO-journal' }]);
    good('bom', ago(40 * S));
    // another project in the SAME folder, and a sibling folder
    const other = records(path.join(b.lar, 'outro')), twin = records(b.proj + '-x');
    put(b, 'CANARIO-outro.jsonl', [other.user(ago(30 * S), 'x'), use(ago(5 * S), 'Edit')]);
    put(b, path.join('CANARIO-outro', 'subagents', 'agent-dentro.jsonl'), [user(ago(30 * S), 'x'), use(ago(5 * S), 'Edit')], { agentType: 'po' });
    put(b, 'irmao.jsonl', [twin.user(ago(30 * S), 'x'), twin.use(ago(5 * S), 'Edit')]);
    put(b, 'sem-cwd.jsonl', [{ type: 'user', timestamp: ago(5 * S), message: { content: 'x' } }]);
    put(b, path.join('..', path.basename(logsOf(b)) + '-x', 's.jsonl'), [user(ago(30 * S), 'x'), use(ago(5 * S), 'Edit')]);
    // a session that started here and went away: the outside lines count for nothing
    put(b, 'cd.jsonl', [user(ago(60 * S), 'x'), use(ago(50 * S), 'Grep'), other.use(ago(2 * S), 'Edit', {}, 't2')]);
    // broken input: none of it may take the answer down
    const broken = good('quebrado', ago(41 * S), ['{"type":"user", CANARIO-quebrada', JSON.stringify({ type: 'user', cwd: b.proj, timestamp: { toString: 1, valueOf: 1 }, message: { content: 'x' } }), 'null', '[]', records(b.proj).user(ago(20 * S), null), '{"type":"assistant","cwd":' + JSON.stringify(b.proj) + ',"message":{"content":null}}']);
    fs.appendFileSync(broken, '{"type":"assistant","CANARIO-metade');
    put(b, path.join('CANARIO-sessao', 'subagents', 'agent-meta.jsonl'), [user(ago(42 * S), 'x'), use(ago(9 * S), 'Read')], '{quebrado CANARIO');
    put(b, path.join('CANARIO-sessao', 'subagents', 'agent-sem-meta.jsonl'), [user(ago(43 * S), 'x'), use(ago(9 * S), 'Read')]);
    const huge = 'CANARIO'.repeat(300000);   // 2 MB lines, one in the middle and one last
    good('grande', ago(44 * S), [result(ago(20 * S), 'z', { content: huge })]);
    put(b, path.join('CANARIO-sessao', 'subagents', 'agent-fim-grande.jsonl'), [user(ago(45 * S), 'x'), use(ago(30 * S), 'Read'), result(ago(9 * S), 't1', { content: huge })], { agentType: 'po' });
    // links into another folder, with records that would otherwise pass every filter
    const plant = (dir) => { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'agent-ligado.jsonl'), rows([user(ago(40 * S), 'x'), use(ago(5 * S), 'Write')])); };
    plant(path.join(out, 'sessao', 'subagents'));
    plant(path.join(out, 'run'));
    junction(path.join(out, 'sessao'), path.join(logsOf(b), 'ligada'));
    junction(path.join(out, 'run'), path.join(logsOf(b), 'CANARIO-sessao', 'subagents', 'workflows', 'ligado'));
    fs.writeFileSync(path.join(out, 'arquivo.jsonl'), rows([user(ago(40 * S), 'x'), use(ago(5 * S), 'Write')]));
    let linked = false;
    try { fs.symlinkSync(path.join(out, 'arquivo.jsonl'), path.join(logsOf(b), 'ligado.jsonl'), 'file'); linked = true; } catch {}

    const before = snapshot(b.base);
    s = await serve(b);
    const sse1 = await sse(s.port);
    const got = await activity(s.port);
    const mains = got.data.itens.filter(i => i.tipo === 'principal');
    const roles = got.data.itens.map(i => i.papel).sort().join();
    check('US-158: só este projeto: outro cwd, pasta irmã, sem cwd e sessão alheia na mesma pasta ficam de fora',
      got.data.situacao === 'ok' && !got.data.itens.some(i => i.acao === 'editando') && mains.length === 2, got.body);
    check('US-158: linha de fora de uma sessão daqui não vira ação nem horário', mains.some(i => i.acao === 'procurando' && i.estado === 'trabalhando'), got.body);
    check('US-158: junction não é seguida', !got.data.itens.some(i => i.tipo === 'workflow' || i.acao === 'editando'), got.body);
    if (linked) check('US-158: link de arquivo não é seguido', mains.length === 2 && !got.data.itens.some(i => i.acao === 'editando'), got.body);
    else { console.log('  - US-158 link de arquivo pulado: sem permissão para criar (1 check)'); skipped++; }
    check('US-158: linha quebrada, pela metade, registro de 2 MB e meta.json quebrado ou ausente não derrubam a rota',
      got.status === 200 && roles === 'ajudante sem papel,ajudante sem papel,po,qa,qa,qa,sessão principal,sessão principal' && (await req(s.port, '/api/saude')).status === 200, roles + NLQ + got.body);
    await until(() => events(sse1) > 0);
    const seen = [got.body, (await req(s.port, '/api/estado')).body, (await req(s.port, '/painel.js')).body, (await req(s.port, '/img/gente.png')).body, sse1.text, s.out].join(NLQ);
    const slashes = [b.proj, b.proj.replace(/\\/g, '/'), JSON.stringify(b.proj).slice(1, -1), b.lar, b.lar.replace(/\\/g, '/'), path.basename(logsOf(b))];
    check('US-158: nenhum texto, comando, arquivo, id, modelo ou caminho dos registros sai do painel', !seen.includes('CANARIO') && !slashes.some(p => got.body.includes(p)), seen.slice(Math.max(0, seen.indexOf('CANARIO') - 200), seen.indexOf('CANARIO') + 200));
    sse1.close();
    await stop(s);
    s = null;
    check('US-158: ler a atividade não escreve nada no projeto nem no HOME', snapshot(b.base) === before && before.length > 0);
  } finally {
    if (s) await stop(s);
    cleanup(b);
  }

  // No SessionStart hook: the first line with a cwd is the request, here with a pasted screenshot, bigger than the first read.
  const foto = arena('atividade-foto');
  s = null;
  try {
    base(foto);
    const { user, use } = records(foto.proj);
    const shot = [{ type: 'text', text: 'veja' }, { type: 'image', source: { type: 'base64', data: 'A'.repeat(400 << 10) } }];
    put(foto, 's.jsonl', [user(ago(30 * S), shot), use(ago(10 * S), 'Edit')]);
    put(foto, path.join('s', 'subagents', 'agent-a.jsonl'), [user(ago(20 * S), 'x'), use(ago(9 * S), 'Read')], { agentType: 'qa' });
    // and a big one that never says where it started
    put(foto, 'mudo.jsonl', [{ type: 'user', timestamp: ago(5 * S), message: { content: 'A'.repeat(400 << 10) } }]);
    s = await serve(foto);
    const got = await activity(s.port), again = await activity(s.port);
    check('US-158: primeira linha maior que 256 KB não some com a sessão nem com os subagentes dela',
      got.data.situacao === 'ok' && got.data.itens.map(i => i.papel + ' ' + i.acao).sort().join() === 'qa lendo,sessão principal editando', got.body);
    check('US-158: registro grande sem cwd não é relido enquanto não muda', got.bytes > 0 && again.bytes === 0 && again.body === got.body, got.bytes + ' ' + again.bytes);
  } finally {
    if (s) await stop(s);
    cleanup(foto);
  }

  // Incremental reading, the push, the defenses and the ceilings.
  const c = arena('atividade-inc');
  s = null;
  try {
    base(c);
    const { user, use, result, say } = records(c.proj);
    const main = put(c, 's.jsonl', [user(ago(30 * S), 'x'), use(ago(20 * S), 'Read')]);
    s = await serve(c);
    const port = s.port;
    const first = await activity(port), again = await activity(port);
    check('US-158: sem registro novo nada é relido e a resposta é a mesma', first.bytes > 0 && again.bytes === 0 && again.body === first.body, first.bytes + ' ' + again.bytes);
    const stream = await sse(port);
    await until(() => events(stream) > 0);
    const versao = (await state(port)).versao, etag = (await req(port, '/api/estado')).headers.etag;
    const pushes = events(stream), mudou = changes(stream);
    const line = JSON.stringify(use(ago(2 * S), 'Edit', { file_path: 'ação.js' }, 't2')) + NLQ;
    const bytes = Buffer.from(line), middle = bytes.indexOf(Buffer.from('ç')) + 1;   // half a line, cut inside a character
    fs.appendFileSync(main, bytes.subarray(0, middle));
    const half = await activity(port);
    check('US-158: linha pela metade não muda nada', half.body === first.body, half.body);
    fs.appendFileSync(main, bytes.subarray(middle));
    const pushed = await until(() => events(stream) > pushes);
    const full = await activity(port);
    check('US-158: completar a linha empurra "atividade" e a ação muda', !!pushed && full.data.itens[0].acao === 'editando', stream.text);
    check('US-158: atividade não sobe a versão, não empurra "mudou" e não troca o ETag do estado',
      (await state(port)).versao === versao && changes(stream) === mudou && (await req(port, '/api/estado', { headers: { 'if-none-match': etag } })).status === 304, stream.text);
    stream.close();

    const extra = JSON.stringify(result(ago(S), 't2')) + NLQ;
    fs.appendFileSync(main, extra);
    const delta = await activity(port);
    check('US-158: um acréscimo lê só o acréscimo', delta.bytes === Buffer.byteLength(extra) + 1, delta.bytes + ' de ' + Buffer.byteLength(extra));
    fs.appendFileSync(main, rows([result(ago(S), 'z', { content: 'x'.repeat(9 << 20) }), say(ago(S))]));
    const jump = await activity(port);
    check('US-158: acréscimo acima do teto recomeça pela cauda, sem ler o arquivo todo', jump.data.itens[0].estado === 'respondeu' && jump.bytes < 5 << 20, jump.bytes + ' ' + jump.body);
    fs.writeFileSync(main, rows([user(ago(S), 'de novo')]));
    const cut = await activity(port);
    check('US-158: arquivo truncado é relido do começo', cut.status === 200 && cut.data.itens[0].acao === 'comecando', cut.body);

    const filler = rows([user(ago(M), 'x'.repeat(1 << 20))]);
    const big = put(c, 'grande.jsonl', [user(ago(M), 'x')]);
    for (let i = 0; i < 40; i++) fs.appendFileSync(big, filler);
    fs.appendFileSync(big, rows([user(ago(5 * S), 'y'), use(ago(4 * S), 'Grep')]));
    const heavy = await activity(port);
    check('US-158: arquivo de 40 MB: lê só as pontas', heavy.data.itens.some(i => i.acao === 'procurando') && heavy.bytes < 8 << 20, String(heavy.bytes));

    const bad = async (headers, method = 'GET') => (await req(port, '/api/atividade', { headers, method })).status;
    check('US-158: Host, origem e método recusados como no resto do painel',
      await bad({ host: 'evil.test' }) === 403 && await bad({ origin: 'http://evil.test' }) === 403 && await bad({ 'sec-fetch-site': 'cross-site' }) === 403
      && await bad({ 'sec-fetch-site': 'same-site' }) === 403 && await bad({}, 'POST') === 405);
    const head = await req(port, '/api/atividade', { method: 'HEAD' });
    check('US-158: HEAD sem corpo, com no-store e a CSP do painel', head.status === 200 && head.body === '' && head.headers['cache-control'] === 'no-store'
      && /default-src 'none'/.test(head.headers['content-security-policy']) && head.headers['x-content-type-options'] === 'nosniff', JSON.stringify(head.headers));
    const js = (await req(port, '/painel.js')).body;
    let parses = true; try { new vm.Script(js); } catch { parses = false; }
    check('US-158: a tela traz a seção, os textos de vazio e o limite, e não usa innerHTML na atividade', parses
      && ['Nenhuma atividade hoje.', 'Ainda não há registro do Claude Code', 'Sessões em worktree ou subpasta'].every(t => js.includes(t))
      && js.indexOf('function actLine') > 0 && !/innerHTML/.test(js.slice(js.indexOf('function actLine'), js.indexOf('function column'))));
    const screen = js.slice(js.indexOf('const ACTIONS'), js.indexOf('function actItem'));
    const shown = (x) => vm.runInNewContext(screen + 'actLine(x, now)', { x, now: Date.now(), offline: false });
    const answered = { papel: 'sessão principal', estado: 'respondeu', inicio: ago(9 * M), fim: ago(4 * M) };
    const whole = shown(answered), noStart = shown({ ...answered, inicio: null });
    check('US-158: a tela de quem respondeu mostra início, fim e duração; sem início, só a hora do fim',
      whole.state === 'respondeu' && /^\d\d:\d\d às \d\d:\d\d, 5 min$/.test(whole.time) && noStart.state === 'respondeu' && /^às \d\d:\d\d$/.test(noStart.time),
      JSON.stringify([whole, noStart]));
    const dry = run(c, '--painel', '--dry-run');
    check('US-158: o --dry-run diz que o painel lê os registros, sem caminho pessoal', dry.stdout.split(NLQ).some(l => /registros do Claude Code/.test(l) && !l.includes(path.basename(c.base))), dry.stdout);
  } finally {
    if (s) await stop(s);
    cleanup(c);
  }

  // One request can be a long run of the same folder name: it must not hold the server.
  const lenta = arena('atividade-lenta');
  s = null;
  try {
    base(lenta);
    const { user, use } = records(lenta.proj);
    const asked = ago(30 * S);
    put(lenta, 's.jsonl', [user(asked, 'x'), user(ago(20 * S), '<bash-input>ls</bash-input>')]);
    put(lenta, path.join('s', 'subagents', 'agent-a.jsonl'), [user(ago(30 * S), 'Planejamento' + '/Planejamento'.repeat(19000)), use(ago(5 * S), 'Read')], { agentType: 'qa' });
    s = await serve(lenta);
    const began = performance.now(), got = await activity(s.port), took = performance.now() - began;
    check('US-158: pedido com caminho repetido 19 mil vezes não trava a leitura', got.data.itens.some(i => i.papel === 'qa' && i.acao === 'lendo') && took < 3000, Math.round(took) + ' ms');
    const typed = got.data.itens.find(i => i.tipo === 'principal') || {};
    check('US-158: comando que o dono digita com ! não abre turno', typed.inicio === asked, got.body);
  } finally {
    if (s) await stop(s);
    cleanup(lenta);
  }

  // A dot and a space in the path: Claude Code names the folder with every non-alphanumeric turned into '-'.
  const e = arena('atividade-ponto');
  e.proj = path.join(e.lar, 'meu.app x');
  s = null;
  try {
    fs.mkdirSync(e.proj, { recursive: true });
    base(e);
    const { user, use, result, say } = records(e.proj);
    const plain = path.join('..', e.proj.replace(/[^A-Za-z0-9]/g, '-'));
    // the request and the `marvin --us` sit 1 MB before the end, past the first tail
    const asked = ago(9 * M);
    put(e, path.join(plain, 'longa.jsonl'), [user(asked, 'x'), use(ago(8 * M), 'Bash', { command: 'marvin --us Novos/Loja/Pag/US-02-dois' }), result(ago(8 * M)),
      ...Array.from({ length: 8 }, () => result(ago(5 * M), 'z', { content: 'x'.repeat(128 << 10) })), say(ago(4 * M))]);
    put(e, path.join(plain, 'longa', 'subagents', 'agent-a.jsonl'), [user(ago(30 * S), 'x'), use(ago(5 * S), 'Grep')], { agentType: 'qa' });
    s = await serve(e);
    const only = await activity(s.port);
    check('US-158: projeto com ponto e espaço no caminho: lê a pasta com todo caractere não alfanumérico trocado por -',
      only.data.situacao === 'ok' && only.data.itens.map(i => i.papel).sort().join() === 'qa,sessão principal', only.body);
    const long = only.data.itens.find(i => i.tipo === 'principal') || {};
    check('US-158: pedido e marvin --us longe do fim: a sessão principal mantém início e US',
      long.estado === 'respondeu' && long.inicio === asked && !!long.fim && long.us === 'US-02', only.body);
    // the other candidate folder is read too; a project that shares the plain name stays out
    put(e, 'curta.jsonl', [user(ago(30 * S), 'x'), use(ago(5 * S), 'Read')]);
    const twin = records(path.join(e.lar, 'meu-app x'));
    put(e, path.join(plain, 'gemeo.jsonl'), [twin.user(ago(30 * S), 'x'), twin.use(ago(5 * S), 'Edit')]);
    const both = await activity(s.port);
    check('US-158: as duas pastas candidatas são lidas, e o projeto vizinho de mesmo nome de pasta fica de fora',
      both.data.itens.map(i => i.acao || i.estado).sort().join() === 'lendo,procurando,respondeu', both.body);
  } finally {
    if (s) await stop(s);
    cleanup(e);
  }

  const d = arena('atividade-muitos');
  s = null;
  try {
    base(d);
    const { user, use } = records(d.proj);
    put(d, 's.jsonl', [user(ago(30 * S), 'x')]);
    for (let i = 0; i < 59; i++) put(d, path.join('s', 'subagents', `agent-${i}.jsonl`), [user(ago(30 * S), 'x'), use(ago(5 * S), 'Read')], { agentType: 'qa' });
    s = await serve(d);
    const many = await activity(s.port);
    check('US-158: mais de 50 registros: 50 itens e o resto contado', many.data.itens.length === 50 && many.data.cortados === 10, many.data.itens.length + ' ' + many.data.cortados);
    await stop(s);
    fs.rmSync(logsOf(d), { recursive: true, force: true });
    fs.writeFileSync(logsOf(d), 'x');   // a file where the folder should be: not ENOENT
    s = await serve(d);
    const bad = await activity(s.port);
    check('US-158: pasta ilegível é dita, e o resto do painel segue', bad.data.situacao === 'ilegivel' && (await state(s.port)).contagem.total === 4, bad.body);
    await stop(s);
    fs.rmSync(logsOf(d));
    put(d, 's.jsonl', [records(path.join(d.lar, 'outro')).user(ago(30 * S), 'x')]);
    s = await serve(d);
    check('US-158: pasta só com sessão de outro projeto é sem-registro', (await activity(s.port)).data.situacao === 'sem-registro');
  } finally {
    if (s) await stop(s);
    cleanup(d);
  }
}

// ── US-151, part A. The data the new screens read: fields of each US, the team, the office figures.
{
  const a = arena('painel-time');
  let s;
  try {
    base(a);
    const home = a.lar.replace(/\\/g, '/');
    const inHome = [path.join(a.lar, 'segredo'), home + '/segredo', path.join(a.proj, 'src')].join(' e ');
    const note = (name, estado, opts = {}, front = '') => file(a, US(name), usText(name, estado, opts).replace('pai: ../Sobre.md', 'pai: ../Sobre.md' + front));
    const questions = '\n' + Array.from({ length: 12 }, (_, i) => '- ❓ pergunta ' + (i + 1) + (i ? '?' : ' ' + 'x'.repeat(3000))).join('\n') + '\n';
    note('US-10-perguntas', 'anotada', { extra: questions });
    note('US-11-fechada', 'concluida', { extra: questions });
    note('US-20-depende', 'refinada', { extra: '\n**Depende de:** US-01, US-999, US-01, US-20\n' });
    note('US-21-barra', 'pausada', {}, '\ndesde: 01/01/2020');
    note('US-22-iso', 'pausada', {}, '\ndesde: 2020-01-01');
    note('US-23-sem-data', 'pausada');
    // a second feature on src/a.js makes it núcleo
    file(a, `${PL}/Novos/Loja/Outra/Sobre.md`, '---\ntipo: feature\nestado: ativa\npai: ../Sobre.md\n---\n# Outra\n');
    file(a, `${PL}/Novos/Loja/Outra/US-30-nucleo/Sobre.md`, usText('US-30-nucleo', 'refinada'));
    note('US-31-ilha', 'refinada', { code: '`src/a.js`\n- `src/b.js`' });
    note('US-32-sem-codigo', 'refinada', { code: '' });
    note('US-40-caminho', 'ativa', { extra: '\n- ❓ onde fica ' + inHome + '?\n', rumo: '02/01/2020', code: 'src/c.js' }, '\nespera: ' + inHome);
    const rumoFile = path.join(a.proj, US('US-40-caminho'));
    const planted = [['— aberta.', '— em ' + inHome], ['# US-40-caminho', '# US-40-caminho em ' + inHome], ['porque sim', 'porque ' + inHome], ['funciona', 'funciona em ' + inHome],
      ['| um | tl | Opus · médio |', '| um | tl | Opus em ' + inHome + ' |'], ['| dois | dev |', '| dois em ' + inHome + ' | ' + inHome + ' |'], ['## Evidência\n', '## Evidência\n- em ' + inHome + '\n']];
    fs.writeFileSync(rumoFile, planted.reduce((t, [from, to]) => t.replace(from, () => to), fs.readFileSync(rumoFile, 'utf8')));
    file(a, `${PL}/Novos/Loja/Sobre.md`, '---\ntipo: epic\nestado: ativa\npai: ../../README.md\n---\n# Loja em ' + inHome + '\n');
    const elsewhere = path.join(a.base, 'fora-agentes'), agentsLink = path.join(a.proj, '.claude', 'agents');
    fs.mkdirSync(elsewhere, { recursive: true });
    fs.writeFileSync(path.join(elsewhere, 'sentinela-fora.md'), '# fora\n');
    junction(elsewhere, agentsLink);
    file(a, '.marvin/Memoria/onde_paramos.md', '## Em andamento\n- [US-40](../Planejamento/Novos/Loja/Pag/US-40-caminho/Sobre.md) — rodar em ' + inHome + '\n');
    const skill = (rel, description) => file(a, '.claude/' + rel, '---\ndescription: ' + description + '\n---\ncorpo\n');
    skill('commands/retomar.md', '"usa ' + inHome + '"');
    skill('commands/README.md', 'leia');
    for (let i = 0; i < 99; i++) skill('commands/c' + String(i).padStart(3, '0') + '.md', i === 1 ? 'y'.repeat(500) : 'faz ' + i);
    skill('skills/a-bloco/SKILL.md', '>\n  em bloco');
    const outside = path.join(a.base, 'fora-skill');
    fs.mkdirSync(outside, { recursive: true });
    fs.writeFileSync(path.join(outside, 'SKILL.md'), '---\ndescription: SENTINELA\n---\n');
    junction(outside, path.join(a.proj, '.claude', 'skills', 'a-fora'));
    s = await serve(a);
    const port = s.port;
    const answer = await req(port, '/api/estado');
    const st = JSON.parse(answer.body);
    const card = (name) => st.us.find(u => u.chave.endsWith('/' + name)) || {};

    const asked = card('US-10-perguntas');
    check('US-151: perguntasTexto traz 10 textos com corte e só das US abertas; perguntas segue com o número',
      asked.perguntas === 12 && asked.perguntasTexto.length === 10 && asked.perguntasTexto[0].length === 1000 && asked.perguntasTexto[0].endsWith('…') && asked.perguntasTexto[1] === 'pergunta 2?'
      && card('US-11-fechada').perguntas === 12 && card('US-11-fechada').perguntasTexto.length === 0, JSON.stringify([asked.perguntas, asked.perguntasTexto?.map(t => t.length), card('US-11-fechada').perguntasTexto]));
    check('US-151: depende traz só chaves que existem, sem repetir e sem a própria', JSON.stringify(card('US-20-depende').depende) === JSON.stringify([KEY('US-01-um')]), JSON.stringify(card('US-20-depende').depende));
    const paused = ['US-21-barra', 'US-22-iso', 'US-23-sem-data'].map(n => card(n).pausadaHa);
    check('US-151: pausadaHa sai da data nos dois formatos e é null sem data', paused[0] > 365 && paused[1] === paused[0] && paused[2] === null && card('US-01-um').pausadaHa === null, JSON.stringify(paused));
    const together = ['US-30-nucleo', 'US-32-sem-codigo', 'US-31-ilha', 'US-21-barra'].map(n => [card(n).junto, card(n).nucleo]);
    check('US-151: junto separa núcleo, sem código, ilha e o que não está na fila; nucleo lista o arquivo',
      JSON.stringify(together) === JSON.stringify([['nucleo', ['src/a.js']], ['sem-codigo', []], ['ilha', ['src/a.js']], [null, []]]), JSON.stringify(together));
    const hidden = card('US-40-caminho');
    const fields = [hidden.perguntasTexto?.[0], hidden.espera, hidden.proximo, hidden.rumo?.texto, st.equipe?.skills.itens[0].descricao];
    const roots = [a.lar, a.proj].flatMap(p => [p.replace(/\\/g, '/'), JSON.stringify(p).slice(1, -1)]);
    check('US-151: caminho do HOME em pergunta, espera, próximo passo, Rumo e description vira ~, e o JSON não tem ROOT nem HOME',
      fields.every(t => typeof t === 'string' && t.includes('~') && t.includes('segredo')) && !roots.some(p => answer.body.includes(p)), JSON.stringify(fields));
    // the role arrives lowercased, so the leak search ignores case
    const leaks = (body) => roots.filter(p => body.toLowerCase().includes(p.toLowerCase()));
    const titled = [hidden.titulo, hidden.etapas?.[0].modelo, hidden.etapas?.[1].etapa, hidden.etapas?.[1].papel, hidden.etapaAtual?.etapa, hidden.etapaAtual?.papel, st.epicos[0]?.titulo];
    check('US-151: caminho do HOME em título de US e de épico, etapa, papel e modelo do Time não sai em /api/estado',
      titled.every(t => typeof t === 'string' && t.includes('~')) && !leaks(answer.body).length, JSON.stringify([titled, leaks(answer.body)]));
    const page = await req(port, '/api/us?chave=' + encodeURIComponent(KEY('US-40-caminho')));
    const usData = JSON.parse(page.body);
    const texts = [usData.perguntas?.[0], usData.porqueHtml, usData.prontoHtml, usData.timeHtml, usData.rumoHtml, usData.evidenciaHtml];
    check('US-151: caminho do HOME em pergunta e nas seções da nota não sai em /api/us',
      texts.every(t => typeof t === 'string' && t.includes('~')) && !leaks(page.body).length, JSON.stringify([texts, leaks(page.body)]));
    const borrowed = st.equipe.agentes;
    fs.unlinkSync(agentsLink);
    file(a, '.claude/agents/meu.md', '# meu\n');
    const mine = await until(async () => { const names = (await state(port)).equipe.agentes; return names.includes('meu') && names; });
    check('US-151: .claude/agents como junction para fora não lista agentes; pasta de verdade lista',
      Array.isArray(borrowed) && !borrowed.length && JSON.stringify(mine) === '["meu"]', JSON.stringify([borrowed, mine]));

    const items = st.equipe.skills.itens, names = items.map(i => i.nome);
    check('US-151: skills: junction e README fora, description em bloco é null, corte em 200, 100 itens e cortados 1, marvin primeiro',
      items.length === 100 && st.equipe.skills.cortados === 1 && !names.includes('a-fora') && !names.includes('README') && !answer.body.includes('SENTINELA')
      && items.find(i => i.nome === 'a-bloco')?.descricao === null && items.find(i => i.nome === 'a-bloco').tipo === 'skill' && items.find(i => i.nome === 'c001').descricao.length === 200
      && items[0].nome === 'retomar' && items[0].origem === 'marvin' && items[1].origem === 'projeto', JSON.stringify([items.length, st.equipe.skills.cortados, names.slice(0, 4)]));

    const events = await sse(port);
    await until(() => /event: ola/.test(events.text));
    skill('commands/c000.md', 'faz outra coisa');
    const pushed = await until(() => changes(events) > 0);
    check('US-151: editar a description de uma skill empurra mudou', pushed && (await state(port)).equipe.skills.itens.find(i => i.nome === 'c000').descricao === 'faz outra coisa', events.text);
    events.close();

    const none = st.equipe.papeis;
    const team = async (rows) => {
      file(a, '.marvin/Contexto/Equipe.md', '# Equipe\n\n| outra | tabela |\n|---|---|\n| a | b |\n\n| Quando entra | **Papel** | Partida: modelo | O que não faz | Dono de |\n|---|---|---|---|---|\n' + rows.join('\n') + '\n');
      return until(async () => { const e = (await state(port)).equipe; return e.papeis.length && e; });
    };
    const got = await team(['| sempre | `tl` | Opus · médio | implementar | o **diff** |', '| nunca | Papel Inválido! | x | y | z |', ...Array.from({ length: 40 }, (_, i) => `| q | p${i} | | | d |`)]);
    check('US-151: sem Equipe.md os papéis são []; a tabela fora de ordem sai nas colunas certas e para em 30',
      Array.isArray(none) && !none.length && got && got.papeis.length === 30
      && JSON.stringify(got.papeis[0]) === JSON.stringify({ papel: 'tl', cuida: 'o diff', quando: 'sempre', naoFaz: 'implementar', partida: 'Opus · médio' }) && got.papeis[1].papel === 'p0',
      JSON.stringify([none, got && got.papeis.slice(0, 3)]));

    const png = (route, { method = 'GET', headers = {} } = {}) => new Promise((done) => {
      const r = http.request({ host: '127.0.0.1', port, path: route, method, headers: { host: '127.0.0.1:' + port, ...headers }, agent: false }, (res) => {
        const chunks = [];
        res.on('data', d => chunks.push(d));
        res.on('end', () => done({ status: res.statusCode, type: res.headers['content-type'], data: Buffer.concat(chunks) }));
      });
      r.on('error', () => done({ status: 0, data: Buffer.alloc(0) }));
      r.end();
    });
    const figures = [['fundo', 17774, 512, 324], ['moveis', 9333, 256, 237], ['gente', 39490, 720, 748]];
    const seen = [];
    for (const [name] of figures) seen.push(await png('/img/' + name + '.png'));
    check('US-151: as três figuras saem como PNG inteiro, com o tamanho e as dimensões certas',
      figures.every(([, size, w, h], i) => { const r = seen[i]; return r.status === 200 && r.type === 'image/png' && r.data.length === size && r.data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && r.data.readUInt32BE(16) === w && r.data.readUInt32BE(20) === h; }),
      JSON.stringify(seen.map(r => [r.status, r.type, r.data.length])));
    const lost = [];
    for (const route of ['/img/x.png', '/img/../x', '/img/fundo.png/']) lost.push((await png(route)).status);
    const foreign = await png('/img/fundo.png', { headers: { host: 'mau.example' } }), posted = await png('/img/fundo.png', { method: 'POST' }), head = await png('/img/fundo.png', { method: 'HEAD' });
    check('US-151: rota de figura é lista fechada: 404 fora dela, Host estranho 403, POST 405, HEAD sem corpo',
      lost.join() === '404,404,404' && foreign.status === 403 && posted.status === 405 && head.status === 200 && head.data.length === 0, [lost, foreign.status, posted.status, head.status, head.data.length].join(' '));
    const own = fs.readFileSync(SCRIPT, 'utf8');
    check('US-151: o script publicado leva a licença das figuras', own.includes('Copyright (c) 2026 Márcio Junior') && own.includes('The above copyright notice and this permission notice'));

    const logs = path.dirname(memoryPath(a.lar, a.proj));
    const at = (ms) => new Date(Date.now() - ms).toISOString();
    const record = (type, ms, content, stop) => JSON.stringify({ type, cwd: a.proj, timestamp: at(ms), message: { role: type, stop_reason: stop, content } });
    const session = [record('user', 30000, 'pergunte'), record('assistant', 20000, [{ type: 'tool_use', id: 'q1', name: 'AskUserQuestion', input: {} }], 'tool_use')];
    const write = () => { fs.mkdirSync(logs, { recursive: true }); fs.writeFileSync(path.join(logs, 's.jsonl'), session.join(NLQ) + NLQ); };
    const action = async () => JSON.parse((await req(port, '/api/atividade')).body).itens[0]?.acao;
    write();
    const pending = await action();
    session.push(record('user', 10000, [{ type: 'tool_result', tool_use_id: 'q1', content: 'sim' }]));
    write();
    const answered = await action();
    check('US-151: perguntando só enquanto a pergunta não tem resposta', pending === 'perguntando' && answered === 'comecando', pending + ' ' + answered);
  } finally {
    if (s) await stop(s);
    cleanup(a);
  }
}

// ── US-151, part B. The served screen itself: routes, ids, the pure rules (run in isolation) and the colours.
{
  const a = arena('tela');
  let s = null;
  try {
    base(a);
    s = await serve(a);
    const [html, css, js] = [(await req(s.port, '/')).body, (await req(s.port, '/painel.css')).body, (await req(s.port, '/painel.js')).body];

    const routes = (js.match(/\^#\\\/\(([a-z|]+)\)/) || [0, ''])[1].split('|');
    const linked = [...(html + js).matchAll(/#\/([a-z]+)/g)].map(m => m[1]);
    check('US-151: todo link #/ da tela é uma rota que existe, e há rota de início', routes.includes('inicio') && linked.length > 5 && linked.every(r => routes.includes(r)),
      JSON.stringify([routes, linked.filter(r => !routes.includes(r))]));
    const asked = [...js.matchAll(/\$\('([\w-]+)'\)/g)].map(m => m[1]);
    check("US-151: todo $('id') do script existe no HTML", asked.length > 8 && asked.every(id => html.includes('id="' + id + '"')), JSON.stringify(asked.filter(id => !html.includes('id="' + id + '"'))));
    check('US-151: um só innerHTML no script e nenhum outro jeito de escrever HTML ou estilo em atributo',
      (js.match(/innerHTML\s*=/g) || []).length === 1 && !/insertAdjacentHTML|outerHTML|setAttribute\('style'/.test(js));
    const tab = await req(s.port, '/favicon.ico'), headOnly = await req(s.port, '/favicon.ico', { method: 'HEAD' });
    check('US-160: /favicon.ico devolve a concha de 16 px como image/svg+xml, com a CSP do painel, e o HTML aponta para ela',
      tab.status === 200 && tab.headers['content-type'] === 'image/svg+xml' && /default-src 'none'/.test(tab.headers['content-security-policy']) && tab.headers['x-content-type-options'] === 'nosniff'
      && tab.body.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">') && tab.body.includes('r="5.2"') && headOnly.status === 200 && headOnly.body === ''
      && html.includes('<link rel="icon" type="image/svg+xml" href="/favicon.ico">'), tab.status + ' ' + tab.body.slice(0, 120));
    const mark = (html.match(/<span class="marca" aria-hidden="true">(.*?)<\/span>/) || [])[1] || '';
    const mask = (mark.match(/<mask id="([^"]+)">/) || [])[1];
    check('US-160: a marca do trilho é a concha de uma cor, 30 px, em currentColor, sem style= e com id de máscara que não se repete',
      mark.startsWith('<svg viewBox="0 0 64 64" width="30" height="30">') && !!mask && mark.includes('mask="url(#' + mask + ')"') && mark.includes('fill="currentColor"')
      && !/style=|href=/.test(mark) && html.split('id="' + mask + '"').length === 2 && !js.includes("'" + mask + "'"), mark.slice(0, 200));
    const logo = fs.readFileSync(path.join(HERE, 'docs', 'logo.svg'), 'utf8');
    check('US-160: docs/logo.svg é a concha', logo.includes('viewBox="0 0 64 64"') && logo.includes('r="4.5"') && logo.includes('#2f52e0') && !logo.includes('width="128"'), logo.slice(0, 120));
    check('US-151: o script não leva sobra de simulação nem sorteio', js.length > 1000 && !['Simular', 'EXD2', 'dia real', '22 de dezembro', 'Math.random'].some(t => js.includes(t)));

    const pure = js.slice(js.indexOf('// pure:start'), js.indexOf('// pure:end'));
    const { waitOf, ownerQueue, unlocks, roleParts } = vm.runInNewContext(pure + ';({ waitOf, ownerQueue, unlocks, roleParts })');
    const u = (chave, more) => ({ chave, estado: 'refinada', espera: null, perguntas: 0, depende: [], pausadaHa: null, ...more });
    const waits = [u('q', { perguntas: 2 }), u('a', { espera: 'dono decidir' }), u('d', { espera: '**US-12**: gateway no ar' }), u('c', { estado: 'concluida', perguntas: 1 })].map(x => waitOf(x));
    check('US-151: espera você = pergunta ou ação em US aberta; esperar outra US não conta', JSON.stringify(waits.map(w => [w.own, w.action, w.after]))
      === JSON.stringify([[true, false, null], [true, true, null], [false, false, 'US-12'], [false, false, null]]), JSON.stringify(waits));
    const list = [u('um', { perguntas: 1 }), u('dois', { perguntas: 1 }), u('f1', { depende: ['dois'] }), u('f2', { depende: ['dois'] }), u('f3', { estado: 'concluida', depende: ['um'] })];
    check('US-151: a decisão que destrava mais US vem primeiro, e US concluída não conta como destravada',
      ownerQueue(list).map(x => x.chave).join() === 'dois,um' && unlocks(list, 'um').length === 0 && unlocks(list, 'dois').length === 2, ownerQueue(list).map(x => x.chave).join());
    const parts = ['tl + po', '`qa`', 'humano', 'qa + Gemini via `agy` (stdin)'].map(p => roleParts(p).join());
    check('US-151: o papel da etapa vira nomes, sem papel fantasma', parts.join(';') === 'tl,po;qa;dono;qa', parts.join(';'));

    // The home column is sticky: an item of it taken as anchor makes the window scroll and only the centre moves.
    const anchored = (position) => {
      const side = {}, main = { contains: () => true };
      const item = (name, column) => {
        const el = { closest: (sel) => sel === '[data-a]' ? el : sel === '.lado' ? column : sel === '[data-k]' ? { dataset: { k: name } } : null,
          parentElement: { closest: () => null }, getBoundingClientRect: () => ({ top: 100, bottom: 120 }) };
        return el;
      };
      const column = item('coluna', side), centre = item('centro', null);
      main.querySelectorAll = () => [centre, column];
      const window = { scrollY: 300, innerHeight: 700, getComputedStyle: (el) => ({ position: el === side ? position : 'static' }) };
      const source = js.slice(js.indexOf('function anchorList()'), js.indexOf('const roots = () =>'));
      const run = new Function('window', 'document', 'main', 'pointer', source + 'return anchorList();');
      return run(window, { activeElement: column, elementFromPoint: () => column }, main, [1, 1]).map(x => x.k).join();
    };
    const pinned = anchored('sticky'), loose = anchored('static');
    check('US-151: a coluna fixa não serve de âncora de rolagem, mesmo sob o mouse e com foco; solta, serve',
      pinned === 'centro' && loose === 'coluna,coluna,centro,coluna', pinned + ' | ' + loose);

    const tokens = (text) => Object.fromEntries([...text.matchAll(/(--[\w-]+):([^;}]+)/g)].map(m => [m[1], m[2].trim()]));
    const light = tokens((css.match(/:root\{([^}]*)\}/) || [0, ''])[1]), dark = tokens((css.match(/:root\[data-tema=escuro\]\{([^}]*)\}/) || [0, ''])[1]);
    const used = [...new Set([...css.matchAll(/var\((--[\w-]+)/g)].map(m => m[1]))], defined = new Set(Object.keys(tokens(css)));
    const lost = used.filter(v => !defined.has(v)), dayOnly = Object.keys(light).filter(k => /#[0-9a-f]{3}|rgba?\(|color-mix/i.test(light[k]) && !(k in dark));
    check('US-151: toda var() da CSS tem definição e todo token de cor do claro existe no escuro', used.length > 30 && !lost.length && !dayOnly.length, JSON.stringify([lost, dayOnly]));

    const rgb = (hex) => { const h = hex.length === 4 ? [...hex.slice(1)].map(c => c + c).join('') : hex.slice(1); return [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)); };
    const colour = (value, vars) => {
      const v = String(value);
      const ref = v.match(/^var\((--[\w-]+)(?:,([^)]*))?\)$/);
      if (ref) return colour(vars[ref[1]] ?? ref[2], vars);
      const mix = v.match(/^color-mix\(in srgb,(#[0-9a-f]+) ([\d.]+)%,(#[0-9a-f]+)\)$/i);
      if (mix) { const [x, y] = [rgb(mix[1]), rgb(mix[3])], p = mix[2] / 100; return x.map((c, i) => c * p + y[i] * (1 - p)); }
      return /^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v) ? rgb(v) : null;
    };
    const lum = (c) => c.map(x => { const unit = x / 255; return unit <= .03928 ? unit / 12.92 : ((unit + .055) / 1.055) ** 2.4; }).reduce((n, x, i) => n + x * [.2126, .7152, .0722][i], 0);
    const ratio = (x, y) => { const [hi, lo] = [lum(x), lum(y)].sort((p, q) => q - p); return (hi + .05) / (lo + .05); };
    const classes = (night) => {
      const out = {};
      for (const m of css.matchAll(/(\[data-tema=escuro\] )?\.c-([a-z]+)\{([^}]*)\}/g)) if (!m[1] || night) out[m[2]] = { ...out[m[2]], ...tokens(m[3]) };
      return out;
    };
    const weak = [];
    let pairs = 0;
    for (const night of [false, true]) {
      const theme = night ? { ...light, ...dark } : light;
      const need = (name, fg, bg, vars) => { pairs++; const x = colour(fg, vars), y = colour(bg, vars); if (!x || !y || ratio(x, y) < 4.5) weak.push((night ? 'escuro ' : 'claro ') + name + ' ' + (x && y ? ratio(x, y).toFixed(2) : '?')); };
      for (const [name, set] of Object.entries(classes(night))) {
        const vars = { ...theme, ...set };
        need(name + ' t/f', 'var(--t)', 'var(--f)', vars);
        need(name + ' t/card', 'var(--t)', 'var(--card)', vars);
        need(name + ' pt/p2', 'var(--pt,#fff)', 'var(--p2)', vars);
      }
      for (const fg of ['--text', '--muted']) for (const bg of ['--bg', '--card', '--soft']) need(fg + '/' + bg, 'var(' + fg + ')', 'var(' + bg + ')', theme);
    }
    check('US-151: contraste de pelo menos 4,5 do texto nos dois temas', pairs > 80 && !weak.length, weak.join(' | '));
    check('US-151: as classes da estrela e da órbita não colidem com a estante', !css.includes('.est{') && !css.includes('.orb{') && css.includes('.estrela'));

    check('US-151: "Esperando você" é uma página própria; para a aba do Escritório vai só a chamada de dentro do prédio',
      routes.includes('voce') && /href: '#\/voce'/.test(js) && (js.match(/#\/escritorio\/voce/g) || []).length === 1 && js.includes("class: 'chamada', href: '#/escritorio/voce'"), JSON.stringify(routes));
    // `corpo` is the slot the reconciler fills and `quantos` is only read by the script: neither needs a rule
    const fixed = new Set([...js.matchAll(/class(?:Name)?:\s*'([^']*)'/g)].flatMap(m => m[1].split(/\s+/)).filter(c => c && !c.endsWith('-') && !['corpo', 'quantos'].includes(c)));
    const bare = [...fixed].filter(c => !new RegExp('\\.' + c + '(?![\\w-])').test(css));
    check('US-151: toda classe fixa que o script escreve tem regra na CSS', fixed.size > 60 && !bare.length, bare.join(' '));
    check('US-151: o texto da nota tem link e lista com estilo também fora da gaveta', /(^|[}\n])\.md a\{/.test(css) && /(^|[}\n])\.md ul\{/.test(css) && !css.includes('.gav .md a'));

    const { epicGroups } = vm.runInNewContext(pure + ';({ epicGroups })');
    const eu = (chave, epico, estado) => ({ chave, epico, estado });
    const groups = epicGroups(['aberto', 'pronto', 'cancelado', 'vazio', 'invalido'].map(chave => ({ chave })), [eu('1', 'aberto', 'concluida'), eu('2', 'aberto', 'pausada'),
      eu('3', 'pronto', 'concluida'), eu('4', 'pronto', 'cancelada'), eu('5', 'cancelado', 'cancelada'), eu('6', 'invalido', 'fazendo'), eu('7', null, 'anotada')]);
    check('US-151: os épicos se dividem em com US aberta (inválida conta), prontos, sem nada concluído, e as US sem épico',
      JSON.stringify(groups) === JSON.stringify({ abertas: ['aberto', 'invalido'], prontos: ['pronto'], nada: ['cancelado', 'vazio'], semEpico: ['7'] }), JSON.stringify(groups));
    const sentences = ['Colisão entre US não foi calculada', 'não existe no disco', 'canceladas fora da conta', 'estado escrito', 'Ver anteriores'];
    check('US-151: as frases que as telas não podem perder seguem no script', sentences.every(t => js.includes(t)), sentences.filter(t => !js.includes(t)).join(' | '));

    // Roadmap: the dates on screen come only from what the data proves.
    const road = vm.runInNewContext(pure + ';({ dayOf, forecast, situationOf, needsOf, barText, footText, roadNote, trusted, ganttWindow, epicSpans })');
    const today = road.dayOf('2030-01-09');
    const ru = (chave, estado, depende, more) => ({ chave, id: 'US-' + chave, estado, depende: depende || [], espera: null, perguntas: 0, ...more });
    const plan = (us, dates, vale) => road.forecast(us, { hoje: '2030-01-09', us: dates || {}, previsao: { dias: 2, base: 12, dentro: 80, vale: vale !== false } });
    const span = (p, k) => p.get(k) ? [p.get(k).de - today, p.get(k).ate - today, p.get(k).tipo] : null;
    const chain = plan([ru('a', 'refinada'), ru('b', 'pausada', ['a']), ru('c', 'anotada', ['b']), ru('d', 'refinada', ['e']), ru('e', 'concluida'),
      ru('x', 'refinada', ['y']), ru('y', 'refinada', ['x']), ru('z', 'ativa'), ru('w', 'refinada', ['z']), ru('k', 'cancelada')],
      { e: { ultima: '2029-12-01', fim: '2029-12-02', inicio: '2029-12-01' }, z: { inicio: '2030-01-05' } });
    check('US-151: a previsão encadeia pelo depende, concluída não empurra, ciclo termina, a ativa enche até hoje e cancelada não tem barra',
      JSON.stringify(['a', 'b', 'c', 'd', 'y', 'x', 'z', 'w', 'k'].map(k => span(chain, k))) === JSON.stringify([[1, 2, 'prevista'], [3, 4, 'prevista'], [5, 6, 'prevista'], [1, 2, 'prevista'],
        [1, 2, 'prevista'], [3, 4, 'prevista'], [-4, 1, 'ativa'], [2, 3, 'prevista'], null]) && chain.get('z').corte === today,
      JSON.stringify([...chain].map(([k, v]) => [k, v.de - today, v.ate - today])));
    const told = plan([ru('1', 'refinada', [], { espera: 'US-2: gateway no ar' }), ru('2', 'refinada'), ru('3', 'refinada', [], { espera: 'US-4: a outra' }), ru('4', 'refinada', ['3'])]);
    check('US-151: a previsão também começa depois da US que a nota diz esperar, e o ciclo entre espera e depende termina',
      JSON.stringify(['1', '2', '3', '4'].map(k => span(told, k))) === JSON.stringify([[3, 4, 'prevista'], [1, 2, 'prevista'], [3, 4, 'prevista'], [1, 2, 'prevista']]),
      JSON.stringify(['1', '2', '3', '4'].map(k => span(told, k))));

    const nofim = ru('n', 'concluida'), born = ru('r', 'concluida'), sw = ru('s', 'concluida'), undated = ru('v', 'concluida');
    const closed = plan([nofim, born, sw, undated], { n: { inicio: '2029-12-10', ultima: '2029-12-14' }, r: { inicio: '2029-12-10', ultima: '2029-12-12', fim: '2029-12-14', registro: true },
      s: { inicio: '2029-12-14', ultima: '2029-12-14', fim: '2029-12-14', registro: false }, v: {} });
    const foot = [nofim, born, sw, undated].map(u => road.footText(u, closed.get(u.chave), [u]));
    check('US-151: concluída sem troca no git não diz "concluída em"; a nascida concluída é "registrada já concluída"; sem nenhuma data não há barra',
      closed.get('n').tipo === 'sem-fim' && !closed.has('v') && road.barText(closed.get('n'), true) === 'última nota 14 dez'
      && JSON.stringify(foot) === JSON.stringify(['sem data de conclusão no git; última nota em 14 dez', 'registrada já concluída em 14 dez', 'concluída em 14 dez', 'sem data de conclusão no git']),
      JSON.stringify(foot));
    const blind = plan([ru('p', 'refinada'), ru('q', 'ativa'), ru('t', 'ativa')], { q: { inicio: '2030-01-07' } }, false);
    const note = (git, vale) => road.roadNote({ git, previsao: { dias: 3, base: 12, dentro: 80, vale } });
    check('US-151: sem base de previsão nenhuma data prevista é escrita, e sem git o pé não fala em data real',
      road.barText(blind.get('p'), false) === '' && road.barText(blind.get('q'), false) === 'desde 7 jan' && road.barText(blind.get('t'), false) === ''
      && !/3 dias|80%/.test(note('ok', false)) && note('ok', true).includes('previsão de 3 dias por US, porque 80% das 12')
      && ['sem-git', 'sem-historico'].every(g => !note(g, false).includes('data real')) && note('sem-git', false).startsWith('Sem git'),
      JSON.stringify([road.barText(blind.get('q'), false), note('sem-git', false)]));

    const who = [ru('1', 'ativa', ['2']), ru('2', 'refinada'), ru('3', 'pausada', ['2', '4', '9']), ru('4', 'anotada'), ru('5', 'refinada', [], { espera: 'US-2: gateway no ar' }),
      ru('6', 'refinada', ['9'], { perguntas: 1 }), ru('7', 'refinada', ['9']), ru('8', 'pausada', [], { espera: 'US-9: já saiu' }), ru('9', 'concluida'), ru('10', 'anotada')];
    const said = ['1', '3', '5', '6', '7', '8', '10'].map(k => road.situationOf(who.find(u => u.chave === k), who));
    check('US-151: a situação de cada US no roadmap, nos sete casos; dependência encerrada não faz esperar',
      JSON.stringify(said) === JSON.stringify(['andando', 'espera a US-4', 'espera a US-2', 'espera você', 'pronta', 'pausada', 'falta refinar']), JSON.stringify(said));
    check('US-151: "Precisa de" leva o depende e a US aberta que a nota diz esperar, para o pé não dizer "nada" embaixo de "espera a"',
      road.needsOf(who[4], who).join() === '2' && road.needsOf(who[7], who).join() === '' && road.needsOf(who[2], who).join() === '2,4,9');

    const seen = (registro, previsao) => ({ git: 'ok', previsao, us: { m: { fim: '2029-12-14', registro: true }, n: { fim: '2029-12-14', registro } } });
    const never = road.trusted(seen(true, { dias: 2, base: 0, dentro: 0, vale: false })), once = road.trusted(seen(false, { dias: 70, base: 12, dentro: 80, vale: true }));
    check('US-151: clone raso, onde nenhuma troca para concluída aparece, não vira prazo nem data de conclusão no pé',
      never.semTroca === true && !/dias|%|data real/.test(road.roadNote(never)) && road.roadNote(never).includes('não é a data de conclusão') && road.roadNote(never).includes('só a ordem')
      && !once.semTroca && road.roadNote(once).includes('70 dias'), road.roadNote(never));

    const grid = [road.ganttWindow(road.dayOf('2030-01-06'), 4, 0), road.ganttWindow(road.dayOf('2030-01-06'), 2, 1), road.ganttWindow(road.dayOf('2030-01-07'), 2, -1)];
    check('US-151: a janela começa numa segunda, no domingo, na virada do ano e navegando',
      JSON.stringify(grid) === JSON.stringify([{ de: road.dayOf('2029-12-17'), dias: 28 }, { de: road.dayOf('2029-12-31'), dias: 14 }, { de: road.dayOf('2029-12-24'), dias: 14 }]), JSON.stringify(grid));

    const eps = road.epicSpans([{ chave: 'A' }, { chave: 'B' }, { chave: 'C' }], [ru('1', 'concluida', [], { epico: 'A' }), ru('2', 'refinada', ['1'], { epico: 'B' }), ru('3', 'cancelada', [], { epico: 'C' })],
      { hoje: '2030-01-09', us: { 1: { inicio: '2029-12-01', ultima: '2029-12-05' }, 3: { inicio: '2029-11-01', ultima: '2029-11-02' } } });
    check('US-151: o épico vai até hoje se há aberta, avisa quando o fim é só a última nota e não usa data de cancelada',
      JSON.stringify(eps.map(e => [e.de === null ? null : e.de - today, e.ate === null ? null : e.ate - today, e.porNota, e.deps]))
      === JSON.stringify([[-39, -35, true, []], [null, null, false, ['A']], [null, null, false, []]]), JSON.stringify(eps));

    check('US-151: o script não leva data nem lista de versões do protótipo', !/2026,[ \t]*8,[ \t]*7|2026-12-23|\d\\?\.\d\\?\.0\b|3\\\.[456]/.test(js));
    const rail = [...html.matchAll(/data-aba="([a-z]+)"/g)].map(m => m[1]);
    check('US-151: o trilho leva o Roadmap em segundo e não tem "Por épico", e a lista de épicos segue com entrada',
      rail[1] === 'roadmap' && !rail.includes('epicos') && js.includes("href: '#/epicos'"), rail.join());
    const narrow = css.slice(css.indexOf('@media (max-width:719px){\n  :root'));
    check('US-151: no celular o trilho mostra só os ícones, com o nome ainda para o leitor de tela',
      /\.nav \.dica\{[^}]*clip-path:inset\(50%\)[^}]*\}/.test(narrow) && !/\.nav \.dica\{[^}]*display:none/.test(narrow));

    // The screen functions of the roadmap, on a fake DOM.
    const piece = (from, to) => js.slice(js.indexOf(from), js.indexOf(to, js.indexOf(from)));
    const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat().filter(Boolean) });
    const screen = (name, from, to, ctx) => vm.runInNewContext(pure + piece(from, to) + ';' + name, { h: el, ...ctx });

    const flashed = (live, drawn) => {
      const card = { clientWidth: 1100 }, grade = {};
      let got = null;
      screen('paintRoad', 'function paintRoad(', 'function drawWires(', {
        extra: { roadmap: { data: null, error: false } }, ui: { road: { vista: 'us', sem: 4, desl: 0 } }, data: { us: [], epicos: [] },
        phone: { matches: false }, requestAnimationFrame: () => {}, drawWires: () => {}, roadBar: () => null, gridItems: () => [],
        sync: (box, items, flag) => {
          if (box === card) items.find(i => i && i.k === 'rm').update({ firstElementChild: grade, querySelector: (s) => s === '.gu' && drawn ? {} : null });
          else if (box === grade) got = flag;
        }
      })(card, live);
      return got;
    };
    const flags = [flashed(true, false), flashed(true, true), flashed(false, true)];
    check('US-151: as primeiras linhas do roadmap não piscam como se tivessem mudado; com linhas já desenhadas, a mudança pisca',
      JSON.stringify(flags) === '[false,true,false]' && css.includes('html:has(.v-roadmap){scrollbar-gutter:stable}'), JSON.stringify(flags));

    const need = [ru('1', 'refinada', [], { espera: 'US-2: gateway no ar', etapas: [] }), ru('2', 'refinada', [], { etapas: [] }), ru('3', 'refinada', [], { etapas: [] })];
    const rowOf = screen('usRowItem', 'function usRowItem(', 'function groupItem(', { data: { us: need }, steps: () => ({ classes: [] }), usName: (t) => t, clean: (t) => t });
    const lit = [[1, 0], [0, 1], [2, 0]].map(([u, sel]) => rowOf({ t0: 0, n: 28, pxd: 30 }, need[u], { de: 1, ate: 2, tipo: 'prevista' }, 'azul', true, need[sel]).sig.state);
    const wires = [];
    const lineOf = (k, left, top) => ({ dataset: { k: 'ga:' + k }, querySelectorAll: () => [{ getBoundingClientRect: () => ({ left, right: left + 100, top, bottom: top + 20, height: 20 }) }] });
    const svg = { style: {}, append: (...x) => wires.push(...x) };
    const drawing = { querySelector: () => svg, getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 100 }), querySelectorAll: () => [lineOf('2', 300, 0), lineOf('1', 500, 44)] };
    screen('drawWires', 'function drawWires(', 'function viewRoadmap(', { route: { view: 'roadmap' }, data: { us: need }, main: { querySelector: () => drawing }, ui: { road: { vista: 'us', fios: true, sel: null } } })();
    check('US-151: a linha selecionada não apaga quem ela espera nem quem espera por ela, e o fio liga as duas',
      JSON.stringify(lit) === JSON.stringify(['', '', 'apaga']) && wires.map(x => x.tag).join() === 'path,circle', JSON.stringify([lit, wires.map(x => x.tag)]));

    const gridOf = screen('gridItems', 'function gridItems(', 'function usFoot(', { place: (node, left, width) => Object.assign(node, { left, width }) });
    const t0 = road.dayOf('2030-01-07'), day = (n) => new Date((t0 + n) * 864e5).toISOString().slice(0, 10);
    const drawn = gridOf({ t0, n: 112, pxd: 1.3, px: 8 }, { versoes: [['1.2.0', 1], ['1.3.0', 2], ['3.0.0', 30], ['3.2.0', 32], ['3.4.0', 33]].map(([nome, n]) => ({ nome, data: day(n) })) }, t0 + 100, true, []);
    const nodes = (k) => { const all = (n) => typeof n === 'string' ? [] : [n, ...n.kids.flatMap(all)]; return all(drawn.find(i => i.k === k).make()); };
    const numbers = nodes('gh').filter(n => n.attrs.class === 'dia');
    check('US-151: no eixo dos épicos o número da semana fica centrado numa caixa de uma semana, a partir do dia dela',
      numbers.length > 2 && numbers.every(n => n.width === 100 * 7 / 112) && numbers[0].left === 0, JSON.stringify(numbers.map(n => [n.left, n.width])));
    const marks = nodes('gm').filter(n => /^marco/.test(n.attrs.class)).map(n => n.attrs.class + ':' + (n.kids.find(k => k.tag === 'b')?.attrs.text || ''));
    check('US-151: versão sem lugar à esquerda na janela fica só na dica, a última do grupo mantém o nome e todo losango tem a mesma altura',
      JSON.stringify(marks) === JSON.stringify(['marco:', 'marco:1.3.0', 'marco esq:3.0.0', 'marco:', 'marco:3.4.0']) && /\.marco\{[^}]*min-height:18px/.test(css), JSON.stringify(marks));

    const failed = async (had) => {
      const extra = { roadmap: { data: had, seq: 0, error: false } };
      await vm.runInNewContext('const fetch = () => Promise.reject(new TypeError("x"));' + piece('async function loadExtra(', 'const loadNeeds') + ';loadExtra', { extra, data: null })('roadmap');
      return extra.roadmap.error;
    };
    const errors = [await failed(null), await failed({})];
    check('US-151: pedido das datas que falha sem nada na tela oferece tentar de novo; com o último dado, ele fica',
      JSON.stringify(errors) === '[true,false]', JSON.stringify(errors));
  } finally {
    if (s) await stop(s);
    cleanup(a);
  }
}

// ── US-151, part C. The office: the pure rules of the served script, run in isolation, on invented data.
{
  const a = arena('escritorio');
  let s = null;
  try {
    base(a);
    const link = (name) => '- [' + name + '](../Planejamento/Novos/Loja/Pag/' + name + '/Sobre.md)';
    file(a, US('US-06-seis'), usText('US-06-seis', 'ativa'));
    file(a, '.marvin/Memoria/onde_paramos.md', note([link('US-01-um'), link('US-02-dois') + ' — sumiu', link('US-06-seis') + ' —', '  quebrado em duas linhas']));
    s = await serve(a);
    const [html, css, js] = [(await req(s.port, '/')).body, (await req(s.port, '/painel.css')).body, (await req(s.port, '/painel.js')).body];
    const pure = js.slice(js.indexOf('// pure:start'), js.indexOf('// pure:end'));
    const { PLAN, officeLayout, officeRows, castOf, partsOf, timeline, areaDe, stageGroups, contextPct } =
      vm.runInNewContext(pure + ';({ PLAN, officeLayout, officeRows, castOf, partsOf, timeline, areaDe, stageGroups, contextPct })');

    const team = (n) => ['dono', 'sessão principal', 'po', 'tl', ...Array.from({ length: n - 4 }, (_, i) => ['dev-back', 'qa', 'scout', 'design', 'dba', 'infra'][i] || 'dev-' + i)];
    const badPlans = [team(4), team(13), team(22), team(30), team(30).map((p, i) => i < 4 ? p : 'dev-' + i)].filter(cast => {
      const plan = officeLayout(cast), seats = cast.map(p => plan.seats[p]);
      const inside = cast.every((p, i) => { const q = seats[i], r = q && plan.rooms[q.sala]; return !!r && q.sala === areaDe(p) && q.x > r.x && q.x < r.x + r.w && q.y > r.y - 16 && q.y < r.y + r.h; });
      return !inside || new Set(seats.map(q => q.x + ',' + q.y)).size !== cast.length || plan.lug.length < cast.length - 1;
    });
    check('US-151: o prédio tem uma mesa por pessoa, dentro da sala dela, e um lugar na copa para todos (4, 13, 22, 30 e 26 numa sala)', badPlans.length === 0, JSON.stringify(badPlans.map(c => c.length)));

    const off = Object.entries(PLAN.key).filter(([, i]) => { const c = PLAN.cells[i]; return !c || c[0] + c[2] > 256 || c[1] + c[3] > 237; });
    const cols = Math.max(...Object.values(PLAN.poses).map(([first, n]) => first + n));
    check('US-151: todo recorte de móvel existe e cabe na figura; as poses e as linhas cabem na de pessoas',
      Object.keys(PLAN.key).length > 40 && !off.length && cols * PLAN.CW <= 720 && PLAN.linhas.length * PLAN.CH <= 748, JSON.stringify([off.map(o => o[0]), cols, PLAN.linhas.length]));

    const now = Date.parse('2026-01-02T12:00:00Z'), ago = (min) => new Date(now - min * 60000).toISOString();
    const nobody = { us: [], ilhas: [] };
    const item = (papel, estado, more = {}) => ({ n: 1, tipo: 'subagente', papel, estado, acao: null, us: null, inicio: ago(10), fim: null, sinal: ago(1), ...more });
    const records = [item('dev-back', 'sem-sinal', { acao: 'editando', sinal: ago(5) }), item('tl', 'respondeu', { acao: 'perguntando' }),
      item('po', 'sem-sinal', { acao: 'perguntando', sinal: ago(5) }), item('qa', 'sem-sinal', { acao: 'lendo', sinal: ago(31) }), item('scout', 'trabalhando', { acao: 'lendo', us: 'US-9' })];
    const cast = ['dono', 'sessão principal', 'po', 'tl', 'dev-back', 'qa', 'scout'];
    const rows = officeRows('agora', nobody, { itens: records }, cast, now, false), of = (p) => rows.find(r => r.papel === p);
    check('US-151: sem sinal fica na mesa parado; "respondeu" não levanta a mão; perguntando levanta; sem sinal de 31 min vai para a copa',
      of('dev-back').place === 'mesa' && of('dev-back').still && of('dev-back').pose === 'stand' && of('dev-back').balloon === 'Sem sinal há 5 min' && !of('tl').hand && of('tl').place === 'copa'
      && of('po').hand && of('po').pose === 'raise_hand' && of('qa').place === 'copa' && of('scout').pose === 'read' && of('scout').balloon.includes('US-9'), JSON.stringify(rows.map(r => [r.papel, r.place, r.pose, r.hand])));

    const three = ['US-1', 'US-2', 'US-1'].map((us, n) => item('dev-back', 'trabalhando', { n, us, acao: 'editando' }));
    const triple = officeRows('agora', nobody, { itens: three }, ['dev-back'], now, false)[0];
    check('US-151: 3 itens do mesmo papel em 2 US contam 3 e levam as duas US', triple.count === 3 && triple.us.join() === 'US-1,US-2' && triple.items.length === 3, JSON.stringify([triple.count, triple.us]));

    const offlineRows = officeRows('agora', nobody, { itens: records.concat(three) }, cast, now, true), frozen = offlineRows.filter(r => r.papel !== 'dono');
    check('US-151: sem conexão ninguém trabalha nem levanta a mão, e o boneco do dono também para',
      frozen.length === 6 && frozen.every(r => !r.hand && r.still && r.pose === 'stand') && offlineRows.find(r => r.papel === 'dono').still === true, JSON.stringify(offlineRows.map(r => [r.pose, r.hand, r.still])));
    check('US-151: o balão "Sem conexão" fica só em quem está na mesa',
      frozen.some(r => r.place === 'mesa') && frozen.some(r => r.place !== 'mesa') && frozen.every(r => r.balloon === (r.place === 'mesa' ? 'Sem conexão' : '')), JSON.stringify(frozen.map(r => [r.place, r.balloon])));

    const home = { us: [], equipe: { agentes: ['do-projeto', 'da-maquina', 'ocupado'], locais: { agentes: ['da-maquina', 'ocupado'], skills: ['do-projeto'] } } };
    const inside = castOf(home, [item('ocupado', 'trabalhando')], []).roles;
    check('US-151: agente que só existe nesta máquina entra pelo que faz, não por existir',
      inside.includes('do-projeto') && inside.includes('ocupado') && !inside.includes('da-maquina'), inside.join());

    const usOf = (chave, more = {}) => ({ chave, id: chave, titulo: chave, estado: 'ativa', espera: null, perguntas: 0, depende: [], pausadaHa: null, etapas: [], etapaAtual: null, junto: 'ilha', nucleo: [], ...more });
    const board = { ilhas: [], us: [usOf('US-1', { perguntas: 1, etapaAtual: { etapa: 'um', papel: 'tl' } }), usOf('US-2', { etapaAtual: { etapa: 'dois', papel: 'dev-back' } }), usOf('US-3', { estado: 'pausada', etapaAtual: { etapa: 'três', papel: 'qa' } })] };
    const still = officeRows('voce', board, { itens: three }, cast, now, false);
    const raised = officeRows('voce', board, { itens: three }, cast, now, false).filter(r => r.hand).map(r => r.papel).join();
    check('US-151: na aba Esperando você ninguém digita, lê, espera nem conversa, fora o dono',
      still.length === 7 && still.every(r => r.papel === 'dono' || !/^(type|read|wait|talk)$/.test(r.pose)) && raised === 'tl', JSON.stringify([raised, still.map(r => r.pose)]));

    const many = { us: [], equipe: { agentes: Array.from({ length: 40 }, (_, i) => 'agente-' + String(i).padStart(2, '0')) } };
    const busy = [item('agente-39', 'trabalhando'), item('ajudante sem papel', 'trabalhando')];
    const first = castOf(many, busy, []), again = castOf(many, [], first.roles);
    check('US-151: 40 agentes viram 30, com quem está trabalhando dentro; quem entrou não sai; "ajudante sem papel" entra',
      first.roles.length === 30 && first.rest.length === 15 && first.roles.includes('agente-39') && first.roles.includes('ajudante sem papel') && first.roles.slice(0, 4).join() === 'dono,sessão principal,po,tl'
      && again.roles.join() === first.roles.join(), JSON.stringify([first.roles.length, first.rest.length, again.roles.length]));

    const bars = [item('qa', 'terminou', { inicio: ago(30), fim: ago(10) }), item('qa', 'trabalhando', { n: 2, inicio: ago(20) }), item('tl', 'terminou', { inicio: null, fim: ago(5) }),
      item('sessão principal', 'trabalhando', { tipo: 'principal', inicio: ago(40) })];
    const tl = timeline(bars, now, now - 3600000, '');
    check('US-151: dois trechos sobrepostos do mesmo papel ficam em faixas separadas; sem início é contado; "até N" não soma a sessão principal',
      tl.linhas.find(l => l.papel === 'qa').faixas.length === 2 && tl.semInicio === 1 && tl.ate === 2 && tl.agora === 2 && !tl.linhas.some(l => l.papel === 'tl'), JSON.stringify([tl.ate, tl.agora, tl.semInicio, tl.linhas.map(l => [l.papel, l.faixas.length])]));

    const queue = { us: [usOf('US-1', { nucleo: ['x.js'] }), usOf('US-2', { nucleo: ['x.js'] }), usOf('US-3', { depende: ['US-1'] }), usOf('US-4', { estado: 'pausada' })],
      ilhas: [{ arquivo: 'a', us: ['US-1', 'US-3'] }, { arquivo: 'b', us: ['US-2'] }] };
    const parts = partsOf(queue);
    check('US-151: quem depende de US aberta sai das partes, e o mesmo arquivo de núcleo em duas partes é apontado',
      parts.partes.map(p => p.us.join()).join(';') === 'US-1;US-2' && parts.esperam.join() === 'US-3' && parts.comum === 'x.js' && parts.titulo.includes('x.js') && !parts.titulo.startsWith('Até') && parts.fora.pausada === 1, JSON.stringify(parts));

    // The screen functions run too, on a fake DOM: an element is its attributes and children.
    const piece = (from, to) => js.slice(js.indexOf(from), js.indexOf(to));
    const h = (tag, attrs, ...kids) => ({ attrs: attrs || {}, kids: kids.flat().filter(Boolean) });
    const words = (n) => typeof n === 'string' ? n : n ? [n.attrs.text || '', ...n.kids.map(words)].join(' ').replace(/\s+/g, ' ').trim() : '';
    const source = pure + piece('function steps(u)', 'function segments(') + piece('function activityNote(', 'function fillActivity(') + (js.match(/const noActivity = .*;/) || [''])[0] + (js.match(/const usById = .*;/) || [''])[0]
      + piece('function presenceItems(', '// ----- today') + piece('function cardItems(', 'function paintCard(') + piece('function togetherItems(', '// ----- who is here') + piece('const pendingAction', 'function viewInicio(');
    const screen = (more) => {
      const ctx = { h, sync: (el, items) => { el.items = items.filter(Boolean); }, simpleHead: () => null, line: (k, sig) => ({ k, sig }), cardLine: (k, label, sig, body) => ({ k, sig, body }),
        badge: () => null, fill: () => null, icon: () => null, openCard: () => {}, closeButton: () => null, usPill: () => null, playBlock: () => null, clean: (t) => String(t || ''), cap: (t) => t,
        hm: () => '12:00', personName: (p) => p, cargoOf: (p) => p, usLabel: (u) => u.id, usName: (t) => t, usHref: (k) => k, epicColor: () => 'azul', plural: (n, one, many) => n + ' ' + (n === 1 ? one : many),
        actLine: () => ({ state: 'Lendo', time: '' }), RECENT: 30 * 60000, offline: false, actError: false, actAt: '12:00', act: { situacao: 'ok', itens: [] },
        data: { us: [], ilhas: [], projeto: 'p', contagem: {} }, office: { cast: [] }, ...more };
      return { ctx, ...vm.runInNewContext(source + ';({ presenceItems, cardItems, togetherItems, asideItems })', ctx) };
    };
    const listOf = (items) => { const box = {}; items.find(i => i && i.k === 'pres').update(box); return box.items; };

    const claims = [{ act: null }, { actError: true }, { offline: true }, {}].map(more => {
      const v = screen(more);
      const rows = officeRows('agora', v.ctx.data, { itens: [] }, ['dono', 'sessão principal', 'po'], now, !!more.offline);
      const card = v.cardItems('po', now).find(i => i && i.k === 'c-agora');
      return [listOf(v.presenceItems('agora', rows, now)).some(i => i.k === 'li-copa'), words({ attrs: {}, kids: [card.body()].flat() })];
    });
    check('US-151: sem leitura da atividade ninguém é dado como parado: nem a linha da lista nem a ficha afirmam',
      claims.slice(0, 3).every(([idle, card]) => !idle && !card.includes('Sem atividade agora')) && claims[0][1].includes('Lendo a atividade') && claims[1][1].includes('Não foi possível ler')
      && claims[3][0] && claims[3][1] === 'Sem atividade agora', JSON.stringify(claims));

    const free = [{ act: null }, { actError: true }, { offline: true }, { act: { situacao: 'sem-registro', itens: [] } }, {}].map(more =>
      screen({ line: (k, sig, cls, text) => ({ k, sig, text }), ...more }).cardItems('po', now).find(i => i && i.k === 'c-livre')?.text || '');
    check('US-151: a ficha só diz "Livre" quando a atividade foi lida',
      free.slice(0, 4).every(t => t.startsWith('Nenhuma etapa atual')) && free[4].startsWith('Livre: nenhuma etapa atual'), JSON.stringify(free));

    const stageUs = (chave, estado, etapa, perguntas) => usOf(chave, { estado, perguntas, etapaAtual: { etapa, papel: 'dev-back' }, etapas: [{ etapa, papel: 'dev-back', estado: '' }] });
    const mixed = screen({ data: { us: [stageUs('US-1', 'refinada', 'um', 1), stageUs('US-2', 'ativa', 'dois', 0), stageUs('US-3', 'pausada', 'três', 1)], ilhas: [], projeto: 'p' } });
    const perUs = listOf(mixed.presenceItems('voce', officeRows('voce', mixed.ctx.data, { itens: [] }, ['dev-back'], now, false), now)).filter(i => i.k.startsWith('li:dev-back'));
    check('US-160: em Esperando você cada US que espera o dono tem a sua linha, com a etapa em que parou',
      perUs.map(i => i.sig[0] + ' | ' + i.sig[1]).join('; ') === 'Precisa de você · etapa: um · US-1 | ver pedido; Precisa de você · pausada na etapa três · US-3 | ver pedido' && new Set(perUs.map(i => i.k)).size === 2,
      JSON.stringify(perUs.map(i => [i.k, i.sig])));

    const rest = (tab) => words(listOf(mixed.presenceItems(tab, officeRows(tab, mixed.ctx.data, { itens: [] }, ['dev-back', 'po'], now, false), now)).find(i => i.k === 'li-copa').make());
    check('US-160: na aba Esperando você quem não tem pedido aparece como "Sem pedido para você"; na Agora continua "Sem atividade agora"',
      rest('voce') === 'Sem pedido para você po' && rest('agora') === 'Sem atividade agora dev-back, po', JSON.stringify([rest('voce'), rest('agora')]));

    const tabs = vm.runInNewContext((js.match(/const TABS = .*;/) || [''])[0] + ';TABS');
    const route = (hash) => vm.runInNewContext(piece('function parseRoute()', '// Scroll and focus after a navigation') + ';parseRoute()', { location: { hash } });
    check('US-160: o Escritório tem duas abas, e o endereço salvo de Onde parou abre Esperando você',
      tabs.map(t => t.join('=')).join() === 'voce=Esperando você,agora=Agora' && route('#/escritorio/parou').key === 'voce' && route('#/escritorio/parou').view === 'escritorio'
      && route('#/escritorio/agora').key === 'agora' && !js.includes('Onde parou'), JSON.stringify([tabs, route('#/escritorio/parou')]));

    const fake = (more) => ({ h, STATES: ['anotada', 'refinada', 'ativa', 'pausada', 'concluida', 'cancelada'], STATE_COLORS: {}, clean: (t) => String(t || '').replace(/\*\*/g, ''), usName: (t) => t, usHref: (k) => k, when: () => '', stateName: (t) => t,
      plural: (n, one, many) => n + ' ' + (n === 1 ? one : many), epicTag: () => ['cinza', 'x', 'x'], segments: () => null, ...more });
    const card = vm.runInNewContext(piece('function steps(u)', 'function segments(') + piece('function cardItem(', 'function closedRow(') + ';cardItem', fake({}))(
      usOf('US-3', { estado: 'pausada', pausadaHa: 4, etapaAtual: { etapa: 'três', papel: 'qa' }, etapas: [{ etapa: 'um', papel: 'tl', estado: 'feito' }, { etapa: 'três', papel: 'qa', estado: '' }] }), 0);
    check('US-160: no Quadro a US pausada continua com a etapa atual, o papel e há quanto tempo parou',
      words(card.make()).includes('2 de 2 · qa · três') && words(card.make()).includes('pausada há 4 d'), words(card.make()));

    const boardItems = [];
    const boardData = { us: [usOf('US-1', { nucleo: ['src/a.js'] }), usOf('US-2', { estado: 'pausada' })], ilhas: [{ arquivo: 'a', us: ['US-1'] }], contagem: { total: 2, cancelada: 0 } };
    vm.runInNewContext(piece('function viewBoard(', '// ---------- epics ----------') + ';viewBoard(false)', fake({ data: boardData, OPEN: ['ativa', 'refinada', 'pausada', 'anotada'], h,
      twoCols: (name, items) => boardItems.push(...items.filter(Boolean)), pageHead: () => null, activityItem: () => null, noUsItem: () => null, column: () => null, stack: () => null,
      sync: (el, items) => { el.items = items; }, togetherItems: () => ['junto-aqui'] }));
    const under = boardItems.map(i => i.k).join(), slot = {};
    boardItems.find(i => i.k === 'junto')?.update(slot);
    const together = screen({ data: { ...boardData, projeto: 'p' } });
    const groupsOf = {};
    together.togetherItems().find(i => i && i.k === 'grs').update(groupsOf);
    const links = groupsOf.items[0].make().kids.filter(n => n.attrs.class === 'jt c-azul').map(n => n.attrs.href);
    check('US-160: "O que pode andar junto" fica no Quadro, abaixo das colunas, com os estilos fora do Escritório e o cartão abrindo a US',
      under === 'quadro,junto' && slot.items[0] === 'junto-aqui' && css.includes('\n.jt{') && !/\.escritorio \.(jt|grs|gr)\b/.test(css) && links.join() === 'US-1', JSON.stringify([under, links]));

    const cores = screen({ data: { us: [1, 2, 3, 4].map(n => usOf('US-' + n, { nucleo: [n < 3 ? 'src/a.js' : 'src/b.js'] })), ilhas: [1, 2, 3, 4].map(n => ({ arquivo: 'f' + n, us: ['US-' + n] })) } });
    const groups = {};
    cores.togetherItems().find(i => i && i.k === 'grs').update(groups);
    const told = groups.items.map(i => i.sig[1]);
    check('US-151: com dois arquivos de núcleo divididos, toda parte que divide algum manda combinar antes',
      told.join('; ') === ['a', 'a', 'b', 'b'].map(f => 'também mexe em ' + f + '.js: combine antes').join('; ') && groups.items[0].sig[0] === 'Parte 1', JSON.stringify(told));

    const done = usOf('US-1', { proximo: 'fechar', etapas: [{ etapa: 'um', papel: 'qa', estado: 'feito' }] });
    const next = screen({ data: { us: [done], ilhas: [], contagem: {} } }).asideItems().find(i => i && i.k === 'lado:US-1');
    check('US-151: na coluna A seguir, "etapas encerradas" fica sob o título e não na pílula, que não quebra linha', next.sig[2] === 'US-1 · etapas encerradas' && !next.sig[3], JSON.stringify(next.sig));

    const { shortName, covered } = vm.runInNewContext(pure + ';({ shortName, covered })');
    const agents = ['impeccable-asset-producer', 'impeccable-documenter', 'impeccable-finish-reviewer', 'impeccable-manual-edit-applier'].map(shortName);
    const box = (left, top) => ({ left, top, right: left + 100, bottom: top + 30 });
    check('US-151: nomes de agente com o mesmo começo saem curtos e diferentes, e só o rótulo que cobriria outro é escondido',
      new Set(agents).size === 4 && agents.every(n => n.length <= 14) && shortName('Outro agente') === 'Outro agente'
      && covered([box(0, 0), box(50, 10), box(100, 0), box(0, 40), box(150, 0)]).join() === 'false,true,false,false,true', JSON.stringify([agents, covered([box(0, 0), box(50, 10), box(100, 0), box(0, 40), box(150, 0)])]));

    check('US-151: o script cita o Habblaud e a licença MIT, e a página e a CSS não apontam para fora', js.includes('Habblaud') && js.includes('MIT') && !/http|@import/.test(css) && !/http|@import/.test(html));

    const show = (classes) => stageGroups(classes).map(g => g.feitas ? 'f' + g.feitas.length : g.mais ? '+' + g.mais.length : String(g.i)).join();
    const long = ['feito', 'feito', 'feito', 'reprovado', 'feito', 'atual', 'pendente', 'pendente', 'pendente', 'pendente', 'pendente'];
    check('US-151: com mais de 8 etapas as feitas viram uma caixa, a reprovada e a atual ficam, 3 seguintes aparecem e o resto é contado; com 8 nada muda',
      show(long) === 'f4,3,5,6,7,8,+2' && show(long.slice(0, 8)) === '0,1,2,3,4,5,6,7' && show(Array(9).fill('feito')) === 'f9', show(long) + ' | ' + show(Array(9).fill('feito')));
    check('US-151: a porcentagem de contexto arredonda para baixo: 100% só no teto', contextPct({ total: 5992, teto: 6000 }) === 99 && contextPct({ total: 6000, teto: 6000 }) === 100);

    // Defects seen on the real screen.
    const said = (await state(s.port)).us;
    const nextOf = (name) => said.find(u => u.chave === KEY(name)).proximo;
    check('US-151: ponteiro sem "— texto" não toma a linha seguinte como próximo passo, e o texto quebrado depois do travessão segue valendo',
      !nextOf('US-01-um') && nextOf('US-02-dois') === 'sumiu' && nextOf('US-06-seis') === 'quebrado em duas linhas', JSON.stringify(['US-01-um', 'US-02-dois', 'US-06-seis'].map(nextOf)));

    const { questionsOf, waitOf, unlocks, isOpen, roleParts } = vm.runInNewContext(pure + ';({ questionsOf, waitOf, unlocks, isOpen, roleParts })');
    const plain = (list) => Array.from(questionsOf(list, t => t));
    const kept = ['30 dias ou 60 dias de prazo?', '30 dias ou 60?', '1.5 dia basta?', '30 - 60 dias de prazo?'];
    const numbered = [plain(['1. texto']), plain(['1) texto']), plain(['1 - texto']), plain(['a?', '2. texto']).slice(1), plain(['1 dia basta?']), plain(['1 texto'])].map(x => x.join());
    const waiting = usOf('US-1', { titulo: 'um', perguntas: 1, perguntasTexto: [kept[0]] });
    const drawn = (more) => {
      const ctx = { h, waitOf, unlocks, isOpen, roleParts, questionsOf, clean: (t) => String(t || ''), cap: (t) => t, usName: (t) => t, usHref: (k) => '#/us/' + k,
        titleItem: (text) => ({ k: 'g-titulo', text }), part: (k, title, sig, body) => ({ k, sig, body }), fill: () => null, badge: () => null, personButton: () => null, noOwner: (t) => t,
        stateName: (e) => 'estado inválido: ' + (e || 'vazio'), STATE_TITLES: {}, STATE_COLORS: {}, EPIC_COLORS: [], when: () => '', cardHead: () => null, markdown: () => null, loadDrawer: () => {},
        data: { us: [waiting], epicos: [] }, route: { view: 'quadro', key: null }, drawer: { data: null }, ...more };
      return vm.runInNewContext(piece('function steps(u)', 'function segments(') + piece('function voceItem(', 'function viewVoce(') + piece('const usRow = ', 'function drawerPerson(') + ';({ drawerUs, voceItem })', ctx);
    };
    const said1 = words({ attrs: {}, kids: [drawn().drawerUs('US-1').items.find(i => i && i.k === 'g-pede').body()] });
    check('US-151: a pergunta que começa com número ou faixa sai inteira; só some o número que é numeração (ponto, parêntese ou traço)',
      plain(kept.slice(0, 1)).join() === kept[0] && plain(kept.slice(1, 2)).join() === kept[1] && plain(kept.slice(2, 3)).join() === kept[2] && plain(kept.slice(3)).join() === kept[3] && numbered.join() === 'texto,texto,texto,texto,1 dia basta?,1 texto'
      && drawn().voceItem(waiting).sig.questions.join() === kept[0] && said1.includes(kept[0]) && !js.includes(".replace(/^\\d+\\.?\\s*/, '')"), JSON.stringify([numbered, said1]));

    const hrefs = [{}, { route: { view: 'us', key: 'US-1' } }, { route: { view: 'us', key: 'US-2' } }].map(more => drawn(more).drawerUs('US-1').href);
    check('US-151: na página da própria US a gaveta não oferece "Abrir inteira", que não levaria a lugar nenhum', JSON.stringify(hrefs) === JSON.stringify(['#/us/US-1', null, '#/us/US-1']), JSON.stringify(hrefs));

    const gone = drawn({ drawer: { data: { us: { chave: 'US-1' }, dependeDe: [{ chave: null, id: 'US-999', estado: null }], codigo: [] } } }).drawerUs('US-1').items.find(i => i && i.k === 'g-depende');
    check('US-151: dependência sem US é "não encontrada", não "estado inválido"', words({ attrs: {}, kids: [gone.body()] }).includes('não encontrada') && !words({ attrs: {}, kids: [gone.body()] }).includes('inválido')
      && js.includes("x.chave ? STATE_TITLES[x.estado] || stateName(x.estado) : 'não encontrada'"), words({ attrs: {}, kids: [gone.body()] }));

    check('US-151: no pé do cartão a idade da pausa passa para a linha de baixo antes de espremer o papel',
      /\.us \.pe\{[^}]*flex-wrap:wrap/.test(css) && /\.us \.pe \.corta\{flex:1 1 8em;min-width:0\}/.test(css), (css.match(/\.us \.(pe|quando)[^\n]*/g) || []).join(' '));

    const { epicTag, when } = vm.runInNewContext(piece('function epicTag(u)', 'function cardItem(') + js.match(/function featureName\(f\) .*/)[0] + js.match(/const when = .*;/)[0] + ';({ epicTag, when })',
      { usName: (t) => t, epicColor: () => 'azul', data: { epicos: [{ chave: 'e', titulo: 'Time', features: [{ chave: 'f', titulo: 'Orquestracao — o dono entrega' }] }] } });
    check('US-151: feature sai curta na pílula com o nome inteiro na dica, Rumo com data futura não vira "há -49 d" e a pilha do "Direto no épico" é uma por épico',
      Array.from(epicTag({ epico: 'e', feature: 'f' })).join('|') === 'azul|Time › Orquestracao|Time › Orquestracao — o dono entrega' && when(-49) === 'com data futura' && when(49) === 'há 49 d'
      && js.includes("epicGroup('direto:' + key,"), JSON.stringify([Array.from(epicTag({ epico: 'e', feature: 'f' })), when(-49)]));
  } finally {
    if (s) await stop(s);
    cleanup(a);
  }
}

// ── US-151, part D. The data of the screens still to come: the team cards of /api/estado and the routes /api/roadmap,
//    /api/ias and /api/custos. Every record, date and value here is invented and round.
{
  const M = 1e6;
  const logsOf = (x) => path.dirname(memoryPath(x.lar, x.proj));
  const jsonl = (lines) => lines.map(l => l + NLQ).join('');
  const record = (x, rel, lines, meta) => {
    const p = path.join(logsOf(x), rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, jsonl(lines));
    if (meta) fs.writeFileSync(p.replace(/\.jsonl$/, '.meta.json'), JSON.stringify(meta));
    return p;
  };
  const turn = (x, id, usage, { model = 'claude-opus-5', content = [], cwd = x.proj, side } = {}) =>
    JSON.stringify({ type: 'assistant', cwd, timestamp: new Date().toISOString(), sessionId: 's', isSidechain: side, message: { id, model, usage, content } });
  const get = async (port, route) => JSON.parse((await req(port, route)).body || '{}');
  const costs = (port, when = (c) => c.situacao !== 'calculando') => until(async () => { const c = await get(port, '/api/custos'); return when(c) && c; }, 60000);
  const turns = (c) => (c.linhas || []).reduce((t, l) => t + l.turnos, 0);
  const money = (c) => (c.linhas || []).reduce((t, l) => t + l.entrada + l.resposta + l.gravar + l.reler, 0);
  const snapshot = (dir) => files(dir).sort().map(f => { const p = path.join(dir, f); return f + ' ' + (fs.lstatSync(p).isSymbolicLink() ? 'link' : crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex')); }).join(NLQ);
  const commitAt = (x, day) => {
    spawnSync('git', ['add', '-A'], { cwd: x.proj, env: envOf(x) });
    return spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'x'], { cwd: x.proj, env: { ...envOf(x), GIT_AUTHOR_DATE: day + 'T12:00:00', GIT_COMMITTER_DATE: day + 'T12:00:00' } });
  };
  // Run a case in its own arena; the server and the folder go away whatever happens.
  const inArena = async (name, body) => {
    const x = arena(name);
    const opened = [];
    try { base(x); await body(x, async () => { const s = await serve(x); opened.push(s); return s; }); }
    finally { for (const s of opened) await stop(s); cleanup(x); }
  };

  // The live case starts first: its refresh is only due 30 s after the first measure, spent on the other cases.
  const live = arena('custo-vivo');
  let liveServer = null;
  try {
    base(live);
    const t = (id, million = 1) => turn(live, id, { input_tokens: million * M });
    const cut = t('t3');
    const a = record(live, 'a.jsonl', [t('t1'), t('t2')]);
    fs.appendFileSync(a, cut.slice(0, 40));
    const b = record(live, 'b.jsonl', [t('b1'), t('b2'), t('b3')]);
    liveServer = await serve(live);
    const events = await sse(liveServer.port);
    const asked = await get(liveServer.port, '/api/custos');
    const told = await until(() => /event: custos/.test(events.text));
    const first = await costs(liveServer.port);
    check('US-151: o custo responde calculando na hora e avisa por custos quando termina',
      asked.situacao === 'calculando' && asked.linhas.length === 0 && !!asked.progresso && told && first.situacao === 'ok' && turns(first) === 5, JSON.stringify([asked, told, turns(first)]));
    const heard = events.text.length;
    fs.appendFileSync(a, cut.slice(40) + NLQ);
    fs.writeFileSync(b, t('b9', 2) + NLQ);

    await inArena('fichas', async (x, up) => {
      const agent = (name, front) => file(x, '.claude/agents/' + name + '.md', '---\nname: ' + name + '\n' + front + '---\ncorpo\n');
      agent('a-herda', 'model: inherit\n');
      agent('b-pede', 'model: sonnet\neffort: high\ntools: Read, Skill\n');
      agent('c-sem', 'model: opus  # nota\neffort: enorme\ntools: Read, mcp__x__Skill\n');
      agent('d-lista', 'effort: max\ntools:\n  - Read\n  - Skill\n');
      file(x, '.claude/agents/e-nu.md', '# sem frontmatter\n');
      agent('f-tudo', 'tools: "*"\n');
      agent('g-nega', 'disallowedTools: Skill\n');
      for (const name of ['um', 'dois', 'tres']) file({ proj: x.lar }, '.claude/plugins/marketplaces/ecc/skills/' + name + '/SKILL.md', 'x');
      const s = await up();
      const { equipe } = await state(s.port);
      check('US-151: fichas traz modelo, esforço traduzido e se o agente tem Skill; o que o arquivo não diz é null',
        JSON.stringify(equipe.fichas) === JSON.stringify([
          { nome: 'a-herda', modelo: null, esforco: null, skill: true }, { nome: 'b-pede', modelo: 'sonnet', esforco: 'alto', skill: true },
          { nome: 'c-sem', modelo: 'opus', esforco: null, skill: false }, { nome: 'd-lista', modelo: null, esforco: 'max', skill: true },
          { nome: 'e-nu', modelo: null, esforco: null, skill: true }, { nome: 'f-tudo', modelo: null, esforco: null, skill: true },
          { nome: 'g-nega', modelo: null, esforco: null, skill: false }]) && equipe.ecc === 3, JSON.stringify([equipe.fichas, equipe.ecc]));
    });

    if (hasGit) await inArena('locais', async (x, up) => {
      file(x, '.gitignore', '.claude/agents/de-fora.md\n.claude/skills/so-aqui/\n');
      file(x, '.claude/agents/meu.md', '# meu\n'); file(x, '.claude/agents/de-fora.md', '# fora\n');
      file(x, '.claude/commands/nosso.md', 'faz\n'); file(x, '.claude/skills/so-aqui/SKILL.md', 'x\n');
      const s = await up();
      const without = (await state(s.port)).equipe;
      await stop(s);
      gitIn(x, 'init', '-q'); gitIn(x, 'add', '-A'); gitIn(x, 'commit', '-q', '-m', 'um');
      const again = await up();
      const tracked = (await state(again.port)).equipe;
      file(x, '.claude/agents/novo.md', '# novo\n');
      const later = await until(async () => { const e = (await state(again.port)).equipe; return e.agentes.includes('novo') && e; });
      check('US-151: locais traz só o que o git não acompanha, também o que nasce depois; sem git é vazio',
        JSON.stringify(without.locais) === '{"agentes":[],"skills":[]}' && without.ecc === null && JSON.stringify(tracked.locais) === '{"agentes":["de-fora"],"skills":["so-aqui"]}' && JSON.stringify(later.locais) === '{"agentes":["de-fora","novo"],"skills":["so-aqui"]}',
        JSON.stringify([without.locais, tracked.locais, later && later.locais]));
    });
    else { console.log('  - US-151 locais pulado: git ausente (1 check)'); skipped += 1; }

    if (hasGit) await inArena('roadmap', async (x, up) => {
      const put = (name, estado, rumo) => file(x, US(name), usText(name, estado, { rumo }));
      gitIn(x, 'init', '-q');
      put('US-901-volta', 'ativa', '05/01/2026'); put('US-902-nasce', 'concluida', '05/01/2026'); put('US-903-solta', 'ativa', '05/01/2026');
      file(x, '.marvin/Releases/1.0.0.md', '# 1.0.0 — 2026-01-15\n');
      file(x, '.marvin/Releases/2.0.0.md', '# 2.0.0\n\nsaiu em 2026-01-30\n');
      file(x, '.marvin/Releases/0.9.0.md', '# 0.9.0 — 2026-01-02\n');
      commitAt(x, '2026-01-10');
      put('US-901-volta', 'concluida', '05/01/2026'); commitAt(x, '2026-01-12');
      put('US-901-volta', 'ativa', '05/01/2026'); commitAt(x, '2026-01-14');
      put('US-901-volta', 'concluida', '05/01/2026'); commitAt(x, '2026-01-20');
      fs.mkdirSync(path.join(x.proj, PL, 'Novos/Loja/Outra'), { recursive: true });
      fs.renameSync(path.join(x.proj, PL, KEY('US-901-volta')), path.join(x.proj, PL, 'Novos/Loja/Outra/US-901-volta'));
      commitAt(x, '2026-02-01');
      put('US-903-solta', 'concluida', '22/01/2026');
      const s = await up();
      const got = await get(s.port, '/api/roadmap');
      const moved = got.us['Novos/Loja/Outra/US-901-volta'], born = got.us[KEY('US-902-nasce')], loose = got.us[KEY('US-903-solta')];
      check('US-151: conclusão é a última troca no git, mesmo com a pasta movida depois; nascida concluída vem como registro',
        got.git === 'ok' && moved && moved.fim === '2026-01-20' && moved.registro === false && moved.inicio === '2026-01-05'
        && born.fim === '2026-01-10' && born.registro === true, JSON.stringify([got.git, moved, born]));
      check('US-151: concluída sem commit e US aberta ficam sem data de conclusão',
        loose.fim === null && loose.ultima === '2026-01-22' && got.us[KEY('US-01-um')].fim === null, JSON.stringify([loose, got.us[KEY('US-01-um')]]));
      check('US-151: release sem data no título fica fora, e as outras vêm por data',
        JSON.stringify(got.versoes) === JSON.stringify([{ nome: '0.9.0', data: '2026-01-02' }, { nome: '1.0.0', data: '2026-01-15' }]), JSON.stringify(got.versoes));
    });
    else { console.log('  - US-151 roadmap pulado: git ausente (3 checks)'); skipped += 3; }

    // a partial clone: the old versions of a note are only on the origin, and `git log -p` would go and fetch them
    if (hasGit) await inArena('clone-parcial', async (x) => {
      gitIn(x, 'init', '-q');
      file(x, US('US-901-volta'), usText('US-901-volta', 'ativa', { rumo: '05/01/2026' })); commitAt(x, '2026-01-10');
      file(x, US('US-901-volta'), usText('US-901-volta', 'concluida', { rumo: '05/01/2026' })); commitAt(x, '2026-01-12');
      gitIn(x, 'config', 'uploadpack.allowFilter', 'true');
      const copy = { ...x, proj: path.join(x.base, 'parcial') };
      const cloned = gitIn(x, '-c', 'protocol.file.allow=always', 'clone', '-q', '--filter=blob:none', 'file:///' + x.proj.replace(/\\/g, '/').replace(/^\//, ''), copy.proj);
      const objects = () => files(path.join(copy.proj, '.git', 'objects')).sort().join(NLQ);
      const before = objects();
      const s = await serve(copy);
      try {
        const answer = await req(s.port, '/api/roadmap');
        const got = JSON.parse(answer.body || '{}');
        check('US-151: em clone parcial o roadmap diz sem-historico e não busca nem grava objeto do git',
          cloned.status === 0 && answer.status === 200 && got.git === 'sem-historico' && got.us[KEY('US-901-volta')].fim === null && before.length > 0 && objects() === before,
          JSON.stringify([cloned.status, cloned.stderr, answer.status, got.git, before.split(NLQ).length, objects().split(NLQ).length]));
      } finally { await stop(s); }
      gitIn(x, 'config', 'extensions.partialclone', 'origin');
      const marked = await serve(x);
      try {
        const got = JSON.parse((await req(marked.port, '/api/roadmap')).body || '{}');
        check('US-151: a marca extensions.partialclone sozinha também conta como clone parcial', got.git === 'sem-historico', got.git);
      } finally { await stop(marked); }
    });
    else { console.log('  - US-151 clone parcial pulado: git ausente (2 checks)'); skipped += 2; }

    await inArena('sem-git', async (x, up) => {
      const s = await up();
      const answer = await req(s.port, '/api/roadmap');
      const got = JSON.parse(answer.body);
      check('US-151: sem git o roadmap responde 200, diz sem-git e não inventa conclusão',
        answer.status === 200 && got.git === 'sem-git' && got.us[KEY('US-03-tres')].fim === null && got.us[KEY('US-03-tres')].ultima === '2020-01-01' && got.previsao.base === 0, answer.body);
    });

    if (hasGit) await inArena('previsao', async (x, up) => {
      // concluded on the 20th, started k-1 days before: durations of 1 to k days
      const put = (k, estado) => file(x, US('US-9' + (10 + k) + '-x'), usText('US-9' + (10 + k) + '-x', estado, { rumo: String(21 - k).padStart(2, '0') + '/01/2026' }));
      fs.rmSync(path.join(x.proj, US('US-03-tres')));
      gitIn(x, 'init', '-q');
      // born concluded, long after their first Rumo: never seen turning, so they prove no duration
      for (let k = 1; k <= 15; k++) file(x, US('US-9' + (50 + k) + '-y'), usText('US-9' + (50 + k) + '-y', 'concluida', { rumo: '12/11/2025' }));
      for (let k = 1; k <= 10; k++) put(k, 'ativa');
      commitAt(x, '2026-01-19');
      put(1, 'concluida'); commitAt(x, '2026-01-20');
      const s = await up();
      const mixed = (await get(s.port, '/api/roadmap')).previsao;
      for (let k = 2; k <= 9; k++) put(k, 'concluida');
      commitAt(x, '2026-01-20');
      const nine = (await get(s.port, '/api/roadmap')).previsao;
      put(10, 'concluida'); commitAt(x, '2026-01-20');
      const ten = (await get(s.port, '/api/roadmap')).previsao;
      check('US-151: 15 nascidas concluídas e 1 vista concluir no git não viram prazo: só a trocada entra na conta',
        JSON.stringify(mixed) === JSON.stringify({ dias: 2, base: 1, dentro: 100, vale: false }), JSON.stringify(mixed));
      check('US-151: previsão só vale com 10 concluídas: antes, 2 dias; depois, o terceiro quartil',
        JSON.stringify(nine) === JSON.stringify({ dias: 2, base: 9, dentro: 22, vale: false }) && JSON.stringify(ten) === JSON.stringify({ dias: 8, base: 10, dentro: 80, vale: true }), JSON.stringify([nine, ten]));
    });
    else { console.log('  - US-151 previsão pulada: git ausente (2 checks)'); skipped += 2; }

    await inArena('ias', async (x, up) => {
      const s = await up();
      const ai = () => get(s.port, '/api/ias');
      const local = '.marvin/.local/disponibilidade.json';
      const empty = await ai();
      file(x, local, '{"schema":1,"executor":"SENTINELA","source":"flags","providers":[]}');
      const bad = await ai();
      file(x, local, 'SENTINELA {');
      const broken = await ai();
      const nothing = (a) => a.pai === null && !a.provedores.length && !a.modelos.length && !a.auxiliares.length && a.matriz === null;
      check('US-151: /api/ias sem arquivos ou com disponibilidade inválida responde vazio',
        [empty, bad, broken].every(nothing), JSON.stringify([empty, bad, broken]));
      file(x, local, JSON.stringify({ schema: 1, executor: 'claude', source: 'flags', providers: [{ id: 'codex', access: 'subscription', configured: 'yes', tested: 'not-confirmed' }] }));
      file(x, '.marvin/Contexto/mapa-capacidades.md', '| Capacidade descrita | Modelo concreto (slug) | Ferramenta |\n|---|---|---|\n| julga | `claude-opus-9` | Claude Code |\n| — não medido | `gemini-9-x-{low,high}` | Antigravity (`agy`) |\n| 2 pares medidos (US-1) | `gemini-9-y-{low,high}` | `agy` |\n| 1 par medido (US-2) | `claude-haiku-9` | Claude Code |\n');
      file(x, '.marvin/Contexto/IA.md', '| Situação | Papel | Comando | Auxiliar |\n|---|---|---|---|\n| não medido | revisa | `codex exec` | Codex |\n\n| Degrau | Codex | Claude |\n|---|---|---|\n| Julgar | Sol | Opus |\n| Achar | – | Haiku |\n| Outro | x | y |\n');
      const full = await ai();
      check('US-151: /api/ias lê disponibilidade, mapa, auxiliares e matriz pelo nome da coluna, em qualquer ordem',
        full.pai === 'claude' && JSON.stringify(full.provedores) === '[{"id":"codex","acesso":"subscription","configurado":"yes"}]'
        && JSON.stringify(full.modelos) === JSON.stringify([{ provedor: 'claude', modelo: 'claude-opus-9', bom: 'julga', medido: true, pares: 0 }, { provedor: 'gemini', modelo: 'gemini-9-x', bom: '— não medido', medido: false, pares: 0 },
          { provedor: 'gemini', modelo: 'gemini-9-y', bom: '2 pares medidos (US-1)', medido: true, pares: 2 }, { provedor: 'claude', modelo: 'claude-haiku-9', bom: '1 par medido (US-2)', medido: true, pares: 1 }])
        && JSON.stringify(full.auxiliares) === JSON.stringify([{ nome: 'Codex', provedor: 'codex', comando: 'codex exec', papel: 'revisa', situacao: 'não medido' }])
        && JSON.stringify(full.matriz) === JSON.stringify({ colunas: ['codex', 'claude'], linhas: [{ degrau: 'julgar', modelos: { codex: 'Sol', claude: 'Opus' } }, { degrau: 'achar', modelos: { claude: 'Haiku' } }] }),
        JSON.stringify(full));

      const events = await sse(s.port);
      await until(() => /event: ola/.test(events.text));
      await until(async () => (await state(s.port)).completo);
      const pushed = [];
      for (const [rel, text] of [
        [local, JSON.stringify({ schema: 1, executor: 'codex', source: 'flags', providers: [] })],
        ['.marvin/Contexto/mapa-capacidades.md', '| Capacidade descrita | Modelo concreto (slug) | Ferramenta |\n|---|---|---|\n| acha | `claude-haiku-9` | Claude Code |\n'],
        ['.marvin/Contexto/IA.md', '| Degrau | Claude |\n|---|---|\n| Achar | Haiku |\n']]) {
        const before = changes(events);
        file(x, rel, text);
        pushed.push(await until(() => changes(events) > before, 8000));
      }
      events.close();
      check('US-151: com a tela aberta, mudar a disponibilidade, o mapa ou o guia de IA empurra mudou', pushed.every(Boolean), JSON.stringify(pushed));
    });

    await inArena('custo-igual', async (x, up) => {
      const open = [{ type: 'tool_use', id: 'b1', name: 'Bash', input: { command: 'marvin --us Novos/E/F/US-901-x' } }];
      const call = [{ type: 'tool_use', id: 'g1', name: 'Agent', input: { prompt: 'x' } }];
      record(x, 's.jsonl', [turn(x, 'm1', { input_tokens: M }, { content: open }), turn(x, 'm2', { output_tokens: 1 }), turn(x, 'm2', { output_tokens: M }, { content: call }),
        turn(x, 'zero', {}, { model: '<synthetic>' })]);
      record(x, 's/subagents/agent-1.jsonl', [turn(x, 's1', { output_tokens: M }, { model: 'claude-sonnet-5', side: true }), turn(x, 'm2', { output_tokens: M }, { side: true })], { agentType: 'dev-back', toolUseId: 'g1' });
      record(x, 's/subagents/workflows/w1/agent-2.jsonl', [turn(x, 'w1', { input_tokens: M }, { model: 'claude-haiku-5', side: true })], { agentType: 'workflow-subagent' });
      const s = await up();
      const got = await costs(s.port);
      const fixed = (await state(s.port)).contexto.total;
      const status = run(x, '--status').stdout;
      const printed = (status.match(/≈ \$([0-9.]+) total/) || [])[1];
      // opus 1M in (5) + the last write of m2, inside the agent (25) + sonnet 1M out (10) + haiku 1M in (1); the all-zero
      // turn is a turn for --status and no line for the panel
      check('US-151: a soma das linhas é o custo do --status, com o turno do agente de workflow',
        printed === '41.00' && money(got).toFixed(2) === printed && turns(got) === 4 && /5 model turns/.test(status), JSON.stringify([printed, money(got), turns(got), status.slice(-700)]));
      const rows = got.linhas.map(l => [l.papel, l.modelo, l.us, l.turnos, l.fixo].join('|')).sort();
      check('US-151: cada linha traz papel, modelo, US da janela e o contexto fixo só na sessão principal',
        JSON.stringify(rows) === JSON.stringify(['ajudante sem papel|claude-haiku-5||1|0', 'dev-back|claude-opus-5|US-901|1|0', 'dev-back|claude-sonnet-5|US-901|1|0',
          'sessão principal|claude-opus-5|US-901|1|' + +(fixed * 0.5 / M).toFixed(6)]) && got.chamadas.principal === 1 && got.chamadas.equipe === 0 && /^\d{4}-\d\d-\d\d$/.test(got.primeiroDia),
        JSON.stringify([rows, fixed, got.chamadas, got.primeiroDia]));
    });

    await inArena('custo-alheio', async (x, up) => {
      // Invented canaries: a skill and a role of another project, a text, a command and a path.
      file(x, '.claude/commands/meu.md', 'faz\n');
      file(x, '.claude/agents/meu-papel.md', '# x\n');
      const typed = (id, name) => JSON.stringify({ type: 'user', cwd: x.proj, uuid: id, timestamp: new Date().toISOString(), message: { role: 'user', content: '<command-message>x</command-message>\n<command-name>/' + name + '</command-name>' } });
      const quoted = JSON.stringify({ type: 'user', cwd: x.proj, uuid: 'q', timestamp: new Date().toISOString(), message: { role: 'user', content: 'CANARIO-texto sobre <command-name>/meu</command-name>' } });
      const skill = (id, name) => ({ type: 'tool_use', id, name: 'Skill', input: { skill: name } });
      const bash = { type: 'tool_use', id: 'b', name: 'Bash', input: { command: 'echo CANARIO-comando C:/CANARIO-caminho' } };
      record(x, 's.jsonl', [typed('c1', 'meu'), typed('c1', 'meu'), typed('c2', 'CANARIO-alheio'), quoted,
        turn(x, 'm1', { input_tokens: M }, { model: 'CANARIO modelo', content: [{ type: 'text', text: 'CANARIO-texto' }, bash, skill('k1', 'CANARIO-alheio'), skill('k2', 'meu'), { type: 'tool_use', id: 'g1', name: 'Task', input: {} }] })]);
      record(x, 's/subagents/agent-1.jsonl', [turn(x, 's1', { input_tokens: M }, { content: [{ type: 'tool_use', id: 'g2', name: 'Agent', input: {} }] })], { agentType: 'CANARIO-papel' });
      record(x, 's/subagents/agent-2.jsonl', [turn(x, 's2', { input_tokens: M })], { agentType: 'meu-papel' });
      // another folder whose name flattens to the same log folder: its session, its agent, and a session that says nowhere
      // US-159: the panel follows --status: another project's folder is one that EXISTS; a record that says nowhere is ours.
      const other = path.join(x.base, 'CANARIO-outro');
      fs.mkdirSync(other);
      record(x, 'o.jsonl', [turn(x, 'o1', { input_tokens: 100 * M }, { cwd: other }), typed('c3', 'meu')]);
      record(x, 'o/subagents/agent-3.jsonl', [turn(x, 'o2', { input_tokens: 100 * M })], { agentType: 'meu-papel' });
      record(x, 'n.jsonl', [turn(x, 'n1', { input_tokens: M }, { cwd: null })]);
      const s = await up();
      const got = await costs(s.port);
      const bodies = [];
      for (const route of ['/api/custos', '/api/ias', '/api/roadmap', '/api/estado']) bodies.push((await req(s.port, route)).body);
      check('US-151: skill alheia, papel desconhecido, texto, comando, caminho e modelo estranho não saem em rota nenhuma nem no terminal',
        !/CANARIO/i.test(bodies.join('') + s.out) && JSON.stringify([...new Set(got.linhas.map(l => l.papel))].sort()) === JSON.stringify(['meu-papel', 'outro', 'sessão principal'])
        && got.linhas.some(l => l.modelo === 'outro') && JSON.stringify(got.uso) === '{"meu":2}' && got.chamadas.principal === 1 && got.chamadas.equipe === 1,
        JSON.stringify([got, s.out, bodies.join('').match(/.{40}CANARIO.{40}/gi)]));
      check('US-151: sessão de outra pasta que existe não soma, nem os agentes dela; sem cwd soma, como no --status',
        turns(got) === 4 && money(got) === 20, JSON.stringify([turns(got), money(got), got.linhas]));
    });

    await inArena('custo-grande', async (x, up) => {
      const big = record(x, 's.jsonl', []);
      const block = jsonl(Array.from({ length: 1000 }, (_, i) => turn(x, 'g' + i, { input_tokens: 1000 }, { content: [{ type: 'text', text: 'x'.repeat(800) }] })));
      for (let i = 0; i < 120; i++) fs.appendFileSync(big, block);
      const s = await up();
      const first = await get(s.port, '/api/custos');
      const start = Date.now();
      const answered = await req(s.port, '/api/estado');
      const spent = Date.now() - start;
      // the total is known only after the first block: under load it may still be 0 on the first ask
      const during = await costs(s.port, c => c.situacao !== 'calculando' || c.progresso.total > 0);
      const done = await costs(s.port);
      check('US-151: com registros grandes o /api/estado responde em menos de 1 s enquanto o custo calcula',
        first.situacao === 'calculando' && answered.status === 200 && spent < 1000 && during.situacao === 'calculando' && during.progresso.total > 50 * M && turns(done) === 1000,
        JSON.stringify([first.situacao, answered.status, spent, during.situacao, during.progresso, turns(done)]));
    });

    await inArena('custo-travas', async (x, up) => {
      record(x, 's.jsonl', [turn(x, 'm1', { input_tokens: M })]);
      if (hasGit) { gitIn(x, 'init', '-q'); gitIn(x, 'add', '-A'); gitIn(x, 'commit', '-q', '-m', 'um'); }
      const was = snapshot(x.base);
      const s = await up();
      const head = await req(s.port, '/api/custos', { method: 'HEAD' });
      for (let i = 0; i < 5; i++) await req(s.port, '/api/saude');
      const first = await get(s.port, '/api/custos');
      check('US-151: HEAD em /api/custos não começa o cálculo', head.status === 200 && head.body === '' && first.situacao === 'calculando', head.status + ' ' + first.situacao);
      const wrong = [];
      for (const route of ['/api/roadmap', '/api/ias', '/api/custos']) {
        const all = [await req(s.port, route), await req(s.port, route, { headers: { host: 'mau.example' } }), await req(s.port, route, { method: 'POST' }),
          await req(s.port, route, { headers: { origin: 'http://mau.example' } }), await req(s.port, route, { method: 'HEAD' })];
        const got = all.map(r => r.status).join();
        if (got !== '200,403,405,403,200' || all[4].body !== '' || !all.every(r => /default-src 'none'/.test(r.headers['content-security-policy']) && r.headers['cache-control'] === 'no-store')) wrong.push(route + ' ' + got);
      }
      await costs(s.port);
      await stop(s);
      check('US-151: as três rotas novas têm as mesmas travas: Host, POST e origem recusados, HEAD sem corpo, CSP e no-store', !wrong.length, wrong.join(' | '));
      check('US-151: roadmap, ias e custos não escrevem nada no projeto nem no HOME', snapshot(x.base) === was && was.length > 0);
      const printed = run(x, '--painel', '--dry-run').stdout, dry = printed.slice(printed.indexOf('--dry-run:'));   // the header above names the project
      check('US-151: o --dry-run diz que o painel lê a disponibilidade, o guia de IA, o histórico do git e os registros para o custo',
        ['.marvin/.local/disponibilidade.json', '.marvin/Contexto/IA.md', 'o histórico do git', ', inclusive para o custo'].every(t => dry.includes(t)) && !dry.includes(x.lar), dry);
    });

    const second = await costs(liveServer.port, (c) => c.situacao === 'ok' && c.medidoEm !== first.medidoEm);
    const pushed = await until(() => /event: custos/.test(events.text.slice(heard)));
    check('US-151: a linha cortada conta uma vez quando termina, e o arquivo que encolheu é relido',
      !!second && turns(second) === 4 && money(second) === 25 && pushed, JSON.stringify(second && [turns(second), money(second), pushed]));
    events.close();
  } finally {
    if (liveServer) await stop(liveServer);
    cleanup(live);
  }
}

// ── US-151, part E. Context, team and AIs: the pure rules behind the three screens, on invented data.
{
  const a = arena('equipe-ias');
  let s = null;
  try {
    base(a);
    s = await serve(a);
    const [css, js] = [(await req(s.port, '/painel.css')).body, (await req(s.port, '/painel.js')).body];
    const pure = js.slice(js.indexOf('// pure:start'), js.indexOf('// pure:end'));
    const { roleCard, roster, stagesAhead, loadOf, rulerOf, newerThanMap, modelUse, auxColor, mapState } =
      vm.runInNewContext(pure + ';({ roleCard, roster, stagesAhead, loadOf, rulerOf, newerThanMap, modelUse, auxColor, mapState })');
    const plain = (v) => JSON.stringify(v);

    const team = {
      papeis: [{ papel: 'qa', partida: 'Sonnet · médio' }, { papel: 'tl', partida: 'Opus · alto' }, { papel: 'scout', partida: 'Haiku · baixo' }, { papel: 'po', partida: 'a definir' }],
      fichas: [{ nome: 'qa', modelo: 'opus', esforco: 'xhigh' }, { nome: 'tl', modelo: null, esforco: null }, { nome: 'sem-glossario', modelo: null, esforco: null }],
      agentes: ['qa', 'tl', 'sem-glossario', 'da-maquina'], locais: { agentes: ['da-maquina'], skills: ['qa'] }
    };
    const cards = ['qa', 'tl', 'scout', 'po', 'sem-glossario'].map(p => roleCard(p, team));
    check('US-151: no crachá o arquivo do agente vence a partida, inherit cai na partida, e sem os dois não há modelo nem esforço',
      plain(cards) === plain([{ modelo: 'Opus', degrau: 'julgar', esforco: 'xhigh' }, { modelo: 'Opus', degrau: 'julgar', esforco: 'alto' },
        { modelo: 'Haiku', degrau: 'achar', esforco: 'baixo' }, { modelo: null, degrau: null, esforco: null }, { modelo: null, degrau: null, esforco: null }])
      && Array.from(roster(team)).join() === 'qa,tl,scout,po,sem-glossario', plain([cards, roster(team)]));

    const stage = (etapa, papel, estado, modelo = 'Sonnet · médio') => ({ etapa, papel, estado, modelo });
    const us = [
      { chave: 'a', id: 'US-1', epico: null, estado: 'ativa', etapas: [stage('um', 'tl + po', 'pendente'), stage('dois', 'qa', 'reprovado'), stage('tres', 'qa', 'feito')] },
      { chave: 'b', id: 'US-2', epico: null, estado: 'pausada', etapas: [stage('quatro', 'qa', '')] },
      { chave: 'c', id: 'US-3', epico: null, estado: 'concluida', etapas: [stage('cinco', 'dev-back', 'feita'), stage('seis', 'dev-back', 'feito'), stage('sete', 'dev-back', 'pendente')] },
      { chave: 'd', id: 'US-4', epico: null, estado: 'cancelada', etapas: [stage('oito', 'qa', 'pendente')] }];
    const ahead = stagesAhead(us), falta = loadOf(us, 'falta'), feito = loadOf(us, 'feito');
    const count = (load) => [...load].map(([p, list]) => p + ':' + list.length).join();
    check('US-151: pela frente fica a etapa de US aberta (pausada inclusive), sem a reprovada nem a feita; "tl + po" conta uma no total e uma em cada papel',
      ahead.length === 2 && count(falta) === 'tl:1,po:1,qa:1', plain([ahead.length, count(falta)]));
    check('US-151: "já feito" soma só as etapas feitas de US concluída, escritas "feito" ou "feita"', count(feito) === 'dev-back:2', count(feito));

    check('US-151: as telas não trazem número nem frase de exemplo do protótipo', ['449', '281', 'Simulação', 'vai se aposentar', '2 pares medidos', 'testado 1 vez'].every(t => !js.includes(t)));

    const later = newerThanMap(['claude-opus-5-10', 'claude-sonnet-5-5-20990101', 'claude-haiku-9-1'], ['claude-opus-5-9', 'claude-sonnet-5-5']);
    check('US-151: o aviso de mapa atrasado compara a versão número a número (5.10 passa de 5.9), ignora a data, e família só dos registros não avisa',
      plain(later) === plain([{ familia: 'Opus', rodou: '5.10', mapa: '5.9' }]) && newerThanMap([], ['claude-opus-5']).length === 0 && newerThanMap(['claude-opus-5'], ['claude-opus-5-5']).length === 0, plain(later));

    const used = modelUse([{ etapas: [stage('a', 'tl', 'feito', 'Opus · alto'), stage('b', 'qa', 'feito', 'a definir'), stage('c', 'qa', 'pendente')] }]);
    const rulers = [0, 1, 20, 21, 201, 2000].map(n => rulerOf(n).step + '/' + rulerOf(n).end).join();
    check('US-151: etapa sem modelo escrito fica fora dos degraus, a régua da carga não passa de 11 marcas e a situação do auxiliar tem cor pelo que está escrito',
      used.semModelo === 1 && [...used.families.keys()].join() === 'Opus,Sonnet' && rulers === '2/2,2/2,2/20,20/40,50/250,200/2000'
      && ['não medido', 'medido e usado', 'medido; **não usar**', ''].map(auxColor).join() === 'ambar,verde,cinza,ambar', plain([used.semModelo, rulers]));

    check('US-151: modelo com par medido não sai como "sem medição" nem "sem teste", e "uso não confirmado" não acompanha auxiliar medido',
      [{ pares: 2, medido: false }, { pares: 0, medido: true }, { pares: 0, medido: false }].map(mapState).join() === 'medida,mapa,lista'
      && js.includes("(color === 'verde' ? '' : ', uso não confirmado')"), '');

    // The drawer of a person and the load card sit on one screen: one rule, one number.
    const piece = (from, to) => js.slice(js.indexOf(from), js.indexOf(to, js.indexOf(from)));
    const h = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat() });
    const climbed = [{ chave: 'a', id: 'US-1', epico: null, estado: 'ativa', etapas: [stage('planejar', 'po', 'feita'), stage('implementar', 'dev-back', 'reprovado'), stage('implementar', 'dev-back', 'pendente')] }];
    const drawerPerson = vm.runInNewContext(pure + piece('function drawerPerson(', 'function drawerSkill(') + ';drawerPerson', {
      h, data: { us: climbed, equipe: { papeis: [], fichas: [] } }, part: (k, title, sig, body) => ({ k, title, body }), cargoOf: (p) => p, personName: (p) => p,
      cap: (t) => t, clean: (t) => t, usHref: (k) => '#/us/' + k, noActivity: () => false });
    const carried = loadOf(climbed, 'falta');
    const fronts = ['dev-back', 'po'].map(p => {
      const front = drawerPerson(p).items.find(i => i && i.k === 'g-frente'), list = front.body();
      return [front.title, list.tag === 'ul' ? list.kids.length : 0, (carried.get(p) || []).length, list.tag === 'ul' ? list.kids[0].kids[0].attrs['data-f'] : null];
    });
    check('US-151: a gaveta da pessoa conta as mesmas etapas pela frente que a Carga: a reprovada e a feita ficam fora, e o link guarda o índice da etapa',
      plain(fronts) === plain([['Pela frente (1)', 1, 1, 'f:a:2'], ['Pela frente', 0, 0, null]]), plain(fronts));

    const loadRow = vm.runInNewContext(piece('function loadRow(', 'function loadItem(') + ';loadRow',
      { h, ui: { team: { ab: null } }, data: { epicos: [] }, EPIC_COLORS: [], badge: () => null });
    const row = loadRow('dono', [], { papeis: [] }, { end: 2, step: 2 }, 'falta').make();
    check('US-151: a linha da Carga é âncora de rolagem: numa atualização ao vivo ela fica no lugar', row.tag === 'li' && 'data-a' in row.attrs && js.includes("class: 'cartao carga', 'data-a': true"), plain(row.attrs));

    const aiName = vm.runInNewContext(piece('const AI_NAMES', '// The letter of who') + ';aiName');
    check('US-151: o provedor que o guia não nomeia sai como "Outra ferramenta", e um nome próprio segue como veio',
      aiName('outro') === 'Outra ferramenta' && aiName('other') === 'Outra ferramenta' && aiName('mistral') === 'mistral', aiName('outro'));

    file(a, '.marvin/.local/disponibilidade.json', JSON.stringify({ schema: 1, executor: 'claude', source: 'flags', providers: [{ id: 'codex', access: 'subscription', configured: 'yes', tested: 'not-confirmed' }] }));
    const general = (await req(s.port, '/api/estado')).body;
    check('US-151: a rota geral não leva o provedor pai, os provedores declarados nem valor em dólar',
      general.length > 2 && ['"pai"', '"provedores"', 'subscription', 'US$', '"precosDe"'].every(t => !general.includes(t)), general.slice(0, 200));

    const rgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const lum = (c) => c.map(x => { const unit = x / 255; return unit <= .03928 ? unit / 12.92 : ((unit + .055) / 1.055) ** 2.4; }).reduce((n, x, i) => n + x * [.2126, .7152, .0722][i], 0);
    const white = (c) => 1.05 / (lum(c) + .05);
    const full = [...css.matchAll(/\.tcard\.cheio\{background:(#[0-9a-f]{6})/g)].map(m => rgb(m[1]));
    const pill = full.map(c => c.map(x => .2 * 255 + .8 * x));   // the pill inside is 20% white over the card
    check('US-151: o branco sobre o cartão cheio tem contraste nos dois temas, e as três cores novas existem na CSS (o contraste delas é o do teste geral)',
      full.length === 2 && full.concat(pill).every(c => white(c) >= 4.5) && ['petro', 'coral', 'oliva'].every(n => css.includes('.c-' + n + '{')), plain(full.concat(pill).map(c => white(c).toFixed(2))));
  } finally {
    if (s) await stop(s);
    cleanup(a);
  }
}

// ── US-151, part F. Custos: the sums of one period and the states of the screen, on invented round records.
{
  const a = arena('custos-tela');
  let s = null;
  try {
    base(a);
    s = await serve(a);
    const [html, js] = [(await req(s.port, '/')).body, (await req(s.port, '/painel.js')).body];
    const pure = js.slice(js.indexOf('// pure:start'), js.indexOf('// pure:end'));
    const screen = js.slice(js.indexOf('// ---------- costs (US-151)'), js.indexOf('// ---------- roadmap (US-151)'));
    const { spendView, spendPerDone, dayOf } = vm.runInNewContext(pure + ';({ spendView, spendPerDone, dayOf })');
    const plain = (v) => JSON.stringify(v);
    const HOJE = '2030-03-31';
    const ago = (n) => new Date(Date.UTC(2030, 2, 31 - n)).toISOString().slice(0, 10);
    const spent = (n, v = 4, more = {}) => ({ dia: ago(n), modelo: 'claude-opus-5', papel: 'sessão principal', us: null, turnos: 1, entrada: v / 4, resposta: v / 4, gravar: v / 4, reler: v / 4, fixo: v / 8, ...more });
    const sum = (list) => list.reduce((t, x) => t + x.v, 0);

    const lines = [spent(0, 8, { us: 'US-901' }), spent(1, 4, { modelo: 'claude-sonnet-5', papel: 'tl', us: 'US-902' }), spent(6, 2, { modelo: 'outro', papel: 'ajudante sem papel' }),
      spent(7, 16, { modelo: 'claude-haiku-5', papel: 'qa', us: 'US-903' }), spent(29, 32, { modelo: 'claude-fable-5', papel: 'po' }), spent(89, 64, { papel: 'scout', us: 'US-904' }), spent(90, 1000)];
    const views = [7, 30, 90].map(n => spendView(lines, n, HOJE, ago(90)));
    check('US-151: no custo, partes, modelos, papéis e US somam o total nos três períodos, um dia por coluna',
      plain(views.map(v => v.total)) === '[14,62,126]' && views.every((v, i) => v.dias.length === [7, 30, 90][i] && sum(v.dias) === v.total
        && [sum(v.partes), sum(v.modelos), sum(v.papeis), sum(v.us) + v.semUs].every(x => x === v.total))
      && views[0].modelos.map(m => m.nome).join() === 'Opus,Sonnet,Outros' && views[0].semPreco === 2
      && plain(views[0].cortes) === plain([{ tipo: 'principal', v: 8 }, { tipo: 'sem-papel', v: 2 }, { tipo: 'contexto', v: 1.75 }]),
      plain([views.map(v => [v.total, sum(v.partes), sum(v.modelos), sum(v.papeis), sum(v.us) + v.semUs]), views[0].cortes, views[0].semPreco]));

    const two = [spent(0, 4), spent(7, 8)];
    const difs = [spendView(two, 7, HOJE, ago(13)).dif, spendView(two, 7, HOJE, ago(12)).dif, spendView([spent(0, 4)], 7, HOJE, ago(60)).dif];
    check('US-151: a comparação some quando o registro não cobre o período anterior inteiro ou ele não gastou nada', plain(difs) === plain([-50, null, null]), plain(difs));

    const edge = [spendView([], 7, HOJE, null), spendView([spent(40)], 30, HOJE, ago(40)), spendView([spent(0, 4)], 90, HOJE, HOJE)];
    const numbers = (v) => v && typeof v === 'object' ? Object.values(v).flatMap(numbers) : typeof v === 'number' ? [v] : [];
    check('US-151: período vazio e um só dia de registro não geram NaN nem Infinity, e a média divide só pelos dias medidos',
      edge.flatMap(numbers).every(Number.isFinite) && plain(edge.map(v => [v.total, v.media, v.caro && v.caro.v])) === plain([[0, 0, null], [0, 0, null], [4, 4, 4]]),
      plain(edge.map(v => [v.total, v.media, v.caro])));

    const card = (n, chave = 'c' + n, estado = 'concluida') => ({ chave, id: 'US-' + n, titulo: chave, estado });
    const many = [1, 2, 3, 4, 5, 6].map(n => spent(0, 8 * n, { us: 'US-' + n })).concat(spent(0, 1));
    const rows = vm.runInNewContext(pure + screen + ';spendUsRows', { usName: (t) => 'nome ' + t })(spendView(many, 7, HOJE, HOJE), [card(6), card(4), card(4, 'c4b'), card(3)]);
    check('US-151: "sem US" aparece mesmo menor que as cinco maiores; título só de cartão único, e número sem cartão é "fora do plano"',
      plain(rows.map(r => [r.id, r.name, r.v])) === plain([['US-6', 'nome c6', 48], ['US-5', 'fora do plano', 40], ['US-4', '', 32], ['US-3', 'nome c3', 24], ['US-2', 'fora do plano', 16], ['sem US', 'Conversa fora de uma US', 1]]),
      plain(rows));

    const cards = [card(1), card(2), card(4), card(4, 'c4b'), card(5), card(6, 'c6', 'ativa')];
    const road = { us: { c1: { fim: ago(0) }, c2: { fim: ago(2) }, c4: { fim: ago(0) }, c5: { fim: ago(30) }, c6: { fim: ago(0) } } };
    const mean = spendPerDone([spent(0, 8, { us: 'US-1' }), spent(60, 4, { us: 'US-1' }), spent(0, 40, { us: 'US-4' }), spent(0, 80, { us: 'US-6' })], cards, road, 7, HOJE);
    check('US-151: a média por US concluída soma tudo que se mediu dela e conta só as do período; sem medida ou com clone raso não há frase',
      dayOf(HOJE) > 0 && plain(mean) === plain({ media: 12, k: 1, n: 3 }) && spendPerDone([], cards, road, 7, HOJE) === null
      && spendPerDone([spent(0, 8, { us: 'US-1' })], cards, { ...road, semTroca: true }, 7, HOJE) === null, plain(mean));

    // The screen itself, on a fake DOM: what each state of the records writes.
    let keys = [];
    const shown = (answer, error = false) => {
      const el = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat().filter(Boolean), style: {} });
      const paint = (items) => items.filter(Boolean).map(it => { const node = it.make(); if (it.update) it.update(node); return node; });
      let tree = [];
      vm.runInNewContext(pure + screen + ';viewCosts', { h: el, wide: (name, items) => { keys = items.filter(Boolean).map(it => it.k); tree = paint(items); }, sync: (node, items) => { node.kids = paint(items); },
        extra: { custos: { data: answer, error }, roadmap: { data: null } }, ui: { spend: 7 }, data: { us: [], epicos: [], contexto: { total: 100 } }, loadExtra: () => {}, persist: () => {}, render: () => {},
        arc: () => el('circle'), ringlet: () => el('svg'), badge: () => el('span'), icon: () => el('svg'), fill: () => el('span'), decimal: String, usName: String })();
      const all = (node) => typeof node === 'string' ? [node] : [node.attrs.text || '', node.tag === 'circle' ? '(rosca)' : '', ...node.kids.flatMap(all)];
      return tree.flatMap(all).filter(Boolean).join(' | ');
    };
    const answer = (situacao, more = {}) => ({ situacao, progresso: null, precosDe: '2026-09', primeiroDia: HOJE, hoje: HOJE, linhas: [], falhas: 0, ...more });
    const states = [shown(answer('calculando', { progresso: { lidos: 2, total: 5 } })), shown(answer('sem-registro')), shown(answer('ok')), shown(answer('ilegivel')), shown(null, true),
      shown(answer('ok', { linhas: [spent(0, 4)], falhas: 2 }))];
    check('US-151: calculando mostra a porcentagem sem valor nem rosca; sem registro, período vazio e erro dizem o motivo; com registro, os valores e a nota',
      states[0].includes('Calculando: lendo os registros, 40%') && states[0].includes('Por papel') && !/\$|rosca/.test(states[0])
      && states[1].includes('Nenhum registro do Claude Code deste projeto nesta máquina.') && states[2].includes('Nada medido neste período.') && states[2].includes('90 dias')
      && [states[3], states[4]].every(t => t.includes('Não foi possível ler') && t.includes('Tentar de novo')) && !/\$|rosca/.test(states.slice(1, 5).join())
      && ['custaram $4,00.', 'rosca', 'setembro de 2026', 'desde 31/03', '2 registros não puderam ser lidos.'].every(t => states[5].includes(t)), states.join('\n'));

    const thin = shown(answer('ok', { linhas: [spent(0, 1000), spent(0, 1, { modelo: 'claude-haiku-5', papel: 'qa' })] }));
    const shareText = vm.runInNewContext(pure + ';shareText');
    check('US-151: fatia que existe e não chega a 1% sai "< 1%", no modelo e no papel, nunca "0%"',
      thin.includes(' < 1%') && thin.includes('< 1% do total') && !/(^| )0%/.test(thin)
      && [shareText(0, 10), shareText(1, 100), shareText(.9, 100), shareText(50, 100)].join() === '0%,1%,< 1%,50%', thin);

    // 2030-03-31 and seven days: the window starts 6 days back, the period before 13.
    const since = (n, more = []) => shown(answer('ok', { primeiroDia: ago(n), linhas: [spent(0, 4), ...more] }));
    const trends = [since(6), since(13), since(7, [spent(7, 4)]), since(12), since(13, [spent(7, 8)])];
    const said = ['Desde o começo da medição.', 'Nada gasto no período anterior.', 'Sem período anterior completo para comparar.', 'Sem período anterior completo para comparar.', 'Menos 50% que antes.'];
    check('US-151: "desde o começo" só quando o registro começa na janela; anterior coberto sem gasto e anterior pela metade dizem cada um o seu',
      trends.every((t, i) => t.includes(said[i])) && !trends.slice(1).join().includes('Desde o começo'), trends.join('\n'));

    const phrase = (...models) => shown(answer('ok', { linhas: models.map(modelo => spent(0, 4, { modelo })) })).includes('contado como Opus');
    check('US-151: "contado como Opus" só aparece se a linha "Outros" inteira foi cobrada como Opus, o que o Mythos não é',
      phrase('outro', 'glm-4') === true && phrase('outro', 'claude-mythos-5') === false && phrase('mythos') === false);

    const dear = spendView([spent(0, 4, { modelo: 'claude-mythos-5' }), spent(0, 2, { modelo: 'glm-4' })], 7, HOJE, HOJE);
    check('US-151: Mythos conta como conversa principal em modelo caro, e fica fora do que não tem preço na tabela',
      dear.cortes.find(c => c.tipo === 'principal').v === 4 && dear.semPreco === 2, plain([dear.cortes, dear.semPreco]));

    const capped = spendView([spent(0, 8, { reler: 2, fixo: 5 }), spent(0, 8, { reler: 2, fixo: 1 })], 7, HOJE, HOJE).cortes.find(c => c.tipo === 'contexto').v;
    check('US-151: o contexto fixo de cada linha nunca passa do que ela releu', capped === 3, String(capped));

    const old = shown(answer('ok'), true), twice = keys;
    check('US-151: falha ao atualizar um período vazio não repete cartão: o aviso tem chave própria',
      old.includes('Não foi possível atualizar') && old.includes('Nada medido neste período.') && new Set(twice).size === twice.length, plain(twice));

    const logs = path.dirname(memoryPath(a.lar, a.proj));
    fs.mkdirSync(logs, { recursive: true });
    const ids = ['us.anthropic.claude-sonnet-4-CANARIO-v1:0', 'claude-opus-4-CANARIO[1m]', 'anthropic.claude-mythos:CANARIO', 'glm:CANARIO', 'glm-4'];
    fs.writeFileSync(path.join(logs, 's.jsonl'), ids.map((model, i) => JSON.stringify({ type: 'assistant', cwd: a.proj, timestamp: new Date().toISOString(), sessionId: 's',
      message: { id: 'm' + i, model, usage: { input_tokens: 1e6 }, content: [] } }) + NLQ).join(''));
    let raw = '';
    const measured = await until(async () => { raw = (await req(s.port, '/api/custos')).body; const c = JSON.parse(raw || '{}'); return c.situacao === 'ok' && c; }, 60000);
    const charged = plain(((measured && measured.linhas) || []).map(l => [l.modelo, l.entrada]).sort());
    check('US-151: id de modelo que não pode sair vira só a família pela qual foi cobrado, ou "outro"; nada do id original sai na rota',
      charged === plain([['glm-4', 5], ['mythos', 10], ['opus', 5], ['outro', 5], ['sonnet', 2]]) && !raw.includes('CANARIO'), charged);

    const piece = (from, to) => js.slice(js.indexOf(from), js.indexOf(to, js.indexOf(from)));
    const node = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat().filter(Boolean) });
    const gridItems = vm.runInNewContext(pure + piece('function gridItems(', 'function usFoot(') + ';gridItems', { h: node, place: (el) => el });
    const marks = (today, ...dates) => {
      const w = { t0: dayOf('2030-01-07'), n: 28, pxd: 20, px: 24 };
      const gm = gridItems(w, { versoes: dates.map((data, i) => ({ nome: i + 1 + '.0.0', data })) }, dayOf(today), false, []).find(it => it.k === 'gm').make();
      return gm.kids[1].kids.map(m => m.attrs.class + (m.kids.some(k => k.tag === 'b') ? ' com nome' : ''));
    };
    const near = [marks('2030-01-23', '2030-01-10', '2030-01-21'), marks('2030-01-23', '2030-01-23'), marks('2030-03-01', '2030-01-10', '2030-01-21')];
    check('US-151: "Hoje" é vizinho do nome da versão: o de anteontem vai para a esquerda, o de hoje fica só no título',
      plain(near) === plain([['marco com nome', 'marco esq com nome'], ['marco'], ['marco com nome', 'marco com nome']]), plain(near));

    const changed = ['custos', 'ias', 'equipe', 'roadmap', 'inicio'].map(view => {
      const loads = [], on = {};
      vm.runInNewContext(js.match(/const NEEDS = [^\n]*/)[0] + '\n' + piece('function connect() {', 'function disconnect()') + ';connect()', { document: { hidden: false }, route: { view },
        EventSource: class { addEventListener(name, fn) { on[name] = fn; } }, loadExtra: (name) => loads.push(name), disconnect: () => {}, setOffline: () => {}, refresh: () => {},
        loadUs: () => {}, loadActivity: () => {}, loadDrawer: () => {}, loadNeeds: () => {} });
      on.mudou();
      return loads;
    });
    check('US-151: no "mudou" cada tela recarrega só o que é dela, e o custo não, que tem o evento próprio',
      plain(changed) === plain([['roadmap'], ['ias'], [], ['roadmap'], []]), plain(changed));
    check('US-151: a tela de custos não leva nome nem valor de exemplo do protótipo', !/\b(EXD|EXM|EXP|EXU|EXT)\b|valores de exemplo|US-901/.test(js));
    const rail = [...html.matchAll(/data-aba="([a-z]+)"/g)].map(m => m[1]);
    const routes = (js.match(/\^#\\\/\(([a-z|]+)\)/) || [0, ''])[1].split('|');
    check('US-151 T1: o trilho tem as nove telas na ordem, com o Cérebro entre o Escritório e os Alertas, e o ícone leva a uma tela',
      rail.join() === 'inicio,roadmap,quadro,equipe,ias,custos,escritorio,cerebro,alertas' && routes.includes('cerebro') && html.includes('href="#/cerebro"')
      && js.includes('cerebro: viewBrain') && js.includes("cerebro: ['cerebro']"), JSON.stringify([rail, routes]));
  } finally {
    if (s) await stop(s);
    cleanup(a);
  }
}

// ── US-151, part G. Roadmap: what holds what, a corrected release date and a mistyped year.
{
  const a = arena('roadmap-acertos');
  let s = null, events = null;
  try {
    base(a);
    const release = (date) => file(a, '.marvin/Releases/1.0.0.md', '# 1.0.0 — ' + date + '\n');
    release('2029-01-10');
    const typo = (name, lines) => file(a, US(name), usText(name, 'ativa').replace('- **01/01/2020** — aberta.', lines));
    typo('US-20-ano', '- **20/12/0226** — ano errado.');
    typo('US-21-dois', '- **20/12/0226** — ano errado.\n- **05/03/2029** — certo.');
    s = await serve(a);
    const js = (await req(s.port, '/painel.js')).body;
    const pure = js.slice(js.indexOf('// pure:start'), js.indexOf('// pure:end'));
    const head = js.slice(js.indexOf('function roadHead('), js.indexOf('function roadBar('));
    const ru = (n, estado = 'refinada', more = {}) => ({ chave: 'c' + n, id: 'US-' + n, estado, epico: null, depende: [], perguntas: 0, espera: null, ...more });
    const who = [ru(1), ru(2, 'refinada', { espera: 'US-1: falta o gateway' }), ru(3, 'pausada', { espera: 'US-1' }), ru(4), ru(5, 'refinada', { depende: ['c4'] }), ru(6, 'concluida', { depende: ['c4'] })];
    const sig = vm.runInNewContext(pure + head + ';roadHead', { data: { contagem: { total: 6, cancelada: 0, concluida: 1 }, us: who }, pageHead: (...args) => args[6], usLabel: (u) => u.id, NO_EPIC: '-' })();
    check('US-151: "Segura mais gente" conta como o pé, com o depende e a US que a nota diz esperar', JSON.stringify(sig && sig[2]) === JSON.stringify(['c1', 'US-1', 2, '-']), JSON.stringify(sig));

    const { epicSpans } = vm.runInNewContext(pure + ';({ epicSpans })');
    const eps = epicSpans([{ chave: 'E' }, { chave: 'F' }], [ru(1, 'refinada', { epico: 'E' }), ru(2, 'refinada', { epico: 'F', espera: 'US-1: falta o gateway' })], { hoje: '2030-01-09', us: {} });
    check('US-151: o épico precisa do épico da US que uma nota diz esperar, não só do depende', JSON.stringify(eps.map(e => e.deps)) === '[[],["E"]]', JSON.stringify(eps.map(e => e.deps)));

    const road = async () => JSON.parse((await req(s.port, '/api/roadmap')).body);
    const dates = (await road()).us;
    check('US-151: data de Rumo com ano anterior a 2000 não entra nas datas do roadmap',
      JSON.stringify([dates[KEY('US-20-ano')].inicio, dates[KEY('US-20-ano')].ultima, dates[KEY('US-21-dois')].inicio, dates[KEY('US-21-dois')].ultima]) === JSON.stringify([null, null, '2029-03-05', '2029-03-05']),
      JSON.stringify([dates[KEY('US-20-ano')], dates[KEY('US-21-dois')]]));

    events = await sse(s.port);
    const first = (await state(s.port)).versao, told = changes(events);
    release('2029-02-20');
    const pushed = await until(() => changes(events) > told);
    const second = (await state(s.port)).versao, seen = (await road()).versoes;
    release('2029-02-20');
    fs.utimesSync(path.join(a.proj, '.marvin/Releases/1.0.0.md'), new Date(), new Date());
    const third = (await state(s.port)).versao;
    check('US-151: data de versão corrigida avisa a tela aberta e sobe a versão 1 vez; regravar igual não sobe',
      !!pushed && second === first + 1 && third === second && seen[0].data === '2029-02-20', JSON.stringify([first, second, third, seen]));
  } finally {
    if (events) events.close();
    if (s) await stop(s);
    cleanup(a);
  }
}

// ── US-151, part H. What the QA found on the screens: text on the avatars, focus on live lists, the narrow header.
{
  const a = arena('painel-qa');
  let s = null;
  try {
    base(a);
    s = await serve(a);
    const [css, js] = [(await req(s.port, '/painel.css')).body, (await req(s.port, '/painel.js')).body];
    const pure = js.slice(js.indexOf('// pure:start'), js.indexOf('// pure:end'));
    const piece = (from, to) => js.slice(js.indexOf(from), js.indexOf(to, js.indexOf(from)));
    const h = (tag, attrs, ...kids) => ({ tag, attrs: attrs || {}, kids: kids.flat().filter(Boolean), style: {} });
    const marked = (node) => typeof node !== 'object' ? [] : [...(node.attrs && node.attrs['data-f'] ? [[node.attrs['data-f'], node.attrs.text || JSON.stringify(node.kids)]] : []), ...(node.kids || []).flatMap(marked)];

    // An avatar sits on a bar of another colour: its --p2 is its own, and a --pt it does not set comes from the bar.
    const themes = { claro: {}, escuro: {} };
    for (const [, dark, name, body] of css.matchAll(/(?<=^|\}|\n)(\[data-tema=escuro\] )?\.c-([a-z]+)\{([^}]*)\}/g)) {
      const own = themes[dark ? 'escuro' : 'claro'][name] ||= {};
      for (const [, key, value] of body.matchAll(/--(p2|pt):(#[0-9a-f]+)/g)) own[key] = value;
    }
    const lum = (hex) => [0, 1, 2].map(i => parseInt(hex.length === 4 ? hex[i + 1].repeat(2) : hex.slice(1 + 2 * i, 3 + 2 * i), 16) / 255)
      .map(u => u <= .03928 ? u / 12.92 : ((u + .055) / 1.055) ** 2.4).reduce((n, u, i) => n + u * [.2126, .7152, .0722][i], 0);
    const ratio = (x, y) => (Math.max(lum(x), lum(y)) + .05) / (Math.min(lum(x), lum(y)) + .05);
    const names = Object.keys(themes.claro).filter(n => themes.claro[n].p2), low = [];
    for (const theme of ['claro', 'escuro']) {
      const of = (n) => ({ ...themes.claro[n], ...(theme === 'escuro' ? themes.escuro[n] : {}) });
      for (const bar of names) for (const ava of names) {
        const on = of(ava), v = ratio(on.pt || of(bar).pt || '#fff', on.p2);
        if (v < 4.5) low.push([theme, bar, ava, v.toFixed(2)].join(' '));
      }
    }
    check('US-151: as iniciais do avatar têm pelo menos 4,5:1 sobre a barra de qualquer cor, no claro e no escuro',
      names.length > 10 && !low.length && /\.ava\{[^}]*background:var\(--p2\);color:var\(--pt,#fff\)/.test(css), names.length + ': ' + low.slice(0, 6).join(' | '));

    const { stagesAhead, loadOf } = vm.runInNewContext(pure + ';({ stagesAhead, loadOf })');
    const loadRow = vm.runInNewContext(pure + piece('function loadRow(', 'function loadItem(') + ';loadRow',
      { h, ui: { team: { ab: 'qa' } }, data: { epicos: [] }, EPIC_COLORS: [], DEGREES: {}, badge: () => null, effortDots: () => null, plural: String, cap: (t) => t, clean: (t) => t, usHref: (k) => '#/us/' + k });
    const stage = (etapa, estado = 'pendente') => ({ etapa, papel: 'qa', estado, modelo: '' });
    const keys = (etapas) => {
      const us = [{ chave: 'a', id: 'US-1', epico: null, estado: 'ativa', etapas }, { chave: 'b', id: 'US-2', epico: null, estado: 'ativa', etapas: [stage('revisar')] }];
      return marked(loadRow('qa', loadOf(us, 'falta').get('qa'), { papeis: [], fichas: [] }, { end: 10, step: 2 }, 'falta').make()).map(m => m[0]).filter(k => k !== 'linha');
    };
    const before = keys([stage('um'), stage('revisar'), stage('revisar'), stage('fim')]);
    const done = keys([stage('um', 'feito'), stage('revisar', 'feito'), stage('revisar'), stage('fim')]);
    const cut = keys([stage('revisar'), stage('revisar'), stage('fim')]);
    check('US-151: na Carga a chave de foco é da US e da etapa: feita ou apagada uma etapa anterior, as que ficam mantêm a chave',
      before.length === 5 && new Set(before).size === 5 && JSON.stringify(done) === JSON.stringify(before.slice(2)) && JSON.stringify(cut) === JSON.stringify(before.slice(1)), JSON.stringify([before, done, cut]));

    const footBox = vm.runInNewContext(piece('function footBox(', 'function paintRoad(') + ';footBox', { h });
    const chips = (list) => marked(footBox({ us: true, name: 'n', line: '', needs: list.map(k => ({ key: k, id: k, color: 'azul' })), frees: list.map(k => ({ key: k, id: k, color: 'azul' })), href: '#' })).map(m => m[0]);
    const usRow = vm.runInNewContext(piece('const usRow = ', 'function drawerUs(') + ';usRow', { h, data: { us: [] }, STATE_COLORS: {}, STATE_TITLES: {}, usHref: (k) => '#/us/' + k, usName: (t) => t, stateName: (t) => t });
    check('US-151: as outras listas que mudam ao vivo (Precisa de, Libera, Depende de e a gaveta) também marcam o foco pela US, não pela posição',
      JSON.stringify(chips(['x', 'y'])) === '["p:x","p:y","l:x","l:y","abrir"]' && JSON.stringify(chips(['y'])) === '["p:y","l:y","abrir"]'
      && usRow('y', 'US-9', 'ativa').attrs['data-f'] === 'u:y' && js.includes("'data-f': 'd:' + (x.chave || x.id)"), JSON.stringify([chips(['x', 'y']), usRow('y', 'US-9', 'ativa').attrs]));

    // The width itself only shows in a browser; this holds the rule that gives the name a line of its own on a phone.
    const phone = (css.split('@media (max-width:719px){').find(t => t.includes('.gl{grid-template-columns:150px')) || '').split(/^\}/m)[0];
    check('US-151: no telefone o cabeçalho do épico põe o nome numa linha e a contagem embaixo, os dois com reticências',
      ['.gantt .gg .gn{display:grid;grid-template-columns:auto minmax(0,1fr) auto;', '.gg strong{grid-column:2;grid-row:1}', '.gg .mudo{grid-column:2;grid-row:2;', 'overflow:hidden;text-overflow:ellipsis}'].every(t => phone.includes(t))
      && js.includes("h('strong', { class: 'uma', text: name })"), phone.slice(-600));
  } finally {
    if (s) await stop(s);
    cleanup(a);
  }
}

// ── US-151, part I. Cérebro: GET /api/cerebro. The pure block of the script runs alone; the rest asks a real panel. Every
//    project, note, graph and record here is invented.
{
  const source = fs.readFileSync(SCRIPT, 'utf8');
  const pure = source.slice(source.indexOf('// brain:start'), source.indexOf('// brain:end'));
  const { noteLinks, noteTitle, codeAreas, brainData } = vm.runInNewContext(pure + ';({ noteLinks, noteTitle, codeAreas, brainData })', { path });
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // the map once it is computed, with the numbers the server tells about the computation
  const mapOf = (port) => until(async () => {
    const r = await req(port, '/api/cerebro');
    const b = JSON.parse(r.body || '{}');
    return (r.status !== 200 || b.situacao !== 'calculando') && { ...b, status: r.status, raw: r.body, conta: r.headers['x-marvin-conta'], lidos: r.headers['x-marvin-lidos'] };
  });
  const keys = (b) => (b.estrelas || []).map(s => s.k);
  const lines = (b) => (b.ligacoes || []).map(([a, c, t]) => b.estrelas[a].k + ' > ' + b.estrelas[c].k + ' ' + t);
  const snapshot = (dir) => files(dir).sort().map(f => { const p = path.join(dir, f); return f + ' ' + (fs.lstatSync(p).isSymbolicLink() ? 'link' : crypto.createHash('sha1').update(fs.readFileSync(p)).digest('hex')); }).join(NLQ);
  const inArena = async (name, body) => {
    const x = arena(name);
    const opened = [];
    try { await body(x, async (ready) => { const s = await serve(x, ready); opened.push(s); return s; }); }
    finally { for (const s of opened) await stop(s); cleanup(x); }
  };
  const node = (id, label, source_file, extra = {}) => ({ id, label, source_file, file_type: 'code', ...extra });
  const graphOf = (nodes, links = []) => JSON.stringify({ nodes, links: links.map(([source, target, relation]) => ({ source, target, relation })) });
  const US9 = (name) => 'us:' + KEY(name);
  const UP = '../../../../../';   // from a US note to .marvin/

  // ── pure rules
  {
    const at = (t) => noteLinks(t, 'd/n.md');
    const middle = '# t\r\n[a](a.md)\r\n## Impacto\r\n- [x](x.md)\r\n\r\n## Depois\r\n[b](b.md)\r\n';
    check('US-151 B1: a seção Impacto não liga nada, no meio ou no fim, em CRLF, e o texto depois dela continua valendo',
      same(at(middle), ['d/a.md', 'd/b.md']) && same(at('[a](a.md)\r\n## Impacto\r\n- [x](x.md)\r\n'), ['d/a.md']) && same(at('[a](a.md)\n## Impacto\n- [x](x.md)\n[[y]]'), ['d/a.md']),
      JSON.stringify([at(middle), at('[a](a.md)\r\n## Impacto\r\n- [x](x.md)\r\n')]));
    const odd = ['[1](../../fora.md)', '[2](http://x.example/a.md)', '[3](mailto:a@b)', '[4](/abs.md)', '[5](C:/abs.md)', '[6](%ZZ.md)', '[7](%2Fabs.md)', '[8](%2E%2E/%2E%2E/fora.md)',
      '```', '[9](cerca.md)', '```', '~~~js', '[10](til.md)', '~~~', '<!-- [11](comentario.md)', '-->', 'use ``` x ``` aqui', '[ok](k%C3%A9.md#parte)', '```', '[12](aberta.md)'].join('\n');
    check('US-151 B2: protocolo, absoluto, fora da raiz, % inválido, cerca e comentário não ligam; o resto sim', same(at(odd), ['d/ké.md']), JSON.stringify(at(odd)));
    const names = [noteTitle('---\nx: 1\n---\n<!-- # não -->\n# um título\n', 'd/n.md'), noteTitle('# t', '.marvin/Releases/1.2.0.md'), noteTitle('# t', 'AGENTS.md'),
      noteTitle('sem', 'd/publicar/SKILL.md'), noteTitle('sem', 'd/solta.md'), noteTitle('# Releases', '.marvin/Releases/README.md')];
    check('US-151: o nome da nota é o primeiro título, "Versão x" numa release, o arquivo na raiz e a pasta quando o arquivo é genérico',
      same(names, ['Um título', 'Versão 1.2.0', 'AGENTS.md', 'Publicar', 'Solta', 'Releases']), JSON.stringify(names));
  }

  const entry = (over) => ({ projeto: 'loja', grafo: 'ok', subRepos: [], us: [], epicos: [], notas: new Map(), semLer: 0, nos: new Map(), arestas: [],
    caminho: (n) => n.source_file, entra: () => true, codigo: [], toca: [], tocados: [], texto: (t) => String(t), ...over });
  const codeOf = (spec) => new Map(spec.flatMap(([f, count]) => [node(f, path.posix.basename(f), f),
    ...Array.from({ length: count }, (_, i) => node(f + i, 'f' + i + '()', f, { source_location: 'L' + (i + 1) }))]).map(n => [n.id, n]));
  const breathe = async () => {};
  {
    const coresOf = async (spec, subRepos = []) => {
      const r = await brainData(entry({ nos: codeOf(spec), subRepos }), breathe);
      return r.nucleos.map((c, i) => c.k + ' ' + c.nome + ' ' + r.estrelas.filter(s => s.c === i).length);
    };
    const nine = await coresOf(Array.from({ length: 9 }, (_, i) => ['d' + (i + 1) + '/x.js', 14]));
    const got = [await coresOf([['src/a.js', 70], ['src/b.js', 60]]), await coresOf([['src/api/a.js', 70], ['src/web/b.js', 60]]),
      await coresOf([['main.js', 70], ['src/a.js', 60]]), await coresOf([['src/api/a.js', 20], ['src/web/b.js', 20]]),
      await coresOf([['api/a.js', 130], ['web/b.js', 2]]), await coresOf(Array.from({ length: 21 }, (_, i) => ['p' + i + '/x.js', 5])),
      await coresOf([['repos/a/x.js', 70], ['repos/b/y.js', 60]], ['repos/a', 'repos/b'])];
    check('US-151 B8: o código só se divide por área quando é grande e tem mais de uma, com o caminho comum fora do nome',
      same(codeAreas(['src/api/a.js', 'src/web/b.js', 'src/x.js'], []), ['api', 'web', '']) && same(codeAreas(['package.json', 'src/a.js'], []), ['', 'src'])
      && same(got, [['codigo Código do loja 132'], ['codigo:api Código: api 71', 'codigo:web Código: web 61'], ['codigo Código do loja 132'],
        ['codigo Código do loja 42'], ['codigo:api Código: api 131', 'codigo Código: outras pastas 3'], ['codigo Código do loja 126'],
        ['codigo:repos/a Código: repos/a 71', 'codigo:repos/b Código: repos/b 61']]), JSON.stringify(got));
    check('US-151 B8: nove pastas viram cinco áreas e "outras pastas" por último',
      same(nine, ['codigo:d1 Código: d1 15', 'codigo:d2 Código: d2 15', 'codigo:d3 Código: d3 15', 'codigo:d4 Código: d4 15', 'codigo:d5 Código: d5 15', 'codigo Código: outras pastas 60']),
      JSON.stringify(nine));
  }
  {
    const num = (i) => String(i).padStart(4, '0');
    const us = Array.from({ length: 1005 }, (_, i) => ({ chave: 'u' + num(i), id: 'US-' + i, titulo: 't', estado: i < 10 ? 'ativa' : 'concluida', epico: null, caminho: 'p/US-' + num(i) + '/Sobre.md' }));
    const notes = [...Array.from({ length: 150 }, (_, i) => ['docs/o' + num(i) + '.md', { titulo: 'o', links: ['docs/o0000.md'], base: false }]),
      ...Array.from({ length: 450 }, (_, i) => ['.marvin/n' + num(i) + '.md', { titulo: 'n', links: [], base: true }])];
    const code = codeOf(Array.from({ length: 300 }, (_, i) => ['f' + num(i) + '.js', 2]));
    const input = (flip) => entry({ us, semLer: 7, notas: new Map(flip ? notes.slice().reverse() : notes), nos: new Map(flip ? [...code].reverse() : code),
      toca: [[us[0].caminho, 'f0299.js1']], arestas: [{ source: 'f0298.js0', target: 'f0298.js1', relation: 'calls' }] });
    const [one, two, flipped] = [await brainData(input(), breathe), await brainData(input(), breathe), await brainData(input(true), breathe)];
    const got = keys(one), count = (t) => one.estrelas.filter(s => s.t === t).length;
    check('US-151 B10: acima do teto ficam as US abertas, a base antes das de fora, o código tocado e o mais ligado, e os cortes dizem quanto saiu',
      same(one.cortes, { us: 5, notas: 107, codigo: 400 }) && count('us') === 1000 && count('nota') === 500 && count('arq') === 250 && count('fn') === 250
      && got.includes('us:u0009') && !got.includes('us:u1000') && got.includes('nota:.marvin/n0449.md') && got.includes('nota:docs/o0049.md') && !got.includes('nota:docs/o0050.md')
      && got.includes('arq:f0299.js') && got.includes('fn:f0299.js#f1()') && got.includes('arq:f0298.js') && got.includes('fn:f0298.js#f0()') && !got.includes('arq:f0297.js'),
      JSON.stringify([one.cortes, count('us'), count('nota'), count('arq'), count('fn')]));
    check('US-151 B10: a mesma entrada dá a mesma saída, também lida em outra ordem', JSON.stringify(one) === JSON.stringify(two) && same(keys(flipped), got));
  }
  {
    // 1000 nodes in 1000 files against the same nodes in one file: only the new files add breaths
    const breaths = async (file) => {
      let n = 0;
      await brainData(entry({ nos: new Map(Array.from({ length: 1000 }, (_, i) => ['n' + i, node('n' + i, 'f' + i + '()', file(i))])) }), async () => { n++; });
      return n;
    };
    const [one, many] = [await breaths(() => 'a.js'), await breaths((i) => 'f' + i + '.js')];
    check('US-151 B14: muitos arquivos no grafo dão fôlego ao servidor a cada 200 deles', many - one >= 5, JSON.stringify([one, many]));
  }

  // ── links, lines and keys on a real panel
  await inArena('cerebro', async (x, up) => {
    base(x);
    const put = (name, code, extra = '') => file(x, US(name), usText(name, 'ativa', { code, extra }));
    put('US-901-funcao', '`src/a.js` — `f`');
    put('US-902-sumida', '`src/a.js` — `nada`');
    put('US-903-nota', '`.marvin/Contexto/c.md`');
    put('US-904-fora', '`estilo.css`');
    put('US-905-par', '`src/b.js`' + NLQ + '- `.marvin/Contexto/c.md`', '[c](' + UP + 'Contexto/c.md) [b](' + UP + '../src/b.js)\n');
    put('US-906-impacto', '`src/dados.json`', '\n## Impacto\n- [US-01](../US-01-um/Sobre.md)\n');
    file(x, 'estilo.css', 'a{}\n'); file(x, 'src/dados.json', '{}\n');
    file(x, '.marvin/Contexto/quem.md', '# quem\n[[outro]] [[Apelido|x]] [[ nada ]] [q](quebrado.md)\n');
    file(x, '.marvin/Contexto/outro.md', '# outro\n');
    file(x, '.marvin/Contexto/alvo.md', '---\r\nname: apelido\r\n---\r\n# alvo\r\n');
    file(x, 'AGENTS.md', '# agentes\n[c](.marvin/Contexto/c.md)\n');
    file(x, 'graphify-out/graph.json', graphOf([node('src_a', 'a.js', 'src/a.js'), node('src_a_f', 'f()', 'src/a.js', { source_location: 'L1' }),
      node('src_a_g', 'g()', 'src/a.js', { source_location: 'L5' }), node('src_a_f2', 'f()', 'src/a.js', { source_location: 'L9' }),
      node('src_b', 'b.js', 'src/b.js'), node('src_b_h', 'h()', 'src/b.js', { source_location: 'L2' }), node('src_dados', 'dados.json', 'src/dados.json'), node('src_dados_k', 'chave', 'src/dados.json')],
    [['src_b_h', 'src_a_f', 'imports'], ['src_b_h', 'src_a_f', 'calls'], ['src_a_f', 'src_a_g', 'uses'], ['src_a_g', 'src_a_f2', 'indirect_call'], ['src_b', 'src_a', 'imports_from'], ['src_b', 'src_a', 'contains']]));
    const s = await up();
    const b = await mapOf(s.port);
    const all = lines(b), has = (from, to, t) => all.includes(from + ' > ' + to + ' ' + t), between = (from, to) => all.filter(l => l.startsWith(from + ' > ' + to + ' '));
    const C = 'nota:.marvin/Contexto/c.md', Q = 'nota:.marvin/Contexto/quem.md';
    check('US-151 B1: a lista gerada de Impacto não liga a US a quem ela cita', keys(b).includes(US9('US-906-impacto')) && between(US9('US-906-impacto'), US9('US-01-um')).length === 0, JSON.stringify(all));
    check('US-151 B3: [[nome]] liga pelo nome do arquivo e pelo name: do frontmatter; o que não existe não liga',
      has(Q, 'nota:.marvin/Contexto/outro.md', 0) && has(Q, 'nota:.marvin/Contexto/alvo.md', 0) && all.filter(l => l.startsWith(Q + ' > ')).length === 2, JSON.stringify(all.filter(l => l.startsWith(Q))));
    check('US-151 B4: a US liga na função que o grafo tem, no arquivo quando ele não a tem, na nota, e no arquivo que o grafo não conhece',
      has(US9('US-901-funcao'), 'fn:src/a.js#f()', 1) && !has(US9('US-901-funcao'), 'arq:src/a.js', 1) && has(US9('US-902-sumida'), 'arq:src/a.js', 1)
      && has(US9('US-903-nota'), C, 1) && has(US9('US-904-fora'), 'arq:estilo.css', 1) && has(US9('US-906-impacto'), 'arq:src/dados.json', 1), JSON.stringify(all.filter(l => l.startsWith('us:'))));
    check('US-151 B5: par citado e mexido conta uma vez, como mexe; chama vence usa; nunca há par repetido',
      same(between(US9('US-905-par'), C), [US9('US-905-par') + ' > ' + C + ' 1']) && same(between(US9('US-905-par'), 'arq:src/b.js'), [US9('US-905-par') + ' > arq:src/b.js 1'])
      && same(between('fn:src/b.js#h()', 'fn:src/a.js#f()'), ['fn:src/b.js#h() > fn:src/a.js#f() 2']) && has('fn:src/a.js#f()', 'fn:src/a.js#g()', 3)
      && has('fn:src/a.js#g()', 'fn:src/a.js#f()~2', 2) && has('arq:src/b.js', 'arq:src/a.js', 3) && new Set(b.ligacoes.map(l => l[0] + ',' + l[1])).size === b.ligacoes.length, JSON.stringify(all));
    const star = (k) => (b.estrelas || []).find(e => e.k === k) || {};
    const coreOf = (k) => (b.nucleos[star(k).c] || {}).k;
    check('US-151: cada item sai com os seus campos e no seu núcleo; o épico é núcleo e não estrela; chave de JSON não vira estrela',
      same(b.nucleos.map(c => [c.k, c.tipo, c.nome]), [['codigo', 'codigo', 'Código do projeto'], ['base', 'base', 'Conhecimento'], ['Novos/Loja', 'epico', 'Loja']])
      && same(star(US9('US-901-funcao')), { k: US9('US-901-funcao'), n: 'US-901-funcao', c: 2, t: 'us', id: 'US-901', e: 'ativa', u: KEY('US-901-funcao') })
      && star(C).a === 1 && star('nota:AGENTS.md').a === undefined && star('nota:AGENTS.md').n === 'AGENTS.md' && has('nota:AGENTS.md', C, 0)
      && coreOf('nota:' + PL + '/Novos/Loja/Pag/Sobre.md') === 'Novos/Loja' && !keys(b).includes('nota:' + PL + '/Novos/Loja/Sobre.md')
      && !keys(b).some(k => /#chave/.test(k)) && b.grafo === 'ok' && b.situacao === 'ok' && /^[0-9a-f]{40}$/.test(b.marca)
      && keys(b).length === new Set(keys(b)).size, JSON.stringify([b.nucleos, star(US9('US-901-funcao')), keys(b)]));
  });

  // ── git decides what belongs to the project
  if (hasGit) await inArena('cerebro-git', async (x, up) => {
    base(x);
    file(x, US('US-907-local'), usText('US-907-local', 'ativa', { code: '`.claude/settings.local.json`' }));
    file(x, '.claude/settings.local.json', '{}\n');
    file(x, '.marvin/Contexto/segredo.md', '# segredo\n');
    file(x, 'docs/guia.md', '# guia\n'); file(x, 'docs/ignorado.md', '# ignorado\n'); file(x, 'LEIA.md', '# leia\n');
    const seen = async () => { const s = await up(); const b = await mapOf(s.port); await stop(s); return keys(b); };
    const without = await seen();
    check('US-151 B6: sem git o mapa funciona, com a base e só os .md da raiz de fora dela',
      without.includes('nota:.marvin/Contexto/segredo.md') && without.includes('nota:LEIA.md') && !without.includes('nota:docs/guia.md') && without.includes(US9('US-907-local')), JSON.stringify(without));
    file(x, '.gitignore', '.marvin/Contexto/segredo.md\ndocs/ignorado.md\n.claude/settings.local.json\n');
    gitIn(x, 'init', '-q'); gitIn(x, 'add', '-A'); gitIn(x, 'commit', '-q', '-m', 'um');
    file(x, US('US-908-nova'), usText('US-908-nova', 'ativa'));
    file(x, 'docs/nova.md', '# nova\n');
    const tracked = await seen();
    check('US-151 B6: o que o git ignora fica fora, também o código que a US toca, e o que ainda não teve git add entra',
      !tracked.includes('nota:.marvin/Contexto/segredo.md') && !tracked.includes('nota:docs/ignorado.md') && !tracked.includes('arq:.claude/settings.local.json')
      && tracked.includes('nota:docs/guia.md') && tracked.includes('nota:docs/nova.md') && tracked.includes(US9('US-908-nova')) && tracked.includes('nota:.marvin/Contexto/c.md'), JSON.stringify(tracked));
    fs.appendFileSync(path.join(x.proj, '.gitignore'), '.marvin/\n');
    gitIn(x, 'rm', '-r', '-q', '--cached', '.marvin');
    const unversioned = await seen();
    check('US-151 B6: quando o git não lista nenhum .md da base, todas as notas dela entram',
      unversioned.includes('nota:.marvin/Contexto/c.md') && unversioned.includes('nota:.marvin/Contexto/segredo.md') && !unversioned.includes('nota:docs/ignorado.md'), JSON.stringify(unversioned));
  });
  else { console.log('  - US-151 B6 pulado: git ausente (3 checks)'); skipped += 3; }

  if (hasGit) await inArena('cerebro-repos', async (x, up) => {
    base(x);
    const sub = { ...x, proj: path.join(x.proj, 'repos', 'web') };
    file(x, 'repos/web/src/x.js', 'x\n'); file(x, 'repos/web/src/y.js', 'y\n'); file(x, 'repos/web/NOTAS.md', '# notas\n'); file(x, 'repos/web/.gitignore', 'src/y.js\n');
    gitIn(sub, 'init', '-q'); gitIn(sub, 'add', '-A'); gitIn(sub, 'commit', '-q', '-m', 'um');
    file(x, '.gitignore', 'repos/\n');
    file(x, US('US-909-web'), usText('US-909-web', 'ativa', { code: '`repos/web/src/x.js`' }));
    gitIn(x, 'init', '-q'); gitIn(x, 'add', '-A'); gitIn(x, 'commit', '-q', '-m', 'um');
    const merged = (id, label, source_file) => node('repos__web::' + id, label, source_file, { repo: 'repos__web' });
    file(x, 'graphify-out/graph.json', graphOf([merged('src_x', 'x.js', 'src/x.js'), merged('src_x_w', 'w()', 'src/x.js'), merged('src_y', 'y.js', 'src/y.js')]));
    const s = await up();
    const b = await mapOf(s.port);
    await stop(s);
    // a sub-repository `web` with a folder `web/` inside, and one path of the merged graph that already comes prefixed
    const own = { ...x, proj: path.join(x.proj, 'web') };
    file(x, 'web/web/x.js', 'x\n'); gitIn(own, 'init', '-q'); gitIn(own, 'add', '-A'); gitIn(own, 'commit', '-q', '-m', 'um');
    fs.appendFileSync(path.join(x.proj, '.gitignore'), 'web/\n');
    file(x, 'graphify-out/graph.json', graphOf([node('web::web_x', 'x.js', 'web/x.js', { repo: 'web' }), merged('src_p', 'p()', 'repos/web/src/x.js')]));
    const twice = await up();
    const named = keys(await mapOf(twice.port));
    await stop(twice);
    check('US-151 B14: pasta interna com o nome do sub-repositório leva o prefixo de novo; o caminho que já vem prefixado, não',
      named.includes('arq:web/web/x.js') && !named.includes('arq:web/x.js') && named.includes('fn:repos/web/src/x.js#p()'), JSON.stringify(named));
    const LINE = 'painel: um sub-repositório que o git não leu ficou fora do Cérebro';
    const without = async (...breaks) => {
      const good = breaks.map(([file]) => fs.readFileSync(file));
      for (const [file] of breaks) fs.writeFileSync(file, 'lixo');
      const server = await up();
      const got = await mapOf(server.port);
      await until(() => server.out.includes(LINE), 5000);
      await stop(server);
      breaks.forEach(([file], i) => fs.writeFileSync(file, good[i]));
      return { ok: got.status === 200 && !keys(got).some(k => breaks.some(([, prefix]) => k.includes(':' + prefix))) && server.out.split(/\r?\n/).filter(l => l === LINE).length === 1, seen: [got.status, keys(got), server.out] };
    };
    // a HEAD git cannot read makes it answer for the repository above; a broken index makes it fail
    const head = [path.join(sub.proj, '.git', 'HEAD'), 'repos/web/'], index = [path.join(own.proj, '.git', 'index'), 'web/'];
    const skippedSubs = [await without(head), await without(index), await without(head, index)];
    check('US-151 B14: sub-repositório que o git recusa fica de fora e diz isso numa linha, sem caminho', skippedSubs.every(r => r.ok), JSON.stringify(skippedSubs));
    check('US-151 B7: o código e as notas do sub-repositório entram, e o que ele ignora não',
      keys(b).includes('arq:repos/web/src/x.js') && keys(b).includes('fn:repos/web/src/x.js#w()') && keys(b).includes('nota:repos/web/NOTAS.md') && !keys(b).includes('arq:repos/web/src/y.js')
      && lines(b).includes(US9('US-909-web') + ' > arq:repos/web/src/x.js 1'), JSON.stringify([keys(b), lines(b)]));
  });
  else { console.log('  - US-151 B7 pulado: git ausente (3 checks)'); skipped += 3; }

  // ── what git ignores can change while the panel runs, and git can fail
  if (hasGit) await inArena('cerebro-ignora', async (x, up) => {
    base(x);
    const sub = { ...x, proj: path.join(x.proj, 'repos', 'web') };
    file(x, '.gitignore', 'repos/\n');
    gitIn(x, 'init', '-q'); gitIn(x, 'add', 'src', '.gitignore'); gitIn(x, 'commit', '-q', '-m', 'um');
    file(x, 'repos/web/N.md', '# n\n'); gitIn(sub, 'init', '-q');
    file(x, 'LEIA.md', '# leia\n'); file(x, 'docs/a.md', '# a\n'); file(x, 'docs/b.md', '# b\n');
    const s = await up();
    const steps = [];
    const step = async () => { const b = await mapOf(s.port); steps.push(b.conta + ' ' + ['nota:LEIA.md', 'nota:docs/a.md', 'nota:docs/b.md', 'nota:repos/web/N.md'].map(k => keys(b).includes(k) ? 1 : 0).join('')); };
    await step(); await step();
    fs.appendFileSync(path.join(x.proj, '.gitignore'), 'LEIA.md\n'); await step();
    file(x, 'docs/.gitignore', 'a.md\n'); await step();
    fs.appendFileSync(path.join(x.proj, '.git', 'info', 'exclude'), 'docs/b.md\n'); await step();
    file(x, 'repos/web/.gitignore', 'N.md\n'); await step(); await step();
    check('US-151 B14: .gitignore da raiz, de uma pasta e de um sub-repositório e o info/exclude valem no pedido seguinte; sem mudança não refaz a conta',
      same(steps, ['1 1111', '1 1111', '2 0111', '3 0011', '4 0001', '5 0000', '5 0000']), JSON.stringify(steps));
  });
  else { console.log('  - US-151 B14 gitignore pulado: git ausente (1 check)'); skipped += 1; }

  if (hasGit) await inArena('cerebro-acima', async (x, up) => {
    base(x);
    const above = { ...x, proj: x.lar };
    file(x, '.marvin/Contexto/segredo.md', '# segredo\n');
    file(above, '.gitignore', 'segredo.md\n');
    gitIn(above, 'init', '-q'); gitIn(above, 'add', '-A'); gitIn(above, 'commit', '-q', '-m', 'um');
    file(x, 'LEIA.md', '# leia\n');
    const s = await up();
    const one = keys(await mapOf(s.port));
    fs.appendFileSync(path.join(x.lar, '.gitignore'), 'LEIA.md\n');
    const two = keys(await mapOf(s.port));
    await stop(s);
    fs.writeFileSync(path.join(x.lar, '.git', 'HEAD'), 'lixo');
    const again = await up();
    const refused = await mapOf(again.port);
    check('US-151 B14: numa subpasta o .gitignore de cima vale, também ao mudar, e o repositório que o git recusa é erro, nunca "sem git"',
      one.includes('nota:LEIA.md') && !one.includes('nota:.marvin/Contexto/segredo.md') && !two.includes('nota:LEIA.md') && two.includes('nota:.marvin/Contexto/c.md') && refused.status === 500,
      JSON.stringify([one, two, refused.status, refused.raw]));
  });
  else { console.log('  - US-151 B14 subpasta pulado: git ausente (1 check)'); skipped += 1; }

  if (hasGit) await inArena('cerebro-git-vazio', async (x, up) => {
    base(x);
    fs.mkdirSync(path.join(x.lar, '.git'));
    const s = await up();
    const empty = await mapOf(s.port);
    await stop(s);
    fs.writeFileSync(path.join(x.lar, '.git', 'HEAD'), 'lixo');
    const again = await up();
    const broken = await mapOf(again.port);
    check('US-151 B14: pasta .git vazia acima do projeto não é repositório; com HEAD, mesmo quebrado, o git que recusa é erro',
      empty.status === 200 && keys(empty).includes('nota:.marvin/Contexto/c.md') && broken.status === 500, JSON.stringify([empty.status, empty.raw, broken.status]));
  });
  else { console.log('  - US-151 B14 .git vazio pulado: git ausente (1 check)'); skipped += 1; }

  if (hasGit) await inArena('cerebro-falha', async (x, up) => {
    base(x);
    gitIn(x, 'init', '-q'); gitIn(x, 'add', '-A'); gitIn(x, 'commit', '-q', '-m', 'um');
    const s = await up();
    const index = path.join(x.proj, '.git', 'index'), good = fs.readFileSync(index);
    fs.writeFileSync(index, 'quebrado');
    const failed = await mapOf(s.port);
    fs.writeFileSync(index, good);
    const after = await mapOf(s.port);
    check('US-151 B14: a conta que falhou não fica guardada: o pedido seguinte refaz e responde', failed.status === 500 && after.status === 200 && after.conta === '2' && after.situacao === 'ok',
      JSON.stringify([failed.status, after.status, after.conta, after.raw]));
  });
  else { console.log('  - US-151 B14 falha pulado: git ausente (1 check)'); skipped += 1; }

  // ── a text made to be slow
  {
    const start = Date.now(), got = noteLinks('<!--\n'.repeat(60000) + '[a](a.md)', 'd/n.md'), spent = Date.now() - start;
    check('US-151 B14: comentário que abre a linha e não fecha vai até o fim do texto, em tempo proporcional ao tamanho', same(got, []) && spent < 5000, JSON.stringify([got, spent]));
  }
  {
    const quoted = noteLinks('# t\nuse `<!--` no começo\n[a](a.md)\n<!-- [b](b.md) -->\nx <!-- [c](c.md) --> [d](d.md)\n', 'd/n.md');
    const start = Date.now(), open = noteLinks('x <!--\n'.repeat(60000) + '[a](a.md)', 'd/n.md'), spent = Date.now() - start;
    check('US-151 B14: <!-- citado no meio da linha e sem fechar não engole o resto da nota, o que fecha não liga, e o tempo segue proporcional',
      same(quoted, ['d/a.md', 'd/d.md']) && same(open, ['d/a.md']) && spent < 5000, JSON.stringify([quoted, open, spent]));
  }
  await inArena('cerebro-longo', async (x, up) => {
    base(x);
    file(x, 'graphify-out/graph.json', graphOf([node('g', '['.repeat(200000) + '()', 'src/a.js')]));
    const s = await up();
    const start = Date.now(), b = await mapOf(s.port), spent = Date.now() - start;
    const name = ((b.estrelas || []).find(e => e.t === 'fn') || {}).n || '';
    check('US-151 B14: um nome enorme vindo do grafo não prende o servidor: ele é cortado antes das trocas', spent < 8000 && name.length === 200, JSON.stringify([spent, name.length]));
  });

  // ── projects with something missing
  await inArena('cerebro-faltas', async (x, up) => {
    fs.mkdirSync(path.join(x.proj, '.marvin', 'Memoria'), { recursive: true });
    const s = await up();
    const empty = await mapOf(s.port);
    check('US-151 B9: sem nota, US nem código a resposta é vazio, sem núcleo',
      empty.status === 200 && empty.situacao === 'vazio' && empty.grafo === 'sem-grafo' && !empty.nucleos.length && !empty.estrelas.length && !empty.ligacoes.length, empty.raw);
    await stop(s);
    file(x, 'graphify-out/graph.json', graphOf([node('src_a', 'a.js', 'src/a.js')]));
    file(x, 'src/a.js', 'a\n');
    const again = await up();
    const only = await mapOf(again.port);
    await stop(again);
    file(x, PL + '/US-910-solta/Sobre.md', '---\ntipo: us\nestado: ativa\n---\n# Solta\n\n## Código tocado\n- `src/a.js`\n');
    file(x, 'graphify-out/graph.json', '{ quebrado');
    const third = await up();
    const broken = await mapOf(third.port);
    check('US-151 B9: só código, sem épico e com o grafo ilegível: cada estrela aponta um núcleo que existe',
      same([only.nucleos.map(c => c.k), keys(only)], [['codigo'], ['arq:src/a.js']]) && broken.grafo === 'ilegivel' && same(broken.nucleos.map(c => [c.k, c.nome]), [['codigo', 'Código do projeto'], ['sem', 'Sem épico']])
      && broken.estrelas.every(e => broken.nucleos[e.c]) && same(lines(broken), ['us:US-910-solta > arq:src/a.js 1']), JSON.stringify([only.raw, broken.raw]));
  });

  // ── one computation, and it is done again only when something changed
  await inArena('cerebro-vivo', async (x, up) => {
    base(x);
    file(x, 'LEIA.md', '# leia\n');
    const s = await up(false);
    const events = await sse(s.port);
    const first = JSON.parse((await req(s.port, '/api/cerebro')).body || '{}');
    const told = await until(() => /event: cerebro\ndata: \{\}/.test(events.text));
    check('US-151 B11: antes do cálculo completo responde calculando, vazio, e o evento cerebro avisa sem ninguém pedir o estado',
      first.situacao === 'calculando' && !first.estrelas.length && !first.nucleos.length && !first.ligacoes.length && !!told, JSON.stringify([first, events.text]));
    const [one, two] = await Promise.all([mapOf(s.port), mapOf(s.port)]);
    const three = await mapOf(s.port);
    check('US-151 B11: pedidos seguidos dividem uma conta só', one.conta === '1' && two.conta === '1' && three.conta === '1' && one.marca === three.marca, JSON.stringify([one.conta, two.conta, three.conta]));
    const heard = events.text.length;
    file(x, '.marvin/Contexto/c.md', '# c\n[u](../Planejamento/Novos/Loja/Pag/US-01-um/Sobre.md)\n');
    const pushed = await until(() => /event: cerebro/.test(events.text.slice(heard)));
    const later = await mapOf(s.port);
    check('US-151 B11: nota de Contexto mudou: chega cerebro sem mudou, a marca muda e só ela é relida',
      !!pushed && !/event: mudou/.test(events.text.slice(heard)) && later.marca !== three.marca && later.conta === '2' && later.lidos === '1'
      && lines(later).includes('nota:.marvin/Contexto/c.md > us:' + KEY('US-01-um') + ' 0'), JSON.stringify([events.text.slice(heard), later.conta, later.lidos]));
    file(x, 'LEIA.md', '# leia\n[c](.marvin/Contexto/c.md)\n');
    const outside = await mapOf(s.port);
    check('US-151 B11: nota de fora da base que mudou é relida no pedido seguinte', outside.conta === '3' && outside.lidos === '1' && lines(outside).includes('nota:LEIA.md > nota:.marvin/Contexto/c.md 0'),
      JSON.stringify([outside.conta, outside.lidos, lines(outside)]));
    events.close();
  });

  // ── nothing but names and paths of the project leaves
  await inArena('cerebro-segredo', async (x, up) => {
    base(x);
    const away = path.join(x.base, 'CANARIO-outro');
    fs.mkdirSync(away, { recursive: true });
    fs.writeFileSync(path.join(away, 'CANARIO-nota.md'), '# CANARIO-titulo-de-fora\n');
    fs.writeFileSync(path.join(x.lar, 'CANARIO-fora.js'), 'x\n');
    junction(away, path.join(x.proj, 'atalho'));
    junction(away, path.join(x.proj, '.marvin', 'Contexto', 'atalho'));
    file(x, '.marvin/Contexto/c.md', '# nota em ' + x.proj + '\n\nCANARIO-texto [f](../../atalho/CANARIO-nota.md)\n');
    file(x, US('US-911-c'), usText('US-911 em ' + x.lar, 'ativa', { why: 'CANARIO-porque', code: '`../CANARIO-fora.js`' + NLQ + '- `' + path.join(x.lar, 'CANARIO-fora.js').replace(/\\/g, '/') + '`' }));
    file(x, 'graphify-out/graph.json', graphOf([node('a', 'a.js', 'src/a.js'), node('z', x.lar + '()', 'src/a.js'), node('o', 'CANARIO-fora.js', path.join(x.lar, 'CANARIO-fora.js')),
      node('r', 'CANARIO-rel.js', '../CANARIO-rel.js'), node('d', 'CANARIO-unc.js', '//host/CANARIO-unc.js'),
      node('j', 'CANARIO-junta()', 'docs/atalho/CANARIO-codigo.js'), node('l', 'CANARIO-ligado()', 'src/ligado.js')]));
    // junctions inside the project into folders git ignores: from outside the base, from inside it, and into the base
    file(x, 'privado/plano.md', '# CANARIO-ignorado\n'); file(x, 'privado/CANARIO-codigo.js', 'x\n'); file(x, '.marvin/.local/n.md', '# CANARIO-local\n');
    file(x, '.gitignore', '/privado/\n.marvin/.local/\n');
    junction(path.join(x.proj, 'privado'), path.join(x.proj, 'docs', 'atalho'));
    junction(path.join(x.proj, '.marvin', '.local'), path.join(x.proj, 'docs', 'loc'));
    junction(path.join(x.proj, 'privado'), path.join(x.proj, '.marvin', 'Contexto', 'dentro'));
    fs.appendFileSync(path.join(x.proj, US('US-911-c')), '\n## Código tocado\n- `docs/atalho/CANARIO-codigo.js`\n');
    junction(path.join(x.proj, 'privado'), path.join(x.proj, 'src', 'ligado.js'));   // a link where the graph says there is a file
    const spellings = [x.base, x.base.replace(/\\/g, '/'), JSON.stringify(x.base).slice(1, -1)].map(t => t.toLowerCase());
    const leaks = (text) => /CANARIO/i.test(text) || spellings.some(t => text.toLowerCase().includes(t));
    // what the server says after it is up: the header above it names the project, as every command does
    const printed = (server) => server.out.slice(server.out.indexOf('marvin painel:')).replace(/marvin painel: .*/, '');
    // without git only the root checks hold the outside back; with git, its list also walks the junctions
    const runs = [];
    for (const git of hasGit ? [false, true] : [false]) {
      if (git) { gitIn(x, 'init', '-q'); gitIn(x, 'add', 'src', '.marvin/Planejamento'); gitIn(x, 'commit', '-q', '-m', 'um'); }
      const s = await up();
      const b = await mapOf(s.port);
      runs.push({ ok: b.situacao === 'ok' && keys(b).includes('nota:.marvin/Contexto/c.md') && keys(b).includes('arq:src/a.js') && !leaks(b.raw) && !leaks(printed(s)), seen: [b.raw, s.out] });
      await stop(s);
    }
    check('US-151 B12: texto de nota, caminho da raiz e do HOME e arquivo de fora não saem na resposta nem no terminal', runs.every(r => r.ok), JSON.stringify(runs));
    if (!hasGit) { console.log('  - US-151 B12 git pulado: git ausente (1 check)'); skipped += 1; return; }
    fs.writeFileSync(path.join(x.proj, '.git', 'index'), 'quebrado');
    const again = await up();
    const failed = await req(again.port, '/api/cerebro');
    const told = await until(() => /não foi possível montar o Cérebro/.test(again.out));
    check('US-151 B12: git que falha é erro com texto fixo, nunca um mapa sem o filtro do que é ignorado',
      failed.status === 500 && JSON.parse(failed.body).erro === 'interno' && !!told && !leaks(failed.body) && !leaks(printed(again)), failed.status + ' ' + failed.body + again.out);
  });

  // ── the route keeps the locks of the panel, writes nothing and does not hold the server
  await inArena('cerebro-travas', async (x, up) => {
    base(x);
    for (let i = 0; i < 1200; i++) file(x, '.marvin/Contexto/n' + i + '.md', '# n' + i + '\n[c](c.md) [p](n' + (i + 1) + '.md)\n' + 'texto longo '.repeat(200) + NLQ);
    file(x, 'graphify-out/graph.json', graphOf(Array.from({ length: 40000 }, (_, i) => node('n' + i, 'f' + i + '()', 'src/a.js', { source_location: 'L' + i }))));
    const was = snapshot(x.base);
    const s = await up();
    let done = false;
    const computing = req(s.port, '/api/cerebro').then(r => { done = true; return r; });
    const start = Date.now();
    const answered = await req(s.port, '/api/estado');
    const spent = Date.now() - start, during = !done;
    const got = await computing;
    check('US-151 B13: o /api/estado responde em menos de 1 s enquanto o mapa é calculado', during && answered.status === 200 && spent < 1000 && got.status === 200,
      JSON.stringify([during, answered.status, spent, got.status]));
    const all = [got, await req(s.port, '/api/cerebro', { headers: { host: 'mau.example' } }), await req(s.port, '/api/cerebro', { method: 'POST' }),
      await req(s.port, '/api/cerebro', { headers: { origin: 'http://mau.example' } }), await req(s.port, '/api/cerebro', { method: 'HEAD' })];
    check('US-151 B13: a rota tem as travas do painel: Host, POST e origem recusados, HEAD sem corpo, CSP e no-store',
      all.map(r => r.status).join() === '200,403,405,403,200' && all[4].body === '' && all.every(r => /default-src 'none'/.test(r.headers['content-security-policy']) && r.headers['cache-control'] === 'no-store'),
      all.map(r => r.status + ' ' + r.headers['cache-control']).join());
    await stop(s);
    check('US-151 B13: o mapa não escreve nada no projeto nem no HOME', snapshot(x.base) === was && was.length > 0);
    const printed = run(x, '--painel', '--dry-run').stdout;
    check('US-151 B13: o --dry-run diz que o painel lê também os outros .md que o git lista', printed.includes('os outros .md que o git lista'), printed);
  });
}

// ── US-151, part J. Cérebro: the screen. The pure rules run alone; the screen runs on a fake DOM, with invented data.
{
  const a = arena('cerebro-tela');
  let s = null;
  try {
    base(a);
    s = await serve(a);
    const [css, js] = [(await req(s.port, '/painel.css')).body, (await req(s.port, '/painel.js')).body];
    const piece = (from, to) => js.slice(js.indexOf(from), js.indexOf(to, js.indexOf(from)));
    const pure = js.slice(js.indexOf('// pure:start'), js.indexOf('// pure:end'));
    const screen = piece('// ---------- Cérebro (US-151) ----------', '// ---------- side drawer');
    const rules = vm.runInNewContext(pure + ';({ SKY, EPIC_COLORS, coreColor, coreKey, skyLayout, skyFind, skyMatch, brainHref })');
    const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);

    // T2
    const skyOf = (n, size) => Array.from({ length: n }, (_, i) => ({ i, tipo: i ? 'epico' : 'codigo', m: Array.from({ length: size(i) }, (_, j) => ({ t: 'us', g: j % 7, i: j })) }));
    const uneven = (i) => (i * 37) % 90 + 1, heavy = () => 400;   // many big cores: the forces alone leave them piled up
    const faults = [];
    for (const n of [1, 2, 11, 24, 40]) for (const ratio of [1.3, .6]) for (const size of [uneven, heavy]) {
      const [one, two] = [skyOf(n, size), skyOf(n, size)];
      rules.skyLayout(one, ratio);
      rules.skyLayout(two, ratio);
      const spots = (cores) => cores.flatMap(c => [c.x, c.y, c.r, ...c.m.flatMap(x => [x.hx, x.hy])]);
      if (!spots(one).every(Number.isFinite)) faults.push(n + ' NaN');
      if (!same(spots(one), spots(two))) faults.push(n + ' muda');
      one.forEach((c, i) => one.slice(i + 1).forEach(d => { if (c.r + d.r - Math.hypot(c.x - d.x, c.y - d.y) > 12) faults.push(n + ' em cima'); }));
    }
    check('US-151 T2: o céu com 1, 2, 11, 24 e 40 núcleos sai sem NaN, sem um em cima do outro e igual em duas rodadas', faults.length === 0, [...new Set(faults)].join());

    // T3
    const night = css.slice(css.indexOf(':root[data-tema=escuro]{'), css.indexOf('@media (prefers-color-scheme:dark)'));
    const dark = (name) => (night.match(new RegExp('--' + name + ':(#[0-9a-f]{6});')) || css.match(new RegExp('\\[data-tema=escuro\\] \\.c-' + name + '\\{--c:(#[0-9a-f]{6});')) || [])[1];
    const epics = Array.from({ length: 12 }, (_, i) => ({ chave: 'e' + i }));
    const epicColor = vm.runInNewContext(pure + piece('const epicColor = ', '\n') + ';epicColor', { data: { epicos: epics } });
    const offTone = Object.keys(rules.SKY).filter(n => rules.SKY[n] !== dark(n));
    const offEpic = epics.filter(e => rules.coreColor({ tipo: 'epico', k: e.chave }, epics) !== rules.SKY[epicColor({ epico: e.chave })]);
    check('US-151 T3: a estrela usa o tom escuro da cor do tema, e o épico tem no céu a mesma cor do resto do painel',
      offTone.length === 0 && offEpic.length === 0 && rules.EPIC_COLORS.every(n => rules.SKY[n]) && rules.coreColor({ tipo: 'codigo' }, epics) === '#ffffff', JSON.stringify([offTone, offEpic]));

    // A fake DOM: only what the screen touches.
    const skyApp = ({ reduced = false, key = null, answer = null } = {}) => {
      const listeners = { window: 0, document: 0 }, said = [], loads = [], frames = new Map(), page = {};
      let frame = 0, clock = 0;
      const context2d = () => {
        const calls = { drawImage: 0, texts: [] }, shade = { addColorStop() {} };
        return new Proxy({ calls }, { get: (t, p) => p in t ? t[p] : p === 'drawImage' ? () => calls.drawImage++ : p === 'fillText' ? (text, x, y) => calls.texts.push([text, y]) : p === 'measureText' ? (x) => ({ width: x.length * 6 }) : /Gradient/.test(p) ? () => shade : () => {}, set: (t, p, v) => { t[p] = v; return true; } });
      };
      const el = (tag, attrs, ...kids) => {
        const at = { ...attrs }, on = {};
        const node = { tag, attrs: at, on, kids: kids.flat().filter(Boolean), style: {}, scrollTop: 0, value: at.value || '', isConnected: true, clientWidth: 1258, width: at.width, height: at.height,
          addEventListener: (n, fn) => { on[n] = fn; }, setAttribute: (n, v) => { at[n] = v; }, getAttribute: (n) => at[n], classList: { toggle() {} }, setPointerCapture() {},
          getBoundingClientRect: () => ({ left: 0, top: 0, width: 1258, height: 710 }), getContext: () => node.ink || (node.ink = context2d()), querySelectorAll: () => [] };
        for (const [n, v] of Object.entries(at)) if (n.startsWith('on')) on[n.slice(2)] = v;
        return node;
      };
      const sync = (parent, items) => {
        const old = parent.items || {};
        parent.items = {};
        for (const it of items.filter(Boolean)) {
          const sig = JSON.stringify(it.sig === undefined ? '' : it.sig);
          const node = old[it.k] && old[it.k].sig === sig ? old[it.k].node : it.make();
          parent.items[it.k] = { sig, node };
          if (it.update) it.update(node);
        }
      };
      const ctx = {
        h: el, sync, wide: (name, items) => sync(page, items), pageHead: (k, eyebrow, title, em, sub, extra, sig) => ({ k, sig, make: () => el('header', { said: JSON.stringify(sig) }) }),
        noUsItem: () => ({ k: 'sem-us', make: () => el('div', {}) }), extra: { cerebro: { data: answer, error: false } }, data: { epicos: [{ chave: 'time' }], grafo: null },
        route: { view: 'cerebro', key }, hash: '#/cerebro', location: { hash: '#/cerebro' }, ui: { more: {} }, calm: { matches: reduced },
        window: { devicePixelRatio: 1, innerWidth: 1366, addEventListener: () => listeners.window++ }, document: { hidden: false, addEventListener: () => listeners.document++ },
        history: { replaceState: (x, y, url) => { ctx.location.hash = url; } }, announce: (t) => said.push(t), loadExtra: (name) => loads.push(name), persist: () => {}, byKey: () => null,
        usName: (t) => t, usHref: (k) => '#/us/' + k, stateName: (t) => t, hm: () => '10:00', plural: (n, one, many) => n + ' ' + (n === 1 ? one : many), STATE_TITLES: {},
        requestAnimationFrame: (fn) => { frames.set(++frame, fn); return frame; }, cancelAnimationFrame: (id) => frames.delete(id), render: () => app.view()
      };
      const app = vm.runInNewContext(pure + screen + ';({ brain, viewBrain, brainWake, brainResize, brainZoom, brainEsc, leaveBrain })', ctx);
      Object.assign(app, {
        ctx, said, loads, frames, listeners, page,
        view: () => app.viewBrain(false),
        answer: (next) => { ctx.extra.cerebro.data = next; app.view(); },
        go: (next) => { ctx.route = { view: 'cerebro', key: next }; app.view(); },
        run: (n) => { for (let i = 0; i < n; i++) { const due = [...frames.values()]; frames.clear(); clock += 16; due.forEach(fn => fn(clock)); } },
        texts: (node = page) => [node.attrs && node.attrs.text, ...(node.kids || []).flatMap(x => typeof x === 'string' ? [x] : app.texts(x)), ...Object.values(node.items || {}).flatMap(x => app.texts(x.node))].filter(Boolean)
      });
      if (answer) app.view();
      return app;
    };
    // stars as 'key:core:state', links as [from, to, type] over those keys
    const sky = (marca, stars, links = [], cores = [['time', 'epico'], ['codigo', 'codigo']], more = {}) => {
      const list = stars.map(x => x.split(' ')).map(([k, c, e]) => ({ k, n: k, c: cores.findIndex(n => n[0] === c), t: k.split(':')[0], e }));
      return { situacao: 'ok', marca, grafo: 'ok', cortes: { us: 0, notas: 0, codigo: 0 }, nucleos: cores.map(([k, tipo]) => ({ k, tipo, nome: k })),
        estrelas: list, ligacoes: links.map(([x, y, t]) => [list.findIndex(n => n.k === x), list.findIndex(n => n.k === y), t]), ...more };
    };
    const BEFORE = ['us:x time concluida', 'us:y time concluida', 'fn:f codigo'];
    const AFTER = ['fn:f codigo', 'us:y time concluida', 'us:x time concluida', 'us:z time concluida', 'us:w time concluida', 'us:v time concluida'];
    const LINKS = [['us:y', 'fn:f', 1], ['us:x', 'us:y', 0]];
    const first = () => sky('1', BEFORE, LINKS);

    // T4
    {
      const app = skyApp({ key: 'us:y', answer: first() });
      app.run(200);
      const { cv, dom } = app.brain, was = app.brain.model.byK.get('us:y'), at = [was.x, was.y];
      dom.pnl.scrollTop = 40;
      app.answer(sky('2', AFTER, [...LINKS, ['us:z', 'us:y', 0]]));
      const now = app.brain.found.star, born = app.brain.model.byK.get('us:z');
      const kept = now && now.k === 'us:y' && same([now.x, now.y], at) && born.x === born.tx && born.y === born.ty;
      const boxes = app.brain.cv === cv && app.brain.dom.pnl === dom.pnl && dom.pnl.scrollTop === 40;
      app.go('us:x');
      check('US-151 T4: resposta nova com os índices trocados mantém a seleção e a posição de cada estrela, o canvas e a rolagem; só a seleção nova volta o painel ao topo',
        kept && boxes && dom.pnl.scrollTop === 0 && app.said[app.said.length - 1] === 'us:x, concluida: 0 apontam para cá, 1 daqui para fora', JSON.stringify([kept, boxes, dom.pnl.scrollTop, app.said]));
    }

    // T5
    {
      const app = skyApp({ key: 'us:y', answer: first() });
      app.brain.dom.pnl.scrollTop = 40;
      app.answer(sky('2', ['us:x time concluida', 'fn:f codigo']));
      const toCore = [app.ctx.route.key, app.ctx.location.hash, app.brain.found.core && app.brain.found.core.k, app.brain.dom.pnl.scrollTop, app.said.includes('O item selecionado saiu do mapa.')];
      app.answer(sky('3', ['fn:f codigo'], [], [['codigo', 'codigo']]));
      const toAll = [app.ctx.route.key, app.ctx.location.hash, app.brain.found.core || app.brain.found.star || null];
      app.go('us:nunca');
      check('US-151 T5: o selecionado que some leva ao núcleo dele, o núcleo que some leva a tudo, e o que nunca existiu diz que não está no mapa',
        same(toCore, ['nucleo:epico:time', '#/cerebro/nucleo:epico:time', 'time', 0, true]) && same(toAll, [null, '#/cerebro', null])
        && app.ctx.route.key === 'us:nunca' && app.texts().includes('Esse item não está no mapa.'), JSON.stringify([toCore, toAll]));
    }

    // T6
    {
      const bigger = (marca) => sky(marca, [...BEFORE, ...Array.from({ length: 60 }, (_, i) => 'us:n' + i + ' time concluida')], LINKS);
      const still = skyApp({ reduced: true, answer: first() });
      const framed = still.brain.cam.k;
      still.answer(bigger('2'));
      const reframed = still.brain.cam.k !== framed;
      const app = skyApp({ reduced: true, answer: first() });
      app.brainZoom(1.4);
      const zoomed = { ...app.brain.cam };
      app.answer(bigger('2'));
      const held = same(app.brain.cam, zoomed);
      app.brainZoom(0);
      const back = same(app.brain.cam, still.brain.cam);
      const drag = skyApp({ reduced: true, answer: first() });
      const start = drag.brain.cam.x, on = drag.brain.cv.on;
      on.pointerdown({ clientX: 100, clientY: 100, button: 0, pointerId: 1 });
      on.pointermove({ clientX: 180, clientY: 130, pointerType: 'mouse' });
      on.pointerup({ clientX: 180, clientY: 130 });
      const dragged = drag.brain.cam.x;
      drag.answer(bigger('2'));
      check('US-151 T6: a câmera que o usuário mexeu, por zoom ou arrasto, não anda com dado novo; a que ele não mexeu reenquadra, e o botão a solta',
        reframed && held && back && dragged < start && drag.brain.cam.x === dragged && drag.ctx.location.hash === '#/cerebro', JSON.stringify([reframed, held, back, start, dragged, drag.brain.cam.x]));
    }

    // T7
    {
      const live = () => sky('1', ['us:x time ativa', 'us:y time concluida'], [['us:x', 'us:y', 0]]);
      const app = skyApp({ answer: live() });
      const counts = [app.frames.size];
      app.brainWake();
      app.brainWake();
      counts.push(app.frames.size);
      app.run(100);
      const before = app.brain.ctx.calls.drawImage;
      app.run(63);   // about one second
      const beats = app.brain.ctx.calls.drawImage - before;
      counts.push(app.frames.size);
      app.ctx.document.hidden = true;
      app.run(2);
      app.brainWake();
      counts.push(app.frames.size);
      app.ctx.document.hidden = false;
      app.brainWake();
      app.ctx.route = { view: 'inicio', key: null };
      app.run(2);
      app.brainWake();
      counts.push(app.frames.size);
      app.ctx.route = { view: 'cerebro', key: null };
      app.brainWake();
      app.leaveBrain();
      counts.push(app.frames.size);
      counts.push(skyApp({ reduced: true, answer: live() }).frames.size);
      const quiet = skyApp({ answer: first() });
      quiet.run(200);
      counts.push(quiet.frames.size);
      check('US-151 T7: um só laço por vez; no máximo 12 batidas por segundo; nenhum com a aba oculta, em outra tela, com movimento reduzido ou sem nada andando',
        same(counts, [1, 1, 1, 0, 0, 0, 0, 0]) && beats >= 8 && beats <= 12, JSON.stringify([counts, beats]));
    }

    // T8
    {
      const app = skyApp({ answer: first() });
      const canvases = new Set([app.brain.cv]);
      for (let i = 0; i < 2; i++) { app.leaveBrain(); app.page.items = {}; app.view(); canvases.add(app.brain.cv); }
      check('US-151 T8: abrir a tela três vezes não deixa ouvinte em window nem em document; o ponteiro é ouvido no canvas',
        canvases.size === 3 && app.listeners.window + app.listeners.document === 0 && [...canvases].every(c => c.on.pointerdown && c.on.pointermove && c.on.pointerup), JSON.stringify([canvases.size, app.listeners]));
    }

    // T9
    const events = ['cerebro', 'inicio'].map(view => {
      const loads = [], on = {};
      vm.runInNewContext(js.match(/const NEEDS = [^\n]*/)[0] + '\n' + piece('function connect() {', 'function disconnect()') + ';connect()', { document: { hidden: false }, route: { view },
        EventSource: class { addEventListener(name, fn) { on[name] = fn; } }, loadExtra: (name) => loads.push(name), disconnect: () => {}, setOffline: () => {}, refresh: () => {},
        loadUs: () => {}, loadActivity: () => {}, loadDrawer: () => {}, loadNeeds: () => {} });
      on.mudou();
      const onChange = loads.splice(0);
      if (on.cerebro) on.cerebro();
      return [onChange, loads];
    });
    check('US-151 T9: o "mudou" não recarrega o Cérebro, e o evento dele só pede com a tela aberta', same(events, [[[], ['cerebro']], [[], []]]), JSON.stringify(events));

    // T10
    const route = (address) => vm.runInNewContext(piece('function parseRoute() {', '// Scroll and focus after') + ';parseRoute()', { location: { hash: address } });
    const odd = ['fn:src/a b.js#olá%()', 'nota:.marvin/Memória/100% #1?.md', 'us:Novos/ção/US-9', 'nucleo:epico:Novos/ci%2F#', 'nucleo:codigo'];
    const lost = odd.filter(k => { const r = route(rules.brainHref(k)); return r.view !== 'cerebro' || r.key !== k; });
    const twins = { cores: ['base', 'sem', 'codigo'].flatMap(k => [{ k, tipo: k }, { k, tipo: 'epico' }]), byK: new Map() };
    const mixed = twins.cores.filter(c => rules.skyFind(twins, route(rules.brainHref(rules.coreKey(c))).key).core !== c);
    check('US-151 T10: chave com /, #, acento e % vai e volta pelo endereço, e épico com a chave de um núcleo fixo abre o épico',
      lost.length === 0 && mixed.length === 0, JSON.stringify([lost, mixed]));

    // T11
    const found = { id: 'US-9', n: 'Diagnóstico do painel', f: 'src/Área/x.js' };
    check('US-151 T11: a busca acha sem acento e sem maiúscula, no número, no nome e no caminho',
      ['diagnostico', 'DIAGNÓSTICO', 'us-9', 'area/x', '  '].every(t => rules.skyMatch(found, t)) && !rules.skyMatch(found, 'custo'));

    // T12
    const own = ['Protótipo', 'marvin.mjs', 'teste.mjs', 'Diagnóstico que o script imprime', 'Ferramentas opcionais', 'Organização por grafo', 'Código do Marvin', 'Código em inglês'].filter(t => js.includes(t));
    check('US-151 T12: o script da tela não leva a palavra protótipo nem nome de arquivo ou de épico deste repositório', own.length === 0, own.join());

    // T13
    {
      const app = skyApp({ answer: { situacao: 'calculando', grafo: null, marca: null } });
      const reading = app.texts().join('|') + app.page.items.tit.node.attrs.said;
      const empty = skyApp({ answer: { situacao: 'vazio', marca: '0' } }).texts();
      const broken = skyApp();
      broken.ctx.extra.cerebro.error = true;
      broken.view();
      const retry = broken.page.items.erro.node.kids.find(k => k.tag === 'button');
      retry.on.click();
      const foot = (more, grafo) => { const one = skyApp({ reduced: true }); one.ctx.data.grafo = grafo || null; one.answer(sky('1', BEFORE, LINKS, undefined, more)); return one.texts().join(' '); };
      const feet = [foot({ grafo: 'sem-grafo' }), foot({ grafo: 'ilegivel' }), foot({}, { velho: true, extraidoEm: '2030-01-05T10:00:00' }), foot({ cortes: { us: 0, notas: 0, codigo: 99 } }), foot({})];
      const esc = skyApp({ reduced: true, key: 'us:y', answer: first() });
      const steps = [];
      const press = () => { esc.brainEsc({ preventDefault() {} }); return [esc.ctx.location.hash, esc.brain.q]; };
      esc.brain.q = 'x';
      steps.push(press()[1]);
      esc.go('us:y');
      steps.push(press()[0]);
      esc.go('nucleo:epico:time');
      steps.push(press()[0]);
      check('US-151 T13: calculando não vira "0 estrelas", o vazio e o erro dizem o que houve, o pé avisa o que falta e o Esc volta um passo de cada vez',
        reading.includes('Lendo as notas e o grafo…') && !/0 estrelas|Estrelas/.test(reading) && empty.includes('Ainda não há nada para mostrar.') && same(broken.loads, ['cerebro'])
        && feet[0].includes('Sem grafo do graphify') && feet[1].includes('não pôde ser lido') && feet[2].includes('05/01 às 10:00') && feet[3].includes('Mostrando 1 de 100 itens de código')
        && !/Sem grafo|pôde|Mostrando|Código lido/.test(feet[4]) && same(steps, ['', '#/cerebro/nucleo:epico:time', '#/cerebro']), JSON.stringify([reading, empty, broken.loads, feet.map(x => x.slice(-90)), steps]));
    }

    // T14: same answer, one epic more ahead of the one on the sky
    {
      const app = skyApp({ reduced: true, answer: first() });
      const core = () => app.brain.model.cores[0].cor, spot = () => { const x = app.brain.model.byK.get('us:x'); return [x.x, x.y]; };
      const was = [core(), spot()];
      app.ctx.data.epicos = [{ chave: 'antes' }, { chave: 'time' }];
      app.view();
      check('US-151 T14: épico que entra na frente muda a cor do céu na hora, com a mesma marca, como no resto do painel',
        was[0] === rules.SKY.roxo && core() === rules.SKY.ceu && same(spot(), was[1]), JSON.stringify([was, core(), spot()]));
    }

    // T15: what rebuilds the layout
    {
      const app = skyApp({ reduced: true, answer: first() });
      const real = app.ctx.skyLayout;
      let layouts = 0;
      app.ctx.skyLayout = (...x) => { layouts++; return real(...x); };
      const type = (value) => app.brain.dom.search.on.input({ target: { value } });
      const alpha = (k) => app.brain.model.byK.get(k).o;
      type('y');
      const searched = [alpha('us:y'), alpha('us:x')];
      type('');
      app.brain.dom.filters[0].on.click();
      const filtered = [alpha('us:x'), alpha('fn:f')];
      app.brain.dom.filters[0].on.click();
      app.go('us:y');
      const sided = app.brain.model.byK.get('us:x').lado;
      type('fn');
      app.go(null);
      const cheap = layouts;
      app.answer(sky('2', AFTER, LINKS));
      const onData = layouts;
      app.brain.cv.getBoundingClientRect = () => ({ left: 0, top: 0, width: 900, height: 710 });
      app.brain.cv.clientWidth = 900;
      app.brainResize();
      check('US-151 T15: busca, filtro e seleção só miram de novo; o layout é refeito com dado ou tamanho novo, e só',
        cheap === 0 && onData === 1 && layouts === 2 && same(searched, [1, .1]) && same(filtered, [0, 1]) && sided === -1 && app.brain.W === 900,
        JSON.stringify([cheap, onData, layouts, searched, filtered, sided, app.brain.W]));
    }

    // T16: the scrollbar comes with the foot, after the sky was painted
    {
      const widths = [false, true].map(reduced => {
        const app = skyApp({ reduced, answer: first() });
        const width = () => app.page.items && app.page.items.pe ? 1243 : 1258;
        Object.defineProperty(app.brain.cv, 'clientWidth', { get: width });
        app.brain.cv.getBoundingClientRect = () => ({ left: 0, top: 0, width: width(), height: 710 });
        app.view();
        app.run(2);
        return app.brain.W;
      });
      check('US-151 T16: a barra de rolagem que aparece com o pé acerta a largura do céu, também com movimento reduzido', same(widths, [1243, 1243]), JSON.stringify(widths));
    }

    // T17: half an emoji
    {
      const source = fs.readFileSync(SCRIPT, 'utf8');
      const name = vm.runInNewContext(source.match(/^const cut = .*$/m)[0] + '\n' + source.match(/^const brainName = .*$/m)[0] + ';brainName', { scrub: (x) => x });
      const lone = /\p{Surrogate}/u;
      // cut at 200, and cut at 1000 with a long link that shrinks what is left
      const cuts = [name('a'.repeat(198) + '😀 sobra'), name('[t](' + 'u'.repeat(994) + ')😀 sobra')];
      const whole = name('ok 😀') === 'ok 😀';
      let seen = null;
      try {
        const odd = String.fromCharCode(0xd83d);
        const app = skyApp({ reduced: true, answer: sky('1', ['fn:a.js#x' + odd + ' codigo'], [], [['codigo', 'codigo']]) });
        const k = app.brain.model.stars[0].k;
        app.go(route(rules.brainHref(k)).key);
        seen = [!!app.brain.found.star, rules.brainHref('fn:a.js#y' + odd).endsWith('%EF%BF%BD'), decodeURIComponent(rules.brainHref('nota:😀').slice(10)) === 'nota:😀'];
      } catch (e) { seen = e.name; }
      check('US-151 T17: corte no meio de um emoji não deixa metade dele, e o endereço não lança com metade vinda do grafo',
        !cuts.some(x => lone.test(x)) && cuts[0].endsWith('…') && whole && same(seen, [true, true, true]), JSON.stringify([cuts.map(x => x.slice(-4)), whole, seen]));
    }

    // T18: the listeners of the page reach the screen
    {
      const calls = [];
      const spy = (name) => () => calls.push(name);
      const wire = (code, ctx) => {
        const on = {}, add = (name, fn) => { on[name] = fn; };
        const world = { window: { addEventListener: add, scrollY: 0 }, document: { addEventListener: add, hidden: false }, calm: { addEventListener: add }, closeDrawer: spy('gaveta'), render: spy('render'), route: { view: 'cerebro', key: null },
          brainResize: spy('resize'), brainStop: spy('stop'), brainWake: spy('wake'), brainEsc: spy('esc'), officeStop() {}, officeStart() {}, officeRedraw() {}, connect() {}, disconnect() {}, declutter() {}, office: {},
          setTimeout: (fn) => fn(), clearTimeout() {}, ...ctx };
        vm.runInNewContext(code, world);
        return { on, world };
      };
      const took = () => calls.splice(0).join();
      const moved = (to) => {
        const { on, world } = wire(piece("window.addEventListener('hashchange'", 'let scrollTimer'), { hash: '#/cerebro', location: { hash: '#/x' }, parseRoute: () => ({ view: to, key: 'k' }), leaveBrain: spy('leave'),
          leaveOffice() {}, ui: { scroll: {} }, persist() {}, main: { replaceChildren: spy('replace') }, arrive() {}, loadUs() {}, loadNeeds() {} });
        on.hashchange();
        return [took(), world.route.key];
      };
      const hashes = [moved('cerebro'), moved('inicio')];
      wire(piece('let resizeTimer = null;', 'calm.addEventListener'), {}).on.resize();
      const resized = took();
      const page = wire(piece("calm.addEventListener('change'", "document.querySelector('.pular')"), {});
      page.on.change();
      const calmed = took();
      page.world.document.hidden = true;
      page.on.visibilitychange();
      const hidden = took();
      page.world.document.hidden = false;
      page.on.visibilitychange();
      const shown = took();
      const keys = (open) => {
        const code = js.slice(js.lastIndexOf("document.addEventListener('keydown'", js.indexOf("if (e.key !== 'Escape') return;")), js.indexOf('// ---------- header and banners'));
        wire(code, { $: () => ({ hidden: !open }) }).on.keydown({ key: 'Escape', preventDefault() {} });
        return took();
      };
      const escaped = [keys(false), keys(true)];
      check('US-151 T18: trocar a seleção não desmonta a tela; redimensionar, movimento reduzido, aba oculta e Esc chegam ao Cérebro',
        same(hashes, [['gaveta,render', 'k'], ['leave,gaveta,replace,render', 'k']]) && resized === 'resize' && calmed === 'stop,wake' && hidden === 'stop' && shown === 'wake' && same(escaped, ['esc', 'gaveta']),
        JSON.stringify([hashes, resized, calmed, hidden, shown, escaped]));
    }

    // T19: the trail, spaced as in the prototype
    {
      const app = skyApp({ reduced: true, answer: first(), key: 'nucleo:epico:time' });
      const trail = () => app.texts(app.brain.dom.mig);
      const core = trail();
      app.go('us:y');
      check('US-151 T19: a trilha do núcleo é "Tudo ›nome", como no protótipo, e a da estrela leva o núcleo no meio',
        same(core, ['Tudo', '›time']) && same(trail(), ['Tudo', '›', 'time', '› us:y']), JSON.stringify([core, trail()]));
    }

    // a star with 30 neighbours on each side, more than any sky shows
    const crowd = () => sky('1', ['us:s time concluida', ...Array.from({ length: 30 }, (_, i) => 'us:' + i + ' time concluida'), ...Array.from({ length: 30 }, (_, i) => 'fn:' + i + ' codigo')],
      Array.from({ length: 30 }, (_, i) => [['us:' + i, 'us:s', 0], ['us:s', 'fn:' + i, 1]]).flat());

    // T20: the filter and the selected item
    {
      const app = skyApp({ reduced: true, key: 'us:y', answer: first() });
      app.brain.dom.filters[0].on.click();
      const of = (k) => { const x = app.brain.model.byK.get(k); return [x.o, x.lado]; };
      const seen = [of('us:y'), of('us:x'), of('fn:f')];
      check('US-151 T20: desligar o tipo do item selecionado tira só os vizinhos desse tipo; o selecionado segue desenhado',
        same(seen, [[1, 0], [0, 0], [1, 1]]), JSON.stringify(seen));
    }

    // T21: where the neighbours and the hints fall, against the places the CSS gives the trail and the legend
    {
      const trail = Number(css.match(/\.cz-mig\{position:absolute;left:18px;top:(\d+)px/)[1]), narrowTrail = Number(css.match(/\.cz-mig\{left:12px;top:(\d+)px/)[1]);
      const legend = Number(css.match(/\.cz-leg\{bottom:auto;top:(\d+)px/)[1]);
      const at = (inner, W, H) => {
        const app = skyApp({ reduced: true, key: 'us:s', answer: crowd() });
        app.ctx.window.innerWidth = inner;
        app.brain.cv.getBoundingClientRect = () => ({ left: 0, top: 0, width: W, height: H });
        app.brain.cv.clientWidth = W;
        app.brain.ctx.calls.texts.length = 0;
        app.brainResize();
        const { cam, model } = app.brain, y = (x) => (x.y - cam.y) * cam.k + H / 2 + 14;
        const beside = model.stars.filter(x => x.lado).map(y);
        const hints = app.brain.ctx.calls.texts.filter(t => /aponta/.test(t[0])).map(t => t[1]);
        return { inner, top: Math.round(Math.min(...beside)), bottom: Math.round(Math.max(...beside)), star: Math.round(y(model.byK.get('us:s'))), hint: Math.max(...hints), n: beside.length };
      };
      const narrow = [at(375, 355, 520), at(719, 699, 520), at(720, 616, 520), at(980, 862, 520)];
      const crossed = narrow.filter(v => !(v.top - 8 >= (v.inner > 719 ? trail : narrowTrail) + 26 && v.bottom + 8 <= v.hint - 6 && v.hint + 6 <= legend && v.n >= 16));
      const wide = [at(981, 863, 710), at(1366, 1258, 710)].map(v => [v.top, v.bottom, v.star]);
      check('US-151 T21: até 980 px os vizinhos ficam entre a trilha e o rodapé, e o rodapé acima da legenda; acima disso a vista é a do protótipo',
        crossed.length === 0 && same(wide, [[247, 519, 383], [162, 604, 383]]), JSON.stringify([crossed, wide]));
    }

    // T22: "Mostrar mais" and the search field
    {
      const app = skyApp({ reduced: true, key: 'us:s', answer: crowd() });
      const nodes = (node) => [node, ...(node.kids || []).filter(x => typeof x !== 'string').flatMap(nodes), ...Object.values(node.items || {}).flatMap(x => nodes(x.node))];
      const did = [];
      const links = Array.from({ length: 40 }, (_, i) => ({ focus: (o) => did.push(['foco', i, o.preventScroll]), scrollIntoView: (o) => did.push(['vista', i, o.block]) }));
      app.ctx.byKey = () => ({ querySelectorAll: () => links });
      nodes(app.brain.dom.pnl).find(x => x.attrs && x.attrs.class === 'cz-est cz-mais').on.click();
      const search = app.brain.dom.search.attrs;
      check('US-151 T22: "Mostrar mais" não deixa o navegador ancorar a rolagem, põe o foco e a vista no primeiro item novo, e o campo de busca tem id e name',
        /\.cz-pnl\{[^}]*overflow-anchor:none/.test(css) && same(did, [['foco', 14, true], ['vista', 14, 'nearest']]) && !!search.id && !!search.name, JSON.stringify([did, search.id, search.name]));
    }

    // T23: the drawing wakes
    {
      const app = skyApp({ answer: first() });
      const woke = [];
      const after = (change) => { app.run(300); const still = app.frames.size; change(); woke.push(still + '>' + app.frames.size); };
      after(() => app.go('nucleo:epico:time'));
      after(() => app.go(null));
      after(() => app.brain.dom.search.on.input({ target: { value: 'y' } }));
      after(() => app.brain.dom.search.on.input({ target: { value: '' } }));
      after(() => app.brain.dom.filters[0].on.click());
      after(() => app.go('us:y'));
      check('US-151 T23: com o céu parado, toda troca de seleção, de busca ou de filtro acorda o desenho', same(woke, Array(6).fill('0>1')), woke.join());
    }
  } finally {
    if (s) await stop(s);
    cleanup(a);
  }
}

// ── US-159. Claude Code names the memory folder with every non-alphanumeric of the path as '-'; marvin used to turn only
// : \ / . The expected names here are LITERAL, not a copy of the function. Links are removed only as links.
{
  const src = fs.readFileSync(SCRIPT, 'utf8').replace(/\r\n/g, '\n');
  const dirName = vm.runInNewContext(src.slice(src.indexOf('const claudeDirName ='), src.indexOf('// Claude Code takes the real destination')) + 'claudeDirName');
  const named = [['C:\\t\\a.b c_d+e@f(1)', 'C--t-a-b-c-d-e-f-1-'], ['C:\\t\\a\u00e7\u00e3o\u65e5', 'C--t-a--o-'], ['C:\\t\\x\u{1F600}y', 'C--t-x--y'], ['C:\\t\\cafe\u0301', 'C--t-cafe-']];
  check('US-159: ponto, espaço, _, acento, CJK, emoji (2) e acento decomposto viram um - por unidade UTF-16',
    named.every(([p, n]) => dirName(p) === n), JSON.stringify(named.map(([p]) => dirName(p))));
  const long = dirName('C:\\t\\' + 'x'.repeat(120) + '.y\\' + 'z'.repeat(100));
  check('US-159: acima de 200, corta e junta o hash do caminho original', long === 'C--t-' + 'x'.repeat(120) + '-y-' + 'z'.repeat(72) + '-ergr24', long);

  const isLink = (p) => { try { return fs.lstatSync(p).isSymbolicLink(); } catch { return false; } };
  const gone = (p) => { try { fs.lstatSync(p); return false; } catch { return true; } };
  const to = (p) => { try { return fs.realpathSync.native(p); } catch { return ''; } };
  const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
  const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
  const link = (target, at) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.symlinkSync(target, at, 'junction'); };
  const unlink = (p) => { try { fs.unlinkSync(p); } catch { fs.rmdirSync(p); } };
  // every entry under a folder, with its bytes or its link target; links are not followed
  const tree = (dir, rel = '') => {
    let entries = []; try { entries = fs.readdirSync(path.join(dir, rel), { withFileTypes: true }); } catch {}
    return JSON.stringify(entries.map(e => {
      const r = path.join(rel, e.name), p = path.join(dir, r);
      return e.isSymbolicLink() ? [r, '->', fs.readlinkSync(p)] : e.isDirectory() ? [r, tree(dir, r)] : [r, fs.readFileSync(p).toString('base64')];
    }).sort());
  };
  // a project the two rules name differently, with a vault and one note in it
  const proj159 = (name, dir = 'a.b') => {
    const x = arena(name, dir);
    x.dest = path.join(x.proj, '.marvin', 'Memoria');
    x.mem = memoryPath(x.lar, x.proj); x.old = oldMemoryPath(x.lar, x.proj);
    put(path.join(x.dest, 'MEMORY.md'), 'REPO\n');
    return x;
  };
  const wired = (x) => isLink(x.mem) && to(x.mem) === to(x.dest);
  const note = (x, n) => read(path.join(x.dest, n));
  const session = (x, cwd) => put(path.join(path.dirname(x.mem), 'viz.jsonl'), JSON.stringify({ type: 'user', cwd, message: { content: 'oi' } }) + NLQ);

  // ── mount
  {
    const x = arena('us159-monta', 'a.b c_d a\u00e7\u00e3o');
    const r = run(x, '--no-git');
    let folders = []; try { folders = fs.readdirSync(path.join(x.lar, '.claude', 'projects')); } catch {}
    check('US-159: monta só na pasta que o Claude Code lê, nada na de nome antigo',
      r.status === 0 && folders.length === 1 && folders[0].endsWith('-lar-a-b-c-d-a--o'), r.status + ' ' + folders.join(' | '));
    const mem = memoryPath(x.lar, x.proj);
    try { fs.writeFileSync(path.join(mem, 'pela-certa.md'), '# x\n'); } catch {}
    check('US-159: nota escrita pela pasta certa chega ao repositório, e o --check sai 0',
      isLink(mem) && fs.existsSync(path.join(x.proj, '.marvin', 'Memoria', 'pela-certa.md')) && run(x, '--check').status === 0);
    check('US-159: o CLAUDE.md gerado cita a pasta certa e o passo 10 não reclama na 2ª rodada',
      (read(path.join(x.proj, 'CLAUDE.md')) || '').includes(folders[0] + '/memory') && !/old folder name/.test(run(x, '--no-git').stdout));
    cleanup(x);
  }
  // ── a path with none of those characters keeps the name it had
  {
    const x = arena('us159-simples');
    run(x, '--no-git');
    const plain = !/[^a-zA-Z0-9:\\/-]/.test(x.proj);
    const expected = path.basename(path.dirname(plain ? oldMemoryPath(x.lar, x.proj) : memoryPath(x.lar, x.proj)));
    check('US-159: caminho só com letras, números e - mantém a pasta e o texto de antes',
      (read(path.join(x.proj, 'CLAUDE.md')) || '').includes('~/.claude/projects/' + expected + '/memory'));
    cleanup(x);
  }
  // ── opened through a link
  {
    const x = arena('us159-link', 'real.dir');
    const via = path.join(x.lar, 'link.dir');
    link(x.proj, via);
    const y = { ...x, proj: via };
    const r = run(y, '--no-git');
    check('US-159: aberto por junction, monta na pasta do destino real e o --check sai 0',
      r.status === 0 && isLink(memoryPath(x.lar, x.proj)) && run(y, '--check').status === 0, r.stdout.slice(-400));
    const mem = memoryPath(x.lar, x.proj);
    if (isLink(mem)) { unlink(mem); link(path.join(x.proj, '.marvin', 'Memoria'), mem); }
    check('US-159: link gravado com o caminho real, projeto aberto pelo atalho: é o mesmo destino',
      run(y, '--check').status === 0 && /already inverted/.test(run(y, '--no-git').stdout));
    unlink(via);
    cleanup(x);
  }

  // ── cases 1 to 4: the old link reaches this repository
  const ours = {
    1: () => {},
    2: (x) => fs.mkdirSync(x.mem, { recursive: true }),
    3: (x) => { put(path.join(x.mem, 'nota.md'), 'N\n'); put(path.join(x.mem, 'sub', 'x.txt'), 'X\n'); },
    4: (x) => link(x.dest, x.mem),
  };
  for (const [n, setup] of Object.entries(ours)) {
    const x = proj159('us159-caso' + n);
    link(x.dest, x.old); setup(x);
    const r = run(x, '--no-git');
    check(`US-159 caso ${n}: fica ligada na certa e o link antigo sai, com a pasta vazia dele`,
      r.status === 0 && wired(x) && gone(path.dirname(x.old)) && note(x, 'MEMORY.md') === 'REPO\n'
      && (n !== '3' || note(x, 'nota.md') === 'N\n' && note(x, path.join('sub', 'x.txt')) === 'X\n'), r.stdout.slice(-700) + r.stderr.slice(0, 300));
    const before = tree(x.base);
    run(x, '--no-git');
    check(`US-159 caso ${n}: a segunda rodada não muda um byte`, tree(x.base) === before);
    cleanup(x);
  }

  // ── same name, other bytes: keep both
  for (const [label, dir] of [['caso 3', 'a.b a\u00e7\u00e3o'], ['caminho simples', 'projeto']]) {
    const x = proj159('us159-conflito', dir);
    if (x.old !== x.mem) link(x.dest, x.old);
    for (const [name, repo, profile] of [['n.md', 'R\n', 'P\n'], ['m.md', 'R\n', 'P\n'], ['igual.md', 'I\n', 'I\n']]) {
      put(path.join(x.dest, name), repo); put(path.join(x.mem, name), profile);
    }
    put(path.join(x.dest, 'n.perfil.md'), 'OUTRA\n'); put(path.join(x.dest, 'm.perfil.md'), 'P\n');
    put(path.join(x.mem, 'MEMORY.md'), 'PERFIL\n');
    const r = run(x, '--no-git');
    check(`US-159 (${label}): a nota do repositório não é sobrescrita e a do perfil vira .perfil`,
      r.status === 0 && wired(x) && note(x, 'MEMORY.md') === 'REPO\n' && note(x, 'MEMORY.perfil.md') === 'PERFIL\n' && note(x, 'n.md') === 'R\n', r.stdout.slice(-700) + r.stderr.slice(0, 300));
    check(`US-159 (${label}): .perfil ocupado vira -2, variante igual não repete, e o marvin diz quais são`,
      note(x, 'n.perfil.md') === 'OUTRA\n' && note(x, 'n.perfil-2.md') === 'P\n' && note(x, 'm.perfil-2.md') === null && note(x, 'igual.perfil.md') === null
      && /kept as MEMORY\.perfil\.md/.test(r.stdout) && /kept as n\.perfil-2\.md/.test(r.stdout) && !/igual/.test(r.stdout), r.stdout.slice(-900));
    cleanup(x);
  }

  // ── nothing is removed before the copy is checked
  {
    const x = proj159('us159-parcial');
    link(x.dest, x.old); put(path.join(x.mem, 'nota.md'), 'N\n'); put(path.join(x.mem, 'MEMORY.md'), 'PERFIL\n');
    const preload = path.join(x.base, 'preload-cp.mjs');
    fs.writeFileSync(preload, ["import fs from 'node:fs';", "import path from 'node:path';", 'const copy = fs.copyFileSync, rename = fs.renameSync;',
      "const skipped = (p) => path.basename(String(p)).replace('.marvin-tmp', '') === 'nota.md';",
      'fs.copyFileSync = (a, b, m) => skipped(b) ? undefined : copy(a, b, m);',
      'fs.renameSync = (a, b) => skipped(b) ? undefined : rename(a, b);', ''].join(NLQ));
    const before = tree(x.mem);
    const r = run({ ...x, nodeArgs: ['--import', pathToFileURL(preload).href] }, '--no-git');
    check('US-159: cópia parcial no caso 3 sai 1, com a origem e o link antigo intactos',
      r.status === 1 && /ABORTED/.test(r.stdout + r.stderr) && !isLink(x.mem) && tree(x.mem) === before && isLink(x.old), r.status + ' ' + (r.stdout + r.stderr).slice(-500));
    const outside = path.join(x.base, 'fora');
    put(path.join(outside, 'alheio.md'), 'A\n'); link(outside, path.join(x.mem, 'atalho'));
    const r2 = run(x, '--no-git');
    check('US-159: atalho dentro da memória do perfil aborta, sem segui-lo nem apagar nada',
      r2.status === 1 && /ABORTED/.test(r2.stdout + r2.stderr) && read(path.join(outside, 'alheio.md')) === 'A\n' && isLink(path.join(x.mem, 'atalho'))
      && !fs.existsSync(path.join(x.dest, 'atalho')), r2.status + ' ' + (r2.stdout + r2.stderr).slice(-500));
    if (isLink(path.join(x.mem, 'atalho'))) unlink(path.join(x.mem, 'atalho'));
    cleanup(x);
  }

  // ── cases 5 to 10: what is not ours stays byte for byte
  {
    const x = proj159('us159-caso5');
    put(path.join(x.old, 'MEMORY.md'), 'VELHA\n');
    const before = tree(path.dirname(x.old));
    const r = run(x, '--no-git');
    check('US-159 caso 5: pasta real no nome antigo não é tocada; monta a certa e avisa o caminho',
      r.status === 0 && wired(x) && tree(path.dirname(x.old)) === before && note(x, 'MEMORY.md') === 'REPO\n' && r.stdout.includes(x.old), r.stdout.slice(-700));
    cleanup(x);
  }
  {
    const x = proj159('us159-caso6');
    const other = path.join(x.base, 'outro');
    put(path.join(other, 'o.md'), 'O\n'); link(other, x.old);
    const r = run(x, '--no-git');
    check('US-159 caso 6: link antigo para outro lugar fica, com aviso',
      r.status === 0 && wired(x) && isLink(x.old) && to(x.old) === to(other) && read(path.join(other, 'o.md')) === 'O\n' && /links elsewhere/.test(r.stdout), r.stdout.slice(-700));
    cleanup(x);
  }
  for (const [label, inVault] of [['dentro', true], ['fora', false]]) {
    const x = proj159('us159-caso7');
    link(path.join(inVault ? path.join(x.proj, '.marvin') : x.base, '08_Memoria'), x.old);
    const r = run(x, '--no-git');
    check(`US-159 caso 7: link antigo morto que apontava para ${label} da base ${inVault ? 'sai' : 'fica'}`,
      r.status === 0 && wired(x) && (inVault ? gone(x.old) : isLink(x.old)), r.stdout.slice(-500));
    cleanup(x);
  }
  {
    const x = proj159('us159-caso8');
    const other = path.join(x.base, 'outro');
    put(path.join(other, 'o.md'), 'O\n'); link(other, x.mem); link(x.dest, x.old);
    const r = run(x, '--no-git');
    check('US-159 caso 8: a pasta certa ligada a outro lugar fica como está, e o link antigo também',
      r.status === 0 && to(x.mem) === to(other) && to(x.old) === to(x.dest) && read(path.join(other, 'o.md')) === 'O\n' && /points elsewhere/.test(r.stdout), r.stdout.slice(-700));
    unlink(x.mem);
    cleanup(x);
  }
  {
    const x = proj159('us159-caso10');
    const neighbor = path.join(x.lar, 'a-b');
    fs.mkdirSync(neighbor);
    link(x.dest, x.old); put(path.join(x.mem, 'vizinho.md'), 'V\n'); session(x, neighbor);
    const before = tree(path.dirname(x.mem));
    const r = run(x, '--no-git');
    check('US-159 caso 10: pasta com registro de outro projeto vivo não é copiada nem apagada, e sai 1',
      r.status === 1 && tree(path.dirname(x.mem)) === before && note(x, 'vizinho.md') === null && isLink(x.old) && /another project/.test(r.stdout + r.stderr), r.status + ' ' + r.stdout.slice(-700));
    const c = run(x, '--check');
    check('US-159 caso 10: o --check sai 1, cita o outro projeto e não muda nada',
      c.status === 1 && c.stdout.includes(neighbor) && tree(path.dirname(x.mem)) === before, c.stdout.slice(-700));
    fs.rmSync(path.join(x.mem, 'vizinho.md')); fs.rmdirSync(x.mem);
    check('US-159 caso 10: sem a pasta memory, também não cria o link', run(x, '--no-git').status === 1 && gone(x.mem));
    cleanup(x);
  }
  {
    const x = proj159('us159-renomeada');
    put(path.join(x.mem, 'minha.md'), 'M\n'); session(x, path.join(x.lar, 'nome-que-sumiu'));
    const r = run(x, '--no-git');
    check('US-159: registro com cwd que não existe mais é pasta renomeada: migra',
      r.status === 0 && wired(x) && note(x, 'minha.md') === 'M\n' && fs.existsSync(path.join(path.dirname(x.mem), 'viz.jsonl')), r.status + ' ' + r.stdout.slice(-500));
    cleanup(x);
  }

  // ── --dry-run and --check on cases 1, 3 and 4: nothing changes
  for (const [n, code] of [['1', 1], ['3', 1], ['4', 0]]) {
    const x = proj159('us159-modos' + n);
    link(x.dest, x.old); ours[n](x);
    if (n === '3') put(path.join(x.mem, 'MEMORY.md'), 'PERFIL\n');
    const before = tree(x.base);
    const c = run(x, '--check');
    check(`US-159 caso ${n}: --check sai ${code}, manda rodar marvin e não escreve`,
      c.status === code && /run marvin/.test(c.stdout) && tree(x.base) === before, c.status + ' ' + c.stdout.slice(-600));
    const d = run(x, '--dry-run', '--no-git');
    check(`US-159 caso ${n}: --dry-run anuncia a remoção do link antigo (e a cópia) sem mudar nada`,
      d.status === 0 && d.stdout.includes('remove link   ' + x.old) && tree(x.base) === before
      && (n !== '3' || /copy [^\n]*MEMORY\.perfil\.md/.test(d.stdout) && /REMOVE /.test(d.stdout) && /junction +/.test(d.stdout)), d.stdout.slice(-900));
    if (n === '1') {
      const h = run(x, '--status', '--curto');
      check('US-159: o gancho de abertura avisa quem está ligado no nome antigo', h.status === 0 && /DESLIGADA/.test(h.stdout), h.stdout.slice(-300));
    }
    cleanup(x);
  }

  // ── cost: both folders, each turn once, the neighbor's sessions out
  {
    const x = proj159('us159-custo');
    const rec = (id, cwd) => JSON.stringify({ type: 'assistant', timestamp: '2026-09-11T10:00:00Z', sessionId: id.split('_')[0], ...(cwd ? { cwd } : {}),
      message: { id, model: 'claude-sonnet-5', usage: { input_tokens: 5, output_tokens: 10 } } }) + NLQ;
    const now = path.dirname(x.mem), before = path.dirname(x.old), neighbor = path.join(x.lar, 'a-b');
    fs.mkdirSync(neighbor);
    put(path.join(now, 's1.jsonl'), rec('s1_a', x.proj) + rec('s1_b', x.proj));
    put(path.join(before, 's1.jsonl'), rec('s1_a', x.proj));
    put(path.join(before, 's0.jsonl'), rec('s0_a', x.proj));
    link(x.dest, x.old);
    const r = run(x, '--status');
    check('US-159: o custo soma as duas pastas e não conta um turno duas vezes', /3 model turns/.test(r.stdout), r.stdout.slice(-700));
    run(x, '--no-git');
    check('US-159 caso 11: os registros .jsonl ficam onde estão, nas duas pastas',
      wired(x) && gone(x.old) && fs.existsSync(path.join(before, 's0.jsonl')) && fs.existsSync(path.join(before, 's1.jsonl')) && fs.existsSync(path.join(now, 's1.jsonl')));
    put(path.join(now, 'v.jsonl'), rec('v_a', neighbor));
    put(path.join(now, 'v', 'subagents', 'agent-1.jsonl'), rec('v_b', x.proj));
    put(path.join(now, 'n.jsonl'), rec('n_a'));
    put(path.join(now, 'g.jsonl'), rec('g_a', path.join(x.lar, 'sumiu')));
    const r2 = run(x, '--status');
    check('US-159: a sessão de outro projeto e os ajudantes dela ficam fora; sem cwd ou com cwd que sumiu, conta', /5 model turns/.test(r2.stdout), r2.stdout.slice(-700));
    cleanup(x);
  }

  // ── step 10: only who still cites the old folder is told
  {
    const x = proj159('us159-updates');
    const claude = path.join(x.proj, 'CLAUDE.md');
    const says = (name) => { fs.writeFileSync(claude, '# p\n\n`~/.claude/projects/' + name + '/memory`\n'); return /CLAUDE\.md — missing the memory path/.test(run(x, '--no-git').stdout); };
    const told = [path.basename(path.dirname(x.old)), path.basename(path.dirname(x.mem)), '<raiz-com-hifens>'].map(says);
    check('US-159: passo 10 avisa quem cita a pasta antiga; com o nome novo ou um marcador, cala', JSON.stringify(told) === '[true,false,false]', JSON.stringify(told));
    cleanup(x);
  }

  const output = (r) => r.status + ' ' + (r.stdout + r.stderr).slice(-700);
  const noTrace = (r) => !/\n\s+at /.test(r.stdout + r.stderr);
  const names = (dir) => { try { return fs.readdirSync(dir).sort(); } catch { return []; } };
  const preloaded = (x, lines) => {
    const file = path.join(x.base, 'preload.mjs');
    fs.writeFileSync(file, ["import fs from 'node:fs';", ...lines, ''].join(NLQ));
    return { ...x, nodeArgs: ['--import', pathToFileURL(file).href] };
  };
  // a project with its own note, and a profile memory with a new note, a subfolder and a conflicting one
  const filled = (x) => {
    put(path.join(x.mem, 'nova.md'), 'N\n'); put(path.join(x.mem, 'sub', 'x.md'), 'X\n'); put(path.join(x.mem, 'MEMORY.md'), 'PERFIL\n');
  };
  const arrived = (x) => wired(x) && note(x, 'nova.md') === 'N\n' && note(x, path.join('sub', 'x.md')) === 'X\n' && note(x, 'MEMORY.md') === 'REPO\n' && note(x, 'MEMORY.perfil.md') === 'PERFIL\n';

  // ── non-ASCII on the way: the native cpSync of Node 22 on Windows wrote into a garbled sibling, or died in silence
  for (const [label, dir] of [['acento', 'a.b a\u00e7\u00e3o'], ['CJK e emoji', 'a.b \u65e5\u{1F600}']]) {
    const x = proj159('us159-copia', dir);
    link(x.dest, x.old); filled(x);
    const r = run(x, '--no-git');
    check(`US-159 (${label} no projeto): o caso 3 leva nota nova e subpasta, e nenhuma pasta irmã nasce`,
      r.status === 0 && arrived(x) && names(x.base).join() === 'lar' && names(x.lar).every(n => n === '.claude' || n === dir), output(r) + ' | ' + names(x.lar).join());
    cleanup(x);
  }
  {
    const x = proj159('us159-home', 'projeto');
    x.lar = path.join(x.base, 'Jo\u00e3o'); fs.mkdirSync(x.lar);
    x.mem = memoryPath(x.lar, x.proj); x.old = oldMemoryPath(x.lar, x.proj);
    filled(x);
    const r = run(x, '--no-git');
    check('US-159 (acento no HOME, projeto simples): migra as notas, e nenhuma pasta irmã nasce',
      r.status === 0 && arrived(x) && names(x.base).join() === ['Jo\u00e3o', 'lar'].sort().join(), output(r) + ' | ' + names(x.base).join());
    cleanup(x);
  }
  {
    const x = equipped(arena('us159-ecc', 'a.b a\u00e7\u00e3o'), { 'skills/minha/SKILL.md': 'S\n', 'skills/minha/ref/a.md': 'A\n' }, false);
    run(x, '--no-git');
    const r = run(x, '--ecc', 'minha');
    const skill = path.join(x.proj, '.claude', 'skills', 'minha');
    check('US-159: `--ecc` copia a skill para projeto com acento, sem pasta irmã',
      r.status === 0 && read(path.join(skill, 'SKILL.md')) === 'S\n' && read(path.join(skill, 'ref', 'a.md')) === 'A\n' && names(x.lar).every(n => n === '.claude' || n === 'a.b a\u00e7\u00e3o'), output(r) + ' | ' + names(x.lar).join());
    cleanup(x);
  }

  // ── a folder on one side and a file on the other, both ways, refused before copying (the dry run too)
  for (const [label, inProfile, inRepo, entry] of [['pasta sobre arquivo', 'x/n.md', 'x', 'x'], ['arquivo sobre pasta', 'y.md', 'y.md/n.md', 'y.md']]) {
    const x = proj159('us159-tipo');
    put(path.join(x.mem, inProfile), 'P\n'); put(path.join(x.mem, 'antes.md'), 'A\n'); put(path.join(x.dest, inRepo), 'R\n');
    const before = tree(x.mem);
    const d = run(x, '--dry-run', '--no-git'), r = run(x, '--no-git');
    check(`US-159 (${label}): aborta antes de copiar, citando a entrada, também no --dry-run`,
      [d, r].every(o => o.status === 1 && o.stdout.includes('on the other: ' + entry) && noTrace(o)) && tree(x.mem) === before && note(x, inRepo) === 'R\n' && note(x, 'antes.md') === null && !isLink(x.mem), output(d) + ' || ' + output(r));
    cleanup(x);
  }

  // ── the repository must not reach back into the profile
  for (const whole of [false, true]) {
    const x = proj159('us159-volta');
    const at = whole ? x.dest : path.join(x.dest, 'sub');
    if (whole) { fs.rmSync(path.join(x.dest, 'MEMORY.md')); fs.rmdirSync(x.dest); fs.mkdirSync(x.mem, { recursive: true }); }
    else put(path.join(x.mem, 'sub', 'unica.md'), 'U\n');
    link(whole ? x.mem : path.join(x.mem, 'sub'), at);
    const before = tree(path.dirname(x.mem));
    const d = run(x, '--dry-run', '--no-git'), r = run(x, '--no-git');
    check(`US-159: ${whole ? 'a memória do repositório inteira' : 'uma subpasta do repositório'} que é link para a do perfil aborta sem apagar`,
      [d, r].every(o => o.status === 1 && /link into the profile memory/.test(o.stdout)) && !isLink(x.mem) && tree(path.dirname(x.mem)) === before, output(r));
    if (isLink(at)) unlink(at);
    cleanup(x);
  }
  {
    const x = proj159('us159-volta-arquivo');
    put(path.join(x.mem, 'unica.md'), 'U\n'); put(path.join(x.mem, 'n.md'), 'P\n'); put(path.join(x.dest, 'n.md'), 'R\n');
    let linked = false;
    try { fs.symlinkSync(path.join(x.mem, 'unica.md'), path.join(x.dest, 'unica.md'), 'file'); linked = true; } catch {}
    if (linked) {
      const before = tree(x.mem);
      const r = run(x, '--no-git');
      check('US-159: nota do repositório que é symlink para a do perfil não conta como copiada', r.status === 1 && !isLink(x.mem) && tree(x.mem) === before, output(r));
      unlink(path.join(x.dest, 'unica.md'));
      fs.symlinkSync(path.join(x.mem, 'n.md'), path.join(x.dest, 'n.perfil.md'), 'file');
      const r2 = run(x, '--no-git');
      check('US-159: nem a variante .perfil que é symlink para a do perfil', r2.status === 1 && !isLink(x.mem) && read(path.join(x.mem, 'n.md')) === 'P\n', output(r2));
      unlink(path.join(x.dest, 'n.perfil.md'));
    } else { console.log('  - US-159 nota como symlink pulado: sem permissão para criar symlink de arquivo (2 checks)'); skipped += 2; }
    cleanup(x);
  }

  // ── failures of the file system end in a message, not in a stack trace
  {
    const x = proj159('us159-erro-variante');
    put(path.join(x.mem, 'n.md'), 'P\n'); put(path.join(x.dest, 'n.md'), 'R\n');
    const before = tree(x.mem);
    const r = run(preloaded(x, ['const copy = fs.copyFileSync;',
      "fs.copyFileSync = (a, b, m) => { if (String(b).includes('.perfil.md')) throw new Error('ENOSPC simulado'); return copy(a, b, m); };"]), '--no-git');
    check('US-159: falha ao gravar a variante aborta citando o arquivo, sem stack trace',
      r.status === 1 && /ABORTED/.test(r.stdout) && /n\.md: ENOSPC simulado/.test(r.stdout) && noTrace(r) && tree(x.mem) === before, output(r));
    cleanup(x);
  }
  {
    const x = proj159('us159-erro-remover');
    put(path.join(x.mem, 'nova.md'), 'N\n');
    const r = run(preloaded(x, ['const move = fs.renameSync;',
      "fs.renameSync = (a, b) => { if (String(a).endsWith('memory')) throw Object.assign(new Error('EBUSY simulado'), { code: 'EBUSY' }); return move(a, b); };"]), '--no-git');
    check('US-159: pasta do perfil presa sai 1, diz que as notas já estão no repositório e que é para fechar e rodar de novo',
      r.status === 1 && /already in [^\n]*Memoria/.test(r.stdout) && /run marvin again/.test(r.stdout) && noTrace(r) && note(x, 'nova.md') === 'N\n' && read(path.join(x.mem, 'nova.md')) === 'N\n', output(r));
    cleanup(x);
  }

  // ── US-160: the profile memory cannot be read: the abort message, at the first walk and at the final check
  for (const [label, nth] of [['na primeira leitura', 1], ['na conferência final', 3]]) {
    const x = proj159('us160-ilegivel');
    filled(x);
    const before = tree(x.mem);
    const r = run(preloaded(x, ['const list = fs.readdirSync; let seen = 0;',
      "fs.readdirSync = (p, o) => { if (/memory[\\\\/]sub$/.test(String(p)) && ++seen === " + nth + ") throw Object.assign(new Error('EPERM simulado'), { code: 'EPERM' }); return list(p, o); };"]), '--no-git');
    check(`US-160: pasta ilegível do perfil (${label}) aborta com mensagem, sem stack trace e sem apagar`,
      r.status === 1 && /ABORTED/.test(r.stdout) && /EPERM simulado/.test(r.stdout) && noTrace(r) && !isLink(x.mem) && tree(x.mem) === before, output(r));
    cleanup(x);
  }
  // ── US-160: only a folder is "a taken name"; a file that cannot be read stops the migration
  for (const [label, armed] of [['ao comparar', true], ['na conferência', false]]) {
    const x = proj159('us160-preso');
    put(path.join(x.mem, 'n.md'), 'P\n'); put(path.join(x.dest, 'n.md'), 'R\n');
    const before = tree(x.mem);
    const r = run(preloaded(x, ['const read = fs.readFileSync, copy = fs.copyFileSync; let armed = ' + armed + ';',
      "fs.copyFileSync = (a, b, m) => { if (String(b).includes('n.perfil.md')) armed = true; return copy(a, b, m); };",
      "fs.readFileSync = (p, o) => { if (armed && /Memoria[\\\\/]n\\.md$/.test(String(p))) throw Object.assign(new Error('EBUSY simulado'), { code: 'EBUSY' }); return read(p, o); };"]), '--no-git');
    check(`US-160: nota do repositório que não se consegue ler (${label}) aborta citando o arquivo`,
      r.status === 1 && /ABORTED/.test(r.stdout) && /cannot read n\.md: EBUSY simulado/.test(r.stdout) && noTrace(r) && !isLink(x.mem) && tree(x.mem) === before && (!armed || note(x, 'n.perfil.md') === null), output(r));
    cleanup(x);
  }
  // ── US-160: a copy cut halfway never carries the real name, and the next run finishes it
  const cut = ["const copy = fs.copyFileSync;",
    "fs.copyFileSync = (a, b, m) => { if (String(b).includes(process.env.CUT)) { fs.writeFileSync(b, fs.readFileSync(a).subarray(0, 1)); process.exit(9); } return copy(a, b, m); };"];
  const leftovers = (x) => names(x.dest).filter(n => /\.marvin-tmp(-\d+)?$/.test(n));
  for (const [label, name, at, text] of [['nota', 'nova.md', 'nova.md', 'completa\n'], ['variante .perfil', '.perfil.md', 'n.perfil.md', 'P\n']]) {
    const x = proj159('us160-corte');
    put(path.join(x.mem, 'nova.md'), 'completa\n'); put(path.join(x.mem, 'n.md'), 'P\n'); put(path.join(x.dest, 'n.md'), 'R\n');
    const stopped = run({ ...preloaded(x, cut), env: { CUT: name } }, '--no-git');
    const half = note(x, at), left = leftovers(x).join();
    const r = run(x, '--no-git');
    check(`US-160: cópia de ${label} interrompida não deixa arquivo cortado com o nome verdadeiro, e a rodada seguinte completa e limpa a sobra`,
      stopped.status === 9 && half === null && left === at + '.marvin-tmp' && r.status === 0 && wired(x) && note(x, at) === text && !leftovers(x).length && note(x, 'n.perfil-2.md') === null && note(x, 'nova.perfil.md') === null,
      stopped.status + ' ' + JSON.stringify([half, left, names(x.dest)]) + output(r));
    cleanup(x);
  }
  {
    const x = proj159('us160-nome');
    const mine = { 'nova.md': 'N\n', 'velha.md.marvin-tmp': 'cortad', 'par.md': 'paragrafo inteiro\n', 'par.md.marvin-tmp': 'parag' };
    for (const [n, t] of Object.entries(mine)) put(path.join(x.mem, n), t);
    const d = run(x, '--dry-run', '--no-git'), r = run(x, '--no-git');
    check('US-160: arquivo do perfil com nome de temporário é copiado como os outros, aparece no --dry-run e é avisado no fim',
      d.status === 0 && ['velha.md.marvin-tmp', 'par.md.marvin-tmp'].every(n => d.stdout.includes(n)) && r.status === 0 && wired(x) && Object.entries(mine).every(([n, t]) => note(x, n) === t)
      && /named like a temporary copy, not removed: [^\n]*velha\.md\.marvin-tmp/.test(r.stdout), output(d) + ' || ' + output(r) + names(x.dest).join());
    cleanup(x);
  }
  {
    const x = proj159('us160-alheio');
    put(path.join(x.mem, 'nova.md'), 'N\n'); put(path.join(x.dest, 'nova.md.marvin-tmp'), 'NOTA MINHA\n'); put(path.join(x.dest, 'nova.md.marvin-tmp-2', 'x.md'), 'X\n');
    const r = run(x, '--no-git');
    check('US-160: temporário que não é o começo da origem, ou é pasta, fica intacto e a cópia usa o próximo nome',
      r.status === 0 && wired(x) && note(x, 'nova.md') === 'N\n' && note(x, 'nova.md.marvin-tmp') === 'NOTA MINHA\n' && note(x, path.join('nova.md.marvin-tmp-2', 'x.md')) === 'X\n' && leftovers(x).length === 2, output(r) + names(x.dest).join());
    const before = tree(x.base), again = run(x, '--no-git'), c = run(x, '--check');
    check('US-160: o que sobrou com nome de temporário é avisado na rodada seguinte e no --check, que sai 0, sem apagar',
      again.status === 0 && c.status === 0 && [again, c].every(o => /named like a temporary copy, not removed: [^\n]*nova\.md\.marvin-tmp /.test(o.stdout)) && tree(x.base) === before, output(again) + ' || ' + output(c));
    cleanup(x);
  }
  {
    const x = proj159('us160-limite');
    put(path.join(x.mem, 'nova.md'), 'N\n');
    const taken = Array.from({ length: 9 }, (_, i) => 'nova.md.marvin-tmp' + (i ? '-' + (i + 1) : ''));
    for (const n of taken) put(path.join(x.dest, n), 'X\n');
    const before = tree(x.mem);
    const d = run(x, '--dry-run', '--no-git'), r = run(x, '--no-git');
    check('US-160: sem nome temporário livre a migração aborta, sem apagar nada, também no --dry-run', [d, r].every(o => o.status === 1 && /no free temporary name/.test(o.stdout) && noTrace(o)) && tree(x.mem) === before && taken.every(n => note(x, n) === 'X\n') && note(x, 'nova.md') === null, output(r));
    cleanup(x);
  }
  // ── US-160: publishing never goes over a file that got there first; a disk without hard links still migrates
  {
    const x = proj159('us160-vaga');
    put(path.join(x.mem, 'nova.md'), 'N\n');
    const before = tree(x.mem);
    const r = run(preloaded(x, ['const hard = fs.linkSync, move = fs.renameSync;',
      "const sneak = (b) => { if (String(b).endsWith('nova.md')) fs.writeFileSync(b, 'de outro\\n'); };",
      'fs.linkSync = (a, b) => { sneak(b); return hard(a, b); };', 'fs.renameSync = (a, b) => { sneak(b); return move(a, b); };']), '--no-git');
    check('US-160: nota que chega entre a cópia e a publicação não é escrita por cima', r.status === 1 && /ABORTED/.test(r.stdout) && note(x, 'nova.md') === 'de outro\n' && !leftovers(x).length && tree(x.mem) === before, output(r));
    cleanup(x);
  }
  for (const arrives of [false, true]) {
    const x = proj159('us160-semlink');
    put(path.join(x.mem, 'nova.md'), 'N\n');
    const before = tree(x.mem);
    const r = run(preloaded(x, ['const copy = fs.copyFileSync;',
      "fs.linkSync = () => { throw Object.assign(new Error('EISDIR simulado'), { code: 'EISDIR' }); };",
      "fs.copyFileSync = (a, b, m) => { if (" + arrives + " && String(b).includes('nova.md')) fs.writeFileSync(String(b).replace('.marvin-tmp', ''), 'de outro\\n'); return copy(a, b, m); };"]), '--no-git');
    check(`US-160: em disco sem link físico ${arrives ? 'a nota que já chegou ao destino continua inteira' : 'a migração copia, confere e não deixa sobra'}`,
      !leftovers(x).length && (arrives ? r.status === 1 && note(x, 'nova.md') === 'de outro\n' && tree(x.mem) === before : r.status === 0 && wired(x) && note(x, 'nova.md') === 'N\n'), output(r));
    cleanup(x);
  }
  // ── US-160: the empty folder is removed only if it is still empty
  {
    const x = proj159('us160-vazia');
    fs.mkdirSync(x.mem, { recursive: true });
    const r = run(preloaded(x, ['const rm = fs.rmSync, rmdir = fs.rmdirSync;',
      "let wrote = false;", "const late = (p) => { if (!wrote && (wrote = true) && /[\\\\/]memory$/.test(String(p))) fs.writeFileSync(String(p) + '/tarde.md', 'T\\n'); };",
      'fs.rmSync = (p, o) => { late(p); return rm(p, o); };', 'fs.rmdirSync = (p, o) => { late(p); return rmdir(p, o); };']), '--no-git');
    const kept = read(path.join(x.mem, 'tarde.md')), again = run(x, '--no-git');
    check('US-160: nota que nasce na pasta vazia antes da remoção não é apagada, e a rodada seguinte a leva',
      r.status === 1 && kept === 'T\n' && noTrace(r) && again.status === 0 && wired(x) && note(x, 'tarde.md') === 'T\n', output(r) + ' || ' + output(again));
    cleanup(x);
  }
  {
    const x = proj159('us160-chegou');
    put(path.join(x.mem, 'nova.md'), 'N\n');
    const before = tree(x.mem);
    const r = run(preloaded(x, ['const copy = fs.copyFileSync;',
      "fs.copyFileSync = (a, b, m) => { if (String(b).includes('nova.md')) fs.writeFileSync(String(b).replace('.marvin-tmp', ''), 'de outro\\n'); return copy(a, b, m); };"]), '--no-git');
    check('US-160: nota que aparece no destino durante a cópia não é escrita por cima', r.status === 1 && /ABORTED/.test(r.stdout) && note(x, 'nova.md') === 'de outro\n' && !leftovers(x).length && tree(x.mem) === before, output(r));
    cleanup(x);
  }
  // ── US-160: a dead link in the repository under the name of a profile entry, refused by the dry run too
  {
    const x = proj159('us160-morto');
    put(path.join(x.mem, 'sub', 'n.md'), 'N\n');
    const gonner = path.join(x.base, 'some'); fs.mkdirSync(gonner); link(gonner, path.join(x.dest, 'sub')); fs.rmdirSync(gonner);
    const before = tree(x.mem);
    const d = run(x, '--dry-run', '--no-git'), r = run(x, '--no-git');
    check('US-160: link morto no repositório com o nome de uma entrada do perfil é recusado, também no --dry-run',
      [d, r].every(o => o.status === 1 && /a dead link in the repository: [^\n]*sub/.test(o.stdout) && noTrace(o)) && !isLink(x.mem) && tree(x.mem) === before, output(d) + ' || ' + output(r));
    unlink(path.join(x.dest, 'sub'));
    cleanup(x);
  }
  // ── US-159: the profile folder is renamed aside, checked there and only then removed
  const asides = (x) => names(path.dirname(x.mem)).filter(n => n.startsWith('memory-saindo'));
  {
    const x = proj159('us159-duas');
    for (const n of ['a', 'b', 'c']) put(path.join(x.mem, n + '.md'), n + '\n');
    // the other run happens whole in the middle of this one's removal, which lists and then removes by path
    const r = run(preloaded(x, ["import path from 'node:path';", "import { spawnSync } from 'node:child_process';",
      'const rm = fs.rmSync; let done = false;',
      'fs.rmSync = (p, o) => {',
      '  if (!done && /[\\\\/]memory(-saindo[-\\d]*)?$/.test(String(p))) {',
      '    done = true;',
      '    const listed = fs.readdirSync(p).sort();',
      '    fs.unlinkSync(path.join(String(p), listed[0]));',
      "    spawnSync(process.execPath, [process.argv[1], '--no-git'], { stdio: 'ignore', timeout: 90000 });",
      '    for (const n of listed.slice(1)) rm(path.join(String(p), n), { force: true });',
      '  }',
      '  return rm(p, o);',
      '};']), '--no-git');
    check('US-159: outra rodada no meio da remoção não leva nota do repositório, e as duas terminam ligadas',
      r.status === 0 && wired(x) && ['a', 'b', 'c'].every(n => note(x, n + '.md') === n + '\n') && !asides(x).length, output(r) + ' ' + names(x.dest).join());
    cleanup(x);
  }
  {
    const x = proj159('us159-tarde');
    put(path.join(x.mem, 'nova.md'), 'N\n');
    const r = run(preloaded(x, ['let done = false;',
      "const late = (p) => { if (done || !/[\\\\/]memory$/.test(String(p))) return; done = true; fs.writeFileSync(p + '/tarde.md', 'T\\n'); fs.writeFileSync(p + '/nova.md', 'DEPOIS\\n'); };",
      'const rm = fs.rmSync, move = fs.renameSync;',
      'fs.rmSync = (p, o) => { late(p); return rm(p, o); };', 'fs.renameSync = (a, b) => { late(a); return move(a, b); };']), '--no-git');
    check('US-159: nota nascida ou mudada depois da conferência chega ao repositório antes de a pasta sair',
      r.status === 0 && wired(x) && note(x, 'tarde.md') === 'T\n' && note(x, 'nova.md') === 'N\n' && note(x, 'nova.perfil.md') === 'DEPOIS\n' && !asides(x).length, output(r) + ' ' + names(x.dest).join());
    cleanup(x);
  }
  {
    const x = proj159('us159-difere');
    put(path.join(x.mem, 'nova.md'), 'N\n');
    const r = run(preloaded(x, ['const copy = fs.copyFileSync, move = fs.renameSync;',
      "fs.renameSync = (a, b) => { move(a, b); if (String(b).includes('memory-saindo')) fs.writeFileSync(b + '/tarde.md', 'T\\n'); };",
      "fs.copyFileSync = (a, b, m) => String(a).includes('memory-saindo') ? fs.writeFileSync(b, 'ruim') : copy(a, b, m);"]), '--no-git');
    const aside = path.join(path.dirname(x.mem), asides(x)[0] || 'memory-saindo');
    const kept = read(path.join(aside, 'nova.md')) === 'N\n' && read(path.join(aside, 'tarde.md')) === 'T\n' && !isLink(x.mem);
    const again = run(x, '--no-git');
    check('US-159: se a segunda conferência não fecha, a migração aborta sem apagar e diz onde a pasta ficou; a rodada seguinte completa',
      r.status === 1 && /missing at the destination: tarde\.md/.test(r.stdout) && /the profile folder is at [^\n]*memory-saindo/.test(r.stdout) && noTrace(r) && kept
      && again.status === 0 && wired(x) && !asides(x).length && names(x.dest).some(n => n.startsWith('tarde') && note(x, n) === 'T\n'), output(r) + ' || ' + output(again));
    cleanup(x);
  }
  {
    const x = proj159('us159-queda');
    put(path.join(x.mem, 'nova.md'), 'N\n');
    const stopped = run(preloaded(x, ['const rm = fs.rmSync;',
      "fs.rmSync = (p, o) => { if (String(p).includes('memory-saindo')) process.exit(9); return rm(p, o); };"]), '--no-git');
    const left = asides(x).join(), before = tree(x.base), c = run(x, '--check'), untouched = tree(x.base) === before;
    put(path.join(x.mem, 'depois.md'), 'D\n');   // Claude Code made a new memory folder meanwhile
    const r = run(x, '--no-git');
    check('US-159: queda entre o rename e a remoção: o --check acusa, e a rodada seguinte trata a pasta renomeada e a nova',
      stopped.status === 9 && /^memory-saindo-\d+$/.test(left) && c.status !== 0 && /a migration stopped halfway[^\n]*memory-saindo/.test(c.stdout) && untouched
      && r.status === 0 && wired(x) && note(x, 'nova.md') === 'N\n' && note(x, 'depois.md') === 'D\n' && !asides(x).length, output(c) + ' || ' + output(r));
    cleanup(x);
  }
  {
    const x = proj159('us159-ligada');
    put(path.join(x.mem + '-saindo', 'velha.md'), 'V\n'); link(x.dest, x.mem);
    const c = run(x, '--check');
    check('US-159: o --check manda rodar o marvin e não diz NOT wired quando só falta a sobra',
      c.status === 1 && /a migration stopped halfway, run marvin to finish it/.test(c.stdout) && !/NOT wired/.test(c.stdout), output(c));
    const r = run(x, '--no-git');
    check('US-159: com a memória já ligada, a pasta renomeada que sobrou entra no repositório e sai',
      r.status === 0 && wired(x) && note(x, 'velha.md') === 'V\n' && !asides(x).length, output(r));
    cleanup(x);
  }
  for (const [label, elsewhere, records] of [['ligada em outro lugar', true, false], ['gravando sessão de outro projeto', false, true], ['já ligada e gravando sessão de outro projeto', 'aqui', true]]) {
    const x = proj159('us159-alheia');
    put(path.join(x.mem + '-saindo', 'velha.md'), 'V\n');
    const other = path.join(x.base, 'outro'); fs.mkdirSync(other);
    if (elsewhere) link(elsewhere === 'aqui' ? x.dest : other, x.mem);
    if (records) session(x, other);
    const c = run(x, '--check'), r = run(x, '--no-git');
    check(`US-159: pasta renomeada numa pasta do Claude Code ${label} fica onde está, com aviso`,
      /a migration stopped halfway, left alone, compare by hand: [^\n]*memory-saindo/.test(r.stdout) && c.status === 1 && /left alone, compare by hand[^\n]*memory-saindo/.test(c.stdout) && !/run marvin to finish it/.test(c.stdout) && read(path.join(x.mem + '-saindo', 'velha.md')) === 'V\n' && note(x, 'velha.md') === null, output(r));
    if (elsewhere) unlink(x.mem);
    cleanup(x);
  }
  {
    // three runs: C has checked and is about to rename, A is halfway through removing, B runs whole; then C renames what is
    // now B's junction, and A goes on removing by path
    const x = proj159('us159-tres');
    for (const n of ['a', 'b', 'c']) put(path.join(x.mem, n + '.md'), n + '\n');
    const bar = path.join(x.base, 'bar'); fs.mkdirSync(bar);
    const parked = preloaded(x, ["import path from 'node:path';",
      'const bar = process.env.BAR, id = process.env.ID;',
      'const park = (point) => {',
      "  fs.writeFileSync(bar + '/' + id + '.' + point, '');",
      "  for (const t = Date.now(); !fs.existsSync(bar + '/' + id + '.' + point + '.go') && Date.now() - t < 60000;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);",
      '};',
      'const rm = fs.rmSync, move = fs.renameSync; let done = false;',
      "fs.renameSync = (a, b) => { const out = id === 'C' && !done && /[\\\\/]memory$/.test(String(a)); if (out) { done = true; park('preren'); } move(a, b); if (out) park('posren'); };",
      'fs.rmSync = (p, o) => {',
      "  if (id === 'A' && !done && /[\\\\/]memory-saindo[-\\d]*$/.test(String(p))) {",
      '    done = true;',
      '    const listed = fs.readdirSync(p).sort();',
      '    fs.unlinkSync(path.join(String(p), listed[0]));',
      "    park('midrm');",
      '    for (const n of listed.slice(1)) rm(path.join(String(p), n), { force: true });',
      '  }',
      '  return rm(p, o);',
      '};']);
    const start = (id) => new Promise(resolve => {
      const child = spawn(process.execPath, [...parked.nodeArgs, SCRIPT, '--no-git'],
        { cwd: x.proj, stdio: ['ignore', 'pipe', 'pipe'], env: { ...hermeticEnv(), HOME: x.lar, USERPROFILE: x.lar, ...pathWith(NO_GRAPHIFY), BAR: bar, ID: id } });
      let stdout = '', stderr = ''; child.stdout.on('data', d => stdout += d); child.stderr.on('data', d => stderr += d);
      const timer = setTimeout(() => child.kill(), 120000);
      child.on('close', status => { clearTimeout(timer); resolve({ status, stdout, stderr }); });
    });
    const reached = async (file) => { for (const t = Date.now(); !fs.existsSync(path.join(bar, file)) && Date.now() - t < 60000;) await new Promise(r => setTimeout(r, 10)); return fs.existsSync(path.join(bar, file)); };
    const release = (file) => fs.writeFileSync(path.join(bar, file + '.go'), '');
    const third = start('C'), cParked = await reached('C.preren');
    const first = start('A'), aParked = await reached('A.midrm');
    const b = run(x, '--no-git');
    release('C.preren'); const moved = await reached('C.posren');
    release('A.midrm'); const a = await first; release('C.posren'); const c = await third;
    check('US-159: três rodadas juntas, uma movendo a junction da outra, não apagam nota do repositório',
      cParked && aParked && moved && b.status === 0 && a.status === 0 && c.status === 1 && /became a link while marvin ran/.test(c.stdout) && noTrace(c)
      && wired(x) && ['a', 'b', 'c'].every(n => note(x, n + '.md') === n + '\n') && !asides(x).length, output(a) + ' || ' + output(b) + ' || ' + output(c) + names(x.dest).join());
    cleanup(x);
  }
  {
    // what got moved is a link and it cannot be put back: only the link goes
    const x = proj159('us159-volta');
    put(path.join(x.mem, 'nova.md'), 'N\n');
    const r = run({ ...preloaded(x, ['const move = fs.renameSync; let done = false;',
      'fs.renameSync = (a, b) => {',
      "  if (String(b).includes('memory-saindo') && !done) { done = true; move(a, a + '-outra'); fs.symlinkSync(process.env.DEST, a, 'junction'); return move(a, b); }",
      "  if (String(a).includes('memory-saindo')) throw Object.assign(new Error('EPERM simulado'), { code: 'EPERM' });",
      '  return move(a, b);',
      '};']), env: { DEST: x.dest } }, '--no-git');
    check('US-159: se a volta de uma junction movida falha, sai só o link, com a mensagem normal e sem stack trace',
      r.status === 1 && /became a link while marvin ran/.test(r.stdout) && noTrace(r) && !asides(x).length && note(x, 'nova.md') === 'N\n' && note(x, 'MEMORY.md') === 'REPO\n', output(r) + ' ' + names(path.dirname(x.mem)).join());
    cleanup(x);
  }
  {
    const x = proj159('us159-link');
    link(x.dest, x.mem); link(x.dest, x.mem + '-saindo');
    const c = run(x, '--check');
    check('US-159: o --check avisa de um link com o nome de pasta movida, sem mudar o código de saída',
      c.status === 0 && /a link under the name of a moved folder, left alone: [^\n]*memory-saindo/.test(c.stdout) && isLink(x.mem + '-saindo'), output(c));
    unlink(x.mem + '-saindo');
    cleanup(x);
  }
  {
    const x = proj159('us160-plano');
    put(path.join(x.mem, 'nova.md'), 'N\n'); put(path.join(x.dest, 'nova.md.marvin-tmp'), 'N');
    const before = tree(x.base), d = run(x, '--dry-run', '--no-git');
    check('US-160: o --dry-run mostra a sobra que seria removida, o rename e a remoção, sem escrever nada',
      d.status === 0 && /remove file +[^\n]*nova\.md\.marvin-tmp/.test(d.stdout) && !/not removed/.test(d.stdout) && /rename +[^\n]*memory-saindo/.test(d.stdout)
      && /REMOVE +[^\n]*memory-saindo/.test(d.stdout) && tree(x.base) === before, output(d));
    cleanup(x);
  }
  // ── US-160: names close to 255: the temporary name is cut, never refused
  {
    const x = proj159('us160-longo');
    const [y, z, c] = ['y'.repeat(247), 'z'.repeat(247), 'ç'.repeat(124)].map(n => n + '.md');
    put(path.join(x.mem, y), 'Y\n'); put(path.join(x.mem, z), 'Z\n'); put(path.join(x.mem, c), 'C\n'); put(path.join(x.dest, y), 'R\n');
    const half = run({ ...preloaded(x, cut), env: { CUT: 'zzzz' } }, '--no-git');
    const r = run(preloaded(x, ["import path from 'node:path';", 'const hard = fs.linkSync;',
      "fs.linkSync = (a, b) => { console.log('TMP ' + Buffer.byteLength(path.basename(String(a)))); return hard(a, b); };"]), '--no-git');
    const sizes = [...r.stdout.matchAll(/^TMP (\d+)$/gm)].map(m => +m[1]);
    check('US-160: nome perto de 255 migra, com a variante, a sobra cortada reconhecida e o temporário dentro de 255 bytes',
      half.status === 9 && r.status === 0 && wired(x) && note(x, z) === 'Z\n' && note(x, c) === 'C\n' && note(x, y) === 'R\n'
      && names(x.dest).some(n => n.endsWith('.perfil.md') && note(x, n) === 'Y\n') && !leftovers(x).length && sizes.length >= 3 && sizes.every(s => s <= 255),
      half.status + ' ' + sizes.join() + output(r));
    cleanup(x);
  }
  // ── US-160: the ECC catalog with a folder link inside a skill: the content arrives; a failed copy names the folder
  for (const fails of [false, true]) {
    const x = equipped(arena('us160-ecc'), { 'skills/minha/SKILL.md': 'S\n' }, false);
    const catalog = path.join(x.lar, '.claude', 'plugins', 'marketplaces', 'ecc');
    put(path.join(catalog, 'refs', 'a.md'), 'A\n'); link(path.join(catalog, 'refs'), path.join(catalog, 'skills', 'minha', 'lk'));
    run(x, '--no-git');
    const skill = path.join(x.proj, '.claude', 'skills', 'minha');
    const r = run(fails ? preloaded(x, ['const copy = fs.copyFileSync;',
      "fs.copyFileSync = (a, b, m) => { if (String(b).includes('a.md')) throw new Error('ENOSPC simulado'); return copy(a, b, m); };"]) : x, '--ecc', 'minha');
    if (fails) check('US-160: cópia do --ecc que falha diz qual pasta ficou incompleta e sai 1, sem stack trace',
      r.status === 1 && /\.claude\/skills\/minha\/ is INCOMPLETE[^\n]*ENOSPC simulado/.test(r.stdout + r.stderr) && !/← ecc/.test(r.stdout) && noTrace(r), output(r));
    else check('US-160: link de pasta dentro da skill do catálogo chega como conteúdo, não como link',
      r.status === 0 && !isLink(path.join(skill, 'lk')) && read(path.join(skill, 'lk', 'a.md')) === 'A\n' && read(path.join(skill, 'SKILL.md')) === 'S\n', output(r));
    unlink(path.join(catalog, 'skills', 'minha', 'lk'));
    if (isLink(path.join(skill, 'lk'))) unlink(path.join(skill, 'lk'));
    cleanup(x);
  }

  // ── US-160: a link to nothing in the catalog is named and skipped, by the dry run too
  {
    const x = equipped(arena('us160-ecc-morto'), { 'skills/minha/SKILL.md': 'S\n' }, false);
    const catalog = path.join(x.lar, '.claude', 'plugins', 'marketplaces', 'ecc');
    const gonner = path.join(catalog, 'some'); fs.mkdirSync(gonner); link(gonner, path.join(catalog, 'skills', 'minha', 'lk')); fs.rmdirSync(gonner);
    run(x, '--no-git');
    const skill = path.join(x.proj, '.claude', 'skills', 'minha');
    const d = run(x, '--ecc', 'minha', '--dry-run'), dry = fs.existsSync(skill), r = run(x, '--ecc', 'minha');
    check('US-160: link morto no catálogo é pulado com o nome e a skill é copiada; o --dry-run diz o mesmo',
      !dry && [d, r].every(o => o.status === 0 && /link to nothing, not copied: [^\n]*lk/.test(o.stdout)) && read(path.join(skill, 'SKILL.md')) === 'S\n' && !names(skill).includes('lk'), output(d) + ' || ' + output(r));
    unlink(path.join(catalog, 'skills', 'minha', 'lk'));
    cleanup(x);
  }

  // ── every link made points at the real folder, not through the link the project was opened by
  {
    const x = arena('us159-repont', 'real.dir');
    const via = path.join(x.lar, 'link.dir'), other = path.join(x.lar, 'outro');
    fs.mkdirSync(path.join(other, '.marvin', 'Memoria'), { recursive: true });
    link(x.proj, via);
    const mem = memoryPath(x.lar, x.proj), mine = path.join(x.proj, '.marvin', 'Memoria');
    const lands = (name) => {
      unlink(via); link(other, via);
      try { fs.writeFileSync(path.join(mem, name), 'x'); } catch {}
      const ok = fs.existsSync(path.join(mine, name));
      unlink(via); link(x.proj, via);
      return ok;
    };
    run({ ...x, proj: via }, '--no-git');
    const born = lands('a.md');
    unlink(mem); link(path.join(x.base, 'sumiu'), mem);
    run({ ...x, proj: via }, '--no-git');
    check('US-159: projeto aberto por link e o link reapontado: a ligação (nova ou refeita) continua no projeto real',
      born && lands('b.md'), String(born) + ' ' + (isLink(mem) ? fs.readlinkSync(mem) : 'sem link'));
    unlink(via);
    cleanup(x);
  }
  {
    const x = proj159('us159-pelo-antigo');
    link(x.dest, x.old); link(x.old, x.mem);
    const r = run(x, '--no-git');
    check('US-159: a ligação certa feita ATRAVÉS da antiga é refeita quando a antiga sai', r.status === 0 && wired(x) && gone(x.old), output(r));
    cleanup(x);
  }
  {
    const x = proj159('us159-mesma-pasta');
    link(x.dest, x.old); link(path.dirname(x.old), path.dirname(x.mem));
    const r = run(x, '--no-git');
    check('US-159: os dois nomes chegando à mesma pasta não removem a própria ligação', r.status === 0 && wired(x) && isLink(x.old), output(r));
    unlink(path.dirname(x.mem));
    cleanup(x);
  }

  // ── a folder inside the project is not a neighbor
  {
    const x = proj159('us159-dentro');
    const sub = path.join(x.proj, 'pacote'), wt = path.join(x.proj, '.claude', 'worktrees', 'w');
    fs.mkdirSync(sub); fs.mkdirSync(wt, { recursive: true });
    const rec = (id, cwd) => JSON.stringify({ type: 'assistant', cwd, timestamp: '2026-09-11T10:00:00Z', sessionId: id, message: { id, model: 'claude-sonnet-5', usage: { input_tokens: 5, output_tokens: 10 } } }) + NLQ;
    put(path.join(x.mem, 'nova.md'), 'N\n'); put(path.join(path.dirname(x.mem), 's.jsonl'), rec('s1', sub));
    put(path.join(path.dirname(x.mem), 'orfa', 'subagents', 'agent-1.jsonl'), rec('a1', wt));
    const r = run(x, '--no-git');
    check('US-159: primeiro cwd numa subpasta do projeto não é vizinho: monta e sai 0', r.status === 0 && wired(x) && note(x, 'nova.md') === 'N\n', output(r));
    const s = run(x, '--status');
    check('US-159: a sessão da subpasta e o ajudante da worktree interna entram no custo', /2 model turns/.test(s.stdout), output(s));
    cleanup(x);
  }

  // ── a first record bigger than 1 MB, and one that names no folder at all
  {
    const x = proj159('us159-grande');
    const neighbor = path.join(x.lar, 'a-b');
    fs.mkdirSync(neighbor); put(path.join(x.mem, 'v.md'), 'V\n');
    put(path.join(path.dirname(x.mem), 'g.jsonl'), JSON.stringify({ type: 'user', message: { content: 'i'.repeat(1.5 * (1 << 20)) }, cwd: neighbor }) + NLQ);
    const r = run(x, '--no-git');
    check('US-159: registro de vizinho com a primeira linha maior que 1 MB: recusa', r.status === 1 && !isLink(x.mem) && note(x, 'v.md') === null && r.stdout.includes(neighbor), output(r));
    put(path.join(path.dirname(x.mem), 'g.jsonl'), JSON.stringify({ type: 'summary', summary: 'x' }) + NLQ);
    const r2 = run(x, '--no-git');
    check('US-159: registro sem cwd legível é avisado e não impede', r2.status === 0 && wired(x) && /1 session record\(s\)[^\n]*no readable folder/.test(r2.stdout), output(r2));
    cleanup(x);
  }

  // ── the old folder with something that is not a note
  {
    const x = proj159('us159-anexo');
    put(path.join(x.old, 'anexos', 'foto.png'), 'F');
    const r = run(x, '--no-git'), c = run(x, '--check');
    check('US-159: pasta antiga real sem .md no primeiro nível é avisada pelo marvin e pelo --check',
      r.status === 0 && r.stdout.includes(x.old) && c.status === 0 && c.stdout.includes(x.old), output(r) + ' || ' + output(c));
    cleanup(x);
  }

  // ── the panel's cost follows the same rule as --status
  {
    const x = proj159('us159-painel');
    const rec = (id, cwd) => JSON.stringify({ type: 'assistant', cwd, timestamp: new Date().toISOString(), sessionId: id, message: { id, model: 'claude-sonnet-5', usage: { input_tokens: 5, output_tokens: 10 } } }) + NLQ;
    const neighbor = path.join(x.lar, 'a-b'), sub = path.join(x.proj, 'pacote');
    fs.mkdirSync(neighbor); fs.mkdirSync(sub);
    for (const [id, cwd] of [['aqui', x.proj], ['sub', sub], ['sumiu', path.join(x.lar, 'sumiu')], ['semcwd', undefined], ['vizinho', neighbor]])
      put(path.join(path.dirname(x.mem), id + '.jsonl'), rec(id, cwd));
    const status = run(x, '--status').stdout;
    const server = spawn(process.execPath, [SCRIPT, '--painel', '--porta=0'], { cwd: x.proj, env: { ...hermeticEnv(), HOME: x.lar, USERPROFILE: x.lar, ...pathWith(NO_GRAPHIFY) } });
    let out = '', costs = null;
    server.stdout.on('data', d => { out += d; }); server.stderr.on('data', d => { out += d; });
    for (const end = Date.now() + 90000; Date.now() < end && !(costs && costs.situacao !== 'calculando'); await new Promise(r => setTimeout(r, 100))) {
      const port = (out.match(/marvin painel: http:\/\/[^:]+:(\d+)\//) || [])[1];
      if (port) costs = await new Promise(done => http.get('http://127.0.0.1:' + port + '/api/custos', (res) => {
        let body = ''; res.on('data', d => { body += d; }); res.on('end', () => { try { done(JSON.parse(body)); } catch { done(null); } });
      }).on('error', () => done(null)));
    }
    server.kill();
    const panel = ((costs && costs.linhas) || []).reduce((t, l) => t + l.turnos, 0);
    check('US-159: /api/custos conta o mesmo que o --status: pasta sumida, subpasta e sem cwd entram, o vizinho não',
      /4 model turns/.test(status) && panel === 4, panel + ' | ' + status.slice(-500) + out.slice(-300));
    await new Promise(r => server.exitCode !== null || server.signalCode !== null ? r() : server.on('close', r));
    cleanup(x);
  }
}

// ── LAST. The number of checks claimed in the READMEs matches the real one.
//
// It has drifted THREE times in this repository: 26 when there were 28, 48 when there
// were 73, 73 when there were 87. It is a derived number written by hand in a durable
// file — the disease this whole project fights, happening in its own documentation.
// Remembering did not work; the ruler does.
//
// Runs last on purpose: only here is `passou + falhou` the suite total. The `+ 2` counts
// this block's two assertions, which have not run yet. `pulados` is included because the
// number in the README is the whole suite's — on CI 9f skips (no graphify) and the total cannot drop.
{
  const total = passed + failed + skipped + 2;
  const targets = [['README.md', /([0-9]+) checks, no dependencies/],
                 ['README.pt-BR.md', /([0-9]+) verificações, zero dependência/]];
  for (const [file, re] of targets) {
    let m = null;
    try { m = fs.readFileSync(path.join(HERE, file), 'utf8').match(re); } catch {}
    check(file + ' afirma o número real de verificações',
          m !== null && Number(m[1]) === total,
          'diz ' + (m ? m[1] : '(não achou a frase)') + ', são ' + total);
  }
}
// ═══════════════════════════════════════════════════════════════════════
// US-88: all green and inside a git repo => write the "tests passed" mark the commit lock reads.
// A failure to write must never break the test.
if (failed === 0) {
  try {
    const gd = spawnSync('git', ['rev-parse', '--git-dir'], { cwd: HERE, encoding: 'utf8' });
    if (gd.status === 0) {
      const h = crypto.createHash('sha1');
      for (const f of ['marvin.mjs', 'teste.mjs', 'package.json']) h.update(fs.readFileSync(path.join(HERE, f)));
      fs.writeFileSync(path.resolve(HERE, gd.stdout.trim(), 'marvin-teste-passou'), h.digest('hex'));
    }
  } catch {}
}
console.log('\n' + (failed === 0
  ? green(`${passed} passaram`)
  : red(`${failed} falharam`) + `, ${passed} passaram`) + '\n');
process.exit(failed === 0 ? 0 : 1);
