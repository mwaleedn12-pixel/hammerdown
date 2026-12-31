export const tier=(xp:number)=>["Bronze","Silver","Gold","Platinum","Diamond","Elite"][[0,100,300,600,1000,1600].filter(x=>xp>=x).length-1];
export const points=(played:number,wins:number,titles:number)=>played*20+wins*10+titles*100;
