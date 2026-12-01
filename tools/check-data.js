'use strict';
const fs=require('fs');
const path=require('path');
// Keep in sync with assets/js/script.js.
const SMALL=new Set(['at','ng','sa','and','of','or','choco']);
const titleCase=s=>s.trim().split(/\s+/).map((w,i)=>i&&SMALL.has(w.toLowerCase())?w.toLowerCase():w.replace(/\p{L}/u,c=>c.toUpperCase())).join(' ');
const cleanName=s=>s.replace(/\s+/g,' ').trim();
const file=path.join(__dirname,'..','data.json');
const reportFile=path.join(__dirname,'..','TO_CHECK.md');
const args=new Set(process.argv.slice(2));
let source,data;
try{source=fs.readFileSync(file,'utf8');data=JSON.parse(source)}
catch(e){console.error(`Error: cannot read or parse data.json (${e.message})`);process.exit(1)}

if(args.has('--fix')&&data&&Array.isArray(data.cats)&&Array.isArray(data.items)){
const oldCats=data.cats.slice(),newCats=oldCats.map(c=>typeof c==='string'?titleCase(c):c);
const catMap=new Map(oldCats.map((c,n)=>[c,newCats[n]]));
data.cats=newCats;
data.items.forEach(i=>{
if(!i||typeof i!=='object')return;
if(typeof i.n==='string')i.n=cleanName(i.n);
if(typeof i.t==='string')i.t=cleanName(i.t);
if(catMap.has(i.c))i.c=catMap.get(i.c)
});
const newline=source.includes('\r\n')?'\r\n':'\n';
fs.writeFileSync(file,JSON.stringify(data,null,1).replace(/\n/g,newline)+(source.endsWith('\n')?newline:''));
source=fs.readFileSync(file,'utf8');
data=JSON.parse(source)
}

const errors=[],warnings=[],cats=Array.isArray(data&&data.cats)?data.cats:[],items=Array.isArray(data&&data.items)?data.items:[];
if(!data||typeof data!=='object'||Array.isArray(data))errors.push('Top-level JSON value must be an object.');
if(!Array.isArray(data&&data.cats)||cats.some(c=>typeof c!=='string'))errors.push('cats must be an array of strings.');
if(!Array.isArray(data&&data.items))errors.push('items must be an array.');
const catSet=new Set(cats),counts=new Map(cats.map(c=>[c,0]));
const validPrice=v=>v===null||(typeof v==='number'&&Number.isFinite(v)&&v>=0)||(typeof v==='string'&&/^\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)+$/.test(v.trim()));
const missing=v=>v==null||v==='';
const samePrice=(a,b)=>{
if(typeof a==='string'&&typeof b==='string')return a.split('/').map(x=>Number(x.trim())).join('/')===b.split('/').map(x=>Number(x.trim())).join('/');
return a===b
};
const zeroPrice=v=>typeof v==='number'?v===0:typeof v==='string'&&v.split('/').some(x=>Number(x.trim())===0);
const seen=new Set();
const codes=new Map();

items.forEach((item,index)=>{
const label=`items[${index}]`;
if(!item||typeof item!=='object'||Array.isArray(item)){errors.push(`${label} must be an object.`);return}
if(typeof item.c!=='string'||!item.c)errors.push(`${label} is missing a valid c category.`);
else if(!catSet.has(item.c))errors.push(`${label} category "${item.c}" is not in cats.`);
if(typeof item.n!=='string'||!item.n)errors.push(`${label} is missing a valid n name.`);
if(typeof item.t!=='string')errors.push(`${label} t note must be a string.`);
if(item.a!=null&&typeof item.a!=='string')errors.push(`${label} a aliases must be a string when present.`);
if(item.b!=null&&(!Array.isArray(item.b)||item.b.some(x=>typeof x!=='string'||!x.trim())))errors.push(`${label} b barcodes must be an array of non-empty strings when present.`);
else if(Array.isArray(item.b))item.b.forEach(code=>{const k=code.replace(/[\s-]/g,'').replace(/^(\d{12})$/,'0$1');if(codes.has(k)&&codes.get(k)!==label)errors.push(`${label} barcode ${code} is already used by ${codes.get(k)}.`);codes.set(k,label)});
['w','r'].forEach(key=>{
if(!validPrice(item[key]))errors.push(`${label} ${key} must be a non-negative number, null, or "n / n" string.`);
});
if(typeof item.c==='string'&&typeof item.n==='string'){
const key=item.c.toLowerCase()+'\u0000'+cleanName(item.n).toLowerCase();
if(seen.has(key))errors.push(`${label} duplicates "${cleanName(item.n)}" in "${item.c}".`);
seen.add(key);
if(counts.has(item.c))counts.set(item.c,counts.get(item.c)+1)
}
if(typeof item.n==='string'&&cleanName(item.n)!==item.n)warnings.push(`${label} name has repeated or surrounding spaces.`);
if(typeof item.t==='string'&&cleanName(item.t)!==item.t)warnings.push(`${label} note has repeated or surrounding spaces.`);
if(validPrice(item.w)&&validPrice(item.r)&&!missing(item.w)&&!missing(item.r)&&samePrice(item.w,item.r))warnings.push(`${label} wholesale equals retail (${item.n||'unnamed'}).`);
['w','r'].forEach(key=>{if(validPrice(item[key])&&zeroPrice(item[key]))warnings.push(`${label} ${key} price is 0 (${item.n||'unnamed'}).`)})
});

cats.forEach(c=>{
if(typeof c==='string'){
if(counts.get(c)===0)warnings.push(`Category "${c||'(empty)'}" has no items.`);
if(c!==titleCase(c))warnings.push(`Category "${c}" differs from titleCase.`);
if(!c.trim())warnings.push('Category name is empty.')
}
});
const missingByCat=new Map(cats.map(c=>[c,{wholesale:[],retail:[],both:[]}]));
items.forEach(item=>{
if(!item||typeof item!=='object'||typeof item.c!=='string'||!missingByCat.has(item.c))return;
const w=missing(item.w),r=missing(item.r);
if(w||r)missingByCat.get(item.c)[w&&r?'both':w?'wholesale':'retail'].push(item)
});

if(args.has('--report')){
const lines=['# TO CHECK','',`Last generated: ${new Date().toISOString().slice(0,10)}`,'','Paki-review bago mag-update ng presyo. / Please review before updating prices.'];
lines.push('','## Kulang na presyo / Missing prices');
let hasMissing=false;
missingByCat.forEach((groups,c)=>{
const all=[...groups.wholesale.map(i=>[i,'wholesale']),...groups.retail.map(i=>[i,'retail']),...groups.both.map(i=>[i,'both'])];
if(!all.length)return;
hasMissing=true;lines.push('',`### ${c}`);
all.forEach(([i,k])=>lines.push(`- ${i.n}: missing ${k==='both'?'wholesale and retail':k}.`))
});
if(!hasMissing)lines.push('','- None.');
lines.push('','## Magkapareho ang wholesale at retail / Same wholesale and retail');
let same=false;
items.forEach(i=>{if(i&&validPrice(i.w)&&validPrice(i.r)&&!missing(i.w)&&!missing(i.r)&&samePrice(i.w,i.r)){same=true;lines.push(`- ${i.c}: ${i.n} (${i.w}).`)}});
if(!same)lines.push('','- None.');
lines.push('','## Hindi malinaw ang sulat (?) / Unclear notes (?)');
let unclear=false;
items.forEach(i=>{if(i&&i.t==='?'){unclear=true;lines.push(`- ${i.c}: ${i.n}.`)}});
if(!unclear)lines.push('','- None.');
lines.push('','## Categories na may fewer than 3 items');
let small=false;
cats.forEach(c=>{const n=counts.get(c)||0;if(n<3){small=true;lines.push(`- ${c}: ${n} item${n===1?'':'s'} (possible merge?).`)}});
if(!small)lines.push('','- None.');
fs.writeFileSync(reportFile,lines.join('\n')+'\n')
}

console.log(`Items: ${items.length}; categories: ${cats.length}.`);
console.log('Info:');
missingByCat.forEach((g,c)=>console.log(`- ${c}: missing wholesale ${g.wholesale.length}, retail ${g.retail.length}, both ${g.both.length}.`));
if(warnings.length){console.log('Warnings:');warnings.forEach(w=>console.log(`- ${w}`))}
if(errors.length){console.error('Errors:');errors.forEach(e=>console.error(`- ${e}`))}
else console.log('Structural check: OK.');
process.exitCode=errors.length?1:0;
  
