import { build } from 'esbuild'
await build({entryPoints:['src/main.tsx'],bundle:true,minify:true,outfile:'dist/app.js',target:'es2022',define:{'process.env.NODE_ENV':'"production"'},logLevel:'info'})
