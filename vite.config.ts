import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'

// GitHub Pages serves the site under /<repo>/; local dev and other hosts use the root.
const repo = process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'school-erp'
const base = process.env.GITHUB_PAGES ? `/${repo}/` : '/'

export default defineConfig({
  base,
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    // The in-browser mock backend (seed data + handlers) is one large lazy chunk that a real API replaces in production.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // Third-party libraries change rarely: keep them in their own long-cached files so app updates download less.
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/, priority: 30 },
            { name: 'vendor-data', test: /node_modules[\\/](@tanstack|react-router|react-router-dom)[\\/]/, priority: 20 },
            { name: 'vendor-i18n', test: /node_modules[\\/](i18next|react-i18next)[\\/]/, priority: 20 },
            { name: 'vendor-charts', test: /node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor)[\\/]/, priority: 20 },
            { name: 'vendor-mock', test: /node_modules[\\/](msw|@mswjs|@bundled-es-modules)[\\/]/, priority: 20 },
          ],
        },
      },
    },
  },
})
