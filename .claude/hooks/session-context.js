// SessionStart hook: gives Claude the "Now", "Next" and "Open questions"
// sections of progress.md, so every session starts from the current state.
const fs = require('fs');
const path = require('path');

const root = process.env.CLAUDE_PROJECT_DIR || process.cwd();
const file = path.join(root, '.claude', 'progress', 'progress.md');

let text = '';
try {
  const md = fs.readFileSync(file, 'utf8');
  const pick = (name) => {
    const m = md.match(new RegExp(`## ${name}\\n([\\s\\S]*?)(?=\\n## |$)`));
    return m ? `${name}:\n${m[1].trim()}` : '';
  };
  text = ['Now', 'Next', 'Open questions for the owner'].map(pick).filter(Boolean).join('\n\n');
} catch {
  text = 'progress.md not found.';
}

process.stdout.write(JSON.stringify({
  hookSpecificOutput: {
    hookEventName: 'SessionStart',
    additionalContext:
      'MyTracker project. Follow .claude/context/golden-rules.md: ask the owner before assuming, update docs with code.\n\n' + text,
  },
}));
