import type { IncomingHttpHeaders } from 'node:http';

/**
 * IP de quem chamou. Atrás do Render, só o cabeçalho cf-connecting-ip é confiável (o proxy
 * sobrescreve). O começo do X-Forwarded-For pode ser inventado por qualquer um.
 */
export function ipDoPedido(cabecalhos: IncomingHttpHeaders, daConexao: string | undefined, atrasDoRender: boolean): string {
  if (atrasDoRender) {
    const doProxy = cabecalhos['cf-connecting-ip'];
    if (typeof doProxy === 'string' && /^[0-9a-fA-F.:]{3,45}$/.test(doProxy)) return resumirIp(doProxy);
  }
  return resumirIp(daConexao ?? 'desconhecido');
}

/** No IPv6 cada casa recebe um bloco inteiro (/64): conta o bloco, não o endereço. */
export function resumirIp(ip: string): string {
  const v4 = /^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (v4?.[1]) return v4[1];
  if (!ip.includes(':')) return ip;
  const [antes = '', depois = ''] = ip.toLowerCase().split('::');
  const a = antes === '' ? [] : antes.split(':');
  const d = depois === '' ? [] : depois.split(':');
  const grupos = ip.includes('::') ? [...a, ...new Array<string>(Math.max(0, 8 - a.length - d.length)).fill('0'), ...d] : a;
  return `${grupos.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}
