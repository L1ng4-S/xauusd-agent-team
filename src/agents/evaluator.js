const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const LOGS_DIR = path.join(process.cwd(), 'logs');
const SIGNALS_FILE = path.join(LOGS_DIR, 'signals.jsonl');

function ensureLogsDir() {
    if (!fs.existsSync(LOGS_DIR)) {
        fs.mkdirSync(LOGS_DIR, { recursive: true });
    }
}

function logSignal(signalData) {
    ensureLogsDir();
    const record = {
        id: signalData.id || (crypto.randomUUID ? crypto.randomUUID() : 'sig-' + Date.now() + '-' + Math.random().toString(36).substring(2, 9)),
        timestamp: signalData.timestamp || new Date().toISOString(),
        source: signalData.source || 'unknown',
        feedMode: signalData.feedMode || 'live',
        marketPrice: Number(signalData.marketPrice),
        decision: signalData.decision,
        entry: Number(signalData.entry),
        sl: Number(signalData.sl),
        tp: Number(signalData.tp),
        lot: Number(signalData.lot),
        rrr: Number(signalData.rrr !== undefined ? signalData.rrr : (signalData.risk_to_reward || 0)),
        reasoning: signalData.reasoning || '',
        status: signalData.status || (signalData.decision === 'NO SETUP' ? 'NO_SETUP' : 'OPEN')
    };

    fs.appendFileSync(SIGNALS_FILE, JSON.stringify(record) + '\n', 'utf8');
    return record;
}

function readSignals() {
    if (!fs.existsSync(SIGNALS_FILE)) {
        return [];
    }
    const content = fs.readFileSync(SIGNALS_FILE, 'utf8');
    const lines = content.split('\n').filter(line => line.trim() !== '');
    return lines.map(line => {
        try {
            return JSON.parse(line);
        } catch (e) {
            return null;
        }
    }).filter(item => item !== null);
}

function writeSignals(signals) {
    ensureLogsDir();
    const content = signals.map(s => JSON.stringify(s)).join('\n') + (signals.length > 0 ? '\n' : '');
    fs.writeFileSync(SIGNALS_FILE, content, 'utf8');
}

function evaluateSignals(currentMarketPrice) {
    const signals = readSignals();
    const price = Number(currentMarketPrice);

    for (let signal of signals) {
        if (signal.status === 'OPEN') {
            if (signal.decision === 'BUY') {
                if (price >= signal.tp) {
                    signal.status = 'WIN';
                } else if (price <= signal.sl) {
                    signal.status = 'LOSS';
                }
            } else if (signal.decision === 'SELL') {
                if (price <= signal.tp) {
                    signal.status = 'WIN';
                } else if (price >= signal.sl) {
                    signal.status = 'LOSS';
                }
            }
        }
    }

    writeSignals(signals);

    // Compute summary metrics
    const total = signals.length;
    let win = 0;
    let loss = 0;
    let open = 0;
    let noSetup = 0;
    let totalRrr = 0;
    let rrrCount = 0;

    for (let s of signals) {
        if (s.status === 'WIN') win++;
        else if (s.status === 'LOSS') loss++;
        else if (s.status === 'OPEN') open++;
        else if (s.status === 'NO_SETUP') noSetup++;

        if (typeof s.rrr === 'number' && Number.isFinite(s.rrr)) {
            totalRrr += s.rrr;
            rrrCount++;
        }
    }

    const resolvedTotal = win + loss;
    const winRateVal = resolvedTotal > 0 ? Number(((win / resolvedTotal) * 100).toFixed(2)) : 0;
    const avgRrr = rrrCount > 0 ? Number((totalRrr / rrrCount).toFixed(2)) : 0;

    return {
        total,
        win,
        loss,
        open,
        noSetup,
        winRate: `${winRateVal}%`,
        winRateNum: winRateVal,
        avgRrr,
        signals
    };
}

module.exports = {
    logSignal,
    readSignals,
    writeSignals,
    evaluateSignals
};

// If run directly as script
if (require.main === module) {
    const args = process.argv.slice(2);
    const priceArg = args[0] ? parseFloat(args[0]) : 2050.00;
    console.log(`Evaluasi sinyal dengan harga acuan terbaru: ${priceArg}`);
    const metrics = evaluateSignals(priceArg);
    console.log("Ringkasan Performa Sinyal:", {
        total: metrics.total,
        win: metrics.win,
        loss: metrics.loss,
        open: metrics.open,
        noSetup: metrics.noSetup,
        winRate: metrics.winRate,
        avgRrr: metrics.avgRrr
    });
}
