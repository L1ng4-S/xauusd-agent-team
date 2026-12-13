const { GoogleGenerativeAI } = require("@google/generative-ai");

class Watcher {
    constructor(apiKey) {
        this.genAI = new GoogleGenerativeAI(apiKey);
        this.model = this.genAI.getGenerativeModel({ model: "gemini-3.5-flash-lite" });
    }

    async watchData(marketData) {
        console.log("[Watcher] Memantau pergerakan harga...");
        const prompt = `Analisis pergerakan harga XAUUSD saat ini: ${JSON.stringify(marketData)}. Berikan ringkasan tren singkat.`;
        const result = await this.model.generateContent(prompt);
        return result.response.text();
    }
}

module.exports = Watcher;
