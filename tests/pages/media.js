const image = document.querySelector('img');
const canvas = document.querySelector('canvas');
const draw = () => canvas.getContext('2d').drawImage(image, 0, 0);
if (image.complete && image.naturalWidth) draw();
else image.addEventListener('load', draw, { once: true });

const button = document.querySelector('#toggle-background');
const background = document.querySelector('#dynamic-background');
button.addEventListener('click', () => {
  const enabled = background.classList.toggle('with-image');
  button.textContent = enabled ? '背景画像を外す' : '背景画像を付ける';
});
