import { CalendarClock, ChartSpline, Plus, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useRota } from '../../api/consultas.ts';
import type { RespostaDaRota } from '../../contrato/index.ts';
import { Linhas } from '../../graficos/Linhas.tsx';
import { BotaoLink } from '../../ui/Botao.tsx';
import { Chips } from '../../ui/Campos.tsx';
import { Destaque } from '../../ui/Destaque.tsx';
import { Dinheiro, useDinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto, Vazio } from '../../ui/Estados.tsx';
import { Cartao, ComLado, Linha, Lista, Pilha, Recado } from '../../ui/Pecas.tsx';
import { dataCurta, mesCurto, mesPorExtenso } from '../../util/datas.ts';
import { comMaiuscula } from '../../util/texto.ts';

/** Como o saldo deve andar nos próximos 12 meses. */
export function Previsao() {
  const consulta = useRota('projecao');
  return (
    <Espera de={consulta} esqueleto={<Esqueleto alto linhas={5} />}>
      {(d) => <Conteudo de={d} />}
    </Espera>
  );
}

function Conteudo({ de: d }: { de: RespostaDaRota<'projecao'> }) {
  const texto = useDinheiro();
  const [modo, setModo] = useState<'marcado' | 'tudo'>('tudo');
  const tudo = modo === 'tudo';
  const final = (m: (typeof d.meses)[number]) => (tudo ? m.saldoFinalComGastoMedio : m.saldoFinal);
  const aperto = tudo ? d.meses.find((m) => m.saldoFinalComGastoMedio < 0) : d.meses.find((m) => m.menorSaldo.valor < 0);
  const ultimo = d.meses.at(-1);
  const nomes = d.meses.map((m) => comMaiuscula(mesPorExtenso(m.mes)));
  // O mês mais apertado, quando ele fica no meio do caminho: é a notícia do gráfico.
  const finais = d.meses.map(final);
  const baixo = finais.indexOf(Math.min(...finais));
  const apertado = baixo > 0 && baixo < finais.length - 1 ? d.meses[baixo] : undefined;
  if (d.saldoHoje === 0 && d.gastoMedio.porDia === 0 && d.meses.every((m) => m.entradas === 0 && m.saidas === 0)) {
    return (
      <Vazio
        icone={ChartSpline}
        titulo="Veja seu saldo daqui a 12 meses"
        acao={
          <BotaoLink to="/contas-fixas?ver=rendas" jeito="principal" icone={Plus}>
            Cadastrar sua renda
          </BotaoLink>
        }
      >
        Com a renda e as contas de todo mês, o app mostra em que mês o dinheiro aperta.
      </Vazio>
    );
  }
  return (
    <ComLado
      lado={
        <>
          {ultimo && <Destaque rotulo={`Saldo previsto para ${mesPorExtenso(ultimo.mes)}`} valor={final(ultimo)} depois={`Hoje são ${texto(d.saldoHoje)}.${apertado && !aperto ? ` O mês mais apertado é ${mesPorExtenso(apertado.mes)}, com ${texto(final(apertado))}.` : ''}`} />}
          <Chips
            rotulo="O que contar"
            opcoes={[
              { valor: 'tudo', rotulo: 'Com o dia a dia' },
              { valor: 'marcado', rotulo: 'Só o que já é certo' },
            ]}
            valor={modo}
            aoMudar={setModo}
            dica={
              tudo
                ? `Além das contas e rendas, tira ${texto(d.gastoMedio.porDia)} por dia, ${d.gastoMedio.provisorio ? 'uma estimativa feita com poucos dias de anotação.' : `sua média dos últimos ${d.gastoMedio.dias} dias.`}`
                : 'Rendas, contas fixas, faturas, parcelas e empréstimos já anotados. Sem os gastos do dia a dia.'
            }
          />
          {aperto && (
            <Recado tom="ruim" icone={TriangleAlert} titulo={`Vai faltar dinheiro em ${mesPorExtenso(aperto.mes)}`}>
              {tudo ? `O mês pode terminar em ${texto(aperto.saldoFinalComGastoMedio)}.` : `O saldo chega a ${texto(aperto.menorSaldo.valor)} em ${dataCurta(aperto.menorSaldo.data, d.hoje)}.`}
            </Recado>
          )}
        </>
      }
    >
      <Pilha folga={4}>
        <Cartao titulo="Próximos 12 meses">
          <Linhas
            resumo={`Saldo previsto no fim de cada mês, de ${nomes[0] ?? ''} a ${nomes.at(-1) ?? ''}.`}
            rotulos={d.meses.map((m) => mesCurto(m.mes))}
            nomes={nomes}
            series={[{ nome: 'Saldo no fim do mês', cor: 'b', valores: finais }]}
            {...(apertado ? { marcar: { posicao: baixo, texto: `${mesCurto(apertado.mes)}: ${texto(final(apertado), true)}` } } : {})}
            extras={tudo ? [] : [{ nome: 'Menor saldo no mês', valores: d.meses.map((m) => m.menorSaldo.valor) }]}
            inicial={d.meses.length - 1}
            altura={230}
          />
        </Cartao>
        <Cartao titulo="Mês a mês" justo>
          <Lista>
            {d.meses.map((m, i) => (
              <Linha
                key={m.mes}
                titulo={nomes[i]}
                detalhe={i === 0 && m.entradas === 0 && m.saidas === 0 ? 'Nada mais previsto' : `Entra ${texto(m.entradas, true)}, sai ${texto(m.saidas, true)}`}
                fim={<Dinheiro valor={final(m)} tom={final(m) < 0 ? 'saida' : undefined} />}
                para={`/planejamento?ver=calendario&mes=${m.mes}`}
                seta
              />
            ))}
          </Lista>
        </Cartao>
        <BotaoLink to="/contas-fixas" icone={CalendarClock}>
          Conferir contas e rendas
        </BotaoLink>
      </Pilha>
    </ComLado>
  );
}
