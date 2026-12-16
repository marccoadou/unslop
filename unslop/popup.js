const autoLessAI = document.querySelector('#autoLessAI');
const compactGrid = document.querySelector('#compactGrid');
const hideAds = document.querySelector('#hideAds');
const enabled = document.querySelector('#enabled');
const state = document.querySelector('#state');
const dedupe = document.querySelector('#dedupe');
const floating = document.querySelector('#floating');
const compare = document.querySelector('#compare');
const site = document.querySelector('#site');
const handle = document.querySelector('#handle');
let tabId, initialized = false;
function update() {
  state.textContent = enabled.checked ? 'Activé' : 'En pause';
}
chrome.storage.local.get(['enabled','mode','hideAds','dedupe','floating','autoLessAI','legacyCompact']).then(settings => {
  dedupe.checked = settings.dedupe !== false;
  floating.checked = settings.floating === true;
  compactGrid.checked = settings.legacyCompact === true;
  autoLessAI.checked = settings.autoLessAI !== false;
  hideAds.checked = settings.hideAds !== false;
  enabled.checked = settings.enabled !== false;
  for (const radio of document.querySelectorAll('input[name=mode]')) {
    if (radio.value === settings.mode) radio.checked = true;
  }
  update();
});
document.addEventListener('change', event => {
  if (!event.target.matches('input[type=checkbox],input[type=radio]')) return;
  update();
  chrome.storage.local.set({dedupe:dedupe.checked,floating:floating.checked,enabled:enabled.checked,hideAds:hideAds.checked,autoLessAI:autoLessAI.checked,legacyCompact:compactGrid.checked,mode:document.querySelector('input[name=mode]:checked').value});
});
async function stats() {
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab) return;
  tabId = tab.id;
  try {
    const {count,behance,dribbble,comparing,canCompare} = await chrome.tabs.sendMessage(tab.id,'stats');
    if (!initialized) {
      initialized = true;
      site.value = dribbble ? 'dribbble' : behance ? 'behance' : 'pinterest';
    }
    compare.hidden = !canCompare;
    compare.textContent = comparing ? 'Réactiver' : 'Comparer';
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
  } catch { compare.hidden = true; }
}
stats();
setInterval(stats,1000);
compare.onclick = async () => {
  await chrome.tabs.sendMessage(tabId,'compare');
  window.close();
};
async function accounts(change) {
  const {blocked=[]} = await chrome.storage.local.get('blocked');
  const keys = new Set(blocked);
  if (change) {
    change(keys);
    await chrome.storage.local.set({blocked:[...keys]});
  }
  const list = document.querySelector('#blocked');
  list.replaceChildren();
  for (const key of [...keys].sort()) {
    const [platform,name] = key.split(':');
    const row = document.createElement('li');
    const remove = document.createElement('button');
    remove.textContent = 'Débloquer';
    remove.onclick = () => accounts(set=>set.delete(key));
    row.append(platform+' · @'+name,remove);
    list.append(row);
  }
}
document.querySelector('#block').onsubmit = event => {
  event.preventDefault();
  const key = site.value+':'+handle.value.replace(/^@/,'').toLowerCase();
  accounts(set=>set.add(key));
  handle.value = '';
};
accounts();
