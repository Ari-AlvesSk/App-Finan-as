import { randomUUID } from 'node:crypto';
import { criarApp } from '../app.ts';
import type { Config } from '../config.ts';
import { type Data, diaDaSemana, diaDe, hojeNoFuso, mesDe, primeiroDia, somarDias, somarMeses, somarMesesNaData } from '../dominio/datas.ts';
import { Limitador } from '../util/limitador.ts';
import { semLog } from '../util/log.ts';
import { Cliente } from './cliente.ts';

/** Conta de demonstração. Só existe em banco local: ver a trava em semear.ts. */
export const DEMONSTRACAO = { nome: 'Dani Souza', email: 'demo@exemplo.com', senha: 'conta-de-demonstracao' };
const FUSO = 'America/Sao_Paulo';

/** Gastos do dia a dia: em que dias da semana costumam cair, com que chance e quanto custam. */
interface Habito {
  nome: string;
  dias: readonly number[];
  chance: number;
  de: number;
  ate: number;
  onde: 'conta' | 'dinheiro' | 'vale' | 'nubank' | 'inter';
}
const HABITOS: readonly Habito[] = [
  { nome: 'Supermercado Bom Preço', dias: [6], chance: 0.95, de: 9_800, ate: 21_000, onde: 'vale' },
  { nome: 'Feira livre', dias: [0], chance: 0.7, de: 2_800, ate: 5_600, onde: 'dinheiro' },
  { nome: 'Padaria Pão Quente', dias: [2, 4, 6], chance: 0.6, de: 780, ate: 2_450, onde: 'conta' },
  { nome: 'Restaurante da Praça', dias: [1, 3, 5], chance: 0.45, de: 2_490, ate: 4_200, onde: 'conta' },
  { nome: 'iFood', dias: [0, 5], chance: 0.5, de: 3_890, ate: 8_490, onde: 'nubank' },
  { nome: 'Uber', dias: [1, 4, 5, 6], chance: 0.35, de: 1_190, ate: 3_480, onde: 'nubank' },
  { nome: 'Posto Avenida', dias: [3], chance: 0.5, de: 11_000, ate: 17_500, onde: 'inter' },
  { nome: 'Drogaria Central', dias: [2, 5], chance: 0.14, de: 1_890, ate: 9_650, onde: 'nubank' },
  { nome: 'Bar do Zeca', dias: [5, 6], chance: 0.3, de: 4_500, ate: 10_800, onde: 'inter' },
  { nome: 'Cinema Center', dias: [0, 6], chance: 0.25, de: 4_400, ate: 7_600, onde: 'nubank' },
];
/** Compras soltas: quantos dias antes de hoje. */
const SOLTAS: readonly { antes: number; nome: string; valor: number; onde: Habito['onde']; categoria?: string; parcelas?: number; estorno?: boolean }[] = [
  { antes: 96, nome: 'Geladeira', valor: 279_900, onde: 'inter', categoria: 'Móveis e consertos', parcelas: 10 },
  { antes: 88, nome: 'Pet Shop Amigo Fiel', valor: 13_490, onde: 'nubank' },
  { antes: 74, nome: 'Salão Bela', valor: 8_500, onde: 'conta', categoria: 'Cuidados pessoais' },
  { antes: 61, nome: 'Livraria Página Um', valor: 7_980, onde: 'nubank', categoria: 'Cursos e livros' },
  { antes: 52, nome: 'Pet Shop Amigo Fiel', valor: 9_870, onde: 'nubank' },
  { antes: 45, nome: 'Tênis de corrida', valor: 38_970, onde: 'nubank', categoria: 'Roupas e calçados', parcelas: 3 },
  { antes: 38, nome: 'Presente da vó', valor: 12_000, onde: 'conta', categoria: 'Presentes e doações' },
  { antes: 30, nome: 'Loja Vestir', valor: 18_990, onde: 'inter', categoria: 'Roupas e calçados' },
  { antes: 26, nome: 'Loja Vestir', valor: 6_990, onde: 'inter', categoria: 'Roupas e calçados', estorno: true },
  { antes: 19, nome: 'Pet Shop Amigo Fiel', valor: 14_250, onde: 'nubank' },
  { antes: 12, nome: 'Presentes de fim de ano', valor: 24_600, onde: 'nubank', categoria: 'Presentes e doações', parcelas: 2 },
  { antes: 9, nome: 'Ingresso do show', valor: 9_600, onde: 'nubank', categoria: 'Cinema, shows e festas' },
  { antes: 6, nome: 'Salão Bela', valor: 9_000, onde: 'conta', categoria: 'Cuidados pessoais' },
];

/** Sorteio sempre igual: a mesma data gera os mesmos dados. */
function sorteio(semente: number): () => number {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export interface ResumoDaDemonstracao {
  de: Data;
  ate: Data;
  lancamentos: number;
  contasFixas: number;
  cartoes: number;
  reservas: number;
  emprestimos: number;
}

/**
 * Vive uns 4 meses pela pessoa, um dia de cada vez, usando a própria API com o relógio adiantando.
 * Assim os dados passam pelas mesmas regras das telas.
 */
export async function criarDemonstracao(config: Config, agora: Date): Promise<ResumoDaDemonstracao> {
  const hoje = hojeNoFuso(agora, FUSO);
  const comeco = primeiroDia(mesDe(somarDias(hoje, -110)));
  let relogio = agora.getTime();
  const { servidor, app } = await criarApp(
    { ...config, email: null, ia: null, relogioFixo: null, cadastroAberto: true },
    { agora: () => new Date(relogio), log: semLog, limitador: new Limitador(() => relogio), enviarEmail: null, ia: null },
  );
  try {
    await app.banco.conectar();
    const visitante = new Cliente(servidor);
    const { email, senha, nome } = DEMONSTRACAO;

    // Se já existe uma de antes, sai para dar lugar à nova.
    const antiga = await visitante.pedir('entrar', { corpo: { email, senha } });
    if (antiga.status === 200) await new Cliente(servidor, antiga.corpo.token as string).certo('excluirConta', { corpo: { senha } });

    /** Oito da manhã daquele dia. No dia de hoje, um pouco antes de agora. */
    const amanhecer = (dia: Data): number => (dia === hoje ? Math.max(Date.parse(`${dia}T00:00:10-03:00`), agora.getTime() - 3_600_000) : Date.parse(`${dia}T08:00:00-03:00`));
    relogio = amanhecer(comeco);
    const { token, pessoa } = await visitante.certo('cadastrar', { corpo: { nome, email, senha, fuso: FUSO } });
    const eu = new Cliente(servidor, token);
    /** A sessão nasceu "há meses": se o banco a apagar por vencida, entra de novo. */
    const certo: Cliente['certo'] = async (rota, entrada) => {
      relogio += relogio + 40_000 < agora.getTime() ? 20_000 : 5;
      const r = await eu.pedir(rota, entrada as never);
      if (r.status === 401) eu.token = (await visitante.certo('entrar', { corpo: { email, senha } })).token;
      else if (r.status === 200) return r.corpo;
      else throw new Error(`${rota} respondeu ${r.status}: ${JSON.stringify(r.corpo)}`);
      return eu.certo(rota, entrada);
    };

    const { categorias } = await certo('listarCategorias');
    const cat = (n: string): string => {
      const achada = categorias.find((c) => c.nome === n);
      if (!achada) throw new Error(`não existe a categoria ${n}`);
      return achada.id;
    };

    // ----- Contas, cartões, reservas -----
    const conta = pessoa.contaPadraoId ?? '';
    await certo('mudarConta', { parametros: { id: conta }, corpo: { nome: 'Nubank', instituicao: 'nubank', saldoInicial: 148_730, saldoInicialData: comeco } });
    const { conta: dinheiro } = await certo('criarConta', { corpo: { nome: 'Carteira', tipo: 'dinheiro', saldoInicial: 18_000 } });
    const { conta: vale } = await certo('criarConta', { corpo: { nome: 'Vale-alimentação', tipo: 'vale', saldoInicial: 9_640, incluirNoSaldo: false } });
    const { conta: poupanca } = await certo('criarConta', { corpo: { nome: 'Poupança', tipo: 'poupanca', instituicao: 'caixa', saldoInicial: 525_000 } });
    const { cartao: nubank } = await certo('criarCartao', { corpo: { nome: 'Nubank', instituicao: 'nubank', final: '4821', limite: 600_000, diaFechamento: 20, diaVencimento: 27, contaPagamentoId: conta } });
    const { cartao: inter } = await certo('criarCartao', { corpo: { nome: 'Inter', instituicao: 'inter', final: '9035', limite: 450_000, diaFechamento: 3, diaVencimento: 10, contaPagamentoId: conta } });
    const onde = { conta: { contaId: conta }, dinheiro: { contaId: dinheiro.id }, vale: { contaId: vale.id }, nubank: { cartaoId: nubank.id }, inter: { cartaoId: inter.id } };

    const { reserva: emergencia } = await certo('criarReserva', { corpo: { nome: 'Reserva de emergência', icone: 'piggy-bank', cor: 'verde', meta: 1_200_000, guardado: 480_000, contaId: poupanca.id } });
    const { reserva: viagem } = await certo('criarReserva', { corpo: { nome: 'Praia nas férias', icone: 'plane', cor: 'azul', meta: 350_000, dataDaMeta: primeiroDia(somarMeses(mesDe(hoje), 7)), guardado: 40_000, contaId: poupanca.id } });

    // ----- Rendas, contas fixas e assinaturas -----
    const mensal = (dia: number) => ({ frequencia: 'mensal' as const, regra: { tipo: 'dia_do_mes' as const, dia } });
    await certo('criarRecorrencia', { corpo: { tipo: 'receita', descricao: 'Salário', valor: 482_000, frequencia: 'mensal', regra: { tipo: 'dia_util', ordem: 5 }, contaId: conta, categoriaId: cat('Salário') } });
    await certo('criarRecorrencia', { corpo: { tipo: 'receita', descricao: 'Vale-alimentação', valor: 66_000, ...mensal(1), contaId: vale.id, categoriaId: cat('Outras entradas'), automatica: true } });
    await certo('criarRecorrencia', { corpo: { tipo: 'despesa', descricao: 'Aluguel', valor: 160_000, ...mensal(10), contaId: conta, categoriaId: cat('Aluguel ou prestação') } });
    await certo('criarRecorrencia', { corpo: { tipo: 'despesa', descricao: 'Condomínio', valor: 35_000, ...mensal(10), contaId: conta, categoriaId: cat('Condomínio') } });
    await certo('criarRecorrencia', { corpo: { tipo: 'despesa', descricao: 'Luz', valor: 14_500, valorVariavel: true, ...mensal(15), contaId: conta, categoriaId: cat('Luz') } });
    await certo('criarRecorrencia', { corpo: { tipo: 'despesa', descricao: 'Água', valor: 7_200, valorVariavel: true, ...mensal(18), contaId: conta, categoriaId: cat('Água') } });
    await certo('criarRecorrencia', { corpo: { tipo: 'despesa', descricao: 'Internet', valor: 9_990, ...mensal(12), contaId: conta, categoriaId: cat('Internet e celular') } });
    const assinatura = { tipo: 'despesa' as const, assinatura: true, automatica: true, cartaoId: nubank.id };
    await certo('criarRecorrencia', { corpo: { ...assinatura, descricao: 'Netflix', valor: 4_490, ...mensal(8), categoriaId: cat('Assinaturas') } });
    await certo('criarRecorrencia', { corpo: { ...assinatura, descricao: 'Spotify', valor: 2_390, ...mensal(14), categoriaId: cat('Assinaturas') } });
    await certo('criarRecorrencia', { corpo: { ...assinatura, descricao: 'Academia', valor: 9_990, ...mensal(5), categoriaId: cat('Academia e esporte') } });
    await certo('criarRecorrencia', { corpo: { ...assinatura, descricao: 'Plano do celular', valor: 5_490, ...mensal(22), assinatura: false, categoriaId: cat('Internet e celular') } });
    await certo('criarRecorrencia', { corpo: { tipo: 'despesa', descricao: 'Seguro do carro', valor: 168_000, frequencia: 'anual', regra: { tipo: 'dia_do_mes', dia: 20 }, inicio: `${somarMeses(mesDe(hoje), 3)}-20`, contaId: conta, categoriaId: cat('Seguros') } });

    await certo('mudarLimites', {
      corpo: {
        limites: [
          { categoriaId: null, valor: 620_000 }, { categoriaId: cat('Mercado'), valor: 90_000 }, { categoriaId: cat('Comer fora'), valor: 75_000 },
          { categoriaId: cat('Transporte'), valor: 90_000 }, { categoriaId: cat('Lazer'), valor: 28_000 },
        ],
      },
    });
    await certo('primeirosPassos', { corpo: {} });

    // ----- Um dia de cada vez -----
    const sortear = sorteio(Number(hoje.replaceAll('-', '')));
    const entre = (de: number, ate: number) => Math.round(de + sortear() * (ate - de));
    /** Terminado em ,90 ou ,50 na maioria das vezes, como preço de verdade. */
    const preco = (h: Habito) => (sortear() < 0.5 ? Math.max(h.de, Math.round(entre(h.de, h.ate) / 100) * 100 - 10) : entre(h.de, h.ate));
    let emprestei: string | null = null;
    let peguei: string | null = null;

    for (let dia = comeco; dia <= hoje; dia = somarDias(dia, 1)) {
      relogio = Math.max(relogio, amanhecer(dia));
      const numero = diaDe(dia);
      const restam = (Date.parse(hoje) - Date.parse(dia)) / 86_400_000;

      // A água mais recente fica para trás de propósito: a tela precisa mostrar uma conta atrasada.
      const { previstas } = await certo('listarLancamentos', { busca: { mes: mesDe(dia), limite: 1 } });
      for (const p of previstas.filter((x) => x.data === dia)) {
        if (p.descricao === 'Água' && dia > somarMesesNaData(hoje, -1)) continue;
        const valor = p.descricao === 'Luz' ? entre(12_800, 19_600) : p.descricao === 'Água' ? entre(6_300, 8_900) : undefined;
        await certo('confirmarOcorrencia', { parametros: { id: p.recorrenciaId, ocorrencia: p.ocorrencia }, corpo: valor ? { valor } : {} });
      }

      for (const h of HABITOS) {
        if (!h.dias.includes(diaDaSemana(dia)) || sortear() > h.chance) continue;
        await certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: h.nome, valor: preco(h), data: dia, ...onde[h.onde] } });
      }
      for (const s of SOLTAS.filter((x) => x.antes === restam)) {
        await certo('criarLancamento', {
          corpo: {
            tipo: 'despesa', descricao: s.nome, valor: s.valor, data: dia, ...onde[s.onde], ...(s.estorno ? { estorno: true } : {}),
            ...(s.categoria ? { categoriaId: cat(s.categoria) } : {}), ...(s.parcelas ? { parcelas: { quantidade: s.parcelas } } : {}),
          },
        });
      }
      if (numero === 16) await certo('criarLancamento', { corpo: { tipo: 'receita', descricao: 'Aulas particulares', valor: entre(38_000, 82_000), data: dia, contaId: conta, categoriaId: cat('Trabalhos extras') } });
      if (numero === 3) await certo('transferir', { corpo: { deContaId: conta, paraContaId: dinheiro.id, valor: 20_000, data: dia, descricao: 'Saque' } });
      if (numero === 11) {
        await certo('transferir', { corpo: { deContaId: conta, paraContaId: poupanca.id, valor: 45_000, data: dia, descricao: 'Para a poupança' } });
        await certo('moverReserva', { parametros: { id: emergencia.id }, corpo: { tipo: 'guardar', valor: 20_000, data: dia } });
        await certo('moverReserva', { parametros: { id: viagem.id }, corpo: { tipo: 'guardar', valor: 25_000, data: dia } });
      }

      // Faturas: paga tudo no vencimento.
      if (numero === 27 || numero === 10) {
        const cartao = numero === 27 ? nubank : inter;
        const { fatura } = await certo('verFatura', { parametros: { id: cartao.id, ref: mesDe(dia) } });
        if (fatura.falta > 0) await certo('pagarFatura', { parametros: { id: cartao.id, ref: mesDe(dia) }, corpo: { contaId: conta, data: dia } });
      }

      if (restam === 70) emprestei = (await certo('criarEmprestimo', { corpo: { sentido: 'emprestei', pessoa: 'Léo', valor: 40_000, data: dia, contaId: conta, previsao: somarDias(hoje, 20) } })).emprestimo.id;
      if (restam === 35 && emprestei) await certo('pagarEmprestimo', { parametros: { id: emprestei }, corpo: { valor: 15_000, data: dia, contaId: conta } });
      if (restam === 50) peguei = (await certo('criarEmprestimo', { corpo: { sentido: 'peguei', pessoa: 'Tia Célia', valor: 120_000, parcelas: 4, data: dia, contaId: conta, previsao: somarDias(dia, 30) } })).emprestimo.id;
      if (restam === 20 && peguei) await certo('pagarEmprestimo', { parametros: { id: peguei }, corpo: { valor: 30_000, data: dia, contaId: conta } });
    }

    // ----- O que está acontecendo agora -----
    await certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Dentista', valor: 18_000, data: somarDias(hoje, 9), pago: false, contaId: conta, categoriaId: cat('Médico e exames') } });
    await certo('importar', {
      corpo: {
        id: randomUUID(), nomeDoArquivo: 'extrato-poupanca.ofx', formato: 'ofx', destino: { contaId: poupanca.id },
        linhas: [
          { data: somarDias(hoje, -33), descricao: 'Rendimento da poupança', valor: 3_120, tipo: 'receita', categoriaId: cat('Rendimentos') },
          { data: somarDias(hoje, -3), descricao: 'Rendimento da poupança', valor: 3_245, tipo: 'receita', categoriaId: cat('Rendimentos') },
        ],
      },
    });
    const { segredo } = await certo('criarChave', { corpo: { nome: 'iPhone' } });
    const celular = new Cliente(servidor);
    celular.cabecalhos = { authorization: `Bearer ${segredo}` };
    await celular.certo('capturar', { corpo: { valor: 18.5, estabelecimento: 'Padaria Pão Quente', cartao: 'Nubank' } });
    await celular.certo('capturar', { corpo: { valor: 67.9, estabelecimento: 'PAG*MARIADASILVA', cartao: 'Nubank' } });

    for (const texto of ['oi', 'quanto gastei com mercado este mês?', 'posso comprar uma TV de 2000 em 10x?', 'gastei 32 no almoço']) await certo('enviarMensagem', { corpo: { texto } });

    // Deixa só a conta: quem for usar entra do zero.
    relogio = agora.getTime();
    const [lancamentos, recorrencias, cartoes, reservas, emprestimos] = await Promise.all([
      contar(certo), certo('listarRecorrencias'), certo('listarCartoes'), certo('listarReservas'), certo('listarEmprestimos'),
    ]);
    await certo('sair');
    return {
      de: comeco, ate: hoje, lancamentos, contasFixas: recorrencias.recorrencias.length, cartoes: cartoes.cartoes.length,
      reservas: reservas.reservas.length, emprestimos: emprestimos.emprestimos.length,
    };
  } finally {
    await servidor.close();
    await app.banco.fechar();
  }
}

async function contar(certo: Cliente['certo']): Promise<number> {
  const { resumo } = await certo('listarLancamentos', { busca: { limite: 1 } });
  return resumo?.quantidade ?? 0;
}
