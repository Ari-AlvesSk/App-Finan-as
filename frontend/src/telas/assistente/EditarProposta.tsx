import { useId, useState } from 'react';
import { useRota } from '../../api/consultas.ts';
import { useHoje } from '../../api/pessoa.ts';
import { deOnde, paraOnde, useReferencias } from '../../api/referencias.ts';
import { type DadosDaProposta, dadosDaProposta } from '../../contrato/index.ts';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeDinheiro, CampoDeTexto, Chips, Interruptor, Segmentos, Seletor } from '../../ui/Campos.tsx';
import { CampoDeCategoria, ChipsDeOnde } from '../../ui/Escolhas.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { type EstadoDoFormulario, Formulario, conferir, useFormulario } from '../../ui/Formulario.tsx';
import { Parcelas, QuandoFoi } from '../anotar/pecas.tsx';

type De<T extends DadosDaProposta['tipo']> = Extract<DadosDaProposta, { tipo: T }>;
interface Parte<T extends DadosDaProposta['tipo']> {
  d: De<T>;
  mudar: (novo: Partial<De<T>>) => void;
  de: EstadoDoFormulario;
}

/** Corrigir o que o assistente entendeu. Salvar aqui já confirma. */
export function EditarProposta({ de, aoFechar, aoSalvar }: { de: DadosDaProposta; aoFechar: () => void; aoSalvar: (d: DadosDaProposta) => Promise<void> }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const formulario = useFormulario();
  const id = useId();
  const [d, setD] = useState(de);
  const [valor, setValor] = useState<number | null>(de.valor);
  const mudar = (novo: Partial<DadosDaProposta>) => setD((x) => ({ ...x, ...novo }) as DadosDaProposta);
  const partes = { mudar: mudar as never, de: formulario };

  const salvar = async () => {
    // Na fatura, valor vazio quer dizer tudo o que falta.
    const pronto = { ...d, valor } as DadosDaProposta;
    const erros = conferir(dadosDaProposta, pronto);
    if (valor === null && d.tipo !== 'pagamento_fatura') erros['valor'] = 'Escreva o valor.';
    if (Object.keys(erros).length > 0) return formulario.recusar(erros);
    const deu = await formulario.executar(async () => {
      await aoSalvar(pronto);
      return true;
    });
    if (deu) fechar();
  };
  return (
    <Folha
      aberta={aberta}
      aoFechar={fechar}
      titulo="Corrigir"
      segurar={d !== de || valor !== de.valor}
      rodape={
        <Botao type="submit" form={id} jeito={d.tipo === 'apagar' ? 'perigo' : 'principal'} largo ocupado={formulario.ocupado}>
          {d.tipo === 'apagar' ? 'Apagar' : 'Salvar'}
        </Botao>
      }
    >
      <Formulario de={formulario} aoEnviar={salvar} id={id}>
        {d.tipo !== 'apagar' && (
          <CampoDeDinheiro
            rotulo={d.tipo === 'lancamento' && d.parcelas ? 'Valor total' : 'Valor'}
            grande
            valor={valor}
            aoMudar={setValor}
            erro={formulario.erroDe('valor')}
            dica={d.tipo === 'pagamento_fatura' ? 'Vazio: paga tudo o que falta.' : undefined}
          />
        )}
        {d.tipo === 'lancamento' && <DoLancamento d={d} valor={valor} {...partes} />}
        {d.tipo === 'transferencia' && <DaTransferencia d={d} {...partes} />}
        {d.tipo === 'recorrencia' && <DaRecorrencia d={d} {...partes} />}
        {d.tipo === 'pagamento_fatura' && <DaFatura d={d} {...partes} />}
        {d.tipo === 'reserva' && <DaReserva d={d} {...partes} />}
        {(d.tipo === 'emprestimo' || d.tipo === 'pagamento_emprestimo') && <DoEmprestimo d={d} {...partes} />}
        {d.tipo === 'apagar' && (
          <Chips
            rotulo={`${d.descricao}: apagar o quê?`}
            valor={d.escopo}
            opcoes={[
              { valor: 'esta', rotulo: 'Só esta parcela' },
              { valor: 'proximas', rotulo: 'Esta e as próximas' },
              { valor: 'todas', rotulo: 'A compra toda' },
            ]}
            aoMudar={(escopo) => mudar({ escopo })}
          />
        )}
      </Formulario>
    </Folha>
  );
}

const Dia = ({ data, de, aoMudar }: { data: string; de: EstadoDoFormulario; aoMudar: (data: string) => void }) => <QuandoFoi data={data} hoje={useHoje()} aoMudar={aoMudar} erro={de.erroDe('data')} />;

function DoLancamento({ d, mudar, de, valor }: Parte<'lancamento'> & { valor: number | null }) {
  const entrada = d.natureza === 'receita';
  return (
    <>
      <Segmentos
        rotulo="O que é"
        valor={d.natureza}
        opcoes={[
          { valor: 'despesa', rotulo: 'Gasto' },
          { valor: 'receita', rotulo: 'Entrada' },
        ]}
        aoMudar={(natureza) => mudar({ natureza, categoriaId: null, contaFixa: null, ...(natureza === 'receita' ? { cartaoId: null, parcelas: null, estorno: false } : {}) })}
      />
      <CampoDeTexto rotulo={entrada ? 'De onde veio' : 'Com o quê'} valor={d.descricao} aoMudar={(descricao) => mudar({ descricao })} maxLength={80} erro={de.erroDe('descricao')} />
      <ChipsDeOnde rotulo={entrada ? 'Onde entrou' : 'Como pagou'} soContas={entrada} valor={paraOnde(d)} aoMudar={(o) => mudar({ contaId: null, cartaoId: null, ...deOnde(o), ...(o.tipo === 'conta' ? { parcelas: null } : {}) })} erro={de.erroDe('contaId', 'cartaoId')} />
      {d.cartaoId && !d.estorno && <Parcelas quantidade={d.parcelas?.quantidade ?? 1} valor={valor} aoMudar={(n) => mudar({ parcelas: n > 1 ? { quantidade: n, aPartirDa: Math.min(n, d.parcelas?.aPartirDa ?? 1) } : null })} erro={de.erroDe('parcelas', 'parcelas.quantidade')} />}
      <CampoDeCategoria tipo={d.natureza} valor={d.categoriaId} aoMudar={(categoriaId) => mudar({ categoriaId })} vazio="Sem categoria" erro={de.erroDe('categoriaId')} />
      <Dia data={d.data} de={de} aoMudar={(data) => mudar({ data })} />
      {!d.cartaoId && <Interruptor rotulo={entrada ? 'Já caiu na conta' : 'Já foi pago'} ligado={d.pago} aoMudar={(pago) => mudar({ pago })} />}
    </>
  );
}

const DaTransferencia = ({ d, mudar, de }: Parte<'transferencia'>) => (
  <>
    <ChipsDeOnde rotulo="Saiu de" soContas valor={paraOnde({ contaId: d.deContaId })} fora={d.paraContaId} aoMudar={(o) => mudar({ deContaId: o.id })} erro={de.erroDe('deContaId')} />
    <ChipsDeOnde rotulo="Foi para" soContas valor={paraOnde({ contaId: d.paraContaId })} fora={d.deContaId} aoMudar={(o) => mudar({ paraContaId: o.id })} erro={de.erroDe('paraContaId')} />
    <Dia data={d.data} de={de} aoMudar={(data) => mudar({ data })} />
  </>
);

function DaRecorrencia({ d, mudar, de }: Parte<'recorrencia'>) {
  const entrada = d.natureza === 'receita';
  const [dia, setDia] = useState(d.regra?.tipo === 'dia_do_mes' ? String(d.regra.dia) : d.regra ? String(d.regra.ordem) : '');
  const util = d.regra?.tipo === 'dia_util';
  return (
    <>
      <CampoDeTexto rotulo="Nome" valor={d.descricao} aoMudar={(descricao) => mudar({ descricao })} maxLength={80} erro={de.erroDe('descricao')} />
      <Interruptor rotulo="O valor muda a cada vez" ligado={d.valorVariavel} aoMudar={(valorVariavel) => mudar({ valorVariavel })} />
      {d.frequencia === 'mensal' && (
        <CampoDeTexto
          rotulo={util ? 'Qual dia útil' : 'Dia do mês'}
          inputMode="numeric"
          maxLength={2}
          valor={dia}
          aoMudar={(t) => {
            const limpo = t.replace(/\D/g, '');
            setDia(limpo);
            const n = Number(limpo);
            mudar({ regra: util ? { tipo: 'dia_util', ordem: n, contarSabado: true } : { tipo: 'dia_do_mes', dia: n } });
          }}
          erro={de.erroDe('regra', 'regra.dia', 'regra.ordem')}
        />
      )}
      <ChipsDeOnde rotulo={entrada ? 'Em qual conta cai' : 'Como paga'} soContas={entrada} valor={paraOnde(d)} aoMudar={(o) => mudar({ contaId: null, cartaoId: null, ...deOnde(o) })} erro={de.erroDe('contaId', 'cartaoId')} />
      <CampoDeCategoria tipo={d.natureza} valor={d.categoriaId} aoMudar={(categoriaId) => mudar({ categoriaId })} vazio="O app escolhe pelo nome" erro={de.erroDe('categoriaId')} />
      {!entrada && <Interruptor rotulo="É assinatura" ligado={d.assinatura} aoMudar={(assinatura) => mudar({ assinatura })} />}
    </>
  );
}

function DaFatura({ d, mudar, de }: Parte<'pagamento_fatura'>) {
  const refs = useReferencias();
  const cartoes = refs.cartoes.filter((c) => c.titularId === null && (!c.arquivado || c.id === d.cartaoId));
  return (
    <>
      <Seletor rotulo="Cartão" vazio="Escolher" valor={d.cartaoId ?? ''} opcoes={cartoes.map((c) => ({ valor: c.id, rotulo: c.nome }))} aoMudar={(v) => mudar({ cartaoId: v || null, faturaRef: null })} erro={de.erroDe('cartaoId')} />
      <ChipsDeOnde rotulo="Sai de qual conta" soContas valor={paraOnde({ contaId: d.contaId })} aoMudar={(o) => mudar({ contaId: o.id })} erro={de.erroDe('contaId')} />
      <Dia data={d.data} de={de} aoMudar={(data) => mudar({ data })} />
    </>
  );
}

function DaReserva({ d, mudar, de }: Parte<'reserva'>) {
  const reservas = useRota('listarReservas').data?.reservas ?? [];
  return (
    <>
      <Segmentos
        rotulo="Movimento"
        valor={d.movimento}
        opcoes={[
          { valor: 'guardar', rotulo: 'Guardar' },
          { valor: 'retirar', rotulo: 'Retirar' },
        ]}
        aoMudar={(movimento) => mudar({ movimento })}
      />
      <Seletor rotulo="Reserva" vazio="Escolher" valor={d.reservaId ?? ''} opcoes={reservas.map((r) => ({ valor: r.id, rotulo: r.nome }))} aoMudar={(v) => mudar({ reservaId: v || null })} erro={de.erroDe('reservaId')} />
      <Dia data={d.data} de={de} aoMudar={(data) => mudar({ data })} />
    </>
  );
}

const DoEmprestimo = ({ d, mudar, de }: Parte<'emprestimo' | 'pagamento_emprestimo'>) => (
  <>
    {d.tipo === 'emprestimo' && (
      <>
        <Segmentos
          rotulo="Quem emprestou"
          valor={d.sentido}
          opcoes={[
            { valor: 'emprestei', rotulo: 'Emprestei' },
            { valor: 'peguei', rotulo: 'Peguei' },
          ]}
          aoMudar={(sentido) => mudar({ sentido })}
        />
        <CampoDeTexto rotulo="Pessoa ou banco" valor={d.pessoa} aoMudar={(pessoa) => mudar({ pessoa })} maxLength={60} erro={de.erroDe('pessoa')} />
      </>
    )}
    <ChipsDeOnde rotulo="Conta" soContas valor={paraOnde({ contaId: d.contaId })} aoMudar={(o) => mudar({ contaId: o.id })} erro={de.erroDe('contaId')} />
    <Dia data={d.data} de={de} aoMudar={(data) => mudar({ data })} />
  </>
);
