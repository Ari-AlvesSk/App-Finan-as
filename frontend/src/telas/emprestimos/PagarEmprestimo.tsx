import { useState } from 'react';
import { useHoje } from '../../api/pessoa.ts';
import { useContaInicial } from '../../api/referencias.ts';
import type { Emprestimo } from '../../contrato/index.ts';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeDinheiro, Chip, Interruptor } from '../../ui/Campos.tsx';
import { ChipsDeOnde } from '../../ui/Escolhas.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Fila } from '../../ui/Pecas.tsx';
import { reais } from '../../util/dinheiro.ts';
import { novoId } from '../../util/ids.ts';
import { QuandoFoi } from '../anotar/pecas.tsx';
import { avisarSalvo } from '../anotar/recados.ts';

/** Pagar ou receber uma parte do empréstimo. */
export function PagarEmprestimo({ de: e, aoFechar }: { de: Emprestimo; aoFechar: () => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const hoje = useHoje();
  const formulario = useFormulario();
  const [id] = useState(novoId);
  const daVez = e.proxima?.falta ?? e.falta;
  const [valor, setValor] = useState<number | null>(daVez);
  const [data, setData] = useState(hoje);
  const [porFora, setPorFora] = useState(false);
  const [onde, setOnde] = useContaInicial(e.contaId);
  const peguei = e.sentido === 'peguei';
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo={peguei ? `Pagar para ${e.pessoa}` : `Receber de ${e.pessoa}`}>
      <Formulario
        de={formulario}
        aoEnviar={async () => {
          if (valor === null) return formulario.recusar({ valor: 'Escreva o valor.' });
          const r = await formulario.enviar('pagarEmprestimo', { parametros: { id: e.id }, corpo: { id, valor, data, contaId: porFora ? null : (onde?.id ?? null) } });
          if (!r) return;
          avisarSalvo(r.emprestimo.quitado ? `Empréstimo com ${e.pessoa} quitado.` : `Anotado. Ainda ${peguei ? 'falta pagar' : 'falta receber'} ${reais(r.emprestimo.falta)}.`, r.pagamento.id, {});
          fechar();
        }}
      >
        <CampoDeDinheiro rotulo={peguei ? 'Quanto pagou' : 'Quanto recebeu'} grande valor={valor} aoMudar={setValor} erro={formulario.erroDe('valor')} />
        {e.falta !== daVez && (
          <Fila>
            <Chip ligado={valor === daVez} onClick={() => setValor(daVez)}>
              Parcela: {reais(daVez)}
            </Chip>
            <Chip ligado={valor === e.falta} onClick={() => setValor(e.falta)}>
              Tudo: {reais(e.falta)}
            </Chip>
          </Fila>
        )}
        {!porFora && <ChipsDeOnde rotulo={peguei ? 'De qual conta saiu' : 'Em qual conta entrou'} soContas valor={onde} aoMudar={setOnde} erro={formulario.erroDe('contaId')} />}
        <Interruptor rotulo="Não mexer em nenhuma conta" dica="Só marca como pago aqui." ligado={porFora} aoMudar={setPorFora} />
        <QuandoFoi rotulo="Quando" data={data} hoje={hoje} aoMudar={setData} erro={formulario.erroDe('data')} />
        <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
          {peguei ? 'Confirmar pagamento' : 'Confirmar recebimento'}
        </Botao>
      </Formulario>
    </Folha>
  );
}
