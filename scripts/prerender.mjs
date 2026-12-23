import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const rootDir = process.cwd()
const indexPath = path.join(rootDir, 'dist', 'index.html')
const ssrDir = path.join(rootDir, 'dist-ssr')
const ssrEntry = pathToFileURL(path.join(ssrDir, 'entry-server.js')).href

const { render } = await import(ssrEntry)
const appHtml = render()

let html = fs.readFileSync(indexPath, 'utf8')
const rootRegex = /<div id="root">[\s\S]*<\/div>(?=\s*<\/body>)/
if (!rootRegex.test(html)) {
  throw new Error('Could not find <div id="root">...</div> in dist/index.html')
}
html = html.replace(rootRegex, () => `<div id="root" data-prerendered="1">${appHtml}</div>`)
fs.writeFileSync(indexPath, html, 'utf8')
fs.rmSync(ssrDir, { recursive: true, force: true })
console.log('Prerendered landing HTML into dist/index.html')
