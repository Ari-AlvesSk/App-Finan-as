import { randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { ContaDoc } from '../../src/banco/documentos.ts';
import { type DadosDaPessoa, ErroDeEscopo, type SemDono, dadosDaPessoa } from '../../src/banco/escopo.ts';
import { DEFINICOES, prepararBanco } from '../../src/banco/esquema.ts';

const cliente = new MongoClient(inject('mongoUri'));
const db = cliente.db(`t_${randomUUID().slice(0, 8)}`);
const ana = randomUUID();
const beto = randomUUID();
let daAna: DadosDaPessoa;
let doBeto: DadosDaPessoa;

const conta = (nome: string, extra: Partial<ContaDoc> = {}): SemDono<ContaDoc> => ({
  _id: randomUUID(), nome, tipo: 'corrente', instituicao: null, cor: null, saldo_inicial: 0, saldo_inicial_data: '2026-12-01',
  incluir_no_saldo: true, arquivada: false, criado_em: new Date(), atualizado_em: new Date(), ...extra,
});

beforeAll(async () => {
  await prepararBanco(db, new Date());
  daAna = dadosDaPessoa(db, ana);
  doBeto = dadosDaPessoa(db, beto);
});
afterAll(async () => {
  await db.dropDatabase();
  await cliente.close();
});

describe('segurar', () => {
  it('mexe sempre no documento, mesmo com o relógio parado', async () => {
    const agora = new Date();
    const c = await daAna.contas.inserir(conta('Travada', { atualizado_em: agora }));
    const horas = [(await daAna.contas.segurar(c._id, agora))?.atualizado_em, (await daAna.contas.segurar(c._id, agora))?.atualizado_em];
    expect(horas.map((h) => (h?.getTime() ?? 0) - agora.getTime())).toEqual([1, 2]);
    expect(await doBeto.contas.segurar(c._id, agora)).toBeNull();
    await daAna.contas.apagarUm({ _id: c._id });
  });
});

describe('esquema', () => {
  it('cria todas as coleções com os índices e pode rodar de novo', async () => {
    await prepararBanco(db, new Date());
    await db.collection<{ _id: string }>('esquema').deleteOne({ _id: 'esquema' });
    await prepararBanco(db, new Date());
    for (const [nome, def] of Object.entries(DEFINICOES)) {
      const indices = (await db.collection(nome).indexes()).map((i) => i.name);
      for (const indice of def.indices) expect(indices).toContain(indice.name);
    }
  });

  it('troca um índice que mudou de formato sem travar a partida', async () => {
    await db.collection('contas').dropIndex('da_pessoa');
    await db.collection('contas').createIndex({ usuario_id: 1, nome: 1 }, { name: 'da_pessoa' });
    await db.collection<{ _id: string }>('esquema').deleteOne({ _id: 'esquema' });
    await prepararBanco(db, new Date());
    const indice = (await db.collection('contas').indexes()).find((i) => i.name === 'da_pessoa');
    expect(indice?.key).toEqual({ usuario_id: 1 });
  });

  it('recusa centavo quebrado, valor negativo e data torta', async () => {
    await expect(daAna.contas.inserir(conta('Quebrada', { saldo_inicial: 10.5 }))).rejects.toMatchObject({ code: 121 });
    await expect(daAna.contas.inserir(conta('Data', { saldo_inicial_data: '2026-13-01' }))).rejects.toMatchObject({ code: 121 });
    await expect(daAna.limites.inserir({ _id: randomUUID(), categoria_id: null, valor: 0, criado_em: new Date(), atualizado_em: new Date() })).rejects.toMatchObject({ code: 121 });
  });

  it('aceita valor grande', async () => {
    const c = await daAna.contas.inserir(conta('Grande', { saldo_inicial: 99_999_999_999 }));
    expect((await daAna.contas.porId(c._id))?.saldo_inicial).toBe(99_999_999_999);
    await daAna.contas.apagarUm({ _id: c._id });
  });
});

describe('camada com escopo', () => {
  it('uma pessoa não lê, muda nem apaga o que é da outra', async () => {
    const c = await daAna.contas.inserir(conta('Da Ana'));
    expect(c.usuario_id).toBe(ana);
    expect(await doBeto.contas.porId(c._id)).toBeNull();
    expect(await doBeto.contas.achar()).toEqual([]);
    expect(await doBeto.contas.contar()).toBe(0);
    expect(await doBeto.contas.existe({ _id: c._id })).toBe(false);
    expect(await doBeto.contas.atualizarUm({ _id: c._id }, { $set: { nome: 'Roubada' } })).toBe(false);
    expect(await doBeto.contas.atualizarVarios({}, { $set: { nome: 'Roubada' } })).toBe(0);
    expect(await doBeto.contas.mudar({ _id: c._id }, { $set: { nome: 'Roubada' } })).toBeNull();
    await doBeto.contas.atualizarCadaUm([{ id: c._id, mudanca: { $set: { nome: 'Roubada' } } }]);
    expect(await doBeto.contas.apagarUm({ _id: c._id })).toBe(false);
    expect(await doBeto.contas.apagarVarios({})).toBe(0);
    expect((await daAna.contas.porId(c._id))?.nome).toBe('Da Ana');
    await daAna.contas.apagarUm({ _id: c._id });
  });

  it('agregação, $lookup, $unionWith, $facet e juntar também ficam presos à pessoa', async () => {
    const a = await daAna.contas.inserir(conta('Da Ana'));
    const b = await doBeto.contas.inserir(conta('Do Beto'));
    expect(await doBeto.contas.agregar([{ $match: {} }])).toHaveLength(1);
    const [comLookup] = await doBeto.contas.agregar<{ outras: ContaDoc[] }>([{ $lookup: { from: 'contas', pipeline: [], as: 'outras' } }]);
    expect(comLookup?.outras.map((x) => x._id)).toEqual([b._id]);
    const unidas = await doBeto.contas.agregar([{ $unionWith: { coll: 'contas', pipeline: [] } }]);
    expect(unidas.every((x) => x['usuario_id'] === beto)).toBe(true);
    const [facetas] = await doBeto.contas.agregar<{ x: { outras: ContaDoc[] }[] }>([{ $facet: { x: [{ $lookup: { from: 'contas', pipeline: [], as: 'outras' } }] } }]);
    expect(facetas?.x[0]?.outras.map((x) => x._id)).toEqual([b._id]);
    const juntas = await doBeto.juntar<{ contas: ContaDoc; nada: unknown; total: { n: number } }>({
      contas: { de: 'contas' },
      nada: { de: 'cartoes' },
      total: { de: 'contas', etapas: [{ $count: 'n' }] },
    });
    expect(juntas.contas).toEqual([b]);
    expect(juntas.nada).toEqual([]);
    expect(juntas.total).toEqual([{ n: 1 }]);
    await expect(doBeto.contas.agregar([{ $merge: 'contas' }])).rejects.toBeInstanceOf(ErroDeEscopo);
    await expect(doBeto.contas.agregar([{ $out: 'contas' }])).rejects.toBeInstanceOf(ErroDeEscopo);
    await daAna.contas.apagarUm({ _id: a._id });
    await doBeto.contas.apagarUm({ _id: b._id });
  });

  it('não aceita usuario_id no filtro nem na mudança', async () => {
    await expect(doBeto.contas.achar({ usuario_id: ana } as never)).rejects.toBeInstanceOf(ErroDeEscopo);
    await expect(doBeto.contas.atualizarUm({}, { $set: { usuario_id: ana } } as never)).rejects.toBeInstanceOf(ErroDeEscopo);
    await expect(doBeto.contas.atualizarUm({}, { nome: 'x' } as never)).rejects.toBeInstanceOf(ErroDeEscopo);
    expect(() => dadosDaPessoa(db, '{"$ne":null}')).toThrow(ErroDeEscopo);
  });

  it('inserirNovos ignora repetidos e conta só o que entrou', async () => {
    const [x, y, z] = [conta('X'), conta('Y'), conta('Z')];
    await daAna.contas.inserir(x);
    expect(await daAna.contas.inserirNovos([x, y, z])).toBe(2);
    expect(await daAna.contas.inserirNovos([x, y, z])).toBe(0);
    await expect(daAna.contas.inserirNovos([conta('Ruim', { saldo_inicial: 0.5 })])).rejects.toMatchObject({ code: 121 });
    await daAna.contas.apagarVarios({});
  });

  it('dentro de transação, juntar funciona e um erro desfaz tudo', async () => {
    const sessao = cliente.startSession();
    await expect(
      sessao.withTransaction(async () => {
        const d = dadosDaPessoa(db, ana, sessao);
        await d.contas.inserir(conta('Dentro'));
        const r = await d.juntar<{ contas: ContaDoc; cartoes: unknown }>({ contas: { de: 'contas' }, cartoes: { de: 'cartoes' } });
        expect(r.contas).toHaveLength(1);
        throw new Error('desiste');
      }),
    ).rejects.toThrow('desiste');
    await sessao.endSession();
    expect(await daAna.contas.contar()).toBe(0);
  });
});
