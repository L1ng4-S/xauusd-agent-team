const { logSignal, readSignals, writeSignals, evaluateSignals } = require('./src/agents/evaluator');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

async function runEvaluatorTests() {
    console.log("=== Running Unit Tests for Signal Journaling and Performance Evaluation ===");

    const SIGNALS_FILE = path.join(process.cwd(), 'logs', 'signals.jsonl');

    // Clean logs/signals.jsonl before test
    if (fs.existsSync(SIGNALS_FILE)) {
        fs.unlinkSync(SIGNALS_FILE);
    }

    // Test 1: logSignal records a neat JSON line with all required fields
    const testSignal = {
        timestamp: "2026-12-14T12:00:00.000Z",
        source: "external-api",
        feedMode: "live",
        marketPrice: 2050.00,
        decision: "BUY",
        entry: 2050.00,
        sl: 2040.00,
        tp: 2075.00,
        lot: 0.1,
        rrr: 2.5,
        reasoning: "Test Buy Reasoning",
        status: "OPEN"
    };

    logSignal(testSignal);

    const signals = readSignals();
    assert.strictEqual(signals.length, 1, "Should have 1 signal logged");
    const logged = signals[0];

    assert(logged.id, "Signal should have an id");
    assert.strictEqual(logged.timestamp, testSignal.timestamp);
    assert.strictEqual(logged.source, testSignal.source);
    assert.strictEqual(logged.feedMode, testSignal.feedMode);
    assert.strictEqual(logged.marketPrice, testSignal.marketPrice);
    assert.strictEqual(logged.decision, testSignal.decision);
    assert.strictEqual(logged.entry, testSignal.entry);
    assert.strictEqual(logged.sl, testSignal.sl);
    assert.strictEqual(logged.tp, testSignal.tp);
    assert.strictEqual(logged.lot, testSignal.lot);
    assert.strictEqual(logged.rrr, testSignal.rrr);
    assert.strictEqual(logged.reasoning, testSignal.reasoning);
    assert.strictEqual(logged.status, "OPEN");

    console.log("Test 1 Passed: logSignal successfully appends complete JSON record.");

    // Test 2: Evaluation of BUY WIN (price reaches TP >= 2075)
    // Clear and log multiple signals for comprehensive testing
    if (fs.existsSync(SIGNALS_FILE)) {
        fs.unlinkSync(SIGNALS_FILE);
    }

    logSignal({
        decision: "BUY",
        entry: 2050.00,
        sl: 2040.00,
        tp: 2075.00,
        rrr: 2.5,
        status: "OPEN"
    }); // Should WIN at price 2080

    logSignal({
        decision: "BUY",
        entry: 2050.00,
        sl: 2040.00,
        tp: 2075.00,
        rrr: 2.5,
        status: "OPEN"
    }); // Should LOSS at price 2035

    logSignal({
        decision: "SELL",
        entry: 2050.00,
        sl: 2060.00,
        tp: 2025.00,
        rrr: 2.5,
        status: "OPEN"
    }); // Should WIN at price 2020 (SELL TP <= 2025)

    logSignal({
        decision: "NO SETUP",
        entry: 2050.00,
        sl: 2045.00,
        tp: 2055.00,
        rrr: 0.0,
        status: "NO_SETUP"
    }); // Should remain NO_SETUP

    // Let's evaluate with mixed prices or step by step, or evaluate individually
    // Actually evaluateSignals evaluates all OPEN signals against the single currentMarketPrice passed.
    // To test different outcomes, let's write specific test states or test evaluateSignals with specific prices.

    if (fs.existsSync(SIGNALS_FILE)) {
        fs.unlinkSync(SIGNALS_FILE);
    }

    // Test BUY WIN
    logSignal({ decision: "BUY", entry: 2050, sl: 2040, tp: 2070, rrr: 2.0, status: "OPEN" });
    let metrics = evaluateSignals(2075); // price 2075 >= tp 2070 -> WIN
    assert.strictEqual(metrics.signals[0].status, "WIN", "BUY signal should be WIN when price >= TP");
    assert.strictEqual(metrics.win, 1);
    assert.strictEqual(metrics.loss, 0);

    // Test BUY LOSS
    if (fs.existsSync(SIGNALS_FILE)) fs.unlinkSync(SIGNALS_FILE);
    logSignal({ decision: "BUY", entry: 2050, sl: 2040, tp: 2070, rrr: 2.0, status: "OPEN" });
    metrics = evaluateSignals(2035); // price 2035 <= sl 2040 -> LOSS
    assert.strictEqual(metrics.signals[0].status, "LOSS", "BUY signal should be LOSS when price <= SL");
    assert.strictEqual(metrics.loss, 1);

    // Test SELL WIN
    if (fs.existsSync(SIGNALS_FILE)) fs.unlinkSync(SIGNALS_FILE);
    logSignal({ decision: "SELL", entry: 2050, sl: 2060, tp: 2025, rrr: 2.5, status: "OPEN" });
    metrics = evaluateSignals(2020); // price 2020 <= tp 2025 -> WIN
    assert.strictEqual(metrics.signals[0].status, "WIN", "SELL signal should be WIN when price <= TP");
    assert.strictEqual(metrics.win, 1);

    // Test SELL LOSS
    if (fs.existsSync(SIGNALS_FILE)) fs.unlinkSync(SIGNALS_FILE);
    logSignal({ decision: "SELL", entry: 2050, sl: 2060, tp: 2025, rrr: 2.5, status: "OPEN" });
    metrics = evaluateSignals(2065); // price 2065 >= sl 2060 -> LOSS
    assert.strictEqual(metrics.signals[0].status, "LOSS", "SELL signal should be LOSS when price >= SL");
    assert.strictEqual(metrics.loss, 1);

    // Test OPEN (price between SL and TP)
    if (fs.existsSync(SIGNALS_FILE)) fs.unlinkSync(SIGNALS_FILE);
    logSignal({ decision: "BUY", entry: 2050, sl: 2040, tp: 2070, rrr: 2.0, status: "OPEN" });
    metrics = evaluateSignals(2055); // price 2055 is between 2040 and 2070 -> OPEN
    assert.strictEqual(metrics.signals[0].status, "OPEN", "Signal should remain OPEN if price is between SL and TP");
    assert.strictEqual(metrics.open, 1);

    console.log("Test 2 Passed: Signal evaluation (WIN, LOSS, OPEN for BUY and SELL) works correctly.");

    // Test 3: Metrics summary (total, win, loss, open, noSetup, winRate, avgRrr)
    if (fs.existsSync(SIGNALS_FILE)) fs.unlinkSync(SIGNALS_FILE);
    logSignal({ decision: "BUY", entry: 2050, sl: 2040, tp: 2070, rrr: 2.0, status: "WIN" });
    logSignal({ decision: "BUY", entry: 2050, sl: 2040, tp: 2070, rrr: 3.0, status: "LOSS" });
    logSignal({ decision: "NO SETUP", entry: 2050, sl: 2045, tp: 2055, rrr: 0.0, status: "NO_SETUP" });

    metrics = evaluateSignals(2050);
    assert.strictEqual(metrics.total, 3);
    assert.strictEqual(metrics.win, 1);
    assert.strictEqual(metrics.loss, 1);
    assert.strictEqual(metrics.noSetup, 1);
    assert.strictEqual(metrics.winRateNum, 50.0);
    assert.strictEqual(metrics.avgRrr, 1.67); // (2.0 + 3.0 + 0.0) / 3 = 1.666... -> 1.67

    console.log("Test 3 Passed: Summary metrics computation is accurate.");

    // Clean up
    if (fs.existsSync(SIGNALS_FILE)) {
        fs.unlinkSync(SIGNALS_FILE);
    }

    console.log("All Evaluator & Journaling unit tests passed successfully!");
}

runEvaluatorTests().catch(err => {
    console.error("Evaluator test failed:", err);
    process.exit(1);
});
