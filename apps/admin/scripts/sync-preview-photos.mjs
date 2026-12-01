import { copyFile, mkdir, readdir } from 'node:fs/promises';

const source = new URL('../../storefront/public/images/products/', import.meta.url);
const destination = new URL('../.preview/products/', import.meta.url);
await mkdir(destination, { recursive: true });
let copied = 0;
for (const file of await readdir(source).catch(error => {
  if (error.code === 'ENOENT') return [];
  throw error;
})) {
  if (!/^[a-z0-9-]+\.webp$/.test(file)) continue;
  await copyFile(new URL(file, source), new URL(file, destination));
  copied++;
}
console.log(`Copied ${copied} local preview photos. Unavailable photos use a product icon.`);
