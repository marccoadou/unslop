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
    const {count} = await chrome.tabs.sendMessage(tab.id,'stats');
    document.querySelector('#count').textContent = count.toLocaleString('fr');
    document.querySelector('#caption').textContent = count === 1
      ? 'épingle masquée depuis le chargement'
      : 'épingles masquées depuis le chargement';
  } catch { /* No content script in this tab. */ }
}
stats();
setInterval(stats,1000);
