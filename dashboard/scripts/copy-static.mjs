// Copies the renderer's HTML and CSS next to its compiled JavaScript.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
mkdirSync(join(root, 'dist/web/renderer'), { recursive: true });
for (const f of ['index.html', 'styles.css']) {
  copyFileSync(join(root, 'src/renderer', f), join(root, 'dist/web/renderer', f));
}
