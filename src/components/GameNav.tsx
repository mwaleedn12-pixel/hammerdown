"use client";

import {useEffect,useState} from "react";
import {Gamepad2,Medal,Radio,Sun,Moon,Settings2} from "lucide-react";
import {usePreference} from "./HammerdownFrame";
import "./game-nav.css";

const destinations=[
  {href:"/arena",label:"Solo",Icon:Gamepad2},
  {href:"/league",label:"Online",Icon:Radio},
  {href:"/career",label:"Career",Icon:Medal},
];
export function GameNav({page}:{page:string}){
  const [bright,light]=usePreference("hammerdown.bright",false);
  const [black,oled]=usePreference("hd.oled",false);
  const [show,set]=useState(false);
  const [banner,choose]=useState("Harbour");
  useEffect(()=>{try{choose(localStorage.getItem("hd.banner")||"Harbour")}catch{}},[]);
  const current=bright?"Light":black?"AMOLED":"Dark";
  return <>
    <nav aria-label="Game centre" className="game-nav" data-display={current} data-banner={banner}>
      {destinations.map(({href,label,Icon})=><a key={href} href={href} aria-current={page===href?"page":undefined}><Icon/>{label}</a>)}
      <button onClick={()=>set(!show)} aria-expanded={show}>{bright?<Sun/>:black?<Moon/>:<Settings2/>}Display</button>
    </nav>
    {show&&<section className="future-box game-display">
      <div className="ad-wrap">{["Light","Dark","AMOLED"].map(item=><button className="ad-btn" key={item} aria-pressed={item===current} onClick={()=>{light(item==="Light");oled(item==="AMOLED")}}>{item}</button>)}</div>
      <div className="ad-wrap"><strong>Personal banner</strong>{["Harbour","Ember","Orchid"].map(item=><button className="ad-btn" aria-pressed={banner===item} key={item} onClick={()=>{choose(item);try{localStorage.setItem("hd.banner",item)}catch{}}}>{item}</button>)}</div>
      <button className="ad-btn ad-go" onClick={()=>set(false)}>Done</button>
    </section>}
  </>;
}
