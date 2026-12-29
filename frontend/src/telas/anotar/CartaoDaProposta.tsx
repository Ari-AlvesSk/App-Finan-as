import { CopyCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { useHoje } from '../../api/pessoa.ts';
import { type OpcaoDaPendencia, aplicarOpcao } from '../../api/propostas.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { DadosDaProposta, Proposta } from '../../contrato/index.ts';
import { Botao } from '../../ui/Botao.tsx';
import { Recado, Soma, Somas } from '../../ui/Pecas.tsx';
import { quando } from '../../util/datas.ts';
import { reais } from '../../util/dinheiro.ts';
import { descreverProposta } from './descreverProposta.ts';
import './proposta.css';

/** O que o app entendeu, para conferir antes de salvar. Se falta escolher algo, os botões perguntam. */
export function CartaoDaProposta({ proposta, dados, pendente, jaPerguntou = false, aoEscolher, children }: { proposta: Proposta; dados: DadosDaProposta; /** Ainda falta responder à pergunta. */ pendente: boolean; /** A pergunta já está escrita logo acima. */ jaPerguntou?: boolean; aoEscolher: (dados: DadosDaProposta) => void; children?: ReactNode }) {
  const refs = useReferencias();
  const hoje = useHoje();
  const { pendencia, parecido } = proposta;
  return (
    <article className="proposta" aria-label={proposta.titulo}>
      <Somas>
        {descreverProposta(dados, refs, hoje).map((l) => (
          <Soma key={l.rotulo} rotulo={l.rotulo}>
            {l.valor}
          </Soma>
        ))}
      </Somas>
      {pendente && pendencia && (
        <div className="proposta-pergunta" role="group" aria-label={pendencia.pergunta}>
          {!jaPerguntou && <b>{pendencia.pergunta}</b>}
          <div className="proposta-opcoes">
            {pendencia.opcoes.map((o: OpcaoDaPendencia) => (
              <Botao key={`${o.contaId}${o.cartaoId}${o.reservaId}`} pequeno onClick={() => aoEscolher(aplicarOpcao(dados, o))}>
                {o.rotulo}
              </Botao>
            ))}
          </div>
        </div>
      )}
      {parecido && (
        <Recado tom="atencao" icone={CopyCheck}>
          Pode ser repetido: você já anotou {parecido.descricao}, {reais(parecido.valor)}, {quando(parecido.data, hoje)}.
        </Recado>
      )}
      {children}
    </article>
  );
}
