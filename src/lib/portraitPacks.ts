type Pack=Record<string,string>;
type Receiver=(src:string)=>void;
type Entry={url:string;receive:Receiver};
const groups:[string,string][]=JSON.parse(process.env.NEXT_PUBLIC_PORTRAIT_GROUPS||"[]");
const cached=new Map<string,Pack>();
const pending=new Map<string,Set<Entry>>();

export function portraitGroup(name:string) {
  const key=name.toLowerCase();
  return groups.find(([last])=>key<=last)?.[1];
}

export function cachedThumbnail(group:string,url:string) {
  const pack=cached.get(group);
  if(!pack)return undefined;
  return pack[url] ? "data:image/webp;base64,"+pack[url] : "";
}

// Coalesce cards mounted together. Isolated search results are cheaper as
// individual files. Empty results fall back to the normal thumbnail path.
export function requestThumbnail(group:string,url:string,receive:Receiver){
  const ready=cachedThumbnail(group,url);
  if(ready!==undefined){receive(ready);return}
  const entry={url,receive};
  const existing=pending.get(group);
  const entries=existing??new Set<Entry>();
  entries.add(entry);
  if(!existing){
    pending.set(group,entries);
    queueMicrotask(async()=>{
      if(entries.size>=3){
        const controller=new AbortController();
        const timeout=setTimeout(()=>controller.abort(),3500);
        try{
          const response=await fetch("/portrait-packs/"+group+".json",{signal:controller.signal});
          if(response.ok)cached.set(group,await response.json());
        }catch{/* Transient network error: allow the individual files to load. */}
        finally{clearTimeout(timeout)}
      }
      pending.delete(group);
      entries.forEach(item=>item.receive(cachedThumbnail(group,item.url)??""));
    });
  }
  return ()=>{entries.delete(entry)};
}
