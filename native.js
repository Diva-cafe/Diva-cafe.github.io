/* DIVA CAFE — التحديث من غير APK جديد. بيشتغل جوه التطبيق بس. */
(function(){
'use strict';
var C=window.Capacitor;
if(!C||!C.isNativePlatform||!C.isNativePlatform())return;
var U=C.Plugins.CapacitorUpdater,H=C.Plugins.CapacitorHttp;
if(!U||!H)return;
var BASE='https://github.com/Diva-cafe/diva-cafe.github.io/releases/';

/* لو اللعبة نفسها ما قامتش، مبنقولش «تمام»، فالإضافة ترجّع آخر نسخة شغالة */
if(!window.__dbg)return;
U.notifyAppReady();

var busy=false,last=0;
function check(){
  if(busy||!navigator.onLine||Date.now()-last<10*60e3)return;
  busy=true;last=Date.now();
  var mine=0,latest=0;
  fetch('app-version.json',{cache:'no-store'}).then(function(r){return r.json()}).then(function(v){
    mine=v.version|0;
    return H.get({url:BASE+'latest/download/version.json?t='+Date.now(),connectTimeout:10000,readTimeout:10000});
  }).then(function(r){
    if(r.status!==200)return;
    latest=(typeof r.data==='string'?JSON.parse(r.data):r.data).version|0;
    if(!(latest>mine))return;
    /* نفس النسخة لو فشلت ٣ مرات منحاولش تاني */
    var t={};try{t=JSON.parse(localStorage.getItem('diva-ota'))||{}}catch(e){}
    if(t.v!==latest)t={v:latest,n:0};
    if(t.n>=3)return;
    t.n++;localStorage.setItem('diva-ota',JSON.stringify(t));
    return U.download({url:BASE+'download/u'+latest+'/bundle.zip',version:String(latest)})
      .then(function(b){return U.next({id:b.id})}); /* بيتفعّل لما التطبيق يتقفل ويتفتح */
  }).catch(function(e){console.warn('update',e)}).then(function(){busy=false});
}
check();
document.addEventListener('visibilitychange',function(){if(!document.hidden)check()});
window.addEventListener('online',check);
})();
