import { defineConfig } from 'playwright/test';

/**
 * Roteiro de ponta a ponta, no Edge que já vem no Windows, contra a API e o MongoDB de verdade.
 * Liga o motor e o site se eles ainda não estiverem no ar. Uma tela por vez: o computador agradece.
 */
export default defineConfig({
  testDir: 'testes/ponta',
  testMatch: '**/*.ponta.ts',
  outputDir: process.env['PONTA_SAIDA'] ?? 'node_modules/.ponta',
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: 'list',
  use: {
    channel: 'msedge',
    baseURL: 'http://localhost:5173',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    contextOptions: { reducedMotion: 'reduce' },
    screenshot: 'only-on-failure',
    actionTimeout: 10_000,
  },
  webServer: [
    { command: 'npm run dev', cwd: '../backend', url: 'http://localhost:3333/api/saude', reuseExistingServer: true, timeout: 120_000 },
    { command: 'npm run dev', url: 'http://localhost:5173', reuseExistingServer: true, timeout: 60_000 },
  ],
});
