# `pliego-mcp` — Servidor MCP local de Pliego para Azure OpenAI

`pliego-mcp` es un servidor **Model Context Protocol (MCP)** en Node.js ESM (`mcp/pliego-mcp.mjs`, sin dependencias externas) que se ejecuta **100 % en el ordenador del usuario** mediante `stdio` (JSON-RPC 2.0 compatible tanto con NDJSON como con framing `Content-Length`).

Su objetivo es garantizar que **ningún dato confidencial (DNI/NIE, CIF, IBAN, correos, teléfonos, tarjetas, IPv4, secretos/claves API, empresas ni personas)** abandone jamás el equipo hacia un modelo de IA: ofusca localmente, conserva el mapa en memoria local y restaura la respuesta de la IA en tu equipo.

---

## Requisitos

- **Node.js 20+ o 24** (recomendado Node 24; no requiere `npm install` adicional).
- Para usar `pliego_consultar_azure_seguro`, acceso HTTPS a un recurso corporativo de **Azure OpenAI / Azure AI Foundry** (`*.openai.azure.com` o `*.cognitiveservices.azure.com`), preferiblemente en **EU Data Zone**.

---

## Herramientas expuestas

| Herramienta | Parámetros principales | Qué hace |
|---|---|---|
| `pliego_ofuscar_texto` | `text`, `profile?` (`"micro"` \| `"medio"` \| `"macro"`), `scaleNumbers?` | Ofusca localmente PII española/técnica, secretos, empresas y nombres propios; opcionalmente escala importes proporcionalmente y devuelve `{ mapId, obfuscatedText, replacementsCount, scaleFactor }`. |
| `pliego_restaurar_texto` | `mapId`, `text`, `restoreNumbers?` | Restaura localmente etiquetas `[CATEGORIA_N]` (incluso escapadas en Markdown como `[EMPRESA\_1]`) y cifras escaladas devolviendo `{ restoredText, unknownTags }`. |
| `pliego_consultar_azure_seguro` | `text`, `instruction`, `profile?`, `deployment?`, `scaleNumbers?` | Ofusca en local, envía **solo el texto anonimizado** a Azure OpenAI y restaura localmente la respuesta antes de devolverla. |

---

## Variables de entorno para Azure OpenAI (GPT-4.1 / GPT-4.1-mini)

| Variable | Obligatoria | Ejemplo | Descripción |
|---|---|---|---|
| `AZURE_OPENAI_ENDPOINT` | Sí (para `pliego_consultar_azure_seguro`) | `https://mi-recurso-eu.openai.azure.com` | Endpoint HTTPS corporativo. El servidor rechaza cualquier host que no termine en `.openai.azure.com` o `.cognitiveservices.azure.com`. |
| `AZURE_OPENAI_API_KEY` | Sí (para `pliego_consultar_azure_seguro`) | `...` | Clave API del recurso Azure OpenAI (no versionar en Git). |
| `AZURE_OPENAI_DEPLOYMENT` | No (defecto `gpt-4.1-mini`) | `gpt-4.1-mini` o `gpt-4.1` | Nombre del despliegue del modelo en Azure AI Foundry. |
| `AZURE_OPENAI_API_VERSION` | No (defecto `2025-01-01-preview`) | `2025-01-01-preview` | Versión de la API REST de Azure OpenAI. |

> **Nota:** `pliego_ofuscar_texto` y `pliego_restaurar_texto` funcionan **100 % offline** sin configurar ninguna variable de Azure.

---

## Cómo registrar `pliego-mcp` en clientes MCP

Sustituye la ruta absoluta `C:/Users/aealam/Downloads/Ofuscador/mcp/pliego-mcp.mjs` por la ubicación real del repositorio en tu equipo.

### 1. Antigravity (`mcp_config.json`)

Añade la entrada en tu configuración MCP de Antigravity:

```json
{
  "mcpServers": {
    "pliego": {
      "command": "node",
      "args": ["C:/Users/aealam/Downloads/Ofuscador/mcp/pliego-mcp.mjs"],
      "env": {
        "AZURE_OPENAI_ENDPOINT": "https://<tu-recurso>.openai.azure.com",
        "AZURE_OPENAI_API_KEY": "<tu-clave-azure>",
        "AZURE_OPENAI_DEPLOYMENT": "gpt-4.1-mini"
      }
    }
  }
}
```

### 2. Claude Desktop (`claude_desktop_config.json`)

En Windows: `%APPDATA%\Claude\claude_desktop_config.json` (en macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "pliego": {
      "command": "node",
      "args": ["C:/Users/aealam/Downloads/Ofuscador/mcp/pliego-mcp.mjs"],
      "env": {
        "AZURE_OPENAI_ENDPOINT": "https://<tu-recurso>.openai.azure.com",
        "AZURE_OPENAI_API_KEY": "<tu-clave-azure>",
        "AZURE_OPENAI_DEPLOYMENT": "gpt-4.1"
      }
    }
  }
}
```

### 3. VS Code / GitHub Copilot (`.vscode/mcp.json`)

Crea o actualiza `.vscode/mcp.json` en tu workspace (usa `inputs` para no guardar la clave en texto plano en el repositorio):

```json
{
  "inputs": [
    {
      "id": "azureOpenAiEndpoint",
      "type": "promptString",
      "description": "Endpoint HTTPS de Azure OpenAI (https://<recurso>.openai.azure.com)"
    },
    {
      "id": "azureOpenAiKey",
      "type": "promptString",
      "description": "Clave API de Azure OpenAI",
      "password": true
    }
  ],
  "servers": {
    "pliego": {
      "type": "stdio",
      "command": "node",
      "args": ["${workspaceFolder}/mcp/pliego-mcp.mjs"],
      "env": {
        "AZURE_OPENAI_ENDPOINT": "${input:azureOpenAiEndpoint}",
        "AZURE_OPENAI_API_KEY": "${input:azureOpenAiKey}",
        "AZURE_OPENAI_DEPLOYMENT": "gpt-4.1-mini"
      }
    }
  }
}
```

---

## Prueba real con Azure OpenAI

En diciembre de 2026 se ejecutó `pliego_consultar_azure_seguro` contra dos modelos en la región Spain Central, con un texto inventado que contenía empresa, CIF, persona, DNI, correo, IBAN e importe.

| | gpt-4.1-mini | gpt-4.1-nano |
|---|---|---|
| Datos sustituidos antes de enviar | 7 | 7 |
| Importe enviado (real: 42.500,50 EUR) | 32.215,38 EUR (×0,758) | 73.576,87 EUR (×1,7312) |
| Datos reales en la respuesta de Azure | 0 | 0 |
| Restauración | Exacta, sin etiquetas desconocidas | Exacta, sin etiquetas desconocidas |
| Tokens (entrada + salida) | 281 + 73 | 281 + 66 |
| Latencia total / primer token | 1,17 s / 366 ms | 0,43 s / 181 ms |
| Coste aproximado por consulta | 0,00023 USD | 0,000055 USD |

Es una sola consulta corta por modelo. Demuestra que el circuito funciona, pero no mide la tasa de detección ni el rendimiento con documentos reales.

Para repetirla con tu recurso (hace una llamada de pago):

```powershell
$env:AZURE_OPENAI_ENDPOINT = "https://<tu-recurso>.openai.azure.com"
$env:AZURE_OPENAI_API_KEY = "<tu-clave>"
$env:AZURE_OPENAI_DEPLOYMENT = "<tu-despliegue>"
node --use-system-ca scripts/test-mcp-azure.mjs
```

La clave solo se lee del entorno. El script no mide la latencia ni el coste.

---

## Verificación rápida

Puedes ejecutar la suite automatizada sobre `stdio` real con Vitest:

```powershell
npm run test -- tests/core/mcp-server.test.ts
```
