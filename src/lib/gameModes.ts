export const modes={
  mega:["Mega auction","Build a fresh XI with 100 credits. Outbid three rival clubs."],
  mini:["Mini auction","Keep eight starters. Recruit the last three with 24 credits."],
  legends:["All-time legends","Bid for a classic XI from a special legends pool."],
  blind:["Blind bidding","Commit a sealed bid before the other offers are revealed."],
  world:["World Cup draft","Choose a nation and draft a homegrown XI for the cup."],
  career:["Franchise career","Renew contracts, scout prospects and grow your team across seasons."],
  knockout:["Knockout cup","Take a ready XI straight into the semi-finals. One loss ends your run."],
  challenge:["Weekly challenge","Win this week’s fixed draw with a restricted budget."]
} as const;
export type Mode=keyof typeof modes;
