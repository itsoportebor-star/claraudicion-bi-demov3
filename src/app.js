'use strict';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nf=(x,d=1)=>x==null||!isFinite(x)?'No disponible':x.toLocaleString('es-ES',{maximumFractionDigits:d});
const pc=x=>x==null||!isFinite(x)?'No disponible':nf(x)+' %';
const eur=x=>x==null||!isFinite(x)?'No disponible':x.toLocaleString('es-ES',{maximumFractionDigits:2})+' €';
const ratio=(a,b)=>b>0?a/b*100:null;
const kc=(t,v,s='',d='')=>`<div class="k"><small>${t}</small><strong class="${v==='No disponible'?'nd':''}">${v}</strong>${d}<small>${s}</small></div>`;
const dl=(a,b,u='')=>a==null||b==null?'':`<small class="${a-b>=0?'up':'dn'}">${a-b>=0?'▲':'▼'} ${a-b>0?'+':''}${nf(a-b)}${u} vs comparación</small>`;

const MFN=['Phonak','Unitron','Oticon','Otros fabricantes'];
const MFC=['var(--c1)','var(--c3)','var(--c4)','var(--c2)'];
const DEF_CFG={pot:20,cum:100,est:90,rea:90,comRate:6,unitPrice:520};
const DEF_F={per:'2026-12',cmp:'',cut:'2026-12-31',c:'',z:'',r:'',m:''};

// ---------- Estado vacío por defecto ----------
let S={
  sec:'datos',
  f:{...DEF_F},
  cfg:{...DEF_CFG},
  centers:[],     // {id, name, zone, resp, alta, dem, cap, annual, extVerified, refs:{'2026-12':{c,e,g}}}
  txs:[],         // {id, date, per, mfg, doc, centerId, ref, cat, units, amount}
  campaigns:[],   // {id, per, name, mfg, centers, income}
  trainings:[],   // {id, per, name, mfg, attendees, income}
  directCosts:[], // {id, per, concept, amount}
  acts:{},        // {centerId:{acc,resp,fecha}}
  incidents:[],   // filas ERROR / CENTRO_DESCONOCIDO registradas
  snapshots:[],   // {id, year, per, mfg, sourceBrand, centerId, doc, units, amount, origin}
  masterRecords:[],// registros completos del maestro pivoteado
  sel:null,
  pre:null,
  dbg:false,
  q:''
};

function loadState(){
  try{
    const raw=localStorage.getItem('cabi_v2');
    if(!raw)return;
    const x=JSON.parse(raw);
    if(x.cfg)S.cfg={...DEF_CFG,...x.cfg};
    if(Array.isArray(x.centers))S.centers=x.centers;
    if(Array.isArray(x.txs))S.txs=x.txs;
    if(Array.isArray(x.campaigns))S.campaigns=x.campaigns;
    if(Array.isArray(x.trainings))S.trainings=x.trainings;
    if(Array.isArray(x.directCosts))S.directCosts=x.directCosts;
    if(x.acts)S.acts=x.acts;
    if(Array.isArray(x.incidents))S.incidents=x.incidents;
    if(Array.isArray(x.snapshots))S.snapshots=x.snapshots;
    if(Array.isArray(x.masterRecords))S.masterRecords=x.masterRecords;
    if(x.f)S.f={...DEF_F,...x.f};
  }catch(e){console.error(e)}
}
function save(){
  try{
    localStorage.setItem('cabi_v2',JSON.stringify({
      cfg:S.cfg,centers:S.centers,txs:S.txs,campaigns:S.campaigns,
      trainings:S.trainings,directCosts:S.directCosts,acts:S.acts,incidents:S.incidents,snapshots:S.snapshots,masterRecords:S.masterRecords,f:S.f
    }));
  }catch(e){console.error(e)}
}
loadState();
if(S.centers.length||S.txs.length)S.sec='inicio';

const F=()=>S.f;
const normMfg=m=>{
  const s=String(m||'').trim().toLowerCase();
  if(s.includes('phonak'))return'Phonak';
  if(s.includes('unitron'))return'Unitron';
  if(s.includes('oticon'))return'Oticon';
  return'Otros fabricantes';
};
const isAudifono=cat=>/audifon|audífon|hearing/i.test(String(cat||'AUDIFONO'));

// ---------- Periodos y fechas ----------
function allPeriods(){
  const set=new Set([F().per]);
  if(F().cmp)set.add(F().cmp);
  S.txs.forEach(t=>{if(t.per)set.add(t.per)});
  S.centers.forEach(c=>Object.keys(c.refs||{}).forEach(p=>set.add(p)));
  S.campaigns.forEach(x=>{if(x.per)set.add(x.per)});
  S.trainings.forEach(x=>{if(x.per)set.add(x.per)});
  S.directCosts.forEach(x=>{if(x.per)set.add(x.per)});
  if(F().cut&&F().cut.length>=7)set.add(F().cut.slice(0,7));
  return Array.from(set).filter(Boolean).sort().reverse();
}
function prevPeriod(per){
  const[y,m]=per.split('-').map(Number);
  if(!y||!m)return'';
  return m===1?`${y-1}-12`:`${y}-${String(m-1).padStart(2,'0')}`;
}
function fmtPeriod(per){
  if(!per)return'Sin selección';
  const[y,m]=per.split('-').map(Number);
  const names=['','enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
  return names[m]?`${names[m]} ${y}`:per;
}
function endOfPeriod(per){
  const[y,m]=per.split('-').map(Number);
  const last=new Date(y,m,0).getDate();
  return`${y}-${String(m).padStart(2,'0')}-${String(last).padStart(2,'0')}`;
}
function startOfPeriod(per){return`${per}-01`}
function daysBetween(d1,d2){
  const a=new Date(d1+'T00:00:00'),b=new Date(d2+'T00:00:00');
  return Math.round((b-a)/86400000);
}
function effectiveCutoff(per){
  const eop=endOfPeriod(per),sop=startOfPeriod(per);
  if(F().cut>=sop&&F().cut<=eop)return F().cut;
  return eop;
}
function periodFraction(per){
  const eop=endOfPeriod(per),sop=startOfPeriod(per);
  if(F().cut<sop)return 0;
  if(F().cut>=eop)return 1;
  const total=daysBetween(sop,eop)+1;
  const elapsed=daysBetween(sop,F().cut)+1;
  return Math.max(0,Math.min(1,elapsed/total));
}

// ---------- Selectores y agregadores ----------
const cset=()=>S.centers.filter(c=>
  (!F().c||c.id===F().c)&&
  (!F().z||(c.zone||'')===F().z)&&
  (!F().r||(c.resp||'')===F().r)
);

function centerTx(cId,per,mfgFilter=F().m){
  const cut=effectiveCutoff(per);
  return S.txs.filter(t=>
    t.centerId===cId &&
    t.per===per &&
    t.date<=cut &&
    (!mfgFilter||normMfg(t.mfg)===mfgFilter)
  );
}
const rl=(c,per)=>centerTx(c.id,per).filter(t=>isAudifono(t.cat)).reduce((a,t)=>a+t.units,0);
const ref=(c,per,k)=>{
  if(F().m!=='')return null;
  const r=(c.refs||{})[per];
  return r&&r[k]!=null&&r[k]!==''?Number(r[k]):null;
};

function cons(per){
  const fr=periodFraction(per);
  const rows=cset().map(c=>{
    const real=rl(c,per);
    const proj=fr>0&&fr<1?real/fr:real;
    return{c,real,proj,cm:ref(c,per,'c'),es:ref(c,per,'e'),de:ref(c,per,'g')};
  });
  const sm=k=>{
    const x=rows.filter(r=>r[k]!=null);
    const rSum=x.reduce((a,r)=>a+r[k],0);
    const uSum=x.reduce((a,r)=>a+r.real,0);
    return{n:x.length,ref:rSum,real:uSum,pct:ratio(uSum,rSum)};
  };
  const C=sm('cm'),E=sm('es'),D=sm('de');
  const tot=rows.reduce((a,r)=>a+r.real,0);
  const projTot=rows.reduce((a,r)=>a+r.proj,0);
  const risk=rows.reduce((a,r)=>a+(r.cm!=null?Math.max(0,r.cm-r.proj):0),0);
  const gap=rows.reduce((a,r)=>a+(r.de!=null?Math.max(0,r.de-r.real):0),0);
  const all3=rows.filter(r=>r.cm!=null&&r.es!=null&&r.de!=null).length;
  return{rows,C,E,D,tot,projTot,risk,gap,all3,fr,gapC:C.n?C.real-C.ref:null,cov:ratio(all3,rows.length)};
}

function exp(per){
  const cut=effectiveCutoff(per),sop=startOfPeriod(per);
  const s=cset();
  let act=0,uni=0,buy=0,nw=0,rea=0,n60=0,n90=0,alta=0,units=0;
  s.forEach(c=>{
    const upToCut=S.txs.filter(t=>t.centerId===c.id&&t.date<=cut&&isAudifono(t.cat)&&t.units>0).sort((a,b)=>a.date.localeCompare(b.date));
    const perUnits=rl(c,per);
    units+=perUnits;
    if(perUnits>0)buy++;
    if(c.alta&&c.alta.startsWith(per))alta++;
    if(!upToCut.length)return;
    uni++;
    const firstDate=upToCut[0].date;
    const lastDate=upToCut[upToCut.length-1].date;
    const dSince=daysBetween(lastDate,cut);
    if(dSince<90)act++;
    if(dSince>=60)n60++;
    if(dSince>=90)n90++;
    if(firstDate>=sop&&firstDate<=cut)nw++;
    else if(perUnits>0){
      const prev=upToCut.filter(t=>t.date<sop);
      if(prev.length){
        const prevLast=prev[prev.length-1].date;
        if(daysBetween(prevLast,sop)>=90)rea++;
      }
    }
  });
  return{act,uni,buy,nw,rea,n60,n90,alta,units};
}

const unf=()=>!F().c&&!F().z&&!F().r&&F().m==='';
function eco(per){
  const cut=effectiveCutoff(per);
  const sIds=new Set(cset().map(c=>c.id));
  const txs=S.txs.filter(t=>t.per===per&&t.date<=cut&&sIds.has(t.centerId)&&(!F().m||normMfg(t.mfg)===F().m));
  const u=txs.filter(t=>isAudifono(t.cat)).reduce((a,t)=>a+t.units,0);
  const pur=txs.reduce((a,t)=>a+t.amount,0);
  const com=pur*(S.cfg.comRate/100);
  const campInc=unf()?S.campaigns.filter(x=>x.per===per).reduce((a,x)=>a+x.income,0):null;
  const trainInc=unf()?S.trainings.filter(x=>x.per===per).reduce((a,x)=>a+x.income,0):null;
  const dirCost=unf()?S.directCosts.filter(x=>x.per===per).reduce((a,x)=>a+x.amount,0):null;
  const net=unf()&&S.centers.length?com+(campInc||0)+(trainInc||0)-(dirCost||0):null;
  return{u,pur,com,campInc,trainInc,dirCost,net};
}

function pot(c){
  const v=c.dem!=null&&c.cap!=null?Math.min(Number(c.dem),Number(c.cap)):null;
  const r=rl(c,F().per),cm=ref(c,F().per,'c');
  const cu=cm!=null&&cm>0?ratio(r,cm):null;
  let sg='Sin datos suficientes';
  if(v!=null&&cu!=null){
    const hi=v>=S.cfg.pot,ok=cu>=S.cfg.cum;
    sg=ok&&hi?'Desarrollar':!ok&&hi?'Intervención prioritaria':ok?'Mantener':'Revisar viabilidad';
  }
  return{v,r,cu,sg};
}

function daysSinceLastPurchase(c,per){
  const cut=effectiveCutoff(per);
  const up=S.txs.filter(t=>t.centerId===c.id&&t.date<=cut&&isAudifono(t.cat)&&t.units>0).sort((a,b)=>a.date.localeCompare(b.date));
  if(!up.length)return null;
  return daysBetween(up[up.length-1].date,cut);
}

function rules(c){
  const p=F().per,r=rl(c,p),fr=periodFraction(p),proj=fr>0&&fr<1?r/fr:r;
  const cm=ref(c,p,'c'),es=ref(c,p,'e'),pt=pot(c),o=[],L=daysSinceLastPurchase(c,p);
  if(pt.v!=null&&pt.cu!=null&&pt.v>=S.cfg.pot&&pt.cu<S.cfg.cum)
    o.push(['R1','Prioridad de desarrollo',`Potencial viable ${nf(pt.v)} uds/mes; cumplimiento compromiso ${pc(pt.cu)}.`]);
  if(cm!=null&&proj<cm)
    o.push(['R2','Compromiso en riesgo',`Proyección de cierre ${nf(proj)} uds frente a compromiso ${nf(cm)}: faltan ${nf(cm-proj)} uds.`]);
  if(L!=null&&L>=S.cfg.rea)
    o.push(['R3','Propuesta de reactivación',`${L} días sin compras (umbral ${S.cfg.rea}).`]);
  if(es!=null&&es>0&&ratio(r,es)<S.cfg.est)
    o.push(['R4','Revisar previsión y actividad',`Real ${nf(r)} uds vs estimado ${nf(es)} (${pc(ratio(r,es))} < ${S.cfg.est} %).`]);
  if(cm!=null&&pt.v!=null&&r>=cm&&pt.v>=S.cfg.pot&&r>=3)
    o.push(['R5','Oportunidad de expansión',`Cumple compromiso (${nf(r)}/${nf(cm)}) y potencial ${nf(pt.v)} uds/mes con real ≥ 3.`]);
  return o;
}

function alerts(){
  const a=[],s=cset(),k=cons(F().per);
  if(!S.centers.length)a.push('SIN_DATOS La aplicación está vacía: cree centros o importe un documento en «Datos y calidad».');
  else if(!s.length)a.push('FILTRO_VACIO Ningún centro cumple los filtros actuales: no hay datos que agregar.');
  if(s.some(c=>c.annual))a.push('Q2_COMPROMISO_ANUAL Compromiso anual sin distribución mensual: excluido del cumplimiento mensual (no se reparte automáticamente).');
  if(F().m!=='')a.push('Q5_FABRICANTE Compromisos, estimaciones y deseados no se definen por fabricante: se muestran como «No disponible».');
  if(s.length&&k.fr<1)a.push(`Q6_MES_ABIERTO Mes abierto (corte ${F().cut}): real a corte ${nf(k.tot,0)} uds; proyección lineal a fin de mes ${nf(k.projTot,1)} uds.`);
  const matureDate=new Date(endOfPeriod(F().per)+'T00:00:00');matureDate.setDate(matureDate.getDate()+90);
  if(new Date(F().cut+'T00:00:00')<matureDate)a.push(`Q3_RETENCION Retención 90 d de ${fmtPeriod(F().per)}: cohorte no madura al corte ${F().cut} → No disponible.`);
  a.push('Agregado de red = Σ reales / Σ referencia solo en centros con esa referencia (no media de porcentajes).');
  return a;
}

// ---------- Gráficos ----------
function gb(lab,ser,cols,H=170){
  const W=Math.max(520,lab.length*36),mx=Math.max(1,...ser.flat()),bw=W/Math.max(1,lab.length),sw=bw*.8/ser.length;
  return`<svg viewBox="0 0 ${W} ${H+22}" width="100%" style="min-width:${Math.min(W,560)}px">`+
    lab.map((l,i)=>ser.map((s,j)=>{
      const h=s[i]/mx*H;
      return`<rect x="${i*bw+bw*.1+j*sw}" y="${H-h}" width="${sw-1}" height="${h}" fill="${cols[j]}"><title>${esc(l)}: ${nf(s[i])}</title></rect>`;
    }).join('')+`<text x="${i*bw+bw/2}" y="${H+13}" font-size="9" text-anchor="middle" fill="currentColor">${esc(l)}</text>`).join('')+'</svg>';
}
const hb=(rows,cls='')=>{
  const mx=Math.max(1,...rows.map(r=>Math.abs(r[1])));
  return rows.length?rows.map(r=>`<div class="hb ${cls}"><span>${esc(r[0])}</span><i style="width:${Math.abs(r[1])/mx*100}%"></i><b>${nf(r[1],0)}</b></div>`).join(''):'<p class="nd">Sin elementos para los filtros actuales.</p>';
};
function last12Periods(per){
  const out=[];let cur=per;
  for(let i=0;i<12;i++){out.unshift(cur);cur=prevPeriod(cur)}
  return out;
}
function stack(){
  const s=cset(),sIds=new Set(s.map(c=>c.id)),pers=last12Periods(F().per);
  const W=560,H=170,bw=W/12;
  const matrix=pers.map(p=>MFN.map(m=>S.txs.filter(t=>t.per===p&&sIds.has(t.centerId)&&isAudifono(t.cat)&&normMfg(t.mfg)===m).reduce((a,t)=>a+t.units,0)));
  const tot=matrix.map(r=>r.reduce((a,b)=>a+b,0));
  if(!tot.some(v=>v>0))return'<p class="nd">Sin compras de audífonos registradas en los últimos 12 meses.</p>';
  const mx=Math.max(1,...tot);let o=`<svg viewBox="0 0 ${W} ${H+20}" width="100%">`;
  pers.forEach((p,m)=>{
    let y=H;
    matrix[m].forEach((v,j)=>{
      const h=v/mx*H;y-=h;
      o+=`<rect x="${m*bw+8}" y="${y}" width="${bw-16}" height="${h}" fill="${MFC[j]}"><title>${MFN[j]} (${p}): ${nf(v,0)} uds</title></rect>`;
    });
    o+=`<text x="${m*bw+bw/2}" y="${H+14}" font-size="9" text-anchor="middle" fill="currentColor">${p.slice(2)}</text>`;
  });
  return o+'</svg>'+MFN.map((n,j)=>`<span style="margin-right:10px"><span style="color:${MFC[j]}">■</span> ${n}</span>`).join('');
}

// ---------- Filtros y banner vacío ----------
function emptyCallout(){
  if(S.centers.length||S.txs.length)return'';
  return`<div class="empty"><b>Aún no hay datos cargados en la aplicación</b><p class="nd" style="margin:4px 0 10px">Para comenzar, crea un centro o registra una compra manualmente, o importa un documento (.csv, .xlsx o .json) desde la sección de carga.</p><button class="b p" data-s="datos">Ir a Ingreso e Importación de datos</button> <button class="b" data-s="centros">Dar de alta un centro</button></div>`;
}
function bar(o={}){
  const f=F(),pers=allPeriods();
  const zones=[...new Set(S.centers.map(c=>c.zone).filter(Boolean))].sort();
  const resps=[...new Set(S.centers.map(c=>c.resp).filter(Boolean))].sort();
  const sel=(k,l,opts)=>`<label>${l}<select data-f="${k}">${opts.map(([v,t])=>`<option value="${esc(v)}" ${f[k]===v?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
  return`<div class="bar">
    ${sel('per','Periodo',pers.map(p=>[p,fmtPeriod(p)]))}
    ${o.nocmp?'':sel('cmp','Comparar con',[['','Sin comparación'],...pers.map(p=>[p,fmtPeriod(p)])])}
    <label>Fecha de corte<input type="date" data-f="cut" value="${f.cut}"></label>
    ${o.nocen?'':sel('c','Centro',[['','Todos'],...S.centers.map(c=>[c.id,c.id+' · '+c.name])])}
    ${sel('z','Zona',[['','Todas'],...zones.map(z=>[z,z])])}
    ${sel('r','Responsable',[['','Todos'],...resps.map(z=>[z,z])])}
    ${o.nomf?'':sel('m','Fabricante',[['','Todos'],...MFN.map(n=>[n,n])])}
    <button class="b" data-a="clear">Limpiar</button>
  </div>
  <div class="ctx-meta"><span>${fmtPeriod(f.per)}</span><span>·</span><span>Corte ${f.cut}</span><span>·</span>${periodFraction(f.per)<1?'<span class="tag">Mes abierto</span>':'<span class="tag">Mes cerrado</span>'}<span>·</span><span>${S.centers.length?(unf()?'Sin filtros (toda la red visible)':cset().length+' centros tras filtros'):'0 centros cargados'}</span></div>`;
}
const head=(t,sub,x='')=>`<div class="page-head"><div><h1>${t}</h1><p class="sub">${sub}</p></div><div class="page-actions">${x||''}<button class="b m-theme-btn" data-a="theme">${isDarkActive()?'☀ Claro':'🌙 Oscuro'}</button></div></div>`;
const cmpOn=()=>F().cmp!=='';

// ---------- Vistas ----------
const V={};

V.inicio=()=>{
  const k=cons(F().per),kn=cmpOn()?cons(F().cmp):null;
  const e=exp(F().per),en=cmpOn()?exp(F().cmp):null;
  const ec=eco(F().per),ecn=cmpOn()?eco(F().cmp):null,cp=cmpOn();
  return head('Inicio · Dirección','Visión ejecutiva de expansión, consumo comercial y aportación económica. Las unidades son compras netas de audífonos a fabricantes, no ventas al paciente.','<button class="b" data-a="pdf">Informe PDF</button> <button class="b" data-a="xls">Excel / CSV</button>')+
  emptyCallout()+bar()+
  `<div class="sec-label">Expansión</div><div class="g">
    ${kc('Centros compradores activos 90 d',S.centers.length?nf(e.act,0):'No disponible',`Universo comprador: ${e.uni}`,cp?dl(e.act,en.act):'')}
    ${kc('Nuevas cuentas compradoras',S.centers.length?nf(e.nw,0):'No disponible','',cp?dl(e.nw,en.nw):'')}
    ${kc('Centros sin compra ≥ 60 días',S.centers.length?nf(e.n60,0):'No disponible','Incluye los de ≥ 90 días',cp?dl(e.n60,en.n60):'')}
    ${kc('Centros sin compra ≥ 90 días',S.centers.length?nf(e.n90,0):'No disponible','Prioridad de recuperación',cp?dl(e.n90,en.n90):'')}
    ${kc('Compradores del mes',S.centers.length?nf(e.buy,0):'No disponible','',cp?dl(e.buy,en.buy):'')}
    ${kc('Cuentas reactivadas',S.centers.length?nf(e.rea,0):'No disponible','Compran tras ≥ 90 días sin compra',cp?dl(e.rea,en.rea):'')}
  </div>
  <div class="sec-label">Comercial · consumo</div><div class="g">
    ${kc('Unidades netas',S.centers.length?nf(k.tot,0):'No disponible','Audífonos netos comprados',cp?dl(k.tot,kn.tot):'')}
    ${kc('Unidades por centro comprador',nf(e.buy?k.tot/e.buy:null,1),'',cp&&en.buy?dl(k.tot/Math.max(1,e.buy),kn.tot/Math.max(1,en.buy)):'')}
    ${kc('Cumplimiento compromiso',pc(k.C.pct),`${k.C.real} / ${k.C.ref} uds · ${k.C.n} centros`,cp?dl(k.C.pct,kn.C.pct,' pp'):'')}
    ${kc('Cumplimiento estimación',pc(k.E.pct),`${k.E.real} / ${k.E.ref} uds`)}
    ${kc('Cumplimiento deseado',pc(k.D.pct),`${k.D.real} / ${k.D.ref} uds`)}
    ${kc('Brecha frente al deseado',k.D.n?nf(k.gap,0):'No disponible','MAX(0, deseado − real)')}
  </div>
  <div class="sec-label">Economía</div><div class="g">
    ${kc('Contribución neta',eur(ec.net),'Comisiones + servicios − costes directos',cp&&ec.net!=null&&ecn.net!=null?dl(ec.net,ecn.net,' €'):'')}
    ${kc('Comisión devengada',eur(ec.com),`Tasa ${S.cfg.comRate} %`)}
    ${kc('Compra neta a proveedores',eur(ec.pur),'Sin IVA')}
  </div>`;
};

V.expansion=()=>{
  const e=exp(F().per),en=cmpOn()?exp(F().cmp):null,cp=cmpOn();
  const matureDate=new Date(endOfPeriod(F().per)+'T00:00:00');matureDate.setDate(matureDate.getDate()+90);
  const isMature=new Date(F().cut+'T00:00:00')>=matureDate;
  let retVal='No disponible',retSub=`Cohorte no madura al corte ${F().cut}: requiere 90 días tras el cierre.`;
  if(isMature&&S.centers.length){
    const sop=startOfPeriod(F().per),eop=endOfPeriod(F().per),end90=matureDate.toISOString().slice(0,10);
    const buyers=cset().filter(c=>S.txs.some(t=>t.centerId===c.id&&t.date>=sop&&t.date<=eop&&isAudifono(t.cat)&&t.units>0));
    const retained=buyers.filter(c=>S.txs.some(t=>t.centerId===c.id&&t.date>eop&&t.date<=end90&&isAudifono(t.cat)&&t.units>0));
    retVal=pc(ratio(retained.length,buyers.length));
    retSub=`${retained.length}/${buyers.length} compradores repiten en 90 d`;
  }
  return head('Expansión de red','Cuentas compradoras, activación, reactivación, retención e inactividad. Universo comprador = centros en alta con al menos una compra hasta el corte.')+
  emptyCallout()+bar({nomf:1})+
  `<div class="g">
    ${kc('Activos 90 días',S.centers.length?nf(e.act,0):'No disponible',`de ${e.uni} cuentas en el universo comprador`,cp?dl(e.act,en.act):'')}
    ${kc('Compradores del mes',S.centers.length?nf(e.buy,0):'No disponible','',cp?dl(e.buy,en.buy):'')}
    ${kc('Nuevas cuentas',S.centers.length?nf(e.nw,0):'No disponible','',cp?dl(e.nw,en.nw):'')}
    ${kc('Cuentas reactivadas',S.centers.length?nf(e.rea,0):'No disponible','',cp?dl(e.rea,en.rea):'')}
    ${kc('Sin compra ≥ 60 d',S.centers.length?nf(e.n60,0):'No disponible','')}
    ${kc('Sin compra ≥ 90 d',S.centers.length?nf(e.n90,0):'No disponible','Subconjunto de ≥ 60 d')}
    ${kc('Tasa de activación',pc(ratio(e.nw,e.alta)),`Cohorte incorporada: ${e.nw}/${e.alta}`)}
    ${kc('Retención 90 d · cohorte '+fmtPeriod(F().per),retVal,retSub)}
    ${kc('Unidades por comprador',nf(e.buy?e.units/e.buy:null,1))}
  </div>
  <div class="card"><h2>Validación de coherencia</h2><div class="al">Sin compra ≥ 90 d (${e.n90}) es subconjunto de ≥ 60 d (${e.n60}): ${e.n90<=e.n60?'coherente':'REVISAR'}.</div></div>`;
};

V.consumo=()=>{
  const k=cons(F().per),kn=cmpOn()?cons(F().cmp):null,cp=cmpOn();
  const rf=k.rows.filter(r=>r.cm!=null||r.de!=null||r.real>0).sort((a,b)=>(b.de||b.real)-(a.de||a.real)).slice(0,18);
  const gp=k.rows.filter(r=>r.de!=null&&r.de>r.real).sort((a,b)=>(b.de-b.real)-(a.de-a.real)).slice(0,8).map(r=>[r.c.id,r.de-r.real]);
  const inc=k.rows.filter(r=>r.cm!=null&&r.proj<r.cm).sort((a,b)=>(a.proj-a.cm)-(b.proj-b.cm)).map(r=>[r.c.id,r.proj-r.cm]);
  const st=(p,t)=>p==null?'':p>=t?'<small class="up">● En objetivo</small>':p>=90?'<small style="color:var(--wa)">▲ Vigilar</small>':'<small class="dn">● Por debajo</small>';
  return head('Control de consumo','Unidades netas compradas frente a comprometido, estimado y deseado. Sin referencia → «No disponible», nunca 0 %.','<button class="b" data-a="cuad">Exportar cuadrante</button>')+
  emptyCallout()+bar()+
  `<div class="g">
    ${kc('Reales netas',S.centers.length?nf(k.tot,0):'No disponible',k.fr<1?'a fecha de corte':'',cp?dl(k.tot,kn.tot):'')}
    ${kc('Comprometidas',k.C.n?nf(k.C.ref,0):'No disponible',k.C.n+' centros')}
    ${kc('Estimadas (congeladas)',k.E.n?nf(k.E.ref,0):'No disponible',k.E.n+' centros')}
    ${kc('Deseadas',k.D.n?nf(k.D.ref,0):'No disponible',k.D.n+' centros')}
    ${kc('Proyección de cierre',S.centers.length?nf(k.projTot,1):'No disponible',k.fr<1?'Mes abierto: proyección':'Mes completo: proyección = real')}
    ${kc('Riesgo de incumplimiento',k.C.n?nf(k.risk,1):'No disponible','Σ MAX(0, compromiso − proyección)')}
    ${kc('% compromiso',pc(k.C.pct),'',st(k.C.pct,100))}
    ${kc('% estimación',pc(k.E.pct),'',st(k.E.pct,95))}
    ${kc('% deseado',pc(k.D.pct),'',st(k.D.pct,100))}
    ${kc('Brecha compromiso',k.gapC==null?'No disponible':nf(k.gapC,0),'Real − comprometido')}
    ${kc('Brecha deseado',k.D.n?nf(k.gap,0):'No disponible','MAX(0, deseado − real)')}
    ${kc('Cobertura de objetivos',pc(k.cov),`${k.all3}/${k.rows.length} centros con las 3 referencias`)}
  </div>
  <div class="two">
    <div class="card"><h2>Real vs comprometido, estimado y deseado por centro</h2>${rf.length?gb(rf.map(r=>r.c.id),[rf.map(r=>r.cm||0),rf.map(r=>r.de||0),rf.map(r=>r.es||0),rf.map(r=>r.real)],['var(--c1)','var(--c2)','var(--c3)','var(--c4)'])+'<small>🟧 Comprometidas · 🟨 Deseadas · 🟩 Estimadas · 🟦 Reales</small>':'<p class="nd">Sin centros con datos o referencias para los filtros.</p>'}</div>
    <div class="card"><h2>Alertas metodológicas</h2>${alerts().map(a=>`<div class="al">${esc(a)}</div>`).join('')}</div>
  </div>
  <div class="two" style="margin-top:14px">
    <div class="card"><h2>Mayor brecha frente al deseado</h2>${hb(gp)}</div>
    <div class="card"><h2>Incumplimiento de compromiso</h2>${hb(inc,'r')}</div>
  </div>`;
};

V.centros=()=>{
  if(S.sel){
    const found=S.centers.find(c=>c.id===S.sel);
    if(found)return ficha(found);
    S.sel=null;
  }
  const q=S.q.toLowerCase(),s=cset().filter(c=>!q||(c.id+c.name+(c.zone||'')+(c.resp||'')).toLowerCase().includes(q));
  return head('Centros','Listado de centros registrados, alta manual de nuevos centros y acceso a la ficha individual.')+
  `<div class="card"><h2>Nuevo centro / actualizar objetivos (${fmtPeriod(F().per)})</h2>
    <form id="f-center">
      <div class="fgrid">
        <label>Código centro *<input name="id" placeholder="Ej. C001" required></label>
        <label>Nombre comercial *<input name="name" placeholder="Ej. Óptica Central" required></label>
        <label>Zona<input name="zone" placeholder="Ej. Norte"></label>
        <label>Responsable<input name="resp" placeholder="Ej. Ana Ruiz"></label>
        <label>Fecha alta (AAAA-MM-DD)<input type="date" name="alta" value="${F().per}-01"></label>
        <label>Compromiso (${F().per})<input type="number" step="1" name="c" placeholder="Opcional"></label>
        <label>Estimado (${F().per})<input type="number" step="1" name="e" placeholder="Opcional"></label>
        <label>Deseado (${F().per})<input type="number" step="1" name="g" placeholder="Opcional"></label>
        <label>Demanda capturable (uds/mes)<input type="number" step="1" name="dem" placeholder="Opcional"></label>
        <label>Capacidad operativa (uds/mes)<input type="number" step="1" name="cap" placeholder="Opcional"></label>
      </div>
      <label style="display:inline-flex;align-items:center;gap:6px;font-size:12px;margin-right:12px"><input type="checkbox" name="annual"> Compromiso anual sin reparto mensual</label>
      <button class="b p" type="submit">Guardar centro</button>
    </form>
  </div>`+
  bar()+
  `<div class="card"><input placeholder="Buscar centro por código, nombre, zona…" data-q value="${esc(S.q)}" style="margin-bottom:8px;min-width:260px">
    <table><tr><th>Centro</th><th>Zona</th><th>Responsable</th><th>Real (${F().per})</th><th>Compromiso</th><th>Última compra</th><th>Acciones</th></tr>
    ${s.map(c=>{
      const dLast=daysSinceLastPurchase(c,F().per),cm=ref(c,F().per,'c');
      return`<tr><td><a class="l" data-sel="${esc(c.id)}">${esc(c.id)}</a> ${esc(c.name)}</td><td>${esc(c.zone||'—')}</td><td>${esc(c.resp||'—')}</td><td>${rl(c,F().per)}</td><td>${cm==null?'No disponible':cm}</td><td>${dLast==null?'No disponible':'hace '+dLast+' días'}</td><td><button class="b" data-del-center="${esc(c.id)}">Eliminar</button></td></tr>`;
    }).join('')||'<tr><td colspan=7 class="nd">No hay centros cargados. Cree uno arriba o importe un archivo en «Datos y calidad».</td></tr>'}
    </table>
  </div>`;
};

function ficha(c){
  const p=F().per,r=rl(c,p),cm=ref(c,p,'c'),es=ref(c,p,'e'),de=ref(c,p,'g'),ru=rules(c);
  const dLast=daysSinceLastPurchase(c,p);
  const pers=last12Periods(p);
  const hist=pers.map(mo=>S.txs.filter(t=>t.centerId===c.id&&t.per===mo&&isAudifono(t.cat)).reduce((a,t)=>a+t.units,0));
  const mf=MFN.map(n=>[n.slice(0,10),S.txs.filter(t=>t.centerId===c.id&&t.per===p&&isAudifono(t.cat)&&normMfg(t.mfg)===n).reduce((a,t)=>a+t.units,0)]);
  const cTxs=S.txs.filter(t=>t.centerId===c.id).sort((a,b)=>b.date.localeCompare(a.date));
  return`<p><a class="l" data-sel="">← Volver a centros</a></p>`+
  head(esc(c.id)+' · '+esc(c.name),`${esc(c.zone||'Sin zona')} · Responsable: ${esc(c.resp||'Sin asignar')} · Última compra: ${dLast==null?'No disponible':'hace '+dLast+' días'}`,'<button class="b" data-a="ficha">Descargar ficha</button>')+
  `<div class="g">
    ${kc('Real',nf(r,0))}
    ${kc('Comprometido',cm==null?'No disponible':nf(cm,0))}
    ${kc('Estimado (congelado)',es==null?'No disponible':nf(es,0))}
    ${kc('Deseado',de==null?'No disponible':nf(de,0))}
    ${kc('% compromiso',pc(cm?ratio(r,cm):null))}
    ${kc('% estimación',pc(es?ratio(r,es):null))}
    ${kc('% deseado',pc(de?ratio(r,de):null))}
    ${kc('Proyección / riesgo',nf(r,1),'Riesgo '+nf(cm==null?null:Math.max(0,cm-r),1)+' uds')}
  </div>
  <div class="two">
    <div class="card"><h2>Histórico 12 meses (unidades reales)</h2>${gb(pers.map(x=>x.slice(2)),[hist],['var(--c4)'])}</div>
    <div class="card"><h2>Prioridades detectadas</h2>${ru.length?ru.map(x=>`<p><span class="R">${x[0]}</span> <b>${x[1]}</b> — ${x[2]}</p>`).join(''):'<p class="nd">Ninguna regla activa.</p>'}</div>
  </div>
  <div class="two-eq" style="margin-top:14px">
    <div class="card"><h2>Fabricantes (${fmtPeriod(p)})</h2>${hb(mf)}</div>
    <div class="card"><h2>Movimientos del centro (${cTxs.length})</h2>
      <table><tr><th>Fecha</th><th>Documento</th><th>Cat.</th><th>Uds</th><th>Importe</th></tr>
      ${cTxs.slice(0,20).map(t=>`<tr><td>${esc(t.date)}</td><td>${esc(t.doc)}</td><td>${esc(t.cat)}</td><td>${t.units}</td><td>${eur(t.amount)}</td></tr>`).join('')||'<tr><td colspan=5 class="nd">Sin movimientos registrados.</td></tr>'}
      </table>
    </div>
  </div>`;
}

V.potencial=()=>{
  const s=cset().map(c=>({c,...pot(c)}));
  const SG=['Intervención prioritaria','Desarrollar','Mantener','Revisar viabilidad','Sin datos suficientes'];
  const pt=s.filter(x=>x.v!=null&&x.cu!=null);
  const W=560,H=240,mx=Math.max(30,...pt.map(x=>x.v)),my=Math.max(160,...pt.map(x=>x.cu))*1.05;
  const col={'Desarrollar':'var(--c4)','Mantener':'var(--c3)','Intervención prioritaria':'var(--c1)','Revisar viabilidad':'#888'};
  const sc=`<svg viewBox="0 0 ${W+40} ${H+30}" width="100%">
    <line x1="40" x2="${W+40}" y1="${H-S.cfg.cum/my*H}" y2="${H-S.cfg.cum/my*H}" stroke="currentColor" stroke-dasharray="4" opacity=".4"/>
    <line y1="0" y2="${H}" x1="${40+S.cfg.pot/mx*W}" x2="${40+S.cfg.pot/mx*W}" stroke="currentColor" stroke-dasharray="4" opacity=".4"/>
    ${pt.map(x=>`<circle cx="${40+x.v/mx*W}" cy="${H-x.cu/my*H}" r="5" fill="${col[x.sg]}"><title>${esc(x.c.id)}: ${nf(x.v)} uds/mes · ${pc(x.cu)}</title></circle>`).join('')}
    <text x="40" y="${H+22}" font-size="10" fill="currentColor">Potencial viable (uds/mes) → ; eje vertical: cumplimiento compromiso (%)</text>
  </svg>`;
  return head('Potencial comercial','Potencial viable = MIN(demanda capturable, capacidad operativa), ambas en uds/mes.','<button class="b" data-a="matriz">Exportar matriz</button>')+
  emptyCallout()+bar({nomf:1})+
  `<div class="two">
    <div class="card"><h2>Matriz cumplimiento × potencial</h2><small>Umbrales: ${S.cfg.cum} % de compromiso · ${S.cfg.pot} uds/mes</small>${pt.length?sc:'<p class="nd">Sin centros con demanda, capacidad y compromiso cargados.</p>'}</div>
    <div class="card"><h2>Segmentos</h2>${SG.map(g=>`<p style="display:flex;justify-content:space-between;margin:4px 0"><span>${g}</span><b>${s.filter(x=>x.sg===g).length}</b></p>`).join('')}<small class="nd">«Sin datos suficientes» agrupa centros sin compromiso vigente o sin demanda/capacidad; no se les asigna segmento por defecto.</small></div>
  </div>
  <div class="card" style="margin-top:14px"><h2>Fichas de potencial por centro</h2>
    <table><tr><th>Centro</th><th>Demanda</th><th>Capacidad</th><th>Viable</th><th>Real</th><th>% comp.</th><th>Segmento</th><th>Aviso</th></tr>
    ${s.map(x=>{const de=ref(x.c,F().per,'g');return`<tr><td>${esc(x.c.id)}</td><td>${nf(x.c.dem)}</td><td>${nf(x.c.cap)}</td><td>${nf(x.v)}</td><td>${x.r}</td><td>${pc(x.cu)}</td><td>${x.sg}</td><td>${de!=null&&x.v!=null&&de>x.v?'Deseado > potencial':''}</td></tr>`}).join('')||'<tr><td colspan=8 class="nd">Sin centros cargados.</td></tr>'}
    </table>
  </div>`;
};

V.prioridades=()=>{
  const L=cset().map(c=>({c,r:rules(c)})).filter(x=>x.r.length);
  return head('Prioridades comerciales','Reglas deterministas y explicables. Cada prioridad muestra el dato que la dispara; la decisión y la acción las asigna el equipo.','<button class="b" data-a="matriz">Exportar matriz</button>')+
  emptyCallout()+bar({nomf:1})+
  `<div class="card"><h2>Reglas activas</h2><p><span class="R">R1</span> Alto potencial y bajo cumplimiento → desarrollo · <span class="R">R2</span> Compromiso en riesgo (proyección &lt; compromiso) · <span class="R">R3</span> ≥ ${S.cfg.rea} días sin compras → reactivación · <span class="R">R4</span> Estimación &lt; ${S.cfg.est} % → revisar previsión · <span class="R">R5</span> Cumple compromiso y potencial, real ≥ 3 → expansión</p></div>
  <div class="card"><h2>${L.length} centros con prioridades</h2>
    <table><tr><th>Centro</th><th>Responsable</th><th>Prioridades y explicación</th><th>Acción</th></tr>
    ${L.map(x=>`<tr><td>${esc(x.c.id)} · ${esc(x.c.name)}</td><td>${esc(x.c.resp||'—')}</td><td>${x.r.map(y=>`<div><span class="R">${y[0]}</span> <b>${y[1]}</b> — ${y[2]}</div>`).join('')}</td><td>${actUI(x)}</td></tr>`).join('')||'<tr><td colspan=4 class="nd">Sin prioridades disparadas para los datos y filtros actuales.</td></tr>'}
    </table>
  </div>`;
};
function actUI(x){
  const a=S.acts[x.c.id]||{};
  const resps=[...new Set(S.centers.map(c=>c.resp).filter(Boolean))];
  return`<details ${a.acc?'open':''}><summary>${a.acc?'✔ '+esc(a.acc):'Asignar'}</summary>
    <div style="display:grid;gap:4px;min-width:170px;margin-top:4px">
      <select data-act="${esc(x.c.id)}|acc"><option value="">Acción…</option>${['Llamada de seguimiento','Visita comercial','Propuesta de reactivación','Revisar previsión','Plan de formación'].map(o=>`<option ${a.acc===o?'selected':''}>${o}</option>`).join('')}</select>
      <select data-act="${esc(x.c.id)}|resp"><option value="">Responsable…</option>${resps.map(o=>`<option ${a.resp===o?'selected':''}>${esc(o)}</option>`).join('')}</select>
      <input type="date" data-act="${esc(x.c.id)}|fecha" value="${esc(a.fecha||'')}">
    </div>${a.acc?`<small>${esc(a.resp||'Sin responsable')} · ${esc(a.fecha||'sin fecha')}</small>`:''}</details>`;
}

V.fabricantes=()=>{
  const sIds=new Set(cset().map(c=>c.id)),p=F().per,cut=effectiveCutoff(p);
  const pTxs=S.txs.filter(t=>t.per===p&&t.date<=cut&&sIds.has(t.centerId));
  const cnt=MFN.map(n=>pTxs.filter(t=>isAudifono(t.cat)&&normMfg(t.mfg)===n).reduce((a,t)=>a+t.units,0));
  const imp=MFN.map(n=>pTxs.filter(t=>isAudifono(t.cat)&&normMfg(t.mfg)===n).reduce((a,t)=>a+t.amount,0));
  const accImp=MFN.map(n=>pTxs.filter(t=>!isAudifono(t.cat)&&normMfg(t.mfg)===n).reduce((a,t)=>a+t.amount,0));
  const t=cnt.reduce((a,b)=>a+b,0);
  return head('Fabricantes y productos','Compras de los centros a fabricantes, separando audífonos (únicas unidades) de accesorios y devoluciones.')+
  emptyCallout()+bar({nomf:1})+
  `<div class="two">
    <div class="card"><h2>Mix por fabricante · evolución 12 meses</h2>${stack()}</div>
    <div class="card"><h2>Mix ${fmtPeriod(p)}</h2><table><tr><th>Fabricante</th><th>Uds</th><th>%</th></tr>${MFN.map((n,i)=>`<tr><td>${n}</td><td>${cnt[i]}</td><td>${pc(ratio(cnt[i],t))}</td></tr>`).join('')}</table></div>
  </div>
  <div class="card" style="margin-top:14px"><h2>Unidades e importes (netos sin IVA)</h2>
    <table><tr><th>Fabricante</th><th>Audífonos (uds)</th><th>Importe audífonos</th><th>Importe accesorios (no cuenta como ud)</th></tr>
    ${MFN.map((n,i)=>`<tr><td>${n}</td><td>${cnt[i]}</td><td>${eur(imp[i])}</td><td>${eur(accImp[i])}</td></tr>`).join('')}
    </table>
    <div class="al">Penetración de proveedor desactivada: requiere compras externas verificadas → No disponible.</div>
  </div>`;
};

V.campanas=()=>head('Campañas','Registro de campañas con fabricantes (ingresos atribuibles sin IVA).')+
`<div class="card"><h2>Añadir campaña</h2>
  <form id="f-camp" class="fgrid">
    <label>Periodo<input type="month" name="per" value="${F().per}" required></label>
    <label>Nombre campaña *<input name="name" placeholder="Ej. Campaña Invierno" required></label>
    <label>Fabricante<select name="mfg">${MFN.map(m=>`<option>${m}</option>`).join('')}</select></label>
    <label>Centros participantes<input type="number" name="centers" value="0" min="0"></label>
    <label>Ingreso sin IVA (€) *<input type="number" step="0.01" name="income" required></label>
    <button class="b p" type="submit">Añadir</button>
  </form>
</div>
<div class="card"><table><tr><th>Periodo</th><th>Campaña</th><th>Fabricante</th><th>Centros</th><th>Ingreso</th><th></th></tr>
${S.campaigns.map(r=>`<tr><td>${esc(r.per)}</td><td>${esc(r.name)}</td><td>${esc(r.mfg)}</td><td>${r.centers}</td><td>${eur(r.income)}</td><td><button class="b" data-del-camp="${r.id}">Borrar</button></td></tr>`).join('')||'<tr><td colspan=6 class="nd">Sin campañas registradas.</td></tr>'}
</table></div>`;

V.formacion=()=>head('Formación','Sesiones de formación. Los ingresos por formación entran en la contribución, no son un KPI de consumo.')+
`<div class="card"><h2>Añadir sesión de formación</h2>
  <form id="f-train" class="fgrid">
    <label>Periodo<input type="month" name="per" value="${F().per}" required></label>
    <label>Sesión *<input name="name" placeholder="Ej. Adaptación avanzada" required></label>
    <label>Fabricante<select name="mfg">${MFN.map(m=>`<option>${m}</option>`).join('')}</select></label>
    <label>Asistentes<input type="number" name="attendees" value="0" min="0"></label>
    <label>Ingreso sin IVA (€) *<input type="number" step="0.01" name="income" required></label>
    <button class="b p" type="submit">Añadir</button>
  </form>
</div>
<div class="card"><table><tr><th>Periodo</th><th>Sesión</th><th>Fabricante</th><th>Asistentes</th><th>Ingreso</th><th></th></tr>
${S.trainings.map(r=>`<tr><td>${esc(r.per)}</td><td>${esc(r.name)}</td><td>${esc(r.mfg)}</td><td>${r.attendees}</td><td>${eur(r.income)}</td><td><button class="b" data-del-train="${r.id}">Borrar</button></td></tr>`).join('')||'<tr><td colspan=6 class="nd">Sin sesiones registradas.</td></tr>'}
</table></div>`;

V.economia=()=>{
  const a=eco(F().per),b=cmpOn()?eco(F().cmp):null,cp=cmpOn(),u=unf();
  const activeCenters=S.centers.length;
  return head('Analítica económica','Contribución neta = comisiones devengadas + ingresos de servicios atribuibles − costes directos atribuibles. No equivale al beneficio neto contable.','<button class="b" data-a="xls">Excel / CSV</button>')+
  emptyCallout()+bar()+
  `<div class="g">
    ${kc('Compra neta a proveedores',S.centers.length?eur(a.pur):'No disponible','',cp?dl(a.pur,b.pur,' €'):'')}
    ${kc('Comisión devengada',S.centers.length?eur(a.com):'No disponible',`Tasa ${S.cfg.comRate} %`,cp?dl(a.com,b.com,' €'):'')}
    ${kc('Comisión media por unidad',a.u?nf(a.com/a.u,2)+' €':'No disponible')}
    ${kc('Contribución neta',eur(a.net),'',cp&&a.net!=null&&b.net!=null?dl(a.net,b.net,' €'):'')}
    ${kc('Ingresos por campañas',a.campInc!=null?eur(a.campInc):'No disponible',u?'':'No se reparte por centro')}
    ${kc('Ingresos por formación',a.trainInc!=null?eur(a.trainInc):'No disponible',u?'':'No se reparte por centro')}
    ${kc('Costes directos',a.dirCost!=null?eur(a.dirCost):'No disponible')}
    ${kc('Contribución por centro (promedio)',a.net!=null&&activeCenters?nf(a.net/activeCenters,2)+' €':'No disponible',`Denominador = ${activeCenters} centros`)}
  </div>
  <div class="card"><h2>Registrar coste directo del periodo (${F().per})</h2>
    <form id="f-cost" class="fgrid">
      <label>Concepto *<input name="concept" placeholder="Ej. Soporte técnico / logística" required></label>
      <label>Importe sin IVA (€) *<input type="number" step="0.01" name="amount" required></label>
      <button class="b p" type="submit">Registrar coste</button>
    </form>
  </div>`;
};

// ---------- Datos y calidad (Ingreso manual + Importador real) ----------
const TEMPLATE_CSV=`fecha,fabricante,documento,centro,nombre_centro,zona,responsable,referencia,categoria,unidades,importe,compromiso,estimado,deseado,demanda,capacidad
2026-12-15,Phonak,FACTURA PH-1001/1,C001,Óptica Central,Norte,Ana Ruiz,PH-RIC-P90,AUDIFONO,2,1120,5,6,8,12,10
2026-12-15,Phonak,FACTURA PH-1001/2,C001,Óptica Central,Norte,Ana Ruiz,PH-ACC-CHG,ACCESORIO,1,60,,,,,
2026-12-18,Unitron,ABONO UN-2001/1,C002,Clínica Auditiva Sur,Sur,Luis Mora,UN-M-R,AUDIFONO,1,490,4,4,6,10,9`;

function parseCsv(t){
  const sep=(t.split(/\r?\n/)[0]||'').includes(';')?';':',';
  return t.trim().split(/\r?\n/).filter(l=>l.trim()).map(l=>{
    const o=[];let c='',q=false;
    for(const ch of l){
      if(ch==='"')q=!q;
      else if(ch===sep&&!q){o.push(c.trim());c=''}
      else c+=ch;
    }
    o.push(c.trim());
    return o;
  });
}

function normDate(s){
  const v=String(s||'').trim();
  let m=v.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if(m){
    const[y,mo,d]=[+m[1],+m[2],+m[3]],dt=new Date(y,mo-1,d);
    if(dt.getFullYear()===y&&dt.getMonth()===mo-1&&dt.getDate()===d)return v;
    return null;
  }
  m=v.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4}|\d{2})$/);
  if(m){
    const[y,mo,d]=[m[3].length===2?2000+ +m[3]:+m[3],+m[2],+m[1]],dt=new Date(y,mo-1,d);
    if(dt.getFullYear()===y&&dt.getMonth()===mo-1&&dt.getDate()===d)
      return`${y}-${String(mo).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
  }
  return null;
}

function parseNum(v){
  if(v==null||String(v).trim()==='')return NaN;
  if(typeof v==='number')return isFinite(v)?v:NaN;
  let s=String(v).replace(/[\s€]/g,'');
  const com=s.lastIndexOf(','),dot=s.lastIndexOf('.');
  if(com>-1&&dot>-1)s=com>dot?s.replace(/\./g,'').replace(',','.'):s.replace(/,/g,'');
  else if(/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s))s=s.replace(/\./g,'');
  else s=s.replace(',','.');
  const n=Number(s);
  return isFinite(n)?n:NaN;
}

function findCenter(rawCenter){
  const s=String(rawCenter||'').trim();
  if(!s)return null;
  let exact=S.centers.find(c=>c.id.toLowerCase()===s.toLowerCase()||c.name.toLowerCase()===s.toLowerCase());
  if(exact)return exact;
  const code=s.match(/[A-Za-z]\d{3,}/);
  if(code){
    exact=S.centers.find(c=>c.id.toLowerCase()===code[0].toLowerCase());
    if(exact)return exact;
  }
  return null;
}


// ---------- Importador inteligente multi-formato / multi-hoja ----------
function normHeaderKey(k){
  return String(k??'').trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[^a-z0-9]+/g,' ').trim();
}

function detectHeaderRow(rows){
  const aliases = [
    'fecha','date','fecha factura','fecha albaran','billing date','delivery date',
    'fabricante','manufacturer','marca','grupo',
    'documento','doc','factura','invoice','albaran','sales document','document number',
    'centro','center','payer','ship to','cuenta','customer account',
    'nombre centro','payername','ship tonam','cliente','name',
    'referencia','ref','material','item','item no','item n','description',
    'categoria','category','familia','product hierarchy description','division text',
    'unidades','units','cantidad','sales quantity','quantity',
    'importe','amount','net amount','precio neto','precio bruto','gross amount'
  ];
  let bestIdx = 0, bestScore = -1;
  const limit = Math.min(rows.length, 15);
  for(let r=0; r<limit; r++){
    const nonEmpty = rows[r].filter(v=>String(v??'').trim()!=='');
    if(!nonEmpty.length)continue;
    let score = 0;
    rows[r].forEach(cell=>{
      const nk = normHeaderKey(cell);
      if(!nk)return;
      if(aliases.some(a=>nk===a||nk.includes(a)))score+=2;
    });
    if(score>bestScore){bestScore=score;bestIdx=r;}
  }
  return bestIdx;
}

function isSummaryOrTotalRow(rowObj, u, imp, rawCenter, doc){
  const cStr = String(rawCenter??'').trim().toLowerCase();
  const dStr = String(doc??'').trim().toLowerCase();
  if(/^(total|subtotal|suma|totales)\b/i.test(cStr)||/^(total|subtotal|suma|totales)\b/i.test(dStr))return true;
  const hasAnyId = Boolean(String(rawCenter??'').trim() || String(doc??'').trim() || String(rowObj.referencia||rowObj.material||rowObj.item||rowObj.item_n||rowObj.description||'').trim());
  if(!hasAnyId && (isFinite(u)||isFinite(imp)))return true;
  return false;
}

function pickField(o, keys){
  for(const k of keys){
    if(o[k]!==undefined && String(o[k]).trim()!=='')return o[k];
  }
  return '';
}

function inferManufacturer(o, sheetName, fileName){
  const explicit = pickField(o,['fabricante','manufacturer','marca','mfg','grupo']);
  if(explicit){
    const n = normMfg(explicit);
    if(n!=='Otros fabricantes')return n;
  }
  const combined = `${sheetName||''} ${fileName||''} ${pickField(o,['referencia','ref','material','item','item_n','description','descripcion'])}`.toLowerCase();
  if(combined.includes('phonak'))return'Phonak';
  if(combined.includes('unitron'))return'Unitron';
  if(combined.includes('oticon'))return'Oticon';
  if(combined.includes('bernafon')||combined.includes('nexia')||combined.includes('serene')||combined.includes('commence')||combined.includes('bemore')||combined.includes('vcte'))return'Otros fabricantes';
  return normMfg(explicit);
}

function inferCategory(o, sheetName){
  const rawCat = String(pickField(o,['categoria','category','familia','product_hierarchy_description','division_text'])||'').trim();
  if(/accesor|pila|cargador|mold|cable|filtro|charger|battery|acc/i.test(rawCat))return'ACCESORIO';
  const desc = String(pickField(o,['description','descripcion','item','referencia','ref'])||'').toUpperCase();
  if(/\b(PILA|CARGADOR|CHARGER|BATTERY|CABLE|FILTRO|MOLDE|ACCESORIO|SMRTCHG)\b/.test(desc) && !/BUNDLE|AUDIFON|HEARING|STRIDE|MOXI|VIRTO|NAIDA|AUDEO|OTICON|NEXIA|SERENE|COMMENCE|BEMORE/.test(desc)){
    return'ACCESORIO';
  }
  return'AUDIFONO';
}

function extractPeriodFromMeta(fileName, sheetName){
  const txt = `${fileName||''} ${sheetName||''}`.toLowerCase();
  const ym = txt.match(/\b(20\d{2})[-_]?([01]\d)\b/);
  if(ym)return `${ym[1]}-${ym[2]}`;
  const months = {
    enero:'01',febrero:'02',marzo:'03',abril:'04',mayo:'05',junio:'06',
    julio:'07',agosto:'08',septiembre:'09',setiembre:'09',octubre:'10',noviembre:'11',diciembre:'12',
    ene:'01',feb:'02',mar:'03',abr:'04',may:'05',jun:'06',jul:'07',ago:'08',sep:'09',oct:'10',nov:'11',dic:'12'
  };
  for(const [mName,mNum] of Object.entries(months)){
    const re = new RegExp(`\\b${mName}\\b(?:[^0-9]{0,6}(20\\d{2}|\\d{2}))?`,'i');
    const mt = txt.match(re);
    if(mt){
      const yr = mt[1] ? (mt[1].length===2 ? '20'+mt[1] : mt[1]) : (F().per||'2026-06').slice(0,4);
      return `${yr}-${mNum}`;
    }
  }
  return F().per || '2026-06';
}

function normalizeTableRows(rows, meta={}){
  if(!rows||!rows.length)return[];
  const hIdx = detectHeaderRow(rows);
  const rawHeaders = rows[hIdx].map((x,j)=>{
    const clean = normHeaderKey(x).replace(/\s+/g,'_');
    return clean || `col_${j}`;
  });
  const existingKeys = new Set(S.txs.map(t=>`${t.doc}|${t.centerId}|${t.ref}`));
  const seen = new Set(existingKeys);
  const fallbackPer = extractPeriodFromMeta(meta.fileName, meta.sheetName);
  const fallbackDate = `${fallbackPer}-01`;

  const out = [];
  rows.slice(hIdx+1).forEach((r, idx)=>{
    if(!r || r.every(v=>String(v??'').trim()===''))return;
    const o = {};
    rawHeaders.forEach((k,j)=>{
      const val = r[j]??'';
      if(!(k in o) || String(o[k]).trim()==='')o[k] = val;
    });

    const rawDate = pickField(o,['fecha','date','fecha_factura','fecha_albaran','billing_date','delivery_date']);
    let dNorm = normDate(rawDate);
    if(!dNorm && rawDate){
      const isoPrefix = String(rawDate).trim().match(/^(\d{4}-\d{2}-\d{2})/);
      if(isoPrefix)dNorm = normDate(isoPrefix[1]);
    }
    const dateMissing = !dNorm;
    if(!dNorm)dNorm = fallbackDate;

    const rawUnits = pickField(o,['unidades','units','cantidad','sales_quantity','quantity']);
    const rawAmount = pickField(o,['importe','amount','net_amount','precio_neto','totvalue','precio_bruto','gross_amount']);
    let u = parseNum(rawUnits);
    let imp = parseNum(rawAmount);

    const rawCenter = String(pickField(o,['centro','center','ship_to','payer','cuenta','customer_account'])||'').trim();
    const rawCenterName = String(pickField(o,['nombre_centro','ship_tonam','payername','cliente','name'])||'').trim();
    const doc = String(pickField(o,['documento','doc','factura','invoice','albaran','sales_document','document_number'])||`DOC-${meta.sheetName||'SHEET'}-${idx+1}`).trim();
    const refCode = String(pickField(o,['referencia','ref','material','item','item_n','item_no','description','descripcion'])||'GEN').trim();

    if(isSummaryOrTotalRow(o, u, imp, rawCenter, doc))return;

    const mfg = inferManufacturer(o, meta.sheetName, meta.fileName);
    const cat = inferCategory(o, meta.sheetName);
    const cen = findCenter(rawCenter || rawCenterName);
    const derivedId = cen
      ? cen.id
      : (rawCenter.match(/[A-Za-z0-9_-]{2,}/)?.[0]?.toUpperCase().slice(0,16)
         || rawCenterName.toUpperCase().replace(/[^A-Z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,16)
         || '');

    const inc = [];
    let st = 'OK';
    if(dateMissing)inc.push(`Fecha no informada en fila; se asigna ${dNorm} según periodo ${fallbackPer}`);
    if(!isFinite(u) || !isFinite(imp)){
      st = 'ERROR';
      inc.push('Unidades o importe no numérico/ausente');
    }else if(!cen && !rawCenterName && !derivedId){
      st = 'CENTRO_DESCONOCIDO';
      inc.push('Centro no identificado en la fila');
    }else{
      const key = `${doc}|${derivedId}|${refCode}`;
      if(seen.has(key)){
        st = 'DUPLICADO';
        inc.push('Documento/referencia ya registrado: se omite');
      }else{
        seen.add(key);
        if((/ABONO|DEVOL|SCN/i.test(doc) || u < 0 || imp < 0) && (u > 0 || imp > 0)){
          u = -Math.abs(u);
          imp = -Math.abs(imp);
          inc.push('Abono/devolución convertido a negativo');
        }
        if(!cen && (rawCenterName || derivedId)){
          o.nombre_centro = rawCenterName || derivedId;
          inc.push(`Se creará el centro ${derivedId} (${o.nombre_centro})`);
        }
      }
    }

    out.push({
      n: hIdx + idx + 2,
      sheet: meta.sheetName || '',
      st, o, dNorm, u, imp, doc, refCode, cat, mfg,
      rawCenter: rawCenter || rawCenterName,
      cenId: derivedId,
      inc: inc.join('; ')
    });
  });
  return out;
}

function validateRows(rows){
  return normalizeTableRows(rows, {});
}


function isMasterPivotedSheet(rows){
  if(!rows||rows.length<2)return false;
  const hIdx = detectHeaderRow(rows);
  const headers = rows[hIdx].map(normHeaderKey);
  const hasSocio = headers.some(h=>h.includes('n socio')||h.includes('no socio')||h==='socio');
  const hasTotal2026 = headers.some(h=>h.includes('total uds 2026')||h.includes('total neto 2026'));
  const hasBrands = headers.filter(h=>/\b(oticon|bernafon|phonak|unitron|signia|gn)\s*(2024|2025|2026)?\b/.test(h)).length >= 3;
  return (hasSocio && hasTotal2026) || (hasTotal2026 && hasBrands);
}

function isMasterTotalRow(o){
  const vals = [o.nombre, o.n_socio, o.no_socio, o.razon_social].map(v=>String(v??'').trim().toLowerCase());
  return vals.some(v=>/^(total\s*grupo|totales?|subtotal|suma)\b/.test(v));
}

function parseMasterPivotedRows(rows, meta={}){
  const hIdx = detectHeaderRow(rows);
  const rawHeaders = rows[hIdx].map((x,j)=>{
    const clean = normHeaderKey(x).replace(/\s+/g,'_');
    return clean || `col_${j}`;
  });
  const brandSpecs = [
    {brand:'Oticon',    mfg:'Oticon',            y24:'oticon_2024',   y25:'oticon_2025',   y26:'oticon_2026',   net26:'oticon_neto_2026',   codeKey:'cod_oticon'},
    {brand:'Bernafon',  mfg:'Otros fabricantes', y24:'bernafon_2024', y25:'bernafon_2025', y26:'bernafon_2026', net26:'bernafon_neto_2026', codeKey:'cod_bernafon'},
    {brand:'Phonak',    mfg:'Phonak',            y24:'phonak_2024',   y25:'phonak_2025',   y26:'phonak_2026',   net26:'phonak_neto_2026',   codeKey:'cod_facturacion_sonova'},
    {brand:'Unitron',   mfg:'Unitron',           y24:'unitron_2024',  y25:'unitron_2025',  y26:'unitron_2026',  net26:'unitron_neto_2026',  codeKey:'cod_envio_sonova'},
    {brand:'Signia',    mfg:'Otros fabricantes', y24:null,            y25:null,            y26:'signia_2026',   net26:'signia_neto_2026',   codeKey:'cod_signia'},
    {brand:'GN',        mfg:'Otros fabricantes', y24:'gn_2024',       y25:'gn_2025',       y26:'gn_2026',       net26:'gn_neto_2026',       codeKey:'cod_gn'}
  ];

  const preview = [];
  rows.slice(hIdx+1).forEach((r, idx)=>{
    if(!r || r.every(v=>String(v??'').trim()===''))return;
    const o = {};
    rawHeaders.forEach((k,j)=>{
      const val = r[j]??'';
      if(!(k in o) || String(o[k]).trim()==='')o[k] = val;
    });
    if(isMasterTotalRow(o))return;

    const socioRaw = String(pickField(o,['n_socio','no_socio','socio'])||'').trim();
    const nameRaw = String(pickField(o,['nombre','razon_social'])||'').trim();
    if(!socioRaw && !nameRaw)return;

    const centerId = socioRaw ? `SOC-${socioRaw.replace(/[^A-Za-z0-9_-]/g,'')}` : nameRaw.toUpperCase().replace(/[^A-Z0-9]+/g,'_').slice(0,16);
    const zone = String(pickField(o,['lolalidad','localidad','poblacion'])||'').trim();
    const resp = String(pickField(o,['gerente','audiologo_persona_de_contacto'])||'').trim();
    const dem = parseNum(pickField(o,['volumen_ventas_en_unidades_estimado','volumen_objetivo']));
    const total26 = parseNum(pickField(o,['total_uds_2026']));
    const net26 = parseNum(pickField(o,['total_neto_2026','total_neto_2026']));

    const codes = {
      socio: socioRaw,
      oticon: String(pickField(o,['cod_oticon'])||'').trim(),
      bernafon: String(pickField(o,['cod_bernafon'])||'').trim(),
      sonovaBill: String(pickField(o,['cod_facturacion_sonova'])||'').trim(),
      sonovaShip: String(pickField(o,['cod_envio_sonova'])||'').trim(),
      signia: String(pickField(o,['cod_signia'])||'').trim(),
      gn: String(pickField(o,['cod_gn'])||'').trim()
    };

    const unpivoted = [];
    brandSpecs.forEach(bs=>{
      const u24 = bs.y24 ? parseNum(o[bs.y24]) : NaN;
      const u25 = bs.y25 ? parseNum(o[bs.y25]) : NaN;
      const u26 = bs.y26 ? parseNum(o[bs.y26]) : NaN;
      const amt26 = bs.net26 ? parseNum(o[bs.net26]) : NaN;
      if(isFinite(u24) && u24 !== 0) unpivoted.push({year:2024, per:'2024-12', brand:bs.brand, mfg:bs.mfg, units:u24, amount:0});
      if(isFinite(u25) && u25 !== 0) unpivoted.push({year:2025, per:'2025-12', brand:bs.brand, mfg:bs.mfg, units:u25, amount:0});
      if((isFinite(u26) && u26 !== 0) || (isFinite(amt26) && amt26 !== 0)){
        unpivoted.push({year:2026, per:'2026-12', brand:bs.brand, mfg:bs.mfg, units:isFinite(u26)?u26:0, amount:isFinite(amt26)?amt26:0});
      }
    });

    const masterRecord = {
      centerId, socio:socioRaw, name:nameRaw||centerId, zone, resp,
      cif:String(pickField(o,['cif'])||'').trim(),
      razonSocial:String(pickField(o,['razon_social'])||'').trim(),
      email:String(pickField(o,['email'])||'').trim(),
      tfno:String(pickField(o,['tfno'])||'').trim(),
      obs:String(pickField(o,['observaciones'])||'').trim(),
      dem:isFinite(dem)?dem:null,
      total26:isFinite(total26)?total26:0,
      net26:isFinite(net26)?net26:0,
      codes,
      raw:o,
      unpivoted
    };

    preview.push({
      n: hIdx + idx + 2,
      sheet: meta.sheetName || 'BASE DE DATOS',
      st: 'OK',
      kind: 'MASTER_SNAPSHOT',
      masterRecord,
      o: {nombre_centro: nameRaw||centerId, zona: zone, responsable: resp, demanda: isFinite(dem)?dem:''},
      dNorm: '2026-12-31',
      u: isFinite(total26)?total26:0,
      imp: isFinite(net26)?net26:0,
      doc: `MASTER-${socioRaw||idx+1}`,
      refCode: '2024-2026',
      cat: 'AUDIFONO',
      mfg: 'Multimarca',
      rawCenter: socioRaw || nameRaw,
      cenId: centerId,
      inc: `Maestro 2024–2026 (${unpivoted.length} snapshots por marca · cods: ${[codes.oticon,codes.sonovaBill,codes.gn].filter(Boolean).join('/')||'—'})`
    });
  });
  return preview;
}

// +12 h evita que una fecha de Excel salte al día anterior
function isoDay(v){
  const d=new Date(v.getTime()+432e5);
  return`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}

// CSV/JSON: UTF-8 y, si falla, la codificación de Excel en Windows
function decodeText(buf){
  try{return new TextDecoder('utf-8',{fatal:true}).decode(buf)}
  catch(e){return new TextDecoder('windows-1252').decode(buf)}
}

function parseUploadedWorkbookOrText(file, arrayOrText){
  const name = file.name || '';
  if(/\.xlsx?$/i.test(name)){
    if(typeof XLSX==='undefined')throw new Error('SheetJS no disponible');
    const wb = XLSX.read(arrayOrText, {type:'array', cellDates:true});
    let combined = [];
    wb.SheetNames.forEach(sheetName=>{
      const ws = wb.Sheets[sheetName];
      const rows = XLSX.utils.sheet_to_json(ws, {header:1, raw:true, defval:''}).map(r=>r.map(v=>v instanceof Date?isoDay(v):v));
      if(rows && rows.length){
        if(isMasterPivotedSheet(rows)){
          combined = combined.concat(parseMasterPivotedRows(rows, {fileName:name, sheetName}));
        }else{
          combined = combined.concat(normalizeTableRows(rows, {fileName:name, sheetName}));
        }
      }
    });
    return combined;
  }
  if(/\.json$/i.test(name)){
    const arr = JSON.parse(arrayOrText);
    if(!Array.isArray(arr)||!arr.length)throw new Error('JSON vacío');
    const keys = Object.keys(arr[0]);
    const rows = [keys, ...arr.map(obj=>keys.map(k=>obj[k]??''))];
    return normalizeTableRows(rows, {fileName:name, sheetName:'JSON'});
  }
  const rows = parseCsv(arrayOrText);
  return normalizeTableRows(rows, {fileName:name, sheetName:'CSV'});
}


V.datos=()=>{
  const p=S.pre;
  const cn=p?['OK','DUPLICADO','CENTRO_DESCONOCIDO','ERROR'].map(k=>`<span class="st ${k}">${k}: ${p.filter(r=>r.st===k).length}</span>`).join(' '):'';
  return head('Datos y calidad','Carga real de datos: ingreso manual de compras/centros e importación de documentos (.csv, .xlsx, .json) con validación y conciliación.','<button class="b" data-a="tpl">Descargar plantilla CSV</button>')+
  `<div class="two-eq">
    <div class="card"><h2>1. Registrar compra / movimiento manual</h2>
      <form id="f-tx">
        <div class="fgrid">
          <label>Fecha *<input type="date" name="date" value="${F().cut}" required></label>
          <label>Centro *<select name="centerId" required>
            <option value="">Seleccione centro…</option>
            ${S.centers.map(c=>`<option value="${esc(c.id)}">${esc(c.id)} · ${esc(c.name)}</option>`).join('')}
          </select></label>
          <label>Fabricante<select name="mfg">${MFN.map(m=>`<option>${m}</option>`).join('')}</select></label>
          <label>Documento *<input name="doc" placeholder="Ej. FACTURA PH-1001" required></label>
          <label>Referencia<input name="ref" placeholder="Ej. PH-RIC-P90"></label>
          <label>Categoría<select name="cat"><option value="AUDIFONO">AUDIFONO (cuenta como unidad)</option><option value="ACCESORIO">ACCESORIO (no cuenta como unidad)</option></select></label>
          <label>Unidades *<input type="number" step="1" name="units" value="1" required></label>
          <label>Importe sin IVA (€) *<input type="number" step="0.01" name="amount" placeholder="520" required></label>
        </div>
        ${S.centers.length?'<button class="b p" type="submit">Guardar movimiento</button>':'<small class="dn">Cree primero al menos un centro en la sección «Centros» o importe un CSV con columna nombre_centro.</small>'}
      </form>
    </div>
    <div class="card"><h2>2. Importar documento (.csv, .xlsx, .json)</h2>
      <p class="nd" style="margin-top:0">Columnas soportadas: <code>fecha, fabricante, documento, centro, nombre_centro, zona, responsable, referencia, categoria, unidades, importe, compromiso, estimado, deseado, demanda, capacidad</code>.</p>
      <input type="file" id="fi" accept=".csv,.xlsx,.xls,.json">
      <div style="margin-top:10px">
        <button class="b" data-a="tpl">Descargar plantilla CSV</button>
        <button class="b d" data-a="reset" style="margin-left:6px">Vaciar todos los datos</button>
      </div>
    </div>
  </div>`+
  (p?`<div class="card" style="margin-top:14px"><h2>Vista previa de importación · ${cn}</h2>
    <table><tr><th>Hoja / Fila</th><th>Estado</th><th>Fecha</th><th>Fabricante</th><th>Documento</th><th>Centro</th><th>Cat.</th><th>Uds</th><th>Importe</th><th>Incidencias / Conciliación</th></tr>
    ${p.map((r,idx)=>`<tr>
      <td>${esc(r.sheet?r.sheet+' · ':'')}${r.n}</td>
      <td><span class="st ${r.st}">${r.st}</span></td>
      <td>${esc(r.dNorm||'—')}</td>
      <td>${esc(r.mfg||'—')}</td>
      <td>${esc(r.doc)}</td>
      <td>${esc(r.cenId||r.rawCenter||'—')}</td>
      <td>${esc(r.cat)}</td>
      <td>${isFinite(r.u)?r.u:'—'}</td>
      <td>${isFinite(r.imp)?eur(r.imp):'—'}</td>
      <td>${esc(r.inc)}${r.st==='CENTRO_DESCONOCIDO'?` <button class="b" data-reconcile="${idx}">Crear centro y validar</button>`:''}</td>
    </tr>`).join('')}
    </table>
    <p><button class="b p" data-a="conf">Confirmar importación (${p.filter(r=>r.st==='OK').length} filas OK)</button> <button class="b" data-a="disc">Descartar</button></p>
  </div>`:'')+
  `<div class="card" style="margin-top:14px"><h2>Resumen de base de datos en memoria</h2>
    <p>Centros registrados: <b>${S.centers.length}</b> · Movimientos mensuales: <b>${S.txs.length}</b> · Snapshots maestros (2024–2026): <b>${S.snapshots.length}</b> (${S.snapshots.reduce((a,s)=>a+s.units,0)} uds acum.) · Incidencias registradas: <b>${S.incidents.length}</b></p>
  </div>`;
};

// ---------- Diccionario y configuración ----------
const KP=[['Centros compradores activos 90 d','EXP_ACTIVOS_90D','Mantener','Nº centros con unidades netas de audífonos > 0 entre (corte − 89 d) y corte','Sí'],['Nuevas cuentas compradoras','EXP_NUEVAS','Mantener','Centros cuya primera compra histórica cae en el periodo','Sí'],['Tasa de activación','EXP_ACTIVACION','Mantener','Cohorte incorporada con primera compra ≤ corte / incorporados','No'],['Cuentas reactivadas','EXP_REACTIVADAS','Mantener','Compran tras ≥ 90 d sin compras (excluye primera compra)','No'],['Retención 90 días','EXP_RETENCION_90D','Mantener (diferido)','Solo cohortes maduras (corte ≥ fin de periodo + 90 d)','No'],['Penetración de proveedor','EXP_PENETRACION','Mantener (condicional)','Uds ClarAudición / (uds ClarAudición + compras externas verificadas)','No'],['Cumplimiento compromiso','COM_CUMPL','Mantener','Σ reales / Σ compromiso en centros con compromiso','Sí'],['Cumplimiento estimación','COM_EST','Mantener','Σ reales / Σ estimación congelada','Sí'],['Cumplimiento deseado','COM_DES','Mantener','Σ reales / Σ deseado','Sí'],['Contribución neta','ECO_NETA','Mantener','Comisiones + servicios − costes directos','Sí'],['Binauralidad','COM_BINAURAL','Tachado','No se calcula','No calculado'],['Presupuesto-venta','COM_PRES_VENTA','Tachado','No se calcula','No calculado'],['Adopción','COM_ADOPCION','Tachado','No se calcula','No calculado']];
V.kpi=()=>head('Diccionario KPI','Activos, condicionales y diferidos. Los KPI tachados no se calculan en el panel ejecutivo.')+`<div class="card"><table><tr><th>KPI</th><th>Decisión</th><th>Fórmula aplicada</th><th>Panel ejecutivo</th></tr>${KP.map(k=>{const t=k[2]==='Tachado';return`<tr><td>${t?`<s>${k[0]}</s>`:k[0]}<br><small class="nd">${k[1]}</small></td><td><span class="tag">${k[2]}</span></td><td>${t?'<s>'+k[3]+'</s>':k[3]}</td><td>${k[4]}</td></tr>`}).join('')}</table></div>`;

V.config=()=>head('Configuración','Umbrales de potencial, cumplimiento y parámetros económicos. Se guardan en este navegador.')+
`<div class="card"><div class="g">${[
  ['pot','Umbral de potencial (uds/mes)'],
  ['cum','Umbral de cumplimiento (%)'],
  ['est','Estimación mínima R4 (%)'],
  ['rea','Días sin compra R3'],
  ['comRate','Tasa de comisión (%)']
].map(([k,l])=>`<label class="k"><small>${l}</small><input type="number" step="0.1" min="0" data-cfg="${k}" value="${S.cfg[k]}"></label>`).join('')}</div>
<button class="b d" data-a="reset">Vaciar todos los datos y restablecer</button></div>`;

const SEC=[['inicio','Inicio · Dirección'],['expansion','Expansión de red'],['consumo','Control de consumo'],['centros','Centros'],['potencial','Potencial comercial'],['prioridades','Prioridades comerciales'],['fabricantes','Fabricantes y productos'],['campanas','Campañas'],['formacion','Formación'],['economia','Analítica económica'],['datos','Datos y calidad'],['kpi','Diccionario KPI'],['config','Configuración']];

// ---------- Render y acciones ----------

const THEME_KEY='cabi_theme_v2';
function getTheme(){
  try{return localStorage.getItem(THEME_KEY)||'auto';}catch(e){return'auto';}
}
function isDarkActive(){
  const th=getTheme();
  if(th==='dark')return true;
  if(th==='light')return false;
  return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
}
function applyTheme(){
  const th=getTheme();
  if(th==='dark'||th==='light')document.documentElement.setAttribute('data-theme',th);
  else document.documentElement.removeAttribute('data-theme');
}
function toggleDarkMode(){
  const next=isDarkActive()?'light':'dark';
  try{localStorage.setItem(THEME_KEY,next);}catch(e){}
  applyTheme();
  toast(next==='dark'?'Modo oscuro activado':'Modo claro activado');
}
applyTheme();

function brandHtml(){
  return `<div class="brand">
    <svg class="brand-logo" viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M24 96C24 58.44 54.44 28 92 28" stroke="var(--brand-purple)" stroke-width="7.5" stroke-linecap="round"/>
      <path d="M42 96C42 68.38 64.38 46 92 46" stroke="var(--brand-purple)" stroke-width="7.5" stroke-linecap="round"/>
      <path d="M60 96C60 78.33 74.33 64 92 64" stroke="var(--brand-purple)" stroke-width="7.5" stroke-linecap="round"/>
      <circle cx="15" cy="75" r="2.2" fill="var(--brand-grey)"/>
      <circle cx="18" cy="62" r="2.7" fill="var(--brand-grey)"/>
      <circle cx="23" cy="50" r="3.2" fill="var(--brand-grey)"/>
      <circle cx="30" cy="39" r="3.7" fill="var(--brand-grey)"/>
      <circle cx="39" cy="29" r="4.2" fill="var(--brand-grey)"/>
      <circle cx="50" cy="21" r="4.7" fill="var(--brand-grey)"/>
      <circle cx="62" cy="15" r="5.2" fill="var(--brand-grey)"/>
      <circle cx="75" cy="12" r="5.6" fill="var(--brand-grey)"/>
      <circle cx="89" cy="11" r="6" fill="var(--brand-grey)"/>
      <circle cx="102" cy="14" r="5.2" fill="var(--brand-purple)"/>
      <circle cx="111" cy="21" r="4.4" fill="var(--brand-purple)"/>
    </svg>
    <div class="brand-copy">
      <span class="brand-eyebrow">CENTROS</span>
      <span class="brand-title">ClarAudición</span>
      <span class="brand-sub">BI &amp; Expansión</span>
    </div>
  </div>`;
}

function render(){
  $('#nav').innerHTML=brandHtml()+
    SEC.map(([k,l])=>`<button data-s="${k}" class="${S.sec===k?'on':''}">${l}</button>`).join('')+
    '<div class="nav-foot"><button data-a="theme">'+(isDarkActive()?'☀ Modo claro':'🌙 Modo oscuro')+'</button><button data-a="dbg" style="margin-top:4px">⚙ Inspector de estado</button></div>';
  let h;try{h=V[S.sec]()}catch(e){console.error(e);h='<div class="card">Error al renderizar la sección.</div>'}
  $('#main').innerHTML=h+'<footer>Las unidades representan compras netas de audífonos de los centros a fabricantes (accesorios excluidos), no ventas a pacientes.</footer>';
  const d=$('#dbg');d.hidden=!S.dbg;
  if(S.dbg)d.innerHTML=`<b>Inspector de estado y reglas</b><p>Centros: ${cset().length}/${S.centers.length}<br>Movimientos totales: ${S.txs.length}<br>Acciones asignadas: ${Object.keys(S.acts).length}<br>Incidencias: ${S.incidents.length}</p><p><b>Alertas activas</b></p>${alerts().map(a=>`<div class="al">${esc(a)}</div>`).join('')}<button class="b d" data-a="reset">Vaciar todos los datos</button>`;
}
function toast(t){const e=$('#toast');e.textContent=t;e.style.display='block';clearTimeout(toast.t);toast.t=setTimeout(()=>e.style.display='none',2600)}
function dlf(name,text,type){
  const b=new Blob([text],{type});
  const a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=name;
  document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  toast('Archivo descargado: '+name);
}
const toCsv=r=>r.map(x=>x.map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(',')).join('\n');
function kpiRows(){
  const k=cons(F().per),e=exp(F().per),c=eco(F().per);
  return[['Indicador','Valor'],['Periodo',F().per],['Fecha de corte',F().cut],['Unidades netas',k.tot],['% compromiso',pc(k.C.pct)],['% estimación',pc(k.E.pct)],['% deseado',pc(k.D.pct)],['Brecha deseado',k.D.n?k.gap:'No disponible'],['Activos 90 d',e.act],['Compradores del mes',e.buy],['Nuevas cuentas',e.nw],['Reactivadas',e.rea],['Sin compra ≥60 d',e.n60],['Sin compra ≥90 d',e.n90],['Contribución neta (€)',c.net==null?'No disponible':c.net]];
}

const A={
  clear(){S.f={...DEF_F};save()},
  theme(){toggleDarkMode()},
  dbg(){S.dbg=!S.dbg},
  reset(){
    localStorage.removeItem('cabi_v2');
    S={sec:S.sec,f:{...DEF_F},cfg:{...DEF_CFG},centers:[],txs:[],campaigns:[],trainings:[],directCosts:[],acts:{},incidents:[],snapshots:[],masterRecords:[],sel:null,pre:null,dbg:S.dbg,q:''};
    toast('Todos los datos han sido eliminados');
  },
  tpl(){dlf('plantilla_claraudicion.csv','\ufeff'+TEMPLATE_CSV,'text/csv;charset=utf-8')},
  disc(){S.pre=null},
  conf(){
    if(!S.pre)return;
    const ok=S.pre.filter(r=>r.st==='OK');
    const bad=S.pre.filter(r=>r.st==='ERROR'||r.st==='CENTRO_DESCONOCIDO');
    S.incidents=S.incidents.concat(bad);
    ok.forEach(r=>{
      if(r.kind==='MASTER_SNAPSHOT' && r.masterRecord){
        const mr=r.masterRecord;
        let c=S.centers.find(x=>x.id===mr.centerId||(mr.codes.socio&&x.codes&&x.codes.socio===mr.codes.socio));
        if(!c){
          c={id:mr.centerId,name:mr.name,zone:mr.zone||'',resp:mr.resp||'',alta:'2024-01-01',dem:null,cap:null,annual:false,refs:{}};
          S.centers.push(c);
        }
        c.name=mr.name||c.name;
        if(mr.zone)c.zone=mr.zone;
        if(mr.resp)c.resp=mr.resp;
        if(mr.dem!=null)c.dem=mr.dem;
        c.codes={...(c.codes||{}),...mr.codes};
        c.meta={cif:mr.cif,razonSocial:mr.razonSocial,email:mr.email,tfno:mr.tfno,obs:mr.obs};
        S.masterRecords=S.masterRecords.filter(m=>m.centerId!==c.id);
        S.masterRecords.push(mr);
        S.snapshots=S.snapshots.filter(s=>!(s.centerId===c.id && s.origin==='MASTER_SNAPSHOT'));
        // Cifras anuales: se cargan como un movimiento a 31/12 de cada año
        S.txs=S.txs.filter(t=>!(t.centerId===c.id && t.origin==='MASTER_SNAPSHOT'));
        mr.unpivoted.forEach((u,i)=>{
          S.txs.push({id:'tx-m-'+c.id+'-'+u.year+'-'+i, date:u.year+'-12-31', per:u.per, mfg:u.mfg,
            doc:'ANUAL '+u.year+' '+u.brand, centerId:c.id, ref:u.brand, cat:'AUDIFONO',
            units:u.units, amount:u.amount, origin:'MASTER_SNAPSHOT'});
          S.snapshots.push({
            id:'snap-'+c.id+'-'+u.year+'-'+u.brand+'-'+i,
            year:u.year, per:u.per, mfg:u.mfg, sourceBrand:u.brand,
            centerId:c.id, doc:'MASTER_SNAPSHOT_'+u.year,
            units:u.units, amount:u.amount, origin:'MASTER_SNAPSHOT'
          });
        });
        return;
      }
      const per=r.dNorm.slice(0,7);
      let c=S.centers.find(x=>x.id===r.cenId);
      if(!c){
        c={id:r.cenId,name:r.o.nombre_centro||r.cenId,zone:r.o.zona||'',resp:r.o.responsable||'',alta:r.dNorm,dem:null,cap:null,annual:false,refs:{}};
        S.centers.push(c);
      }
      if(r.o.zona)c.zone=r.o.zona;
      if(r.o.responsable)c.resp=r.o.responsable;
      const dem=parseNum(r.o.demanda),cap=parseNum(r.o.capacidad);
      if(isFinite(dem))c.dem=dem;
      if(isFinite(cap))c.cap=cap;
      const cm=parseNum(r.o.compromiso),es=parseNum(r.o.estimado),de=parseNum(r.o.deseado);
      if(isFinite(cm)||isFinite(es)||isFinite(de)){
        c.refs=c.refs||{};c.refs[per]=c.refs[per]||{};
        if(isFinite(cm))c.refs[per].c=cm;
        if(isFinite(es))c.refs[per].e=es;
        if(isFinite(de))c.refs[per].g=de;
      }
      S.txs.push({id:'tx-'+Date.now()+'-'+Math.random().toString(36).slice(2,7),date:r.dNorm,per,mfg:r.mfg,doc:r.doc,centerId:c.id,ref:r.refCode,cat:r.cat,units:r.u,amount:r.imp});
    });
    if(ok.length){
      const latest=ok.map(r=>r.dNorm).sort().pop();
      F().per=latest.slice(0,7);
      F().cut=endOfPeriod(F().per);
    }
    S.pre=null;save();
    toast(`${ok.length} filas importadas correctamente`);
  },
  xls(){dlf('claraudicion_kpis.csv',toCsv(kpiRows()),'text/csv')},
  pdf(){const t=kpiRows().map(r=>`<tr><td>${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('');dlf('informe_claraudicion.html',`<!doctype html><meta charset=utf-8><title>Informe</title><h1>ClarAudición · Informe ejecutivo</h1><p>Corte ${F().cut}.</p><table border=1 cellpadding=6>${t}</table><p>Use Imprimir → Guardar como PDF.</p>`,'text/html')},
  cuad(){const k=cons(F().per);dlf('cuadrante_consumo.csv',toCsv([['Centro','Nombre','Real','Comprometido','Estimado','Deseado']].concat(k.rows.map(r=>[r.c.id,r.c.name,r.real,r.cm??'No disponible',r.es??'No disponible',r.de??'No disponible']))),'text/csv')},
  matriz(){dlf('matriz_potencial.json',JSON.stringify(cset().map(c=>({centro:c.id,nombre:c.name,...pot(c),reglas:rules(c).map(x=>x[0])})),null,2),'application/json')},
  ficha(){const c=S.centers.find(x=>x.id===S.sel);if(c)dlf('ficha_'+c.id+'.txt',`${c.id} · ${c.name}\nZona: ${c.zone||'—'} · Responsable: ${c.resp||'—'}\nReglas: ${rules(c).map(x=>x[0]+' '+x[2]).join(' | ')||'ninguna'}`,'text/plain')}
};

document.addEventListener('click',e=>{
  const t=e.target.closest('[data-s],[data-a],[data-sel],[data-del-center],[data-del-camp],[data-del-train],[data-reconcile]');
  if(!t)return;
  if(t.dataset.s){S.sec=t.dataset.s;S.sel=null}
  else if(t.dataset.a)A[t.dataset.a]();
  else if('sel' in t.dataset)S.sel=t.dataset.sel||null;
  else if(t.dataset.delCenter){
    const id=t.dataset.delCenter;
    S.centers=S.centers.filter(c=>c.id!==id);
    S.txs=S.txs.filter(x=>x.centerId!==id);
    save();toast('Centro eliminado');
  }else if(t.dataset.delCamp){
    S.campaigns=S.campaigns.filter(x=>x.id!==t.dataset.delCamp);save();
  }else if(t.dataset.delTrain){
    S.trainings=S.trainings.filter(x=>x.id!==t.dataset.delTrain);save();
  }else if(t.dataset.reconcile!==undefined){
    const r=S.pre[Number(t.dataset.reconcile)];
    if(r){
      const id=(r.rawCenter.match(/[A-Za-z]\d{2,}/)?.[0]||r.rawCenter.toUpperCase().replace(/\s+/g,'_').slice(0,12)||'C_NUEVO');
      if(!S.centers.find(c=>c.id===id))S.centers.push({id,name:r.rawCenter||id,zone:'',resp:'',alta:r.dNorm||F().cut,dem:null,cap:null,annual:false,refs:{}});
      save();
      const rawRows=[Object.keys(r.o),...S.pre.map(x=>Object.values(x.o))];
      S.pre=validateRows(rawRows);
      toast('Centro conciliado: '+id);
    }
  }
  render();
});

document.addEventListener('submit',e=>{
  e.preventDefault();
  const fd=new FormData(e.target);
  if(e.target.id==='f-center'){
    const id=String(fd.get('id')).trim().toUpperCase();
    const name=String(fd.get('name')).trim();
    const per=F().per;
    let c=S.centers.find(x=>x.id===id);
    if(!c){c={id,name,refs:{}};S.centers.push(c)}
    c.name=name;c.zone=String(fd.get('zone')||'').trim();c.resp=String(fd.get('resp')||'').trim();
    c.alta=String(fd.get('alta')||`${per}-01`);c.annual=fd.get('annual')==='on';
    const dem=parseNum(fd.get('dem')),cap=parseNum(fd.get('cap'));
    c.dem=isFinite(dem)?dem:null;c.cap=isFinite(cap)?cap:null;
    const cm=parseNum(fd.get('c')),es=parseNum(fd.get('e')),de=parseNum(fd.get('g'));
    c.refs=c.refs||{};c.refs[per]={c:isFinite(cm)?cm:null,e:isFinite(es)?es:null,g:isFinite(de)?de:null};
    save();toast('Centro guardado: '+id);render();
  }else if(e.target.id==='f-tx'){
    const date=String(fd.get('date'));
    const centerId=String(fd.get('centerId'));
    const doc=String(fd.get('doc')).trim();
    const refCode=String(fd.get('ref')||'GEN').trim();
    let units=Number(fd.get('units')),amount=Number(fd.get('amount'));
    if(/ABONO|DEVOL/i.test(doc)&&(units>0||amount>0)){units=-Math.abs(units);amount=-Math.abs(amount)}
    S.txs.push({id:'tx-'+Date.now(),date,per:date.slice(0,7),mfg:String(fd.get('mfg')),doc,centerId,ref:refCode,cat:String(fd.get('cat')),units,amount});
    F().per=date.slice(0,7);F().cut=endOfPeriod(F().per);
    save();toast('Movimiento registrado');render();
  }else if(e.target.id==='f-camp'){
    S.campaigns.push({id:'cp-'+Date.now(),per:String(fd.get('per')),name:String(fd.get('name')).trim(),mfg:String(fd.get('mfg')),centers:Number(fd.get('centers'))||0,income:Number(fd.get('income'))||0});
    save();toast('Campaña añadida');render();
  }else if(e.target.id==='f-train'){
    S.trainings.push({id:'tr-'+Date.now(),per:String(fd.get('per')),name:String(fd.get('name')).trim(),mfg:String(fd.get('mfg')),attendees:Number(fd.get('attendees'))||0,income:Number(fd.get('income'))||0});
    save();toast('Formación añadida');render();
  }else if(e.target.id==='f-cost'){
    S.directCosts.push({id:'co-'+Date.now(),per:F().per,concept:String(fd.get('concept')).trim(),amount:Number(fd.get('amount'))||0});
    save();toast('Coste directo registrado');render();
  }
});

document.addEventListener('change',e=>{
  const t=e.target;
  if(t.dataset.f){
    F()[t.dataset.f]=t.value||(t.dataset.f==='cut'?DEF_F.cut:'');
    if(t.dataset.f==='per')F().cut=endOfPeriod(F().per);
    save();
  }else if(t.dataset.cfg){
    S.cfg[t.dataset.cfg]=Math.max(0,Number(t.value)||0);save();
  }else if(t.dataset.act){
    const[id,k]=t.dataset.act.split('|');
    (S.acts[id]=S.acts[id]||{})[k]=t.value;save();
  }else if(t.id==='fi'&&t.files[0]){
    const f=t.files[0],rd=new FileReader();
    rd.onload=()=>{
      try{
        S.pre=parseUploadedWorkbookOrText(f, /\.xlsx?$/i.test(f.name)?rd.result:decodeText(rd.result));
      }catch(x){console.error(x);toast('No se pudo leer el fichero (revise el formato)')}
      render();
    };
    rd.readAsArrayBuffer(f);
    return;
  }else return;
  render();
});

document.addEventListener('input',e=>{
  if(e.target.dataset.q!==undefined){
    S.q=e.target.value;const p=e.target.selectionStart;render();
    const n=$('[data-q]');if(n){n.focus();n.setSelectionRange(p,p)}
  }
});

if(window.matchMedia){
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>{
    if(getTheme()==='auto')render();
  });
}
render();
