import { ChevronDown, MessageSquareText, PencilLine } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useRota } from '../../api/consultas.ts';
import { categoriasRecentes, lembrar, ultimaForma } from '../../api/lembrancas.ts';
import { useHoje, usePessoa } from '../../api/pessoa.ts';
import { deOnde, paraOnde, useReferencias } from '../../api/referencias.ts';
import type { CorpoDaRota, RespostaDaRota } from '../../contrato/index.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao, BotaoDeIcone } from '../../ui/Botao.tsx';
import { CampoDeDinheiro, CampoDeObservacao, CampoDeTexto, Interruptor, Segmentos } from '../../ui/Campos.tsx';
import { ChipsDeCategoria, ChipsDeOnde } from '../../ui/Escolhas.tsx';
import { Carregando, Esqueleto } from '../../ui/Estados.tsx';
import { Folha } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Icone } from '../../ui/Icone.tsx';
import { dataFalada } from '../../util/datas.ts';
import { useDepoisDeDigitar } from '../../util/demora.ts';
import { reais } from '../../util/dinheiro.ts';
import { novoId } from '../../util/ids.ts';
import { Frase } from './Frase.tsx';
import { RASCUNHO_VAZIO, type Rascunho, type TipoDeAnotacao, abrirAnotar, fecharAnotar, useAnotar } from './abrir.ts';
import { EscolhaDaFatura, Parcelas, QuandoFoi, cicloDoCartao, explicarFatura } from './pecas.tsx';
import { avisarGuardada, mandar } from './mandar.ts';
import { avisarGravado, avisarSalvo } from './recados.ts';
import './anotar.css';

const TIPOS: readonly { valor: TipoDeAnotacao; rotulo: string }[] = [
  { valor: 'despesa', rotulo: 'Gasto' },
  { valor: 'receita', rotulo: 'Entrada' },
  { valor: 'transferencia', rotulo: 'Transferir' },
];
const TITULOS = { despesa: 'Anotar gasto', receita: 'Anotar entrada', transferencia: 'Transferir' };
const BOTOES = { despesa: 'Salvar gasto', receita: 'Salvar entrada', transferencia: 'Salvar transferência' };

const temAlgo = (r: Rascunho) => r.valor !== null || r.descricao.trim() !== '' || r.observacao.trim() !== '';

/** A janela de anotar: gasto, entrada e transferência, preenchendo ou escrevendo uma frase. */
export default function Anotar() {
  const { aberta, comeco, porFrase } = useAnotar();
  const [frase, setFrase] = useState(porFrase);
  const [rascunho, setRascunho] = useState<Rascunho>({ ...RASCUNHO_VAZIO, ...comeco });
  const [escrito, setEscrito] = useState('');
  const formulario = useFormulario();
  const id = useId();
  const refs = useReferencias();

  const sujo = temAlgo(rascunho) || escrito.trim() !== '';
  const fechar = () => {
    fecharAnotar();
    // Fechou sem querer: dá para voltar com tudo como estava.
    if (sujo && !frase) avisar('A anotação não foi salva.', { acoes: [{ rotulo: 'Voltar', fazer: () => abrirAnotar(rascunho) }] });
  };
  return (
    <Folha
      aberta={aberta}
      aoFechar={fechar}
      segurar={sujo}
      titulo={frase ? 'Anotar por frase' : TITULOS[rascunho.tipo]}
      acoes={<BotaoDeIcone icone={frase ? PencilLine : MessageSquareText} rotulo={frase ? 'Preencher os campos' : 'Escrever ou falar uma frase'} onClick={() => setFrase(!frase)} />}
      rodape={
        !frase && (
          <Botao type="submit" form={id} jeito="principal" ocupado={formulario.ocupado} disabled={!refs.prontas}>
            {BOTOES[rascunho.tipo]}
          </Botao>
        )
      }
    >
      {frase ? (
        <Frase
          texto={escrito}
          aoMudar={setEscrito}
          aoCorrigir={(r) => {
            setRascunho({ ...RASCUNHO_VAZIO, ...r });
            setFrase(false);
          }}
        />
      ) : refs.prontas ? (
        <Campos rascunho={rascunho} mudar={(m) => setRascunho((r) => ({ ...r, ...m }))} formulario={formulario} id={id} jaEscolhido={comeco} />
      ) : (
        <Carregando esqueleto={<Esqueleto linhas={5} />} />
      )}
    </Folha>
  );
}

function Campos({ rascunho: r, mudar, formulario, id, jaEscolhido }: { rascunho: Rascunho; mudar: (m: Partial<Rascunho>) => void; formulario: ReturnType<typeof useFormulario>; id: string; jaEscolhido: Partial<Rascunho> }) {
  const hoje = useHoje();
  const pessoa = usePessoa();
  const refs = useReferencias();
  // O que a pessoa escolheu com a mão a sugestão não troca.
  const [daPessoa, setDaPessoa] = useState({ categoria: !!jaEscolhido.categoriaId, onde: !!jaEscolhido.onde });
  const [mais, setMais] = useState(r.observacao !== '' || r.estorno || r.faturaRef !== null || r.aPartirDa > 1);
  const campoDoValor = useRef<HTMLInputElement>(null);
  const [primeiras] = useState(() => ({ despesa: categoriasRecentes('despesa'), receita: categoriasRecentes('receita') }));
  const natureza = r.tipo === 'receita' ? 'receita' : 'despesa';
  const data = r.data ?? hoje;

  useEffect(() => campoDoValor.current?.focus(), []);

  const descricao = useDepoisDeDigitar(r.descricao.trim());
  const sugestao = useRota('sugerirLancamento', { busca: { descricao, tipo: natureza } }, { ligada: r.tipo !== 'transferencia' && descricao.length >= 2, manterAnterior: true }).data;
  const valeSugestao = r.tipo !== 'transferencia' && r.descricao.trim().length >= 2;

  // Onde: o que a pessoa escolheu, senão o que ela costuma usar neste lugar, senão a última forma.
  const vale = (o: Rascunho['onde']) => (o && (o.tipo === 'conta' ? refs.conta(o.id)?.arquivada === false : natureza === 'despesa' && refs.cartao(o.id)?.arquivado === false) ? o : null);
  const contaPadrao = refs.contas.find((c) => c.id === pessoa.contaPadraoId && !c.arquivada) ?? refs.contas.find((c) => !c.arquivada);
  const onde =
    vale(r.onde) ??
    (r.tipo !== 'transferencia' && valeSugestao && sugestao ? vale(paraOnde(sugestao)) : null) ??
    (r.tipo === 'transferencia' ? null : vale(ultimaForma(natureza))) ??
    (contaPadrao ? { tipo: 'conta' as const, id: contaPadrao.id } : null);
  const ondeDaTransferencia = onde?.tipo === 'conta' ? onde : contaPadrao ? { tipo: 'conta' as const, id: contaPadrao.id } : null;
  const categoriaCerta = r.categoriaId !== null && refs.categoria(r.categoriaId)?.tipo === natureza ? r.categoriaId : null;
  const categoriaId = categoriaCerta ?? (valeSugestao && !daPessoa.categoria ? (sugestao?.categoriaId ?? null) : null);

  const cartao = onde?.tipo === 'cartao' ? refs.cartao(onde.id) : undefined;
  const ciclo = cartao && cicloDoCartao(refs, cartao);
  const fatura = ciclo && explicarFatura(ciclo, data, hoje);
  const pago = r.pago ?? data <= hoje;
  const semConta = refs.contas.every((c) => c.arquivada);

  const salvar = async () => {
    const novo = r.id ?? novoId();
    if (r.tipo === 'transferencia') {
      if (!r.para) return formulario.recusar({ paraContaId: 'Escolha para qual conta foi.' });
      const corpo = { id: novo, deContaId: ondeDaTransferencia?.id ?? '', paraContaId: r.para, valor: r.valor ?? 0, data, ...(r.descricao.trim() ? { descricao: r.descricao } : {}), ...(r.observacao.trim() ? { observacao: r.observacao } : {}) };
      const feito = await mandar(formulario, { rota: 'transferir', corpo });
      if (!feito) return;
      fecharAnotar();
      if (feito === 'guardada') return avisarGuardada(r.tipo);
      avisarSalvo(`Transferência de ${reais(feito.lancamento.valor)} salva.`, feito.lancamento.id, { tipo: 'transferencia' });
      return;
    }
    const nome = r.descricao.trim() || refs.categoria(categoriaId)?.nome || (r.tipo === 'receita' ? 'Entrada' : 'Gasto');
    const corpo: CorpoDaRota<'criarLancamento'> = {
      id: novo,
      tipo: r.tipo,
      descricao: nome,
      valor: r.valor ?? 0,
      data,
      ...deOnde(onde),
      ...(categoriaId ? { categoriaId } : {}),
      ...(r.estorno && r.tipo === 'despesa' ? { estorno: true } : {}),
      ...(onde?.tipo === 'conta' ? { pago } : {}),
      ...(r.parcelas > 1 && r.tipo === 'despesa' && !r.estorno ? { parcelas: { quantidade: r.parcelas, aPartirDa: r.aPartirDa } } : {}),
      ...(cartao && r.faturaRef ? { faturaRef: r.faturaRef } : {}),
      ...(r.observacao.trim() ? { observacao: r.observacao } : {}),
    };
    const feito = await mandar(formulario, { rota: 'criarLancamento', corpo });
    if (!feito) return;
    lembrar(r.tipo, { onde, categoriaId });
    fecharAnotar();
    if (feito === 'guardada') return avisarGuardada(r.tipo);
    avisarGravado(feito, r.tipo);
  };

  return (
    <Formulario de={formulario} aoEnviar={salvar} id={id} className="anotar">
      <Segmentos
        rotulo="O que você quer anotar"
        opcoes={TIPOS}
        valor={r.tipo}
        aoMudar={(tipo) => {
          mudar({ tipo });
          campoDoValor.current?.focus();
        }}
      />
      <CampoDeDinheiro ref={campoDoValor} rotulo="Valor" semRotulo grande valor={r.valor} aoMudar={(valor) => mudar({ valor })} erro={formulario.erroDe('valor')} autoFocus />

      {r.tipo === 'transferencia' ? (
        semConta || refs.contas.filter((c) => !c.arquivada).length < 2 ? (
          <p className="texto-suave texto-centro">Para transferir você precisa ter duas contas cadastradas.</p>
        ) : (
          <>
            <ChipsDeOnde rotulo="De qual conta saiu" soContas valor={ondeDaTransferencia} aoMudar={(o) => mudar({ onde: o, ...(o.id === r.para ? { para: null } : {}) })} erro={formulario.erroDe('deContaId')} />
            <ChipsDeOnde rotulo="Para qual conta foi" soContas fora={ondeDaTransferencia?.id ?? null} valor={r.para ? { tipo: 'conta', id: r.para } : null} aoMudar={(o) => mudar({ para: o.id })} erro={formulario.erroDe('paraContaId')} />
            <QuandoFoi data={data} hoje={hoje} aoMudar={(d) => mudar({ data: d })} erro={formulario.erroDe('data')} />
          </>
        )
      ) : (
        <>
          <div>
            <CampoDeTexto
              rotulo={r.tipo === 'receita' ? 'De onde veio' : 'No que foi'}
              placeholder={r.tipo === 'receita' ? 'Salário, venda, presente' : 'Mercado, Uber, farmácia'}
              maxLength={80}
              autoCapitalize="sentences"
              enterKeyHint="done"
              valor={r.descricao}
              aoMudar={(v) => mudar({ descricao: v })}
              erro={formulario.erroDe('descricao')}
            />
            {valeSugestao && (
              <Parecidos
                de={sugestao?.parecidos ?? []}
                digitado={r.descricao}
                aoEscolher={(p) => mudar({ descricao: p.descricao, ...(r.valor === null ? { valor: p.valor } : {}), ...(p.categoriaId && !daPessoa.categoria ? { categoriaId: p.categoriaId } : {}) })}
              />
            )}
          </div>
          <ChipsDeCategoria
            tipo={natureza}
            valor={categoriaId}
            primeiras={primeiras[natureza]}
            erro={formulario.erroDe('categoriaId')}
            aoMudar={(c) => {
              setDaPessoa((d) => ({ ...d, categoria: true }));
              mudar({ categoriaId: c });
            }}
          />
          <ChipsDeOnde
            key={natureza}
            rotulo={r.tipo === 'receita' ? 'Em qual conta entrou' : 'Como pagou'}
            soContas={r.tipo === 'receita'}
            valor={onde}
            aoMudar={(o) => {
              setDaPessoa((d) => ({ ...d, onde: true }));
              mudar({ onde: o, faturaRef: null });
            }}
            erro={formulario.erroDe('contaId', 'cartaoId')}
          />
          {cartao && !r.estorno && <Parcelas quantidade={r.parcelas} valor={r.valor} aoMudar={(parcelas) => mudar({ parcelas, aPartirDa: Math.min(r.aPartirDa, parcelas) })} erro={formulario.erroDe('parcelas.quantidade', 'parcelas')} />}
          <QuandoFoi data={data} hoje={hoje} aoMudar={(d) => mudar({ data: d })} erro={formulario.erroDe('data')} />
          {fatura && !r.faturaRef && <p className="texto-suave texto-pequeno">{r.parcelas > 1 ? `A primeira parcela: ${fatura.texto.charAt(0).toLowerCase()}${fatura.texto.slice(1)}` : fatura.texto}</p>}
          {onde?.tipo === 'conta' && (
            <Interruptor
              rotulo={r.tipo === 'receita' ? 'Já recebi' : r.estorno ? 'O dinheiro já voltou' : 'Já paguei'}
              dica={pago ? undefined : r.tipo === 'receita' ? `Fica como a receber: ${dataFalada(data, hoje).toLowerCase()}.` : `Fica como a pagar: ${dataFalada(data, hoje).toLowerCase()}.`}
              ligado={pago}
              aoMudar={(p) => mudar({ pago: p })}
            />
          )}
          {!mais && (
            <button type="button" className="anotar-mais" onClick={() => setMais(true)}>
              Mais opções
              <Icone de={ChevronDown} tamanho="pequeno" />
            </button>
          )}
          {mais && (
            <>
              {r.tipo === 'despesa' && onde?.tipo === 'conta' && !r.estorno && <Parcelas rotulo="Parcelado sem cartão (carnê, boleto)" quantidade={r.parcelas} valor={r.valor} aoMudar={(parcelas) => mudar({ parcelas, aPartirDa: Math.min(r.aPartirDa, parcelas) })} erro={formulario.erroDe('parcelas.quantidade', 'parcelas')} />}
              {r.parcelas > 1 && !r.estorno && r.tipo === 'despesa' && (
                <CampoDeTexto
                  rotulo="Começar em qual parcela"
                  inputMode="numeric"
                  maxLength={3}
                  dica="Para uma compra que você já vinha pagando. As de antes não entram."
                  valor={String(r.aPartirDa)}
                  aoMudar={(t) => mudar({ aPartirDa: Math.max(1, Number(t.replace(/\D/g, '')) || 1) })}
                  erro={formulario.erroDe('parcelas.aPartirDa')}
                />
              )}
              {ciclo && fatura && <EscolhaDaFatura ciclo={ciclo} certa={fatura.ref} valor={r.faturaRef} aoMudar={(faturaRef) => mudar({ faturaRef })} erro={formulario.erroDe('faturaRef')} />}
              {r.tipo === 'despesa' && <Interruptor rotulo="É um estorno" dica="O dinheiro de uma compra que voltou. Diminui os gastos do mês." ligado={r.estorno} aoMudar={(estorno) => mudar({ estorno, ...(estorno ? { parcelas: 1 } : {}) })} />}
            </>
          )}
        </>
      )}
      {(mais || r.tipo === 'transferencia') && <CampoDeObservacao rotulo="Observação" valor={r.observacao} aoMudar={(observacao) => mudar({ observacao })} erro={formulario.erroDe('observacao')} />}
    </Formulario>
  );
}

type Parecido = RespostaDaRota<'sugerirLancamento'>['parecidos'][number];

/** Compras parecidas de antes: um toque repete o nome, a categoria e o valor. */
function Parecidos({ de, digitado, aoEscolher }: { de: Parecido[]; digitado: string; aoEscolher: (p: Parecido) => void }) {
  const lista = de.filter((p) => p.descricao.toLowerCase() !== digitado.trim().toLowerCase()).slice(0, 3);
  if (lista.length === 0) return null;
  return (
    <ul className="parecidos" aria-label="Parecidos que você já anotou">
      {lista.map((p) => (
        <li key={p.descricao}>
          <button type="button" onClick={() => aoEscolher(p)}>
            <span>{p.descricao}</span>
            <small className="numero">{reais(p.valor)}</small>
          </button>
        </li>
      ))}
    </ul>
  );
}
