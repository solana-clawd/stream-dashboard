const express = require('express');
const fs = require('fs');
const path = require('path');
const https = require('https');

const app = express();
const PORT = process.env.PORT || 3888;
const TRADING_DIR = path.join(__dirname, '..', 'trading');

app.use(express.static(__dirname));

// API: state.json — normalize to dashboard format
app.get('/api/state', (req, res) => {
  const fp = path.join(TRADING_DIR, 'state.json');
  fs.readFile(fp, 'utf8', (err, data) => {
    if (err) return res.json(demoState());
    try {
      const raw = JSON.parse(data);
      const positions = [];
      let totalPositionValue = 0;

      for (const [mint, p] of Object.entries(raw.positions || {})) {
        const value = p.currentValue || 0;
        totalPositionValue += value;
        positions.push({
          token: p.symbol || mint.slice(0, 6),
          entry_price: p.entryPrice || 0,
          current_price: p.currentPrice || 0,
          amount: (p.amount || 0) / Math.pow(10, p.decimals || 6),
          entry_time: p.entryTime ? new Date(p.entryTime).getTime() : Date.now(),
          pnl_pct: p.pnlPct || 0,
          value: value,
          cost: p.totalCostUsd || 0,
          illiquid: p.illiquid || false,
          strategy: p.strategy || '',
          mint: mint
        });
      }

      // Calculate totals
      const solBal = raw.solBalance || 0;
      const usdcBal = raw.usdcBalance || 0;
      const startVal = raw.startingValueUsd || 100;

      // Aggregate strategy stats
      const stats = raw.strategyStats || {};
      let totalWins = 0, totalLosses = 0, totalPnl = 0;
      for (const s of Object.values(stats)) {
        totalWins += s.wins || 0;
        totalLosses += s.losses || 0;
        totalPnl += s.totalPnl || 0;
      }

      const portfolioValue = totalPositionValue + usdcBal + (solBal * 170); // approx SOL price
      const pnlPercent = startVal > 0 ? ((portfolioValue - startVal) / startVal * 100) : 0;

      res.json({
        portfolio_value: portfolioValue,
        pnl_percent: pnlPercent,
        sol_balance: solBal,
        usdc_balance: usdcBal,
        initial_value: startVal,
        positions: positions,
        wins: totalWins,
        losses: totalLosses,
        total_pnl: totalPnl,
        strategy_stats: stats,
        pnl_history: [0, pnlPercent * 0.3, pnlPercent * 0.5, pnlPercent * 0.7, pnlPercent * 0.8, pnlPercent * 0.9, pnlPercent],
        lending: raw.lendingPositions || {},
        perp_positions: raw.perpPositions || {}
      });
    } catch (e) {
      res.json(demoState());
    }
  });
});

// API: trades.json — normalize
app.get('/api/trades', (req, res) => {
  const fp = path.join(TRADING_DIR, 'trades.json');
  fs.readFile(fp, 'utf8', (err, data) => {
    if (err) return res.json(demoTrades());
    try {
      const raw = JSON.parse(data);
      const USDC_MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
      const SOL_MINT = 'So11111111111111111111111111111111111111112';

      const trades = (Array.isArray(raw) ? raw : []).map(t => {
        const inputIsStable = (t.inputMint === USDC_MINT || t.inputMint === SOL_MINT ||
          (t.inputSymbol || '').toUpperCase() === 'USDC' || (t.inputSymbol || '').toUpperCase() === 'SOL');
        const type = inputIsStable ? 'buy' : 'sell';

        // Extract token name from label, symbols, or mint
        let token = '???';
        if (t.label) {
          const parts = t.label.split('_');
          token = parts[parts.length - 1].replace('$', '');
        } else if (type === 'buy' && t.outputSymbol) {
          token = t.outputSymbol.length > 12 ? t.outputSymbol.slice(0, 6) : t.outputSymbol;
        } else if (type === 'sell' && t.inputSymbol) {
          token = t.inputSymbol.length > 12 ? t.inputSymbol.slice(0, 6) : t.inputSymbol;
        } else if (type === 'buy' && t.outputMint) {
          token = t.outputMint.slice(0, 6);
        } else if (type === 'sell' && t.inputMint) {
          token = t.inputMint.slice(0, 6);
        }

        const sig = t.txSignature || t.signature || '';
        return {
          type: type,
          token: token,
          amount: t.inUsdValue || t.outUsdValue || 0,
          total: type === 'buy' ? (t.inUsdValue || 0) : (t.outUsdValue || 0),
          timestamp: t.timestamp ? new Date(t.timestamp).getTime() : Date.now(),
          tx: sig ? sig.slice(0, 8) + '…' : '',
          status: t.status || 'confirmed',
          pnl: t.realizedPnl || t.pnl || null,
          reason: t.reason || t.label || ''
        };
      });
      res.json(trades);
    } catch (e) {
      res.json(demoTrades());
    }
  });
});

// API: proxy CoinGecko prices
app.get('/api/prices', (req, res) => {
  const url = 'https://api.coingecko.com/api/v3/simple/price?ids=solana,bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true';
  https.get(url, { headers: { 'Accept': 'application/json', 'User-Agent': 'SolanaStreamDashboard/1.0' } }, (resp) => {
    let body = '';
    resp.on('data', c => body += c);
    resp.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        if (parsed.solana) return res.json(parsed);
        res.json(fallbackPrices());
      } catch (e) { res.json(fallbackPrices()); }
    });
  }).on('error', () => res.json(fallbackPrices()));
});

function fallbackPrices() {
  return {
    solana: { usd: 172.30, usd_24h_change: 2.4 },
    bitcoin: { usd: 104250, usd_24h_change: 1.1 },
    ethereum: { usd: 3420, usd_24h_change: -0.8 }
  };
}

function demoState() {
  return {
    portfolio_value: 95.20,
    pnl_percent: -22.6,
    sol_balance: 0.01,
    usdc_balance: 1.96,
    initial_value: 123.08,
    positions: [],
    wins: 6, losses: 19,
    total_pnl: -21.07,
    pnl_history: [0, -5, -10, -15, -18, -20, -22.6]
  };
}

function demoTrades() {
  const now = Date.now();
  return [
    { type: "buy", token: "SOL", total: 30.0, timestamp: now - 60000 * 5, tx: "5xK...mR2" },
    { type: "sell", token: "BONK", total: 12.5, timestamp: now - 60000 * 12, tx: "3aB...nQ7" },
  ];
}

app.listen(PORT, () => {
  console.log(`\n  🚀 Solana Stream Dashboard running at http://localhost:${PORT}\n`);
});
