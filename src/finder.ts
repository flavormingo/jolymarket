import { GAMMA_HOST } from "./config.js";
import { log } from "./logger.js";
import { messages } from "./messages.js";
import type { TargetMarket } from "./types.js";

export async function findTargetMarkets(limit: number = 150): Promise<TargetMarket[]> {
    const targets: TargetMarket[] = [];

    try {
        const response = await fetch(`${GAMMA_HOST}/markets?closed=false&active=true&limit=1000`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const markets = (await response.json()) as any[];

        for (const market of markets) {
            if (!market.clobTokenIds || !market.outcomes) continue;

            let tokenIds: string[];
            let outcomes: string[];

            try {
                tokenIds = JSON.parse(market.clobTokenIds);
                outcomes = JSON.parse(market.outcomes);
            } catch { continue; }

            if (tokenIds.length !== 2 || outcomes.length !== 2) continue;

            const yesIndex = outcomes.findIndex((o: string) => o.toLowerCase() === "yes");
            const noIndex = outcomes.findIndex((o: string) => o.toLowerCase() === "no");
            if (yesIndex === -1 || noIndex === -1) continue;

            const question = market.question.toLowerCase();
            let category: TargetMarket["category"] = "other";

            if (question.includes("bitcoin") || question.includes("btc") || question.includes("ethereum") ||
                question.includes("eth") || question.includes("solana") || question.includes("crypto")) {
                category = "crypto";
            } else if (question.includes("win") || question.includes("game") || question.includes("match") ||
                question.includes("nfl") || question.includes("nba") || question.includes("championship")) {
                category = "sports";
            } else if ((market.volume24hr || 0) > 10000) {
                category = "high-volume";
            }

            if (category === "other" && (market.volume24hr || 0) < 5000) continue;

            targets.push({
                conditionId: market.conditionId,
                question: market.question,
                yesTokenId: tokenIds[yesIndex],
                noTokenId: tokenIds[noIndex],
                volume24hr: market.volume24hr || 0,
                category,
                negRisk: market.negRisk || false,
            });
        }

        targets.sort((a, b) => b.volume24hr - a.volume24hr);
        const result = targets.slice(0, limit);

        const crypto = result.filter((m) => m.category === "crypto").length;
        const sports = result.filter((m) => m.category === "sports").length;
        const highVol = result.filter((m) => m.category === "high-volume").length;

        log.info(messages.FOUND_MARKETS(result.length, crypto, sports, highVol));
        return result;
    } catch (error) {
        log.error(`${messages.NO_MARKETS}: ${error}`);
        return [];
    }
}
