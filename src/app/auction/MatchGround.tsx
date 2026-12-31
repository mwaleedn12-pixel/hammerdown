import {memo,useState, type CSSProperties} from "react";
import type {Franchise} from "@/types/auction";
import type {Ball} from "@/lib/tournament";
import {colors} from "../admin/model";

const fielders=[[215,66],[166,66],[109,110],[271,96],[331,115],[58,159],[298,180],[206,195],[127,213],[372,170],[227,260]];
function Kit({team,x,y}:{team:Franchise;x:number;y:number}){
  return <g style={colors(team)} transform={"translate("+x+" "+y+")"}>
    <ellipse rx="11" ry="4" cy="8" fill="#031f3688"/>
    <path d="M-4 -8 L-12 -4 -9 2 -6 1 -6 9 6 9 6 1 9 2 12 -4 4 -8 Z" fill="var(--tone)" stroke="#fff" strokeWidth="1.2"/>
    <path d="M-6 0L6 5M-4 -8L0 -4 4 -8" fill="none" stroke="var(--second)" strokeWidth="3"/>
  </g>
}
const Field=memo(function Field({bat,field}:{bat:Franchise;field:Franchise}){
  return <>
    <ellipse cx="215" cy="156" rx="206" ry="145" stroke="#97c99b" strokeWidth="1" fill="#10764c"/>
    {Array.from({length:9},(_,i)=><ellipse key={i} cx="215" cy="156" rx={192-i*17} ry={132-i*12}
      fill="none" stroke="#a2df54" strokeOpacity=".12" strokeWidth="10"/>)}
    <ellipse cx="215" cy="156" rx="198" ry="138" fill="none" stroke="#d7f8e3" strokeWidth="2"/>
    <ellipse cx="215" cy="156" rx="103" ry="77" fill="none" stroke="#e8ffe0" strokeDasharray="4 5"/>
    <rect x="198" y="98" width="34" height="116" rx="4" fill="#d4ae73"/>
    <path d="M198 105H232M193 115H237M198 207H232M193 197H237" stroke="#fff" strokeWidth="2"/>
    <path d="M212 99v8m3 -8v8m3 -8v8M212 201v8m3 -8v8m3 -8v8" stroke="#29384f" strokeWidth="1.5"/>
    {fielders.map(([x,y],i)=><Kit key={i} team={field} x={x} y={y}/>)}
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
const Stadium=memo(function Stadium({bat,field}:{bat:Franchise;field:Franchise}){
  return <>
    <rect width="430" height="312" rx="20" fill="#081828"/>
    {stands.slice().reverse().map((points,i)=><polygon points={points} fill="#1c3754" key={i}
      stroke={["#98dafa","#ebc583","#51aabb","#9f9de0","#fff"][i]} strokeWidth="3" strokeDasharray="1 3"/>)}
    <polygon points={rope} fill="#138450" stroke="#d7ffdf" strokeWidth="2"/>
    {Array.from({length:6},(_,i)=><polygon key={i} points={ring(.91-i*.145)} fill="none" stroke="#9fea7a" strokeOpacity=".14" strokeWidth="10"/>)}
    <polygon points={circle} fill="none" stroke="#c3f9cb" strokeDasharray="4 5"/>
    <polygon points="201,112 229,112 232,187 198,187" fill="#d9af72"/>
    <path d="M198 121h34M195 177h40" stroke="white" strokeWidth="2"/>
    {[113,187].map(y=><path key={y} transform={"translate(215 "+y+")"} d="M-3 0V-10H3V0M0 0V-10" stroke="white" strokeWidth="1.6" fill="none"/>)}
    {[...fielders,[202,116],[241,195]].map(([x,y],i)=>{
      const [u,v]=project(x,y);
      return <g key={i} transform={"translate("+u+" "+v+") scale("+(0.42+y*.0016)+")"}>
        <path d="M-4 -8L-6 1M4 -8L7 1" stroke="#102d44" strokeWidth="5"/>
        <Kit x={0} y={-15} team={i<11?field:bat}/><circle cy="-26" r="5" fill="#ffcb92"/>
        {i>=11&&<path d="M10 -13L15 0" stroke="#ffe6bb" strokeWidth="4"/>}
      </g>;
    })}
    {[16,365].map(x=><g key={x} transform={"translate("+x+" 19)"}><rect width="48" height="18" rx="4" fill="#dfffff" opacity=".18"/>
      <path d="M4 6h40m-40 6h40" stroke="#dfffff" strokeWidth="4" strokeDasharray="4 2"/></g>)}
  </>;
});
function Flight({x,y,ball,ms}:{x:number;y:number;ball:Ball;ms:number}){
  const arc=Array.from({length:21},(_,i)=>{
    const t=i/20;
    return project(215+(x-215)*t,116+(y-116)*t,4*t*(1-t)*(ball.runs===6?66:ball.runs===4?14:6)).join(" ");
  });
  const path="M"+project(215,197,12).join(" ")+" L"+project(215,133).join(" ")+" L"+arc.join(" L");
  return <g>
    <path d={path} stroke="#eeffe7" opacity=".76" strokeDasharray="3 4" fill="none"/>
    <circle r="4.6" fill="#fff" stroke="#0c2741" className="mc-flight" style={{offsetPath:'path("'+path+'")',animationDuration:ms+"ms"}}/>
  </g>;
}

export function MatchGround({bat,field,ball,position,ms}:{bat:Franchise;field:Franchise;ball?:Ball;position:number;ms:number}){
  const [depth,camera]=useState(false);
  const angle=position*2.4+(ball?.runs??0);
  const length=ball?.out?0:ball?.runs===6?1.06:ball?.runs===4?1:ball?.runs===0 ? .21 : .64;
  const x=ball?.out?215:215+198*Math.cos(angle)*length;
  const y=ball?.out?103:156+138*Math.sin(angle)*length;
  const end="translate("+x+"px,"+y+"px)";
  return <div className="mc-ground">
    <button type="button" className="ad-btn mc-camera" aria-pressed={depth} onClick={()=>camera(v=>!v)}>{depth?"Overhead":"Stadium"}</button>
    <svg viewBox="0 0 430 312" role="img" aria-label={bat.name+" batting against "+field.name}>
      {depth?<><Stadium bat={bat} field={field}/>
        {ball&&<Flight key={position} x={x} y={y} ms={ms} ball={ball}/>}</>:<>
      <Field bat={bat} field={field}/>
      {ball&&<g key={position} style={{"--finish":end,"--flight":ms+"ms","--mid":"translate("+(215+x)/2+"px,"+((116+y)/2-(ball.runs===6?42:5))+"px)"} as CSSProperties}>
        <path d={"M215 197L215 116L"+x+" "+y} stroke={ball.out?"#ffad94":"#e6ffae"} strokeDasharray="3 4" fill="none" strokeWidth="1.6" opacity=".7"/>
        <g className="mc-ball"><circle r="9" fill="#fff5"/><circle r="4.8" fill="#fff" stroke="#172e45"/></g>
      </g>}
      </>}
    </svg>
    {ball&&(ball.out||ball.runs>=4)&&<b key={position} className="mc-call" data-out={ball.out}>{ball.out?"WICKET":ball.runs===6?"SIX":"FOUR"}</b>}
  </div>;
}
