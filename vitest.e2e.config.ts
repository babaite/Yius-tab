import {defineConfig} from 'vitest/config';

export default defineConfig({
 test:{
  environment:'web-ext',
  include:['tests/e2e/**/*.test.ts'],
  fileParallelism:false,
  testTimeout:60000,
  hookTimeout:60000,
  environmentOptions:{
   'web-ext':{
    path:'./dist/extension',
    compiler:'python3 tools/package.py',
    detectExtensionId:false,
    detectTimeout:15000,
    targetUrl:'https://example.com',
    playwright:{
     headless:process.env.CI==='true'||process.env.HEADLESS==='1',
     slowMo:0,
     userDataDir:true
    }
   }
  }
 }
});
