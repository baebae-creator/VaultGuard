import { defineConfig } from 'vitest/config';

// 단위 테스트는 순수 로직만 본다 — 네트워크·React Native 없이 도는 모듈만 대상으로 한다.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    reporters: 'default',
  },
});
