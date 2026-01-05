import express from 'express';
import cors from 'cors';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const CLOB_HOST = 'https://clob.polymarket.com';
const GAMMA_HOST = 'https://gamma-api.polymarket.com';

app.get('/proxy/markets', async (req, res) => {
    try {
        const response = await fetch(`${GAMMA_HOST}/markets?closed=false&active=true&limit=500`);
        const data = await response.json();
        res.json(data);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.all('/proxy/auth', async (req, res) => {
    const method = req.method;
    const endpoint = method === 'GET' ? '/auth/derive-api-key' : '/auth/api-key';

    try {
        const response = await fetch(`${CLOB_HOST}${endpoint}`, {
            method: method,
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': '@polymarket/clob-client',
                'POLY_ADDRESS': req.headers['poly-address'] || '',
                'POLY_SIGNATURE': req.headers['poly-signature'] || '',
                'POLY_TIMESTAMP': req.headers['poly-timestamp'] || '',
                'POLY_NONCE': req.headers['poly-nonce'] || '',
            },
        });
        const data = await response.json();
        res.status(response.status).json(data);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/proxy/order', async (req, res) => {
    try {
        const response = await fetch(`${CLOB_HOST}/order`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'User-Agent': '@polymarket/clob-client',
                'POLY_ADDRESS': req.headers['poly-address'] || '',
                'POLY_SIGNATURE': req.headers['poly-signature'] || '',
                'POLY_TIMESTAMP': req.headers['poly-timestamp'] || '',
                'POLY_API_KEY': req.headers['poly-api-key'] || '',
                'POLY_PASSPHRASE': req.headers['poly-passphrase'] || '',
            },
            body: JSON.stringify(req.body),
        });
        const data = await response.json();
        res.status(response.status).json(data);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

const PORT = 3000;
app.listen(PORT, () => console.log(`[jolymarket] running on http://localhost:${PORT}`));
