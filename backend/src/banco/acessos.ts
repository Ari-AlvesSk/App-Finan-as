import type { ClientSession, Collection, Db, UpdateFilter } from 'mongodb';
import type { ChaveDeCapturaDoc, LinkDaPlanilhaDoc, SessaoDoc, TokenDoc, UsoDaIADoc, UsuarioDoc } from './documentos.ts';
import { apagarTudoDaPessoa } from './escopo.ts';

/**
 * Consultas de antes de saber quem é a pessoa (login, token, chave) e as do site inteiro. Todas
 * procuram por um segredo ou pelo id que já foi conferido, nunca por algo que o cliente escolhe.
 */
export class Acessos {
  readonly #db: Db;
  readonly #sessao: ClientSession | undefined;

  constructor(db: Db, sessao?: ClientSession) {
    this.#db = db;
    this.#sessao = sessao;
  }

  get #opcoes(): { session?: ClientSession } {
    return this.#sessao ? { session: this.#sessao } : {};
  }
  get #usuarios(): Collection<UsuarioDoc> {
    return this.#db.collection<UsuarioDoc>('usuarios');
  }
  get #sessoes(): Collection<SessaoDoc> {
    return this.#db.collection<SessaoDoc>('sessoes');
  }
  get #tokens(): Collection<TokenDoc> {
    return this.#db.collection<TokenDoc>('tokens');
  }

  // Pessoas
  pessoaPorEmail(emailNormalizado: string): Promise<UsuarioDoc | null> {
    return this.#usuarios.findOne({ email_normalizado: emailNormalizado }, this.#opcoes);
  }
  pessoaPorId(id: string): Promise<UsuarioDoc | null> {
    return this.#usuarios.findOne({ _id: id }, this.#opcoes);
  }
  async criarPessoa(doc: UsuarioDoc): Promise<void> {
    await this.#usuarios.insertOne(doc, this.#opcoes);
  }
  /** `seAinda`: só muda se a pessoa continua assim. null quando outro pedido passou na frente. */
  mudarPessoa(id: string, mudanca: UpdateFilter<UsuarioDoc>, seAinda: Pick<UsuarioDoc, 'codigo_recuperacao_hash'> | null = null): Promise<UsuarioDoc | null> {
    return this.#usuarios.findOneAndUpdate({ ...seAinda, _id: id }, mudanca, { returnDocument: 'after', ...this.#opcoes });
  }
  /** null quando os primeiros passos já tinham sido feitos. */
  terminarPrimeirosPassos(id: string, agora: Date): Promise<UsuarioDoc | null> {
    return this.#usuarios.findOneAndUpdate(
      { _id: id, primeiros_passos_feitos: false },
      { $set: { primeiros_passos_feitos: true, atualizado_em: agora } },
      { returnDocument: 'after', ...this.#opcoes },
    );
  }
  /** Marca o dia em que as contas automáticas foram lançadas, se ninguém mexeu nelas enquanto isso. */
  async marcarRecorrencias(id: string, versao: number, dia: string): Promise<void> {
    await this.#usuarios.updateOne({ _id: id, recorrencias_versao: versao }, { $set: { recorrencias_processadas_em: dia } }, this.#opcoes);
  }
  /** As contas fixas mudaram: refaz na próxima leitura. */
  refazerRecorrencias(id: string): Promise<UsuarioDoc | null> {
    return this.mudarPessoa(id, { $set: { recorrencias_processadas_em: null }, $inc: { recorrencias_versao: 1 } });
  }
  /** Apaga a pessoa e tudo o que é dela. */
  async excluirPessoa(id: string, sessao: ClientSession): Promise<void> {
    await apagarTudoDaPessoa(this.#db, id, sessao);
    await this.#sessoes.deleteMany({ usuario_id: id }, { session: sessao });
    await this.#tokens.deleteMany({ usuario_id: id }, { session: sessao });
    await this.#db.collection<UsoDaIADoc>('uso_ia').deleteMany({ usuario_id: id }, { session: sessao });
    await this.#usuarios.deleteOne({ _id: id }, { session: sessao });
  }

  // Sessões
  async criarSessao(doc: SessaoDoc): Promise<void> {
    await this.#sessoes.insertOne(doc, this.#opcoes);
  }
  /** Sessão e pessoa numa consulta só: roda em todo pedido. */
  async sessaoPorToken(tokenHash: string): Promise<{ sessao: SessaoDoc; pessoa: UsuarioDoc } | null> {
    const [achada] = await this.#sessoes
      .aggregate<SessaoDoc & { pessoa: UsuarioDoc[] }>([
        { $match: { token_hash: tokenHash } },
        { $limit: 1 },
        { $lookup: { from: 'usuarios', localField: 'usuario_id', foreignField: '_id', as: 'pessoa' } },
      ])
      .toArray();
    if (!achada) return null;
    const { pessoa, ...sessao } = achada;
    return pessoa[0] ? { sessao, pessoa: pessoa[0] } : null;
  }
  async renovarSessao(id: string, usadoEm: Date, expiraEm: Date): Promise<void> {
    await this.#sessoes.updateOne({ _id: id }, { $set: { usado_em: usadoEm, expira_em: expiraEm } });
  }
  sessoesDaPessoa(usuarioId: string, agora: Date): Promise<SessaoDoc[]> {
    return this.#sessoes.find({ usuario_id: usuarioId, expira_em: { $gt: agora } }, { sort: { usado_em: -1 }, limit: 100 }).toArray();
  }
  async apagarSessao(usuarioId: string, id: string): Promise<boolean> {
    return (await this.#sessoes.deleteOne({ _id: id, usuario_id: usuarioId }, this.#opcoes)).deletedCount > 0;
  }
  /** Encerra todas, menos a informada. */
  async apagarOutrasSessoes(usuarioId: string, menos: string | null): Promise<number> {
    return (await this.#sessoes.deleteMany({ usuario_id: usuarioId, ...(menos ? { _id: { $ne: menos } } : {}) }, this.#opcoes)).deletedCount;
  }

  // Tokens de uso único
  async criarToken(doc: TokenDoc): Promise<void> {
    await this.#tokens.deleteMany({ usuario_id: doc.usuario_id, tipo: doc.tipo });
    await this.#tokens.insertOne(doc);
  }
  /** Pega e apaga: não dá para usar duas vezes, nem com dois pedidos juntos. */
  gastarToken(tokenHash: string, tipo: TokenDoc['tipo'], agora: Date): Promise<TokenDoc | null> {
    return this.#tokens.findOneAndDelete({ token_hash: tokenHash, tipo, expira_em: { $gt: agora } }, this.#opcoes);
  }
  async apagarTokens(usuarioId: string): Promise<void> {
    await this.#tokens.deleteMany({ usuario_id: usuarioId }, this.#opcoes);
  }

  // Chave de captura e link da planilha: o segredo diz quem é a pessoa
  async pessoaDaChave(chaveHash: string, agora: Date): Promise<UsuarioDoc | null> {
    const chave = await this.#db
      .collection<ChaveDeCapturaDoc>('chaves_captura')
      .findOneAndUpdate({ chave_hash: chaveHash }, { $set: { usada_em: agora } }, { projection: { usuario_id: 1 } });
    return chave ? this.pessoaPorId(chave.usuario_id) : null;
  }
  async pessoaDoLink(tokenHash: string, agora: Date): Promise<UsuarioDoc | null> {
    const link = await this.#db
      .collection<LinkDaPlanilhaDoc>('links_planilha')
      .findOneAndUpdate({ token_hash: tokenHash }, { $set: { usado_em: agora } }, { projection: { usuario_id: 1 } });
    return link ? this.pessoaPorId(link.usuario_id) : null;
  }

  // Uso da IA
  /**
   * Conta um pedido, se ainda couber no limite. Duas gravações condicionais: não passa do limite
   * nem com vários pedidos juntos.
   */
  async reservarPedidoDeIA(contador: { id: string; usuarioId: string | null; limite: number; agora: Date; expiraEm: Date }): Promise<number | null> {
    if (contador.limite <= 0) return null;
    try {
      const doc = await this.#db.collection<UsoDaIADoc>('uso_ia').findOneAndUpdate(
        { _id: contador.id, pedidos: { $lt: contador.limite } },
        {
          $inc: { pedidos: 1 },
          $set: { atualizado_em: contador.agora },
          $setOnInsert: { usuario_id: contador.usuarioId, tokens_entrada: 0, tokens_saida: 0, tokens_cache: 0, expira_em: contador.expiraEm },
        },
        { upsert: true, returnDocument: 'after' },
      );
      return doc?.pedidos ?? null;
    } catch (erro) {
      // Já existe e está no limite: o upsert tenta criar outro com o mesmo id e falha.
      if ((erro as { code?: number }).code === 11000) return null;
      throw erro;
    }
  }
  async devolverPedidoDeIA(id: string): Promise<void> {
    await this.#db.collection<UsoDaIADoc>('uso_ia').updateOne({ _id: id, pedidos: { $gt: 0 } }, { $inc: { pedidos: -1 } });
  }
  async somarTokensDeIA(ids: readonly string[], uso: { entrada: number; saida: number; cache: number }): Promise<void> {
    await this.#db
      .collection<UsoDaIADoc>('uso_ia')
      .updateMany({ _id: { $in: [...ids] } }, { $inc: { tokens_entrada: uso.entrada, tokens_saida: uso.saida, tokens_cache: uso.cache } });
  }
  async pedidosDeIA(id: string): Promise<number> {
    return (await this.#db.collection<UsoDaIADoc>('uso_ia').findOne({ _id: id }, { projection: { pedidos: 1 } }))?.pedidos ?? 0;
  }
}
