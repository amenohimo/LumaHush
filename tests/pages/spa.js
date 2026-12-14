const button = document.querySelector('#toggle-theme');
button.addEventListener('click', () => {
  const dark = document.documentElement.classList.toggle('dark');
  button.setAttribute('aria-pressed', String(dark));
  document.querySelector('#theme').textContent = dark
    ? 'ページのテーマはダークです。'
    : 'ページのテーマはライトです。';
});
