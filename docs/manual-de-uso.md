# Manual de uso

Pliego prepara una copia de tu documento sin los datos confidenciales detectados para que puedas enviarla a una IA. Cuando la IA responde, recupera los datos reales.

## 1. Cargar el documento

En **Ocultar datos** puedes arrastrar uno o varios archivos, o usar **Pegar texto**. Cada archivo puede ocupar hasta 25 MB.

| Tipo | Extensiones |
|---|---|
| Hojas de cálculo | `.xlsx`, `.xlsm`, `.csv`, `.tsv` |
| Documentos | `.docx`, `.pptx`, `.pdf`, `.txt`, `.md`, `.json` |
| Correo | `.eml` |
| Imágenes, con OCR | `.png`, `.jpg`, `.jpeg`, `.webp` |

Los archivos cifrados y los formatos antiguos (`.xls`, `.doc`, `.ppt`) se rechazan. Guarda antes una copia sin cifrar en un formato actual.

Si cargas varios archivos juntos forman un expediente: comparten etiquetas y se descargan en un solo `.zip`.

### Revisar o ir directo

- **Sí, revisar primero** (recomendado): ves qué se oculta y lo cambias antes de descargar.
- **No, ir directo:** eliges cuánto ocultar y la copia se descarga al momento. Nadie ha leído el texto: revísalo antes de enviarlo.

### Cuánto ocultar

| | Lo justo | Equilibrado | Máximo |
|---|---|---|---|
| Detección | Reglas exactas | Reglas y nombres en español | Reglas, nombres y modelo BETO local |
| OCR | No | Sí | Sí |
| Importes | Se conservan | Se escalan | Se escalan |
| Fechas | Se conservan | Se conservan | Solo el año |
| Nombres repetidos | Etiquetas independientes | Misma etiqueta | Misma etiqueta |

En la revisión de tablas, los mismos tres niveles están en **Cambiar todas a la vez**. Ahí deciden qué se hace con cada columna; no repiten la detección ni el OCR. La documentación técnica los llama Micro, Medio y Macro.

Las credenciales (contraseñas, claves de API, tokens) se eliminan siempre y **no se pueden recuperar**.

### Más opciones

**Nombres que siempre hay que ocultar.** Para nombres que el detector no puede conocer, como clientes o proyectos internos. Escribe uno por línea. Si quieres, indica el tipo y los alias:

```text
Nébula Labs
CLIENTE|Acme Servicios|Acme|ASSL
PROYECTO|Proyecto Faro|Faro
```

También puedes elegir cómo se buscan los nombres, activar la lectura de imágenes y preparar los recursos para trabajar sin conexión.

## 2. Revisar

Lo que aparece en amarillo son etiquetas y columnas transformadas. En las tablas hay una fila por columna, con el dato real, lo que verá la IA y qué hacer:

| Acción | Resultado |
|---|---|
| Dejar, salvo datos sensibles | Deja el valor, salvo los patrones confidenciales detectados dentro de él |
| Cambiar por etiqueta | Sustituye por una etiqueta como `[CLIENTE_1]` |
| Una etiqueta por nombre | Igual que la anterior, y los nombres idénticos comparten etiqueta |
| Cambiar cifras en proporción | Multiplica por un factor secreto y mantiene las proporciones |
| Solo el año, o una franja de importe | Pierde el detalle. No es reversible |
| Vaciar las celdas | Elimina el valor. No es reversible |
| Dejar exactamente como está | Copia todo, incluidos los datos sensibles que contenga |

En texto libre, pulsa **Ocultar las coincidencias** y lee lo que queda. Si falta algo, selecciónalo en el original para ocultarlo o etiquetar todas sus apariciones.

**Revisar celda por celda** (o **Revisión detallada**) permite decidir dato a dato, buscar en todo el expediente y filtrar lo pendiente.

## 3. Descargar el resultado

- **Documento completo:** conserva el formato original. Un `.xlsm` se descarga como `.xlsx` sin macros.
- **Selección:** copia o descarga un rango (por ejemplo `B2:D4`) en texto, CSV, Excel o PDF.

Si aparece un bloqueo, Pliego ha encontrado en la copia un dato marcado para ocultar. El aviso indica dónde está. Vuelve a revisión y corrígelo.

## 4. Guardar el mapa

El mapa relaciona cada etiqueta con su dato real. **Sin él no podrás restaurar la respuesta después de cerrar el caso.**

1. Pulsa **Guardar el mapa**.
2. Elige una contraseña de al menos 10 caracteres. No se puede recuperar si la olvidas.
3. Elige cuándo caduca: 1, 3 o 7 días, o nunca. Por defecto son 7 días.
4. Si lo necesitas en otro equipo o después de que caduque, descarga la copia `.pliegomap`.

El nombre del mapa se guarda sin cifrar. No escribas en ella datos confidenciales.

## 5. Restaurar la respuesta

Con el caso abierto, usa **Restaurar respuesta**. Si lo cerraste, entra en **Restaurar datos**, en la cabecera, elige o importa el mapa y escribe la contraseña.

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
