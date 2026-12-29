import { createHash } from 'node:crypto';
import type { Db, IndexDescription } from 'mongodb';
import type { ColecoesDaPessoa, ColecoesDoSite, EsquemaDoc } from './documentos.ts';

/**
 * Rede de segurança do banco: formato dos campos que não podem sair errados (dinheiro inteiro e
 * positivo, data no formato certo) e índices das consultas mais usadas.
 */

type Esquema = Record<string, unknown>;

const TEXTO: Esquema = { bsonType: 'string' };
const TEXTO_OU_NULO: Esquema = { bsonType: ['string', 'null'] };
const ID: Esquema = { bsonType: 'string', pattern: '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' };
const ID_OU_NULO: Esquema = { anyOf: [{ bsonType: 'null' }, ID] };
const DIA: Esquema = { bsonType: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$' };
const DIA_OU_NULO: Esquema = { anyOf: [{ bsonType: 'null' }, DIA] };
const MES_OU_NULO: Esquema = { anyOf: [{ bsonType: 'null' }, { bsonType: 'string', pattern: '^[0-9]{4}-(0[1-9]|1[0-2])$' }] };
const INTEIRO = ['int', 'long', 'double'];
/** O driver grava inteiro grande como double: `multipleOf: 1` garante que não há fração de centavo. */
const CENTAVOS: Esquema = { bsonType: INTEIRO, multipleOf: 1 };
const POSITIVO: Esquema = { bsonType: INTEIRO, multipleOf: 1, minimum: 1 };
const POSITIVO_OU_NULO: Esquema = { anyOf: [{ bsonType: 'null' }, POSITIVO] };
const ZERO_OU_MAIS: Esquema = { bsonType: INTEIRO, multipleOf: 1, minimum: 0 };
const NUMERO: Esquema = { bsonType: INTEIRO };
const LOGICO: Esquema = { bsonType: 'bool' };
const INSTANTE: Esquema = { bsonType: 'date' };
const umDe = (...valores: (string | null)[]): Esquema => ({ enum: valores });

const objeto = (campos: Record<string, Esquema>, opcionais: string[] = []): Esquema => ({
  bsonType: 'object',
  required: Object.keys(campos).filter((c) => !opcionais.includes(c)),
  properties: campos,
});
const daPessoa = (campos: Record<string, Esquema>): Esquema => objeto({ _id: ID, usuario_id: ID, ...campos });

const REGRA_DO_DIA: Esquema = { bsonType: ['object', 'null'] };
const VERSAO: Record<string, Esquema> = {
  descricao: TEXTO,
  valor: POSITIVO_OU_NULO,
  valor_variavel: LOGICO,
  conta_id: ID_OU_NULO,
  cartao_id: ID_OU_NULO,
  categoria_id: ID_OU_NULO,
  frequencia: umDe('semanal', 'quinzenal', 'mensal', 'meses', 'anual'),
  regra: REGRA_DO_DIA,
  inicio: DIA,
};

interface DefinicaoDaColecao {
  validacao: Esquema;
  indices: IndexDescription[];
}

const UM_POR_PESSOA = 'usuario_id';

export const DEFINICOES: Record<keyof ColecoesDaPessoa | Exclude<keyof ColecoesDoSite, 'esquema'>, DefinicaoDaColecao> = {
  usuarios: {
    validacao: objeto({ _id: ID, nome: TEXTO, email: TEXTO, email_normalizado: TEXTO, senha_hash: TEXTO, codigo_recuperacao_hash: TEXTO, fuso: TEXTO, criado_em: INSTANTE }),
    indices: [{ name: 'email', key: { email_normalizado: 1 }, unique: true }],
  },
  sessoes: {
    validacao: objeto({ _id: ID, usuario_id: ID, token_hash: TEXTO, expira_em: INSTANTE }),
    indices: [
      { name: 'token', key: { token_hash: 1 }, unique: true },
      { name: 'da_pessoa', key: { usuario_id: 1, usado_em: -1 } },
      { name: 'vencidas', key: { expira_em: 1 }, expireAfterSeconds: 0 },
    ],
  },
  tokens: {
    validacao: objeto({ _id: ID, usuario_id: ID, token_hash: TEXTO, tipo: TEXTO, expira_em: INSTANTE }),
    indices: [
      { name: 'token', key: { token_hash: 1 }, unique: true },
      { name: 'da_pessoa', key: { usuario_id: 1 } },
      { name: 'vencidos', key: { expira_em: 1 }, expireAfterSeconds: 0 },
    ],
  },
  uso_ia: {
    validacao: objeto({ _id: TEXTO, usuario_id: ID_OU_NULO, pedidos: ZERO_OU_MAIS, expira_em: INSTANTE }),
    indices: [
      { name: 'da_pessoa', key: { usuario_id: 1 } },
      { name: 'vencidos', key: { expira_em: 1 }, expireAfterSeconds: 0 },
    ],
  },
  contas: {
    validacao: daPessoa({
      nome: TEXTO, tipo: umDe('corrente', 'poupanca', 'dinheiro', 'vale', 'investimento', 'outra'), saldo_inicial: CENTAVOS,
      saldo_inicial_data: DIA, incluir_no_saldo: LOGICO, arquivada: LOGICO,
    }),
    indices: [{ name: 'da_pessoa', key: { usuario_id: 1 } }],
  },
  cartoes: {
    validacao: daPessoa({
      nome: TEXTO, limite: POSITIVO_OU_NULO, dia_fechamento: { ...NUMERO, minimum: 1, maximum: 31 }, dia_vencimento: { ...NUMERO, minimum: 1, maximum: 31 },
      compra_no_fechamento_entra: LOGICO, titular_id: ID_OU_NULO, conta_pagamento_id: ID_OU_NULO, arquivado: LOGICO,
    }),
    indices: [{ name: 'da_pessoa', key: { usuario_id: 1 } }],
  },
  categorias: {
    validacao: daPessoa({ nome: TEXTO, tipo: umDe('despesa', 'receita'), icone: TEXTO, cor: TEXTO, mae_id: ID_OU_NULO, arquivada: LOGICO }),
    indices: [{ name: 'da_pessoa', key: { usuario_id: 1 } }],
  },
  regras_categoria: {
    validacao: daPessoa({ estabelecimento: TEXTO, categoria_id: ID }),
    indices: [{ name: 'estabelecimento', key: { usuario_id: 1, estabelecimento: 1 }, unique: true }],
  },
  lancamentos: {
    validacao: daPessoa({
      tipo: umDe('despesa', 'receita', 'transferencia', 'pagamento_fatura', 'emprestimo', 'ajuste'),
      sentido: umDe('entrada', 'saida'),
      descricao: TEXTO,
      estabelecimento: TEXTO,
      valor: POSITIVO,
      data: DIA,
      situacao: umDe('pago', 'pendente', 'na_fatura'),
      conta_id: ID_OU_NULO,
      conta_destino_id: ID_OU_NULO,
      cartao_id: ID_OU_NULO,
      cartao_titular_id: ID_OU_NULO,
      fatura_ref: MES_OU_NULO,
      categoria_id: ID_OU_NULO,
      recorrencia_id: ID_OU_NULO,
      ocorrencia: TEXTO_OU_NULO,
      revisar: LOGICO,
      criado_em: INSTANTE,
    }),
    indices: [
      { name: 'por_data', key: { usuario_id: 1, data: -1, criado_em: -1, _id: -1 } },
      // Somas de saldo e de fatura leem só o índice, sem abrir cada documento.
      { name: 'da_conta', key: { usuario_id: 1, conta_id: 1, situacao: 1, data: 1, sentido: 1, valor: 1 } },
      { name: 'conta_destino', key: { usuario_id: 1, conta_destino_id: 1, situacao: 1, data: 1, valor: 1 }, partialFilterExpression: { conta_destino_id: { $type: 'string' } } },
      { name: 'da_fatura', key: { usuario_id: 1, cartao_titular_id: 1, fatura_ref: 1, tipo: 1, sentido: 1, valor: 1 }, partialFilterExpression: { cartao_titular_id: { $type: 'string' } } },
      { name: 'ocorrencia', key: { usuario_id: 1, recorrencia_id: 1, ocorrencia: 1 }, unique: true, partialFilterExpression: { recorrencia_id: { $type: 'string' } } },
      { name: 'do_grupo', key: { usuario_id: 1, 'parcela.grupo_id': 1 }, partialFilterExpression: { 'parcela.grupo_id': { $type: 'string' } } },
      { name: 'do_emprestimo', key: { usuario_id: 1, emprestimo_id: 1 }, partialFilterExpression: { emprestimo_id: { $type: 'string' } } },
      { name: 'da_importacao', key: { usuario_id: 1, importacao_id: 1 }, partialFilterExpression: { importacao_id: { $type: 'string' } } },
      { name: 'do_banco', key: { usuario_id: 1, identificador_externo: 1 }, partialFilterExpression: { identificador_externo: { $type: 'string' } } },
      { name: 'do_estabelecimento', key: { usuario_id: 1, estabelecimento: 1, data: -1 } },
      { name: 'para_revisar', key: { usuario_id: 1, revisar: 1 }, partialFilterExpression: { revisar: true } },
      { name: 'pendentes', key: { usuario_id: 1, situacao: 1, data: 1 }, partialFilterExpression: { situacao: 'pendente' } },
    ],
  },
  recorrencias: {
    validacao: daPessoa({ ...VERSAO, tipo: umDe('despesa', 'receita'), fim: DIA_OU_NULO, assinatura: LOGICO, automatica: LOGICO, apagada: LOGICO, anteriores: { bsonType: 'array', items: { bsonType: 'object', required: Object.keys(VERSAO), properties: { ...VERSAO, ate: DIA } } }, excecoes: { bsonType: 'array' } }),
    indices: [{ name: 'da_pessoa', key: { usuario_id: 1 } }],
  },
  limites: {
    validacao: daPessoa({ categoria_id: ID_OU_NULO, valor: POSITIVO }),
    indices: [{ name: 'categoria', key: { usuario_id: 1, categoria_id: 1 }, unique: true }],
  },
  reservas: {
    validacao: daPessoa({ nome: TEXTO, meta: POSITIVO_OU_NULO, data_da_meta: DIA_OU_NULO, conta_id: ID_OU_NULO, guardado: ZERO_OU_MAIS, arquivada: LOGICO }),
    indices: [{ name: 'da_pessoa', key: { usuario_id: 1 } }],
  },
  movimentos_reserva: {
    validacao: daPessoa({ reserva_id: ID, tipo: umDe('guardar', 'retirar'), valor: POSITIVO, data: DIA, inicial: LOGICO }),
    indices: [
      { name: 'da_reserva', key: { usuario_id: 1, reserva_id: 1, data: -1 } },
      { name: 'por_data', key: { usuario_id: 1, data: 1 } },
    ],
  },
  emprestimos: {
    validacao: daPessoa({ sentido: umDe('peguei', 'emprestei'), pessoa: TEXTO, valor: POSITIVO, total: POSITIVO, parcelas: { ...NUMERO, minimum: 1, maximum: 360 }, data: DIA, previsao: DIA_OU_NULO, conta_id: ID_OU_NULO }),
    indices: [{ name: 'da_pessoa', key: { usuario_id: 1 } }],
  },
  importacoes: {
    validacao: daPessoa({ nome_do_arquivo: TEXTO, quantidade: ZERO_OU_MAIS, de: DIA, ate: DIA, criado_em: INSTANTE }),
    indices: [{ name: 'da_pessoa', key: { usuario_id: 1, criado_em: -1 } }],
  },
  mensagens: {
    validacao: daPessoa({ autor: umDe('pessoa', 'assistente'), texto: TEXTO, propostas: { bsonType: 'array' }, criado_em: INSTANTE }),
    indices: [
      { name: 'da_pessoa', key: { usuario_id: 1, criado_em: -1 } },
      { name: 'da_proposta', key: { usuario_id: 1, 'propostas.id': 1 } },
    ],
  },
  chaves_captura: {
    validacao: daPessoa({ nome: TEXTO, chave_hash: TEXTO, final: TEXTO, criado_em: INSTANTE }),
    indices: [
      { name: 'chave', key: { chave_hash: 1 }, unique: true },
      { name: 'da_pessoa', key: { usuario_id: 1 } },
    ],
  },
  capturas_recentes: {
    validacao: objeto({ _id: TEXTO, usuario_id: ID, lancamento_id: ID, expira_em: INSTANTE }),
    indices: [
      { name: 'da_pessoa', key: { usuario_id: 1 } },
      { name: 'vencidas', key: { expira_em: 1 }, expireAfterSeconds: 0 },
    ],
  },
  links_planilha: {
    validacao: daPessoa({ token_hash: TEXTO, criado_em: INSTANTE }),
    indices: [
      { name: 'token', key: { token_hash: 1 }, unique: true },
      { name: UM_POR_PESSOA, key: { usuario_id: 1 }, unique: true },
    ],
  },
  lixeira: {
    validacao: daPessoa({ lancamentos: { bsonType: 'array' }, expira_em: INSTANTE }),
    indices: [
      { name: 'da_pessoa', key: { usuario_id: 1 } },
      { name: 'vencida', key: { expira_em: 1 }, expireAfterSeconds: 0 },
    ],
  },
};

/** Muda quando um dia for preciso transformar dados antigos. */
export const VERSAO_DO_ESQUEMA = 1;

/**
 * Cria o que falta. Roda em toda partida e não dá erro se já existir. Quando nada mudou desde a
 * última vez, custa uma leitura só.
 */
export async function prepararBanco(db: Db, agora: Date): Promise<void> {
  const assinatura = createHash('sha256').update(JSON.stringify([VERSAO_DO_ESQUEMA, DEFINICOES])).digest('hex');
  const marca = db.collection<EsquemaDoc>('esquema');
  const atual = await marca.findOne({ _id: 'esquema' });
  if (atual?.assinatura === assinatura) return;

  const existentes = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const [nome, def] of Object.entries(DEFINICOES)) {
    const validator = { $jsonSchema: def.validacao };
    if (existentes.has(nome)) {
      await db.command({ collMod: nome, validator, validationLevel: 'moderate' });
    } else {
      try {
        await db.createCollection(nome, { validator, validationLevel: 'moderate' });
      } catch (erro) {
        // Dois servidores subindo juntos: o outro criou primeiro.
        if ((erro as { code?: number }).code !== 48) throw erro;
      }
    }
    await criarIndices(db, nome, def.indices);
  }
  await marca.updateOne(
    { _id: 'esquema' },
    { $set: { assinatura, versao: VERSAO_DO_ESQUEMA, aplicado_em: agora } },
    { upsert: true },
  );
}

/** Índice que já existe com o mesmo nome e outro formato: apaga o antigo e cria o novo. */
async function criarIndices(db: Db, nome: string, indices: IndexDescription[]): Promise<void> {
  const colecao = db.collection(nome);
  try {
    await colecao.createIndexes(indices);
  } catch (erro) {
    const codigo = (erro as { code?: number }).code;
    if (codigo !== 85 && codigo !== 86) throw erro;
    for (const indice of indices) {
      try {
        await colecao.createIndexes([indice]);
      } catch (outro) {
        const c = (outro as { code?: number }).code;
        if ((c !== 85 && c !== 86) || !indice.name) throw outro;
        await colecao.dropIndex(indice.name);
        await colecao.createIndexes([indice]);
      }
    }
  }
}
