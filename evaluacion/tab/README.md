# Pliego frente a Text Anonymization Benchmark

## Medición actual en 127 resoluciones de prueba

Se repitió la prueba con la compilación que permite guardar mapas cifrados y sustituir cifras. El ensayo usó el modo predeterminado sin equivalencias numéricas y reprodujo los recuentos publicados abajo. La restauración después de cerrar el caso se verifica aparte en Playwright. [Resultados de la compilación con mapas](mapas-test.json)

Al simular que la persona acepta suprimir todas las sugerencias, **16 de las 124 copias permitidas conservan algún identificador directo anotado**. En 15 queda algo más que el tratamiento profesional. En las 124 queda al menos un cuasiidentificador anotado. Una ocupación, una institución o un lugar pueden ayudar a reconocer a alguien al combinarse con el resto del texto. Esta prueba compara el texto exportado con las anotaciones. La posibilidad de reidentificar efectivamente a una persona requeriría un ensayo distinto. [Resultado actual](contexto-test.json) · [Versión de comparación](antes-contexto-test.json)

| Sobre los mismos 127 documentos | Versión anterior | Versión actual |
|---|---:|---:|
| Menciones directas cubiertas en toda su extensión | 3 / 407 | 359 / 407 |
| Menciones directas intactas | 180 | 20 |
| Menciones directas parciales, incluidas las que solo conservan el tratamiento | 224 | 28 |
| Menciones directas en las que queda únicamente el tratamiento | 219 | 25 |
| Personas anotadas como directas, cubiertas por completo | 0 / 251 | 216 / 251 |
| Referencias anotadas como directas, cubiertas por completo | 0 / 145 | 140 / 145 |
| Menciones cuasiidentificativas cubiertas por completo | 1.828 / 6.524 | 2.921 / 6.524 |
| Copias con alguna mención directa residual / copias permitidas | 103 / 103 | 16 / 124 |
| Documentos bloqueados por la comprobación final | 24 | 3 |
| Cobertura de menciones según el evaluador oficial | 38,75 % | 58,82 % |
| Precisión de menciones según el evaluador oficial | 94,06 % | 89,39 % |

Los conteos de menciones abarcan los 127 documentos, incluidos los bloqueados. Los conteos de copias usan exclusivamente el texto que el exportador permitió extraer. La prueba importó cada TXT íntegro en el worker de producción en Edge, sin diccionario, simuló la aprobación y cotejó la cadena exportada carácter por carácter. Las anotaciones se usaron únicamente al puntuar. El evaluador oficial aplica sus propias reglas de cobertura. [Métricas oficiales actuales](metricas-contexto.json) · [Métricas oficiales anteriores](metricas-excel.json)

### Causas comprobadas y cambios en el programa

1. **Un nombre omitido y un tratamiento visible tenían el mismo peso en el recuento estricto.** En la versión anterior, 219 menciones directas parciales ya tenían oculto todo el nombre. Al mismo tiempo quedaban intactas 180 menciones directas, incluidos los 145 códigos. Ahora se informa de ambos fallos y de cuántos llegan a una copia.
2. **En prosa faltaban las pistas que aporta una cabecera de Excel.** Se añadieron reglas de nombres presentados por un rol o tratamiento, iniciales consecutivas, apellidos con partículas y referencias de expediente en listas. También se proponen lugares presentados como residencia e instituciones con nombre y tipo reconocibles. Por ejemplo, en el texto ficticio «Applications (nos. 80125/19 and 80126/19)» ambos números requieren revisión. Una fracción aislada como «3/12 del total» puede conservar su utilidad.
3. **Una pista local solo protegía la primera aparición.** En el primer ensayo de desarrollo, el control de exportación bloqueó 63 documentos. En 60, el primer literal residual coincidía con una localidad que la propia aplicación había reconocido en otro pasaje. El motor ahora busca las grafías completas también antes y después de la pista, entre bloques del mismo documento. Cada aparición de un nombre conserva su propia decisión. La comprobación final sigue activa. En desarrollo quedaron 5 bloqueos y en prueba quedaron 3. [Desarrollo antes de los cambios](antes-contexto-dev.json) · [Ensayo intermedio](ensayo-contexto-dev.json) · [Desarrollo final](contexto-dev.json)

### Errores que persisten

- De las **48 menciones directas** incompletas en la prueba, en 25 solo queda «Dr». El motor permite conservar el tratamiento profesional. Las otras 23 se reparten en 10 menciones de persona, 6 de organización, 5 códigos y 2 fechas. Cuatro de esos cinco códigos contienen letras. En las diez personas hay cuatro nombres de varias palabras sin tratamiento, tres de una palabra, dos con iniciales y una con tratamiento. [Desglose de menciones directas](contexto-test.json)
- Las reglas cubren por completo 169/1.065 menciones de organización, 197/494 de lugar y 1/474 demográficas. En las categorías de cantidades y datos misceláneos cubren 1/287 y 0/411. Son menciones que al menos un anotador señaló para proteger a la persona objetivo. Ocultar indiscriminadamente cifras, puestos y localidades también puede inutilizar la consulta.
- El número de sugerencias pasó de 2.282 a 3.646. Las que quedan completamente fuera de los tramos anotados para proteger pasan de 36 a 204. Es un indicador del posible trabajo añadido. Se hicieron cero revisiones humanas. El ensayo empresarial separado conserva la respuesta esperada en seis tablas sintéticas, todas de familias ya conocidas. [Evaluación de utilidad](../consultoria/README.md)

### Ensayo con un modelo local de entidades

En los 127 documentos de **desarrollo** se probó spaCy en CPU con el modelo inglés `en_core_web_md` 3.7.1. Al añadir sus propuestas de persona, organización y lugar a las reglas, las directas cubiertas pasaron de 403/438 a 425/438 y las cuasiidentificativas de 3.074/6.647 a 4.091/6.647. Los documentos con una directa residual pasaron de 16 a 8. Añadió 3.591 propuestas con algún carácter nuevo, de las que 2.138 quedaron totalmente fuera de los tramos anotados para proteger. Se midió una unión de intervalos en Python. La aplicación sigue usando las reglas locales. Quedan por probar la selección de sugerencias, el coste de revisión, el runtime en navegador y el rendimiento en castellano y catalán. [Resultado del modelo en desarrollo](ner-dev.json)

Se usó la partición de desarrollo para decidir los cambios y se fijaron las reglas antes de repetir la prueba. La partición de prueba ya se había usado en versiones históricas. Una validación externa necesita otras familias de documentos reservadas antes de ajustar el producto. [Publicación del benchmark](https://aclanthology.org/2022.cl-4.19/)

### Medición anterior con la descarga en Excel y la opción de conservar valores

Se volvieron a importar los 127 TXT oficiales en Edge, con el worker del build estático, sin diccionario y aceptando la supresión de todas las sugerencias. Hubo 2.282 propuestas. El control final bloqueó 24 documentos y las 103 copias permitidas conservaron al menos una mención directa identificativa. Con el criterio estricto se cubrieron completamente 3/407 menciones directas y 1.828/6.524 cuasiidentificativas. La puntuación oficial de cobertura de menciones fue del 38,75 % y la precisión oficial de menciones del 94,06 %. Las dos opciones nuevas se prueban por separado en el flujo de tablas y descargas. [Recuentos del build](resultados-excel.json) · [Métricas del evaluador oficial](metricas-excel.json)

La mayor cobertura se concentra en fechas (1.823/2.728). Las reglas cubrieron 7/1.121 menciones de persona, 0/1.065 de organización y 0/494 de lugar. La prioridad es comparar candidatos locales para esas tres categorías en familias nuevas, evaluar los alias en contexto y contar tanto los documentos con fugas como las consultas que aún pueden resolverse. TAB sigue sirviendo de regresión para prosa jurídica inglesa. [Ensayo separado de seis tablas de consultoría](../consultoria/README.md)

### Ejecución anterior

**En la compilación con corrección por celda**, se probaron de nuevo los 127 TXT oficiales. Se bloquearon 24 exportaciones y se permitieron 103. Cada una de las 103 contenía al menos una mención directa identificativa total o parcialmente visible. Las sugerencias cubrieron por completo 3 de las 407 menciones directas. El recorrido de corrección permite volver al pasaje señalado, pero en este ensayo se simuló aceptar automáticamente las sugerencias, sin revisión humana. [Medición de esta compilación](resultados-flujo.json) · [Comparación con las dos mediciones anteriores](../../docs/diagnostico-y-prioridades.md)

## Línea base original

**En los 127 documentos exportados quedó visible al menos un identificador directo.** Se ensayó el detector determinista de producción sin diccionario del caso ni corrección humana. Para comprobar el efecto de confiar en sus sugerencias, se simuló aceptar y suprimir cada hallazgo. Esta prueba describe ese modo de trabajo sobre resoluciones judiciales en inglés.

TAB, publicado por Pilán y colaboradores en *Computational Linguistics*, incluye 1.268 documentos del Tribunal Europeo de Derechos Humanos y anotaciones humanas sobre qué enmascarar para proteger a una persona concreta. Se usó el conjunto de prueba oficial completo, que consta de 127 documentos. El repositorio lo distribuye bajo licencia MIT. La revisión fijada fue `558e09e26d6b36f5f78440074e6a233946d98bd9`. [Artículo](https://aclanthology.org/2022.cl-4.19/) · [Datos, licencia y evaluador](https://github.com/NorskRegnesentral/text-anonymization-benchmark/tree/558e09e26d6b36f5f78440074e6a233946d98bd9)

## Ejecución de la línea base

Se envió cada texto como archivo TXT a un worker nuevo del build de Pliego en Edge local. Se usaron las operaciones de importación, detección, decisión, aprobación y exportación que invoca la interfaz. El banco verificó la extracción y contrastó, carácter por carácter, la exportación con el original menos los intervalos suprimidos. Solo el evaluador recibió las anotaciones. No se enviaron documentos a una IA. No se conservaron textos en el informe ni se modificaron las reglas del producto.

| Medida | Resultado |
|---|---:|
| Documentos con alguna sugerencia | 4 / 127 |
| Hallazgos totales | 4 |
| Exportaciones completadas tras aprobación simulada | 127 / 127 |
| Rangos directos cubiertos íntegramente | 0 / 407 |
| Rangos cuasiidentificativos cubiertos íntegramente | 0 / 6.524 |
| Documentos exportados con algún identificador directo expuesto total o parcialmente | 127 / 127 |

El recuento estricto reúne los rangos que al menos un anotador pidió enmascarar. Cada pareja de offsets se cuenta una vez por documento. Si un mismo rango tiene clasificaciones distintas, se prioriza DIRECT sobre QUASI. Se verificaron los offsets frente al texto de cada anotación y se convirtieron entre puntos de código Unicode y UTF-16. Con esta regla había, entre otros, 1.121 rangos de persona, 2.728 temporales y 494 de lugar. Ninguno quedó cubierto por completo. Las cifras cuentan menciones, no personas únicas. [Recuentos por categoría](resultados.json)

También se ejecutaron las funciones del evaluador oficial con spaCy y ponderación uniforme. La cobertura de entidades directas fue **0 %** y la de cuasiidentificadores **0,0061 %**. La cobertura de menciones fue **0,0378 %**, idéntica al control que no suprime ningún carácter. La cobertura de tokens pasó del **9,0370 %** en el control al **9,1049 %** con Pliego. El evaluador admite omitir ciertos caracteres y tokens al comprobar la cobertura, por lo que el control puede puntuar por encima de cero. La precisión oficial de tokens, 92,5 %, corresponde a solo cuatro propuestas. [Métricas oficiales y control](metricas-tab.json)

Estos resultados permiten descartar la suficiencia de las sugerencias automáticas para preparar este tipo de expediente. Quedan fuera de la medición la revisión por una consultora, los diccionarios específicos de cliente, otros idiomas y los fallos de extracción en PDF, Word y Excel.

## Reproducción

Desde la raíz, preparar el build con `npm ci` y `npm run build` y mantener abierto `npm run serve`. En otra terminal PowerShell ejecutar lo siguiente. Los datos y las predicciones por documento quedan fuera del repositorio, en TEMP. Para el segundo paso se requiere Python 3.12 con spaCy 3.7.5, en_core_web_md 3.7.1, numpy 1.26.4, pandas 2.3.3, intervaltree 3.2.1 y tqdm 4.67.3. Se usaron click 8.1.8, typer 0.15.4 y setuptools 80.10.2.

```powershell
$env:PLIEGO_TAB_RESULTADOS = "$env:TEMP/pliego-tab-resultados.json"
$env:PLIEGO_TAB_METRICAS = "$env:TEMP/pliego-tab-metricas.json"
$base = 'https://raw.githubusercontent.com/NorskRegnesentral/text-anonymization-benchmark/558e09e26d6b36f5f78440074e6a233946d98bd9'
curl.exe -fsSL "$base/echr_test.json" -o "$env:TEMP/pliego-tab-test.json"
curl.exe -fsSL "$base/evaluation.py" -o "$env:TEMP/pliego-tab-evaluation.py"
curl.exe -fsSL "$base/LICENSE.txt" -o "$env:TEMP/pliego-tab-LICENSE.txt"
node evaluacion/tab/ejecutar.mjs "$env:TEMP/pliego-tab-test.json" "$env:TEMP/pliego-tab-spans.json" http://127.0.0.1:4173
python evaluacion/tab/puntuar.py "$env:TEMP/pliego-tab-evaluation.py" "$env:TEMP/pliego-tab-test.json" "$env:TEMP/pliego-tab-spans.json"
```

Para repetir el análisis de desarrollo y el experimento del modelo en el mismo entorno local:

```powershell
curl.exe -fsSL "$base/echr_dev.json" -o "$env:TEMP/pliego-tab-dev.json"
$env:PLIEGO_TAB_RESULTADOS = "$env:TEMP/pliego-tab-resultados-dev.json"
node evaluacion/tab/ejecutar.mjs "$env:TEMP/pliego-tab-dev.json" "$env:TEMP/pliego-tab-dev-spans.json" http://127.0.0.1:4173
python evaluacion/tab/candidato_ner.py "$env:TEMP/pliego-tab-dev.json" "$env:TEMP/pliego-tab-dev-spans.json" "$env:TEMP/pliego-tab-ner-dev.json"
node --test evaluacion/tab/diagnostico.test.mjs
```
