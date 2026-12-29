import { CircleHelp, Mic, Square } from 'lucide-react';
import { useEffect, useState } from 'react';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros } from '../../api/consultas.ts';
import { ErroDeConexao, mensagemDoErro } from '../../api/erros.ts';
import { gravarProposta } from '../../api/propostas.ts';
import { paraOnde } from '../../api/referencias.ts';
import type { DadosDaProposta, Proposta } from '../../contrato/index.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeObservacao } from '../../ui/Campos.tsx';
import { Fila, Pilha, Recado } from '../../ui/Pecas.tsx';
import { plural } from '../../util/texto.ts';
import { temVoz, useVoz } from '../../util/voz.ts';
import { CartaoDaProposta } from './CartaoDaProposta.tsx';
import { type Rascunho, abrirAnotar, fecharAnotar } from './abrir.ts';

const EXEMPLOS = ['50 mercado', 'uber 24,90 ontem', 'tênis 300 em 3x no cartão', 'recebi 3 mil de salário'];

interface Lida {
  proposta: Proposta;
  dados: DadosDaProposta;
  pendente: boolean;
}

/** O que dá para levar para o formulário quando a pessoa quer corrigir. */
export function paraRascunho(d: DadosDaProposta): Partial<Rascunho> | null {
  if (d.tipo === 'lancamento') {
    return {
      tipo: d.natureza,
      valor: d.valor,
      descricao: d.descricao,
      data: d.data,
      onde: paraOnde(d),
      categoriaId: d.categoriaId,
      parcelas: d.parcelas?.quantidade ?? 1,
      aPartirDa: d.parcelas?.aPartirDa ?? 1,
      estorno: d.estorno,
      pago: d.cartaoId ? null : d.pago,
    };
  }
  if (d.tipo === 'transferencia') return { tipo: 'transferencia', valor: d.valor, data: d.data, onde: d.deContaId ? { tipo: 'conta', id: d.deContaId } : null, para: d.paraContaId };
  return null;
}

/** Anotar escrevendo ou falando do jeito que se fala. Mostra o que entendeu antes de salvar. */
export function Frase({ texto, aoMudar, aoCorrigir }: { texto: string; aoMudar: (t: string) => void; aoCorrigir: (r: Partial<Rascunho>) => void }) {
  const [lidas, setLidas] = useState<Lida[] | null>(null);
  const [recado, setRecado] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<'lendo' | 'salvando' | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  const ler = async (frase = texto) => {
    if (frase.trim() === '' || ocupado) return;
    setOcupado('lendo');
    setErro(null);
    try {
      const r = await pedir('lerFrase', { corpo: { texto: frase } });
      setLidas(r.propostas.map((proposta) => ({ proposta, dados: proposta.dados, pendente: proposta.pendencia !== null })));
      setRecado(r.propostas.some((p) => p.pendencia) ? null : r.mensagem);
    } catch (e) {
      setErro(e instanceof ErroDeConexao ? 'Sem conexão eu não consigo entender a frase. Toque no lápis e preencha os campos: a anotação fica guardada e vai depois.' : mensagemDoErro(e));
    } finally {
      setOcupado(null);
    }
  };
  const voz = useVoz((falado, final) => {
    mudar(falado);
    if (final && falado) void ler(falado);
  });
  // Mudou o texto: o que foi entendido antes não vale mais.
  const mudar = (t: string) => {
    aoMudar(t);
    setLidas(null);
    setRecado(null);
    setErro(null);
  };
  const falta = lidas?.some((l) => l.pendente) ?? false;

  const salvar = async () => {
    if (!lidas || falta || ocupado) return;
    setOcupado('salvando');
    setErro(null);
    // Uma por vez: se uma falhar, as que já entraram saem da lista e não são mandadas de novo.
    let salvas = 0;
    try {
      for (const l of lidas) {
        await gravarProposta(l.proposta.id, l.dados);
        salvas++;
      }
      fecharAnotar();
      avisar(salvas === 1 ? `Salvo. ${lidas[0]?.proposta.titulo ?? ''}` : `${plural(salvas, 'anotação salva', 'anotações salvas')}.`, { acoes: [{ rotulo: 'Anotar outro', fazer: () => abrirAnotar({}, true) }] });
    } catch (e) {
      setLidas(lidas.slice(salvas));
      setErro(`${salvas > 0 ? `${plural(salvas, 'já foi salva', 'já foram salvas')}. A próxima não: ` : ''}${mensagemDoErro(e)}`);
    } finally {
      if (salvas > 0) atualizarNumeros();
      setOcupado(null);
    }
  };

  useEffect(() => {
    document.querySelector<HTMLElement>('.frase textarea')?.focus();
  }, []);
  return (
    <form
      className="formulario frase"
      onSubmit={(e) => {
        e.preventDefault();
        void (lidas && lidas.length > 0 ? salvar() : ler());
      }}
    >
      <CampoDeObservacao
        rotulo="Escreva como se estivesse contando para alguém"
        placeholder="gastei 50 no mercado no cartão"
        rows={2}
        maxLength={300}
        enterKeyHint="go"
        valor={texto}
        aoMudar={mudar}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
          e.preventDefault();
          e.currentTarget.form?.requestSubmit();
        }}
      />
      {temVoz() && (
        <Botao icone={voz.ouvindo ? Square : Mic} jeito={voz.ouvindo ? 'perigo' : 'secundario'} aria-pressed={voz.ouvindo} onClick={voz.alternar}>
          {voz.ouvindo ? 'Ouvindo. Toque para parar' : 'Falar'}
        </Botao>
      )}
      {voz.erro && <Recado tom="atencao">{voz.erro}</Recado>}

      {texto.trim() === '' && !voz.ouvindo && (
        <div>
          <p className="campo-rotulo">Exemplos</p>
          <Fila>
            {EXEMPLOS.map((e) => (
              <Botao key={e} pequeno onClick={() => mudar(e)}>
                {e}
              </Botao>
            ))}
          </Fila>
        </div>
      )}

      <div aria-live="polite">
        <Pilha folga={3}>
          {recado && (
            <Recado tom={lidas?.length ? 'info' : 'atencao'} icone={CircleHelp}>
              {recado}
            </Recado>
          )}
          {lidas?.map((l, i) => {
            const rascunho = paraRascunho(l.dados);
            return (
              <CartaoDaProposta key={l.proposta.id} proposta={l.proposta} dados={l.dados} pendente={l.pendente} aoEscolher={(dados) => setLidas(lidas.map((x, j) => (j === i ? { ...x, dados, pendente: false } : x)))}>
                <Fila>
                  {rascunho && lidas.length === 1 && (
                    <Botao pequeno onClick={() => aoCorrigir(rascunho)}>
                      Corrigir
                    </Botao>
                  )}
                  {lidas.length > 1 && (
                    <Botao pequeno onClick={() => setLidas(lidas.filter((_, j) => j !== i))}>
                      Tirar este
                    </Botao>
                  )}
                </Fila>
              </CartaoDaProposta>
            );
          })}
        </Pilha>
      </div>
      <div role="alert">{erro && <Recado tom="ruim">{erro}</Recado>}</div>
      {lidas && lidas.length > 0 ? (
        <Botao type="submit" jeito="principal" largo ocupado={ocupado === 'salvando'} disabled={falta}>
          {falta ? 'Responda à pergunta para salvar' : lidas.length === 1 ? 'Salvar' : `Salvar ${lidas.length} anotações`}
        </Botao>
      ) : (
        <Botao type="submit" jeito="principal" largo ocupado={ocupado === 'lendo'} disabled={texto.trim() === ''}>
          Ver o que entendi
        </Botao>
      )}
    </form>
  );
}
