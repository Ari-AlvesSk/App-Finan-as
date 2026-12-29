import { useState } from 'react';
import type { Conta } from '../../contrato/index.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeDinheiro } from '../../ui/Campos.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { reais } from '../../util/dinheiro.ts';
import { novoId } from '../../util/ids.ts';
import { avisarSalvo } from '../anotar/recados.ts';

/** O saldo daqui não bate com o do banco: a pessoa diz quanto tem de verdade e o app acerta. */
export function AjustarSaldo({ de, aoFechar }: { de: Conta; aoFechar: () => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const [saldo, setSaldo] = useState<number | null>(null);
  const [id] = useState(novoId);
  const formulario = useFormulario();
  const diferenca = saldo === null ? 0 : saldo - de.saldo;
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo="Acertar o saldo" largura="pequena">
      <Formulario
        de={formulario}
        aoEnviar={async () => {
          if (saldo === null) return formulario.recusar({ saldo: 'Escreva quanto tem na conta.' });
          const r = await formulario.enviar('ajustarSaldo', { parametros: { id: de.id }, corpo: { id, saldo } });
          if (!r) return;
          if (r.lancamento) avisarSalvo(`${de.nome} agora tem ${reais(r.conta.saldo)}.`, r.lancamento.id, {});
          else avisar('O saldo já estava certo.');
          fechar();
        }}
      >
        <p className="texto-suave">
          Aqui diz {reais(de.saldo)}. Abra o app do banco e escreva quanto tem lá agora.
        </p>
        <CampoDeDinheiro
          rotulo={`Quanto tem em ${de.nome}`}
          grande
          negativo
          autoFocus
          valor={saldo}
          aoMudar={setSaldo}
          erro={formulario.erroDe('saldo')}
        />
        {saldo !== null && <p className="texto-suave texto-pequeno">{diferenca === 0 ? 'Já está igual.' : `Vou anotar um ajuste de ${reais(diferenca, { sinal: true })}. Ele não conta como gasto nem como entrada.`}</p>}
        <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
          Acertar saldo
        </Botao>
      </Formulario>
    </Folha>
  );
}
