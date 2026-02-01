// ========== CONFIG ==========
// For GitHub Pages: use static JSON in data/ folder + direct CoinGecko
// For local server: use /api/* endpoints
const IS_PAGES = location.hostname.includes('github.io') || location.protocol === 'file:';
const API_BASE = '';
const REFRESH_MS = 10000;
const PRICE_REFRESH_MS = 30000;

// ========== STATE ==========
let prevPrices = {};
let particles = [];
let tps = 0;
let blockHeight = 0;
let canvas, ctx, cw, ch;
let wsConnected = false;
let simulationStarted = false;

// ========== INIT ==========
document.addEventListener('DOMContentLoaded', () => {
  initCanvas();
  updateClock();
  setInterval(updateClock, 1000);

  fetchState();
  fetchTrades();
  fetchPrices();

  setInterval(fetchState, REFRESH_MS);
  setInterval(fetchTrades, REFRESH_MS);
  setInterval(fetchPrices, PRICE_REFRESH_MS);

  initSolanaWS();
  requestAnimationFrame(renderLoop);
});

// ========== CLOCK ==========
function updateClock() {
  const now = new Date();
  const h = String(now.getUTCHours()).padStart(2, '0');
  const m = String(now.getUTCMinutes()).padStart(2, '0');
  const s = String(now.getUTCSeconds()).padStart(2, '0');
  document.getElementById('utcClock').textContent = `${h}:${m}:${s} UTC`;
}

// ========== FETCH STATE ==========
async function fetchState() {
  try {
    const url = IS_PAGES ? `data/state.json?t=${Date.now()}` : `${API_BASE}/api/state`;
    const res = await fetch(url);
    const data = await res.json();
    renderPortfolio(data);
    renderPositions(data.positions || []);
    renderWinLoss(data);
  } catch (e) { console.warn('State fetch error:', e); }
}

// ========== FETCH TRADES ==========
async function fetchTrades() {
  try {
    const url = IS_PAGES ? `data/trades.json?t=${Date.now()}` : `${API_BASE}/api/trades`;
    const res = await fetch(url);
    const data = await res.json();
    renderTrades(data);
  } catch (e) { console.warn('Trades fetch error:', e); }
}

// ========== FETCH PRICES ==========
async function fetchPrices() {
  try {
    let data;
    if (IS_PAGES) {
      const res = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=solana,bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true');
      const cg = await res.json();
      data = {
        solana: { usd: cg.solana?.usd, usd_24h_change: cg.solana?.usd_24h_change },
        bitcoin: { usd: cg.bitcoin?.usd, usd_24h_change: cg.bitcoin?.usd_24h_change },
        ethereum: { usd: cg.ethereum?.usd, usd_24h_change: cg.ethereum?.usd_24h_change }
      };
    } else {
      const res = await fetch(`${API_BASE}/api/prices`);
      data = await res.json();
    }
    renderPrices(data);
  } catch (e) { console.warn('Prices fetch error:', e); }
}

// ========== RENDER PORTFOLIO ==========
function renderPortfolio(data) {
  const el = document.getElementById('portfolioValue');
  const currentVal = parseFloat(el.dataset.current || 0);
  const targetVal = data.portfolio_value || 0;
  animateValue(el, currentVal, targetVal, 1500, v => '$' + formatNum(v, 2));
  el.dataset.current = targetVal;

  const pnl = data.pnl_percent || 0;
  const pnlEl = document.getElementById('pnlValue');
  const pnlBox = document.getElementById('pnlBox');
  pnlEl.textContent = (pnl >= 0 ? '+' : '') + pnl.toFixed(1) + '%';
  pnlEl.className = 'pnl-value ' + (pnl >= 0 ? 'positive' : 'negative');
  pnlBox.className = 'pnl-box ' + (pnl >= 0 ? 'positive' : 'negative');

  document.getElementById('solBalance').textContent = formatNum(data.sol_balance || 0, 4);
  document.getElementById('usdcBalance').textContent = formatNum(data.usdc_balance || 0, 2);

  if (data.pnl_history) drawSparkline(data.pnl_history);
}

// ========== SPARKLINE ==========
function drawSparkline(data) {
  const c = document.getElementById('sparkline');
  const cx = c.getContext('2d');
  const w = c.width, h = c.height;
  cx.clearRect(0, 0, w, h);

  if (data.length < 2) return;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;

  const isNeg = data[data.length - 1] < 0;
  const color = isNeg ? '#ff3366' : '#00ff88';

  const grad = cx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, isNeg ? 'rgba(255,51,102,0.3)' : 'rgba(0,255,136,0.3)');
  grad.addColorStop(1, 'transparent');

  cx.beginPath();
  data.forEach((v, i) => {
    const x = (i / (data.length - 1)) * w;
    const y = h - ((v - min) / range) * (h - 4) - 2;
    i === 0 ? cx.moveTo(x, y) : cx.lineTo(x, y);
  });
  cx.strokeStyle = color;
  cx.lineWidth = 2;
  cx.stroke();

  cx.lineTo(w, h);
  cx.lineTo(0, h);
  cx.closePath();
  cx.fillStyle = grad;
  cx.fill();
}

// ========== RENDER POSITIONS ==========
function renderPositions(positions) {
  const body = document.getElementById('positionsBody');
  document.getElementById('posCount').textContent = positions.length;

  const html = positions.map(p => {
    const pnlPct = p.pnl_pct !== undefined ? p.pnl_pct : ((p.current_price - p.entry_price) / p.entry_price * 100);
    const value = p.value !== undefined ? p.value : (p.current_price * p.amount);
    const cost = p.cost || 0;
    const age = formatAge(p.entry_time);
    const pnlClass = pnlPct >= 0 ? 'pnl-positive' : 'pnl-negative';
    const pnlStr = (pnlPct >= 0 ? '+' : '') + pnlPct.toFixed(1) + '%';
    const illiqBadge = p.illiquid ? '<span class="illiquid-dot" title="Illiquid">●</span>' : '';

    return `<div class="position-row">
      <span class="token-name">${truncate(p.token, 10)}${illiqBadge}</span>
      <span class="dim">$${formatNum(cost, 2)}</span>
      <span>$${formatNum(value, 2)}</span>
      <span class="${pnlClass}">${pnlStr}</span>
      <span class="dim">${age}</span>
    </div>`;
  }).join('');

  body.innerHTML = html;
}

function truncate(s, len) {
  return s.length > len ? s.slice(0, len) + '…' : s;
}

// ========== RENDER TRADES ==========
function renderTrades(trades) {
  const body = document.getElementById('tradesBody');
  const sorted = trades.sort((a, b) => b.timestamp - a.timestamp).slice(0, 15);

  const html = sorted.map(t => {
    const time = formatTime(t.timestamp);
    const pnlHtml = t.pnl != null && t.pnl !== 0
      ? `<span class="${t.pnl >= 0 ? 'pnl-positive' : 'pnl-negative'}" style="font-size:10px">${t.pnl >= 0 ? '+' : ''}$${formatNum(Math.abs(t.pnl), 2)}</span>`
      : '';
    return `<div class="trade-item ${t.type}">
      <span class="trade-type">${t.type.toUpperCase()}</span>
      <span class="trade-token">${truncate(t.token || '???', 10)}</span>
      <span class="trade-total">$${formatNum(t.total, 2)}</span>
      ${pnlHtml}
      <span class="trade-time">${time}</span>
      <span class="trade-tx">${t.tx || ''}</span>
    </div>`;
  }).join('');

  body.innerHTML = html;
}

// ========== RENDER PRICES ==========
function renderPrices(data) {
  const coins = [
    { id: 'solana', key: 'sol' },
    { id: 'bitcoin', key: 'btc' },
    { id: 'ethereum', key: 'eth' }
  ];

  coins.forEach(({ id, key }) => {
    const info = data[id];
    if (!info) return;

    const priceEl = document.getElementById(`price-${key}`);
    const changeEl = document.getElementById(`change-${key}`);
    const price = info.usd;
    const change = info.usd_24h_change || 0;

    const prev = prevPrices[key];
    if (prev !== undefined && prev !== price) {
      const flashClass = price > prev ? 'flash-green' : 'flash-red';
      priceEl.classList.add(flashClass);
      setTimeout(() => priceEl.classList.remove(flashClass), 800);
    }
    prevPrices[key] = price;

    priceEl.textContent = '$' + (price >= 1000 ? formatNum(price, 0) : formatNum(price, 2));
    changeEl.textContent = (change >= 0 ? '+' : '') + change.toFixed(1) + '%';
    changeEl.className = 'ticker-change ' + (change >= 0 ? 'positive' : 'negative');
  });
}

// ========== WIN/LOSS ==========
function renderWinLoss(data) {
  const wins = data.wins || 0;
  const losses = data.losses || 0;
  document.getElementById('winCount').textContent = wins;
  document.getElementById('lossCount').textContent = losses;

  const total = wins + losses;
  const winrate = total > 0 ? ((wins / total) * 100) : 0;
  document.getElementById('winratePct').textContent = winrate.toFixed(1) + '% Win Rate';
  document.getElementById('winrateFill').style.width = winrate + '%';

  const pnlEl = document.getElementById('totalPnl');
  const totalPnl = data.total_pnl || 0;
  pnlEl.textContent = (totalPnl >= 0 ? '+$' : '-$') + formatNum(Math.abs(totalPnl), 2);
  pnlEl.className = 'total-pnl ' + (totalPnl >= 0 ? 'positive' : 'negative');
}

// ========== CANVAS BLOCK VISUALIZER ==========
function initCanvas() {
  canvas = document.getElementById('blockCanvas');
  ctx = canvas.getContext('2d');
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);
}

function resizeCanvas() {
  const card = canvas.parentElement;
  canvas.width = card.clientWidth - 28;
  canvas.height = card.clientHeight - 48;
  cw = canvas.width;
  ch = canvas.height;
}

const COLORS = ['#00f0ff', '#00ff88', '#9945ff', '#ff3366', '#ffd700', '#00f0ff', '#9945ff'];

function spawnParticles(count) {
  for (let i = 0; i < count; i++) {
    particles.push({
      x: -Math.random() * 60,
      y: Math.random() * ch,
      vx: 1.5 + Math.random() * 3,
      vy: (Math.random() - 0.5) * 0.8,
      r: 1.5 + Math.random() * 2.5,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      alpha: 0.6 + Math.random() * 0.4,
      trail: [],
      life: 0,
      maxLife: 200 + Math.random() * 300,
    });
  }
}

function renderLoop() {
  if (!cw || !ch) { requestAnimationFrame(renderLoop); return; }
  ctx.clearRect(0, 0, cw, ch);

  // Subtle grid
  ctx.strokeStyle = 'rgba(255,255,255,0.015)';
  ctx.lineWidth = 1;
  for (let x = 0; x < cw; x += 60) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, ch); ctx.stroke();
  }
  for (let y = 0; y < ch; y += 40) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cw, y); ctx.stroke();
  }

  // Update & draw particles
  particles = particles.filter(p => p.x < cw + 20 && p.life < p.maxLife);

  // Cap at 300 particles
  if (particles.length > 300) particles = particles.slice(-300);

  particles.forEach(p => {
    p.life++;
    p.trail.push({ x: p.x, y: p.y });
    if (p.trail.length > 10) p.trail.shift();

    p.x += p.vx;
    p.y += p.vy;
    p.vy += (Math.random() - 0.5) * 0.1;
    p.vy *= 0.98;

    // Trail
    if (p.trail.length > 1) {
      for (let i = 1; i < p.trail.length; i++) {
        const a = (i / p.trail.length) * p.alpha * 0.25;
        ctx.globalAlpha = a;
        ctx.beginPath();
        ctx.arc(p.trail[i].x, p.trail[i].y, p.r * (i / p.trail.length) * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      }
    }

    // Main particle
    const fadeOut = Math.max(0, 1 - p.life / p.maxLife * 0.5);
    ctx.globalAlpha = p.alpha * fadeOut;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();

    // Glow
    ctx.globalAlpha = p.alpha * fadeOut * 0.3;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * 3, 0, Math.PI * 2);
    const grd = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 3);
    grd.addColorStop(0, p.color);
    grd.addColorStop(1, 'transparent');
    ctx.fillStyle = grd;
    ctx.fill();
  });

  ctx.globalAlpha = 1;
  requestAnimationFrame(renderLoop);
}

// ========== SOLANA WEBSOCKET ==========
function initSolanaWS() {
  let retries = 0;
  const MAX_RETRIES = 3;

  function connect() {
    if (retries >= MAX_RETRIES) {
      console.log('WS max retries reached, using simulation');
      startSimulation();
      return;
    }

    try {
      const ws = new WebSocket('wss://api.mainnet-beta.solana.com');
      let subId = null;
      let txCount = 0;
      let lastTpsTime = Date.now();

      ws.onopen = () => {
        console.log('Solana WS connected');
        retries = 0;
        wsConnected = true;
        ws.send(JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'slotSubscribe'
        }));
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.result !== undefined && subId === null) subId = msg.result;

          if (msg.method === 'slotNotification') {
            const slot = msg.params?.result?.slot || 0;
            blockHeight = slot;
            document.getElementById('blockHeight').textContent = 'SLOT #' + slot.toLocaleString();

            const count = 5 + Math.floor(Math.random() * 15);
            spawnParticles(count);
            txCount += count;

            const now = Date.now();
            const elapsed = (now - lastTpsTime) / 1000;
            if (elapsed >= 2) {
              tps = Math.round(txCount / elapsed);
              document.getElementById('tps-counter').textContent = tps.toLocaleString();
              txCount = 0;
              lastTpsTime = now;
            }
          }
        } catch (e) { /* ignore */ }
      };

      ws.onclose = () => {
        wsConnected = false;
        retries++;
        console.log(`Solana WS closed, retry ${retries}/${MAX_RETRIES}...`);
        setTimeout(connect, 3000);
      };

      ws.onerror = () => ws.close();
    } catch (e) {
      retries = MAX_RETRIES;
      startSimulation();
    }
  }

  function startSimulation() {
    if (simulationStarted) return;
    simulationStarted = true;
    console.log('Starting particle simulation');
    let simSlot = 350000000;

    setInterval(() => {
      const fakeTps = 2000 + Math.floor(Math.random() * 2000);
      tps = fakeTps;
      document.getElementById('tps-counter').textContent = fakeTps.toLocaleString();
      spawnParticles(6 + Math.floor(Math.random() * 10));
      simSlot += Math.floor(Math.random() * 3) + 1;
      blockHeight = simSlot;
      document.getElementById('blockHeight').textContent = 'SLOT #' + simSlot.toLocaleString();
    }, 400);
  }

  connect();
}

// ========== HELPERS ==========
function formatNum(n, decimals) {
  return Number(n).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  });
}

function formatPrice(p) {
  if (p >= 1) return formatNum(p, 2);
  if (p >= 0.01) return formatNum(p, 4);
  return p.toFixed(7).replace(/0+$/, '');
}

function formatAge(ts) {
  const diff = Date.now() - ts;
  if (diff < 0) return 'now';
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(hours / 24);
  if (days > 0) return days + 'd ' + (hours % 24) + 'h';
  if (hours > 0) return hours + 'h';
  const mins = Math.floor(diff / 60000);
  return mins + 'm';
}

function formatTime(ts) {
  const d = new Date(ts);
  const h = String(d.getUTCHours()).padStart(2, '0');
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  return h + ':' + m;
}

function animateValue(el, start, end, duration, formatter) {
  const startTime = performance.now();
  function update(now) {
    const elapsed = now - startTime;
    const progress = Math.min(elapsed / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = start + (end - start) * eased;
    el.textContent = formatter(current);
    if (progress < 1) requestAnimationFrame(update);
  }
  requestAnimationFrame(update);
}
