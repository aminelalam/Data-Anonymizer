"""Prueba de desarrollo local. La unión de máscaras no pasa por el exportador."""
import argparse
import hashlib
import json
import time
from pathlib import Path

import spacy


def metrics():
    return {"directas": 0, "directas_cubiertas": 0, "documentos_con_directa_residual": 0,
            "cuasi": 0, "cuasi_cubiertas": 0}


def score(gold, mask, counts):
    direct_missing = False
    for (start, end), kind in gold.items():
        key = "directas" if kind == "DIRECT" else "cuasi"
        counts[key] += 1
        if all(mask[start:end]):
            counts[key + "_cubiertas"] += 1
        elif kind == "DIRECT":
            direct_missing = True
    counts["documentos_con_directa_residual"] += int(direct_missing)


def run(dataset, spans_path):
    raw = dataset.read_bytes()
    if hashlib.sha256(raw).hexdigest() != "8c3c7306f46b8d54debeb38ae11d8b0b8bcf4bdccbc3b6f13c12ad7be16893ec":
        raise ValueError("Se requiere la partición oficial de desarrollo verificada.")
    docs = json.loads(raw)
    spans = json.loads(spans_path.read_bytes())
    if set(spans) != {doc["doc_id"] for doc in docs}:
        raise ValueError("Las predicciones deben corresponder a estos documentos.")
    start = time.perf_counter()
    nlp = spacy.load("en_core_web_md", exclude=["parser", "tagger", "attribute_ruler", "lemmatizer"])
    report = {"particion": "dev", "documentos": len(docs), "modelo": nlp.meta["name"],
              "version_modelo": nlp.meta["version"], "spacy": spacy.__version__,
              "sha256_predicciones_base": hashlib.sha256(spans_path.read_bytes()).hexdigest(),
              "segundos_carga": round(time.perf_counter() - start, 3), "reglas": metrics(),
              "union": metrics(), "propuestas_ner_con_algun_caracter_nuevo": 0,
              "de_ellas_sin_solape_con_ninguna_mencion_a_proteger": 0}
    start = time.perf_counter()
    for doc, parsed in zip(docs, nlp.pipe((d["text"] for d in docs), batch_size=8), strict=True):
        base = bytearray(len(parsed.text))
        for a, b in spans[doc["doc_id"]]:
            base[a:b] = bytes([1]) * (b-a)
        combined = base.copy()
        extra = []
        for ent in parsed.ents:
            if ent.label_ in {"PERSON", "ORG", "GPE", "LOC"}:
                a, b = ent.start_char, ent.end_char
                if not all(base[a:b]):
                    extra.append((a, b))
                    combined[a:b] = bytes([1]) * (b-a)
        # Human annotations are read only after the two proposed masks exist.
        gold = {}
        for ann in doc["annotations"].values():
            for m in ann["entity_mentions"]:
                kind = m["identifier_type"]
                key = (m["start_offset"], m["end_offset"])
                if kind != "NO_MASK" and (key not in gold or kind == "DIRECT"):
                    gold[key] = kind
        score(gold, base, report["reglas"])
        score(gold, combined, report["union"])
        report["propuestas_ner_con_algun_caracter_nuevo"] += len(extra)
        report["de_ellas_sin_solape_con_ninguna_mencion_a_proteger"] += sum(
            not any(a < end and start_ < b for start_, end in gold) for a, b in extra)
    report["segundos_inferencia_y_puntuacion"] = round(time.perf_counter() - start, 3)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for arg in ["dataset", "predicciones", "resultado"]:
        parser.add_argument(arg, type=Path)
    args = parser.parse_args()
    args.resultado.write_text(json.dumps(run(args.dataset, args.predicciones), indent=2) + "\n", encoding="utf-8")
