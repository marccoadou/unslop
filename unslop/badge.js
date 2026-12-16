// Chrome resets tab-specific badges on navigation.
chrome.runtime.onMessage.addListener((message, sender) => {
  const tabId = sender.tab?.id;
  if (tabId == null || !Number.isSafeInteger(message?.badge)) return;
  const n = message.badge;
  chrome.action.setBadgeBackgroundColor({tabId,color:'#153e34'}).catch(()=>{});
  chrome.action.setBadgeText({tabId,text:n > 999 ? '999+' : n > 0 ? String(n) : ''}).catch(()=>{});
});
