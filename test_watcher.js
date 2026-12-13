const Watcher = require('./src/agents/watcher');
const assert = require('assert');

async function runWatcherTests() {
    console.log("=== Running Unit Tests for Watcher (Gold API & Fallback) ===");

    const watcher = new Watcher("dummy-key");

    // Test normal fetch
    const result = await watcher.watchData();

    assert(result, "Watcher should return a result object");
    assert.strictEqual(typeof result.symbol, "string", "symbol should be a string");
    assert.strictEqual(result.symbol, "XAUUSD", "symbol should be XAUUSD");
    assert(typeof result.price === 'number' && Number.isFinite(result.price) && result.price > 0, "price must be a positive finite number");
    assert(typeof result.marketPrice === 'number' && Number.isFinite(result.marketPrice) && result.marketPrice > 0, "marketPrice must be a positive finite number");
    assert.strictEqual(typeof result.source, "string", "source should be a string");
    assert.strictEqual(result.source, "external-api", "source should be 'external-api'");
    assert.strictEqual(typeof result.change, "string", "change should be a string");
    assert.strictEqual(typeof result.timestamp, "string", "timestamp should be a string");

    console.log("Test Watcher Passed: Watcher returned valid structured data:", result);

    // Test fallback on error / status 429
    const originalFetch = global.fetch;
    global.fetch = async () => ({
        ok: false,
        status: 429
    });

    const fallbackResult = await watcher.watchData();
    assert.strictEqual(fallbackResult.price, 3732, "Fallback price should be 3732");
    assert.strictEqual(fallbackResult.marketPrice, 3732, "Fallback marketPrice should be 3732");
    assert.strictEqual(fallbackResult.source, "simulation-fallback", "Fallback source should be 'simulation-fallback'");

    global.fetch = originalFetch;
    console.log("Test Watcher Fallback Passed successfully!");
}

runWatcherTests().catch((err) => {
    console.error("Watcher test failed:", err);
    process.exit(1);
});
