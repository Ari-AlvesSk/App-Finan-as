import { CircleCheck, ReceiptText } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { useRota } from '../../api/consultas.ts';
import { useHoje } from '../../api/pessoa.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { Lancamento, OcorrenciaPrevista, RespostaDaRota } from '../../contrato/index.ts';
import { Botao } from '../../ui/Botao.tsx';
import { Destaque } from '../../ui/Destaque.tsx';
import { Dinheiro, IconeDeCategoria } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto, Vazio } from '../../ui/Estados.tsx';
import { Icone } from '../../ui/Icone.tsx';
import { Cartao, ComLado, Linha, Lista, Pagina, Pilha, Soma, Somas, TrocaDeMes } from '../../ui/Pecas.tsx';
import { dataCurta, mesDe, nomeDoMes } from '../../util/datas.ts';
import { porcento } from '../../util/dinheiro.ts';
import { FolhaDaPrevista } from '../gastos/FolhaDaPrevista.tsx';
import { FolhaDoLancamento } from '../gastos/FolhaDoLancamento.tsx';
import { LinhaDaPrevista, LinhaDeLancamento } from '../gastos/LinhaDeLancamento.tsx';
import { PagarFatura } from './PagarFatura.tsx';
import { EtiquetaDaFatura, datasDaFatura, faturaDeAgora } from './situacao.tsx';
import './cartoes.css';

type Dados = RespostaDaRota<'verFatura'>;

/** Uma fatura por dentro: as compras, o que ainda entra e os pagamentos. */
export default function Fatura() {
  const { id = '', ref } = useParams();
  const refs = useReferencias();
  const hoje = useHoje();
  const cartao = refs.cartao(id);
  const principal = refs.cartao(cartao?.titularId) ?? cartao;
  const agora = (principal && faturaDeAgora(principal)?.ref) ?? mesDe(hoje);
  const mes = ref ?? agora;
  const consulta = useRota('verFatura', { parametros: { id, ref: mes } }, { ligada: ref !== undefined || refs.prontas, manterAnterior: true });
  const ir = useNavigate();
  return (
    <Pagina titulo={`Fatura ${principal?.nome ?? ''}`.trim()} voltar="/cartoes" larga>
      <Espera de={consulta} esqueleto={<Esqueleto alto linhas={5} />}>
        {(d) => <Conteudo de={d} troca={<TrocaDeMes mes={mes} atual={agora} aoMudar={(m) => void ir(`/cartoes/${id}/${m}`, { replace: true, preventScrollReset: true })} />} />}
      </Espera>
    </Pagina>
  );
}

function Conteudo({ de: d, troca }: { de: Dados; troca: ReactNode }) {
  const [pagando, setPagando] = useState(false);
  const { fatura: f, hoje } = d;
  return (
    <ComLado
      lado={
        <>
          {troca}
          <Destaque
            rotulo={`Fatura de ${nomeDoMes(f.ref)}`}
            valor={f.total}
            depois={
              <span className="fatura-quando">
                <EtiquetaDaFatura de={f} />
                {datasDaFatura(f, hoje)}
              </span>
            }
          />
          {(f.pago > 0 || f.previsto > 0) && (
            <Cartao>
              <Somas>
                {f.pago > 0 && (
                  <Soma rotulo="Já foi pago">
                    <Dinheiro valor={-f.pago} />
                  </Soma>
                )}
                {f.pago > 0 && (
                  <Soma rotulo="Falta pagar" forte>
                    <Dinheiro valor={f.falta} />
                  </Soma>
                )}
                {f.previsto > 0 && (
                  <Soma rotulo="Contas fixas que ainda vão cair aqui">
                    <Dinheiro valor={f.previsto} />
                  </Soma>
                )}
              </Somas>
            </Cartao>
          )}
          {f.falta > 0 ? (
            <Botao jeito={f.situacao === 'aberta' ? 'secundario' : 'principal'} largo onClick={() => setPagando(true)}>
              {f.situacao === 'aberta' ? 'Pagar adiantado' : 'Pagar fatura'}
            </Botao>
          ) : (
            f.situacao === 'paga' && (
              <p className="tudo-pago">
                <Icone de={CircleCheck} />
                Tudo pago nesta fatura.
              </p>
            )
          )}
          <p className="texto-suave texto-pequeno">
            Entram aqui as compras feitas de {dataCurta(f.inicio, hoje)} a {dataCurta(f.fim, hoje)}.
          </p>
        </>
      }
      fim={d.porCategoria.length > 0 && <PorCategoria de={d} />}
    >
      <Itens de={d} />
      {pagando && <PagarFatura de={f} aoFechar={() => setPagando(false)} />}
      {f.total === 0 && d.previstas.length === 0 && d.compras.length === 0 && (
        <Vazio icone={ReceiptText} titulo="Nenhuma compra nesta fatura">
          As compras feitas nesses dias aparecem aqui sozinhas.
        </Vazio>
      )}
    </ComLado>
  );
}

function PorCategoria({ de: d }: { de: Dados }) {
  const refs = useReferencias();
  return (
    <Cartao titulo="Por categoria" justo className="fatura-categorias">
      <Lista>
        {d.porCategoria.slice(0, 6).map((c) => (
          <Linha
            key={c.categoriaId ?? 'sem'}
            inicio={<IconeDeCategoria de={refs.categoria(c.categoriaId)} tamanho="pequeno" />}
            titulo={refs.categoria(c.categoriaId)?.nome ?? 'Sem categoria'}
            detalhe={`${porcento(c.total, d.fatura.total)}% da fatura`}
            fim={<Dinheiro valor={c.total} />}
          />
        ))}
      </Lista>
    </Cartao>
  );
}

function Itens({ de: d }: { de: Dados }) {
  const [aberto, setAberto] = useState<Lancamento | null>(null);
  const [prevista, setPrevista] = useState<OcorrenciaPrevista | null>(null);
  const linha = (l: Lancamento) => <LinhaDeLancamento key={l.id} de={l} hoje={d.hoje} comData="compra" semLugar aoTocar={() => setAberto(l)} />;
  return (
    <Pilha folga={4}>
      {d.compras.length > 0 && (
        <Cartao titulo="Compras" justo>
          <Lista>{d.compras.map(linha)}</Lista>
        </Cartao>
      )}
      {d.previstas.length > 0 && (
        <Cartao titulo="Ainda vai cair aqui" justo>
          <Lista>
            {d.previstas.map((p) => (
              <LinhaDaPrevista key={`${p.recorrenciaId}${p.ocorrencia}`} de={p} hoje={d.hoje} comData semLugar aoTocar={() => setPrevista(p)} />
            ))}
          </Lista>
        </Cartao>
      )}
      {d.pagamentos.length > 0 && (
        <Cartao titulo="Pagamentos" justo>
          <Lista>{d.pagamentos.map(linha)}</Lista>
        </Cartao>
      )}
      {aberto && <FolhaDoLancamento key={aberto.id} de={aberto} aoFechar={() => setAberto(null)} />}
      {prevista && <FolhaDaPrevista key={`${prevista.recorrenciaId}${prevista.ocorrencia}`} de={prevista} aoFechar={() => setPrevista(null)} />}
    </Pilha>
  );
}
