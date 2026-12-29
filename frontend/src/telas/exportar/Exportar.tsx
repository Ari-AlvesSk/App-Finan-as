import { DatabaseBackup, Download, Sheet } from 'lucide-react';
import { useState } from 'react';
import { pedir } from '../../api/cliente.ts';
import { useHoje } from '../../api/pessoa.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeData, Chips } from '../../ui/Campos.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Ladrilho } from '../../ui/Icone.tsx';
import { Abrir, Cartao, Linha, Lista, Pagina, Pilha } from '../../ui/Pecas.tsx';
import { type Data, anoDe, mesDe, primeiroDia, somarMeses, ultimoDia } from '../../util/datas.ts';
import { baixarArquivo } from '../../util/tela.ts';
import { buscarPeca } from '../../util/peca.ts';
import { plural } from '../../util/texto.ts';
import { BaixarDados } from '../configuracoes/SeusDados.tsx';

type Periodo = 'mes' | 'passado' | 'ano' | 'tudo' | 'datas';
const PERIODOS = [
  { valor: 'mes', rotulo: 'Este mês' },
  { valor: 'passado', rotulo: 'Mês passado' },
  { valor: 'ano', rotulo: 'Este ano' },
  { valor: 'tudo', rotulo: 'Tudo' },
  { valor: 'datas', rotulo: 'Escolher datas' },
] as const satisfies readonly { valor: Periodo; rotulo: string }[];

/** Do primeiro ao último dia inteiro: o que já está anotado para a frente no mês entra também. */
function limites(periodo: Periodo, hoje: Data, de: Data, ate: Data): { de?: Data; ate?: Data } {
  const mes = mesDe(hoje);
  if (periodo === 'mes') return { de: primeiroDia(mes), ate: ultimoDia(mes) };
  if (periodo === 'passado') return { de: primeiroDia(somarMeses(mes, -1)), ate: ultimoDia(somarMeses(mes, -1)) };
  if (periodo === 'ano') return { de: `${anoDe(hoje)}-01-01`, ate: `${anoDe(hoje)}-12-31` };
  return periodo === 'datas' ? { de, ate } : {};
}

/** Leva as anotações para uma planilha. */
export default function Exportar() {
  const hoje = useHoje();
  const formulario = useFormulario();
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [formato, setFormato] = useState<'excel' | 'csv'>('excel');
  const [de, setDe] = useState(primeiroDia(mesDe(hoje)));
  const [ate, setAte] = useState(hoje);
  const [copiando, setCopiando] = useState(false);

  const baixar = async () => {
    const busca = limites(periodo, hoje, de, ate);
    if (busca.de && busca.ate && busca.de > busca.ate) return formulario.recusar({ ate: 'O fim precisa ser depois do começo.' });
    const pronto = await formulario.executar(async () => {
      const r = await pedir('exportar', { busca: { ...busca, formato: formato === 'csv' ? 'csv' : 'linhas' } }, { limite: 120_000 });
      if (typeof r === 'string') return { quantas: r.trim().split('\n').length - 1, nome: `gastos-${busca.de ? `${busca.de}-a-${busca.ate ?? hoje}` : hoje}.csv`, arquivo: new Blob(['\ufeff', r], { type: 'text/csv;charset=utf-8' }) };
      const quantas = r.linhas.length;
      return { quantas, nome: r.nomeDoArquivo, arquivo: quantas === 0 ? null : await (await buscarPeca(() => import('./excel.ts'))).montarExcel(r) };
    });
    if (!pronto) return;
    if (pronto.quantas === 0 || !pronto.arquivo) return avisar('Não há nada anotado neste período.');
    baixarArquivo(pronto.nome, pronto.arquivo);
    avisar(formato === 'csv' ? 'Planilha baixada.' : `Planilha baixada com ${plural(pronto.quantas, 'linha', 'linhas')}.`);
  };
  return (
    <Pagina titulo="Exportar">
      <Pilha folga={5}>
        <Cartao>
          <Formulario de={formulario} aoEnviar={baixar}>
            <Chips rotulo="Período" opcoes={PERIODOS} valor={periodo} aoMudar={setPeriodo} />
            {periodo === 'datas' && (
              <>
                <CampoDeData rotulo="De" valor={de} aoMudar={setDe} erro={formulario.erroDe('de')} />
                <CampoDeData rotulo="Até" valor={ate} aoMudar={setAte} erro={formulario.erroDe('ate')} />
              </>
            )}
            <Chips
              rotulo="Tipo de arquivo"
              opcoes={[
                { valor: 'excel', rotulo: 'Excel' },
                { valor: 'csv', rotulo: 'CSV' },
              ]}
              valor={formato}
              aoMudar={setFormato}
              dica={formato === 'excel' ? 'Abre no Excel, no Google Planilhas e no LibreOffice.' : 'Texto simples, para outros programas.'}
            />
            <Botao type="submit" jeito="principal" largo icone={Download} ocupado={formulario.ocupado}>
              Baixar planilha
            </Botao>
          </Formulario>
        </Cartao>
        <Abrir rotulo="O que vem na planilha">
          <Pilha folga={3} className="texto-suave">
            <p>Uma linha para cada anotação: data, descrição, categoria, valor, conta ou cartão, situação, mês da fatura, parcela e observação.</p>
            <p>Somar a coluna Valor dá o que entrou menos o que você gastou. Transferência e pagamento de fatura ficam em outra coluna, para nada contar duas vezes.</p>
          </Pilha>
        </Abrir>
        <Cartao titulo="Outros jeitos" justo>
          <Lista>
            <Linha para="/planilha" inicio={<Ladrilho de={Sheet} />} titulo="Planilha viva" detalhe="Uma planilha do Google que se atualiza sozinha" seta />
            <Linha aoTocar={() => setCopiando(true)} inicio={<Ladrilho de={DatabaseBackup} />} titulo="Cópia de tudo" detalhe="Para guardar ou levar para outra conta" seta />
          </Lista>
        </Cartao>
      </Pilha>
      {copiando && <BaixarDados aoFechar={() => setCopiando(false)} />}
    </Pagina>
  );
}
