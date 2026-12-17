# Diseño de la interfaz

## La idea

Pliego tapa datos en un documento y después los destapa. La interfaz usa dos colores de papelería, cada uno con un solo significado:

- **Azul bolígrafo:** lo que puedes pulsar.
- **Amarillo rotulador:** lo que Pliego ha cambiado en tu documento.

El amarillo no se usa para avisos, adornos ni botones. Si aparece en otro sitio, deja de significar algo.

## Decisiones de uso

1. **Dos tareas, dos entradas.** «Ocultar datos» y «Restaurar datos» están siempre en la cabecera. Restaurar es la mitad del producto, no una opción secundaria.
2. **Una acción principal por tarjeta o paso.** Es el único botón relleno. Los formatos de descarga menos usados son enlaces.
3. **Revisar es lo predeterminado.** El modo directo existe, pero hay que elegirlo, y avisa de que nadie ha leído la copia.
4. **Lo técnico va en «Más opciones».** Se describe por lo que hace: «Búsqueda a fondo, con IA en tu equipo», no «BETO ONNX int8».
5. **Una fila por columna.** El dato real, lo que verá la IA y la decisión se leen de izquierda a derecha. La explicación aparece al cambiar la propuesta; para lectores de pantalla está siempre.
6. **El mapa se guarda junto a la descarga.** Sin él no se puede restaurar, así que no puede quedar al final de la página.
7. **La acción para seguir no se pierde de vista.** En la revisión, la barra inferior queda fija.

## Vocabulario

Se usa la misma palabra en los botones, los avisos y el manual.

| Se dice | No se dice |
|---|---|
| ocultar | anonimizar, transformar, redactar |
| etiqueta | token, placeholder |
| mapa | clave, bóveda, equivalencias cifradas |
| restaurar | revertir, descifrar |
| lo que verá la IA | salida, ejemplo de copia |

## Color

| Variable | Valor | Uso |
|---|---|---|
| `--bg` | `#f3f5f9` | Fondo de la página |
| `--surface` | `#ffffff` | Tarjetas y campos |
| `--sunken` | `#f7f8fb` | Cabeceras de tabla y texto original |
| `--line` / `--line-strong` | `#dce1ea` / `#98a2b5` | Separadores / bordes de controles |
| `--ink` / `--ink-2` | `#182033` / `#4b566b` | Texto principal / secundario |
| `--pen` / `--pen-dark` | `#2a3f9d` / `#1d2e7a` | Acciones, foco y paso actual |
| `--pen-soft` | `#e9edfb` | Al pasar por encima y confirmaciones |
| `--marker` | `#ffe25c` | Datos cambiados |
| `--alert-ink` / `--alert-bg` | `#8a3a10` / `#fff1e8` | Avisos y bloqueos |
| `--danger` | `#a12622` | Borrar mapas |

## Tipografía

Geist para todo y Geist Mono para etiquetas, rangos y cifras transformadas. Van incluidas en el paquete.

El título usa entre 1,75 y 2,5 rem según el ancho. Los campos suben a 16 px en móvil para que iOS no amplíe la página.

## Movimiento

Solo hay una animación decorativa: el rotulador que cubre los datos del ejemplo al abrir la página. Se desactiva con `prefers-reduced-motion`.

## Restricciones

- La CSP prohíbe estilos en línea, scripts en línea y recursos externos. Todo el estilo está en `src/style.css`.
- Cada campo tiene una etiqueta visible o un nombre accesible. Las pruebas de extremo a extremo los usan: si cambias un texto, actualiza `tests/e2e/`.
- No debe haber desplazamiento horizontal a 390 px. Las tablas anchas se desplazan dentro de su marco.
