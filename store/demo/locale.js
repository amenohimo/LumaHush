// The same specimen layouts are used for both storefront locales.
if (new URLSearchParams(location.search).get('lang') === 'ja') {
  document.documentElement.lang = 'ja';
  for (const element of document.querySelectorAll('[data-ja]')) {
    element.textContent = element.dataset.ja;
  }
}
