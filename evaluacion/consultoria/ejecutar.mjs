import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { build } from 'vite'
import { canAnswer, countLeaks } from './puntuar.mjs'

const here = name => new URL(name, import.meta.url)
const root = fileURLToPath(here('../../'))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const raw = await readFile(here('anotaciones.json'))
assert.equal(sha(raw), '8557567390c2ba5310b4b3d98cebee407399013b918aef6602fc7459f0604481')
const {documentos} = JSON.parse(raw)
const frozen = JSON.parse(await readFile(here('linea-base.json'),'utf8'))
const compiled = await build({root, configFile:false,publicDir:false,logLevel:'warn',base:'./',
  worker:{format:'es'},build:{target:'es2022',write:false,
    rollupOptions:{input:fileURLToPath(here('../../src/worker.ts')),output:{entryFileNames:'worker.js'}}}})
const assets = new Map()
for (const group of [compiled].flat()) for (const file of group.output) {
  assets.set('/' + file.fileName, file.type === 'asset' ? file.source : file.code)
}
const hash = createHash('sha256')
for (const [key, data] of [...assets].sort(([a],[b]) => a.localeCompare(b))) hash.update(key).update(sha(data))
const headers = await readFile(here('../../public/_headers'), 'utf8')
const csp = headers.match(/Content-Security-Policy:\s*([^\n]+)/)[1].trim()
const server = createServer((req, res) => {
  if (req.url === '/') return res.writeHead(200,{'Content-Type':'text/html','Content-Security-Policy':csp})
    .end('<!doctype html><title>Ensayo local de columnas</title>')
  const asset = assets.get(req.url)
  if (!asset) return res.writeHead(404).end()
  res.writeHead(200,{'Content-Type':'text/javascript','Content-Security-Policy':csp}).end(asset)
})
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve))
const address = 'http://127.0.0.1:' + server.address().port
let browser
try {
  const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
  browser = await chromium.launch({executablePath:existsSync(edge)?edge:undefined})
  const page = await browser.newPage()
  await page.route('**/*', route => new URL(route.request().url()).origin === address ? route.continue() : route.abort())
  await page.goto(address)
  const results = []
  for (const doc of documentos) {
    const input = await readFile(here('entradas/' + doc.id + '.tsv'),'utf8')
    assert.equal(sha(input),frozen.documentos.find(item => item.id === doc.id)?.sha256)
    assert.equal(new Set(doc.criticos).size,doc.criticos.length)
    for (const critical of doc.criticos) assert(input.includes(critical))
    // Solo los bytes del archivo entran en el caso. Pregunta, soluciones, límites
    // del rango y listas de literales privados quedan fuera de la revisión.
    const observed = await page.evaluate(async text => {
      const w = new Worker('/worker.js',{type:'module'})
      let sequence = 0
      const request = command => new Promise((resolve,reject) => {
        const id = ++sequence
        const timer = setTimeout(() => reject(Error('Tiempo de ensayo superado')),60000)
        w.onerror = () => { clearTimeout(timer); reject(Error('Fallo del worker en el ensayo')) }
        w.onmessage = ({data}) => {
          if (data.id !== id || data.progress) return
          clearTimeout(timer)
          resolve(data)
        }
        w.postMessage({id,command})
      })
      try {
        const loaded = await request({op:'open',input:new File([text],'tabla.tsv'),dictionary:[]})
        if (loaded.error || loaded.page.sheets.length !== 1 || !loaded.page.columns.length) {
          throw Error('La tabla no llegó a la revisión guiada.')
        }
        const {columns, dimensions, sheets:[sheet]} = loaded.page
        const choices = Object.fromEntries(columns.map(c => [c.key,c.suggested]))
        const suggestions = columns.map(c => c.suggested)
        const approved = await request({op:'columns',choices})
        if (approved.error) return {suggestions,blocked:'aprobación'}
        const [lastRow,lastCol] = dimensions[sheet]
        const copied = await request({op:'export',selection:{kind:'table',sheet,firstRow:1,firstCol:1,lastRow,lastCol}})
        if (copied.error) return {suggestions,blocked:copied.validationFailed?'validación final':'exportación'}
        return {suggestions,table:JSON.parse(copied.text)}
      } finally { w.terminate() }
    },input)
    const rows = observed.table
    if (rows) {
      const original = input.trimEnd().split(/\r?\n/).map(line => line.split('\t'))
      assert.equal(rows.length,original.length)
      assert(rows.every((r,i) => Array.isArray(r) && r.length === original[i].length && r.every(cell => typeof cell === 'string')))
    }
    results.push({id:doc.id,idioma:doc.idioma,familia:doc.familia,sha256:sha(input),acciones:observed.suggestions,
      bloqueo:observed.blocked ?? null,criticosDistintos:doc.criticos.length,
      criticosExpuestos:rows ? countLeaks(rows,doc.criticos) : null,
      consultaResoluble:rows ? canAnswer(rows,doc.tarea) : false})
  }
  const summarize = rows => ({
    documentos:rows.length,exportados:rows.filter(r => !r.bloqueo).length,
    bloqueados:rows.filter(r => r.bloqueo).length,
    conFugaCritica:rows.filter(r => r.criticosExpuestos > 0).length,
    conRespuesta:rows.filter(r => r.consultaResoluble).length,
    conRespuestaSinFugaObservada:rows.filter(r => r.consultaResoluble && r.criticosExpuestos === 0).length})
  const result = {navegador:browser.version(),node:process.version,huellaBuild:hash.digest('hex'),
    huellaAnotaciones:sha(raw),total:summarize(results),
    porIdioma:Object.fromEntries(['es','ca'].map(lang => [lang,summarize(results.filter(r => r.idioma === lang))])),
    documentos:results}
  await writeFile(here('resultado.json'),JSON.stringify(result,null,2)+'\n')
  console.log(JSON.stringify(result.total))
} finally {
  await browser?.close()
  await new Promise(resolve => server.close(resolve))
}
