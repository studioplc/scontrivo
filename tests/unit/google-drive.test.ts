import { afterEach, describe, expect, it, vi } from "vitest";
import { createFolder, DriveError, findFolder, getFile, q, updateFileContent, uploadFile } from "@/server/integrations/google-drive/drive";
import { dataFileName, extraSuffix, readConfig, receiptFolderPath, yearsOf } from "@/server/integrations/google-drive/layout";
import { DRIVE_FILE_SCOPE, driveAuthUrl, emailFromIdToken, grantedScopes } from "@/server/integrations/google-drive/oauth";

type Call = { url: string; init: RequestInit };
function mockFetch(...responses: { status?: number; body: unknown }[]) {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    const r = responses.shift() ?? { body: {} };
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200, headers: { "Content-Type": "application/json" } });
  }));
  return calls;
}
afterEach(() => vi.unstubAllGlobals());

describe("Drive client", () => {
  it("uploads a receipt as multipart with the bearer token, parent folder and app property", async () => {
    const calls = mockFetch({ body: { id: "f1", name: "a.jpg" } });
    const f = await uploadFile("tok", { name: "a.jpg", mimeType: "image/jpeg", parentId: "p1", data: Buffer.from("JPEGDATA"), appProperties: { impekkoDocumentId: "d1" } });
    expect(f.id).toBe("f1");
    const { url, init } = calls[0];
    expect(url).toContain("/upload/drive/v3/files?uploadType=multipart");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect((init.headers as Record<string, string>)["Content-Type"]).toMatch(/^multipart\/related; boundary=/);
    const body = Buffer.from(init.body as Uint8Array).toString();
    expect(body).toContain('"parents":["p1"]');
    expect(body).toContain('"impekkoDocumentId":"d1"');
    expect(body).toContain("JPEGDATA");
  });

  it("updates a file in place with PATCH and never calls DELETE", async () => {
    const calls = mockFetch({ body: { id: "csv" } });
    await updateFileContent("tok", "csv", Buffer.from("a,b"), "text/csv");
    expect(calls[0].init.method).toBe("PATCH");
    expect(calls[0].url).toContain("/upload/drive/v3/files/csv?uploadType=media");
  });

  it("returns null for a missing file and exposes quota errors", async () => {
    mockFetch({ status: 404, body: { error: { errors: [{ reason: "notFound" }] } } });
    expect(await getFile("tok", "gone")).toBeNull();
    mockFetch({ status: 403, body: { error: { errors: [{ reason: "storageQuotaExceeded" }] } } });
    const err = await createFolder("tok", "X").catch((e) => e);
    expect(err).toBeInstanceOf(DriveError);
    expect((err as DriveError).quotaExceeded).toBe(true);
  });

  it("escapes folder names in search queries", async () => {
    const calls = mockFetch({ body: { files: [] } });
    expect(await findFolder("tok", "L'été", "root")).toBeNull();
    expect(new URL(calls[0].url).searchParams.get("q")).toContain("name = 'L\\'été'");
    expect(q("a\\b")).toBe("'a\\\\b'");
  });
});

describe("Drive layout", () => {
  it("files receipts by year and month", () => {
    expect(receiptFolderPath(new Date("2026-12-03T00:00:00Z"))).toEqual([{ key: "2026", name: "2026" }, { key: "2026/12", name: "12 - décembre" }]);
    expect(receiptFolderPath(new Date("2025-02-28T00:00:00Z"))[1].name).toBe("02 - février");
  });
  it("names data files and extra receipts", () => {
    expect(dataFileName(2026)).toBe("Dépenses 2026.csv");
    expect(extraSuffix(true, "0193-abcd-ef01")).toBe("");
    expect(extraSuffix(false, "0193-abcd-ef01")).toBe("_ef01");
    expect(yearsOf([new Date("2026-01-01"), new Date("2025-06-01"), new Date("2026-08-01")])).toEqual([2025, 2026]);
  });
  it("defaults to the member's own expenses", () => {
    expect(readConfig(null).scope).toBe("mine");
    expect(readConfig({ scope: "org", rootFolderId: "r" })).toMatchObject({ scope: "org", rootFolderId: "r", folders: {} });
  });
});

describe("Drive authorisation", () => {
  it("asks only for drive.file, offline, with consent", () => {
    process.env.GOOGLE_CLIENT_ID = "cid";
    process.env.APP_URL = "https://app.example";
    const u = new URL(driveAuthUrl("st", "me@example.com"));
    expect(u.searchParams.get("scope")).toBe(`openid email ${DRIVE_FILE_SCOPE}`);
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("prompt")).toBe("consent");
    expect(u.searchParams.get("redirect_uri")).toBe("https://app.example/api/integrations/google-drive/callback");
    expect(u.searchParams.get("state")).toBe("st");
  });
  it("detects a refused Drive box and reads the account email", () => {
    expect(grantedScopes({ scope: "openid email" })).not.toContain(DRIVE_FILE_SCOPE);
    const payload = Buffer.from(JSON.stringify({ email: "me@example.com" })).toString("base64url");
    expect(emailFromIdToken(`h.${payload}.s`)).toBe("me@example.com");
    expect(emailFromIdToken("garbage")).toBeNull();
  });
});
