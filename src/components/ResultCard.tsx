import {useState} from "react";
import {Download,Share2} from "lucide-react";

function drawCard(title:string,subtitle:string,lines:string[]){
  const canvas=document.createElement("canvas");
  canvas.width=1080;canvas.height=370+lines.length*84;
  const g=canvas.getContext("2d");
  if(!g)return;
  const gradient=g.createLinearGradient(0,0,1080,canvas.height);
  gradient.addColorStop(0,"#10213c");gradient.addColorStop(1,"#045459");
  g.fillStyle=gradient;g.fillRect(0,0,1080,canvas.height);
  g.fillStyle="#66ffe3";g.fillRect(0,0,1080,12);
  g.font="bold 30px sans-serif";g.fillText("HAMMERDOWN    /    T20 SIMULATION",64,88);
  g.font="bold 66px sans-serif";g.fillStyle="white";g.fillText(title,64,184,950);
  g.font="36px sans-serif";g.fillStyle="#ffbf86";g.fillText(subtitle,64,248,950);
  lines.forEach((text,i)=>{
    g.fillStyle="#ffffff0d";g.fillRect(60,298+i*84,960,76);
    g.fillStyle="white";g.fillText(text,86,348+i*84,910);
  });
  return canvas;
}

function download(url:string,title:string){
  const a=document.createElement("a");
  a.download="Hammerdown-"+title+".png";
  a.href=url;
  a.click();
}
export function downloadCard(title:string,subtitle:string,lines:string[]){
  const canvas=drawCard(title,subtitle,lines);
  if(canvas)download(canvas.toDataURL(),title);
}

export function ResultCard({title,subtitle,lines,label}:{title:string;subtitle:string;lines:string[];label:string}){
  const [error,tell]=useState(""),[busy,wait]=useState(false);
  async function exportCard(share:boolean){
    tell("");wait(true);
    try{
      const canvas=drawCard(title,subtitle,lines);
      if(!canvas)throw Error();
      const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done,"image/png"));
      if(!blob)throw Error();
      if(share){
        const files=[new File([blob],"Hammerdown-"+title+".png",{type:"image/png"})];
        if(navigator.canShare?.({files})){
          await navigator.share({title,files});
          return;
        }
        tell("Sharing unavailable here. Saved a PNG instead.");
      }
      const url=URL.createObjectURL(blob);
      download(url,title);
      setTimeout(()=>URL.revokeObjectURL(url),30000);
    }catch(e){
      if((e as Error).name!=="AbortError")tell(share?"Unable to share. Try downloading the card.":"Couldn’t save the image. Try again.");
    }finally{wait(false)}
  }
  return <div className="ad-wrap">
    <button className="ad-btn" disabled={busy} onClick={()=>exportCard(false)}><Download/>{label}</button>
    {typeof navigator!=="undefined"&&typeof navigator.canShare==="function"&&<button className="ad-btn" disabled={busy} onClick={()=>exportCard(true)}><Share2/>Share {label.toLowerCase()}</button>}
    {error&&<small role="status">{error}</small>}
  </div>;
}
