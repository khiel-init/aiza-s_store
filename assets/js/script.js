'use strict';
const $=i=>document.getElementById(i);
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
// Keep in sync with tools/check-data.js.
const SMALL=new Set(['at','ng','sa','and','of','or','choco']);
const titleCase=s=>s.trim().split(/\s+/).map((w,i)=>i&&SMALL.has(w.toLowerCase())?w.toLowerCase():w.replace(/\p{L}/u,c=>c.toUpperCase())).join(' ');
const cleanName=s=>s.replace(/\s+/g,' ').trim();
let S={cats:[],items:[]},cat='All',missingOnly=false,edit=false,dirty=false,busy=false,st='',sha=null,timer=null,etag=null,last='',tt,ver=0,q=Promise.resolve(),base='',savedAt=0,role='guest',cart=[],pmode='r',recv='';
const GK='aiza_gh_v1',dg=$('dg'),missingBtn=$('missingPriceBtn');
const sig=d=>JSON.stringify(d);
const mon=v=>v==null||v===''?null:typeof v==='number'?'₱'+v.toLocaleString('en-PH',{minimumFractionDigits:v%1?2:0}):/^\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)+$/.test(String(v).trim())?'₱'+String(v).trim().replace(/\s*\/\s*/g,' / ₱'):String(v);
const num=v=>{
v=String(v).trim();if(v==='')return null;
if(/^\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)+$/.test(v))return v;
if(v[0]==='₱')v=v.slice(1).trim();
if(!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(v))return NaN;
const n=Number(v.replace(/,/g,''));return Number.isFinite(n)?n:NaN};
// Barcodes: a product can have several (pack/box and single piece usually differ). Stored as item.b = ['480...', ...]
const bc=s=>{s=String(s).replace(/[\s-]/g,'');return /^\d{12}$/.test(s)?'0'+s:s}; // UPC-A is EAN-13 with a leading 0
const bcs=i=>[].concat(i.b||[]).map(String);
const parseCodes=s=>[...new Set(String(s).split(/[\s,;]+/).map(x=>x.trim()).filter(Boolean))];
const byCode=code=>S.items.find(i=>bcs(i).some(b=>bc(b)===bc(code)));
const addCode=(inp,code)=>{const l=parseCodes(inp.value);if(!l.some(x=>bc(x)===bc(code)))l.push(code);inp.value=l.join(', ')};
function toast(m,ms){const t=$('toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('on'),ms||2200)}

/* ---------- theme: Auto follows the phone; Light/Dark are remembered in this browser ---------- */
const TK='aiza_theme',themeGet=()=>{try{const t=localStorage.getItem(TK);return t==='light'||t==='dark'?t:'auto'}catch(e){return 'auto'}};
function themeSet(m){try{m==='auto'?localStorage.removeItem(TK):localStorage.setItem(TK,m)}catch(e){}
m==='auto'?document.documentElement.removeAttribute('data-theme'):document.documentElement.setAttribute('data-theme',m)}

/* ---------- sounds: synthesised with Web Audio (no files, works offline) ---------- */
let AC=null;
function ac(){try{if(!AC){const C=window.AudioContext||window.webkitAudioContext;if(!C)return null;AC=new C()}if(AC.state==='suspended')AC.resume();return AC}catch(e){return null}}
['pointerdown','touchend','keydown'].forEach(t=>addEventListener(t,ac,{passive:true})); // phones only allow sound after a tap, so unlock on the first one
function tone(f,d,o){o=o||{};const c=ac();if(!c)return;
const go=()=>{try{const t=c.currentTime+(o.at||0),os=c.createOscillator(),g=c.createGain();os.type=o.type||'square';os.frequency.setValueAtTime(f,t);
g.gain.setValueAtTime(0.0001,t);g.gain.exponentialRampToValueAtTime(o.v||.4,t+.008);g.gain.exponentialRampToValueAtTime(0.0001,t+d);
os.connect(g);g.connect(c.destination);os.start(t);os.stop(t+d+.03)}catch(e){}};
c.state==='running'?go():c.resume().then(go).catch(()=>{})}
const sfx={
tap(){tone(1000,.07,{v:.55})},                                  // cart icon tap (loud click)
unlock(){tone(880,.12,{type:'triangle',v:.6});tone(1320,.2,{type:'triangle',v:.6,at:.12})}, // 3rd tap: cashier mode opens
beep(){tone(1800,.12,{v:.45})},                                  // product scanned / added
bad(){tone(240,.14,{type:'sawtooth',v:.45});tone(180,.22,{type:'sawtooth',v:.45,at:.16})} // not found / no price
};

/* ---------- dialog helper ---------- */
function dlg(title,fields,okTxt,onOk,danger){
if(dg.open)dg.close();dg.replaceChildren();
const f=el('form'),ins={},msg=el('div','err');f.append(el('h3',0,title));
fields.forEach(x=>{if(x.p){f.append(el('p',0,x.p));return}
const l=el('label',0,x.l);let i;
if(x.opts){i=el('select');x.opts.forEach(o=>{const op=el('option',0,o);op.value=o;i.append(op)})}
else{i=el('input');i.type=x.type||'text';i.placeholder=x.ph||'';if(x.im)i.inputMode=x.im}
i.value=x.v==null?'':x.v;i.autocomplete='off';ins[x.k]=i;
if(x.scan){const rw=el('div','brow'),sb=el('button','btn','Scan');sb.type='button';sb.onclick=()=>x.scan(i);rw.append(i,sb);l.append(rw)}else l.append(i);f.append(l)});
const row=el('div','btns'),no=el('button','btn','Cancel'),ok=el('button','btn '+(danger?'danger':'pri'),okTxt);
no.type='button';no.onclick=()=>dg.close();row.append(no,ok);f.append(msg,row);
f.onsubmit=async e=>{e.preventDefault();ok.disabled=true;const r=await onOk(ins);
if(!f.isConnected)return;ok.disabled=false;if(r)msg.textContent=r;else dg.close()};
dg.append(f);dg.showModal();
if(!danger){const a=f.querySelector('input,select');if(a)a.focus()}}
dg.onclick=e=>{if(e.target===dg)dg.close()};
const confirmDlg=(m,fn)=>dlg('Are you sure?',[{p:m}],'Delete',()=>{fn()},1);

/* ---------- cashier mode: no password. Read + checkout only; never edits, never touches data.json or the GitHub token ---------- */
const STORE='Aiza’s Store',CK='aiza_cashier',MK='aiza_mode';
// The chosen mode ('list' | 'cashier' | 'edit') is remembered, so a reload stays where you were.
const modeGet=()=>{try{const m=localStorage.getItem(MK);return m==='cashier'||m==='edit'?m:!m&&localStorage.getItem(CK)==='1'?'cashier':'list'}catch(e){return 'list'}};
const modeSet=m=>{try{localStorage.setItem(MK,m);localStorage.removeItem(CK)}catch(e){}};
let entering=false;
const curMode=()=>edit?'edit':role==='cashier'?'cashier':'list';
const modeName=()=>edit?'Edit':role==='cashier'?'Cashier':'Price List';
function paintTitle(){const t=$('ttl'),m=modeName(),b=el('button','role',entering?'Opening Edit…':m);b.type='button';b.dataset.m=curMode();b.setAttribute('aria-haspopup','dialog');b.setAttribute('aria-label','Mode: '+m+'. Change mode');t.textContent=STORE;t.append(b);document.title=m+' · '+STORE}
function setCashier(on){role=on?'cashier':'guest';modeSet(on?'cashier':'list');
if(!on){cart=[];pmode='r';recv='';try{if(location.hash==='#cashier')history.replaceState(null,'',location.pathname+location.search)}catch(e){}}
paintTitle();draw();adm()}
function exitCashier(){if(!cart.length){setCashier(false);return}dlg('Exit cashier?',[{p:'The cart will be emptied.'}],'Exit',()=>{setCashier(false)},1)}
const asAdmin=()=>{role='admin';cart=[];pmode='r';recv='';modeSet('edit')};
const rnd=n=>Math.round(n*100)/100;
// Price state of an item in the current mode: ok (one price), none (missing/unreadable) or pick (e.g. "10/25": cashier must choose one).
function pst(it,pk){const v=pmode==='w'?it.w:it.r;if(v==null||v==='')return{k:'none'};const n=num(v);
if(typeof n==='number')return n>=0?{k:'ok',p:n}:{k:'none'};
if(typeof n==='string'){const o=n.split('/').map(x=>Number(x.trim())),c=pk&&pk[pmode];return o.includes(c)?{k:'ok',p:c}:{k:'pick',o}}
return{k:'none'}}
function calc(){let t=0,bad=false;const rows=cart.map(l=>{const s=pst(l.ref,l.pk);if(s.k==='ok')t+=s.p*l.qty;else bad=true;return{l,s}});return{rows,t:rnd(t),bad}}
const pname=()=>pmode==='w'?'wholesale':'retail';
function addCart(it){
const l0=cart.find(x=>x.ref===it),s=pst(it,l0&&l0.pk);
if(s.k==='none'){sfx.bad();toast('No '+pname()+' price');return}
const put=c=>{let l=cart.find(x=>x.ref===it);if(l)l.qty++;else cart.push(l={ref:it,qty:1,pk:null});if(c!=null)(l.pk=l.pk||{})[pmode]=c;sfx.beep();cbar();toast('Added: '+it.n)};
if(s.k==='ok'){put();return}
const t=s.o.map(x=>mon(x));
dlg('Pick a price',[{p:it.n+' has more than one '+pname()+' price.'},{k:'p',l:'Price',opts:t}],'Add to cart',I=>{put(s.o[t.indexOf(I.p.value)])})}
function modeSeg(onSet){const g=el('div','seg');[['r','Retail'],['w','Wholesale']].forEach(([k,t])=>{const b=el('button','sg'+(pmode===k?' on':''),t);b.type='button';b.setAttribute('aria-pressed',String(pmode===k));b.onclick=()=>{if(pmode!==k){pmode=k;onSet()}};g.append(b)});return g}
const cbar=()=>{if(role==='cashier'&&cashUpd)cashUpd()};
// Cashier screen: no price list. Only a scan button, the cart, and (while typing in search) matching names to add.
let cashUpd=null;
function cashDraw(){
const L=$('list'),h=L.firstElementChild;
if(cashUpd&&h&&h.classList.contains('cashcard')&&L.children.length===1){cashUpd();return}
const c=el('article','card cashcard'),sw=el('div','segw'),sb=el('button','btn pri','Scan barcode'),rs=el('div'),ln=el('div'),tot=el('div','ctot'),note=el('div','err'),lb=el('label',0,'Amount received'),inp=el('input'),chg=el('div','chg'),
bs=el('button','btn pri','Save receipt'),bp=el('button','btn soon'),ns=el('button','btn','New sale');
sb.type=bs.type=bp.type=ns.type='button';
inp.type='text';inp.inputMode='decimal';inp.placeholder='e.g. 500';inp.value=recv;lb.append(inp);
sb.onclick=()=>$('scn').click();
bp.setAttribute('aria-disabled','true');bp.append('Print receipt',el('span','badge','Coming soon'));bp.onclick=()=>toast('Receipt printing — coming soon');
const updChg=()=>{const r=num(recv),{t}=calc();chg.className='chg';chg.textContent='';
if(recv.trim()===''||typeof r!=='number'||Number.isNaN(r))return;const d=rnd(r-t);chg.textContent=d>=0?'Change: '+mon(d):'Short: '+mon(-d);if(d<0)chg.classList.add('short')};
const upd=()=>{
sw.replaceChildren(modeSeg(upd));
const qs=$('q').value.trim(),qw=words(qs);rs.replaceChildren();
if(qw.length){let f=rank(qw).slice(0,8);if(/^\d{8,14}$/.test(qs)){const m=byCode(qs);if(m&&!f.includes(m))f=[m,...f]}
if(!f.length)rs.append(el('div','empty sm','No match for “'+qs+'”.'));
f.forEach(it=>{const r=el('div','ci'),a=el('div','cr'),n=el('div'),b=el('button','btn pri','+ Add');b.type='button';
if(pst(it).k==='none'){b.disabled=true;b.textContent='No price'}
b.onclick=()=>{addCart(it);$('q').value='';upd()};
n.append(el('div','n',it.n));if(it.t)n.append(el('div','nt',it.t));a.append(n,b);r.append(a);rs.append(r)})}
const {rows,t,bad}=calc();ln.replaceChildren();
if(!rows.length)ln.append(el('div','empty sm','Cart is empty. Scan a barcode or search a product name.'));
rows.forEach(({l,s})=>{const r=el('div','ci'),a=el('div','cr'),q=el('div','qt'),m=el('button','qb','−'),p=el('button','qb','+');
m.type=p.type='button';m.setAttribute('aria-label','Less');p.setAttribute('aria-label','More');
m.onclick=()=>{if(--l.qty<1)cart=cart.filter(x=>x!==l);upd()};p.onclick=()=>{l.qty++;upd()};
q.append(m,el('span','qn',l.qty),p);
a.append(el('div','n',l.ref.n));r.append(a);
const b=el('div','cr');
if(s.k==='ok'){const u=el('small',0,mon(s.p)+' × '+l.qty+(pmode==='w'?' · per pack/box':''));b.append(u,el('b','lt',mon(rnd(s.p*l.qty))))}
else if(s.k==='none')b.append(el('span','cf','No '+pname()+' price'));
else{const sel=el('select');['Pick a price…',...s.o.map(x=>mon(x))].forEach((x,i)=>{const o=el('option',0,x);o.value=i-1;sel.append(o)});
sel.onchange=()=>{if(+sel.value>=0){(l.pk=l.pk||{})[pmode]=s.o[+sel.value];upd()}};b.append(sel)}
r.append(b,q);ln.append(r)});
tot.replaceChildren(el('span',0,'Total'),el('span',0,mon(t)));
note.textContent=bad?'Fix or remove the flagged items to save the receipt.':'';
bs.disabled=!rows.length||bad;ns.disabled=!rows.length&&recv===''&&!qs;updChg()};
inp.oninput=()=>{recv=inp.value;updChg()};
bs.onclick=saveReceipt;
ns.onclick=()=>{cart=[];pmode='r';recv='';inp.value='';$('q').value='';upd()};
c.append(sw,sb,rs,ln,tot,lb,chg,note,bs,bp,ns);
L.replaceChildren(c);cashUpd=upd;upd()}
// Receipt image: 384px wide, drawn at 2× so text is sharp. Names wrap; nothing is stored anywhere.
function receiptCanvas(){
const {rows,t}=calc(),r=num(recv),has=recv.trim()!==''&&typeof r==='number'&&!Number.isNaN(r);
const W=384,P=16,LH=1.35,F='"Nunito Sans",system-ui,-apple-system,"Segoe UI",Roboto,sans-serif',m=n=>'₱'+n.toLocaleString('en-PH',{minimumFractionDigits:2,maximumFractionDigits:2}),fn=(w,z)=>w+' '+z+'px '+F;
const mc=el('canvas').getContext('2d'),ops=[];let y=P;
const wrap=(s,f,mw)=>{mc.font=f;const o=[];let c='';s.split(' ').forEach(w=>{const x=c?c+' '+w:w;if(mc.measureText(x).width>mw&&c){o.push(c);c=w}else c=x});if(c)o.push(c);return o};
const tx=(s,a,w,z,c)=>ops.push({s,a,y,f:fn(w,z),c:c||'#111'});
const line=(l,rt,w,z)=>{tx(l,'l',w,z);if(rt!=null)tx(rt,'r',w,z);y+=Math.round(z*LH)};
const div=()=>{y+=4;ops.push({d:1,y});y+=10};
tx(STORE,'c',700,20);y+=28;
tx(new Date().toLocaleString('en-PH'),'c',400,12,'#555');y+=17;
tx(pmode==='w'?'Wholesale prices (per pack/box)':'Retail prices (per piece)','c',600,12,'#555');y+=17;div();
rows.forEach(({l,s})=>{if(s.k!=='ok')return;
wrap(l.ref.n,fn(600,14),W-2*P).forEach(x=>{tx(x,'l',600,14);y+=19});
line(l.qty+' × '+m(s.p),m(rnd(s.p*l.qty)),400,13);y+=4});
div();line('TOTAL',m(t),700,18);y+=4;
if(has){line('Received',m(r),400,14);const d=rnd(r-t);line(d>=0?'Change':'Short',m(Math.abs(d)),700,14)}
y+=8;tx('Thank you!','c',600,14);y+=22;
const cv=el('canvas'),cx=cv.getContext('2d');cv.width=W*2;cv.height=Math.ceil((y+P)*2);cx.scale(2,2);
cx.fillStyle='#fff';cx.fillRect(0,0,W,y+P);cx.textBaseline='top';
ops.forEach(o=>{if(o.d){cx.strokeStyle='#999';cx.lineWidth=1;cx.setLineDash([4,3]);cx.beginPath();cx.moveTo(P,o.y);cx.lineTo(W-P,o.y);cx.stroke();return}
cx.font=o.f;cx.fillStyle=o.c;cx.textAlign=o.a==='r'?'right':o.a==='c'?'center':'left';cx.fillText(o.s,o.a==='r'?W-P:o.a==='c'?W/2:P,o.y)});
return cv}
async function saveReceipt(){ // call directly from the button's click (needs a user tap)
try{await document.fonts.ready}catch(e){}
const cv=receiptCanvas(),blob=await new Promise(r=>cv.toBlob(r,'image/png'));
if(!blob){toast('Couldn’t make the receipt');return}
const d=new Date(),pad=n=>String(n).padStart(2,'0'),name='aiza-receipt-'+d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+'-'+pad(d.getHours())+pad(d.getMinutes())+'.png',file=new File([blob],name,{type:'image/png'});
if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file]});return}catch(e){if(e.name==='AbortError')return}}
const a=el('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);toast('Receipt saved')}

/* ---------- list ---------- */
const price=(c,l,v)=>{const d=el('div','pr '+c),m=mon(v);d.append(el('small',0,l),el('b',m?'':'na',m||'—'));return d};
const missingPrice=i=>i.w==null||i.w===''||i.r==null||i.r==='';
function card(it){const c=el('article','card'),t=el('div');t.append(el('div','n',it.n));if(it.t)t.append(el('div','nt',it.t));
const p=el('div','pp');p.append(price('w','Wholesale',it.w),price('r','Retail',it.r));c.append(t,p);
if(edit){const a=el('div','acts'),e=el('button','mini','Edit'),d=el('button','mini dl','Delete');
e.onclick=()=>prodDlg(it);
d.onclick=()=>confirmDlg('Delete “'+it.n+'”?',()=>{S.items=S.items.filter(x=>x!==it);mark();draw();toast('Product deleted')});
a.append(e,d);c.append(a)}
return c}
const words=t=>(String(t).toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]);
/*SEARCH*/
// One scored engine for text, voice and picker search: whole words > prefixes > inner text > typos/phonetic, plus Tagalog/English synonyms and AI keywords (item.a).
const SYN=[['coffee','kape'],['milk','gatas'],['bread','tinapay'],['soap','sabon'],['oil','mantika'],['sugar','asukal'],['rice','bigas'],['egg','itlog'],['sardines','sardinas'],['cigarette','yosi','sigarilyo'],['noodles','pancit'],['salt','asin'],['vinegar','suka'],['garlic','bawang'],['onion','sibuyas'],['softdrink','soda'],['corned','corn','kornbeef','cornbeef']];
let aiHits=null;
const syn=t=>{const r=[t];SYN.forEach(g=>g.includes(t)&&g.forEach(x=>r.includes(x)||r.push(x)));return r};
const fold=t=>String(t).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const IX=new WeakMap();
const ix=i=>{const h=fold([i.n,i.t,i.c,i.a].filter(Boolean).join(' ')),o=IX.get(i);if(o&&o.h===h)return o;const r={h,w:words(h),nw:words(i.n),c:h.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'')};IX.set(i,r);return r};
const ws=(t,x)=>x===t?4:t.length>1&&x.startsWith(t)?3:t.length>3&&x.includes(t)?1.5:t.length>3&&!/\d/.test(t)&&Math.abs(x.length-t.length)<=2&&Math.min(lev(t,x),lev(ky(t),ky(x)))<=(t.length<8?1:2)?1:0;
function rank(qw,al=0){
qw=qw.filter(Boolean).map(fold);const out=[];
for(const i of S.items){const d=ix(i);let s=0,ok=true,miss=0;
for(const t of qw){let b=0;for(const v of syn(t))for(const x of d.w){const k=ws(v,x);if(k>b)b=k}
if(!b&&t.length>2&&d.c.includes(t))b=1.5;
if(!b){if(++miss>al){ok=false;break}continue}s+=b+(d.nw.includes(t)?1:0)}
if(!ok)continue;
const nm=d.nw.join(' '),q=qw.join(' ');
if(nm===q)s+=6;else if(nm.startsWith(q))s+=3;else if(nm.includes(q))s+=1.5;
out.push([s,i])}
if(!out.length&&qw.length>1&&!al)return rank(qw,Math.floor(qw.length/2));
out.sort((x,y)=>y[0]-x[0]);const r=out.map(x=>x[1]);r.top=out.length?out[0][0]/(qw.length||1):0;return r}
/*END*/
function draw(keep){
paintTitle();
document.body.classList.toggle('cm',role==='cashier');
if(role==='cashier'){cashDraw();return}
const q=$('q').value.trim().toLowerCase(),qw=words(q),L=$('list'),fr=document.createDocumentFragment();
if(cat!=='All'&&!S.cats.includes(cat))cat='All';
let found=(qw.length?(aiHits||rank(qw)):S.items).filter(i=>!missingOnly||missingPrice(i));
if(/^\d{8,14}$/.test(q)){const m=byCode(q);if(m&&!found.includes(m))found=[m,...found]}
let any=false;
const cs=S.cats.filter(c=>q||cat==='All'||c===cat);if(q)cs.sort((x,y)=>(found.findIndex(i=>i.c===x)+1||1e9)-(found.findIndex(i=>i.c===y)+1||1e9));
cs.forEach(c=>{
const its=found.filter(i=>i.c===c);
if(!its.length&&!(edit&&!q&&!missingOnly))return;any=true;
const s=el('section','cs'),h=el('div','hd'),t=el('h2',0,c);t.append(el('span','ct',its.length));h.append(t);
if(edit&&!q){const b=el('div','acts'),r=el('button','mini','Rename'),d=el('button','mini dl','Delete');
r.onclick=()=>catDlg(c);
d.onclick=()=>{const n=S.items.filter(i=>i.c===c).length;
confirmDlg('Delete the category “'+c+'”'+(n?' and its '+n+(n===1?' product?':' products?'):'?'),()=>{S.cats=S.cats.filter(x=>x!==c);S.items=S.items.filter(i=>i.c!==c);mark();draw();toast('Category deleted')})};
b.append(r,d);h.append(b)}
s.append(h);
if(!its.length)s.append(el('div','empty sm','No products here yet. Tap “+ Add product” to add one.'));
else{const g=el('div','grid');its.forEach(i=>g.append(card(i)));s.append(g)}
fr.append(s)});
L.replaceChildren(fr);
if(!any)L.append(el('div','empty',q?'No results for “'+$('q').value.trim()+'”. Try a different word.':missingOnly?'No products with missing prices.':'No products yet.'));
if(!any&&q&&aiReady()){const ab=el('button','btn','Ask AI');ab.type='button';ab.onclick=()=>aiFind(q);L.lastChild.append(el('br'),ab)}
const missingCount=S.items.filter(missingPrice).length;
missingBtn.textContent='Missing price ('+missingCount+')';missingBtn.setAttribute('aria-pressed',String(missingOnly));
if(keep)return;
const cf=document.createDocumentFragment();
['All',...S.cats].forEach(c=>{const b=el('button','chip'+(c===cat?' on':''),c);b.onclick=()=>{cat=c;draw();const o=document.querySelector('.chip.on');if(o)o.scrollIntoView({inline:'center',block:'nearest'})};cf.append(b)});
$('chips').setAttribute('aria-label','Categories');
$('chips').replaceChildren(cf);
$('sub').textContent=S.items.length?S.items.length+' products in '+S.cats.length+' categories':'Wholesale and retail prices';
const tl=$('tools');tl.replaceChildren();tl.hidden=!edit;
if(edit){const a=el('button','btn pri','+ Add product'),b=el('button','btn','+ Add category');
a.onclick=()=>prodDlg();b.onclick=()=>catDlg();tl.append(a,b)}}
missingBtn.title='Show products missing a wholesale or retail price';
missingBtn.onclick=()=>{missingOnly=!missingOnly;draw()};

/* ---------- add / edit forms ---------- */
const SUGGEST=['Furniture']; // always offered in "Add product", even if the category doesn't exist yet (it gets created on save)
function prodDlg(it,pre){
const isNew=!it,src=it||pre||{};
const cats=[...S.cats,...SUGGEST.filter(x=>!S.cats.some(c=>c.toLowerCase()===x.toLowerCase()))];
dlg(isNew?'Add product':'Edit product',[
{k:'n',l:'Name',v:src.n,ph:'e.g. Nescafe Classic 25g'},
{k:'c',l:'Category',opts:cats,v:it?it.c:(cat!=='All'?cat:cats[0])},
{k:'w',l:'Wholesale (per pack/box)',v:it&&it.w,ph:'e.g. 120',im:'decimal'},
{k:'r',l:'Retail (per piece)',v:it&&it.r,ph:'e.g. 6',im:'decimal'},
{k:'b',l:'Barcode (optional, use commas for more than one)',v:it?bcs(it).join(', '):(pre&&pre.b)||'',ph:'Scan or type the number',scan:inp=>scan(code=>addCode(inp,code))},
{k:'t',l:'Note (optional)',v:it&&it.t}],isNew?'Add product':'Save',I=>{
const n=cleanName(I.n.value);if(!n)return 'Please enter a product name.';
const c=I.c.value,w=num(I.w.value),r=num(I.r.value),bl=parseCodes(I.b.value);
if(Number.isNaN(w)||Number.isNaN(r))return 'Enter a valid price (numbers only).';
if([w,r].some(x=>typeof x==='number'&&x<0))return 'Prices can’t be negative.';
if(S.items.some(x=>x!==it&&x.c===c&&cleanName(x.n).toLowerCase()===n.toLowerCase()))return 'This product already exists in this category.';
for(const k of bl){const o=S.items.find(x=>x!==it&&bcs(x).some(y=>bc(y)===bc(k)));if(o)return 'Barcode '+k+' is already used by “'+o.n+'”.'}
const v={c,n,w,r,t:cleanName(I.t.value)};if(bl.length)v.b=bl;
if(!S.cats.includes(c))S.cats.push(c);
if(isNew){S.items.unshift(v);if(cat!=='All')cat=c}else{Object.assign(it,v);if(!bl.length)delete it.b}
mark();draw();toast(isNew?'Product added':'Product updated');if(pre&&pre.done)pre.done(isNew?v:it)})}
function catDlg(old){
dlg(old?'Rename category':'Add category',[{k:'n',l:'Category name',v:old,ph:'e.g. Drinks'}],old?'Save':'Add category',I=>{
if(!I.n.value.trim())return 'Please enter a category name.';
const n=titleCase(I.n.value);
if(S.cats.some(c=>c!==old&&c.toLowerCase()===n.toLowerCase()))return 'This category already exists.';
if(old){if(n===old)return;S.cats=S.cats.map(c=>c===old?n:c);S.items.forEach(i=>{if(i.c===old)i.c=n});if(cat===old)cat=n}
else{S.cats.push(n);cat=n}
mark();draw();toast(old?'Category renamed':'Category added')})}

/* ---------- admin: GitHub token is the key (no password in the code) + GitHub save ---------- */
const cfgGet=()=>{try{return JSON.parse(localStorage.getItem(GK))}catch(e){return null}};
const b64=s=>btoa(unescape(encodeURIComponent(s))),unb=s=>decodeURIComponent(escape(atob(s.replace(/\n/g,''))));
const url=c=>'https://api.github.com/repos/'+c.repo+'/contents/data.json';
const hdr=c=>({Authorization:'Bearer '+c.token,Accept:'application/vnd.github+json'});
async function ghGet(c){const r=await fetch(url(c)+'?ref='+encodeURIComponent(c.branch)+'&t='+Date.now(),{headers:hdr(c)});
if(!r.ok)throw new Error(r.status);const j=await r.json();sha=j.sha;let d;try{d=JSON.parse(unb(j.content))}catch(e){throw new Error('data.json')}
if(!Array.isArray(d.cats)||!Array.isArray(d.items))throw new Error('data.json');base=norm(d);return d}
const norm=d=>sig({cats:d.cats,items:d.items});
async function ghPut(c,out,retry){
const r=await fetch(url(c),{method:'PUT',headers:{...hdr(c),'Content-Type':'application/json'},body:JSON.stringify({message:'Update prices',content:b64(JSON.stringify(out,null,1)),sha,branch:c.branch})});
if((r.status===409||r.status===422)&&!retry){
const g=await fetch(url(c)+'?ref='+encodeURIComponent(c.branch)+'&t='+Date.now(),{headers:hdr(c)});
if(!g.ok)throw new Error(g.status);
const j=await g.json();
// Someone else changed data.json since we loaded it: don't overwrite their changes.
let remote;try{remote=JSON.parse(unb(j.content))}catch(e){throw new Error('data.json')}
if(norm(remote)!==base)throw new Error('conflict');
sha=j.sha;return ghPut(c,out,1)}
if(!r.ok)throw new Error(r.status);sha=(await r.json()).content.sha;base=norm(out)}
const why=e=>{const m=e&&e.message;return m==='conflict'?'Changed on another device — reload to get the latest'
:m==='401'?'GitHub token expired or was removed — get a new token'
:m==='403'?'GitHub refused (the token needs “Contents: Read and write”, or a rate limit was hit)'
:m==='404'?'Repo/branch not found, or the token has no access to it'
:m==='Failed to fetch'||m==='Load failed'||m==='NetworkError when attempting to fetch resource.'?'No internet — your change is not saved yet':'Couldn’t save ('+m+')'};
const mark=()=>{dirty=true;ver++;st='Saving…';adm();clearTimeout(timer);timer=setTimeout(flush,600)};
// Saves run one at a time; edits made during a save keep dirty=true and are saved right after.
const flush=()=>q=q.then(run);
async function run(){
if(!dirty)return;const c=cfgGet();
if(!c){lock('first');return}
const v=ver,out={cats:S.cats,items:S.items.filter(i=>i.n)};busy=true;adm();
try{await ghPut(c,out);last=sig(out);savedAt=Date.now();if(v===ver){dirty=false;st='Saved'}}
catch(e){st=why(e);toast(st,6000);if(e.message==='401')lock('expired')}
busy=false;adm()}
async function done(){clearTimeout(timer);if(dirty)await flush();if(dirty){toast('Not saved yet — '+st,6000);return}edit=false;role='guest';st='';modeSet('list');draw();adm();toast('Editing finished')}
function adm(){const a=$('adm');a.replaceChildren();
if(!edit){if(role==='cashier'){const c=el('button','btn','Exit cashier');c.type='button';c.onclick=exitCashier;a.append(c)}return}
a.append(el('span','st',st||'Edit mode'));
const d=el('button','btn pri','Done'),ai=el('button','btn','AI');d.type=ai.type='button';d.disabled=busy;d.onclick=done;
ai.title='AI search helper';ai.onclick=aiDlg;a.append(d,ai)}
const rp=(()=>{const h=location.hostname;return h.endsWith('.github.io')?h.split('.')[0]+'/'+(location.pathname.split('/')[1]||h):''})();
// 10 taps on the title: load the latest data with the saved token and enter edit mode.
function login(){
if(entering)return;
const c=cfgGet();
if(!c||!c.token){lock('first');return}
entering=true;paintTitle();
ghGet(c).then(d=>{if(modeGet()!=='edit')return; // the person picked another mode while this was loading
S=d;last=sig(S);cachePut(d);st='';asAdmin();edit=true;draw();adm()}).catch(e=>{
const m=e.message;
if(m==='401'){lock('expired');return}
toast(m==='data.json'?'data.json on GitHub is not in the right format':why({message:m}),6000)}).finally(()=>{entering=false;paintTitle()})}
const resume=()=>{if(modeGet()==='edit'&&!edit&&!locked())login()}; // back into Edit after a reload

/* ---------- access gate: nothing is shown until a GitHub token works ---------- */
const gate=$('gate'),gf=$('gf'),gm=$('gerr'),CACHE='aiza_cache_v1',DEFREPO=rp||'khiel-init/aiza-s_store';
const locked=()=>document.body.classList.contains('locked');
// Last good copy of data.json: the app opens instantly from it and keeps working offline. Removed on sign out.
const cacheGet=()=>{try{const d=JSON.parse(localStorage.getItem(CACHE));return d&&Array.isArray(d.cats)&&Array.isArray(d.items)?d:null}catch(e){return null}};
const cachePut=d=>{try{localStorage.setItem(CACHE,JSON.stringify(d))}catch(e){}};
// "Get new token" opens GitHub's token form already filled in (name, owner, 1 year, Contents: read and write). The repo itself still has to be picked there.
function tokenLink(repo){
const p={name:'Aiza Store price list',description:'Read and update the Aiza’s Store price list ('+repo+')',expires_in:'365',contents:'write'},o=repo.split('/')[0].trim();
if(o)p.target_name=o;
return 'https://github.com/settings/personal-access-tokens/new?'+new URLSearchParams(p)}
const GMSG={
expired:'Your GitHub token expired or was removed. Tap “Get new token”, then paste the new one below.',
denied:'GitHub didn’t accept this token for that repo. Check the repo name and branch, and that the token can read the repo’s Contents.',
badjson:'Connected, but data.json on GitHub is not valid JSON (leftover merge-conflict lines?). Fix the file on GitHub first.',
offline:'No internet connection. Connect once to load the price list; after that it also opens offline.'};
const gerr=m=>{gm.textContent=m||'';gm.hidden=!m};
const paintGate=()=>{const r=$('grepo').value.trim();$('gnew').href=tokenLink(r);$('gname').textContent=r.split('/')[1]||'your repo'};
function lock(why){
if(dg.open)dg.close();if($('sc').open)$('sc').close();
const c=cfgGet()||{};
document.documentElement.classList.remove('hk');document.body.classList.add('locked');gate.hidden=false;gate.classList.remove('wait');gate.dataset.why=why||'';
$('grepo').value=c.repo||DEFREPO;$('gbranch').value=c.branch||'main';$('gtok').value='';$('gtok').type='password';$('gshow').textContent='Show';
gerr(GMSG[why]||'');paintGate();window.scrollTo(0,0)}
function unlock(d){
if(d&&!edit&&!dirty){S=d;last=sig(d);cachePut(d)} // never replace what is being edited
document.body.classList.remove('locked');gate.hidden=true;gate.classList.remove('wait');gerr('');
paintTitle();draw();adm();
resume();
if(dirty)flush()} // unsaved edits from before the token expired are saved now
// Reads data.json with the saved token. The ETag lets GitHub answer "unchanged" (304), which is free and fast.
async function ghRead(c,tag){
let g;
try{g=await getJ(url(c)+'?ref='+encodeURIComponent(c.branch),{cache:'no-store',headers:{Authorization:'Bearer '+c.token,Accept:'application/vnd.github.raw+json',...(tag?{'If-None-Match':tag}:{})}})}
catch(e){if(e.name==='SyntaxError')throw new Error('data.json');throw e}
const {r,d}=g;
if(r.status===304)return{same:true};
if(!r.ok)throw new Error(r.status);
if(!d||!Array.isArray(d.cats)||!Array.isArray(d.items))throw new Error('data.json');
return{d,t:r.headers.get('ETag')}}
const gateWhy=e=>{const m=e.message;
return m==='401'?GMSG.expired:m==='403'||m==='404'?GMSG.denied:m==='data.json'?GMSG.badjson
:e.name==='AbortError'||e.name==='TypeError'?'Couldn’t reach GitHub. Check your internet connection and try again.':'Couldn’t connect ('+m+').'};
$('grepo').oninput=paintGate;
$('gshow').onclick=()=>{const t=$('gtok'),hide=t.type==='password';t.type=hide?'text':'password';$('gshow').textContent=hide?'Hide':'Show'};
gf.onsubmit=async e=>{e.preventDefault();
const saved=cfgGet()||{},n={repo:$('grepo').value.trim(),branch:$('gbranch').value.trim()||'main',token:$('gtok').value.trim()};
if(!n.token&&saved.token&&saved.repo===n.repo)n.token=saved.token; // "Try again" after being offline: reuse the saved token
if(!/^[^/\s]+\/[^/\s]+$/.test(n.repo)){gerr('Enter the repo as owner/repo, for example khiel-init/aiza-s_store.');return}
if(!n.token){gerr('Paste your GitHub token first. Tap “Get new token” if you don’t have one.');return}
const go=$('gok');go.disabled=true;go.textContent='Checking…';gerr('');
try{const g=await ghRead(n);localStorage.setItem(GK,JSON.stringify(n));etag=null;unlock(g.d)}
catch(err){gerr(gateWhy(err))}
finally{go.disabled=false;go.textContent='Connect'}};
function signOut(){
if(dirty){toast('Finish saving your changes first');return}
dlg('Sign out?',[{p:'The price list will be hidden on this phone until you connect again. Your AI keys stay saved.'}],'Sign out',()=>{
try{localStorage.removeItem(GK);localStorage.removeItem(CACHE)}catch(e){}
edit=false;role='guest';modeSet('list');cart=[];S={cats:[],items:[]};last='';etag=null;lock('first')},1)}

/* ---------- AI helper: any one key is enough; if it is busy or fails, the next one is used. Keys stay in this browser ---------- */
const AIS='aiza_ai_v2';
// Order = the order they are tried. m = default model; pre = how to re-pick a model if m was retired (see docs/research).
const AI=[
{id:'groq',n:'Groq',free:1,base:'https://api.groq.com/openai/v1',m:'openai/gpt-oss-20b',pre:[/gpt-oss-20b/,/gpt-oss-120b/],json:1,get:'https://console.groq.com/keys',ph:'gsk_…'},
{id:'gemini',n:'Google Gemini',free:1,base:'https://generativelanguage.googleapis.com/v1beta/openai',m:'gemini-2.5-flash-lite',pre:[/flash-lite/,/flash/],json:1,get:'https://aistudio.google.com/apikey',ph:'AIza…'},
{id:'cerebras',n:'Cerebras',free:1,base:'https://api.cerebras.ai/v1',m:'gpt-oss-120b',pre:[/gpt-oss/,/llama/],json:1,get:'https://cloud.cerebras.ai',ph:'csk-…'},
{id:'openrouter',n:'OpenRouter',free:1,base:'https://openrouter.ai/api/v1',m:'openrouter/free',get:'https://openrouter.ai/settings/keys',ph:'sk-or-…'},
{id:'mistral',n:'Mistral',free:1,base:'https://api.mistral.ai/v1',m:'mistral-small-latest',pre:[/mistral-small/,/ministral/],json:1,get:'https://console.mistral.ai/api-keys',ph:'Paste your key'},
{id:'openai',n:'OpenAI',base:'https://api.openai.com/v1',m:'gpt-5.4-nano',pre:[/^gpt-[\d.]+-nano$/,/^gpt-[\d.]+-mini$/],json:1,get:'https://platform.openai.com/api-keys',ph:'sk-…'},
{id:'claude',n:'Claude (Anthropic)',base:'https://api.anthropic.com/v1',m:'claude-haiku-5-5',pre:[/haiku/],claude:1,get:'https://console.anthropic.com/settings/keys',ph:'sk-ant-…'}];
const aiGet=()=>{let o=null;try{o=JSON.parse(localStorage.getItem(AIS))}catch(e){}o=o&&typeof o==='object'?o:{};return{k:o.k||{},m:o.m||{},h:o.h||{}}}; // k = keys, m = model typed by the person, h = model found automatically
const aiPut=o=>{try{localStorage.setItem(AIS,JSON.stringify(o))}catch(e){}};
(()=>{try{const old=localStorage.getItem('izaAI');if(!old)return;const o=aiGet(),id=/^gsk_/.test(old)?'groq':/^sk-or-/.test(old)?'openrouter':/^sk-ant-/.test(old)?'claude':/^AIza/.test(old)?'gemini':/^csk-/.test(old)?'cerebras':'openai';
if(!o.k[id])o.k[id]=old;aiPut(o);localStorage.removeItem('izaAI')}catch(e){}})(); // the old single key moves over once
const aiList=()=>{const o=aiGet();return AI.filter(p=>String(o.k[p.id]||'').trim())};
const aiReady=()=>aiList().length>0;
const aiModel=p=>{const o=aiGet();return String(o.m[p.id]||o.h[p.id]||p.m).trim()};
const aiHdr=(p,k)=>p.claude?{'x-api-key':k,'anthropic-version':'2023-06-01','anthropic-dangerous-direct-browser-access':'true'}:{Authorization:'Bearer '+k};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const aiCool={},aiBad={}; // provider id → busy until (ms) / the key that was rejected (this visit only)
const errText=j=>{const e=j&&(j.error||(Array.isArray(j)&&j[0]&&j[0].error));return e?String(e.message||e):''};
const jsonOf=s=>{s=String(s||'').trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'');
try{return JSON.parse(s)}catch(e){const a=s.indexOf('{'),b=s.lastIndexOf('}');if(a>=0&&b>a)return JSON.parse(s.slice(a,b+1));throw new Error('the answer was not JSON')}};
const AIX=/tts|image|live|audio|embed|vision|moderat|whisper|guard|transcri|realtime|search|rerank|ocr/i;
// One request to one provider → the parsed JSON answer.
async function aiCall(p,k,model,sys,user,json){
const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),30000);
try{
const body=p.claude?{model,max_tokens:2000,system:sys,messages:[{role:'user',content:user}]}
:{model,messages:[{role:'system',content:sys},{role:'user',content:user}],...(json?{response_format:{type:'json_object'}}:{})};
const r=await fetch(p.base+(p.claude?'/messages':'/chat/completions'),{method:'POST',headers:{'Content-Type':'application/json',...aiHdr(p,k)},body:JSON.stringify(body),signal:ctl.signal});
if(!r.ok){let j=null;try{j=await r.json()}catch(e){}const e=new Error(errText(j)||'HTTP '+r.status);e.status=r.status;e.retry=+r.headers.get('retry-after')||0;throw e}
const j=await r.json();
return jsonOf(p.claude?(j.content||[]).map(c=>c.text||'').join(''):j.choices&&j.choices[0]&&j.choices[0].message&&j.choices[0].message.content)
}finally{clearTimeout(t)}}
// Model retired or renamed? Ask the provider what it has now and take the newest match.
async function aiHeal(p,k){
try{const r=await fetch(p.base+'/models',{headers:aiHdr(p,k)});if(!r.ok)return null;
const j=await r.json(),ids=(j.data||j.models||[]).map(m=>String(m.id||m.name||'').replace(/^models\//,'')).filter(x=>x&&!AIX.test(x));
for(const re of p.pre){const m=ids.filter(x=>re.test(x)).sort((a,b)=>b.localeCompare(a,'en',{numeric:true}))[0];if(m)return m}}catch(e){}
return null}
const aiWhy=e=>e.name==='AbortError'?'took too long':e.status===429?'busy right now':aiKeyErr(e)?'key rejected':e.status===402?'no credit left':e.name==='TypeError'?'can’t reach it (offline, or blocked by the browser)':e.message;
const aiKeyErr=e=>e.status===401||e.status===403||/api key/i.test(e.message);
// A single provider, with its own repairs: no JSON mode → ask in plain text; unknown model → pick a current one.
async function aiTry(p,sys,user){
const k=String(aiGet().k[p.id]).trim();let json=!!p.json,mdl=aiModel(p),healed=false;
try{
for(let n=0;n<3;n++){
try{return await aiCall(p,k,mdl,sys,user,json)}
catch(e){
if(e.status===429||aiKeyErr(e))throw e;
if(e.status===400&&json){json=false;continue}
if((e.status===400||e.status===404)&&!healed&&p.pre){healed=true;const m=await aiHeal(p,k);if(m&&m!==mdl){mdl=m;const o=aiGet();o.h[p.id]=m;aiPut(o);continue}}
throw e}}
throw new Error('no answer')
}catch(e){
if(e.status===429)aiCool[p.id]=Date.now()+Math.min(60,e.retry||20)*1000;
if(aiKeyErr(e))aiBad[p.id]=k;
throw new Error(aiWhy(e))}}
// Tries every provider that has a key (in table order). If they are all just busy, waits a little and goes around once more.
async function aiAsk(sys,user){
const all=aiList();if(!all.length)throw new Error('Add an AI key in Settings first.');
let fails=[];
for(let round=0;round<2;round++){
fails=[];
for(const p of all){
if((aiCool[p.id]||0)>Date.now()){fails.push(p.n+': busy right now');continue}
if(aiBad[p.id]===String(aiGet().k[p.id]).trim()){fails.push(p.n+': key rejected');continue}
try{return await aiTry(p,sys,user)}catch(e){fails.push(p.n+': '+e.message)}}
const wait=Math.min(...all.map(p=>(aiCool[p.id]||0)-Date.now()).filter(x=>x>0));
if(round||!(wait<=40000))break; // nobody is just rate-limited for a short while: give up
await sleep(wait+300)}
throw new Error(fails.join(' · '))}
async function aiFind(q){toast('Asking AI…');try{const j=await aiAsk('You match a customer search to products in a Philippine sari-sari store price list. Customers use English, Tagalog, Taglish or misspellings. Return JSON {"ids":[up to 8 item numbers, best first]}; use [] if nothing fits.','Search: '+q+'\n'+S.items.map((i,n)=>n+'|'+i.n+'|'+i.c+(i.a?'|'+i.a:'')).join('\n'));
aiHits=(j.ids||[]).map(n=>S.items[n]).filter(Boolean);if(!aiHits.length){aiHits=null;toast('AI found nothing')}draw(1)}catch(e){toast('AI error: '+e.message,5000)}}
function aiDlg(){
const L=aiList();
if(!L.length){dlg('AI search helper',[{p:'No AI key yet. Add any one in Settings (Groq, Google Gemini, Cerebras and OpenRouter have free plans). AI then writes search keywords for your products, so everyone’s search gets smarter.'}],'Open settings',()=>{settings()});return}
const todo=S.items.filter(i=>!i.a);
dlg('AI search helper',[{p:todo.length?todo.length+' of '+S.items.length+' products have no search keywords yet. AI will write them (English, Tagalog, spellings), trying '+L.map(p=>p.n).join(', then ')+'. Tap Done afterwards to publish.':'All products already have search keywords.'}],'Generate keywords',async()=>{
if(!todo.length)return 'All products already have keywords.';
let n=0,err='';
try{for(let p=0;p<todo.length;p+=25){const b=todo.slice(p,p+25);toast('AI keywords '+Math.min(p+25,todo.length)+'/'+todo.length,4000);
const j=await aiAsk('For each numbered product from a Philippine sari-sari store price list, give 3-8 lowercase search keywords customers might type: English and Tagalog names, product type, common misspellings. No prices, no repeating the full name. Return JSON {"items":{"<number>":"keywords"}}.',b.map((i,k)=>k+'|'+i.n+'|'+i.c).join('\n'));
b.forEach((i,k)=>{const w=String(j.items&&j.items[k]||'').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim().slice(0,120);if(w){i.a=w;n++}})}}catch(e){err=e.message}
if(n){mark();draw()}
if(err)return 'AI error: '+err+(n?' ('+n+' products done so far)':'');
toast(n+' products got keywords. Tap Done to publish.')})}

/* ---------- settings: light/dark, AI keys, GitHub sign out ---------- */
function provCard(p){
const o=aiGet(),d=el('details','ap'),sm=el('summary'),ok=el('span','tg ok','Saved'),b=el('div','apb'),
kl=el('label',0,'API key'),kr=el('div','brow'),ki=el('input'),ks=el('button','btn','Show'),
ml=el('label',0,'Model (optional)'),mi=el('input'),res=el('div','ares'),ar=el('div','apa'),
tb=el('button','btn','Test'),gk=el('a','btn','Get key'),rm=el('button','btn','Remove');
sm.append(el('span','apn',p.n),el('span','tg',p.free?'Free plan':'Paid'),ok);
ki.type='password';ki.value=o.k[p.id]||'';ki.placeholder=p.ph;ki.setAttribute('aria-label',p.n+' API key');
mi.type='text';mi.value=o.m[p.id]||'';mi.placeholder=p.m;mi.setAttribute('aria-label',p.n+' model');
[ki,mi].forEach(i=>{i.autocomplete='off';i.autocapitalize='none';i.spellcheck=false});
ks.type=tb.type=rm.type='button';gk.href=p.get;gk.target='_blank';gk.rel='noopener noreferrer';
const paint=()=>{ok.hidden=!ki.value.trim();rm.hidden=!ki.value.trim()&&!mi.value.trim()};
const save=()=>{const s=aiGet(),v=ki.value.trim(),m=mi.value.trim();v?s.k[p.id]=v:delete s.k[p.id];m?s.m[p.id]=m:delete s.m[p.id];delete s.h[p.id];aiPut(s);delete aiBad[p.id];delete aiCool[p.id];paint()}; // saves as you type
ki.oninput=mi.oninput=()=>{save();res.textContent='';res.className='ares'};
ks.onclick=()=>{const hide=ki.type==='password';ki.type=hide?'text':'password';ks.textContent=hide?'Hide':'Show'};
rm.onclick=()=>{ki.value=mi.value='';save();res.textContent='Removed';res.className='ares'};
tb.onclick=async()=>{
if(!ki.value.trim()){res.textContent='Paste a key first.';res.className='ares bad';return}
save();tb.disabled=true;res.textContent='Testing…';res.className='ares';
try{await aiTry(p,'Reply with JSON only.','Return JSON {"ok":true}');res.textContent='Works — model '+aiModel(p);res.className='ares good'}
catch(e){res.textContent='Failed: '+e.message;res.className='ares bad'}
tb.disabled=false};
kl.append(kr);kr.append(ki,ks);ml.append(mi);ar.append(tb,gk,rm);b.append(kl,ml,res,ar);d.append(sm,b);paint();
d.open=!aiReady()&&p===AI[0];return d}
function settings(){
if(dg.open)dg.close();dg.replaceChildren();
const w=el('div','set'),seg=el('div','seg'),paint=()=>[...seg.children].forEach(b=>{const on=b.dataset.m===themeGet();b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))});
[['light','Light'],['dark','Dark'],['auto','Auto']].forEach(([m,t])=>{const b=el('button','sg',t);b.type='button';b.dataset.m=m;b.onclick=()=>{themeSet(m);paint()};seg.append(b)});paint();
w.append(el('h3',0,'Settings'),el('h4',0,'Appearance'),seg,el('p','hint','Auto follows your phone’s light/dark setting.'));
w.append(el('h4',0,'AI search helper'),el('p',0,'Add any one key — more is better. If one is busy or doesn’t work, the next one is used automatically. Keys stay in this browser only, never on the website or GitHub.'));
AI.forEach(p=>w.append(provCard(p)));
const c=cfgGet();
w.append(el('h4',0,'GitHub'),el('p',0,c?'Connected to '+c.repo+' ('+c.branch+').':'Not connected.'));
if(c){const so=el('button','btn warn','Sign out');so.type='button';so.onclick=signOut;w.append(so)}
const row=el('div','btns'),dn=el('button','btn pri','Done');dn.type='button';dn.onclick=()=>dg.close();row.append(dn);w.append(row);
dg.append(w);dg.showModal()}

/* ---------- barcode scan ---------- */
const sc=$('sc'),scn=$('scn'),FMT=['ean_13','ean_8','upc_a','upc_e','code_128','code_39','itf'];
let stream=null,scanId=0,zxP=null;
function stopCam(){scanId++;if(stream){stream.getTracks().forEach(t=>t.stop());stream=null}const v=sc.querySelector('video');if(v)v.srcObject=null}
sc.addEventListener('close',stopCam);
sc.onclick=e=>{if(e.target===sc)sc.close()};
const loadZX=()=>window.ZXing?Promise.resolve():(zxP=zxP||new Promise((ok,no)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';s.onload=ok;s.onerror=()=>{zxP=null;no(new Error('zxing'))};document.head.append(s)}));
// Native BarcodeDetector (Chrome/Android) when available; otherwise ZXing is loaded on demand (iPhone Safari, Firefox).
async function detector(){
if('BarcodeDetector' in window){try{const sup=await BarcodeDetector.getSupportedFormats(),f=FMT.filter(x=>sup.includes(x));
if(f.length){const d=new BarcodeDetector({formats:f});return async v=>{const r=await d.detect(v);return r.length?r[0].rawValue:null}}}catch(e){}}
await loadZX();
const Z=window.ZXing,F=Z.BarcodeFormat,h=new Map([[Z.DecodeHintType.POSSIBLE_FORMATS,[F.EAN_13,F.EAN_8,F.UPC_A,F.UPC_E,F.CODE_128,F.CODE_39,F.ITF]],[Z.DecodeHintType.TRY_HARDER,true]]);
const rd=new Z.MultiFormatReader(),cv=document.createElement('canvas'),cx=cv.getContext('2d',{willReadFrequently:true});
return async v=>{const w=v.videoWidth,ht=v.videoHeight;if(!w)return null;cv.width=w;cv.height=ht;cx.drawImage(v,0,0,w,ht);
try{return rd.decode(new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(cv))),h).getText()}catch(e){return null}}}
// Name lookup from the free Open Food / Beauty / Products Facts databases. full = exactly as found online; clean = name + size, no brand (for new products).
/*NAME*/
const qty=q=>String(q||'').replace(/(\d)\s*(g|kg|mg|ml|cl|l|oz|lb|pcs?)\b/gi,(m,n,u)=>n+(u.toLowerCase()==='l'?'L':u.toLowerCase())).replace(/\s+/g,' ').trim();
// Only parent-company names are dropped from the new product name; product brands (Coca-Cola, Safeguard, Lucky Me) stay.
const CO=new Set(['nestle','unilever','procter & gamble','p&g','universal robina','urc','monde nissin','nutriasia','san miguel','century pacific','liwayway','mondelez','danone','kraft heinz','johnson & johnson','reckitt','kimberly-clark','colgate-palmolive']);
function onlineName(p){const nm=(p.product_name||p.generic_name||'').trim(),br=(p.brands||'').split(',')[0].trim(),q=qty(p.quantity);
if(!nm&&!br)return null;
const full=[br&&nm.toLowerCase().includes(br.toLowerCase())?'':br,nm,q].filter(Boolean).join(' ').replace(/\s+/g,' ').trim();
let c=nm;for(const b of (p.brands||'').split(',').map(x=>x.trim()).filter(Boolean)){const f=fold(b).toLowerCase();if(CO.has(f)&&fold(c).toLowerCase().startsWith(f)){const r=c.slice(b.length).replace(/^\s*[-:]?\s*/,'').trim();if(r)c=r}}
c=c||br;if(q&&!c.toLowerCase().includes(q.toLowerCase()))c+=' '+q;
return {full,clean:c.replace(/\s+/g,' ').trim()}}
/*END*/
async function online(code){const k=bc(code);if(!/^\d{8,14}$/.test(k))return null;
for(const h of ['food','beauty','products']){const ac=new AbortController(),t=setTimeout(()=>ac.abort(),7000);
try{const r=await fetch('https://world.open'+h+'facts.org/api/v2/product/'+k+'.json?fields=product_name,generic_name,brands,quantity',{signal:ac.signal});
if(!r.ok)continue;const j=await r.json();if(j.status!==1||!j.product)continue;const o=onlineName(j.product);if(o)return o}catch(e){}finally{clearTimeout(t)}}
return null}
const candBtn=(i,fn)=>{const b=el('button','cand');b.type='button';b.append(el('span','n',i.n),el('small',0,i.c+(i.t?' · '+i.t:'')));b.onclick=fn;return b};
function pcard(i){const c=el('article','card'),t=el('div');t.append(el('div','n',i.n),el('div','nt',i.c+(i.t?' · '+i.t:'')));
const p=el('div','pp');p.append(price('w','Wholesale',i.w),price('r','Retail',i.r));c.append(t,p);return c}
function linkIt(i,code,done){sfx.beep();const l=bcs(i);if(!l.some(x=>bc(x)===bc(code)))l.push(code);i.b=l;mark();draw(1);done(i,0,1)}
function picker(code,box,done){
box.replaceChildren();const inp=el('input'),ls=el('div','scr');inp.type='search';inp.placeholder='Type the product name…';inp.autocomplete='off';inp.setAttribute('aria-label','Search products');
inp.oninput=()=>{const t=words(inp.value);ls.replaceChildren();if(!t.length)return;
const r=rank(t).slice(0,8);
if(!r.length)ls.append(el('p',0,'No match. Try another word.'));
r.forEach(i=>ls.append(candBtn(i,()=>linkIt(i,code,done))))};
box.append(el('p',0,'Search the product, then tap it to save barcode '+code+' to it.'),inp,ls);inp.focus()}
function lookup(code,out,msg,again){
out.replaceChildren();
const nx=el('button','btn','Scan next');nx.type='button';nx.onclick=again;
const show=(i,m,saved)=>{msg.textContent=(saved?'Saved · ':'Found · ')+code;const r=el('div','scf');
if(edit){const e=el('button','btn pri','Edit');e.type='button';e.onclick=()=>prodDlg(i,{done:u=>show(u,0,1)});r.append(e)}
r.append(nx);out.replaceChildren(pcard(i),r)};
const it=byCode(code);if(it){show(it);return}
msg.textContent='Not in the list yet · '+code;
const box=el('div','scr'),info=el('p',0,'Looking it up online…');box.append(info);out.append(box,nx);
online(code).then(g=>{if(!box.isConnected)return;
info.textContent=g?'Online database: “'+g.full+'”':'Not found in the online databases (or no internet).';
if(edit){const a=el('button','btn pri','Add as new product'+(g?' “'+g.clean+'”':''));a.type='button';a.onclick=()=>prodDlg(null,{b:code,n:g?g.clean:'',done:v=>show(v,0,1)});
const pk=el('button','btn','Add to an existing product…');pk.type='button';pk.onclick=()=>picker(code,box,show);box.append(a,pk)}
}).catch(()=>{})}

// Opens the camera scanner. With onCode (from the Add/Edit product dialog) it just hands back the number; without it, it looks the product up.
async function scan(onCode){
if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){toast('Camera not available. Use https and a supported browser.');return}
if(sc.open){sc.close();await new Promise(r=>setTimeout(r,30))}sc.showModal();
sc.replaceChildren();
const wrap=el('div','scw'),vid=el('video'),msg=el('p','scm','Starting camera…'),out=el('div','scr'),row=el('div','scf'),inp=el('input'),go=el('button','btn','Go'),cls=el('button','btn','Close');
vid.setAttribute('playsinline','');vid.muted=true;wrap.append(vid);
inp.type='text';inp.inputMode='numeric';inp.placeholder='Or type the barcode number';inp.autocomplete='off';inp.setAttribute('aria-label','Barcode number');
go.type='button';cls.type='button';row.append(inp,go);sc.append(wrap,msg,row,out,cls);
const found=raw=>{stopCam();const code=bc(raw);if(onCode){sc.close();if(role!=='cashier')sfx.beep();onCode(code);return} // cashier: addCart makes the sound
sfx[byCode(code)?'beep':'bad']();lookup(code,out,msg,start)};
const typed=()=>{const c=bc(inp.value);if(!/^\d{6,14}$/.test(c)){toast('Enter the barcode number');return}found(c)};
go.onclick=typed;inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();typed()}};
cls.onclick=()=>sc.close();
async function start(){
out.replaceChildren();msg.textContent='Starting camera…';
stopCam();const id=scanId;
try{
const det=await detector();if(id!==scanId)return;
const s=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
if(id!==scanId){s.getTracks().forEach(t=>t.stop());return}
stream=s;vid.srcObject=s;await vid.play();
msg.textContent='Point the camera at the barcode';
const loop=async()=>{if(id!==scanId)return;
try{const c=await det(vid);if(id!==scanId)return;if(c){found(c);return}}catch(e){}
setTimeout(loop,150)};
loop();
}catch(e){if(id===scanId)msg.textContent='Couldn’t start the camera. You can type the barcode number below.'}}
start()}
scn.onclick=()=>role==='cashier'?scan(code=>{const it=byCode(code);it?addCart(it):(sfx.bad(),toast('Barcode not in the price list'))}):scan();

/* ---------- load + refresh ---------- */
function apply(d){if(!d||!Array.isArray(d.items)||!Array.isArray(d.cats))return false;
if(edit||dirty||dg.open)return false; // busy: caller must retry later (don't remember this version yet)
const s=sig(d);if(s===last)return true;if(Date.now()-savedAt<180000)return false; // just saved: the live copy may still be the old one
last=s;S=d;cart=cart.map(l=>({...l,ref:S.items.find(i=>i.c===l.ref.c&&i.n===l.ref.n)})).filter(l=>l.ref);draw();return true}
// fetch + parse with a timeout, so a stalled connection can never freeze the refresh loop (booting stays true until this settles)
async function getJ(u,o){const ac=new AbortController(),t=setTimeout(()=>ac.abort(),15000);
try{const r=await fetch(u,{...o,signal:ac.signal});return{r,d:r.ok?await r.json():null}}finally{clearTimeout(t)}}
let booting=false;
// Refresh from GitHub with the saved token. first=true is the very first load (the gate is still up).
async function boot(first){
if(booting||(locked()&&!first))return;booting=true;
try{
const c=cfgGet();
if(!c||!c.token){lock('first');return}
const g=await ghRead(c,last&&etag?etag:null);
if(g.same){if(locked())unlock();return}
if(locked())unlock(g.d);else if(!apply(g.d))return; // busy (editing / just saved): don't remember this version, try again later
etag=g.t;cachePut(g.d)
}catch(e){
const m=e.message;
if(m==='401')lock('expired'); // token expired or removed → back to the gate
else if(locked()){ // the very first load failed
if(m==='data.json')lock('badjson');
else if(m==='403'||m==='404')lock('denied');
else{const cd=cacheGet();if(cd){unlock(cd);toast('Offline — showing the last saved prices',4000)}else lock('offline')}}
}finally{booting=false}}
// First thing that runs: no token → gate. Token + saved copy → open at once and refresh in the background.
function start(){
const c=cfgGet();
if(!c||!c.token){lock('first');return}
const cd=cacheGet();
if(cd)unlock(cd);else{gate.classList.add('wait');document.documentElement.classList.remove('hk')} // no saved copy yet: "Opening…" until GitHub answers
boot(true)}
let qt;$('q').oninput=()=>{aiHits=null;clearTimeout(qt);qt=setTimeout(()=>draw(1),100)};

/* ---------- voice search ---------- */
const SR=window.SpeechRecognition||window.webkitSpeechRecognition,mic=$('mic'),PH=$('q').placeholder;
const lev=(a,b)=>{const m=a.length,n=b.length;if(!m||!n)return m||n;let p=Array.from({length:n+1},(_,j)=>j);for(let i=1;i<=m;i++){const c=[i];for(let j=1;j<=n;j++)c[j]=Math.min(p[j]+1,c[j-1]+1,p[j-1]+(a[i-1]===b[j-1]?0:1));p=c}return p[n]};
const vocab=()=>{const v=new Set();S.items.forEach(i=>words(i.n+' '+(i.t||'')+' '+i.c).forEach(w=>v.add(w)));S.cats.forEach(c=>words(c).forEach(w=>v.add(w)));return v};
const ky=w=>w.replace(/ph/g,'f').replace(/ck/g,'k').replace(/[cq]/g,'k').replace(/x/g,'ks').replace(/z/g,'s').replace(/(.)\1+/g,'$1');
const snap=(w,v)=>{if(v.has(w)||w.length<3||/\d/.test(w))return w;const lim=w.length<=4?1:2,kw=ky(w);let b=w,bd=lim+1;v.forEach(x=>{if(Math.abs(x.length-w.length)>lim)return;const d=Math.min(lev(w,x),lev(kw,ky(x)));if(d<bd){bd=d;b=x}});return b};
const pick=(alts,v)=>{let best=[],bs=-1;alts.forEach((t,k)=>{const w=words(t),sc=(rank(w).top||0)-k*.01;if(w.length&&sc>bs){bs=sc;best=w}});return (bs>0?best:best.map(w=>snap(w,v))).join(' ')};
let rec=null;
function voice(){
if(rec){try{rec.stop()}catch(e){}return}
const r=new SR();rec=r;r.lang='en-PH';r.interimResults=true;r.maxAlternatives=5;r.continuous=false;
r.onstart=()=>{$('q').value='';draw(1);mic.classList.add('on');mic.setAttribute('aria-label','Stop listening');$('q').placeholder='Listening…'};
r.onresult=e=>{aiHits=null;const res=e.results[e.results.length-1];
if(res.isFinal){const alts=Array.from(res).map(a=>a.transcript);$('q').value=pick(alts,vocab())||alts[0].trim()}
else $('q').value=res[0].transcript;
draw(1)};
r.onerror=e=>{const m={'not-allowed':'Microphone access is blocked. Please allow it in your browser settings.','service-not-allowed':'Microphone access is blocked. Please allow it in your browser settings.','no-speech':'I didn’t hear anything. Tap the mic and try again.','audio-capture':'No microphone found.','network':'Voice search needs an internet connection.'}[e.error];if(m)toast(m)};
r.onend=()=>{rec=null;mic.classList.remove('on');mic.setAttribute('aria-label','Search by voice');$('q').placeholder=PH};
try{r.start()}catch(e){rec=null}}
if(SR)mic.onclick=voice;else mic.hidden=true;
/* Cart icon or title → choose Price List, Cashier or Edit. */
const ttl=$('ttl'),logo=$('logo'),md=$('md');
function openModes(){if(dg.open||md.open)return;md.querySelectorAll('[data-m]').forEach(x=>x.setAttribute('aria-current',String(x.dataset.m===curMode())));md.showModal()}
function setMode(m){
if(md.open)md.close();
const go=()=>{if(m==='cashier'){sfx.unlock();setCashier(true)}else{modeSet(m);paintTitle();if(m==='edit')resume()}};
if(edit){if(m!=='edit')done().then(()=>{if(!edit&&m==='cashier')go()});return} // done() saves first
if(role==='cashier'){if(m==='cashier')return;const leave=()=>{setCashier(false);go()};cart.length?dlg('Exit cashier?',[{p:'The cart will be emptied.'}],'Exit',leave,1):leave();return}
go()}
logo.onclick=ttl.onclick=openModes;
md.onclick=e=>{if(e.target===md||e.target.closest('.mx')){md.close();return}const o=e.target.closest('[data-m]');if(o)setMode(o.dataset.m)};
setInterval(()=>{if(!edit&&!dg.open&&!document.hidden&&!locked())boot()},60000);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&dirty){clearTimeout(timer);flush()}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!edit&&!locked())boot()}); // coming back to the app: refresh right away
addEventListener('online',()=>{resume();if(locked()){if(gate.dataset.why==='offline')boot(true)}else if(!edit)boot()});
addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
if(location.hash==='#cashier')modeSet('cashier');
if(modeGet()==='cashier')role='cashier';
document.body.classList.toggle('cm',role==='cashier');
paintTitle();adm();
$('setBtn').onclick=settings;
start();
