import { ChevronUp, MessageCircle, Trash2 } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { chaveDa, consultas, useRota } from '../../api/consultas.ts';
import { useHoje, usePessoa } from '../../api/pessoa.ts';
import type { Mensagem as DadosDaMensagem } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao, BotaoDeIcone } from '../../ui/Botao.tsx';
import { Espera } from '../../ui/Estados.tsx';
import { Ladrilho } from '../../ui/Icone.tsx';
import { Fila, Pagina, Recado } from '../../ui/Pecas.tsx';
import { confirmar } from '../../ui/Perguntas.tsx';
import { type Data, dataFalada, hojeNoFuso } from '../../util/datas.ts';
import { useLoja } from '../../util/loja.ts';
import { plural } from '../../util/texto.ts';
import { Escrever } from './Escrever.tsx';
import { Mensagem, MensagemSaindo } from './Mensagem.tsx';
import { type Conversa, apagarTudo, avisoDaIA, desistir, enviar, saindo, tentarDeNovo, verAntigas } from './conversa.ts';
import './assistente.css';

const ANOTAR = ['gastei 50 no mercado', 'uber 24,90 ontem', 'aluguel 1200 todo dia 10'];
const PERGUNTAR = ['quanto gastei este mês?', 'o que tenho para pagar?', 'posso comprar uma TV de 2000 em 10x?'];

/** Conversa em português: a pessoa conta ou pergunta, e o que é para salvar vira um cartão para confirmar. */
export default function Assistente() {
  const consulta = useRota('conversa', {}, { valePor: Infinity });
  const [apagando, setApagando] = useState(false);
  const tem = (consulta.data?.mensagens.length ?? 0) > 0;
  // Pode ter conversa nova feita em outro aparelho.
  useEffect(() => {
    if (consultas.getQueryData(chaveDa('conversa'))) void consultas.invalidateQueries({ queryKey: chaveDa('conversa') });
  }, []);
  const apagar = async () => {
    const sim = await confirmar({ titulo: 'Apagar esta conversa?', texto: 'As mensagens somem de todos os seus aparelhos. O que você salvou por aqui continua anotado.', sim: 'Apagar conversa', perigo: true });
    if (!sim) return;
    setApagando(true);
    try {
      await apagarTudo();
      avisar('Conversa apagada.');
    } catch (erro) {
      avisarErro(erro);
    } finally {
      setApagando(false);
    }
  };
  return (
    <Pagina titulo="Assistente" className="assistente" acoes={tem && <BotaoDeIcone icone={Trash2} rotulo="Apagar conversa" disabled={apagando} onClick={() => void apagar()} />}>
      <Espera de={consulta}>{(d) => <Falas de={d} />}</Espera>
    </Pagina>
  );
}

function Falas({ de }: { de: Conversa }) {
  const { fuso } = usePessoa();
  const hoje = useHoje();
  const indo = useLoja(saindo);
  const aviso = useLoja(avisoDaIA);
  const [buscando, setBuscando] = useState(false);
  const { mensagens, ia } = de;
  const dias = useMemo(() => porDia(mensagens, fuso), [mensagens, fuso]);
  const primeira = mensagens[0]?.id;
  const ultima = mensagens.at(-1)?.id;
  const ocupado = indo.some((s) => s.erro === null);

  // Fala nova: a tela desce até ela.
  useEffect(() => {
    if (ultima === undefined && indo.length === 0) return;
    const quadro = requestAnimationFrame(() => window.scrollTo(0, document.documentElement.scrollHeight));
    return () => cancelAnimationFrame(quadro);
  }, [ultima, indo.length]);
  // Chegaram as antigas, em cima: o que a pessoa estava lendo não sai do lugar.
  const doFim = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (doFim.current !== null) window.scrollTo(0, document.documentElement.scrollHeight - doFim.current);
    doFim.current = null;
  }, [primeira]);

  const antigas = async () => {
    if (!primeira) return;
    setBuscando(true);
    doFim.current = document.documentElement.scrollHeight - window.scrollY;
    try {
      await verAntigas(primeira);
    } catch (erro) {
      doFim.current = null;
      avisarErro(erro);
    } finally {
      setBuscando(false);
    }
  };
  const vazia = mensagens.length === 0 && indo.length === 0;
  return (
    <>
      {vazia ? (
        <Comeco comIA={ia.ligada} aoDizer={enviar} />
      ) : (
        <div className="falas">
          {de.temMais && (
            <Botao jeito="discreto" pequeno icone={ChevronUp} ocupado={buscando} onClick={() => void antigas()}>
              Ver as mais antigas
            </Botao>
          )}
          {dias.map((d) => (
            <section key={d.dia} aria-label={dataFalada(d.dia, hoje)}>
              <h2 className="falas-dia">{dataFalada(d.dia, hoje)}</h2>
              <ol className="falas-lista">
                {d.mensagens.map((m) => (
                  <Mensagem key={m.id} de={m} ultima={m.id === ultima && indo.length === 0} aoDizer={enviar} />
                ))}
              </ol>
            </section>
          ))}
          {indo.length > 0 && (
            <ol className="falas-lista">
              {indo.map((s) => (
                <MensagemSaindo key={s.id} de={s} aoTentar={() => tentarDeNovo(s)} aoDesistir={() => desistir(s)} />
              ))}
            </ol>
          )}
          {aviso && !ocupado && <Recado tom="neutro">{aviso}</Recado>}
        </div>
      )}
      <div className="assistente-fim">
        {ia.ligada && ia.restamHoje !== null && ia.restamHoje <= 5 && (
          <p className="texto-suave texto-pequeno texto-centro">{ia.restamHoje === 0 ? 'A inteligência artificial volta amanhã. Até lá eu respondo com as regras do app.' : `Hoje ainda dá para usar a inteligência artificial ${plural(ia.restamHoje, 'vez', 'vezes')}.`}</p>
        )}
        <Escrever comAnexo={ia.ligada} ocupado={ocupado} aoEnviar={enviar} />
      </div>
    </>
  );
}

function porDia(mensagens: readonly DadosDaMensagem[], fuso: string): { dia: Data; mensagens: DadosDaMensagem[] }[] {
  const dias: { dia: Data; mensagens: DadosDaMensagem[] }[] = [];
  for (const m of mensagens) {
    const dia = hojeNoFuso(new Date(m.criadaEm), fuso);
    const ultimo = dias.at(-1);
    if (ultimo?.dia === dia) ultimo.mensagens.push(m);
    else dias.push({ dia, mensagens: [m] });
  }
  return dias;
}

/** Conversa vazia: diz o que dá para fazer, com frases prontas para tocar. */
const Comeco = ({ comIA, aoDizer }: { comIA: boolean; aoDizer: (texto: string) => void }) => (
  <div className="falas-comeco">
    <Ladrilho de={MessageCircle} tom="marca" />
    <h2>Conte um gasto ou faça uma pergunta</h2>
    <p className="texto-suave">Escreva ou fale do seu jeito. Antes de salvar qualquer coisa, eu mostro um cartão para você conferir.</p>
    <Prontas titulo="Para anotar" frases={ANOTAR} aoDizer={aoDizer} />
    <Prontas titulo="Para perguntar" frases={PERGUNTAR} aoDizer={aoDizer} />
    <p className="texto-suave texto-pequeno">
      {comIA ? (
        'Também leio foto de cupom e PDF: toque no clipe. As respostas podem vir de uma inteligência artificial, que às vezes erra.'
      ) : (
        <>
          Tem o extrato ou a fatura num arquivo? <Link to="/importar">Importe por aqui</Link>.
        </>
      )}
    </p>
  </div>
);

const Prontas = ({ titulo, frases, aoDizer }: { titulo: string; frases: readonly string[]; aoDizer: (texto: string) => void }) => (
  <section>
    <h3 className="campo-rotulo">{titulo}</h3>
    <Fila>
      {frases.map((f) => (
        <Botao key={f} pequeno onClick={() => aoDizer(f)}>
          {f}
        </Botao>
      ))}
    </Fila>
  </section>
);
