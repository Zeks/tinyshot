import { readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { launch, kill, hotkey, wait } from './harness.mjs';

const dir = join(dirname(fileURLToPath(import.meta.url)), 'scenarios');
const files = readdirSync(dir).filter((f) => f.endsWith('.mjs')).sort();
let failures = 0;
for (const file of files) {
  launch();
  try {
    await wait(10000);
    hotkey();
    await wait(3000);
    const { default: run } = await import(pathToFileURL(join(dir, file)).href);
    await run();
    console.log(`✓ ${file}`);
  } catch (e) {
    failures++;
    console.log(`✗ ${file}: ${e.message}`);
  } finally {
    kill();
    await wait(500);
  }
}
console.log(failures ? `${failures} failed` : `${files.length} passed`);
process.exit(failures ? 1 : 0);
