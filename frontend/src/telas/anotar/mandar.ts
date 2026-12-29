import { atualizarNumeros } from '../../api/consultas.ts';
import { ehPassageiro } from '../../api/erros.ts';
import { type NaFila, type Pedido, entregar, porNaFila, tirarDaFila } from '../../api/fila.ts';
import { paraOnde } from '../../api/referencias.ts';
import { estadoDoServidor } from '../../api/servidor.ts';
import { type RespostaDaRota, rotas } from '../../contrato/index.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { type EstadoDoFormulario, conferir } from '../../ui/Formulario.tsx';
import { type Rascunho, RASCUNHO_VAZIO, abrirAnotar } from './abrir.ts';

/**
 * Manda a anotação. Sem internet, ou com o servidor dormindo, guarda no aparelho e devolve
 * "guardada": a pessoa não precisa esperar para continuar a vida.
 */
export async function mandar<P extends Pedido>(formulario: EstadoDoFormulario, pedido: P): Promise<RespostaDaRota<P['rota']> | 'guardada' | null> {
  const problemas = conferir(rotas[pedido.rota].corpo, pedido.corpo);
  if (Object.keys(problemas).length > 0) {
    formulario.recusar(problemas);
    return null;
  }
  const guardar = (jaTentou = false) => {
    if (!porNaFila(pedido, jaTentou)) avisar('Seu navegador não deixa guardar no aparelho. Não feche o app até a conexão voltar.', { tipo: 'erro', dura: 15_000 });
    return 'guardada' as const;
  };
  return formulario.executar(async () => {
    const { fase } = estadoDoServidor();
    if (fase !== 'no_ar' && fase !== 'verificando') return guardar();
    try {
      const r = await entregar(pedido, fase === 'no_ar' ? 15_000 : 5_000);
      if (pedido.corpo.id) tirarDaFila(pedido.corpo.id);
      atualizarNumeros();
      return r;
    } catch (erro) {
      if (!ehPassageiro(erro)) throw erro;
      return guardar(true);
    }
  });
}

export function avisarGuardada(tipo: Rascunho['tipo']): void {
  avisar(navigator.onLine ? 'Guardado no aparelho. Eu envio assim que o servidor responder.' : 'Guardado no aparelho. Eu envio assim que a internet voltar.', {
    acoes: [{ rotulo: 'Anotar outro', fazer: () => abrirAnotar({ tipo }) }],
  });
}

/** A anotação da fila de volta para o formulário, para corrigir. Salvar troca a antiga por ela. */
export function rascunhoDaFila(i: NaFila): Rascunho {
  if (i.rota === 'transferir') {
    const c = i.corpo;
    return { ...RASCUNHO_VAZIO, id: i.id, tipo: 'transferencia', valor: c.valor, data: c.data, onde: { tipo: 'conta', id: c.deContaId }, para: c.paraContaId, descricao: c.descricao ?? '', observacao: c.observacao ?? '' };
  }
  const c = i.corpo;
  return {
    ...RASCUNHO_VAZIO,
    id: i.id,
    tipo: c.tipo,
    valor: c.valor,
    data: c.data,
    descricao: c.descricao,
    onde: paraOnde(c),
    categoriaId: c.categoriaId ?? null,
    parcelas: c.parcelas?.quantidade ?? 1,
    aPartirDa: c.parcelas?.aPartirDa ?? 1,
    pago: c.pago ?? null,
    estorno: c.estorno ?? false,
    faturaRef: c.faturaRef ?? null,
    observacao: c.observacao ?? '',
  };
}
