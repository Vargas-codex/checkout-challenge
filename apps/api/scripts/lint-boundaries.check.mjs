// Self-test: proves the hexagonal layer rules actually fire (and do not over-fire).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';

const cwd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eslint = new ESLint({ cwd });

const cases = [
  [
    'domain imports Nest',
    'src/orders/domain/a.ts',
    "import { Injectable } from '@nestjs/common';",
    true,
  ],
  ['domain imports Zod', 'src/orders/domain/a.ts', "import { z } from 'zod';", true],
  [
    'domain imports contracts',
    'src/orders/domain/a.ts',
    "import { x } from '@checkout/contracts';",
    true,
  ],
  [
    'domain imports AWS SDK',
    'src/orders/domain/a.ts',
    "import { x } from '@aws-sdk/lib-dynamodb';",
    true,
  ],
  [
    'domain imports infrastructure',
    'src/orders/domain/a.ts',
    "import { x } from '../infrastructure/x.js';",
    true,
  ],
  [
    'domain type-imports Zod',
    'src/orders/domain/a.ts',
    "import type { ZodType } from 'zod';",
    true,
  ],
  [
    'shared domain imports Nest',
    'src/shared/domain/b.ts',
    "import { Injectable } from '@nestjs/common';",
    true,
  ],
  [
    'application imports infrastructure',
    'src/orders/application/c.ts',
    "import { x } from '../infrastructure/x.js';",
    true,
  ],
  [
    'application imports Nest',
    'src/orders/application/c.ts',
    "import { Injectable } from '@nestjs/common';",
    true,
  ],
  [
    'infrastructure imports Nest',
    'src/orders/infrastructure/d.ts',
    "import { Injectable } from '@nestjs/common';",
    false,
  ],
  [
    'infrastructure imports Zod',
    'src/orders/infrastructure/d.ts',
    "import { z } from 'zod';",
    false,
  ],
];

let failed = false;
for (const [name, filePath, code, shouldFail] of cases) {
  const [result] = await eslint.lintText(`${code}\nexport {};\n`, {
    filePath: path.join(cwd, filePath),
  });
  const hits = result.messages.filter((m) => m.ruleId === 'no-restricted-imports').length;
  const pass = shouldFail ? hits > 0 : hits === 0;
  console.log(`${pass ? 'ok  ' : 'FAIL'} ${name} (${hits} restricted-import errors)`);
  if (!pass) failed = true;
}
process.exit(failed ? 1 : 0);
