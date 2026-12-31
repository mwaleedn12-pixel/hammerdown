export const ranks=[
  {name:"Bronze",xp:0,color:"#ef995d"},
  {name:"Silver",xp:100,color:"#a6c4e4"},
  {name:"Gold",xp:300,color:"#ffc649"},
  {name:"Platinum",xp:600,color:"#4adcb8"},
  {name:"Diamond",xp:1000,color:"#48b5ff"},
  {name:"Elite",xp:1600,color:"#c890ff"}
];
export const rankIndex=(xp:number)=>Math.max(0,ranks.filter(r=>xp>=r.xp).length-1);
export const tier=(xp:number)=>ranks[rankIndex(xp)].name;
export const points=(played:number,wins:number,titles:number)=>played*20+wins*10+titles*100;
