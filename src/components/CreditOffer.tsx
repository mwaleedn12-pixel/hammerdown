import { Minus, Plus } from "lucide-react";

type Props = {
  title: string;
  value: number;
  maximum: number;
  reserve: number;
  disabled?: boolean;
  onChange: (value:number)=>void;
};

export function CreditOffer({title,value,maximum,reserve,disabled,onChange}:Props){
  return <div className="credit-offer" role="group" aria-label={title}>
    <div className="credit-heading">
      <b>{title}</b>
      <span><strong>{value}</strong> / {maximum} credits</span>
    </div>
    <div className="credit-adjust">
      <button type="button" className="ad-btn" aria-label="Reduce offer" disabled={disabled||value<=1}
        onClick={()=>onChange(value-1)}><Minus size={18}/></button>
      <input aria-label="Offer in credits" type="range" disabled={disabled||maximum<=1}
        min={1} max={maximum} value={value} onChange={e=>onChange(e.currentTarget.valueAsNumber)}/>
      <button type="button" className="ad-btn" aria-label="Increase offer" disabled={disabled||value>=maximum}
        onClick={()=>onChange(value+1)}><Plus size={18}/></button>
    </div>
    <small>{reserve>0?reserve+" "+(reserve===1?"credit":"credits")+" reserved for remaining picks":"Final pick · Full balance available"}</small>
  </div>;
}
