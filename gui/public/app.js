const PROXY_HOST = "";
const CLOB_HOST = "https://clob.polymarket.com";
const WS_URL = "wss://ws-subscriptions-clob.polymarket.com/ws/market";

let running = false;
let ws = null;
let wallet = null;
let markets = new Map();
let tokenToMarket = new Map();
let stats = { markets: 0, opportunities: 0, trades: 0, profit: 0 };
let config = {
    privateKey: "",
    funderAddress: "",
    maxTradeAmount: 10,
    marketsToMonitor: 100,
    minProfitCents: 0.01,
};

function loadConfig() {
    const saved = localStorage.getItem("jolymarket_config");
    if (saved) {
        try {
            Object.assign(config, JSON.parse(saved));
            document.getElementById("private-key").value = config.privateKey || "";
            document.getElementById("funder-address").value = config.funderAddress || "";
            document.getElementById("max-trade").value = config.maxTradeAmount;
            document.getElementById("markets-monitor").value = config.marketsToMonitor;
            document.getElementById("min-profit").value = config.minProfitCents;
        } catch (e) { }
    }
}

function saveConfig() {
    config.privateKey = document.getElementById("private-key").value;
    config.funderAddress = document.getElementById("funder-address").value;
    config.maxTradeAmount = parseFloat(document.getElementById("max-trade").value);
    config.marketsToMonitor = Math.min(300, Math.max(10, parseInt(document.getElementById("markets-monitor").value)));
    document.getElementById("markets-monitor").value = config.marketsToMonitor;
    config.minProfitCents = parseFloat(document.getElementById("min-profit").value);
    localStorage.setItem("jolymarket_config", JSON.stringify(config));
    showToast("config saved!");
}

function log(msg, type = "info") {
    const logEl = document.getElementById("log-log");
    const empty = logEl.querySelector(".empty-state");
    if (empty) empty.remove();

    const time = new Date().toLocaleTimeString();
    const item = document.createElement("div");
    item.className = `log-item ${type}`;
    item.innerHTML = `<span class="log-time">${time}</span><span class="log-market">${msg}</span>`;
    logEl.insertBefore(item, logEl.firstChild);

    if (logEl.children.length > 100) logEl.lastChild.remove();
}

function updateStatus() {
    const dot = document.getElementById("bot-status");
    const text = document.getElementById("status-text");
    const btn = document.getElementById("power-btn");

    if (running) {
        dot.classList.add("on");
        dot.classList.remove("off");
        text.textContent = "running";
        btn.textContent = "stop bot";
        btn.classList.add("running");
    } else {
        dot.classList.remove("on");
        dot.classList.add("off");
        text.textContent = "offline";
        btn.textContent = "start bot";
        btn.classList.remove("running");
    }
}

function updateStats() {
    document.getElementById("markets-count").textContent = stats.markets;
    document.getElementById("opportunities-count").textContent = stats.opportunities;
    document.getElementById("trades-count").textContent = stats.trades;
    document.getElementById("total-profit").textContent = `$${stats.profit.toFixed(2)}`;
}

function showToast(msg) {
    const toast = document.getElementById("toast");
    toast.textContent = msg;
    toast.classList.remove("hidden");
    setTimeout(() => toast.classList.add("hidden"), 3000);
}

async function findTargetMarkets(limit) {
    log("fetching markets from polymarket...");
    try {
        const response = await fetch(`${PROXY_HOST}/proxy/markets`);
        if (!response.ok) throw new Error(`http ${response.status}`);

        const allMarkets = await response.json();
        const targets = [];

        for (const m of allMarkets) {
            if (!m.clobTokenIds || !m.outcomes) continue;
            try {
                const tokenIds = JSON.parse(m.clobTokenIds);
                const outcomes = JSON.parse(m.outcomes);
                if (tokenIds.length !== 2 || outcomes.length !== 2) continue;

                const yesIdx = outcomes.findIndex((o) => o.toLowerCase() === "yes");
                const noIdx = outcomes.findIndex((o) => o.toLowerCase() === "no");
                if (yesIdx === -1 || noIdx === -1) continue;

                const question = m.question.toLowerCase();
                let category = "other";
                if (question.includes("bitcoin") || question.includes("btc") || question.includes("eth")) category = "crypto";
                else if (question.includes("win") || question.includes("game")) category = "sports";
                else if ((m.volume24hr || 0) > 10000) category = "high-volume";

                if (category === "other" && (m.volume24hr || 0) < 5000) continue;

                targets.push({
                    conditionId: m.conditionId,
                    question: m.question,
                    yesTokenId: tokenIds[yesIdx],
                    noTokenId: tokenIds[noIdx],
                    negRisk: m.negRisk || false,
                    yesPrice: null,
                    noPrice: null,
                    yesLiquidity: 0,
                    noLiquidity: 0,
                });
            } catch (e) { continue; }
        }

        targets.sort((a, b) => (b.volume24hr || 0) - (a.volume24hr || 0));
        return targets.slice(0, limit);
    } catch (e) {
        log(`failed to fetch markets: ${e.message}`, "error");
        return [];
    }
}

let wsPingInterval = null;
let wsReconnectCount = 0;

function connectWebSocket() {
    if (wsReconnectCount === 0) {
        log("connecting to real-time feed...");
    }
    ws = new WebSocket(WS_URL);

    ws.onopen = () => {
        wsReconnectCount = 0;
        log("websocket connected!", "success");

        for (const [_, market] of markets) {
            ws.send(JSON.stringify({
                type: "subscribe",
                channel: "market",
                assets_ids: [market.yesTokenId, market.noTokenId],
            }));
        }

        // Keep connection alive with ping every 30s
        if (wsPingInterval) clearInterval(wsPingInterval);
        wsPingInterval = setInterval(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: "ping" }));
            }
        }, 30000);
    };

    ws.onmessage = (e) => {
        try {
            const data = JSON.parse(e.data);
            if (Array.isArray(data)) {
                data.forEach(handleBookUpdate);
            } else if (data.event_type === "book") {
                handleBookUpdate(data);
            }
        } catch (e) { }
    };

    ws.onclose = () => {
        if (wsPingInterval) {
            clearInterval(wsPingInterval);
            wsPingInterval = null;
        }
        if (running) {
            wsReconnectCount++;
            if (wsReconnectCount <= 3) {
                log("reconnecting...", "warning");
            } else if (wsReconnectCount % 10 === 0) {
                log(`reconnect attempt ${wsReconnectCount}...`, "warning");
            }
            setTimeout(connectWebSocket, 5000);
        }
    };

    ws.onerror = (e) => {
        // Don't log every error, onclose will handle reconnect
    };
}

function handleBookUpdate(data) {
    if (data.event_type !== "book") return;

    const marketId = tokenToMarket.get(data.asset_id);
    if (!marketId) return;

    const market = markets.get(marketId);
    if (!market) return;

    const bestAsk = data.sells && data.sells.length > 0 ? parseFloat(data.sells[0].price) : null;
    const liquidity = data.sells && data.sells.length > 0 ? parseFloat(data.sells[0].size) : 0;

    if (data.asset_id === market.yesTokenId) {
        market.yesPrice = bestAsk;
        market.yesLiquidity = liquidity;
    } else {
        market.noPrice = bestAsk;
        market.noLiquidity = liquidity;
    }

    checkArbitrage(market);
}

function checkArbitrage(market) {
    if (market.yesPrice === null || market.noPrice === null) return;

    const totalCost = market.yesPrice + market.noPrice;
    const profit = 1 - totalCost;

    if (profit >= config.minProfitCents) {
        stats.opportunities++;
        updateStats();
        addOpportunity(market, profit);

        if (running && wallet) {
            executeArbitrage(market, profit);
        }
    }
}

function addOpportunity(market, profit) {
    const logEl = document.getElementById("opportunities-log");
    const empty = logEl.querySelector(".empty-state");
    if (empty) empty.remove();

    const time = new Date().toLocaleTimeString();
    const item = document.createElement("div");
    item.className = "log-item";
    item.innerHTML = `
    <span class="log-time">${time}</span>
    <span class="log-market">${market.question.substring(0, 35).toLowerCase()}...</span>
    <span class="log-profit">+$${profit.toFixed(4)}</span>
  `;
    logEl.insertBefore(item, logEl.firstChild);

    log(`opportunity: ${market.question.substring(0, 30)}... profit: $${profit.toFixed(4)}`, "success");
    showToast("arbitrage opportunity found!");
}

async function executeArbitrage(market, profit) {
    const totalCost = market.yesPrice + market.noPrice;
    const maxAffordable = Math.floor(config.maxTradeAmount / totalCost);
    const maxLiquidity = Math.min(market.yesLiquidity, market.noLiquidity);
    const sharesToBuy = Math.min(maxAffordable, Math.floor(maxLiquidity), 100);

    if (sharesToBuy < 5) {
        log("not enough liquidity (min 5 shares)", "warning");
        return;
    }

    log(`executing: ${sharesToBuy} shares...`);

    try {
        const [yesResult, noResult] = await Promise.all([
            placeOrder(market.yesTokenId, market.yesPrice, sharesToBuy, market.negRisk),
            placeOrder(market.noTokenId, market.noPrice, sharesToBuy, market.negRisk),
        ]);

        if (yesResult.success && noResult.success) {
            const expectedProfit = sharesToBuy * profit;
            stats.trades++;
            stats.profit += expectedProfit;
            updateStats();
            addTrade(market, expectedProfit);
            log(`trade executed! profit: $${expectedProfit.toFixed(4)}`, "success");
            showToast("trade executed!");
        } else {
            log(`trade failed: yes=${yesResult.success} no=${noResult.success}`, "error");
        }
    } catch (e) {
        log(`trade error: ${e.message}`, "error");
    }
}

function addTrade(market, profit) {
    const logEl = document.getElementById("trades-log");
    const empty = logEl.querySelector(".empty-state");
    if (empty) empty.remove();

    const time = new Date().toLocaleTimeString();
    const item = document.createElement("div");
    item.className = "log-item";
    item.innerHTML = `
    <span class="log-time">${time}</span>
    <span class="log-market">${market.question.substring(0, 35).toLowerCase()}...</span>
    <span class="log-profit">+$${profit.toFixed(4)}</span>
  `;
    logEl.insertBefore(item, logEl.firstChild);
}

let apiCreds = null;

const CLOB_AUTH_DOMAIN = {
    name: "ClobAuthDomain",
    version: "1",
    chainId: 137,
};

const CLOB_AUTH_TYPES = {
    ClobAuth: [
        { name: "address", type: "address" },
        { name: "timestamp", type: "string" },
        { name: "nonce", type: "uint256" },
        { name: "message", type: "string" },
    ],
};

const EIP712_DOMAIN = {
    name: "Polymarket CTF Exchange",
    version: "1",
    chainId: 137,
};

const ORDER_TYPES = {
    Order: [
        { name: "salt", type: "uint256" },
        { name: "maker", type: "address" },
        { name: "signer", type: "address" },
        { name: "taker", type: "address" },
        { name: "tokenId", type: "uint256" },
        { name: "makerAmount", type: "uint256" },
        { name: "takerAmount", type: "uint256" },
        { name: "expiration", type: "uint256" },
        { name: "nonce", type: "uint256" },
        { name: "feeRateBps", type: "uint256" },
        { name: "side", type: "uint8" },
        { name: "signatureType", type: "uint8" },
    ],
};

async function deriveApiKey() {
    if (apiCreds) return apiCreds;

    log("deriving api credentials...");
    const timestamp = Math.floor(Date.now() / 1000);
    const nonce = 0;

    const value = {
        address: wallet.address,
        timestamp: timestamp.toString(),
        nonce: nonce,
        message: "This message attests that I control the given wallet",
    };

    const signature = await wallet.signTypedData(CLOB_AUTH_DOMAIN, CLOB_AUTH_TYPES, value);

    const headers = {
        "Content-Type": "application/json",
        "poly-address": wallet.address,
        "poly-signature": signature,
        "poly-timestamp": timestamp.toString(),
        "poly-nonce": nonce.toString(),
    };

    try {
        // Try to create first (POST)
        let response = await fetch(`${PROXY_HOST}/proxy/auth`, {
            method: "POST",
            headers: headers,
        });

        // If create fails, try derive (GET)
        if (!response.ok) {
            const createErr = await response.json();
            log(`create failed: ${JSON.stringify(createErr)}`, "warning");
            response = await fetch(`${PROXY_HOST}/proxy/auth`, {
                method: "GET",
                headers: headers,
            });
        }

        if (!response.ok) {
            const err = await response.json();
            throw new Error(JSON.stringify(err) || `http ${response.status}`);
        }

        const data = await response.json();
        apiCreds = {
            apiKey: data.apiKey || data.key,
            secret: data.secret,
            passphrase: data.passphrase,
        };
        log("api credentials ready!", "success");
        return apiCreds;
    } catch (e) {
        log(`failed to get api key: ${e.message}`, "error");
        throw e;
    }
}

function generateSalt() {
    // Use smaller random number to avoid JS number precision issues
    return Math.floor(Math.random() * 1000000000);
}

function toWei(amount, decimals = 6) {
    return BigInt(Math.floor(amount * (10 ** decimals)));
}

async function buildHmacSignature(secret, timestamp, method, requestPath, body) {
    let message = timestamp + method + requestPath;
    if (body !== undefined) {
        message += body;
    }

    // Convert base64url to base64
    const sanitizedSecret = secret
        .replace(/-/g, "+")
        .replace(/_/g, "/")
        .replace(/[^A-Za-z0-9+/=]/g, "");

    // Decode base64 to bytes
    const binaryString = atob(sanitizedSecret);
    const keyData = new Uint8Array(binaryString.length);
    for (let i = 0; i < binaryString.length; i++) {
        keyData[i] = binaryString.charCodeAt(i);
    }

    // Import key and sign
    const cryptoKey = await crypto.subtle.importKey(
        "raw",
        keyData,
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["sign"]
    );

    const messageBuffer = new TextEncoder().encode(message);
    const signatureBuffer = await crypto.subtle.sign("HMAC", cryptoKey, messageBuffer);

    // Convert to base64url
    const bytes = new Uint8Array(signatureBuffer);
    let binary = "";
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    const sig = btoa(binary);
    return sig.replace(/\+/g, "-").replace(/\//g, "_");
}

async function createSignedOrder(tokenId, price, size, side, negRisk) {
    const salt = generateSalt();
    const funder = config.funderAddress;
    const makerAmount = toWei(size * price);
    const takerAmount = toWei(size);
    const expiration = BigInt(0); // GTC orders use 0 expiration

    const order = {
        salt: BigInt(salt),
        maker: funder,
        signer: wallet.address,
        taker: "0x0000000000000000000000000000000000000000",
        tokenId: BigInt(tokenId),
        makerAmount: makerAmount,
        takerAmount: takerAmount,
        expiration: expiration,
        nonce: BigInt(0),
        feeRateBps: BigInt(0),
        side: side === "BUY" ? 0 : 1,
        signatureType: 1,
    };

    const domain = negRisk
        ? { ...EIP712_DOMAIN, verifyingContract: "0xC5d563A36AE78145C45a50134d48A1215220f80a" }
        : { ...EIP712_DOMAIN, verifyingContract: "0x4bFb41d5B3570DeFd03C39a9A4D8dE6Bd8B8982E" };

    const signature = await wallet.signTypedData(domain, ORDER_TYPES, order);

    return {
        order: {
            salt: salt,
            maker: funder,
            signer: wallet.address,
            taker: "0x0000000000000000000000000000000000000000",
            tokenId: tokenId,
            makerAmount: makerAmount.toString(),
            takerAmount: takerAmount.toString(),
            expiration: "0",
            nonce: "0",
            feeRateBps: "0",
            side: side === "BUY" ? "BUY" : "SELL",
            signatureType: 1,
        },
        signature: signature,
    };
}

async function placeOrder(tokenId, price, size, negRisk) {
    log(`placing order: ${size} @ $${price.toFixed(4)}...`);

    try {
        const creds = await deriveApiKey();
        const { order, signature } = await createSignedOrder(tokenId, price, size, "BUY", negRisk);

        // Add signature to order object as required by Polymarket API
        order.signature = signature;

        const timestamp = Math.floor(Date.now() / 1000);
        const requestPath = "/order";
        const body = JSON.stringify({
            deferExec: false,
            order: order,
            owner: creds.apiKey,
            orderType: "GTC",
        });

        // Build HMAC signature for L2 auth
        const hmacSig = await buildHmacSignature(creds.secret, timestamp, "POST", requestPath, body);

        const response = await fetch(`${PROXY_HOST}/proxy/order`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "poly-address": wallet.address,
                "poly-signature": hmacSig,
                "poly-timestamp": timestamp.toString(),
                "poly-api-key": creds.apiKey,
                "poly-passphrase": creds.passphrase,
            },
            body: body,
        });

        if (!response.ok) {
            const err = await response.json();
            log(`order response: ${JSON.stringify(err)}`, "warning");
            throw new Error(err.error || err.message || JSON.stringify(err) || `http ${response.status}`);
        }

        const result = await response.json();
        log(`order placed: ${result.orderID || "ok"}`, "success");
        return { success: true, orderId: result.orderID };
    } catch (e) {
        log(`order failed: ${e.message}`, "error");
        return { success: false, error: e.message };
    }
}

async function startBot() {
    if (!config.privateKey || !config.funderAddress) {
        showToast("please enter wallet credentials");
        return;
    }

    try {
        log("initializing wallet...");
        wallet = new ethers.Wallet(config.privateKey);
        log(`wallet: ${wallet.address}`, "success");
    } catch (e) {
        log(`invalid private key: ${e.message}`, "error");
        showToast("invalid private key");
        return;
    }

    running = true;
    updateStatus();

    const targetMarkets = await findTargetMarkets(config.marketsToMonitor);
    if (targetMarkets.length === 0) {
        log("no markets found, stopping", "error");
        running = false;
        updateStatus();
        return;
    }

    for (const m of targetMarkets) {
        markets.set(m.conditionId, m);
        tokenToMarket.set(m.yesTokenId, m.conditionId);
        tokenToMarket.set(m.noTokenId, m.conditionId);
    }

    stats.markets = targetMarkets.length;
    updateStats();
    log(`monitoring ${targetMarkets.length} markets`, "success");

    connectWebSocket();
    log("waiting for arbitrage opportunities...");
}

function stopBot() {
    running = false;
    updateStatus();
    if (ws) {
        ws.close();
        ws = null;
    }
    log("bot stopped");
}

document.getElementById("power-btn").onclick = () => {
    if (running) {
        stopBot();
    } else {
        startBot();
    }
};

document.getElementById("save-config").onclick = saveConfig;

document.getElementById("test-trade").onclick = async () => {
    if (!config.privateKey || !config.funderAddress) {
        showToast("please enter wallet credentials first");
        return;
    }

    try {
        log("initializing test trade...");
        wallet = new ethers.Wallet(config.privateKey);
        log(`wallet: ${wallet.address}`);

        // Fetch a real active market
        log("fetching active market...");
        const resp = await fetch(`${PROXY_HOST}/proxy/markets`);
        const allMarkets = await resp.json();

        // Find first market with tokens
        const market = allMarkets.find(m => m.clobTokenIds && m.clobTokenIds.length > 0);
        if (!market) {
            throw new Error("no active markets found");
        }

        // Handle both string and array formats
        let tokenIds = market.clobTokenIds;
        if (typeof tokenIds === 'string') {
            tokenIds = JSON.parse(tokenIds);
        }
        const testTokenId = tokenIds[0];

        const testPrice = 0.50;  // 50 cents per share
        const testSize = 2;       // $1 total (2 shares @ $0.50)
        const negRisk = market.negRisk || false;

        log(`market: ${market.question.substring(0, 50)}...`);
        log("placing test order (2 shares @ $0.50 = $1)...");
        const result = await placeOrder(testTokenId, testPrice, testSize, negRisk);

        if (result.success) {
            showToast("test trade successful!");
            log(`test trade complete! order id: ${result.orderId}`, "success");
        } else {
            showToast("test trade failed - check logs");
        }
    } catch (e) {
        log(`test trade error: ${e.message}`, "error");
        showToast("test trade failed");
    }
};

document.getElementById("theme-toggle").onclick = () => {
    const isDark = document.body.dataset.theme === "dark";
    document.body.dataset.theme = isDark ? "" : "dark";
    document.getElementById("theme-toggle").textContent = isDark ? "🌞" : "🌚";
    localStorage.setItem("theme", document.body.dataset.theme);
};

document.querySelectorAll(".tab").forEach((tab) => {
    tab.onclick = () => {
        document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
        document.querySelectorAll(".log-content").forEach((c) => c.classList.remove("active"));
        tab.classList.add("active");
        document.getElementById(`${tab.dataset.tab}-log`).classList.add("active");
    };
});

if (localStorage.getItem("theme") === "dark") {
    document.body.dataset.theme = "dark";
    document.getElementById("theme-toggle").textContent = "🌚";
} else {
    document.getElementById("theme-toggle").textContent = "🌞";
}

loadConfig();
log("jolymarket ready - enter credentials and click start");
