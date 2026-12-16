// Only portable user preferences belong in a backup.
(() => {
  const toggles = ['enabled','hideAds','autoLessAI','dedupe','floating','legacyCompact','visual','preload','quickBlock'];
  const modes = ['declared','standard','strict'];
  function validate(settings) {
    const result = {};
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw Error();
    for (const [key,value] of Object.entries(settings)) {
      if (toggles.includes(key) && typeof value === 'boolean') result[key] = value;
      else if (key === 'mode' && modes.includes(value)) result.mode = value;
      else if (['blocked','trusted'].includes(key) && Array.isArray(value) &&
        value.every(x=>typeof x === 'string' && /^(pinterest|behance|dribbble):[a-z0-9._-]{1,100}$/.test(x))) {
        result[key] = [...new Set(value)];
      } else if (/^profile:(pinterest|behance|dribbble)$/.test(key) && value &&
        [...modes,'','off'].includes(value.mode) && ['','hide','show'].includes(value.duplicates) &&
        typeof value.words === 'string' && value.words.length <= 500) {
        result[key] = {mode:value.mode,duplicates:value.duplicates,words:value.words};
      } else throw Error();
    }
    const blocked = new Set(result.blocked);
    if (result.trusted?.some(name=>blocked.has(name))) throw Error();
    return result;
  }
  const status = document.querySelector('#backupStatus');
  chrome.storage.local.get(toggles).then(settings=>{
    for (const key of ['visual','preload','quickBlock']) {
      const field = document.getElementById(key);
      field.checked = key === 'visual' ? settings[key] === true : settings[key] !== false;
      field.onchange = ()=>chrome.storage.local.set({[key]:field.checked});
    }
  });
  document.querySelector('#export').onclick = async ()=>{
    const settings = validate(await chrome.storage.local.get(null));
    const blob = new Blob([JSON.stringify({unslop:1,settings},null,2)],{type:'application/json'});
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'unslop.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  const file = document.querySelector('#backup');
  document.querySelector('#import').onclick = ()=>file.click();
  file.onchange = async ()=>{
    const input = file.files[0];
    file.value = '';
    if (!input) return;
    try {
      if (input.size > 1000000) throw Error();
      const data = JSON.parse(await input.text());
      if (data.unslop !== 1) throw Error();
      const settings = validate(data.settings);
      if (!confirm('Remplacer les réglages et les listes de créateurs par cette sauvegarde ?')) return;
      const defaults = {mode:'standard',blocked:[],trusted:[]};
      for (const key of toggles) defaults[key] = !['legacyCompact','visual','floating'].includes(key);
      for (const site of ['pinterest','behance','dribbble']) defaults['profile:'+site] = {mode:'',duplicates:'',words:''};
      await chrome.storage.local.set({...defaults,...settings});
      location.reload();
    } catch { status.textContent = 'Import impossible. Vérifie le fichier Unslop.'; }
  };
})();
