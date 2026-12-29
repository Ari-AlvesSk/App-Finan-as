import { ArrowUp, FileText, Mic, Paperclip, Square, X } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { ArquivoRecusado } from '../../leitura/recusas.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { BotaoDeIcone } from '../../ui/Botao.tsx';
import { Icone } from '../../ui/Icone.tsx';
import { temVoz, useVoz } from '../../util/voz.ts';
import { ACEITA, prepararAnexo } from './anexo.ts';
import type { Anexo } from './conversa.ts';

/** Campo solto embaixo da conversa: escrever, falar e, com a IA ligada, mandar foto ou PDF. */
export function Escrever({ comAnexo, ocupado, aoEnviar }: { comAnexo: boolean; /** Esperando a resposta da anterior. */ ocupado: boolean; aoEnviar: (texto: string, anexo: Anexo | null) => boolean }) {
  const [texto, setTexto] = useState('');
  const [anexo, setAnexo] = useState<Anexo | null>(null);
  const [lendo, setLendo] = useState(false);
  const caixa = useRef<HTMLTextAreaElement>(null);
  const arquivo = useRef<HTMLInputElement>(null);

  const mandar = (t: string) => {
    if (!aoEnviar(t, anexo)) return;
    setTexto('');
    setAnexo(null);
  };
  const voz = useVoz((falado, final) => {
    setTexto(falado);
    // Pode ir direto: nada é salvo sem a pessoa confirmar o cartão.
    if (final && falado) mandar(falado);
  });
  useEffect(() => {
    if (voz.erro) avisar(voz.erro, { tipo: 'erro' });
  }, [voz.erro]);

  // O campo cresce com o texto, até cinco linhas.
  useEffect(() => {
    const c = caixa.current;
    if (!c) return;
    c.style.height = 'auto';
    c.style.height = `${c.scrollHeight}px`;
  }, [texto]);

  const escolher = async (f: File | undefined) => {
    if (!f) return;
    setLendo(true);
    try {
      setAnexo(await prepararAnexo(f));
      caixa.current?.focus();
    } catch (erro) {
      avisar(erro instanceof ArquivoRecusado ? erro.message : 'Não consegui abrir este arquivo.', { tipo: 'erro' });
    } finally {
      setLendo(false);
    }
  };
  const nada = texto.trim() === '' && !anexo;
  return (
    <form
      className="escrever vidro vidro-denso vidro-parado"
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        mandar(texto);
      }}
    >
      {anexo && (
        <p className="escrever-anexo">
          <Icone de={FileText} tamanho="pequeno" />
          <span>{anexo.nome}</span>
          <BotaoDeIcone icone={X} rotulo="Tirar arquivo" tamanho="pequeno" onClick={() => setAnexo(null)} />
        </p>
      )}
      <div className="escrever-linha">
        {comAnexo && (
          <>
            <input ref={arquivo} type="file" accept={ACEITA} hidden onChange={(e) => (void escolher(e.target.files?.[0]), (e.target.value = ''))} />
            <BotaoDeIcone icone={Paperclip} rotulo="Mandar foto ou PDF" disabled={lendo} onClick={() => arquivo.current?.click()} />
          </>
        )}
        <textarea
          ref={caixa}
          rows={1}
          maxLength={1000}
          aria-label="Mensagem para o assistente"
          placeholder={voz.ouvindo ? 'Ouvindo...' : 'Gastei 50 no mercado'}
          enterKeyHint="send"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            mandar(texto);
          }}
        />
        {temVoz() && (nada || voz.ouvindo) ? (
          <BotaoDeIcone icone={voz.ouvindo ? Square : Mic} rotulo={voz.ouvindo ? 'Parar de ouvir' : 'Falar'} aria-pressed={voz.ouvindo} disabled={ocupado && !voz.ouvindo} onClick={voz.alternar} />
        ) : (
          <BotaoDeIcone type="submit" icone={ArrowUp} rotulo="Enviar" className="vidro-cor" disabled={nada || ocupado || lendo} />
        )}
      </div>
    </form>
  );
}
