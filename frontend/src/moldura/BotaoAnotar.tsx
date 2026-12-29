import { Plus } from 'lucide-react';
import { abrirAnotar } from '../telas/anotar/abrir.ts';
import { Icone } from '../ui/Icone.tsx';
import { classes } from '../util/texto.ts';

/** O botão mais usado do app. Só o sinal de mais na barra de baixo; com o nome no menu do lado. */
export const BotaoAnotar = ({ comNome = false }: { comNome?: boolean }) => (
  <button type="button" className={classes('botao-anotar vidro-cor', comNome && 'botao-anotar-nome')} aria-label={comNome ? undefined : 'Anotar gasto'} onClick={() => abrirAnotar()}>
    <Icone de={Plus} tamanho={comNome ? 'normal' : 'grande'} forte />
    {comNome && 'Anotar'}
  </button>
);
