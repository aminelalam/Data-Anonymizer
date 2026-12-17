import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import { zipSync } from 'fflate'
import { openPackage } from '../../src/adapters/archive'
import { parseDocument } from '../../src/adapters'
import { CaseEngine } from '../../src/core'
import { ImportError, LIMITS } from '../../src/adapters/types'

describe('Admisión del contenedor Office', () => {
  it('comprueba los bytes realmente descomprimidos y el CRC', () => {
    const zip = zipSync({ 'a.xml': new Uint8Array(8192).fill(65) })
    expect(openPackage(zip).get('a.xml')?.length).toBe(8192)
    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength)
    const central = view.getUint32(zip.length - 6, true)
    view.setUint32(central + 24, 4000, true)
    expect(() => openPackage(zip)).toThrow(ImportError)
    view.setUint32(central + 24, 8192, true)
    view.setUint32(central + 16, 0, true)
    expect(() => openPackage(zip)).toThrow(ImportError)
  })

  it('rechaza el tamaño superior al límite antes de leer el archivo', async () => {
    const file = new File([new Uint8Array(LIMITS.inputBytes + 1)], 'entrada.txt')
    await expect(parseDocument(file, () => {})).rejects.toThrow('25 MiB')
  })
})

it('permite incluir por separado un participante y conserva el adjunto solo en revisión', async () => {
  const bytes = await readFile(new URL('../fixtures/documentos/aceptacion/correo.eml', import.meta.url))
  const parsed = await parseDocument(new File([bytes], 'correo.eml'), () => {})
  const person = parsed.blocks.find(b => b.kind === 'participant')!
  const attachment = parsed.blocks.find(b => b.kind === 'attachment')!
  const engine = new CaseEngine(parsed.blocks)
  for (const f of engine.findings) engine.decide(f.id, { action: 'keep' })
  engine.approve()
  const select = (id: string, includeHidden: boolean) => engine.export({ kind: 'text', blockIds: [id], includeHidden })
  expect(() => select(person.id, false)).toThrow()
  expect(select(person.id, true) === person.text).toBe(true)
  expect(() => select(attachment.id, true)).toThrow()
})

it('separa una cita HTML incluso si el correo carece de cuerpo alternativo', async () => {
  const message = ['From: prueba@example.invalid', 'Content-Type: text/html; charset=utf-8', '',
    '<p>Texto vigente</p><blockquote>Historial citado</blockquote><p>Despedida</p>'].join('\r\n')
  const { blocks } = await parseDocument(new File([message], 'solo-html.eml'), () => {})
  const quotes = blocks.filter(b => b.kind === 'historial')
  expect(quotes.length).toBe(1)
  expect(quotes[0].hidden).toBe(true)
  expect(blocks.filter(b => b.kind === 'cuerpo').every(b => !b.hidden)).toBe(true)
})
