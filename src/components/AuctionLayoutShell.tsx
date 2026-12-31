"use client";

import Link from "next/link";
import React from "react";
import { usePathname } from "next/navigation";
import { useAuction } from "@/context/AuctionContext";
import { stadiumSurface } from "@/lib/stadiumSurface";
import { Navbar } from "./Navbar";
import {getSupabase} from "@/lib/supabase";

type Service={announcement:string;maintenance:boolean;suspended:boolean;operator:boolean};
function useServiceStatus(){
  const [status,setStatus]=React.useState<Service>();
  React.useEffect(()=>{
    const db=getSupabase();
    if(!db)return;
    let alive=true,unavailable=false,version=0;
    async function load(){
      if(!alive || unavailable || document.hidden || !db)return;
      const run=++version;
      try{
        const {data,error}=await db.rpc("hd_service_status");
        if(error?.code==="PGRST202")unavailable=true;
        if(alive && version===run && data && !error)setStatus(data);
      }catch{/* An unreachable notice must not interrupt a live room. */}
    }
    const {data}=db.auth.onAuthStateChange((event)=>{
      if(event==="SIGNED_OUT" || event==="SIGNED_IN" || event==="INITIAL_SESSION"){
        version++;
        if(event==="SIGNED_OUT")setStatus(undefined);
        setTimeout(()=>void load(),0);
      }
    });
    const timer=setInterval(load,60000);
    document.addEventListener("visibilitychange",load);
    return ()=>{alive=false;data.subscription.unsubscribe();clearInterval(timer);document.removeEventListener("visibilitychange",load)};
  },[]);
  return status;
}

export const AuctionLayoutShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { role, activeFranchise, themeMode, authIssue, logoutToSpectator } = useAuction();
  const pathname = usePathname();
  const isDark = themeMode === "broadcast_dark";
  const service=useServiceStatus();

  // Landing page gets fullscreen treatment — no navbar/footer
  const isLandingPage = pathname === "/career" || pathname === "/practice" || pathname === "/league" || pathname === "/arena" || pathname === "/" || pathname === "/admin" || pathname === "/auction" || pathname === "/join" || pathname === "/account" || pathname === "/reset-password";

  if(authIssue && pathname!=="/reset-password")return <main className="min-h-screen bg-slate-950 text-white grid place-items-center">
    <div role="alert" className="p-8 rounded-2xl bg-slate-900">{authIssue}
    <div className="flex gap-6 mt-5"><button onClick={()=>location.reload()}>Retry</button>
    <button onClick={logoutToSpectator}>Sign out</button></div></div></main>;

  if (isLandingPage) {
    const blocked=service && !service.operator && (service.suspended || service.maintenance);
    if(blocked && (pathname==="/career" || pathname==="/admin" || pathname==="/auction" || pathname==="/join"))
      return <main className="min-h-screen bg-slate-950 text-white grid place-items-center">
        <section className="max-w-lg p-8 rounded-2xl bg-slate-900" role="alert">
          <h1 className="text-2xl font-bold">{service.suspended?"Auction access suspended":"Maintenance in progress"}</h1>
          <p className="my-4">{service.suspended?"Contact support.hammerdown@gmail.com to review your account.":service.announcement||"Please check back soon."}</p>
          <div className="flex gap-6"><Link href="/">Home</Link><button onClick={()=>location.reload()}>Retry</button>
            <button onClick={logoutToSpectator}>Sign out</button></div>
        </section>
      </main>;
    return <>{service && (service.announcement || service.maintenance) &&
      <div className="relative z-10 bg-sky-100 text-sky-950 text-center font-semibold p-2 break-words" role="status">
        {service.maintenance && "Maintenance mode · "}{service.announcement||"Auction access is paused."}
      </div>}{children}</>;
  }

  return (
    <div
      className={`min-h-screen flex flex-col transition-colors duration-300 selection:bg-emerald-500 selection:text-white ${
        isDark ? "bg-[#070b14] text-slate-100" : "bg-slate-50 text-slate-900"
      }`}
      style={{
        ...stadiumSurface(role === "team_owner" ? activeFranchise : undefined),
      }}
    >
      <Navbar />
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5">
        <Link className="mb-4 inline-flex items-center gap-2 rounded-xl border border-current/20 px-4 py-2 text-sm font-semibold hover:bg-sky-400/15" href={role==="admin"?"/admin":role==="team_owner"?"/auction#squad":"/auction?role=spectator"}>
          ← Back to {role==="spectator"?"viewer access":"dashboard"}
        </Link>
        {children}
      </main>
      <footer
        className={`border-t py-4 text-center text-xs shadow-inner transition-colors ${
          isDark ? "border-slate-800/80 bg-slate-950/80 text-slate-400" : "border-slate-200 bg-white text-slate-500"
        }`}
      >
        <p className={`font-bold ${isDark ? "text-slate-300" : "text-slate-700"}`}>
          HBL PSL 12 Live Mock Auction Arena
        </p>
        <p className={`text-[11px] mt-0.5 ${isDark ? "text-slate-500" : "text-slate-400"}`}>
          Live Real-Time Multi-Device Virtual Player Auction &amp; Franchise Squad Management
        </p>
      </footer>
    </div>
  );
};
