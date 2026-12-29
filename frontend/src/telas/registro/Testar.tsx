import { FlaskConical } from 'lucide-react';
import { useState } from 'react';
import { useReferencias } from '../../api/referencias.ts';
import type { RespostaDaRota } from '../../contrato/index.ts';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeDinheiro, CampoDeObservacao, CampoDeTexto } from '../../ui/Campos.tsx';
import { Dinheiro } from '../../ui/Dinheiro.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Recado, Soma, Somas } from '../../ui/Pecas.tsx';
import { dataInteira } from '../../util/datas.ts';
import { semQuebrar } from '../../util/texto.ts';
import type { Sistema } from './RegistroAutomatico.tsx';

/** Mostra o que o app entenderia de uma compra, sem anotar nada. */
export function Testar({ sistema }: { sistema: Sistema }) {
  const refs = useReferencias();
  const formulario = useFormulario();
  const [valor, setValor] = useState<number | null>(null);
  const [lugar, setLugar] = useState('');
  const [texto, setTexto] = useState('');
  const [teste, setTeste] = useState<RespostaDaRota<'testarCaptura'> | null>(null);
  const testar = async () => {
    if (sistema === 'iphone' && !valor) return formulario.recusar({ valor: 'Escreva um valor.' });
    if (sistema === 'android' && texto.trim() === '') return formulario.recusar({ texto: 'Cole o aviso do banco.' });
    const r = await formulario.enviar('testarCaptura', { corpo: sistema === 'iphone' ? { valor: (valor ?? 0) / 100, estabelecimento: lugar } : { texto } });
    if (r) setTeste(r);
  };
  const e = teste?.entendido;
  return (
    <Formulario de={formulario} aoEnviar={testar}>
      <p className="texto-suave">Veja como uma compra entraria. O teste não anota nada.</p>
      {sistema === 'iphone' ? (
        <>
          <CampoDeDinheiro rotulo="Valor da compra" valor={valor} aoMudar={setValor} erro={formulario.erroDe('valor')} />
          <CampoDeTexto rotulo="Nome da loja" valor={lugar} aoMudar={setLugar} maxLength={200} erro={formulario.erroDe('estabelecimento')} placeholder="Padaria do Zé" />
        </>
      ) : (
        <CampoDeObservacao rotulo="Um aviso do seu banco" valor={texto} aoMudar={setTexto} maxLength={1000} erro={formulario.erroDe('texto')} placeholder="Compra de R$ 24,90 aprovada em Padaria do Zé" dica="Copie de uma notificação de compra e cole aqui." />
      )}
      {teste && (
        <div role="status">
          <Recado tom={e && !e.revisar ? 'bom' : 'info'}>{semQuebrar(teste.mensagem)}</Recado>
        </div>
      )}
      {e && (
        <Somas>
          <Soma rotulo="Valor">
            <Dinheiro valor={e.valor} />
          </Soma>
          <Soma rotulo="Nome">{e.descricao}</Soma>
          <Soma rotulo="Data">{dataInteira(e.data)}</Soma>
          <Soma rotulo={e.cartaoId ? 'Cartão' : 'Conta'}>{refs.nomeDe(e) || 'A escolher'}</Soma>
          <Soma rotulo="Categoria">{refs.categoria(e.categoriaId)?.nome ?? 'A escolher'}</Soma>
        </Somas>
      )}
      <Botao type="submit" largo icone={FlaskConical} ocupado={formulario.ocupado}>
        Testar
      </Botao>
    </Formulario>
  );
}
