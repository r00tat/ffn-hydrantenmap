/**
 * Creates a git worktree under .worktrees/ that is ready for local development.
 *
 * A plain `git worktree add` only contains tracked files. Everything the dev
 * server needs but git ignores is missing: `.env.local`, the HTTPS
 * certificates for `npm run dev:https`, service account files and
 * `node_modules/`. This script creates the worktree and copies those files
 * from the main checkout.
 *
 * Usage:
 *   npm run worktree -- <branch> [--base <ref>] [--no-install]
 *
 * The branch is created from --base (default: origin/main) unless it already
 * exists locally or on origin; then it is checked out as is. Run on an
 * existing worktree folder, the script only copies missing local files.
 * See CLAUDE.md, "Git Worktrees".
 */
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

/**
 * Gitignored files and folders copied from the main checkout, relative to the
 * repository root. Missing entries are skipped.
 */
export const LOCAL_FILES = [
  '.env.local',
  '.env',
  '.envrc',
  '.firebaserc',
  'certificates', // localhost.pem / localhost-key.pem for `npm run dev:https`
  'config/service_account.json',
  'config/service_account_firebase_sdk.json',
  'capacitor/android/local.properties', // Android SDK path for Gradle
  'capacitor/ios/App/App/GoogleService-Info.plist', // Firebase configuration of the iOS app
];

export const WORKTREES_DIR = '.worktrees';

/** Folder name of a branch's worktree: `fix/123-x` → `fix-123-x`. */
export function worktreeFolderName(branch) {
  return branch.replaceAll('/', '-');
}

function run(cmd, args, cwd, { inherit = false } = {}) {
  return spawnSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    stdio: inherit ? 'inherit' : 'pipe',
  });
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** The main working tree, also when called from inside a worktree. */
function mainCheckout() {
  const result = run('git', ['worktree', 'list', '--porcelain'], process.cwd());
  if (result.status !== 0) fail(result.stderr.trim() || 'git worktree list failed');
  const first = result.stdout.split('\n')[0];
  if (!first.startsWith('worktree ')) fail(`Unexpected output of git worktree list: ${first}`);
  return first.slice('worktree '.length);
}

function refExists(root, ref) {
  return run('git', ['show-ref', '--verify', '--quiet', ref], root).status === 0;
}

function addWorktree(root, branch, target, base) {
  run('git', ['fetch', '--quiet', 'origin'], root);
  let args;
  if (refExists(root, `refs/heads/${branch}`)) {
    console.log(`Using existing local branch ${branch}`);
    args = ['worktree', 'add', target, branch];
  } else if (refExists(root, `refs/remotes/origin/${branch}`)) {
    console.log(`Tracking existing remote branch origin/${branch}`);
    args = ['worktree', 'add', '--track', '-b', branch, target, `origin/${branch}`];
  } else {
    console.log(`Creating branch ${branch} from ${base}`);
    args = ['worktree', 'add', '--no-track', '-b', branch, target, base];
  }
  const result = run('git', args, root);
  if (result.status !== 0) fail(result.stderr.trim() || 'git worktree add failed');
}

function copyLocalFiles(root, target) {
  console.log('Copying local files from the main checkout:');
  for (const rel of LOCAL_FILES) {
    const src = join(root, rel);
    const dst = join(target, rel);
    if (!existsSync(src)) continue;
    if (existsSync(dst)) {
      console.log(`  skip   ${rel} (already present)`);
      continue;
    }
    mkdirSync(dirname(dst), { recursive: true });
    cpSync(src, dst, { recursive: true, preserveTimestamps: true });
    console.log(`  copied ${rel}`);
  }
}

function allowDirenv(target) {
  if (!existsSync(join(target, '.envrc'))) return;
  if (run('direnv', ['allow', target], target).status === 0) {
    console.log('  direnv allow');
  }
}

function installDependencies(target) {
  console.log('Installing dependencies (npm install --ignore-scripts) ...');
  const result = run('npm', ['install', '--ignore-scripts'], target, { inherit: true });
  if (result.status !== 0) fail('npm install failed');
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      base: { type: 'string', default: 'origin/main' },
      'no-install': { type: 'boolean', default: false },
    },
  });
  const [branch] = positionals;
  if (!branch || positionals.length > 1) {
    fail('Usage: npm run worktree -- <branch> [--base <ref>] [--no-install]');
  }

  const root = mainCheckout();
  const target = join(root, WORKTREES_DIR, worktreeFolderName(branch));

  if (existsSync(target)) {
    console.log(`Worktree folder ${target} exists, only copying missing local files`);
  } else {
    addWorktree(root, branch, target, values.base);
  }
  copyLocalFiles(root, target);
  allowDirenv(target);
  if (!values['no-install']) installDependencies(target);

  console.log(`\nWorktree ready: ${target}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
