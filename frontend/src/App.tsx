import { RouterProvider } from 'react-router/dom';
import { useAplicarTema } from './api/pessoa.ts';
import { roteador } from './rotas.tsx';
import { Avisos } from './ui/Avisos.tsx';
import { Perguntas } from './ui/Perguntas.tsx';

export function App() {
  useAplicarTema();
  return (
    <>
      <RouterProvider router={roteador} />
      <Perguntas />
      <Avisos />
    </>
  );
}
