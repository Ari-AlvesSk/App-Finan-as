import { Download, FileJson, TriangleAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros, consultas } from '../../api/consultas.ts';
import { useHoje } from '../../api/pessoa.ts';
import { fecharSessao } from '../../api/sessao.ts';
import type { CorpoDaRota } from '../../contrato/index.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeSenha, Marcador } from '../../ui/Campos.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Recado } from '../../ui/Pecas.tsx';
import { baixarArquivo } from '../../util/tela.ts';
import { plural } from '../../util/texto.ts';

interface Props {
  aoFechar: () => void;
}

export function BaixarDados({ aoFechar }: Props) {
  const [aberta, fechar] = useSaida(aoFechar);
  const hoje = useHoje();
  const formulario = useFormulario();
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo="Baixar uma cópia de tudo" largura="pequena">
      <Formulario
        de={formulario}
        aoEnviar={async () => {
          const copia = await formulario.executar(() => pedir('baixarDados', {}, { limite: 120_000 }));
          if (!copia) return;
          baixarArquivo(`controle-de-gastos-${hoje}.json`, JSON.stringify(copia), 'application/json');
          avisar('Cópia baixada. Guarde num lugar seguro.');
          fechar();
        }}
      >
        <p>O arquivo leva suas contas, cartões, gastos, contas fixas, limites, reservas e empréstimos. Serve para guardar ou para trazer tudo de volta numa conta nova.</p>
        <p className="texto-suave">Ele não leva a senha. Mas mostra toda a sua vida financeira: não mande para ninguém.</p>
        <Botao type="submit" jeito="principal" largo icone={Download} ocupado={formulario.ocupado}>
          Baixar cópia
        </Botao>
      </Formulario>
    </Folha>
  );
}

export function RestaurarDados({ aoFechar }: Props) {
  const [aberta, fechar] = useSaida(aoFechar);
  const formulario = useFormulario();
  const campo = useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo="Trazer uma cópia de volta" largura="pequena">
      <Formulario
        de={formulario}
        aoEnviar={async () => {
          if (!arquivo) return formulario.recusar({ arquivo: 'Escolha o arquivo da cópia.' });
          let corpo: CorpoDaRota<'restaurarDados'>;
          try {
            corpo = JSON.parse(await arquivo.text()) as CorpoDaRota<'restaurarDados'>;
          } catch {
            return formulario.recusar({ arquivo: 'Este arquivo não é uma cópia feita pelo app.' });
          }
          const r = await formulario.enviar('restaurarDados', { corpo });
          if (!r) return;
          atualizarNumeros();
          void consultas.invalidateQueries({ queryKey: ['eu'] });
          avisar(`Tudo de volta: ${plural(r.lancamentos, 'anotação', 'anotações')} e ${plural(r.contas, 'conta', 'contas')}.`);
          fechar();
        }}
      >
        <p>Escolha o arquivo que você baixou em "Baixar uma cópia de tudo".</p>
        <p className="texto-suave">Para não misturar as coisas, só funciona numa conta onde ainda não há nada anotado.</p>
        <input ref={campo} type="file" accept=".json,application/json" className="so-leitor" tabIndex={-1} aria-label="Arquivo da cópia" onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
        <Botao icone={FileJson} largo onClick={() => campo.current?.click()}>
          {arquivo ? arquivo.name : 'Escolher arquivo'}
        </Botao>
        {formulario.erroDe('arquivo', 'formato', 'versao') && (
          <p className="campo-erro" role="alert">
            {formulario.erroDe('arquivo', 'formato', 'versao')}
          </p>
        )}
        <Botao type="submit" jeito="principal" largo disabled={!arquivo} ocupado={formulario.ocupado}>
          Trazer de volta
        </Botao>
      </Formulario>
    </Folha>
  );
}

export function ExcluirConta({ aoFechar }: Props) {
  const [aberta, fechar] = useSaida(aoFechar);
  const formulario = useFormulario();
  const [senha, setSenha] = useState('');
  const [entendi, setEntendi] = useState(false);
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo="Excluir minha conta" largura="pequena">
      <Formulario
        de={formulario}
        aoEnviar={async () => {
          if (!(await formulario.enviar('excluirConta', { corpo: { senha } }))) return;
          fecharSessao('saiu');
          avisar('Sua conta e todos os seus dados foram excluídos.');
        }}
      >
        <Recado tom="ruim" icone={TriangleAlert} titulo="Não dá para desfazer">
          Tudo o que você anotou é apagado de vez: contas, cartões, gastos, reservas, conversas e acessos. Se quiser guardar, baixe uma cópia antes.
        </Recado>
        <CampoDeSenha rotulo="Sua senha" valor={senha} aoMudar={setSenha} erro={formulario.erroDe('senha')} />
        <Marcador rotulo="Entendi. Quero apagar tudo." ligado={entendi} aoMudar={setEntendi} />
        <Botao type="submit" jeito="perigo" largo disabled={!entendi || senha === ''} ocupado={formulario.ocupado}>
          Excluir conta e dados
        </Botao>
      </Formulario>
    </Folha>
  );
}
