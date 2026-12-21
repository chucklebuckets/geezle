import { defineConfig } from 'vite';
import { puzzleManifest } from './scripts/puzzle-manifest.mjs';

export default defineConfig({ base: './', plugins: [puzzleManifest()] });
