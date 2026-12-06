import { Resolver } from "node:dns/promises";
import { request } from "node:https";
import { isIPv4 } from "node:net";
import { z } from "zod";

export type JobPosting = { title: string; company: string; description: string };
const maxBytes = 512 * 1024;

export function jobPostingEndpoint(raw: string) {
  if (raw.length > 2048 || /[\\\s]/.test(raw)) return;
  let url: URL;
  try { url = new URL(raw); } catch { return; }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return;
  if (["job-boards.greenhouse.io", "boards.greenhouse.io"].includes(url.hostname)) {
    const match = /^\/([a-z0-9][a-z0-9_-]{0,99})\/jobs\/([0-9]{1,20})\/?$/i.exec(url.pathname);
    if (match) return { kind: "greenhouse" as const, url: new URL("https://boards-api.greenhouse.io/v1/boards/" + match[1] + "/jobs/" + match[2]) };
  }
  if (url.hostname === "jobs.lever.co" || url.hostname === "jobs.eu.lever.co") {
    const match = /^\/([a-z0-9][a-z0-9_-]{0,99})\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/i.exec(url.pathname);
    const host = url.hostname === "jobs.eu.lever.co" ? "api.eu.lever.co" : "api.lever.co";
    if (match) return { kind: "lever" as const, url: new URL("https://" + host + "/v0/postings/" + match[1] + "/" + match[2] + "?mode=json") };
  }
}

export function publicPostingAddress(address: string) {
  if (!isIPv4(address)) return false;
  const [a, b, c] = address.split(".").map(Number);
  return a > 0 && a < 224 && ![10, 127].includes(a) && !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 169 && b === 254) && !(a === 172 && b >= 16 && b <= 31) && !(a === 192 && [0, 168].includes(b)) &&
    !(a === 192 && b === 88 && c === 99) && !(a === 198 && (b === 18 || b === 19 || b === 51 && c === 100)) &&
    !(a === 203 && b === 0 && c === 113);
}

async function fetchPosting(url: URL): Promise<unknown> {
  const signal = AbortSignal.timeout(6_000);
  // Pin the checked address while HTTPS verifies the allowlisted host.
  const addresses = await new Resolver({ timeout: 2_000, tries: 1 }).resolve4(url.hostname);
  signal.throwIfAborted();
  if (!addresses.length || addresses.some(address => !publicPostingAddress(address))) throw new Error("job-address-unavailable");
  return new Promise((resolve, reject) => {
    const client = request(url, {
      method: "GET", signal, agent: false, family: 4, rejectUnauthorized: true,
      lookup: (_hostname, _options, callback) => callback(null, addresses[0], 4),
      headers: { Accept: "application/json", "Accept-Encoding": "identity" },
    }, response => {
      if (response.statusCode !== 200 || !/^application\/json\b/i.test(String(response.headers["content-type"])) ||
          Number(response.headers["content-length"]) > maxBytes ||
          (response.headers["content-encoding"] && response.headers["content-encoding"] !== "identity")) {
        response.destroy();
        reject(new Error("job-response-unavailable"));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > maxBytes) response.destroy(new Error("job-response-too-large"));
        else chunks.push(chunk);
      });
      response.on("error", reject);
      response.on("end", () => {
        try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch (error) { reject(error); }
      });
    });
    client.on("error", reject);
    client.end();
  });
}

function plainDescription(value: string) {
  return value.replace(/&amp;/gi, "&").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/<\/?(?:p|div|li|ul|br|h[1-6])\b[^>]*>/gi, "\n").replace(/<[^>]*>/g, "")
    .replace(/&quot;/gi, '"').replace(/(?:&apos;|&#39;)/gi, "'").replace(/&nbsp;/gi, " ")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ").replace(/\n[\t ]*\n(?:[\t ]*\n)*/g, "\n\n").trim().slice(0, 6_000);
}

const postingFields = z.object({
  title: z.string().optional(), text: z.string().optional(), company_name: z.string().optional(),
  content: z.string().optional(), descriptionPlain: z.string().optional(), description: z.string().optional(),
});
const label = (value: string, limit: number) => value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, limit);

export async function loadJobPosting(raw: string, transport = fetchPosting): Promise<{ posting?: JobPosting; error?: string }> {
  const endpoint = jobPostingEndpoint(raw.trim());
  if (!endpoint) return { error: "Use a public Greenhouse or Lever job link, or paste the job details below." };
  try {
    const data = postingFields.parse(await transport(endpoint.url));
    const title = label(data.title ?? data.text ?? "", 120);
    if (!title) throw new Error("job-title-missing");
    return { posting: { title, company: endpoint.kind === "greenhouse" ? label(data.company_name ?? "", 160) : "",
      description: plainDescription(data.descriptionPlain ?? data.content ?? data.description ?? "") } };
  } catch {
    return { error: "This posting could not be loaded. Paste its title, company, and description below." };
  }
}
