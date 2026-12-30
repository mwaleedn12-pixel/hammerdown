import {memo, type CSSProperties} from "react";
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

export function MatchGround({bat,field,ball,position,ms}:{bat:Franchise;field:Franchise;ball?:Ball;position:number;ms:number}){
  const angle=position*2.4+(ball?.runs??0);
  const length=ball?.out?0:ball?.runs===6?1.06:ball?.runs===4?1:ball?.runs===0 ? .21 : .64;
  const x=ball?.out?215:215+198*Math.cos(angle)*length;
  const y=ball?.out?103:156+138*Math.sin(angle)*length;
  const end="translate("+x+"px,"+y+"px)";
  return <div className="mc-ground">
    <svg viewBox="0 0 430 312" role="img" aria-label={bat.name+" batting against "+field.name}>
      <Field bat={bat} field={field}/>
      {ball&&<g key={position} style={{"--finish":end,"--flight":ms+"ms","--mid":"translate("+(215+x)/2+"px,"+((116+y)/2-(ball.runs===6?42:5))+"px)"} as CSSProperties}>
        <path d={"M215 197L215 116L"+x+" "+y} stroke={ball.out?"#ffad94":"#e6ffae"} strokeDasharray="3 4" fill="none" strokeWidth="1.6" opacity=".7"/>
        <g className="mc-ball"><circle r="9" fill="#fff5"/><circle r="4.8" fill="#fff" stroke="#172e45"/></g>
      </g>}
    </svg>
    {ball&&(ball.out||ball.runs>=4)&&<b key={position} className="mc-call" data-out={ball.out}>{ball.out?"WICKET":ball.runs===6?"SIX":"FOUR"}</b>}
  </div>;
}
