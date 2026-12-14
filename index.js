require('dotenv').config();
const { runAnalysisCycle, startScheduler } = require('./src/scheduler');

async function main() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        console.error("Error: GEMINI_API_KEY tidak ditemukan di environment variable.");
        process.exit(1);
    }

    const cronEnabled = process.env.CRON_ENABLED === 'true';

    if (cronEnabled) {
        console.log("[Main] Mode Cron diaktifkan via environment variable CRON_ENABLED=true.");
        startScheduler(apiKey);
    } else {
        console.log("[Main] Menjalankan mode eksekusi sekali jalan (single run).");
        await runAnalysisCycle(apiKey);
    }
}

main();
