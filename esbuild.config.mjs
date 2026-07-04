import * as esbuild from 'esbuild';

await esbuild.build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  format: 'iife',
  outfile: 'dist/rclaw-sdk.js',
  platform: 'browser',
  target: 'es2020',
  minify: false,
  banner: {
    js: 'var RClawSDK;'
  }
});
