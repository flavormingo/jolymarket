import "dotenv/config";
import { ClobClient, Side, OrderType } from "@polymarket/clob-client";
import { Wallet } from "@ethersproject/wallet";
import { CLOB_HOST, CHAIN_ID, PRIVATE_KEY, FUNDER_ADDRESS, SIGNATURE_TYPE, MAX_TRADE_AMOUNT, MARKETS_TO_MONITOR, validateConfig } from "./config.js";
import { findTargetMarkets } from "./finder.js";
import { connectWebSocket, subscribeToMarket, onOpportunity, getSubscribedCount } from "./websocket.js";
import { log } from "./logger.js";
import { messages } from "./messages.js";
import { startServer, updateMarkets, addOpportunity, addTrade, isRunning, getConfig } from "./server.js";
import type { MarketPair } from "./types.js";

let clobClient: ClobClient | null = null;

async function initializeClient(): Promise<boolean> {
    const config = validateConfig();
    if (!config.valid) {
        log.warning(messages.MODE_SCANNER);
        return false;
    }

    try {
        const signer = new Wallet(PRIVATE_KEY);
        const tempClient = new ClobClient(CLOB_HOST, CHAIN_ID, signer);
        const creds = await tempClient.createOrDeriveApiKey();
        clobClient = new ClobClient(CLOB_HOST, CHAIN_ID, signer, creds, SIGNATURE_TYPE, FUNDER_ADDRESS);
        log.success(messages.INIT_SUCCESS);
        return true;
    } catch (error) {
        log.error(`${messages.INIT_FAILED}: ${error}`);
        return false;
    }
}

async function executeArbitrage(pair: MarketPair, profit: number) {
    if (!clobClient) {
        log.warning(messages.NO_CLIENT);
        return;
    }

    if (!isRunning()) {
        log.info("bot paused from web ui, skipping trade");
        return;
    }

    const config = getConfig();
    const maxAmount = config.maxTradeAmount || MAX_TRADE_AMOUNT;

    const totalCost = pair.yesPrice! + pair.noPrice!;
    const maxAffordable = Math.floor(maxAmount / totalCost);
    const maxLiquidity = Math.min(pair.yesLiquidity, pair.noLiquidity);
    const sharesToBuy = Math.min(maxAffordable, Math.floor(maxLiquidity), 100);

    if (sharesToBuy < 5) {
        log.warning(messages.LOW_LIQUIDITY);
        return;
    }

    const expectedProfit = sharesToBuy * profit;

    log.info(messages.EXECUTING(sharesToBuy));

    try {
        const [yesResult, noResult] = await Promise.all([
            clobClient.createAndPostOrder(
                { tokenID: pair.yesTokenId, price: pair.yesPrice!, side: Side.BUY, size: sharesToBuy },
                { tickSize: "0.001", negRisk: pair.negRisk },
                OrderType.GTC
            ),
            clobClient.createAndPostOrder(
                { tokenID: pair.noTokenId, price: pair.noPrice!, side: Side.BUY, size: sharesToBuy },
                { tickSize: "0.001", negRisk: pair.negRisk },
                OrderType.GTC
            ),
        ]);

        if (yesResult.success && noResult.success) {
            log.success(messages.EXECUTE_SUCCESS(expectedProfit));
            addTrade(pair.question, expectedProfit);
        } else {
            log.error(`${messages.EXECUTE_PARTIAL}: YES=${yesResult.success}, NO=${noResult.success}`);
        }
    } catch (error) {
        log.error(`${messages.EXECUTE_FAILED}: ${error}`);
    }
}

async function main() {
    startServer();

    log.banner(messages.BANNER_TITLE);

    const canTrade = await initializeClient();

    if (canTrade) {
        log.warning(messages.MODE_LIVE);
    }

    log.info(messages.FINDING_MARKETS);
    const targets = await findTargetMarkets(MARKETS_TO_MONITOR);

    if (targets.length === 0) {
        log.error(messages.NO_MARKETS);
        return;
    }

    updateMarkets(targets.length);

    onOpportunity((pair, profit) => {
        const profitPercent = (profit / (pair.yesPrice! + pair.noPrice!)) * 100;

        log.opportunity({
            market: pair.question,
            yesPrice: pair.yesPrice!,
            noPrice: pair.noPrice!,
            profit,
            profitPercent,
        });

        addOpportunity(pair.question, pair.yesPrice!, pair.noPrice!, profit);

        if (canTrade && pair.yesPrice && pair.noPrice && isRunning()) {
            executeArbitrage(pair, profit);
        }
    });

    log.info(messages.WS_CONNECTING);
    await connectWebSocket();

    for (const market of targets) {
        subscribeToMarket(market);
    }

    log.success(messages.MONITORING(getSubscribedCount()));
    log.divider();
    log.info(messages.WAITING);
    log.info(messages.PRESS_STOP);
    console.log("");

    setInterval(() => { }, 30000);
}

process.on("SIGINT", () => {
    console.log("");
    log.info(messages.SHUTTING_DOWN);
    process.exit(0);
});

main().catch((error) => {
    log.error(`${messages.FATAL_ERROR}: ${error}`);
    process.exit(1);
});
