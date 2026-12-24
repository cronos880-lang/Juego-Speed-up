// Fotografía de lado los modelos de plantas de Poly Haven: color, relieve y profundidad.
// Uso: node herramientas/fotografiar-plantas.cjs CARPETA modelo
// CARPETA contiene mod/<modelo>/ (glTF y alfa.png), un enlace `three` a node_modules/three y una copia de
// fotografiar-plantas.html, y se sirve en http://localhost:5311. Necesita Playwright.
const {chromium}=require('playwright'),fs=require('fs');const D=process.argv[2].replace(/\/?$/,'/');
(async()=>{const m=process.argv[3];const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--js-flags=--max-old-space-size=6000']});const p=await b.newPage();p.on('console',x=>x.type()==='error'&&console.log(x.text()));p.on('pageerror',e=>console.log(e.message));
await p.goto('http://localhost:5311/fotografiar-plantas.html');await p.waitForFunction(()=>window.listo);const c=await p.evaluate(m=>preparar(m),m);console.log(JSON.stringify(c));fs.mkdirSync(D+'horno',{recursive:true});const N=c.length;const info=[];
for(let i=0;i<N;i++){const k=c[i];const medio=Math.max(...[1,3,4,6].map(q=>Math.abs(k[q])))*1.0;const alto=k[5]+.1;info.push([medio,alto]);const H=2048*1,W=Math.ceil(H*2*medio/(alto+.3));for(const g of [0,1])for(const md of [0,1,2]){const d=await p.evaluate(a=>foto(...a),[i,g*1.9,Math.min(W,4096),H,medio,alto,md]);fs.writeFileSync(D+`horno/${m}_${i}_${g}_${md}.png`,Buffer.from(d.split(',')[1],'base64'))}}
fs.writeFileSync(D+`horno/${m}.json`,JSON.stringify(info));await b.close()})().catch(e=>{console.log(e.message);process.exit(1)})
