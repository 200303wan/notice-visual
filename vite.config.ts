import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/pdfjs-dist')) return 'vendor-pdf';
          if (id.includes('node_modules/tesseract.js')) return 'vendor-ocr';
          if (id.includes('node_modules/exceljs')) return 'vendor-exceljs';
          if (id.includes('node_modules/xlsx')) return 'vendor-xlsx';
          if (id.includes('node_modules/docx') || id.includes('node_modules/mammoth')) return 'vendor-word';
          if (id.includes('node_modules/remotion') || id.includes('node_modules/@remotion')) return 'vendor-remotion';
          if (id.includes('node_modules/react')) return 'vendor-react';
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true, // 允许同一 Wi-Fi 下的手机通过电脑局域网 IP 访问
    proxy: {
      '/api': {
        target: 'http://localhost:3456',
        changeOrigin: true,
      },
    },
  },
});
