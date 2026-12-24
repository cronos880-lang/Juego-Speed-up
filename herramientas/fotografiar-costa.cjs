// Fotografía de lado las plantas de la costa y del desierto: color (0), relieve (1) y luz del cielo (2).
// Uso: node herramientas/fotografiar-costa.cjs CARPETA PUERTO modelo|palmeras|desierto altura_en_puntos [cuáles]
// CARPETA contiene mod/<modelo>/ (glTF y alfa.png de Poly Haven), tex/ (cortezas), un enlace `three` y una copia de
// fotografiar-costa.html, y se sirve en http://localhost:PUERTO. Necesita Playwright.
const {chromium}=require('playwright'),fs=require('fs');const [,,D,P,m,A,cuales]=process.argv;
(async()=>{const b=await chromium.launch({args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--js-flags=--max-old-space-size=6000']});const p=await b.newPage();p.on('console',x=>x.type()==='error'&&console.log(x.text().slice(0,400)));p.on('pageerror',e=>console.log(e.message));
await p.goto(`http://localhost:${P}/fotografiar-costa.html`);await p.waitForFunction(()=>window.listo);const c=await p.evaluate(m=>m==='palmeras'?palmeras():m==='desierto'?desierto():preparar(m),m);console.log(JSON.stringify(c));fs.mkdirSync(D+'/horno',{recursive:true});const info={};
for(let i=0;i<c.length;i++){const k=c[i];const medio=Math.max(...[1,3,4,6].map(q=>Math.abs(k[q])))*(m==='palmeras'?.96:m==='desierto'?1.12:1),alto=k[5]+.1;info[i]=[k[0],medio,alto];if(cuales&&!cuales.split(',').includes(String(i)))continue;const H=+A,W=Math.min(4096,Math.ceil(H*2*medio/(alto+.3)));
 const s=await p.evaluate(a=>foto(...a),[i,.6,W,H,medio,alto,/palmeras|desierto/.test(m)?40:24]);s.forEach((d,q)=>fs.writeFileSync(`${D}/horno/${m}_${i}_${q}.png`,Buffer.from(d.split(',')[1],'base64')))}
fs.writeFileSync(`${D}/horno/${m}.json`,JSON.stringify(info));await b.close()})().catch(e=>{console.log(e.message);process.exit(1)})
