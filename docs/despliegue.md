# Despliegue

La compilación genera una carpeta estática, `dist/`, de unos 220 MB. Casi todo el peso corresponde al modelo BETO, al OCR y a ONNX Runtime.

```bash
npm ci
npm run prepare:offline   # descarga el modelo de Hugging Face la primera vez
npm run build
```

## Azure App Service

Es el despliegue activo. Lo hace `.github/workflows/deploy-azure_pliego-ofuscador.yml`.

- **Se ejecuta** con cada push a la rama `deploy-azure` o a mano desde la pestaña Actions. Un push a `main` no publica en App Service.
- **Compila, prueba y empaqueta** solo `dist/`, `scripts/serve.mjs` y un `package.json` mínimo.
- **Publica** en la aplicación `pliego-ofuscador`, ranura Production.
- **Necesita** los tres secretos `AZUREAPPSERVICE_*` que Azure creó en el repositorio.

`scripts/serve.mjs` escucha en `0.0.0.0` cuando detecta App Service y en `127.0.0.1` en local. Se puede cambiar con `HOST` y `PORT`.

## Azure Static Web Apps

Es opcional. Lo hace `.github/workflows/azure-static-web-apps.yml` en los pull requests y los push a `main`.

Sin el secreto `AZURE_STATIC_WEB_APPS_API_TOKEN`, el workflow compila y verifica `dist/`, omite la publicación y deja un aviso. Para activarla:

1. En Azure Portal abre la Static Web App y copia el valor de **Manage deployment token**.
2. En GitHub entra en **Settings → Secrets and variables → Actions**.
3. Crea el secreto `AZURE_STATIC_WEB_APPS_API_TOKEN` con ese valor.

Las cabeceras, la caché y las rutas de inicio de sesión están en `public/staticwebapp.config.json`. El acceso es anónimo por defecto. Para exigir una cuenta corporativa, quita `anonymous` de la ruta `/*` y limita el inquilino de Entra ID.

## Otros servidores

- **Vercel:** las cabeceras están en `vercel.json`.
- **Cloudflare Pages y similares:** usan `public/_headers`.
- **Servidor propio:** copia `dist/` y `scripts/serve.mjs` y ejecuta `node scripts/serve.mjs`.

Cualquier servidor debe usar HTTPS fuera de `localhost`, porque el cifrado de mapas lo requiere, y enviar la misma política CSP de `public/_headers`. Si cambias la política, hazlo en los cuatro sitios: `public/_headers`, `public/staticwebapp.config.json`, `vercel.json` y `vite.config.ts`.

## Problemas frecuentes

| Síntoma | Causa probable |
|---|---|
| Falta `public/ner/vocab.txt` al probar | No se ha ejecutado `npm run prepare:offline` |
| Static Web Apps avisa de que omite el despliegue | No existe el secreto con el token |
| El OCR o BETO no cargan | La CSP no incluye `'wasm-unsafe-eval'` o faltan archivos en `dist/ocr`, `dist/ort` o `dist/ner` |
| No se pueden guardar mapas | La página no se sirve por HTTPS ni desde `localhost` |
