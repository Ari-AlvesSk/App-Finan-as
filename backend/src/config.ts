import * as z from 'zod';

/** Tudo o que muda de um lugar para outro vem de variável de ambiente. Nada de segredo no código. */
export interface Config {
  producao: boolean;
  porta: number;
  host: string;
  mongoUri: string;
  mongoBanco: string;
  /** Endereços do front que podem chamar a API pelo navegador. */
  origens: string[];
  /** Endereço do app, para os links dos e-mails. */
  urlDoApp: string | null;
  /** Endereço desta API, para montar o link da planilha e da captura. nulo: usa o do pedido. */
  urlDaApi: string | null;
  cadastroAberto: boolean;
  email: { provedor: 'brevo' | 'resend'; chave: string; remetente: string; nome: string } | null;
  ia: { chave: string; modelo: string; limiteDiario: number; limiteMensalTotal: number } | null;
  /** Só fora de produção: "agora" fica parado neste instante. */
  relogioFixo: Date | null;
  /** Atrás do proxy do Render, o IP de quem chamou vem no cabeçalho cf-connecting-ip. */
  atrasDoRender: boolean;
  versao: string;
  /** Custo da senha. Menor só nos testes. */
  custoDaSenha: { N: number; r: number; p: number };
  /** Confere cada resposta com o contrato. Ligado nos testes e em desenvolvimento. */
  conferirRespostas: boolean;
  /** Coisas pela metade que não impedem de ligar. Vão para o log na partida. */
  avisos: string[];
}

export class ErroDeConfiguracao extends Error {}

const vazio = (t: string | undefined): string | undefined => (t === undefined || t.trim() === '' ? undefined : t.trim());
const inteiro = (minimo: number, maximo: number, padrao: number) =>
  z.preprocess((v) => (typeof v === 'string' ? vazio(v) : v), z.coerce.number().int().min(minimo).max(maximo).default(padrao));

export const VERSAO = '1.0.0';
const ORIGENS_LOCAIS = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173', 'http://127.0.0.1:4173'];

/** "https://x.github.io/App/" e "https://x.github.io" são a mesma origem para o navegador. */
function lerOrigens(texto: string): string[] {
  return texto
    .split(/[,\s]+/)
    .filter((t) => t !== '')
    .map((t) => {
      try {
        const u = new URL(t.includes('://') ? t : `https://${t}`);
        if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('protocolo');
        return u.origin;
      } catch {
        throw new ErroDeConfiguracao(`CORS_ORIGENS tem um endereço que não entendi: "${t}". Use algo como https://seu-usuario.github.io`);
      }
    });
}

function jaCodificado(t: string): boolean {
  try {
    decodeURIComponent(t);
    return true;
  } catch {
    return false; // tem um % solto
  }
}

/**
 * A senha criada no Atlas pode ter @, # ou /, e solta no endereço ela quebra tudo. Quem cola o
 * endereço não precisa saber disso: aqui esses sinais viram os códigos que o MongoDB espera.
 */
export function arrumarEndereco(colado: string): string {
  const uri = colado.replace(/^["'\s]+|["'\s]+$/g, '');
  const partes = /^(mongodb(?:\+srv)?:\/\/)([^:@/]+):(.+)@([^@]+)$/.exec(uri);
  if (!partes) return uri;
  const [, inicio = '', usuario = '', senha = '', resto = ''] = partes;
  const codificar = (t: string) => (/[:/?#[\]@\s]/.test(t) || !jaCodificado(t) ? encodeURIComponent(t) : t);
  return `${inicio}${codificar(usuario)}:${codificar(senha)}@${resto}`;
}

export function lerConfig(env: Record<string, string | undefined>): Config {
  const producao = env['NODE_ENV'] === 'production';
  const numeros = z
    .object({
      PORT: inteiro(1, 65535, 3333),
      IA_LIMITE_DIARIO: inteiro(0, 100_000, 30),
      IA_LIMITE_MENSAL_TOTAL: inteiro(0, 10_000_000, 1000),
    })
    .safeParse(env);
  if (!numeros.success) {
    throw new ErroDeConfiguracao(`Confira o valor de ${numeros.error.issues.map((i) => i.path.join('.')).join(', ')}: precisa ser um número inteiro.`);
  }

  const colado = vazio(env['MONGODB_URI']) ?? '';
  const mongoUri = arrumarEndereco(colado);
  if (!mongoUri) {
    throw new ErroDeConfiguracao(
      producao
        ? 'Falta a variável MONGODB_URI, o endereço do banco de dados. No Render: abra o serviço, vá em Environment, crie MONGODB_URI com o endereço que o MongoDB Atlas mostra em Connect > Drivers e salve.'
        : 'Falta MONGODB_URI. Para rodar neste computador use "npm run dev", que sobe um banco local sozinho.',
    );
  }
  if (!/^mongodb(?:\+srv)?:\/\//.test(mongoUri)) {
    throw new ErroDeConfiguracao('MONGODB_URI precisa começar com mongodb:// ou mongodb+srv://. Copie de novo o endereço inteiro do Atlas.');
  }
  if (/\/\/<|:<.*>@/.test(colado)) {
    throw new ErroDeConfiguracao('MONGODB_URI está com o usuário ou a senha entre < e >. Troque <db_password> pela senha do usuário do banco, sem os sinais < e >.');
  }

  const urlDoApp = vazio(env['URL_DO_APP']) ?? null;
  const origens = vazio(env['CORS_ORIGENS']) ? lerOrigens(env['CORS_ORIGENS'] as string) : [];
  if (urlDoApp) origens.push(...lerOrigens(urlDoApp));
  if (!producao) origens.push(...ORIGENS_LOCAIS);

  const brevo = vazio(env['BREVO_API_KEY']);
  const resend = vazio(env['RESEND_API_KEY']);
  const remetente = vazio(env['EMAIL_REMETENTE']);
  const email =
    (brevo || resend) && remetente && urlDoApp
      ? {
          provedor: brevo ? ('brevo' as const) : ('resend' as const),
          chave: (brevo ?? resend) as string,
          remetente,
          nome: vazio(env['EMAIL_NOME']) ?? 'Controle de Gastos',
        }
      : null;

  const avisos: string[] = [];
  if (producao && origens.length === 0) avisos.push('Nenhum site pode usar esta API ainda. Crie URL_DO_APP com o endereço do site.');
  if ((brevo || resend) && !email) avisos.push('O e-mail continua desligado. Além da chave, ele precisa de EMAIL_REMETENTE e de URL_DO_APP.');

  const chaveDaIA = vazio(env['ANTHROPIC_API_KEY']);
  const relogio = vazio(env['RELOGIO_FIXO']);
  let relogioFixo: Date | null = null;
  if (relogio && !producao) {
    relogioFixo = new Date(relogio);
    if (Number.isNaN(relogioFixo.getTime())) throw new ErroDeConfiguracao('RELOGIO_FIXO precisa ser uma data como 2026-12-28T12:00:00Z.');
  }

  return {
    producao,
    porta: numeros.data.PORT,
    host: vazio(env['HOST']) ?? (producao ? '0.0.0.0' : '127.0.0.1'),
    mongoUri,
    mongoBanco: vazio(env['MONGODB_BANCO']) ?? 'controle_de_gastos',
    origens: [...new Set(origens)],
    urlDoApp: urlDoApp ? urlDoApp.replace(/\/+$/, '') : null,
    urlDaApi: (vazio(env['URL_DA_API']) ?? vazio(env['RENDER_EXTERNAL_URL']) ?? '').replace(/\/+$/, '') || null,
    cadastroAberto: !/^(?:false|0|nao|não|off)$/i.test(vazio(env['CADASTRO_ABERTO']) ?? 'true'),
    email,
    ia: chaveDaIA
      ? {
          chave: chaveDaIA,
          modelo: vazio(env['ANTHROPIC_MODEL']) ?? 'claude-opus-5-6',
          limiteDiario: numeros.data.IA_LIMITE_DIARIO,
          limiteMensalTotal: numeros.data.IA_LIMITE_MENSAL_TOTAL,
        }
      : null,
    relogioFixo,
    atrasDoRender: vazio(env['RENDER']) !== undefined,
    versao: VERSAO,
    custoDaSenha: { N: 2 ** 15, r: 8, p: 3 },
    conferirRespostas: !producao,
    avisos,
  };
}
