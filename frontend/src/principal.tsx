import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import * as z from 'zod';
import './estilo/tokens.css';
import './estilo/base.css';
import './ui/estilo/kit.css';
import { App } from './App.tsx';
import { consultas } from './api/consultas.ts';
import { acordar } from './api/servidor.ts';
import { ligarTelasGuardadas } from './api/telasGuardadas.ts';
import { mensagemDoZod } from './contrato/index.ts';
import { ligarAplicativo } from './moldura/aplicativo.ts';
import { ligarVidro } from './ui/vidro.ts';
import { acompanharTeclado } from './util/tela.ts';

// Os formulários falam as mesmas frases da API.
z.config({ customError: mensagemDoZod });

// O servidor grátis dorme: chamar logo que o app abre, antes de a pessoa pedir qualquer coisa.
void acordar();
ligarTelasGuardadas();
ligarAplicativo();
acompanharTeclado();
ligarVidro();

const raiz = document.getElementById('raiz');
if (raiz) {
  createRoot(raiz).render(
    <StrictMode>
      <QueryClientProvider client={consultas}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  );
}
