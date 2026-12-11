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
const STORE='Aiza’s Store',CK='aiza_cashier';
const cashierOn=()=>{try{return localStorage.getItem(CK)==='1'}catch(e){return false}};
const modeName=()=>edit?'Edit':role==='cashier'?'Cashier':'Price List';
function paintTitle(){const t=$('ttl'),m=modeName(),b=el('span','role',m);b.dataset.m=m.toLowerCase().replace(' ','');t.textContent=STORE;t.append(b)}
function setCashier(on){role=on?'cashier':'guest';try{on?localStorage.setItem(CK,'1'):localStorage.removeItem(CK)}catch(e){}
if(!on){cart=[];pmode='r';recv='';try{if(location.hash==='#cashier')history.replaceState(null,'',location.pathname+location.search)}catch(e){}}
paintTitle();draw();adm()}
function exitCashier(){if(!cart.length){setCashier(false);return}dlg('Exit cashier?',[{p:'The cart will be emptied.'}],'Exit',()=>{setCashier(false)},1)}
const asAdmin=()=>{role='admin';cart=[];pmode='r';recv='';try{localStorage.removeItem(CK)}catch(e){}};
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
if(!any&&q&&aiKey()){const ab=el('button','btn','Ask AI');ab.type='button';ab.onclick=()=>aiFind(q);L.lastChild.append(el('br'),ab)}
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
:m==='401'?'GitHub token is invalid or expired — tap ⚙ and enter a new token'
:m==='403'?'GitHub refused (no write permission or rate limit) — tap ⚙ and check the token'
:m==='404'?'Repo/branch not found, or the token has no access to it — tap ⚙ and check'
:m==='Failed to fetch'||m==='Load failed'||m==='NetworkError when attempting to fetch resource.'?'No internet — your change is not saved yet':'Couldn’t save ('+m+')'};
const mark=()=>{dirty=true;ver++;st='Saving…';adm();clearTimeout(timer);timer=setTimeout(flush,600)};
// Saves run one at a time; edits made during a save keep dirty=true and are saved right after.
const flush=()=>q=q.then(run);
async function run(){
if(!dirty)return;const c=cfgGet();
if(!c){st='Not connected to GitHub';adm();return}
const v=ver,out={cats:S.cats,items:S.items.filter(i=>i.n)};busy=true;adm();
try{await ghPut(c,out);last=sig(out);savedAt=Date.now();if(v===ver){dirty=false;st='Saved'}}
catch(e){st=why(e);toast(st,6000)}
busy=false;adm()}
async function done(){clearTimeout(timer);if(dirty)await flush();if(dirty){toast('Not saved yet — '+st,6000);return}edit=false;role='guest';st='';draw();adm();toast('Editing finished')}
function adm(){const a=$('adm');a.replaceChildren();
if(!edit){if(role==='cashier'){const c=el('button','btn','Exit cashier');c.type='button';c.onclick=exitCashier;a.append(c)}return}
a.append(el('span','st',st||'Edit mode'));
const d=el('button','btn pri','Done'),s=el('button','btn','⚙');d.disabled=busy;d.onclick=done;
s.title='GitHub settings';s.setAttribute('aria-label','GitHub settings');s.onclick=connect;const ai=el('button','btn','AI');ai.title='AI search helper';ai.onclick=aiDlg;a.append(d,ai,s)}
const rp=(()=>{const h=location.hostname;return h.endsWith('.github.io')?h.split('.')[0]+'/'+(location.pathname.split('/')[1]||h):''})();
function connect(){const c=cfgGet()||{};
dlg('Connect to GitHub',[{p:'You only need to do this once. The token is saved in this browser only, not on the website.'},
{k:'r',l:'Repo',ph:'owner/repo',v:c.repo||rp||'khiel-init/aiza-s_store'},{k:'b',l:'Branch',ph:'main',v:c.branch||'main'},{k:'t',l:'GitHub token',type:'password'}],'Connect',async I=>{
const n={repo:I.r.value.trim(),branch:I.b.value.trim()||'main',token:I.t.value.trim()};
if(!/^[^/\s]+\/[^/\s]+$/.test(n.repo))return 'Enter the repo as owner/repo.';
if(!n.token)return 'Enter your GitHub token.';
try{S=await ghGet(n)}catch(e){return e.message==='data.json'?'Connected, but data.json on GitHub is not valid JSON (leftover merge-conflict lines?). Fix the file on GitHub first.':'Couldn’t connect ('+e.message+'). Check the repo, branch and token.'}
localStorage.setItem(GK,JSON.stringify(n));asAdmin();edit=true;last=sig(S);draw();adm()})}
// 10 taps on the title: if this browser already has a GitHub token, load the latest data and enter edit mode; otherwise ask for the token.
function login(){
const c=cfgGet();
if(!c||!c.token){connect();return}
ghGet(c).then(d=>{S=d;last=sig(S);st='';asAdmin();edit=true;draw();adm()}).catch(e=>{
const m=e.message;
toast(m==='data.json'?'data.json on GitHub is not in the right format':why({message:m}),6000);
if(m==='401'||m==='403'||m==='404')setTimeout(connect,50)})}

/* ---------- AI helper (admin only; key stays in this browser) ---------- */
const AIK='izaAI',aiKey=()=>{try{return localStorage.getItem(AIK)||''}catch(e){return ''}};
// A key starting with gsk_ is a free Groq key; anything else is treated as OpenAI. Both use the same chat format.
const aiCfg=()=>aiKey().startsWith('gsk_')?{u:'https://api.groq.com/openai/v1/chat/completions',m:'llama-3.3-70b-versatile',n:'Groq'}:{u:'https://api.openai.com/v1/chat/completions',m:'gpt-4o-mini',n:'OpenAI'};
async function aiAsk(sys,user,tries=3){const c=aiCfg();
const r=await fetch(c.u,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+aiKey()},body:JSON.stringify({model:c.m,temperature:0,response_format:{type:'json_object'},messages:[{role:'system',content:sys},{role:'user',content:user}]})});
if(r.status===429&&tries>1){await new Promise(x=>setTimeout(x,Math.min(30,+r.headers.get('retry-after')||15)*1000));return aiAsk(sys,user,tries-1)}
if(!r.ok)throw new Error(r.status===401?'invalid '+c.n+' API key':r.status===429?'limit reached, try again in a minute':'HTTP '+r.status);
return JSON.parse((await r.json()).choices[0].message.content)}
async function aiFind(q){toast('Asking AI…');try{const j=await aiAsk('You match a customer search to products in a Philippine sari-sari store price list. Customers use English, Tagalog, Taglish or misspellings. Return JSON {"ids":[up to 8 item numbers, best first]}; use [] if nothing fits.','Search: '+q+'\n'+S.items.map((i,n)=>n+'|'+i.n+'|'+i.c+(i.a?'|'+i.a:'')).join('\n'));
aiHits=(j.ids||[]).map(n=>S.items[n]).filter(Boolean);if(!aiHits.length){aiHits=null;toast('AI found nothing')}draw(1)}catch(e){toast('AI error: '+e.message)}}
function aiDlg(){dlg('AI search helper',[{p:'Paste your API key (OpenAI, or a free Groq key that starts with gsk_). It is saved only in this browser, never in the repo or on the website. AI then writes search keywords (English, Tagalog, spellings) for products that have none, so everyone’s search gets smarter. Tap Done afterwards to publish.'},
{k:'k',l:'API key',type:'password',ph:aiKey()?'Saved — leave empty to reuse':'sk-… or gsk_…'}],'Generate keywords',async I=>{
const v=I.k.value.trim();if(v)localStorage.setItem(AIK,v);if(!aiKey())return 'Paste your API key first.';
const todo=S.items.filter(i=>!i.a);if(!todo.length)return 'All products already have keywords.';
let n=0,err='';
try{for(let p=0;p<todo.length;p+=25){if(p&&aiCfg().n==='Groq')await new Promise(r=>setTimeout(r,9000));const b=todo.slice(p,p+25);toast('AI keywords '+Math.min(p+25,todo.length)+'/'+todo.length);
const j=await aiAsk('For each numbered product from a Philippine sari-sari store price list, give 3-8 lowercase search keywords customers might type: English and Tagalog names, product type, common misspellings. No prices, no repeating the full name. Return JSON {"items":{"<number>":"keywords"}}.',b.map((i,k)=>k+'|'+i.n+'|'+i.c).join('\n'));
b.forEach((i,k)=>{const w=String(j.items&&j.items[k]||'').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim().slice(0,120);if(w){i.a=w;n++}})}}catch(e){err=e.message}
if(n){mark();draw()}
if(err)return 'AI error: '+err+(n?' ('+n+' products done so far)':'');
toast(n+' products got keywords. Tap Done to publish.')})}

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
const loadFile=async()=>{try{const {r,d}=await getJ('data.json',{cache:'no-cache'});if(r.ok)return apply(d)}catch(e){}return false};
let booting=false;
async function boot(){
if(booting)return;booting=true;
try{
let fetched=false;
if(!last){await loadFile();fetched=true} // first paint from data.json (fast, works offline via the service worker)
let viaApi=false;
if(rp){try{const {r,d}=await getJ('https://api.github.com/repos/'+rp+'/contents/data.json',{cache:'no-store',headers:{Accept:'application/vnd.github.raw+json',...(etag?{'If-None-Match':etag}:{})}});
if(r.status===304)viaApi=true;
else if(r.ok){viaApi=true;const t=r.headers.get('ETag');if(apply(d))etag=t} // only remember the ETag once the data was really applied, otherwise every later poll gets 304 and the list never updates
}catch(e){}}
if(!viaApi&&!fetched&&last)await loadFile(); // not on github.io, rate-limited or offline: fall back to the site's own data.json
if(!last)$('list').replaceChildren(el('div','empty','Couldn’t load the price list. Please try refreshing the page.'))
}finally{booting=false}}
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
/* Title: tap 10× → admin login. Cart icon: tap 3× (each tap clicks) → cashier mode. */
let taps=0,tapT,ct=0,ctT;
const ttl=$('ttl'),logo=$('logo');
ttl.addEventListener('contextmenu',e=>e.preventDefault());
ttl.onclick=()=>{if(edit||dg.open)return;taps++;clearTimeout(tapT);tapT=setTimeout(()=>taps=0,2000);if(taps>=10){taps=0;clearTimeout(tapT);login()}};
logo.addEventListener('contextmenu',e=>e.preventDefault());
logo.onclick=()=>{if(edit||dg.open||role==='cashier')return;clearTimeout(ctT);
if(++ct>=3){ct=0;if(navigator.vibrate)try{navigator.vibrate(80)}catch(e){}sfx.unlock();setCashier(true);toast('Cashier mode');return}
sfx.tap();ctT=setTimeout(()=>ct=0,1500)};
setInterval(()=>{if(!edit&&!dg.open&&!document.hidden)boot()},60000);
document.addEventListener('visibilitychange',()=>{if(document.hidden&&dirty){clearTimeout(timer);flush()}});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!edit)boot()}); // coming back to the app: refresh right away
addEventListener('online',()=>{if(!edit)boot()});
addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
if(location.hash==='#cashier'||cashierOn()){role='cashier';try{localStorage.setItem(CK,'1')}catch(e){}}
document.body.classList.toggle('cm',role==='cashier');
paintTitle();adm();
boot();
