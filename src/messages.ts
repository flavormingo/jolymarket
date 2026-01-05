export const messages = {
    BANNER_TITLE: "❤ jolymarket ❤",

    INIT_WALLET: "initializing wallet...",
    INIT_CLIENT: "setting up trading client...",
    INIT_SUCCESS: "trading client ready!",
    INIT_FAILED: "failed to initialize client",

    MODE_LIVE: "live trading mode",
    MODE_SCANNER: "running in scanner-only mode",

    FINDING_MARKETS: "finding high-velocity markets...",
    FOUND_MARKETS: (count: number, crypto: number, sports: number, volume: number) =>
        `found ${count} markets: ${crypto} crypto, ${sports} sports, ${volume} high-volume`,
    NO_MARKETS: "no target markets found",

    WS_CONNECTING: "connecting to real-time feed...",
    WS_CONNECTED: "websocket connected!",
    WS_DISCONNECTED: "websocket disconnected, reconnecting...",
    WS_ERROR: "websocket error",

    MONITORING: (count: number) => `monitoring ${count} markets in real-time`,
    WAITING: "waiting for arbitrage opportunities...",
    PRESS_STOP: "(press ctrl+c to stop)",

    OPPORTUNITY: "arbitrage opportunity!",

    EXECUTING: (shares: number) => `executing arbitrage: ${shares} shares...`,
    EXECUTE_SUCCESS: (profit: number) => `arbitrage executed! profit: ~$${profit.toFixed(4)}`,
    EXECUTE_PARTIAL: "trade partially failed",
    EXECUTE_FAILED: "trade failed",

    LOW_LIQUIDITY: "not enough liquidity or funds (min 5 shares)",
    NO_CLIENT: "no trading client configured",

    SHUTTING_DOWN: "peace",
    FATAL_ERROR: "fatal error",
};
