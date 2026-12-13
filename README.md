# XAUUSD Multi-Agent Analysis Team

Proyek ini adalah kerangka kerja modular untuk analisis pasar emas (XAUUSD) menggunakan tim agen berbasis AI (Google Gemini).

## Struktur Proyek
- `src/agents/watcher.js`: Memantau data pasar.
- `src/agents/macro_agent.js`: Analisis berita fundamental/makroekonomi.
- `src/agents/tech_agent.js`: Analisis indikator teknikal.
- `src/agents/risk_agent.js`: Manajemen risiko dan ukuran posisi.
- `src/agents/coordinator.js`: Merangkum analisis dan memberikan rekomendasi akhir.
- `index.js`: Orchestrator utama.

## Instalasi
1. Clone repositori ini.
2. Jalankan `npm install`.
3. Buat file `.env` dan tambahkan API Key Anda:
   ```env
   GEMINI_API_KEY=your_api_key_here
   ```

## Cara Menjalankan
Gunakan perintah berikut untuk menjalankan sistem:
```bash
node index.js
```
