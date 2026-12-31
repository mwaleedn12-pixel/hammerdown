"use client";
import {StepBack} from "@/components/StepBack";


import { Ticket, ArrowRight } from "lucide-react";
import React, { useState } from "react";
import "../admin/admin.css";
import Link from "next/link";
import { DEFAULT_ROOM_ID, getSupabase, multiRoomEnabled, scoped } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { useAuction } from "@/context/AuctionContext";
import {
  HammerdownAuthPage,
  type HammerdownAuthMode,
} from "@/components/HammerdownAuthPage";
import { HammerdownFrame } from "@/components/HammerdownFrame";

const squadUrl = "/auction" + (scoped ? "?auction="+encodeURIComponent(DEFAULT_ROOM_ID) : "") + "#squad";
const inviteKey = scoped ? "pendingInvite."+DEFAULT_ROOM_ID : "pendingInvite";

function Invitation({ team, code }: { team: string; code: string }) {
  const app = useAuction(),
    router = useRouter();
  const [mode, change] = useState<HammerdownAuthMode>("login"),
    [name, setName] = useState(""),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [confirm, setConfirm] = useState("");
  const [error, fail] = useState(""),
    [success, info] = useState(""),
    [loading, wait] = useState(false);
  const [account,setAccount]=useState<{id:string;email:string}>();
  React.useEffect(()=>{
    let current=true;
    getSupabase()?.auth.getSession().then(({data})=>{
      const user=data.session?.user;
      if(current && user?.email)setAccount({id:user.id,email:user.email});
    }).catch(()=>{ /* The password form remains available. */ });
    return ()=>{current=false};
  },[]);
  const switchAccount=async()=>{
    wait(true);
    try {
      const result=await getSupabase()?.auth.signOut({scope:"local"});
      if(!result || result.error)throw Error();
      setAccount(undefined);
      setMode("login");
    } catch { fail("Unable to switch accounts. Please try again."); }
    finally {wait(false)}
  };
  const setMode = (m: HammerdownAuthMode) => {
    change(m);
    fail("");
    info("");
    setPassword("");
    setConfirm("");
  };
  const go = () => {
    sessionStorage.removeItem(inviteKey);
    router.replace(app.settings.draft?squadUrl.replace("#squad","#dashboard"):squadUrl);
  };
  return (
    <HammerdownFrame
      home={false}
      onBack={mode === "login" ? () => router.push("/#home") : undefined}
      onSignIn={() => setMode("login")}
      onSignUp={() => setMode("signup")}
    >
      <HammerdownAuthPage
        onBack={()=>{sessionStorage.removeItem(inviteKey);location.replace(code==="public-seat"?"/career":"/join")}}
        mode={mode}
        setMode={setMode}
        publicSeat={code==="public-seat"}
        invitedTeam={app.franchises.find((f) => f.id === team)?.name}
        invitedAccount={account?.email}
        switchAccount={switchAccount}
        name={name}
        setName={setName}
        email={email}
        setEmail={setEmail}
        password={password}
        setPassword={setPassword}
        confirmPassword={confirm}
        setConfirmPassword={setConfirm}
        whatsapp=""
        setWhatsapp={() => {}}
        loading={loading}
        offline={false}
        error={error}
        success={success}
        onSubmit={async (e) => {
          e.preventDefault();
          if (loading) return;
          fail("");
          info("");
          if (mode === "signup" && confirm !== password)
            return fail("Passwords do not match.");
          wait(true);
          try {
            const result =
              mode === "forgot"
                ? await app.sendPasswordReset(email)
                : mode === "login"
                  ? await app.loginWithAccount(email, password, "team_owner", {team,code,currentUserId:account?.id})
                  : await app.registerTeamOwner(
                      email,
                      password,
                      name,
                      code,
                      team,
                    );
            if (!result.success) fail(result.message);
            else if (mode === "forgot") info(result.message);
            else go();
          } catch {
            fail("Could not reach the account service. Check your connection and retry.");
          } finally {
            wait(false);
          }
        }}
      />
    </HammerdownFrame>
  );
}

export default function JoinAuctionPage() {
  const {
    authReady,
    franchises,
    role,
    authenticatedFranchiseId,
    settings,
  } = useAuction();
  const [invite, setInvite] = useState<{ team: string; code: string } | null>(
    null,
  );
  const [error, setError] = useState("");
  React.useEffect(() => {
    const readInvite = () => {
      const fragment = new URLSearchParams(location.hash.slice(1));
      const raw = fragment.has("invite") || fragment.has("team")
        ? fragment.toString() : sessionStorage.getItem(inviteKey) || "";
      const params = new URLSearchParams(raw);
      const team = params.get("team") || "", code = params.get("invite") || "";
      if (team && code) sessionStorage.setItem(inviteKey, new URLSearchParams({team,invite:code}).toString());
      else sessionStorage.removeItem(inviteKey);
      if (location.hash) history.replaceState(history.state, "", location.pathname+location.search);
      setInvite({ team, code });
    };
    readInvite();
    window.addEventListener("hashchange", readInvite);
    return () => window.removeEventListener("hashchange", readInvite);
  }, []);
  if (!invite || !authReady)
    return <main className="hd ad-empty">Opening invitation…</main>;
  if (
    !invite.code ||
    !franchises.some((t) => t.id === invite.team) ||
    settings.deleted
  )
    return (
      <HammerdownFrame home={false} onSignIn={() => location.assign("/")} onSignUp={() => location.assign("/#signup")}>
        <main className="hd-access hd-invite">
          <section className="hd-card">
            <div className="hd-pass"><span><Ticket size={20}/></span>FRANCHISE OWNER</div>
            <h1>Join a team<span>.</span></h1>
            <p className="hd-description">Paste the private link your auctioneer shared with you. Keep it between you and your team.</p>
            <form onSubmit={event => {
              event.preventDefault();
              const raw = String(new FormData(event.currentTarget).get("invitation")).trim();
              let url: URL;
              try { url = new URL(raw); }
              catch { return setError("Paste the complete team invitation link."); }
              const params = new URLSearchParams(url.hash.slice(1));
              const team = params.get("team"), code = params.get("invite");
              const auction=url.searchParams.get("auction");
              if(multiRoomEnabled && team && code && /^\/join\/?$/.test(url.pathname) && ["http:","https:"].includes(url.protocol) && (auction || scoped)){
                if(auction && !/^[a-f0-9-]{36}$/i.test(auction))return setError("Check the auction link and try again.");
                const route="/join"+(auction?"?auction="+encodeURIComponent(auction):"");
                location.assign(route+"#"+new URLSearchParams({team,invite:code}));return;
              }
              if (!["http:", "https:"].includes(url.protocol) || !/^\/join\/?$/.test(url.pathname) || !team || !code || !franchises.some(f => f.id === team))
                return setError("This invitation doesn't match an active team. Ask your auctioneer for a new link.");
              sessionStorage.setItem(inviteKey, new URLSearchParams({team,invite:code}).toString());
              setError("");
              setInvite({ team, code });
            }}>
              <div className="hd-field">
                <label htmlFor="invite-link">Team invitation link</label>
                <div><input required id="invite-link" name="invitation" autoComplete="off" type="password" placeholder="Paste your invitation here" /></div>
              </div>
              {(error || invite.code || (!scoped && settings.deleted)) && <p role="alert" className="hd-message">{settings.deleted && !scoped ? "No active auction." : error || "This team is no longer available."}</p>}
              <button className="hd-cta" disabled={!scoped && settings.deleted}>Continue <ArrowRight size={18} /></button>
            </form>
            <div className="hd-links"><StepBack fallback="/#login"/></div>
          </section>
        </main>
      </HammerdownFrame>
    );
  if (role !== "spectator")
    return (
      <main className="hd ad-empty">
        <div>
          <StepBack fallback={role==="admin"?"/admin":settings.draft?squadUrl.replace("#squad","#dashboard"):squadUrl}/>
          {authenticatedFranchiseId === invite.team ? (
            <Link
              href={settings.draft?squadUrl.replace("#squad","#dashboard"):squadUrl}
              onClick={() => sessionStorage.removeItem(inviteKey)}
            >
              {settings.draft?"Open draft dashboard":"Open my squad"} →
            </Link>
          ) : (
            <>
              <p>This account already has a different role or team in this {settings.draft?"draft":"auction"}.</p>
              <button className="ad-btn" onClick={async()=>{
                try {
                  const result=await getSupabase()?.auth.signOut({scope:"local"});
                  if(!result || result.error)throw Error();
                } catch { setError("Could not sign out. Please retry."); }
              }}>
                Sign out and use invitation
              </button>
              {error && <p role="alert">{error}</p>}
            </>
          )}
        </div>
      </main>
    );
  return <Invitation key={invite.team+invite.code} team={invite.team} code={invite.code} />;
}
