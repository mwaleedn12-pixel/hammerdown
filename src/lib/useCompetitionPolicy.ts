import {useEffect,useState} from "react";
import {careerApi} from "./careerApi";
import {multiRoomEnabled} from "./supabase";

export type Policy={
  auctions:boolean; drafts:boolean; tournaments:boolean; listings:boolean;
  difficulty:"Easy"|"Medium"|"Hard"; seconds:number;
};
const fallback:Policy={auctions:true,drafts:true,tournaments:true,listings:true,difficulty:"Medium",seconds:30};

// A pre-migration workspace can still open the wizard. The server enforces access on writes.
export function useCompetitionPolicy(enabled=true){
  const [policy,set]=useState(fallback);
  useEffect(()=>{
    if(!multiRoomEnabled||!enabled)return;
    let active=true;
    careerApi<Policy>("hd_features").then(v=>{
      if(active&&v&&typeof v.auctions==="boolean")set(v);
    }).catch(()=>{});
    return ()=>{active=false};
  },[enabled]);
  return enabled?policy:fallback;
}
