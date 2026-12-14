const { GoogleGenerativeAI } = require("@google/generative-ai");

class TechAgent {
    constructor(apiKey) {
        this.genAI = new GoogleGenerativeAI(apiKey);
        this.model = this.genAI.getGenerativeModel({ model: "gemini-3.5-flash-lite" });
    }

    async analyzeTechnical(indicators, currentPrice, watcherContext = {}) {
        console.log("[Tech Agent] Menganalisis indikator teknikal dengan acuan harga utama:", currentPrice);
        const { timestamp, feedMode, cacheAgeSec, anomalyWarning } = watcherContext;
        const prompt = `Sebagai trader pro, acuan harga pasar utama saat ini untuk XAUUSD adalah ${currentPrice}. 
Context Pasar:
- Feed Mode: ${feedMode || 'live'}
- Cache Age Sec: ${cacheAgeSec !== undefined ? cacheAgeSec : 'N/A'}
- Anomaly Warning: ${anomalyWarning || 'None'}
Analisis indikator teknikal berikut berdasarkan harga pasar tersebut: ${JSON.stringify(indicators)}. Tentukan level Support/Resistance dan sinyal potensial yang relevan dengan harga ${currentPrice} serta jaga konsistensi narasi dengan kondisi market data di atas.`;
        const result = await this.model.generateContent(prompt);
        return result.response.text();
    }
}

module.exports = TechAgent;
