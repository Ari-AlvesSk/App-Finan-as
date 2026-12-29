import { Settings } from 'lucide-react';
import { useState } from 'react';
import { TEMAS, mudarPerfil, usePessoa } from '../api/pessoa.ts';
import { avisarErro } from '../ui/Avisos.tsx';
import { BotaoLink } from '../ui/Botao.tsx';
import { Chips } from '../ui/Campos.tsx';
import { EscolhaDaCor } from '../ui/EscolhaDaCor.tsx';
import { Folha } from '../ui/Folha.tsx';
import { Pilha } from '../ui/Pecas.tsx';
import { BotaoDeSair } from './BotaoDeSair.tsx';

/** Inicial da pessoa. Abre o tema, a cor e o botão de sair. */
export function Avatar({ comNome }: { comNome?: string }) {
  const pessoa = usePessoa();
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button type="button" className={comNome ? 'avatar-linha' : 'avatar-botao'} aria-label={comNome ? undefined : 'Sua conta'} aria-haspopup="dialog" onClick={() => setAberto(true)}>
        <span className="avatar" aria-hidden="true">
          {pessoa.nome.charAt(0).toUpperCase()}
        </span>
        {comNome && (
          <span className="avatar-nome">
            <b>{comNome}</b>
            <small>{pessoa.email}</small>
          </span>
        )}
      </button>
      <Folha aberta={aberto} aoFechar={() => setAberto(false)} titulo={pessoa.nome} largura="pequena">
        <Pilha folga={5}>
          <p className="texto-suave texto-quebra">{pessoa.email}</p>
          <Chips rotulo="Tema" opcoes={TEMAS} valor={pessoa.tema} aoMudar={(tema) => void mudarPerfil({ tema }).catch(avisarErro)} />
          <EscolhaDaCor />
          <BotaoLink to="/configuracoes" icone={Settings} largo onClick={() => setAberto(false)}>
            Configurações
          </BotaoLink>
          <BotaoDeSair />
        </Pilha>
      </Folha>
    </>
  );
}
