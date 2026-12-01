import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = process.cwd();

function collectSourceFiles(dir) {
  if (!existsSync(dir)) return [];
  const entries = readdirSync(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (
      entry.name === 'node_modules' ||
      entry.name === '.next' ||
      entry.name === 'dist' ||
      entry.name === 'coverage'
    ) {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|mts|mjs|js)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

const importRegex =
  /(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

function extractImports(content) {
  const specs = [];
  let match;
  while ((match = importRegex.exec(content)) !== null) {
    specs.push(match[1] ?? match[2]);
  }
  return specs;
}

const violations = [];

// 1. Storefront must NEVER import apps/admin, apps/api, @jerseytz/admin, or @jerseytz/api
for (const file of collectSourceFiles(join(root, 'apps', 'storefront'))) {
  const content = readFileSync(file, 'utf8');
  const isClient = /^\s*['"]use client['"]/.test(content);
  for (const spec of extractImports(content)) {
    if (
      spec.includes('/admin/') ||
      spec.includes('/apps/api/') ||
      spec.startsWith('@jerseytz/admin') ||
      spec.startsWith('@jerseytz/api/') ||
      spec === '@jerseytz/api'
    ) {
      violations.push(`${relative(root, file)}: prohibited cross-app import "${spec}"`);
    }
    if (
      isClient &&
      (spec.startsWith('@jerseytz/dev-persistence') || spec === '@jerseytz/api-client/server')
    ) {
      violations.push(
        `${relative(root, file)}: client component cannot import server-only "${spec}"`,
      );
    }
  }
}

// 2. Admin must NEVER import apps/storefront, apps/api, @jerseytz/storefront, or @jerseytz/api
for (const file of collectSourceFiles(join(root, 'apps', 'admin'))) {
  const content = readFileSync(file, 'utf8');
  const isClient = /^\s*['"]use client['"]/.test(content);
  for (const spec of extractImports(content)) {
    if (
      spec.includes('/storefront/app') ||
      spec.includes('/storefront/lib') ||
      spec.includes('/apps/api/') ||
      spec.startsWith('@jerseytz/storefront') ||
      spec.startsWith('@jerseytz/api/') ||
      spec === '@jerseytz/api'
    ) {
      violations.push(`${relative(root, file)}: prohibited cross-app import "${spec}"`);
    }
    if (
      isClient &&
      (spec === '@jerseytz/dev-persistence' ||
        spec === '@jerseytz/api-client/server' ||
        spec.endsWith('/repository') ||
        spec.endsWith('/repository.ts'))
    ) {
      violations.push(
        `${relative(root, file)}: client component cannot import server module "${spec}"`,
      );
    }
  }
}

// 3. Backend API (apps/api) must NEVER import frontend apps, dev-persistence, React, or Next.js
for (const file of collectSourceFiles(join(root, 'apps', 'api'))) {
  const content = readFileSync(file, 'utf8');
  for (const spec of extractImports(content)) {
    if (
      spec.startsWith('@jerseytz/storefront') ||
      spec.startsWith('@jerseytz/admin') ||
      spec.startsWith('@jerseytz/dev-persistence') ||
      spec.includes('/apps/storefront/') ||
      spec.includes('/apps/admin/') ||
      spec === 'react' ||
      spec.startsWith('next/') ||
      spec === 'next'
    ) {
      violations.push(`${relative(root, file)}: @jerseytz/api prohibited import "${spec}"`);
    }
  }
}

// 4. @jerseytz/contracts must have ZERO workspace, React, Next, Nest, Prisma, or fs dependencies
for (const file of collectSourceFiles(join(root, 'packages', 'contracts'))) {
  const content = readFileSync(file, 'utf8');
  for (const spec of extractImports(content)) {
    if (
      spec.startsWith('@jerseytz/') ||
      spec.startsWith('@nestjs/') ||
      spec.startsWith('@prisma/') ||
      spec === 'react' ||
      spec.startsWith('next') ||
      spec.startsWith('node:fs') ||
      spec === 'fs'
    ) {
      violations.push(
        `${relative(root, file)}: @jerseytz/contracts must remain dependency-free (found "${spec}")`,
      );
    }
  }
}

// 5. @jerseytz/domain may ONLY depend on @jerseytz/contracts
for (const file of collectSourceFiles(join(root, 'packages', 'domain'))) {
  const content = readFileSync(file, 'utf8');
  if (/\bprocess\.env\b/.test(content)) {
    violations.push(`${relative(root, file)}: @jerseytz/domain must not read process.env directly`);
  }
  for (const spec of extractImports(content)) {
    if (
      (spec.startsWith('@jerseytz/') && !spec.startsWith('@jerseytz/contracts')) ||
      spec.startsWith('@nestjs/') ||
      spec.startsWith('@prisma/') ||
      spec === 'react' ||
      spec.startsWith('next') ||
      spec.startsWith('node:fs') ||
      spec === 'fs'
    ) {
      violations.push(`${relative(root, file)}: @jerseytz/domain illegal dependency "${spec}"`);
    }
  }
}

// 6. @jerseytz/config may ONLY depend on @jerseytz/contracts and Node built-ins
for (const file of collectSourceFiles(join(root, 'packages', 'config'))) {
  const content = readFileSync(file, 'utf8');
  for (const spec of extractImports(content)) {
    if (spec.startsWith('@jerseytz/') && !spec.startsWith('@jerseytz/contracts')) {
      violations.push(
        `${relative(root, file)}: @jerseytz/config circular/illegal dependency "${spec}"`,
      );
    }
  }
}

// 7. @jerseytz/api-client src must remain transport-pure (no NestJS, Prisma, dev-persistence, or apps)
for (const file of collectSourceFiles(join(root, 'packages', 'api-client', 'src'))) {
  const content = readFileSync(file, 'utf8');
  for (const spec of extractImports(content)) {
    if (
      (spec.startsWith('@jerseytz/') && !spec.startsWith('@jerseytz/contracts')) ||
      spec.startsWith('@nestjs/') ||
      spec.startsWith('@prisma/') ||
      spec.startsWith('node:fs') ||
      spec === 'fs'
    ) {
      violations.push(`${relative(root, file)}: @jerseytz/api-client illegal dependency "${spec}"`);
    }
  }
}

if (violations.length > 0) {
  console.error('Architecture boundary violations detected:');
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log('✓ Architecture dependency boundaries verified (0 cross-app or circular violations).');
