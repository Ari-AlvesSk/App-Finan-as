import { RefreshCw, Sheet, Unplug } from 'lucide-react';
import { useState } from 'react';
import { pedir } from '../../api/cliente.ts';
import { consultas, useRota } from '../../api/consultas.ts';
import type { RespostaDaRota } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { Copiavel, SoNesteComputador } from '../../ui/Copiavel.tsx';
import { Espera, Esqueleto } from '../../ui/Estados.tsx';
import { Ladrilho } from '../../ui/Icone.tsx';
import { Abrir, Cartao, Fila, Linha, Lista, Pagina, Passos, Pilha, Recado } from '../../ui/Pecas.tsx';
import { confirmar } from '../../ui/Perguntas.tsx';
import { momento } from '../../util/datas.ts';

/** Um endereço secreto que o Google Planilhas lê de tempos em tempos. Só de ida. */
export default function PlanilhaViva() {
  const estado = useRota('estadoDaPlanilha');
  const [criada, setCriada] = useState<RespostaDaRota<'criarPlanilha'> | null>(null);
  const [ocupado, setOcupado] = useState<'criar' | 'apagar' | null>(null);

  const fazer = async (qual: 'criar' | 'apagar') => {
    setOcupado(qual);
    try {
      if (qual === 'criar') setCriada(await pedir('criarPlanilha', {}));
      else {
        await pedir('apagarPlanilha', {});
        setCriada(null);
        avisar('Planilha viva desligada. O endereço antigo parou de funcionar.');
      }
      await consultas.invalidateQueries({ queryKey: ['estadoDaPlanilha'] });
    } catch (erro) {
      avisarErro(erro);
    } finally {
      setOcupado(null);
    }
  };
  const trocar = async () => {
    if (await confirmar({ titulo: 'Criar outro endereço?', texto: 'A planilha que usa o endereço de agora para de receber seus gastos. Você cola a fórmula nova no lugar da antiga.', sim: 'Criar outro' })) await fazer('criar');
  };
  const desligar = async () => {
    if (await confirmar({ titulo: 'Desligar a planilha viva?', texto: 'O endereço para de funcionar na hora. Seus gastos continuam aqui no app.', sim: 'Desligar', perigo: true })) await fazer('apagar');
  };
  return (
    <Pagina titulo="Planilha viva">
      <Pilha folga={5}>
        <Cartao>
          <Pilha folga={3}>
            <p>Seus gastos numa planilha do Google, sempre em dia. Ela traz os últimos 24 meses e se atualiza mais ou menos a cada hora, enquanto estiver aberta.</p>
            <p className="texto-suave">É só de ida: mexer na planilha não muda nada aqui no app.</p>
          </Pilha>
        </Cartao>
        {criada ? (
          <ComoLigar de={criada} />
        ) : (
          <Espera de={estado} esqueleto={<Esqueleto linhas={2} />}>
            {({ link }) =>
              link ? (
                <Cartao justo>
                  <Lista>
                    <Linha inicio={<Ladrilho de={Sheet} />} titulo={`Ligada desde ${momento(link.criadoEm)}`} detalhe={link.usadoEm ? `Última leitura: ${momento(link.usadoEm)}` : 'Nenhuma planilha leu ainda'} />
                  </Lista>
                </Cartao>
              ) : (
                <Botao jeito="principal" largo icone={Sheet} ocupado={ocupado === 'criar'} onClick={() => void fazer('criar')}>
                  Criar endereço
                </Botao>
              )
            }
          </Espera>
        )}
        {(criada || estado.data?.link) && (
          <Fila>
            <Botao icone={RefreshCw} ocupado={ocupado === 'criar'} onClick={() => void trocar()}>
              Criar outro endereço
            </Botao>
            <Botao jeito="discreto" icone={Unplug} ocupado={ocupado === 'apagar'} onClick={() => void desligar()}>
              Desligar
            </Botao>
          </Fila>
        )}
      </Pilha>
    </Pagina>
  );
}

function ComoLigar({ de }: { de: RespostaDaRota<'criarPlanilha'> }) {
  return (
    <Cartao titulo="Ligue em 3 passos">
      <Pilha folga={4}>
        <Passos>
          <li>
            Abra uma{' '}
            <a href="https://sheets.new" target="_blank" rel="noopener noreferrer">
              planilha nova no Google
            </a>
            .
          </li>
          <li>
            Copie a fórmula e cole na primeira célula, a A1.
            <Copiavel rotulo="Fórmula" valor={de.formula} />
          </li>
          <li>
            Se aparecer um aviso, clique em <b>Permitir acesso</b>. Pronto.
          </li>
        </Passos>
        <Recado tom="atencao">Quem tiver este endereço vê todos os seus gastos: não mande para ninguém. Ele só aparece agora. Se perder, crie outro.</Recado>
        <SoNesteComputador url={de.url} quem="O Google" />
        <Abrir rotulo="Usar no Excel">
          <Passos>
            <li>
              No Excel do computador, abra <b>Dados</b> e escolha <b>Da Web</b>.
            </li>
            <li>
              Cole o endereço e confirme.
              <Copiavel rotulo="Endereço" valor={de.url} />
            </li>
            <li>
              Para trazer os gastos novos, clique em <b>Atualizar Tudo</b>.
            </li>
          </Passos>
        </Abrir>
      </Pilha>
    </Cartao>
  );
}
