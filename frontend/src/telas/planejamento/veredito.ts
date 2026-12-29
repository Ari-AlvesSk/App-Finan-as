import { CircleCheck, CircleX, type LucideIcon, TriangleAlert } from 'lucide-react';
import type { Simulacao } from '../../contrato/index.ts';
import type { Tom } from '../../ui/Pecas.tsx';

/** Como o app diz se uma compra cabe. O mesmo na tela Posso comprar e no assistente. */
export const RESPOSTA: Record<Simulacao['veredito'], { titulo: string; curto: string; tom: Tom; icone: LucideIcon }> = {
  cabe: { titulo: 'Cabe no bolso', curto: 'Cabe', tom: 'bom', icone: CircleCheck },
  apertado: { titulo: 'Cabe, mas aperta', curto: 'Aperta', tom: 'atencao', icone: TriangleAlert },
  nao_cabe: { titulo: 'Não cabe agora', curto: 'Não cabe', tom: 'ruim', icone: CircleX },
};
