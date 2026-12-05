import { requireOwner } from "@/infrastructure/personal/owner-request";
import { openPrivateWorkspace } from "@/infrastructure/personal/owner-store";
import { readRetainedSource } from "@/infrastructure/personal/profile-storage";

export async function GET() {
  let name: string;
  try {
    ({ name } = await requireOwner());
  } catch {
    return new Response(null, { status: 404 });
  }
  const db = openPrivateWorkspace(name, "read");
  try {
    const file = readRetainedSource(db)?.file;
    if (!file) return new Response(null, { status: 404 });
    const filename = encodeURIComponent(file.name).replace(/['()*]/g, (value) => `%${value.charCodeAt(0).toString(16)}`);
    return new Response(Buffer.from(file.bytes, "base64"), { headers: {
      "Content-Type": "application/octet-stream",
      "Content-Disposition": `attachment; filename*=UTF-8''${filename}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    } });
  } finally {
    db.close();
  }
}
