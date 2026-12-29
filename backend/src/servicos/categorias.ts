import type { CategoriaDoc, RegraDeCategoriaDoc } from '../banco/documentos.ts';
import type { DadosDaPessoa } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import type { CorpoRecebido, RespostaEnviada } from '../contrato/index.ts';
import { simplificar } from '../dominio/texto.ts';
import { ErroDaApi, conflito, ehRepetido, invalido, naoEncontrada } from '../util/erros.ts';
import { novoId } from '../util/ids.ts';
import { categoriaFixa, categoriaParaApi } from './conversoes.ts';

const MAXIMO_DE_CATEGORIAS = 300;

export async function listarCategorias(c: Contexto): Promise<RespostaEnviada<'listarCategorias'>> {
  const categorias = await c.d.categorias.achar();
  return { categorias: categorias.sort((a, b) => a.ordem - b.ordem || (a._id < b._id ? -1 : 1)).map(categoriaParaApi) };
}

const nomeRepetido = () => new ErroDaApi(409, 'conflito', 'Já existe uma categoria com esse nome.', { campos: { nome: 'Já existe uma categoria com esse nome.' } });

/** A mãe precisa ser do mesmo tipo e não pode ser filha de outra: só existe um nível. */
function conferirMae(categorias: readonly CategoriaDoc[], maeId: string, tipo: CategoriaDoc['tipo'], propriaId: string | null): CategoriaDoc {
  const mae = categorias.find((x) => x._id === maeId);
  if (!mae) throw naoEncontrada('Essa categoria');
  if (mae._id === propriaId) throw invalido({ maeId: 'Uma categoria não pode ficar dentro dela mesma.' });
  if (mae.tipo !== tipo) throw invalido({ maeId: 'Escolha uma categoria do mesmo tipo.' });
  if (mae.mae_id !== null) throw invalido({ maeId: 'Essa já é uma subcategoria. Escolha uma principal.' });
  if (mae.arquivada) throw conflito(`A categoria ${mae.nome} está arquivada. Escolha outra.`);
  if (categoriaFixa(mae)) throw invalido({ maeId: `${mae.nome} não pode ter subcategoria.` });
  return mae;
}

export async function criarCategoria(c: Contexto, p: CorpoRecebido<'criarCategoria'>): Promise<CategoriaDoc> {
  const todas = await c.d.categorias.achar();
  const ja = todas.find((x) => x._id === p.id);
  if (ja) return ja;
  if (todas.length >= MAXIMO_DE_CATEGORIAS) throw conflito(`São no máximo ${MAXIMO_DE_CATEGORIAS} categorias. Apague alguma que não usa mais.`);
  if (todas.some((x) => !x.arquivada && x.tipo === p.tipo && simplificar(x.nome) === simplificar(p.nome))) throw nomeRepetido();
  const mae = p.maeId ? conferirMae(todas, p.maeId, p.tipo, null) : null;
  const cor = mae?.cor ?? p.cor;
  if (!cor) throw invalido({ cor: 'Escolha uma cor.' });
  const doc = {
    _id: p.id ?? novoId(),
    nome: p.nome,
    tipo: p.tipo,
    chave: null,
    icone: p.icone,
    cor,
    grupo: p.tipo === 'despesa' ? (p.grupo ?? mae?.grupo ?? 'desejo') : null,
    mae_id: mae?._id ?? null,
    arquivada: false,
    ordem: Math.max(-1, ...todas.map((x) => x.ordem)) + 1,
    criado_em: c.agora,
    atualizado_em: c.agora,
  };
  try {
    return await c.d.categorias.inserir(doc);
  } catch (erro) {
    if (!ehRepetido(erro)) throw erro;
    const outra = await c.d.categorias.porId(doc._id);
    if (!outra) throw conflito('Não consegui salvar. Feche, abra de novo e tente mais uma vez.');
    return outra;
  }
}

export async function mudarCategoria(c: Contexto, id: string, m: CorpoRecebido<'mudarCategoria'>): Promise<CategoriaDoc> {
  const todas = await c.d.categorias.achar();
  const atual = todas.find((x) => x._id === id);
  if (!atual) throw naoEncontrada('Essa categoria');
  const filhas = todas.filter((x) => x.mae_id === id);
  if (m.nome !== undefined && todas.some((x) => x._id !== id && !x.arquivada && x.tipo === atual.tipo && simplificar(x.nome) === simplificar(m.nome ?? ''))) throw nomeRepetido();
  if (m.arquivada === true && categoriaFixa(atual)) throw conflito(`${atual.nome} não pode ser arquivada: ela recebe o que não tem categoria.`);
  if (m.maeId && categoriaFixa(atual)) throw conflito(`${atual.nome} não pode ficar dentro de outra.`);
  if (m.maeId && filhas.length > 0) throw invalido({ maeId: 'Esta categoria tem subcategorias. Mova ou apague elas antes.' });
  const mae = m.maeId ? conferirMae(todas, m.maeId, atual.tipo, id) : null;

  const $set: Partial<CategoriaDoc> = { atualizado_em: c.agora };
  if (m.nome !== undefined) $set.nome = m.nome;
  if (m.icone !== undefined) $set.icone = m.icone;
  if (m.maeId !== undefined) $set.mae_id = mae?._id ?? null;
  if (m.grupo !== undefined && atual.tipo === 'despesa') $set.grupo = m.grupo;
  if (m.arquivada !== undefined) $set.arquivada = m.arquivada;
  // Subcategoria usa sempre a cor da principal.
  const ehFilha = (m.maeId === undefined ? atual.mae_id : m.maeId) != null;
  if (mae) $set.cor = mae.cor;
  else if (m.cor !== undefined && !ehFilha) $set.cor = m.cor;

  return c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    const nova = await d.categorias.mudar({ _id: id }, { $set });
    if (!nova) throw naoEncontrada('Essa categoria');
    if (filhas.length > 0 && $set.cor !== undefined) await d.categorias.atualizarVarios({ mae_id: id }, { $set: { cor: $set.cor } });
    // Filha que seguia o grupo da principal continua seguindo.
    if (filhas.length > 0 && $set.grupo !== undefined) await d.categorias.atualizarVarios({ mae_id: id, grupo: atual.grupo }, { $set: { grupo: $set.grupo } });
    if (m.arquivada === true) await d.categorias.atualizarVarios({ mae_id: id }, { $set: { arquivada: true, atualizado_em: c.agora } });
    if (m.arquivada === false && nova.mae_id !== null) await d.categorias.atualizarUm({ _id: nova.mae_id }, { $set: { arquivada: false, atualizado_em: c.agora } });
    return nova;
  });
}

/**
 * Sem dizer para onde mover: categoria em uso é arquivada (os lançamentos antigos ficam como estão)
 * e a que nunca foi usada some. Com `moverPara`, tudo passa para a outra e esta some.
 */
export async function apagarCategoria(c: Contexto, id: string, moverPara: string | undefined): Promise<'apagado' | 'arquivado'> {
  const todas = await c.d.categorias.achar();
  const atual = todas.find((x) => x._id === id);
  if (!atual) throw naoEncontrada('Essa categoria');
  if (categoriaFixa(atual)) throw conflito(`${atual.nome} não pode ser apagada: ela recebe o que não tem categoria.`);
  const filhas = todas.filter((x) => x.mae_id === id);

  if (moverPara) {
    const destino = todas.find((x) => x._id === moverPara);
    if (!destino) throw naoEncontrada('Essa categoria');
    if (destino._id === id) throw invalido({ moverPara: 'Escolha outra categoria.' });
    if (destino.tipo !== atual.tipo) throw invalido({ moverPara: 'Escolha uma categoria do mesmo tipo.' });
    if (destino.arquivada) throw conflito(`A categoria ${destino.nome} está arquivada. Escolha outra.`);
    await c.app.banco.transacao(async (t) => {
      const d = t.dados(c.d.usuarioId);
      await trocarCategoria(d, id, destino._id, c.agora);
      // As subcategorias acompanham, se o destino puder ter subcategoria.
      const novaMae = destino.mae_id === null && !categoriaFixa(destino) ? destino._id : null;
      if (filhas.length > 0) {
        await d.categorias.atualizarVarios(
          { mae_id: id, _id: { $ne: destino._id } },
          { $set: { mae_id: novaMae, ...(novaMae ? { cor: destino.cor } : {}), atualizado_em: c.agora } },
        );
        await d.categorias.atualizarVarios({ mae_id: id }, { $set: { mae_id: null, atualizado_em: c.agora } });
      }
      await d.limites.apagarVarios({ categoria_id: id });
      await d.categorias.apagarUm({ _id: id });
    });
    return 'apagado';
  }

  const usos = await Promise.all([
    c.d.lancamentos.existe({ categoria_id: id }),
    c.d.recorrencias.existe({ $or: [{ categoria_id: id }, { 'anteriores.categoria_id': id }] }),
  ]);
  if (usos.some(Boolean) || filhas.length > 0) {
    await c.app.banco.transacao(async (t) => {
      const d = t.dados(c.d.usuarioId);
      await d.categorias.atualizarVarios({ $or: [{ _id: id }, { mae_id: id }] }, { $set: { arquivada: true, atualizado_em: c.agora } });
      await d.regras_categoria.apagarVarios({ categoria_id: { $in: [id, ...filhas.map((f) => f._id)] } });
      await d.limites.apagarVarios({ categoria_id: { $in: [id, ...filhas.map((f) => f._id)] } });
    });
    return 'arquivado';
  }
  await c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    await d.regras_categoria.apagarVarios({ categoria_id: id });
    await d.limites.apagarVarios({ categoria_id: id });
    await d.categorias.apagarUm({ _id: id });
  });
  return 'apagado';
}

async function trocarCategoria(d: DadosDaPessoa, de: string, para: string, agora: Date): Promise<void> {
  await d.lancamentos.atualizarVarios({ categoria_id: de }, { $set: { categoria_id: para } });
  await d.recorrencias.atualizarVarios({ categoria_id: de }, { $set: { categoria_id: para, atualizado_em: agora } });
  await d.recorrencias.atualizarVarios({ 'anteriores.categoria_id': de }, { $set: { 'anteriores.$[v].categoria_id': para } }, [{ 'v.categoria_id': de }]);
  await d.regras_categoria.atualizarVarios({ categoria_id: de }, { $set: { categoria_id: para, atualizado_em: agora } });
}

// ---------------------------------------------------------------------------
// O que o app aprendeu
// ---------------------------------------------------------------------------

const regraParaApi = (r: RegraDeCategoriaDoc) => ({ id: r._id, estabelecimento: r.estabelecimento, categoriaId: r.categoria_id, atualizadaEm: r.atualizado_em.toISOString() });

export async function listarRegras(c: Contexto): Promise<RespostaEnviada<'listarRegras'>> {
  const regras = await c.d.regras_categoria.achar({}, { sort: { estabelecimento: 1 }, limit: 2000 });
  return { regras: regras.map(regraParaApi) };
}

export async function apagarRegra(c: Contexto, id: string): Promise<void> {
  if (!(await c.d.regras_categoria.apagarUm({ _id: id }))) throw naoEncontrada('Essa regra');
}

/** "Quer arrumar os antigos também?" Sim: todos os lançamentos do mesmo lugar mudam de categoria. */
export async function aplicarRegra(c: Contexto, p: CorpoRecebido<'aplicarRegra'>): Promise<number> {
  const categoria = await c.d.categorias.porId(p.categoriaId);
  if (!categoria) throw naoEncontrada('Essa categoria');
  if (categoria.arquivada) throw conflito(`A categoria ${categoria.nome} está arquivada. Escolha outra.`);
  await c.d.regras_categoria.mudar(
    { estabelecimento: p.estabelecimento },
    { $set: { categoria_id: categoria._id, atualizado_em: c.agora } },
    { criar: true, aoCriar: { _id: novoId(), criado_em: c.agora } },
  );
  return c.d.lancamentos.atualizarVarios(
    { estabelecimento: p.estabelecimento, tipo: categoria.tipo, categoria_id: { $ne: categoria._id } },
    { $set: { categoria_id: categoria._id, atualizado_em: c.agora } },
  );
}
