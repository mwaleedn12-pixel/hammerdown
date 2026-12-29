import { useRef, useState } from "react";
import type { Franchise } from "@/types/auction";
import { colors, code, teams } from "./model";
import { Crest } from "./ui";

// Keep the room snapshot small and store only a re-encoded raster, never an uploaded document.
async function crest(file:File) {
  if(!["image/png","image/jpeg","image/webp"].includes(file.type) || file.size>5*1024*1024)
    throw Error("Choose a PNG, JPG or WebP under 5 MB.");
  const bitmap=await createImageBitmap(file);
  try {
    const canvas=document.createElement("canvas");
    canvas.width=canvas.height=144;
    const scale=144/Math.max(bitmap.width,bitmap.height);
    const w=bitmap.width*scale,h=bitmap.height*scale;
    canvas.getContext("2d")!.drawImage(bitmap,(144-w)/2,(144-h)/2,w,h);
    return canvas.toDataURL("image/webp",.86);
  } finally {bitmap.close()}
}

export function CustomClub({clubs,add}:{clubs:Franchise[];add:(club:Franchise)=>void}){
  const [name,setName]=useState(""), [short,setShort]=useState("");
  const [primary,setPrimary]=useState("#34e8c1"),[secondary,setSecondary]=useState("#5154e8");
  const [logo,setLogo]=useState(""),[error,warn]=useState(""),[busy,loading]=useState(false);
  const file=useRef<HTMLInputElement>(null);
  const label=name.trim().replace(/\s+/g," ");
  const initials=short || (label.includes(" ")?label.split(" ").map(s=>s[0]).join(""):label.slice(0,3)).toUpperCase().slice(0,5);
  const team:Franchise={...teams[0],id:"preview",name:label,shortName:initials,city:label,logo,ownerName:"",
    isClaimed:false,primaryColor:primary,secondaryColor:secondary};
  const duplicate=clubs.some(t=>t.name.toLowerCase()===label.toLowerCase() || code(t).toUpperCase()===initials);
  return <details className="ad-inset hd-new-club">
    <summary>+ Add your own team</summary>
    <div className="ad-line ad-themed" style={colors(team)}>
      {logo && <Crest team={team}/>}<strong>{label || "Your team"}</strong><small>{initials}</small>
    </div>
    <div className="ad-duo">
      <label className="ad-field">Team name<input value={name} maxLength={48} onChange={e=>setName(e.target.value)} placeholder="City Strikers"/></label>
      <label className="ad-field">Short code<input value={short} maxLength={5} placeholder={initials || "CS"} onChange={e=>setShort(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,""))}/></label>
    </div>
    <label className="ad-field">Team logo<input ref={file} type="file" disabled={busy} accept="image/png,image/jpeg,image/webp" onChange={async e=>{
      const image=e.target.files?.[0];
      setLogo("");warn("");
      if(!image)return;
      loading(true);
      try {setLogo(await crest(image))}
      catch(err){warn(err instanceof Error && err.message.startsWith("Choose")?err.message:"This image could not be opened. Choose another logo.")}
      finally {loading(false)}
    }}/></label>
    <div className="ad-wrap">
      <label>Primary <input type="color" value={primary} onChange={e=>setPrimary(e.target.value)}/></label>
      <label>Accent <input type="color" value={secondary} onChange={e=>setSecondary(e.target.value)}/></label>
      <button type="button" className="ad-btn ad-go" disabled={busy || !logo || label.length<2 || !initials || duplicate}
        onClick={()=>{add({...team,id:"club-"+crypto.randomUUID()});setName("");setShort("");setLogo("");if(file.current)file.current.value=""}}>
        {busy?"Preparing logo…":"Add to selection"}
      </button>
    </div>
    {(error || duplicate) && <small role="alert">{error || "Choose a unique name and short code."}</small>}
    <small>Use Save teams below to confirm your selection.</small>
  </details>;
}
