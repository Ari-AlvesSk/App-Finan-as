import { useId, useState } from 'react';
import { useHoje } from '../../api/pessoa.ts';
import { useContaInicial } from '../../api/referencias.ts';
import type { Emprestimo } from '../../contrato/index.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeData, CampoDeDinheiro, CampoDeObservacao, CampoDeTexto, Interruptor, Segmentos } from '../../ui/Campos.tsx';
import { ChipsDeOnde } from '../../ui/Escolhas.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { reais } from '../../util/dinheiro.ts';
import { novoId } from '../../util/ids.ts';
import { QuandoFoi } from '../anotar/pecas.tsx';

/** Anotar ou mudar um empréstimo. O valor entregue e a conta não mudam depois, porque já mexeram no saldo. */
export function FolhaDoEmprestimo({ de, aoFechar }: { de?: Emprestimo; aoFechar: () => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const hoje = useHoje();
  const formulario = useFormulario();
  const id = useId();
  const [novo] = useState(novoId);
  const [sentido, setSentido] = useState<Emprestimo['sentido']>(de?.sentido ?? 'peguei');
  const [nome, setNome] = useState(de?.pessoa ?? '');
  const [valor, setValor] = useState(de?.valor ?? null);
  const [comJuros, setComJuros] = useState(de ? de.total !== de.valor : false);
  const [total, setTotal] = useState(de?.total ?? null);
  const [parcelas, setParcelas] = useState(String(de?.parcelas ?? 1));
  const [data, setData] = useState(de?.data ?? hoje);
  const [previsao, setPrevisao] = useState(de?.previsao ?? '');
  const [porFora, setPorFora] = useState(false);
  const [onde, setOnde] = useContaInicial();
  const [observacao, setObservacao] = useState(de?.observacao ?? '');
  const peguei = sentido === 'peguei';
  const vezes = Number(parcelas) || 0;
  const aDevolver = comJuros ? total : valor;

  const salvar = async () => {
    if (de) {
      const corpo = {
        ...(nome !== de.pessoa ? { pessoa: nome } : {}),
        ...((aDevolver ?? 0) !== de.total && aDevolver !== null ? { total: aDevolver } : {}),
        ...(vezes !== de.parcelas ? { parcelas: vezes } : {}),
        ...((previsao || null) !== de.previsao ? { previsao: previsao || null } : {}),
        ...((observacao || null) !== de.observacao ? { observacao: observacao || null } : {}),
      };
      if (Object.keys(corpo).length > 0 && !(await formulario.enviar('mudarEmprestimo', { parametros: { id: de.id }, corpo }))) return;
      avisar('Mudança salva.');
    } else {
      if (valor === null) return formulario.recusar({ valor: 'Escreva o valor.' });
      if (comJuros && total === null) return formulario.recusar({ total: 'Escreva o total com os juros.' });
      const r = await formulario.enviar('criarEmprestimo', {
        corpo: { id: novo, sentido, pessoa: nome, valor, ...(comJuros ? { total } : {}), parcelas: vezes, data, previsao: previsao || null, contaId: porFora ? null : (onde?.id ?? null), observacao: observacao || null },
      });
      if (!r) return;
      avisar(peguei ? `Anotado: você deve ${reais(r.emprestimo.total)} para ${r.emprestimo.pessoa}.` : `Anotado: ${r.emprestimo.pessoa} deve ${reais(r.emprestimo.total)} para você.`);
    }
    fechar();
  };
  return (
    <Folha
      aberta={aberta}
      aoFechar={fechar}
      titulo={de ? 'Mudar empréstimo' : 'Novo empréstimo'}
      segurar={!de && (nome !== '' || valor !== null)}
      rodape={
        <Botao type="submit" form={id} jeito="principal" largo ocupado={formulario.ocupado}>
          {de ? 'Salvar mudança' : 'Anotar empréstimo'}
        </Botao>
      }
    >
      <Formulario de={formulario} aoEnviar={salvar} id={id}>
        {!de && (
          <Segmentos
            rotulo="Quem emprestou"
            valor={sentido}
            aoMudar={setSentido}
            opcoes={[
              { valor: 'peguei', rotulo: 'Peguei' },
              { valor: 'emprestei', rotulo: 'Emprestei' },
            ]}
          />
        )}
        <CampoDeTexto rotulo={peguei ? 'De quem você pegou' : 'Para quem você emprestou'} valor={nome} aoMudar={setNome} maxLength={60} placeholder={peguei ? 'Banco, tia Célia' : 'João, minha irmã'} erro={formulario.erroDe('pessoa')} />
        {!de && <CampoDeDinheiro rotulo={peguei ? 'Quanto pegou' : 'Quanto emprestou'} valor={valor} aoMudar={setValor} erro={formulario.erroDe('valor')} />}
        <Interruptor rotulo="Tem juros" dica={`Quando o valor ${peguei ? 'a pagar' : 'a receber'} é maior do que o emprestado.`} ligado={comJuros} aoMudar={setComJuros} />
        {comJuros && <CampoDeDinheiro rotulo={peguei ? 'Total que vai pagar' : 'Total que vai receber'} valor={total} aoMudar={setTotal} erro={formulario.erroDe('total')} />}
        <CampoDeTexto
          rotulo="Em quantas vezes"
          inputMode="numeric"
          maxLength={3}
          valor={parcelas}
          aoMudar={(t) => setParcelas(t.replace(/\D/g, ''))}
          dica={vezes > 1 && aDevolver ? `Dá ${reais(Math.ceil(aDevolver / vezes))} por mês, mais ou menos.` : undefined}
          erro={formulario.erroDe('parcelas')}
        />
        <CampoDeData rotulo={vezes > 1 ? 'Vencimento da primeira' : peguei ? 'Quando vai pagar' : 'Quando vai receber'} valor={previsao} aoMudar={setPrevisao} dica="Com a data, o app avisa antes. Pode deixar vazio." erro={formulario.erroDe('previsao')} />
        {!de && (
          <>
            <QuandoFoi rotulo={peguei ? 'Quando pegou' : 'Quando emprestou'} data={data} hoje={hoje} aoMudar={setData} erro={formulario.erroDe('data')} />
            {!porFora && <ChipsDeOnde rotulo={peguei ? 'O dinheiro entrou em' : 'O dinheiro saiu de'} soContas valor={onde} aoMudar={setOnde} erro={formulario.erroDe('contaId')} />}
            <Interruptor rotulo="Não mexer em nenhuma conta" dica="Para empréstimo antigo, que já está no saldo." ligado={porFora} aoMudar={setPorFora} />
          </>
        )}
        <CampoDeObservacao rotulo="Observação" valor={observacao} aoMudar={setObservacao} erro={formulario.erroDe('observacao')} />
      </Formulario>
    </Folha>
  );
}
