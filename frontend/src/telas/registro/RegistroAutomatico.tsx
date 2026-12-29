import { KeyRound, Trash2, Zap } from 'lucide-react';
import { useId, useState } from 'react';
import { pedir } from '../../api/cliente.ts';
import { consultas, useRota } from '../../api/consultas.ts';
import type { RespostaDaRota } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao, BotaoDeIcone } from '../../ui/Botao.tsx';
import { CampoDeTexto, Segmentos } from '../../ui/Campos.tsx';
import { Copiavel, SoNesteComputador } from '../../ui/Copiavel.tsx';
import { Esqueleto, Espera } from '../../ui/Estados.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Ladrilho } from '../../ui/Icone.tsx';
import { Cartao, Linha, Lista, Pagina, Pilha, Recado } from '../../ui/Pecas.tsx';
import { confirmar } from '../../ui/Perguntas.tsx';
import { momento } from '../../util/datas.ts';
import { ehAndroid } from '../../util/tela.ts';
import { NoAndroid, NoIphone } from './PassoAPasso.tsx';
import { Testar } from './Testar.tsx';

export type Sistema = 'iphone' | 'android';
type Criada = RespostaDaRota<'criarChave'>;
type Chave = Criada['chave'];

/** O celular avisa o app a cada compra e o gasto entra sozinho. */
export default function RegistroAutomatico() {
  const chaves = useRota('listarChaves');
  const [sistema, setSistema] = useState<Sistema>(ehAndroid() ? 'android' : 'iphone');
  const [criada, setCriada] = useState<Criada | null>(null);
  const [criando, setCriando] = useState(false);
  return (
    <Pagina titulo="Registro automático">
      <Pilha folga={5}>
        <Cartao>
          <Pilha folga={3}>
            <p>Você paga com o cartão, o celular avisa o app e o gasto já aparece anotado, com a categoria. Quando ficar alguma dúvida, ele entra marcado para você conferir.</p>
            <p className="texto-suave">Leva uns 10 minutos para montar, uma vez só.</p>
          </Pilha>
        </Cartao>
        <Segmentos
          rotulo="Seu celular"
          opcoes={[
            { valor: 'iphone', rotulo: 'iPhone' },
            { valor: 'android', rotulo: 'Android' },
          ]}
          valor={sistema}
          aoMudar={setSistema}
        />
        <Cartao titulo="1. Crie a chave do celular">
          <Pilha folga={4}>
            <p className="texto-suave">Com ela o celular só consegue anotar. Ninguém vê seus gastos nem entra na sua conta.</p>
            {criada && (
              <>
                <Copiavel key={criada.chave.id} rotulo="Chave" valor={criada.segredo} />
                <Recado tom="atencao">A chave só aparece agora. Se perder, apague esta e crie outra.</Recado>
                <SoNesteComputador url={criada.url} quem="O celular" />
              </>
            )}
            <Espera de={chaves} esqueleto={<Esqueleto linhas={1} />}>
              {(d) =>
                d.chaves.length > 0 && (
                  <Lista rotulo="Chaves criadas">
                    {d.chaves.map((c) => (
                      <LinhaDaChave key={c.id} de={c} aoApagar={() => criada?.chave.id === c.id && setCriada(null)} />
                    ))}
                  </Lista>
                )
              }
            </Espera>
            <Botao jeito={criada ? 'secundario' : 'principal'} largo icone={KeyRound} onClick={() => setCriando(true)}>
              {(chaves.data?.chaves.length ?? 0) > 0 ? 'Criar outra chave' : 'Criar chave'}
            </Botao>
          </Pilha>
        </Cartao>
        <Cartao titulo="2. Monte no celular">{sistema === 'iphone' ? <NoIphone criada={criada} /> : <NoAndroid criada={criada} />}</Cartao>
        <Cartao titulo="3. Faça um teste">
          <Testar key={sistema} sistema={sistema} />
        </Cartao>
      </Pilha>
      {criando && (
        <NovaChave
          sistema={sistema}
          aoFechar={() => setCriando(false)}
          aoCriar={(c) => {
            setCriada(c);
            void consultas.invalidateQueries({ queryKey: ['listarChaves'] });
          }}
        />
      )}
    </Pagina>
  );
}

function LinhaDaChave({ de: c, aoApagar }: { de: Chave; aoApagar: () => void }) {
  const apagar = async () => {
    if (!(await confirmar({ titulo: `Apagar a chave ${c.nome}?`, texto: 'O celular que usa esta chave para de anotar. O que já entrou continua no app.', sim: 'Apagar', perigo: true }))) return;
    try {
      await pedir('apagarChave', { parametros: { id: c.id } });
      aoApagar();
      await consultas.invalidateQueries({ queryKey: ['listarChaves'] });
      avisar('Chave apagada.');
    } catch (erro) {
      avisarErro(erro);
    }
  };
  return <Linha inicio={<Ladrilho de={Zap} />} titulo={c.nome} detalhe={`Termina em ${c.final} · ${c.usadaEm ? `usada ${momento(c.usadaEm)}` : 'ainda não usada'}`} acao={<BotaoDeIcone icone={Trash2} rotulo={`Apagar a chave ${c.nome}`} onClick={() => void apagar()} />} />;
}

function NovaChave({ sistema, aoFechar, aoCriar }: { sistema: Sistema; aoFechar: () => void; aoCriar: (c: Criada) => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const formulario = useFormulario();
  const id = useId();
  const [nome, setNome] = useState(sistema === 'iphone' ? 'Meu iPhone' : 'Meu Android');
  return (
    <Folha
      aberta={aberta}
      aoFechar={fechar}
      titulo="Nova chave"
      largura="pequena"
      rodape={
        <Botao type="submit" form={id} jeito="principal" largo ocupado={formulario.ocupado}>
          Criar chave
        </Botao>
      }
    >
      <Formulario
        de={formulario}
        id={id}
        aoEnviar={async () => {
          const r = await formulario.enviar('criarChave', { corpo: { nome } });
          if (!r) return;
          aoCriar(r);
          fechar();
        }}
      >
        <CampoDeTexto rotulo="Nome do celular" valor={nome} aoMudar={setNome} maxLength={40} erro={formulario.erroDe('nome')} dica="Só para você saber de quem é cada chave." />
      </Formulario>
    </Folha>
  );
}
