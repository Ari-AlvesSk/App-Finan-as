import { defineConfig } from 'vitest/config';

// O notebook desliga se for forçado: no máximo 2 processos de teste.
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'puros',
          include: ['testes/dominio/**/*.teste.ts'],
          pool: 'forks',
        },
      },
      {
        test: {
          name: 'api',
          include: ['testes/api/**/*.teste.ts'],
          globalSetup: ['testes/apoio/bancoDeTeste.ts'],
          pool: 'forks',
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
    maxWorkers: 2,
    reporters: ['default'],
  },
});
