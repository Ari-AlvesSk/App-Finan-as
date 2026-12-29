import { type CSSProperties, useId } from 'react';
import { CORES, type Cor, ICONES, INSTITUICOES, type Icone as NomeDoIcone } from '../contrato/index.ts';
import { Seletor } from './Campos.tsx';
import { DESENHOS, Icone } from './Icone.tsx';

const BANCOS = [...INSTITUICOES].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map((i) => ({ valor: i.chave, rotulo: i.nome }));
export const nomeDoBanco = (chave: string | null): string | undefined => INSTITUICOES.find((i) => i.chave === chave)?.nome;

export const CampoDeBanco = ({ valor, aoMudar, rotulo = 'Banco', erro }: { valor: string | null; aoMudar: (chave: string | null) => void; rotulo?: string; erro?: string | undefined }) => (
  <Seletor rotulo={rotulo} vazio="Outro ou nenhum" valor={valor ?? ''} opcoes={BANCOS} aoMudar={(v) => aoMudar(v || null)} erro={erro} />
);

const NOMES_DAS_CORES: Record<Cor, string> = {
  cinza: 'Cinza', vermelho: 'Vermelho', laranja: 'Laranja', ambar: 'Âmbar', amarelo: 'Amarelo', lima: 'Lima', verde: 'Verde',
  esmeralda: 'Esmeralda', turquesa: 'Turquesa', azul: 'Azul', anil: 'Anil', violeta: 'Violeta', rosa: 'Rosa', marrom: 'Marrom',
};
const pintar = (cor: Cor) => ({ '--cor': `var(--cat-${cor})`, '--cor-fundo': `var(--cat-${cor}-fundo)` }) as CSSProperties;

export function EscolhaDeCor({ valor, aoMudar, rotulo = 'Cor' }: { valor: Cor | null; aoMudar: (c: Cor) => void; rotulo?: string }) {
  const nome = useId();
  return (
    <fieldset className="campo">
      <legend className="campo-rotulo">{rotulo}</legend>
      <div className="cores">
        {CORES.map((c) => (
          <label key={c} className="cor" style={pintar(c)} title={NOMES_DAS_CORES[c]}>
            <input type="radio" name={nome} value={c} checked={c === valor} onChange={() => aoMudar(c)} />
            <span className="so-leitor">{NOMES_DAS_CORES[c]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

const NOMES_DOS_ICONES: Record<NomeDoIcone, string> = {
  'shopping-cart': 'Carrinho de compras', carrot: 'Cenoura', beef: 'Carne', croissant: 'Pão', utensils: 'Talheres', motorbike: 'Entrega', coffee: 'Café', beer: 'Cerveja',
  house: 'Casa', 'key-round': 'Chave', building: 'Prédio', lightbulb: 'Luz', droplets: 'Água', flame: 'Fogo', wifi: 'Internet', hammer: 'Martelo',
  car: 'Carro', fuel: 'Combustível', 'car-taxi-front': 'Táxi', bus: 'Ônibus', 'parking-meter': 'Estacionamento', wrench: 'Chave de boca',
  'heart-pulse': 'Saúde', pill: 'Remédio', stethoscope: 'Médico', 'shield-plus': 'Plano de saúde', dumbbell: 'Academia', repeat: 'Repetir', 'shopping-bag': 'Sacola', shirt: 'Roupa',
  smartphone: 'Celular', sparkles: 'Beleza', 'party-popper': 'Festa', clapperboard: 'Cinema', 'gamepad-2': 'Jogo', plane: 'Avião', 'graduation-cap': 'Formatura', school: 'Escola',
  'book-open': 'Livro', baby: 'Bebê', 'paw-print': 'Bicho', gift: 'Presente', landmark: 'Banco', receipt: 'Recibo', umbrella: 'Guarda-chuva', 'hand-coins': 'Moedas na mão',
  'trending-up': 'Subindo', 'circle-ellipsis': 'Reticências', wallet: 'Carteira', briefcase: 'Trabalho', store: 'Loja', 'badge-dollar-sign': 'Selo de dinheiro',
  percent: 'Porcentagem', 'undo-2': 'Devolução', 'piggy-bank': 'Cofrinho', target: 'Alvo', camera: 'Câmera', 'eighth-notes': 'Música', palette: 'Pintura', scissors: 'Tesoura',
  church: 'Igreja', trees: 'Árvores', tv: 'Televisão', laptop: 'Computador', sofa: 'Sofá', bed: 'Cama', star: 'Estrela', 'circle-dollar-sign': 'Moeda', banknote: 'Nota de dinheiro',
  'credit-card': 'Cartão', 'badge-check': 'Selo', 'circle-plus': 'Mais', ellipsis: 'Três pontos', ticket: 'Ingresso',
};

export function EscolhaDeIcone({ valor, cor, aoMudar, rotulo = 'Desenho' }: { valor: NomeDoIcone; cor: Cor; aoMudar: (i: NomeDoIcone) => void; rotulo?: string }) {
  const nome = useId();
  return (
    <fieldset className="campo">
      <legend className="campo-rotulo">{rotulo}</legend>
      <div className="icones" style={pintar(cor)}>
        {ICONES.map((i) => (
          <label key={i} className="icone-opcao" title={NOMES_DOS_ICONES[i]}>
            <input type="radio" name={nome} value={i} checked={i === valor} onChange={() => aoMudar(i)} />
            <Icone de={DESENHOS[i]} />
            <span className="so-leitor">{NOMES_DOS_ICONES[i]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
