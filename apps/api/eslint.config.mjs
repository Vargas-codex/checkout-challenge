// Hexagonal layer boundaries (FND-06) via native no-restricted-imports.
import rootConfig from '../../eslint.config.mjs';

const frameworkBans = [
  { group: ['@nestjs/*', '@nestjs/**'], message: 'domain must not import Nest' },
  { group: ['@aws-sdk/*', '@aws-sdk/**', '@smithy/**'], message: 'domain must not import AWS' },
  { group: ['zod', 'zod/**'], message: 'domain must not import Zod' },
  {
    group: ['@checkout/contracts', '@checkout/contracts/**'],
    message: 'domain must not import contracts',
  },
];

const domainBan = [
  ...frameworkBans,
  {
    group: ['**/infrastructure', '**/infrastructure/**'],
    message: 'domain must not import infrastructure',
  },
  {
    group: ['**/application', '**/application/**'],
    message: 'domain must not import application',
  },
];

const applicationBan = [
  {
    group: ['**/infrastructure', '**/infrastructure/**'],
    message: 'application must not import infrastructure',
  },
  ...frameworkBans.map((ban) => ({ ...ban, message: 'application is framework-free' })),
];

export default [
  ...rootConfig,
  {
    files: ['src/**/domain/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: domainBan }] },
  },
  {
    files: ['src/**/application/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: applicationBan }] },
  },
];
