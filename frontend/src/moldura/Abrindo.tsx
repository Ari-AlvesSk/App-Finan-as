import { marca } from '../marca.ts';

/** Igual à abertura do index.html: a troca do HTML pelo app não aparece. */
export function Abrindo() {
  return (
    <div className="abertura" role="status">
      <img src="./icone.svg" alt="" width="64" height="64" />
      <p>Abrindo {marca.nome}...</p>
    </div>
  );
}
