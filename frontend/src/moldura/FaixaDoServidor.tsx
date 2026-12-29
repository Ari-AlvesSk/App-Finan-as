import { CloudOff, DatabaseZap, type LucideIcon, Unplug, WifiOff } from 'lucide-react';
import { type FaseDoServidor, acordar, useServidor } from '../api/servidor.ts';
import { useDeAntes } from '../api/telasGuardadas.ts';
import { Andando, MarcaViva, fraseDaEspera, useEsperando, useTemPainel } from '../ui/Acordando.tsx';
import { Icone } from '../ui/Icone.tsx';
import { momento } from '../util/datas.ts';
import './faixa.css';

const TEXTOS: Partial<Record<FaseDoServidor, { icone?: LucideIcon; titulo: string; texto: string }>> = {
  acordando: { titulo: 'Acordando o servidor', texto: '' },
  sem_internet: { icone: WifiOff, titulo: 'Você está sem internet', texto: 'Quando a conexão voltar, eu atualizo sozinho.' },
  banco_fora: { icone: DatabaseZap, titulo: 'O servidor não alcança o banco de dados', texto: 'Continuo tentando sozinho.' },
  fora_do_ar: { icone: CloudOff, titulo: 'O servidor não está respondendo', texto: 'Continuo tentando sozinho. Se demorar muito, volte daqui a pouco.' },
  sem_endereco: { icone: Unplug, titulo: 'Este site ainda não foi ligado ao servidor', texto: 'Quem publicou precisa colocar o endereço da API no arquivo config.json.' },
};

/** Conta com calma o que está acontecendo quando o servidor não responde na hora. */
export function FaixaDoServidor() {
  const { fase, ajuda } = useServidor();
  const passou = useEsperando();
  const deAntes = useDeAntes();
  const temPainel = useTemPainel();
  const texto = TEXTOS[fase];
  const acordando = fase === 'acordando';
  // A tela já explica a espera por inteiro: aqui seria repetir.
  if (!texto || (temPainel && (acordando || fase === 'fora_do_ar'))) return null;
  return (
    <div className="faixa-lugar">
      <div className="faixa" role="status">
        {texto.icone ? <Icone de={texto.icone} /> : <MarcaViva pequena />}
        <p>
          <b>{texto.titulo}</b>
          <span>
            {acordando ? fraseDaEspera(passou) : fase === 'banco_fora' && ajuda ? ajuda : texto.texto}
            {deAntes !== null && ` Por enquanto, os números são de ${momento(new Date(deAntes).toISOString())}.`}
          </span>
        </p>
        {acordando && (
          <span className="numero faixa-tempo" aria-hidden="true">
            {passou} s
          </span>
        )}
        {fase === 'sem_internet' && (
          <button type="button" className="faixa-botao" onClick={() => void acordar()}>
            Tentar
          </button>
        )}
        {acordando && <Andando passou={passou} />}
      </div>
    </div>
  );
}
