import type { Config } from '../config.ts';

export interface Email {
  para: string;
  assunto: string;
  texto: string;
  html: string;
}
export type EnviarEmail = (email: Email) => Promise<void>;

/** O Render grátis bloqueia as portas de e-mail, por isso o envio é por API HTTP. */
export function criarEnvioDeEmail(config: NonNullable<Config['email']>, buscar: typeof fetch = fetch): EnviarEmail {
  return async (email) => {
    const pedido =
      config.provedor === 'brevo'
        ? {
            url: 'https://api.brevo.com/v3/smtp/email',
            cabecalhos: { 'api-key': config.chave },
            corpo: {
              sender: { name: config.nome, email: config.remetente },
              to: [{ email: email.para }],
              subject: email.assunto,
              textContent: email.texto,
              htmlContent: email.html,
            },
          }
        : {
            url: 'https://api.resend.com/emails',
            cabecalhos: { authorization: `Bearer ${config.chave}` },
            corpo: {
              from: `${config.nome.replace(/[<>"]/g, '')} <${config.remetente}>`,
              to: [email.para],
              subject: email.assunto,
              text: email.texto,
              html: email.html,
            },
          };
    const resposta = await buscar(pedido.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json', ...pedido.cabecalhos },
      body: JSON.stringify(pedido.corpo),
      signal: AbortSignal.timeout(15_000),
    });
    // O corpo do erro pode repetir o e-mail da pessoa: só o número vai para o log.
    if (!resposta.ok) throw new Error(`o provedor de e-mail respondeu ${resposta.status}`);
    await resposta.body?.cancel();
  };
}

const escapar = (t: string): string => t.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function emailDeRedefinicao(dados: { para: string; nome: string; link: string; app: string }): Email {
  const linhas = [
    `Oi, ${dados.nome}.`,
    `Alguém pediu para trocar a senha da sua conta no ${dados.app}. Se foi você, use o link abaixo em até 30 minutos. Ele só funciona uma vez.`,
    'Se não foi você, ignore este e-mail. A sua senha continua a mesma.',
  ];
  return {
    para: dados.para,
    assunto: `Trocar a senha do ${dados.app}`,
    texto: `${linhas[0]}\n\n${linhas[1]}\n\n${dados.link}\n\n${linhas[2]}\n`,
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1c2024;max-width:480px"><p>${escapar(linhas[0] ?? '')}</p><p>${escapar(linhas[1] ?? '')}</p><p><a href="${escapar(dados.link)}" style="display:inline-block;padding:12px 20px;background:#0b6e4f;color:#ffffff;text-decoration:none;border-radius:8px">Trocar a senha</a></p><p>${escapar(linhas[2] ?? '')}</p></div>`,
  };
}
