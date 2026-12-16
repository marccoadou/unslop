const autoLessAI = document.querySelector('#autoLessAI');
const compactGrid = document.querySelector('#compactGrid');
const hideAds = document.querySelector('#hideAds');
const enabled = document.querySelector('#enabled');
const state = document.querySelector('#state');
function update() {
  state.textContent = enabled.checked ? 'Activé' : 'En pause';
}
chrome.storage.local.get(['enabled','mode','hideAds','autoLessAI','legacyCompact']).then(settings => {
  compactGrid.checked = settings.legacyCompact === true;
  autoLessAI.checked = settings.autoLessAI !== false;
  hideAds.checked = settings.hideAds !== false;
  enabled.checked = settings.enabled !== false;
  for (const radio of document.querySelectorAll('input[name=mode]')) {
    if (radio.value === settings.mode) radio.checked = true;
  }
  update();
});
document.addEventListener('change', () => {
  update();
  chrome.storage.local.set({enabled:enabled.checked,hideAds:hideAds.checked,autoLessAI:autoLessAI.checked,legacyCompact:compactGrid.checked,mode:document.querySelector('input[name=mode]:checked').value});
});
async function stats() {
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab) return;
  try {
    const {count,behance,dribbble} = await chrome.tabs.sendMessage(tab.id,'stats');
    document.querySelector('#count').textContent = count.toLocaleString('fr');
    if (behance || dribbble) {
      const descriptions = dribbble
        ? ['Tags explicites de génération IA.', 'Ajoute les mentions explicites dans les titres et descriptions.', 'Inclut les mentions ambiguës comme « AI » ou « IA ».']
        : ['Outils et tags IA disponibles.', 'Ajoute les mentions explicites dans les titres.', 'Inclut les mentions ambiguës comme « AI » ou « IA ».'];
      document.querySelectorAll('fieldset small').forEach((el,i)=>el.textContent=descriptions[i]);
    }
    document.querySelector('#caption').textContent = dribbble
      ? (count === 1 ? 'création masquée' : 'créations masquées') + ' depuis le chargement'
      : behance
      ? (count === 1 ? 'projet masqué' : 'projets masqués') + ' depuis le chargement'
      : count === 1
      ? 'épingle masquée depuis le chargement'
      : 'épingles masquées depuis le chargement';
  } catch { /* No content script in this tab. */ }
}
stats();
setInterval(stats,1000);
