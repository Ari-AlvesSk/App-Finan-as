import type { CategoriaDoc, ContaDoc } from '../banco/documentos.ts';
import type { DadosDaPessoa, SemDono } from '../banco/escopo.ts';
import { DESPESAS_PADRAO, RECEITAS_PADRAO } from '../dominio/categoriasPadrao.ts';
import type { Data } from '../dominio/datas.ts';
import { novoId } from '../util/ids.ts';

export function categoriasIniciais(agora: Date): SemDono<CategoriaDoc>[] {
  const docs: SemDono<CategoriaDoc>[] = [];
  const base = { arquivada: false, criado_em: agora, atualizado_em: agora };
  for (const [tipo, lista] of [['despesa', DESPESAS_PADRAO], ['receita', RECEITAS_PADRAO]] as const) {
    for (const mae of lista) {
      const id = novoId();
      docs.push({ _id: id, tipo, nome: mae.nome, chave: mae.chave, icone: mae.icone, cor: mae.cor, grupo: mae.grupo, mae_id: null, ordem: docs.length, ...base });
      for (const filha of mae.filhas ?? []) {
        docs.push({ _id: novoId(), tipo, nome: filha.nome, chave: filha.chave, icone: filha.icone, cor: mae.cor, grupo: filha.grupo, mae_id: id, ordem: docs.length, ...base });
      }
    }
  }
  return docs;
}

export function contaInicial(id: string, hoje: Data, agora: Date): SemDono<ContaDoc> {
  return {
    _id: id,
    nome: 'Minha conta',
    tipo: 'corrente',
    instituicao: null,
    cor: null,
    saldo_inicial: 0,
    saldo_inicial_data: hoje,
    incluir_no_saldo: true,
    arquivada: false,
    criado_em: agora,
    atualizado_em: agora,
  };
}

/** Quem acabou de se cadastrar já pode anotar: categorias prontas e uma conta. */
export async function criarDadosIniciais(d: DadosDaPessoa, p: { contaId: string; hoje: Data; agora: Date }): Promise<void> {
  await d.contas.inserir(contaInicial(p.contaId, p.hoje, p.agora));
  await d.categorias.inserirVarios(categoriasIniciais(p.agora));
}
