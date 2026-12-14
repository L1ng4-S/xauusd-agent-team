const Watcher = require('./src/agents/watcher');
const assert = require('assert');
const fs = require('fs');
const path = require('path');

async function runWatcherTests() {
    console.log("=== Running Unit Tests for Watcher (Gold API, Caching, Fallback, Anomaly & Metadata) ===");

    const watcher = new Watcher("dummy-key");

    // Clean .cache before test
    const cachePath = path.join(process.cwd(), '.cache', 'last-price.json');
    if (fs.existsSync(cachePath)) {
        fs.unlinkSync(cachePath);
    }

    // Test normal fetch (live)
    const result = await watcher.watchData();

    assert(result, "Watcher should return a result object");
    assert.strictEqual(result.symbol, "XAUUSD", "symbol should be XAUUSD");
    assert(typeof result.price === 'number' && Number.isFinite(result.price) && result.price > 0, "price must be a positive finite number");
    assert(typeof result.marketPrice === 'number' && Number.isFinite(result.marketPrice) && result.marketPrice > 0, "marketPrice must be a positive finite number");
    assert.strictEqual(result.source, "external-api", "source should be 'external-api'");
    assert.strictEqual(result.feedMode, "live", "feedMode should be 'live'");
    assert.strictEqual(result.cacheAgeSec, 0, "cacheAgeSec should be 0 for live feed");

    console.log("Test Watcher Live Passed:", result);

    // Test caching mechanism & cached feedMode
    // Mock fetch to fail, should fallback to cache
    const originalFetch = global.fetch;
    global.fetch = async () => ({
        ok: false,
        status: 429
    });

    const cachedResult = await watcher.watchData();
    assert.strictEqual(cachedResult.feedMode, "cached", "feedMode should be 'cached'");
    assert.strictEqual(cachedResult.source, "external-api", "source should match cached source");
    assert(typeof cachedResult.cacheAgeSec === 'number' && cachedResult.cacheAgeSec >= 0, "cacheAgeSec should be a number >= 0");
    assert.strictEqual(cachedResult.price, result.price, "Cached price should match previous live price");

    console.log("Test Watcher Cached Fallback Passed:", cachedResult);

    // Test pure fallback (no cache and fetch fails)
    if (fs.existsSync(cachePath)) {
        fs.unlinkSync(cachePath);
    }

    const fallbackResult = await watcher.watchData();
    assert.strictEqual(fallbackResult.price, 3732, "Fallback price should be 3732");
    assert.strictEqual(fallbackResult.marketPrice, 3732, "Fallback marketPrice should be 3732");
    assert.strictEqual(fallbackResult.source, "simulation-fallback", "Fallback source should be 'simulation-fallback'");
    assert.strictEqual(fallbackResult.feedMode, "fallback", "feedMode should be 'fallback'");
    assert.strictEqual(fallbackResult.cacheAgeSec, null, "cacheAgeSec should be null for fallback");

    // Test Anomaly Warning
    // Write an old cache with price 2000, and mock live fetch returning 4000 (>10% change)
    const oldCacheData = {
        symbol: "XAUUSD",
        price: 2000,
        marketPrice: 2000,
        change: "+0.0%",
        timestamp: new Date().toISOString(),
        source: "external-api"
    };
    const cacheDir = path.join(process.cwd(), '.cache');
    if (!fs.existsSync(cacheDir)) {
        fs.mkdirSync(cacheDir, { recursive: true });
    }
    fs.writeFileSync(cachePath, JSON.stringify(oldCacheData), 'utf8');

    global.fetch = async () => ({
        ok: true,
        json: async () => ({ price: 4000, chp: 100 })
    });

    const anomalyResult = await watcher.watchData();
    assert.strictEqual(anomalyResult.feedMode, "live", "feedMode should be 'live'");
    assert(anomalyResult.anomalyWarning && anomalyResult.anomalyWarning.includes("ANOMALY WARNING"), "Should trigger anomalyWarning for extreme price shift");

    console.log("Test Watcher Anomaly Warning Passed:", anomalyResult.anomalyWarning);

    global.fetch = originalFetch;
    // Clean up cache
    if (fs.existsSync(cachePath)) {
        fs.unlinkSync(cachePath);
    }

    console.log("All Watcher Tests Passed successfully!");
}

runWatcherTests().catch((err) => {
    console.error("Watcher test failed:", err);
    process.exit(1);
});
