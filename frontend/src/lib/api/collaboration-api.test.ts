import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  acceptInvite,
  CollabError,
  inviteCollaborator,
  removeCollaborator,
} from "@/lib/api/collaboration-api";
import { collabCopy } from "@/lib/collab-i18n";
import { rememberPendingInvite, takePendingInvite } from "@/lib/pending-invite";
import { canEditPaper } from "@/lib/project-store";

vi.mock("@/lib/auth-store", () => ({
  getAccessToken: () => "test-token",
  logoutUser: vi.fn(),
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("collaboration API client", () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("invites by e-mail and role", async () => {
    fetchMock.mockImplementation(async () =>
      json({ id: "i", delivered: true, dev_invite_url: null }, 201),
    );
    await inviteCollaborator("p 1", "a@b.co", "commenter");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/papers\/p%201\/collaborators\/invites$/);
    expect(JSON.parse(init.body)).toEqual({ email: "a@b.co", role: "commenter" });
  });

  it("turns known error codes into CollabError", async () => {
    fetchMock.mockImplementation(async () => json({ detail: "collaborator_limit" }, 402));
    const error = await inviteCollaborator("p", "a@b.co", "viewer").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(CollabError);
    expect((error as CollabError).code).toBe("collaborator_limit");
    fetchMock.mockImplementation(async () => json({ detail: "invite_email_mismatch" }, 403));
    expect(((await acceptInvite("t").catch((e: unknown) => e)) as CollabError).code).toBe(
      "invite_email_mismatch",
    );
  });

  it("returns nothing for a 204", async () => {
    fetchMock.mockImplementation(async () => new Response(null, { status: 204 }));
    await expect(removeCollaborator("p", "u")).resolves.toBeUndefined();
  });
});

describe("roles and copy", () => {
  it("only owners and editors edit", () => {
    expect(canEditPaper("owner")).toBe(true);
    expect(canEditPaper("editor")).toBe(true);
    expect(canEditPaper("commenter")).toBe(false);
    expect(canEditPaper("viewer")).toBe(false);
    expect(canEditPaper(undefined)).toBe(true);
  });

  it("has every error code in both locales", () => {
    const en = collabCopy("en");
    const vi = collabCopy("vi");
    for (const code of Object.keys(en.errors) as (keyof typeof en.errors)[]) {
      expect(vi.errors[code].trim()).not.toBe("");
    }
    expect(vi.peopleTitle).not.toBe(en.peopleTitle);
  });
});

describe("pending invite", () => {
  it("is kept once and validated", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
        removeItem: (k: string) => store.delete(k),
      },
    });
    rememberPendingInvite("not valid!");
    expect(takePendingInvite()).toBeNull();
    rememberPendingInvite("A".repeat(43));
    expect(takePendingInvite()).toBe("A".repeat(43));
    expect(takePendingInvite()).toBeNull();
    vi.unstubAllGlobals();
  });
});
