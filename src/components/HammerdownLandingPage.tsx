import {ContinuePlay} from "@/components/ContinuePlay";
import {CompetitionModes} from "./CompetitionModes";
import { palette } from "@/data/initialFranchises";
import type { CSSProperties } from "react";
import { ArrowRight, BookCopy, FileKey, FileSpreadsheet, Gavel, LayoutGrid, Mail, Pencil, Signal, Trophy, UserRound, UsersRound, Zap, type LucideIcon } from "lucide-react";
import type { Franchise } from "@/types/auction";
import { HammerdownArtwork } from "./HammerdownArtwork";
import { InfoLink, Reviews, contactEmail, composeMail } from "./HammerdownFrame";
import { Tilt, useReveals } from "./HammerdownMotion";

type LandingProps = {
  franchises: Franchise[];
  onSignUp: () => void;
  onJoinTeam: () => void;
  onWatchLive: () => void;
};

const crestColors = Object.entries(palette).map(([id, [color]]) => [id, color]);

type Item = [LucideIcon, string, string];
const steps: Item[] = [
  [UserRound, "Sign up free", "Start a PSL mock auction."],
  [FileSpreadsheet, "Set it up", "Players from a catalogue with their photos, or from Excel. Base prices, squad rules and retentions. The setup guide shows every step."],
  [UsersRound, "Invite owners", "One owner per team, invited by private link. They see the players, the rules and their squad before the start."],
  [Gavel, "Go live", "The room on the big screen, owners bidding from their phones, every bid, sale and purse updates for everyone at once."],
];
const features: Item[] = [
  [Gavel, "Automatic Sold/Unsold", "Each bid resets the clock. The auctioneer can let the timer close the lot."],
  [Zap, "Player openings", "By category, highest price first or at random, with an unsold round at the end."],
  [BookCopy, "Player catalogues", "A whole league’s players with their photos, in one go."],
  [FileKey, "Retentions and direct signings", "Signed before the auction, within each team’s budget."],
  [Signal, "Bids from any phone", "Every bid, sale and purse live on every screen."],
  [LayoutGrid, "Made for the big screen", "Full screen with team colours and sound, ready to share."],
  [Pencil, "Playing XIs and squads", "Owners pick their XI and download their squad as a picture."],
  [Trophy, "Results", "Every sale and squad at the end, with a CSV download."],
];

function Highlights({ items, numbered = false }: { items: Item[]; numbered?: boolean }) {
  return (
    <ul className={numbered ? "hd-grid hd-steps" : "hd-grid hd-features"}>
      {items.map(([Icon, title, detail], i) => (
        <li key={title} data-reveal={numbered ? i * 100 : i % 4 * 60}>
          <article>
            {numbered && <span className="hd-number">0{i + 1}</span>}
            <span className="hd-icon"><Icon size={numbered ? 21 : 18} strokeWidth={1.6} /></span>
            <h3>{title}</h3>
            <p>{detail}</p>
          </article>
        </li>
      ))}
    </ul>
  );
}

function EmailCard() {
  const card = (
    <>
      <span className="hd-icon"><Mail size={20} /></span>
      <span><small>EMAIL</small><strong>{contactEmail || "Email address will be added soon"}</strong></span>
      <ArrowRight size={17} />
    </>
  );
  return contactEmail
    ? <a className="hd-email" href={composeMail} target="_blank" rel="noopener noreferrer">{card}</a>
    : <div className="hd-email">{card}</div>;
}

export function HammerdownLandingPage({ franchises, onSignUp, onJoinTeam, onWatchLive }: LandingProps) {
  const main = useReveals();
  return (
    <main className="hd-content" ref={main}>
      <section className="hd-hero">
        <div className="hd-copy">
          <span className="hd-eyebrow">Cricket manager · Auctions & drafts</span>
          <h1>Outsmart. Outbid. <span>Outplay.</span></h1>
          <p>Build your squad in an auction or draft. Pick your XI and captain the team through a T20 season.</p>
          <ContinuePlay/>
          <div className="hd-start-actions">
            <button className="hd-cta" onClick={()=>document.getElementById("play")?.focus()}>Choose a mode <ArrowRight size={17}/></button>
            <a href="/practice#quick" className="hd-try"><Zap size={16}/> Quick play</a>
          </div>
          <ul className="hd-promises">
            <li><button onClick={onJoinTeam}><UsersRound size={16}/> Join with invite</button></li>
            <li><button onClick={onWatchLive}><Signal size={16}/> Watch live</button></li>
            <li><button onClick={onSignUp}><UserRound size={16}/> Sign up free</button></li>
          </ul>
        </div>
        <div className="hd-hero-art"><HammerdownArtwork /></div>
      </section>

      <CompetitionModes/>
      <section className="hd-league">
        <div data-reveal="0">
          <span className="hd-plate"><img src="/hammerdown/psl.png" alt="HBL PSL" /></span>
          <span className="hd-eyebrow">Own the Game.</span><h2>Pick your league</h2>
          <p>Run a PSL draft, bid in the IPL or combine leagues in an International auction.</p>
        </div>
        <ul className="hd-crests">
          {crestColors.map(([id, color], i) => {
            const team = franchises.find(franchise => franchise.id === id);
            if (!team) return null;
            const name = id === "hhk" ? "Hyderabad Kingsmen" : team.name;
            return (
              <li key={id} style={{ "--team": color } as CSSProperties} data-reveal={i * 50}>
                <button onClick={onJoinTeam} title="Join as team owner" aria-label={name + " — join as team owner"}>
                  <span><img src={"/team-logos/" + id + ".png"} alt="" /></span>{name}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="hd-how">
        <span className="hd-eyebrow">Built by Bids.</span><h2>How it works</h2>
        <Highlights items={steps} numbered />
      </section>
      <section className="hd-room">
        <span className="hd-eyebrow">Let the Hammer Decide.</span><h2>The room <span className="hd-chip">Sample</span></h2>
        <div data-reveal="0">
          <Tilt room>
            <button onClick={onWatchLive} aria-label="Watch live as spectator" title="Watch live as spectator">
              <span className="hd-shot hd-desktop-shot"><img width="2304" height="1584" loading="lazy" src="/hammerdown/room.webp" alt="Auction room featuring Babar Azam and a Peshawar Zalmi bid" /></span>
              <span className="hd-shot hd-phone-shot"><img width="780" height="1560" loading="lazy" src="/hammerdown/phone.webp" alt="Mobile bidding view" /></span>
            </button>
          </Tilt>
        </div>
      </section>
      <section className="hd-benefits">
        <span className="hd-eyebrow">Bid Beyond Limits.</span><h2>What you get</h2>
        <Highlights items={features} />
      </section>
      <section className="hd-feedback">
        <span className="hd-eyebrow">Every Bid. Every Battle.</span><h2>Latest reviews</h2>
        <Reviews />
        <InfoLink type="Reviews">See all reviews <ArrowRight size={14} /></InfoLink>
      </section>
      <section id="contact" className="hd-contact">
        <span className="hd-eyebrow">Outsmart. Outbid. Outplay.</span><h2 tabIndex={-1} id="contact-title">Contact us</h2>
        <p>Questions, or help with your auction? Reach the platform administrator.</p>
        <span className="hd-chip">Platform administrator</span>
        <EmailCard />
      </section>
    </main>
  );
}
