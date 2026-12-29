import { ArrowRight } from 'lucide-react';
import { useReferencias } from '../../api/referencias.ts';
import type { ResumoDaFatura } from '../../contrato/index.ts';
import { BotaoLink } from '../../ui/Botao.tsx';
import { Dinheiro, MarcaDoBanco } from '../../ui/Dinheiro.tsx';
import { Cartao, Linha, Lista } from '../../ui/Pecas.tsx';
import { dataCurta, quando } from '../../util/datas.ts';

/** As faturas em aberto e a que está recebendo compras, de cada cartão. */
export function Faturas({ de, hoje }: { de: ResumoDaFatura[]; hoje: string }) {
  const refs = useReferencias();
  if (de.length === 0) return null;
  return (
    <Cartao
      titulo="Faturas"
      justo
      acao={
        <BotaoLink to="/cartoes" jeito="discreto" pequeno icone={ArrowRight}>
          Ver cartões
        </BotaoLink>
      }
    >
      <Lista>
        {de.map((f) => {
          const cartao = refs.cartao(f.cartaoId);
          return (
            <Linha
              key={f.cartaoId + f.ref}
              inicio={cartao && <MarcaDoBanco de={cartao} />}
              titulo={cartao?.nome ?? 'Cartão'}
              detalhe={f.atrasada ? <span className="numero-saida">Venceu {quando(f.vencimento, hoje)}</span> : `${f.situacao === 'paga' ? 'Paga, vence' : 'Vence'} em ${dataCurta(f.vencimento, hoje)}`}
              fim={<Dinheiro valor={f.situacao === 'paga' ? f.total : f.falta} />}
              para={`/cartoes/${f.cartaoId}/${f.ref}`}
              seta
            />
          );
        })}
      </Lista>
    </Cartao>
  );
}
