const assert = require('assert');
const { isDuplicateSignal, runAnalysisCycle } = require('./src/scheduler');
const { logSignal, readSignals } = require('./src/agents/evaluator');
const Coordinator = require('./src/agents/coordinator');
const fs = require('fs');
const path = require('path');

async function runSchedulerTests() {
    console.log("=== Running Unit Tests for Scheduler, Concurrency Guard, Deduplication & Guards == ===\n");

    const SIGNALS_FILE = path.join(process.cwd(), 'logs', 'signals.jsonl');
    if (fs.existsSync(SIGNALS_FILE)) {
        fs.unlinkSync(SIGNALS_FILE);
    }

    // Test 1: Signal Deduplication (isDuplicateSignal)
    // Log a signal at current time
    logSignal({
        timestamp: new Date().toISOString(),
        source: "external-api",
        feedMode: "live",
        marketPrice: 2050.00,
        decision: "BUY",
        entry: 2050.00,
        sl: 2040.00,
        tp: 2075.00,
        lot: 0.1,
        rrr: 2.5,
        reasoning: "Test dedup",
        status: "OPEN"
    });

    // Check same decision, very close price (2050.50 is within 0.2% of 2050), within 15 mins
    const isDup = isDuplicateSignal("BUY", 2050.50, 15);
    assert.strictEqual(isDup, true, "Should detect duplicate signal for same decision and similar price within time window");

    // Check different decision -> not duplicate
    const isDupDiff = isDuplicateSignal("SELL", 2050.00, 15);
    assert.strictEqual(isDupDiff, false, "Should not be duplicate if decision differs");

    // Check price too far (> 0.2%) -> not duplicate
    const isDupFar = isDuplicateSignal("BUY", 2080.00, 15);
    assert.strictEqual(isDupFar, false, "Should not be duplicate if price difference exceeds threshold");

    console.log("Test 1 Passed: Signal deduplication logic works correctly.");

    // Test 2: NO_SETUP Telegram spam prevention
    // Mock global fetch to ensure telegram endpoint is NOT called when decision is NO SETUP
    let telegramCalled = false;
    const originalFetch = global.fetch;
    global.fetch = async (url) => {
        if (url && url.includes("api.telegram.org")) {
            telegramCalled = true;
        }
        return { ok: true, json: async () => ({ price: 2050 }) };
    };

    const coordinator = new Coordinator("dummy-key");
    // Force NO SETUP via non-live feedMode
    await coordinator.coordinate({
        watcher: "Price: 2050",
        macro: "Neutral",
        tech: "Neutral",
        risk: "Low"
    }, 2050, "external-api", new Date().toISOString(), "cached", 120, null);

    assert.strictEqual(telegramCalled, false, "Telegram API must NOT be called when decision is NO SETUP");
    console.log("Test 2 Passed: NO_SETUP successfully avoids Telegram notification spam.");

    global.fetch = originalFetch;

    // Clean up signals file
    if (fs.existsSync(SIGNALS_FILE)) {
        fs.unlinkSync(SIGNALS_FILE);
    }

    console.log("All Scheduler & Guard unit tests passed successfully!");
}

runSchedulerTests().catch(err => {
    console.error("Scheduler test failed:", err);
    process.exit(1);
});
