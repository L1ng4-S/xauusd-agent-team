const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { runAnalysisCycle } = require('./scheduler');
const { evaluateSignals, readSignals } = require('./agents/evaluator');

let pollingTimeout = null;
let isPolling = false;
let lastUpdateId = 0;
const rateLimitMap = new Map(); // chatId -> timestamp of last action
const pendingInputMap = new Map(); // chatId -> 'gemini' | 'twelve'

const PROFILES_FILE = path.join(__dirname, '../logs/user_profiles.json');
const ALGORITHM = 'aes-256-cbc';

function getEncryptionKey() {
    const secret = process.env.ENCRYPTION_SECRET || 'xauusd-agent-team-secure-fallback-key-32bytes!!';
    return crypto.scryptSync(secret, 'salt', 32);
}

function encryptText(text) {
    if (!text) return null;
    try {
        const iv = crypto.randomBytes(16);
        const key = getEncryptionKey();
        const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
        let encrypted = cipher.update(text, 'utf8', 'hex');
        encrypted += cipher.final('hex');
        return iv.toString('hex') + ':' + encrypted;
    } catch (e) {
        return null;
    }
}

function decryptText(encryptedText) {
    if (!encryptedText) return null;
    try {
        const parts = encryptedText.split(':');
        if (parts.length !== 2) return null;
        const iv = Buffer.from(parts[0], 'hex');
        const encrypted = parts[1];
        const key = getEncryptionKey();
        const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
        let decrypted = decipher.update(encrypted, 'hex', 'utf8');
        decrypted += decipher.final('utf8');
        return decrypted;
    } catch (e) {
        return null;
    }
}

function maskApiKey(apiKey) {
    if (!apiKey || typeof apiKey !== 'string' || apiKey.length < 4) {
        return '(Tidak disetel / Default)';
    }
    const last4 = apiKey.slice(-4);
    return `••••${last4}`;
}

function loadUserProfiles() {
    try {
        if (fs.existsSync(PROFILES_FILE)) {
            const data = fs.readFileSync(PROFILES_FILE, 'utf8');
            return JSON.parse(data);
        }
    } catch (e) {
        // ignore
    }
    return {};
}

function saveUserProfiles(profiles) {
    try {
        const dir = path.dirname(PROFILES_FILE);
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
        }
        fs.writeFileSync(PROFILES_FILE, JSON.stringify(profiles, null, 2), 'utf8');
    } catch (e) {
        // ignore
    }
}

function getUserProfile(chatId) {
    const profiles = loadUserProfiles();
    return profiles[String(chatId)] || {
        sessionSchedule: "london_ny",
        riskProfile: "standard",
        notificationMode: "all_valid",
        geminiApiKeyEnc: null,
        twelveDataApiKeyEnc: null
    };
}

function updateUserProfile(chatId, updates) {
    const profiles = loadUserProfiles();
    const current = profiles[String(chatId)] || {
        sessionSchedule: "london_ny",
        riskProfile: "standard",
        notificationMode: "all_valid",
        geminiApiKeyEnc: null,
        twelveDataApiKeyEnc: null
    };
    profiles[String(chatId)] = { ...current, ...updates };
    saveUserProfiles(profiles);
    return profiles[String(chatId)];
}

function getAllowedChatIds() {
    const allowedEnv = process.env.ALLOWED_CHAT_IDS || process.env.TELEGRAM_CHAT_ID || '';
    if (!allowedEnv) return [];
    return allowedEnv.split(',').map(id => id.trim()).filter(id => id.length > 0);
}

function isAuthorized(chatId) {
    const allowed = getAllowedChatIds();
    if (allowed.length === 0) return true;
    return allowed.includes(String(chatId));
}

function checkRateLimit(chatId, cooldownMs = 3000) {
    const now = Date.now();
    const lastTime = rateLimitMap.get(String(chatId)) || 0;
    if (now - lastTime < cooldownMs) {
        return false;
    }
    rateLimitMap.set(String(chatId), now);
    return true;
}

function resetRateLimits() {
    rateLimitMap.clear();
    pendingInputMap.clear();
}

function getSetupWizardMarkup(profile) {
    const schedLabel = profile.sessionSchedule === 'all' ? 'Semua Sesi' : profile.sessionSchedule === 'manual' ? 'Manual/Off' : 'London & NY (Default)';
    const riskLabel = profile.riskProfile === 'conservative' ? 'Konservatif (0.5% / RRR 2.0)' : profile.riskProfile === 'aggressive' ? 'Agresif (2.0% / RRR 1.5)' : 'Standar (1.0% / RRR 1.5)';
    const notifLabel = profile.notificationMode === 'strong_and_journal' ? 'Hanya Sinyal Kuat + Jurnal' : 'Semua Sinyal Valid';
    
    const geminiKeyDec = decryptText(profile.geminiApiKeyEnc);
    const twelveKeyDec = decryptText(profile.twelveDataApiKeyEnc);
    const geminiMask = maskApiKey(geminiKeyDec);
    const twelveMask = maskApiKey(twelveKeyDec);

    const text = `⚙️ *Setup & Profil Pengguna XAUUSD Bot*\n\n` +
                 `• Jadwal Sesi: *${schedLabel}*\n` +
                 `• Profil Risiko: *${riskLabel}*\n` +
                 `• Mode Notifikasi: *${notifLabel}*\n` +
                 `• Gemini API Key: \`${geminiMask}\`\n` +
                 `• Twelve Data Key: \`${twelveMask}\`\n\n` +
                 `Silakan pilih pengaturan yang ingin diubah:`;

    const reply_markup = {
        inline_keyboard: [
            [{ text: "⏰ Ubah Jadwal Sesi", callback_data: "setup_schedule" }],
            [{ text: "🛡️ Ubah Profil Risiko", callback_data: "setup_risk" }],
            [{ text: "🔔 Ubah Notifikasi", callback_data: "setup_notif" }],
            [{ text: "🔑 Atur API Key (BYOK)", callback_data: "setup_apikey" }],
            [{ text: "✨ Setel ke Default", callback_data: "setup_default" }],
            [{ text: "📊 Jalankan Analisis Sekarang", callback_data: "run_analysis" }],
            [{ text: "🔄 Refresh Menu Utama", callback_data: "show_menu" }]
        ]
    };

    return { text, reply_markup };
}

function getScheduleMarkup() {
    return {
        text: "⏰ *Pilih Jadwal Sesi Perdagangan:*",
        reply_markup: {
            inline_keyboard: [
                [{ text: "London & NY (Default)", callback_data: "sched_london_ny" }],
                [{ text: "Semua Sesi", callback_data: "sched_all" }],
                [{ text: "Manual / Off", callback_data: "sched_manual" }],
                [{ text: "🔙 Kembali ke Setup", callback_data: "setup_wizard" }]
            ]
        }
    };
}

function getRiskMarkup() {
    return {
        text: "🛡️ *Pilih Profil Risiko & Minimal RRR:*",
        reply_markup: {
            inline_keyboard: [
                [{ text: "Konservatif (0.5% / RRR 2.0)", callback_data: "risk_conservative" }],
                [{ text: "Standar (1.0% / RRR 1.5)", callback_data: "risk_standard" }],
                [{ text: "Agresif (2.0% / RRR 1.5)", callback_data: "risk_aggressive" }],
                [{ text: "🔙 Kembali ke Setup", callback_data: "setup_wizard" }]
            ]
        }
    };
}

function getNotifMarkup() {
    return {
        text: "🔔 *Pilih Mode Notifikasi:*",
        reply_markup: {
            inline_keyboard: [
                [{ text: "Semua Sinyal Valid", callback_data: "notif_all" }],
                [{ text: "Hanya Sinyal Kuat + Ringkasan Jurnal", callback_data: "notif_strong" }],
                [{ text: "🔙 Kembali ke Setup", callback_data: "setup_wizard" }]
            ]
        }
    };
}

function getApiKeyMarkup() {
    return {
        text: "🔑 *Pengaturan API Key Pribadi (BYOK)*\n\nGunakan API Key Anda sendiri untuk Gemini dan/atau Twelve Data, atau gunakan bawaan bot.",
        reply_markup: {
            inline_keyboard: [
                [{ text: "🔑 Input Gemini API Key", callback_data: "apikey_input_gemini" }],
                [{ text: "🔑 Input Twelve Data API Key", callback_data: "apikey_input_twelve" }],
                [{ text: "🤖 Pakai API Key Bot (Default)", callback_data: "apikey_default" }],
                [{ text: "🗑️ Hapus API Key (Reset)", callback_data: "apikey_delete" }],
                [{ text: "🔙 Kembali ke Setup", callback_data: "setup_wizard" }]
            ]
        }
    };
}

async function sendTelegramMessage(token, chatId, text, replyMarkup = null) {
    try {
        const url = `https://api.telegram.org/bot${token}/sendMessage`;
        const body = {
            chat_id: chatId,
            text: text,
            parse_mode: "Markdown"
        };
        if (replyMarkup) {
            body.reply_markup = replyMarkup;
        }
        const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });
        if (!response.ok) {
            const err = await response.json();
            console.error("[TelegramBot] Gagal mengirim pesan:", err.description);
        }
    } catch (error) {
        console.error("[TelegramBot] Error mengirim pesan Telegram:", error.message);
    }
}

async function deleteTelegramMessage(token, chatId, messageId) {
    try {
        const url = `https://api.telegram.org/bot${token}/deleteMessage`;
        const response = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                chat_id: chatId,
                message_id: messageId
            })
        });
        return response.ok;
    } catch (e) {
        return false;
    }
}

async function answerCallbackQuery(token, callbackQueryId, text = "") {
    try {
        const url = `https://api.telegram.org/bot${token}/answerCallbackQuery`;
        await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                callback_query_id: callbackQueryId,
                text: text,
                show_alert: false
            })
        });
    } catch (e) {
        // ignore
    }
}

async function handleAction(chatId, action, token, apiKey, sendMessageFn = sendTelegramMessage) {
    if (!checkRateLimit(chatId, 3000)) {
        await sendMessageFn(token, chatId, "⚠️ *Rate Limit Aktif:* Harap tunggu beberapa detik sebelum menekan tombol lagi.");
        return;
    }

    const profile = getUserProfile(chatId);

    if (action === "run_analysis") {
        const userGeminiKey = decryptText(profile.geminiApiKeyEnc);
        const activeApiKey = userGeminiKey || apiKey;

        await sendMessageFn(token, chatId, "⏳ Menjalankan siklus analisis XAUUSD, mohon tunggu...");
        try {
            const result = await runAnalysisCycle(activeApiKey);
            const wizard = getSetupWizardMarkup(getUserProfile(chatId));
            if (result.status === "skipped_concurrency") {
                await sendMessageFn(token, chatId, "⚠️ *Concurrency Guard Aktif:* Siklus analisis sebelumnya masih berjalan. Silakan coba beberapa saat lagi.", wizard.reply_markup);
            } else if (result.status === "success") {
                await sendMessageFn(token, chatId, `✅ *Analisis Selesai*\n\n\`\`\`text\n${result.report}\n\`\`\``, wizard.reply_markup);
            } else {
                await sendMessageFn(token, chatId, `❌ *Analisis Gagal*\n\nError: ${result.error || 'Unknown error'}`, wizard.reply_markup);
            }
        } catch (e) {
            const wizard = getSetupWizardMarkup(getUserProfile(chatId));
            await sendMessageFn(token, chatId, `❌ *Error:* ${e.message}`, wizard.reply_markup);
        }
    } else if (action === "view_journal") {
        try {
            const metrics = evaluateSignals(2050);
            const signals = metrics.signals || [];
            const recentSignals = signals.slice(-5).reverse();

            let summaryText = `📈 *Ringkasan Jurnal & Evaluasi Sinyal*\n\n`;
            summaryText += `• Total Sinyal: *${metrics.total}*\n`;
            summaryText += `• WIN: *${metrics.win}* | LOSS: *${metrics.loss}* | OPEN: *${metrics.open}* | NO SETUP: *${metrics.noSetup}*\n`;
            summaryText += `• Win Rate: *${metrics.winRate}*\n`;
            summaryText += `• Rata-rata RRR: *${metrics.avgRrr}*\n\n`;

            if (recentSignals.length > 0) {
                summaryText += `*Sinyal Terbaru (Terakhir ${recentSignals.length}):*\n`;
                recentSignals.forEach((s, idx) => {
                    summaryText += `${idx + 1}. [${s.decision}] Harga: ${s.marketPrice} | Status: *${s.status}* (${s.timestamp.slice(0, 16)}) \n`;
                });
            } else {
                summaryText += `_Belum ada riwayat sinyal dalam jurnal._\n`;
            }

            const wizard = getSetupWizardMarkup(getUserProfile(chatId));
            await sendMessageFn(token, chatId, summaryText, wizard.reply_markup);
        } catch (e) {
            const wizard = getSetupWizardMarkup(getUserProfile(chatId));
            await sendMessageFn(token, chatId, `❌ Gagal memuat jurnal: ${e.message}`, wizard.reply_markup);
        }
    } else if (action === "view_cron") {
        const cronEnabled = process.env.CRON_ENABLED === 'true';
        const cronSchedules = process.env.CRON_SCHEDULES || "0 15,20 * * 1-5 (London & NY, Mon-Fri)";
        const timezone = "Asia/Jakarta";

        let cronText = `⏰ *Status Jadwal Cron XAUUSD*\n\n`;
        cronText += `• Cron Enabled: *${cronEnabled ? 'TRUE 🟢' : 'FALSE 🔴'}*\n`;
        cronText += `• Jadwal: \`${cronSchedules}\`\n`;
        cronText += `• Timezone: *${timezone}*\n`;
        cronText += `• Status Bot: *Aktif (Private Mode)*\n\n`;
        cronText += `_Gunakan tombol di bawah untuk interaksi:_`;

        const wizard = getSetupWizardMarkup(getUserProfile(chatId));
        await sendMessageFn(token, chatId, cronText, wizard.reply_markup);
    } else if (action === "setup_wizard" || action === "show_menu" || action === "start") {
        const wizard = getSetupWizardMarkup(profile);
        await sendMessageFn(token, chatId, wizard.text, wizard.reply_markup);
    } else if (action === "setup_schedule") {
        const sched = getScheduleMarkup();
        await sendMessageFn(token, chatId, sched.text, sched.reply_markup);
    } else if (action === "sched_london_ny") {
        updateUserProfile(chatId, { sessionSchedule: "london_ny" });
        const wizard = getSetupWizardMarkup(getUserProfile(chatId));
        await sendMessageFn(token, chatId, "✅ Jadwal sesi diatur ke *London & NY (Default)*.", wizard.reply_markup);
    } else if (action === "sched_all") {
        updateUserProfile(chatId, { sessionSchedule: "all" });
        const wizard = getSetupWizardMarkup(getUserProfile(chatId));
        await sendMessageFn(token, chatId, "✅ Jadwal sesi diatur ke *Semua Sesi*.", wizard.reply_markup);
    } else if (action === "sched_manual") {
        updateUserProfile(chatId, { sessionSchedule: "manual" });
        const wizard = getSetupWizardMarkup(getUserProfile(chatId));
        await sendMessageFn(token, chatId, "✅ Jadwal sesi diatur ke *Manual / Off*.", wizard.reply_markup);
    } else if (action === "setup_risk") {
        const risk = getRiskMarkup();
        await sendMessageFn(token, chatId, risk.text, risk.reply_markup);
    } else if (action === "risk_conservative") {
        updateUserProfile(chatId, { riskProfile: "conservative" });
        const wizard = getSetupWizardMarkup(getUserProfile(chatId));
        await sendMessageFn(token, chatId, "✅ Profil risiko diatur ke *Konservatif (0.5% / RRR 2.0)*.", wizard.reply_markup);
    } else if (action === "risk_standard") {
        updateUserProfile(chatId, { riskProfile: "standard" });
        const wizard = getSetupWizardMarkup(getUserProfile(chatId));
        await sendMessageFn(token, chatId, "✅ Profil risiko diatur ke *Standar (1.0% / RRR 1.5)*.", wizard.reply_markup);
    } else if (action === "risk_aggressive") {
        updateUserProfile(chatId, { riskProfile: "aggressive" });
        const wizard = getSetupWizardMarkup(getUserProfile(chatId));
        await sendMessageFn(token, chatId, "✅ Profil risiko diatur ke *Agresif (2.0% / RRR 1.5)*.", wizard.reply_markup);
    } else if (action === "setup_notif") {
        const notif = getNotifMarkup();
        await sendMessageFn(token, chatId, notif.text, notif.reply_markup);
    } else if (action === "notif_all") {
        updateUserProfile(chatId, { notificationMode: "all_valid" });
        const wizard = getSetupWizardMarkup(getUserProfile(chatId));
        await sendMessageFn(token, chatId, "✅ Mode notifikasi diatur ke *Semua Sinyal Valid*.", wizard.reply_markup);
    } else if (action === "notif_strong") {
        updateUserProfile(chatId, { notificationMode: "strong_and_journal" });
        const wizard = getSetupWizardMarkup(getUserProfile(chatId));
        await sendMessageFn(token, chatId, "✅ Mode notifikasi diatur ke *Hanya Sinyal Kuat + Ringkasan Jurnal*.", wizard.reply_markup);
    } else if (action === "setup_apikey") {
        const apikeyMenu = getApiKeyMarkup();
        await sendMessageFn(token, chatId, apikeyMenu.text, apikeyMenu.reply_markup);
    } else if (action === "apikey_input_gemini") {
        pendingInputMap.set(String(chatId), 'gemini');
        await sendMessageFn(token, chatId, "🔑 *Input Gemini API Key*\n\nSilakan kirim API Key Gemini Anda melalui pesan chat berikutnya. Pesan Anda akan langsung dihapus otomatis oleh sistem demi keamanan.");
    } else if (action === "apikey_input_twelve") {
        pendingInputMap.set(String(chatId), 'twelve');
        await sendMessageFn(token, chatId, "🔑 *Input Twelve Data API Key*\n\nSilakan kirim API Key Twelve Data Anda melalui pesan chat berikutnya. Pesan Anda akan langsung dihapus otomatis oleh sistem demi keamanan.");
    } else if (action === "apikey_default" || action === "apikey_delete") {
        updateUserProfile(chatId, { geminiApiKeyEnc: null, twelveDataApiKeyEnc: null });
        const wizard = getSetupWizardMarkup(getUserProfile(chatId));
        await sendMessageFn(token, chatId, "✅ API Key pribadi berhasil dihapus. Kembali menggunakan API Key Bot (Default).", wizard.reply_markup);
    } else if (action === "setup_default") {
        updateUserProfile(chatId, {
            sessionSchedule: "london_ny",
            riskProfile: "standard",
            notificationMode: "all_valid",
            geminiApiKeyEnc: null,
            twelveDataApiKeyEnc: null
        });
        const wizard = getSetupWizardMarkup(getUserProfile(chatId));
        await sendMessageFn(token, chatId, "✨ Semua setelan telah dikembalikan ke Default.", wizard.reply_markup);
    }
}

async function handleUpdate(update, token, apiKey, sendMessageFn = sendTelegramMessage, answerCbFn = answerCallbackQuery, deleteMsgFn = deleteTelegramMessage) {
    if (update.message) {
        const msg = update.message;
        const chatId = msg.chat && msg.chat.id;
        const text = msg.text || '';
        const messageId = msg.message_id;

        if (!chatId) return;

        if (!isAuthorized(chatId)) {
            console.warn(`[TelegramBot] Akses ditolak untuk chat_id unauthorized: ${chatId}`);
            await sendMessageFn(token, chatId, "⛔ *Akses Ditolak:* Bot ini bersifat privat dan hanya dapat diakses oleh authorized user.");
            return;
        }

        // Check if user is pending API key input
        if (pendingInputMap.has(String(chatId))) {
            const inputType = pendingInputMap.get(String(chatId));
            pendingInputMap.delete(String(chatId));

            // Immediately delete user message containing the API key
            if (messageId) {
                await deleteMsgFn(token, chatId, messageId);
            }

            const trimmedKey = text.trim();
            if (trimmedKey.length < 8) {
                const wizard = getSetupWizardMarkup(getUserProfile(chatId));
                await sendMessageFn(token, chatId, "⚠️ *API Key Tidak Valid:* Terlalu pendek (minimal 8 karakter). Silakan ulangi melalui menu pengaturan.", wizard.reply_markup);
                return;
            }

            const encrypted = encryptText(trimmedKey);
            if (inputType === 'gemini') {
                updateUserProfile(chatId, { geminiApiKeyEnc: encrypted });
            } else {
                updateUserProfile(chatId, { twelveDataApiKeyEnc: encrypted });
            }

            const updatedProfile = getUserProfile(chatId);
            const wizard = getSetupWizardMarkup(updatedProfile);
            const masked = maskApiKey(trimmedKey);
            await sendMessageFn(token, chatId, `✅ API Key ${inputType === 'gemini' ? 'Gemini' : 'Twelve Data'} berhasil disimpan dan dienkripsi!\n(Mask: \`${masked}\`)`, wizard.reply_markup);
            return;
        }

        if (text.startsWith('/start') || text.startsWith('/setup') || text.startsWith('/menu')) {
            await handleAction(chatId, "setup_wizard", token, apiKey, sendMessageFn);
        } else if (text.startsWith('/run')) {
            await handleAction(chatId, "run_analysis", token, apiKey, sendMessageFn);
        } else if (text.startsWith('/journal')) {
            await handleAction(chatId, "view_journal", token, apiKey, sendMessageFn);
        } else if (text.startsWith('/cron')) {
            await handleAction(chatId, "view_cron", token, apiKey, sendMessageFn);
        } else {
            const wizard = getSetupWizardMarkup(getUserProfile(chatId));
            await sendMessageFn(token, chatId, "🤖 Perintah tidak dikenali. Gunakan tombol menu pengaturan di bawah:", wizard.reply_markup);
        }
    } else if (update.callback_query) {
        const cbq = update.callback_query;
        const chatId = cbq.message && cbq.message.chat && cbq.message.chat.id;
        const data = cbq.data;
        const cbqId = cbq.id;

        if (!chatId) return;

        if (!isAuthorized(chatId)) {
            await answerCbFn(token, cbqId, "Akses ditolak.");
            return;
        }

        await answerCbFn(token, cbqId);
        await handleAction(chatId, data, token, apiKey, sendMessageFn);
    }
}

async function startTelegramBot(apiKey) {
    const enabled = process.env.TELEGRAM_BOT_ENABLED === 'true';
    const token = process.env.TELEGRAM_BOT_TOKEN;

    if (!enabled) {
        console.log("[TelegramBot] Bot Telegram dinonaktifkan (TELEGRAM_BOT_ENABLED bukan true).");
        return;
    }

    if (!token) {
        console.error("[TelegramBot] Error: TELEGRAM_BOT_ENABLED=true tetapi TELEGRAM_BOT_TOKEN belum diatur.");
        return;
    }

    const allowed = getAllowedChatIds();
    console.log(`[TelegramBot] Memulai Telegram Bot (Private Mode). Allowed Chat IDs: ${allowed.length > 0 ? allowed.join(', ') : 'ALL (Warning: no restriction set)'}`);

    isPolling = true;

    async function poll() {
        if (!isPolling) return;
        try {
            const url = `https://api.telegram.org/bot${token}/getUpdates?offset=${lastUpdateId + 1}&timeout=30`;
            const res = await fetch(url);
            if (res.ok) {
                const data = await res.json();
                if (data.ok && Array.isArray(data.result)) {
                    for (const update of data.result) {
                        lastUpdateId = update.update_id;
                        await handleUpdate(update, token, apiKey);
                    }
                }
            } else {
                await new Promise(r => setTimeout(r, 5000));
            }
        } catch (error) {
            console.error("[TelegramBot] Polling error:", error.message);
            await new Promise(r => setTimeout(r, 5000));
        }

        if (isPolling) {
            setImmediate(poll);
        }
    }

    poll();
}

function stopTelegramBot() {
    isPolling = false;
    if (pollingTimeout) {
        clearTimeout(pollingTimeout);
        pollingTimeout = null;
    }
    console.log("[TelegramBot] Bot Telegram dihentikan.");
}

module.exports = {
    startTelegramBot,
    stopTelegramBot,
    handleUpdate,
    isAuthorized,
    checkRateLimit,
    getAllowedChatIds,
    resetRateLimits,
    getUserProfile,
    updateUserProfile,
    loadUserProfiles,
    saveUserProfiles,
    encryptText,
    decryptText,
    maskApiKey,
    deleteTelegramMessage,
    getSetupWizardMarkup,
    pendingInputMap
};
