import { useEffect, useRef, useState } from "react";
import type { Command, Reply, ReviewIssue } from "../protocol";

export function useCaseWorker(onHardReset: () => void) {
  const [busy, setBusy] = useState(false);
  const [message, setText] = useState("");
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState("");
  const [issue, setIssue] = useState<ReviewIssue>();

  const worker = useRef<Worker | null>(null);
  const seq = useRef(0);
  const epoch = useRef(0);
  const callbacks = useRef(new Map<number, (r: Reply) => void>());
  const urls = useRef(new Set<string>());
  const noticeRef = useRef<HTMLDivElement>(null);

  /** `problem` separa los avisos de error de las confirmaciones. */
  function setMessage(text: string, problem = false) {
    setText(text);
    setFailed(problem);
  }

  function dispose() {
    epoch.current++;
    worker.current?.terminate();
    worker.current = null;
    for (const fn of callbacks.current.values())
      fn({ id: 0, error: "Caso cerrado." });
    callbacks.current.clear();
    urls.current.forEach((url) => URL.revokeObjectURL(url));
    urls.current.clear();
  }

  useEffect(() => () => dispose(), []);

  function call(command: Command) {
    if (!worker.current) {
      const w = new Worker(new URL("../worker.ts", import.meta.url), {
        type: "module",
      });
      worker.current = w;
      w.onmessage = ({ data: r }: { data: Reply }) => {
        if (worker.current !== w) return;
        if (r.progress) {
          setProgress(r.progress);
          setMessage(r.progress);
          return;
        }
        callbacks.current.get(r.id)?.(r);
        callbacks.current.delete(r.id);
      };
      w.onerror = () => {
        if (worker.current !== w) return;
        dispose();
        onHardReset();
        setBusy(false);
        setProgress("");
        setMessage("El lector se ha detenido. Vuelve a abrir el documento.", true);
      };
    }
    const id = ++seq.current;
    return new Promise<Reply>((resolve, reject) => {
      callbacks.current.set(id, (r) =>
        r.error
          ? reject(Object.assign(Error(r.error), { issue: r.issue }))
          : resolve(r),
      );
      worker.current!.postMessage({ id, command });
    });
  }

  async function task(work: () => Promise<void>) {
    if (busy) return;
    const active = epoch.current;
    setBusy(true);
    setProgress("");
    setMessage("");
    try {
      await work();
    } catch (e) {
      if (active === epoch.current) {
        const problem =
          e instanceof Error
            ? (e as Error & { issue?: ReviewIssue }).issue
            : undefined;
        setIssue(problem);
        setMessage(
          e instanceof Error ? e.message : "Operación interrumpida.",
          true,
        );
        if (!problem) {
          requestAnimationFrame(() => {
            if (active === epoch.current) noticeRef.current?.focus();
          });
        }
      }
    } finally {
      if (active === epoch.current) {
        setProgress("");
        setBusy(false);
      }
    }
  }

  function download(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    urls.current.add(url);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
      urls.current.delete(url);
    }, 2000);
  }

  return {
    busy,
    setBusy,
    message,
    setMessage,
    failed,
    progress,
    issue,
    setIssue,
    epoch,
    seq,
    worker,
    noticeRef,
    dispose,
    call,
    task,
    download,
  };
}
