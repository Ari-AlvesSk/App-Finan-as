import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros } from '../../api/consultas.ts';
import type { RespostaDaRota } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { reais } from '../../util/dinheiro.ts';
import { plural } from '../../util/texto.ts';
import { type Rascunho, abrirAnotar } from './abrir.ts';

/** Recado depois de salvar, com desfazer e um jeito rápido de anotar outro. */
export function avisarSalvo(texto: string, id: string, proximo: Partial<Rascunho>, extra?: { rotulo: string; fazer: () => void }): void {
  avisar(texto, {
    acoes: [
      {
        rotulo: 'Desfazer',
        fazer: () => {
          pedir('apagarLancamento', { parametros: { id }, busca: { escopo: 'todas' } })
            .then(() => {
              atualizarNumeros();
              avisar('Pronto, desfeito.');
            })
            .catch(avisarErro);
        },
      },
      extra ?? { rotulo: 'Anotar outro', fazer: () => abrirAnotar(proximo) },
    ],
  });
}

/** O recado depois de gravar um gasto ou uma entrada, com a oferta de corrigir os antigos. */
export function avisarGravado(feito: RespostaDaRota<'criarLancamento'>, tipo: 'despesa' | 'receita'): void {
  const primeiro = feito.lancamentos[0];
  if (!primeiro) return;
  const total = feito.lancamentos.reduce((s, l) => s + l.valor, 0);
  const vezes = primeiro.parcela ? ` em ${plural(feito.lancamentos.length, 'parcela', 'parcelas')}` : '';
  const { aprendizado } = feito;
  avisarSalvo(
    `Salvo: ${primeiro.descricao}, ${reais(total)}${vezes}.`,
    primeiro.id,
    { tipo },
    aprendizado && aprendizado.antigos > 0
      ? {
          rotulo: `Mudar ${plural(aprendizado.antigos, 'antigo', 'antigos')} também`,
          fazer: () => {
            pedir('aplicarRegra', { corpo: { estabelecimento: aprendizado.estabelecimento, categoriaId: aprendizado.categoriaId } })
              .then((r) => {
                atualizarNumeros();
                avisar(`Categoria trocada em ${plural(r.alterados, 'gasto antigo', 'gastos antigos')}.`);
              })
              .catch(avisarErro);
          },
        }
      : undefined,
  );
}
