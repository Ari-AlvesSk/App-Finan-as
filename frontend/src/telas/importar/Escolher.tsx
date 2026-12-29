import { FileUp, FolderOpen } from 'lucide-react';
import { type DragEvent, useId, useRef, useState } from 'react';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros, useRota } from '../../api/consultas.ts';
import { useHoje } from '../../api/pessoa.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { RespostaDaRota } from '../../contrato/index.ts';
import { ArquivoRecusado, EXTENSOES, type Leitura, PedeSenha, lerArquivo } from '../../leitura/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeSenha } from '../../ui/Campos.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Icone } from '../../ui/Icone.tsx';
import { Abrir, Cartao, Etiqueta, Linha, Lista, Passos, Pilha, Recado } from '../../ui/Pecas.tsx';
import { confirmar } from '../../ui/Perguntas.tsx';
import { momento } from '../../util/datas.ts';
import { ErroDaPeca } from '../../util/peca.ts';
import { ehIphone } from '../../util/tela.ts';
import { classes, plural } from '../../util/texto.ts';

export interface ArquivoLido {
  nome: string;
  leitura: Leitura;
}

/** Primeiro passo: escolher o arquivo. Ele é lido aqui, no aparelho. */
export function Escolher({ aoLer }: { aoLer: (a: ArquivoLido) => void }) {
  const hoje = useHoje();
  const campo = useRef<HTMLInputElement>(null);
  const [lendo, setLendo] = useState(false);
  const [sobre, setSobre] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [trancado, setTrancado] = useState<File | null>(null);

  const abrir = async (arquivo: File) => {
    setErro(null);
    setLendo(true);
    try {
      aoLer({ nome: arquivo.name, leitura: await lerArquivo(arquivo, { hoje }) });
    } catch (e) {
      if (e instanceof PedeSenha) setTrancado(arquivo);
      else setErro(e instanceof ArquivoRecusado || e instanceof ErroDaPeca ? e.message : 'Não consegui ler este arquivo. Tente baixar de novo no app do banco, de preferência em OFX ou CSV.');
    } finally {
      setLendo(false);
      // Escolher o mesmo arquivo de novo tem que funcionar.
      if (campo.current) campo.current.value = '';
    }
  };
  const soltar = (e: DragEvent) => {
    e.preventDefault();
    setSobre(false);
    const [arquivo] = e.dataTransfer.files;
    if (arquivo && !lendo) void abrir(arquivo);
  };
  return (
    <Pilha folga={5}>
      <div className={classes('soltar', sobre && 'soltar-sobre')} onDragOver={(e) => (e.preventDefault(), setSobre(true))} onDragLeave={() => setSobre(false)} onDrop={soltar}>
        <Icone de={FileUp} tamanho="grande" />
        <p>
          <b>Traga o extrato da conta ou a fatura do cartão</b>
          <span className="texto-suave">OFX, CSV, Excel ou PDF, mesmo com senha.</span>
        </p>
        {/* No iPhone a lista de tipos deixaria o OFX apagado, sem dar para tocar. */}
        <input ref={campo} type="file" className="so-leitor" tabIndex={-1} aria-hidden="true" {...(ehIphone() ? {} : { accept: EXTENSOES })} onChange={(e) => e.target.files?.[0] && void abrir(e.target.files[0])} />
        <Botao jeito="principal" icone={FolderOpen} ocupado={lendo} onClick={() => campo.current?.click()}>
          {lendo ? 'Lendo o arquivo' : 'Escolher arquivo'}
        </Botao>
      </div>
      {erro && (
        <div role="alert">
          <Recado tom="ruim">{erro}</Recado>
        </div>
      )}
      <Abrir rotulo="Onde encontro esse arquivo?">
        <Passos>
          <li>Abra o app ou o site do seu banco e entre em Extrato ou em Fatura.</li>
          <li>Procure Exportar, Baixar ou Compartilhar. Costuma ficar num ícone no canto de cima.</li>
          <li>Se der para escolher o tipo, prefira OFX. Depois CSV. O PDF também serve, mas confira com mais atenção.</li>
          <li>Salve no aparelho e volte aqui. Alguns bancos mandam por e-mail: baixe o anexo primeiro.</li>
        </Passos>
      </Abrir>
      <p className="texto-suave texto-pequeno">O arquivo e a senha dele não saem do seu aparelho. O app lê aqui e manda para o servidor só a data, o texto e o valor de cada linha. Nada é anotado antes de você conferir.</p>
      <Anteriores />
      {trancado && <FolhaDaSenha arquivo={trancado} aoFechar={() => setTrancado(null)} aoLer={aoLer} />}
    </Pilha>
  );
}

function FolhaDaSenha({ arquivo, aoFechar, aoLer }: { arquivo: File; aoFechar: () => void; aoLer: (a: ArquivoLido) => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const hoje = useHoje();
  const formulario = useFormulario();
  const id = useId();
  const [senha, setSenha] = useState('');
  const tentar = async () => {
    const leitura = await formulario.executar(() => lerArquivo(arquivo, { hoje, senha }).catch((e: unknown) => (e instanceof PedeSenha || e instanceof ArquivoRecusado ? e : Promise.reject(e))));
    if (!leitura) return;
    if (leitura instanceof PedeSenha) return formulario.recusar({ senha: 'A senha não abriu o arquivo. Confira e tente de novo.' });
    if (leitura instanceof ArquivoRecusado) return formulario.recusar({}, leitura.message);
    fechar();
    aoLer({ nome: arquivo.name, leitura });
  };
  return (
    <Folha
      aberta={aberta}
      aoFechar={fechar}
      titulo="Este PDF tem senha"
      rodape={
        <Botao type="submit" form={id} jeito="principal" largo ocupado={formulario.ocupado} disabled={senha === ''}>
          Abrir
        </Botao>
      }
    >
      <Formulario de={formulario} aoEnviar={tentar} id={id}>
        <CampoDeSenha rotulo="Senha do arquivo" valor={senha} aoMudar={setSenha} erro={formulario.erroDe('senha')} autoComplete="off" autoFocus dica="Muitos bancos usam os primeiros números do CPF. O e-mail ou a tela de onde veio o arquivo costuma dizer." />
        <p className="texto-suave texto-pequeno">Ela só abre o arquivo aqui no seu aparelho. O app não guarda nem envia.</p>
      </Formulario>
    </Folha>
  );
}

type Feita = RespostaDaRota<'listarImportacoes'>['importacoes'][number];

/** O que já entrou por arquivo, para poder voltar atrás. */
function Anteriores() {
  const { data } = useRota('listarImportacoes');
  if (!data || data.importacoes.length === 0) return null;
  return (
    <Cartao titulo="Já importados" justo>
      <Lista>
        {data.importacoes.map((i) => (
          <LinhaDaImportacao key={i.id} de={i} />
        ))}
      </Lista>
    </Cartao>
  );
}

function LinhaDaImportacao({ de: i }: { de: Feita }) {
  const refs = useReferencias();
  const [ocupado, setOcupado] = useState(false);
  const desfazer = async () => {
    setOcupado(true);
    try {
      await desfazerImportacao(i);
    } finally {
      setOcupado(false);
    }
  };
  return (
    <Linha
      apagada={i.desfeitaEm !== null}
      titulo={i.nomeDoArquivo}
      detalhe={[plural(i.quantidade, 'lançamento', 'lançamentos'), refs.nomeDe(i), momento(i.criadaEm)].filter(Boolean).join(' · ')}
      acao={
        i.desfeitaEm ? (
          <Etiqueta>Desfeita</Etiqueta>
        ) : (
          <Botao pequeno ocupado={ocupado} onClick={() => void desfazer()}>
            Desfazer
          </Botao>
        )
      }
    />
  );
}

/** Pergunta e apaga tudo o que veio de um arquivo. Devolve se apagou. */
export async function desfazerImportacao(i: Pick<Feita, 'id' | 'nomeDoArquivo' | 'quantidade'>): Promise<boolean> {
  const sim = await confirmar({
    titulo: 'Desfazer esta importação?',
    texto: `Tudo o que veio de ${i.nomeDoArquivo} sai do app (${plural(i.quantidade, 'lançamento', 'lançamentos')}), mesmo o que você mudou depois.`,
    sim: 'Desfazer',
    perigo: true,
  });
  if (!sim) return false;
  try {
    const { apagados } = await pedir('desfazerImportacao', { parametros: { id: i.id } });
    atualizarNumeros();
    avisar(apagados === 1 ? '1 lançamento apagado.' : `${apagados.toLocaleString('pt-BR')} lançamentos apagados.`);
    return true;
  } catch (erro) {
    avisarErro(erro);
    return false;
  }
}
