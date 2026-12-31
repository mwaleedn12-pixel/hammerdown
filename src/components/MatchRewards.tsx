import {useEffect,useState} from "react";
import {Award,ChevronRight} from "lucide-react";
import {type Run,saveRun} from "@/lib/rewards";
import {tier} from "@/lib/ownerLevel";

export function MatchRewards({id,team,name,games,champion,keepOpen}:Run & {keepOpen?:boolean}){
  const [result,show]=useState<Awaited<ReturnType<typeof saveRun>>|null>();
  useEffect(()=>{
    let active=true;
    saveRun({id,team,name,games,champion}).then(value=>{
      if(active)show(old=>old?.total===value.total?old:value);
    }).catch(()=>{if(active)show(null)});
    return ()=>{active=false};
  },[id,team,name,games,champion]);
  if(result===undefined)return null;
  return <a className="ad-btn reward-banner" href="/career#progress" target={keepOpen?"_blank":undefined} rel="noopener" title={keepOpen?"View rewards in a new tab":undefined}>
    <Award/>{result?<>{result.gain>0&&<b>+{result.gain} XP</b>} {tier(result.total)} · {result.total} XP
    {result.streak>1&&<span>{result.streak} wins in a row</span>}</>:"Couldn’t save XP on this device"}
    <span>Solo rewards</span><ChevronRight/>
  </a>;
}
