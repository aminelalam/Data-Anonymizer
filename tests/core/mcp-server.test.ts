import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const SERVER_PATH = resolve(process.cwd(), "mcp/pliego-mcp.mjs");

interface JsonRpcResponse {
  jsonrpc: "2.0";
  id?: number | string | null;
  result?: Record<string, unknown>;
  error?: { code: number; message: string };
}

class McpStdioClient {
  readonly proc: ChildProcessWithoutNullStreams;
  private framing: "ndjson" | "content-length";
  private buffer = Buffer.alloc(0);
  private pending = new Map<
    number,
    { resolve: (msg: JsonRpcResponse) => void; reject: (err: Error) => void }
  >();
  private nextId = 1;
  private stderrOutput = "";

  constructor(
    framing: "ndjson" | "content-length" = "ndjson",
    envOverrides: Record<string, string | undefined> = {},
  ) {
    this.framing = framing;
    const childEnv: NodeJS.ProcessEnv = { ...process.env };
    delete childEnv.AZURE_OPENAI_ENDPOINT;
    delete childEnv.AZURE_OPENAI_API_KEY;
    delete childEnv.AZURE_OPENAI_DEPLOYMENT;
    delete childEnv.AZURE_OPENAI_API_VERSION;
    for (const [k, v] of Object.entries(envOverrides)) {
      if (v === undefined) delete childEnv[k];
      else childEnv[k] = v;
    }

    this.proc = spawn(process.execPath, [SERVER_PATH], {
      stdio: ["pipe", "pipe", "pipe"],
      env: childEnv,
    });

    this.proc.stdout.on("data", (chunk: Buffer) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.drain();
    });

    this.proc.stderr.on("data", (chunk: Buffer) => {
      this.stderrOutput += chunk.toString("utf8");
    });

    this.proc.on("exit", (code) => {
      for (const [, waiter] of this.pending) {
        waiter.reject(
          new Error(
            `pliego-mcp terminó inesperadamente (code=${code}, stderr=${this.stderrOutput})`,
          ),
        );
      }
      this.pending.clear();
    });
  }

  private drain() {
    if (this.framing === "content-length") {
      while (this.buffer.length > 0) {
        const sepIdx = this.buffer.indexOf("\r\n\r\n");
        if (sepIdx === -1) break;
        const header = this.buffer.subarray(0, sepIdx).toString("ascii");
        const m = header.match(/content-length\s*:\s*(\d+)/i);
        if (!m) throw new Error(`Cabecera Content-Length inválida: ${header}`);
        const len = Number(m[1]);
        const bodyStart = sepIdx + 4;
        if (this.buffer.length < bodyStart + len) break;
        const body = this.buffer
          .subarray(bodyStart, bodyStart + len)
          .toString("utf8");
        this.buffer = this.buffer.subarray(bodyStart + len);
        this.onMessage(JSON.parse(body) as JsonRpcResponse);
      }
      return;
    }

    while (this.buffer.length > 0) {
      const nl = this.buffer.indexOf(0x0a);
      if (nl === -1) break;
      const line = this.buffer
        .subarray(0, nl)
        .toString("utf8")
        .replace(/\r$/, "")
        .trim();
      this.buffer = this.buffer.subarray(nl + 1);
      if (!line) continue;
      this.onMessage(JSON.parse(line) as JsonRpcResponse);
    }
  }

  private onMessage(msg: JsonRpcResponse) {
    if (typeof msg.id === "number" && this.pending.has(msg.id)) {
      const waiter = this.pending.get(msg.id)!;
      this.pending.delete(msg.id);
      waiter.resolve(msg);
    }
  }

  private writeFrame(payload: Record<string, unknown>) {
    const json = JSON.stringify(payload);
    if (this.framing === "content-length") {
      const bytes = Buffer.from(json, "utf8");
      this.proc.stdin.write(`Content-Length: ${bytes.length}\r\n\r\n`);
      this.proc.stdin.write(bytes);
    } else {
      this.proc.stdin.write(`${json}\n`);
    }
  }

  notify(method: string, params?: Record<string, unknown>) {
    this.writeFrame({ jsonrpc: "2.0", method, ...(params ? { params } : {}) });
  }

  request(
    method: string,
    params?: Record<string, unknown>,
    timeoutMs = 5000,
  ): Promise<JsonRpcResponse> {
    const id = this.nextId++;
    return new Promise((resolvePromise, rejectPromise) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        rejectPromise(
          new Error(
            `Timeout esperando respuesta MCP a '${method}' (id=${id}). stderr=${this.stderrOutput}`,
          ),
        );
      }, timeoutMs);

      this.pending.set(id, {
        resolve: (msg) => {
          clearTimeout(timer);
          resolvePromise(msg);
        },
        reject: (err) => {
          clearTimeout(timer);
          rejectPromise(err);
        },
      });

      this.writeFrame({
        jsonrpc: "2.0",
        id,
        method,
        ...(params ? { params } : {}),
      });
    });
  }

  close(): Promise<void> {
    return new Promise((resolvePromise) => {
      if (this.proc.exitCode !== null || this.proc.killed) {
        resolvePromise();
        return;
      }
      this.proc.once("exit", () => resolvePromise());
      this.proc.stdin.end();
      setTimeout(() => {
        if (this.proc.exitCode === null) this.proc.kill();
      }, 500);
    });
  }
}

const clients: McpStdioClient[] = [];

afterEach(async () => {
  while (clients.length > 0) {
    const c = clients.pop()!;
    await c.close();
  }
});

describe("Servidor MCP local pliego-mcp (JSON-RPC 2.0 sobre stdio)", () => {
  it("inicializa, lista herramientas, ofusca PII/secretos sin fugas y restaura al 100 %", async () => {
    const client = new McpStdioClient("ndjson");
    clients.push(client);

    // 1. Handshake MCP estándar
    const initRes = await client.request("initialize", {
      protocolVersion: "2024-11-05",
      capabilities: {},
      clientInfo: { name: "vitest-mcp-client", version: "1.0.0" },
    });
    expect(initRes.error).toBeUndefined();
    expect(initRes.result?.serverInfo).toEqual({
      name: "pliego-mcp",
      version: "0.1.0",
    });

    client.notify("notifications/initialized");

    const pingRes = await client.request("ping");
    expect(pingRes.error).toBeUndefined();
    expect(pingRes.result).toEqual({});

    // 2. tools/list
    const listRes = await client.request("tools/list");
    expect(listRes.error).toBeUndefined();
    const tools = listRes.result?.tools as Array<{ name: string }>;
    expect(tools.map((t) => t.name)).toEqual([
      "pliego_ofuscar_texto",
      "pliego_restaurar_texto",
      "pliego_consultar_azure_seguro",
    ]);

    // 3. Caso complejo con PII española, secretos, empresa, persona e importe escalado
    const dni = "12345678Z";
    const cif = "B12345674";
    const iban = "ES91 2100 0418 4502 0005 1332";
    const email = "ana.martinez@ibericasoluciones.es";
    const apiSecret = ["sk", "test", "99482716253418273645abcd"].join("_");
    const company = "Ibérica Soluciones Tecnológicas S.L.";
    const person = "Sr. Carlos García López";
    const phone = "+34 612 345 678";
    const ipv4 = "10.24.88.14";
    const amount = "45.000,00";

    const originalText = [
      `Contrato de prestación de servicios con ${company} (CIF ${cif}).`,
      `Representante: ${person}, DNI ${dni}, correo ${email}, teléfono ${phone}.`,
      `Cuenta de abono IBAN ${iban} por importe total de ${amount} €.`,
      `Integración técnica en servidor ${ipv4} con credencial "api_key": "${apiSecret}".`,
    ].join("\n");

    const obfCall = await client.request("tools/call", {
      name: "pliego_ofuscar_texto",
      arguments: {
        text: originalText,
        profile: "medio",
        scaleNumbers: true,
      },
    });
    expect(obfCall.error).toBeUndefined();
    const obfResult = obfCall.result as {
      isError?: boolean;
      content: Array<{ type: string; text: string }>;
    };
    expect(obfResult.isError).toBeUndefined();

    const obfPayload = JSON.parse(obfResult.content[0].text) as {
      mapId: string;
      obfuscatedText: string;
      replacementsCount: number;
      scaleFactor: number;
    };

    expect(obfPayload.mapId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(obfPayload.replacementsCount).toBeGreaterThanOrEqual(10);
    expect(typeof obfPayload.scaleFactor).toBe("number");
    expect(obfPayload.scaleFactor).not.toBe(1);

    // Verificar 0 fugas de PII, secretos, empresa, persona ni importe original
    const sensitiveValues = [
      dni,
      cif,
      iban,
      "2100 0418",
      email,
      "ibericasoluciones.es",
      apiSecret,
      company,
      "Ibérica Soluciones",
      "Carlos García",
      phone,
      ipv4,
      amount,
    ];
    for (const secret of sensitiveValues) {
      expect(obfPayload.obfuscatedText).not.toContain(secret);
    }

    // Extraer el importe escalado generado en el texto ofuscado para usarlo en la respuesta simulada de la IA
    const scaledAmountMatch = obfPayload.obfuscatedText.match(
      /importe total de ([0-9.,]+) €/,
    );
    expect(scaledAmountMatch).not.toBeNull();
    const scaledAmount = scaledAmountMatch![1];

    // 4. Respuesta simulada de la IA (incluye guiones bajos escapados de Markdown como [CORREO\_1])
    const simulatedAiResponse = [
      "Resumen ejecutivo del contrato:",
      "- Entidad contratada: \\[EMPRESA\\_1\\] (CIF [CIF_1]).",
      "- Firmante: [PERSONA_1] con documento [DNI\\_1], email [CORREO\\_1] y teléfono [TELEFONO_1].",
      `- Liquidación: ${scaledAmount} € a transferir al IBAN [IBAN_1].`,
      "- Nota de seguridad: rotar inmediatamente la credencial [SECRETO_1] del host [IP_1].",
    ].join("\n");

    const restoreCall = await client.request("tools/call", {
      name: "pliego_restaurar_texto",
      arguments: {
        mapId: obfPayload.mapId,
        text: simulatedAiResponse,
        restoreNumbers: true,
      },
    });
    expect(restoreCall.error).toBeUndefined();
    const restoreResult = restoreCall.result as {
      isError?: boolean;
      content: Array<{ type: string; text: string }>;
    };
    expect(restoreResult.isError).toBeUndefined();

    const restoredPayload = JSON.parse(restoreResult.content[0].text) as {
      restoredText: string;
      unknownTags: string[];
    };

    expect(restoredPayload.unknownTags).toEqual([]);
    expect(restoredPayload.restoredText).toBe(
      [
        "Resumen ejecutivo del contrato:",
        `- Entidad contratada: ${company} (CIF ${cif}).`,
        `- Firmante: ${person} con documento ${dni}, email ${email} y teléfono ${phone}.`,
        `- Liquidación: ${amount} € a transferir al IBAN ${iban}.`,
        `- Nota de seguridad: rotar inmediatamente la credencial ${apiSecret} del host ${ipv4}.`,
      ].join("\n"),
    );

    // También debe informar etiquetas inventadas por el modelo en unknownTags
    const unknownCall = await client.request("tools/call", {
      name: "pliego_restaurar_texto",
      arguments: {
        mapId: obfPayload.mapId,
        text: "Referencia a [DNI_1] y etiqueta desconocida [INVENTADO_99].",
      },
    });
    const unknownPayload = JSON.parse(
      (unknownCall.result as { content: Array<{ text: string }> }).content[0]
        .text,
    ) as { restoredText: string; unknownTags: string[] };
    expect(unknownPayload.restoredText).toContain(dni);
    expect(unknownPayload.unknownTags).toEqual(["[INVENTADO_99]"]);
  });

  it("soporta framing estándar Content-Length con caracteres UTF-8 multibyte", async () => {
    const client = new McpStdioClient("content-length");
    clients.push(client);

    const initRes = await client.request("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "cliente-español-ñ", version: "1.0.0" },
    });
    expect(initRes.error).toBeUndefined();
    expect(initRes.result?.protocolVersion).toBe("2025-03-26");

    const pingRes = await client.request("ping");
    expect(pingRes.error).toBeUndefined();
    expect(pingRes.result).toEqual({});
  });

  it("devuelve error estructurado sin caerse si faltan variables de Azure o el host no está permitido", async () => {
    // Caso A: faltan variables de entorno de Azure
    const clientMissing = new McpStdioClient("ndjson");
    clients.push(clientMissing);

    const missingCall = await clientMissing.request("tools/call", {
      name: "pliego_consultar_azure_seguro",
      arguments: {
        text: "Cliente con DNI 12345678Z.",
        instruction: "Resume el texto.",
      },
    });
    const missingResult = missingCall.result as {
      isError?: boolean;
      content: Array<{ text: string }>;
    };
    expect(missingResult.isError).toBe(true);
    const missingPayload = JSON.parse(missingResult.content[0].text) as {
      error: string;
      requiredEnv: string[];
    };
    expect(missingPayload.error).toBe("AZURE_CONFIG_MISSING");
    expect(missingPayload.requiredEnv).toContain("AZURE_OPENAI_ENDPOINT");
    expect(missingPayload.requiredEnv).toContain("AZURE_OPENAI_API_KEY");

    // El servidor sigue operativo tras el error
    const stillAlive = await clientMissing.request("ping");
    expect(stillAlive.result).toEqual({});

    // Caso B: endpoint con host fuera de lista blanca Azure
    const clientBadHost = new McpStdioClient("ndjson", {
      AZURE_OPENAI_ENDPOINT: "https://evil.example.com",
      AZURE_OPENAI_API_KEY: "dummy-key",
    });
    clients.push(clientBadHost);

    const badHostCall = await clientBadHost.request("tools/call", {
      name: "pliego_consultar_azure_seguro",
      arguments: {
        text: "Cliente con DNI 12345678Z.",
        instruction: "Resume el texto.",
      },
    });
    const badHostResult = badHostCall.result as {
      isError?: boolean;
      content: Array<{ text: string }>;
    };
    expect(badHostResult.isError).toBe(true);
    const badHostPayload = JSON.parse(badHostResult.content[0].text) as {
      error: string;
    };
    expect(badHostPayload.error).toBe("AZURE_ENDPOINT_INVALID");
  });
});
