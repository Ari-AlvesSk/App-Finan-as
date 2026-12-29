import { useState } from 'react';
import type { QuantoPossoGastar } from '../../contrato/index.ts';
import { Botao } from '../../ui/Botao.tsx';
import { Dinheiro, DinheiroGrande, useDinheiro } from '../../ui/Dinheiro.tsx';
import { Folha } from '../../ui/Folha.tsx';
import { Etiqueta, Pilha, Recado, Soma, Somas } from '../../ui/Pecas.tsx';
import { dataCurta, dataFalada } from '../../util/datas.ts';
import { plural } from '../../util/texto.ts';

const MOTIVOS: Record<QuantoPossoGastar['motivos'][number], string> = {
  sem_renda_cadastrada: 'Você ainda não cadastrou nenhuma renda. Com ela, a conta fica mais certa.',
  renda_atrasada: 'Uma renda já devia ter caído e não foi confirmada. Ela ficou de fora da conta.',
  conta_sem_valor: 'Uma conta fixa está sem valor. Ela ficou de fora da conta.',
};

/** O número principal do app: quanto dá para gastar todo dia sem a conta ficar negativa. */
export function PodeGastar({ de, hoje }: { de: QuantoPossoGastar; hoje: string }) {
  const [aberta, setAberta] = useState(false);
  const texto = useDinheiro();
  const falta = de.falta > 0;
  return (
    <section className={falta ? 'pode-gastar pode-gastar-falta' : 'pode-gastar'} aria-label="Quanto pode gastar por dia">
      <p>
        <span>{falta ? 'Falta para fechar as contas' : 'Pode gastar por dia'}</span>
        <b>
          <DinheiroGrande valor={falta ? de.falta : de.porDia} />
        </b>
        <small>{falta ? `até ${dataCurta(de.diaMaisApertado.data, hoje)}. Por enquanto, segure os gastos.` : de.provisorio ? 'É uma estimativa provisória' : `até ${dataCurta(de.ate, hoje)}, sem faltar no fim`}</small>
      </p>
      <Botao className="pode-gastar-botao" pequeno onClick={() => setAberta(true)}>
        Ver a conta
      </Botao>
      <Folha
        aberta={aberta}
        aoFechar={() => setAberta(false)}
        titulo="Como cheguei nesse valor"
        rodape={
          <Botao jeito="principal" onClick={() => setAberta(false)}>
            Entendi
          </Botao>
        }
      >
        <AConta de={de} hoje={hoje} texto={texto} />
      </Folha>
    </section>
  );
}

function AConta({ de, hoje, texto }: { de: QuantoPossoGastar; hoje: string; texto: (c: number) => string }) {
  const { data, saldo, dias } = de.diaMaisApertado;
  // Só os eventos até o dia mais apertado entram na divisão. Os outros não mudam o número.
  const contam = de.eventos.filter((e) => e.data <= data);
  const depois = de.eventos.length - contam.length;
  return (
    <Pilha folga={5}>
      <p className="texto-suave">
        {de.falta > 0
          ? `Com o que está anotado, o dinheiro não cobre tudo até ${dataFalada(data, hoje).toLowerCase()}.`
          : `O dia mais apertado é ${dataFalada(data, hoje).toLowerCase()}. Até lá, é isto que entra e sai:`}
      </p>
      <Somas>
        <Soma rotulo="Saldo de hoje">
          <Dinheiro valor={de.saldo} />
        </Soma>
        {contam.map((e, i) => (
          <Soma
            key={`${e.origem.id}${e.origem.detalhe ?? ''}${i}`}
            rotulo={
              <>
                {e.descricao}
                <br />
                <small>
                  {dataCurta(e.dataOriginal, hoje)}
                  {e.atrasado ? ', atrasada: conta como hoje' : ''}
                  {e.estimado ? ', valor estimado' : ''}
                </small>
              </>
            }
          >
            <Dinheiro valor={e.valor} sinal tom={e.valor > 0 ? 'entrada' : undefined} />
          </Soma>
        ))}
        <Soma rotulo={saldo >= 0 ? 'Sobra' : 'Falta'} forte>
          <Dinheiro valor={Math.abs(saldo)} tom={saldo < 0 ? 'saida' : undefined} />
        </Soma>
        {de.falta === 0 && (
          <>
            <Soma rotulo="Dividido por">{plural(dias, 'dia', 'dias')}</Soma>
            <Soma rotulo="Pode gastar por dia" forte>
              <Dinheiro valor={de.porDia} />
            </Soma>
          </>
        )}
      </Somas>
      {depois > 0 && de.falta === 0 && <p className="texto-suave texto-pequeno">Depois disso ainda há {plural(depois, 'conta ou renda', 'contas ou rendas')} até {dataCurta(de.ate, hoje)}, e o dinheiro continua dando.</p>}
      {de.gastoMedio.porDia > 0 && (
        <p className="texto-suave texto-pequeno">
          Nos últimos {plural(de.gastoMedio.dias, 'dia', 'dias')} você gastou em média {texto(de.gastoMedio.porDia)} por dia no que não é conta fixa.
        </p>
      )}
      {de.provisorio && (
        <Recado tom="atencao" titulo="Estimativa provisória">
          <ul className="motivos">
            {de.motivos.map((m) => (
              <li key={m}>{MOTIVOS[m]}</li>
            ))}
            {de.rendasAtrasadas.map((r) => (
              <li key={r.origem.id + (r.origem.detalhe ?? '')}>
                {r.descricao}: {texto(r.valor)}, prevista para {dataCurta(r.data, hoje)}.
              </li>
            ))}
            {de.contasSemValor.map((c) => (
              <li key={c.recorrenciaId + c.data}>
                {c.descricao}, {dataCurta(c.data, hoje)}. <Etiqueta>Sem valor</Etiqueta>
              </li>
            ))}
          </ul>
        </Recado>
      )}
      <p className="texto-suave texto-pequeno">É uma estimativa feita com o que você anotou.</p>
    </Pilha>
  );
}
