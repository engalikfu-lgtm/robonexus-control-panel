// Units: mm, kg, s, V, A unless named otherwise. Base values: Version 3 with the original bolted spinner and the sheet metal shell. The front ramp is added on top.
export const BASE={mass:24.53,x:1.0,y:-24.9,h:86.2,rotor:5.630,axY:-151.526,motZ:61.5,motY:33.209,track:225.7,wheelY:150,width:680.6,shellFront:-226.5,rear:218};
export const PLUG={XT90:120,QS8:180};
export const WIRE={'10 AWG':[172,3.28],'8 AWG':[243,2.06],'Two 10 AWG':[344,1.64],'6 AWG':[345,1.30]};
export const RAMP={mass:1.792,y:-243.5,h:26,tip:-280};
// group, tab, shown first, [key,label,unit,default,min,max,step] or [key,label,'',default,[options]]
export const P=[
['Main settings','robot',1,[
 ['thr','Weapon throttle','%',95,10,100,1],
 ['r','Spinner tip radius','mm',125,90,150,1],
 ['ax','Axle height','mm',154.9,120,240,1],
 ['gear','Gearbox ratio','to 1',5,3,20,.5],
 ['wd','Wheel diameter','mm',136,100,160,1],
 ['mb','Extra ballast','kg',0,0,4,.1],
 ['ramp','Front ramp','','Fitted',['Fitted','Off']]]],
['More robot settings','robot',0,[
 ['n1','Motor pulley teeth','',20,16,30,1],
 ['n2','Spinner pulley teeth','',36,20,48,1],
 ['nb','Belt teeth, 8 mm pitch','',80,70,100,1],
 ['md','Mass of one disc','kg',2.225,1,4,.05],
 ['mu','Tyre grip','',.9,.3,1.2,.05],
 ['by','Ballast position, front to back','mm',-190,-200,200,5],
 ['tf','Floor thickness','mm',4,2,8,.5],
 ['tb','Bulkhead thickness','mm',10,6,15,.5],
 ['ts','Shell thickness','mm',2.5,1.5,5,.5],
 ['gap','Ramp gap to the floor','mm',2,1,6,.5]]],
['Main settings','elec',1,[
 ['cells','Battery cells in series','S',6,3,12,1],
 ['mah','Battery capacity','mAh',6000,2000,12000,100],
 ['ampW','Weapon current limit','A',87,40,200,1],
 ['ampD','Drive current limit','A each',27,10,80,1],
 ['fuse','Main fuse','A',200,80,400,10],
 ['plug','Battery plug','','QS8',Object.keys(PLUG)],
 ['wire','Main wires','','8 AWG',Object.keys(WIRE)]]],
['More electrical settings','elec',0,[
 ['vc','Volts per cell','V',4.2,3.3,4.2,.05],
 ['kvW','Weapon motor KV','rpm/V',580,200,1200,10],
 ['kvD','Drive motor KV','rpm/V',120,60,400,5],
 ['load','Average load in a match','%',35,10,100,5],
 ['wl','Main wire length, both ways','m',.95,.3,3,.05]]]];
export const DEF=Object.fromEntries(P.flatMap(g=>g[3].map(a=>[a[0],a[3]])));
export const LIM={mass:27,tip:113,volt:60,len:500,wid:700,hei:500,stop:30};
export function calc(p){
 const B=BASE,o={},pi=Math.PI;
 const V=p.cells*p.vc; o.volt=V;
 const w0=p.kvW*V*2*pi/60*p.n1/p.n2, w=w0*p.thr/100;
 o.rpmMotor=p.kvW*V*p.thr/100; o.rpm=w*30/pi; o.tip=w*p.r/1000;
 const Idisc=.011786*(p.md/2.225)*(p.r/125)**2, I=2*Idisc+(.024757-2*.011786)+9.71782e-5*(p.n2/p.n1)**2;
 o.I=I; o.E=.5*I*w*w;
 const T=60/(2*pi*p.kvW)*p.ampW*p.n2/p.n1*.95; o.torqueW=T;
 let t=0,x=0; const dt=.002; while(x<.95*w&&t<60){x+=T*Math.min(1,(1-x/w)/.12)/I*dt;t+=dt} o.spin=t>=60?Infinity:t;
 o.bite=2.5*pi/w*1000;
 // belt
 const D=p.n2*8/pi,d=p.n1*8/pi,L=p.nb*8; let C=200; const big=Math.max(D,d),sm=Math.min(D,d);
 for(let k=0;k<200;k++){const s=(big-sm)/2/C; if(s>=1||C<=0){C=NaN;break} const a=Math.asin(s); C+=(L-(2*C*Math.cos(a)+pi*(big+sm)/2+a*(big-sm)))/2}
 o.C=C; const dz=p.ax-B.motZ, q=C*C-dz*dz; o.motY=q>0?B.axY+Math.sqrt(q):NaN; o.slot=o.motY-B.motY;
 const a=Math.asin((D-d)/2/C); o.mesh=p.n1*(pi-2*a)/(2*pi);
 // mass and balance (x right, y back, h above ground)
 let m=B.mass,sx=m*B.x,sy=m*B.y,sh=m*B.h; const add=(dm,y,h)=>{m+=dm;sy+=dm*y;sh+=dm*h};
 add(2*(p.md-2.225),B.axY,p.ax); sh+=B.rotor*(p.ax-154.9);
 add(2.799*(p.tf/4-1),-8.8,17.5);add(1.380*(p.tb/10-1),-70.8,100.8);add(3.189*(p.ts/2.5-1),-13.8,96.6);add(p.mb,p.by,24);if(p.ramp==='Fitted')add(RAMP.mass,RAMP.y,RAMP.h);add(.693*(p.mah/6000*p.cells/6-1),10,51);
 o.mass=m;o.x=sx/m;o.y=sy/m;o.h=sh/m;o.front=100*(B.wheelY-o.y)/(2*B.wheelY);
 o.tipFwd=Math.atan2(B.wheelY+o.y,o.h)*180/pi;o.tipBack=Math.atan2(B.wheelY-o.y,o.h)*180/pi;o.tipSide=Math.atan2(B.track-Math.abs(o.x),o.h)*180/pi;
 o.gyro=m*9.81*B.track/1000/(I*w);
 // drive
 o.vmax=p.kvD*V/p.gear*pi*p.wd/1000/60; const Tw=60/(2*pi*p.kvD)*p.ampD*p.gear*.85; const Fm=2*Tw/(p.wd/2000), Fg=p.mu*m*9.81; o.push=Math.min(Fm,Fg);o.slip=Fm>Fg;o.acc=o.push/m;
 // electrical
 o.amps=p.ampW+2*p.ampD; o.wh=p.cells*3.7*p.mah/1000; o.spins=o.wh*3600*.8*.7/o.E;
 o.pkW=o.volt*o.amps/1000; o.pW=o.volt*p.ampW/1000; o.pD=o.volt*p.ampD; o.crate=o.amps/(p.mah/1000);
 o.plugA=PLUG[p.plug]; [o.wireA,o.wireR]=WIRE[p.wire]; o.drop=o.amps*o.wireR*p.wl/1000; o.heat=o.drop*o.amps;
 o.avg=o.amps*p.load/100; o.run=p.mah/1000*.8/o.avg*60;
 o.tqW=60/(2*pi*p.kvW)*p.ampW; o.tqD=60/(2*pi*p.kvD)*p.ampD*p.gear*.85; o.nlW=p.kvW*V; o.nlD=p.kvD*V;
 // size and clearances
 o.front_y=Math.min(B.axY-p.r,B.shellFront,p.ramp==='Fitted'?RAMP.tip:0);o.len=B.rear-o.front_y;o.wid=B.width;o.hei=Math.max(p.ax+p.r,230.5);
 o.reach=-(B.axY-p.r)+B.shellFront;
 o.cFloor=p.ax-(15.5+p.tf)-p.r; const h1=139.5; o.cWall=Math.hypot(129.5,Math.max(0,p.ax-h1))-p.r; o.cShell=Math.hypot(130.5,p.ax-142)-p.r; o.cRamp=p.ramp==='Fitted'?Math.hypot(73,p.ax-45)-p.r:Infinity;
 return o}
export function checks(p,o){const f=(v,d=1)=>Number.isFinite(v)?v.toFixed(d).replace('-','\u2212'):'none';return[
 // id, name, pass, text when it fails, tab, load 0..1 of the limit
 ['mass','Weight',o.mass<=LIM.mass,`${f(o.mass)} kg is over the 27 kg limit. Remove ballast or thin a part.`,'robot',o.mass/LIM.mass],
 ['tip','Tip speed',o.tip<=LIM.tip,`${f(o.tip,0)} m/s is over the 113 m/s limit. Lower the throttle.`,'robot',o.tip/LIM.tip],
 ['size','Size',o.len<=LIM.len&&o.wid<=LIM.wid&&o.hei<=LIM.hei,`Over 500 x 700 x 500 mm. Reduce the tip radius.`,'robot',Math.max(o.len/LIM.len,o.wid/LIM.wid,o.hei/LIM.hei)],
 ['belt','Belt fits the motor slots',Math.abs(o.slot)<=10,Number.isFinite(o.slot)?`The motor would have to move ${f(o.slot)} mm. The slots allow 10 mm. Change the belt or pulleys.`:'This belt is too short.','robot'],
 ['mesh','Belt grips the small pulley',o.mesh>=6,`Only ${f(o.mesh)} teeth touch. Use 6 or more.`,'robot'],
 ['floor','Discs clear the floor',o.cFloor>=5,`Gap is ${f(o.cFloor)} mm. Keep 5 mm or more.`,'robot'],
 ['wall','Discs clear the upper firewall',o.cWall>=3,`Gap is ${f(o.cWall)} mm. Keep 3 mm or more.`,'robot'],
 ['shell','Discs clear the shell',o.cShell>=4,`Gap is ${f(o.cShell)} mm. Keep 4 mm or more.`,'robot'],
 ['reach','Discs reach past the front',o.reach>=20,`Only ${f(o.reach,0)} mm ahead of the shell. Use 20 mm or more.`,'robot'],
 ['ramp','Discs clear the ramp',o.cRamp>=4,`Gap is ${f(o.cRamp)} mm. Keep 4 mm or more.`,'robot'],
 ['gap','Ramp gap',p.ramp!=='Fitted'||p.gap<=2,`${f(p.gap)} mm lets a low wedge get under. In the simulation, 2 mm or less won all fights against it.`,'robot'],
 ['volt','Battery voltage',o.volt<=LIM.volt,`${f(o.volt)} V is over the 60 V rule limit.`,'elec',o.volt/LIM.volt],
 ['cells','ESC voltage',p.cells<=6,`The listed ESCs take 6 cells, not ${p.cells}.`,'elec',p.cells/6],
 ['plug','Battery plug',o.amps<=o.plugA,`${o.amps} A is over the ${p.plug} peak of ${o.plugA} A. ${p.plug==='XT90'?'Fit a QS8 plug or lower the current limits.':'Lower the current limits.'}`,'elec',o.amps/o.plugA],
 ['fuse','Main fuse',o.amps<=p.fuse,`${o.amps} A will blow the ${p.fuse} A fuse. Lower the current limits.`,'elec',o.amps/p.fuse],
 ['fusew','Fuse and wire',p.fuse<=o.wireA,`A ${p.fuse} A fuse is too big for ${p.wire} wire (${o.wireA} A). Use a smaller fuse or thicker wire.`,'elec'],
 ['wire','Main wires',o.amps<=o.wireA,`${o.amps} A is over the ${o.wireA} A of ${p.wire}. Use thicker wire.`,'elec',o.amps/o.wireA],
 ['escW','Weapon ESC',p.ampW<=150,`${p.ampW} A is over its 150 A rating.`,'elec',p.ampW/150],
 ['escD','Drive ESCs',p.ampD<=80,`${p.ampD} A is over their 80 A rating.`,'elec',p.ampD/80],
 ['motW','Weapon motor',o.pW<=2.2,`${f(o.pW)} kW is over its 2.2 kW rating. Set the limit to ${Math.floor(2200/o.volt)} A.`,'elec',o.pW/2.2],
 ['motD','Drive motors',o.pD<=700,`${f(o.pD,0)} W is over their 700 W rating. Set the limit to ${Math.floor(700/o.volt)} A.`,'elec',o.pD/700]]}
