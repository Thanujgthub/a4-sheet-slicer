"use client";

import { ChangeEvent, DragEvent, FormEvent, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, BookOpen, FileCheck2, FileUp, Loader2, Scissors, Settings2 } from "lucide-react";

type Status = "idle" | "working" | "done" | "error";

export default function Home() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [message, setMessage] = useState("");
  const [downloadUrl, setDownloadUrl] = useState("");
  const [downloadName, setDownloadName] = useState("");
  const [pageCount, setPageCount] = useState("");
  const [leftMarginMm, setLeftMarginMm] = useState(12);
  const [rightMarginMm, setRightMarginMm] = useState(1);
  const [verticalMarginMm, setVerticalMarginMm] = useState(5);
  const [cropPaddingMm, setCropPaddingMm] = useState(8);
  const [trimBrowserMarks, setTrimBrowserMarks] = useState(true);

  const fileLabel = useMemo(() => {
    if (!file) return "Drop a long cheatsheet PDF here";
    const size = `${(file.size / 1024 / 1024).toFixed(2)} MB`;
    return `${file.name} - ${size}`;
  }, [file]);

  function pickFile(nextFile: File | undefined) {
    if (!nextFile) return;
    setFile(nextFile);
    setStatus("idle");
    setMessage("");
    setPageCount("");
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    setDownloadUrl("");
    setDownloadName("");
  }

  function onInputChange(event: ChangeEvent<HTMLInputElement>) {
    pickFile(event.target.files?.[0]);
  }

  function onDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    pickFile(event.dataTransfer.files?.[0]);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setStatus("error");
      setMessage("Choose a PDF first.");
      return;
    }

    setStatus("working");
    setMessage("Making A4 pages with heading-friendly breaks...");
    setPageCount("");
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    setDownloadUrl("");

    const form = new FormData();
    form.append("file", file);
    form.append("leftMarginMm", String(leftMarginMm));
    form.append("rightMarginMm", String(rightMarginMm));
    form.append("verticalMarginMm", String(verticalMarginMm));
    form.append("cropPaddingMm", String(cropPaddingMm));
    form.append("trimBrowserMarks", String(trimBrowserMarks));

    try {
      const response = await fetch("/api/convert", {
        method: "POST",
        body: form
      });

      if (!response.ok) {
        const data = await response.json().catch(() => ({ error: "The PDF could not be converted." }));
        throw new Error(data.error ?? "The PDF could not be converted.");
      }

      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const name = `${file.name.replace(/\.pdf$/i, "") || "cheatsheet"} - A4 spiral.pdf`;
      setDownloadUrl(url);
      setDownloadName(name);
      setPageCount(response.headers.get("X-Page-Count") ?? "");
      setStatus("done");
      setMessage("Done. Review the PDF, then download it.");
    } catch (error) {
      setStatus("error");
      setMessage(error instanceof Error ? error.message : "Something went wrong.");
    }
  }

  return (
    <main className="app-shell">
      <section className="workspace">
        <div className="topbar">
          <div>
            <p className="eyebrow">Sheet Slicer</p>
            <h1>Long PDF to clean A4 study sheets</h1>
          </div>
          <div className="status-pill">
            <Scissors size={16} />
            Heading-aware cuts
          </div>
        </div>

        <form className="tool-grid" onSubmit={onSubmit}>
          <section className="upload-panel">
            <button
              className="dropzone"
              type="button"
              onClick={() => inputRef.current?.click()}
              onDragOver={(event) => event.preventDefault()}
              onDrop={onDrop}
            >
              <FileUp size={34} />
              <span>{fileLabel}</span>
              <small>Works best with one very tall cheatsheet PDF.</small>
            </button>
            <input ref={inputRef} className="hidden-input" type="file" accept="application/pdf" onChange={onInputChange} />

            <div className="result-box">
              {status === "working" && <Loader2 className="spin" size={22} />}
              {status === "done" && <FileCheck2 size={22} />}
              {status === "error" && <Settings2 size={22} />}
              {status === "idle" && <BookOpen size={22} />}
              <div>
                <strong>
                  {status === "idle" && "Ready to convert"}
                  {status === "working" && "Processing PDF"}
                  {status === "done" && "Printable PDF ready"}
                  {status === "error" && "Needs attention"}
                </strong>
                <p>{message || "Upload a PDF and keep the spiral-binding defaults, or tune the margins."}</p>
              </div>
            </div>

            {downloadUrl && (
              <a className="download-button" href={downloadUrl} download={downloadName}>
                <ArrowDownToLine size={18} />
                Download {pageCount ? `${pageCount} A4 pages` : "PDF"}
              </a>
            )}
          </section>

          <section className="settings-panel">
            <div className="section-title">
              <Settings2 size={18} />
              Print setup
            </div>

            <label className="control">
              <span>Left binding margin</span>
              <input
                type="range"
                min="0"
                max="25"
                value={leftMarginMm}
                onChange={(event) => setLeftMarginMm(Number(event.target.value))}
              />
              <b>{leftMarginMm} mm</b>
            </label>

            <label className="control">
              <span>Right margin</span>
              <input
                type="range"
                min="0"
                max="15"
                value={rightMarginMm}
                onChange={(event) => setRightMarginMm(Number(event.target.value))}
              />
              <b>{rightMarginMm} mm</b>
            </label>

            <label className="control">
              <span>Top and bottom margin</span>
              <input
                type="range"
                min="0"
                max="18"
                value={verticalMarginMm}
                onChange={(event) => setVerticalMarginMm(Number(event.target.value))}
              />
              <b>{verticalMarginMm} mm</b>
            </label>

            <label className="control">
              <span>Original side crop padding</span>
              <input
                type="range"
                min="0"
                max="18"
                value={cropPaddingMm}
                onChange={(event) => setCropPaddingMm(Number(event.target.value))}
              />
              <b>{cropPaddingMm} mm</b>
            </label>

            <label className="toggle-row">
              <input
                type="checkbox"
                checked={trimBrowserMarks}
                onChange={(event) => setTrimBrowserMarks(event.target.checked)}
              />
              <span>Remove browser print header/footer when detected</span>
            </label>

            <button className="primary-button" type="submit" disabled={status === "working"}>
              {status === "working" ? <Loader2 className="spin" size={18} /> : <Scissors size={18} />}
              Make A4 PDF
            </button>
          </section>
        </form>

        <section className="feature-strip" aria-label="features">
          <div>
            <strong>Vector quality</strong>
            <span>Pages are sliced from the original PDF so text stays sharp.</span>
          </div>
          <div>
            <strong>Smart breaks</strong>
            <span>Starts new pages at headings and avoids cutting notes or images when possible.</span>
          </div>
          <div>
            <strong>Binding ready</strong>
            <span>Extra space on the left, tight right side, true A4 output.</span>
          </div>
        </section>
      </section>
    </main>
  );
}
