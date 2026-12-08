/* PRO — one non-consumable (jp.signlink.GongBoxing.pro, ¥300).
 *
 * Room Match, QR Match and the Tournament are the paid modes; CPU matches and
 * 2-player pass-and-play stay free. The store answer is the only thing that
 * opens them: in the iOS app our own StoreKit 2 plugin answers
 * (`Capacitor.Plugins.GongBoxingPro`), and inside the T-maks Game Box the box's
 * `StoreKit` adapter answers for the box pass instead. The JS accepts either
 * key (`purchased` or `entitled`) so both environments speak the same code.
 *
 * The last good answer is cached, so an offline launch keeps the unlock, and a
 * later "not entitled" answer from the store takes it away again.
 */
const PRO_PRODUCT='jp.signlink.GongBoxing.pro';
const PRO_KEY='fivepunch.pro.v1';
const PRO_GATED=['btnQr','btnRoom','btnTour','olQr','olCreate','olJoin','olTour','tourOffline','tourOnline'];
const PRO={owned:false,price:'',source:'none',native:false,busy:false,msgKey:'',msgExtra:''};
function proCapacitor(){return (typeof window!=='undefined'&&window.Capacitor)?window.Capacitor:null}
function proNativePlatform(){const c=proCapacitor();if(!c)return false;
  if(typeof c.isNativePlatform==='function')return Boolean(c.isNativePlatform());
  return typeof c.platform==='string'&&c.platform!=='web'}
function proPlugin(){const c=proCapacitor();const p=c&&c.Plugins;if(!p)return null;
  for(const x of [p.GongBoxingPro,p.StoreKit]){if(x&&typeof x.purchase==='function')return x}
  return null}
function proCached(){try{const o=JSON.parse(localStorage.getItem(PRO_KEY)||'{}');return Boolean(o&&o.owned)}catch(e){return false}}
function proSaveOwned(on){try{localStorage.setItem(PRO_KEY,JSON.stringify({owned:Boolean(on),at:Date.now()}))}catch(e){}}
function proTruth(a){if(!a)return false;return a.purchased===true||a.entitled===true}
function proSetOwned(on,source){
  const was=PRO.owned;PRO.owned=Boolean(on);PRO.source=on?(source||'appstore'):'none';
  proSaveOwned(PRO.owned);proSync();
  if(was!==PRO.owned){try{window.dispatchEvent(new CustomEvent('gongboxingpro:change',{detail:{owned:PRO.owned}}))}catch(e){}}
}
function proSay(key,extra){PRO.msgKey=key||'';PRO.msgExtra=extra||'';proSync()}
function proSync(){
  if(!document||!document.body)return;
  for(const id of PRO_GATED){const b=$(id);if(b)b.classList.toggle('proLocked',!PRO.owned)}
  const buy=$('proBuy'),restore=$('proRestore'),price=$('proPrice'),ownedEl=$('proOwned'),web=$('proWeb'),state=$('proState'),status=$('proStatus');
  if(price)price.textContent=PRO.price||'¥300';
  if(buy){buy.hidden=PRO.owned;buy.disabled=PRO.busy;buy.textContent=PRO.busy&&PRO.msgKey==='proPurchasing'?t('proPurchasing'):t('proBuy')}
  if(restore){restore.hidden=PRO.owned;restore.disabled=PRO.busy;restore.textContent=(PRO.busy&&PRO.msgKey==='proRestoring')?t('proRestoring'):t('proRestore')}
  if(web)web.hidden=PRO.native;
  if(ownedEl)ownedEl.hidden=!PRO.owned;
  if(state)state.textContent=PRO.owned?t('proOwned'):'';
  if(status){status.hidden=!PRO.msgKey;status.textContent=PRO.msgKey?t(PRO.msgKey)+(PRO.msgExtra?' '+PRO.msgExtra:''):''}
}
async function proRefresh(){const p=proPlugin();if(!PRO.native||!p)return PRO.owned;
  try{const a=await p.entitlement({productId:PRO_PRODUCT});proSetOwned(proTruth(a),a&&a.source);return PRO.owned}
  catch(e){return PRO.owned}}
async function proLoadPrice(){const p=proPlugin();if(!PRO.native||!p)return '';
  try{const a=await p.getProducts({ids:[PRO_PRODUCT]});
    const first=(a&&Array.isArray(a.products))?a.products[0]:null;
    if(first&&first.displayPrice){PRO.price=first.displayPrice;proSync();return PRO.price}}catch(e){}
  return ''}
async function proBuy(){if(PRO.busy)return false;
  const p=proPlugin();if(!PRO.native||!p){proSay('proWebOnly');return false}
  PRO.busy=true;proSay('proPurchasing');
  try{const a=await p.purchase({productId:PRO_PRODUCT});
    if(proTruth(a)){PRO.busy=false;proSetOwned(true,'appstore');proSay('proBought');return true}
    if(a&&a.status==='pending'){proSay('proPending')}
    else if(a&&(a.status==='cancelled'||a.reason==='cancelled')){proSay('')}
    else{proSay('proFailed',a&&a.diag?String(a.diag):'')}
    return false}
  catch(e){proSay('proFailed',String((e&&e.message)||e||''));return false}
  finally{PRO.busy=false;proSync()}}
async function proRestore(){if(PRO.busy)return false;
  const p=proPlugin();if(!PRO.native||!p){proSay('proWebOnly');return false}
  PRO.busy=true;proSay('proRestoring');
  try{const a=await p.restore({productId:PRO_PRODUCT});
    if(proTruth(a)){PRO.busy=false;proSetOwned(true,'appstore');proSay('proRestored');return true}
    PRO.busy=false;proSetOwned(false,'none');proSay('proRestoreNone');return false}
  catch(e){proSay('proFailed',String((e&&e.message)||e||''));return false}
  finally{PRO.busy=false;proSync()}}
function openPro(){$('proSheet').hidden=false;if(PRO.msgKey!=='proBought'&&PRO.msgKey!=='proRestored')proSay('');proSync();
  if(PRO.native){proLoadPrice();proRefresh()}}
function closePro(){$('proSheet').hidden=true}
/* the gate: free handlers run as they are, locked ones open the sheet instead */
function proGate(fn){return function(ev){if(PRO.owned){if(fn)fn(ev);return}
  if(ev&&ev.preventDefault)ev.preventDefault();openPro()}}
window.GongBoxingPro=Object.freeze({
  get owned(){return PRO.owned},
  get productId(){return PRO_PRODUCT},
  get price(){return PRO.price||'¥300'},
  setEntitled(on){proSetOwned(Boolean(on),'box')},
  refresh:proRefresh,loadPrice:proLoadPrice,purchase:proBuy,restore:proRestore,
  open:openPro,close:closePro,sync:proSync
});
