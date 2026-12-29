import type { ComponentType } from 'react';
import { createHashRouter } from 'react-router';
import { Moldura } from './moldura/Moldura.tsx';
import { NaoAchei, Quebrou } from './moldura/Quebrou.tsx';
import { Abrindo } from './moldura/Abrindo.tsx';
import { ler, apagar, guardar } from './util/guardar.ts';
import { ligarJanelas } from './util/janelas.ts';

const RECARREGOU = 'gastos.recarregou';

/**
 * Carrega a tela só quando ela é aberta. Se o arquivo sumiu (saiu versão nova com o app aberto),
 * recarrega a página uma vez para pegar a atual.
 */
function tela(carregar: () => Promise<{ default: ComponentType }>) {
  return async () => {
    try {
      const modulo = await carregar();
      apagar(RECARREGOU);
      return { Component: modulo.default };
    } catch (erro) {
      if (navigator.onLine && !ler(RECARREGOU)) {
        guardar(RECARREGOU, '1');
        location.reload();
        return new Promise<never>(() => undefined);
      }
      apagar(RECARREGOU);
      throw erro;
    }
  };
}

export const roteador = createHashRouter([
  {
    ErrorBoundary: Quebrou,
    HydrateFallback: Abrindo,
    children: [
      { index: true, lazy: tela(() => import('./telas/publica/Apresentacao.tsx')) },
      { path: 'privacidade', lazy: tela(() => import('./telas/publica/Privacidade.tsx')) },
      { path: 'termos', lazy: tela(() => import('./telas/publica/Termos.tsx')) },
      { path: 'entrar', lazy: tela(() => import('./telas/entrada/Entrar.tsx')) },
      { path: 'criar-conta', lazy: tela(() => import('./telas/entrada/CriarConta.tsx')) },
      { path: 'guardar-codigo', lazy: tela(() => import('./telas/entrada/GuardarCodigo.tsx')) },
      { path: 'primeiros-passos', lazy: tela(() => import('./telas/primeiros-passos/PrimeirosPassos.tsx')) },
      { path: 'recuperar-senha', lazy: tela(() => import('./telas/entrada/RecuperarSenha.tsx')) },
      { path: 'redefinir-senha', lazy: tela(() => import('./telas/entrada/RedefinirSenha.tsx')) },
      {
        Component: Moldura,
        children: [
          {
            // Uma tela que quebra não leva o menu junto.
            ErrorBoundary: Quebrou,
            children: [
              { path: 'inicio', lazy: tela(() => import('./telas/inicio/Inicio.tsx')) },
              { path: 'rapido', lazy: tela(() => import('./telas/anotar/Rapido.tsx')) },
              { path: 'gastos', lazy: tela(() => import('./telas/gastos/Gastos.tsx')) },
              { path: 'contas', lazy: tela(() => import('./telas/contas/Contas.tsx')) },
              { path: 'contas/:id', lazy: tela(() => import('./telas/contas/Extrato.tsx')) },
              { path: 'cartoes', lazy: tela(() => import('./telas/cartoes/Cartoes.tsx')) },
              { path: 'cartoes/:id/:ref?', lazy: tela(() => import('./telas/cartoes/Fatura.tsx')) },
              { path: 'contas-fixas', lazy: tela(() => import('./telas/contas-fixas/ContasFixas.tsx')) },
              { path: 'contas-fixas/:id', lazy: tela(() => import('./telas/contas-fixas/ContaFixa.tsx')) },
              { path: 'reservas', lazy: tela(() => import('./telas/reservas/Reservas.tsx')) },
              { path: 'reservas/:id', lazy: tela(() => import('./telas/reservas/Reserva.tsx')) },
              { path: 'emprestimos', lazy: tela(() => import('./telas/emprestimos/Emprestimos.tsx')) },
              { path: 'emprestimos/:id', lazy: tela(() => import('./telas/emprestimos/Emprestimo.tsx')) },
              { path: 'planejamento', lazy: tela(() => import('./telas/planejamento/Planejamento.tsx')) },
              { path: 'analises', lazy: tela(() => import('./telas/analises/Analises.tsx')) },
              { path: 'assistente', lazy: tela(() => import('./telas/assistente/Assistente.tsx')) },
              { path: 'importar', lazy: tela(() => import('./telas/importar/Importar.tsx')) },
              { path: 'exportar', lazy: tela(() => import('./telas/exportar/Exportar.tsx')) },
              { path: 'planilha', lazy: tela(() => import('./telas/planilha/PlanilhaViva.tsx')) },
              { path: 'registro-automatico', lazy: tela(() => import('./telas/registro/RegistroAutomatico.tsx')) },
              { path: 'categorias', lazy: tela(() => import('./telas/categorias/Categorias.tsx')) },
              { path: 'configuracoes', lazy: tela(() => import('./telas/configuracoes/Configuracoes.tsx')) },
              { path: 'mais', lazy: tela(() => import('./telas/mais/Mais.tsx')) },
              { path: '*', Component: NaoAchei },
            ],
          },
        ],
      },
    ],
  },
]);
ligarJanelas(roteador);
