"""Compara los spans de la implementación real con un NER ONNX ejecutado en CPU."""
import argparse
import hashlib
import json
import platform
import shutil
import statistics
import time
from collections import defaultdict
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[1]
REV = "263e82c06569c8c2ac46238a7ae5107598934234"
FILES = {
    "onnx/model_quantized.onnx": "5b65139844be260b624a2a13782b01d122e613d64ce16ed0ba4d82e0b816f1a9",
    "tokenizer.json": "bf1b59b7b11c95f194f51708d918eea378e09d05f84c0e1656dc5180e8117088",
    "config.json": "7aa891abae067f95a40f5e2005b3de44824a083f256802934a993d301ec25076",
}


def verify(folder, download):
    folder.mkdir(exist_ok=True, parents=True)
    for remote, required in FILES.items():
        path = folder / Path(remote).name
        if download and not path.exists():
            url = f"https://huggingface.co/Xenova/bert-base-multilingual-cased-ner-hrl/resolve/{REV}/{remote}"
            pending = path.with_suffix(".part")
            with urlopen(url, timeout=120) as source, pending.open("wb") as target:
                shutil.copyfileobj(source, target, 1024 * 1024)
            with pending.open("rb") as data:
                if hashlib.file_digest(data, "sha256").hexdigest() != required:
                    raise ValueError("Integridad incorrecta durante la obtención del modelo.")
            pending.replace(path)
        with path.open("rb") as data:
            if hashlib.file_digest(data, "sha256").hexdigest() != required:
                raise ValueError("Integridad incorrecta en el artefacto local.")


def utf16_length(value):
    return len(value.encode("utf-16-le")) // 2


class Candidate:
    def __init__(self, folder):
        import numpy as np
        import onnxruntime as ort
        from tokenizers import Tokenizer
        self.np = np
        self.tokenizer = Tokenizer.from_file(str(folder / "tokenizer.json"))
        self.tokenizer.enable_padding()
        opts = ort.SessionOptions()
        opts.intra_op_num_threads = 2
        opts.inter_op_num_threads = 1
        self.session = ort.InferenceSession(str(folder / "model_quantized.onnx"), opts,
                                            providers=["CPUExecutionProvider"])
        self.labels = json.loads((folder / "config.json").read_text())["id2label"]

    def predict(self, text):
        lines = text.split("\n")
        enc = self.tokenizer.encode_batch(lines)
        if any(len(seq.ids) > 512 for seq in enc):
            raise ValueError("Una línea excede la longitud de evaluación fijada.")
        arrays = {"input_ids": [s.ids for s in enc], "token_type_ids": [s.type_ids for s in enc],
                  "attention_mask": [s.attention_mask for s in enc]}
        feeds = {i.name: self.np.asarray(arrays[i.name], dtype=self.np.int64) for i in self.session.get_inputs()}
        prediction = self.session.run(None, feeds)[0].argmax(axis=-1)
        spans = []
        origin = 0
        for line, result, tokens in zip(lines, prediction, enc):
            current = None
            for label_id, (start, end) in zip(result, tokens.offsets):
                if start == end:
                    continue
                label = self.labels[str(label_id)]
                if label == "O":
                    current = None
                    continue
                bio, category = label.split("-")
                mapped = {"PER": "PERSONA", "ORG": "CLIENTE", "LOC": "LUGAR", "DATE": "FECHA"}[category]
                first = origin + utf16_length(line[:start])
                last = origin + utf16_length(line[:end])
                if bio == "B" or current is None or current[2] != mapped:
                    current = [first, last, mapped]
                    spans.append(current)
                else:
                    current[1] = last
            origin += utf16_length(line) + 1
        return spans


def combined(base, ner):
    # Existing deterministic spans take priority when the NER proposes overlapping words.
    return base + [n for n in ner if all(n[1] <= b[0] or n[0] >= b[1] for b in base)]


def summarize(rows):
    stats = defaultdict(lambda: [0, 0, 0])
    leaked, fusions, mentions = 0, 0, 0
    for language, expected, predicted in rows:
        gold, actual = set(map(tuple, expected)), set(map(tuple, predicted))
        mentions += len(gold)
        for key in gold | actual:
            metric = stats[language + "/" + key[2]]
            metric[0 if key in gold and key in actual else 1 if key in actual else 2] += 1
        # Entire document exported hypothetically with all proposals replaced, including partial spans.
        covered = {i for a, b, _ in actual for i in range(a, b)}
        leaked += any(any(i not in covered for i in range(a, b)) for a, b, _ in gold)
        fusions += sum(1 for a, b, _ in actual if sum(1 for c, d, _ in gold if a < d and c < b) > 1)
    detail = {}
    for key, (tp, fp, fn) in sorted(stats.items()):
        detail[key] = dict(tp=tp, fp=fp, fn=fn, precision=round(tp/(tp+fp),4) if tp+fp else None,
                           recall=round(tp/(tp+fn),4) if tp+fn else None)
    return {"documentos": len(rows), "menciones_anotadas": mentions,
            "documentos_con_divulgacion_parcial_o_total": leaked, "spans_que_fusionan_menciones": fusions,
            "categorias": detail}


def main():
    args = argparse.ArgumentParser()
    args.add_argument("--modelo", type=Path, required=True)
    args.add_argument("--descargar", action="store_true")
    args.add_argument("--base", type=Path)
    args.add_argument("--informe", type=Path)
    options = args.parse_args()
    verify(options.modelo, options.descargar)
    if not options.base or not options.informe:
        if options.descargar and not options.base and not options.informe:
            return
        args.error("La medición requiere --base y --informe.")
    fixture_dir = ROOT / "tests" / "fixtures"
    records = json.loads((fixture_dir / "oraculos" / "anotaciones-txt.json").read_text(encoding="utf8"))
    records = [r for r in records if r["split"] == "evaluacion"]
    basic = json.loads(options.base.read_text(encoding="utf8"))
    start = time.perf_counter()
    model = Candidate(options.modelo)
    readiness = (time.perf_counter()-start)*1000
    comparisons = {"reglas": [], "reglas_y_ner": []}
    times = []
    for r, b in zip(records, basic, strict=True):
        text = (fixture_dir / "documentos" / r["document"]).read_text(encoding="utf8")
        start = time.perf_counter()
        enhanced = combined(b["spans"], model.predict(text))
        times.append((time.perf_counter()-start)*1000)
        gold = (r["language"], r["mentions"])
        comparisons["reglas"].append((*gold, b["spans"]))
        comparisons["reglas_y_ner"].append((*gold, enhanced))
    report = {key: summarize(rows) for key, rows in comparisons.items()}
    report.update(revision=REV, familias=len({r["family"] for r in records}), entorno=platform.platform(),
                  cpu=platform.processor(), hilos_onnx=2, pesos_bytes=(options.modelo/"model_quantized.onnx").stat().st_size,
                  modelo_carga_local_ms=round(readiness), primera_inferencia_ms=round(times[0],1),
                  mediana_caliente_ms=round(statistics.median(times[1:]),1),
                  mediana_reglas_ms=round(statistics.median(b["ms"] for b in basic),2),
                  documentos_con_revision_humana=0)
    options.informe.write_text(json.dumps(report, ensure_ascii=False, indent=2)+"\n", encoding="utf8")


if __name__ == "__main__":
    main()
