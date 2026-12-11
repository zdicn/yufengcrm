import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// 独立构建公开站：只包含 Vue + Site.vue，不引入 Element Plus / 后台代码
export default defineConfig({
  plugins: [vue()],
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    chunkSizeWarningLimit: 1500,
    cssCodeSplit: false,
    rollupOptions: {
      input: {
        site: 'site.html',
      },
      output: {
        assetFileNames: (info) => (/\.css$/.test(info.name || '') ? 'assets/public-[hash][extname]' : 'assets/[name]-[hash][extname]'),
      },
    },
  },
})
