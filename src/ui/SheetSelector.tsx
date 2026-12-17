import { useState } from "react";
import { initialRange, type SheetArea } from "../core/sheet-area";

export function letters(n: number) {
  let s = "";
  while (n > 0) {
    n--;
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26);
  }
  return s;
}

interface Props {
  rows: number;
  cols: number;
  range: string;
  area?: SheetArea;
  onSelect: (range: string) => void;
  read: (r: number, c: number) => Promise<string[][]>;
}

export function SheetSelector({
  rows,
  cols,
  range,
  area,
  onSelect,
  read,
}: Props) {
  const [top, setTop] = useState(1),
    [left, setLeft] = useState(1),
    [view, show] = useState<string[][]>([]),
    [anchor, setAnchor] = useState<[number, number]>(),
    [error, err] = useState("");
  async function load(r: number, c: number) {
    try {
      const cells = await read(r, c);
      setTop(r);
      setLeft(c);
      show(cells);
      err("");
    } catch {
      err("Esta ventana contiene celdas que necesitan revisión.");
    }
  }
  function select(row: number, col: number, extend: boolean) {
    const [r, c] = extend && anchor ? anchor : [row, col];
    if (!extend) setAnchor([row, col]);
    const a = letters(Math.min(c, col)) + Math.min(r, row),
      b = letters(Math.max(c, col)) + Math.max(r, row);
    onSelect(a === b ? a : a + ":" + b);
  }
  const full = area && initialRange(area);
  return (
    <div className="sheet-selector">
      <div className="row start">
        <button
          type="button"
          className="small"
          disabled={!full || full.limited}
          onClick={() => full && onSelect(full.range)}
        >
          Seleccionar tabla completa
        </button>
        {full?.limited && (
          <small>
            La tabla supera 100.000 celdas. Elige un rango más pequeño.
          </small>
        )}
        <button
          type="button"
          className="small"
          onClick={() => {
            const start = /^([A-Z]+)([1-9]\d*)/i.exec(range.trim());
            const column =
              start &&
              [...start[1].toUpperCase()].reduce(
                (n, c) => n * 26 + c.charCodeAt(0) - 64,
                0,
              );
            if (
              !start ||
              !column ||
              column > cols ||
              Number(start[2]) > rows
            ) {
              err("El comienzo del rango queda fuera de la hoja.");
              return;
            }
            void load(Number(start[2]), column);
          }}
        >
          Mostrar celdas revisadas
        </button>
      </div>
      {error && (
        <p role="alert" className="status bad">
          {error}
        </p>
      )}
      {view.length > 0 && (
        <>
          <p className="hint">
            Pulsa la primera celda y, con Mayús apretada, la última.
          </p>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Fila</th>
                  {Array.from({ length: view[0].length }, (_, c) => (
                    <th key={c}>{letters(left + c)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {view.map((row, i) => (
                  <tr key={i}>
                    <th>{top + i}</th>
                    {row.map((text, c) => (
                      <td key={c}>
                        <button
                          type="button"
                          aria-label={
                            letters(left + c) + (top + i) + " " + text
                          }
                          onClick={(e) => select(top + i, left + c, e.shiftKey)}
                          onKeyDown={(e) => {
                            if (
                              e.shiftKey &&
                              (e.key === "Enter" || e.key === " ")
                            ) {
                              e.preventDefault();
                              select(top + i, left + c, true);
                            }
                          }}
                        >
                          {text || "·"}
                        </button>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="row start">
            <button
              type="button"
              className="small"
              disabled={top <= 1}
              onClick={() => load(Math.max(1, top - 8), left)}
            >
              Filas anteriores
            </button>
            <button
              type="button"
              className="small"
              disabled={top + 8 > rows}
              onClick={() => load(top + 8, left)}
            >
              Más filas
            </button>
            <button
              type="button"
              className="small"
              disabled={left <= 1}
              onClick={() => load(top, Math.max(1, left - 6))}
            >
              Columnas anteriores
            </button>
            <button
              type="button"
              className="small"
              disabled={left + 6 > cols}
              onClick={() => load(top, left + 6)}
            >
              Más columnas
            </button>
          </div>
        </>
      )}
    </div>
  );
}
