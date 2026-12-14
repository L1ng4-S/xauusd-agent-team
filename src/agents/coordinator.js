const { GoogleGenerativeAI } = require("@google/generative-ai");
const { logSignal } = require('./evaluator');

class Coordinator {
    constructor(apiKey) {
        this.genAI = new GoogleGenerativeAI(apiKey);
        this.model = this.genAI.getGenerativeModel({ 
            model: "gemini-3.5-flash-lite",
            generationConfig: { responseMimeType: "application/json" }
        });
    }

    async coordinate(results, marketPrice, source = results.source || "external-api", timestamp = results.timestamp || new Date().toISOString(), feedMode = results.feedMode || "live", cacheAgeSec = results.cacheAgeSec !== undefined ? results.cacheAgeSec : 0, anomalyWarning = results.anomalyWarning || null) {
        const isValidPositiveFinite = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
        if (!isValidPositiveFinite(marketPrice)) {
            throw new Error(`Invalid marketPrice: ${marketPrice}. Must be a positive finite number.`);
        }

        console.log(`[Coordinator] Merangkum semua analisis agen dan memvalidasi sinyal dengan acuan harga pasar: ${marketPrice}, Source: ${source}, FeedMode: ${feedMode}, Anomaly: ${anomalyWarning || 'None'}, Timestamp: ${timestamp}`);
        
        // Aturan NO SETUP / WAIT bila feedMode bukan 'live' atau terdapat anomalyWarning
        if (feedMode !== 'live' || anomalyWarning) {
            console.warn(`[Coordinator] Kondisi pasar tidak ideal (feedMode: ${feedMode}, anomalyWarning: ${anomalyWarning}). Menyetel keputusan secara deterministik ke NO SETUP.`);
            const fallbackData = {
                decision: "NO SETUP",
                entry: parseFloat(marketPrice.toFixed(2)),
                sl: parseFloat((marketPrice * 0.995).toFixed(2)),
                tp: parseFloat((marketPrice * 1.01).toFixed(2)),
                lot: 0.0,
                reasoning: `Market feed non-live (${feedMode}) or anomaly detected (${anomalyWarning || 'none'}). Forcing NO SETUP.`,
                risk_to_reward: 0.0
            };
            const finalReport = this.formatReport(fallbackData, marketPrice, source, timestamp);
            console.log("[Coordinator] Keputusan NO SETUP (kondisi non-live/anomali). Melewati pengiriman notifikasi Telegram untuk menghindari spam.");
            logSignal({
                timestamp,
                source,
                feedMode,
                marketPrice,
                decision: fallbackData.decision,
                entry: fallbackData.entry,
                sl: fallbackData.sl,
                tp: fallbackData.tp,
                lot: fallbackData.lot,
                rrr: fallbackData.risk_to_reward,
                reasoning: fallbackData.reasoning,
                status: 'NO_SETUP'
            });
            return finalReport;
        }

        const prompt = `Gabungkan hasil analisis berikut menjadi satu laporan trading XAUUSD dalam format JSON. 
        PENTING: Acuan harga pasar aktual (watcherData.price) adalah ${marketPrice} (Sumber: ${source}, Waktu: ${timestamp}). Entry price, SL, dan TP harus berada di sekitar harga ${marketPrice} (tidak boleh menyimpang jauh dari ${marketPrice}).
        
        1. Watcher (Data Harga): ${results.watcher}
        2. Macro Analysis: ${results.macro}
        3. Technical Analysis: ${results.tech}
        4. Risk Assessment: ${results.risk}

        Format JSON yang wajib diikuti:
        {
          "decision": "BUY" | "SELL" | "NO SETUP",
          "entry": number,
          "sl": number,
          "tp": number,
          "lot": number,
          "reasoning": "string ringkasan alasan",
          "risk_to_reward": number
        }
        Pastikan semua angka (entry, sl, tp, lot) adalah angka positif dan realistis untuk XAUUSD dengan entry sangat dekat dengan harga pasar ${marketPrice}.`;
        
        try {
            const result = await this.model.generateContent(prompt);
            const responseText = result.response.text();
            let data = JSON.parse(responseText);

            // Normalize decision WAIT to NO SETUP if needed
            if (data.decision === "WAIT") {
                data.decision = "NO SETUP";
            }

            // 1. Validasi Angka (Positif, Finite, Tanpa Minus)
            const numbersValid = isValidPositiveFinite(data.entry) && isValidPositiveFinite(data.sl) && 
                               isValidPositiveFinite(data.tp) && typeof data.lot === 'number' && Number.isFinite(data.lot) && data.lot >= 0;

            if (!numbersValid || data.decision === "NO SETUP") {
                console.warn("[Coordinator] Validasi angka gagal atau keputusan NO SETUP. Menyetel keputusan ke NO SETUP.");
                data.decision = "NO SETUP";
                data.lot = 0.0;
            }

            // 2. Validasi Penyimpangan Harga dari marketPrice (> 10%)
            if (data.decision !== "NO SETUP") {
                const deviation = Math.abs(data.entry - marketPrice) / marketPrice;
                if (deviation > 0.10) {
                    console.warn(`[Coordinator] Entry (${data.entry}) menyimpang jauh dari harga pasar (${marketPrice}) sebesar ${(deviation * 100).toFixed(2)}% (> 10%). Melakukan penyesuaian otomatis ke harga pasar.`);
                    data.entry = marketPrice;
                    if (data.decision === "BUY") {
                        data.sl = parseFloat((marketPrice * 0.995).toFixed(2));
                        data.tp = parseFloat((marketPrice * 1.01).toFixed(2));
                    } else if (data.decision === "SELL") {
                        data.sl = parseFloat((marketPrice * 1.005).toFixed(2));
                        data.tp = parseFloat((marketPrice * 0.99).toFixed(2));
                    }
                }
            }

            // 3. Validasi Konsistensi Arah vs SL/TP & RRR Deterministic (Minimum RRR >= 1.5)
            if (data.decision !== "NO SETUP") {
                const isBuyValid = data.decision === "BUY" && data.tp > data.entry && data.sl < data.entry;
                const isSellValid = data.decision === "SELL" && data.tp < data.entry && data.sl > data.entry;
                
                const risk = Math.abs(data.entry - data.sl);
                const reward = Math.abs(data.tp - data.entry);
                const rrr = risk > 0 ? reward / risk : 0;
                const minRRR = 1.5; // Batas minimum RRR yang wajar (>= 1.5)

                if (!(isBuyValid || isSellValid) || rrr < minRRR || data.lot <= 0 || data.lot > 50) {
                    console.warn(`[Coordinator] Logika trading tidak konsisten, RRR terlalu rendah (${rrr.toFixed(2)} < ${minRRR}), atau lot tidak valid (${data.lot}). Menyetel ke NO SETUP.`);
                    data.decision = "NO SETUP";
                    data.lot = 0.0;
                }
                data.risk_to_reward = parseFloat(rrr.toFixed(2));
            } else {
                data.risk_to_reward = 0.0;
                data.lot = 0.0;
            }

            // Rapikan format desimal harga dan RRR
            data.entry = parseFloat(Number(data.entry).toFixed(2));
            data.sl = parseFloat(Number(data.sl).toFixed(2));
            data.tp = parseFloat(Number(data.tp).toFixed(2));
            data.lot = parseFloat(Number(data.lot).toFixed(2));
            data.risk_to_reward = parseFloat(Number(data.risk_to_reward).toFixed(2));

            const finalReport = this.formatReport(data, marketPrice, source, timestamp);
            
            // 4. Kirim Notifikasi Telegram hanya jika bukan NO SETUP
            if (data.decision !== "NO SETUP") {
                await this.sendTelegramNotification(finalReport);
            } else {
                console.log("[Coordinator] Keputusan NO SETUP. Melewati pengiriman notifikasi Telegram untuk menghindari spam.");
            }

            // 5. Log signal to signals.jsonl
            logSignal({
                timestamp,
                source,
                feedMode,
                marketPrice,
                decision: data.decision,
                entry: data.entry,
                sl: data.sl,
                tp: data.tp,
                lot: data.lot,
                rrr: data.risk_to_reward,
                reasoning: data.reasoning,
                status: data.decision === 'NO SETUP' ? 'NO_SETUP' : 'OPEN'
            });

            return finalReport;
        } catch (error) {
            console.error("[Coordinator] Gagal koordinasi atau parse JSON:", error.message);
            const errorData = {
                decision: "NO SETUP",
                entry: parseFloat(marketPrice.toFixed(2)),
                sl: parseFloat((marketPrice * 0.995).toFixed(2)),
                tp: parseFloat((marketPrice * 1.01).toFixed(2)),
                lot: 0.0,
                reasoning: `Error during coordination: ${error.message}`,
                risk_to_reward: 0.0
            };
            const errorReport = this.formatReport(errorData, marketPrice, source, timestamp);
            logSignal({
                timestamp,
                source,
                feedMode,
                marketPrice,
                decision: errorData.decision,
                entry: errorData.entry,
                sl: errorData.sl,
                tp: errorData.tp,
                lot: errorData.lot,
                rrr: errorData.risk_to_reward,
                reasoning: errorData.reasoning,
                status: 'NO_SETUP'
            });
            return errorReport;
        }
    }

    formatReport(data, marketPrice, source, timestamp) {
        return `
=== XAUUSD TRADING SIGNAL ===
Market Price : ${marketPrice}
Source       : ${source}
Timestamp    : ${timestamp}
Decision     : ${data.decision}
Entry        : ${data.entry}
SL           : ${data.sl}
TP           : ${data.tp}
Lot          : ${data.lot}
RRR          : ${data.risk_to_reward || 0}
Reasoning    : ${data.reasoning}
=============================
        `.trim();
    }

    async sendTelegramNotification(message) {
        const token = process.env.TELEGRAM_BOT_TOKEN;
        const chatId = process.env.TELEGRAM_CHAT_ID;

        if (!token || !chatId) {
            console.log("[Telegram] Token atau Chat ID belum dikonfigurasi. Lewati pengiriman.");
            return;
        }

        try {
            const url = `https://api.telegram.org/bot${token}/sendMessage`;
            const response = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    chat_id: chatId,
                    text: message,
                    parse_mode: "Markdown"
                })
            });

            if (response.ok) {
                console.log("[Telegram] Laporan berhasil dikirim.");
            } else {
                const errData = await response.json();
                console.error("[Telegram] Gagal mengirim pesan:", errData.description);
            }
        } catch (error) {
            console.error("[Telegram] Kesalahan koneksi:", error.message);
        }
    }
}

module.exports = Coordinator;
