import assert from "node:assert/strict";
import test from "node:test";
import { localDraftKey } from "../src/lib/video/local-draft.ts";

test("local draft key is bound to the user, workspace, kind and project", () => {
  const base = { userId: "user-1", workspaceId: "workspace-1", kind: "montage" as const, id: "video-1" };
  assert.equal(localDraftKey(base), "user-1:workspace-1:montage:video-1");
  assert.notEqual(localDraftKey(base), localDraftKey({ ...base, workspaceId: "workspace-2" }));
  assert.notEqual(localDraftKey(base), localDraftKey({ ...base, kind: "template" }));
  assert.notEqual(localDraftKey(base), localDraftKey({ ...base, id: "video-2" }));
  assert.equal(localDraftKey({ ...base, workspaceId: null }), "user-1:personal:montage:video-1");
});
