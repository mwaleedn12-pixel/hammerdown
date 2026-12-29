import type {Player} from "@/types/auction";
import additions from "@/data/internationalAdditions.json";

// The photo pack has no auction prices. Start at the lowest International tier.
// Nye Donald, Maxwell O'Dowd, Benjamin Lister and Thomas Charles Bruce already
// have league records under different names, so keep their original IDs and photos.
const internationalOnly: Player[] = additions.map(row => ({
  ...row,
  primaryRole:row.primaryRole as Player["primaryRole"],
  age:0, battingStyle:"", bowlingStyle:"",
  isOverseas:false,
  category:"Silver", basePrice:6e6, currentPrice:6e6,
  status:"upcoming", auctionRound:1,
}));

export function worldCatalogue(psl:Player[],ipl:Player[]){
  // One mock PKR ladder for the whole room. The two league catalogues stay untouched.
  const tier=(n:number)=>n>=150e5?420e5:n>=100e5?220e5:n>=50e5?110e5:60e5;
  const punctuation=new RegExp("[^\\p{L}\\p{N}|]","gu");
  const key=(p:Player)=>(p.name+"|"+p.nationality).trim().toLowerCase().normalize("NFD").replace(punctuation,"");
  const unique=new Map<string,Player>();
  const ids=new Set<string>();
  for(const [list,fromIPL] of [[psl,false],[ipl,true],[internationalOnly,false]] as const)for(const p of list){
    const k=key(p);
    const previous=unique.get(k);
    const basePrice=fromIPL?tier(p.basePrice):p.basePrice;
    const paid=p.lastPSLPrice;
    if(previous){
      if(!previous.photoUrl)previous.photoUrl=p.photoUrl;
      if(fromIPL && p.nationality==="India" && !previous.capStatusEdited && p.isUncapped!==undefined)
        previous.isUncapped=p.isUncapped;
      if(!previous.previousFranchiseId && p.previousFranchiseId)Object.assign(previous,{
        previousFranchiseId:p.previousFranchiseId,lastPSLTeam:p.lastPSLTeam,lastPSLPrice:paid
      });
      continue;
    }
    let id=p.id;
    while(ids.has(id))id="world-"+id;
    ids.add(id);
    unique.set(k,{...p,id,basePrice,currentPrice:basePrice,lastPSLPrice:paid,isOverseas:false});
  }
  return Array.from(unique.values()).sort((a,b)=>a.name.localeCompare(b.name));
}
export const worldOptions=(psl:Player[],ipl:Player[])=>[
  {id:"world",label:"International",players:worldCatalogue(psl,ipl)}
];
