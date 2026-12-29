import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __VERSAO__: JSON.stringify('teste'), __MONTAGEM__: JSON.stringify('teste') },
  test: {
    include: ['testes/**/*.test.ts'],
    environment: 'node',
    // O computador desliga se for muito forçado: no máximo 2 processos.
    maxWorkers: 2,
  },
});
