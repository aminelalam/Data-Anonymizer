import { readFileSync, existsSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { resolve } from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { chromium, type Browser, type Page } from '@playwright/test'
import { build } from 'vite'
import type { Reply } from '../../src/protocol'

// Este banco compila el worker real en memoria. El navegador recibe los documentos
// sintéticos como File, tal como los recibe de la interfaz de producción.
let server: Server, browser: Browser, page: Page
const families: {family:string; split:string; language:string; records:number}[] =
  JSON.parse(readFileSync('tests/fixtures/oraculos/familias.json', 'utf8'))

beforeAll(async () => {
  const output = await build({
    configFile:false, publicDir:false, logLevel:'silent', base:'./', worker:{format:'es'},
    build:{target:'es2022',write:false,rollupOptions:{input:resolve('src/worker.ts'),
      output:{entryFileNames:'worker.js'}}},
  })
  const files = new Map<string,string | Uint8Array>()
  for (const group of Array.isArray(output) ? output : [output]) {
    if (!('output' in group)) throw Error('No se generó el worker de prueba.')
    for (const asset of group.output) files.set('/' + asset.fileName, asset.type === 'asset' ? asset.source : asset.code)
  }
  files.set('/', '<!doctype html><title>Prueba de lectores</title>')
  const headers = readFileSync('public/_headers','utf8')
  const csp = headers.match(/Content-Security-Policy:\s*([^\n]+)/)![1].trim()
  server = createServer((req, res) => {
    const data = files.get(req.url ?? '')
    if (!data) { res.writeHead(404).end(); return }
    res.writeHead(200, {'Content-Security-Policy':csp,'Content-Type':req.url === '/' ? 'text/html' : 'text/javascript'}).end(data)
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const browserPath = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].find(p => existsSync(p))
  browser = await chromium.launch({executablePath: browserPath})
  page = await browser.newPage()
  await page.goto('http://127.0.0.1:' + (server.address() as AddressInfo).port)
}, 90_000)

afterAll(async () => {
  await browser?.close()
  if (server) await new Promise<void>(done => server.close(() => done()))
})

async function scan(path: string) {
  const data = readFileSync(resolve('tests/fixtures/documentos', path)).toString('base64')
  return page.evaluate(base64 => new Promise<Reply>((done,reject) => {
    const worker = new Worker('/worker.js', {type:'module'})
    const timeout = setTimeout(() => { worker.terminate(); reject(Error('Tiempo de lectura PDF superado.')) }, 23_000)
    worker.onerror = () => { clearTimeout(timeout); worker.terminate(); reject(Error('Fallo del worker PDF.')) }
    worker.onmessage = ({data}: MessageEvent<Reply>) => {
      if (data.progress) return
      clearTimeout(timeout)
      done(data)
      worker.terminate()
    }
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
    worker.postMessage({id:1,command:{op:'open', input:new File([bytes], 'ejemplo.pdf'), dictionary:[]}})
  }), data)
}

it('A5 · reconoce páginas de texto, imagen y mixta en Chromium', async () => {
  const reply = await scan('aceptacion/mixto.pdf')
  expect(reply.error).toBeUndefined()
  const result = reply.page!
  expect(result.warnings.some(w => w.startsWith('Página 2') && w.includes('sin texto'))).toBe(true)
  expect(result.warnings.some(w => w.startsWith('Página 3') && w.includes('visual no evaluado'))).toBe(true)
  expect(result.blocks.some(b => b.location.startsWith('Página 2'))).toBe(false)
  const text = result.blocks.map(b => b.text).join('\n')
  expect(text.includes('informe@example.invalid')).toBe(true)
  expect(text.includes('Columna izquierda') && text.includes('Columna derecha')).toBe(true)
  expect(text.includes('SECRETO VISUAL')).toBe(false)
}, 30_000)

it('rechaza archivos cifrados y truncados', async () => {
  expect((await scan('aceptacion/cifrado.pdf')).error).toMatch(/cifrado/i)
  expect((await scan('aceptacion/truncado.pdf')).error).toBeTruthy()
}, 60_000)

it.each(families)('procesa el PDF de $family/$language con todos sus registros', async entry => {
  const reply = await scan(`${entry.split}/${entry.family}/${entry.language}/consulta.pdf`)
  expect(reply.error).toBeUndefined()
  const text = reply.page!.blocks.map(b => b.text).join('\n')
  for (let i = 1; i <= entry.records; i++) {
    expect(text.includes(`${entry.family}.${String(i).padStart(2, '0')}@example.invalid`)).toBe(true)
  }
}, 30_000)
