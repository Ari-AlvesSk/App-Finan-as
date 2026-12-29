import { ChevronDown } from 'lucide-react';
import { useId, useState } from 'react';
import { useHoje, usePessoa } from '../../api/pessoa.ts';
import { type Onde, deOnde, paraOnde } from '../../api/referencias.ts';
import type { CorpoDaRota, OcorrenciaPrevista, Recorrencia } from '../../contrato/index.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeData, CampoDeDinheiro, CampoDeObservacao, CampoDeTexto, Chips, Interruptor, Segmentos, Seletor } from '../../ui/Campos.tsx';
import { CampoDeCategoria, ChipsDeOnde } from '../../ui/Escolhas.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { dataCurta, mesPorExtenso, primeiroDia } from '../../util/datas.ts';
import { novoId } from '../../util/ids.ts';

type Frequencia = Recorrencia['frequencia'];
type Regra = NonNullable<Recorrencia['regra']>;

const FREQUENCIAS: readonly { valor: Frequencia; rotulo: string }[] = [
  { valor: 'mensal', rotulo: 'Todo mês' },
  { valor: 'semanal', rotulo: 'Toda semana' },
  { valor: 'quinzenal', rotulo: 'A cada 15 dias' },
  { valor: 'meses', rotulo: 'A cada alguns meses' },
  { valor: 'anual', rotulo: 'Todo ano' },
];
const soNumeros = (t: string) => t.replace(/\D/g, '');
const listaDePalavras = (t: string) => [...new Set(t.split(',').map((p) => p.trim()).filter(Boolean))];

/** O que já se sabe da conta nova, quando ela nasce de outra tela. */
export type ComecoDaRecorrencia = Partial<Pick<Recorrencia, 'tipo' | 'descricao' | 'valor' | 'valorVariavel' | 'contaId' | 'cartaoId' | 'categoriaId' | 'frequencia' | 'regra' | 'assinatura' | 'automatica' | 'palavras' | 'intervaloMeses'>>;

/** Criar ou mudar uma conta fixa, assinatura ou renda. */
export function FolhaDaRecorrencia({ de, emAberto = [], comeco = {}, aoFechar, aoSalvar }: { de?: Recorrencia; /** As próximas cobranças, para dizer a partir de qual a mudança vale. */ emAberto?: readonly OcorrenciaPrevista[]; comeco?: ComecoDaRecorrencia; aoFechar: () => void; aoSalvar?: (r: Recorrencia) => void }) {
  const base = de ?? comeco;
  const [aberta, fechar] = useSaida(aoFechar);
  const hoje = useHoje();
  const pessoa = usePessoa();
  const formulario = useFormulario();
  const id = useId();
  const [novo] = useState(novoId);
  const [tipo, setTipo] = useState<Recorrencia['tipo']>(base.tipo ?? 'despesa');
  const [descricao, setDescricao] = useState(base.descricao ?? '');
  const [valor, setValor] = useState<number | null>(base.valor ?? null);
  const [variavel, setVariavel] = useState(base.valorVariavel ?? false);
  const [categoriaId, setCategoriaId] = useState(base.categoriaId ?? null);
  const [onde, setOnde] = useState<Onde | null>(() => paraOnde(base) ?? (pessoa.contaPadraoId ? { tipo: 'conta', id: pessoa.contaPadraoId } : null));
  const [frequencia, setFrequencia] = useState<Frequencia>(base.frequencia ?? 'mensal');
  const [intervalo, setIntervalo] = useState(String(base.intervaloMeses ?? 2));
  const regraAntes = base.regra ?? null;
  const [jeito, setJeito] = useState<Regra['tipo']>(regraAntes?.tipo ?? 'dia_do_mes');
  const [dia, setDia] = useState(regraAntes?.tipo === 'dia_do_mes' ? String(regraAntes.dia) : '');
  const [ordem, setOrdem] = useState(regraAntes?.tipo === 'dia_util' ? String(regraAntes.ordem) : '5');
  const [sabado, setSabado] = useState(regraAntes?.tipo === 'dia_util' ? regraAntes.contarSabado : true);
  const proximaAntes = de?.proxima?.data ?? hoje;
  const [proxima, setProxima] = useState(proximaAntes);
  const [fim, setFim] = useState(de?.fim ?? '');
  const [assinatura, setAssinatura] = useState(base.assinatura ?? false);
  const [automatica, setAutomatica] = useState(base.automatica ?? false);
  const [palavras, setPalavras] = useState((base.palavras ?? []).join(', '));
  const [observacao, setObservacao] = useState(de?.observacao ?? '');
  const [desde, setDesde] = useState('');
  const [mais, setMais] = useState(false);
  const renda = tipo === 'receita';
  const noCartao = !renda && onde?.tipo === 'cartao';
  const mensal = frequencia === 'mensal';

  const regra: Regra = jeito === 'dia_util' ? { tipo: 'dia_util', ordem: Number(ordem) || 0, contarSabado: sabado } : { tipo: 'dia_do_mes', dia: Number(dia) || 0 };
  const conferirDia = (): boolean => {
    if (!mensal) return true;
    if (jeito === 'dia_do_mes' && (regra.tipo !== 'dia_do_mes' || regra.dia < 1 || regra.dia > 31)) {
      formulario.recusar({ regra: 'Escolha um dia de 1 a 31.' });
      return false;
    }
    if (jeito === 'dia_util' && (regra.tipo !== 'dia_util' || regra.ordem < 1 || regra.ordem > 22)) {
      formulario.recusar({ regra: 'Escolha do 1º ao 22º dia útil.' });
      return false;
    }
    return true;
  };

  const criar = async () => {
    if (!conferirDia()) return;
    const corpo: CorpoDaRota<'criarRecorrencia'> = {
      id: novo,
      tipo,
      descricao,
      valor,
      valorVariavel: variavel,
      ...deOnde(onde),
      ...(categoriaId ? { categoriaId } : {}),
      frequencia,
      ...(frequencia === 'meses' ? { intervaloMeses: Number(intervalo) || 0 } : {}),
      ...(mensal ? { regra } : { inicio: proxima }),
      ...(fim ? { fim } : {}),
      assinatura: !renda && assinatura,
      automatica: noCartao || automatica,
      palavras: listaDePalavras(palavras),
      observacao: observacao || null,
    };
    const r = await formulario.enviar('criarRecorrencia', { corpo });
    if (!r) return;
    avisar(`${r.recorrencia.descricao}: ${r.recorrencia.resumo}.`);
    aoSalvar?.(r.recorrencia);
    fechar();
  };

  const mudar = async (antes: Recorrencia) => {
    if (!conferirDia()) return;
    const trocouRitmo = frequencia !== antes.frequencia || (frequencia === 'meses' && Number(intervalo) !== antes.intervaloMeses);
    const ondeAntes = paraOnde(antes);
    const novas = listaDePalavras(palavras);
    const corpo: CorpoDaRota<'mudarRecorrencia'> = {
      ...(descricao !== antes.descricao ? { descricao } : {}),
      ...(valor !== antes.valor ? { valor } : {}),
      ...(variavel !== antes.valorVariavel ? { valorVariavel: variavel } : {}),
      ...(onde && (onde.tipo !== ondeAntes?.tipo || onde.id !== ondeAntes.id) ? deOnde(onde) : {}),
      ...(categoriaId && categoriaId !== antes.categoriaId ? { categoriaId } : {}),
      ...(trocouRitmo ? { frequencia, ...(frequencia === 'meses' ? { intervaloMeses: Number(intervalo) || 0 } : {}) } : {}),
      ...(mensal && (trocouRitmo || JSON.stringify(regra) !== JSON.stringify(antes.regra)) ? { regra } : {}),
      ...(!mensal && (trocouRitmo || proxima !== proximaAntes) ? { proximaEm: proxima } : {}),
      ...((fim || null) !== antes.fim ? { fim: fim || null } : {}),
      ...(!renda && assinatura !== antes.assinatura ? { assinatura } : {}),
      ...(!noCartao && automatica !== antes.automatica ? { automatica } : {}),
      ...(novas.join() !== antes.palavras.join() ? { palavras: novas } : {}),
      ...((observacao || null) !== antes.observacao ? { observacao: observacao || null } : {}),
    };
    if (Object.keys(corpo).length === 0) return fechar();
    if (desde && !('proximaEm' in corpo)) corpo.aPartirDe = desde;
    const r = await formulario.enviar('mudarRecorrencia', { parametros: { id: antes.id }, corpo });
    if (!r) return;
    avisar('Mudança salva.');
    aoSalvar?.(r.recorrencia);
    fechar();
  };

  // Nas mensais a cobrança é do mês inteiro: a chave dela diz de qual.
  const comecos = emAberto.filter((o) => !o.atrasada).slice(0, 12).map((o) => ({ valor: o.ocorrencia.length === 7 ? primeiroDia(o.ocorrencia) : o.data, rotulo: `${o.ocorrencia.length === 7 ? mesPorExtenso(o.ocorrencia) : dataCurta(o.data, hoje)} em diante` }));
  return (
    <Folha
      aberta={aberta}
      aoFechar={fechar}
      titulo={de ? (renda ? 'Mudar renda' : 'Mudar conta fixa') : renda ? 'Nova renda' : 'Nova conta fixa'}
      segurar={descricao !== (base.descricao ?? '') || valor !== (base.valor ?? null)}
      rodape={
        <Botao type="submit" form={id} jeito="principal" largo ocupado={formulario.ocupado}>
          {de ? 'Salvar mudança' : renda ? 'Salvar renda' : 'Salvar conta fixa'}
        </Botao>
      }
    >
      <Formulario de={formulario} aoEnviar={() => (de ? mudar(de) : criar())} id={id}>
        {!de && (
          <Segmentos
            rotulo="O que é"
            valor={tipo}
            opcoes={[
              { valor: 'despesa', rotulo: 'Conta a pagar' },
              { valor: 'receita', rotulo: 'Renda' },
            ]}
            aoMudar={(t) => {
              setTipo(t);
              setCategoriaId(null);
              if (t === 'receita' && onde?.tipo === 'cartao') setOnde(null);
            }}
          />
        )}
        <CampoDeTexto rotulo="Nome" valor={descricao} aoMudar={setDescricao} maxLength={80} placeholder={renda ? 'Salário, aluguel recebido' : 'Aluguel, internet, Netflix'} erro={formulario.erroDe('descricao')} />
        <CampoDeDinheiro rotulo={variavel ? 'Valor mais ou menos' : 'Valor'} valor={valor} aoMudar={setValor} erro={formulario.erroDe('valor')} dica={variavel ? 'Uma estimativa já ajuda na previsão. Você põe o certo na hora de pagar.' : undefined} />
        <Interruptor rotulo="O valor muda a cada vez" dica={renda ? 'Como comissão ou trabalho por dia.' : 'Como luz, água e gás.'} ligado={variavel} aoMudar={setVariavel} />
        <Chips rotulo={renda ? 'De quanto em quanto tempo cai' : 'De quanto em quanto tempo vence'} rolar opcoes={FREQUENCIAS} valor={frequencia} aoMudar={setFrequencia} />
        {frequencia === 'meses' && <CampoDeTexto rotulo="De quantos em quantos meses" inputMode="numeric" maxLength={2} valor={intervalo} aoMudar={(t) => setIntervalo(soNumeros(t))} erro={formulario.erroDe('intervaloMeses')} />}
        {mensal ? (
          <>
            <Chips
              rotulo="Em que dia"
              valor={jeito}
              opcoes={[
                { valor: 'dia_do_mes', rotulo: 'Dia certo do mês' },
                { valor: 'dia_util', rotulo: 'Dia útil' },
              ]}
              aoMudar={setJeito}
            />
            {jeito === 'dia_do_mes' ? (
              <CampoDeTexto rotulo="Dia do mês" inputMode="numeric" maxLength={2} placeholder="10" valor={dia} aoMudar={(t) => setDia(soNumeros(t))} erro={formulario.erroDe('regra', 'regra.dia')} dica={Number(dia) > 28 ? 'Em mês mais curto, vale o último dia.' : undefined} />
            ) : (
              <>
                <CampoDeTexto rotulo="Qual dia útil" inputMode="numeric" maxLength={2} placeholder="5" valor={ordem} aoMudar={(t) => setOrdem(soNumeros(t))} erro={formulario.erroDe('regra', 'regra.ordem')} dica="O salário costuma cair no 5º dia útil." />
                <Interruptor rotulo="Contar o sábado como dia útil" dica="É a regra do salário na lei. Se cair no sábado, vale a sexta." ligado={sabado} aoMudar={setSabado} />
              </>
            )}
          </>
        ) : (
          <CampoDeData rotulo={renda ? 'Próxima vez que cai' : 'Próximo vencimento'} valor={proxima} aoMudar={setProxima} erro={formulario.erroDe('inicio', 'proximaEm')} dica={de ? 'Vale daí em diante. O que ficou atrasado continua como era.' : undefined} />
        )}
        <ChipsDeOnde rotulo={renda ? 'Em qual conta cai' : 'Como paga'} soContas={renda} valor={onde} aoMudar={setOnde} erro={formulario.erroDe('contaId', 'cartaoId')} dica={noCartao ? 'No cartão, a compra entra sozinha na fatura quando chega o dia.' : undefined} />
        <CampoDeCategoria tipo={tipo} valor={categoriaId} aoMudar={setCategoriaId} vazio="O app escolhe pelo nome" erro={formulario.erroDe('categoriaId')} />
        {!renda && <Interruptor rotulo="É assinatura" dica="Aparece na soma de assinaturas do mês e do ano." ligado={assinatura} aoMudar={setAssinatura} />}
        {!noCartao && <Interruptor rotulo={renda ? 'Confirmar sozinho que caiu' : 'Marcar como paga sozinha'} dica={automatica ? 'No dia, o app já anota. Bom para débito automático.' : 'No dia, o app pergunta e você confirma com um toque.'} ligado={automatica} aoMudar={setAutomatica} />}
        {de && mensal && comecos.length > 0 && (
          <Seletor rotulo="A mudança vale para" vazio="Tudo que ainda não foi pago" valor={desde} opcoes={comecos} aoMudar={setDesde} dica="O que já foi pago não muda." erro={formulario.erroDe('aPartirDe')} />
        )}
        {!mais ? (
          <Botao jeito="discreto" icone={ChevronDown} onClick={() => setMais(true)}>
            Mais opções
          </Botao>
        ) : (
          <>
            <CampoDeData rotulo="Termina em" valor={fim} aoMudar={setFim} dica="Deixe vazio se não tem data para acabar." erro={formulario.erroDe('fim')} />
            <CampoDeTexto rotulo="Nome que aparece no extrato" valor={palavras} aoMudar={setPalavras} placeholder="Imobiliária Silva, João Souza" dica="Separe com vírgula. Ao importar um extrato, o app reconhece o pagamento por esses nomes." erro={formulario.erroDe('palavras', 'palavras.0', 'palavras.1', 'palavras.2')} />
            <CampoDeObservacao rotulo="Observação" valor={observacao} aoMudar={setObservacao} erro={formulario.erroDe('observacao')} />
          </>
        )}
      </Formulario>
    </Folha>
  );
}
