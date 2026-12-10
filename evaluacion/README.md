# Evaluación local del detector

**Se entrega el modo determinista.** En seis familias reservadas, las dos configuraciones dejaron datos identificativos en los 18 documentos de texto libre al simular la sustitución de todas las propuestas. Los 18 contienen personas, clientes y correos. Los otros seis grupos de familias del generador se reservaron para desarrollo. Ningún documento de cliente intervino en la medición.

| Medición sobre los 18 TXT | Reglas sin diccionario del caso | Reglas más NER cuantizado |
|---|---:|---:|
| Correos con categoría e intervalo exactos | 432 de 432 | 432 de 432 |
| Personas con categoría e intervalo exactos | 0 de 432 | 0 de 432 |
| Clientes con categoría e intervalo exactos | 0 de 432 | 2 de 432 |
| Propuestas de cliente con categoría o límites incorrectos | 0 | 71 |
| Documentos con al menos parte de una mención crítica expuesta | 18 de 18 | 18 de 18 |
| Intervalos propuestos que abarcan menciones distintas | 0 | 0 |

Para los clientes, el candidato acertó dos menciones en catalán. Su precisión fue 2/25 y su recall 2/144. En castellano propuso 25 intervalos de cliente y en inglés 23, todos sin coincidencia exacta. El detalle por idioma contiene TP, FP, FN, precisión y recall. Un valor nulo significa que la muestra carece del denominador necesario. [Resultados de la ejecución](resultado.json)

El modelo añadió 178.495.423 bytes de pesos y requirió en este equipo 641 ms para cargar el runtime y los recursos locales. La primera inferencia duró 232,6 ms. La mediana de las 17 siguientes fue 224,8 ms por documento con 24 líneas, en CPU con dos hilos. La mediana del motor determinista fue 0,17 ms en una ejecución de Node para estos TXT. Son entornos de ejecución distintos. La prueba se hizo con ONNX Runtime nativo, sin preparar un runtime WASM para el navegador. Los escasos aciertos adicionales y las 71 propuestas adicionales de cliente que requerirían corrección motivan dejar el NER fuera del despliegue. El archivo JSON registra el entorno y los tiempos de esa pasada.

## Qué se midió

- Se ejecutó el mismo `CaseEngine` que usa el worker sobre el texto completo. Se dejó vacío el diccionario de cliente para medir el caso de texto libre sin conocimiento previo. La anotación no se usa para proponer hallazgos. La regla contextual de columna solo aplica a entradas tabulares.
- El candidato es una cuantización ONNX de **Davlan/bert-base-multilingual-cased-ner-hrl** publicada por Xenova. La ficha del modelo base declara AFL-3.0 y diez idiomas de entrenamiento, entre ellos español e inglés. Catalán se evaluó por separado. El script fija revisión y SHA-256 de los tres artefactos utilizados. Los pesos se mantienen fuera del proyecto y de la distribución. [Ficha del autor](https://huggingface.co/Davlan/bert-base-multilingual-cased-ner-hrl) · [Conversión utilizada](https://huggingface.co/Xenova/bert-base-multilingual-cased-ner-hrl/tree/263e82c06569c8c2ac46238a7ae5107598934234)
- Cada línea se tokenizó completa. Se conservaron los offsets originales y se agruparon secuencias BIO en intervalos UTF-16. Se combinó por prioridad de la propuesta determinista ante solapamiento. Para estas plantillas, que identifican a cada organización como cliente, ORG se compara con CLIENTE. La prueba no atribuye ese papel a cualquier organización de un documento arbitrario.
- Los tres tipos anotados se consideran críticos. Una mención cuenta como acierto si su categoría y sus dos extremos coinciden. La prueba de exposición calcula si alguna posición de cualquier mención seguiría visible en la salida completa al reemplazar todos los intervalos propuestos. El comportamiento real del producto incluye una revisión obligatoria. La prueba de fusión mide propuestas que cruzan dos menciones. El motor asigna identidades distintas hasta que el usuario confirme los vínculos.
- Las cifras proceden de 1.296 menciones sintéticas en textos de plantilla con nombres inventados que incorporan números. El formato y los límites anotados penalizan identificaciones parciales. La identidad de las personas y organizaciones ficticias se repite entre variantes de cada familia, que permanecen juntas en su partición. La muestra comparte estructuras entre idiomas. Quedan sin estimación poblacional los documentos reales, otros estilos, lenguas mixtas, categorías sin ejemplos y rendimientos de personas revisoras. Se ejecutaron **cero revisiones humanas**. Las pruebas de utilidad guiadas y las correcciones programadas se contabilizan como automatizadas.

## Reproducir la medición

Ejecutar desde la raíz del proyecto con PowerShell, Node y Python. Los requisitos Python pertenecen al entorno de evaluación. Los comandos de preparación descargan únicamente paquetes de desarrollo y pesos públicos. Las predicciones y documentos se procesan localmente.

```powershell
npm ci
python -m venv .venv-eval
$py = '.\.venv-eval\Scripts\python.exe'
& $py -m pip install -r evaluacion/requisitos.txt
$modelo = Join-Path $env:TEMP 'ofuscador-ner-model'
& $py evaluacion/evaluar.py --modelo $modelo --descargar
$env:OFUSCADOR_EVAL_BASE = Join-Path $env:TEMP 'ofuscador-base.json'
npm test -- tests/core/evaluation.test.ts
& $py evaluacion/evaluar.py --modelo $modelo --base $env:OFUSCADOR_EVAL_BASE --informe (Join-Path $env:TEMP 'ofuscador-resultado.json')
Remove-Item Env:OFUSCADOR_EVAL_BASE
```

La última invocación de Python vuelve a verificar las huellas y solo lee archivos locales. El informe contiene métricas agregadas. La referencia intermedia en TEMP contiene coordenadas y categorías de las muestras sintéticas.
