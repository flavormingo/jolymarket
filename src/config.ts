import "dotenv/config";

export const CLOB_HOST = "https://clob.polymarket.com";
export const GAMMA_HOST = "https://gamma-api.polymarket.com";
export const CHAIN_ID = 137;

export const PRIVATE_KEY = process.env.PRIVATE_KEY || "";
export const FUNDER_ADDRESS = process.env.FUNDER_ADDRESS || "";
export const SIGNATURE_TYPE = parseInt(process.env.SIGNATURE_TYPE || "1", 10) as 0 | 1 | 2;

export const MIN_PROFIT_CENTS = parseFloat(process.env.MIN_PROFIT_CENTS || "0.01");
export const MAX_TRADE_AMOUNT = parseFloat(process.env.MAX_TRADE_AMOUNT || "10");
export const MARKETS_TO_MONITOR = parseInt(process.env.MARKETS_TO_MONITOR || "150", 10);

export function validateConfig(): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    if (!PRIVATE_KEY) errors.push("PRIVATE_KEY not set");
    if (!FUNDER_ADDRESS) errors.push("FUNDER_ADDRESS not set");
    return { valid: errors.length === 0, errors };
}
