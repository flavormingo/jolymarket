# jolymarket

browser-based polymarket arbitrage bot with real-time market monitoring and automated trading.

## how it works

on polymarket, every market has YES and NO outcomes. one **must** win and pays out $1.00. if you can buy both for less than $1.00 total, you profit regardless of the outcome.

example:
- YES @ $0.48 + NO @ $0.49 = $0.97 cost
- one side pays $1.00 → **$0.03 profit per share**

## quick start

```bash
# install dependencies
npm install

# run the gui
cd gui && node server.js

# open http://localhost:3000
```

## configuration

in the gui, enter:
- **polymarket private key** - export from magic (settings → security)
- **polymarket wallet address** - your proxy wallet address

then configure:
| setting | description |
|---------|-------------|
| max trade ($) | maximum amount per trade |
| markets to monitor | how many markets to watch (10-300) |
| min profit ($) | minimum profit to trigger a trade |

## project structure

```
jolymarket/
├── gui/              # browser-based trading app
│   ├── public/
│   │   ├── app.js    # trading logic + eip-712 signing
│   │   ├── index.html
│   │   └── style.css
│   └── server.js     # local proxy server
├── src/              # cli version (typescript)
└── .env.example      # environment template
```

## important notes

**run locally**: the bot must run on your local machine - cloud providers (vercel, etc.) get blocked by polymarket.

**trading risks**: arbitrage is competitive. opportunities are rare and get snatched in seconds. slippage and failed transactions can cause losses.

**experimental**: this is experimental software. only use funds you can afford to lose.

## credits

made with love by [zany.digital](https://zany.digital)
