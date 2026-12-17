# Manual de uso

Pliego prepara una copia de tu documento sin los datos confidenciales detectados para que puedas enviarla a una IA. Cuando la IA responde, recupera los datos reales.

## 1. Cargar el documento

En la pantalla de entrada puedes arrastrar uno o varios archivos, o pegar texto. Cada archivo puede ocupar hasta 25 MiB.

| Tipo | Extensiones |
|---|---|
| Hojas de cálculo | `.xlsx`, `.xlsm`, `.csv`, `.tsv` |
| Documentos | `.docx`, `.pptx`, `.pdf`, `.txt`, `.md`, `.json` |
| Correo | `.eml` |
| Imágenes, con OCR | `.png`, `.jpg`, `.jpeg`, `.webp` |

Los archivos cifrados y los formatos antiguos (`.xls`, `.doc`, `.ppt`) se rechazan. Guarda antes una copia sin cifrar en un formato actual.

Si cargas varios archivos juntos forman un expediente: comparten etiquetas y se descargan en un solo `.zip`.

### Nivel de ofuscación

| | Micro | Medio (recomendado) | Macro |
|---|---|---|---|
| Detección | Reglas exactas | Reglas y nombres en español | Reglas, nombres y modelo BETO local |
| OCR | No | Sí | Sí |
| Importes | Se conservan | Se escalan | Se escalan |
| Fechas | Se conservan | Se conservan | Solo el año |
| Nombres repetidos | Etiquetas independientes | Misma etiqueta | Misma etiqueta |

Las credenciales (contraseñas, claves de API, tokens) se eliminan siempre y **no se pueden recuperar**.

### Diccionario del caso

Úsalo para nombres que el detector no puede conocer, como clientes o proyectos internos. Escribe una entidad por línea:

```text
CLIENTE|Acme Servicios|Acme|ASSL
PROYECTO|Proyecto Faro|Faro
```

## 2. Elegir el flujo

**Modo rápido en 1 clic.** Aplica el nivel elegido y descarga el resultado sin pasar por la revisión. Es cómodo, pero nadie ha leído el texto: revisa la copia antes de enviarla.

**Modo guiado.** Muestra cada columna o párrafo antes de generar la copia. En las tablas puedes elegir para cada columna:

| Acción | Resultado |
|---|---|
| Conservar | Deja el valor, salvo los patrones confidenciales detectados dentro de él |
| Etiquetar | Sustituye por una etiqueta como `[CLIENTE_1]` |
| Vincular | Igual que etiquetar, y los nombres idénticos comparten etiqueta |
| Escalar | Multiplica por un factor secreto y mantiene las proporciones |
| Generalizar | Deja el año de una fecha o una franja de importe. No es reversible |
| Ocultar o vaciar | Elimina el valor. No es reversible |

En texto libre puedes seleccionar cualquier fragmento para ocultarlo o etiquetar todas sus apariciones.

## 3. Descargar el resultado

- **Documento completo:** conserva el formato original. Un `.xlsm` se descarga como `.xlsx` sin macros.
- **Selección:** copia o descarga un rango (por ejemplo `B2:D4`) en texto, CSV, Excel o PDF.

Si aparece un bloqueo, Pliego ha encontrado en la copia un dato marcado para ocultar. El aviso indica dónde está. Vuelve a revisión y corrígelo.

## 4. Guardar el mapa

El mapa relaciona cada etiqueta con su dato real. **Sin él no podrás restaurar la respuesta después de cerrar el caso.**

1. Pulsa **Guardar mapa de esta selección**.
2. Elige una contraseña de al menos 10 caracteres. No se puede recuperar si la olvidas.
3. Elige cuándo caduca: 1, 3 o 7 días, o nunca. Por defecto son 7 días.
4. Si lo necesitas en otro equipo o después de que caduque, descarga la copia `.pliegomap`.

La referencia del mapa se guarda sin cifrar. No escribas en ella datos confidenciales.

## 5. Restaurar la respuesta

Con el caso abierto, usa **Restaurar respuesta**. Si lo cerraste, entra en **Restaurar desde IA**, elige o importa el mapa y escribe la contraseña.

Puedes pegar el texto del chat o subir el archivo que devolvió la IA: `.xlsx`, `.xlsm`, `.docx`, `.pptx`, `.pdf`, `.csv`, `.tsv`, `.txt`, `.md` o `.json`.

Comprueba dos cosas en el resultado:

- **Etiquetas desconocidas.** Son etiquetas que la IA inventó o modificó. Se dejan como están.
- **Cifras.** Un número nuevo calculado por la IA puede coincidir con uno del mapa y restaurarse por error. Puedes desactivar la restauración de números.

## Problemas frecuentes

| Mensaje o síntoma | Qué hacer |
|---|---|
| «No se pudo abrir el mapa» | Comprueba la contraseña y que has elegido el mapa correcto. Las versiones anteriores mostraban este error en mapas con importes escalados aunque la contraseña fuera correcta. Esos mapas se abren con la versión actual si no han caducado |
| «Este mapa temporal ha caducado» | Se ha borrado del navegador. Importa la copia `.pliegomap` si la descargaste |
| «No se pudo extraer texto de la imagen» | El OCR no reconoció texto. Prueba con más resolución |
| No encuentro un mapa guardado | Los mapas pertenecen al navegador y a la dirección web donde se guardaron |
| El OCR o BETO fallan en local | Ejecuta `npm run prepare:offline` y vuelve a compilar |
