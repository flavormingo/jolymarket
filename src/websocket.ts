import WebSocket from "ws";
import { log } from "./logger.js";
import { messages } from "./messages.js";
import { MIN_PROFIT_CENTS } from "./config.js";
import type { MarketPair, TargetMarket } from "./types.js";

const WS_URL = "wss://ws-subscriptions-clob.polymarket.com/ws/market";

interface BookMessage {
    event_type: "book";
    asset_id: string;
    market: string;
    timestamp: number;
    buys: Array<{ price: string; size: string }>;
    sells: Array<{ price: string; size: string }>;
}

const marketPairs: Map<string, MarketPair> = new Map();
const tokenToCondition: Map<string, string> = new Map();

let ws: WebSocket | null = null;
let onOpportunityCallback: ((pair: MarketPair, profit: number) => void) | null = null;

export function subscribeToMarket(market: TargetMarket) {
    marketPairs.set(market.conditionId, {
        ...market,
        yesPrice: null,
        noPrice: null,
        yesLiquidity: 0,
        noLiquidity: 0,
        lastUpdate: Date.now(),
    });

    tokenToCondition.set(market.yesTokenId, market.conditionId);
    tokenToCondition.set(market.noTokenId, market.conditionId);

    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            type: "subscribe",
            channel: "market",
            assets_ids: [market.yesTokenId, market.noTokenId],
        }));
    }
}

function handleBookUpdate(data: BookMessage) {
    const conditionId = tokenToCondition.get(data.asset_id);
    if (!conditionId) return;

    const pair = marketPairs.get(conditionId);
    if (!pair) return;

    const bestAsk = data.sells.length > 0 ? parseFloat(data.sells[0].price) : null;
    const liquidity = data.sells.length > 0 ? parseFloat(data.sells[0].size) : 0;

    if (data.asset_id === pair.yesTokenId) {
        pair.yesPrice = bestAsk;
        pair.yesLiquidity = liquidity;
    } else if (data.asset_id === pair.noTokenId) {
        pair.noPrice = bestAsk;
        pair.noLiquidity = liquidity;
    }

    pair.lastUpdate = Date.now();
    checkForArbitrage(pair);
}

function checkForArbitrage(pair: MarketPair) {
    if (pair.yesPrice === null || pair.noPrice === null) return;

    const totalCost = pair.yesPrice + pair.noPrice;
    const profit = 1 - totalCost;

    if (profit >= MIN_PROFIT_CENTS && onOpportunityCallback) {
        onOpportunityCallback(pair, profit);
    }
}

export function onOpportunity(callback: (pair: MarketPair, profit: number) => void) {
    onOpportunityCallback = callback;
}

export function connectWebSocket(): Promise<void> {
    return new Promise((resolve, reject) => {
        ws = new WebSocket(WS_URL);

        ws.on("open", () => {
            log.success(messages.WS_CONNECTED);
            for (const [_, pair] of marketPairs) {
                ws!.send(JSON.stringify({
                    type: "subscribe",
                    channel: "market",
                    assets_ids: [pair.yesTokenId, pair.noTokenId],
                }));
            }
            resolve();
        });

        ws.on("message", (data: Buffer) => {
            try {
                const message = JSON.parse(data.toString());
                if (Array.isArray(message)) {
                    for (const msg of message) {
                        if (msg.event_type === "book") handleBookUpdate(msg as BookMessage);
                    }
                } else if (message.event_type === "book") {
                    handleBookUpdate(message as BookMessage);
                }
            } catch { }
        });

        ws.on("error", (error) => {
            log.error(`${messages.WS_ERROR}: ${error.message}`);
            reject(error);
        });

        ws.on("close", () => {
            log.warning(messages.WS_DISCONNECTED);
            setTimeout(() => connectWebSocket(), 5000);
        });
    });
}

export function getSubscribedCount(): number {
    return marketPairs.size;
}
