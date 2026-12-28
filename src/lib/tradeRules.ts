import type { AuctionSettings, TradeOffer } from "@/types/auction";

export const formats = ["swap", "cash", "mixed"] as const;
export type TradeRules = Required<Pick<AuctionSettings,"allowTradesBeforeAuction"|"allowTradesAfterAuction"|"tradeFormats">>;

export function tradeRules(settings: Partial<AuctionSettings>): TradeRules {
  return {
    allowTradesBeforeAuction: settings.allowTradesBeforeAuction !== false,
    allowTradesAfterAuction: !!settings.allowTradesAfterAuction,
    tradeFormats: {swap:true, cash:true, mixed:true, ...settings.tradeFormats},
  };
}

export function validTradeRules(rules:TradeRules) {
  return !(rules.allowTradesBeforeAuction || rules.allowTradesAfterAuction) ||
    formats.some(key=>rules.tradeFormats[key]);
}

export function dealMode(t:TradeOffer) {
  const give = t.offeredPlayerIds?.length ?? Number(!!t.offeredPlayerId);
  const take = t.requestedPlayerIds?.length ?? Number(!!t.requestedPlayerId);
  if (!give || !take) return 1;
  return t.offeredCash || t.requestedCash ? 2 : 0;
}
