class Watcher {
    constructor(apiKey) {
        this.apiKey = apiKey;
    }

    async watchData() {
        console.log("[Watcher] Mengambil data harga XAUUSD terbaru dari API eksternal...");
        const marketApiKey = process.env.MARKET_DATA_API_KEY;

        try {
            const response = await fetch("https://api.gold-api.com/price/XAU", {
                headers: {
                    ...(marketApiKey ? { "x-access-key": marketApiKey } : {})
                }
            });

            if (!response.ok || [401, 403, 429].includes(response.status)) {
                throw new Error(`API request failed with status ${response.status}`);
            }

            const data = await response.json();
            const rawPrice = data.price || data.value;
            const price = (typeof rawPrice === 'number' && Number.isFinite(rawPrice) && rawPrice > 0) ? rawPrice : 3732;

            const structuredData = {
                symbol: "XAUUSD",
                price: price,
                marketPrice: price,
                change: data.chp ? `${data.chp >= 0 ? '+' : ''}${data.chp}%` : "+0.5%",
                timestamp: new Date().toISOString(),
                source: "external-api (Twelve Data)"
            };

            console.log("[Watcher] Berhasil mendapatkan data harga:", structuredData);
            return structuredData;

        } catch (error) {
            console.warn(`[Watcher] Gagal mengambil data dari API atau limit tercapai (${error.message}). Menggunakan fallback data.`);
            
            const fallbackData = {
                symbol: "XAUUSD",
                price: 3732,
                marketPrice: 3732,
                change: "+0.0%",
                timestamp: new Date().toISOString(),
                source: "fallback-price (Twelve Data)"
            };

            console.log("[Watcher] Data fallback:", fallbackData);
            return fallbackData;
        }
    }
}

module.exports = Watcher;
