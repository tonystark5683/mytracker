// SessionStart hook (runs on startup, resume, clear AND after /compact).
// Gives Claude the current state from progress.md and tells it to read the
// hand-over files before replying, so nothing prepared earlier gets skipped.
const fs = require('fs');
const path = require('path');

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const file = path.join(root, '.claude', 'progress', 'progress.md');

let text = '';
try {
  // Normalise Windows line endings (git may check files out with CRLF).
  const md = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
  const pick = (name) => {
    const m = md.match(new RegExp(`## ${name.replace(/[()]/g, '\\$&')}\\n([\\s\\S]*?)(?=\\n## |$)`));
    return m ? `${name}:\n${m[1].trim()}` : '';
  };
  text = ['Resume here', 'Now', 'Next', 'Open questions for the owner', "How we work (owner's standing instructions)"]
    .map(pick)
    .filter(Boolean)
    .join('\n\n');
} catch {
  text = 'progress.md not found.';
}

const intro = [
  'MyTracker project. BEFORE replying to the owner, read these files in full:',
  '1. .claude/progress/progress.md (current state, environment facts)',
  '2. the current dev-cycle file named in it (.claude/dev-cycles/)',
  '3. .claude/context/golden-rules.md',
  'Then continue from "Resume here" / "Next". Ask the owner before assuming anything.',
  'Keep progress.md, the cycle file, decisions.md and learning.html updated as you work.',
].join('\n');

process.stdout.write(JSON.stringify({
  hookSpecificOutput: {
    hookEventName: 'SessionStart',
    additionalContext: `${intro}\n\n${text}`,
  },
}));
