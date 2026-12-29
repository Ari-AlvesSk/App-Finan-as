import { useId, useState } from 'react';
import { useHoje } from '../../api/pessoa.ts';
import { type Onde, deOnde, paraOnde, useReferencias } from '../../api/referencias.ts';
import type { CorpoDaRota, Lancamento } from '../../contrato/index.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeData, CampoDeDinheiro, CampoDeObservacao, CampoDeTexto } from '../../ui/Campos.tsx';
import { CampoDeCategoria, ChipsDeOnde } from '../../ui/Escolhas.tsx';
import { Folha } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { plural } from '../../util/texto.ts';
import { avisarGravado } from '../anotar/recados.ts';
import { EscolhaDaFatura, cicloDoCartao, explicarFatura } from '../anotar/pecas.tsx';
import { perguntarEscopo } from './apagar.ts';

/** Muda só o que a pessoa mexeu. Em compra parcelada, pergunta para quais parcelas vale. */
export function EditarLancamento({ de: l, parcelas, aberta, aoVoltar, aoFechar }: { de: Lancamento; parcelas: Lancamento[]; aberta: boolean; aoVoltar: () => void; aoFechar: () => void }) {
  const hoje = useHoje();
  const refs = useReferencias();
  const id = useId();
  const formulario = useFormulario();
  const [descricao, setDescricao] = useState(l.descricao);
  const [valor, setValor] = useState<number | null>(l.valor);
  const [data, setData] = useState(l.data);
  const [onde, setOnde] = useState<Onde | null>(paraOnde(l));
  const [para, setPara] = useState(l.contaDestinoId);
  const [categoriaId, setCategoriaId] = useState(l.categoriaId);
  const [observacao, setObservacao] = useState(l.observacao ?? '');
  const [faturaRef, setFaturaRef] = useState<string | null>(l.faturaRef);

  const comCategoria = l.tipo === 'despesa' || l.tipo === 'receita';
  const antes = paraOnde(l);
  const mudouOnde = onde !== null && (onde.id !== antes?.id || onde.tipo !== antes.tipo);
  const cartao = onde?.tipo === 'cartao' ? refs.cartao(onde.id) : undefined;
  const ciclo = cartao && cicloDoCartao(refs, cartao);
  const certa = ciclo && explicarFatura(ciclo, l.parcela && !mudouOnde && l.faturaRef ? l.data : data, hoje).ref;

  // Outra data pode cair em outra fatura: volta para a escolha automática.
  const mudarData = (nova: string) => {
    setData(nova);
    setFaturaRef(nova === l.data && !mudouOnde ? l.faturaRef : null);
  };
  const salvar = async () => {
    if (valor === null) return formulario.recusar({ valor: 'Escreva o valor.' });
    const mudancas: CorpoDaRota<'mudarLancamento'> = {
      ...(descricao.trim() !== l.descricao ? { descricao } : {}),
      ...(valor !== l.valor ? { valor } : {}),
      ...(data !== l.data ? { data } : {}),
      ...(mudouOnde ? deOnde(onde) : {}),
      ...(para && para !== l.contaDestinoId ? { contaDestinoId: para } : {}),
      ...(categoriaId && categoriaId !== l.categoriaId ? { categoriaId } : {}),
      ...(observacao.trim() !== (l.observacao ?? '') ? { observacao: observacao.trim() || null } : {}),
      ...(cartao && faturaRef && (faturaRef !== l.faturaRef || data !== l.data || mudouOnde) ? { faturaRef } : {}),
    };
    if (Object.keys(mudancas).length === 0) return aoVoltar();
    const escopo = await perguntarEscopo(l, 'Mudar');
    if (!escopo) return;
    const r = await formulario.enviar('mudarLancamento', { parametros: { id: l.id }, corpo: { ...mudancas, escopo } });
    if (!r) return;
    aoFechar();
    if (r.aprendizado && r.aprendizado.antigos > 0 && comCategoria) avisarGravado(r, l.tipo === 'receita' ? 'receita' : 'despesa');
    else avisar(r.lancamentos.length > 1 ? `Mudança salva em ${plural(r.lancamentos.length, 'parcela', 'parcelas')}.` : 'Mudança salva.');
  };
  return (
    <Folha
      aberta={aberta}
      aoFechar={aoFechar}
      segurar
      titulo="Editar"
      rodape={
        <>
          <Botao onClick={aoVoltar}>Voltar</Botao>
          <Botao type="submit" form={id} jeito="principal" ocupado={formulario.ocupado}>
            Salvar mudança
          </Botao>
        </>
      }
    >
      <Formulario de={formulario} aoEnviar={salvar} id={id}>
        <CampoDeDinheiro rotulo={l.parcela ? `Valor desta parcela (${l.parcela.numero} de ${l.parcela.total})` : 'Valor'} valor={valor} aoMudar={setValor} erro={formulario.erroDe('valor')} />
        <CampoDeTexto rotulo="Descrição" maxLength={80} valor={descricao} aoMudar={setDescricao} erro={formulario.erroDe('descricao')} />
        {comCategoria && <CampoDeCategoria tipo={l.tipo === 'receita' ? 'receita' : 'despesa'} valor={categoriaId} aoMudar={setCategoriaId} erro={formulario.erroDe('categoriaId')} />}
        {l.tipo === 'transferencia' ? (
          <>
            <ChipsDeOnde rotulo="De qual conta saiu" soContas fora={para} valor={onde} aoMudar={setOnde} erro={formulario.erroDe('contaId')} />
            <ChipsDeOnde rotulo="Para qual conta foi" soContas fora={onde?.id ?? null} valor={para ? { tipo: 'conta', id: para } : null} aoMudar={(o) => setPara(o.id)} erro={formulario.erroDe('contaDestinoId')} />
          </>
        ) : (
          <ChipsDeOnde
            rotulo={l.sentido === 'entrada' ? 'Onde entrou' : 'Como pagou'}
            soContas={l.tipo !== 'despesa'}
            valor={onde}
            aoMudar={(o) => {
              setOnde(o);
              setFaturaRef(o.tipo === 'cartao' && o.id === l.cartaoId ? l.faturaRef : null);
            }}
            erro={formulario.erroDe('contaId', 'cartaoId')}
          />
        )}
        <CampoDeData rotulo="Data" valor={data} aoMudar={mudarData} erro={formulario.erroDe('data')} dica={l.parcela && parcelas.length > 1 ? 'Nas próximas parcelas a data anda junto, mês a mês.' : undefined} />
        {ciclo && certa && <EscolhaDaFatura ciclo={ciclo} certa={certa} valor={faturaRef} aoMudar={setFaturaRef} comAutomatica={mudouOnde || data !== l.data} erro={formulario.erroDe('faturaRef')} />}
        <CampoDeObservacao rotulo="Observação" valor={observacao} aoMudar={setObservacao} erro={formulario.erroDe('observacao')} />
      </Formulario>
    </Folha>
  );
}
