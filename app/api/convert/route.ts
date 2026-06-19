import { NextRequest } from "next/server";
import { PDFDocument } from "pdf-lib";

export const runtime = "nodejs";
export const maxDuration = 60;

const A4_WIDTH = 595.2756;
const A4_HEIGHT = 841.8898;
const POINTS_PER_MM = 2.8346456693;

type TextLine = {
  text: string;
  top: number;
  bottom: number;
  x0: number;
  x1: number;
};

type Slice = {
  top: number;
  bottom: number;
};

type ConvertOptions = {
  leftMarginMm: number;
  rightMarginMm: number;
  verticalMarginMm: number;
  cropPaddingMm: number;
  trimBrowserMarks: boolean;
};

function numberOption(value: FormDataEntryValue | null, fallback: number, min: number, max: number) {
  const parsed = typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function booleanOption(value: FormDataEntryValue | null, fallback: boolean) {
  if (typeof value !== "string") return fallback;
  return value === "true";
}

function normalizeLineText(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

function groupTextItemsIntoLines(items: any[], pageHeight: number): TextLine[] {
  const lines: Array<TextLine & { count: number; centerY: number }> = [];

  for (const item of items) {
    const text = normalizeLineText(String(item.str ?? ""));
    if (!text) continue;

    const transform = item.transform ?? [1, 0, 0, 10, 0, 0];
    const x = Number(transform[4] ?? 0);
    const y = Number(transform[5] ?? 0);
    const width = Math.max(Number(item.width ?? 0), 1);
    const height = Math.max(Number(item.height ?? Math.abs(transform[3]) ?? 10), 2);
    const top = pageHeight - y - height;
    const bottom = pageHeight - y;
    const centerY = (top + bottom) / 2;

    const existing = lines.find((line) => Math.abs(line.centerY - centerY) < 5);
    if (existing) {
      existing.text = normalizeLineText(`${existing.text} ${text}`);
      existing.top = Math.min(existing.top, top);
      existing.bottom = Math.max(existing.bottom, bottom);
      existing.x0 = Math.min(existing.x0, x);
      existing.x1 = Math.max(existing.x1, x + width);
      existing.centerY = (existing.centerY * existing.count + centerY) / (existing.count + 1);
      existing.count += 1;
    } else {
      lines.push({
        text,
        top,
        bottom,
        x0: x,
        x1: x + width,
        centerY,
        count: 1
      });
    }
  }

  return lines
    .map(({ count: _count, centerY: _centerY, ...line }) => ({
      ...line,
      text: normalizeLineText(line.text)
    }))
    .sort((a, b) => a.top - b.top);
}

function isKnownMainHeading(text: string) {
  const headings = new Set([
    "HTML Basic Structure",
    "HTML Elements",
    "HTML Attributes",
    "CSS Syntax",
    "CSS Text Properties",
    "CSS Background Properties",
    "CSS Box Properties",
    "Viewport",
    "Reusability",
    "Bootstrap",
    "Flexbox Properties",
    "Predefined Styles in Bootstrap",
    "Bootstrap Components",
    "Bootstrap Utilities",
    "CCBP UI Kit",
    "More Details"
  ]);

  if (headings.has(text)) return true;
  if (text.length < 6 || text.length > 52) return false;
  if (/^\d/.test(text)) return false;
  if (/[.:;!?]/.test(text)) return false;
  if (/^(note|syntax|value|warning|quick tip|class name)/i.test(text)) return false;

  const words = text.split(" ");
  if (words.length < 2 || words.length > 5) return false;
  const titledWords = words.filter((word) => /^[A-Z][A-Za-z0-9"'/-]*$/.test(word));
  return titledWords.length >= Math.ceil(words.length * 0.75);
}

function isNumberedHeading(text: string, x0: number) {
  if (x0 > 100) return false;
  if (!/^\d+(?:\.\d+)*\.?\s+\S/.test(text)) return false;

  const label = text.replace(/^\d+(?:\.\d+)*\.?\s+/, "").trim();
  if (!label || label.length > 74) return false;
  if (label.endsWith(".")) return false;
  if (
    /^(it has|the content|so,|to use|there |ensure |the background|the url|be careful|to embed|you need|you must)/i.test(
      label
    )
  ) {
    return false;
  }
  return true;
}

function contentBounds(lines: TextLine[], pageWidth: number, pageHeight: number, options: ConvertOptions) {
  if (lines.length === 0) {
    return {
      top: 0,
      bottom: pageHeight,
      cropLeft: 0,
      cropRight: pageWidth
    };
  }

  let workingLines = [...lines];
  if (options.trimBrowserMarks) {
    const noHeader = workingLines.filter((line) => line.top > 95 || !/^(page\s+\d+|https?:\/\/|cheat sheet)/i.test(line.text));
    if (noHeader.length > 0) workingLines = noHeader;

    const footerStart = workingLines.find((line) => line.top > pageHeight - 180 && /captured|generated|printed/i.test(line.text));
    if (footerStart) {
      workingLines = workingLines.filter((line) => line.top < footerStart.top - 8);
    }
  }

  const cropPad = options.cropPaddingMm * POINTS_PER_MM;
  return {
    top: Math.max(0, Math.min(...workingLines.map((line) => line.top)) - 8),
    bottom: Math.min(pageHeight, Math.max(...workingLines.map((line) => line.bottom)) + 8),
    cropLeft: Math.max(0, Math.min(...workingLines.map((line) => line.x0)) - cropPad),
    cropRight: Math.min(pageWidth, Math.max(...workingLines.map((line) => line.x1)) + cropPad)
  };
}

function headingBreakPoints(lines: TextLine[], top: number, bottom: number) {
  const points: number[] = [];
  for (const line of lines) {
    if (line.top <= top + 12 || line.top >= bottom - 12) continue;
    if (isKnownMainHeading(line.text)) {
      points.push(Math.max(top, line.top - 6));
      continue;
    }
    if (isNumberedHeading(line.text, line.x0)) {
      points.push(Math.max(top, line.top - 3));
    }
  }

  return points
    .sort((a, b) => a - b)
    .filter((point, index, sorted) => index === 0 || point - sorted[index - 1] > 12);
}

function chooseLineSafeCut(lines: TextLine[], desired: number, low: number, high: number) {
  const ordered = lines.filter((line) => line.bottom >= low && line.top <= high).sort((a, b) => a.top - b.top);
  let bestCut = desired;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let index = 0; index < ordered.length - 1; index += 1) {
    const current = ordered[index];
    const next = ordered[index + 1];
    const gap = next.top - current.bottom;
    const cut = (current.bottom + next.top) / 2;
    if (cut < low || cut > high) continue;
    const score = Math.abs(cut - desired) - gap * 6;
    if (score < bestScore) {
      bestScore = score;
      bestCut = cut;
    }
  }

  return bestCut;
}

function paginateSlices(
  lines: TextLine[],
  breakPoints: number[],
  top: number,
  bottom: number,
  maxSourceHeight: number
): Slice[] {
  const slices: Slice[] = [];
  let current = top;

  while (bottom - current > 25) {
    const limit = current + maxSourceHeight;
    if (bottom <= limit) {
      slices.push({ top: current, bottom });
      break;
    }

    const candidates = breakPoints.filter((point) => point > current + 70 && point <= limit);
    let cut = candidates.length > 0 ? candidates[candidates.length - 1] : NaN;

    if (!Number.isFinite(cut)) {
      cut = chooseLineSafeCut(lines, limit, limit - 90, limit);
    }
    if (cut <= current + 80) {
      cut = Math.min(bottom, limit);
    }

    slices.push({ top: current, bottom: cut });
    current = cut;
  }

  return slices;
}

async function extractPdfJsPages(pdfBytes: Uint8Array) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const worker = await import("pdfjs-dist/legacy/build/pdf.worker.mjs");
  (globalThis as typeof globalThis & { pdfjsWorker?: unknown }).pdfjsWorker = worker;
  const task = pdfjs.getDocument({
    data: pdfBytes,
    disableFontFace: true,
    disableWorker: true,
    isEvalSupported: false
  });
  return task.promise;
}

async function convertPdf(fileBytes: Uint8Array, options: ConvertOptions) {
  const sourcePdf = await PDFDocument.load(fileBytes, { ignoreEncryption: true });
  const pdfJsDoc = await extractPdfJsPages(fileBytes);
  const outputPdf = await PDFDocument.create();
  const leftMargin = options.leftMarginMm * POINTS_PER_MM;
  const rightMargin = options.rightMarginMm * POINTS_PER_MM;
  const verticalMargin = options.verticalMarginMm * POINTS_PER_MM;
  let outputPageCount = 0;

  for (let pageIndex = 0; pageIndex < sourcePdf.getPageCount(); pageIndex += 1) {
    const sourcePage = sourcePdf.getPage(pageIndex);
    const { width: pageWidth, height: pageHeight } = sourcePage.getSize();
    const pdfJsPage = await pdfJsDoc.getPage(pageIndex + 1);
    const textContent = await pdfJsPage.getTextContent();
    const lines = groupTextItemsIntoLines(textContent.items, pageHeight);
    const bounds = contentBounds(lines, pageWidth, pageHeight, options);
    const cropWidth = Math.max(40, bounds.cropRight - bounds.cropLeft);
    const scale = (A4_WIDTH - leftMargin - rightMargin) / cropWidth;
    const maxSourceHeight = (A4_HEIGHT - verticalMargin * 2) / scale;
    const breakPoints = headingBreakPoints(lines, bounds.top, bounds.bottom);
    const slices = paginateSlices(lines, breakPoints, bounds.top, bounds.bottom, maxSourceHeight);

    for (const slice of slices) {
      const sourceTop = pageHeight - slice.top;
      const sourceBottom = pageHeight - slice.bottom;
      const embedded = await outputPdf.embedPage(sourcePage, {
        left: bounds.cropLeft,
        bottom: sourceBottom,
        right: bounds.cropRight,
        top: sourceTop
      });
      const drawHeight = (slice.bottom - slice.top) * scale;
      const outputPage = outputPdf.addPage([A4_WIDTH, A4_HEIGHT]);
      outputPage.drawPage(embedded, {
        x: leftMargin,
        y: A4_HEIGHT - verticalMargin - drawHeight,
        width: cropWidth * scale,
        height: drawHeight
      });
      outputPageCount += 1;
    }
  }

  return {
    bytes: await outputPdf.save(),
    pageCount: outputPageCount
  };
}

export async function POST(request: NextRequest) {
  const form = await request.formData();
  const file = form.get("file");

  if (!(file instanceof File)) {
    return Response.json({ error: "Upload a PDF file first." }, { status: 400 });
  }
  if (file.type && file.type !== "application/pdf") {
    return Response.json({ error: "Only PDF files are supported." }, { status: 400 });
  }

  const options: ConvertOptions = {
    leftMarginMm: numberOption(form.get("leftMarginMm"), 12, 0, 35),
    rightMarginMm: numberOption(form.get("rightMarginMm"), 1, 0, 25),
    verticalMarginMm: numberOption(form.get("verticalMarginMm"), 5, 0, 25),
    cropPaddingMm: numberOption(form.get("cropPaddingMm"), 8, 0, 25),
    trimBrowserMarks: booleanOption(form.get("trimBrowserMarks"), true)
  };

  const inputBytes = new Uint8Array(await file.arrayBuffer());
  const { bytes, pageCount } = await convertPdf(inputBytes, options);
  const baseName = file.name.replace(/\.pdf$/i, "");
  const outputName = `${baseName || "cheatsheet"} - A4 spiral.pdf`;
  const body = new Uint8Array(bytes).buffer;

  return new Response(body, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${outputName.replace(/"/g, "")}"`,
      "X-Page-Count": String(pageCount)
    }
  });
}
