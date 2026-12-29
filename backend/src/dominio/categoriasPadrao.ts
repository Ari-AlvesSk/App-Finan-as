import type { GrupoDeOrcamento } from './planejamento.ts';

export interface CategoriaPadrao {
  chave: string;
  nome: string;
  icone: string;
  cor: string;
  grupo: GrupoDeOrcamento | null;
  filhas?: readonly Omit<CategoriaPadrao, 'filhas' | 'cor'>[];
}

/** Categorias criadas no cadastro. A pessoa pode renomear, arquivar, criar e aninhar. */
export const DESPESAS_PADRAO: readonly CategoriaPadrao[] = [
  {
    chave: 'mercado',
    nome: 'Mercado',
    icone: 'shopping-cart',
    cor: 'verde',
    grupo: 'necessidade',
    filhas: [
      { chave: 'feira', nome: 'Feira e hortifruti', icone: 'carrot', grupo: 'necessidade' },
      { chave: 'acougue', nome: 'Açougue', icone: 'beef', grupo: 'necessidade' },
      { chave: 'padaria', nome: 'Padaria', icone: 'croissant', grupo: 'necessidade' },
    ],
  },
  {
    chave: 'comer_fora',
    nome: 'Comer fora',
    icone: 'utensils',
    cor: 'laranja',
    grupo: 'desejo',
    filhas: [
      { chave: 'restaurante', nome: 'Restaurante', icone: 'utensils', grupo: 'desejo' },
      { chave: 'delivery', nome: 'Delivery', icone: 'motorbike', grupo: 'desejo' },
      { chave: 'lanche', nome: 'Lanche e café', icone: 'coffee', grupo: 'desejo' },
      { chave: 'bar', nome: 'Bar', icone: 'beer', grupo: 'desejo' },
    ],
  },
  {
    chave: 'casa',
    nome: 'Casa',
    icone: 'house',
    cor: 'azul',
    grupo: 'necessidade',
    filhas: [
      { chave: 'aluguel', nome: 'Aluguel ou prestação', icone: 'key-round', grupo: 'necessidade' },
      { chave: 'condominio', nome: 'Condomínio', icone: 'building', grupo: 'necessidade' },
      { chave: 'luz', nome: 'Luz', icone: 'lightbulb', grupo: 'necessidade' },
      { chave: 'agua', nome: 'Água', icone: 'droplets', grupo: 'necessidade' },
      { chave: 'gas', nome: 'Gás', icone: 'flame', grupo: 'necessidade' },
      { chave: 'internet', nome: 'Internet e celular', icone: 'wifi', grupo: 'necessidade' },
      { chave: 'manutencao', nome: 'Móveis e consertos', icone: 'hammer', grupo: 'desejo' },
    ],
  },
  {
    chave: 'transporte',
    nome: 'Transporte',
    icone: 'car',
    cor: 'turquesa',
    grupo: 'necessidade',
    filhas: [
      { chave: 'combustivel', nome: 'Combustível', icone: 'fuel', grupo: 'necessidade' },
      { chave: 'app_transporte', nome: 'Carro por aplicativo', icone: 'car-taxi-front', grupo: 'necessidade' },
      { chave: 'onibus', nome: 'Ônibus e metrô', icone: 'bus', grupo: 'necessidade' },
      { chave: 'estacionamento', nome: 'Estacionamento e pedágio', icone: 'parking-meter', grupo: 'necessidade' },
      { chave: 'veiculo', nome: 'Manutenção e documentos', icone: 'wrench', grupo: 'necessidade' },
    ],
  },
  {
    chave: 'saude',
    nome: 'Saúde',
    icone: 'heart-pulse',
    cor: 'vermelho',
    grupo: 'necessidade',
    filhas: [
      { chave: 'farmacia', nome: 'Farmácia', icone: 'pill', grupo: 'necessidade' },
      { chave: 'medico', nome: 'Médico e exames', icone: 'stethoscope', grupo: 'necessidade' },
      { chave: 'plano_saude', nome: 'Plano de saúde', icone: 'shield-plus', grupo: 'necessidade' },
      { chave: 'academia', nome: 'Academia e esporte', icone: 'dumbbell', grupo: 'desejo' },
    ],
  },
  { chave: 'assinaturas', nome: 'Assinaturas', icone: 'repeat', cor: 'violeta', grupo: 'desejo' },
  {
    chave: 'compras',
    nome: 'Compras',
    icone: 'shopping-bag',
    cor: 'rosa',
    grupo: 'desejo',
    filhas: [
      { chave: 'roupas', nome: 'Roupas e calçados', icone: 'shirt', grupo: 'desejo' },
      { chave: 'eletronicos', nome: 'Eletrônicos', icone: 'smartphone', grupo: 'desejo' },
    ],
  },
  { chave: 'beleza', nome: 'Cuidados pessoais', icone: 'scissors', cor: 'ambar', grupo: 'desejo' },
  {
    chave: 'lazer',
    nome: 'Lazer',
    icone: 'party-popper',
    cor: 'amarelo',
    grupo: 'desejo',
    filhas: [
      { chave: 'cinema', nome: 'Cinema, shows e festas', icone: 'ticket', grupo: 'desejo' },
      { chave: 'jogos', nome: 'Jogos', icone: 'gamepad-2', grupo: 'desejo' },
    ],
  },
  { chave: 'viagem', nome: 'Viagem', icone: 'plane', cor: 'anil', grupo: 'desejo' },
  {
    chave: 'educacao',
    nome: 'Educação',
    icone: 'graduation-cap',
    cor: 'azul',
    grupo: 'necessidade',
    filhas: [
      { chave: 'escola', nome: 'Escola e faculdade', icone: 'school', grupo: 'necessidade' },
      { chave: 'cursos', nome: 'Cursos e livros', icone: 'book-open', grupo: 'necessidade' },
    ],
  },
  { chave: 'filhos', nome: 'Filhos', icone: 'baby', cor: 'rosa', grupo: 'necessidade' },
  { chave: 'pets', nome: 'Pets', icone: 'paw-print', cor: 'marrom', grupo: 'necessidade' },
  { chave: 'presentes', nome: 'Presentes e doações', icone: 'gift', cor: 'vermelho', grupo: 'desejo' },
  {
    chave: 'impostos',
    nome: 'Impostos e taxas',
    icone: 'landmark',
    cor: 'cinza',
    grupo: 'necessidade',
    filhas: [{ chave: 'tarifas', nome: 'Tarifas, juros e multas', icone: 'receipt', grupo: 'necessidade' }],
  },
  { chave: 'seguros', nome: 'Seguros', icone: 'umbrella', cor: 'esmeralda', grupo: 'necessidade' },
  { chave: 'dividas', nome: 'Dívidas e financiamentos', icone: 'hand-coins', cor: 'marrom', grupo: 'necessidade' },
  { chave: 'investimentos', nome: 'Investimentos', icone: 'trending-up', cor: 'esmeralda', grupo: 'poupanca' },
  { chave: 'outros', nome: 'Outros', icone: 'ellipsis', cor: 'cinza', grupo: 'desejo' },
];

export const RECEITAS_PADRAO: readonly CategoriaPadrao[] = [
  { chave: 'salario', nome: 'Salário', icone: 'briefcase', cor: 'verde', grupo: null },
  { chave: 'extras', nome: 'Trabalhos extras', icone: 'laptop', cor: 'esmeralda', grupo: null },
  { chave: 'vendas', nome: 'Vendas', icone: 'store', cor: 'turquesa', grupo: null },
  { chave: 'beneficios', nome: 'Benefícios e aposentadoria', icone: 'badge-check', cor: 'azul', grupo: null },
  { chave: 'rendimentos', nome: 'Rendimentos', icone: 'trending-up', cor: 'anil', grupo: null },
  { chave: 'reembolsos', nome: 'Reembolsos', icone: 'undo-2', cor: 'ambar', grupo: null },
  { chave: 'presentes_recebidos', nome: 'Presentes recebidos', icone: 'gift', cor: 'rosa', grupo: null },
  { chave: 'outras_receitas', nome: 'Outras entradas', icone: 'circle-plus', cor: 'cinza', grupo: null },
];

/** Estas nunca somem: é para onde vai o que ninguém classificou. */
export const CHAVE_OUTROS = 'outros';
export const CHAVE_OUTRAS_RECEITAS = 'outras_receitas';

export const chaveReserva = (tipo: 'despesa' | 'receita'): string =>
  tipo === 'despesa' ? CHAVE_OUTROS : CHAVE_OUTRAS_RECEITAS;

/** Categoria mãe de uma chave padrão, para quando a pessoa arquivou a filha. */
export const MAE_DA_CHAVE: ReadonlyMap<string, string> = new Map(
  DESPESAS_PADRAO.flatMap((m) => (m.filhas ?? []).map((f) => [f.chave, m.chave] as const)),
);
