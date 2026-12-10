import { useEffect, useMemo, useRef, useState } from "react";
import { IconArrowLeft, IconArrowRight, TokenizedText } from "./Icons";

export function OutputPreview({
  text,
  table,
  allOmitted = false,
}: {
  text: string;
  table: boolean;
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
  if (!rows) return <pre>{text}</pre>;
  const ncols = rows[0]?.length ?? 0;
  const visible = rows.slice(row, row + 10);
  const dataCount = Math.max(0, rows.length - 1);
  return (
    <>
      <p className="tabular">
        {rows.length > 1
          ? `La copia incluye 1 fila de cabecera y ${dataCount} ${dataCount === 1 ? "fila" : "filas"} de datos · ${ncols} columnas (${rows.length} filas en total).`
          : `La copia incluye ${rows.length} fila y ${ncols} columnas.`}
      </p>
      {allOmitted || rows.every((r) => r.every((v) => !v)) ? (
        <p className="notice">
          {allOmitted
            ? "Elegiste vaciar los valores de todas las columnas de esta hoja."
            : "Todas las celdas de esta selección están vacías."}{" "}
          Puedes volver a revisión para conservar un valor o sustituirlo por una
          etiqueta.
        </p>
      ) : null}
      {(rows.length > 10 || ncols > 8) && (
        <div className="preview-pages" aria-label="Recorrer la copia">
          {rows.length > 10 && (
            <div>
              <button
                type="button"
                className="btn-sm"
                disabled={row === 0}
                onClick={() => setRow(row - 10)}
                aria-label="Ver filas anteriores"
              >
                <IconArrowLeft size={14} />
              </button>
              <span aria-live="polite">
                Filas {row + 1}–{Math.min(row + 10, rows.length)} de{" "}
                {rows.length}
              </span>
              <button
                type="button"
                className="btn-sm"
                disabled={row + 10 >= rows.length}
                onClick={() => setRow(row + 10)}
                aria-label="Ver filas siguientes"
              >
                <IconArrowRight size={14} />
              </button>
            </div>
          )}
          {ncols > 8 && (
            <div>
              <button
                type="button"
                className="btn-sm"
                disabled={col === 0}
                onClick={() => setCol(col - 8)}
                aria-label="Ver columnas anteriores"
              >
                <IconArrowLeft size={14} />
              </button>
              <span aria-live="polite">
                Columnas {col + 1}–{Math.min(col + 8, ncols)} de {ncols}
              </span>
              <button
                type="button"
                className="btn-sm"
                disabled={col + 8 >= ncols}
                onClick={() => setCol(col + 8)}
                aria-label="Ver columnas siguientes"
              >
                <IconArrowRight size={14} />
              </button>
            </div>
          )}
        </div>
      )}
      {wide && (
        <p className="scroll-hint">
          Desplaza la tabla hacia la derecha para ver más columnas.
        </p>
      )}
      <div
        className={"scroll output-table " + (wide ? "is-wide" : "")}
        ref={container}
        tabIndex={wide ? 0 : undefined}
        role="region"
        aria-label="Recorrer la tabla preparada"
      >
        <table aria-label="Tabla preparada para copiar">
          <tbody>
            {visible.map((cells, i) => {
              const isHeader = row === 0 && i === 0 && rows.length > 1;
              return (
                <tr key={i}>
                  {cells.slice(col, col + 8).map((v, j) =>
                    isHeader ? (
                      <th key={j} scope="col">
                        {v ? (
                          <TokenizedText text={v} />
                        ) : (
                          <span className="empty-cell">Vacía</span>
                        )}
                      </th>
                    ) : (
                      <td key={j}>
                        {v ? (
                          <TokenizedText text={v} />
                        ) : (
                          <span className="empty-cell">Vacía</span>
                        )}
                      </td>
                    ),
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <details className="disclosure-card">
        <summary>Texto exacto que se copiará</summary>
        <pre>{text}</pre>
      </details>
    </>
  );
}
