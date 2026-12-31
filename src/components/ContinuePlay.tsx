import {useEffect,useState} from "react";
import {ArrowRight,Play} from "lucide-react";

const key="hd.last.competition";
type Resume={id:string;type:string;at:number};
export function rememberRoom(id:string,type:"Tournament"|"Auction"|"Draft"){
  try{sessionStorage.setItem(key,JSON.stringify({id,type,at:Date.now()}))}catch{}
}
export function ContinuePlay({rooms}:{rooms?:string[]}){
  const [last,set]=useState<Resume>();
  useEffect(()=>{
    try{
      const data=JSON.parse(sessionStorage.getItem(key)??"null");
      if(data&&/^[\w-]{1,90}$/.test(data.id)&&["Auction","Draft","Tournament"].includes(data.type)&&Date.now()-data.at<86400000)set(data);
    }catch{}
  },[]);
  if(!last||rooms&&!rooms.includes(last.id))return null;
  return <a className="hd-continue" href={"/auction?auction="+encodeURIComponent(last.id)+(last.type==="Tournament"?"#tournament":"#room")}>
    <Play size={15}/> Continue playing · {last.type}<ArrowRight size={16}/>
  </a>;
}
