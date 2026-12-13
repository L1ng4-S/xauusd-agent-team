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

            if (!response.ok) {
                throw new Error(`API request failed with status ${response.status}`);
            }

            const data = await response.json();

            const structuredData = {
                symbol: "XAUUSD",
                price: data.price || data.value || 2050.45,
                change: data.chp ? `${data.chp >= 0 ? '+' : ''}${data.chp}%` : "+0.5%",
                timestamp: new Date().toISOString(),
                source: "external-api"
            };

            console.log("[Watcher] Berhasil mendapatkan data harga:", structuredData);
            return structuredData;

        } catch (error) {
            console.warn(`[Watcher] Gagal mengambil data dari API atau limit tercapai (${error.message}). Menggunakan fallback data simulasi.`);
            
            const fallbackData = {
                symbol: "XAUUSD",
                price: 2050.45,
                change: "+0.5%",
                timestamp: new Date().toISOString(),
                source: "simulation-fallback"
            };

            console.log("[Watcher] Data fallback:", fallbackData);
            return fallbackData;
        }
    }
}

module.exports = Watcher;
