import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import type { Block } from '../../src/adapters/types'
import { CaseEngine, type Selection } from '../../src/core'
import { OutputGuard } from '../../src/core/validation'
import { Collection } from '../../src/adapters/types'
import { readText } from '../../src/adapters/text'

const block = (id:string,text:string,more:Partial<Block>={}):Block => ({id,text,location:id,kind:'text',...more})
const selection = (...blockIds:string[]):Selection => ({kind:'text',blockIds})
const corpus = 'tests/fixtures/documentos/aceptacion/'

describe('decisiones y restauración', () => {
  it('respeta offsets UTF-16, solapamientos, tokens literales y homónimos de F2', () => {
    const source=readFileSync(corpus+'unicode.txt','utf8').trimEnd()
    const engine=new CaseEngine([block('p',source)], [{category:'PERSONA',aliases:['alex','mar']}])
    const hits=engine.findings
    expect(hits[0]).toMatchObject({start:3,end:8})
    expect(() => engine.mark('p',1,3)).toThrow()
    expect(() => engine.mark('p',3,4)).toThrow()
    expect(hits.find(f=>f.category==='CORREO')?.signals.length).toBe(2)
    for (const f of hits) engine.decide(f.id,{action: source.slice(f.start,f.end)==='Mar'?'keep':'replace'})
    const start=source.indexOf('Nil Rierol')
    engine.decide(engine.mark('p',start,start+'Nil Rierol'.length),{action:'replace'})
    engine.approve()
    expect(engine.export(selection('p'))).toBe('🧭 [PERSONA_2] / [PERSONA_3] / Mar / [CORREO_1] / [PERSONA_1] / [PERSONA_4].')
    expect(engine.restore('[PERSONA_2] [PERSONA_1] [CORREO_1]')).toEqual({text:'Álex [PERSONA_1] alex@example.invalid',unknown:['[PERSONA_1]']})
  })
  it('exige confirmar alias, reconstruye desde originales e invalida la copia', () => {
    const engine=new CaseEngine([block('a','Lumbre'),block('b','LUM')],[{category:'CLIENTE',aliases:['Lumbre','LUM']}])
    for (const f of engine.findings) engine.decide(f.id,{action:'replace',entity:'cliente local 1'})
    engine.approve()
    expect(engine.export(selection('a','b'))).toBe('[CLIENTE_1]\n[CLIENTE_1]')
    engine.decide(engine.findings[1].id,{action:'keep'})
    expect(()=>engine.export(selection('a','b'))).toThrow()
    engine.approve()
    expect(engine.export(selection('a','b'))).toBe('[CLIENTE_1]\nLUM')
  })
  it('mantiene fuera del mapa los secretos repetidos y las generalizaciones', () => {
    const source = 'clave=EjemploInerteQ7 token=EjemploInerteQ7 2025-01-20'
    const engine=new CaseEngine([block('p',source)])
    expect(engine.findings.filter(f=>f.category==='SECRETO')).toHaveLength(2)
    for (const f of engine.findings) engine.decide(f.id,f.category==='SECRETO'?{action:'suppress'}:{action:'generalize',value:'enero de 2025'})
    engine.approve()
    expect(engine.export(selection('p'))).toBe('clave= token= enero de 2025')
    expect((engine as unknown as {reversible:Map<string,string>}).reversible.size).toBe(0)
    expect(engine.restore('[SECRETO_1] [FECHA_1]').unknown).toHaveLength(2)
  })
  it('rechaza la reaparición de una credencial en una correspondencia distinta',()=>{
    const engine=new CaseEngine([block('p','clave=FalsaQ123'),block('r','XxFalsaQ123Yy')])
    engine.decide(engine.findings[0].id,{action:'suppress'})
    engine.decide(engine.mark('r',0,13),{action:'replace'})
    expect(()=>engine.approve()).toThrow()
  })
  it('rechaza alias en cabecera, excepción de homónimo fuera de tramo y edición de salida',()=>{
    const e=new CaseEngine([block('uno','Mar'),block('dos','Mar'),block('tres','Cabecera')],[{category:'PERSONA',aliases:['Mar']}])
    e.decide(e.findings[0].id,{action:'replace'})
    e.decide(e.findings[1].id,{action:'keep'})
    e.decide(e.mark('tres',0,8,'TEXTO'),{action:'generalize',value:'Mar'})
    e.approve()
    expect(e.export(selection('dos'))).toBe('Mar')
    expect(()=>e.export(selection('dos','tres'))).toThrow()
    const guard=new OutputGuard()
    guard.add('Cliente de Muestra')
    expect(()=>guard.check('Cabecera CLIENTE DE\nMUESTRA',[])).toThrow()
    expect(()=>guard.check('persona@example.invalid',[])).toThrow()
  })
  it('restaura en una pasada y reserva tokens escritos en el documento',()=>{
    const src='Nombre [PERSONA_1]'
    const e=new CaseEngine([block('p',src)])
    e.decide(e.mark('p',0,src.length),{action:'replace'})
    e.approve()
    expect(e.restore('[PERSONA_2] [PERSONA_1] [PERSONA_20]')).toEqual({text:src+' [PERSONA_1] [PERSONA_20]',unknown:['[PERSONA_1]','[PERSONA_20]']})
  })
  it('revisa un grupo manual solapado antes de regenerar la representación',()=>{
    const e=new CaseEngine([block('p','Equipo Mar local')],[{category:'PERSONA',aliases:['Mar']}])
    const old=e.findings[0].id
    e.decide(old,{action:'keep'})
    const updated=e.mark('p',0,10,'CLIENTE')
    expect(e.pending).toBe(1)
    expect(()=>e.approve()).toThrow()
    expect(()=>e.decide(old,{action:'keep'})).toThrow()
    e.decide(updated,{action:'replace'})
    e.approve()
    expect(e.export(selection('p'))).toBe('[CLIENTE_1] local')
  })
})

describe('selección de tabla',()=>{
  const cell=(row:number,col:number,text:string,more:Partial<Block>={}):Block=>block(row+','+col,text,{row,col,sheet:'Hoja',kind:'cell',...more})
  const range: Selection={kind:'table',sheet:'Hoja',firstRow:2,lastRow:4,firstCol:2,lastCol:4}
  it('conserva columnas, vacíos y caracteres arbitrarios dentro de una celda',()=>{
    const e=new CaseEngine([cell(2,2,'00123'),cell(2,3,'0'),cell(4,2,'a\nb\t|'),cell(4,3,'0,40'),cell(4,4,'valor no disponible'),cell(9,1,'Privado')])
    e.approve()
    const out=e.export(range)
    expect(out).toBe('[["00123","0",""],["","",""],["a\\nb\\t|","0,40","valor no disponible"]]')
    expect(JSON.parse(out)[2][0]).toBe('a\nb\t|')
    expect(()=>e.export({...range,lastRow:1_000_000})).toThrow()
  })
  it('respeta filas y columnas ocultas, la hoja oculta y partes de revisión',()=>{
    const meta=block('hoja','Hoja',{kind:'sheet',sheet:'Hoja',reviewOnly:true,hiddenRows:[[3,3]],hiddenCols:[[3,3]]})
    const blocks=[meta,cell(2,2,'A'),cell(2,3,'oculta'),cell(3,2,'oculta'),cell(4,4,'B'),block('formula','FORMULA',{reviewOnly:true})]
    const e=new CaseEngine(blocks); e.approve()
    expect(e.export(range)).toBe('[["A",""],["","B"]]')
    expect(e.export({...range,includeHidden:true})).toContain('oculta')
    expect(()=>e.export(selection('formula'))).toThrow()
    const hidden=new CaseEngine([{...meta,hidden:true},...blocks.slice(1)]); hidden.approve()
    expect(()=>hidden.export(range)).toThrow()
    expect(hidden.export({...range,includeHidden:true})).toContain('oculta')
  })
  it('conserva las relaciones, la magnitud y el motivo de una discrepancia tras la revisión simulada',()=>{
    const out = new Collection()
    readText(readFileSync('recursos/ejemplo/conciliacion.tsv','utf8'),out)
    const engine = new CaseEngine(out.blocks)
    for (const f of engine.findings) engine.decide(f.id, f.category==='CLIENTE'
      ? {action:'replace',entity:'confirmada'} : {action:'suppress'})
    engine.approve()
    const serialized=engine.export({kind:'table',sheet:'Tabla',firstRow:1,lastRow:3,firstCol:1,lastCol:4})
    const reference=readFileSync('recursos/ejemplo/seleccion-esperada.txt','utf8').trimEnd()
    expect(serialized===reference).toBe(true)
    const [,billed,recorded] = JSON.parse(serialized) as string[][]
    expect(billed[0]===recorded[0] && billed[0]==='[CLIENTE_1]').toBe(true)
    expect(Number(billed[2])-Number(recorded[2])).toBe(200)
    expect(billed[3].includes('ajuste de 200') && recorded[3].includes('pendiente de registrar')).toBe(true)
    expect(serialized.includes('Ficticio') || serialized.includes('@')).toBe(false)
  })
})

describe('validadores y alcance lingüístico',()=>{
  it('distingue controles matemáticos de valores plausibles bajo encabezado',()=>{
    const e=new CaseEngine([block('dni','12345678Z'),block('nie','X1234567L'),block('error','12345678A',{context:'DNI'}),block('iban','ES91 2100 0418 4502 0005 1332'),block('tel','+34 612 345 678')])
    const categories=e.findings.map(f=>f.category)
    expect(categories).toEqual(['DNI','NIE','DNI','IBAN','TELEFONO'])
    expect(e.findings[0].signals[0].evidence).toContain('verificada')
    expect(e.findings[2].signals[0].evidence).toContain('incorrecto')
  })
  it('conserva evidencias por columna y señales de diccionario',()=>{
    const e=new CaseEngine([block('a','Tallers Lluna',{context:'organització'}),block('b','Cobalt',{context:'Project'}),block('c','Cas 09',{context:'ID interno'})],[{category:'CLIENTE',aliases:['Tallers Lluna']}])
    expect(e.findings.map(f=>f.category)).toEqual(['CLIENTE','PROYECTO','ID_INTERNO'])
    expect(e.findings[0].signals).toHaveLength(2)
  })
})
