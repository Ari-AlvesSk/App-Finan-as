import { randomUUID } from 'node:crypto';
import { describe, expect, inject, it } from 'vitest';
import { lerConfig } from '../../src/config.ts';
import { DEMONSTRACAO, criarDemonstracao } from '../../src/dev/demonstracao.ts';
import { Cliente, abrirApi } from '../apoio/api.ts';

interface Bruto {
  _id: string; tipo: string; sentido: 'entrada' | 'saida'; valor: number; data: string; situacao: string; descricao: string;
  conta_id: string | null; conta_destino_id: string | null; cartao_id: string | null; cartao_titular_id: string | null; fatura_ref: string | null; categoria_id: string | null;
}
const soma = (lista: Bruto[], quanto: (l: Bruto) => number) => lista.reduce((s, l) => s + quanto(l), 0);
const porGrupo = (lista: Bruto[], chave: (l: Bruto) => string | null, quanto: (l: Bruto) => number) => {
  const m: Record<string, number> = {};
  for (const l of lista) m[chave(l) ?? 'nenhuma'] = (m[chave(l) ?? 'nenhuma'] ?? 0) + quanto(l);
  return m;
};
const gasto = (l: Bruto) => (l.sentido === 'saida' ? l.valor : -l.valor);

/**
 * Meses de uso de verdade, e as contas refeitas aqui por fora, só com os dados brutos. Se alguma
 * tela somar errado, os dois lados discordam.
 */
describe('conta de demonstração', () => {
  it.each(['2026-12-28T18:00:00Z', '2027-03-01T03:30:00Z', '2027-08-31T23:00:00Z'])('semeada em %s, os números das telas batem com a soma dos lançamentos', async (instante) => {
    const banco = `t_${randomUUID().slice(0, 8)}`;
    const config = { ...lerConfig({ MONGODB_URI: inject('mongoUri'), MONGODB_BANCO: banco }), custoDaSenha: { N: 2 ** 10, r: 8, p: 1 } };
    const primeira = await criarDemonstracao(config, new Date(instante));
    expect(primeira.lancamentos).toBeGreaterThan(150);
    // Semear de novo troca a conta velha por uma igual.
    if (instante.startsWith('2026')) expect(await criarDemonstracao(config, new Date(instante))).toEqual(primeira);

    const api = await abrirApi({ agora: instante, config: { mongoBanco: banco } });
    try {
      const eu = new Cliente(api.servidor);
      const { email, senha } = DEMONSTRACAO;
      eu.token = (await eu.certo('entrar', { corpo: { email, senha } })).token;
      const inicio = await eu.certo('inicio');
      const { hoje, mes } = inicio;
      expect(hoje).toBe(primeira.ate);
      const [dados, contas, cartoes, analises, planejamento] = await Promise.all([eu.certo('baixarDados'), eu.certo('listarContas'), eu.certo('listarCartoes'), eu.certo('analises'), eu.certo('planejamento')]);
      const todos = dados['lancamentos'] as Bruto[];
      expect(todos).toHaveLength(primeira.lancamentos);
      expect(todos.every((l) => Number.isInteger(l.valor) && l.valor > 0)).toBe(true);

      // Saldo de cada conta, movimento por movimento.
      const iniciais = dados['contas'] as { _id: string; saldo_inicial: number; saldo_inicial_data: string; incluir_no_saldo: boolean }[];
      let bruto = 0;
      for (const c of iniciais) {
        const valem = todos.filter((l) => l.situacao === 'pago' && l.data >= c.saldo_inicial_data && l.data <= hoje);
        const saldo = c.saldo_inicial + soma(valem.filter((l) => l.conta_id === c._id), (l) => -gasto(l)) + soma(valem.filter((l) => l.conta_destino_id === c._id), (l) => l.valor);
        expect(contas.contas.find((x) => x.id === c._id)?.saldo, `saldo de ${c._id}`).toBe(saldo);
        if (c.incluir_no_saldo) bruto += saldo;
      }
      const guardado = (dados['reservas'] as { guardado: number }[]).reduce((s, r) => s + r.guardado, 0);
      expect(inicio.saldo).toEqual({ total: bruto - guardado, bruto, guardado });

      // Gastos e entradas de cada mês.
      const despesas = todos.filter((l) => l.tipo === 'despesa');
      for (const m of analises.evolucao) {
        const [d, r] = ['despesa', 'receita'].map((t) => todos.filter((l) => l.tipo === t && l.data.startsWith(m.mes)));
        // Conta fixa que venceu e ninguém confirmou continua contando no mês dela, nas duas telas.
        const { gastos, entradas } = await eu.certo('inicio', { busca: { mes: m.mes } });
        const recebido = soma(r ?? [], (l) => l.valor);
        expect([m.mes, m.gastos, m.entradas]).toEqual([m.mes, soma(d ?? [], gasto) + gastos.previsto, entradas.total]);
        expect(entradas.recebido).toBe(recebido);
        if (m.mes < mes) expect(m.entradas).toBe(recebido);
      }
      const doMes = despesas.filter((l) => l.data.startsWith(mes));
      expect(inicio.gastos.total).toBe(soma(doMes, gasto) + inicio.gastos.previsto);
      expect(inicio.gastos.ateHoje).toBe(soma(doMes.filter((l) => l.data <= hoje), gasto));

      // Análises: as fatias somam o total, e as filhas somam a mãe.
      expect(analises.categorias.reduce((s, f) => s + f.total, 0)).toBe(inicio.gastos.total);
      for (const f of analises.categorias) if (f.filhas.length > 0) expect(f.filhas.reduce((s, x) => s + x.total, 0)).toBe(f.total);

      // Faturas: total, pago e o que ocupa do limite.
      const faturaDe = (l: Bruto) => `${l.cartao_titular_id}|${l.fatura_ref}`;
      const totais = porGrupo(despesas.filter((l) => l.cartao_id), faturaDe, gasto);
      const pagos = porGrupo(todos.filter((l) => l.tipo === 'pagamento_fatura'), faturaDe, (l) => l.valor);
      for (const k of cartoes.cartoes) {
        const daqui = Object.keys(totais).filter((x) => x.startsWith(k.id));
        for (const chave of daqui) {
          const ref = chave.split('|')[1] ?? '';
          const { fatura, compras } = await eu.certo('verFatura', { parametros: { id: k.id, ref } });
          expect([fatura.total, fatura.pago, compras.length], chave).toEqual([totais[chave], pagos[chave] ?? 0, despesas.filter((l) => faturaDe(l) === chave).length]);
        }
        expect(k.limiteUsado).toBe(daqui.reduce((s, x) => s + Math.max(0, (totais[x] ?? 0) - (pagos[x] ?? 0)), 0));
        expect(k.limiteDisponivel).toBe((k.limite ?? 0) - k.limiteUsado);
      }

      // Quanto posso gastar por dia: refeito a partir da lista de eventos.
      const { porDia } = inicio;
      let saldo = porDia.saldo;
      let menor = Number.POSITIVE_INFINITY;
      const dia = 86_400_000;
      for (let t = Date.parse(hoje), n = 1; t <= Date.parse(porDia.ate); t += dia, n += 1) {
        const d = new Date(t).toISOString().slice(0, 10);
        saldo += porDia.eventos.filter((e) => e.data === d).reduce((s, e) => s + e.valor, 0);
        menor = Math.min(menor, Math.floor(saldo / n));
      }
      expect(porDia.porDia).toBe(Math.max(0, menor));
      expect(planejamento.porDia).toEqual(porDia);

      // Tem de tudo para mostrar.
      expect(cartoes.parcelamentos.length).toBeGreaterThan(0);
      expect((await eu.certo('avisos')).avisos.map((a) => a.tipo)).toEqual(expect.arrayContaining(['conta_atrasada', 'revisar']));
      expect((await eu.certo('conversa')).mensagens.at(-1)?.propostas).toHaveLength(1);
      expect((await eu.certo('listarEmprestimos')).totais).toEqual({ euDevo: 90_000, meDevem: 25_000 });
    } finally {
      await api.fechar();
    }
  }, 120_000);
});
