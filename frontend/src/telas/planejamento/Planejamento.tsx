import { useSearchParams } from 'react-router';
import { useHoje } from '../../api/pessoa.ts';
import { Abas, Pagina, Pilha } from '../../ui/Pecas.tsx';
import { type Mes, mesDe } from '../../util/datas.ts';
import { Calendario } from './Calendario.tsx';
import { Comprar } from './Comprar.tsx';
import { Limites } from './Limites.tsx';
import { Previsao } from './Previsao.tsx';
import { Regra } from './Regra.tsx';
import './planejamento.css';

const PARTES = [
  { ver: 'limites', nome: 'Limites', Tela: Limites },
  { ver: 'previsao', nome: 'Previsão', Tela: Previsao },
  { ver: 'calendario', nome: 'Calendário', Tela: Calendario },
  { ver: 'comprar', nome: 'Posso comprar?', Tela: Comprar },
  { ver: 'regra', nome: '50/30/20', Tela: Regra },
] as const;
const MES = /^(?:19[7-9]\d|2[01]\d\d)-(?:0[1-9]|1[0-2])$/;

export interface PropsDaParte {
  mes: Mes;
  atual: Mes;
  mudarMes: (m: Mes) => void;
}

/** O que vem pela frente: limites, previsão do saldo, calendário e a conta de uma compra. */
export default function Planejamento() {
  const [endereco, setEndereco] = useSearchParams();
  const atual = mesDe(useHoje());
  const parte = PARTES.find((p) => p.ver === endereco.get('ver')) ?? PARTES[0];
  const pedido = endereco.get('mes');
  const mes = pedido && MES.test(pedido) ? pedido : atual;
  const caminho = (ver: string) => {
    const busca = new URLSearchParams({ ...(ver === 'limites' ? {} : { ver }), ...(mes === atual ? {} : { mes }) }).toString();
    return `/planejamento${busca ? `?${busca}` : ''}`;
  };
  const mudarMes = (m: Mes) =>
    setEndereco(
      (antes) => {
        const novo = new URLSearchParams(antes);
        if (m === atual) novo.delete('mes');
        else novo.set('mes', m);
        return novo;
      },
      { replace: true, preventScrollReset: true },
    );
  return (
    <Pagina titulo="Planejamento" larga>
      <Pilha folga={4}>
        <Abas rotulo="Partes do planejamento" opcoes={PARTES.map((p) => ({ para: caminho(p.ver), rotulo: p.nome, atual: p === parte }))} />
        <parte.Tela key={parte.ver} mes={mes} atual={atual} mudarMes={mudarMes} />
      </Pilha>
    </Pagina>
  );
}
