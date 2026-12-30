import {createContext, useContext, useEffect, useId, useState} from "react";
import {cachedThumbnail,portraitGroup,requestThumbnail} from "@/lib/portraitPacks";
import type {Player} from "@/types/auction";
import {playerColors} from "./PlayerIdentity";
import { FULL_CATALOGUE } from "@/data/initialPlayers";
import { iplPortrait } from "@/data/iplPortrait";

// Older rooms can contain a player from before their portrait was added.
type Portrait = Pick<Player,"id"|"name"|"nationality"|"photoUrl">;
export const PortraitList=createContext(false);
const legacy:Portrait[]=process.env.NEXT_PUBLIC_LEGACY_PORTRAITS
  ? JSON.parse(process.env.NEXT_PUBLIC_LEGACY_PORTRAITS).map(([id,name,nationality,url]:string[])=>({
    id,name,nationality,photoUrl:url||"/psl-additions/"+id+".webp",
  }))
  : require("../data/pslAdditions.json");
const portraits = new Map([...FULL_CATALOGUE,...legacy].filter(p => p.photoUrl).map(p => [p.id, p]));

export function portraitUrl(player: Player) {
  if (player.photoUrl) return player.photoUrl;
  const entry = portraits.get(player.id);
  return entry && entry.name === player.name && entry.nationality === player.nationality
    ? entry.photoUrl : iplPortrait(player.id, player.name, player.nationality);
}

// An illustrated cricket kit, never another player's face. One component handles
// both missing assets and broken image URLs across compact and full-size cards.
export function PlayerPortrait({player:p,className="",alt="",small=false}:{player:Player;className?:string;alt?:string;small?:boolean}){
  const [failed,fail]=useState("");
  const uid="kit"+useId().replace(/:/g,"");
  const original=portraitUrl(p);
  const list=useContext(PortraitList);
  const thumb=small && /^\/(psl12|psl-additions|ipl\/(retained|players))\/[\w.-]+\.(png|webp)$/i.test(original)
    ? "/thumbnails"+original+".webp" : "";
  const group=list && thumb ? portraitGroup(p.name) : undefined;
  const [result,setResult]=useState<{url:string;src:string}>();
  const packed=group ? (result?.url===original ? result.src : cachedThumbnail(group,original)) : "";
  useEffect(()=>{
    if(group && original && packed===undefined){
      return requestThumbnail(group,original,src=>setResult({url:original,src}));
    }
  },[group,original,packed]);
  const src=thumb && failed!==thumb && failed!==original ? thumb : original;
  const initials=p.name.replace(/\s*\(.+\)$/,"").trim().split(/\s+/).filter((_,i,a)=>!i||i===a.length-1).map(n=>n[0]).join("").toUpperCase();
  if(src && failed!==src) return <>
    {small && <span aria-hidden className="hd-photo-pending">{initials}</span>}
    {packed!==undefined && <img className={className} src={src===thumb && packed ? packed : src} alt={alt}
      loading={small && !list?"lazy":"eager"} decoding="async"
      onLoad={e=>{e.currentTarget.dataset.ready="true"}}
      onError={()=>fail(src)}/>}
  </>;
  const paint=(id:string)=>"url(#"+uid+id+")";
  return <svg className={"hp-portrait "+className} role="img" aria-label={p.name+" · illustrated cricket kit"}
    style={playerColors(p)} viewBox="0 0 120 140" preserveAspectRatio="xMidYMid slice">
    <defs>
      <linearGradient id={uid+"ground"} x1="0" x2="1" y1="0" y2="1">
        <stop stopColor="var(--tone)"/><stop offset=".58" stopColor="#152c49"/><stop offset="1" stopColor="#090e20"/>
      </linearGradient>
      <linearGradient id={uid+"kit"} x1="0" x2="1" y1="0" y2=".55">
        <stop stopColor="var(--tone)"/><stop offset=".46" stopColor="var(--tone)"/>
        <stop offset="1" stopColor="#081a35"/>
      </linearGradient>
      <linearGradient id={uid+"metal"} x2=".3" y2="1">
        <stop stopColor="#fff" stopOpacity=".75"/><stop offset=".4" stopColor="white" stopOpacity=".02"/>
        <stop offset="1" stopColor="#081628" stopOpacity=".68"/>
      </linearGradient>
    </defs>
    <path fill={paint("ground")} d="M0 0h120v140H0z"/>
    <path d="M0 98L85 0h18L0 120zm0 29L111 0h4L0 132z" fill="white" opacity=".09"/>
    <circle cx="62" cy="68" r="52" fill="var(--second)" opacity=".18"/>
    <circle cx="62" cy="68" r="49" fill="none" stroke="#fff" opacity=".27"/>
    <path d="M38 77h44l7 10 17 7q11 5 14 29v17H0v-19q4-23 16-28l17-6z" fill={paint("kit")}/>
    <path d="M0 119q8-16 27-18l8-16-18 7Q6 96 0 119m120 0q-8-16-27-18l-8-16 18 7q11 4 17 27" fill="var(--second)"/>
    <path d="M0 140v-19l22-16 3 35zm120 0v-19l-22-16-3 35" fill="#04112e" opacity=".45"/>
    <path d="M34 84l26 20 26-20-8-10H42z" fill="#0a1931" stroke="var(--second)" strokeWidth="3"/>
    <path d="M33 47Q28 82 56 90Q83 88 88 52Z" fill="#071428"/>
    <path d="M23 56Q20 16 58 16Q90 16 94 48L45 57 43 73H30Z" fill={paint("kit")} stroke="#eefaff" strokeOpacity=".72" strokeWidth="1.7"/>
    <path d="M23 56Q20 16 58 16Q90 16 94 48L45 57 43 73H30Z" fill={paint("metal")}/>
    <path d="M30 41Q37 22 58 22" fill="none" stroke="white" opacity=".55" strokeWidth="3" strokeLinecap="round"/>
    <path d="M71 29l2.5 5.5 6 .4-4.5 4 1.5 6-5.5-3.5-5.5 3.5 1.5-6-4.5-4 6-.4z" fill="var(--second)"/>
    <path d="M40 53q34-11 64-4l-3 5-61 4" fill="#0c1b31" stroke="var(--second)" strokeWidth="1.6"/>
    <circle cx="37" cy="59" r="9" fill="#172c48" stroke="#aed1eb" strokeWidth="2"/>
    <circle cx="37" cy="59" r="4" fill="#bbcfe2"/>
    <g fill="none" stroke="#d9e7f7" strokeLinecap="round" strokeWidth="2.7">
      <path d="M38 59l13 21q10 8 34 5l11-16-49-5M48 75l42 3M58 66l5 19m16-16-3 16"/>
    </g>
    <rect x="37" y="103" width="46" height="25" rx="7" fill="#081531" opacity=".78"/>
    <text x="60" y="122" textAnchor="middle" fontSize="20" fontWeight="900" fontFamily="Arial,sans-serif" fill="#fff">{initials}</text>
  </svg>;
}
