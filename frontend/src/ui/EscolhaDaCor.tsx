import { aplicarTema, useTema } from '../api/pessoa.ts';
import { apagar, guardar, ler } from '../util/guardar.ts';
import { criarLoja, useLoja } from '../util/loja.ts';
import { Chips } from './Campos.tsx';

/**
 * A cor do app: Vermelho ou Dark. Fica só neste aparelho, e public/tema.js lê a mesma chave antes
 * de a tela aparecer.
 *
 * Para voltar a ter uma cor só: apague este arquivo e as duas linhas de cada tela que usa
 * <EscolhaDaCor /> (Configuracoes.tsx e Avatar.tsx), e a linha da cor em public/tema.js.
 */
const CHAVE = 'gastos.cor';
const CORES = [
  { valor: 'vermelho', rotulo: 'Vermelho', icone: <i className="amostra amostra-vermelho" /> },
  { valor: 'grafite', rotulo: 'Dark', icone: <i className="amostra amostra-grafite" /> },
] as const;
type CorDoApp = (typeof CORES)[number]['valor'];

const loja = criarLoja<CorDoApp>(typeof window !== 'undefined' && ler(CHAVE) === 'grafite' ? 'grafite' : 'vermelho');

export function EscolhaDaCor() {
  const cor = useLoja(loja);
  const tema = useTema();
  const mudar = (nova: CorDoApp) => {
    loja.mudar(nova);
    // O vermelho é o padrão do app: não precisa ficar escrito em lugar nenhum.
    if (nova === 'vermelho') {
      apagar(CHAVE);
      delete document.documentElement.dataset['cor'];
    } else {
      guardar(CHAVE, nova);
      document.documentElement.dataset['cor'] = nova;
    }
    // A barra do navegador acompanha o fundo novo.
    aplicarTema(tema);
  };
  return <Chips rotulo="Cor" opcoes={CORES} valor={cor} aoMudar={mudar} dica="Vale só neste aparelho." />;
}
