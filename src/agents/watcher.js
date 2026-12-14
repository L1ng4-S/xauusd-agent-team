const fs = require('fs');
const path = require('path');

class Watcher {
    constructor(apiKey) {
        this.apiKey = apiKey;
    }

    getCacheFilePath() {
        return path.join(process.cwd(), '.cache', 'last-price.json');
    }

    readCache() {
        try {
            const cachePath = this.getCacheFilePath();
            if (fs.existsSync(cachePath)) {
                const content = fs.readFileSync(cachePath, 'utf8');
                const data = JSON.parse(content);
                if (data && typeof data.price === 'number' && Number.isFinite(data.price) && data.price > 0) {
                    return data;
                }
            }
        } catch (e) {
            // ignore cache read errors
        }
        return null;
    }

    writeCache(data) {
        try {
            const cacheDir = path.join(process.cwd(), '.cache');
            if (!fs.existsSync(cacheDir)) {
                fs.mkdirSync(cacheDir, { recursive: true });
            }
            const cachePath = this.getCacheFilePath();
            fs.writeFileSync(cachePath, JSON.stringify(data, null, 2), 'utf8');
        } catch (e) {
            console.warn(`[Watcher] Gagal menyimpan cache ke file: ${e.message}`);
        }
    }

    async fetchWithTimeoutAndRetry(url, options = {}, timeoutMs = 5000, retries = 2, backoffMs = 1000) {
        for (let attempt = 0; attempt <= retries; attempt++) {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

            try {
                const response = await fetch(url, {
                    ...options,
                    signal: controller.signal
                });
                clearTimeout(timeoutId);

                if (!response.ok) {
                    if ([429].includes(response.status) || response.status >= 500) {
                        if (attempt < retries) {
                            console.warn(`[Watcher] API request returned status ${response.status}. Retrying (${attempt + 1}/${retries})...`);
                            await new Promise(resolve => setTimeout(resolve, backoffMs * Math.pow(2, attempt)));
                            continue;
                        }
                    }
                    throw new Error(`API request failed with status ${response.status}`);
                }

                return response;
            } catch (err) {
                clearTimeout(timeoutId);
                if (attempt === retries) {
                    throw err;
                }
                console.warn(`[Watcher] Fetch error (${err.message}). Retrying (${attempt + 1}/${retries})...`);
                await new Promise(resolve => setTimeout(resolve, backoffMs * Math.pow(2, attempt)));
            }
        }
    }

    async watchData() {
        console.log("[Watcher] Mengambil data harga XAUUSD terbaru dari API eksternal...");
        const marketApiKey = process.env.MARKET_DATA_API_KEY;

        try {
            const response = await this.fetchWithTimeoutAndRetry("https://api.gold-api.com/price/XAU", {
                headers: {
                    ...(marketApiKey ? { "x-access-key": marketApiKey } : {})
                }
            });

            const data = await response.json();
            const rawPrice = data.price || data.value;
            
            if (typeof rawPrice !== 'number' || !Number.isFinite(rawPrice) || rawPrice <= 0) {
                throw new Error(`Invalid price value received from API: ${rawPrice}`);
            }

            const price = rawPrice;
            const timestamp = new Date().toISOString();
            const source = "external-api";

            // Check anomaly against previous cache
            const cached = this.readCache();
            let anomalyWarning = null;
            if (cached && cached.price) {
                const diffPercent = Math.abs(price - cached.price) / cached.price;
                if (diffPercent > 0.10) { // 10% shift threshold
                    anomalyWarning = `ANOMALY WARNING: Price shifted by ${(diffPercent * 100).toFixed(2)}% compared to last cached price (${cached.price} -> ${price}).`;
                    console.warn(`[Watcher] ${anomalyWarning}`);
                }
            }

            const structuredData = {
                symbol: "XAUUSD",
                price: price,
                marketPrice: price,
                change: data.chp ? `${data.chp >= 0 ? '+' : ''}${data.chp}%` : "+0.5%",
                timestamp: timestamp,
                source: source,
                feedMode: "live",
                cacheAgeSec: 0,
                anomalyWarning: anomalyWarning
            };

            this.writeCache(structuredData);

            console.log("[Watcher] Berhasil mendapatkan data harga:", structuredData);
            return structuredData;

        } catch (error) {
            console.warn(`[Watcher] Gagal mengambil data dari API atau limit tercapai (${error.message}). Mencoba menggunakan cache...`);
            
            const cached = this.readCache();
            if (cached) {
                const now = Date.now();
                const cachedTime = new Date(cached.timestamp).getTime();
                const cacheAgeSec = Math.max(0, Math.floor((now - cachedTime) / 1000));

                const cachedResult = {
                    symbol: cached.symbol || "XAUUSD",
                    price: cached.price,
                    marketPrice: cached.marketPrice || cached.price,
                    change: cached.change || "+0.0%",
                    timestamp: cached.timestamp,
                    source: cached.source || "cache",
                    feedMode: "cached",
                    cacheAgeSec: cacheAgeSec,
                    anomalyWarning: null
                };

                console.log("[Watcher] Menggunakan data dari cache (.cache/last-price.json):", cachedResult);
                return cachedResult;
            }

            console.warn("[Watcher] Cache tidak tersedia atau tidak valid. Menggunakan simulation-fallback.");
            const fallbackData = {
                symbol: "XAUUSD",
                price: 3732,
                marketPrice: 3732,
                change: "+0.0%",
                timestamp: new Date().toISOString(),
                source: "simulation-fallback",
                feedMode: "fallback",
                cacheAgeSec: null,
                anomalyWarning: null
            };

            console.log("[Watcher] Data fallback:", fallbackData);
            return fallbackData;
        }
    }
}

module.exports = Watcher;
