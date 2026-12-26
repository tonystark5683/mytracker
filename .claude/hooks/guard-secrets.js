// PreToolUse hook for Bash: blocks `git commit` / `git push` when staged
// files contain secrets. Exit code 2 blocks the command and shows the reason
// to Claude. Any other problem exits 0 so normal work is never blocked by a bug here.
const { execFileSync } = require('child_process');

const BAD_NAMES = [
  /(^|\/)\.env(\..+)?$/i,                 // .env, .env.local ... (but see allow list)
  /\.(p8|p12|pem|key|mobileprovision)$/i,
  /(^|\/)credentials[^/]*\.json$/i,
];
const ALLOW_NAMES = [/(^|\/)\.env\.example$/i];
const BAD_CONTENT = [
  { re: /mongodb(\+srv)?:\/\/[^\s:@/"'<>]+:[^\s@/"'<>]+@/i, what: 'a MongoDB connection string with a password' },
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, what: 'a private key' },
  { re: /\bsk_(live|test)_[A-Za-z0-9]{16,}/, what: 'a secret API key' },
];

function git(args) {
  return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}

let input = '';
process.stdin.on('data', (d) => (input += d));
process.stdin.on('end', () => {
  try {
    const cmd = (JSON.parse(input).tool_input || {}).command || '';
    if (!/\bgit\b[^|;&]*\b(commit|push)\b/.test(cmd)) process.exit(0);

    // For `git commit -a` / `--all`, tracked changes are staged by git itself; check them too.
    const all = /\bcommit\b[^|;&]*\s(-[a-zA-Z]*a[a-zA-Z]*|--all)\b/.test(cmd);
    const range = /\bpush\b/.test(cmd) ? null : all ? ['diff', 'HEAD'] : ['diff', '--cached'];
    const files = range
      ? git([...range, '--name-only', '--diff-filter=ACMR']).split('\n').filter(Boolean)
      : git(['ls-files']).split('\n').filter(Boolean);

    const problems = [];
    for (const f of files) {
      if (ALLOW_NAMES.some((r) => r.test(f))) continue;
      if (BAD_NAMES.some((r) => r.test(f))) problems.push(`${f} looks like a secrets file`);
    }
    const diff = range ? git([...range, '-U0', '--no-color']) : '';
    for (const { re, what } of BAD_CONTENT) {
      if (diff.split('\n').some((l) => l.startsWith('+') && re.test(l))) problems.push(`the staged changes contain ${what}`);
    }

    if (problems.length) {
      process.stderr.write(
        'Blocked by .claude/hooks/guard-secrets.js: ' + problems.join('; ') +
        '. Unstage it (git restore --staged <file>), keep secrets in .env, and ask the owner before overriding.\n'
      );
      process.exit(2);
    }
    process.exit(0);
  } catch {
    process.exit(0);
  }
});
