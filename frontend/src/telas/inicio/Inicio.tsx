import { ArrowRight, Bell, Eye, EyeOff, MessageCircle, Plus, ReceiptText, ShoppingBag } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useRota } from '../../api/consultas.ts';
import { useFila } from '../../api/fila.ts';
import { useEsconder, useHoje, usePessoa } from '../../api/pessoa.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { Inicio as DadosDoInicio, Lancamento } from '../../contrato/index.ts';
import { Avatar } from '../../moldura/Avatar.tsx';
import { Botao, BotaoDoTopo, BotaoLink } from '../../ui/Botao.tsx';
import { Destaque } from '../../ui/Destaque.tsx';
import { DinheiroGrande, useDinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto, Vazio } from '../../ui/Estados.tsx';
import { Barra, Cartao, Lista, Numero, Numeros, Pagina, TrocaDeMes } from '../../ui/Pecas.tsx';
import { type Mes, mesDe, nomeDoMes } from '../../util/datas.ts';
import { Esperando } from '../anotar/Esperando.tsx';
import { abrirAnotar } from '../anotar/abrir.ts';
import { FolhaDoLancamento } from '../gastos/FolhaDoLancamento.tsx';
import { LinhaDeLancamento } from '../gastos/LinhaDeLancamento.tsx';
import { FiqueDeOlho } from './Avisos.tsx';
import { Comeco } from './Comeco.tsx';
import { Faturas } from './Faturas.tsx';
import { PodeGastar } from './PodeGastar.tsx';
import { ProximosPassos } from './ProximosPassos.tsx';
import './inicio.css';

/** A hora do aparelho só escolhe o cumprimento. As contas usam sempre o dia que vem do servidor. */
function cumprimento(): string {
  const h = new Date().getHours();
  return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

export default function Inicio() {
  const pessoa = usePessoa();
  const hoje = useHoje();
  const atual = mesDe(hoje);
  const [escolhido, setEscolhido] = useState<Mes | null>(null);
  const mes = escolhido ?? atual;
  const ir = useNavigate();
  const consulta = useRota('inicio', mes === atual ? {} : { busca: { mes } }, { manterAnterior: true });
  const avisos = consulta.data?.avisos.length ?? 0;
  return (
    <Pagina titulo="Início" larga className="inicio">
      <div className="inicio-ola">
        <Avatar />
        <p>
          <span className="texto-suave">{cumprimento()},</span>
          <b>{pessoa.nome}</b>
        </p>
        {avisos > 0 && <BotaoDoTopo icone={Bell} rotulo="Ir para os avisos" quantos={avisos} onClick={() => document.getElementById('avisos')?.scrollIntoView({ behavior: 'smooth', block: 'center' })} />}
        <BotaoDoTopo icone={MessageCircle} rotulo="Assistente" onClick={() => void ir('/assistente')} />
      </div>
      <Esperando />
      <Espera de={consulta} esqueleto={<Esqueleto alto linhas={4} />}>
        {(d) => <Conteudo dados={d} mes={mes} atual={atual} aoMudarMes={(m) => setEscolhido(m === atual ? null : m)} trocando={consulta.isPlaceholderData} />}
      </Espera>
    </Pagina>
  );
}

function Conteudo({ dados: d, mes, atual, aoMudarMes, trocando }: { dados: DadosDoInicio; mes: Mes; atual: Mes; aoMudarMes: (m: Mes) => void; trocando: boolean }) {
  const nadaEsperando = useFila().length === 0;
  if (!d.passos.lancamento && nadaEsperando && mes === atual) return <Chegando dados={d} />;
  return (
    <div className="inicio-grade">
      <Saldo dados={d} />
      <div className="inicio-agora">
        <PodeGastar de={d.porDia} hoje={d.hoje} />
        <BotaoLink to="/planejamento?ver=comprar" icone={ShoppingBag} largo>
          Posso comprar isso?
        </BotaoLink>
      </div>
      <section className="inicio-mes" aria-label={`Resumo de ${nomeDoMes(mes)}`} aria-busy={trocando || undefined}>
        <TrocaDeMes mes={mes} atual={atual} aoMudar={aoMudarMes} />
        <ResumoDoMes dados={d} mes={mes} atual={atual} />
      </section>
      <div className="inicio-olho">
        <ProximosPassos dados={d} />
        <FiqueDeOlho avisos={d.avisos} />
        <Faturas de={d.faturas} hoje={d.hoje} />
      </div>
      <div className="inicio-ultimos">
        <Ultimos itens={d.ultimos} hoje={d.hoje} />
      </div>
    </div>
  );
}

/** Quem ainda não anotou nada vê só o que já tem sentido. Os números do mês chegam com a primeira anotação. */
function Chegando({ dados: d }: { dados: DadosDoInicio }) {
  const temSaldo = d.saldo.total !== 0 || d.saldo.guardado !== 0;
  const temConta = temSaldo || d.passos.renda || d.passos.contasFixas;
  return (
    <div className={temConta ? 'inicio-grade' : 'inicio-grade inicio-chegando'}>
      {temConta && (
        <>
          <Saldo dados={d} />
          <div className="inicio-agora">
            <PodeGastar de={d.porDia} hoje={d.hoje} />
          </div>
        </>
      )}
      <div className="inicio-primeiro">
        <Comeco forte={!temConta} />
        {d.limite && <LimiteDoMes de={d.limite} />}
      </div>
      <div className="inicio-olho">
        <ProximosPassos dados={d} />
        {d.avisos.length > 0 && <FiqueDeOlho avisos={d.avisos} />}
        <Faturas de={d.faturas} hoje={d.hoje} />
      </div>
    </div>
  );
}

function Saldo({ dados: d }: { dados: DadosDoInicio }) {
  const [escondido, trocar] = useEsconder();
  const texto = useDinheiro();
  return (
    <section className="inicio-saldo" aria-label="Saldo">
      <Destaque
        rotulo="Saldo das contas"
        valor={d.saldo.total}
        depois={d.saldo.guardado > 0 ? `Fora ${texto(d.saldo.guardado)} em reservas` : undefined}
        acao={<BotaoDoTopo icone={escondido ? EyeOff : Eye} rotulo={escondido ? 'Mostrar valores' : 'Esconder valores'} aria-pressed={escondido} onClick={trocar} />}
      />
    </section>
  );
}

function ResumoDoMes({ dados: d, mes, atual }: { dados: DadosDoInicio; mes: Mes; atual: Mes }) {
  const texto = useDinheiro();
  const { gastos, entradas, limite } = d;
  // Só dá para comparar o mesmo pedaço do mês quando é o mês de agora.
  const diferenca = gastos.ateHoje - gastos.mesAnteriorAteHoje;
  const comparar = mes === atual && gastos.mesAnteriorAteHoje > 0;
  return (
    <Numeros>
      <Cartao>
        <Numero
          rotulo="Gastos do mês"
          grande
          depois={
            comparar
              ? diferenca === 0
                ? 'Igual ao mês passado até aqui'
                : `${texto(Math.abs(diferenca))} ${diferenca > 0 ? 'a mais' : 'a menos'} que no mês passado até aqui`
              : gastos.mesAnterior > 0
                ? `No mês anterior: ${texto(gastos.mesAnterior)}`
                : undefined
          }
        >
          <DinheiroGrande valor={gastos.total} />
        </Numero>
      </Cartao>
      <Cartao>
        <Numero rotulo="Falta pagar" depois={gastos.total > 0 ? `Pago: ${texto(gastos.pago)}` : undefined}>
          <DinheiroGrande valor={gastos.aPagar} />
        </Numero>
      </Cartao>
      <Cartao>
        <Numero rotulo="Entradas" depois={entradas.aReceber > 0 ? `A receber: ${texto(entradas.aReceber)}` : undefined}>
          <DinheiroGrande valor={entradas.total} />
        </Numero>
      </Cartao>
      {limite && <LimiteDoMes de={limite} />}
    </Numeros>
  );
}

function LimiteDoMes({ de: limite }: { de: NonNullable<DadosDoInicio['limite']> }) {
  const texto = useDinheiro();
  return (
    <Cartao className="inicio-limite">
      <div className="inicio-limite-topo">
        <span className="texto-suave">Limite do mês</span>
        <b className="numero">{Math.round(limite.porcentagem)}%</b>
      </div>
      <Barra porcentagem={limite.porcentagem} alerta={limite.alerta} rotulo="Quanto do limite já foi" />
      <p className="texto-suave texto-pequeno">{limite.resta >= 0 ? `Sobram ${texto(limite.resta)} de ${texto(limite.limite)}` : `Passou ${texto(-limite.resta)} do limite de ${texto(limite.limite)}`}</p>
    </Cartao>
  );
}

function Ultimos({ itens, hoje }: { itens: Lancamento[]; hoje: string }) {
  const refs = useReferencias();
  const [aberto, setAberto] = useState<Lancamento | null>(null);
  return (
    <Cartao
      titulo="Últimos gastos"
      justo
      acao={
        itens.length > 0 && (
          <BotaoLink to="/gastos" jeito="discreto" pequeno icone={ArrowRight}>
            Ver todos
          </BotaoLink>
        )
      }
    >
      {itens.length === 0 ? (
        <Vazio
          icone={ReceiptText}
          titulo="Nada anotado ainda"
          acao={
            <Botao jeito="principal" icone={Plus} onClick={() => abrirAnotar()}>
              Anotar o primeiro gasto
            </Botao>
          }
        >
          Comece pelo último lugar onde você gastou.
        </Vazio>
      ) : (
        <Lista>
          {itens.map((l) => (
            <LinhaDeLancamento key={l.id} de={l} hoje={hoje} comData aoTocar={() => setAberto(l)} />
          ))}
        </Lista>
      )}
      {aberto && refs.prontas && <FolhaDoLancamento key={aberto.id} de={aberto} aoFechar={() => setAberto(null)} />}
    </Cartao>
  );
}
