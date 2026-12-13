require('dotenv').config();
const Watcher = require('./src/agents/watcher');
const MacroAgent = require('./src/agents/macro_agent');
const TechAgent = require('./src/agents/tech_agent');
const RiskAgent = require('./src/agents/risk_agent');
const Coordinator = require('./src/agents/coordinator');

async function main() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        console.error("Error: GEMINI_API_KEY tidak ditemukan di environment variable.");
        process.exit(1);
    }

    // Inisialisasi Agen
    const watcher = new Watcher(apiKey);
    const macroAgent = new MacroAgent(apiKey);
    const techAgent = new TechAgent(apiKey);
    const riskAgent = new RiskAgent(apiKey);
    const coordinator = new Coordinator(apiKey);

    // Data Simulasi
    const marketData = { price: 2050.45, change: "+0.5%" };
    const news = "US Inflation data came out lower than expected, weakening the USD.";
    const indicators = { rsi: 65, macd: "Bullish Cross", sma50: 2040 };
    const balance = 10000;

    try {
        console.log("--- Memulai Analisis Tim Multi-Agent XAUUSD ---");

        // Jalankan Agen secara paralel
        const [watcherResult, macroResult, techResult] = await Promise.all([
            watcher.watchData(),
            macroAgent.analyzeMacro(news),
            techAgent.analyzeTechnical(indicators)
        ]);

        // Gabungkan hasil sementara untuk evaluasi risiko
        const watcherSummary = `Price: ${watcherResult.price}, Change: ${watcherResult.change}, Timestamp: ${watcherResult.timestamp} (${watcherResult.source})`;
        const analysisSummary = `Watcher: ${watcherSummary}\nMacro: ${macroResult}\nTech: ${techResult}`;
        const riskResult = await riskAgent.evaluateRisk(analysisSummary, balance);

        // Koordinasi Akhir
        const finalReport = await coordinator.coordinate({
            watcher: watcherSummary,
            macro: macroResult,
            tech: techResult,
            risk: riskResult
        });

        console.log("\n--- LAPORAN AKHIR KOORDINATOR ---");
        console.log(finalReport);

    } catch (error) {
        console.error("Terjadi kesalahan saat menjalankan sistem:", error.message);
    }
}

main();
