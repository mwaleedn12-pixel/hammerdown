"use client";
import {StepBack} from "@/components/StepBack";


import {useEffect,useState} from "react";
import {Gamepad2,Medal,Radio,Sun,Moon,Settings2,Target,Activity} from "lucide-react";
import {Brand,useMotionPreference,usePreference} from "./HammerdownFrame";
import "./game-nav.css";

const destinations=[
  {href:"/practice",label:"Practice",Icon:Target},
  {href:"/arena",label:"Solo",Icon:Gamepad2},
  {href:"/league",label:"Online",Icon:Radio},
  {href:"/career",label:"Career",Icon:Medal},
];
export function GameNav({page,children,onBack,fallback}:{page:string;onBack?:()=>void;fallback?:string;children?:React.ReactNode}){
  const {moving,toggleMotion}=useMotionPreference();
  const [lite,lean]=usePreference("hd.lightweight",false);
  const [bright,light]=usePreference("hammerdown.bright",false);
  const [black,oled]=usePreference("hd.oled",false);
  const [show,set]=useState(false);
  const [banner,choose]=useState("Harbour");
  useEffect(()=>{try{choose(localStorage.getItem("hd.banner")||"Harbour")}catch{}},[]);
  const current=bright?"Light":black?"AMOLED":"Dark";
  return <>
    <header className="game-bar">
      <a className="game-logo" aria-label="Hammerdown home" href="/"><Brand/></a>
      <nav aria-label="Game centre" className="game-nav" data-display={current} data-banner={banner}>
      {destinations.map(({href,label,Icon})=><a key={href} href={href} aria-current={page===href?"page":undefined}><Icon/>{label}</a>)}
      <button onClick={()=>set(!show)} aria-expanded={show}>{bright?<Sun/>:black?<Moon/>:<Settings2/>}Display</button>
      </nav>
      <StepBack className="game-home" overlay={show?()=>set(false):undefined} onBack={onBack} fallback={fallback}/>
    </header>
    {children&&<div className="game-tools">{children}</div>}
    {show&&<section className="future-box game-display">
      <div className="ad-wrap">{["Light","Dark","AMOLED"].map(item=><button className="ad-btn" key={item} aria-pressed={item===current} onClick={()=>{light(item==="Light");oled(item==="AMOLED")}}>{item}</button>)}</div>
      <div className="ad-wrap"><strong>Personal banner</strong>{["Harbour","Ember","Orchid"].map(item=><button className="ad-btn" aria-pressed={banner===item} key={item} onClick={()=>{choose(item);try{localStorage.setItem("hd.banner",item)}catch{}}}>{item}</button>)}</div>
      <div className="ad-wrap"><button className="ad-btn" aria-pressed={moving} disabled={lite} onClick={toggleMotion}><Activity size={16}/> Motion {moving?"on":"off"}</button>
        <button className="ad-btn" aria-pressed={lite} onClick={()=>lean(!lite)}>Performance mode · {lite?"On":"Off"}</button>
        <button className="ad-btn ad-go" onClick={()=>set(false)}>Done</button></div>
    </section>}
  </>;
}
