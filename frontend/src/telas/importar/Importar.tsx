import { CircleCheck, FileUp, Undo2 } from 'lucide-react';
import { useReducer, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros } from '../../api/consultas.ts';
import { deOnde, useReferencias } from '../../api/referencias.ts';
import { MAXIMO_DE_LINHAS, type RespostaDaRota } from '../../contrato/index.ts';
import { type Leitura, type LinhaLida, comprasNegativas, inverter } from '../../leitura/index.ts';
import { avisarErro } from '../../ui/Avisos.tsx';
import { Botao, BotaoLink } from '../../ui/Botao.tsx';
import { useDinheiro } from '../../ui/Dinheiro.tsx';
import { Ladrilho } from '../../ui/Icone.tsx';
import { Cartao, Fila, Pagina, Pilha, Soma, Somas } from '../../ui/Pecas.tsx';
import { type Mes, dataInteira } from '../../util/datas.ts';
import { novoId } from '../../util/ids.ts';
import { plural } from '../../util/texto.ts';
import { Conferir } from './Conferir.tsx';
import { type ArquivoLido, Escolher, desfazerImportacao } from './Escolher.tsx';
import { type Destino, Onde } from './Onde.tsx';
import { comecarRevisao, paraEnviar, revisar } from './revisao.ts';
import './importar.css';

type Feita = RespostaDaRota<'importar'>['importacao'];
type Passo = 'escolher' | 'onde' | 'conferir' | 'pronto';
const TITULOS: Record<Passo, string> = { escolher: 'Importar extrato', onde: 'De onde é o arquivo', conferir: 'Conferir', pronto: 'Pronto' };

/** Traz o extrato ou a fatura do banco. Cada passo tem endereço, então o voltar do celular funciona. */
export default function Importar() {
  const [busca, setBusca] = useSearchParams();
  const [arquivo, setArquivo] = useState<ArquivoLido | null>(null);
  const [destino, setDestino] = useState<Destino | null>(null);
  const [trocado, setTrocado] = useState(false);
  const [linhas, mudar] = useReducer(revisar, []);
  const [id, setId] = useState(novoId);
  const [ocupado, setOcupado] = useState<'analisar' | 'importar' | null>(null);
  const [feita, setFeita] = useState<Feita | null>(null);
  const pedido = busca.get('passo');
  const passo: Passo = pedido === 'pronto' && feita ? 'pronto' : pedido === 'conferir' && arquivo && destino && linhas.length > 0 ? 'conferir' : pedido === 'onde' && arquivo ? 'onde' : 'escolher';
  const ir = (p: Passo, trocar = false) => setBusca(p === 'escolher' ? {} : { passo: p }, { replace: trocar });

  const abrir = (a: ArquivoLido) => {
    setArquivo(a);
    setDestino(null);
    setTrocado(false);
    setId(novoId());
    ir('onde');
  };
  const analisar = async (d: Destino, inverterTudo: boolean) => {
    if (!arquivo) return;
    setOcupado('analisar');
    try {
      const lidas = preparar(arquivo.leitura, d, inverterTudo);
      const analise = await pedir('analisarArquivo', { corpo: { destino: paraApi(d), linhas: lidas } });
      setDestino(d);
      setTrocado(inverterTudo);
      mudar({ fazer: 'recomecar', linhas: comecarRevisao(analise, lidas) });
      ir('conferir', passo === 'conferir');
    } catch (erro) {
      avisarErro(erro);
    } finally {
      setOcupado(null);
    }
  };
  const importar = async () => {
    if (!arquivo || !destino) return;
    setOcupado('importar');
    try {
      const { importacao } = await pedir('importar', { corpo: { id, nomeDoArquivo: arquivo.nome.trim().slice(-120) || 'arquivo', formato: arquivo.leitura.formato, destino: paraApi(destino), linhas: paraEnviar(linhas) } });
      atualizarNumeros();
      setFeita(importacao);
      setArquivo(null);
      ir('pronto', true);
    } catch (erro) {
      avisarErro(erro);
    } finally {
      setOcupado(null);
    }
  };
  return (
    <Pagina titulo={TITULOS[passo]} className="importar" {...(passo === 'onde' ? { voltar: '/importar' } : passo === 'conferir' ? { voltar: '/importar?passo=onde' } : {})}>
      {passo === 'escolher' && <Escolher aoLer={abrir} />}
      {passo === 'onde' && arquivo && <Onde arquivo={arquivo} comeco={destino} ocupado={ocupado === 'analisar'} aoLer={(leitura) => setArquivo({ ...arquivo, leitura })} aoSeguir={(d) => void analisar(d, false)} />}
      {passo === 'conferir' && arquivo && destino && (
        <Conferir
          linhas={linhas}
          mudar={mudar}
          totais={arquivo.leitura.totais}
          ehFatura={destino.onde.tipo === 'cartao' && destino.fatura !== null}
          importando={ocupado === 'importar'}
          analisando={ocupado === 'analisar'}
          aoTrocarSinais={() => void analisar(destino, !trocado)}
          aoImportar={() => void importar()}
        />
      )}
      {passo === 'pronto' && feita && <Pronto de={feita} fatura={destino?.fatura ?? null} aoOutro={() => ir('escolher')} />}
    </Pagina>
  );
}

const paraApi = (d: Destino) => ({ ...deOnde(d.onde), ...(d.fatura ? { faturaRef: d.fatura } : {}) });

/** Deixa o gasto negativo e, num arquivo enorme, fica com as linhas mais novas. */
function preparar(l: Leitura, d: Destino, inverterTudo: boolean): LinhaLida[] {
  const certas = d.onde.tipo === 'cartao' ? comprasNegativas(l.linhas) : d.tudoSaiu ? inverter(l.linhas) : l.linhas;
  const linhas = inverterTudo ? inverter(certas) : certas;
  if (linhas.length <= MAXIMO_DE_LINHAS) return linhas;
  const corte = linhas.map((x) => x.data).sort().at(-MAXIMO_DE_LINHAS) ?? '';
  return linhas.filter((x) => x.data >= corte).slice(0, MAXIMO_DE_LINHAS);
}

function Pronto({ de: i, fatura, aoOutro }: { de: Feita; fatura: Mes | null; aoOutro: () => void }) {
  const refs = useReferencias();
  const texto = useDinheiro();
  const ir = useNavigate();
  const desfazer = async () => {
    if (await desfazerImportacao(i)) void ir('/importar', { replace: true });
  };
  return (
    <Pilha folga={5}>
      <Cartao>
        <div className="arquivo">
          <Ladrilho de={CircleCheck} tom="bom" />
          <div>
            <b>{plural(i.quantidade, 'lançamento importado', 'lançamentos importados')}</b>
            <p className="texto-suave">{i.nomeDoArquivo}</p>
          </div>
        </div>
        <Somas>
          <Soma rotulo={i.cartaoId ? 'Cartão' : 'Conta'}>{refs.nomeDe(i)}</Soma>
          <Soma rotulo="Período">{i.de === i.ate ? dataInteira(i.de) : `${dataInteira(i.de)} a ${dataInteira(i.ate)}`}</Soma>
          <Soma rotulo="Gastos">{texto(i.saidas)}</Soma>
          <Soma rotulo="Entradas">{texto(i.entradas)}</Soma>
        </Somas>
      </Cartao>
      <Fila>
        <BotaoLink to={i.cartaoId ? `/cartoes/${i.cartaoId}${fatura ? `/${fatura}` : ''}` : `/contas/${i.contaId ?? ''}`} jeito="principal">
          Ver onde ficou
        </BotaoLink>
        <Botao icone={FileUp} onClick={aoOutro}>
          Importar outro
        </Botao>
        <Botao jeito="discreto" icone={Undo2} onClick={() => void desfazer()}>
          Desfazer
        </Botao>
      </Fila>
    </Pilha>
  );
}
