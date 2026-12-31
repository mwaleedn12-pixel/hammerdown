import type {Ball,Match,Plan} from "./tournament";

export type Spot=[number,number];
export const deliveries=["Stock","Yorker","Bouncer","Swing","Spin"] as const;
export type Delivery=typeof deliveries[number];
export type OverPlan={delivery:Delivery;spots:Spot[]};
// Ground space, measured from the centre in units of the boundary radius.
export const radius=([x,y]:Spot)=>Math.hypot((x-215)/198,(y-156)/138);
export function presetField(power:boolean):Spot[]{
  return [[168,112],[277,117],[131,142],[302,159],[143,184],[272,201],
    power?[183,212]:[151,263],power?[288,184]:[362,207],[91,89]];
}
export const outside=(spots:Spot[])=>spots.filter(p=>radius(p)>.49).length;
export function validField(spots:unknown,power:boolean):spots is Spot[]{
  return Array.isArray(spots)&&spots.length===9&&spots.every((p,i)=>
    Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&radius(p as Spot)<.95&&
    !(Math.abs(p[0]-215)<23&&p[1]>87&&p[1]<220)&&Math.hypot(p[0]-215,p[1]-72)>19&&
    spots.slice(0,i).every(q=>Math.hypot(q[0]-p[0],q[1]-p[1])>16)
  )&&outside(spots)<=(power?2:5);
}
export function legalDelivery(value:unknown,style=""):Delivery{
  const spin=/spin|break|orthodox|slow|chinaman/i.test(style);
  return deliveries.find(v=>v===value&&(v==="Stock"||spin===(v==="Spin")))??"Stock";
}
export function shotAngle(seed:number,position:number){
  const p=Math.sin((seed%100003+position*3761)*.7823)*32768;
  return (p-Math.floor(p))*Math.PI*2;
}
// Only the batting side may challenge a catch or LBW. Retain successful reviews.
export function appeal(game:Match,plan:Plan,at:number){
  if(at<1||plan.reviews?.[at])return;
  const split=game.first.balls.length;
  const innings=at<=split?game.first:game.second;
  const count=at<=split?at:at-split,ball=innings.balls[count-1];
  if(!ball?.out||!["Caught","LBW"].includes(ball.dismissal??""))return;
  const left=2-innings.balls.slice(0,count-1).filter(b=>b.review==="Upheld").length;
  if(left>0)return {team:innings.team,ball,left};
}
export function nextAppeal(game:Match,plan:Plan,from:number,end:number){
  for(let at=Math.max(1,from);at<=end;at++)if(appeal(game,plan,at))return at;
}
export function playerEnergy(balls:Ball[],player:string,initial=100){
  let spent=0;
  for(const b of balls)spent+=b.bowl===player?1.2:b.bat===player ? .35 : 0;
  return Math.max(0,Math.round(initial-spent));
}
