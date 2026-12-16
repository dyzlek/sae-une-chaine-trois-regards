// Active le hook commit-msg et le modèle de message du dépôt (D-081).
// Lancé par « npm install » (script prepare) ; sans dépôt Git, ne fait rien.

import { execFileSync } from 'node:child_process';

try {
  execFileSync('git', ['rev-parse', '--git-dir'], { stdio: 'ignore' });
  execFileSync('git', ['config', 'core.hooksPath', '.githooks']);
  execFileSync('git', ['config', 'commit.template', '.gitmessage']);
  console.log('[hooks] commit-msg et modèle de message activés (.githooks, .gitmessage)');
} catch {
  console.log('[hooks] pas de dépôt Git ou git absent : rien à activer');
}
