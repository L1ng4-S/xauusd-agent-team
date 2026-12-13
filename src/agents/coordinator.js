const { GoogleGenerativeAI } = require("@google/generative-ai");

class Coordinator {
    constructor(apiKey) {
        this.genAI = new GoogleGenerativeAI(apiKey);
        this.model = this.genAI.getGenerativeModel({ model: "gemini-3.5-flash-lite" });
    }

    async coordinate(results) {
        console.log("[Coordinator] Merangkum semua analisis agen...");
        const prompt = `Gabungkan hasil analisis berikut menjadi satu laporan komprehensif untuk trading XAUUSD:
        1. Watcher: ${results.watcher}
        2. Macro: ${results.macro}
        3. Technical: ${results.tech}
        4. Risk: ${results.risk}
        Berikan kesimpulan akhir: BUY, SELL, atau WAIT.`;
        
        const result = await this.model.generateContent(prompt);
        return result.response.text();
    }
}

module.exports = Coordinator;
