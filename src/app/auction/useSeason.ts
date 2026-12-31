import {useEffect,useMemo,useState} from "react";
import {season,type Tournament} from "@/lib/tournament";
import type {Player} from "@/types/auction";

type Standings=ReturnType<typeof season>;
export function useSeason(t:Tournament|undefined,players:Player[]){
  // Exclude the running clock, unfinished tactical edits and the rest of the catalogue.
  const roster=useMemo(()=>{
    if(!t)return [];
    const ids=new Set(t.sides.flatMap(s=>s.xi.concat(s.bench??[])));
    return players.filter(p=>ids.has(p.id)).map(({id,primaryRole,battingStyle,bowlingStyle,ratings,lastPSLPrice,basePrice,isOverseas,isUncapped})=>
      ({id,primaryRole,battingStyle,bowlingStyle,ratings,lastPSLPrice,basePrice,isOverseas,isUncapped}));
  },[players,t?.sides]);
  const inputs=useMemo(()=>{
    if(!t)return null;
    const plans=Object.fromEntries(Object.entries(t.plans??{}).filter(([i])=>Number(i)<t.played));
    return JSON.stringify([{friendly:t.friendly,detail:t.detail,conditions:t.conditions,seed:t.seed,played:t.played,sides:t.sides,defaultPitch:t.defaultPitch,plans},roster]);
  },[t?.friendly,t?.detail,t?.conditions,t?.seed,t?.played,t?.sides,t?.defaultPitch,t?.plans,roster]);
  const job=useMemo(()=>inputs?JSON.parse(inputs) as Parameters<typeof season>:null,[inputs]);
  const background=job&&job[0].played>=6&&typeof Worker!=="undefined";
  const direct=useMemo(()=>job&&!background?season(...job):null,[job,background]);
  const [done,set]=useState<{job:Parameters<typeof season>;result:Standings}>();
  useEffect(()=>{
    if(!job||!background)return;
    let active=true,worker:Worker|undefined;
    const finish=(result?:Standings)=>{
      if(!active)return;
      active=false;
      worker?.terminate();
      set({job,result:result??season(...job)});
    };
    import("@/lib/startSeasonWorker").then(({startSeasonWorker})=>{
      if(!active)return;
      worker=startSeasonWorker();
      worker.onmessage=e=>finish(e.data);
      worker.onerror=e=>{e.preventDefault();finish()};
      worker.onmessageerror=()=>finish();
      worker.postMessage(job);
    }).catch(()=>finish());
    return ()=>{active=false;worker?.terminate()};
  },[job,background]);
  return direct??(done&&done.job===job?done.result:null);
}
