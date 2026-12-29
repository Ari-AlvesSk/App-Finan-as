import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros } from '../../api/consultas.ts';
import type { Lancamento, RespostaDaRota } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { escolher } from '../../ui/Perguntas.tsx';
import { plural } from '../../util/texto.ts';

export type Escopo = 'esta' | 'proximas' | 'todas';

/** Compra parcelada: a mudança vale para qual parte dela? Sem parcela, vale para este mesmo. */
export async function perguntarEscopo(l: Lancamento, verbo: 'Mudar' | 'Apagar'): Promise<Escopo | null> {
  if (!l.parcela) return 'esta';
  const { numero, total } = l.parcela;
  return escolher<Escopo>({
    titulo: `${verbo} qual parte?`,
    texto: `${l.descricao} está em ${total} parcelas. Esta é a ${numero}ª.`,
    opcoes: [
      { valor: 'esta', rotulo: `Só esta parcela (${numero} de ${total})` },
      ...(numero < total ? [{ valor: 'proximas' as const, rotulo: 'Esta e as próximas' }] : []),
      { valor: 'todas', rotulo: 'Todas as parcelas', detalhe: 'A compra inteira', ...(verbo === 'Apagar' ? { perigo: true } : {}) },
    ],
  });
}

export function avisarApagado(r: { quantidade: number; desfazerId: string | null }, texto = `${plural(r.quantidade, 'anotação apagada', 'anotações apagadas')}.`): void {
  const { desfazerId } = r;
  avisar(texto, {
    acoes: desfazerId
      ? [
          {
            rotulo: 'Desfazer',
            fazer: () => {
              pedir('desfazerLancamentos', { corpo: { desfazerId } })
                .then(() => {
                  atualizarNumeros();
                  avisar('Pronto, voltou.');
                })
                .catch(avisarErro);
            },
          },
        ]
      : [],
  });
}

/** Apaga sem perguntar "tem certeza": dá para desfazer no aviso. */
export async function apagarLancamento(l: Lancamento): Promise<boolean> {
  const escopo = await perguntarEscopo(l, 'Apagar');
  if (!escopo) return false;
  const r: RespostaDaRota<'apagarLancamento'> = await pedir('apagarLancamento', { parametros: { id: l.id }, busca: { escopo } });
  atualizarNumeros();
  avisarApagado(r, r.quantidade > 1 ? `${l.descricao}: ${plural(r.quantidade, 'parcela apagada', 'parcelas apagadas')}.` : `${l.descricao} foi apagado.`);
  return true;
}
