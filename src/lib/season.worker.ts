import {season} from "./tournament";

self.onmessage=(event:MessageEvent<Parameters<typeof season>>)=>{
  self.postMessage(season(...event.data));
};
