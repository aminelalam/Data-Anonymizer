"""Ejecuta las métricas originales de TAB. Conserva únicamente resultados agregados."""
import contextlib
import hashlib
import io
import os
import json
from pathlib import Path
import runpy
import sys


def main(script, dataset, predictions):
    if hashlib.sha256(Path(script).read_bytes()).hexdigest() != "4a58863d647cfc3845056b3d63db9348a6adc1384de6ed28e7fd9df224f533ca":
        raise ValueError("La versión del evaluador difiere de la revisión TAB fijada.")
    scoring = runpy.run_path(script)
    with contextlib.redirect_stdout(io.StringIO()):
        corpus = scoring["GoldCorpus"](dataset)
        masks = scoring["get_masked_docs_from_file"](predictions)
        weights = scoring["UniformTokenWeighting"]()
        def measures(masks):
            return {
            "token_recall": corpus.get_recall(masks, True, True, True),
            "mention_recall": corpus.get_recall(masks, True, True, False),
            "direct_entity_recall": corpus.get_entity_recall(masks, True, False),
            "quasi_entity_recall": corpus.get_entity_recall(masks, False, True),
            "token_precision": corpus.get_precision(masks, weights),
            "mention_precision": corpus.get_precision(masks, weights, False),
            }
        empty = [scoring["MaskedDocument"](doc.doc_id, []) for doc in masks]
        scores = {"pliego": measures(masks), "sin_ocultar": {
            "token_recall": corpus.get_recall(empty, True, True, True),
            "mention_recall": corpus.get_recall(empty, True, True, False),
        }}
    result = json.dumps(scores, indent=2, allow_nan=False)
    Path(os.environ.get("PLIEGO_TAB_METRICAS", Path(__file__).with_name("ultimas-metricas.json"))).write_text(result + "\n", encoding="utf-8")
    print(result)


if __name__ == "__main__":
    main(*sys.argv[1:])
