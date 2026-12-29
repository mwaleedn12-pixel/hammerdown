import { existsSync, readdirSync, readFileSync } from "node:fs";
import { buildPortraitPacks } from "./scripts/portrait-packs.mjs";
const readPlayers=name=>JSON.parse(readFileSync(new URL("./src/data/"+name+".json", import.meta.url),"utf8"));
const added=readPlayers("pslAdditions");
const awaitingPortrait=[...readPlayers("psl12"),...added].filter(p=>!p.photoUrl).map(p=>p.id);
// Older rooms only need the identity and path to recover a missing photo.
const portraits=added.filter(p=>p.photoUrl).map(p=>[p.id,p.name,p.nationality,
  p.photoUrl==="/psl-additions/"+p.id+".webp" ? "" : p.photoUrl]);
const folder = new URL("./public/anthems/", import.meta.url);
const clips = existsSync(folder) ? readdirSync(folder)
  .filter(file => /^[a-z0-9_-]+\.mp3$/.test(file))
  .map(file => file.slice(0, -4)) : [];

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: false,
  env: {
    NEXT_PUBLIC_SALE_CLIPS: clips.join(","),
    NEXT_PUBLIC_PENDING_PORTRAITS: awaitingPortrait.join(","),
    NEXT_PUBLIC_LEGACY_PORTRAITS: JSON.stringify(portraits),
  },
  async headers() {
    return ["thumbnails","psl12","psl-additions","international","ipl","flags","team-logos","anthems","hammerdown"].map(dir=>({
      source: "/"+dir+"/:file*",
      headers: [{key:"Cache-Control",value:"public, max-age=86400, stale-while-revalidate=604800"}],
    })).concat({source:"/portrait-packs/:file*",headers:[{key:"Cache-Control",value:"public, max-age=31536000, immutable"}]});
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
  },
};

export default function config(phase) {
  if(phase==="phase-production-build" || phase==="phase-development-server"){
    nextConfig.env.NEXT_PUBLIC_PORTRAIT_GROUPS=JSON.stringify(buildPortraitPacks());
  }
  return nextConfig;
}

