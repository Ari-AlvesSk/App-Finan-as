import { Landmark, PiggyBank, TrendingUp, Wallet, UtensilsCrossed } from 'lucide-react';
import type { CSSProperties } from 'react';
import { useEsconder } from '../api/pessoa.ts';
import { type Categoria, type Cor, INSTITUICOES } from '../contrato/index.ts';
import { reais, resumido } from '../util/dinheiro.ts';
import { classes } from '../util/texto.ts';
import { DESENHOS, Icone, type TamanhoDoIcone } from './Icone.tsx';

const TAPADO = 'R$\u00a0••••';

/** Um valor em dinheiro. Obedece ao olho que esconde os valores. */
export function Dinheiro({ valor, sinal = false, tom, curto = false }: { valor: number; /** Mostra o "+" nas entradas. */ sinal?: boolean; tom?: 'entrada' | 'saida' | 'automatico'; /** Só o número, resumido, para lugar apertado. */ curto?: boolean }) {
  const [escondido] = useEsconder();
  const cor = tom === 'automatico' ? (valor < 0 ? 'saida' : valor > 0 ? 'entrada' : undefined) : tom;
  if (escondido) {
    return (
      <span className="numero">
        <span aria-hidden="true">{TAPADO}</span>
        <span className="so-leitor">valor escondido</span>
      </span>
    );
  }
  return <span className={classes('numero', cor && `numero-${cor}`)}>{curto ? resumido(valor, sinal) : reais(valor, { sinal })}</span>;
}

/** Largura de cada letra da Sora em negrito, medida na própria fonte. Os algarismos têm todos 0,676. */
const LARGURA: Record<string, number> = { R: 0.72, '\u00a0': 0.216, '.': 0.269, ',': 0.269, '-': 0.507, '•': 0.434 };
/** O mesmo aperto entre letras de `--aperto-numero`. */
const APERTO = 0.045;
const larguraDe = (texto: string) => [...texto].reduce((soma, letra) => soma + (LARGURA[letra] ?? 0.676) - APERTO, 0.08);

/**
 * O valor em destaque: usa a letra grande de quem está em volta e só diminui o necessário para
 * caber numa linha. "R$ 1.234.567,89" não quebra nem é cortado.
 */
export function DinheiroGrande({ valor, tom, sinal = false }: { valor: number; tom?: 'entrada' | 'saida'; sinal?: boolean }) {
  const [escondido] = useEsconder();
  const largura = larguraDe(escondido ? TAPADO : reais(valor, { sinal })).toFixed(3);
  return (
    <span className="cabe" style={{ '--largura': largura } as CSSProperties}>
      <Dinheiro valor={valor} tom={tom} sinal={sinal} />
    </span>
  );
}

/** O mesmo valor em texto, para o meio de uma frase. O sinal de menos não fica sozinho no fim da linha. */
export function useDinheiro(): (centavos: number, semCentavos?: boolean) => string {
  const [escondido] = useEsconder();
  return (c, semCentavos = false) => (escondido ? TAPADO : reais(c, { semCentavos }).replace('-', '-\u2060'));
}

const cores = (cor: Cor | string) => ({ '--cor': `var(--cat-${cor})`, '--cor-fundo': `var(--cat-${cor}-fundo)` }) as CSSProperties;

/** Quadradinho com o desenho e a cor da categoria. */
export function IconeDeCategoria({ de, tamanho = 'normal' }: { de: Pick<Categoria, 'icone' | 'cor'> | undefined; tamanho?: TamanhoDoIcone }) {
  return (
    <span className={classes('ladrilho', `ladrilho-${tamanho}`)} style={cores(de?.cor ?? 'cinza')}>
      <Icone de={DESENHOS[de?.icone ?? 'ellipsis']} tamanho={tamanho} />
    </span>
  );
}

const INSTITUICAO = new Map(INSTITUICOES.map((i) => [i.chave, i]));
const DA_CONTA = { corrente: Landmark, poupanca: PiggyBank, dinheiro: Wallet, vale: UtensilsCrossed, investimento: TrendingUp, outra: Wallet };

/**
 * Inicial do banco sobre a cor dele (o app não usa logotipo). Sem banco escolhido, um desenho
 * conforme o tipo da conta.
 */
export function MarcaDoBanco({ de, tamanho = 'normal' }: { de: { nome: string; instituicao: string | null; cor: Cor | null; tipo?: keyof typeof DA_CONTA } | undefined; tamanho?: 'mini' | 'normal' | 'grande' }) {
  const banco = de?.instituicao ? INSTITUICAO.get(de.instituicao) : undefined;
  if (banco && !de?.cor) {
    return (
      <span className={classes('banco', `banco-${tamanho}`)} style={{ '--cor-fundo': banco.cor } as CSSProperties} aria-hidden="true">
        {banco.nome.charAt(0).toUpperCase()}
      </span>
    );
  }
  const Desenho = de?.tipo ? DA_CONTA[de.tipo] : undefined;
  return (
    <span className={classes('banco', 'banco-comum', `banco-${tamanho}`)} style={cores(de?.cor ?? 'cinza')} aria-hidden="true">
      {Desenho ? <Icone de={Desenho} tamanho={tamanho === 'mini' ? 'mini' : 'normal'} /> : (banco?.nome ?? de?.nome ?? '?').charAt(0).toUpperCase()}
    </span>
  );
}
