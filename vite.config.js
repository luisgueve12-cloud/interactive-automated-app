import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    rolldownOptions: {
      output: {
        assetFileNames: asset => asset.names.includes('eng.traineddata.gz')
          ? 'assets/ocr/[hash]/eng.traineddata.gz'
          : 'assets/[name]-[hash][extname]',
      },
    },
  },
});
