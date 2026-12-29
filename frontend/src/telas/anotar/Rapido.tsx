import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { lerDinheiro } from '../../util/dinheiro.ts';
import { abrirAnotar } from './abrir.ts';

/** #/rapido?valor=&descricao= abre o Início já com a janela de anotar por cima. */
export default function Rapido() {
  const [busca] = useSearchParams();
  const ir = useNavigate();
  useEffect(() => {
    abrirAnotar({ valor: lerDinheiro(busca.get('valor') ?? ''), descricao: (busca.get('descricao') ?? '').slice(0, 80) });
    void ir('/inicio', { replace: true });
  }, [busca, ir]);
  return null;
}
