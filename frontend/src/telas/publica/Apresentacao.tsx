import { BellRing, ChartColumn, FileUp, HandCoins, Lock, type LucideIcon, MessageCircle, MonitorSmartphone, PiggyBank, Sheet, Target, Trash2 } from 'lucide-react';
import { useEffect } from 'react';
import { Navigate } from 'react-router';
import { useSessao } from '../../api/sessao.ts';
import { marca } from '../../marca.ts';
import { BotaoLink } from '../../ui/Botao.tsx';
import { Dinheiro, DinheiroGrande, IconeDeCategoria } from '../../ui/Dinheiro.tsx';
import { Icone, Ladrilho } from '../../ui/Icone.tsx';
import { Barra, Cartao, Etiqueta, Linha, Lista } from '../../ui/Pecas.tsx';
import { instalado } from '../../util/tela.ts';
import { MolduraPublica } from './MolduraPublica.tsx';
import '../inicio/inicio.css';

const FATURAS = [
  { mes: 'Janeiro', valor: 84210, parte: 100 },
  { mes: 'Fevereiro', valor: 51870, parte: 62 },
  { mes: 'Março', valor: 23900, parte: 28 },
];
const MAIS: { icone: LucideIcon; nome: string; texto: string }[] = [
  { icone: FileUp, nome: 'Traga do banco', texto: 'Importe o extrato ou a fatura em OFX, CSV, Excel ou PDF e confira linha por linha.' },
  { icone: Target, nome: 'Limites', texto: 'Diga quanto quer gastar em cada categoria e veja quanto ainda resta.' },
  { icone: PiggyBank, nome: 'Reservas', texto: 'Separe dinheiro para um objetivo e saiba quanto guardar por mês.' },
  { icone: HandCoins, nome: 'Empréstimos', texto: 'Anote quem te deve, para quem você deve e quanto falta.' },
  { icone: ChartColumn, nome: 'Análises', texto: 'Compare os meses e descubra o que mudou nos seus gastos.' },
  { icone: Sheet, nome: 'Planilhas', texto: 'Baixe em Excel ou ligue uma planilha do Google que se atualiza sozinha.' },
];
const CUIDADOS: { icone: LucideIcon; nome: string; texto: string }[] = [
  { icone: Lock, nome: 'Nunca pede a senha do seu banco', texto: 'O app não entra no seu banco nem mexe no seu dinheiro. Você anota ou traz o arquivo.' },
  { icone: Trash2, nome: 'Seus dados vão embora com você', texto: 'Baixe tudo quando quiser. Se excluir a conta, tudo é apagado na hora.' },
  { icone: MonitorSmartphone, nome: 'No celular e no computador', texto: 'Funciona no navegador e dá para instalar como aplicativo.' },
];

/** A página de quem ainda não entrou: o que o app faz, com pedaços de verdade dele. */
export default function Apresentacao() {
  const sessao = useSessao();
  useEffect(() => {
    document.title = marca.nome;
  }, []);
  if (sessao) return <Navigate to="/inicio" replace />;
  // Quem instalou já conhece o app: vai direto para a entrada.
  if (instalado()) return <Navigate to="/entrar" replace />;
  return (
    <MolduraPublica>
      <section className="vitrine">
        <div className="vitrine-texto">
          <h1>{marca.frase}</h1>
          <p>Anote uma compra em segundos, acompanhe cartões, contas fixas e reservas, e veja o mês inteiro numa tela só.</p>
          <div className="vitrine-botoes">
            <BotaoLink to="/criar-conta" jeito="principal">
              Criar conta grátis
            </BotaoLink>
            <BotaoLink to="/entrar">Já tenho conta</BotaoLink>
          </div>
        </div>
        <div className="vitrine-exemplo" role="group" aria-label="Exemplo da tela do app">
          {/* O mesmo bloco do Início. */}
          <div className="pode-gastar">
            <p>
              <span>Pode gastar por dia</span>
              <b>
                <DinheiroGrande valor={6420} />
              </b>
              <small>até 08/01, sem faltar no fim</small>
            </p>
          </div>
          <Cartao justo>
            <Lista>
              <Linha inicio={<IconeDeCategoria de={{ icone: 'utensils', cor: 'laranja' }} />} titulo="Almoço" detalhe="Restaurante · Nubank" fim={<Dinheiro valor={-3290} />} />
              <Linha inicio={<IconeDeCategoria de={{ icone: 'shopping-cart', cor: 'verde' }} />} titulo="Mercado" detalhe="Mercado · Inter" fim={<Dinheiro valor={-18745} />} />
              <Linha inicio={<IconeDeCategoria de={{ icone: 'briefcase', cor: 'azul' }} />} titulo="Salário" detalhe="Caiu na conta" fim={<Dinheiro valor={320000} sinal />} />
            </Lista>
          </Cartao>
          <small className="texto-suave">Exemplo com números inventados.</small>
        </div>
      </section>

      <section className="vitrine-partes">
        <Cartao>
          <h2>Escreva ou fale. Ele entende.</h2>
          <p className="texto-suave">O valor, a categoria, o cartão e as parcelas saem da sua frase. Você só confirma.</p>
          <p className="vitrine-frase">
            <Icone de={MessageCircle} tamanho="pequeno" /> tênis 299,90 em 3x no Nubank
          </p>
          <Lista>
            <Linha inicio={<IconeDeCategoria de={{ icone: 'shirt', cor: 'rosa' }} />} titulo="Tênis" detalhe="Roupas · Nubank · em 3 vezes" fim={<Dinheiro valor={-29990} />} />
          </Lista>
        </Cartao>
        <Cartao>
          <h2>A fatura que vem, antes de ela chegar.</h2>
          <p className="texto-suave">Veja quanto já está comprometido nos próximos meses e o melhor dia para comprar.</p>
          <ul className="vitrine-faturas">
            {FATURAS.map((f) => (
              <li key={f.mes}>
                <span>{f.mes}</span>
                <Dinheiro valor={f.valor} />
                <Barra porcentagem={f.parte} rotulo={`Fatura de ${f.mes.toLowerCase()}`} />
              </li>
            ))}
          </ul>
        </Cartao>
        <Cartao>
          <h2>Nenhuma conta vence sem você saber.</h2>
          <p className="texto-suave">Aluguel, luz e assinaturas aparecem antes do dia, já descontadas do que dá para gastar.</p>
          <Lista>
            <Linha inicio={<Ladrilho de={BellRing} tom="marca" />} titulo="Aluguel" detalhe="Vence amanhã" fim={<Dinheiro valor={120000} />} />
            <Linha inicio={<IconeDeCategoria de={{ icone: 'wifi', cor: 'azul' }} />} titulo="Internet" detalhe="Todo dia 10" fim={<Dinheiro valor={9990} />} fimDetalhe={<Etiqueta>Paga</Etiqueta>} />
          </Lista>
        </Cartao>
      </section>

      <section className="vitrine-mais">
        <h2>E o resto da sua vida financeira também</h2>
        <ul>
          {MAIS.map((m) => (
            <li key={m.nome}>
              <Ladrilho de={m.icone} />
              <p>
                <b>{m.nome}</b>
                <span className="texto-suave">{m.texto}</span>
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="vitrine-mais">
        <h2>Feito para você confiar</h2>
        <ul>
          {CUIDADOS.map((m) => (
            <li key={m.nome}>
              <Ladrilho de={m.icone} />
              <p>
                <b>{m.nome}</b>
                <span className="texto-suave">{m.texto}</span>
              </p>
            </li>
          ))}
        </ul>
        <BotaoLink to="/criar-conta" jeito="principal">
          Criar conta grátis
        </BotaoLink>
      </section>
    </MolduraPublica>
  );
}
