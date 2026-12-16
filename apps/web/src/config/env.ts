import { parseEnv } from './parse-env';
import type { AppEnv } from './parse-env';

// The only module allowed to read import.meta.env (Jest replaces it with a stub).
export const env: AppEnv = parseEnv(import.meta.env);
