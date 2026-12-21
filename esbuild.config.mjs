import * as esbuild from 'esbuild';

await esbuild.build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  // ★ 主题 ESM 改造：产物从 IIFE 改成 ESM ★
  //   主题 index.html 用 <script src="./rclaw-sdk.js"> 引它（经典脚本也行），
  //   也可以 import 进来用。原来那个 banner: 'var RClawSDK;' 必须去掉 ——
  //   ESM 里顶层 var 是模块作用域的局部变量，不会变成全局；
  //   全局仍由 src/index.ts 里显式的 window.RClawSDK = ... 挂载。
  format: 'esm',
  outfile: 'dist/rclaw-sdk.js',
  platform: 'browser',
  target: 'es2020',
  // ★压缩★（2026-11-03）
  //   功能不变，只删空格/注释、缩短变量名、去掉走不到的分支 ⇒ 17MB → 6~7MB
  //   sourcemap 只给我们排查用（存 dist/rclaw-sdk.js.map ✓ 不进 App ✗）
  minify: true,
  sourcemap: true,
  legalComments: 'none'
});
