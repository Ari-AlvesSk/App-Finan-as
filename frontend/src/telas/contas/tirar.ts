import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros, consultas } from '../../api/consultas.ts';
import { ErroDaApi } from '../../api/erros.ts';
import type { Referencias } from '../../api/referencias.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { confirmar, escolher } from '../../ui/Perguntas.tsx';

/**
 * Tira de uso uma conta ou um cartão. Sem histórico, é apagado; com histórico, vai para as
 * arquivadas. Se ainda existir conta fixa ou reserva ligada, pergunta para onde ela vai.
 */
export async function tirarDeUso(qual: 'conta' | 'cartao', de: { id: string; nome: string; arquivada: boolean }, refs: Referencias): Promise<boolean> {
  const artigo = qual === 'conta' ? 'a' : 'o';
  const ele = qual === 'conta' ? 'ela' : 'ele';
  const sim = await confirmar({
    titulo: `Tirar ${de.nome}?`,
    texto: de.arquivada
      ? `Só dá para apagar de vez se não houver nenhuma anotação n${ele}. Com histórico, ${ele} continua guardad${artigo} aqui.`
      : `Se houver anotações, ${ele} sai das escolhas e o histórico fica guardado. Se nunca foi usad${artigo}, é apagad${artigo} de vez.`,
    sim: qual === 'conta' ? 'Tirar conta' : 'Tirar cartão',
    perigo: true,
  });
  if (!sim) return false;
  const chamar = (moverPara?: string) => pedir(qual === 'conta' ? 'apagarConta' : 'apagarCartao', { parametros: { id: de.id }, busca: moverPara ? { moverPara } : {} });
  try {
    let r;
    try {
      r = await chamar();
    } catch (erro) {
      if (!(erro instanceof ErroDaApi) || erro.codigo !== 'precisa_mover') throw erro;
      const contas = refs.contas.filter((c) => !c.arquivada && c.id !== de.id).map((c) => ({ valor: c.id, rotulo: c.nome, detalhe: 'Conta' }));
      const cartoes = qual === 'conta' ? [] : refs.cartoes.filter((c) => !c.arquivado && c.id !== de.id).map((c) => ({ valor: c.id, rotulo: c.nome, detalhe: 'Cartão' }));
      const para = await escolher({ titulo: 'Para onde vai?', texto: erro.message, opcoes: [...cartoes, ...contas] });
      if (!para) return false;
      r = await chamar(para);
    }
    atualizarNumeros();
    // A conta principal pode ter mudado.
    void consultas.invalidateQueries({ queryKey: ['eu'] });
    avisar(r.resultado === 'apagado' ? `${de.nome} foi apagad${artigo}.` : `${de.nome} foi arquivad${artigo}. O histórico continua guardado.`);
    return true;
  } catch (erro) {
    avisarErro(erro);
    return false;
  }
}
