const enabled = document.querySelector('#enabled');
const state = document.querySelector('#state');
function update() {
  state.textContent = enabled.checked ? 'Activé' : 'En pause';
}
chrome.storage.local.get(['enabled','mode']).then(settings => {
  enabled.checked = settings.enabled !== false;
  for (const radio of document.querySelectorAll('input[name=mode]')) {
    if (radio.value === settings.mode) radio.checked = true;
  }
  update();
});
document.addEventListener('change', () => {
  update();
  chrome.storage.local.set({enabled:enabled.checked,mode:document.querySelector('input[name=mode]:checked').value});
});
async function stats() {
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab) return;
  try {
    const {count,behance} = await chrome.tabs.sendMessage(tab.id,'stats');
    document.querySelector('#count').textContent = count.toLocaleString('fr');
    if (behance) {
      const descriptions = ['Outils et tags IA disponibles.', 'Ajoute les mentions explicites dans les titres.', 'Inclut les mentions ambiguës comme « AI » ou « IA ».'];
      document.querySelectorAll('fieldset small').forEach((el,i)=>el.textContent=descriptions[i]);
    }
    document.querySelector('#caption').textContent = behance
      ? (count === 1 ? 'projet masqué' : 'projets masqués') + ' depuis le chargement'
      : count === 1
      ? 'épingle masquée depuis le chargement'
      : 'épingles masquées depuis le chargement';
  } catch { /* No content script in this tab. */ }
}
stats();
setInterval(stats,1000);
