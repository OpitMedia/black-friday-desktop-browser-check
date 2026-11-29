import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-frontend.ts';

const root = fileURLToPath(new URL('.',import.meta.url));
const output = resolve(process.env.MAKEFUN_OUTPUT_DIR || '/output');
mkdirSync(output, { recursive: true });
for (const name of ['app','screenshots']) {
  cpSync(join(root,name),join(output,name),{recursive:true});
}
const dossier = buildDossier(output, { text_max_bytes: 163840, screenshots:{max:4,max_bytes:262144}, app_max_files:993, app_max_bytes:16777216 });
writeFileSync(join(output,'dossier.json'),dossier);
