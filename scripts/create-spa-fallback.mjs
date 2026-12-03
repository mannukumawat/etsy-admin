import { copyFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

// Some static hosts ignore Apache's .htaccess or omit hidden files during upload. In that case their
// direct-route fallback is 404.html. Serving the built SPA shell there lets React Router handle the
// original URL (/products, /orders, etc.) after a browser refresh.
await copyFile(join(root, 'dist', 'index.html'), join(root, 'dist', '404.html'));
