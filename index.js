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

    // Data Simulasi / Input
    const news = "US Inflation data came out lower than expected, weakening the USD.";
    const indicators = { rsi: 65, macd: "Bullish Cross", sma50: 2040 };
    const balance = 10000;

    try {
        console.log("--- Memulai Analisis Tim Multi-Agent XAUUSD ---");

        // 1. Ambil data harga dari watcher terlebih dahulu sebagai acuan utama
        const watcherResult = await watcher.watchData();
        const marketPrice = watcherResult.price;
        const source = watcherResult.source;
        const timestamp = watcherResult.timestamp;

        // Validasi marketPrice sebagai angka positif yang finite
        const isValidPositiveFinite = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
        if (!isValidPositiveFinite(marketPrice)) {
            throw new Error(`Market price dari watcher tidak valid: ${marketPrice}. Harus berupa angka positif dan finite.`);
        }
        console.log(`[Main] Acuan harga utama dikunci dari watcher: ${marketPrice} (source: ${source}, timestamp: ${timestamp})`);

        // 2. Jalankan Macro dan Tech Agent secara paralel dengan meneruskan marketPrice
        const [macroResult, techResult] = await Promise.all([
            macroAgent.analyzeMacro(news),
            techAgent.analyzeTechnical(indicators, marketPrice)
        ]);

        // 3. Evaluasi Risiko dengan meneruskan marketPrice
        const watcherSummary = `Price: ${marketPrice}, Change: ${watcherResult.change}, Timestamp: ${timestamp} (${source})`;
        const analysisSummary = `Watcher: ${watcherSummary}\nMacro: ${macroResult}\nTech: ${techResult}`;
        const riskResult = await riskAgent.evaluateRisk(analysisSummary, balance, marketPrice);

        // 4. Koordinasi Akhir dengan meneruskan marketPrice, source, timestamp
        const finalReport = await coordinator.coordinate({
            watcher: watcherSummary,
            macro: macroResult,
            tech: techResult,
            risk: riskResult,
            source: source,
            timestamp: timestamp
        }, marketPrice, source, timestamp);

        console.log("\n--- LAPORAN AKHIR KOORDINATOR ---");
        console.log(finalReport);

    } catch (error) {
        console.error("Terjadi kesalahan saat menjalankan sistem:", error.message);
    }
}

main();
