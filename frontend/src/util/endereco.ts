/**
 * O endereço do servidor do jeito que a pessoa colou no config.json. Aceita sem o "https://" e com o
 * resto do endereço que ela acabou de abrir para conferir ("/api/saude"). Vazio: ainda não há servidor.
 */
export function arrumarEndereco(escrito: unknown): string {
  const texto = typeof escrito === 'string' ? escrito.trim() : '';
  if (!texto) return '';
  return new URL(/^https?:\/\//i.test(texto) ? texto : `https://${texto}`).origin;
}
