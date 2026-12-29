import type { RespostaDaRota } from '../../contrato/index.ts';
import { rotas } from '../../contrato/index.ts';
import { useEnderecoDaApi } from '../../api/servidor.ts';
import { Copiavel } from '../../ui/Copiavel.tsx';
import { Abrir, Passos, Pilha, Recado } from '../../ui/Pecas.tsx';

interface Props {
  /** A chave que acabou de ser criada: dá para copiar daqui. */
  criada: RespostaDaRota<'criarChave'> | null;
}

function Endereco() {
  const base = useEnderecoDaApi();
  return base && <Copiavel rotulo="Endereço" valor={`${base}${rotas.capturar.caminho}`} />;
}
const Chave = ({ criada }: Props) => (criada ? <Copiavel rotulo="Valor" valor={criada.segredo} /> : <> com a chave do passo 1</>);

/** Nomes conferidos no manual da Apple; mudam um pouco de uma versão para outra. */
export function NoIphone({ criada }: Props) {
  return (
    <Pilha folga={4}>
      <Recado>Vale para compra por aproximação com um cartão que está na Carteira do iPhone. Pix, compra pela internet e cartão de plástico não avisam. E depende do banco e da versão do iPhone: nem todos mandam o valor.</Recado>
      <Passos>
        <li>
          Abra o app <b>Atalhos</b>, toque em <b>Automação</b> e no <b>+</b>.
        </li>
        <li>
          Escolha <b>Transação</b>. Em <b>Quando eu aproximar</b>, marque seus cartões. Depois marque <b>Executar Imediatamente</b> e toque em <b>Seguinte</b>.
        </li>
        <li>
          Crie uma automação em branco e adicione a ação <b>Obter Conteúdo do URL</b>. No lugar do URL, cole:
          <Endereco />
        </li>
        <li>
          Toque em <b>Mostrar Mais</b> e troque o <b>Método</b> para <b>POST</b>.
        </li>
        <li>
          Em <b>Cabeçalhos</b>, adicione um chamado <b>X-Chave</b>
          <Chave criada={criada} />
        </li>
        <li>
          Em <b>Pedir Corpo</b>, deixe <b>JSON</b> e adicione três campos de texto: <b>valor</b>, <b>estabelecimento</b> e <b>cartao</b>, assim mesmo, sem acento.
        </li>
        <li>
          Em cada campo, toque em <b>Entrada do Atalho</b> e escolha o que ele leva: a quantia em <b>valor</b>, o comerciante em <b>estabelecimento</b> e o cartão em <b>cartao</b>.
        </li>
        <li>
          Para ver o resultado na hora, adicione por último a ação <b>Mostrar Notificação</b>.
        </li>
      </Passos>
      <Abrir rotulo="Anotar com dois toques atrás do iPhone">
        <Passos>
          <li>
            No <b>Atalhos</b>, crie um atalho com a ação <b>Abrir URLs</b> e cole:
            <Copiavel rotulo="Endereço de anotar" valor={`${location.origin}${location.pathname}#/rapido`} />
          </li>
          <li>
            Vá em <b>Ajustes</b>, <b>Acessibilidade</b>, <b>Toque</b>, <b>Tocar Atrás</b>, escolha <b>Tocar Duas Vezes</b> e marque esse atalho.
          </li>
          <li>Dê dois toques nas costas do iPhone: o app abre pronto para anotar.</li>
        </Passos>
      </Abrir>
    </Pilha>
  );
}

export function NoAndroid({ criada }: Props) {
  return (
    <Pilha folga={4}>
      <Recado>O Android não faz isso sozinho: precisa de um app de automação, que lê as notificações e manda para cá. Ele só funciona se o seu banco avisa cada compra.</Recado>
      <Passos>
        <li>
          Instale o <b>MacroDroid</b> pela Play Store. A versão grátis já serve. Quando ele pedir, libere o acesso às notificações.
        </li>
        <li>
          Crie uma macro. No <b>gatilho</b>, escolha notificação recebida e marque <b>só o app do seu banco</b>.
        </li>
        <li>
          Na <b>ação</b>, escolha solicitação HTTP (HTTP Request), do tipo <b>POST</b>, e cole:
          <Endereco />
        </li>
        <li>
          Nos cabeçalhos (headers), adicione um chamado <b>X-Chave</b>
          <Chave criada={criada} />
        </li>
        <li>
          No conteúdo (body), use o tipo <b>text/plain</b>. No texto, toque nos três pontinhos e escolha o título e o texto da notificação.
        </li>
        <li>Salve e deixe a macro ligada. Se o celular fechar o MacroDroid sozinho, tire a economia de bateria dele.</li>
      </Passos>
      <p className="texto-suave texto-pequeno">Os nomes podem mudar um pouco de uma versão para outra. Outro app de automação, como o Tasker, também serve: basta fazer esse mesmo pedido.</p>
    </Pilha>
  );
}
