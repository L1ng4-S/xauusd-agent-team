const { GoogleGenerativeAI } = require("@google/generative-ai");

class MacroAgent {
    constructor(apiKey) {
        this.genAI = new GoogleGenerativeAI(apiKey);
        this.model = this.genAI.getGenerativeModel({ model: "gemini-3.5-flash-lite" });
    }

    async analyzeMacro(news) {
        console.log("[Macro Agent] Menganalisis berita ekonomi...");
        const prompt = `Sebagai ahli makroekonomi, analisis dampak berita berikut terhadap harga emas (XAUUSD): ${news}. Apakah sentimennya Bullish, Bearish, atau Netral?`;
        const result = await this.model.generateContent(prompt);
        return result.response.text();
    }
}

module.exports = MacroAgent;
