import { ArrowRight, CreditCard, FileCheck, Wallet } from 'lucide-react';
import { useId, useState } from 'react';
import { useHoje } from '../../api/pessoa.ts';
import { type Onde as OndeFoi, type Referencias, useReferencias } from '../../api/referencias.ts';
import { periodo } from '../../leitura/extratoEmPdf.ts';
import { type Colunas, type Leitura, faturasPerto, mesMaisNovo, trocarColunas } from '../../leitura/index.ts';
import { Botao } from '../../ui/Botao.tsx';
import { Segmentos, Seletor } from '../../ui/Campos.tsx';
import { ChipsDeOnde } from '../../ui/Escolhas.tsx';
import { Ladrilho } from '../../ui/Icone.tsx';
import { Abrir, Cartao, Fila, Pilha, Recado } from '../../ui/Pecas.tsx';
import { type Mes, mesPorExtenso } from '../../util/datas.ts';
import { faturaDaCompra } from '../../util/faturas.ts';
import { comMaiuscula, plural } from '../../util/texto.ts';
import { cicloDoCartao } from '../anotar/pecas.tsx';
import { FolhaDoCartao } from '../cartoes/FolhaDoCartao.tsx';
import { FolhaDaConta } from '../contas/FolhaDaConta.tsx';
import type { ArquivoLido } from './Escolher.tsx';

export interface Destino {
  onde: OndeFoi;
  /** null: cada compra vai para a fatura da data dela. */
  fatura: Mes | null;
  /** Extrato em que nenhum valor tem sinal de menos: a pessoa diz o que são. */
  tudoSaiu: boolean;
}

/** A conta ou o cartão do banco que está escrito no arquivo, se só existir um. */
export function adivinharOnde(l: Pick<Leitura, 'banco' | 'cartao'>, refs: Referencias): OndeFoi | null {
  const contas = l.cartao === true ? [] : refs.contas.filter((c) => !c.arquivada);
  const cartoes = l.cartao === false ? [] : refs.cartoes.filter((c) => !c.arquivado && c.titularId === null);
  const todas = [...contas.map((c) => ({ ...c, tipo: 'conta' as const })), ...cartoes.map((c) => ({ ...c, tipo: 'cartao' as const }))];
  const doBanco = l.banco ? todas.filter((x) => x.instituicao === l.banco) : todas;
  const [unica] = doBanco;
  return doBanco.length === 1 && unica ? { tipo: unica.tipo, id: unica.id } : null;
}

/** Segundo passo: dizer de onde é o arquivo. */
export function Onde({ arquivo, comeco, ocupado, aoLer, aoSeguir }: { arquivo: ArquivoLido; comeco: Destino | null; ocupado: boolean; /** Leu de novo, com outras colunas. */ aoLer: (l: Leitura) => void; aoSeguir: (d: Destino) => void }) {
  const refs = useReferencias();
  const hoje = useHoje();
  const { leitura } = arquivo;
  const [escolhido, setEscolhido] = useState<OndeFoi | null>(comeco?.onde ?? null);
  const [fatura, setFatura] = useState<Mes | null>(comeco ? comeco.fatura : leitura.fatura);
  const [tudoSaiu, setTudoSaiu] = useState(comeco?.tudoSaiu ?? true);
  const [criando, setCriando] = useState<'conta' | 'cartao' | null>(null);
  const [faltou, setFaltou] = useState(false);
  const onde = escolhido ?? adivinharOnde(leitura, refs);
  const cartao = onde?.tipo === 'cartao' ? refs.cartao(onde.id) : undefined;
  const { linhas } = leitura;
  const semSinal = linhas.length > 0 && !linhas.some((l) => l.valor < 0);
  const trocado = onde !== null && leitura.cartao !== null && leitura.cartao !== (onde.tipo === 'cartao');
  const provavel = cartao && linhas.length > 0 ? faturaDaCompra(`${mesMaisNovo(linhas)}-01`, cicloDoCartao(refs, cartao)) : null;
  const meses = provavel ? [...new Set([...faturasPerto(fatura ?? provavel), ...faturasPerto(provavel)])].sort() : [];

  return (
    <Pilha folga={5}>
      <Cartao>
        <div className="arquivo">
          <Ladrilho de={FileCheck} tom={linhas.length > 0 ? 'bom' : 'atencao'} />
          <div>
            <b>{arquivo.nome}</b>
            <p className="texto-suave">{linhas.length > 0 ? `${plural(linhas.length, 'linha', 'linhas')}, de ${periodo(linhas).replace(' a ', ' até ')}` : 'Não descobri sozinho o que é cada coluna.'}</p>
          </div>
        </div>
      </Cartao>

      {leitura.tabela &&
        (linhas.length === 0 ? (
          <Cartao titulo="O que é cada coluna?">
            <EscolherColunas de={leitura} aoMudar={(c) => aoLer(trocarColunas(leitura, c, hoje))} />
          </Cartao>
        ) : (
          <Abrir rotulo="As colunas estão trocadas?">
            <EscolherColunas de={leitura} aoMudar={(c) => aoLer(trocarColunas(leitura, c, hoje))} />
          </Abrir>
        ))}
      {leitura.tabela?.colunas && linhas.length === 0 && <Recado tom="atencao">Com estas colunas não achei nenhuma linha com data e valor. Confira o que você escolheu.</Recado>}
      {leitura.puladas.length > 0 && (
        <Abrir rotulo={leitura.puladas.length === 1 ? '1 linha ficou de fora' : `${leitura.puladas.length.toLocaleString('pt-BR')} linhas ficaram de fora`}>
          <p className="texto-suave">Não achei a data ou o valor nelas. Se alguma for um gasto, anote à mão.</p>
          <ul className="puladas">
            {leitura.puladas.slice(0, 30).map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </Abrir>
      )}

      {linhas.length > 0 && (
        <>
          {refs.contas.length + refs.cartoes.length > 0 && <ChipsDeOnde key={onde?.id} rotulo="De onde é este arquivo?" valor={onde} aoMudar={setEscolhido} erro={faltou && !onde ? 'Escolha a conta ou o cartão.' : undefined} />}
          <Fila>
            <Botao pequeno icone={Wallet} onClick={() => setCriando('conta')}>
              Nova conta
            </Botao>
            <Botao pequeno icone={CreditCard} onClick={() => setCriando('cartao')}>
              Novo cartão
            </Botao>
          </Fila>
          {trocado && <Recado tom="atencao">{leitura.cartao ? 'Este arquivo parece ser a fatura de um cartão. Se for, escolha o cartão: numa conta as compras seriam descontadas do saldo na hora.' : 'Este arquivo parece ser o extrato de uma conta, e não a fatura de um cartão.'}</Recado>}
          {cartao && (
            <Seletor
              rotulo="Fatura"
              valor={fatura ?? ''}
              vazio="Cada compra na fatura da data dela"
              opcoes={meses.map((m) => ({ valor: m, rotulo: `Tudo na de ${mesPorExtenso(m)}` }))}
              aoMudar={(v) => setFatura(v || null)}
              dica={fatura ? `${comMaiuscula(mesPorExtenso(fatura))} é o mês em que ela vence.` : 'Se o arquivo é de uma fatura só, escolha o mês em que ela vence.'}
            />
          )}
          {onde?.tipo === 'conta' && semSinal && (
            <Pilha folga={2}>
              <p>Nenhum valor deste arquivo tem sinal de menos. O que eles são?</p>
              <Segmentos
                rotulo="O que são os valores"
                opcoes={[
                  { valor: 'saiu', rotulo: 'Gastos' },
                  { valor: 'entrou', rotulo: 'Entradas' },
                ]}
                valor={tudoSaiu ? 'saiu' : 'entrou'}
                aoMudar={(v) => setTudoSaiu(v === 'saiu')}
              />
            </Pilha>
          )}
          <Botao jeito="principal" largo icone={ArrowRight} ocupado={ocupado} onClick={() => (onde ? aoSeguir({ onde, fatura: cartao ? fatura : null, tudoSaiu: semSinal && tudoSaiu }) : setFaltou(true))}>
            Conferir as linhas
          </Botao>
        </>
      )}
      {criando === 'conta' && <FolhaDaConta bancoInicial={leitura.banco} aoFechar={() => setCriando(null)} aoCriar={(id) => setEscolhido({ tipo: 'conta', id })} />}
      {criando === 'cartao' && <FolhaDoCartao bancoInicial={leitura.banco} aoFechar={() => setCriando(null)} aoCriar={(id) => setEscolhido({ tipo: 'cartao', id })} />}
    </Pilha>
  );
}

const VAZIAS: Colunas = { data: -1, descricao: [], valor: null, entrada: null, saida: null, sinal: null, parcela: null, identificador: null };

/** A pessoa diz qual coluna é qual, olhando as primeiras linhas do arquivo. */
function EscolherColunas({ de, aoMudar }: { de: Leitura; aoMudar: (c: Colunas) => void }) {
  const id = useId();
  const { tabela } = de;
  const [colunas, setColunas] = useState<Colunas>(tabela?.colunas ?? VAZIAS);
  const [separado, setSeparado] = useState(tabela?.colunas ? tabela.colunas.valor === null : false);
  if (!tabela) return null;
  const { cabecalho, linhas } = tabela;
  const amostra = linhas.slice(cabecalho + 1, cabecalho + 5);
  const largura = Math.min(20, Math.max(...linhas.slice(Math.max(0, cabecalho), cabecalho + 60).map((l) => l.length)));
  const escrito = (l: number, c: number) => {
    const x = linhas[l]?.[c];
    return x instanceof Date ? x.toISOString().slice(0, 10).split('-').reverse().join('/') : String(x ?? '');
  };
  const nome = (c: number) => (cabecalho >= 0 && escrito(cabecalho, c)) || `Coluna ${c + 1}`;
  const indices = Array.from({ length: largura }, (_, i) => i);
  const opcoes = indices.map((i) => ({ valor: String(i), rotulo: nome(i) }));
  const completa = (c: Colunas) => c.data >= 0 && (c.valor !== null || c.entrada !== null || c.saida !== null);
  const mudar = (m: Partial<Colunas>) => {
    const novas = { ...colunas, ...m };
    setColunas(novas);
    if (completa(novas)) aoMudar(novas);
  };
  const campo = (rotulo: string, valor: number | null, por: (i: number | null) => Partial<Colunas>) => (
    <Seletor rotulo={rotulo} vazio="Escolher" valor={valor === null || valor < 0 ? '' : String(valor)} opcoes={opcoes} aoMudar={(v) => mudar(por(v === '' ? null : Number(v)))} />
  );
  return (
    <Pilha folga={4}>
      <div className="amostra" role="region" aria-labelledby={id} tabIndex={0}>
        <table>
          <caption id={id} className="so-leitor">
            Primeiras linhas do arquivo
          </caption>
          <thead>
            <tr>
              {indices.map((i) => (
                <th key={i} scope="col">
                  {nome(i)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {amostra.map((_, l) => (
              <tr key={l}>
                {indices.map((i) => (
                  <td key={i}>{escrito(cabecalho + 1 + l, i)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {campo('Data', colunas.data, (i) => ({ data: i ?? -1 }))}
      {campo('Descrição', colunas.descricao[0] ?? null, (i) => ({ descricao: i === null ? [] : [i] }))}
      <Segmentos
        rotulo="Como vem o valor"
        opcoes={[
          { valor: 'um', rotulo: 'Uma coluna' },
          { valor: 'dois', rotulo: 'Entrou e saiu' },
        ]}
        valor={separado ? 'dois' : 'um'}
        aoMudar={(v) => {
          setSeparado(v === 'dois');
          mudar({ valor: null, entrada: null, saida: null, sinal: null });
        }}
      />
      {separado ? (
        <>
          {campo('O que entrou', colunas.entrada, (i) => ({ entrada: i }))}
          {campo('O que saiu', colunas.saida, (i) => ({ saida: i }))}
        </>
      ) : (
        campo('Valor', colunas.valor, (i) => ({ valor: i }))
      )}
    </Pilha>
  );
}
