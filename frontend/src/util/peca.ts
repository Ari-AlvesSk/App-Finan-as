/** Uma parte do app não veio. A mensagem já diz o que fazer e vai para a tela. */
export class ErroDaPeca extends Error {}

/** Busca uma parte pesada do app só na hora de usar (leitor de PDF, planilha do Excel). */
export async function buscarPeca<T>(carregar: () => Promise<T>): Promise<T> {
  try {
    return await carregar();
  } catch {
    if (!navigator.onLine) throw new ErroDaPeca('Para isto o app precisa de internet. Confira a conexão e tente de novo.');
    // O arquivo sumiu porque saiu versão nova com o app aberto: já deixa ela pronta para entrar.
    void navigator.serviceWorker?.getRegistration().then(
      (r) => r?.update(),
      () => undefined,
    );
    throw new ErroDaPeca('Saiu uma versão nova do app. Feche, abra de novo e repita.');
  }
}
