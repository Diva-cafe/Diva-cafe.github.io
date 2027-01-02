/* DIVA CAFE — التحديث من غير APK جديد. بيشتغل جوه التطبيق بس. */
(function(){
'use strict';
var C=window.Capacitor;
if(!C||!C.isNativePlatform||!C.isNativePlatform())return;
var U=C.Plugins.CapacitorUpdater,H=C.Plugins.CapacitorHttp;
if(!U||!H)return;
var BASE='https://github.com/Echo-System-a-d-c/Diva-cafe.github.io/releases/';

/* لو اللعبة نفسها ما قامتش، مبنقولش «تمام»، فالإضافة ترجّع آخر نسخة شغالة */
if(!window.__dbg)return;
U.notifyAppReady();

var O=window.__ota={native:'',mine:0,latest:0,state:'checking',error:''};
function set(s){O.state=s;window.dispatchEvent(new Event('ota'))}
fetch('app-version.json',{cache:'no-store'}).then(function(r){return r.json()}).then(function(v){O.mine=v.version|0;set(O.state)}).catch(function(){});
if(U.current)U.current().then(function(c){O.native=c.native||'';set(O.state)}).catch(function(){});

var busy=false,last=0;
function check(){
  if(!navigator.onLine){if(O.state!=='ready')set('offline');return}
  if(busy||O.state==='ready'||Date.now()-last<(O.state==='latest'?60e3:10e3))return;
  busy=true;last=Date.now();
  var mine=0,latest=0,sum='';
  fetch('app-version.json',{cache:'no-store'}).then(function(r){return r.json()}).then(function(v){
    mine=v.version|0;
    return H.get({url:BASE+'latest/download/version.json?t='+Date.now(),connectTimeout:10000,readTimeout:10000});
  }).then(function(r){
    if(r.status!==200)throw new Error('HTTP '+r.status);
    var d=typeof r.data==='string'?JSON.parse(r.data):r.data;
    latest=d.version|0;sum=d.checksum||'';
    O.latest=latest;
    if(!(latest>mine)){set('latest');return}
    /* نفس النسخة لو فشلت ٣ مرات منحاولش تاني */
    var t={};try{t=JSON.parse(localStorage.getItem('diva-ota'))||{}}catch(e){}
    if(t.v!==latest)t={v:latest,n:0};
    if(t.n>=3){set('failed');return}
    t.n++;localStorage.setItem('diva-ota',JSON.stringify(t));
    set('downloading');
    return U.download({url:BASE+'download/u'+latest+'/bundle.zip',version:String(latest),checksum:sum})
      .then(function(b){return U.next({id:b.id})}).then(function(){set('ready')}); /* بيتفعّل لما التطبيق يتقفل ويتفتح */
  }).catch(function(e){console.warn('update',e);O.error=String(e&&e.message||e).slice(0,120);set(O.state==='downloading'?'failed':'offline')}).then(function(){busy=false});
}
window.__otaCheck=check;
check();
document.addEventListener('visibilitychange',function(){if(!document.hidden)check()});
window.addEventListener('online',check);
})();
