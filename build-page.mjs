import fs from 'node:fs';
import { build } from 'esbuild';
const result = await build({ entryPoints:['app.js'], bundle:true, minify:true, write:false, format:'iife', platform:'browser', target:['es2020'], define:{'process.env.NODE_ENV':'\"production\"'} });
const js = result.outputFiles[0].text;
const html = fs.readFileSync('template.html','utf8').replace('/*__BUNDLE__*/', () => js.replace(/<\/script/gi, '<\\/script'));
fs.writeFileSync('index.html', html);
console.log('index.html bytes', Buffer.byteLength(html));
