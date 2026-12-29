// Roda antes de a tela aparecer, para o tema e a cor escolhidos não piscarem. O padrão é o escuro.
(function () {
  var tema = 'escuro';
  var cor = '';
  try {
    tema = localStorage.getItem('gastos.tema') || 'escuro';
    cor = localStorage.getItem('gastos.cor') || '';
  } catch (e) {
    // Aparelho sem armazenamento liberado: fica o padrão.
  }
  var claro = tema === 'claro' || (tema === 'automatico' && !matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.tema = claro ? 'claro' : 'escuro';
  if (cor === 'grafite') document.documentElement.dataset.cor = cor;
})();
