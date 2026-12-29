import { CheckCheck, CircleCheck, CircleDashed, PencilLine, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros, useRota } from '../../api/consultas.ts';
import { useHoje } from '../../api/pessoa.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { CorpoDaRota, Lancamento } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { Dinheiro } from '../../ui/Dinheiro.tsx';
import { Folha } from '../../ui/Folha.tsx';
import { Abrir, Etiqueta, Fila, Lista, Linha, Pilha, Recado, Soma, Somas } from '../../ui/Pecas.tsx';
import { dataCurta, dataFalada, mesPorExtenso, momento } from '../../util/datas.ts';
import { EditarLancamento } from './EditarLancamento.tsx';
import { IconeDoLancamento, lugarDoLancamento } from './LinhaDeLancamento.tsx';
import { apagarLancamento } from './apagar.ts';
import './gastos.css';

const NOMES: Record<Lancamento['tipo'], string> = { despesa: 'Gasto', receita: 'Entrada', transferencia: 'Transferência', pagamento_fatura: 'Pagamento de fatura', emprestimo: 'Empréstimo', ajuste: 'Ajuste de saldo' };
const ORIGENS: Partial<Record<Lancamento['origem'], string>> = { assistente: 'Assistente', recorrencia: 'Conta fixa', importacao: 'Arquivo importado', captura: 'Registro automático' };

/** Tudo de um lançamento, com editar, marcar como pago e apagar. */
export function FolhaDoLancamento({ de, aoFechar }: { de: Lancamento; aoFechar: () => void }) {
  const [aberta, setAberta] = useState(true);
  const [editando, setEditando] = useState(false);
  const [ocupado, setOcupado] = useState<'pago' | 'apagar' | 'conferir' | null>(null);
  const hoje = useHoje();
  const refs = useReferencias();
  const consulta = useRota('verLancamento', { parametros: { id: de.id } }, { ligada: aberta });
  const l = consulta.data?.lancamento ?? de;
  const parcelas = consulta.data?.parcelas ?? [];

  const fechar = () => {
    setAberta(false);
    setTimeout(aoFechar, 200);
  };
  const fazer = async (qual: NonNullable<typeof ocupado>, acao: () => Promise<boolean>) => {
    setOcupado(qual);
    try {
      if (await acao()) fechar();
    } catch (erro) {
      avisarErro(erro);
    } finally {
      setOcupado(null);
    }
  };
  const mudar = async (corpo: CorpoDaRota<'mudarLancamento'>, texto: string) => {
    await pedir('mudarLancamento', { parametros: { id: l.id }, corpo });
    atualizarNumeros();
    avisar(texto);
    return true;
  };

  const naConta = l.situacao !== 'na_fatura';
  const podePagar = naConta && (l.tipo === 'despesa' || l.tipo === 'receita');
  const entrada = l.sentido === 'entrada';
  if (editando) return <EditarLancamento de={l} parcelas={parcelas} aberta={aberta} aoVoltar={() => setEditando(false)} aoFechar={fechar} />;
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo={l.tipo === 'despesa' && entrada ? 'Estorno' : NOMES[l.tipo]}>
      <Pilha folga={5}>
        <div className="detalhe-topo">
          <IconeDoLancamento de={l} tamanho="grande" />
          <b className="detalhe-nome">{l.descricao}</b>
          <p className="detalhe-valor">
            <Dinheiro valor={l.valor} sinal={entrada && l.tipo !== 'transferencia'} tom={entrada && l.tipo !== 'transferencia' ? 'entrada' : undefined} />
          </p>
          {l.situacao === 'pendente' && <Etiqueta tom={l.data < hoje ? 'ruim' : 'atencao'}>{entrada ? 'A receber' : l.data < hoje ? 'Atrasado' : 'A pagar'}</Etiqueta>}
        </div>
        {l.revisar && (
          <Recado
            tom="atencao"
            titulo="Confira esta anotação"
            acao={
              <Botao pequeno icone={CheckCheck} ocupado={ocupado === 'conferir'} onClick={() => fazer('conferir', () => mudar({ revisar: false }, 'Conferido.'))}>
                Está certo
              </Botao>
            }
          >
            {l.motivoRevisar ?? 'Ela entrou sozinha e alguma coisa ficou em dúvida.'}
          </Recado>
        )}
        <Somas>
          <Soma rotulo="Quando">{dataFalada(l.data, hoje)}</Soma>
          <Soma rotulo={l.tipo === 'transferencia' ? 'De onde para onde' : l.cartaoId ? 'Cartão' : 'Conta'}>{lugarDoLancamento(l, refs)}</Soma>
          {l.faturaRef && <Soma rotulo="Fatura">{mesPorExtenso(l.faturaRef)}</Soma>}
          {l.categoriaId && <Soma rotulo="Categoria">{refs.categoria(l.categoriaId)?.nome ?? 'Outros'}</Soma>}
          {l.parcela && (
            <Soma rotulo="Parcela">
              {l.parcela.numero} de {l.parcela.total}
            </Soma>
          )}
          {l.parcela && parcelas.length > 0 && (
            <Soma rotulo="Compra inteira">
              <Dinheiro valor={parcelas.reduce((s, p) => s + p.valor, 0)} />
            </Soma>
          )}
          {ORIGENS[l.origem] && <Soma rotulo="Veio de">{ORIGENS[l.origem]}</Soma>}
          <Soma rotulo="Anotado em">{momento(l.criadoEm)}</Soma>
        </Somas>
        {l.observacao && <p className="detalhe-observacao">{l.observacao}</p>}

        <Fila>
          {podePagar && (
            <Botao
              jeito={l.situacao === 'pendente' ? 'principal' : 'secundario'}
              icone={l.situacao === 'pendente' ? CircleCheck : CircleDashed}
              ocupado={ocupado === 'pago'}
              onClick={() => fazer('pago', () => mudar({ pago: l.situacao === 'pendente' }, l.situacao === 'pendente' ? (entrada ? 'Marcado como recebido.' : 'Marcado como pago.') : entrada ? 'Voltou para a receber.' : 'Voltou para a pagar.'))}
            >
              {l.situacao === 'pendente' ? (entrada ? 'Já recebi' : 'Já paguei') : entrada ? 'Ainda não recebi' : 'Ainda não paguei'}
            </Botao>
          )}
          <Botao icone={PencilLine} onClick={() => setEditando(true)}>
            Editar
          </Botao>
          <Botao jeito="perigo" icone={Trash2} ocupado={ocupado === 'apagar'} onClick={() => fazer('apagar', () => apagarLancamento(l))}>
            Apagar
          </Botao>
        </Fila>

        {parcelas.length > 1 && (
          <Abrir rotulo={`Ver as ${parcelas.length} parcelas`}>
            <Lista>
              {parcelas.map((p) => (
                <Linha
                  key={p.id}
                  titulo={`${p.parcela?.numero ?? ''} de ${p.parcela?.total ?? ''}`}
                  detalhe={p.faturaRef ? `Fatura de ${mesPorExtenso(p.faturaRef)}` : dataCurta(p.data, hoje)}
                  fim={<Dinheiro valor={p.valor} />}
                  fimDetalhe={p.id === l.id ? 'Esta' : p.situacao === 'pago' ? 'Paga' : undefined}
                />
              ))}
            </Lista>
          </Abrir>
        )}
      </Pilha>
    </Folha>
  );
}

