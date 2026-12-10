import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { readExcel } from '../../src/adapters/excel'
import { readMail } from '../../src/adapters/mail'
import { decodeText, readText } from '../../src/adapters/text'
import { Collection, type Block } from '../../src/adapters/types'
import { readWord } from '../../src/adapters/word'
import { CaseEngine } from '../../src/core'

const fixtures = new URL('../fixtures/', import.meta.url)
const bytes = (path: string) => new Uint8Array(readFileSync(fileURLToPath(new URL(path, fixtures))))
const fixture = (name: string) => bytes('documentos/aceptacion/' + name)
const oracle = JSON.parse(decodeText(bytes('oraculos/aceptacion.json')))
const progress = () => {}

function loadExcel(name: string) {
  const out = new Collection()
  readExcel(fixture(name), out, progress)
  return out
}

function getCell(blocks: Block[], location: string) {
  const block = blocks.find(b => b.kind === 'cell' && b.location === location)
  if (!block) throw new Error('Celda esperada ausente en el fixture de aceptación.')
  return block
}

describe('A1 y A2 · Libro completo, decisiones y selección sobre el original', () => {
  const out = loadExcel('libro.xlsx')
  const spec = oracle['libro.xlsx']
  const sheet = 'Posición revisada'

  it('recorre cuatro hojas, reconoce filas y columnas ocultas y canales de revisión', () => {
    expect(out.blocks.filter(b => b.kind === 'sheet').map(b => b.text)).toEqual(spec.hojas)
    for (const location of ['Posición inicial!A9', 'Posición inicial!K3', 'Notas!C7', 'Archivo!E13']) {
      expect(getCell(out.blocks, location).hidden).toBe(true)
    }
    const notes = out.blocks.filter(b => b.location.startsWith('Posición inicial!A12'))
    expect(notes.some(b => b.kind === 'comment' && b.reviewOnly && b.text === 'comentario@example.invalid')).toBe(true)
    expect(notes.some(b => b.kind === 'link' && b.reviewOnly && b.text.includes('enlace.example.invalid'))).toBe(true)
    expect(out.warnings.some(w => /muy oculta/.test(w))).toBe(true)
    expect(new Set(out.blocks.map(b => b.id)).size).toBe(out.blocks.length)
  })

  it('sustituye las cuatro menciones confirmadas y reproduce B2:D4 exactamente', () => {
    const engine = new CaseEngine(out.blocks, [{ category:'PERSONA', aliases:['Nila Bruma'] }])
    const confirmed = new Set<string>()
    for (const finding of engine.findings) {
      const block = out.blocks.find(b => b.id === finding.blockId)!
      if (block.text === 'Nila Bruma') {
        confirmed.add(block.location)
        engine.decide(finding.id, {action:'replace', category:'PERSONA', entity:'misma-persona'})
      } else {
        engine.decide(finding.id, {action:'keep'})
      }
    }
    expect(confirmed).toEqual(new Set(spec.mismaPersona))
    engine.approve()
    const result = engine.export({kind:'table', sheet, firstRow:2, lastRow:4, firstCol:2, lastCol:4})
    expect(result === spec.resultadoTrasConfirmar).toBe(true)
    expect(spec.prohibidosEnSeleccion.every((s: string) => !result.includes(s))).toBe(true)
    expect(() => engine.export({kind:'table', sheet:'Notas', firstRow:7,lastRow:7,firstCol:3,lastCol:3})).toThrow()
    const hidden = engine.export({kind:'table', sheet:'Notas', firstRow:7,lastRow:7,firstCol:3,lastCol:3,includeHidden:true})
    expect(hidden === '[["[PERSONA_1]"]]').toBe(true)
  })

  it('mantiene coordenadas y valor visible, incluido el cero en caché', () => {
    const get = (coord: string) => getCell(out.blocks, sheet + '!' + coord)
    expect(get('A12').rawValue).toBe(0)
    expect(get('C12').text === '00123' && get('C12').valueType === 's').toBe(true)
    expect(get('D12').text).toBe('15/03/2025')
    expect(get('E12').text).toBe('40%')
    expect(get('F12').rawValue).toBe(0.4)
    expect(get('F12').text).toBe('0,40')
    expect(get('G12').text === 'línea 1\nlínea 2\t"A|B"').toBe(true)
    expect(get('J12').text).toBe('00123')
    expect(get('H12').formulaCache).toBe('present')
    expect(get('H12').text).toBe('0')
    expect(get('I12').formulaCache).toBe('missing')
    expect(get('I12').text).toBe('valor no disponible')
    const engine = new CaseEngine(out.blocks)
    for (const f of engine.findings) engine.decide(f.id, {action:'keep'})
    engine.approve()
    const cells = JSON.parse(engine.export({kind:'table',sheet,firstRow:11,lastRow:12,firstCol:1,lastCol:10}))
    expect(cells[0]).toEqual(Array(10).fill(''))
    expect(cells[1]).toEqual(['0','','00123','15/03/2025','40%','0,40','línea 1\nlínea 2\t"A|B"','0','valor no disponible','00123'])
  })
})

describe('A5 · Correo, Word y errores de formato', () => {
  it('procesa cuerpo alternativo, firma e historial y aísla adjunto y cabeceras', async () => {
    const out = new Collection()
    await readMail(fixture('correo.eml'), out)
    const kinds = new Set(out.blocks.map(b => b.kind))
    for (const kind of ['subject','participant','cuerpo','firma','historial','attachment']) expect(kinds.has(kind)).toBe(true)
    expect(out.blocks.filter(b => b.kind === 'cuerpo' && !b.hidden && !b.reviewOnly)).toHaveLength(1)
    expect(out.blocks.some(b => b.location.includes('HTML') && b.hidden)).toBe(true)
    expect(out.blocks.some(b => b.kind === 'attachment' && b.text === 'cuenta-privada.txt' && b.reviewOnly)).toBe(true)
    const engine = new CaseEngine(out.blocks)
    for (const finding of engine.findings) engine.decide(finding.id,{action:'keep'})
    engine.approve()
    const ids = out.blocks.filter(b => !b.reviewOnly && !b.hidden).map(b => b.id)
    const exported = engine.export({kind:'text',blockIds:ids})
    const who = out.blocks.find(b => b.kind === 'participant')!
    expect(() => engine.export({kind:'text',blockIds:[who.id]})).toThrow()
    expect(engine.export({kind:'text',blockIds:[who.id],includeHidden:true}) === who.text).toBe(true)
    const attachment = out.blocks.find(b => b.kind === 'attachment')!
    expect(() => engine.export({kind:'text',blockIds:[attachment.id],includeHidden:true})).toThrow()
    for (const literal of ['ADJUNTO-OMITIDO','cuenta-privada.txt','cabecera-tecnica','pixel.example.invalid']) {
      expect(exported.includes(literal)).toBe(false)
    }
  })

  it('lee la tabla de Word y distingue contenido vigente, eliminado y partes secundarias', () => {
    const out = new Collection()
    readWord(fixture('informe.docx'), out, progress)
    const rows = out.blocks.filter(b => b.kind === 'cell').map(b => b.text)
    expect(rows).toEqual(oracle['informe.docx'].tabla.flat())
    for (const literal of ['cabecera@example.invalid','pie@example.invalid','comentario@example.invalid']) {
      expect(out.blocks.some(b => b.text.includes(literal) && b.hidden && !b.reviewOnly)).toBe(true)
    }
    expect(out.blocks.some(b => b.text.includes('del@example.invalid') && b.reviewOnly)).toBe(true)
    expect(out.blocks.some(b => b.text.includes('ins@example.invalid') && !b.reviewOnly)).toBe(true)
  })

  it('rechaza el ZIP truncado y texto mal codificado y permite una nueva lectura válida', () => {
    expect(() => loadExcel('truncado.xlsx')).toThrow()
    expect(() => decodeText(fixture('utf8-invalido.txt'))).toThrow()
    const out = new Collection()
    readText(decodeText(fixture('tabla.tsv')), out, true)
    expect(out.blocks.length).toBe(12)
    expect(out.blocks[6].text === 'línea 1\nlínea 2\t"A|B"').toBe(true)
    expect(out.blocks[7].text).toBe('')
  })
})

it('carga 5.000 registros y conserva equivalencia por coordenada entre XLSX y TSV', () => {
  const excel = loadExcel('volumen.xlsx').blocks.filter(b => b.kind === 'cell')
  const tsv = new Collection()
  readText(decodeText(fixture('volumen.tsv')), tsv, true)
  expect(excel.length).toBe(20004)
  expect(tsv.blocks.length).toBe(20004)
  expect(excel.every((b,i) => b.row === tsv.blocks[i].row && b.col === tsv.blocks[i].col && b.text === tsv.blocks[i].text)).toBe(true)
}, 30_000)

const families: {family:string; split:string; language:string; records:number}[] =
  JSON.parse(decodeText(bytes('oraculos/familias.json')))

it.each(families)('coteja los cinco lectores de texto y oficina con $family/$language', async family => {
  const prefix = `documentos/${family.split}/${family.family}/${family.language}/consulta.`
  const word = new Collection(), excel = new Collection(), plain = new Collection()
  const tabular = new Collection(), eml = new Collection()
  readWord(bytes(prefix + 'docx'), word, progress)
  readExcel(bytes(prefix + 'xlsx'), excel, progress)
  readText(decodeText(bytes(prefix + 'txt')), plain)
  readText(decodeText(bytes(prefix + 'tsv')), tabular, true)
  await readMail(bytes(prefix + 'eml'), eml)
  for (const out of [word, excel, tabular]) {
    const cells = out.blocks.filter(b => b.kind === 'cell')
    expect(cells.length).toBe((family.records + 1) * 6)
    expect(cells.every((b, i) => b.text === tabular.blocks[i].text)).toBe(true)
  }
  for (let n = 1; n <= family.records; n++) {
    const email = `${family.family}.${String(n).padStart(2, '0')}@example.invalid`
    expect(plain.blocks.some(b => b.text.includes(email))).toBe(true)
    expect(eml.blocks.some(b => !b.reviewOnly && b.text.includes(email))).toBe(true)
  }
})
