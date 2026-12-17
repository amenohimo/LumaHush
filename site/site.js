const slider = document.querySelector('.reveal input');
const [before, after] = document.querySelectorAll('.pair figcaption');

function updateComparison() {
  const split = slider.valueAsNumber;
  slider.parentElement.style.setProperty('--split', split + '%');
  slider.setAttribute('aria-valuetext',
    `${before.textContent} ${split}% / ${after.textContent} ${100 - split}%`);
}

slider.addEventListener('input', updateComparison);
window.addEventListener('pageshow', updateComparison);
updateComparison();
slider.hidden = false;

// Keep the links visible when scripts or native popovers are unavailable.
const menu = document.querySelector('.menu');
const links = document.querySelector('#links');
const narrow = matchMedia('(max-width: 700px)');

function setNavigation() {
  menu.hidden = !narrow.matches;
  links.popover = narrow.matches ? 'auto' : null;
}

if ('popover' in links) {
  menu.popoverTargetElement = links;
  narrow.addEventListener('change', setNavigation);
  links.addEventListener('click', () => {
    if (links.matches(':popover-open')) links.hidePopover();
  });
  setNavigation();
}

// Remember the language the visitor picked, so the top page stops redirecting.
for (const link of document.querySelectorAll('a[hreflang]')) {
  link.addEventListener('click', () => {
    try { localStorage.setItem('lumahush-lang', link.hreflang); } catch {}
  });
}
