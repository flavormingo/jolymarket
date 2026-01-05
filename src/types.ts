export interface Market {
    id: string;
    question: string;
    conditionId: string;
    slug: string;
    clobTokenIds?: string;
    outcomes?: string;
    outcomePrices?: string;
    tokenIds?: string[];
    outcomeLabels?: string[];
    volume24hr?: number;
    negRisk?: boolean;
}

export interface OrderBook {
    bids: Array<{ price: string; size: string }>;
    asks: Array<{ price: string; size: string }>;
}

export interface TargetMarket {
    conditionId: string;
    question: string;
    yesTokenId: string;
    noTokenId: string;
    volume24hr: number;
    category: "crypto" | "sports" | "high-volume" | "other";
    negRisk: boolean;
}

export interface MarketPair {
    conditionId: string;
    question: string;
    yesTokenId: string;
    noTokenId: string;
    yesPrice: number | null;
    noPrice: number | null;
    yesLiquidity: number;
    noLiquidity: number;
    negRisk: boolean;
    lastUpdate: number;
}
