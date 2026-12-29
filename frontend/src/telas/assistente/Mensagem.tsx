import { CheckCheck, NotebookPen, Paperclip, RotateCcw } from 'lucide-react';
import type { Mensagem as DadosDaMensagem, Simulacao } from '../../contrato/index.ts';
import { Botao } from '../../ui/Botao.tsx';
import { useDinheiro } from '../../ui/Dinheiro.tsx';
import { Icone } from '../../ui/Icone.tsx';
import { Etiqueta, Fila, Soma, Somas } from '../../ui/Pecas.tsx';
import { dataCurta } from '../../util/datas.ts';
import { classes, semQuebrar } from '../../util/texto.ts';
import { abrirAnotar } from '../anotar/abrir.ts';
import { RESPOSTA } from '../planejamento/veredito.ts';
import { PropostaNaConversa } from './PropostaNaConversa.tsx';
import type { Saindo } from './conversa.ts';

/** Uma fala da conversa: o texto e, embaixo, o que dá para fazer com ela. */
export function Mensagem({ de: m, ultima, aoDizer }: { de: DadosDaMensagem; /** Só a última resposta oferece frases prontas. */ ultima: boolean; aoDizer: (texto: string) => void }) {
  const minha = m.autor === 'pessoa';
  const prontas = m.propostas.filter((p) => p.estado === 'aberta' && p.pendencia === null);
  return (
    <li className={classes('fala', minha && 'fala-minha')}>
      <span className="so-leitor">{minha ? 'Você disse:' : 'Assistente:'}</span>
      {m.anexo && <Anexado nome={m.anexo} />}
      {m.texto !== '' && <p className="fala-texto">{semQuebrar(m.texto)}</p>}
      {m.propostas.map((p) => (
        <PropostaNaConversa key={p.id} proposta={p} jaPerguntou={m.propostas.length === 1 && p.pendencia !== null && m.texto.endsWith(p.pendencia.pergunta)} />
      ))}
      {ultima && prontas.length > 1 && (
        <Botao icone={CheckCheck} onClick={() => aoDizer('sim')}>
          Salvar todas
        </Botao>
      )}
      {m.simulacao && <Resumo de={m.simulacao} />}
      {ultima && m.exemplos.length > 0 && (
        <Fila>
          {m.exemplos.map((e) => (
            <Botao key={e} pequeno onClick={() => aoDizer(e)}>
              {e}
            </Botao>
          ))}
        </Fila>
      )}
    </li>
  );
}

const Anexado = ({ nome }: { nome: string }) => (
  <p className="fala-anexo">
    <Icone de={Paperclip} tamanho="pequeno" />
    <span>{nome}</span>
  </p>
);

/** A que ainda está indo, ou a que não foi. */
export function MensagemSaindo({ de: s, aoTentar, aoDesistir }: { de: Saindo; aoTentar: () => void; aoDesistir: () => void }) {
  return (
    <>
      <li className="fala fala-minha">
        <span className="so-leitor">Você disse:</span>
        {s.anexo && <Anexado nome={s.anexo.nome} />}
        {s.texto !== '' && <p className="fala-texto">{s.texto}</p>}
        {s.erro !== null && (
          <div className="fala-erro" role="alert">
            <p>Não foi enviada. {s.erro}</p>
            <Fila>
              <Botao pequeno icone={RotateCcw} onClick={aoTentar}>
                Mandar de novo
              </Botao>
              <Botao pequeno jeito="discreto" onClick={aoDesistir}>
                Apagar
              </Botao>
            </Fila>
          </div>
        )}
      </li>
      {s.erro === null && (
        <li className="fala" role="status">
          <p className="pensando">
            <span className="so-leitor">O assistente está respondendo</span>
            <i />
            <i />
            <i />
          </p>
        </li>
      )}
    </>
  );
}

function Resumo({ de: s }: { de: Simulacao }) {
  const texto = useDinheiro();
  const r = RESPOSTA[s.veredito];
  return (
    <section className="proposta" aria-label="Resultado da simulação">
      <Fila entre>
        <b>{s.compra.descricao ?? 'Esta compra'}</b>
        <Etiqueta tom={r.tom} icone={r.icone}>
          {r.titulo}
        </Etiqueta>
      </Fila>
      <Somas>
        <Soma rotulo={s.compra.parcelas > 1 ? `Primeira de ${s.compra.parcelas} parcelas, em ${dataCurta(s.primeiraParcela.data, s.hoje)}` : `Sai do bolso em ${dataCurta(s.primeiraParcela.data, s.hoje)}`}>{texto(s.primeiraParcela.valor)}</Soma>
        <Soma rotulo="Pode gastar por dia hoje">{texto(s.porDia.antes)}</Soma>
        <Soma rotulo="Por dia depois da compra">{texto(s.porDia.depois)}</Soma>
      </Somas>
      <Botao
        icone={NotebookPen}
        pequeno
        onClick={() =>
          abrirAnotar({
            tipo: 'despesa',
            valor: s.compra.valor,
            descricao: s.compra.descricao ?? '',
            parcelas: s.compra.parcelas,
            onde: s.compra.cartaoId ? { tipo: 'cartao', id: s.compra.cartaoId } : s.compra.contaId ? { tipo: 'conta', id: s.compra.contaId } : null,
          })
        }
      >
        Comprei: anotar agora
      </Botao>
    </section>
  );
}
