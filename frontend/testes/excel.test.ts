import lerExcel from 'read-excel-file/universal-single-thread';
import { expect, it } from 'vitest';
import { montarExcel } from '../src/telas/exportar/excel.ts';

it('a planilha sai com data e dinheiro de verdade, e texto que parece fórmula continua texto', async () => {
  const blob = await montarExcel({
    nomeDoArquivo: 'gastos.xlsx',
    colunas: [
      { titulo: 'Data', tipo: 'data', largura: 12 },
      { titulo: 'Descrição', tipo: 'texto', largura: 32 },
      { titulo: 'Valor', tipo: 'dinheiro', largura: 14 },
      { titulo: 'Observação', tipo: 'texto', largura: 40 },
    ],
    linhas: [
      ['2026-12-31', 'Feira & "horta" <3', -123_456, null],
      ['2027-01-01', "'=1+1", 5, '007'],
    ],
  });
  const [titulos, ...linhas] = await lerExcel(await blob.arrayBuffer()).then((r) => (Array.isArray(r[0]) ? r : (r[0] as unknown as { data: unknown[][] }).data) as unknown[][]);
  expect(titulos).toEqual(['Data', 'Descrição', 'Valor', 'Observação']);
  expect(linhas).toEqual([
    [new Date('2026-12-31T00:00:00Z'), 'Feira & "horta" <3', -1234.56, null],
    [new Date('2027-01-01T00:00:00Z'), "'=1+1", 0.05, '007'],
  ]);
});
