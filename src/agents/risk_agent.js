const { GoogleGenerativeAI } = require("@google/generative-ai");

class RiskAgent {
    constructor(apiKey) {
        this.genAI = new GoogleGenerativeAI(apiKey);
        this.model = this.genAI.getGenerativeModel({ model: "gemini-3.5-flash-lite" });
    }

    async evaluateRisk(analysisSummary, balance, currentPrice) {
        console.log("[Risk Agent] Mengevaluasi risiko dan ukuran posisi dengan acuan harga utama:", currentPrice);
        const prompt = `Acuan harga pasar utama saat ini untuk XAUUSD adalah ${currentPrice}. Berdasarkan analisis berikut: "${analysisSummary}" dan saldo akun $${balance}, hitung Lot Size yang aman dengan resiko 1-2%. Berikan saran Stop Loss dan Take Profit yang berpaku/relevan di sekitar harga pasar ${currentPrice}.`;
        const result = await this.model.generateContent(prompt);
        return result.response.text();
    }
}

module.exports = RiskAgent;
