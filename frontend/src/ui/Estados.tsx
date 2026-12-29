import type { UseQueryResult } from '@tanstack/react-query';
import { CloudOff, type LucideIcon, RotateCw, TriangleAlert, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { mensagemDoErro } from '../api/erros.ts';
import { useServidor } from '../api/servidor.ts';
import { Acordando, useSerPainel } from './Acordando.tsx';
import { Botao } from './Botao.tsx';
import { Icone } from './Icone.tsx';

/** Nada aqui ainda, com o próximo passo. */
export function Vazio({ icone, titulo, children, acao }: { icone?: LucideIcon; titulo: string; children?: ReactNode; acao?: ReactNode }) {
  return (
    <div className="vazio">
      {icone && (
        <span className="vazio-icone">
          <Icone de={icone} tamanho="grande" />
        </span>
      )}
      <b>{titulo}</b>
      {children && <div>{children}</div>}
      {acao && <div className="vazio-acao">{acao}</div>}
    </div>
  );
}

export function Falhou({ erro, tentar, ocupado }: { erro: unknown; tentar: () => void; ocupado?: boolean }) {
  return (
    <div role="alert">
      <Vazio icone={TriangleAlert} titulo="Não deu para abrir" acao={<Botao icone={RotateCw} onClick={tentar} ocupado={ocupado ?? false}>Tentar de novo</Botao>}>
        {mensagemDoErro(erro)}
      </Vazio>
    </div>
  );
}

/** Tiras cinzas no lugar do conteúdo enquanto ele não chega. */
export function Esqueleto({ linhas = 4, alto = false }: { linhas?: number; alto?: boolean }) {
  return (
    <div className="esqueleto" aria-hidden="true">
      {alto && <span className="esqueleto-alto" />}
      {Array.from({ length: linhas }, (_, i) => (
        <span key={i} className="esqueleto-linha" />
      ))}
    </div>
  );
}

/**
 * Mostra o que uma consulta trouxe e cuida do resto: carregando, sem internet, servidor acordando e
 * erro com "tentar de novo".
 */
export function Espera<T>({ de: consulta, esqueleto, children }: { de: UseQueryResult<T>; esqueleto?: ReactNode; children: (dados: T) => ReactNode }) {
  if (consulta.data !== undefined) return <>{children(consulta.data)}</>;
  if (consulta.isError) return <Falhou erro={consulta.error} tentar={() => void consulta.refetch()} ocupado={consulta.isFetching} />;
  return <Carregando esqueleto={esqueleto} />;
}

function SemResposta() {
  useSerPainel();
  return (
    <div role="status">
      <Vazio icone={CloudOff} titulo="O servidor não está respondendo">
        Continuo tentando sozinho. Se demorar muito, volte daqui a pouco: seus dados estão guardados.
      </Vazio>
    </div>
  );
}

/** Os blocos de sempre ou, se falta internet ou o servidor não responde, o recado que explica a espera. */
export function Carregando({ esqueleto }: { esqueleto?: ReactNode }) {
  const { fase } = useServidor();
  if (fase === 'sem_internet') {
    return (
      <Vazio icone={WifiOff} titulo="Você está sem internet">
        Assim que a conexão voltar, esta tela aparece sozinha.
      </Vazio>
    );
  }
  if (fase === 'fora_do_ar' || fase === 'banco_fora') return <SemResposta />;
  if (fase === 'acordando') return <Acordando />;
  return (
    <div aria-busy="true">
      <span className="so-leitor" role="status">
        Carregando
      </span>
      {esqueleto ?? <Esqueleto />}
    </div>
  );
}
