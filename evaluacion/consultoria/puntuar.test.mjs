import assert from 'node:assert/strict'
import test from 'node:test'
import {canAnswer,countLeaks} from './puntuar.mjs'

test('un literal repetido cuenta una vez y se busca incluso en cabeceras con acentos combinados', () => {
  const rows = [['Importe', 'CUSTO\u0301DIA'], ['22', 'custódia'], ['22', 'otro']]
  assert.equal(countLeaks(rows, ['custódia', '22', 'ausente']), 2)
})

test('no confunde un identificador desvinculado con el grupo ganador', () => {
  const rubric = {tipo:'sumaPorSistema',campos:['Sistema','Horas'],totales:[10,7],diferencia:3,filasGanadoras:[1,3]}
  const rows = [['Sistema','Horas'],['[X_1]','4'],['[X_2]','7'],['[X_1]','6']]
  assert.equal(canAnswer(rows,rubric),true)
  rows[3][0] = '[X_3]'
  assert.equal(canAnswer(rows,rubric),false)
})

test('distingue dos lecturas de una sola referencia y exige estados interpretables', () => {
  const rubric = {tipo:'referenciasAbiertas',campos:['Ref.','Estat'],estados:['Obert','Tancat'],referencias:1,lecturas:2}
  const rows = [['Ref.','Estat'],['[X_1]','Obert'],['[X_2]','Tancat'],['[X_1]','Obert']]
  assert.equal(canAnswer(rows,rubric),true)
  rows[1][1] = ''
  assert.equal(canAnswer(rows,rubric),false)
})

test('una tabla vaciada o con cabecera perdida no resuelve el total solicitado', () => {
  const rubric = {tipo:'sumaHoras',campos:['Horas'],horas:8}
  assert.equal(canAnswer([['Horas'],['3'],['5']],rubric),true)
  assert.equal(canAnswer([['Horas'],[''],['']],rubric),false)
  assert.equal(canAnswer([[''],['3'],['5']],rubric),false)
})
