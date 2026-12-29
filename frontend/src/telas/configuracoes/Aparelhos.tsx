import { MonitorSmartphone } from 'lucide-react';
import { pedir } from '../../api/cliente.ts';
import { consultas, useRota } from '../../api/consultas.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { Espera, Esqueleto } from '../../ui/Estados.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Ladrilho } from '../../ui/Icone.tsx';
import { Etiqueta, Linha, Lista } from '../../ui/Pecas.tsx';
import { confirmar } from '../../ui/Perguntas.tsx';
import { momento } from '../../util/datas.ts';
import { plural } from '../../util/texto.ts';

const refazer = () => void consultas.invalidateQueries({ queryKey: ['listarSessoes'] });

/** Onde a conta está aberta. */
export function Aparelhos({ aoFechar }: { aoFechar: () => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const consulta = useRota('listarSessoes');
  const tirar = async (id: string, nome: string) => {
    try {
      await pedir('encerrarSessao', { parametros: { id } });
      refazer();
      avisar(`${nome} saiu da sua conta.`);
    } catch (erro) {
      avisarErro(erro);
    }
  };
  const tirarTodos = async () => {
    if (!(await confirmar({ titulo: 'Sair dos outros aparelhos?', texto: 'Só este continua conectado. Nos outros vai ser preciso entrar de novo.', sim: 'Sair dos outros' }))) return;
    try {
      const { encerradas } = await pedir('encerrarOutrasSessoes', {});
      refazer();
      avisar(`${plural(encerradas, 'aparelho saiu', 'aparelhos saíram')} da sua conta.`);
    } catch (erro) {
      avisarErro(erro);
    }
  };
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo="Aparelhos conectados">
      <Espera de={consulta} esqueleto={<Esqueleto linhas={3} />}>
        {({ sessoes }) => (
          <>
            <p className="texto-suave">Não reconhece algum? Tire ele daqui e troque a senha.</p>
            <Lista>
              {sessoes.map((s) => (
                <Linha
                  key={s.id}
                  inicio={<Ladrilho de={MonitorSmartphone} />}
                  titulo={s.aparelho}
                  detalhe={s.atual ? 'Aberto agora' : `Usado em ${momento(s.usadaEm)}`}
                  acao={
                    s.atual ? (
                      <Etiqueta tom="bom">Este aqui</Etiqueta>
                    ) : (
                      <Botao pequeno aria-label={`Sair de ${s.aparelho}`} onClick={() => void tirar(s.id, s.aparelho)}>
                        Sair
                      </Botao>
                    )
                  }
                />
              ))}
            </Lista>
            {sessoes.length > 2 && (
              <Botao largo onClick={() => void tirarTodos()}>
                Sair de todos os outros
              </Botao>
            )}
          </>
        )}
      </Espera>
    </Folha>
  );
}
