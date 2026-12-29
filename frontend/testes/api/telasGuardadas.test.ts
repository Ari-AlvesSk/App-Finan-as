import { QueryObserver } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { consultas } from '../../src/api/consultas.ts';
import { abrirSessao, fecharSessao } from '../../src/api/sessao.ts';
import { ligarTelasGuardadas, nomeParaGuardar } from '../../src/api/telasGuardadas.ts';
import type { Pessoa } from '../../src/contrato/index.ts';
import { chavesCom, guardar, ler } from '../../src/util/guardar.ts';

const pessoa = (id: string) => ({ id, nome: id, fuso: 'America/Sao_Paulo', hoje: '2026-12-29' }) as Pessoa;
const guardada = (extra: object) => JSON.stringify({ montagem: 'teste', em: Date.now() - 60_000, mes: '2026-12', chave: ['inicio', null, null], dados: { saldo: 1 }, ...extra });

beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
afterEach(() => {
  fecharSessao('saiu');
  vi.useRealTimers();
});

it('só guarda a leitura de abertura de cada tela', () => {
  expect(nomeParaGuardar(['inicio', null, null], '2026-12')).toBe('inicio');
  expect(nomeParaGuardar(['inicio', null, { mes: '2026-11' }], '2026-12')).toBeNull();
  expect(nomeParaGuardar(['listarLancamentos', 'paginas', { mes: '2026-12' }], '2026-12')).toBe('listarLancamentos');
  expect(nomeParaGuardar(['listarLancamentos', 'paginas', { mes: '2026-12', busca: 'uber' }], '2026-12')).toBeNull();
  expect(nomeParaGuardar(['conversa', null, null], '2026-12')).toBeNull();
  expect(nomeParaGuardar(['listarSessoes', null, null], '2026-12')).toBeNull();
});

it('abre com o guardado, atualiza com o novo e some quando a pessoa sai', async () => {
  abrirSessao({ token: 't', pessoa: pessoa('ana') });
  guardar('gastos.tela.ana.inicio', guardada({}));
  guardar('gastos.tela.ana.listarContas', guardada({ montagem: 'outra', chave: ['listarContas', null, null] }));
  guardar('gastos.tela.ana.listarCartoes', guardada({ em: Date.now() - 8 * 24 * 3600_000, chave: ['listarCartoes', null, null] }));
  guardar('gastos.tela.ana.planejamento', guardada({ mes: '2026-11', chave: ['planejamento', null, null] }));
  guardar('gastos.tela.bia.inicio', guardada({}));
  ligarTelasGuardadas();
  expect(consultas.getQueryData(['inicio', null, null])).toEqual({ saldo: 1 });
  // De outra versão do site, vencida, do mês passado ou de outra pessoa: vai embora.
  expect(chavesCom('gastos.tela.')).toEqual(['gastos.tela.ana.inicio']);

  const observador = new QueryObserver(consultas, { queryKey: ['inicio', null, null], queryFn: () => Promise.resolve({ saldo: 2 }) });
  const parar = observador.subscribe(() => undefined);
  await vi.waitFor(() => expect(consultas.getQueryData(['inicio', null, null])).toEqual({ saldo: 2 }));
  await vi.advanceTimersByTimeAsync(1_000);
  expect(JSON.parse(ler('gastos.tela.ana.inicio') ?? '{}')).toMatchObject({ dados: { saldo: 2 } });

  parar();
  fecharSessao('acabou');
  expect(chavesCom('gastos.tela.')).toEqual([]);
  expect(consultas.getQueryData(['inicio', null, null])).toBeUndefined();
});
