import { CreditCard, NotebookPen, ShoppingBag } from 'lucide-react';
import { type RefObject, useEffect, useRef, useState } from 'react';
import { pedir } from '../../api/cliente.ts';
import { useHoje } from '../../api/pessoa.ts';
import { type Onde, useContaInicial, useReferencias } from '../../api/referencias.ts';
import type { Simulacao } from '../../contrato/index.ts';
import { Linhas } from '../../graficos/Linhas.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeData, CampoDeDinheiro, CampoDeTexto } from '../../ui/Campos.tsx';
import { Dinheiro, useDinheiro } from '../../ui/Dinheiro.tsx';
import { CampoDeCategoria, ChipsDeOnde } from '../../ui/Escolhas.tsx';
import { Vazio } from '../../ui/Estados.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Icone, Ladrilho } from '../../ui/Icone.tsx';
import { Abrir, Cartao, ComLado, Etiqueta, Lista, Linha, Pilha, Soma, Somas } from '../../ui/Pecas.tsx';
import { type Data, dataCurta, mesCurto, mesPorExtenso } from '../../util/datas.ts';
import { comMaiuscula, plural, semQuebrar } from '../../util/texto.ts';
import { abrirAnotar } from '../anotar/abrir.ts';
import { Parcelas } from '../anotar/pecas.tsx';
import { RESPOSTA } from './veredito.ts';

/** O que foi simulado: serve para anotar a compra depois, sem escrever de novo. */
interface Pedido {
  valor: number;
  parcelas: number;
  onde: Onde | null;
  descricao: string;
  categoriaId: string | null;
  data: Data;
}

/** Simula uma compra nos próximos 12 meses e diz se ela cabe. */
export function Comprar() {
  const hoje = useHoje();
  const formulario = useFormulario();
  const [valor, setValor] = useState<number | null>(null);
  const [parcelas, setParcelas] = useState(1);
  const [onde, setOnde] = useContaInicial();
  const [descricao, setDescricao] = useState('');
  const [categoriaId, setCategoriaId] = useState<string | null>(null);
  const [data, setData] = useState<Data>(hoje);
  const [feito, setFeito] = useState<{ pedido: Pedido; resposta: Simulacao } | null>(null);
  const alvo = useRef<HTMLHeadingElement>(null);

  const simular = async (mudanca: Partial<Pedido> = {}) => {
    if (valor === null || valor <= 0) return formulario.recusar({ valor: 'Escreva quanto custa.' });
    const pedido: Pedido = { valor, parcelas, onde, descricao: descricao.trim(), categoriaId, data: data || hoje, ...mudanca };
    const resposta = await formulario.executar(() =>
      pedir('simularCompra', {
        corpo: {
          valor: pedido.valor,
          parcelas: pedido.parcelas,
          data: pedido.data,
          ...(pedido.descricao ? { descricao: pedido.descricao } : {}),
          ...(pedido.categoriaId ? { categoriaId: pedido.categoriaId } : {}),
          ...(pedido.onde ? { [pedido.onde.tipo === 'cartao' ? 'cartaoId' : 'contaId']: pedido.onde.id } : {}),
        },
      }),
    );
    if (resposta) setFeito({ pedido, resposta });
  };
  const trocarDia = (nova: Data) => {
    setData(nova);
    void simular({ data: nova });
  };
  return (
    <ComLado
      lado={
        <Formulario de={formulario} aoEnviar={() => simular()} className="comprar-formulario">
          <CampoDeDinheiro rotulo="Quanto custa" grande valor={valor} aoMudar={setValor} erro={formulario.erroDe('valor')} />
          <ChipsDeOnde rotulo="Como vai pagar" valor={onde} aoMudar={setOnde} erro={formulario.erroDe('contaId', 'cartaoId')} />
          <Parcelas quantidade={parcelas} valor={valor} aoMudar={setParcelas} erro={formulario.erroDe('parcelas')} />
          <Abrir rotulo="O que é, categoria e dia">
            <Pilha folga={4}>
              <CampoDeTexto rotulo="O que é" placeholder="Celular novo" maxLength={80} valor={descricao} aoMudar={setDescricao} erro={formulario.erroDe('descricao')} />
              <CampoDeCategoria tipo="despesa" valor={categoriaId} aoMudar={setCategoriaId} vazio="Sem categoria" dica="Serve para conferir também o limite da categoria." erro={formulario.erroDe('categoriaId')} />
              <CampoDeData rotulo="Dia da compra" min={hoje} valor={data} aoMudar={setData} erro={formulario.erroDe('data')} />
            </Pilha>
          </Abrir>
          <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
            Ver se cabe
          </Botao>
        </Formulario>
      }
    >
      {feito ? (
        <Resultado de={feito.resposta} pedido={feito.pedido} alvo={alvo} trocarDia={trocarDia} />
      ) : (
        <Vazio icone={ShoppingBag} titulo="Posso comprar isso?">
          Escreva o valor e como vai pagar. O app olha as rendas, as contas e as faturas dos próximos 12 meses e responde.
        </Vazio>
      )}
    </ComLado>
  );
}

function Resultado({ de: s, pedido: p, alvo, trocarDia }: { de: Simulacao; pedido: Pedido; alvo: RefObject<HTMLHeadingElement | null>; trocarDia: (d: Data) => void }) {
  const texto = useDinheiro();
  const refs = useReferencias();
  const r = RESPOSTA[s.veredito];
  const melhor = s.melhorCartao && s.melhorCartao.cartaoId !== s.compra.cartaoId ? refs.cartao(s.melhorCartao.cartaoId) : undefined;
  const nomes = s.meses.map((m) => comMaiuscula(mesPorExtenso(m.mes)));
  // A resposta nova aparece embaixo do formulário no celular: a tela vai até ela.
  useEffect(() => {
    alvo.current?.focus({ preventScroll: true });
    alvo.current?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [s, alvo]);
  const outroDia = s.veredito === 'cabe' ? null : (s.comparacao.primeiraQueCabe ?? (s.veredito === 'nao_cabe' ? s.comparacao.primeiraQueCabeApertado : null));
  return (
    <Pilha folga={4}>
      <section className={`veredito veredito-${r.tom}`} aria-live="polite">
        <h2 ref={alvo} tabIndex={-1}>
          <Icone de={r.icone} tamanho="grande" />
          {r.titulo}
        </h2>
        <p>{semQuebrar(s.explicacao)}</p>
        {outroDia && outroDia !== s.compra.data && (
          <Botao pequeno onClick={() => trocarDia(outroDia)}>
            Ver comprando em {dataCurta(outroDia, s.hoje)}
          </Botao>
        )}
      </section>
      <Cartao>
        <Somas>
          <Soma rotulo={s.compra.parcelas > 1 ? `Primeira de ${s.compra.parcelas} parcelas, em ${dataCurta(s.primeiraParcela.data, s.hoje)}` : `Sai do bolso em ${dataCurta(s.primeiraParcela.data, s.hoje)}`}>{texto(s.primeiraParcela.valor)}</Soma>
          <Soma rotulo="Pode gastar por dia hoje">{texto(s.porDia.antes)}</Soma>
          <Soma rotulo="Por dia depois da compra">
            <b>{texto(s.porDia.depois)}</b>
          </Soma>
          <Soma rotulo={`Dia mais apertado, ${dataCurta(s.piorDia.data, s.hoje)}`} forte>
            <Dinheiro valor={s.piorDia.comCompra} tom={s.piorDia.comCompra < 0 ? 'saida' : undefined} />
          </Soma>
        </Somas>
        {s.acabaEm.comCompra && (
          <p className="texto-suave texto-pequeno">
            {s.acabaEm.semCompra ? `Mesmo sem a compra, o dinheiro já acabaria em ${dataCurta(s.acabaEm.semCompra, s.hoje)}.` : `Com ela, o dinheiro acaba em ${dataCurta(s.acabaEm.comCompra, s.hoje)}.`}
          </p>
        )}
      </Cartao>
      {melhor && s.melhorCartao && (
        <Cartao justo>
          <Linha
            inicio={<Ladrilho de={CreditCard} tom="bom" />}
            titulo={`No ${melhor.nome} você paga mais tarde`}
            detalhe={`Vence em ${dataCurta(s.melhorCartao.vencimento, s.hoje)}, daqui a ${plural(s.melhorCartao.diasAtePagar, 'dia', 'dias')}`}
          />
        </Cartao>
      )}
      <Cartao titulo="E se comprar em outro mês?" justo>
        <Lista>
          {s.comparacao.opcoes.map((o) => (
            <Linha
              key={o.mes}
              titulo={comMaiuscula(mesPorExtenso(o.mes))}
              detalhe={o.sobraNoPiorDia >= 0 ? `Sobram ${texto(o.sobraNoPiorDia)} no pior dia` : `Faltam ${texto(-o.sobraNoPiorDia)} no pior dia`}
              fim={
                <Etiqueta tom={RESPOSTA[o.veredito].tom} icone={RESPOSTA[o.veredito].icone}>
                  {RESPOSTA[o.veredito].curto}
                </Etiqueta>
              }
              {...(o.data === s.compra.data ? {} : { aoTocar: () => trocarDia(o.data) })}
            />
          ))}
        </Lista>
      </Cartao>
      <Cartao titulo="Seu saldo com e sem a compra">
        <Linhas
          resumo="Saldo no fim de cada mês, com a compra e sem a compra."
          rotulos={s.meses.map((m) => mesCurto(m.mes))}
          nomes={nomes}
          series={[
            { nome: 'Com a compra', cor: 'b', valores: s.meses.map((m) => m.comCompra.saldoFinal) },
            { nome: 'Sem a compra', cor: 'fundo', valores: s.meses.map((m) => m.semCompra.saldoFinal) },
          ]}
          extras={[{ nome: 'Sai pela compra', valores: s.meses.map((m) => m.saidaDaCompra), soNaTabela: true }]}
          altura={210}
        />
      </Cartao>
      <Botao
        icone={NotebookPen}
        largo
        onClick={() => abrirAnotar({ tipo: 'despesa', valor: p.valor, descricao: p.descricao, parcelas: p.parcelas, onde: p.onde, categoriaId: p.categoriaId, data: p.data === s.hoje ? null : p.data })}
      >
        Comprei: anotar agora
      </Botao>
      <p className="texto-suave texto-pequeno">
        É uma estimativa: usa o que está anotado e {s.gastoMedio.porDia > 0 ? `mais ${texto(s.gastoMedio.porDia)} por dia de gastos do dia a dia` : 'ainda não tem gastos do dia a dia para tirar uma média'}.
        {s.provisorio && ' Ela melhora com a renda cadastrada e mais dias de anotação.'}
      </p>
    </Pilha>
  );
}
