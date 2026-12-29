import { useId, useState } from 'react';
import { useHoje } from '../../api/pessoa.ts';
import { type CartaoDaLista, useReferencias } from '../../api/referencias.ts';
import { CampoDeBanco, nomeDoBanco } from '../../ui/Aparencia.tsx';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeDinheiro, CampoDeTexto, Interruptor, Seletor } from '../../ui/Campos.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Grade, Recado } from '../../ui/Pecas.tsx';
import { escolher } from '../../ui/Perguntas.tsx';
import { dataCurta, nomeDoMes } from '../../util/datas.ts';
import { datasDaFatura, faturaDaCompra } from '../../util/faturas.ts';
import { novoId } from '../../util/ids.ts';
import { plural } from '../../util/texto.ts';

const soNumeros = (t: string) => t.replace(/\D/g, '');
const lerDia = (t: string): number | undefined => (t === '' ? undefined : Number(t));

/** Criar ou mudar um cartão. Explica na hora em qual fatura uma compra de hoje cairia. */
export function FolhaDoCartao({ de, aoFechar, bancoInicial = null, aoCriar }: { de?: CartaoDaLista; aoFechar: () => void; bancoInicial?: string | null; aoCriar?: (id: string) => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const hoje = useHoje();
  const refs = useReferencias();
  const formulario = useFormulario();
  const id = useId();
  const [novo] = useState(novoId);
  const [nome, setNome] = useState(de?.nome ?? nomeDoBanco(bancoInicial) ?? '');
  const [banco, setBanco] = useState(de?.instituicao ?? bancoInicial);
  const [final, setFinal] = useState(de?.final ?? '');
  const [limite, setLimite] = useState<number | null>(de?.limite ?? null);
  const [fecha, setFecha] = useState(de ? String(de.diaFechamento) : '');
  const [vence, setVence] = useState(de ? String(de.diaVencimento) : '');
  const [entra, setEntra] = useState(de?.compraNoFechamentoEntra ?? false);
  const [conta, setConta] = useState(de?.contaPagamentoId ?? '');
  const [titular, setTitular] = useState(de?.titularId ?? '');
  const [jaTem, setJaTem] = useState<number | null>(null);
  const adicional = titular !== '';
  const principais = refs.cartoes.filter((c) => !c.arquivado && c.titularId === null && c.id !== de?.id);
  const contas = refs.contas.filter((c) => !c.arquivada || c.id === conta);

  const diaFechamento = lerDia(fecha);
  const diaVencimento = lerDia(vence);
  const valeDia = (d: number | undefined): d is number => d !== undefined && d >= 1 && d <= 31;
  const explicacao = (() => {
    if (adicional || !valeDia(diaFechamento) || !valeDia(diaVencimento)) return null;
    const ciclo = { diaFechamento, diaVencimento, compraNoFechamentoEntra: entra };
    const ref = faturaDaCompra(hoje, ciclo);
    const f = datasDaFatura(ref, ciclo);
    return `Uma compra feita hoje entra na fatura de ${nomeDoMes(ref)}: fecha em ${dataCurta(f.fechamento, hoje)} e vence em ${dataCurta(f.vencimento, hoje)}.`;
  })();

  const escolherBanco = (chave: string | null) => {
    if (nome.trim() === '' || nome === nomeDoBanco(banco)) setNome(nomeDoBanco(chave) ?? '');
    setBanco(chave);
  };
  const criar = async () => {
    const r = await formulario.enviar('criarCartao', {
      corpo: {
        id: novo,
        nome,
        instituicao: banco,
        final: final || null,
        ...(adicional
          ? { titularId: titular }
          : { limite, diaFechamento, diaVencimento, compraNoFechamentoEntra: entra, contaPagamentoId: conta || null, ...(jaTem ? { faturasEmAndamento: [{ valor: jaTem }] } : {}) }),
      },
    });
    if (!r) return;
    avisar(`Cartão ${r.cartao.nome} criado.`);
    aoCriar?.(r.cartao.id);
    fechar();
  };
  const mudar = async (antes: CartaoDaLista) => {
    const mudouDias = diaFechamento !== antes.diaFechamento || diaVencimento !== antes.diaVencimento || entra !== antes.compraNoFechamentoEntra;
    const corpo = {
      ...(nome !== antes.nome ? { nome } : {}),
      ...(banco !== antes.instituicao ? { instituicao: banco } : {}),
      ...((final || null) !== antes.final ? { final: final || null } : {}),
      ...(adicional
        ? {}
        : {
            ...(limite !== antes.limite ? { limite } : {}),
            ...((conta || null) !== antes.contaPagamentoId ? { contaPagamentoId: conta || null } : {}),
            ...(mudouDias ? { diaFechamento, diaVencimento, compraNoFechamentoEntra: entra } : {}),
          }),
    };
    if (Object.keys(corpo).length === 0) return fechar();
    let recalcularFaturas = false;
    if (!adicional && mudouDias && valeDia(diaFechamento) && valeDia(diaVencimento)) {
      const r = await escolher({
        titulo: 'E as compras que já estão anotadas?',
        texto: 'Os dias do cartão mudaram, então algumas compras podem ser de outra fatura.',
        opcoes: [
          { valor: 'sim', rotulo: 'Arrumar as faturas em aberto', detalhe: 'As que já foram pagas não mudam.' },
          { valor: 'nao', rotulo: 'Valer só para as próximas compras' },
        ],
      });
      if (!r) return;
      recalcularFaturas = r === 'sim';
    }
    const r = await formulario.enviar('mudarCartao', { parametros: { id: antes.id }, corpo: { ...corpo, ...(recalcularFaturas ? { recalcularFaturas } : {}) } });
    if (!r) return;
    avisar(r.comprasMovidas > 0 ? `Mudança salva. ${plural(r.comprasMovidas, 'compra mudou', 'compras mudaram')} de fatura.` : 'Mudança salva.');
    fechar();
  };
  return (
    <Folha
      aberta={aberta}
      aoFechar={fechar}
      titulo={de ? 'Mudar cartão' : 'Novo cartão'}
      segurar={!de && (nome !== (nomeDoBanco(bancoInicial) ?? '') || fecha !== '' || limite !== null)}
      rodape={
        <Botao type="submit" form={id} jeito="principal" largo ocupado={formulario.ocupado}>
          {de ? 'Salvar mudança' : 'Criar cartão'}
        </Botao>
      }
    >
      <Formulario de={formulario} aoEnviar={() => (de ? mudar(de) : criar())} id={id}>
        <CampoDeBanco valor={banco} aoMudar={escolherBanco} erro={formulario.erroDe('instituicao')} />
        <CampoDeTexto rotulo="Nome" valor={nome} aoMudar={setNome} maxLength={40} placeholder="Nubank, cartão da loja" erro={formulario.erroDe('nome')} />
        {!de && principais.length > 0 && (
          <Seletor
            rotulo="É adicional de outro cartão?"
            vazio="Não, tem fatura própria"
            valor={titular}
            opcoes={principais.map((c) => ({ valor: c.id, rotulo: `Sim, de ${c.nome}` }))}
            aoMudar={setTitular}
            dica={adicional ? 'As compras dele caem na fatura e no limite do principal.' : undefined}
            erro={formulario.erroDe('titularId')}
          />
        )}
        {!adicional && (
          <>
            <Grade minimo="8rem" folga={3}>
              <CampoDeTexto rotulo="Dia que fecha" inputMode="numeric" maxLength={2} placeholder="20" valor={fecha} aoMudar={(t) => setFecha(soNumeros(t))} erro={formulario.erroDe('diaFechamento')} />
              <CampoDeTexto rotulo="Dia que vence" inputMode="numeric" maxLength={2} placeholder="27" valor={vence} aoMudar={(t) => setVence(soNumeros(t))} erro={formulario.erroDe('diaVencimento')} />
            </Grade>
            <p className="texto-suave texto-pequeno">Os dois dias aparecem na fatura e no app do banco. Quase sempre fecha 7 dias antes de vencer.</p>
            {explicacao && <Recado tom="neutro">{explicacao}</Recado>}
            <Interruptor rotulo="Compra no dia em que fecha ainda entra" dica="Na maioria dos bancos ela já vai para a fatura seguinte. Ligue se no seu for diferente." ligado={entra} aoMudar={setEntra} />
            <CampoDeDinheiro rotulo="Limite" valor={limite} aoMudar={setLimite} dica="Se quiser saber quanto ainda pode usar." erro={formulario.erroDe('limite')} />
            {!de && <CampoDeDinheiro rotulo="Quanto já tem na fatura aberta" valor={jaTem} aoMudar={setJaTem} dica="Olhe no app do banco. Sem isso, a primeira fatura vai parecer menor do que é." erro={formulario.erroDe('faturasEmAndamento.0.valor')} />}
            {contas.length > 0 && <Seletor rotulo="Conta que paga a fatura" vazio="Não sei ainda" valor={conta} opcoes={contas.map((c) => ({ valor: c.id, rotulo: c.nome }))} aoMudar={setConta} erro={formulario.erroDe('contaPagamentoId')} />}
          </>
        )}
        <CampoDeTexto rotulo="Últimos 4 números" inputMode="numeric" maxLength={4} placeholder="Opcional" dica="Só para você reconhecer o cartão." valor={final} aoMudar={(t) => setFinal(soNumeros(t))} erro={formulario.erroDe('final')} />
      </Formulario>
    </Folha>
  );
}
