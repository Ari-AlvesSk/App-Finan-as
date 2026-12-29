import { ArrowLeftRight, Ellipsis, ReceiptText, Scale } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { useRota } from '../../api/consultas.ts';
import { useHoje } from '../../api/pessoa.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { Lancamento, RespostaDaRota } from '../../contrato/index.ts';
import { Botao, BotaoDoTopo } from '../../ui/Botao.tsx';
import { Destaque } from '../../ui/Destaque.tsx';
import { Dinheiro, MarcaDoBanco, useDinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto, Vazio } from '../../ui/Estados.tsx';
import { Cartao, ComLado, Fila, Linha, Lista, Pagina, Pilha, Soma, Somas, Trecho, TrocaDeMes } from '../../ui/Pecas.tsx';
import { escolher } from '../../ui/Perguntas.tsx';
import { type Data, dataFalada, mesDe, nomeDoMes } from '../../util/datas.ts';
import { abrirAnotar } from '../anotar/abrir.ts';
import { FolhaDoLancamento } from '../gastos/FolhaDoLancamento.tsx';
import { IconeDoLancamento, LinhaDeLancamento } from '../gastos/LinhaDeLancamento.tsx';
import { AjustarSaldo } from './AjustarSaldo.tsx';
import { FolhaDaConta, nomeDoTipo } from './FolhaDaConta.tsx';
import { tirarDeUso } from './tirar.ts';
import './contas.css';

type Dados = RespostaDaRota<'extratoDaConta'>;
const MES = /^(?:19[7-9]\d|2[01]\d\d)-(?:0[1-9]|1[0-2])$/;

/** Uma conta por dentro: tudo o que entrou e saiu, com o saldo depois de cada coisa. */
export default function Extrato() {
  const { id = '' } = useParams();
  const [endereco, setEndereco] = useSearchParams();
  const atual = mesDe(useHoje());
  const pedido = endereco.get('mes');
  const mes = pedido && MES.test(pedido) ? pedido : atual;
  const refs = useReferencias();
  const consulta = useRota('extratoDaConta', { parametros: { id }, busca: mes === atual ? {} : { mes } }, { manterAnterior: true });
  const conta = consulta.data?.conta.id === id ? consulta.data.conta : refs.conta(id);
  const [janela, setJanela] = useState<'editar' | 'ajustar' | null>(null);
  const ir = useNavigate();

  const opcoes = async () => {
    if (!conta) return;
    const r = await escolher({
      titulo: conta.nome,
      opcoes: [
        { valor: 'editar', rotulo: 'Mudar nome, banco e opções' },
        { valor: 'tirar', rotulo: conta.arquivada ? 'Apagar de vez' : 'Apagar ou arquivar', perigo: true },
      ],
    });
    if (r === 'editar') setJanela('editar');
    if (r === 'tirar' && (await tirarDeUso('conta', conta, refs))) void ir('/contas');
  };
  return (
    <Pagina titulo={conta?.nome ?? 'Conta'} voltar="/contas" larga acoes={conta && <BotaoDoTopo icone={Ellipsis} rotulo="Opções da conta" onClick={() => void opcoes()} />}>
      <Espera de={consulta} esqueleto={<Esqueleto alto linhas={5} />}>
        {(d) => (
          <ComLado
            lado={
              <>
                <Destaque rotulo={d.conta.arquivada ? 'Saldo (conta arquivada)' : 'Saldo de hoje'} valor={d.conta.saldo} depois={<QuemE de={d} />} />
                {!d.conta.arquivada && (
                  <Fila>
                    <Botao pequeno icone={Scale} onClick={() => setJanela('ajustar')}>
                      Acertar saldo
                    </Botao>
                    {refs.contas.filter((c) => !c.arquivada).length > 1 && (
                      <Botao pequeno icone={ArrowLeftRight} onClick={() => abrirAnotar({ tipo: 'transferencia', onde: { tipo: 'conta', id } })}>
                        Transferir
                      </Botao>
                    )}
                  </Fila>
                )}
                <TrocaDeMes mes={mes} atual={atual} maximo={atual} aoMudar={(m) => setEndereco(m === atual ? {} : { mes: m }, { replace: true, preventScrollReset: true })} />
                <Cartao>
                  <Somas>
                    <Soma rotulo={`Começo de ${nomeDoMes(d.mes)}`}>
                      <Dinheiro valor={d.saldoNoInicio} />
                    </Soma>
                    <Soma rotulo="Entrou">
                      <Dinheiro valor={d.entradas} sinal tom="entrada" />
                    </Soma>
                    <Soma rotulo="Saiu">
                      <Dinheiro valor={-d.saidas} />
                    </Soma>
                    <Soma rotulo={d.mes === atual ? 'Agora' : `Fim de ${nomeDoMes(d.mes)}`} forte>
                      <Dinheiro valor={d.saldoNoFim} />
                    </Soma>
                  </Somas>
                </Cartao>
              </>
            }
          >
            <Movimentos de={d} />
          </ComLado>
        )}
      </Espera>
      {janela === 'editar' && conta && <FolhaDaConta de={conta} aoFechar={() => setJanela(null)} />}
      {janela === 'ajustar' && conta && <AjustarSaldo de={conta} aoFechar={() => setJanela(null)} />}
    </Pagina>
  );
}

function QuemE({ de: { conta: c } }: { de: Dados }) {
  const texto = useDinheiro();
  return (
    <span className="conta-quem">
      <MarcaDoBanco de={c} tamanho="mini" />
      {[nomeDoTipo(c.tipo), !c.incluirNoSaldo && 'fora do saldo do Início', c.guardado > 0 && `${texto(c.guardado)} em reservas`].filter(Boolean).join(' · ')}
    </span>
  );
}

function Movimentos({ de: d }: { de: Dados }) {
  const hoje = useHoje();
  const refs = useReferencias();
  const texto = useDinheiro();
  const [aberto, setAberto] = useState<Lancamento | null>(null);
  const dias: { data: Data; itens: Dados['movimentos'] }[] = [];
  for (const m of d.movimentos) {
    const ultimo = dias.at(-1);
    if (ultimo?.data === m.lancamento.data) ultimo.itens.push(m);
    else dias.push({ data: m.lancamento.data, itens: [m] });
  }
  const outra = (l: Lancamento) => (l.tipo === 'transferencia' ? (l.contaId === d.conta.id ? `Para ${refs.conta(l.contaDestinoId)?.nome ?? 'outra conta'}` : `De ${refs.conta(l.contaId)?.nome ?? 'outra conta'}`) : null);
  return (
    <Pilha folga={4}>
      {d.pendentes.length > 0 && (
        <Cartao titulo="Ainda vai acontecer" justo>
          <Lista>
            {d.pendentes.map((l) => (
              <LinhaDeLancamento key={l.id} de={l} hoje={hoje} comData semLugar aoTocar={() => setAberto(l)} />
            ))}
          </Lista>
        </Cartao>
      )}
      {dias.length === 0 && (
        <Vazio icone={ReceiptText} titulo={`Nada em ${nomeDoMes(d.mes)}`}>
          O que entrar ou sair desta conta aparece aqui.
        </Vazio>
      )}
      {dias.map((dia) => (
        <Trecho key={dia.data} nome={dataFalada(dia.data, hoje)} fim={dia.itens[0]?.contaNoSaldo && <span>Saldo {texto(dia.itens[0].saldoDepois)}</span>}>
          {dia.itens.map(({ lancamento: l, efeito, contaNoSaldo }) => (
            <Linha
              key={l.id}
              inicio={<IconeDoLancamento de={l} />}
              titulo={l.descricao}
              detalhe={contaNoSaldo ? (outra(l) ?? refs.categoria(l.categoriaId)?.nome) : 'Já estava no saldo do começo'}
              fim={<Dinheiro valor={efeito} sinal tom={efeito > 0 ? 'entrada' : undefined} />}
              apagada={!contaNoSaldo}
              aoTocar={() => setAberto(l)}
            />
          ))}
        </Trecho>
      ))}
      {aberto && <FolhaDoLancamento key={aberto.id} de={aberto} aoFechar={() => setAberto(null)} />}
    </Pilha>
  );
}
