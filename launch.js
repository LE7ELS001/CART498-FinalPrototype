// Reusable presentation layer; never renders or resets the underlying app.
let activeLaunch = null;
const device = document.querySelector('.device');
export function showLauncher() {
  if (activeLaunch) return;
  const previousFocus = document.activeElement;
  const overlay = document.querySelector('.launch-overlay') || document.createElement('section');
  activeLaunch = overlay;
  overlay.className = 'launch-overlay';
  overlay.setAttribute('aria-label', 'Simulated phone launcher');
  overlay.innerHTML = `<div class="launch-home"><button class="launch-open" aria-label="Open Corner Set"><span class="launch-tile"><img src="assets/launch/app-logo.svg" alt=""></span><span>Corner Set</span></button><div class="launch-dock" aria-hidden="true">${['phone', 'envelope', 'camera', 'grid', 'weather'].map(name => `<span class="launch-tile"><img class="launch-${name}" src="assets/launch/${name}.svg" alt=""></span>`).join('')}</div></div><button class="launch-splash" aria-label="Skip launch animation" hidden><img class="launch-wall" src="assets/launch/wall.png" alt=""><img class="launch-stamp" src="assets/launch/stamp.png" alt="Corner Set"></button>`;
  device.append(overlay);
  const appSurfaces = ['screen', 'navigation', 'modal-overlay'].map(id => document.getElementById(id));
  const previousInert = appSurfaces.map(element => element.inert);
  appSurfaces.forEach(element => { element.inert = true; });
  const home = overlay.querySelector('.launch-home');
  const splash = overlay.querySelector('.launch-splash');
  let finished = false;
  let timer;
  let starting = false;
  const artworkReady = Promise.all([...splash.querySelectorAll('img')].map(image => image.decode())).catch(() => false);
  const finish = () => {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    overlay.remove();
    activeLaunch = null;
    appSurfaces.forEach((element, index) => { element.inert = previousInert[index]; });
    if (previousFocus?.isConnected && previousFocus !== document.body) previousFocus.focus({preventScroll:true});
    else document.querySelector('#screen button, #navigation button')?.focus({ preventScroll: true });
  };
  overlay.querySelector('.launch-open').addEventListener('click', async () => {
    if (starting) return;
    starting = true;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return finish();
    home.hidden = true;
    splash.hidden = false;
    splash.focus({ preventScroll: true });
    // Local images are preloaded; decode before starting the short impact timeline.
    const ready = await artworkReady;
    if (finished) return;
    if (ready === false) return finish();
    splash.classList.add('is-playing');
    timer = setTimeout(finish, 1800);
  });
  overlay.querySelector('.launch-open').focus({preventScroll:true});
  splash.addEventListener('click', finish);
  splash.addEventListener('keydown', event => { if (event.key === 'Escape') finish(); });
}
if (document.documentElement.dataset.skipIntro === 'true') document.querySelector('.launch-overlay')?.remove();
else showLauncher();
