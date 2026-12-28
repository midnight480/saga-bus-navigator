import { defineConfig } from 'vitest/config';

// Node.js 25以降は組み込みのlocalStorageがjsdomのものを隠してしまうため無効にする
const webStorageFlag = '--no-experimental-webstorage';
const execArgv = process.allowedNodeEnvironmentFlags.has(webStorageFlag) ? [webStorageFlag] : [];

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./tests/setup.js'],
    execArgv,
    testTimeout: 180000, // 180秒（3分）
    exclude: [
      '**/node_modules/**',
      '**/dist/**',
      '**/e2e/**', // E2EテストはPlaywrightで実行
      'functions/**', // 専用のvitest.config.tsで実行（npm run test:functions）
      'mcp-server/**', // 専用のvitest.config.tsで実行（npm run test:mcp）
      '**/.{idea,git,cache,output,temp}/**',
      '**/{karma,rollup,webpack,vite,vitest,jest,ava,babel,nyc,cypress,tsup,build}.config.*'
    ],
  },
});
