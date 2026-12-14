const cron = require('node-cron');
const Watcher = require('./agents/watcher');
const MacroAgent = require('./agents/macro_agent');
const TechAgent = require('./agents/tech_agent');
const RiskAgent = require('./agents/risk_agent');
const Coordinator = require('./agents/coordinator');
const { readSignals } = require('./agents/evaluator');

let isExecuting = false;

function isDuplicateSignal(decision, marketPrice, windowMinutes = 15) {
    try {
        const signals = readSignals();
        if (!signals || signals.length === 0) return false;
        const lastSignal = signals[signals.length - 1];
        if (!lastSignal) return false;

        const sameDecision = lastSignal.decision === decision;
        const priceDiffPercent = Math.abs((lastSignal.marketPrice - marketPrice) / marketPrice);
        const timeDiffMs = Date.now() - new Date(lastSignal.timestamp).getTime();
        const withinWindow = timeDiffMs < windowMinutes * 60 * 1000;

        if (sameDecision && priceDiffPercent < 0.002 && withinWindow) {
            return true;
        }
    } catch (e) {
        // Ignore error and allow
    }
    return false;
}

async function runAnalysisCycle(apiKey) {
    // 1. Concurrency Guard
    if (isExecuting) {
        console.warn("[Scheduler] Concurrency Guard aktif: Siklus analisis sebelumnya masih berjalan. Melewati trigger saat ini.");
        return { status: "skipped_concurrency" };
    }

    isExecuting = true;

    const watcher = new Watcher(apiKey);
    const macroAgent = new MacroAgent(apiKey);
    const techAgent = new TechAgent(apiKey);
    const riskAgent = new RiskAgent(apiKey);
    const coordinator = new Coordinator(apiKey);

    const news = "US Inflation data came out lower than expected, weakening the USD.";
    const indicators = { rsi: 65, macd: "Bullish Cross", sma50: 2040 };
    const balance = 10000;

    try {
        console.log("--- Memulai Siklus Analisis Tim Multi-Agent XAUUSD ---");

        const watcherResult = await watcher.watchData();
        if (!watcherResult || typeof watcherResult !== 'object') {
            throw new Error("Watcher result tidak valid atau kosong.");
        }

        const marketPrice = watcherResult.price;
        const source = watcherResult.source;
        const timestamp = watcherResult.timestamp;
        const feedMode = watcherResult.feedMode;
        const cacheAgeSec = watcherResult.cacheAgeSec;
        const anomalyWarning = watcherResult.anomalyWarning;

        const isValidPositiveFinite = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
        if (!isValidPositiveFinite(marketPrice)) {
            throw new Error(`Market price dari watcher tidak valid: ${marketPrice}.`);
        }

        if (anomalyWarning) {
            console.warn(`[Scheduler] ${anomalyWarning}`);
        }
        console.log(`[Scheduler] Harga pasar dikunci dari watcher: ${marketPrice} (feedMode: ${feedMode || 'unknown'}, source: ${source})`);

        const watcherContext = { marketPrice, timestamp, feedMode, cacheAgeSec, anomalyWarning };

        const [macroResult, techResult] = await Promise.all([
            macroAgent.analyzeMacro(news, watcherContext),
            techAgent.analyzeTechnical(indicators, marketPrice, watcherContext)
        ]);

        const watcherSummary = `Price: ${marketPrice}, Change: ${watcherResult.change}, Timestamp: ${timestamp} (${source}, feedMode: ${feedMode || 'unknown'})`;
        const analysisSummary = `Watcher: ${watcherSummary}\nMacro: ${macroResult}\nTech: ${techResult}`;
        const riskResult = await riskAgent.evaluateRisk(analysisSummary, balance, marketPrice, watcherContext);

        const finalReport = await coordinator.coordinate({
            watcher: watcherSummary,
            macro: macroResult,
            tech: techResult,
            risk: riskResult,
            source: source,
            timestamp: timestamp,
            feedMode: feedMode,
            cacheAgeSec: cacheAgeSec,
            anomalyWarning: anomalyWarning
        }, marketPrice, source, timestamp, feedMode, cacheAgeSec, anomalyWarning);

        console.log("\n--- LAPORAN AKHIR KOORDINATOR ---");
        console.log(finalReport);

        isExecuting = false;
        return { status: "success", report: finalReport };

    } catch (error) {
        isExecuting = false;
        const errorMessage = error.message || String(error);
        const sanitizedMessage = errorMessage.replace(/([A-Za-z_]*KEY[A-Za-z_]*=)[^\s]*/gi, '$1[REDACTED]')
                                            .replace(/AIza[0-9A-Za-z\-_]{35}/g, '[REDACTED_API_KEY]');
        console.error("Terjadi kesalahan saat menjalankan siklus analisis:", sanitizedMessage);
        return { status: "error", error: sanitizedMessage };
    }
}

function startScheduler(apiKey) {
    const defaultSchedules = ["0 15,20 * * 1-5"]; // London (15:00) & NY (20:00) WIB, Mon-Fri
    const cronSchedulesEnv = process.env.CRON_SCHEDULES;
    const schedules = cronSchedulesEnv ? cronSchedulesEnv.split(',').map(s => s.trim()) : defaultSchedules;
    const timezone = "Asia/Jakarta";

    console.log(`[Scheduler] Memulai penjadwal pasar XAUUSD (Timezone: ${timezone})...`);

    schedules.forEach(schedule => {
        if (cron.validate(schedule)) {
            cron.schedule(schedule, async () => {
                console.log(`[Scheduler] Cron triggered pada jadwal: ${schedule}`);
                await runAnalysisCycle(apiKey);
            }, { timezone });
            console.log(`[Scheduler] Berhasil menjadwalkan dengan ekspresi: "${schedule}"`);
        } else {
            console.error(`[Scheduler] Ekspresi cron tidak valid: "${schedule}"`);
        }
    });

    const handleGracefulShutdown = (signal) => {
        console.log(`\n[System] Menerima sinyal ${signal}. Memulai graceful shutdown...`);
        try {
            const tasks = cron.getTasks();
            if (tasks && typeof tasks.forEach === 'function') {
                tasks.forEach(task => task.stop());
            }
            console.log("[System] Semua cron task berhasil dihentikan.");
        } catch (e) {
            console.error("[System] Gagal menghentikan cron tasks:", e.message);
        }
        console.log("[System] Proses keluar dengan aman.");
        process.exit(0);
    };

    process.on('SIGINT', () => handleGracefulShutdown('SIGINT'));
    process.on('SIGTERM', () => handleGracefulShutdown('SIGTERM'));
}

module.exports = {
    runAnalysisCycle,
    startScheduler,
    isDuplicateSignal
};
