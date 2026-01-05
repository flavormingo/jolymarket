import express from "express";
import cors from "cors";
import { WebSocketServer, WebSocket } from "ws";
import { createServer } from "http";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

interface BotState {
    running: boolean;
    markets: number;
    opportunities: number;
    trades: Array<{ time: string; market: string; profit: number }>;
    recentOpportunities: Array<{ time: string; market: string; yes: number; no: number; profit: number }>;
    config: {
        dryRun: boolean;
        maxTradeAmount: number;
        marketsToMonitor: number;
        minProfitCents: number;
    };
}

const state: BotState = {
    running: false,
    markets: 0,
    opportunities: 0,
    trades: [],
    recentOpportunities: [],
    config: {
        dryRun: process.env.DRY_RUN === "true",
        maxTradeAmount: parseFloat(process.env.MAX_TRADE_AMOUNT || "10"),
        marketsToMonitor: parseInt(process.env.MARKETS_TO_MONITOR || "150"),
        minProfitCents: parseFloat(process.env.MIN_PROFIT_CENTS || "0.01"),
    },
};

const clients = new Set<WebSocket>();

function broadcast(data: object) {
    const msg = JSON.stringify(data);
    clients.forEach((ws) => {
        if (ws.readyState === WebSocket.OPEN) ws.send(msg);
    });
}

wss.on("connection", (ws) => {
    clients.add(ws);
    ws.send(JSON.stringify({ type: "state", data: state }));
    ws.on("close", () => clients.delete(ws));
});

app.get("/api/status", (_, res) => res.json(state));

app.post("/api/start", (_, res) => {
    state.running = true;
    broadcast({ type: "status", running: true });
    res.json({ success: true });
});

app.post("/api/stop", (_, res) => {
    state.running = false;
    broadcast({ type: "status", running: false });
    res.json({ success: true });
});

app.get("/api/config", (_, res) => res.json(state.config));

app.post("/api/config", (req, res) => {
    Object.assign(state.config, req.body);
    broadcast({ type: "config", data: state.config });
    res.json({ success: true });
});

app.get("/api/trades", (_, res) => res.json(state.trades));
app.get("/api/opportunities", (_, res) => res.json(state.recentOpportunities));

export function updateMarkets(count: number) {
    state.markets = count;
    broadcast({ type: "markets", count });
}

export function addOpportunity(market: string, yes: number, no: number, profit: number) {
    state.opportunities++;
    const opp = { time: new Date().toISOString(), market, yes, no, profit };
    state.recentOpportunities.unshift(opp);
    if (state.recentOpportunities.length > 50) state.recentOpportunities.pop();
    broadcast({ type: "opportunity", data: opp });
}

export function addTrade(market: string, profit: number) {
    const trade = { time: new Date().toISOString(), market, profit };
    state.trades.unshift(trade);
    if (state.trades.length > 100) state.trades.pop();
    broadcast({ type: "trade", data: trade });
}

export function isRunning(): boolean {
    return state.running;
}

export function getConfig() {
    return state.config;
}

const PORT = parseInt(process.env.PORT || "3000");

export function startServer() {
    server.listen(PORT, () => {
        console.log(`[server] running on http://localhost:${PORT}`);
    });
}
