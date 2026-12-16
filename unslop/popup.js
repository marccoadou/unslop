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
  if (['quickBlock','preload','visual'].includes(event.target.id)) return;
  if (!event.target.matches('input[type=checkbox],input[type=radio]')) return;
  update();
  chrome.storage.local.set({dedupe:dedupe.checked,floating:floating.checked,enabled:enabled.checked,hideAds:hideAds.checked,autoLessAI:autoLessAI.checked,legacyCompact:compactGrid.checked,mode:document.querySelector('input[name=mode]:checked').value});
});
const statsButton = document.querySelector('#stats');
const reportDialog = document.querySelector('#report');
statsButton.onclick = ()=>reportDialog.showModal();
function displayReport({total,filtered,totals}) {
  statsButton.disabled = false;
  const percent = total ? Math.round(filtered*100/total) : 0;
  document.querySelector('#summary').textContent = filtered+' sur '+total+' masquées ('+percent+' %)';
  const breakdown = document.querySelector('#breakdown');
  breakdown.replaceChildren();
  const labels = {ad:'Publicités',ai:'IA',blocked:'Créateurs bloqués',keyword:'Mots-clés',duplicate:'Doublons',kept:'Sans masquage'};
  for (const [key,label] of Object.entries(labels)) {
    const n = key === 'kept' ? total-filtered : totals[key];
    const row = document.createElement('div');
    const bar = document.createElement('meter');
    bar.max = total || 1;
    bar.value = n;
    bar.setAttribute('aria-label',label);
    row.append(label,bar,String(n));
    breakdown.append(row);
  }
}
let lastReport;
async function stats() {
  const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
  if (!tab) return;
  tabId = tab.id;
  try {
    const {count,behance,dribbble,comparing,canCompare,report} = await chrome.tabs.sendMessage(tab.id,'stats');
    const signature = JSON.stringify(report);
    if (signature !== lastReport) {
      displayReport(report);
      lastReport = signature;
    }
    if (!initialized) {
      initialized = true;
      site.value = dribbble ? 'dribbble' : behance ? 'behance' : 'pinterest';
      loadProfile();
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
const siteMode = document.querySelector('#siteMode');
const siteDuplicates = document.querySelector('#siteDuplicates');
const words = document.querySelector('#words');
async function loadProfile() {
  const key = 'profile:'+site.value;
  const data = await chrome.storage.local.get(key);
  if (key !== 'profile:'+site.value) return;
  const profile = data[key] || {};
  siteMode.value = profile.mode || '';
  siteDuplicates.value = profile.duplicates || '';
  words.value = profile.words || '';
  accounts();
}
site.onchange = loadProfile;
function saveProfile() {
  chrome.storage.local.set({['profile:'+site.value]:{
    mode:siteMode.value,duplicates:siteDuplicates.value,words:words.value
  }});
}
siteMode.onchange = siteDuplicates.onchange = saveProfile;
words.oninput = saveProfile;
async function accounts(key,action) {
  const {blocked=[],trusted=[]} = await chrome.storage.local.get(['blocked','trusted']);
  const lists = {blocked:new Set(blocked),trusted:new Set(trusted)};
  if (key) {
    lists.blocked.delete(key);
    lists.trusted.delete(key);
    if (action) lists[action].add(key);
    await chrome.storage.local.set({blocked:[...lists.blocked],trusted:[...lists.trusted]});
  }
  const list = document.querySelector('#blocked');
  list.replaceChildren();
  for (const [kind,keys] of Object.entries(lists)) for (const entry of [...keys].sort()) {
    const [platform,name] = entry.split(':');
    if (platform !== site.value) continue;
    const row = document.createElement('li');
    const remove = document.createElement('button');
    remove.textContent = kind === 'blocked' ? 'Débloquer' : 'Retirer des autorisés';
    remove.onclick = () => accounts(entry);
    row.append(platform+' · @'+name,remove);
    list.append(row);
  }
}
document.querySelector('#block').onsubmit = event => {
  event.preventDefault();
  const key = site.value+':'+handle.value.replace(/^@/,'').toLowerCase();
  accounts(key,event.submitter?.value === 'trusted' ? 'trusted' : 'blocked');
  handle.value = '';
};
loadProfile();
