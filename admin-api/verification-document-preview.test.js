const assert = require("node:assert/strict");
const test = require("node:test");
const { readStoredVerificationDocument } = require("./server");

function reference(path) {
  return {
    path,
    collection(name) { return reference(`${path}/${name}`); },
    doc(id) { return reference(`${path}/${id}`); }
  };
}

function snapshot(data) {
  return data ? { exists: true, data: () => data } : { exists: false, data: () => undefined };
}

test("a complete private verification document is returned as its original binary data", async () => {
  const userId = "worker-1";
  const kind = "valid-id";
  const version = "id-v1";
  const documents = new Map([
    [`verificationFiles/${userId}/uploads/${kind}`, {
      userId, kind, uploaderId: userId, status: "ready", fileName: "government-id.jpg",
      mimeType: "image/jpeg", version, byteSize: 3, chunkCount: 1, encodedSize: 4
    }],
    [`verificationFiles/${userId}/uploads/${kind}/chunks/000`, {
      userId, kind, uploaderId: userId, version, index: 0, data: "YWJj"
    }]
  ]);
  const db = { collection: (name) => reference(name) };

  const document = await readStoredVerificationDocument(
    async (ref) => snapshot(documents.get(ref.path)), db, userId, kind
  );

  assert.equal(document.mimeType, "image/jpeg");
  assert.equal(document.fileName, "government-id.jpg");
  assert.equal(document.bytes.toString("utf8"), "abc");
});

test("an incomplete private verification document is never streamed", async () => {
  const userId = "worker-2";
  const kind = "selfie-with-id";
  const documents = new Map([
    [`verificationFiles/${userId}/uploads/${kind}`, {
      userId, kind, uploaderId: userId, status: "ready", fileName: "selfie.jpg",
      mimeType: "image/jpeg", version: "selfie-v1", byteSize: 3, chunkCount: 1, encodedSize: 8
    }],
    [`verificationFiles/${userId}/uploads/${kind}/chunks/000`, {
      userId, kind, uploaderId: userId, version: "selfie-v1", index: 0, data: "YWJj"
    }]
  ]);
  const db = { collection: (name) => reference(name) };

  const document = await readStoredVerificationDocument(
    async (ref) => snapshot(documents.get(ref.path)), db, userId, kind
  );

  assert.equal(document, undefined);
});
