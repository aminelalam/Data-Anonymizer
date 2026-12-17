import { useEffect, useMemo, useRef, useState } from "react";
import { IconArrowLeft, IconArrowRight, TokenizedText } from "./Icons";

const ROWS = 10;
const COLS = 8;

function Pager({
  label,
  what,
  offset,
  size,
  total,
  move,
}: {
  label: string;
  what: string;
  offset: number;
  size: number;
  total: number;
  move: (offset: number) => void;
}) {
  return (
    <div>
      <button
        type="button"
        className="small square"
        disabled={offset === 0}
        onClick={() => move(offset - size)}
        aria-label={`Ver ${what} anteriores`}
      >
        <IconArrowLeft size={15} />
      </button>
      <span aria-live="polite">
        {label} {offset + 1}–{Math.min(offset + size, total)} de {total}
      </span>
      <button
        type="button"
        className="small square"
        disabled={offset + size >= total}
        onClick={() => move(offset + size)}
        aria-label={`Ver ${what} siguientes`}
      >
        <IconArrowRight size={15} />
      </button>
    </div>
  );
}

export function OutputPreview({
  text,
  table,
  changedColumns,
  allOmitted = false,
}: {
  text: string;
  table: boolean;
  /** Columnas transformadas sin etiqueta (escaladas o en franjas), desde 0. */
  changedColumns?: Set<number>;
  allOmitted?: boolean;
}) {
  const rows = useMemo(
    () => (table ? (JSON.parse(text) as string[][]) : null),
    [text, table],
  );
  const [row, setRow] = useState(0),
    [col, setCol] = useState(0);
  const container = useRef<HTMLDivElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    const observer = new ResizeObserver(() =>
      setWide(el.scrollWidth > el.clientWidth),
    );
    observer.observe(el);
    observer.observe(el.querySelector("table")!);
    return () => observer.disconnect();
  }, [rows]);
  if (!rows)
    return (
      <pre>
        <TokenizedText text={text} />
      </pre>
    );
  const ncols = rows[0]?.length ?? 0;
  const dataCount = Math.max(0, rows.length - 1);

  function cell(v: string, index: number, header: boolean) {
    if (!v) return <span className="blank">Vacía</span>;
    if (!header && changedColumns?.has(index))
      return <span className="token">{v}</span>;
    return <TokenizedText text={v} />;
  }

  return (
    <>
      <p className="hint">
        {rows.length > 1
          ? `Cabecera y ${dataCount} ${dataCount === 1 ? "fila" : "filas"} de datos, ${ncols} ${ncols === 1 ? "columna" : "columnas"}.`
          : `${rows.length} fila, ${ncols} ${ncols === 1 ? "columna" : "columnas"}.`}{" "}
        En amarillo, las etiquetas y las columnas transformadas.
      </p>
      {allOmitted || rows.every((r) => r.every((v) => !v)) ? (
        <p className="notice">
          {allOmitted
            ? "Elegiste vaciar los valores de todas las columnas de esta hoja."
            : "Todas las celdas de esta selección están vacías."}{" "}
          Vuelve a revisión si quieres conservar algo.
        </p>
      ) : null}
      {(rows.length > ROWS || ncols > COLS) && (
        <div className="pager" role="group" aria-label="Recorrer la copia">
          {rows.length > ROWS && (
            <Pager
              label="Filas"
              what="filas"
              offset={row}
              size={ROWS}
              total={rows.length}
              move={setRow}
            />
          )}
          {ncols > COLS && (
            <Pager
              label="Columnas"
              what="columnas"
              offset={col}
              size={COLS}
              total={ncols}
              move={setCol}
            />
          )}
        </div>
      )}
      <div
        className={"scroll output-table" + (wide ? " is-wide" : "")}
        ref={container}
        tabIndex={wide ? 0 : undefined}
        role="region"
        aria-label="Recorrer la tabla preparada"
      >
        <table aria-label="Tabla preparada para copiar">
          <tbody>
            {rows.slice(row, row + ROWS).map((cells, i) => {
              const header = row === 0 && i === 0 && rows.length > 1;
              return (
                <tr key={i}>
                  {cells
                    .slice(col, col + COLS)
                    .map((v, j) =>
                      header ? (
                        <th key={j} scope="col">
                          {cell(v, col + j, true)}
                        </th>
                      ) : (
                        <td key={j}>{cell(v, col + j, false)}</td>
                      ),
                    )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {wide && (
        <p className="hint">Desplaza la tabla de lado para ver más columnas.</p>
      )}
      <details className="fold">
        <summary>Texto exacto que se copiará</summary>
        <div className="fold-body">
          <pre>{text}</pre>
        </div>
      </details>
    </>
  );
}
