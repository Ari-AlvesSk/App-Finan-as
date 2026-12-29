import type { Pedaco, PaginaDoPdf } from './extratoEmPdf.ts';
import { ArquivoRecusado, PedeSenha } from './recusas.ts';

type Pdfjs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
type Trabalhador = InstanceType<Pdfjs['PDFWorker']>;

const MAXIMO_DE_PAGINAS = 120;

/** Tira o texto de um PDF, com a posição de cada pedaço. A senha só abre o arquivo aqui e não vai para lugar nenhum. */
export async function lerPdf(pdfjs: Pdfjs, bytes: Uint8Array, senha: string | undefined, trabalhador?: Trabalhador): Promise<PaginaDoPdf[]> {
  const tarefa = pdfjs.getDocument({ data: bytes, disableFontFace: true, useSystemFonts: false, useWasm: false, verbosity: 0, ...(senha === undefined ? {} : { password: senha }), ...(trabalhador ? { worker: trabalhador } : {}) });
  try {
    const documento = await tarefa.promise;
    const paginas: PaginaDoPdf[] = [];
    for (let n = 1; n <= Math.min(documento.numPages, MAXIMO_DE_PAGINAS); n++) {
      const pagina = await documento.getPage(n);
      const { items } = await pagina.getTextContent();
      const letras = items.flatMap((i) => {
        if (!('str' in i) || i.str.trim() === '') return [];
        const [, inclinado = 0, , , x = 0, y = 0] = i.transform as number[];
        // Texto em pé é código de barras ou margem.
        return Math.abs(inclinado) > 0.01 ? [] : [{ texto: i.str, x, y, direita: x + i.width, altura: i.height || 8 }];
      });
      paginas.push({ largura: pagina.getViewport({ scale: 1 }).width, linhas: emLinhas(letras) });
      pagina.cleanup();
    }
    return paginas;
  } catch (erro) {
    if (erro instanceof Error && erro.name === 'PasswordException') throw new PedeSenha(senha !== undefined);
    throw new ArquivoRecusado('Não consegui abrir este PDF. Ele pode estar com defeito. Baixe de novo no app do banco.');
  } finally {
    await tarefa.destroy();
  }
}

type Letras = Pedaco & { y: number; altura: number };
function emLinhas(letras: Letras[]): Pedaco[][] {
  const linhas: { y: number; altura: number; partes: Letras[] }[] = [];
  for (const l of letras.sort((a, b) => b.y - a.y)) {
    const atual = linhas.at(-1);
    if (atual && Math.abs(atual.y - l.y) <= Math.max(2, Math.min(atual.altura, l.altura) * 0.4)) atual.partes.push(l);
    else linhas.push({ y: l.y, altura: l.altura, partes: [l] });
  }
  return linhas.map(({ partes }) => {
    const saida: Letras[] = [];
    for (const p of partes.sort((a, b) => a.x - b.x)) {
      const antes = saida.at(-1);
      const vao = antes ? p.x - antes.direita : Infinity;
      if (antes && vao < p.altura * 0.9) {
        antes.texto += (vao > p.altura * 0.12 ? ' ' : '') + p.texto;
        antes.direita = Math.max(antes.direita, p.direita);
      } else saida.push({ ...p });
    }
    return saida.map(({ texto, x, direita }) => ({ texto, x, direita }));
  });
}
