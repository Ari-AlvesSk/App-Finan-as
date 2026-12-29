import {
  Baby, BadgeCheck, BadgeDollarSign, Banknote, Bed, Beef, Beer, BookOpen, Briefcase, Building, Bus, Camera, Car, CarTaxiFront, Carrot, Church,
  CircleDollarSign, CircleEllipsis, CirclePlus, Clapperboard, Coffee, CreditCard, Croissant, Droplets, Dumbbell, EighthNotes, Ellipsis, Flame, Fuel, Gamepad2,
  Gift, GraduationCap, Hammer, HandCoins, HeartPulse, House, KeyRound, Landmark, Laptop, Lightbulb, type LucideIcon, Motorbike, Palette, ParkingMeter,
  PartyPopper, PawPrint, Percent, PiggyBank, Pill, Plane, Receipt, Repeat, School, Scissors, ShieldPlus, Shirt, ShoppingBag, ShoppingCart, Smartphone, Sofa,
  Sparkles, Star, Stethoscope, Store, Target, Ticket, Trees, TrendingUp, Tv, Umbrella, Undo2, Utensils, Wallet, Wifi, Wrench,
} from 'lucide-react';
import type { Icone as NomeDoIcone } from '../contrato/index.ts';

/** O desenho de cada nome de ícone do contrato. Faltou um, o TypeScript reclama. */
export const DESENHOS: Record<NomeDoIcone, LucideIcon> = {
  'shopping-cart': ShoppingCart, carrot: Carrot, beef: Beef, croissant: Croissant, utensils: Utensils, motorbike: Motorbike, coffee: Coffee, beer: Beer, house: House,
  'key-round': KeyRound, building: Building, lightbulb: Lightbulb, droplets: Droplets, flame: Flame, wifi: Wifi, hammer: Hammer, car: Car, fuel: Fuel,
  'car-taxi-front': CarTaxiFront, bus: Bus, 'parking-meter': ParkingMeter, wrench: Wrench, 'heart-pulse': HeartPulse, pill: Pill, stethoscope: Stethoscope,
  'shield-plus': ShieldPlus, dumbbell: Dumbbell, repeat: Repeat, 'shopping-bag': ShoppingBag, shirt: Shirt, smartphone: Smartphone, sparkles: Sparkles,
  'party-popper': PartyPopper, clapperboard: Clapperboard, 'gamepad-2': Gamepad2, plane: Plane, 'graduation-cap': GraduationCap, school: School, 'book-open': BookOpen,
  baby: Baby, 'paw-print': PawPrint, gift: Gift, landmark: Landmark, receipt: Receipt, umbrella: Umbrella, 'hand-coins': HandCoins, 'trending-up': TrendingUp,
  'circle-ellipsis': CircleEllipsis, wallet: Wallet, briefcase: Briefcase, store: Store, 'badge-dollar-sign': BadgeDollarSign, percent: Percent, 'undo-2': Undo2,
  'piggy-bank': PiggyBank, target: Target, camera: Camera, 'eighth-notes': EighthNotes, palette: Palette, scissors: Scissors, church: Church, trees: Trees, tv: Tv,
  laptop: Laptop, sofa: Sofa, bed: Bed, star: Star, 'circle-dollar-sign': CircleDollarSign, banknote: Banknote, 'credit-card': CreditCard, 'badge-check': BadgeCheck,
  'circle-plus': CirclePlus, ellipsis: Ellipsis, ticket: Ticket,
};

/** Tamanhos em pixels de desenho. Crescem junto com a letra, porque o CSS usa rem. */
const TAMANHOS = { mini: 0.875, pequeno: 1.0625, normal: 1.3125, medio: 1.4375, grande: 1.75, enorme: 2.5 } as const;
export type TamanhoDoIcone = keyof typeof TAMANHOS;

/** Todo ícone do app passa por aqui: enfeite para quem vê, silêncio para o leitor de tela. */
export function Icone({ de: Desenho, tamanho = 'normal', forte = false }: { de: LucideIcon; tamanho?: TamanhoDoIcone; forte?: boolean }) {
  const rem = `${TAMANHOS[tamanho]}rem`;
  return <Desenho aria-hidden="true" focusable="false" className="icone" style={{ width: rem, height: rem }} strokeWidth={forte ? 2.4 : 2} />;
}

/** Desenho dentro de um quadradinho, no começo de uma linha. */
export const Ladrilho = ({ de, tom = 'neutro' }: { de: LucideIcon; tom?: 'neutro' | 'marca' | 'bom' | 'atencao' | 'ruim' }) => (
  <span className={`ladrilho ladrilho-${tom}`}>
    <Icone de={de} />
  </span>
);
