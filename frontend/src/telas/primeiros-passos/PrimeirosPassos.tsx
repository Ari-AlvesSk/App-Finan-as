import { ArrowLeft, Banknote, CreditCard, Plus, Trash2 } from 'lucide-react';
import { type CSSProperties, useEffect, useId, useRef, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros } from '../../api/consultas.ts';
import { ErroDaApi } from '../../api/erros.ts';
import { mudarPerfil } from '../../api/pessoa.ts';
import { atualizarPessoa, useSessao } from '../../api/sessao.ts';
import { marca } from '../../marca.ts';
import { FaixaDoServidor } from '../../moldura/FaixaDoServidor.tsx';
import { CampoDeBanco, nomeDoBanco } from '../../ui/Aparencia.tsx';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao, BotaoDeIcone } from '../../ui/Botao.tsx';
import { CampoDeDinheiro, CampoDeTexto, Chip, Chips, Interruptor } from '../../ui/Campos.tsx';
import { type EstadoDoFormulario, Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Icone } from '../../ui/Icone.tsx';
import { Fila, Grade, Pilha, Soma, Somas } from '../../ui/Pecas.tsx';
import { reais } from '../../util/dinheiro.ts';
import { COMUNS, PASSOS, type Passo, RESPOSTAS_VAZIAS, type Respostas, conferirPasso, montarPedido, novaContaDoMes, somaDoMes } from './passos.ts';
import './primeiros-passos.css';

const TEXTOS: Record<Passo, { titulo: string; texto: string }> = {
  conta: { titulo: 'Quanto você tem na conta hoje?', texto: 'Olhe no app do seu banco. É desse valor que a conta começa. Depois dá para pôr outras contas.' },
  renda: { titulo: 'Quanto entra por mês?', texto: 'Pode ser salário, aposentadoria ou o que você costuma receber. Escreva o que cai na conta, já com os descontos.' },
  fixas: { titulo: 'O que você paga todo mês?', texto: 'Toque nas que você tem. O app lembra de cada uma antes de vencer.' },
  cartao: { titulo: 'Você usa cartão de crédito?', texto: 'Com os dias da fatura, o app põe cada compra e cada parcela no mês certo.' },
  limite: { titulo: 'Quer um limite para gastar no mês?', texto: 'O app mostra quanto falta e avisa quando chegar perto. Dá para mudar quando quiser.' },
};
const soNumeros = (t: string) => t.replace(/\D/g, '');

/** Logo depois de criar a conta: cinco perguntas, todas podem ser puladas. No fim vai tudo de uma vez. */
export default function PrimeirosPassos() {
  const sessao = useSessao();
  const ir = useNavigate();
  const [busca, setBusca] = useSearchParams();
  const formulario = useFormulario();
  const [r, setR] = useState<Respostas>(RESPOSTAS_VAZIAS);
  // Os que foram respondidos. Pulado não vai para o servidor, mesmo com algo escrito.
  const [feitos, setFeitos] = useState<ReadonlySet<Passo>>(new Set());
  const [chegou, setChegou] = useState(0);
  // O passo mora no endereço: o voltar do celular volta uma pergunta.
  const n = Math.min(Math.max(0, (Number(busca.get('passo')) || 1) - 1), chegou);
  const passo = PASSOS[n] ?? 'conta';
  const titulo = useRef<HTMLHeadingElement>(null);
  const primeira = useRef(true);
  const terminou = useRef(false);

  useEffect(() => {
    document.title = `Primeiros passos | ${marca.nome}`;
  }, []);
  // Pergunta nova: o leitor de tela começa por ela.
  useEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    titulo.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [passo]);

  if (!sessao) return <Navigate to="/entrar" replace />;
  if (sessao.pessoa.primeirosPassosFeitos && !terminou.current) return <Navigate to="/inicio" replace />;

  const mudar = (novo: Partial<Respostas>) => setR((antes) => ({ ...antes, ...novo }));
  const irPara = (i: number) => {
    formulario.limpar();
    setChegou((c) => Math.max(c, i));
    setBusca(i === 0 ? {} : { passo: String(i + 1) });
  };
  const seguir = async (responder: boolean) => {
    if (responder) {
      const erros = conferirPasso(passo, r);
      if (Object.keys(erros).length > 0) return formulario.recusar(erros);
    }
    const novos = new Set(feitos);
    if (responder) novos.add(passo);
    else novos.delete(passo);
    setFeitos(novos);
    if (n < PASSOS.length - 1) return irPara(n + 1);
    const feito = await formulario.executar(async () => {
      try {
        return await pedir('primeirosPassos', { corpo: montarPedido(r, novos, nomeDoBanco) });
      } catch (erro) {
        // Já tinha chegado da primeira vez: a resposta é que se perdeu.
        if (erro instanceof ErroDaApi && erro.codigo === 'conflito') return { pessoa: { ...sessao.pessoa, primeirosPassosFeitos: true }, criadas: 0 };
        throw erro;
      }
    });
    if (!feito) return;
    terminou.current = true;
    atualizarPessoa(feito.pessoa);
    atualizarNumeros();
    avisar(novos.size > 0 ? 'Tudo pronto. Agora é só anotar o que gastar.' : 'Tudo bem. Você pode preencher isso quando quiser.');
    void ir('/inicio', { replace: true });
  };
  const pularTudo = () => {
    terminou.current = true;
    mudarPerfil({ primeirosPassosFeitos: true }).catch(avisarErro);
    void ir('/inicio', { replace: true });
  };
  const ultimo = n === PASSOS.length - 1;
  // Sem nada respondido neste passo, o botão que segue diz isso.
  const vazio = (passo === 'fixas' && r.fixas.length === 0) || (passo === 'cartao' && r.usaCartao !== 'sim') || (passo === 'limite' && r.limiteMensal === null);
  // "Não uso" já é uma resposta: não é pular.
  const semCartao = passo === 'cartao' && r.usaCartao === 'nao';
  return (
    <div className="passos">
      <FaixaDoServidor />
      <header className="passos-topo">
        {n > 0 ? <BotaoDeIcone icone={ArrowLeft} rotulo="Pergunta anterior" tamanho="medio" onClick={() => irPara(n - 1)} /> : <img src="./icone.svg" alt="" width="36" height="36" />}
        <div className="passos-andar">
          <span>
            {n + 1} de {PASSOS.length}
          </span>
          <Andamento n={n} />
        </div>
        <Botao jeito="discreto" pequeno onClick={pularTudo}>
          Pular tudo
        </Botao>
      </header>
      <main className="passos-meio">
        <div className="passos-pergunta">
          {n === 0 && (
            <p className="passos-ola">
              Oi, <b>{sessao.pessoa.nome}</b>! São {PASSOS.length} perguntas rápidas, e dá para pular.
            </p>
          )}
          <h1 ref={titulo} tabIndex={-1}>
            {TEXTOS[passo].titulo}
          </h1>
          <p className="texto-suave">{TEXTOS[passo].texto}</p>
        </div>
        <Formulario de={formulario} aoEnviar={() => seguir(!vazio)}>
          {passo === 'conta' && <PassoDaConta r={r} mudar={mudar} de={formulario} />}
          {passo === 'renda' && <PassoDaRenda r={r} mudar={mudar} de={formulario} />}
          {passo === 'fixas' && <PassoDasFixas r={r} mudar={mudar} de={formulario} />}
          {passo === 'cartao' && <PassoDoCartao r={r} mudar={mudar} de={formulario} />}
          {passo === 'limite' && <PassoDoLimite r={r} mudar={mudar} de={formulario} feitos={feitos} />}
          <Pilha folga={1}>
            <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
              {ultimo ? 'Terminar' : vazio && !semCartao ? 'Seguir sem isso' : 'Continuar'}
            </Botao>
            {!vazio && (
              <Botao jeito="discreto" onClick={() => void seguir(false)} disabled={formulario.ocupado}>
                {ultimo ? 'Terminar sem limite' : 'Pular esta parte'}
              </Botao>
            )}
          </Pilha>
        </Formulario>
      </main>
    </div>
  );
}

/** Um traço para cada pergunta. */
const Andamento = ({ n }: { n: number }) => (
  <span className="passos-tracos" role="progressbar" aria-label="Perguntas" aria-valuemin={1} aria-valuemax={PASSOS.length} aria-valuenow={n + 1} style={{ '--quantos': PASSOS.length } as CSSProperties}>
    {PASSOS.map((p, i) => (
      <i key={p} className={i <= n ? 'passos-traco-feito' : undefined} />
    ))}
  </span>
);

interface PropsDoPasso {
  r: Respostas;
  mudar: (novo: Partial<Respostas>) => void;
  de: EstadoDoFormulario;
}

const PassoDaConta = ({ r, mudar, de }: PropsDoPasso) => (
  <>
    <CampoDeDinheiro rotulo="Saldo de hoje" grande negativo valor={r.saldo} aoMudar={(saldo) => mudar({ saldo })} erro={de.erroDe('saldo')} dica="Se estiver devendo, comece com o sinal de menos." />
    <CampoDeBanco valor={r.banco} aoMudar={(banco) => mudar({ banco })} />
  </>
);

const PassoDaRenda = ({ r, mudar, de }: PropsDoPasso) => (
  <>
    <CampoDeDinheiro rotulo={r.rendaVaria ? 'Valor mais ou menos' : 'Valor por mês'} grande valor={r.rendaValor} aoMudar={(rendaValor) => mudar({ rendaValor })} erro={de.erroDe('rendaValor')} />
    <CampoDeTexto rotulo="Nome" valor={r.rendaNome} aoMudar={(rendaNome) => mudar({ rendaNome })} maxLength={80} erro={de.erroDe('rendaNome')} />
    <Chips
      rotulo="Quando cai"
      valor={r.rendaJeito}
      opcoes={[
        { valor: 'dia_util', rotulo: 'Num dia útil' },
        { valor: 'dia_do_mes', rotulo: 'Num dia certo do mês' },
      ]}
      aoMudar={(rendaJeito) => mudar({ rendaJeito, rendaDia: rendaJeito === 'dia_util' ? '5' : '' })}
    />
    <CampoDeTexto
      rotulo={r.rendaJeito === 'dia_util' ? 'Qual dia útil' : 'Dia do mês'}
      inputMode="numeric"
      maxLength={2}
      placeholder={r.rendaJeito === 'dia_util' ? '5' : '10'}
      valor={r.rendaDia}
      aoMudar={(t) => mudar({ rendaDia: soNumeros(t) })}
      erro={de.erroDe('rendaDia')}
      dica={r.rendaJeito === 'dia_util' ? 'O salário costuma cair no 5º dia útil.' : undefined}
    />
    <Interruptor rotulo="O valor muda a cada mês" dica="Como comissão ou trabalho por dia." ligado={r.rendaVaria} aoMudar={(rendaVaria) => mudar({ rendaVaria })} />
  </>
);

function PassoDasFixas({ r, mudar, de }: PropsDoPasso) {
  const ligadas = new Set(r.fixas.filter((c) => c.daLista).map((c) => c.nome));
  const trocar = (id: string, novo: Partial<Respostas['fixas'][number]>) => mudar({ fixas: r.fixas.map((c) => (c.id === id ? { ...c, ...novo } : c)) });
  const tirar = (id: string) => {
    de.limpar();
    mudar({ fixas: r.fixas.filter((c) => c.id !== id) });
  };
  return (
    <>
      <Fila>
        {COMUNS.map((c) => (
          <Chip
            key={c.nome}
            ligado={ligadas.has(c.nome)}
            onClick={() => {
              const ja = r.fixas.find((f) => f.daLista && f.nome === c.nome);
              if (ja) tirar(ja.id);
              else mudar({ fixas: [...r.fixas, novaContaDoMes(c.nome, c)] });
            }}
          >
            {c.nome}
          </Chip>
        ))}
        <Chip icone={Plus} onClick={() => mudar({ fixas: [...r.fixas, novaContaDoMes()] })}>
          Outra
        </Chip>
      </Fila>
      {r.fixas.map((c, i) => (
        <fieldset key={c.id} className="passos-conta">
          <legend className="so-leitor">{c.nome || 'Outra conta'}</legend>
          <div className="passos-conta-topo">
            {c.daLista ? <b>{c.nome}</b> : <CampoDeTexto rotulo="Nome" semRotulo placeholder="Nome da conta" valor={c.nome} aoMudar={(nome) => trocar(c.id, { nome })} maxLength={80} erro={de.erroDe(`fixas.${i}.nome`)} />}
            <BotaoDeIcone icone={Trash2} rotulo={`Tirar ${c.nome || 'esta conta'}`} onClick={() => tirar(c.id)} />
          </div>
          <div className="passos-conta-campos">
            <CampoDeDinheiro rotulo={c.variavel ? 'Mais ou menos' : 'Valor'} valor={c.valor} aoMudar={(valor) => trocar(c.id, { valor })} erro={de.erroDe(`fixas.${i}.valor`)} />
            <CampoDeTexto rotulo="Vence dia" inputMode="numeric" maxLength={2} placeholder="10" valor={c.dia} aoMudar={(t) => trocar(c.id, { dia: soNumeros(t) })} erro={de.erroDe(`fixas.${i}.dia`)} />
          </div>
        </fieldset>
      ))}
    </>
  );
}

const PassoDoCartao = ({ r, mudar, de }: PropsDoPasso) => (
  <>
    <UsaCartao valor={r.usaCartao} aoMudar={(usaCartao) => mudar({ usaCartao })} />
    {r.usaCartao === 'sim' && (
      <Pilha folga={4}>
        <CampoDeBanco valor={r.cartaoBanco} aoMudar={(chave) => mudar({ cartaoBanco: chave, ...(r.cartaoNome.trim() === '' || r.cartaoNome === nomeDoBanco(r.cartaoBanco) ? { cartaoNome: nomeDoBanco(chave) ?? '' } : {}) })} />
        <CampoDeTexto rotulo="Nome do cartão" placeholder="Nubank, cartão da loja" valor={r.cartaoNome} aoMudar={(cartaoNome) => mudar({ cartaoNome })} maxLength={40} erro={de.erroDe('cartaoNome')} />
        <Grade minimo="8rem" folga={3}>
          <CampoDeTexto rotulo="Dia que fecha" inputMode="numeric" maxLength={2} placeholder="20" valor={r.fecha} aoMudar={(t) => mudar({ fecha: soNumeros(t) })} erro={de.erroDe('fecha')} />
          <CampoDeTexto rotulo="Dia que vence" inputMode="numeric" maxLength={2} placeholder="27" valor={r.vence} aoMudar={(t) => mudar({ vence: soNumeros(t) })} erro={de.erroDe('vence')} />
        </Grade>
        <p className="texto-suave texto-pequeno">Os dois dias aparecem na fatura e no app do banco. Quase sempre fecha 7 dias antes de vencer.</p>
        <CampoDeDinheiro rotulo="Quanto já tem na fatura aberta" valor={r.jaTemNaFatura} aoMudar={(jaTemNaFatura) => mudar({ jaTemNaFatura })} dica="Pode deixar vazio. Sem isso, a primeira fatura vai parecer menor do que é." erro={de.erroDe('jaTemNaFatura')} />
        <CampoDeDinheiro rotulo="Limite do cartão" valor={r.limiteDoCartao} aoMudar={(limiteDoCartao) => mudar({ limiteDoCartao })} dica="Pode deixar vazio." erro={de.erroDe('limiteDoCartao')} />
      </Pilha>
    )}
  </>
);

const RESPOSTAS_DO_CARTAO = [
  { valor: 'sim', rotulo: 'Uso', detalhe: 'O app cuida da fatura e das parcelas', icone: CreditCard },
  { valor: 'nao', rotulo: 'Não uso', detalhe: 'Pago no Pix, no débito ou em dinheiro', icone: Banknote },
] as const;

/** Duas respostas grandes, fáceis de acertar com o dedo. */
function UsaCartao({ valor, aoMudar }: { valor: Respostas['usaCartao']; aoMudar: (v: 'sim' | 'nao') => void }) {
  const id = useId();
  return (
    <fieldset className="passos-respostas">
      <legend className="so-leitor">Você usa cartão de crédito?</legend>
      {RESPOSTAS_DO_CARTAO.map((o) => (
        <label key={o.valor} className="passos-resposta">
          <input type="radio" name={id} checked={valor === o.valor} onChange={() => aoMudar(o.valor)} aria-labelledby={`${id}${o.valor}`} aria-describedby={`${id}${o.valor}d`} />
          <Icone de={o.icone} tamanho="grande" />
          <span>
            <b id={`${id}${o.valor}`}>{o.rotulo}</b>
            <small id={`${id}${o.valor}d`}>{o.detalhe}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function PassoDoLimite({ r, mudar, de, feitos }: PropsDoPasso & { feitos: ReadonlySet<Passo> }) {
  const { entra, sai } = somaDoMes(r, feitos);
  return (
    <>
      {entra > 0 && (
        <Somas>
          <Soma rotulo="Entra por mês">{reais(entra)}</Soma>
          <Soma rotulo="Contas de todo mês">{reais(sai)}</Soma>
          <Soma rotulo={entra >= sai ? 'Sobra para o resto' : 'Falta por mês'} forte>
            {reais(Math.abs(entra - sai))}
          </Soma>
        </Somas>
      )}
      <CampoDeDinheiro rotulo="Limite por mês, com tudo" grande valor={r.limiteMensal} aoMudar={(limiteMensal) => mudar({ limiteMensal })} erro={de.erroDe('limiteMensal')} dica="Conta tudo o que você gasta, também as contas de todo mês." />
    </>
  );
}
