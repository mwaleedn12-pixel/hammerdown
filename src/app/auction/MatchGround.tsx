import {presetField,type Spot} from "@/lib/captain";
import {memo,useMemo,useState, type CSSProperties} from "react";
import type {Franchise} from "@/types/auction";
import type {Ball} from "@/lib/tournament";
import {colors} from "../admin/model";

const powerplay=presetField(true),spread=presetField(false);
type GroundProps={bat:Franchise;field:Franchise;fielders:number[][];runner:number;dx:number;dy:number;ms:number};
function sprint(index:number,runner:number,dx:number,dy:number,ms:number){
  return index===runner?{"--chase":"translate("+dx+"px,"+dy+"px)","--flight":ms+"ms"} as CSSProperties:undefined;
}
function Kit({team,x,y}:{team:Franchise;x:number;y:number}){
  return <g style={colors(team)} transform={"translate("+x+" "+y+")"}>
    <ellipse rx="11" ry="4" cy="8" fill="#031f3688"/>
    <path d="M-4 -8 L-12 -4 -9 2 -6 1 -6 9 6 9 6 1 9 2 12 -4 4 -8 Z" fill="var(--tone)" stroke="#fff" strokeWidth="1.2"/>
    <path d="M-6 0L6 5M-4 -8L0 -4 4 -8" fill="none" stroke="var(--second)" strokeWidth="3"/>
  </g>
}
const Field=memo(function Field({bat,field,fielders,runner,dx,dy,ms}:GroundProps){
  return <>
    <ellipse cx="215" cy="156" rx="206" ry="145" stroke="#97c99b" strokeWidth="1" fill="#10764c"/>
    {Array.from({length:9},(_,i)=><ellipse key={i} cx="215" cy="156" rx={192-i*17} ry={132-i*12}
      fill="none" stroke="#a2df54" strokeOpacity=".12" strokeWidth="10"/>)}
    <ellipse cx="215" cy="156" rx="198" ry="138" fill="none" stroke="#d7f8e3" strokeWidth="2"/>
    <ellipse cx="215" cy="156" rx="103" ry="77" fill="none" stroke="#e8ffe0" strokeDasharray="4 5"/>
    <rect x="198" y="98" width="34" height="116" rx="4" fill="#d4ae73"/>
    <path d="M198 105H232M193 115H237M198 207H232M193 197H237" stroke="#fff" strokeWidth="2"/>
    <path d="M212 99v8m3 -8v8m3 -8v8M212 201v8m3 -8v8m3 -8v8" stroke="#29384f" strokeWidth="1.5"/>
    {fielders.map(([x,y],i)=><g key={i} className={i===runner?"mc-chasing":""} style={sprint(i,runner,dx,dy,ms)}><Kit team={field} x={x} y={y}/></g>)}
    <Kit team={bat} x={203} y={116}/><Kit team={bat} x={240} y={195}/>
  </>;
});

// Project the pitch, seats and ball in the same camera space. The field only
// needs rebuilding when the sides change. The browser animates a single ball.
function project(x:number,y:number,z=0){
  const depth=1/(1-(y-156)*.00165);
  return [215+(x-215)*.88*depth,146+((y-156)*.64-z)*depth];
}
const ring=(radius:number,height=0)=>Array.from({length:81},(_,i)=>{
  const a=i*Math.PI/40;
  return project(215+200*radius*Math.cos(a),156+140*radius*Math.sin(a),height).join(",");
}).join(" ");
const stands=Array.from({length:5},(_,i)=>ring(1.04+i*.04,5+i*4));
const rope=ring(1),circle=ring(.49);
const Stadium=memo(function Stadium({bat,field,fielders,runner,dx,dy,ms}:GroundProps){
  return <>
    <defs>
      <radialGradient id="pitch-halo" cx=".5" cy=".29" r=".73"><stop stopColor="#49af61"/><stop offset=".63" stopColor="#238451"/><stop offset="1" stopColor="#07583c"/></radialGradient>
      <linearGradient id="night-sky" x2="0" y2="1"><stop stopColor="#152f50"/><stop offset="1" stopColor="#041223"/></linearGradient>
      <radialGradient id="flood-light"><stop stopColor="white" stopOpacity=".75"/><stop offset="1" stopColor="#76e2ff" stopOpacity="0"/></radialGradient>
    </defs>
    <rect width="430" height="312" rx="20" fill="url(#night-sky)"/>
    {[40,390].map(x=><g key={x}><path d={"M"+x+" 30v52"} stroke="#7796b6" strokeWidth="3"/>
      <ellipse cx={x} cy="29" rx="60" ry="37" fill="url(#flood-light)"/></g>)}
    <text x="215" y="24" textAnchor="middle" fontWeight="900" letterSpacing="4" fontSize="9" fill="#b7ecff">HAMMERDOWN</text>
    {stands.slice().reverse().map((points,i)=><polygon points={points} fill="#1c3754" key={i}
      stroke={["#98dafa","#ebc583","#51aabb","#9f9de0","#fff"][i]} strokeWidth="3" strokeDasharray="1 3"/>)}
    <polygon points={rope} fill="url(#pitch-halo)" stroke="#d7ffdf" strokeWidth="2"/>
    {Array.from({length:6},(_,i)=><polygon key={i} points={ring(.91-i*.145)} fill="none" stroke="#9fea7a" strokeOpacity=".14" strokeWidth="10"/>)}
    <polygon points={circle} fill="none" stroke="#c3f9cb" strokeDasharray="4 5"/>
    <polygon points="201,112 229,112 232,187 198,187" fill="#d9af72"/>
    <path d="M198 121h34M195 177h40" stroke="white" strokeWidth="2"/>
    {[113,187].map(y=><path key={y} transform={"translate(215 "+y+")"} d="M-3 0V-10H3V0M0 0V-10" stroke="white" strokeWidth="1.6" fill="none"/>)}
    {[...fielders,[202,116],[241,195]].map(([x,y],i)=>{
      const [u,v]=project(x,y);
      return <g key={i} className={i===runner?"mc-chasing":""} style={sprint(i,runner,dx*.85,dy*.6,ms)}><g transform={"translate("+u+" "+v+") scale("+(0.42+y*.0016)+")"}>
        <ellipse rx="14" ry="4" fill="#073b2a" opacity=".52"/>
        <path d="M-4 -9L-6 1M4 -9L7 1" stroke={"#102d44"} strokeWidth="5"/>
        <path d="M-7 -17L-13 -10M7 -17L13 -10" stroke="#fdc18c" strokeWidth="3.5"/>
        <Kit x={0} y={-15} team={i<11?field:bat}/><circle cy="-26" r="5" fill="#ffcb92"/>
        <path d="M-5 -26q1 -12 11 -3l5 2h-16" fill={i>=11?"#1a2b49":"#254367"} stroke="white" strokeWidth="1"/>
        {i>=11&&<><path d="M10 -13L15 0" stroke="#ffe6bb" strokeWidth="4"/><path d="M-5 -7L-6 0M5 -7L7 0" stroke="#faf2d5" strokeWidth="4"/></>}
      </g></g>;
    })}
    <g transform="translate(215 283)" textAnchor="middle" fontSize="10" fontWeight="800">
      <rect x="-90" y="-12" rx="10" width="180" height="20" fill="#031625" stroke="#407395"/>
      <circle cx="-76" cy="-2" r="4" fill="var(--tone)" style={colors(bat)}/>
      <text x="-39" y="1" fill="#dfffee">{bat.shortName} · BAT</text>
      <path d="M0 -7V3" stroke="#5693ac"/>
      <circle cx="76" cy="-2" r="4" fill="var(--tone)" style={colors(field)}/>
      <text x="39" y="1" fill="#dfffee">{field.shortName} · FIELD</text>
    </g>
    {[16,365].map(x=><g key={x} transform={"translate("+x+" 19)"}><rect width="48" height="18" rx="4" fill="#dfffff" opacity=".18"/>
      <path d="M4 6h40m-40 6h40" stroke="#dfffff" strokeWidth="4" strokeDasharray="4 2"/></g>)}
  </>;
});
function Flight({x,y,ball,ms}:{x:number;y:number;ball:Ball;ms:number}){
  const arc=Array.from({length:21},(_,i)=>{
    const t=i/20;
    return project(215+(x-215)*t,116+(y-116)*t,4*t*(1-t)*(ball.runs===6?66:ball.runs===4?14:6)).join(" ");
  });
  const length=ball.delivery==="Yorker"?121:ball.delivery==="Bouncer"?163:139;
  const path="M"+project(215,197,12).join(" ")+" Q"+project(ball.delivery==="Swing"?198:215,173,10).join(" ")+" "+project(215,length).join(" ")+" L"+arc.join(" L");
  return <g>
    <path d={path} stroke="#eeffe7" opacity=".76" strokeDasharray="3 4" fill="none"/>
    <circle r="4.6" fill="#fff" stroke="#0c2741" className="mc-flight" style={{offsetPath:'path("'+path+'")',animationDuration:ms+"ms"}}/>
  </g>;
}

export function MatchGround({bat,field,ball,position,ms,spots,power}:{spots?:Spot[];power:boolean;bat:Franchise;field:Franchise;ball?:Ball;position:number;ms:number}){
  const [depth,camera]=useState(true);
  const fielders=useMemo(()=>[[215,72],[215,226],...(spots??(power?powerplay:spread))],[spots,power]);
  const angle=ball?.angle??position*2.4+(ball?.runs??0);
  const catchShot=ball?.dismissal==="Caught";
  const length=catchShot ? .58 : ball?.out ? 0 : ball?.saved ? .78 : ball?.runs===6 ? 1.1 : ball?.runs===4 ? 1 : ball?.runs===0 ? .21 : .64;
  let x=ball?.out&&!catchShot?215:215+198*Math.cos(angle)*length;
  let y=ball?.out&&!catchShot?103:156+138*Math.sin(angle)*length;
  let runner=-1,dx=0,dy=0;
  if(ball&&(!ball.out||catchShot)&&ball.runs!==6){
    const dist=([u,v]:number[])=>Math.hypot(u-x,v-y);
    runner=fielders.reduce((best,p,i)=>i>=2&&dist(p)<dist(fielders[best])?i:best,2);
    const mark=fielders[runner],fraction=Math.min(1,36/Math.max(1,dist(mark)));
    dx=(x-mark[0])*fraction;dy=(y-mark[1])*fraction;
    if(catchShot||ball.saved){x=mark[0]+dx;y=mark[1]+dy}
  }
  const props={bat,field,fielders,runner,dx,dy,ms};
  const end="translate("+x+"px,"+y+"px)";
  return <div className="mc-ground">
    <button type="button" className="ad-btn mc-camera" aria-pressed={depth} onClick={()=>camera(v=>!v)}>{depth?"Overhead":"Stadium"}</button>
    <svg viewBox="0 0 430 312" role="img" aria-label={bat.name+" batting against "+field.name}>
      {depth?<><Stadium {...props}/>
        {ball&&<Flight key={position} x={x} y={y} ms={ms} ball={ball}/>}</>:<>
      <Field {...props}/>
      {ball&&<g key={position} style={{"--finish":end,"--flight":ms+"ms","--mid":"translate("+(215+x)/2+"px,"+((116+y)/2-(ball.runs===6?42:5))+"px)"} as CSSProperties}>
        <path d={"M215 197L215 116L"+x+" "+y} stroke={ball.out?"#ffad94":"#e6ffae"} strokeDasharray="3 4" fill="none" strokeWidth="1.6" opacity=".7"/>
        <g className="mc-ball"><circle r="9" fill="#fff5"/><circle r="4.8" fill="#fff" stroke="#172e45"/></g>
      </g>}
      </>}
    </svg>
    {ball&&(ball.out||ball.runs>=4)&&<b key={position} className="mc-call" data-out={ball.out} data-runs={ball.runs} style={{"--flight":ms+"ms"} as CSSProperties}>{ball.out?"WICKET":ball.runs===6?"SIX":"FOUR"}</b>}
  </div>;
}
