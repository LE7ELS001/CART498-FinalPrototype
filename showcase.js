import {showLauncher} from './launch.js';

const welcome = document.getElementById('welcome');
const stage = document.getElementById('prototype-stage');
function enterPrototype() {
  welcome.hidden = true;
  stage.hidden = false;
  document.querySelector('.launch-open, #screen button')?.focus({preventScroll:true});
}
// Direct-entry remains useful for development and bypasses both presentation screens.
if (document.documentElement.dataset.skipIntro === 'true') enterPrototype();
else document.getElementById('start-prototype').focus({preventScroll:true});

document.getElementById('start-prototype').addEventListener('click', enterPrototype);
document.getElementById('replay-launch').addEventListener('click', showLauncher);
document.getElementById('restart-prototype').addEventListener('click', () => {
  // Clear only this prototype's namespace, never other versions or unrelated data.
  for (const storage of [localStorage, sessionStorage]) {
    for (const key of Object.keys(storage)) {
      if (key.startsWith('corner-set-refined-v1')) storage.removeItem(key);
    }
  }
  const url = new URL(location.href);
  url.searchParams.delete('skipIntro');
  url.hash = '';
  location.replace(url.href);
});
