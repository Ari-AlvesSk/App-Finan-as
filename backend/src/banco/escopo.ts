import type {
  AggregateOptions,
  AnyBulkWriteOperation,
  ClientSession,
  Collection,
  Db,
  Document,
  Filter,
  FindOptions,
  OptionalUnlessRequiredId,
  UpdateFilter,
} from 'mongodb';
import type { ColecoesDaPessoa, DocDaPessoa, NomeDaColecao } from './documentos.ts';

/**
 * Camada com escopo: toda leitura e gravação de dados de uma pessoa passa por aqui, e aqui o
 * `usuario_id` entra sozinho. Quem usa não consegue esquecer nem trocar.
 */

export type Filtro<T> = Omit<Filter<T>, 'usuario_id'>;
/** Documento sem `usuario_id`: quem põe é esta camada. */
export type SemDono<T> = Omit<T, 'usuario_id'>;

/** O padrão é trazer 101 documentos e voltar para buscar o resto. Cada volta custa caro no plano grátis. */
const LOTE = 5000;

export class ErroDeEscopo extends Error {}

function conferirFiltro(filtro: object): void {
  if ('usuario_id' in filtro) throw new ErroDeEscopo('o filtro não pode ter usuario_id');
}

function conferirMudanca(mudanca: object): void {
  for (const [operador, campos] of Object.entries(mudanca)) {
    if (!operador.startsWith('$')) throw new ErroDeEscopo('use operadores de atualização');
    for (const campo of Object.keys(campos as object)) {
      if (campo === 'usuario_id' || campo === '_id') throw new ErroDeEscopo(`não dá para mudar ${campo}`);
    }
    if (operador === '$rename') throw new ErroDeEscopo('$rename não é permitido');
  }
}

const PROIBIDOS = new Set(['$out', '$merge', '$graphLookup', '$currentOp', '$listSessions', '$collStats', '$indexStats']);

/** Coloca `usuario_id` em cada consulta de dentro de uma agregação. */
export function comEscopo(etapas: readonly Document[], usuarioId: string): Document[] {
  const saida: Document[] = [{ $match: { usuario_id: usuarioId } }];
  for (const etapa of etapas) saida.push(protegerEtapa(etapa, usuarioId));
  return saida;
}

function protegerEtapa(etapa: Document, usuarioId: string): Document {
  const [nome = ''] = Object.keys(etapa);
  if (PROIBIDOS.has(nome)) throw new ErroDeEscopo(`${nome} não é permitido`);
  if (nome === '$lookup') {
    const { pipeline = [], ...resto } = etapa['$lookup'] as { from?: string; pipeline?: Document[] };
    if (typeof resto.from !== 'string') throw new ErroDeEscopo('$lookup precisa dizer a coleção');
    return { $lookup: { ...resto, pipeline: comEscopo(pipeline, usuarioId) } };
  }
  if (nome === '$unionWith') {
    const uniao = etapa['$unionWith'] as string | { coll: string; pipeline?: Document[] };
    const { coll, pipeline = [] } = typeof uniao === 'string' ? { coll: uniao } : uniao;
    return { $unionWith: { coll, pipeline: comEscopo(pipeline, usuarioId) } };
  }
  if (nome === '$facet') {
    const facetas = Object.entries(etapa['$facet'] as Record<string, Document[]>);
    return { $facet: Object.fromEntries(facetas.map(([k, v]) => [k, v.map((e) => protegerEtapa(e, usuarioId))])) };
  }
  return etapa;
}

export class ColecaoDaPessoa<T extends DocDaPessoa> {
  readonly #colecao: Collection<T>;
  readonly #dono: string;
  readonly #sessao: ClientSession | undefined;

  constructor(colecao: Collection<T>, dono: string, sessao: ClientSession | undefined) {
    this.#colecao = colecao;
    this.#dono = dono;
    this.#sessao = sessao;
  }

  #filtro(filtro: Filtro<T>): Filter<T> {
    conferirFiltro(filtro);
    return { ...filtro, usuario_id: this.#dono } as unknown as Filter<T>;
  }
  get #opcoes(): { session?: ClientSession } {
    return this.#sessao ? { session: this.#sessao } : {};
  }

  async achar(filtro: Filtro<T> = {} as Filtro<T>, opcoes: Pick<FindOptions, 'sort' | 'limit' | 'projection'> = {}): Promise<T[]> {
    return (await this.#colecao.find(this.#filtro(filtro), { batchSize: LOTE, ...opcoes, ...this.#opcoes }).toArray()) as unknown as T[];
  }

  async acharUm(filtro: Filtro<T>, opcoes: Pick<FindOptions, 'sort' | 'projection'> = {}): Promise<T | null> {
    return (await this.#colecao.findOne(this.#filtro(filtro), { ...opcoes, ...this.#opcoes })) as T | null;
  }

  porId(id: string): Promise<T | null> {
    return this.acharUm({ _id: id } as unknown as Filtro<T>);
  }

  contar(filtro: Filtro<T> = {} as Filtro<T>, limite?: number): Promise<number> {
    return this.#colecao.countDocuments(this.#filtro(filtro), { ...(limite === undefined ? {} : { limit: limite }), ...this.#opcoes });
  }

  async existe(filtro: Filtro<T>): Promise<boolean> {
    return (await this.contar(filtro, 1)) > 0;
  }

  async inserir(doc: SemDono<T>): Promise<T> {
    const completo = { ...doc, usuario_id: this.#dono } as unknown as T;
    await this.#colecao.insertOne(completo as OptionalUnlessRequiredId<T>, this.#opcoes);
    return completo;
  }

  async inserirVarios(docs: readonly SemDono<T>[]): Promise<T[]> {
    if (docs.length === 0) return [];
    const completos = docs.map((d) => ({ ...d, usuario_id: this.#dono }) as unknown as T);
    await this.#colecao.insertMany(completos as OptionalUnlessRequiredId<T>[], this.#opcoes);
    return completos;
  }

  /** Insere os que ainda não existem e ignora repetidos. Devolve quantos entraram. Não usar em transação. */
  async inserirNovos(docs: readonly SemDono<T>[]): Promise<number> {
    if (docs.length === 0) return 0;
    if (this.#sessao) throw new ErroDeEscopo('inserirNovos não funciona dentro de transação');
    const completos = docs.map((d) => ({ ...d, usuario_id: this.#dono }) as unknown as T);
    try {
      return (await this.#colecao.insertMany(completos as OptionalUnlessRequiredId<T>[], { ordered: false })).insertedCount;
    } catch (erro) {
      const e = erro as { code?: number; writeErrors?: unknown; insertedCount?: number };
      const falhas = Array.isArray(e.writeErrors) ? e.writeErrors : e.writeErrors ? [e.writeErrors] : [];
      if (falhas.length > 0 && falhas.every((f) => (f as { code?: number }).code === 11000)) return e.insertedCount ?? 0;
      throw erro;
    }
  }

  async atualizarUm(filtro: Filtro<T>, mudanca: UpdateFilter<T>): Promise<boolean> {
    conferirMudanca(mudanca);
    return (await this.#colecao.updateOne(this.#filtro(filtro), mudanca, this.#opcoes)).matchedCount > 0;
  }

  async atualizarVarios(filtro: Filtro<T>, mudanca: UpdateFilter<T>, arrayFilters?: Document[]): Promise<number> {
    conferirMudanca(mudanca);
    const opcoes = { ...this.#opcoes, ...(arrayFilters ? { arrayFilters } : {}) };
    return (await this.#colecao.updateMany(this.#filtro(filtro), mudanca, opcoes)).modifiedCount;
  }

  /** Muda e devolve como ficou. null quando não achou. */
  async mudar(filtro: Filtro<T>, mudanca: UpdateFilter<T>, opcoes: { criar?: boolean; aoCriar?: Partial<SemDono<T>>; arrayFilters?: Document[] } = {}): Promise<T | null> {
    conferirMudanca(mudanca);
    const completa = opcoes.criar
      ? { ...mudanca, $setOnInsert: { ...(mudanca.$setOnInsert ?? {}), ...opcoes.aoCriar } }
      : mudanca;
    return (await this.#colecao.findOneAndUpdate(this.#filtro(filtro), completa as UpdateFilter<T>, {
      returnDocument: 'after',
      upsert: opcoes.criar ?? false,
      ...(opcoes.arrayFilters ? { arrayFilters: opcoes.arrayFilters } : {}),
      ...this.#opcoes,
    })) as T | null;
  }

  /**
   * Segura o documento até o fim da transação: outra que queira o mesmo espera a vez e relê tudo.
   * A hora anda sempre pelo menos 1 ms, porque para o MongoDB gravação que não muda nada não é
   * conflito, e aí dois pedidos no mesmo instante passariam juntos.
   */
  async segurar(id: string, agora: Date): Promise<T | null> {
    const atualizado_em = { $max: [agora, { $add: ['$atualizado_em', 1] }] };
    return (await this.#colecao.findOneAndUpdate(this.#filtro({ _id: id } as unknown as Filtro<T>), [{ $set: { atualizado_em } }], {
      returnDocument: 'after',
      ...this.#opcoes,
    })) as T | null;
  }

  /** Uma mudança por documento, tudo numa ida só ao banco. */
  async atualizarCadaUm(mudancas: readonly { id: string; mudanca: UpdateFilter<T> }[]): Promise<void> {
    if (mudancas.length === 0) return;
    const operacoes = mudancas.map(({ id, mudanca }) => {
      conferirMudanca(mudanca);
      return { updateOne: { filter: this.#filtro({ _id: id } as unknown as Filtro<T>), update: mudanca } };
    });
    await this.#colecao.bulkWrite(operacoes as AnyBulkWriteOperation<T>[], this.#opcoes);
  }

  async apagarUm(filtro: Filtro<T>): Promise<boolean> {
    return (await this.#colecao.deleteOne(this.#filtro(filtro), this.#opcoes)).deletedCount > 0;
  }

  async apagarVarios(filtro: Filtro<T>): Promise<number> {
    return (await this.#colecao.deleteMany(this.#filtro(filtro), this.#opcoes)).deletedCount;
  }

  async agregar<R extends Document>(etapas: readonly Document[], opcoes: Pick<AggregateOptions, 'hint'> = {}): Promise<R[]> {
    return this.#colecao.aggregate<R>(comEscopo(etapas, this.#dono), { ...opcoes, ...this.#opcoes }).toArray();
  }
}

export type DadosDaPessoa = { readonly [N in NomeDaColecao]: ColecaoDaPessoa<ColecoesDaPessoa[N]> } & {
  readonly usuarioId: string;
  /**
   * Várias consultas de coleções diferentes numa ida só ao banco. Cada pedaço usa o próprio índice
   * e volta separado, com o nome dado.
   */
  juntar<R extends Record<string, unknown>>(pedacos: { [K in keyof R]: Pedaco }): Promise<{ [K in keyof R]: R[K][] }>;
};

export interface Pedaco {
  de: NomeDaColecao;
  etapas?: readonly Document[];
}

const NOMES: readonly NomeDaColecao[] = [
  'contas', 'cartoes', 'categorias', 'regras_categoria', 'lancamentos', 'recorrencias', 'limites', 'reservas', 'movimentos_reserva',
  'emprestimos', 'importacoes', 'mensagens', 'chaves_captura', 'capturas_recentes', 'links_planilha', 'lixeira',
];

/** Os dados de uma pessoa. É o único jeito de ler ou gravar nessas coleções. */
export function dadosDaPessoa(db: Db, usuarioId: string, sessao?: ClientSession): DadosDaPessoa {
  if (!/^[0-9a-f-]{36}$/.test(usuarioId)) throw new ErroDeEscopo('pessoa inválida');
  const colecoes = Object.fromEntries(NOMES.map((n) => [n, new ColecaoDaPessoa(db.collection(n) as never, usuarioId, sessao)]));
  const juntar = async (pedacos: Record<string, Pedaco>) => {
    const nomes = Object.keys(pedacos);
    const resposta = Object.fromEntries(nomes.map((n) => [n, [] as unknown[]]));
    if (sessao) {
      // Dentro de transação o banco não aceita $unionWith: uma consulta por vez.
      for (const nome of nomes) {
        const p = pedacos[nome] as Pedaco;
        resposta[nome] = await db.collection(p.de).aggregate(comEscopo(p.etapas ?? [], usuarioId), { session: sessao }).toArray();
      }
      return resposta;
    }
    const partes = nomes.map((nome) => {
      const p = pedacos[nome] as Pedaco;
      return { coll: p.de, pipeline: [...comEscopo(p.etapas ?? [], usuarioId), { $project: { _id: 0, de: { $literal: nome }, doc: '$$ROOT' } }] };
    });
    const [primeira, ...outras] = partes;
    if (!primeira) return resposta;
    const cursor = db
      .collection(primeira.coll)
      .aggregate<{ de: string; doc: unknown }>([...primeira.pipeline, ...outras.map((o) => ({ $unionWith: o }))], { batchSize: LOTE });
    for await (const { de, doc } of cursor) resposta[de]?.push(doc);
    return resposta;
  };
  return { ...colecoes, usuarioId, juntar } as unknown as DadosDaPessoa;
}

/** Apaga tudo o que é da pessoa. Só para "excluir conta". */
export async function apagarTudoDaPessoa(db: Db, usuarioId: string, sessao: ClientSession): Promise<void> {
  for (const nome of NOMES) await db.collection(nome).deleteMany({ usuario_id: usuarioId }, { session: sessao });
}

export { NOMES as COLECOES_DA_PESSOA };
