import { CalendarClock, CreditCard, Landmark, type LucideIcon, Target, Wallet } from 'lucide-react';
import { useState } from 'react';
import { usePessoa } from '../../api/pessoa.ts';
import type { Inicio } from '../../contrato/index.ts';
import { Botao } from '../../ui/Botao.tsx';
import { Ladrilho } from '../../ui/Icone.tsx';
import { Barra, Cartao, Linha, Lista } from '../../ui/Pecas.tsx';
import { guardar, ler } from '../../util/guardar.ts';

interface Passo {
  feito: (d: Inicio) => boolean;
  titulo: string;
  porque: string;
  para: (d: Inicio) => string;
  icone: LucideIcon;
}
const PASSOS: readonly Passo[] = [
  // Quem já anota mexe no saldo sozinho: só pergunta a quem ainda está no zero.
  { feito: (d) => d.saldo.total !== 0 || d.passos.lancamento, titulo: 'Dizer quanto tem na conta', porque: 'É desse valor que o app começa', para: (d) => (d.contas[0] ? `/contas/${d.contas[0].id}` : '/contas'), icone: Landmark },
  { feito: (d) => d.passos.renda, titulo: 'Cadastrar sua renda', porque: 'Para saber quanto dá para gastar por dia', para: () => '/contas-fixas?ver=rendas', icone: Wallet },
  { feito: (d) => d.passos.contasFixas, titulo: 'Cadastrar as contas fixas', porque: 'Aluguel, luz, internet, assinaturas', para: () => '/contas-fixas', icone: CalendarClock },
  { feito: (d) => d.passos.cartao, titulo: 'Cadastrar um cartão', porque: 'As faturas e as parcelas se montam sozinhas', para: () => '/cartoes', icone: CreditCard },
  { feito: (d) => d.passos.limite, titulo: 'Pôr um limite por mês', porque: 'O app avisa quando chegar perto', para: () => '/planejamento', icone: Target },
];

/** O que falta para o app ficar completo. Some quando tudo está feito ou quando a pessoa esconde. */
export function ProximosPassos({ dados }: { dados: Inicio }) {
  const { id } = usePessoa();
  const chave = `gastos.passos.${id}`;
  const [escondido, setEscondido] = useState(() => ler(chave) !== null);
  const faltam = PASSOS.filter((p) => !p.feito(dados));
  const prontos = PASSOS.length - faltam.length;
  if (escondido || faltam.length === 0) return null;
  return (
    <Cartao
      titulo="Próximos passos"
      justo
      acao={
        <Botao
          jeito="discreto"
          pequeno
          onClick={() => {
            guardar(chave, '1');
            setEscondido(true);
          }}
        >
          Esconder
        </Botao>
      }
    >
      <div className="proximos-andar">
        <Barra porcentagem={(prontos / PASSOS.length) * 100} rotulo="Quanto do app já está pronto" />
        <span aria-hidden="true">
          {prontos} de {PASSOS.length}
        </span>
      </div>
      <Lista>
        {faltam.map((p) => (
          <Linha key={p.titulo} inicio={<Ladrilho de={p.icone} tom="marca" />} titulo={p.titulo} detalhe={p.porque} para={p.para(dados)} seta />
        ))}
      </Lista>
    </Cartao>
  );
}
