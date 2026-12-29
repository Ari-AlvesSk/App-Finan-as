import { LogOut } from 'lucide-react';
import { useState } from 'react';
import { Botao } from '../ui/Botao.tsx';
import { sair } from './sair.ts';

export function BotaoDeSair() {
  const [saindo, setSaindo] = useState(false);
  return (
    <Botao
      icone={LogOut}
      largo
      ocupado={saindo}
      onClick={() => {
        setSaindo(true);
        // A pessoa pode desistir: ainda há anotação para enviar.
        void sair().finally(() => setSaindo(false));
      }}
    >
      Sair da conta
    </Botao>
  );
}
