import { expect, it } from 'vitest';
import { arrumarEndereco } from '../src/util/endereco.ts';

it.each([
  ['https://gastos-api.onrender.com', 'https://gastos-api.onrender.com'],
  ['  https://gastos-api.onrender.com/ ', 'https://gastos-api.onrender.com'],
  ['gastos-api.onrender.com', 'https://gastos-api.onrender.com'],
  ['https://gastos-api.onrender.com/api/saude', 'https://gastos-api.onrender.com'],
  ['http://localhost:3333', 'http://localhost:3333'],
  ['', ''],
  [undefined, ''],
])('o endereço colado como "%s" funciona', (escrito, certo) => {
  expect(arrumarEndereco(escrito)).toBe(certo);
});

it('texto que não é endereço não passa calado', () => {
  expect(() => arrumarEndereco('cole aqui o endereço')).toThrow();
});
