import {getSupabase,multiRoomEnabled} from "./supabase";
export async function careerApi<T>(name:string,args:Record<string,unknown>={}):Promise<T>{
  const db=getSupabase();
  if(!db||!multiRoomEnabled)throw Error("Shared careers require a multi-room Supabase connection.");
  const {data,error}=await db.rpc(name,args);
  if(error)throw Error(error.code==="PGRST202"?"Install the updated future-draft.sql to use shared careers.":error.message);
  return data as T;
}
