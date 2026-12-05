import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { extractPayslipEntries, getPayslipPdfRows } from "./payslipImport.js";

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_PAGES = 10;

export async function readPayslipPdf(file) {
  if (!file || (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf")) {
    throw new Error("Choose a PDF payslip.");
  }
  if (file.size > MAX_FILE_SIZE) throw new Error("This PDF is larger than the 10 MB limit.");

  const loadingTask = getDocument({ data: await file.arrayBuffer() });
  try {
    const document = await loadingTask.promise;
    if (document.numPages > MAX_PAGES) {
      throw new Error(`This PDF has more than ${MAX_PAGES} pages. Choose a single payslip instead.`);
    }

    const pages = [];
    let text = "";
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const pageText = content.items.map((item) => item.str).filter(Boolean).join(" ");
      text += ` ${pageText}`;
      pages.push(getPayslipPdfRows(content.items));
    }

    if (!text.trim()) {
      throw new Error("No selectable text was found. Scanned payslips need OCR before they can be imported.");
    }

    for (const rows of pages) {
      try {
        return {
          ...extractPayslipEntries(rows, text),
          fileName: file.name,
        };
      } catch (error) {
        if (!(error instanceof Error) || !error.message.startsWith("Could not identify gross pay")) {
          throw error;
        }
      }
    }

    throw new Error("Could not identify gross pay, total deductions, and net pay on this PDF.");
  } finally {
    await loadingTask.destroy();
  }
}
