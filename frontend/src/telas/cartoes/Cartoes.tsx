import { CreditCard, Ellipsis, Plus, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros, useRota } from '../../api/consultas.ts';
import { type CartaoDaLista, useReferencias } from '../../api/referencias.ts';
import type { ResumoDaFatura, RespostaDaRota } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao, BotaoDeIcone, BotaoDoTopo, BotaoLink } from '../../ui/Botao.tsx';
import { Dinheiro, DinheiroGrande, IconeDeCategoria, MarcaDoBanco, useDinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto, Vazio } from '../../ui/Estados.tsx';
import { Barra, Cartao, Fila, Grade, Linha, Lista, Pagina, Pilha, Recado } from '../../ui/Pecas.tsx';
import { escolher } from '../../ui/Perguntas.tsx';
import { type Data, dataCurta, mesCurto, nomeDoMes } from '../../util/datas.ts';
import { plural } from '../../util/texto.ts';
import { tirarDeUso } from '../contas/tirar.ts';
import { FolhaDoCartao } from './FolhaDoCartao.tsx';
import { PagarFatura } from './PagarFatura.tsx';
import { EtiquetaDaFatura, datasDaFatura, faturaDeAgora } from './situacao.tsx';
import './cartoes.css';

type Dados = RespostaDaRota<'listarCartoes'>;

/** Cartões, faturas de agora e compras parceladas. */
export default function Cartoes() {
  const consulta = useRota('listarCartoes');
  const [criando, setCriando] = useState(false);
  return (
    <Pagina titulo="Cartões" larga acoes={consulta.data && consulta.data.cartoes.length > 0 && <BotaoDoTopo icone={Plus} rotulo="Novo cartão" onClick={() => setCriando(true)} />}>
      <Espera de={consulta} esqueleto={<Esqueleto alto linhas={3} />}>
        {(d) => (d.cartoes.length === 0 ? <Nenhum criar={() => setCriando(true)} /> : <Conteudo de={d} />)}
      </Espera>
      {criando && <FolhaDoCartao aoFechar={() => setCriando(false)} />}
    </Pagina>
  );
}

const Nenhum = ({ criar }: { criar: () => void }) => (
  <Vazio
    icone={CreditCard}
    titulo="Nenhum cartão ainda"
    acao={
      <Botao jeito="principal" icone={Plus} onClick={criar}>
        Criar cartão
      </Botao>
    }
  >
    Com o cartão aqui, o app sabe em qual fatura cada compra cai e quanto vai sair da sua conta.
  </Vazio>
);

function Conteudo({ de: d }: { de: Dados }) {
  const [editando, setEditando] = useState<CartaoDaLista | null>(null);
  const [pagando, setPagando] = useState<ResumoDaFatura | null>(null);
  const principais = d.cartoes.filter((c) => !c.arquivado && c.titularId === null);
  const arquivados = d.cartoes.filter((c) => c.arquivado);
  const melhor = principais.length > 1 ? d.cartoes.find((c) => c.id === d.melhorCartao?.cartaoId) : undefined;
  return (
    <Pilha folga={5}>
      {melhor && d.melhorCartao && (
        <Recado tom="marca" icone={Sparkles} titulo={`Melhor cartão para comprar hoje: ${melhor.nome}`}>
          A compra só vence em {dataCurta(d.melhorCartao.vencimento, d.hoje)}, daqui a {plural(d.melhorCartao.diasAtePagar, 'dia', 'dias')}.
        </Recado>
      )}
      <Grade minimo="20rem" folga={3}>
        {principais.map((c) => (
          <BlocoDoCartao key={c.id} de={c} adicionais={d.cartoes.filter((a) => a.titularId === c.id && !a.arquivado)} hoje={d.hoje} aoEditar={setEditando} aoPagar={setPagando} />
        ))}
      </Grade>
      {d.parcelamentos.length > 0 && <Parceladas de={d.parcelamentos} />}
      {arquivados.length > 0 && <Arquivados de={arquivados} />}
      {editando && <FolhaDoCartao key={editando.id} de={editando} aoFechar={() => setEditando(null)} />}
      {pagando && <PagarFatura de={pagando} aoFechar={() => setPagando(null)} />}
    </Pilha>
  );
}

function BlocoDoCartao({ de: c, adicionais, hoje, aoEditar, aoPagar }: { de: CartaoDaLista; adicionais: CartaoDaLista[]; hoje: Data; aoEditar: (c: CartaoDaLista) => void; aoPagar: (f: ResumoDaFatura) => void }) {
  const refs = useReferencias();
  const texto = useDinheiro();
  const f = faturaDeAgora(c);
  const fechada = c.emAberto.length > 0;
  const opcoes = async (qual: CartaoDaLista) => {
    const r = await escolher({
      titulo: qual.nome,
      opcoes: [
        { valor: 'editar', rotulo: 'Mudar limite, dias e nome' },
        { valor: 'tirar', rotulo: 'Apagar ou arquivar', perigo: true },
      ],
    });
    if (r === 'editar') aoEditar(qual);
    if (r === 'tirar') await tirarDeUso('cartao', { ...qual, arquivada: qual.arquivado }, refs);
  };
  return (
    <Cartao className="credito">
      <div className="credito-topo">
        <MarcaDoBanco de={c} />
        <h2>
          {c.nome}
          {c.final && <small>final {c.final}</small>}
        </h2>
        <BotaoDeIcone icone={Ellipsis} rotulo={`Opções do cartão ${c.nome}`} onClick={() => void opcoes(c)} />
      </div>
      {f && (
        <Link to={`/cartoes/${c.id}/${f.ref}`} className="credito-fatura">
          <span className="credito-linha">
            <span className="texto-suave">Fatura de {nomeDoMes(f.ref)}</span>
            <EtiquetaDaFatura de={f} />
          </span>
          <b>
            <DinheiroGrande valor={fechada ? f.falta : f.total} />
          </b>
          <span className="texto-suave texto-pequeno">
            {datasDaFatura(f, hoje)}
            {!fechada && f.previsto > 0 && `. Ainda entram ${texto(f.previsto)} de contas fixas.`}
          </span>
        </Link>
      )}
      {c.limite !== null && c.limiteDisponivel !== null && (
        <div className="credito-limite">
          <Barra porcentagem={(c.limiteUsado / c.limite) * 100} alerta={c.limiteDisponivel <= 0 ? 'estourou' : c.limiteUsado / c.limite >= 0.8 ? 'atencao' : 'tranquilo'} rotulo="Quanto do limite está em uso" />
          <p className="texto-suave texto-pequeno">
            {c.limiteDisponivel >= 0 ? `Livre: ${texto(c.limiteDisponivel)} de ${texto(c.limite)}` : `Passou ${texto(-c.limiteDisponivel)} do limite de ${texto(c.limite)}`}
          </p>
        </div>
      )}
      {c.cabeNaProxima !== null && (
        <p className="texto-pequeno">
          {c.cabeNaProxima > 0 ? (
            <>
              Dá para gastar mais <b>{texto(c.cabeNaProxima)}</b> nele sem apertar quando a fatura vencer.
            </>
          ) : (
            'Melhor não comprar mais nele agora: a próxima fatura já aperta as suas contas.'
          )}
        </p>
      )}
      {adicionais.map((a) => (
        <div key={a.id} className="credito-adicional">
          <MarcaDoBanco de={a} tamanho="mini" />
          <span>
            {a.nome}
            <small>
              adicional{a.final && `, final ${a.final}`}
            </small>
          </span>
          <BotaoDeIcone icone={Ellipsis} rotulo={`Opções do cartão ${a.nome}`} tamanho="pequeno" onClick={() => void opcoes(a)} />
        </div>
      ))}
      {f && (
        <Fila>
          {fechada && f.falta > 0 && (
            <Botao jeito="principal" pequeno onClick={() => aoPagar(f)}>
              Pagar fatura
            </Botao>
          )}
          <BotaoLink pequeno to={`/cartoes/${c.id}/${f.ref}`}>
            Ver compras
          </BotaoLink>
        </Fila>
      )}
    </Cartao>
  );
}

function Parceladas({ de }: { de: Dados['parcelamentos'] }) {
  const refs = useReferencias();
  const texto = useDinheiro();
  const falta = de.reduce((s, p) => s + p.falta, 0);
  return (
    <Cartao titulo="Compras parceladas" justo>
      <Lista>
        {de.map((p) => (
          <Linha
            key={p.grupoId}
            inicio={<IconeDeCategoria de={refs.categoria(p.categoriaId)} />}
            titulo={p.descricao}
            detalhe={`${p.pagas} de ${p.parcelas} pagas, até ${mesCurto(p.termina, true)}. Falta ${texto(p.falta)}`}
            fim={<Dinheiro valor={p.valorDaParcela} />}
            fimDetalhe="por mês"
            para={`/gastos?mes=todos&busca=${encodeURIComponent(p.descricao)}`}
          />
        ))}
      </Lista>
      {de.length > 1 && <p className="credito-total">Falta pagar {texto(falta)} em parcelas.</p>}
    </Cartao>
  );
}

function Arquivados({ de }: { de: CartaoDaLista[] }) {
  const voltar = async (c: CartaoDaLista) => {
    try {
      await pedir('mudarCartao', { parametros: { id: c.id }, corpo: { arquivado: false } });
      atualizarNumeros();
      avisar(`${c.nome} voltou para os seus cartões.`);
    } catch (erro) {
      avisarErro(erro);
    }
  };
  return (
    <Cartao titulo="Arquivados" justo>
      <Lista>
        {de.map((c) => (
          <Linha
            key={c.id}
            inicio={<MarcaDoBanco de={c} />}
            titulo={c.nome}
            detalhe={c.final ? `final ${c.final}` : undefined}
            acao={
              <Botao pequeno onClick={() => void voltar(c)}>
                Usar de novo
              </Botao>
            }
          />
        ))}
      </Lista>
    </Cartao>
  );
}
