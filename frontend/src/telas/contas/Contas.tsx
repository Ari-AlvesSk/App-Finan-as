import { ArrowLeftRight, Plus, Wallet } from 'lucide-react';
import { useState } from 'react';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros, useRota } from '../../api/consultas.ts';
import type { Conta } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { Destaque, Ficha } from '../../ui/Destaque.tsx';
import { MarcaDoBanco, useDinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto, Vazio } from '../../ui/Estados.tsx';
import { Cartao, Etiqueta, Fila, Grade, Linha, Lista, Pagina, Pilha } from '../../ui/Pecas.tsx';
import { abrirAnotar } from '../anotar/abrir.ts';
import { FolhaDaConta, nomeDoTipo } from './FolhaDaConta.tsx';

/** Quanto tem em cada lugar. */
export default function Contas() {
  const consulta = useRota('listarContas');
  const [criando, setCriando] = useState(false);
  const texto = useDinheiro();
  return (
    <Pagina titulo="Contas" larga>
      <Espera de={consulta} esqueleto={<Esqueleto alto linhas={3} />}>
        {({ contas, saldo }) => {
          const ativas = contas.filter((c) => !c.arquivada);
          const arquivadas = contas.filter((c) => c.arquivada);
          return (
            <Pilha folga={5}>
              <Destaque
                rotulo="Saldo das contas"
                valor={saldo.total}
                depois={saldo.guardado > 0 ? `São ${texto(saldo.bruto)} nas contas, menos ${texto(saldo.guardado)} guardados em reservas.` : 'Soma das contas marcadas para aparecer no Início.'}
              />
              <Fila>
                <Botao icone={Plus} jeito="principal" onClick={() => setCriando(true)}>
                  Nova conta
                </Botao>
                {ativas.length > 1 && (
                  <Botao icone={ArrowLeftRight} onClick={() => abrirAnotar({ tipo: 'transferencia' })}>
                    Transferir
                  </Botao>
                )}
              </Fila>
              {ativas.length === 0 ? (
                <Vazio icone={Wallet} titulo="Nenhuma conta ainda">
                  Crie a primeira para o app saber quanto você tem.
                </Vazio>
              ) : (
                <Grade minimo="17rem" folga={3}>
                  {ativas.map((c) => (
                    <CartaoDaConta key={c.id} de={c} />
                  ))}
                </Grade>
              )}
              {arquivadas.length > 0 && <Arquivadas contas={arquivadas} />}
            </Pilha>
          );
        }}
      </Espera>
      {criando && <FolhaDaConta aoFechar={() => setCriando(false)} />}
    </Pagina>
  );
}

function CartaoDaConta({ de: c }: { de: Conta }) {
  const texto = useDinheiro();
  const detalhe = [nomeDoTipo(c.tipo), !c.incluirNoSaldo && 'fora do saldo', c.guardado > 0 && `${texto(c.guardado)} em reservas`].filter(Boolean).join(' · ');
  return <Ficha para={`/contas/${c.id}`} inicio={<MarcaDoBanco de={c} />} nome={c.nome} detalhe={detalhe} etiqueta={c.padrao && <Etiqueta>Principal</Etiqueta>} valor={c.saldo} />;
}

function Arquivadas({ contas }: { contas: Conta[] }) {
  const voltar = async (c: Conta) => {
    try {
      await pedir('mudarConta', { parametros: { id: c.id }, corpo: { arquivada: false } });
      atualizarNumeros();
      avisar(`${c.nome} voltou para as suas contas.`);
    } catch (erro) {
      avisarErro(erro);
    }
  };
  return (
    <Cartao titulo="Arquivadas" justo>
      <Lista>
        {contas.map((c) => (
          <Linha
            key={c.id}
            inicio={<MarcaDoBanco de={c} />}
            titulo={c.nome}
            detalhe={nomeDoTipo(c.tipo)}
            para={`/contas/${c.id}`}
            acao={
              <Botao pequeno onClick={() => void voltar(c)}>
                Usar de novo
              </Botao>
            }
          />
        ))}
      </Lista>
    </Cartao>
  );
}
