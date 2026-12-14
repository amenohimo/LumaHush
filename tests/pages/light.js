const button = document.querySelector('#remove-filters');
const result = document.querySelector('#filter-result');

button.addEventListener('click', () => {
  const root = document.documentElement;
  const svg = root.querySelector(':scope > [data-lumahush-filters]');
  if (!svg || root.dataset.lumahushState !== 'active') {
    result.textContent = 'LumaHush でページを暗くしてから試してください。';
    return;
  }

  button.disabled = true;
  result.textContent = '';
  svg.remove();
  // Let the observer and the restoration frame run before checking the result.
  requestAnimationFrame(() => requestAnimationFrame(() => {
    result.textContent = svg.parentNode === root
      ? 'フィルタの SVG が戻りました。背景が暗いことを確認してください。'
      : 'フィルタの SVG が戻りませんでした。';
    button.disabled = false;
  }));
});
