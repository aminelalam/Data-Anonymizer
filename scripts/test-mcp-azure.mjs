/**
 * Prueba E2E real del servidor MCP local (`mcp/pliego-mcp.mjs`) contra Azure OpenAI.
 *
 * Uso en PowerShell (sin guardar nunca claves en archivos):
 *   $env:AZURE_OPENAI_ENDPOINT = "https://<tu-recurso>.openai.azure.com"
 *   $env:AZURE_OPENAI_API_KEY = "<tu-clave-de-azure>"
 *   $env:AZURE_OPENAI_DEPLOYMENT = "gpt-4.1-mini"
 *   node --use-system-ca scripts/test-mcp-azure.mjs
 */

import { spawn } from "node:child_process";
import { resolve } from "node:path";

const endpoint = process.env.AZURE_OPENAI_ENDPOINT?.trim();
const apiKey = process.env.AZURE_OPENAI_API_KEY?.trim();
const deployment = (process.env.AZURE_OPENAI_DEPLOYMENT || "gpt-4.1-mini").trim();

if (!endpoint || !apiKey) {
  console.error(
    "Faltan variables de entorno: define AZURE_OPENAI_ENDPOINT y AZURE_OPENAI_API_KEY (y opcionalmente AZURE_OPENAI_DEPLOYMENT).",
  );
  process.exit(1);
}

const mcpPath = resolve("mcp/pliego-mcp.mjs");
const child = spawn(process.execPath, ["--use-system-ca", mcpPath], {
  env: { ...process.env, AZURE_OPENAI_ENDPOINT: endpoint, AZURE_OPENAI_API_KEY: apiKey, AZURE_OPENAI_DEPLOYMENT: deployment },
  stdio: ["pipe", "pipe", "pipe"],
});

child.stderr.on("data", (chunk) => process.stderr.write(chunk));

let buffer = "";
const pending = new Map();

child.stdout.on("data", (chunk) => {
  buffer += chunk.toString("utf8");
  let idx;
  while ((idx = buffer.indexOf("\n")) !== -1) {
    const line = buffer.slice(0, idx).trim();
    buffer = buffer.slice(idx + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (msg.id !== undefined && pending.has(msg.id)) {
      const resolveFn = pending.get(msg.id);
      pending.delete(msg.id);
      resolveFn(msg);
    }
  }
});

let seq = 0;
function rpc(method, params) {
  const id = ++seq;
  return new Promise((res, rej) => {
    pending.set(id, res);
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
    setTimeout(() => {
      if (pending.has(id)) {
        pending.delete(id);
        rej(new Error(`Timeout esperando respuesta MCP para ${method}`));
      }
    }, 60_000);
  });
}

function notify(method, params) {
  child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
}

const sampleText = [
  "Expediente de auditoría comercial:",
  "- Empresa cliente: Taller Lumbre S.L. (CIF B12345678)",
  "- Responsable: Ana Ruiz Vega (DNI 12345678Z, correo ana.ruiz@tallerlumbre.es)",
  "- Cuenta de cobro: ES91 2100 0418 4502 0005 1332",
  "- Factura pendiente: 42.500,50 EUR (vencimiento 15/11/2026).",
].join("\n");

try {
  await rpc("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "pliego-azure-smoke-test", version: "1.0.0" },
  });
  notify("notifications/initialized", {});

  console.log(`\nConectando Pliego MCP -> Azure OpenAI (${endpoint} · deployment: ${deployment})...\n`);

  const res = await rpc("tools/call", {
    name: "pliego_consultar_azure_seguro",
    arguments: {
      instruction:
        "Redacta un resumen ejecutivo de 3 líneas indicando quién es el cliente, el responsable, el DNI, el IBAN y el importe pendiente, manteniendo exactamente todas las etiquetas y cifras.",
      text: sampleText,
      profile: "medio",
      scaleNumbers: true,
      deployment,
    },
  });

  const textPayload = res?.result?.content?.[0]?.text ?? JSON.stringify(res, null, 2);
  const parsed = JSON.parse(textPayload);

  if (res?.result?.isError || parsed.error) {
    console.error("ERROR devuelto por pliego_consultar_azure_seguro:");
    console.error(JSON.stringify(parsed, null, 2));
    process.exitCode = 1;
  } else {
    // Verificar 0 fugas reales en la respuesta cruda recibida desde Azure
    const forbidden = [
      "Taller Lumbre",
      "B12345678",
      "Ana Ruiz Vega",
      "12345678Z",
      "ana.ruiz@tallerlumbre.es",
      "2100 0418",
      "42.500,50",
    ];
    const leaks = forbidden.filter((s) =>
      String(parsed.obfuscatedResponse ?? "").includes(s),
    );
    const restoredHits = [
      "Taller Lumbre",
      "Ana Ruiz Vega",
      "12345678Z",
    ].filter((s) => String(parsed.restoredResponse ?? "").includes(s));

    console.log("=== 1. RESPUESTA CRUDA DE AZURE OPENAI (SIN DATOS REALES) ===");
    console.log(parsed.obfuscatedResponse);
    console.log("\n=== 2. RESPUESTA RESTAURADA LOCALMENTE POR PLIEGO MCP ===");
    console.log(parsed.restoredResponse);
    console.log("\n=== 3. AUDITORÍA DE SEGURIDAD Y CONSUMO ===");
    console.log("Sustituciones aplicadas antes de enviar:", parsed.replacementsCount);
    console.log("Factor de escala aplicado:", parsed.scaleFactor ?? "ninguno");
    console.log("Fugas de PII en respuesta de Azure:", leaks.length === 0 ? "0 (OK)" : leaks.join(", "));
    console.log("Datos reales restaurados localmente:", `${restoredHits.length}/3 (${restoredHits.join(", ")})`);
    console.log("Deployment:", parsed.deployment, "| Tokens:", parsed.usage ?? "n/d");
    console.log("Etiquetas desconocidas:", parsed.unknownTags?.length ?? 0);

    if (leaks.length > 0) {
      process.exitCode = 1;
    }
  }
} finally {
  child.kill();
}
