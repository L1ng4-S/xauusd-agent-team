# XAUUSD Multi-Agent Analysis Team

Proyek ini adalah kerangka kerja modular untuk analisis pasar emas (XAUUSD) menggunakan tim agen berbasis AI (Google Gemini). Sistem ini menggunakan berbagai agen spesialis untuk memberikan sinyal trading yang valid dan aman.

## Fitur Ungkapan
- **Validasi Ketat**: Memastikan harga entry, SL, TP, dan lot selalu positif dan valid.
- **Konsistensi Logika**: Memastikan arah BUY/SELL sesuai dengan posisi SL/TP dan memenuhi minimum Risk-to-Reward Ratio (RRR).
- **Notifikasi Telegram**: Mengirimkan laporan sinyal trading langsung ke Telegram Bot Anda.
- **Analisis Multi-Agen**: Menggabungkan data pasar (Watcher), analisis makro, teknikal, dan evaluasi risiko.

## Struktur Proyek
- `src/agents/watcher.js`: Memantau data harga pasar secara real-time atau fallback.
- `src/agents/macro_agent.js`: Analisis berita fundamental/makroekonomi.
- `src/agents/tech_agent.js`: Analisis indikator teknikal (RSI, MACD, SMA).
- `src/agents/risk_agent.js`: Manajemen risiko dan penghitungan ukuran posisi.
- `src/agents/coordinator.js`: Koordinator utama yang memvalidasi sinyal dan mengirim notifikasi.

## Instalasi
1. Clone repositori ini.
2. Jalankan `npm install`.
3. Buat file `.env` (berdasarkan `.env.example`) dan tambahkan kredensial Anda:
   ```env
   GEMINI_API_KEY=your_api_key_here
   TELEGRAM_BOT_TOKEN=your_bot_token_here
   TELEGRAM_CHAT_ID=your_chat_id_here
   ```

## Cara Menjalankan
Gunakan perintah berikut untuk menjalankan sistem:
```bash
node index.js
```

Sistem akan menjalankan semua agen secara paralel, melakukan evaluasi risiko, dan koordinator akan memberikan laporan akhir yang telah divalidasi.
