import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify, TextDecoder } from "node:util";
import { normalizeSource, resumeFileLimit, sourceLimit } from "@/application/personal-profile/profile";

const extract = promisify(execFile);
export type ResumeFile = { name: string; kind: "pdf" | "text"; bytes: Buffer };
const pdfScript = `
  ObjC.import("Foundation");
  ObjC.import("PDFKit");
  function run(argv) {
    const data = $.NSData.dataWithContentsOfFile(argv[0]);
    const pdf = $.PDFDocument.alloc.initWithData(data);
    if (!pdf || pdf.isLocked || pdf.pageCount > 50) return "";
    return ObjC.unwrap(pdf.string) || "";
  }
`;

export async function readResume(file: FormDataEntryValue | null): Promise<ResumeFile> {
  if (!(file instanceof File) || !file.size || file.size > resumeFileLimit)
    throw new Error("Choose a PDF or plain-text résumé up to 4 MB.");
  const name = file.name.replace(/[\/\\\u0000-\u001f\u007f]/g, "_").slice(-180);
  const bytes = Buffer.from(await file.arrayBuffer());
  if (/\.pdf$/i.test(name) && bytes.subarray(0, 5).toString() === "%PDF-") return { name, kind: "pdf", bytes };
  if (/\.(txt|md)$/i.test(name)) return { name, kind: "text", bytes };
  throw new Error("Choose a PDF, .txt, or .md file.");
}

export async function resumeText(file: ResumeFile) {
  let decoded = "";
  try {
    if (file.kind === "text") {
      decoded = new TextDecoder("utf-8", { fatal: true }).decode(file.bytes);
    } else {
      if (process.platform !== "darwin") throw new Error("pdf-reader-unavailable");
      const dir = await mkdtemp(join(tmpdir(), "networkpilot-profile-"));
      try {
        const path = join(dir, "resume.pdf");
        await writeFile(path, file.bytes, { flag: "wx", mode: 0o600 });
        const parsed = await extract("/usr/bin/osascript", ["-l", "JavaScript", "-e", pdfScript, path], {
          timeout: 8_000, maxBuffer: sourceLimit * 8,
        });
        decoded = parsed.stdout;
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }
  } catch {
    throw new Error("Text could not be read from this file. Paste the career context or try a text-based PDF.");
  }
  const text = normalizeSource(decoded);
  if (!text || /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(text))
    throw new Error("No readable text was found. Paste the career context or try a text-based PDF.");
  if (text.length > sourceLimit) throw new Error("The résumé text is too long. Paste the relevant sections to continue.");
  return text;
}
