export function startSeasonWorker(){
  return new Worker(new URL("./season.worker.ts",import.meta.url),{type:"module",name:"Hammerdown standings"});
}
