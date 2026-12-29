import { useState } from 'react';
import type { CartaoDaLista, Referencias } from '../../api/referencias.ts';
import { CampoDeData, CampoDeTexto, Chip, Chips, Seletor } from '../../ui/Campos.tsx';
import { type Data, type Mes, dataCurta, dataInteira, diaDe, mesPorExtenso, nomeDoMes, somarDias, somarMeses } from '../../util/datas.ts';
import { dividirEmParcelas, reais } from '../../util/dinheiro.ts';
import { datasDaFatura, faturaDaCompra } from '../../util/faturas.ts';

/** Hoje, Ontem ou outra data. */
export function QuandoFoi({ rotulo = 'Quando', data, hoje, aoMudar, erro }: { rotulo?: string; data: Data; hoje: Data; aoMudar: (d: Data) => void; erro?: string | undefined }) {
  const ontem = somarDias(hoje, -1);
  const [outra, setOutra] = useState(data !== hoje && data !== ontem);
  const valor = outra ? 'outra' : data === hoje ? 'hoje' : data === ontem ? 'ontem' : 'outra';
  return (
    <div className="quando">
      <Chips
        rotulo={rotulo}
        valor={valor}
        opcoes={[
          { valor: 'hoje', rotulo: 'Hoje' },
          { valor: 'ontem', rotulo: 'Ontem' },
          { valor: 'outra', rotulo: 'Outra data' },
        ]}
        aoMudar={(v) => {
          setOutra(v === 'outra');
          if (v !== 'outra') aoMudar(v === 'hoje' ? hoje : ontem);
        }}
        erro={valor === 'outra' ? undefined : erro}
      />
      {valor === 'outra' && <CampoDeData rotulo="Data" semRotulo valor={data} aoMudar={aoMudar} erro={erro} required />}
    </div>
  );
}

const OPCOES_DE_PARCELA = [1, 2, 3, 4, 5, 6, 10, 12] as const;

/** Em quantas vezes. As mais comuns em pílulas; qualquer outra, digitando. */
export function Parcelas({ quantidade, aoMudar, valor, erro, rotulo = 'Em quantas vezes' }: { quantidade: number; aoMudar: (n: number) => void; valor: number | null; erro?: string | undefined; rotulo?: string }) {
  const pronta = (OPCOES_DE_PARCELA as readonly number[]).includes(quantidade);
  const [digitando, setDigitando] = useState(!pronta);
  const [texto, setTexto] = useState(pronta ? '' : String(quantidade));
  const partes = valor && quantidade > 1 ? dividirEmParcelas(valor, quantidade) : null;
  const conta = partes ? (partes.primeira === partes.demais ? `${quantidade}x de ${reais(partes.demais)}` : `${quantidade}x de ${reais(partes.demais)}. A primeira é de ${reais(partes.primeira)}, para fechar o total.`) : undefined;
  return (
    <div className="quando">
      <Chips
        rotulo={rotulo}
        rolar
        valor={digitando ? null : String(quantidade)}
        opcoes={OPCOES_DE_PARCELA.map((n) => ({ valor: String(n), rotulo: n === 1 ? 'À vista' : `${n}x` }))}
        aoMudar={(v) => {
          setDigitando(false);
          aoMudar(Number(v));
        }}
        depois={
          <Chip ligado={digitando} onClick={() => setDigitando(true)}>
            Outro número
          </Chip>
        }
        erro={digitando ? undefined : erro}
        dica={digitando ? undefined : conta}
      />
      {digitando && (
        <CampoDeTexto
          rotulo="Número de parcelas"
          semRotulo
          inputMode="numeric"
          maxLength={3}
          placeholder="Número de parcelas, até 360"
          valor={texto}
          aoMudar={(t) => {
            const limpo = t.replace(/\D/g, '');
            setTexto(limpo);
            aoMudar(Math.max(1, Number(limpo) || 1));
          }}
          erro={erro}
          dica={conta}
          autoFocus
        />
      )}
    </div>
  );
}

/** O cartão adicional segue os dias do titular. */
export const cicloDoCartao = (refs: Referencias, cartao: CartaoDaLista): CartaoDaLista => refs.cartao(cartao.titularId) ?? cartao;

/** Em qual fatura a compra cai, e por quê. */
export function explicarFatura(ciclo: CartaoDaLista, data: Data, hoje: Data): { ref: Mes; texto: string } {
  const ref = faturaDaCompra(data, ciclo);
  const f = datasDaFatura(ref, ciclo);
  const noDia = diaDe(data) === diaDe(somarDias(f.fechamento, 0)) && data === f.fechamento;
  const naVirada = !ciclo.compraNoFechamentoEntra && data === datasDaFatura(somarMeses(ref, -1), ciclo).fechamento;
  const porque = naVirada
    ? 'Neste dia a fatura anterior já fechou.'
    : noDia
      ? 'É o último dia dela: neste cartão a compra do fechamento ainda entra.'
      : `Ela fecha em ${dataCurta(f.fechamento, hoje)}.`;
  return { ref, texto: `Entra na fatura de ${nomeDoMes(ref)}, que vence em ${dataCurta(f.vencimento, hoje)}. ${porque}` };
}

/** Trocar a compra de fatura: a anterior, a certa e as duas seguintes. */
export function EscolhaDaFatura({ ciclo, certa, valor, aoMudar, erro, comAutomatica = true }: { ciclo: CartaoDaLista; certa: Mes; valor: Mes | null; aoMudar: (ref: Mes | null) => void; erro?: string | undefined; comAutomatica?: boolean }) {
  const opcoes = new Set([-1, 0, 1, 2].map((n) => somarMeses(certa, n)));
  if (valor) opcoes.add(valor);
  return (
    <Seletor
      rotulo="Fatura"
      valor={valor ?? (comAutomatica ? '' : certa)}
      vazio={comAutomatica ? `Automática: ${mesPorExtenso(certa)}` : undefined}
      opcoes={[...opcoes].sort().map((ref) => ({ valor: ref, rotulo: `${mesPorExtenso(ref)} (vence ${dataInteira(datasDaFatura(ref, ciclo).vencimento)})` }))}
      aoMudar={(v) => aoMudar(v || null)}
      erro={erro}
      dica="Use se a compra apareceu em outra fatura no seu banco."
    />
  );
}
