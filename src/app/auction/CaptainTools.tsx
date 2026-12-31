import {useEffect,useRef,useState} from "react";
import {deliveries,legalDelivery,outside,presetField,validField,type Spot,type Delivery} from "@/lib/captain";

export function DecisionClock({until,now,expire}:{until:number;now:()=>number;expire?:()=>void}){
  const [left,set]=useState(()=>Math.max(0,Math.ceil((until-now())/1000)));
  const callback=useRef(expire);
  callback.current=expire;
  useEffect(()=>{
    let timeout:ReturnType<typeof setTimeout>,done=false;
    function tick(){
      clearTimeout(timeout);
      if(done)return;
      const ms=Math.max(0,until-now());
      set(Math.ceil(ms/1000));
      if(!ms){done=true;callback.current?.();return}
      timeout=setTimeout(tick,(ms%1000||1000)+8);
    }
    tick();
    if(typeof document!=="undefined")document.addEventListener("visibilitychange",tick);
    return ()=>{clearTimeout(timeout);if(typeof document!=="undefined")document.removeEventListener("visibilitychange",tick)};
  },[until,now]);
  return <b className="mc-clock" data-urgent={left<=5} role="timer">{left}s · Auto choice</b>;
}

export function BowlingPlan({style,power,spots,delivery,update}:{style:string;power:boolean;spots:Spot[];delivery:Delivery;update:(spots:Spot[],delivery:Delivery)=>void}){
  const drag=useRef<number>();
  const [hint,tell]=useState("");
  const change=(index:number,x:number,y:number)=>{
    const next=spots.slice();
    next[index]=[Math.round(x),Math.round(y)];
    if(!validField(next,power)){
      tell(outside(next)>(power?2:5)?"Bring a deep fielder in first.":"Leave space around players, pitch and boundary.");
      return;
    }
    tell("");update(next,delivery);
  };
  return <details className="mc-strategy"><summary>{delivery} · Set bowling & field</summary>
    <div className="mc-pills">{deliveries.filter(d=>legalDelivery(d,style)===d).map(d=>
      <button key={d} aria-pressed={delivery===d} onClick={()=>update(spots,d)}>{d}</button>)}</div>
    <small>{power?"Powerplay":"Outfield"} · {outside(spots)}/{power?2:5} outside circle. Drag or use arrow keys.</small>
    <svg className="mc-editor" aria-label="Field placement" viewBox="0 0 430 312"
      onPointerMove={e=>{
        if(drag.current===undefined)return;
        const matrix=e.currentTarget.getScreenCTM();
        if(!matrix)return;
        const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
        change(drag.current,point.x,point.y);
      }} onLostPointerCapture={()=>{drag.current=undefined}}>
      <ellipse cx="215" cy="156" rx="198" ry="138" fill="#136249" stroke="#abefc7" strokeWidth="2"/>
      <ellipse cx="215" cy="156" rx="97" ry="68" fill="#228562" stroke="white" strokeDasharray="5 4"/>
      <path d="M215 108V204" stroke="#e3bb88" strokeWidth="28"/>
      <g textAnchor="middle" fontSize="16" fontWeight="800" fill="white">
        <text x="215" y="77">WK</text><text x="215" y="232">B</text>
        {spots.map(([x,y],i)=><g key={i} transform={"translate("+x+" "+y+")"} role="button" tabIndex={0} aria-label={"Move fielder "+(i+1)}
          onPointerDown={e=>{drag.current=i;e.currentTarget.setPointerCapture(e.pointerId)}}
          onKeyDown={e=>{
            const step=({ArrowLeft:[-5,0],ArrowRight:[5,0],ArrowUp:[0,-5],ArrowDown:[0,5]} as Record<string,number[]>)[e.key];
            if(step){e.preventDefault();change(i,x+step[0],y+step[1])}
          }}>
          <circle r="19" fill="transparent"/><circle r="12" fill="#102c42" stroke="#afffe5" strokeWidth="2"/><text y="5">{i+1}</text>
        </g>)}
      </g>
    </svg>
    {hint&&<small role="status">{hint}</small>}
    <button className="ad-btn" onClick={()=>{tell("");update(presetField(power),delivery)}}>Reset field</button>
  </details>;
}
