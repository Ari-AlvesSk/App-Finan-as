import { MAIOR_ANEXO, TIPOS_DE_ANEXO } from '../../contrato/index.ts';
import { ArquivoRecusado } from '../../leitura/recusas.ts';
import type { Anexo } from './conversa.ts';

/** Prepara a foto ou o PDF para ir junto da mensagem. */

export const ACEITA = TIPOS_DE_ANEXO.join(',');
/** Lado maior da foto. Mais que isso só deixa o envio lento: o texto do cupom já fica legível. */
const LADO = 2000;
const GRANDE = 1_500_000;

export async function prepararAnexo(arquivo: File): Promise<Anexo> {
  const tipo = TIPOS_DE_ANEXO.find((t) => t === arquivo.type);
  if (!tipo) throw new ArquivoRecusado('Mande uma foto (JPG, PNG ou WebP) ou um PDF.');
  let conteudo: Blob = arquivo;
  let final: Anexo['tipo'] = tipo;
  if (tipo !== 'application/pdf' && arquivo.size > GRANDE) {
    const menor = await diminuir(arquivo).catch(() => null);
    if (menor && menor.size < arquivo.size) {
      conteudo = menor;
      final = 'image/jpeg';
    }
  }
  if (conteudo.size > MAIOR_ANEXO) throw new ArquivoRecusado(tipo === 'application/pdf' ? 'Este PDF passa de 5 MB. Se for extrato ou fatura, use Importar extrato.' : 'Esta foto passa de 5 MB. Tire uma foto menor.');
  return { nome: arquivo.name.slice(-120) || 'arquivo', tipo: final, dados: await paraBase64(conteudo) };
}

async function diminuir(arquivo: File): Promise<Blob | null> {
  const imagem = await createImageBitmap(arquivo);
  const escala = Math.min(1, LADO / Math.max(imagem.width, imagem.height));
  const tela = document.createElement('canvas');
  tela.width = Math.round(imagem.width * escala);
  tela.height = Math.round(imagem.height * escala);
  tela.getContext('2d')?.drawImage(imagem, 0, 0, tela.width, tela.height);
  imagem.close();
  return new Promise((pronto) => tela.toBlob(pronto, 'image/jpeg', 0.85));
}

const paraBase64 = (blob: Blob): Promise<string> =>
  new Promise((pronto, falhou) => {
    const leitor = new FileReader();
    leitor.onload = () => pronto(String(leitor.result).replace(/^[^,]*,/, ''));
    leitor.onerror = () => falhou(new ArquivoRecusado('Não consegui abrir este arquivo.'));
    leitor.readAsDataURL(blob);
  });
