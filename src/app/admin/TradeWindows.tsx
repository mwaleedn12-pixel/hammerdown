import { useState } from "react";
import { ArrowRightLeft, CalendarClock, Coins, HandCoins, Repeat2, Trophy } from "lucide-react";
import { formats, tradeRules, validTradeRules, type TradeRules } from "@/lib/tradeRules";
import { useDesk } from "./model";
import { Actions, ModalBox } from "./ui";

const windows = [
  ["allowTradesBeforeAuction","Pre-auction trades","Before the auction starts", CalendarClock],
  ["allowTradesAfterAuction","Post-auction trades","After the auction ends", Trophy],
] as const;
const types = [
  ["Player for player","Exchange players with no cash payment.", Repeat2],
  ["Player for cash","One team buys players from the other.", Coins],
  ["Player for player + cash","Exchange players with a cash adjustment.", HandCoins],
] as const;

export function TradeOptions({rules,set,locked=false}:{
  rules:TradeRules; set:(value:TradeRules)=>void; locked?:boolean;
}) {
  const count=formats.filter(key=>rules.tradeFormats[key]).length;
  return <div className="hd-trade-rules">
    <fieldset className="ad-inset">
      <legend><CalendarClock/>Trade windows</legend>
      {windows.map(([key,label,hint,Icon])=>{
        const fixed=locked && key==="allowTradesBeforeAuction";
        return <label key={key} data-checked={rules[key]}>
          <Icon/><span><strong>{label}</strong><small>{fixed?"Locked since the auction started":hint}</small></span>
          <input type="checkbox" aria-label={label} disabled={fixed} checked={rules[key]}
            onChange={e=>set({...rules,[key]:e.target.checked})}/>
        </label>;
      })}
    </fieldset>
    <fieldset className="ad-inset">
      <legend><ArrowRightLeft/>Allowed trades <small>{count} / 3</small></legend>
      {formats.map((key,i)=>{
        const [label,hint,Icon]=types[i];
        return <label key={key} data-checked={rules.tradeFormats[key]}>
          <Icon/><span><strong>{label}</strong><small>{hint}</small></span>
          <input type="checkbox" aria-label={label} checked={rules.tradeFormats[key]}
            onChange={e=>set({...rules,tradeFormats:{...rules.tradeFormats,[key]:e.target.checked}})}/>
        </label>;
      })}
    </fieldset>
    <small role="status">{!validTradeRules(rules)?"Select a trade type or turn off both windows.":
      !rules.allowTradesBeforeAuction && !rules.allowTradesAfterAuction?"Both trade windows are closed.":
      "Selected trade types apply to both windows."}</small>
  </div>;
}

export function TradeWindows() {
  const {room,save,locked}=useDesk();
  const [rules,set]=useState(()=>tradeRules(room.settings));
  return <ModalBox title="Trade settings">
    <TradeOptions rules={rules} set={set} locked={locked}/>
    <Actions label="Save trade rules" disabled={!validTradeRules(rules)}
      onSave={()=>save({settings:{...room.settings,...rules,
        allowTradesBeforeAuction:locked ? room.settings.allowTradesBeforeAuction : rules.allowTradesBeforeAuction}})}/>
  </ModalBox>;
}
