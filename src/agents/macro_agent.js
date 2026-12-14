const { GoogleGenerativeAI } = require("@google/generative-ai");

class MacroAgent {
    constructor(apiKey) {
        this.genAI = new GoogleGenerativeAI(apiKey);
        this.model = this.genAI.getGenerativeModel({ model: "gemini-3.5-flash-lite" });
    }

    async analyzeMacro(news, watcherContext = {}) {
        console.log("[Macro Agent] Menganalisis berita ekonomi...");
        const { marketPrice, timestamp, feedMode, cacheAgeSec, anomalyWarning } = watcherContext;
        const prompt = `Sebagai ahli makroekonomi, analisis dampak berita berikut terhadap harga emas (XAUUSD): ${news}. 
Context Pasar Utama:
- Market Price: ${marketPrice || 'N/A'}
- Feed Mode: ${feedMode || 'live'}
- Timestamp: ${timestamp || 'N/A'}
- Anomaly Warning: ${anomalyWarning || 'None'}
Apakah sentimennya Bullish, Bearish, atau Netral? Jaga narasi tetap konsisten dengan data input dan kondisi feed tersebut.`;
        const result = await this.model.generateContent(prompt);
        return result.response.text();
    }
}

module.exports = MacroAgent;
