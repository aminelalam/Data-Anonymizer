import assert from 'node:assert/strict'

const normalized = value => value.normalize('NFC').toLocaleLowerCase('es')

export function countLeaks(rows, critical) {
  return critical.filter(literal => rows.some(row => row.some(cell =>
    normalized(cell).includes(normalized(literal))))).length
}

// El evaluador recibe la tabla exportada, la pregunta y la solución prevista.
// Las columnas deben seguir siendo identificables sin acceso a las originales.
export function canAnswer(rows, task) {
  const [header, ...data] = rows
  const indices = task.campos.map(field => header.indexOf(field))
  if (!data.length || indices.includes(-1)) return false
  const records = data.map(row => indices.map(index => row[index]))
  if (records.some(row => row.some(value => !value))) return false
  const numeric = str => /^\d+(?:[.,]\d+)?$/.test(str) ? Number(str.replace(',', '.')) : NaN
  if (task.tipo === 'sumaHoras') {
    return records.reduce((sum, [hours]) => sum + numeric(hours), 0) === task.horas
  }
  if (task.tipo === 'referenciasAbiertas') {
    if (!records.every(([,status]) => task.estados.includes(status))) return false
    const open = records.filter(([,status]) => status === task.estados[0])
    return open.length === task.lecturas && new Set(open.map(([id]) => id)).size === task.referencias
  }
  assert.equal(task.tipo, 'sumaPorSistema')
  const totals = new Map()
  for (const [id, hours] of records) {
    if (!/^\[[A-Z]+_\d+\]$/.test(id)) return false
    totals.set(id, (totals.get(id) ?? 0) + numeric(hours))
  }
  const ranking = [...totals].sort((a,b) => b[1] - a[1])
  if (ranking.length !== task.totales.length ||
      !ranking.every((entry, index) => entry[1] === task.totales[index])) return false
  const winningRows = records.flatMap(([id], index) => id === ranking[0][0] ? [index + 1] : [])
  return ranking[0][1] - ranking[1][1] === task.diferencia
    && JSON.stringify(winningRows) === JSON.stringify(task.filasGanadoras)
}
