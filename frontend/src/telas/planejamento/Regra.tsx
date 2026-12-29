import { Plus, Scale } from 'lucide-react';
import { useRota } from '../../api/consultas.ts';
import { BotaoLink } from '../../ui/Botao.tsx';
import { Destaque } from '../../ui/Destaque.tsx';
import { useDinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto, Vazio } from '../../ui/Estados.tsx';
import { Barra, Cartao, ComLado, Pilha, TrocaDeMes } from '../../ui/Pecas.tsx';
import { nomeDoMes } from '../../util/datas.ts';
import type { DadosDoPlano } from './Limites.tsx';
import type { PropsDaParte } from './Planejamento.tsx';

type Fatia = DadosDoPlano['regra']['fatias'][number];
const EXPLICA: Record<Fatia['grupo'], { nome: string; oque: string }> = {
  necessidade: { nome: 'Necessidade', oque: 'O que não dá para cortar: casa, mercado, transporte, saúde.' },
  desejo: { nome: 'Desejo', oque: 'O que é bom, mas dá para viver sem: comer fora, lazer, compras.' },
  poupanca: { nome: 'Guardar', oque: 'Reservas, investimentos e dívidas sendo pagas.' },
};

/** A regra 50/30/20 aplicada na renda do mês. */
export function Regra({ mes, atual, mudarMes }: PropsDaParte) {
  const consulta = useRota('planejamento', { busca: mes === atual ? {} : { mes } }, { manterAnterior: true });
  const troca = <TrocaDeMes mes={mes} atual={atual} aoMudar={mudarMes} />;
  return (
    <Espera de={consulta} esqueleto={<Esqueleto alto linhas={3} />}>
      {(d) => (
        <ComLado
          lado={
            <>
              {troca}
              <Destaque rotulo={`Renda de ${nomeDoMes(d.mes)}`} valor={d.regra.renda} />
              <p className="texto-suave">A ideia é simples: metade da renda para o que é necessário, 30% para o que dá prazer e 20% para guardar. É uma referência, não uma obrigação.</p>
              <BotaoLink to="/categorias" jeito="discreto" pequeno>
                Mudar o grupo de uma categoria
              </BotaoLink>
            </>
          }
        >
          {d.regra.renda === 0 ? (
            <Vazio
              icone={Scale}
              titulo="Falta a renda deste mês"
              acao={
                <BotaoLink to="/contas-fixas?ver=rendas" jeito="principal" icone={Plus}>
                  Cadastrar renda
                </BotaoLink>
              }
            >
              Com ela o app divide o mês nas três partes.
            </Vazio>
          ) : (
            <Pilha folga={3}>
              {d.regra.fatias.map((f) => (
                <Parte key={f.grupo} de={f} />
              ))}
            </Pilha>
          )}
        </ComLado>
      )}
    </Espera>
  );
}

function Parte({ de: f }: { de: Fatia }) {
  const texto = useDinheiro();
  const { nome, oque } = EXPLICA[f.grupo];
  const guardar = f.grupo === 'poupanca';
  const passou = f.resta < 0;
  const frase = guardar ? (f.resta <= 0 ? 'Meta do mês batida.' : `Faltam ${texto(f.resta)} para os ${f.ideal}%.`) : passou ? `Passou ${texto(-f.resta)} dos ${f.ideal}%.` : `Restam ${texto(f.resta)} até os ${f.ideal}%.`;
  return (
    <Cartao className="fatia">
      <div className="fatia-topo">
        <h2>{nome}</h2>
        <span className="texto-suave">ideal {f.ideal}%</span>
        <b className="fatia-numero">{Math.round(f.porcentagem)}%</b>
      </div>
      <Barra porcentagem={f.porcentagem} marca={f.ideal} alerta={!guardar && passou ? 'atencao' : 'tranquilo'} rotulo={`${nome}: quanto da renda`} />
      <p>
        <b>{texto(f.gasto)}</b>. {frase}
      </p>
      <p className="texto-suave texto-pequeno">{oque}</p>
    </Cartao>
  );
}
