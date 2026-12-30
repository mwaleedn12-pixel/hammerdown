import {useEffect,useState} from "react";
import {Globe,Lock,Users} from "lucide-react";
import {careerApi} from "@/lib/careerApi";

const choices=[
  ["private","Unlisted",Lock],["watch","Public viewing",Globe],["open","Open teams",Users]
] as const;
type Access=typeof choices[number][0];

export default function RoomVisibility({id}:{id:string}){
  const [current,setCurrent]=useState<Access>(),[access,select]=useState<Access>("private");
  const [busy,wait]=useState(false),[message,tell]=useState("");
  useEffect(()=>{
    let active=true;
    setCurrent(undefined);tell("");
    careerApi<Access>("hd_visibility",{r:id}).then(value=>{
      if(active){setCurrent(value);select(value)}
    }).catch(e=>{if(active)tell(e.message)});
    return ()=>{active=false};
  },[id]);
  async function save(){
    tell("");wait(true);
    try{
      setCurrent(await careerApi<Access>("hd_visibility",{r:id,visibility:access}));
      tell("Visibility saved.");
    }catch(e){tell((e as Error).message)}finally{wait(false)}
  }
  return <details className="ad-panel" style={{padding:"14px 18px"}}>
    <summary style={{cursor:"pointer"}}>Room directory · {choices.find(([key])=>key===current)?.[1]??(message?"Unavailable":"Checking…")}</summary>
    {current&&<>
      <p className="ad-sub">Listing lets anyone watch this room and see team and owner names. Open teams lets signed-in users claim free franchises before play starts. Teams with active invitations stay reserved.</p>
      <div className="ad-wrap">{choices.map(([key,title,Icon])=><button key={key} className={"ad-btn"+(access===key?" ad-go":"")} aria-pressed={access===key} disabled={busy} onClick={()=>select(key)}><Icon/>{title}</button>)}
        <button className="ad-btn" disabled={busy||access===current} onClick={save}>Save visibility</button>
        <a className="ad-btn" href="/career" target="_blank" rel="noopener">Browse rooms ↗</a>
      </div>
    </>}
    {message&&<p role="status">{message}</p>}
  </details>;
}
