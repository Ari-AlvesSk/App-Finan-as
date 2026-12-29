import { CalendarClock, ChartColumn, CreditCard, FileDown, FileUp, HandCoins, House, LayoutGrid, type LucideIcon, MessageCircle, PiggyBank, ReceiptText, Settings, Sheet, Tags, Target, Wallet, Zap } from 'lucide-react';

export interface ItemDoMenu {
  para: string;
  nome: string;
  icone: LucideIcon;
}
export interface GrupoDoMenu {
  titulo: string | null;
  itens: readonly ItemDoMenu[];
}

const INICIO: ItemDoMenu = { para: '/inicio', nome: 'Início', icone: House };
const GASTOS: ItemDoMenu = { para: '/gastos', nome: 'Gastos', icone: ReceiptText };
const ANALISES: ItemDoMenu = { para: '/analises', nome: 'Análises', icone: ChartColumn };
const MAIS: ItemDoMenu = { para: '/mais', nome: 'Mais', icone: LayoutGrid };

/** Tudo o que existe no app, na ordem do menu lateral. A tela Mais mostra os mesmos grupos. */
export const MENU: readonly GrupoDoMenu[] = [
  { titulo: null, itens: [INICIO, GASTOS, { para: '/assistente', nome: 'Assistente', icone: MessageCircle }] },
  {
    titulo: 'Seu dinheiro',
    itens: [
      { para: '/contas', nome: 'Contas', icone: Wallet },
      { para: '/cartoes', nome: 'Cartões', icone: CreditCard },
      { para: '/contas-fixas', nome: 'Contas fixas', icone: CalendarClock },
      { para: '/reservas', nome: 'Reservas', icone: PiggyBank },
      { para: '/emprestimos', nome: 'Empréstimos', icone: HandCoins },
    ],
  },
  { titulo: 'Planejar', itens: [{ para: '/planejamento', nome: 'Planejamento', icone: Target }, ANALISES] },
  {
    titulo: 'Seus dados',
    itens: [
      { para: '/importar', nome: 'Importar extrato', icone: FileUp },
      { para: '/exportar', nome: 'Exportar', icone: FileDown },
      { para: '/planilha', nome: 'Planilha viva', icone: Sheet },
      { para: '/registro-automatico', nome: 'Registro automático', icone: Zap },
    ],
  },
  {
    titulo: 'Ajustes',
    itens: [
      { para: '/categorias', nome: 'Categorias', icone: Tags },
      { para: '/configuracoes', nome: 'Configurações', icone: Settings },
    ],
  },
];

/** O menu do celular. O botão de anotar fica ao lado, fora dele. */
export const BARRA: readonly ItemDoMenu[] = [INICIO, GASTOS, ANALISES, MAIS];

export const estaEm = (pathname: string, para: string): boolean => pathname === para || pathname.startsWith(`${para}/`);
