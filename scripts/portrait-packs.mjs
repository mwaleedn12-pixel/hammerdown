import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

// Bundle the existing thumbnail bytes, not the original photos. Group near
// neighbours in A-Z views, also when the two leagues are interleaved.
export function buildPortraitPacks() {
  const read=name=>JSON.parse(readFileSync(new URL("../src/data/"+name+".json",import.meta.url),"utf8"));
  const retained=read("iplRetained").map(({name})=>({
    name,photoUrl:"/ipl/retained/"+name.toLowerCase().replace(/[^a-z0-9]+/g,"-")+".webp"
  }));
  const players=read("iplPortraits").map(([id,name])=>({name,photoUrl:"/ipl/players/"+id+".webp"}));
  const rows=[...read("psl12"),...read("pslAdditions"),...retained,...players]
    .filter(p=>p.photoUrl).map(p=>({name:p.name.toLowerCase(),url:p.photoUrl}))
    .sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
  const folder=new URL("../public/portrait-packs/",import.meta.url);
  mkdirSync(folder,{recursive:true});
  const groups=[];
  for(let i=0;i<rows.length;){
    const start=i;
    const pack={};
    do {
      const {url}=rows[i++];
      const file=new URL("../public/thumbnails"+url+".webp",import.meta.url);
      if(existsSync(file))pack[url]=readFileSync(file).toString("base64");
    }while(i<rows.length && (i-start<18 || rows[i].name===rows[i-1].name));
    const json=JSON.stringify(pack);
    const id=createHash("sha256").update(json).digest("hex").slice(0,20);
    const dest=new URL(id+".json",folder);
    if(!existsSync(dest))writeFileSync(dest,json);
    groups.push([rows[i-1].name,id]);
  }
  return groups;
}
