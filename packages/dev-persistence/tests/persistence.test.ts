import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CatalogueError, localRepository, saveMedia } from '../src/catalogue/repository.ts';

describe('@jerseytz/dev-persistence', () => {
  it('enforces optimistic revision locking and rejects SVG / non-image uploads via magic bytes', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jtz-dev-persist-'));
    try {
      const repo = localRepository(dir);
      const initial = await repo.read();
      expect(initial.revision).toBe(0);

      const saved = await repo.save(0, structuredClone(initial));
      expect(saved.revision).toBe(1);

      await expect(repo.save(0, structuredClone(initial))).rejects.toThrow(CatalogueError);

      // Reject disguised SVG XSS payload
      const svgPayload = new TextEncoder().encode(
        '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>',
      );
      await expect(saveMedia(dir, svgPayload)).rejects.toThrow(CatalogueError);

      // Accept valid minimal WebP header (RIFF....WEBP)
      const webpBytes = new Uint8Array([
        0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38,
        0x20,
      ]);
      const key = await saveMedia(dir, webpBytes);
      expect(key.endsWith('.webp')).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
