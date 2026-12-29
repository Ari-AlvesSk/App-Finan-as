import { useState } from 'react';
import { useHoje } from '../../api/pessoa.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { Reserva } from '../../contrato/index.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeDinheiro, CampoDeTexto, Chip } from '../../ui/Campos.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Fila } from '../../ui/Pecas.tsx';
import { reais } from '../../util/dinheiro.ts';
import { novoId } from '../../util/ids.ts';
import { QuandoFoi } from '../anotar/pecas.tsx';

/** Guardar mais ou tirar da reserva. */
export function MoverReserva({ de: r, tipo, aoFechar }: { de: Reserva; tipo: 'guardar' | 'retirar'; aoFechar: () => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const hoje = useHoje();
  const refs = useReferencias();
  const formulario = useFormulario();
  const [id] = useState(novoId);
  const [valor, setValor] = useState<number | null>(null);
  const [data, setData] = useState(hoje);
  const [motivo, setMotivo] = useState('');
  const guardar = tipo === 'guardar';
  const conta = refs.conta(r.contaId)?.nome;
  const sugestoes = guardar
    ? [r.guardarPorMes ? { valor: r.guardarPorMes, nome: `${reais(r.guardarPorMes)}, o deste mês` } : null, r.falta ? { valor: r.falta, nome: `${reais(r.falta)}, o que falta` } : null]
    : [{ valor: r.guardado, nome: `Tudo: ${reais(r.guardado)}` }];
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo={guardar ? `Guardar em ${r.nome}` : `Tirar de ${r.nome}`} largura="pequena">
      <Formulario
        de={formulario}
        aoEnviar={async () => {
          if (valor === null) return formulario.recusar({ valor: 'Escreva o valor.' });
          const feito = await formulario.enviar('moverReserva', { parametros: { id: r.id }, corpo: { id, tipo, valor, data, ...(motivo ? { observacao: motivo } : {}) } });
          if (!feito) return;
          avisar(feito.reserva.concluida && guardar ? `${r.nome} chegou na meta!` : `${r.nome} agora tem ${reais(feito.reserva.guardado)}.`);
          fechar();
        }}
      >
        <CampoDeDinheiro rotulo="Valor" grande autoFocus valor={valor} aoMudar={setValor} erro={formulario.erroDe('valor')} />
        <Fila>
          {sugestoes.map((s) => s && (
            <Chip key={s.nome} ligado={valor === s.valor} onClick={() => setValor(s.valor)}>
              {s.nome}
            </Chip>
          ))}
        </Fila>
        <QuandoFoi rotulo="Quando" data={data} hoje={hoje} aoMudar={setData} erro={formulario.erroDe('data')} />
        <CampoDeTexto rotulo="Observação" valor={motivo} aoMudar={setMotivo} maxLength={200} placeholder="Opcional" erro={formulario.erroDe('observacao')} />
        <p className="texto-suave texto-pequeno">{guardar ? `O dinheiro continua ${conta ? `em ${conta}` : 'na sua conta'}. Ele só deixa de aparecer como livre para gastar.` : 'O valor volta a contar como livre para gastar.'}</p>
        <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
          {guardar ? 'Guardar' : 'Tirar'}
        </Botao>
      </Formulario>
    </Folha>
  );
}
