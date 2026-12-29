import { CalendarClock, Plus } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useRota } from '../../api/consultas.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { OcorrenciaPrevista, Recorrencia, RespostaDaRota } from '../../contrato/index.ts';
import { Botao, BotaoDoTopo } from '../../ui/Botao.tsx';
import { Dinheiro, DinheiroGrande, IconeDeCategoria, useDinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto, Vazio } from '../../ui/Estados.tsx';
import { Abas, Cartao, Etiqueta, Linha, Lista, Numero, Numeros, Pagina, Pilha } from '../../ui/Pecas.tsx';
import { type Data, quando } from '../../util/datas.ts';
import { FolhaDaPrevista } from '../gastos/FolhaDaPrevista.tsx';
import { FolhaDaRecorrencia } from './FolhaDaRecorrencia.tsx';

const VER = ['tudo', 'contas', 'assinaturas', 'rendas'] as const;
type Ver = (typeof VER)[number];
const NOMES: Record<Ver, string> = { tudo: 'Tudo', contas: 'Contas', assinaturas: 'Assinaturas', rendas: 'Rendas' };
const servem: Record<Ver, (r: Recorrencia) => boolean> = {
  tudo: () => true,
  contas: (r) => r.tipo === 'despesa' && !r.assinatura,
  assinaturas: (r) => r.tipo === 'despesa' && r.assinatura,
  rendas: (r) => r.tipo === 'receita',
};

/** O que se repete: contas, assinaturas e rendas, com o peso por mês e por ano. */
export default function ContasFixas() {
  const consulta = useRota('listarRecorrencias');
  const [endereco] = useSearchParams();
  const pedido = endereco.get('ver');
  const ver = VER.find((v) => v === pedido) ?? 'tudo';
  const [criando, setCriando] = useState(false);
  const nova = () => setCriando(true);
  return (
    <Pagina titulo="Contas fixas" larga acoes={<BotaoDoTopo icone={Plus} rotulo="Nova conta fixa ou renda" onClick={nova} />}>
      <Espera de={consulta} esqueleto={<Esqueleto alto linhas={5} />}>
        {(d) =>
          d.recorrencias.length === 0 ? (
            <Vazio
              icone={CalendarClock}
              titulo="Nada que se repete ainda"
              acao={
                <Botao jeito="principal" icone={Plus} onClick={nova}>
                  Cadastrar a primeira
                </Botao>
              }
            >
              Cadastre aluguel, internet, assinaturas e o seu salário. O app avisa antes de vencer e calcula quanto você pode gastar por dia.
            </Vazio>
          ) : (
            <Conteudo de={d} ver={ver} />
          )
        }
      </Espera>
      {criando && <FolhaDaRecorrencia comeco={{ tipo: ver === 'rendas' ? 'receita' : 'despesa', assinatura: ver === 'assinaturas' }} aoFechar={() => setCriando(false)} />}
    </Pagina>
  );
}

function Conteudo({ de: d, ver }: { de: RespostaDaRota<'listarRecorrencias'>; ver: Ver }) {
  const texto = useDinheiro();
  const [prevista, setPrevista] = useState<OcorrenciaPrevista | null>(null);
  const { despesas, assinaturas, receitas } = d.totais;
  // A próxima a vencer vem primeiro. Sem próxima, vai para o fim.
  const emOrdem = d.recorrencias.filter(servem[ver]).sort((a, b) => b.atrasadas - a.atrasadas || (a.proxima?.data ?? '9').localeCompare(b.proxima?.data ?? '9'));
  const vivas = emOrdem.filter((r) => !r.encerrada);
  const encerradas = emOrdem.filter((r) => r.encerrada);
  const gastos = vivas.filter((r) => r.tipo === 'despesa');
  const rendas = vivas.filter((r) => r.tipo === 'receita');
  const linhas = (itens: Recorrencia[]) => (
    <Lista>
      {itens.map((r) => (
        <LinhaDaRecorrencia key={r.id} de={r} hoje={d.hoje} aoConfirmar={setPrevista} />
      ))}
    </Lista>
  );
  return (
    <Pilha folga={5}>
      <Numeros>
        <Cartao>
          <Numero rotulo="Contas por mês" grande depois={`${texto(despesas.porAno)}/ano`}>
            <DinheiroGrande valor={despesas.porMes} />
          </Numero>
        </Cartao>
        <Cartao>
          <Numero rotulo="Só assinaturas" depois={assinaturas.quantidade > 0 ? `${texto(assinaturas.porAno)}/ano` : 'Nenhuma ainda'}>
            <DinheiroGrande valor={assinaturas.porMes} />
          </Numero>
        </Cartao>
        <Cartao>
          <Numero rotulo="Rendas por mês" depois={receitas.quantidade > 0 ? `${texto(receitas.porAno)}/ano` : 'Nenhuma ainda'}>
            <DinheiroGrande valor={receitas.porMes} />
          </Numero>
        </Cartao>
      </Numeros>
      <Abas rotulo="Mostrar" opcoes={VER.map((v) => ({ para: v === 'tudo' ? '/contas-fixas' : `/contas-fixas?ver=${v}`, rotulo: NOMES[v], atual: v === ver }))} />
      {vivas.length === 0 && encerradas.length === 0 && <Vazio titulo={`Nada em ${NOMES[ver].toLowerCase()}`}>Toque no mais, lá em cima, para cadastrar.</Vazio>}
      {gastos.length > 0 && (
        <Cartao titulo={ver === 'assinaturas' ? 'Assinaturas' : 'Contas'} justo>
          {linhas(gastos)}
        </Cartao>
      )}
      {rendas.length > 0 && (
        <Cartao titulo="Rendas" justo>
          {linhas(rendas)}
        </Cartao>
      )}
      {encerradas.length > 0 && (
        <Cartao titulo="Encerradas" justo>
          {linhas(encerradas)}
        </Cartao>
      )}
      {prevista && <FolhaDaPrevista key={`${prevista.recorrenciaId}${prevista.ocorrencia}`} de={prevista} comecar="confirmar" aoFechar={() => setPrevista(null)} />}
    </Pilha>
  );
}

function LinhaDaRecorrencia({ de: r, hoje, aoConfirmar }: { de: Recorrencia; hoje: Data; aoConfirmar: (p: OcorrenciaPrevista) => void }) {
  const refs = useReferencias();
  const p = r.proxima;
  const renda = r.tipo === 'receita';
  const vence = renda ? 'Cai' : 'Vence';
  return (
    <Linha
      inicio={<IconeDeCategoria de={refs.categoria(r.categoriaId)} />}
      titulo={r.descricao}
      detalhe={r.encerrada ? 'Encerrada' : [p ? `${vence} ${quando(p.data, hoje).replace(/^em (?=\d+\/)/, '')}` : r.resumo, refs.nomeDe(r)].filter(Boolean).join(' · ')}
      fim={r.valor === null ? <span className="texto-suave">Sem valor</span> : <Dinheiro valor={r.valor} />}
      fimDetalhe={r.atrasadas > 0 ? <Etiqueta tom="ruim">{r.atrasadas > 1 ? `${r.atrasadas} atrasadas` : renda ? 'Não chegou' : 'Atrasada'}</Etiqueta> : r.valorVariavel ? 'estimativa' : undefined}
      para={`/contas-fixas/${r.id}`}
      apagada={r.encerrada}
      acao={
        p && !r.encerrada && r.atrasadas === 0 && !r.automatica && !r.cartaoId && quando(p.data, hoje) === 'hoje' ? (
          <Botao pequeno onClick={() => aoConfirmar(p)}>
            {renda ? 'Recebi' : 'Paguei'}
          </Botao>
        ) : undefined
      }
    />
  );
}
