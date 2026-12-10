import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { CaseEngine } from '../../src/core'

interface Sample { document: string; split: string; family: string; language:string; mentions:[number,number,string][] }
const root = 'tests/fixtures'

it('evalúa la base real sobre las familias TXT reservadas, sin diccionario del cliente',()=>{
  const all:Sample[]=JSON.parse(readFileSync(join(root,'oraculos/anotaciones-txt.json'),'utf8'))
  const samples=all.filter(s=>s.split==='evaluacion')
  const training=new Set(all.filter(s=>s.split==='desarrollo').map(s=>s.family))
  expect(samples.length).toBeGreaterThan(0)
  expect(samples.some(s=>training.has(s.family))).toBe(false)
  const base=[]
  for(const s of samples) {
    const text=readFileSync(join(root,'documentos',s.document),'utf8')
    const begin=performance.now()
    const engine=new CaseEngine([{id:'text',kind:'text',location:'1',text}])
    const elapsed=performance.now()-begin
    const spans=engine.findings.map(f=>[f.start,f.end,f.category])
    expect(spans.every(([a,b])=>typeof a==='number' && typeof b==='number' && a>=0 && a<b && b<=text.length)).toBe(true)
    base.push({spans,ms:elapsed})
  }
  // Explicit evaluation mode writes only coordinates, categories and timings to the chosen path.
  if (process.env.OFUSCADOR_EVAL_BASE) writeFileSync(process.env.OFUSCADOR_EVAL_BASE,JSON.stringify(base))
})
