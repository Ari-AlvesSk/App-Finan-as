import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { criarFila } from './fila.ts';

/** Senhas com scrypt do Node. Os parâmetros vão junto do hash, para poder mudar no futuro. */

export interface CustoDaSenha {
  N: number;
  r: number;
  p: number;
}

const TAMANHO = 32;
/** Cada conta usa uns 32 MB. Uma fila de 2 evita estourar os 512 MB do plano grátis. */
const comVaga = criarFila(2);

function derivar(senha: string, sal: Buffer, custo: CustoDaSenha): Promise<Buffer> {
  return comVaga(
    () =>
      new Promise((ok, falhou) => {
        // O mesmo texto pode ser digitado de jeitos diferentes em cada teclado ("é" com um ou dois códigos).
        scrypt(senha.normalize('NFKC'), sal, TAMANHO, { ...custo, maxmem: 256 * custo.N * custo.r }, (erro, chave) =>
          erro ? falhou(erro) : ok(chave),
        );
      }),
  );
}

export async function gerarHash(senha: string, custo: CustoDaSenha): Promise<string> {
  const sal = randomBytes(16);
  const chave = await derivar(senha, sal, custo);
  return ['scrypt', custo.N, custo.r, custo.p, sal.toString('base64'), chave.toString('base64')].join('$');
}

export async function conferirSenha(senha: string, guardado: string): Promise<boolean> {
  const [tipo, N, r, p, sal, chave] = guardado.split('$');
  if (tipo !== 'scrypt' || !sal || !chave) return false;
  const esperado = Buffer.from(chave, 'base64');
  const calculado = await derivar(senha, Buffer.from(sal, 'base64'), { N: Number(N), r: Number(r), p: Number(p) });
  return esperado.length === calculado.length && timingSafeEqual(esperado, calculado);
}

/** Hash de uma senha que não existe: login com e-mail desconhecido gasta o mesmo tempo. */
const falsos = new Map<string, Promise<string>>();
export function hashFalso(custo: CustoDaSenha): Promise<string> {
  const chave = JSON.stringify(custo);
  let h = falsos.get(chave);
  if (!h) {
    h = gerarHash(randomBytes(16).toString('hex'), custo);
    falsos.set(chave, h);
  }
  return h;
}

const COMUNS = new Set(
  `12345678 123456789 1234567890 01234567 012345678 0123456789 87654321 987654321 0987654321 11111111 111111111 1111111111 00000000 000000000
  0000000000 22222222 33333333 44444444 55555555 66666666 77777777 88888888 99999999 12341234 123123123 12121212 11223344 1122334455 10203040
  102030405060 12344321 123321123 123454321 147258369 159753456 1q2w3e4r 1q2w3e4r5t q1w2e3r4 qwertyui qwertyuiop qwerty123 qwerty12 qwerty1234
  asdfghjk asdfghjkl zxcvbnm1 abcdefgh abcd1234 abc12345 abc123456 a1b2c3d4 a1234567 a12345678 aa123456 password password1 password123 passw0rd
  p@ssw0rd p@ssword senha123 senha1234 senha12345 senha123456 senhasenha minhasenha minhasenha123 mudar123 mudar1234 trocar123 admin123 admin1234
  administrador root1234 teste123 teste1234 testeteste usuario123 brasil123 brasil2024 brasil2025 brasil2026 flamengo flamengo1 flamengo10
  corinthians corinthians1 palmeiras palmeiras1 saopaulo saopaulo1 santos123 gremio123 cruzeiro cruzeiro1 atletico atletico1 internacional
  vascodagama botafogo fluminense timao123 mengao123 iloveyou iloveyou1 euteamo1 euteamo123 teamo123 amorzinho amoreterno meuamor1 meuamor123
  jesuscristo jesus123 jesuseamor deusefiel deusefiel1 deuseamor deuseamor1 familia1 familia123 felicidade princesa princesa1 gabriel1 gabriel123
  rafael123 lucas123 matheus1 matheus123 pedro123 joao1234 maria123 mariana1 fernanda fernanda1 leonardo leonardo1 eduardo1 ricardo1 rodrigo1
  juliana1 patricia patricia1 vitoria1 beatriz1 isabella manuela1 sunshine football baseball superman superman1 batman123 pokemon1 pokemon123
  starwars dragonball naruto123 minecraft minecraft1 computer internet welcome1 welcome123 letmein1 changeme default1 secret123 samsung1 samsung123
  whatsapp facebook facebook1 instagram google123 android1 iphone123 xiaomi123 dinheiro dinheiro1 dinheiro123 gastos123 controle controle123
  financas financas1 trustno1 master123 monkey123 shadow123 dragon123 11112222 12312312 98765432 13131313 69696969 20202020 24682468`
    .split(/\s+/)
    .filter(Boolean),
);

/** Recusa as senhas que todo mundo usa e as que são o próprio nome ou e-mail. */
export function senhaFraca(senha: string, pessoa: { nome?: string; email?: string } = {}): boolean {
  const s = senha.normalize('NFKC').toLowerCase().trim();
  if (COMUNS.has(s)) return true;
  if (/^(.)\1+$/.test(s)) return true;
  if (s.length <= 12 && ('01234567890123456789'.includes(s) || '98765432109876543210'.includes(s) || 'abcdefghijklmnopqrstuvwxyz'.includes(s))) return true;
  const email = pessoa.email?.toLowerCase().trim();
  if (email && (s === email || s === email.split('@')[0])) return true;
  const nome = pessoa.nome?.toLowerCase().replace(/\s+/g, '');
  return nome !== undefined && nome.length >= 6 && s === nome;
}
