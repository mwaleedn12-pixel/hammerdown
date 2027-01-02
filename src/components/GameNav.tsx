"use client";
import Link from "next/link";
import {StepBack} from "@/components/StepBack";


import {useEffect,useId,useRef,useState} from "react";
import {Gamepad2,Medal,Radio,Sun,Moon,Settings2,Target,Activity,Check,Monitor,SunMoon,Zap,X} from "lucide-react";
import {Brand,useMotionPreference,usePreference} from "./HammerdownFrame";
import "./game-nav.css";

const destinations=[
  {href:"/practice",label:"Practice",Icon:Target},
  {href:"/arena",label:"Solo",Icon:Gamepad2},
  {href:"/league",label:"Online",Icon:Radio},
  {href:"/career",label:"Career",Icon:Medal},
];
export function GameNav({page,children,onBack,fallback}:{page:string;onBack?:()=>void;fallback?:string;children?:React.ReactNode}){
  const {moving,toggleMotion,reduced}=useMotionPreference();
  const [lite,lean]=usePreference("hd.lightweight",false);
  const [bright,light]=usePreference("hammerdown.bright",false);
  const [black,oled]=usePreference("hd.oled",false);
  const [show,set]=useState(false);
  const id=useId();
  const toggle=useRef<HTMLButtonElement>(null);
  const panel=useRef<HTMLElement>(null);
  function close(){
    set(false);
    toggle.current?.focus({preventScroll:true});
  }
  useEffect(()=>{
    if(!show || typeof document==="undefined")return;
    panel.current?.querySelector<HTMLButtonElement>("[aria-pressed=true]")?.focus({preventScroll:true});
    function outside(e:PointerEvent){
      const node=e.target as Element;
      if(!panel.current?.contains(node) && !toggle.current?.contains(node) && !node.closest(".game-bar .step-back"))set(false);
    }
    function escape(e:KeyboardEvent){
      if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close()}
    }
    document.addEventListener("pointerdown",outside);
    document.addEventListener("keydown",escape,true);
    return ()=>{
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("keydown",escape,true);
    };
  },[show]);
  const [banner,choose]=useState("Harbour");
  useEffect(()=>{try{choose(localStorage.getItem("hd.banner")||"Harbour")}catch{}},[]);
  const current=bright?"Light":black?"AMOLED":"Dark";
  return <>
    <header className="game-bar">
      <a className="game-logo" aria-label="Hammerdown home" href="/#home"><Brand/></a>
      <nav aria-label="Game centre" className="game-nav" data-display={current} data-banner={banner}>
      {destinations.map(({href,label,Icon})=>page===href?
        <a key={href} href={href} aria-current="page" onClick={e=>{
          if(!location.search&&!location.hash&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey)e.preventDefault();
        }}><Icon/>{label}</a>:
        <Link key={href} href={href} prefetch={false}><Icon/>{label}</Link>)}
      <button ref={toggle} aria-controls={show?id:undefined} onClick={()=>set(!show)} aria-expanded={show}>{bright?<Sun/>:black?<Moon/>:<Settings2/>}Display</button>
      </nav>
      <StepBack className="game-home" overlay={show?close:undefined} onBack={onBack} fallback={fallback}/>
      {show&&<section id={id} ref={panel} className="future-box game-display" aria-label="Display preferences">
        <div className="display-title"><Monitor size={18}/>Display settings
          <button type="button" className="ad-btn" aria-label="Close display settings" onClick={close}><X size={18}/></button>
        </div>
        <fieldset><legend>Appearance</legend>
          <div className="display-choices">{["Light","Dark","AMOLED"].map(item=>
            <button className="ad-btn" key={item} aria-pressed={item===current} onClick={()=>{light(item==="Light");oled(item==="AMOLED")}}>
              {item==="Light"?<Sun size={16}/>:item==="Dark"?<Moon size={16}/>:<SunMoon size={16}/>}{item}
            </button>)}</div>
        </fieldset>
        <fieldset><legend>Personal banner</legend>
          <div className="display-choices">{["Harbour","Ember","Orchid"].map(item=>
            <button className="ad-btn" aria-pressed={banner===item} key={item} onClick={()=>{choose(item);try{localStorage.setItem("hd.banner",item)}catch{}}}>
              <i data-swatch={item} aria-hidden="true">{banner===item&&<Check size={14}/>}</i>{item}
            </button>)}</div>
        </fieldset>
        <div className="display-options">
          <button type="button" aria-pressed={moving} disabled={lite||reduced} onClick={toggleMotion}>
            <Activity size={17}/><span>Motion <small>{reduced?"Device requests reduced motion":lite?"Off in performance mode":"Control interface animations"}</small></span>
            <i aria-hidden="true"/>
          </button>
          <button type="button" aria-pressed={lite} onClick={()=>lean(!lite)}>
            <Zap size={17}/><span>Performance mode<small>Reduce visual effects</small></span><i aria-hidden="true"/>
          </button>
        </div>
        <button className="ad-btn ad-go" onClick={close}><Check size={17}/>Done</button>
      </section>}
    </header>
    {children&&<div className="game-tools">{children}</div>}
  </>;
}
