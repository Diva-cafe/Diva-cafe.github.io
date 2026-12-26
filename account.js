/* DIVA CAFE — حسابات اختيارية: حفظ أونلاين + متصدرين.
   التقدم فاضل في localStorage زي ما هو؛ الملف ده بيعمل منه نسخة على Firebase. */
(function(){
'use strict';
var SDK='https://www.gstatic.com/firebasejs/13.5.1/';
var SAVE='diva-save-v2',BAG='diva-bag-v1',META='diva-acc-v1';
var cfg=window.DIVA_FIREBASE||{};
var fake=window.__DIVA_BACKEND; /* للتجربة فقط */
if(!fake&&!cfg.apiKey)return;

/* جوه التطبيق: تسجيل جوجل بتاع الموبايل نفسه */
var NATIVE=!!(window.Capacitor&&window.Capacitor.isNativePlatform&&window.Capacitor.isNativePlatform());
function nativeAuth(){var p=window.Capacitor.Plugins&&window.Capacitor.Plugins.FirebaseAuthentication;
  if(!p)throw {code:'app/no-google-plugin'};return p}
var api=null,user=null,loading=null,busy=false,tab='week',note='',ready=false,nameMsg='',draft='';

/* ---------- تخزين محلي ---------- */
function get(k){try{return localStorage.getItem(k)}catch(e){return null}}
function put(k,v){try{if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v)}catch(e){}}
function parse(s){try{return JSON.parse(s)||{}}catch(e){return {}}}
function meta(){var m=parse(get(META));m.pending=m.pending||{};return m}
function setMeta(m){put(META,JSON.stringify(m))}
function local(){return {save:get(SAVE)||'',bag:get(BAG)||''}}
function sig(d){var s=d.save+'|'+d.bag,h=0;for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return s.length+':'+h}
function fresh(d){var s=parse(d.save);return !(s.shifts>0||s.xp>0)}
function stars(){var lv=parse(get(SAVE)).lv||{},n=0;
  for(var i=0;i<30;i++)if(Array.isArray(lv[i]))for(var k=0;k<3;k++)n+=Math.max(0,Math.min(3,Math.floor(lv[i][k])||0));
  return n}
/* الأسبوع بيبدأ السبت ١٢ بالليل بتوقيت القاهرة */
function weekId(){
  var t=new Date(Date.now()+2*3600e3),back=(t.getUTCDay()+1)%7;
  return new Date(t.getTime()-back*86400e3).toISOString().slice(0,10)}
function inShift(){return document.body.classList.contains('inplay')}

/* ---------- الأسماء: كل اسم للاعب واحد بس، ومبيتغيرش ---------- */
/* لازم nameKey و goodName يفضلوا زي اللي في firestore.rules */
function cleanName(v){
  return String(v||'').normalize('NFKC').replace(/[\u064B-\u065F\u0670\u0640]/g,'')
    .replace(/[\u0660-\u0669\u06F0-\u06F9]/g,function(c){return String(c.charCodeAt(0)&15)})
    .replace(/\s+/g,' ').trim()}
function nameKey(n){return n.toLowerCase().replace(/[ _.\-]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه')}
function goodName(n){return /^[A-Za-z0-9\u0621-\u063A\u0641-\u064A _.\-]{2,16}$/.test(n)&&nameKey(n).length>=2}
function takenMsg(n){return 'الاسم «'+n+'» متاخد، اختار اسم تاني.'}
/* بيرجّع اسم الحساب، أو '' لو الاسم المطلوب مش متاح */
function claim(uid,wanted){
  return api.get('owners/'+uid).then(function(own){
    if(own)return own.name;
    var n=cleanName(wanted);if(!n)return '';
    if(!goodName(n)){nameMsg='الاسم حروف وأرقام بس، من ٢ لـ ١٦.';return ''}
    var k=nameKey(n);
    function taken(){return api.get('names/'+k).then(function(d){return !!d&&d.uid!==uid})}
    return taken().then(function(t){
      if(t){nameMsg=takenMsg(n);return ''}
      return api.batch([['names/'+k,{uid:uid,name:n}],['owners/'+uid,{name:n,key:k}]])
        .then(function(){nameMsg='';return n},function(e){
          return taken().then(function(t2){if(t2){nameMsg=takenMsg(n);return ''}throw e})});
    });
  });
}

/* ---------- Firebase ---------- */
function firebaseBackend(){
  return Promise.all([import(SDK+'firebase-app.js'),import(SDK+'firebase-auth.js'),import(SDK+'firebase-firestore.js')]).then(function(m){
    var A=m[1],F=m[2],app=m[0].initializeApp(cfg),
      auth=NATIVE?A.initializeAuth(app,{persistence:A.indexedDBLocalPersistence}):A.getAuth(app),db=F.getFirestore(app);
    function ref(p){return F.doc(db,p)}
    function google(){var p=new A.GoogleAuthProvider();p.setCustomParameters({prompt:'select_account'});return p}
    function nativeCredential(){
      return Promise.resolve().then(function(){return nativeAuth().signInWithGoogle({skipNativeAuth:true})}).then(function(r){
        var t=r&&r.credential&&r.credential.idToken;
        if(!t)throw {code:'app/no-id-token'};
        return A.GoogleAuthProvider.credential(t)});
    }
    return {
      onUser:function(cb){A.onAuthStateChanged(auth,cb)},
      signIn:function(){
        if(NATIVE)return nativeCredential().then(function(c){return A.signInWithCredential(auth,c)});
        return A.signInWithPopup(auth,google())},
      signOut:function(){
        if(NATIVE){try{nativeAuth().signOut().catch(function(){})}catch(e){}}
        return A.signOut(auth)},
      get:function(p){return F.getDocFromServer(ref(p)).then(function(s){return s.exists()?s.data():null})},
      set:function(p,d){d.at=F.serverTimestamp();return F.setDoc(ref(p),d)},
      /* كله يتنفذ مع بعض أو مفيش حاجة تتنفذ. من غير بيانات = مسح */
      batch:function(ops){var b=F.writeBatch(db);ops.forEach(function(o){
        if(o[1]){o[1].at=F.serverTimestamp();b.set(ref(o[0]),o[1])}else b.delete(ref(o[0]))});return b.commit()},
      top:function(col,field,n){return F.getDocs(F.query(F.collection(db,col),F.orderBy(field,'desc'),F.limit(n))).then(function(q){
        return q.docs.map(function(d){var o=d.data();o.id=d.id;return o})})},
      above:function(col,field,v){return F.getCountFromServer(F.query(F.collection(db,col),F.where(field,'>',v))).then(function(s){return s.data().count})},
      reauth:function(){
        if(NATIVE)return nativeCredential().then(function(c){return A.reauthenticateWithCredential(auth.currentUser,c)});
        return A.reauthenticateWithPopup(auth.currentUser,google())},
      removeUser:function(){return A.deleteUser(auth.currentUser)}
    };
  });
}
function load(){
  if(api)return Promise.resolve(api);
  if(!loading)loading=(fake?Promise.resolve(fake):firebaseBackend()).then(function(b){
    api=b;api.onUser(function(u){user=u;ready=false;nameMsg='';draft='';render();if(u)sync()});return api;
  }).catch(function(e){loading=null;throw e});
  return loading;
}

/* ---------- المزامنة ---------- */
function apply(cloud,m){
  if(inShift())return;
  put(SAVE,cloud.save||null);put(BAG,cloud.bag||null);
  m.sig=sig(local());setMeta(m);
  location.reload();
}
function sync(){
  if(!user||busy||inShift()||!navigator.onLine)return Promise.resolve();
  busy=true;var uid=user.uid;
  var cloud=null;
  return api.get('users/'+uid).then(function(c){
    cloud=c;
    var m=meta();
    return claim(uid,(cloud&&cloud.name)||(m.uid===uid?m.name:''));
  }).then(function(name){
    if(!user||user.uid!==uid||inShift())return;
    var m=meta(),mine=local(),linked=m.uid===uid;
    if(!linked){m.uid=uid;m.sig=null;m.rev=null;m.pending={}}
    m.name=name;ready=true;setMeta(m);
    if(cloud){
      var same=sig(cloud)===sig(mine),changed=sig(mine)!==m.sig,cloudMoved=cloud.rev!==m.rev;
      if(!same&&cloudMoved){
        var takeCloud;
        if(fresh(mine)||(linked&&!changed))takeCloud=true;
        else{
          var c=parse(cloud.save),l=parse(mine.save);
          takeCloud=window.confirm('فيه تقدم محفوظ على حسابك:\nعلى الحساب: '+(c.shifts||0)+' شيفت و '+(c.coins||0)+' بقشيش\nعلى الموبايل ده: '+(l.shifts||0)+' شيفت و '+(l.coins||0)+' بقشيش\n\nموافق = استخدم اللي على الحساب\nإلغاء = استخدم اللي على الموبايل');
        }
        if(takeCloud){m.rev=cloud.rev;apply(cloud,m);return}
      }
      if(same){m.sig=sig(mine);m.rev=cloud.rev;setMeta(m);return publish(m)}
      if(!changed&&!cloudMoved){setMeta(m);return publish(m)}
    }
    var rev=Date.now()+'-'+Math.random().toString(36).slice(2,8);
    return api.set('users/'+uid,{save:mine.save,bag:mine.bag,name:m.name||'',rev:rev}).then(function(){
      m.sig=sig(mine);m.rev=rev;m.pending=meta().pending;setMeta(m);return publish(m)});
  }).then(function(){note='';}).catch(function(e){console.warn('sync',e);note='مقدرتش أحفظ أونلاين، هحاول تاني.'})
   .then(function(){busy=false;render()});
}
/* الاسم ونجوم ونقط الأسبوع */
function publish(m){
  if(!m.name)return Promise.resolve();
  var uid=user.uid,w=weekId(),s=stars(),jobs=[];
  if(m.shown!==uid+'|'+m.name+'|'+s)
    jobs.push(api.set('board/'+uid,{name:m.name,stars:s}).then(function(){var x=meta();x.shown=uid+'|'+m.name+'|'+s;setMeta(x)}));
  var add=m.pending[w]||0;
  if(add>0){var p='weeks/'+w+'/players/'+uid;
    jobs.push(api.get(p).then(function(cur){
      return api.set(p,{name:m.name,pts:Math.min(1000000,((cur&&cur.pts)||0)+add)})}).then(function(){
        var x=meta();x.pending[w]=Math.max(0,(x.pending[w]||0)-add);
        x.weeks=x.weeks||[];if(x.weeks.indexOf(w)<0)x.weeks.push(w);setMeta(x)}));
  }
  return Promise.all(jobs);
}
/* بيتنده من اللعبة بعد كل شيفت */
window.DivaAccount={
  shift:function(res){
    var m=meta();if(!m.uid)return;
    var pts=Math.max(0,Math.round((res.score||0)*(res.rating||0)/5));
    if(!pts)return;
    var w=weekId(),old=m.pending[w]||0;m.pending={};m.pending[w]=old+pts;setMeta(m);
  }
};

/* ---------- الشاشة ---------- */
function el(tag,cls,txt){var e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e}
function btn(txt,cls,fn){var b=el('button',cls,txt);b.type='button';b.addEventListener('click',fn);return b}
var css=el('style');css.textContent=
'#ldOv{position:absolute;inset:0;z-index:20;background:radial-gradient(ellipse at 50% 30%,#3a2418,#150b07);color:#f6ede0;direction:rtl;overflow:auto;padding:10px 14px;box-sizing:border-box;text-align:center}'+
'#ldOv[hidden]{display:none}#ldOv .in{max-width:520px;margin:0 auto}'+
'#ldOv .row{display:flex;gap:8px;justify-content:center;align-items:center;flex-wrap:wrap;margin:6px 0}'+
'#ldOv button{min-width:0;font-size:14px;padding:8px 16px;background:#2a170e;color:#ffd166;border:2px solid #8a6a1f}'+
'#ldOv button.on{background:#d4a72c;color:#2a1a05}'+
'#ldOv h1{margin:2px 0;font-size:26px;color:#ffd166}#ldOv p{margin:6px 0;font-size:13px}#ldOv a{color:#ffd166}'+
'#ldOv input{font:inherit;font-size:16px;padding:8px;border-radius:10px;border:2px solid #8a6a1f;width:180px;text-align:center}'+
'#ldOv ol{list-style:none;padding:0;margin:8px 0}#ldOv li{display:flex;gap:10px;padding:6px 12px;border-radius:10px;background:rgba(0,0,0,.3);margin:4px 0;font-weight:900}'+
'#ldOv li.me{border:2px solid #ffd166}#ldOv li span{flex:1;text-align:right}#ldOv li b{color:#ffd166}';
document.head.appendChild(css);
var ov=el('div');ov.id='ldOv';ov.hidden=true;
var box=el('div','in');ov.appendChild(box);
var head=el('div'),list=el('div');box.appendChild(head);box.appendChild(list);
(document.getElementById('wrap')||document.body).appendChild(ov);

function render(){
  if(ov.hidden)return;
  head.textContent='';
  var top=el('div','row');top.appendChild(btn('رجوع ›','',function(){ov.hidden=true}));top.appendChild(el('h1','','المتصدرين'));head.appendChild(top);
  var tabs=el('div','row');
  [['week','الأسبوع ده'],['all','كل الوقت (النجوم)']].forEach(function(t){
    tabs.appendChild(btn(t[1],tab===t[0]?'on':'',function(){tab=t[0];render()}))});
  head.appendChild(tabs);
  var m=meta();
  if(!user){
    head.appendChild(el('p','','سجّل بجوجل عشان تحفظ تقدمك وتدخل المنافسة. التسجيل اختياري.'));
    var r=el('div','row');r.appendChild(btn('تسجيل الدخول بجوجل','on',signIn));head.appendChild(r);
  }else if(!ready){
    head.appendChild(el('p','','بيتأكد من اسمك… محتاج نت.'));
  }else if(!m.name){
    head.appendChild(el('p','','اختار اسم يظهر للاعبين. خد بالك: مش هتقدر تغيره بعد كده.'));
    var f=el('div','row'),i=el('input');i.maxLength=16;i.value=draft;
    i.addEventListener('input',function(){draft=i.value});f.appendChild(i);
    f.appendChild(btn('حفظ','on',function(){saveName(i.value)}));
    head.appendChild(f);
    if(nameMsg)head.appendChild(el('p','',nameMsg));
  }else{
    head.appendChild(el('p','','اسمك: '+m.name));
  }
  if(user){
    var acc=el('div','row');
    acc.appendChild(btn('تسجيل الخروج','',function(){sync().then(function(){return api.signOut()})}));
    acc.appendChild(btn('مسح الحساب','',removeAccount));
    head.appendChild(acc);
  }
  if(note)head.appendChild(el('p','',note));
  var pv=el('p'),a=el('a','','الخصوصية');a.href='privacy.html';pv.appendChild(a);head.appendChild(pv);
  fill();
}
var fillN=0;
function fill(){
  var n=++fillN,w=weekId(),col=tab==='week'?'weeks/'+w+'/players':'board',field=tab==='week'?'pts':'stars';
  list.textContent='';list.appendChild(el('p','','بيحمّل…'));
  load().then(function(){return api.top(col,field,50)}).then(function(rows){
    if(n!==fillN)return;list.textContent='';
    if(!rows.length){list.appendChild(el('p','','لسه مفيش حد. خليك الأول!'));return}
    var ol=el('ol'),found=false;
    function line(rank,r,me){var li=el('li',me?'me':'');
      li.appendChild(el('b','',['🥇','🥈','🥉'][rank-1]||String(rank)));li.appendChild(el('span','',r.name));
      li.appendChild(el('b','',r[field]+(tab==='week'?' نقطة':' ⭐')));ol.appendChild(li)}
    rows.forEach(function(r,i){var me=!!user&&r.id===user.uid;found=found||me;line(i+1,r,me)});
    list.appendChild(ol);
    if(user&&!found)return api.get(col+'/'+user.uid).then(function(mine){
      if(!mine||n!==fillN)return;
      return api.above(col,field,mine[field]).then(function(c){if(n===fillN)line(c+1,mine,true)})});
  }).catch(function(e){console.warn('board',e);if(n!==fillN)return;list.textContent='';list.appendChild(el('p','','محتاج نت عشان تشوف المتصدرين.'))});
}
function saveName(v){
  if(!user||busy)return;
  var n=cleanName(v),uid=user.uid;
  if(!goodName(n)){nameMsg='الاسم حروف وأرقام بس، من ٢ لـ ١٦.';render();return}
  if(!window.confirm('اسمك هيبقى «'+n+'» ومش هتقدر تغيره بعد كده. متأكد؟'))return;
  busy=true;
  claim(uid,n).then(function(name){
    if(!user||user.uid!==uid)return;
    var x=meta();x.uid=uid;x.name=name;x.sig=null;setMeta(x);
  }).catch(function(e){console.warn('name',e);nameMsg='مقدرتش أحجز الاسم، جرّب تاني.'})
   .then(function(){busy=false;render();return sync()});
}
function signIn(){
  if(!api){note='لسه بيحمّل، دوس تاني بعد ثانية.';load().then(render,function(){});render();return}
  api.signIn().catch(function(e){console.warn('signin',e);note='التسجيل ما كملش. '+((e&&(e.code||e.message))||'');render()});
}
function removeAccount(){
  if(!window.confirm('هتتمسح نسخة التقدم الأونلاين واسمك من المتصدرين. التقدم اللي على الموبايل هيفضل. متأكد؟'))return;
  var uid=user.uid,m=meta(),weeks=(m.weeks||[]).slice();if(weeks.indexOf(weekId())<0)weeks.push(weekId());
  busy=true;
  api.reauth().then(function(){return api.get('owners/'+uid)}).then(function(own){
    var ops=weeks.map(function(w){return ['weeks/'+w+'/players/'+uid]})
      .concat([['board/'+uid],['users/'+uid]]);
    if(own)ops.push(['owners/'+uid],['names/'+own.key]); /* الاسم بيرجع متاح */
    return api.batch(ops)})
  .then(function(){return api.removeUser()})
  .then(function(){put(META,null);note='الحساب اتمسح.'})
  .catch(function(e){console.warn('delete',e);note='مقدرتش أمسح الحساب، جرّب تاني.'})
  .then(function(){busy=false;render()});
}

var home=btn('','hbtn',function(){note='';ov.hidden=false;render()});
home.id='ldBtn';
home.innerHTML='<svg class="ic2" viewBox="0 0 24 24" fill="none" stroke="#ffd45e" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21V11h6v10M9 21V4h6v17M15 21v-7h6v7M2 21h20"/></svg><span>المتصدرين</span>';
var col=document.querySelector('#homeOv .hcol.right');if(col)col.appendChild(home);

/* نحمّل Firebase بدري عشان نافذة جوجل تفتح من أول ضغطة */
load().catch(function(){});
setInterval(function(){if(user&&sig(local())!==meta().sig)sync()},20000);
document.addEventListener('visibilitychange',function(){if(user)sync()});
window.addEventListener('online',function(){load().then(function(){if(user)sync()},function(){})});
/* بعد الشيفت: ابعت النقط من غير ما نستنى */
window.DivaAccount.flush=function(){if(user)sync()};
})();
