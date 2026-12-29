import type { CorpoDaRota } from '../../contrato/index.ts';
import { novoId } from '../../util/ids.ts';

/** As respostas dos primeiros passos, do jeito que a pessoa escreve. Vira um pedido só, no fim. */

export const PASSOS = ['conta', 'renda', 'fixas', 'cartao', 'limite'] as const;
export type Passo = (typeof PASSOS)[number];

export interface ContaDoMes {
  id: string;
  nome: string;
  valor: number | null;
  dia: string;
  /** Luz, água: o valor é só uma estimativa. */
  variavel: boolean;
  assinatura: boolean;
  /** Veio da lista pronta. As outras a pessoa escreveu. */
  daLista: boolean;
}
export interface Respostas {
  banco: string | null;
  saldo: number | null;
  rendaNome: string;
  rendaValor: number | null;
  rendaVaria: boolean;
  rendaJeito: 'dia_util' | 'dia_do_mes';
  rendaDia: string;
  fixas: ContaDoMes[];
  usaCartao: 'sim' | 'nao' | null;
  cartaoBanco: string | null;
  cartaoNome: string;
  fecha: string;
  vence: string;
  limiteDoCartao: number | null;
  jaTemNaFatura: number | null;
  limiteMensal: number | null;
}
export const RESPOSTAS_VAZIAS: Respostas = {
  banco: null,
  saldo: null,
  rendaNome: 'Salário',
  rendaValor: null,
  rendaVaria: false,
  rendaJeito: 'dia_util',
  rendaDia: '5',
  fixas: [],
  usaCartao: null,
  cartaoBanco: null,
  cartaoNome: '',
  fecha: '',
  vence: '',
  limiteDoCartao: null,
  jaTemNaFatura: null,
  limiteMensal: null,
};

/** As que quase toda casa tem. O app escolhe a categoria pelo nome. */
export const COMUNS: readonly { nome: string; variavel?: true; assinatura?: true }[] = [
  { nome: 'Aluguel' },
  { nome: 'Condomínio' },
  { nome: 'Luz', variavel: true },
  { nome: 'Água', variavel: true },
  { nome: 'Gás', variavel: true },
  { nome: 'Internet' },
  { nome: 'Celular' },
  { nome: 'Plano de saúde' },
  { nome: 'Escola' },
  { nome: 'Academia' },
  { nome: 'Prestação do carro' },
  { nome: 'Netflix', assinatura: true },
  { nome: 'Spotify', assinatura: true },
];
export const novaContaDoMes = (nome = '', de: { variavel?: boolean; assinatura?: boolean } = {}): ContaDoMes => ({
  id: novoId(),
  nome,
  valor: null,
  dia: '',
  variavel: de.variavel ?? false,
  assinatura: de.assinatura ?? false,
  daLista: nome !== '',
});

type Erros = Record<string, string>;
const diaCerto = (t: string, maximo = 31): boolean => /^\d{1,2}$/.test(t) && Number(t) >= 1 && Number(t) <= maximo;

/** O que falta para sair de um passo. Vazio: pode seguir. */
export function conferirPasso(passo: Passo, r: Respostas): Erros {
  const erros: Erros = {};
  if (passo === 'conta' && r.saldo === null) erros['saldo'] = 'Escreva quanto tem. Se não tem nada, escreva 0.';
  if (passo === 'renda') {
    if (r.rendaValor === null || r.rendaValor <= 0) erros['rendaValor'] = 'Escreva quanto entra. Se não tem renda certa, pule esta parte.';
    if (r.rendaNome.trim() === '') erros['rendaNome'] = 'Dê um nome, como Salário.';
    if (r.rendaJeito === 'dia_util' && !diaCerto(r.rendaDia, 22)) erros['rendaDia'] = 'Escolha do 1º ao 22º dia útil.';
    if (r.rendaJeito === 'dia_do_mes' && !diaCerto(r.rendaDia)) erros['rendaDia'] = 'Escolha um dia de 1 a 31.';
  }
  if (passo === 'fixas') {
    r.fixas.forEach((c, i) => {
      if (c.nome.trim() === '') erros[`fixas.${i}.nome`] = 'Dê um nome.';
      if (c.valor === null || c.valor <= 0) erros[`fixas.${i}.valor`] = 'Escreva o valor.';
      if (!diaCerto(c.dia)) erros[`fixas.${i}.dia`] = 'De 1 a 31.';
    });
  }
  if (passo === 'cartao' && r.usaCartao === 'sim') {
    if (r.cartaoNome.trim() === '') erros['cartaoNome'] = 'Dê um nome ao cartão.';
    if (!diaCerto(r.fecha)) erros['fecha'] = 'Escolha um dia de 1 a 31.';
    if (!diaCerto(r.vence)) erros['vence'] = 'Escolha um dia de 1 a 31.';
    if (r.limiteDoCartao === 0) erros['limiteDoCartao'] = 'Deixe vazio se não quer informar.';
    if (r.jaTemNaFatura === 0) erros['jaTemNaFatura'] = 'Deixe vazio se a fatura está zerada.';
  }
  if (passo === 'limite' && r.limiteMensal !== null && r.limiteMensal <= 0) erros['limiteMensal'] = 'O limite precisa ser maior que zero.';
  return erros;
}

/** Só vai para o servidor o que a pessoa respondeu. */
export function montarPedido(r: Respostas, feitos: ReadonlySet<Passo>, nomeDoBanco: (chave: string | null) => string | undefined): CorpoDaRota<'primeirosPassos'> {
  const banco = nomeDoBanco(r.banco);
  return {
    ...(feitos.has('conta') && r.saldo !== null ? { conta: { saldo: r.saldo, ...(banco ? { nome: banco, instituicao: r.banco } : {}) } } : {}),
    recorrencias: [
      ...(feitos.has('renda') && r.rendaValor
        ? [
            {
              tipo: 'receita' as const,
              descricao: r.rendaNome,
              valor: r.rendaValor,
              valorVariavel: r.rendaVaria,
              frequencia: 'mensal' as const,
              regra: r.rendaJeito === 'dia_util' ? { tipo: 'dia_util' as const, ordem: Number(r.rendaDia), contarSabado: true } : { tipo: 'dia_do_mes' as const, dia: Number(r.rendaDia) },
            },
          ]
        : []),
      ...(feitos.has('fixas')
        ? r.fixas.map((c) => ({
            id: c.id,
            tipo: 'despesa' as const,
            descricao: c.nome,
            valor: c.valor,
            valorVariavel: c.variavel,
            frequencia: 'mensal' as const,
            regra: { tipo: 'dia_do_mes' as const, dia: Number(c.dia) },
            assinatura: c.assinatura,
          }))
        : []),
    ],
    ...(feitos.has('cartao') && r.usaCartao === 'sim'
      ? {
          cartao: {
            nome: r.cartaoNome,
            instituicao: r.cartaoBanco,
            diaFechamento: Number(r.fecha),
            diaVencimento: Number(r.vence),
            ...(r.limiteDoCartao ? { limite: r.limiteDoCartao } : {}),
            ...(r.jaTemNaFatura ? { faturasEmAndamento: [{ valor: r.jaTemNaFatura }] } : {}),
          },
        }
      : {}),
    ...(feitos.has('limite') && r.limiteMensal ? { limiteMensal: r.limiteMensal } : {}),
  };
}

/** Quanto entra e quanto já sai todo mês, com o que foi respondido até aqui. */
export function somaDoMes(r: Respostas, feitos: ReadonlySet<Passo>): { entra: number; sai: number } {
  return {
    entra: feitos.has('renda') ? (r.rendaValor ?? 0) : 0,
    sai: feitos.has('fixas') ? r.fixas.reduce((s, c) => s + (c.valor ?? 0), 0) : 0,
  };
}
