import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import Trabalhador from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker';
import type { PaginaDoPdf } from './extratoEmPdf.ts';
import { lerPdf } from './pdf.ts';

/** O leitor de PDF trabalha à parte, para a tela não travar, e é encerrado no fim. */
export async function abrirPdf(bytes: Uint8Array, senha: string | undefined): Promise<PaginaDoPdf[]> {
  const porta = new Trabalhador();
  const trabalhador = pdfjs.PDFWorker.create({ port: porta });
  try {
    return await lerPdf(pdfjs, bytes, senha, trabalhador);
  } finally {
    trabalhador.destroy();
    porta.terminate();
  }
}
