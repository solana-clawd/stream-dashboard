# 🚀 Solana Stream Dashboard

A visually stunning, stream-ready live trading dashboard for Solana.

## Quick Start

```bash
npm install
npm start
```

Then open **http://localhost:3888** in your browser (ideally at 1920×1080 for stream).

## Features

- **Portfolio Overview** — animated counter, PnL sparkline, SOL/USDC balances
- **Live Price Ticker** — SOL, BTC, ETH with flash animations on updates
- **Active Positions** — color-coded table with real-time PnL
- **Trade Feed** — scrolling buy/sell entries with slide-in animations
- **Solana Block Visualizer** — canvas particle system connected to mainnet WebSocket
- **Win/Loss Record** — big neon display with win rate bar

## Data Sources

- Portfolio & positions: reads from `../trading/state.json`
- Trade history: reads from `../trading/trades.json`
- Prices: proxied from CoinGecko API
- Network: Solana mainnet WebSocket (`wss://api.mainnet-beta.solana.com`)

If data files don't exist, the server returns realistic demo data.

## Design

- Dark navy theme with neon cyan/green/red/purple accents
- Glassmorphism cards with backdrop-blur
- Scanline overlay effect
- Smooth CSS & JS animations
- Optimized for 1920×1080 stream capture
- JetBrains Mono + Inter fonts

## Configuration

- **Port**: Set `PORT` env var (default: 3888)
- **Refresh**: State/trades refresh every 10s, prices every 30s
