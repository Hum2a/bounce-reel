import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // vite/vitest nested copies disagree on Plugin types; cast keeps the build green.
  plugins: [react() as never],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
