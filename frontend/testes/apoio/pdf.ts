import { createHash } from 'node:crypto';

/** Monta um PDF de verdade, com texto posicionado e, se pedir, com senha. Só para os testes. */

export type Texto = readonly [x: number, y: number, texto: string];

const PREENCHER = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');
const md5 = (...partes: Uint8Array[]) => {
  const h = createHash('md5');
  for (const p of partes) h.update(p);
  return h.digest();
};
function rc4(chave: Uint8Array, dados: Uint8Array): Buffer {
  const s = Array.from({ length: 256 }, (_, i) => i);
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + (s[i] ?? 0) + (chave[i % chave.length] ?? 0)) & 255;
    [s[i], s[j]] = [s[j] ?? 0, s[i] ?? 0];
  }
  const saida = Buffer.alloc(dados.length);
  let i = 0;
  j = 0;
  for (const [k, d] of dados.entries()) {
    i = (i + 1) & 255;
    j = (j + (s[i] ?? 0)) & 255;
    [s[i], s[j]] = [s[j] ?? 0, s[i] ?? 0];
    saida[k] = d ^ (s[((s[i] ?? 0) + (s[j] ?? 0)) & 255] ?? 0);
  }
  return saida;
}

/** Trava antiga dos PDFs de banco (padrão do Acrobat, 128 bits). */
function travar(senha: string, id: Buffer) {
  const cheia = Buffer.concat([Buffer.from(senha, 'latin1'), PREENCHER]).subarray(0, 32);
  const vezes = (n: number, chave: Buffer) => {
    let c = chave;
    for (let i = 0; i < n; i++) c = md5(c);
    return c;
  };
  const embaralhar = (chave: Buffer, dado: Buffer) => {
    let d = rc4(chave, dado);
    for (let i = 1; i <= 19; i++) d = rc4(chave.map((b) => b ^ i), d);
    return d;
  };
  const dono = embaralhar(vezes(50, md5(cheia)), cheia);
  const permissoes = Buffer.alloc(4);
  permissoes.writeInt32LE(-4);
  const chave = vezes(50, md5(cheia, dono, permissoes, id));
  const pessoa = Buffer.concat([embaralhar(chave, md5(PREENCHER, id)), Buffer.alloc(16)]);
  return { chave, dicionario: `<< /Filter /Standard /V 2 /R 3 /Length 128 /P -4 /O <${dono.toString('hex')}> /U <${pessoa.toString('hex')}> >>` };
}

export function montarPdf(paginas: readonly (readonly Texto[])[], senha?: string): Uint8Array {
  const id = Buffer.from('0123456789abcdef0123456789abcdef', 'hex');
  const trava = senha === undefined ? null : travar(senha, id);
  const objetos: Buffer[] = [];
  const por = (numero: number, corpo: string | Buffer) => {
    objetos[numero - 1] = Buffer.concat([Buffer.from(`${numero} 0 obj\n`), Buffer.isBuffer(corpo) ? corpo : Buffer.from(corpo, 'latin1'), Buffer.from('\nendobj\n')]);
  };
  por(1, '<< /Type /Catalog /Pages 2 0 R >>');
  por(2, `<< /Type /Pages /Count ${paginas.length} /Kids [${paginas.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`);
  por(3, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  for (const [i, textos] of paginas.entries()) {
    const numero = 5 + i * 2;
    const desenho = Buffer.from(textos.map(([x, y, t]) => `BT /F1 9 Tf ${x} ${y} Td (${t.replace(/[\\()]/g, '\\$&').replace(/[•\u2212]/g, (c) => (c === '•' ? '\\225' : '\\226'))}) Tj ET`).join('\n'), 'latin1');
    let conteudo: Uint8Array = desenho;
    if (trava) {
      const doObjeto = Buffer.from([numero & 255, (numero >> 8) & 255, 0, 0, 0]);
      conteudo = rc4(md5(trava.chave, doObjeto).subarray(0, 16), desenho);
    }
    por(numero - 1, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${numero} 0 R >>`);
    por(numero, Buffer.concat([Buffer.from(`<< /Length ${conteudo.length} >>\nstream\n`), conteudo, Buffer.from('\nendstream')]));
  }
  if (trava) por(objetos.length + 1, trava.dicionario);
  const partes: Buffer[] = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  const lugares: number[] = [];
  let tamanho = partes[0]?.length ?? 0;
  for (const o of objetos) {
    lugares.push(tamanho);
    partes.push(o);
    tamanho += o.length;
  }
  const codigo = id.toString('hex');
  partes.push(
    Buffer.from(
      `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n${lugares.map((l) => `${String(l).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R /ID [<${codigo}> <${codigo}>]${trava ? ` /Encrypt ${objetos.length} 0 R` : ''} >>\nstartxref\n${tamanho}\n%%EOF`,
    ),
  );
  return new Uint8Array(Buffer.concat(partes));
}
