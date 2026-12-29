/** Bytes viram texto. Muito banco ainda grava no padrão antigo do Windows, e aí "ção" viraria "Ã§Ã£o". */
export function decodificar(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

const SEPARADORES = [';', '\t', ',', '|'] as const;

/** Separa um CSV em linhas e células. Descobre sozinho o separador e respeita as aspas. */
export function separarCsv(texto: string): string[][] {
  const comeco = texto.slice(0, 20_000);
  let separador: string = ';';
  let melhor = 0;
  for (const s of SEPARADORES) {
    // Vale o que aparece o mesmo número de vezes em mais linhas.
    const vezes = new Map<number, number>();
    for (const linha of cortar(comeco, s).slice(0, 60)) if (linha.length > 1) vezes.set(linha.length, (vezes.get(linha.length) ?? 0) + 1);
    const nota = Math.max(0, ...[...vezes].map(([colunas, linhas]) => linhas * (colunas - 1)));
    if (nota > melhor) [separador, melhor] = [s, nota];
  }
  return cortar(texto, separador);
}

function cortar(texto: string, separador: string): string[][] {
  const linhas: string[][] = [];
  let linha: string[] = [];
  let celula = '';
  let aspas = false;
  const fecharCelula = () => {
    linha.push(celula.trim());
    celula = '';
  };
  const fecharLinha = () => {
    fecharCelula();
    if (linha.some((c) => c !== '')) linhas.push(linha);
    linha = [];
  };
  for (let i = 0; i < texto.length; i++) {
    const c = texto.charAt(i);
    if (aspas) {
      if (c !== '"') celula += c;
      else if (texto.charAt(i + 1) === '"') {
        celula += '"';
        i++;
      } else aspas = false;
    } else if (c === '"' && celula.trim() === '') {
      celula = '';
      aspas = true;
    } else if (c === separador) fecharCelula();
    else if (c === '\n') fecharLinha();
    else if (c !== '\r') celula += c;
  }
  fecharLinha();
  return linhas;
}
