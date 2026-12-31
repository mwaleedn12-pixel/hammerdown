import {ChevronDown,Gamepad2,Medal,Radio,Target,Trophy} from "lucide-react";

export function PlayShortcuts(){
  return <details className="play-shortcuts">
    <summary><Gamepad2 size={18}/> More ways to play <ChevronDown size={16}/></summary>
    <nav aria-label="Play and records">
      <a href="/practice"><Target/>Practice</a>
      <a href="/arena"><Gamepad2/>Solo games</a>
      <a href="/league"><Radio/>Play online</a>
      <a href="/career#profile"><Medal/>Career</a>
      <a href="/career#rankings"><Trophy/>Rankings</a>
    </nav>
  </details>;
}
