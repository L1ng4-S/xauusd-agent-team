const { GoogleGenerativeAI } = require("@google/generative-ai");

class RiskAgent {
    constructor(apiKey) {
        this.genAI = new GoogleGenerativeAI(apiKey);
        this.model = this.genAI.getGenerativeModel({ model: "gemini-3.5-flash-lite" });
    }

    async evaluateRisk(analysisSummary, balance, currentPrice, watcherContext = {}) {
        console.log("[Risk Agent] Mengevaluasi risiko dan ukuran posisi dengan acuan harga utama:", currentPrice);
        const { feedMode, anomalyWarning } = watcherContext;
        const prompt = `Acuan harga pasar utama saat ini untuk XAUUSD adalah ${currentPrice}. 
Context Pasar:
- Feed Mode: ${feedMode || 'live'}
- Anomaly Warning: ${anomalyWarning || 'None'}
Berdasarkan analisis berikut: "${analysisSummary}" dan saldo akun $${balance}, hitung Lot Size yang aman dengan resiko 1-2%. Berikan saran Stop Loss dan Take Profit yang berpaku/relevan di sekitar harga pasar ${currentPrice}. Jika feedMode bukan 'live' atau ada anomalyWarning, pertimbangkan rekomendasi NO SETUP atau WAIT.`;
        const result = await this.model.generateContent(prompt);
        return result.response.text();
    }
}

module.exports = RiskAgent;
