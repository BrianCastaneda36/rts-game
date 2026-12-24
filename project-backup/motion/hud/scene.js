/* HUD Motion Preview 01 — Blue Avian. Deterministic: everything lives on one paused GSAP timeline (window.TL). */
gsap.registerPlugin(CustomEase);
CustomEase.create('hudOut', 'M0,0 C0.16,1 0.3,1 1,1');      // --ease-out
CustomEase.create('hudIn',  'M0,0 C0.7,0 0.84,0 1,1');      // --ease-in
CustomEase.create('hudSnap','M0,0 C0.34,1.56 0.64,1 1,1');  // --ease-snap
const T = {micro:.12, fast:.2, base:.32, slow:.6, stag:.04};
const K = 'assets/kit/avian/', A = 'assets/', S = document.getElementById('stage');
const ACC = '#2fb8ff';
const MARG = {panel:40, resource_bar:22, tooltip:26, minimap_frame:48, command_card:44, portrait_frame:32, button:22};

function el(tag, cls, parent, css){ const e=document.createElement(tag); if(cls) e.className=cls; if(css) Object.assign(e.style,css); (parent||S).appendChild(e); return e; }
function layer(parent){ return el('div','L',parent); }
function img(src,x,y,parent,css){ const i=el('img','a',parent,Object.assign({left:x+'px',top:y+'px'},css||{})); i.src=src; return i; }
function crop(name,parent){ const b=CROPS[name]; return img(A+name+'.png',b[0],b[1],parent); }
function txt(s,x,y,cls,parent,align,color){ const e=el('div','t '+cls,parent); e.textContent=s; e.style.top=y+'px';
  if(align==='r'){ e.style.right=(1920-x)+'px'; e.style.textAlign='right'; } else if(align==='m'){ e.style.left=(x-300)+'px'; e.style.width='600px'; e.style.textAlign='center'; } else e.style.left=x+'px';
  if(color) e.style.color=color; return e; }
function frame(comp,x,y,w,h,parent,state){ const m=MARG[comp.startsWith('button')?'button':comp]; const f=el('div','fr',parent,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
  const lay={}; for(const k of ['glow','fill','border']){ const l=el('div','l '+k,f); l.style.borderWidth=m+'px'; l.style.borderImage=`url(${K}${comp}_${k}.png) ${m} fill / ${m}px stretch`; lay[k]=l; }
  const sh=el('div','l sheen',f); sh.style.webkitMaskBoxImage=`url(${K}${comp}_border.png) ${m} fill / ${m}px stretch`; lay.sheen=el('i','',sh); f.L=lay; return f; }
function bar(x,y,w,h,frac,color,ticks,parent){ const b=el('div','bar',parent,{left:x+'px',top:y+'px',width:w+'px',height:h+'px'});
  b.G=el('div','g',b); b.F=el('div','f',b,{background:color}); const tk=el('div','tk',b);
  tk.style.background=`repeating-linear-gradient(90deg,transparent 0,transparent ${w/ticks-1}px,rgba(0,0,0,.43) ${w/ticks-1}px,rgba(0,0,0,.43) ${w/ticks}px)`;
  gsap.set([b.G,b.F],{scaleX:frac}); return b; }
const fmt=n=>Math.round(n).toLocaleString('en-US');
// deterministic scramble (hash of glyph index + step), unresolved glyphs glow accent
const GL='ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#/<>+';
function scr(e,final,p){ const n=final.length, rev=Math.floor(p*n*1.05), step=Math.floor(p*40); let h='';
  for(let i=0;i<n;i++){ const c=final[i]; if(i<rev||c===' '||c==='·') h+=c; else h+=`<span style="color:${ACC};opacity:.85">${GL[(i*7+step*13+i*step)%GL.length]}</span>`; } e.innerHTML=h; }

let CROPS; const TL = gsap.timeline({paused:true}); window.TL=TL;
window.seekTo = t => TL.seek(t,false);

async function build(){
  CROPS = await (await fetch(A+'crops.json')).json();
  const U = await (await fetch(A+'units.json')).json();
  // ---------------- WORLD ----------------
  const W = layer(); W.id='world';
  const plate = img(A+'plate.jpg',0,0,W);
  const ringsL = layer(W), platesL = layer(W), fxL = layer(W), buildL = layer(W);
  const NS='http://www.w3.org/2000/svg';
  const svg=document.createElementNS(NS,'svg'); svg.setAttribute('width',1920); svg.setAttribute('height',1080); svg.style.position='absolute'; ringsL.appendChild(svg);
  const mk=(t,attrs,p)=>{ const e=document.createElementNS(NS,t); for(const k in attrs) e.setAttribute(k,attrs[k]); (p||svg).appendChild(e); return e; };
  const defs=mk('defs',{}); const flt=mk('filter',{id:'glw',x:'-30%',y:'-60%',width:'160%',height:'220%'},defs); mk('feGaussianBlur',{stdDeviation:4},flt);
  const orbs=U.filter(u=>u.tag==='orb'), enemy=U.find(u=>u.tag==='enemy');
  const rings=[], hoverRings=[], plates=[];
  orbs.forEach((u,i)=>{ const rx=Math.max(26,u.rx), g=mk('g',{}); g.style.transformBox='fill-box'; g.style.transformOrigin='center';
    mk('ellipse',{cx:u.x,cy:u.y,rx,ry:rx*.45,fill:'none',stroke:ACC,'stroke-width':6,opacity:.55,filter:'url(#glw)'},g);
    mk('ellipse',{cx:u.x,cy:u.y,rx,ry:rx*.45,fill:'none',stroke:ACC,'stroke-width':3},g);
    const em=mk('image',{href:A+'kit/emblems/avian_16.png',x:u.x-8,y:u.y+rx*.45-8,width:16,height:16},g);
    rings.push(g); gsap.set(g,{opacity:0});
    const hr=mk('ellipse',{cx:u.x,cy:u.y,rx:rx*1.04,ry:rx*.47,fill:'none',stroke:ACC,'stroke-width':2,'stroke-dasharray':'10 8',opacity:0}); hoverRings.push(hr);
    const p=el('div','a',platesL,{left:(u.x-31)+'px',top:(u.top_y-25)+'px',width:'62px',height:'12px',background:'rgba(0,0,0,.6)'});
    p.hp=bar(1,1,60,6,.9,'var(--hp)',6,p); p.sh=bar(1,8,60,3,.85,'var(--sh)',6,p); gsap.set(p,{opacity:0}); plates.push(p);
  });
  // hostile: dashed reptilian ring + diamond emblem, danger plate
  const erx=Math.max(26,enemy.rx), eg=mk('g',{}); eg.style.transformBox='fill-box'; eg.style.transformOrigin='center';
  mk('ellipse',{cx:enemy.x,cy:enemy.y,rx:erx,ry:erx*.45,fill:'none',stroke:'#c6ff00','stroke-width':3,'stroke-dasharray':'9 6'},eg);
  mk('image',{href:A+'kit/emblems/reptilian_16.png',x:enemy.x-8,y:enemy.y+erx*.45-8,width:16,height:16},eg);
  const ep=el('div','a',platesL,{left:(enemy.x-31)+'px',top:(enemy.top_y-21)+'px',width:'62px',height:'8px',background:'rgba(0,0,0,.6)'}); ep.hp=bar(1,1,60,6,.55,'var(--danger)',6,ep);
  // hit FX on orb #1 (index 1 = 1141,618)
  const tgt=orbs[1], hx=tgt.x, hy=tgt.y-22;
  const rim=el('div','a add',fxL,{left:(tgt.x-tgt.rx*1.05)+'px',top:(tgt.top_y-8)+'px',width:(tgt.rx*2.1)+'px',height:(tgt.y-tgt.top_y+tgt.rx*.5+8)+'px',borderRadius:'50%',
    background:`radial-gradient(ellipse at 50% 55%,transparent 38%,rgba(47,184,255,.75) 58%,transparent 72%)`,opacity:0});
  const beams=[0,1,2].map(i=>{ const dx=hx-enemy.x+(i-1)*6, dy=hy-(enemy.y-20), len=Math.hypot(dx,dy), ang=Math.atan2(dy,dx)*180/Math.PI;
    return el('div','a add',fxL,{left:enemy.x+'px',top:(enemy.y-20)+'px',width:len+'px',height:'3px',transformOrigin:'0 50%',transform:`rotate(${ang}deg)`,
      background:'linear-gradient(90deg,rgba(198,255,0,0),rgba(198,255,0,.9) 70%,#f4ffd0)',boxShadow:'0 0 10px #c6ff00',opacity:0}); });
  const flash=el('div','a add',fxL,{left:(hx-40)+'px',top:(hy-40)+'px',width:'80px',height:'80px',borderRadius:'50%',background:'radial-gradient(circle,#fff 0,rgba(198,255,0,.8) 25%,transparent 65%)',opacity:0});
  const sparkSets=[0,1,2].map(k=>Array.from({length:9},(_,i)=>{ const s=el('div','spark add',fxL,{left:hx+'px',top:hy+'px',opacity:0}); s.ang=(i*40+k*17)%360-180; s.d=26+((i*37+k*11)%5)*9; return s; }));
  // build ghost + placed building
  const SITE={x:820,y:655};
  const ghost=el('div','a',buildL,{left:'0px',top:'0px',width:'0px',height:'0px',opacity:0});
  const grid=el('div','a',ghost,{left:'-80px',top:'-80px',width:'160px',height:'160px',transform:'perspective(700px) rotateX(58deg)',display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:'3px'});
  const cells=Array.from({length:16},()=>el('div','',grid,{background:'rgba(99,227,138,.4)',boxShadow:'inset 0 0 0 1px rgba(160,255,190,.6)'}));
  const redCells=el('div','a',ghost,{left:'-80px',top:'-80px',width:'160px',height:'160px',transform:'perspective(700px) rotateX(58deg)',display:'grid',gridTemplateColumns:'repeat(4,1fr)',gap:'3px',opacity:0});
  for(let i=0;i<16;i++) el('div','',redCells,{background:'rgba(255,77,94,.4)',boxShadow:'inset 0 0 0 1px rgba(255,150,160,.6)'});
  const gimg=img(A+'kit/icons/05_avian_turret_v2.png',-62,-112,ghost,{width:'124px',height:'124px',opacity:.55,filter:'drop-shadow(0 0 6px #2fb8ff) saturate(.6) brightness(1.3)'});
  const placed=el('div','a',buildL,{left:(SITE.x-70)+'px',top:(SITE.y-132)+'px',width:'140px',height:'146px',overflow:'hidden'});
  const pshadow=el('div','a',buildL,{left:(SITE.x-52)+'px',top:(SITE.y-6)+'px',width:'104px',height:'30px',borderRadius:'50%',background:'radial-gradient(ellipse,rgba(0,0,0,.55),transparent 70%)',opacity:0});
  buildL.insertBefore(pshadow,placed);
  const pimg=img(A+'kit/icons/05_avian_turret_v2.png',2,14,placed,{width:'136px',height:'136px'}); gsap.set(pimg,{y:170});
  const dust=el('div','a',buildL,{left:(SITE.x-90)+'px',top:(SITE.y-12)+'px',width:'180px',height:'60px',borderRadius:'50%',border:'6px solid rgba(190,170,140,.55)',filter:'blur(3px)',opacity:0});
  const pring=el('div','a add',buildL,{left:(SITE.x-80)+'px',top:(SITE.y-6)+'px',width:'160px',height:'48px',borderRadius:'50%',border:'2px solid '+ACC,boxShadow:'0 0 14px '+ACC,opacity:0});
  const harvestFloat=txt('+250',1390,540,'rajb',W,null,ACC); harvestFloat.style.fontSize='26px'; gsap.set(harvestFloat,{opacity:0});
  const marquee=el('div','a',W,{left:'925px',top:'560px',width:'0px',height:'0px',border:'1px solid rgba(47,184,255,.9)',background:'rgba(47,184,255,.08)',boxShadow:'0 0 8px rgba(47,184,255,.4)',opacity:0});
  el('div','L vign',S);

  // ---------------- HUD ----------------
  const H = layer(); H.id='hud';
  const G = n=>{ const g=layer(H); g.id='g_'+n; return g; };
  // crest
  const gCrest=G('crest'); const fCrest=frame('panel',18,14,330,86,gCrest);
  const emb=img(A+'kit/emblems/avian_64.png',34,29,gCrest,{width:'56px',height:'56px'});
  const crestT=txt('BLUE AVIANS',104,33,'orb',gCrest,null,ACC); crestT.style.fontSize='21px';
  const crestS=txt('Crystal Choir  ·  Colony Age',104,63,'raj',gCrest,null,'var(--dim)'); crestS.style.fontSize='16px';
  const crestS2=txt('Crystal Choir  ·  Interstellar Age',104,63,'raj',gCrest,null,'var(--dim)'); crestS2.style.fontSize='16px'; gsap.set(crestS2,{opacity:0});
  // age strip
  const gAge=G('age'); const fAge=frame('resource_bar',730,14,460,64,gAge);
  const clock=txt('14:32',760,25,'raj',gAge,null,'var(--dim)'); clock.style.fontSize='18px';
  const ageL=txt('COLONY  ·  II',960,26,'orb',gAge,'m',ACC); ageL.style.fontSize='14px';
  const ageL2=txt('INTERSTELLAR  ·  III',960,26,'orb',gAge,'m',ACC); ageL2.style.fontSize='14px'; gsap.set(ageL2,{opacity:0});
  const nextT=txt('NEXT 62%',1160,26,'raj',gAge,'r','var(--dim)'); nextT.style.fontSize='16px';
  const segs=[0,1,2,3].map(i=>{ const s=el('div','a',gAge,{left:(760+i*102)+'px',top:'52px',width:'96px',height:'9px',background:'rgba(255,255,255,.12)'});
    s.f=el('div','a',s,{inset:'0',background:ACC,transformOrigin:'0 50%'}); gsap.set(s.f,{scaleX:i<2?1:i===2?.62:0,opacity:i===2?.55:1}); return s; });
  const gWon=G('wonder'); crop('t_wonder',gWon);
  // resources
  const gRes=G('res'); const fRes=frame('resource_bar',1322,14,580,64,gRes);
  const resV=[['12450',1350],['168 / 180',1530],['46 / 120',1710]].map(([v,x])=>{ const e=txt(v,x,21,'rajb',gRes,null,'var(--ink)'); e.style.fontSize='22px'; return e; });
  ['t_res_lab0','t_res_lab1','t_res_lab2'].forEach(n=>crop(n,gRes));
  const delta=txt('',1440,22,'rajb',gRes,null,ACC); delta.style.fontSize='20px'; gsap.set(delta,{opacity:0});
  // alerts (slot 0 reserved for the attack alert)
  const gA2=G('alert2'); frame('tooltip',18,182,360,58,gA2); crop('t_alert2',gA2);
  const gA3=G('alert3'); frame('tooltip',18,246,360,58,gA3); crop('t_alert3',gA3);
  const gAtk=G('alertAtk'); const fAtk=frame('tooltip',18,118,360,58,gAtk);
  const stripe=el('div','a',gAtk,{left:'26px',top:'128px',width:'3px',height:'38px',background:'var(--danger)',boxShadow:'0 0 8px var(--danger)'});
  const at1=txt('Squad under attack',40,127,'raj',gAtk,null,'var(--ink)'); at1.style.fontSize='18px';
  const at2=txt('Orb Gliders  ·  Reptilian raider, north ridge',40,150,'raj',gAtk,null,'var(--dim)'); at2.style.fontSize='15px';
  const at3=txt('SPC',362,139,'raj',gAtk,'r',ACC); at3.style.fontSize='15px';
  const atkGlow=el('div','a add',gAtk,{left:'18px',top:'118px',width:'360px',height:'58px',background:'linear-gradient(90deg,rgba(255,77,94,.35),transparent 60%)',opacity:0});
  // minimap
  const gMini=G('minimap'); const fMini=frame('minimap_frame',14,748,318,318,gMini);
  const mapImg=crop('minimap_map',gMini); gMini.insertBefore(mapImg,fMini);
  const scan=el('div','a add',gMini,{left:'34px',top:'768px',width:'278px',height:'278px',background:'repeating-linear-gradient(0deg,rgba(47,184,255,.05) 0 1px,transparent 1px 3px)'});
  const scanBar=el('div','a add',gMini,{left:'34px',top:'768px',width:'278px',height:'40px',background:'linear-gradient(180deg,transparent,rgba(47,184,255,.35),transparent)',opacity:0});
  const PX=223, PY=826;
  const pings=[0,1,2].map(()=>el('div','a add',gMini,{left:(PX-14)+'px',top:(PY-14)+'px',width:'28px',height:'28px',borderRadius:'50%',border:'2px solid var(--danger)',boxShadow:'0 0 8px var(--danger)',opacity:0}));
  const pingDot=img(A+'kit/emblems/reptilian_16.png',PX-8,PY-8,gMini,{opacity:0});
  const gSide=G('side'); crop('side_btns',gSide);
  const gGroups=G('groups'); crop('t_groups',gGroups);
  const grpHi=el('div','a add',gGroups,{left:'400px',top:'768px',width:'70px',height:'40px',boxShadow:'inset 0 0 0 1px '+ACC+', 0 0 12px '+ACC,opacity:0});
  // selection panel
  const gSel=G('select'); const fSel=frame('panel',392,816,800,250,gSel);
  const noSel=txt('NO SELECTION',792,930,'raj',gSel,'m','rgba(159,176,191,.6)'); noSel.style.fontSize='18px'; noSel.style.letterSpacing='.2em';
  const porWrap=layer(gSel);
  const porA=img(A+'kit/emblems/avian_white_64.png',412+16+45,836+16+45,porWrap,{width:'64px',height:'64px',opacity:.18});
  const porB=img(A+'kit/portraits/01_avian_orbship_v2.png',428,852,porWrap,{width:'154px',height:'154px',opacity:0});
  const fPor=frame('portrait_frame',412,836,186,186,porWrap);
  const selC=layer(gSel); gsap.set(selC,{opacity:0});
  const sTitle=crop('t_sel_title',selC);
  const hpBar=bar(614,896,210,12,.9,'var(--hp)',10,selC); const hpTxt=txt('450/500 HP',832,893,'raj',selC,null,'var(--ink)'); hpTxt.style.fontSize='16px';
  const shBar=bar(614,916,210,8,.55,'var(--sh)',10,selC); const shTxt=txt('110/200 shield',832,912,'raj',selC,null,'var(--dim)'); shTxt.style.fontSize='15px';
  const sStats=crop('t_sel_stats',selC);
  const prodL=layer(selC); crop('prod_icons',prodL); crop('t_prod',prodL);
  const selParts=[sTitle,hpBar,hpTxt,shBar,shTxt,sStats,prodL];
  // command card
  const gCmd=G('cmd'); const fCmd=frame('command_card',1476,724,430,342,gCmd);
  crop('cmd_tabs_bg',gCmd); crop('t_cmd_tabs',gCmd);
  const footA=txt('Select units to see orders',1504,1033,'raj',gCmd,null,'var(--dim)'); footA.style.fontSize='15px';
  const footB=txt('Prism Spire placement  ·  choose a site',1504,1033,'raj',gCmd,null,'var(--dim)'); footB.style.fontSize='15px';
  const footC=txt('Blocked  ·  crystal field',1504,1033,'raj',gCmd,null,'var(--danger)'); footC.style.fontSize='15px';
  const footD=txt('Prism Spire placement  ·  valid site',1504,1033,'raj',gCmd,null,'var(--hp)'); footD.style.fontSize='15px';
  gsap.set([footB,footC,footD],{opacity:0});
  const grid5=[[['05_avian_turret_v2','A','$150'],['06_avian_wall','S','$40'],['05b_avian_gate','D','$90'],['L1_planetfall_drop_beacon','F','$200'],['L2_colony_dome_hub','G','$450']],
    [['01_avian_orbship_v2','Z','$250'],['L3_interstellar_orbital_spire','X','$900'],['L4_galactic_dominion_wonder_citadel','C','$3k'],[null,'V',''],[null,'B','']],
    [['g:move','M',''],['g:stop','S',''],['g:hold','H',''],['g:patrol','P',''],['g:attack','A','']]];
  const GLY={move:'<path d="M10 34 L32 12" stroke-width="3.2"/><path d="M34 10 L22 13 L31 22 Z" fill="currentColor"/>',stop:'<rect x="13" y="13" width="18" height="18" stroke-width="3.2"/>',
    hold:'<path d="M22 9 L33 14 L31 27 L22 35 L13 27 L11 14 Z" stroke-width="3.2"/>',patrol:'<path d="M12 18 A11 11 0 0 1 32 18" stroke-width="3.2"/><path d="M32 26 A11 11 0 0 1 12 26" stroke-width="3.2"/><path d="M34 18 L29 23 L37 24 Z" fill="currentColor"/>',
    attack:'<circle cx="22" cy="22" r="10" stroke-width="3.2"/><path d="M22 6 V16 M22 28 V38 M6 22 H16 M28 22 H38" stroke-width="3.2"/>'};
  const disabledSet=new Set(['1,2','1,3','1,4']); const btns=[];
  const btnL=layer(gCmd);
  grid5.forEach((row,r)=>row.forEach(([ic,hk,cost],c)=>{ const x=1504+c*76, y=794+r*76; const b=el('div','btn',btnL,{left:x+'px',top:y+'px'});
    const st=disabledSet.has(r+','+c)?'disabled':(r===2&&c===4?'selected':'normal');
    b.n=frame('button_'+st,0,0,70,70,b); b.h=frame('button_hover',0,0,70,70,b); b.p=frame('button_pressed',0,0,70,70,b); gsap.set([b.h,b.p],{opacity:0});
    if(ic&&ic.startsWith('g:')){ b.insertAdjacentHTML('beforeend',`<svg class="ic" viewBox="0 0 44 44" fill="none" stroke="currentColor" style="color:#E9F2F8">${GLY[ic.slice(2)]}</svg>`); }
    else if(ic){ const i=img(A+'kit/icons/'+ic+'.png',5,5,b,{width:'60px',height:'60px'}); i.className='ic'; if(st==='disabled') i.style.opacity=.35; }
    b.cd=el('div','cd',b,{opacity:0}); b.cdFlash=el('div','cd add',b,{background:'rgba(47,184,255,.8)',opacity:0});
    const hkT=txt(hk,6,3,'raj',b,null,ACC); hkT.style.fontSize='15px';
    if(cost){ const ct=txt(cost,65,49,'raj',b,'r','var(--ink)'); ct.style.right='5px'; ct.style.fontSize='15px'; }
    b.r=r; b.c=c; btns.push(b); }));
  // tooltip
  const gTip=G('tip'); frame('tooltip',1124,770,340,190,gTip); crop('t_tip',gTip); gsap.set(gTip,{opacity:0});
  // age banner
  const gBan=layer(); gBan.id='banner';
  const band=el('div','a',gBan,{left:'0',top:'362px',width:'1920px',height:'184px',background:'linear-gradient(180deg,rgba(4,10,18,0) 0%,rgba(4,10,18,.82) 22%,rgba(6,16,28,.9) 50%,rgba(4,10,18,.82) 78%,rgba(4,10,18,0) 100%)'});
  const lnT=el('div','a add',gBan,{left:'0',top:'392px',width:'1920px',height:'2px',background:'linear-gradient(90deg,transparent,#2fb8ff 30%,#bfeaff 50%,#2fb8ff 70%,transparent)',boxShadow:'0 0 12px #2fb8ff'});
  const lnB=el('div','a add',gBan,{left:'0',top:'512px',width:'1920px',height:'2px',background:'linear-gradient(90deg,transparent,#2fb8ff 30%,#bfeaff 50%,#2fb8ff 70%,transparent)',boxShadow:'0 0 12px #2fb8ff'});
  const banEm=img(A+'kit/emblems/avian_64.png',928,316,gBan,{width:'64px',height:'64px',filter:'drop-shadow(0 0 10px #2fb8ff)'});
  const banKick=txt('AGE  III  REACHED',960,408,'rajb',gBan,'m',ACC); banKick.style.fontSize='18px'; banKick.style.letterSpacing='.35em';
  const banT=txt('INTERSTELLAR AGE',960,424,'orb',gBan,'m','#F2FAFF'); Object.assign(banT.style,{fontSize:'52px',fontWeight:'800',letterSpacing:'.4em',textShadow:'0 0 18px rgba(47,184,255,.85),0 0 2px #fff'});
  const banS=txt('Orbital Spire unlocked   ·   Prism Lances Mk II   ·   +1 supply tier',960,486,'raj',gBan,'m','var(--dim)'); banS.style.fontSize='18px';
  const banSweep=el('div','a add',gBan,{left:'-400px',top:'394px',width:'380px',height:'118px',background:'linear-gradient(100deg,transparent,rgba(190,235,255,.22),transparent)'});
  const banFlash=el('div','L add',gBan,{background:'radial-gradient(ellipse at 50% 45%,rgba(47,184,255,.22),transparent 60%)',opacity:0});
  gsap.set(gBan,{opacity:0});
  // CRT boot line + cursor + fade
  const crt=el('div','a add',S,{left:'0',top:'539px',width:'1920px',height:'2px',background:'#bfeaff',boxShadow:'0 0 20px #2fb8ff',opacity:0});
  const cur=el('div','',S); cur.id='cursor'; cur.innerHTML='<svg width="30" height="30" viewBox="0 0 30 30"><path d="M3 2 L3 24 L9 18.5 L13 27 L17 25.2 L13 17 L21 17 Z" fill="#eef8ff" stroke="#06121c" stroke-width="1.6" stroke-linejoin="round"/><path d="M5 6 L5 19" stroke="#2fb8ff" stroke-width="1.4"/></svg>';
  const clickRing=el('div','a add',S,{width:'34px',height:'34px',borderRadius:'50%',border:'2px solid #2fb8ff',opacity:0});
  const black=el('div','L',S,{background:'#000'});

  // ================= TIMELINE =================
  const tl=TL; const _ft=tl.fromTo.bind(tl); tl.fromTo=(t,a,b,pos)=>_ft(t,a,(typeof pos==='number'&&pos>=1.9&&b.immediateRender===undefined)?Object.assign({immediateRender:false},b):b,pos);
  const O='hudOut', I='hudIn', SN='hudSnap';
  const cursorTo=(x,y,t,d)=>tl.to(cur,{x:x-3,y:y-2,duration:d,ease:'power3.inOut'},t);
  const click=(x,y,t)=>{ tl.set(clickRing,{x:x-17,y:y-17,scale:.4,opacity:1},t).to(clickRing,{scale:1.3,opacity:0,duration:.32,ease:O},t); };
  gsap.set(cur,{x:880,y:470,opacity:0}); gsap.set(crestT,{opacity:0}); gsap.set([btnL,harvestFloat,delta,...pings,pingDot,clickRing,atkGlow],{opacity:0});
  // 0.0 plate + camera settle
  tl.to(black,{opacity:0,duration:.5,ease:'power1.out'},0);
  tl.fromTo(W,{scale:1.045,transformOrigin:'50% 45%'},{scale:1,duration:2.2,ease:O},0);
  tl.fromTo(plate,{filter:'brightness(.35) saturate(.6)'},{filter:'brightness(1) saturate(1)',duration:1.4,ease:O},0);
  // 0.2 CRT line
  tl.fromTo(crt,{opacity:0,scaleX:0},{opacity:1,scaleX:1,duration:.2,ease:O},.2).to(crt,{scaleY:40,opacity:0,duration:.22,ease:I},.42);
  // 0.35 HUD frames boot (7 groups, 40 ms stagger)
  const boot=[[gCrest,fCrest,-12,0],[gAge,fAge,-12,0],[gRes,fRes,-12,0],[gMini,fMini,12,0],[gSel,fSel,12,0],[gCmd,fCmd,12,0]];
  const rest=[gWon,gA2,gA3,gSide,gGroups,gAtk];
  gsap.set([...boot.map(b=>b[0]),...rest],{opacity:0});
  boot.forEach(([g,f,dy],i)=>{ const t=.38+i*T.stag; const b=f.getBoundingClientRect?null:null;
    tl.fromTo(g,{opacity:0,y:dy,scale:.97,transformOrigin:origin(f)},{opacity:1,y:0,scale:1,duration:T.base,ease:O},t);
    tl.fromTo(f.L.border,{clipPath:'inset(0 100% 0 0)'},{clipPath:'inset(0 0% 0 0)',duration:T.base+.1,ease:O},t);
    tl.fromTo(f.L.fill,{opacity:0},{opacity:1,duration:T.fast,ease:O},t+.08);
    tl.fromTo(f.L.glow,{opacity:0,filter:'brightness(2.2)'},{opacity:1,filter:'brightness(1)',duration:T.slow+.2,ease:O},t+.05);
    tl.fromTo(f.L.sheen,{left:'-40%'},{left:'110%',duration:.7,ease:'power2.inOut'},1.25+i*.07);
  });
  function origin(f){ const x=parseFloat(f.style.left)+parseFloat(f.style.width)/2, y=parseFloat(f.style.top)+parseFloat(f.style.height)/2; return x+'px '+y+'px'; }
  // content decode
  tl.fromTo(emb,{scale:.4,opacity:0,transformOrigin:'50% 50%'},{scale:1,opacity:1,duration:T.base,ease:SN},.62);
  const pc={p:0}; tl.to(pc,{p:1,duration:.65,ease:'none',onUpdate:()=>scr(crestT,'BLUE AVIANS',pc.p)},.66); tl.set(crestT,{opacity:1},.66);
  tl.fromTo([crestS,clock,ageL,nextT],{opacity:0,y:4},{opacity:1,y:0,duration:T.fast,ease:O,stagger:T.stag},.8);
  const pa={p:0}; tl.to(pa,{p:1,duration:.5,ease:'none',onUpdate:()=>scr(ageL,'COLONY  ·  II',pa.p)},.8);
  segs.forEach((s,i)=>tl.fromTo(s,{opacity:0,scaleX:.2,transformOrigin:'0 50%'},{opacity:1,scaleX:1,duration:T.base,ease:O},.85+i*T.stag));
  const rc={a:0,b:0,c:0}; tl.to(rc,{a:12450,b:168,c:46,duration:.9,ease:O,onUpdate:()=>{ resV[0].textContent=fmt(rc.a); resV[1].textContent=Math.round(rc.b)+' / 180'; resV[2].textContent=Math.round(rc.c)+' / 120'; }},.78);
  resV.forEach(e=>e.textContent='0');
  [gA2,gA3].forEach((g,i)=>tl.fromTo(g,{opacity:0,x:24},{opacity:1,x:0,duration:T.base,ease:SN},1.0+i*T.stag));
  tl.fromTo(mapImg,{clipPath:'circle(0% at 50% 50%)'},{clipPath:'circle(75% at 50% 50%)',duration:T.slow,ease:O},.95);
  tl.fromTo(scanBar,{y:-40,opacity:1},{y:278,opacity:0,duration:.7,ease:'power1.inOut'},1.0);
  tl.fromTo(gSide,{opacity:0,x:-8},{opacity:1,x:0,duration:T.base,ease:O},1.05);
  tl.fromTo(gGroups,{opacity:0,y:8},{opacity:1,y:0,duration:T.base,ease:O},1.1);
  tl.fromTo(gWon,{opacity:0},{opacity:1,duration:T.fast,ease:O},1.3);
  tl.to(gWon,{opacity:.55,duration:1,ease:'sine.inOut',yoyo:true,repeat:15},1.6);
  tl.fromTo(noSel,{opacity:0},{opacity:1,duration:T.fast},1.0);
  tl.set(gAtk,{opacity:0},0);
  // 2.0 cursor in, hover an orb (dashed hover ring 50%)
  tl.to(cur,{opacity:1,duration:T.fast},2.0); cursorTo(990,650,2.1,.45);
  tl.to(hoverRings[0],{opacity:.5,duration:T.micro},2.55).to(hoverRings[0],{opacity:0,duration:.1},3.0);
  // 2.9 marquee drag
  cursorTo(925,560,2.75,.25); click(925,560,3.0);
  tl.set(marquee,{opacity:1},3.02);
  tl.to(marquee,{width:290,height:300,duration:.55,ease:'power2.inOut'},3.02); cursorTo(1215,860,3.02,.55);
  tl.to(marquee,{opacity:0,duration:.14,ease:I},3.6);
  // 3.6 selection: rings snap 1.25 -> 1.0, plates in, breathe
  rings.forEach((g,i)=>{ const t=3.6+i*T.stag; tl.fromTo(g,{opacity:0,scale:1.25,transformOrigin:'50% 50%'},{opacity:1,scale:1,duration:.18,ease:O},t);
    tl.to(g,{opacity:.7,duration:1,ease:'sine.inOut',yoyo:true,repeat:13},t+.4); });
  plates.forEach((p,i)=>tl.fromTo(p,{opacity:0,y:4},{opacity:1,y:0,duration:T.fast,ease:O},3.64+i*T.stag));
  tl.to(noSel,{opacity:0,duration:.09,ease:I},3.6);
  tl.to(porA,{opacity:0,duration:T.micro,ease:'none'},3.62).to(porB,{opacity:1,duration:T.micro,ease:'none'},3.62);
  tl.fromTo(fPor.L.glow,{filter:'brightness(2.5)'},{filter:'brightness(1)',duration:T.slow,ease:O},3.62);
  tl.set(selC,{opacity:1},3.62);
  selParts.forEach((p,i)=>tl.fromTo(p,{opacity:0,y:12},{opacity:1,y:0,duration:T.base,ease:O},3.64+i*T.stag));
  tl.fromTo(hpBar.F,{scaleX:0},{scaleX:.9,duration:T.slow,ease:O},3.72); tl.fromTo(shBar.F,{scaleX:0},{scaleX:.55,duration:T.slow,ease:O},3.76);
  tl.fromTo(grpHi,{opacity:0},{opacity:1,duration:T.micro},3.62).to(grpHi,{opacity:.5,duration:.6,ease:O},3.8);
  // command card: content slides up 12 px, buttons stagger 40 ms along the diagonal (max 7 steps)
  tl.fromTo(btnL,{y:12,opacity:0},{y:0,opacity:1,duration:T.base,ease:O},3.66);
  btns.forEach(b=>tl.fromTo(b,{opacity:0,y:10,scale:.92,transformOrigin:'50% 50%'},{opacity:1,y:0,scale:1,duration:T.base,ease:O},3.68+(b.r+b.c)*T.stag));
  tl.to(footA,{opacity:0,duration:.1},3.66);
  tl.fromTo(fCmd.L.sheen,{left:'-40%'},{left:'110%',duration:.6,ease:'power2.inOut'},3.75);
  // 4.6 cursor to button A, hover (brighten 8%, lift 1 px), tooltip after 250 ms
  const bA=btns[0]; cursorTo(1546,836,4.4,.7);
  tl.to(bA,{y:-1,filter:'brightness(1.08)',duration:T.micro,ease:O},5.1).to(bA.h,{opacity:1,duration:T.micro,ease:O},5.1).to(bA.n,{opacity:0,duration:T.micro},5.1);
  tl.fromTo(gTip,{opacity:0,y:4},{opacity:1,y:0,duration:T.fast,ease:O},5.35);
  tl.to(footB,{opacity:1,duration:T.fast},5.35);
  // 6.5 press 0.96 / 80 ms
  tl.to(bA,{scale:.96,duration:.08,ease:O},6.5).to(bA.p,{opacity:1,duration:.08},6.5).to(bA,{scale:1,duration:T.micro,ease:SN},6.6).to(bA.p,{opacity:0,duration:T.micro},6.6);
  click(1546,836,6.5);
  tl.to(gTip,{opacity:0,y:4,duration:.14,ease:I},6.65);
  tl.to(bA,{y:0,filter:'brightness(1)',duration:T.micro},6.75).to(bA.h,{opacity:0,duration:T.micro},6.75).to(bA.n,{opacity:1,duration:T.micro},6.75);
  // 6.8 build ghost follows the cursor: red over crystals, green on open ground
  const gp={x:1546,y:836}; const moveGhost=()=>gsap.set(ghost,{x:gp.x,y:gp.y});
  tl.set(ghost,{opacity:0},6.7); tl.to(gp,{x:1335,y:585,duration:.75,ease:'power3.inOut',onUpdate:moveGhost},6.8); cursorTo(1335,585,6.8,.75);
  tl.to(ghost,{opacity:1,duration:T.fast,ease:O},6.95).to(redCells,{opacity:1,duration:.08},7.0).to(grid,{opacity:0,duration:.08},7.0);
  tl.to(footB,{opacity:0,duration:.1},7.3).to(footC,{opacity:1,duration:.1},7.3);
  tl.fromTo(footC,{x:0},{x:4,duration:.04,repeat:5,yoyo:true,ease:'none'},7.35);
  tl.to(gp,{x:SITE.x,y:SITE.y,duration:.8,ease:'power3.inOut',onUpdate:moveGhost},7.9); cursorTo(SITE.x,SITE.y,7.9,.8);
  tl.to(redCells,{opacity:0,duration:.08},8.2).to(grid,{opacity:1,duration:.08},8.2);
  tl.to(footC,{opacity:0,duration:.1},8.2).to(footD,{opacity:1,duration:.1},8.2);
  cells.forEach((c,i)=>tl.fromTo(c,{opacity:.4},{opacity:1,duration:.12,ease:O},8.22+((i%4)+Math.floor(i/4))*.02));
  // 8.9 place: rise from below ground over 300 ms + dust ring, credits -150
  click(SITE.x,SITE.y,8.9);
  tl.to(ghost,{opacity:0,duration:.14,ease:I},8.92);
  tl.to(pimg,{y:0,duration:.3,ease:O},8.92).fromTo(pshadow,{opacity:0,scale:.6},{opacity:1,scale:1,duration:.3,ease:O},8.92);
  tl.fromTo(dust,{opacity:.9,scale:.45},{opacity:0,scale:1.5,duration:.6,ease:O},9.05);
  tl.fromTo(pring,{opacity:1,scale:.6},{opacity:0,scale:1.25,duration:.5,ease:O},9.0);
  tl.fromTo(pimg,{filter:'brightness(2.2)'},{filter:'brightness(1)',duration:.5,ease:O},9.0);
  const cr={v:12450}; const crUpd=()=>resV[0].textContent=fmt(cr.v);
  tl.to(cr,{v:12300,duration:.4,ease:O,onUpdate:crUpd},9.0);
  tl.set(delta,{textContent:'-150',color:'#FF4D5E'},9.0).fromTo(delta,{opacity:1,y:0},{opacity:0,y:-18,duration:.6,ease:O},9.0);
  tl.to(footD,{opacity:0,duration:.15},9.4).to(footA,{opacity:0},9.4);
  // build cooldown radial sweep on button A + ready flash
  const cd={a:0}; tl.set(bA.cd,{opacity:1},9.0);
  tl.to(cd,{a:360,duration:2.2,ease:'none',onUpdate:()=>bA.cd.style.background=`conic-gradient(transparent 0deg ${cd.a}deg,rgba(2,8,14,.68) ${cd.a}deg 360deg)`},9.0);
  tl.set(bA.cd,{opacity:0},11.2).fromTo(bA.cdFlash,{opacity:.9},{opacity:0,duration:.2,ease:O},11.2);
  // 9.8 harvest +250
  tl.fromTo(harvestFloat,{opacity:0,y:10},{opacity:1,y:0,duration:T.fast,ease:O},9.8).to(harvestFloat,{opacity:0,y:-24,duration:.6,ease:I},10.25);
  tl.to(cr,{v:12550,duration:.4,ease:O,onUpdate:crUpd},10.05);
  tl.set(delta,{textContent:'+250',color:ACC},10.05).fromTo(delta,{opacity:1,y:0},{opacity:0,y:-18,duration:.6,ease:O},10.05);
  tl.fromTo(fRes.L.glow,{filter:'brightness(2)'},{filter:'brightness(1)',duration:T.slow,ease:O},10.05);
  // 10.8 under attack: beams, rim pulse, sparks, ghost drain; alert + minimap ping x3
  cursorTo(1250,420,9.6,1.0);
  tl.fromTo(eg,{scale:1,transformOrigin:'50% 50%'},{scale:1.08,duration:.12,yoyo:true,repeat:1,ease:O},10.75);
  const hp={v:450}; let shot=0;
  [10.9,11.35,11.8].forEach((t,k)=>{ const b=beams[k];
    tl.fromTo(b,{opacity:0,scaleX:.2},{opacity:1,scaleX:1,duration:.06,ease:O},t).to(b,{opacity:0,duration:.12,ease:I},t+.08);
    tl.fromTo(flash,{opacity:0,scale:.5},{opacity:1,scale:1,duration:.05},t+.06).to(flash,{opacity:0,duration:.15,ease:I},t+.11);
    tl.fromTo(rim,{opacity:0},{opacity:1,duration:.06,ease:O},t+.06).to(rim,{opacity:0,duration:.06,ease:I},t+.12);
    sparkSets[k].forEach(s=>{ const r=s.ang*Math.PI/180; tl.fromTo(s,{opacity:1,x:0,y:0,rotation:s.ang,scaleX:1},{opacity:0,x:Math.cos(r)*s.d,y:Math.sin(r)*s.d*.7+8,scaleX:.3,duration:.38,ease:'power2.out'},t+.06); });
    const f0=[.9,.78,.66][k], f1=[.78,.66,.55][k];
    tl.set([plates[1].hp.F],{scaleX:f1},t+.06); tl.to(plates[1].hp.G,{scaleX:f1,duration:.4,ease:O},t+.21);
    const h0=[450,390,330][k], h1=[390,330,275][k];
    tl.set(hpBar.F,{scaleX:h1/500},t+.06); tl.to(hpBar.G,{scaleX:h1/500,duration:.4,ease:O},t+.21);
    tl.to(hp,{v:h1,duration:.12,ease:O,onUpdate:()=>hpTxt.textContent=Math.round(hp.v)+'/500 HP'},t+.06);
    tl.fromTo(hpTxt,{color:'#FF4D5E'},{color:'#E9F2F8',duration:.4},t+.06);
  });
  tl.fromTo(gAtk,{opacity:0,x:24},{opacity:1,x:0,duration:T.base,ease:SN},10.95);
  tl.fromTo(atkGlow,{opacity:1},{opacity:0,duration:.6,ease:O},10.95);
  tl.to(stripe,{opacity:.35,duration:.25,yoyo:true,repeat:5,ease:'sine.inOut'},11.3);
  tl.fromTo(fAtk.L.sheen,{left:'-40%'},{left:'110%',duration:.5,ease:'power2.inOut'},11.05);
  tl.fromTo(pingDot,{opacity:0,scale:2},{opacity:1,scale:1,duration:T.fast,ease:SN},10.95);
  pings.forEach((p,i)=>tl.fromTo(p,{opacity:1,scale:1},{opacity:0,scale:2.5,duration:.8,ease:O},10.95+i*.8));
  tl.to(pingDot,{opacity:0,duration:.3},13.6);
  tl.to(gAtk,{opacity:0,x:-12,duration:T.base*.7,ease:I},13.8);
  // 14.2 age-up banner: slide in, tracking 0.4em -> 0.08em over 600 ms, hold 1.8 s, wipe out
  tl.set(gBan,{opacity:1},14.2);
  tl.fromTo(band,{opacity:0,x:-80},{opacity:1,x:0,duration:T.base,ease:O},14.2);
  tl.fromTo([lnT,lnB],{scaleX:0,transformOrigin:'50% 50%'},{scaleX:1,duration:T.slow,ease:O},14.22);
  tl.fromTo(banFlash,{opacity:0},{opacity:1,duration:.12},14.25).to(banFlash,{opacity:0,duration:.8,ease:O},14.37);
  tl.fromTo(banEm,{opacity:0,scale:.3,rotation:-90,transformOrigin:'50% 50%'},{opacity:1,scale:1,rotation:0,duration:T.slow,ease:O},14.25);
  tl.fromTo(banKick,{opacity:0,y:6},{opacity:1,y:0,duration:T.fast,ease:O},14.3);
  tl.fromTo(banT,{opacity:0,letterSpacing:'.4em'},{opacity:1,letterSpacing:'.08em',duration:T.slow,ease:O},14.3);
  tl.fromTo(banS,{opacity:0,y:6},{opacity:1,y:0,duration:T.base,ease:O},14.6);
  tl.fromTo(banSweep,{x:0},{x:2700,duration:1.1,ease:'power2.inOut'},14.7);
  // hud reacts: age strip relabel + segment 3 fills, crest subtitle swap
  tl.to(ageL,{opacity:0,duration:.1},14.6); tl.set(ageL2,{opacity:1},14.62);
  const pa2={p:0}; tl.to(pa2,{p:1,duration:.5,ease:'none',onUpdate:()=>scr(ageL2,'INTERSTELLAR  ·  III',pa2.p)},14.62);
  tl.to(segs[2].f,{scaleX:1,opacity:1,duration:T.slow,ease:O},14.7);
  tl.set(nextT,{textContent:'NEXT 0%'},14.7);
  tl.fromTo(fAge.L.glow,{filter:'brightness(2.4)'},{filter:'brightness(1)',duration:T.slow,ease:O},14.7);
  tl.to(crestS,{opacity:0,duration:T.micro},14.75).to(crestS2,{opacity:1,duration:T.micro},14.8);
  tl.fromTo(fCrest.L.sheen,{left:'-40%'},{left:'110%',duration:.6,ease:'power2.inOut'},14.8);
  const out=14.9+1.8;  // settle at ~14.9, hold 1.8 s
  tl.fromTo(gBan,{clipPath:'inset(0 0 0 0%)'},{clipPath:'inset(0 0 0 100%)',duration:.42,ease:I,immediateRender:false},out);
  // outro
  cursorTo(1060,560,16.9,.9);
  tl.to(cur,{opacity:0,duration:.3},17.9);
  tl.to(black,{opacity:1,duration:.5,ease:'power1.in'},18.0);
  tl.to({}, {duration:.01}, 18.49);
  // clock tick (deterministic)
  const ck={s:0}; tl.to(ck,{s:18,duration:18,ease:'none',onUpdate:()=>{ const s=14*60+32+Math.floor(ck.s); clock.textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0'); }},0);
  window.DURATION = 18.5;
  await document.fonts.ready; TL.seek(0); window.READY=true;
}

build();
