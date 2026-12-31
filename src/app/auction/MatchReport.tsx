import {memo,useMemo} from "react";
import {Activity,Target,Users} from "lucide-react";
import {figures,overs} from "@/lib/matchStats";
import type {Match} from "@/lib/tournament";
import type {Player} from "@/types/auction";

export const MatchReport=memo(function MatchReport({game,names}:{game:Match;names:Map<string,Player>}){
  const story=useMemo(()=>{
    let partnership=-1,pair:string[]=[],best="",impact=-Infinity,moment="",peak=-Infinity;
    for(const [n,innings] of Array.from([game.first,game.second].entries())){
      let start=0;
      const bowlers=figures(innings.balls).bowling;
      for(const [id,b] of Array.from(bowlers)){
        const score=b.wickets*30+b.balls*1.5-b.runs;
        if(score>impact){
          impact=score;
          best=names.get(id)?.name+" · "+b.wickets+"/"+b.runs+" ("+overs(b.balls)+")";
        }
      }
      for(const [j,b] of Array.from(innings.balls.entries())){
        const stand=b.score-start;
        if(stand>partnership){partnership=stand;pair=[b.bat,b.partner]}
        if(b.out)start=b.score;
        const winningPlay=(innings.team===game.winner?!b.out&&b.runs>=4:b.out);
        if(!winningPlay)continue;
        const weight=(b.out?6:b.runs)*(1+j/120)+(n?2:0)+(b.out?stand/10:0);
        if(weight>peak){
          peak=weight;
          moment=(n?"Chase":"First innings")+" · "+overs(j+1)+" · "+names.get(b.bat)?.name+(b.out?" "+(b.dismissal?.toLowerCase()??"dismissed"):" hits "+b.runs);
        }
      }
    }
    return {best,moment,stand:pair.map(id=>names.get(id)?.name).join(" & ")+" · "+partnership+" runs"};
  },[game,names]);
  return <div className="mc-report">
    <div><small><Activity/>Turning point</small><b>{story.moment||"No standout delivery"}</b></div>
    <div><small><Users/>Best partnership</small><b>{story.stand}</b></div>
    <div><small><Target/>Best spell</small><b>{story.best}</b></div>
  </div>;
});
