require('dotenv').config();
const { runAnalysisCycle, startScheduler } = require('./src/scheduler');
const { startTelegramBot } = require('./src/telegram_bot');

async function main() {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
        console.error("Error: GEMINI_API_KEY tidak ditemukan di environment variable.");
        process.exit(1);
    }

    // Start Telegram bot if enabled (TELEGRAM_BOT_ENABLED=true)
    startTelegramBot(apiKey);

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
