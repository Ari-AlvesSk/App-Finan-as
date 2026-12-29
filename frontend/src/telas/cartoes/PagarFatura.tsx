import { useState } from 'react';
import { useHoje } from '../../api/pessoa.ts';
import { useContaInicial, useReferencias } from '../../api/referencias.ts';
import type { ResumoDaFatura } from '../../contrato/index.ts';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeDinheiro, Interruptor } from '../../ui/Campos.tsx';
import { ChipsDeOnde } from '../../ui/Escolhas.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { nomeDoMes } from '../../util/datas.ts';
import { reais } from '../../util/dinheiro.ts';
import { novoId } from '../../util/ids.ts';
import { QuandoFoi } from '../anotar/pecas.tsx';
import { avisarSalvo } from '../anotar/recados.ts';

/** Diz que a fatura foi paga, inteira ou só uma parte. */
export function PagarFatura({ de: f, aoFechar }: { de: ResumoDaFatura; aoFechar: () => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const hoje = useHoje();
  const refs = useReferencias();
  const cartao = refs.cartao(f.cartaoId);
  const formulario = useFormulario();
  const [id] = useState(novoId);
  const [valor, setValor] = useState<number | null>(f.falta);
  const [data, setData] = useState(hoje);
  const [porFora, setPorFora] = useState(false);
  const [onde, setOnde] = useContaInicial(cartao?.contaPagamentoId);
  const resta = valor === null ? 0 : f.falta - valor;
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo={`Pagar fatura de ${nomeDoMes(f.ref)}`}>
      <Formulario
        de={formulario}
        aoEnviar={async () => {
          if (valor === null) return formulario.recusar({ valor: 'Escreva quanto pagou.' });
          const r = await formulario.enviar('pagarFatura', { parametros: { id: f.cartaoId, ref: f.ref }, corpo: { id, valor, data, contaId: porFora ? null : (onde?.id ?? null) } });
          if (!r) return;
          avisarSalvo(r.fatura.falta > 0 ? `Pagamento salvo. Ainda faltam ${reais(r.fatura.falta)}.` : `Fatura de ${nomeDoMes(f.ref)} paga.`, r.pagamento.id, {});
          fechar();
        }}
      >
        <CampoDeDinheiro
          rotulo="Quanto pagou"
          grande
          valor={valor}
          aoMudar={setValor}
          erro={formulario.erroDe('valor')}
          dica={resta > 0 ? `Vão ficar faltando ${reais(resta)}. O banco costuma cobrar juros do que falta.` : resta < 0 ? `São ${reais(-resta)} a mais do que falta.` : 'É tudo o que falta.'}
        />
        {!porFora && <ChipsDeOnde rotulo="De qual conta saiu" soContas valor={onde} aoMudar={setOnde} erro={formulario.erroDe('contaId')} />}
        <Interruptor rotulo="Já estava paga por fora" dica="Marca como paga e não tira dinheiro de nenhuma conta." ligado={porFora} aoMudar={setPorFora} />
        <QuandoFoi rotulo="Quando pagou" data={data} hoje={hoje} aoMudar={setData} erro={formulario.erroDe('data')} />
        <p className="texto-suave texto-pequeno">Pagar a fatura não conta como gasto novo: as compras já contaram.</p>
        <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
          Confirmar pagamento
        </Botao>
      </Formulario>
    </Folha>
  );
}
