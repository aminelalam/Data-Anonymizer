import type { NerMode } from "../detectors/ner-provider";
import type { ColumnAction, ColumnPlan } from "./column-review";

export type ObfuscationProfile = "micro" | "medio" | "macro";

export interface ProfileSpec {
  id: ObfuscationProfile;
  title: string;
  subtitle: string;
  nerMode: NerMode;
  enableOcr: boolean;
  amountAction: "keep" | "scale" | "omit";
  dateAction: "keep" | "generalize";
  linkEntities: boolean;
}

export const PROFILES: Record<ObfuscationProfile, ProfileSpec> = {
  micro: {
    id: "micro",
    title: "Micro · Solo patrones críticos",
    subtitle:
      "Reglas deterministas locales para DNI/NIE/CIF, IBAN, tarjetas, correos, teléfonos y credenciales. Conserva importes y fechas.",
    nerMode: "rules",
    enableOcr: false,
    amountAction: "keep",
    dateAction: "keep",
    linkEntities: false,
  },
  medio: {
    id: "medio",
    title: "Medio · Recomendado (NER español + escalado proporcional)",
    subtitle:
      "Añade NER español rápido, OCR offline en imágenes/escaneos, escalado proporcional de importes y vinculación coherente de entidades.",
    nerMode: "fast",
    enableOcr: true,
    amountAction: "scale",
    dateAction: "keep",
    linkEntities: true,
  },
  macro: {
    id: "macro",
    title: "Macro · Máxima privacidad (IA BETO + OCR + fechas al año)",
    subtitle:
      "Activa IA neuronal BETO ONNX local, OCR offline, escalado proporcional de importes, generalización de fechas al año y vinculación de entidades.",
    nerMode: "onnx",
    enableOcr: true,
    amountAction: "scale",
    dateAction: "generalize",
    linkEntities: true,
  },
};

/**
 * Derive column review decisions coherent with the chosen Micro / Medio / Macro profile.
 * Always enforces security invariants (SECRETO -> "omit", scale only if scalable, generalize only if supported).
 */
export function choicesForProfile(
  plans: ColumnPlan[],
  profile: ObfuscationProfile,
): Record<string, ColumnAction> {
  const spec = PROFILES[profile];
  const choices: Record<string, ColumnAction> = {};

  for (const p of plans) {
    if (p.category === "SECRETO") {
      choices[p.key] = "omit";
    } else if (p.category === "IMPORTE") {
      if (spec.amountAction === "omit") {
        choices[p.key] = "omit";
      } else if (spec.amountAction === "scale" && p.scalable) {
        choices[p.key] = "scale";
      } else {
        choices[p.key] = "keep";
      }
    } else if (p.category === "FECHA") {
      if (spec.dateAction === "generalize" && p.generalization) {
        choices[p.key] = "generalize";
      } else {
        choices[p.key] = "keep";
      }
    } else if (p.category === "PERSONA" || p.category === "CLIENTE") {
      choices[p.key] = spec.linkEntities ? "link" : "label";
    } else {
      choices[p.key] = p.suggested;
    }
  }

  return choices;
}
