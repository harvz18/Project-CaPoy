const assert = require("node:assert/strict");
const test = require("node:test");
const { findStoredPlatformFeeReceipt, firestorePlatformFeeReceiptPath } = require("./server");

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

test("a complete private platform-fee receipt is reviewable directly from its upload", async () => {
  const taskId = "task-1";
  const employerId = "employer-1";
  const path = firestorePlatformFeeReceiptPath(taskId);
  const version = "receipt-v1";
  const documents = new Map([
    [`paymentProofFiles/${taskId}/uploads/platform-fee`, {
      taskId, party: "platform-fee", uploaderId: employerId, status: "ready",
      fileName: "receipt.jpg", mimeType: "image/jpeg", version,
      chunkCount: 1, encodedSize: 4, createdAt: "2026-12-02T00:00:00.000Z"
    }],
    [`paymentProofFiles/${taskId}/uploads/platform-fee/chunks/000`, {
      taskId, party: "platform-fee", uploaderId: employerId, version,
      index: 0, data: "YWJj"
    }]
  ]);
  const db = { collection: (name) => reference(name) };
  const receipt = await findStoredPlatformFeeReceipt(
    async (ref) => snapshot(documents.get(ref.path)),
    db,
    employerId,
    taskId,
    path
  );

  assert.deepEqual(receipt, { path, version, uploadedAt: "2026-12-02T00:00:00.000Z" });
});

test("an incomplete private platform-fee receipt never enters financial review", async () => {
  const taskId = "task-2";
  const employerId = "employer-2";
  const version = "receipt-v2";
  const documents = new Map([
    [`paymentProofFiles/${taskId}/uploads/platform-fee`, {
      taskId, party: "platform-fee", uploaderId: employerId, status: "ready",
      fileName: "receipt.jpg", mimeType: "image/jpeg", version,
      chunkCount: 1, encodedSize: 8
    }],
    [`paymentProofFiles/${taskId}/uploads/platform-fee/chunks/000`, {
      taskId, party: "platform-fee", uploaderId: employerId, version,
      index: 0, data: "YWJj"
    }]
  ]);
  const db = { collection: (name) => reference(name) };
  const receipt = await findStoredPlatformFeeReceipt(
    async (ref) => snapshot(documents.get(ref.path)),
    db,
    employerId,
    taskId,
    firestorePlatformFeeReceiptPath(taskId)
  );

  assert.equal(receipt, undefined);
});
