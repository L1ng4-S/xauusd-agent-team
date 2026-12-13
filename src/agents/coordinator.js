const { GoogleGenerativeAI } = require("@google/generative-ai");

class Coordinator {
    constructor(apiKey) {
        this.genAI = new GoogleGenerativeAI(apiKey);
        this.model = this.genAI.getGenerativeModel({ 
            model: "gemini-3.5-flash-lite",
            generationConfig: { responseMimeType: "application/json" }
        });
    }

    async coordinate(results, marketPrice, source = results.source || "external-api", timestamp = results.timestamp || new Date().toISOString()) {
        const isValidPositiveFinite = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0;
        if (!isValidPositiveFinite(marketPrice)) {
            throw new Error(`Invalid marketPrice: ${marketPrice}. Must be a positive finite number.`);
        }

        console.log(`[Coordinator] Merangkum semua analisis agen dan memvalidasi sinyal dengan acuan harga pasar: ${marketPrice}, Source: ${source}, Timestamp: ${timestamp}`);
        
        const prompt = `Gabungkan hasil analisis berikut menjadi satu laporan trading XAUUSD dalam format JSON. 
        PENTING: Acuan harga pasar aktual (watcherData.price) adalah ${marketPrice} (Sumber: ${source}, Waktu: ${timestamp}). Entry price, SL, dan TP harus berada di sekitar harga ${marketPrice} (tidak boleh menyimpang jauh dari ${marketPrice}).
        
        1. Watcher (Data Harga): ${results.watcher}
        2. Macro Analysis: ${results.macro}
        3. Technical Analysis: ${results.tech}
        4. Risk Assessment: ${results.risk}

        Format JSON yang wajib diikuti:
        {
          "decision": "BUY" | "SELL" | "WAIT",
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

            // 1. Validasi Angka (Positif, Finite, Tanpa Minus)
            const numbersValid = isValidPositiveFinite(data.entry) && isValidPositiveFinite(data.sl) && 
                               isValidPositiveFinite(data.tp) && isValidPositiveFinite(data.lot);

            if (!numbersValid) {
                console.warn("[Coordinator] Validasi angka gagal. Menyetel keputusan ke WAIT.");
                data.decision = "WAIT";
            }

            // 2. Validasi Penyimpangan Harga dari marketPrice (> 10%)
            if (data.decision !== "WAIT") {
                const deviation = Math.abs(data.entry - marketPrice) / marketPrice;
                if (deviation > 0.10) {
                    console.warn(`[Coordinator] Entry (${data.entry}) menyimpang jauh dari harga pasar (${marketPrice}) sebesar ${(deviation * 100).toFixed(2)}% (> 10%). Melakukan penyesuaian otomatis ke harga pasar.`);
                    data.entry = marketPrice;
                    if (data.decision === "BUY") {
                        data.sl = parseFloat((marketPrice * 0.995).toFixed(2)); // misal SL 0.5% di bawah
                        data.tp = parseFloat((marketPrice * 1.01).toFixed(2));  // misal TP 1% di atas
                    } else if (data.decision === "SELL") {
                        data.sl = parseFloat((marketPrice * 1.005).toFixed(2)); // misal SL 0.5% di atas
                        data.tp = parseFloat((marketPrice * 0.99).toFixed(2));  // misal TP 1% di bawah
                    }
                }
            }

            // 3. Validasi Konsistensi Arah vs SL/TP & RRR
            if (data.decision !== "WAIT") {
                const isBuyValid = data.decision === "BUY" && data.tp > data.entry && data.sl < data.entry;
                const isSellValid = data.decision === "SELL" && data.tp < data.entry && data.sl > data.entry;
                
                const risk = Math.abs(data.entry - data.sl);
                const reward = Math.abs(data.tp - data.entry);
                const rrr = risk > 0 ? reward / risk : 0;
                const minRRR = 1.0; // Minimal RRR 1:1

                if (!(isBuyValid || isSellValid) || rrr < minRRR) {
                    console.warn(`[Coordinator] Logika trading tidak konsisten atau RRR rendah (${rrr.toFixed(2)}). Menyetel ke WAIT.`);
                    data.decision = "WAIT";
                }
                data.risk_to_reward = parseFloat(rrr.toFixed(2));
            }

            const finalReport = this.formatReport(data, marketPrice, source, timestamp);
            
            // 4. Kirim Notifikasi Telegram
            await this.sendTelegramNotification(finalReport);

            return finalReport;
        } catch (error) {
            console.error("[Coordinator] Gagal koordinasi atau parse JSON:", error.message);
            return "Terjadi kesalahan dalam memproses koordinasi akhir.";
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
