import type { MensagemDoc, PropostaGuardada } from '../../banco/documentos.ts';
import type { Simulacao } from '../../contrato/index.ts';
import type { Esperando } from '../../dominio/assistente/tipos.ts';
import { formatarDiaMes } from '../../dominio/datas.ts';
import { formatarReais } from '../../dominio/dinheiro.ts';

/** O que o assistente vai dizer. Só vira mensagem gravada no fim, junto com a da pessoa. */
export interface Resposta {
  texto: string;
  propostas?: PropostaGuardada[];
  simulacao?: Simulacao | null;
  exemplos?: string[];
  esperando?: Esperando | null;
  fonte?: 'local' | 'ia';
  /** Mensagens antigas que já mudaram no banco. */
  atualizadas?: MensagemDoc[];
  /** Mensagem antiga de onde as propostas saíram: elas passam para esta resposta. */
  tiradasDe?: string;
  avisoDaIA?: string | null;
}

/** Nomes que o motor usa quando a pessoa não disse com o que foi. */
export const SEM_NOME = new Set(['Gasto', 'Entrada']);

/** O texto que acompanha os cartões e o que fica faltando a pessoa responder. */
export function falarDasPropostas(propostas: readonly PropostaGuardada[]): Pick<Resposta, 'texto' | 'esperando'> {
  const [primeira] = propostas;
  if (!primeira) return { texto: 'Não achei nada para anotar aí.', esperando: null };
  const pendente = propostas.find((x) => x.pendencia !== null)?.pendencia;
  const esperando: Esperando | null = pendente ? { campo: pendente.campo, opcoes: pendente.opcoes, frase: null } : null;
  if (propostas.length > 1) {
    const repetidos = propostas.filter((x) => x.parecido).length;
    return {
      texto: [
        `Entendi ${propostas.length} coisas para anotar.`,
        pendente ? pendente.pergunta : 'Confira e confirme uma por uma, ou responda "sim" para salvar todas.',
        ...(repetidos > 0 ? [repetidos === 1 ? 'Uma delas parece repetida.' : `${repetidos} delas parecem repetidas.`] : []),
      ].join(' '),
      esperando,
    };
  }
  const { dados, parecido } = primeira;
  const partes: string[] = [];
  if (dados.tipo === 'lancamento' && dados.contaFixa) partes.push(`É o pagamento de ${dados.contaFixa.descricao}, então a conta deste mês fica como paga.`);
  if (parecido) partes.push(`Já existe um igual em ${formatarDiaMes(parecido.data)}. Confirme só se for outro.`);
  if (pendente) return { texto: [...partes, pendente.pergunta].join(' '), esperando };
  if (dados.tipo === 'lancamento' && SEM_NOME.has(dados.descricao)) {
    return {
      texto: [...partes, `Entendi ${formatarReais(dados.valor)}. ${dados.natureza === 'receita' ? 'De onde veio?' : 'Com o que foi?'} Você também pode confirmar assim mesmo.`].join(' '),
      esperando: { campo: 'descricao', opcoes: [], frase: null },
    };
  }
  return { texto: [...partes, dados.tipo === 'apagar' ? 'Achei este. Posso apagar?' : 'Entendi assim. Posso salvar?'].join(' '), esperando };
}

export function falarDaSimulacao(s: Simulacao): string {
  const inicio = s.veredito === 'cabe' ? 'Cabe no seu dinheiro.' : s.veredito === 'apertado' ? 'Cabe, mas fica apertado.' : 'Hoje não cabe.';
  return `${inicio} ${s.explicacao}${s.provisorio ? ' Ainda conheço pouco do seu dinheiro, então é uma conta provisória.' : ''}`;
}
