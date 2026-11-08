import {defineConfig} from 'vitest/config';

export default defineConfig({
 test:{
  environment:'node',
  include:['tests/core/**/*.test.ts','tests/sync/**/*.test.ts'],
  exclude:['tests/e2e/**']
 }
});
