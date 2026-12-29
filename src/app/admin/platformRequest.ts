import {getSupabase} from "@/lib/supabase";
import {baseline, validateDefaults, SUPPORT, type Defaults} from "@/lib/platform";

export type PlatformData={config:Defaults;storage:string;elevated:boolean};
export async function platformRequest(config?:Defaults):Promise<PlatformData>{
  const db=getSupabase();
  if(!db)throw Error("Supabase is unavailable.");
  // Use the signed-in connection. The platform policies check auth.uid(),
  // the account role and confirmed support address again on every write.
  const [account,role]=await Promise.all([db.auth.getUser(),db.rpc("psl_my_role")]);
  const user=account.data.user;
  if(account.error || !user?.email_confirmed_at)throw Error("Confirm your email and sign in again.");
  if(role.error || role.data!=="admin")throw Error("Could not verify auctioneer access.");
  const elevated=user.email?.trim().toLowerCase()===SUPPORT;
  if(config){
    if(!elevated)throw Error("Super Admin access is required.");
    const issue=validateDefaults(config);
    if(issue)throw Error(issue);
    if(JSON.stringify(config).length>3500000)throw Error("Photo storage limit reached. Use smaller pictures.");
  }
  const table=db.from("psl_platform_defaults");
  const result=config ? await table.upsert({id:1,config}).select("config").single()
    : await table.select("config").eq("id",1).maybeSingle();
  if(result.error)throw Error("Could not access shared settings. Check Supabase and retry.");
  const saved={...baseline,...result.data?.config};
  const issue=validateDefaults(saved);
  if(issue)throw Error("Check saved settings. "+issue);
  return {config:saved,elevated,storage:"Supabase"};
}
