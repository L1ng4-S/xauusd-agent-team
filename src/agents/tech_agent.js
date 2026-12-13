const { GoogleGenerativeAI } = require("@google/generative-ai");

class TechAgent {
    constructor(apiKey) {
        this.genAI = new GoogleGenerativeAI(apiKey);
        this.model = this.genAI.getGenerativeModel({ model: "gemini-3.5-flash-lite" });
    }

    async analyzeTechnical(indicators) {
        console.log("[Tech Agent] Menganalisis indikator teknikal...");
        const prompt = `Sebagai trader pro, analisis indikator teknikal XAUUSD berikut: ${JSON.stringify(indicators)}. Tentukan level Support/Resistance dan sinyal potensial.`;
        const result = await this.model.generateContent(prompt);
        return result.response.text();
    }
}

module.exports = TechAgent;
