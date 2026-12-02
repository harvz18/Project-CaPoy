const { after, before, beforeEach, test } = require("node:test");
const assert = require("node:assert/strict");
const {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment
} = require("@firebase/rules-unit-testing");
const {
  deleteField,
  deleteDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  or,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  where,
  writeBatch
} = require("firebase/firestore");

const PROJECT_ID = "demo-tasklink";
const CLIENT_ID = "client-1";
const WORKER_ID = "worker-1";
const OUTSIDER_ID = "worker-2";
const SUSPENDED_ID = "worker-suspended";
const ADMIN_ID = "admin-1";
const SUPERADMIN_ID = "superadmin-1";
const TASK_ID = "task-1";

let testEnvironment;

function user(id, role) {
  const profile = {
    id,
    role,
    fullName: `${role} ${id}`,
    mobileNumber: `0900000${id.slice(-3)}`,
    address: "Bacolod City",
    rating: 0,
    accountStatus: "active",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  };
  if (role === "worker") {
    profile.verificationStatus = "Pending Verification";
    profile.availabilityStatus = "Available";
    profile.availability = "Available";
    profile.completedTasks = 0;
  }
  return profile;
}

function publicProfile(id, role) {
  const profile = {
    id,
    role,
    fullName: `${role} ${id}`,
    rating: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  };
  if (role === "worker") {
    profile.verificationStatus = "Pending Verification";
    profile.availabilityStatus = "Available";
    profile.availability = "Available";
    profile.completedTasks = 0;
  }
  return profile;
}

function taskData(overrides = {}) {
  return {
    clientId: CLIENT_ID,
    clientName: "Client One",
    title: "Repair a sink",
    description: "Replace a leaking fitting",
    category: "Plumbing",
    budget: 1200,
    wage: "1200",
    location: "Bacolod City",
    locationAddress: "Barangay Villamonte, Bacolod City",
    latitude: 10.6765,
    longitude: 122.9509,
    geofenceRadius: 500,
    locationCapturedAt: "2026-01-01T00:00:00.000Z",
    locationSource: "manual",
    requiredCapability: "Plumbing",
    requiredCapabilities: ["Plumbing"],
    estimatedDuration: "1 day",
    durationValue: 1,
    durationUnit: "day",
    scheduleMode: "fixed",
    scheduleStart: "2026-06-01T08:00:00.000Z",
    scheduleEnd: "2026-06-01T09:00:00.000Z",
    pricingMode: "fixed",
    perks: [],
    status: "Finding Workers",
    paymentMethod: "Cash",
    applicantIds: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2027-01-01T00:00:00.000Z",
    ...overrides
  };
}

function cancellationData(now, actorId, actorRole, stage, reason = "Schedule changed") {
  return {
    status: "Cancelled",
    cancelledAt: now,
    cancelledBy: actorId,
    cancelledByRole: actorRole,
    cancellationReason: reason,
    cancellationStage: stage,
    paymentStatusAtCancellation: "Pending",
    updatedAt: now
  };
}

function cancellationHistory(now, actorId, actorRole, stage, reason = "Schedule changed") {
  return {
    type: "Task cancelled",
    taskId: TASK_ID,
    actorId,
    actorRole,
    reason,
    stage,
    paymentStatusAtEvent: "Pending",
    createdAt: now
  };
}

function dbFor(userId, tokenOptions) {
  return testEnvironment.authenticatedContext(userId, tokenOptions).firestore();
}

async function seedBaseData() {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, "users", CLIENT_ID), { ...user(CLIENT_ID, "client"), verificationStatus: "Verified" }),
      setDoc(doc(db, "users", WORKER_ID), { ...user(WORKER_ID, "worker"), verificationStatus: "Verified" }),
      setDoc(doc(db, "users", OUTSIDER_ID), { ...user(OUTSIDER_ID, "worker"), verificationStatus: "Verified" }),
      setDoc(doc(db, "users", SUSPENDED_ID), {
        ...user(SUSPENDED_ID, "worker"),
        accountStatus: "suspended"
      }),
      setDoc(doc(db, "users", ADMIN_ID), user(ADMIN_ID, "admin")),
      setDoc(doc(db, "users", SUPERADMIN_ID), user(SUPERADMIN_ID, "admin")),
      setDoc(doc(db, "publicProfiles", CLIENT_ID), { ...publicProfile(CLIENT_ID, "client"), verificationStatus: "Verified" }),
      setDoc(doc(db, "publicProfiles", WORKER_ID), { ...publicProfile(WORKER_ID, "worker"), verificationStatus: "Verified" }),
      setDoc(doc(db, "publicProfiles", OUTSIDER_ID), { ...publicProfile(OUTSIDER_ID, "worker"), verificationStatus: "Verified" }),
      setDoc(doc(db, "workerProfiles", WORKER_ID), {
        userId: WORKER_ID,
        availabilityStatus: "Available",
        availability: "Available",
        completedTasks: 0,
        updatedAt: "2026-01-01T00:00:00.000Z"
      }),
      setDoc(doc(db, "workerProfiles", OUTSIDER_ID), {
        userId: OUTSIDER_ID,
        availabilityStatus: "Available",
        availability: "Available",
        completedTasks: 0,
        updatedAt: "2026-01-01T00:00:00.000Z"
      })
    ]);
  });
}

async function seedWorkflowTask(overrides = {}) {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const now = "2026-01-01T00:00:00.000Z";
    await Promise.all([
      setDoc(doc(db, "workerProfiles", WORKER_ID), {
        userId: WORKER_ID,
        availabilityStatus: "Available",
        availability: "Available",
        completedTasks: 0,
        updatedAt: now
      }),
      setDoc(doc(db, "workerProfiles", OUTSIDER_ID), {
        userId: OUTSIDER_ID,
        availabilityStatus: "Available",
        availability: "Available",
        completedTasks: 0,
        updatedAt: now
      }),
      setDoc(doc(db, "tasks", TASK_ID), taskData({
        status: "Applied",
        applicantIds: [WORKER_ID, OUTSIDER_ID],
        paymentStatus: "Submitted",
        updatedAt: now,
        ...overrides
      })),
      setDoc(doc(db, "payments", TASK_ID), {
        id: TASK_ID,
        taskId: TASK_ID,
        clientId: CLIENT_ID,
        paymentMethod: "Cash",
        paymentStatus: overrides.paymentStatus ?? "Submitted",
        createdAt: now,
        updatedAt: now
      }),
      setDoc(doc(db, "taskMatches", `${TASK_ID}_${WORKER_ID}`), {
        id: `${TASK_ID}_${WORKER_ID}`,
        taskId: TASK_ID,
        clientId: CLIENT_ID,
        workerId: WORKER_ID,
        acceptanceStatus: "Applied",
        createdAt: now,
        updatedAt: now
      }),
      setDoc(doc(db, "taskMatches", `${TASK_ID}_${OUTSIDER_ID}`), {
        id: `${TASK_ID}_${OUTSIDER_ID}`,
        taskId: TASK_ID,
        clientId: CLIENT_ID,
        workerId: OUTSIDER_ID,
        acceptanceStatus: "Applied",
        createdAt: now,
        updatedAt: now
      })
    ]);
  });
}

async function makeUnverifiedForReview(userId) {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      updateDoc(doc(db, "users", userId), { verificationStatus: "Pending Verification" }),
      updateDoc(doc(db, "publicProfiles", userId), { verificationStatus: "Pending Verification" })
    ]);
  });
}

before(async () => {
  testEnvironment = await initializeTestEnvironment({ projectId: PROJECT_ID });
});

beforeEach(async () => {
  await testEnvironment.clearFirestore();
  await seedBaseData();
});

after(async () => {
  await testEnvironment.cleanup();
});

test("unauthenticated users cannot read public profiles", async () => {
  const db = testEnvironment.unauthenticatedContext().firestore();
  await assertFails(getDoc(doc(db, "publicProfiles", WORKER_ID)));
});

test("private profiles are owner-only while public profiles are authenticated-readable", async () => {
  const workerDb = dbFor(WORKER_ID);

  await assertSucceeds(getDoc(doc(workerDb, "users", WORKER_ID)));
  await assertFails(getDoc(doc(workerDb, "users", CLIENT_ID)));
  const publicSnapshot = await assertSucceeds(
    getDoc(doc(workerDb, "publicProfiles", CLIENT_ID))
  );
  assert.equal(publicSnapshot.data().mobileNumber, undefined);
  assert.equal(publicSnapshot.data().address, undefined);
});

test("task drafts are private to their employer and remain mutable until publication", async () => {
  const now = "2026-01-01T00:00:00.000Z";
  const later = "2026-01-01T00:05:00.000Z";
  const draftRef = doc(dbFor(CLIENT_ID), "taskDrafts", "draft-1");
  const draft = {
    clientId: CLIENT_ID,
    formData: { title: "Repair the kitchen sink", category: "Plumbing" },
    currentStep: 1,
    completionPercent: 35,
    createdAt: now,
    updatedAt: now
  };

  await assertSucceeds(setDoc(draftRef, draft));
  await assertSucceeds(getDoc(draftRef));
  await assertSucceeds(getDocs(query(
    collection(dbFor(CLIENT_ID), "taskDrafts"),
    where("clientId", "==", CLIENT_ID)
  )));
  await assertSucceeds(updateDoc(draftRef, {
    currentStep: 2,
    completionPercent: 70,
    updatedAt: later
  }));

  await assertFails(getDoc(doc(dbFor(WORKER_ID), "taskDrafts", "draft-1")));
  await assertFails(getDoc(doc(dbFor(OUTSIDER_ID), "taskDrafts", "draft-1")));
  await assertFails(updateDoc(doc(dbFor(WORKER_ID), "taskDrafts", "draft-1"), { updatedAt: later }));
  await assertFails(setDoc(doc(dbFor(WORKER_ID), "taskDrafts", "forged"), draft));
  await assertFails(updateDoc(draftRef, { clientId: WORKER_ID }));
  await assertSucceeds(deleteDoc(draftRef));
});

test("worker dashboard startup queries are all authorized", async () => {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    const now = "2026-01-01T00:00:00.000Z";
    await Promise.all([
      setDoc(doc(db, "tasks", "open-task"), taskData()),
      setDoc(doc(db, "tasks", "applied-task"), taskData({
        status: "Applied",
        applicantIds: [WORKER_ID]
      })),
      setDoc(doc(db, "tasks", "assigned-task"), taskData({
        status: "Accepted",
        applicantIds: [WORKER_ID],
        workerId: WORKER_ID
      })),
      setDoc(doc(db, "taskMatches", "applied-task_worker-1"), {
        id: "applied-task_worker-1",
        taskId: "applied-task",
        clientId: CLIENT_ID,
        workerId: WORKER_ID,
        acceptanceStatus: "Applied",
        createdAt: now,
        updatedAt: now
      }),
      setDoc(doc(db, "messages", "message-1"), {
        taskId: "applied-task",
        senderId: CLIENT_ID,
        receiverId: WORKER_ID,
        text: "Hello",
        timestamp: now
      }),
      setDoc(doc(db, "ratings", "rating-1"), {
        taskId: "finished-task",
        reviewerId: CLIENT_ID,
        targetUserId: WORKER_ID,
        score: 5,
        comment: "Great work",
        createdAt: now
      }),
      setDoc(doc(db, "notifications", "notification-1"), {
        userId: WORKER_ID,
        taskId: "applied-task",
        createdBy: CLIENT_ID,
        notificationType: "Application update",
        message: "Application received",
        readStatus: false,
        createdAt: now
      }),
      setDoc(doc(db, "notificationPreferences", WORKER_ID), {
        userId: WORKER_ID,
        pushEnabled: true,
        updatedAt: now
      })
    ]);
  });

  const workerDb = dbFor(WORKER_ID);
  const startupReads = [
    ["private profile", () => getDoc(doc(workerDb, "users", WORKER_ID))],
    ["public profiles", () => getDocs(collection(workerDb, "publicProfiles"))],
    ["open tasks", () => getDocs(query(collection(workerDb, "tasks"), where("status", "in", ["Finding Workers", "Applied"])))],
    ["applied tasks", () => getDocs(query(collection(workerDb, "tasks"), where("applicantIds", "array-contains", WORKER_ID)))],
    ["assigned tasks", () => getDocs(query(collection(workerDb, "tasks"), where("workerId", "==", WORKER_ID)))],
    ["task matches", () => getDocs(query(collection(workerDb, "taskMatches"), where("workerId", "==", WORKER_ID)))],
    ["messages", () => getDocs(query(
      collection(workerDb, "messages"),
      or(where("senderId", "==", WORKER_ID), where("receiverId", "==", WORKER_ID)),
      orderBy("timestamp", "desc"),
      limit(100)
    ))],
    ["ratings", () => getDocs(query(collection(workerDb, "ratings"), orderBy("createdAt", "desc")))],
    ["notifications", () => getDocs(query(collection(workerDb, "notifications"), where("userId", "==", WORKER_ID)))],
    ["notification preferences", () => getDoc(doc(workerDb, "notificationPreferences", WORKER_ID))]
  ];

  for (const [label, startupRead] of startupReads) {
    await assert.doesNotReject(
      () => assertSucceeds(startupRead()),
      `Expected the ${label} startup read to be authorized.`
    );
  }
});

test("account status cannot be self-changed and suspended accounts lose application access", async () => {
  const workerDb = dbFor(WORKER_ID);
  const suspendedDb = dbFor(SUSPENDED_ID);

  await assertFails(
    updateDoc(doc(workerDb, "users", WORKER_ID), { accountStatus: "suspended" })
  );
  await assertSucceeds(getDoc(doc(suspendedDb, "users", SUSPENDED_ID)));
  await assertFails(getDoc(doc(suspendedDb, "publicProfiles", WORKER_ID)));
});

test("users cannot forge ratings, verification, or private fields in public profiles", async () => {
  const workerDb = dbFor(WORKER_ID);

  await assertFails(updateDoc(doc(workerDb, "users", WORKER_ID), { rating: 5 }));
  await assertFails(
    updateDoc(doc(workerDb, "users", WORKER_ID), { verificationStatus: "Rejected" })
  );
  await assertFails(
    updateDoc(doc(workerDb, "users", WORKER_ID), { phoneVerified: true })
  );
  await assertFails(
    updateDoc(doc(workerDb, "publicProfiles", WORKER_ID), { address: "Private address" })
  );
  await assertFails(
    updateDoc(doc(workerDb, "publicProfiles", WORKER_ID), { fullName: "Forged public name" })
  );
});

test("unapproved names update atomically while approved and legacy verified names stay locked", async () => {
  const clientDb = dbFor(CLIENT_ID);
  const workerDb = dbFor(WORKER_ID);
  const renamedAt = "2026-01-01T00:05:00.000Z";
  await Promise.all([makeUnverifiedForReview(CLIENT_ID), makeUnverifiedForReview(WORKER_ID)]);

  const allowedRename = writeBatch(clientDb);
  allowedRename.update(doc(clientDb, "users", CLIENT_ID), {
    fullName: "Updated Client Name",
    updatedAt: renamedAt
  });
  allowedRename.update(doc(clientDb, "publicProfiles", CLIENT_ID), {
    fullName: "Updated Client Name",
    updatedAt: renamedAt
  });
  await assertSucceeds(allowedRename.commit());

  await assertFails(updateDoc(doc(clientDb, "users", CLIENT_ID), {
    address: "x",
    updatedAt: renamedAt
  }));
  await assertSucceeds(updateDoc(doc(clientDb, "users", CLIENT_ID), {
    address: "Barangay Villamonte, Bacolod City",
    updatedAt: renamedAt
  }));

  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      updateDoc(doc(db, "users", CLIENT_ID), {
        identityStatus: "Approved",
        identityApprovedAt: renamedAt,
        identityApprovedBy: ADMIN_ID,
        identityLockedAt: renamedAt
      }),
      updateDoc(doc(db, "users", WORKER_ID), {
        verificationStatus: "Verified"
      }),
      updateDoc(doc(db, "publicProfiles", WORKER_ID), {
        verificationStatus: "Verified"
      })
    ]);
  });

  const lockedClientRename = writeBatch(clientDb);
  lockedClientRename.update(doc(clientDb, "users", CLIENT_ID), {
    fullName: "Changed After Approval",
    updatedAt: "2026-01-01T00:06:00.000Z"
  });
  lockedClientRename.update(doc(clientDb, "publicProfiles", CLIENT_ID), {
    fullName: "Changed After Approval",
    updatedAt: "2026-01-01T00:06:00.000Z"
  });
  await assertFails(lockedClientRename.commit());

  const legacyWorkerRename = writeBatch(workerDb);
  legacyWorkerRename.update(doc(workerDb, "users", WORKER_ID), {
    fullName: "Changed Legacy Worker",
    updatedAt: "2026-01-01T00:06:00.000Z"
  });
  legacyWorkerRename.update(doc(workerDb, "publicProfiles", WORKER_ID), {
    fullName: "Changed Legacy Worker",
    updatedAt: "2026-01-01T00:06:00.000Z"
  });
  await assertFails(legacyWorkerRename.commit());
});

test("workers can submit private verification metadata atomically but cannot approve themselves", async () => {
  const workerDb = dbFor(WORKER_ID);
  const now = "2026-01-01T00:10:00.000Z";
  await makeUnverifiedForReview(WORKER_ID);
  const verification = {
    userId: WORKER_ID,
    validIdType: "PhilSys ID",
    validIdPath: `verification/${WORKER_ID}/valid-id.pdf`,
    selfieWithIdPath: `verification/${WORKER_ID}/selfie.jpg`,
    medicalCertificatePath: `verification/${WORKER_ID}/medical.pdf`,
    policeClearancePath: `verification/${WORKER_ID}/police.pdf`,
    status: "Pending Verification",
    submittedAt: now,
    updatedAt: now
  };
  const profileUpdate = {
    validIdType: verification.validIdType,
    validIdUrl: verification.validIdPath,
    selfieWithIdUrl: verification.selfieWithIdPath,
    medicalCertificateUrl: verification.medicalCertificatePath,
    policeClearanceUrl: verification.policeClearancePath,
    verificationStatus: verification.status,
    updatedAt: now
  };
  const privateUserUpdate = {
    ...profileUpdate,
    identityStatus: "Pending Approval"
  };
  const batch = writeBatch(workerDb);
  batch.set(doc(workerDb, "verificationRequests", WORKER_ID), verification);
  batch.update(doc(workerDb, "users", WORKER_ID), privateUserUpdate);
  batch.update(doc(workerDb, "workerProfiles", WORKER_ID), profileUpdate);
  batch.update(doc(workerDb, "publicProfiles", WORKER_ID), {
    verificationStatus: verification.status,
    updatedAt: now
  });
  await assertSucceeds(batch.commit());
  await assertFails(updateDoc(doc(workerDb, "verificationRequests", WORKER_ID), {
    status: "Verified",
    updatedAt: "2026-01-01T00:11:00.000Z"
  }));
});

test("verification files stay private and can back a pending review without Firebase Storage", async () => {
  const workerDb = dbFor(WORKER_ID);
  const outsiderDb = dbFor(OUTSIDER_ID);
  const adminDb = dbFor(ADMIN_ID, { admin: true });
  const superadminDb = dbFor(SUPERADMIN_ID, { superadmin: true });
  const now = "2026-01-01T00:11:00.000Z";
  await makeUnverifiedForReview(WORKER_ID);
  const kind = "valid-id";
  const fileRef = doc(workerDb, "verificationFiles", WORKER_ID, "uploads", kind);
  const file = {
    userId: WORKER_ID,
    kind,
    uploaderId: WORKER_ID,
    fileName: "valid-id.pdf",
    mimeType: "application/pdf",
    byteSize: 12,
    encodedSize: 16,
    chunkCount: 1,
    version: "verification-v1",
    status: "uploading",
    createdAt: now
  };
  await assertSucceeds(setDoc(fileRef, file));
  await assertSucceeds(setDoc(doc(fileRef, "chunks", "000"), {
    id: "000",
    userId: WORKER_ID,
    kind,
    uploaderId: WORKER_ID,
    index: 0,
    version: file.version,
    data: "cHJpdmF0ZS1maWxl",
    createdAt: now
  }));
  await assertSucceeds(setDoc(fileRef, { ...file, status: "ready" }));
  await assertSucceeds(getDoc(fileRef));
  await assertFails(getDoc(doc(outsiderDb, "verificationFiles", WORKER_ID, "uploads", kind)));
  await assertFails(getDoc(doc(adminDb, "verificationFiles", WORKER_ID, "uploads", kind)));
  await assertSucceeds(getDoc(doc(superadminDb, "verificationFiles", WORKER_ID, "uploads", kind)));

  const verification = {
    userId: WORKER_ID,
    validIdType: "PhilSys ID",
    validIdPath: `firestoreVerification/${WORKER_ID}/valid-id`,
    selfieWithIdPath: `verification/${WORKER_ID}/selfie.jpg`,
    medicalCertificatePath: `verification/${WORKER_ID}/medical.pdf`,
    policeClearancePath: `verification/${WORKER_ID}/police.pdf`,
    status: "Pending Verification",
    submittedAt: now,
    updatedAt: now
  };
  const batch = writeBatch(workerDb);
  batch.set(doc(workerDb, "verificationRequests", WORKER_ID), verification);
  batch.update(doc(workerDb, "users", WORKER_ID), {
    validIdType: verification.validIdType,
    validIdUrl: verification.validIdPath,
    selfieWithIdUrl: verification.selfieWithIdPath,
    medicalCertificateUrl: verification.medicalCertificatePath,
    policeClearanceUrl: verification.policeClearancePath,
    verificationStatus: verification.status,
    identityStatus: "Pending Approval",
    updatedAt: now
  });
  batch.update(doc(workerDb, "workerProfiles", WORKER_ID), {
    validIdType: verification.validIdType,
    validIdUrl: verification.validIdPath,
    selfieWithIdUrl: verification.selfieWithIdPath,
    medicalCertificateUrl: verification.medicalCertificatePath,
    policeClearanceUrl: verification.policeClearancePath,
    verificationStatus: verification.status,
    updatedAt: now
  });
  batch.update(doc(workerDb, "publicProfiles", WORKER_ID), {
    verificationStatus: verification.status,
    updatedAt: now
  });
  await assertSucceeds(batch.commit());
});

test("approved identities can add an absent document but cannot replace approved evidence", async () => {
  const workerDb = dbFor(WORKER_ID);
  const now = "2026-01-01T00:11:30.000Z";
  const selfieRef = doc(workerDb, "verificationFiles", WORKER_ID, "uploads", "selfie-with-id");
  const selfie = {
    userId: WORKER_ID,
    kind: "selfie-with-id",
    uploaderId: WORKER_ID,
    fileName: "selfie.jpg",
    mimeType: "image/jpeg",
    byteSize: 12,
    encodedSize: 16,
    chunkCount: 1,
    version: "selfie-v1",
    status: "uploading",
    createdAt: now
  };
  // The seeded approved worker has no selfie field yet, so this missing
  // evidence can be uploaded before the trusted completion review begins.
  await assertSucceeds(setDoc(selfieRef, selfie));
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "users", WORKER_ID), {
      selfieWithIdUrl: `firestoreVerification/${WORKER_ID}/selfie-with-id`
    });
  });
  await assertFails(setDoc(selfieRef, { ...selfie, version: "selfie-v2" }));
});

test("employers can submit all private verification documents atomically", async () => {
  const clientDb = dbFor(CLIENT_ID);
  const now = "2026-01-01T00:12:00.000Z";
  await makeUnverifiedForReview(CLIENT_ID);
  const verification = {
    userId: CLIENT_ID,
    validIdType: "Driver's License",
    validIdPath: `verification/${CLIENT_ID}/valid-id.pdf`,
    selfieWithIdPath: `verification/${CLIENT_ID}/selfie.jpg`,
    medicalCertificatePath: `verification/${CLIENT_ID}/medical.pdf`,
    policeClearancePath: `verification/${CLIENT_ID}/police.pdf`,
    status: "Pending Verification",
    submittedAt: now,
    updatedAt: now
  };
  const batch = writeBatch(clientDb);
  batch.set(doc(clientDb, "verificationRequests", CLIENT_ID), verification);
  batch.update(doc(clientDb, "users", CLIENT_ID), {
    validIdType: verification.validIdType,
    validIdUrl: verification.validIdPath,
    selfieWithIdUrl: verification.selfieWithIdPath,
    medicalCertificateUrl: verification.medicalCertificatePath,
    policeClearanceUrl: verification.policeClearancePath,
    verificationStatus: verification.status,
    identityStatus: "Pending Approval",
    updatedAt: now
  });
  batch.update(doc(clientDb, "publicProfiles", CLIENT_ID), {
    verificationStatus: verification.status,
    updatedAt: now
  });
  await assertSucceeds(batch.commit());
});

test("complete verification submissions remain reviewable for resubmission", async () => {
  const workerDb = dbFor(OUTSIDER_ID);
  const now = "2026-01-01T00:13:00.000Z";
  await makeUnverifiedForReview(OUTSIDER_ID);
  const verification = {
    userId: OUTSIDER_ID,
    validIdType: "PhilSys ID",
    validIdPath: `verification/${OUTSIDER_ID}/valid-id.pdf`,
    selfieWithIdPath: `verification/${OUTSIDER_ID}/selfie.jpg`,
    medicalCertificatePath: `verification/${OUTSIDER_ID}/medical.pdf`,
    status: "Pending Verification",
    submittedAt: now,
    updatedAt: now
  };
  const batch = writeBatch(workerDb);
  batch.set(doc(workerDb, "verificationRequests", OUTSIDER_ID), verification);
  batch.update(doc(workerDb, "users", OUTSIDER_ID), {
    validIdType: verification.validIdType,
    validIdUrl: verification.validIdPath,
    selfieWithIdUrl: verification.selfieWithIdPath,
    medicalCertificateUrl: verification.medicalCertificatePath,
    verificationStatus: verification.status,
    identityStatus: "Pending Approval",
    updatedAt: now
  });
  batch.update(doc(workerDb, "workerProfiles", OUTSIDER_ID), {
    validIdType: verification.validIdType,
    validIdUrl: verification.validIdPath,
    selfieWithIdUrl: verification.selfieWithIdPath,
    medicalCertificateUrl: verification.medicalCertificatePath,
    verificationStatus: verification.status,
    updatedAt: now
  });
  batch.update(doc(workerDb, "publicProfiles", OUTSIDER_ID), {
    verificationStatus: verification.status,
    updatedAt: now
  });
  await assertSucceeds(batch.commit());
});

test("only a custom-claim superadmin can read private review queues and audit logs", async () => {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, "verificationRequests", WORKER_ID), {
        userId: WORKER_ID,
        validIdType: "PhilSys ID",
        validIdPath: `verification/${WORKER_ID}/valid-id.pdf`,
        medicalCertificatePath: `verification/${WORKER_ID}/medical.pdf`,
        policeClearancePath: `verification/${WORKER_ID}/police.pdf`,
        status: "Pending Verification",
        submittedAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      }),
      setDoc(doc(db, "auditLogs", "audit-1"), {
        actorId: ADMIN_ID,
        action: "test",
        targetType: "user",
        targetId: WORKER_ID,
        createdAt: "2026-01-01T00:00:00.000Z"
      })
    ]);
  });
  const adminDb = dbFor(ADMIN_ID, { admin: true });
  const superadminDb = dbFor(SUPERADMIN_ID, { superadmin: true });
  const unclaimedAdminDb = dbFor(ADMIN_ID);
  const clientDb = dbFor(CLIENT_ID);
  await assertFails(getDocs(collection(adminDb, "users")));
  await assertFails(getDocs(collection(adminDb, "verificationRequests")));
  await assertFails(getDocs(collection(adminDb, "auditLogs")));
  await assertFails(getDocs(collection(superadminDb, "users")));
  await assertSucceeds(getDocs(collection(superadminDb, "verificationRequests")));
  await assertSucceeds(getDocs(collection(superadminDb, "auditLogs")));
  await assertFails(getDocs(collection(unclaimedAdminDb, "auditLogs")));
  await assertFails(getDocs(collection(clientDb, "verificationRequests")));
  await assertFails(getDocs(collection(clientDb, "auditLogs")));
  await assertFails(setDoc(doc(adminDb, "auditLogs", "forged"), {
    actorId: ADMIN_ID,
    action: "forged",
    targetType: "user",
    targetId: CLIENT_ID,
    createdAt: "2026-01-01T00:00:00.000Z"
  }));
});

test("only a custom-claim superadmin can read trusted analytics snapshots", async () => {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "analyticsSnapshots", "v1_2026-09-25_2026-10-01"), {
      version: 1,
      source: "trusted-function",
      generatedAt: "2026-10-01T00:00:00.000Z",
      range: { startDate: "2026-09-25", endDate: "2026-10-01", timeZone: "Asia/Manila" },
      accounts: { employers: 1, taskers: 2, active: 2, restricted: 1 }
    });
  });
  const snapshotId = "v1_2026-09-25_2026-10-01";
  const adminDb = dbFor(ADMIN_ID, { admin: true });
  const superadminDb = dbFor(SUPERADMIN_ID, { superadmin: true });
  await assertFails(getDoc(doc(adminDb, "analyticsSnapshots", snapshotId)));
  await assertSucceeds(getDoc(doc(superadminDb, "analyticsSnapshots", snapshotId)));
  await assertFails(getDoc(doc(dbFor(ADMIN_ID), "analyticsSnapshots", snapshotId)));
  await assertFails(getDoc(doc(dbFor(CLIENT_ID), "analyticsSnapshots", snapshotId)));
  await assertFails(getDoc(doc(dbFor(WORKER_ID), "analyticsSnapshots", snapshotId)));
  await assertFails(setDoc(doc(adminDb, "analyticsSnapshots", "forged"), {
    source: "client",
    accounts: { active: 999 }
  }));
});

test("violation reports are validated, staff-readable, and immutable to clients", async () => {
  const clientDb = dbFor(CLIENT_ID);
  await seedWorkflowTask();
  const reportRef = doc(clientDb, "violationReports", "report-1");
  const report = {
    reporterId: CLIENT_ID,
    targetUserId: WORKER_ID,
    category: "Safety",
    reason: "Unsafe behavior was observed at the task location.",
    evidenceReference: null,
    taskId: TASK_ID,
    status: "Open",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  };
  await assertSucceeds(setDoc(reportRef, report));
  await assertFails(getDoc(reportRef));
  await assertFails(getDoc(doc(dbFor(ADMIN_ID, { admin: true }), "violationReports", "report-1")));
  await assertSucceeds(getDoc(doc(dbFor(SUPERADMIN_ID, { superadmin: true }), "violationReports", "report-1")));
  await assertFails(updateDoc(reportRef, { status: "Actioned" }));
  await assertFails(setDoc(doc(clientDb, "violationReports", "self-report"), {
    ...report,
    targetUserId: CLIENT_ID
  }));
  await assertFails(setDoc(doc(dbFor(SUSPENDED_ID), "violationReports", "blocked-report"), {
    ...report,
    reporterId: SUSPENDED_ID
  }));
  await assertFails(setDoc(doc(dbFor(OUTSIDER_ID), "violationReports", "unrelated-task-report"), {
    ...report,
    reporterId: OUTSIDER_ID,
    targetUserId: SUSPENDED_ID
  }));
});

test("registration can atomically create private, public, and role profiles", async () => {
  const newUserId = "new-worker";
  const db = dbFor(newUserId);
  const batch = writeBatch(db);
  batch.set(doc(db, "users", newUserId), user(newUserId, "worker"));
  batch.set(doc(db, "publicProfiles", newUserId), publicProfile(newUserId, "worker"));
  batch.set(doc(db, "workerProfiles", newUserId), {
    userId: newUserId,
    skills: [],
    availabilityStatus: "Available"
  });

  await assertSucceeds(batch.commit());

  const newClientId = "new-client";
  const clientRegistrationDb = dbFor(newClientId);
  const clientBatch = writeBatch(clientRegistrationDb);
  clientBatch.set(doc(clientRegistrationDb, "users", newClientId), user(newClientId, "client"));
  clientBatch.set(doc(clientRegistrationDb, "publicProfiles", newClientId), publicProfile(newClientId, "client"));
  clientBatch.set(doc(clientRegistrationDb, "clientProfiles", newClientId), {
    userId: newClientId,
    businessName: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  });

  await assertSucceeds(clientBatch.commit());

  const forgedUserId = "forged-approved-client";
  const forgedDb = dbFor(forgedUserId);
  const forgedBatch = writeBatch(forgedDb);
  forgedBatch.set(doc(forgedDb, "users", forgedUserId), {
    ...user(forgedUserId, "client"),
    identityStatus: "Approved",
    identityLockedAt: "2026-01-01T00:00:00.000Z"
  });
  forgedBatch.set(doc(forgedDb, "publicProfiles", forgedUserId), publicProfile(forgedUserId, "client"));
  forgedBatch.set(doc(forgedDb, "clientProfiles", forgedUserId), {
    userId: forgedUserId,
    businessName: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  });
  await assertFails(forgedBatch.commit());
});

test("an idle tasker can switch to employer mode atomically", async () => {
  const db = dbFor(WORKER_ID);
  const batch = writeBatch(db);
  const updatedAt = "2026-01-02T00:00:00.000Z";
  await makeUnverifiedForReview(WORKER_ID);

  batch.update(doc(db, "users", WORKER_ID), { role: "client", updatedAt });
  batch.set(doc(db, "publicProfiles", WORKER_ID), {
    ...publicProfile(WORKER_ID, "worker"),
    role: "client",
    updatedAt
  });
  batch.set(doc(db, "clientProfiles", WORKER_ID), {
    userId: WORKER_ID,
    businessName: "",
    updatedAt
  }, { merge: true });

  await assertSucceeds(batch.commit());
});

test("an idle employer can switch to tasker mode atomically", async () => {
  const db = dbFor(CLIENT_ID);
  const batch = writeBatch(db);
  const updatedAt = "2026-01-02T00:00:00.000Z";
  await makeUnverifiedForReview(CLIENT_ID);

  batch.update(doc(db, "users", CLIENT_ID), {
    role: "worker",
    availabilityStatus: "Available",
    availability: "Available",
    verificationStatus: "Pending Verification",
    preferredRadiusKm: 5,
    updatedAt
  });
  batch.set(doc(db, "publicProfiles", CLIENT_ID), {
    ...publicProfile(CLIENT_ID, "client"),
    role: "worker",
    availabilityStatus: "Available",
    availability: "Available",
    verificationStatus: "Pending Verification",
    updatedAt
  });
  batch.set(doc(db, "workerProfiles", CLIENT_ID), {
    userId: CLIENT_ID,
    availabilityStatus: "Available",
    availability: "Available",
    verificationStatus: "Pending Verification",
    preferredRadiusKm: 5,
    updatedAt
  }, { merge: true });

  await assertSucceeds(batch.commit());
});

test("only a client can create an open task owned by that client", async () => {
  const clientDb = dbFor(CLIENT_ID);
  const workerDb = dbFor(WORKER_ID);

  const batch = writeBatch(clientDb);
  batch.set(doc(clientDb, "tasks", TASK_ID), taskData({ paymentStatus: "Pending" }));
  batch.set(doc(clientDb, "payments", TASK_ID), {
    id: TASK_ID,
    taskId: TASK_ID,
    clientId: CLIENT_ID,
    paymentMethod: "Cash",
    paymentStatus: "Pending",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  });
  await assertSucceeds(batch.commit());
  await assertFails(
    setDoc(doc(workerDb, "tasks", "worker-task"), taskData({ clientId: WORKER_ID }))
  );
  await assertFails(
    setDoc(doc(clientDb, "tasks", "invalid-location"), taskData({ latitude: 200 }))
  );
  const outsideBacolodId = "outside-bacolod";
  const outsideBacolod = writeBatch(clientDb);
  outsideBacolod.set(doc(clientDb, "tasks", outsideBacolodId), taskData({
    latitude: 14.5995,
    longitude: 120.9842
  }));
  outsideBacolod.set(doc(clientDb, "payments", outsideBacolodId), {
    id: outsideBacolodId,
    taskId: outsideBacolodId,
    clientId: CLIENT_ID,
    paymentMethod: "Cash",
    paymentStatus: "Pending",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  });
  await assertFails(outsideBacolod.commit());
  await assertFails(updateDoc(doc(clientDb, "tasks", TASK_ID), {
    latitude: 10.7,
    longitude: 122.96,
    updatedAt: "2026-01-01T00:01:00.000Z"
  }));
});

test("publishing can atomically create the task and payment while removing its owner draft", async () => {
  const clientDb = dbFor(CLIENT_ID);
  const draftRef = doc(clientDb, "taskDrafts", "publish-draft");
  const now = "2026-01-01T00:00:00.000Z";
  await assertSucceeds(setDoc(draftRef, {
    clientId: CLIENT_ID,
    formData: { title: "Repair a sink" },
    currentStep: 3,
    completionPercent: 100,
    createdAt: now,
    updatedAt: now
  }));

  const taskId = "draft-published-task";
  const batch = writeBatch(clientDb);
  batch.set(doc(clientDb, "tasks", taskId), taskData({ paymentStatus: "Pending" }));
  batch.set(doc(clientDb, "payments", taskId), {
    id: taskId,
    taskId,
    clientId: CLIENT_ID,
    paymentMethod: "Cash",
    paymentStatus: "Pending",
    createdAt: now,
    updatedAt: now
  });
  batch.delete(draftRef);
  await assertSucceeds(batch.commit());
  assert.equal((await getDoc(draftRef)).exists(), false);
  assert.equal((await getDoc(doc(clientDb, "tasks", taskId))).exists(), true);
  assert.equal((await getDoc(doc(clientDb, "payments", taskId))).exists(), true);
});

test("an unsettled TASKLINK fee lock blocks direct new-task creation", async () => {
  const taskId = "fee-locked-task";
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "users", CLIENT_ID), { unsettledPlatformFeeCount: 1 });
  });
  const clientDb = dbFor(CLIENT_ID);
  const batch = writeBatch(clientDb);
  batch.set(doc(clientDb, "tasks", taskId), taskData({ paymentStatus: "Pending" }));
  batch.set(doc(clientDb, "payments", taskId), {
    id: taskId,
    taskId,
    clientId: CLIENT_ID,
    paymentMethod: "Cash",
    paymentStatus: "Pending",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  });
  await assertFails(batch.commit());
});

test("platform-fee records are participant-private and immutable outside trusted payment backends", async () => {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "platformFees", TASK_ID), {
      taskId: TASK_ID,
      employerId: CLIENT_ID,
      workerId: WORKER_ID,
      status: "submitted_for_review",
      feeCentavos: 2500,
      verifiedCollectedCentavos: 0
    });
  });
  const clientDb = dbFor(CLIENT_ID);
  const workerDb = dbFor(WORKER_ID);
  const outsiderDb = dbFor(OUTSIDER_ID);
  const adminDb = dbFor(ADMIN_ID, { admin: true });
  const superadminDb = dbFor(SUPERADMIN_ID, { superadmin: true });

  await assertSucceeds(getDoc(doc(clientDb, "platformFees", TASK_ID)));
  await assertFails(getDoc(doc(adminDb, "platformFees", TASK_ID)));
  await assertSucceeds(getDoc(doc(superadminDb, "platformFees", TASK_ID)));
  await assertFails(getDoc(doc(workerDb, "platformFees", TASK_ID)));
  await assertFails(getDoc(doc(outsiderDb, "platformFees", TASK_ID)));
  await assertFails(updateDoc(doc(clientDb, "platformFees", TASK_ID), { status: "verified" }));
  await assertFails(updateDoc(doc(workerDb, "platformFees", TASK_ID), { status: "verified" }));
  await assertFails(updateDoc(doc(adminDb, "platformFees", TASK_ID), { status: "verified" }));
});

test("a pending TASKLINK fee prevents a direct active-work transition", async () => {
  await seedWorkflowTask({
    status: "Accepted",
    workerId: WORKER_ID,
    applicantIds: [WORKER_ID],
    paymentStatus: "Pending"
  });
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "platformFees", TASK_ID), {
      taskId: TASK_ID,
      employerId: CLIENT_ID,
      workerId: WORKER_ID,
      status: "pending_payment"
    });
  });
  const workerDb = dbFor(WORKER_ID);
  await assertFails(updateDoc(doc(workerDb, "tasks", TASK_ID), {
    status: "In Progress",
    startedAt: "2026-01-01T00:15:00.000Z",
    updatedAt: "2026-01-01T00:15:00.000Z"
  }));
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "platformFees", TASK_ID), { status: "verified" });
  });
  await assertSucceeds(updateDoc(doc(workerDb, "tasks", TASK_ID), {
    status: "In Progress",
    startedAt: "2026-01-01T00:15:00.000Z",
    updatedAt: "2026-01-01T00:15:00.000Z"
  }));
});

test("direct worker GCash payment remains separate and completes only after both participants confirm", async () => {
  const workerDb = dbFor(WORKER_ID);
  const clientDb = dbFor(CLIENT_ID);
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, "tasks", TASK_ID), taskData({
        status: "In Progress",
        workerId: WORKER_ID,
        applicantIds: [WORKER_ID],
        selectedMatchId: `${TASK_ID}_${WORKER_ID}`,
        agreedAmount: "1200",
        paymentMethod: "GCash link",
        paymentStatus: "Pending"
      })),
      setDoc(doc(db, "payments", TASK_ID), {
        id: TASK_ID, taskId: TASK_ID, clientId: CLIENT_ID, workerId: WORKER_ID,
        agreedAmount: "1200", paymentMethod: "GCash link", paymentStatus: "Pending",
        createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z"
      })
    ]);
  });

  const detailsAt = "2026-01-01T01:00:00.000Z";
  let batch = writeBatch(workerDb);
  batch.update(doc(workerDb, "tasks", TASK_ID), { status: "Pending Approval", workerFinishedAt: detailsAt, updatedAt: detailsAt });
  batch.update(doc(workerDb, "payments", TASK_ID), {
    gcashRecipientMobile: "09171234567", gcashDetailsConfirmedAt: detailsAt, updatedAt: detailsAt
  });
  await assertSucceeds(batch.commit());

  const sentAt = "2026-01-01T01:05:00.000Z";
  batch = writeBatch(clientDb);
  batch.update(doc(clientDb, "tasks", TASK_ID), { paymentStatus: "Awaiting Worker Confirmation", clientConfirmedAt: sentAt, updatedAt: sentAt });
  batch.update(doc(clientDb, "payments", TASK_ID), {
    paymentStatus: "Awaiting Worker Confirmation", clientConfirmedAt: sentAt,
    gcashPaymentSentAt: sentAt, gcashTransactionReference: "GCASH-REFERENCE", updatedAt: sentAt
  });
  await assertSucceeds(batch.commit());

  const receivedAt = "2026-01-01T01:10:00.000Z";
  const outsiderDb = dbFor(OUTSIDER_ID);
  await assertFails(updateDoc(doc(outsiderDb, "payments", TASK_ID), {
    paymentStatus: "Verified", workerConfirmedAt: receivedAt, gcashPaymentReceivedAt: receivedAt, updatedAt: receivedAt
  }));

  batch = writeBatch(workerDb);
  batch.update(doc(workerDb, "tasks", TASK_ID), { paymentStatus: "Verified", workerConfirmedAt: receivedAt, updatedAt: receivedAt });
  batch.update(doc(workerDb, "payments", TASK_ID), {
    paymentStatus: "Verified", workerConfirmedAt: receivedAt, gcashPaymentReceivedAt: receivedAt, updatedAt: receivedAt
  });
  await assertSucceeds(batch.commit());

});

test("workers can save a stable service area and private live location metadata", async () => {
  const workerDb = dbFor(WORKER_ID);
  await assertSucceeds(updateDoc(doc(workerDb, "users", WORKER_ID), {
    serviceAreaLatitude: 10.6765,
    serviceAreaLongitude: 122.9509,
    serviceAreaUpdatedAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.500Z"
  }));
  await assertFails(updateDoc(doc(workerDb, "users", WORKER_ID), {
    serviceAreaLatitude: -100,
    serviceAreaLongitude: 122.9509,
    serviceAreaUpdatedAt: "2026-01-01T00:00:00.750Z",
    updatedAt: "2026-01-01T00:00:00.750Z"
  }));
  await assertSucceeds(updateDoc(doc(workerDb, "users", WORKER_ID), {
    currentLatitude: 10.6765,
    currentLongitude: 122.9509,
    locationUpdatedAt: "2026-01-01T00:00:00.000Z",
    locationAccuracyMeters: 15,
    locationSource: "device",
    updatedAt: "2026-01-01T00:00:01.000Z"
  }));
  await assertSucceeds(updateDoc(doc(workerDb, "users", WORKER_ID), {
    preferredRadiusKm: 10,
    updatedAt: "2026-01-01T00:00:01.750Z"
  }));
  await assertFails(updateDoc(doc(workerDb, "users", WORKER_ID), {
    preferredRadiusKm: 100,
    updatedAt: "2026-01-01T00:00:01.800Z"
  }));
  await assertSucceeds(updateDoc(doc(workerDb, "users", WORKER_ID), {
    currentLatitude: 10.6766,
    currentLongitude: 122.951,
    locationUpdatedAt: "2026-01-01T00:00:01.500Z",
    locationAccuracyMeters: deleteField(),
    locationSource: "manual",
    updatedAt: "2026-01-01T00:00:01.500Z"
  }));
  await assertFails(updateDoc(doc(workerDb, "users", WORKER_ID), {
    currentLatitude: -100,
    currentLongitude: 122.9509,
    locationUpdatedAt: "2026-01-01T00:00:02.000Z",
    locationSource: "manual",
    updatedAt: "2026-01-01T00:00:02.000Z"
  }));
});

test("an accepted worker can share a live marker only with the assigned employer", async () => {
  await seedWorkflowTask({
    status: "Accepted",
    applicantIds: [WORKER_ID],
    workerId: WORKER_ID,
    selectedMatchId: `${TASK_ID}_${WORKER_ID}`
  });
  const workerDb = dbFor(WORKER_ID);
  const clientDb = dbFor(CLIENT_ID);
  const outsiderDb = dbFor(OUTSIDER_ID);
  const liveLocation = doc(workerDb, "tasks", TASK_ID, "liveLocation", "current");
  const payload = {
    workerId: WORKER_ID,
    latitude: 10.6765,
    longitude: 122.9509,
    accuracyMeters: 15,
    capturedAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z"
  };

  await assertSucceeds(setDoc(liveLocation, payload));
  await assertSucceeds(getDoc(doc(clientDb, "tasks", TASK_ID, "liveLocation", "current")));
  await assertFails(getDoc(doc(outsiderDb, "tasks", TASK_ID, "liveLocation", "current")));
  await assertFails(setDoc(doc(clientDb, "tasks", TASK_ID, "liveLocation", "current"), payload));

  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "tasks", TASK_ID), { status: "Pending Approval" });
  });
  await assertFails(getDoc(doc(clientDb, "tasks", TASK_ID, "liveLocation", "current")));
  await assertSucceeds(deleteDoc(liveLocation));
});

test("clients cannot fan out a new-task notification to an unrelated worker", async () => {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "tasks", TASK_ID), taskData());
  });
  const clientDb = dbFor(CLIENT_ID);
  await assertFails(setDoc(doc(clientDb, "notifications", "broad-notification"), {
    userId: OUTSIDER_ID,
    taskId: TASK_ID,
    createdBy: CLIENT_ID,
    notificationType: "Nearby task",
    message: "New task",
    readStatus: false,
    createdAt: "2026-01-01T00:00:01.000Z"
  }));
});

test("a worker can apply atomically but cannot assign themselves", async () => {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "tasks", TASK_ID), taskData());
  });

  const workerDb = dbFor(WORKER_ID);
  await assertFails(setDoc(doc(workerDb, "taskMatches", `${TASK_ID}_${WORKER_ID}`), {
    taskId: TASK_ID,
    clientId: CLIENT_ID,
    workerId: WORKER_ID,
    acceptanceStatus: "Applied",
    matchScore: 100,
    createdAt: "2026-01-01T00:00:00.000Z"
  }));
  const batch = writeBatch(workerDb);
  batch.update(doc(workerDb, "tasks", TASK_ID), {
    applicantIds: [WORKER_ID],
    status: "Applied",
    lastApplicationWorkerId: WORKER_ID,
    lastApplicationMatchId: `${TASK_ID}_${WORKER_ID}`,
    lastApplicationAction: "Applied",
    updatedAt: "2026-01-01T00:01:00.000Z"
  });
  batch.set(doc(workerDb, "taskMatches", `${TASK_ID}_${WORKER_ID}`), {
    taskId: TASK_ID,
    clientId: CLIENT_ID,
    workerId: WORKER_ID,
    acceptanceStatus: "Applied",
    createdAt: "2026-01-01T00:00:00.000Z"
  });

  await assertSucceeds(batch.commit());
  await assertFails(
    updateDoc(doc(workerDb, "tasks", TASK_ID), {
      status: "Accepted",
      workerId: WORKER_ID,
      acceptedAt: "2026-01-01T01:00:00.000Z"
    })
  );
});

test("beta applications remain open when a tasker is not a recommended capability match", async () => {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, "tasks", TASK_ID), taskData({ requiredCapability: "Laundry" })),
      updateDoc(doc(db, "users", WORKER_ID), { capabilities: [], skills: [] })
    ]);
  });

  const workerDb = dbFor(WORKER_ID);
  const matchId = `${TASK_ID}_${WORKER_ID}`;
  const now = "2026-01-01T00:01:00.000Z";
  const apply = () => {
    const batch = writeBatch(workerDb);
    batch.update(doc(workerDb, "tasks", TASK_ID), {
      applicantIds: [WORKER_ID],
      status: "Applied",
      lastApplicationWorkerId: WORKER_ID,
      lastApplicationMatchId: matchId,
      lastApplicationAction: "Applied",
      updatedAt: now
    });
    batch.set(doc(workerDb, "taskMatches", matchId), {
      id: matchId,
      taskId: TASK_ID,
      clientId: CLIENT_ID,
      workerId: WORKER_ID,
      acceptanceStatus: "Applied",
      createdAt: now,
      updatedAt: now
    });
    return batch.commit();
  };

  await assertSucceeds(apply());
});

test("a tasker can apply to different tasks posted by the same employer", async () => {
  const secondTaskId = "task-2";
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, "tasks", TASK_ID), taskData()),
      setDoc(doc(db, "tasks", secondTaskId), taskData({ title: "Repair another sink" }))
    ]);
  });

  const workerDb = dbFor(WORKER_ID);
  for (const [index, taskId] of [TASK_ID, secondTaskId].entries()) {
    const now = `2026-01-01T00:0${index + 1}:00.000Z`;
    const matchId = `${taskId}_${WORKER_ID}`;
    const batch = writeBatch(workerDb);
    batch.update(doc(workerDb, "tasks", taskId), {
      applicantIds: [WORKER_ID],
      status: "Applied",
      lastApplicationWorkerId: WORKER_ID,
      lastApplicationMatchId: matchId,
      lastApplicationAction: "Applied",
      updatedAt: now
    });
    batch.set(doc(workerDb, "taskMatches", matchId), {
      id: matchId,
      taskId,
      clientId: CLIENT_ID,
      workerId: WORKER_ID,
      acceptanceStatus: "Applied",
      createdAt: now,
      updatedAt: now
    });
    await assertSucceeds(batch.commit());
  }

  const [firstTask, secondTask] = await Promise.all([
    getDoc(doc(workerDb, "tasks", TASK_ID)),
    getDoc(doc(workerDb, "tasks", secondTaskId))
  ]);
  assert.deepEqual(firstTask.data().applicantIds, [WORKER_ID]);
  assert.deepEqual(secondTask.data().applicantIds, [WORKER_ID]);
});

test("a pending-verification worker cannot apply to a legacy open task", async () => {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const legacyTask = taskData({ applicantIds: null, workerId: null });
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, "tasks", TASK_ID), legacyTask),
      setDoc(doc(db, "users", WORKER_ID), {
        ...user(WORKER_ID, "worker"),
        accountStatus: "Pending",
        verificationStatus: "Pending Verification",
        activeTaskId: null
      })
    ]);
  });

  const workerDb = dbFor(WORKER_ID);
  const matchId = `${TASK_ID}_${WORKER_ID}`;
  const now = "2026-01-01T00:01:00.000Z";
  await assertFails(runTransaction(workerDb, async (transaction) => {
    const taskRef = doc(workerDb, "tasks", TASK_ID);
    const workerRef = doc(workerDb, "users", WORKER_ID);
    const [taskSnapshot, workerSnapshot] = await Promise.all([
      transaction.get(taskRef),
      transaction.get(workerRef)
    ]);
    assert.equal(taskSnapshot.exists(), true);
    assert.equal(workerSnapshot.exists(), true);
    transaction.set(doc(workerDb, "taskMatches", matchId), {
      id: matchId,
      taskId: TASK_ID,
      clientId: CLIENT_ID,
      workerId: WORKER_ID,
      acceptanceStatus: "Applied",
      createdAt: now,
      updatedAt: now
    });
    transaction.update(taskRef, {
      applicantIds: [WORKER_ID],
      status: "Applied",
      lastApplicationWorkerId: WORKER_ID,
      lastApplicationMatchId: matchId,
      lastApplicationAction: "Applied",
      updatedAt: now
    });
  }));
});

test("assigned participants can store private receipt chunks in Firestore without exposing them", async () => {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, "tasks", TASK_ID), taskData({
        status: "Accepted",
        workerId: WORKER_ID,
        applicantIds: [WORKER_ID],
        paymentStatus: "Pending"
      })),
      setDoc(doc(db, "payments", TASK_ID), {
        id: TASK_ID,
        taskId: TASK_ID,
        clientId: CLIENT_ID,
        workerId: WORKER_ID,
        paymentMethod: "Cash",
        paymentStatus: "Pending",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z"
      })
    ]);
  });

  const createdAt = "2026-01-01T01:00:00.000Z";
  const uploadReceipt = async (actorId, party) => {
    const actorDb = dbFor(actorId);
    const proofRef = doc(actorDb, "paymentProofFiles", TASK_ID, "uploads", party);
    await assertSucceeds(setDoc(proofRef, {
      taskId: TASK_ID,
      party,
      uploaderId: actorId,
      fileName: `${party}-receipt.jpg`,
      mimeType: "image/jpeg",
      byteSize: 6,
      encodedSize: 8,
      chunkCount: 2,
      version: `${party}-v1`,
      status: "ready",
      createdAt
    }));
    for (let index = 0; index < 2; index += 1) {
      const chunkId = index.toString().padStart(3, "0");
      await assertSucceeds(setDoc(doc(proofRef, "chunks", chunkId), {
        id: chunkId,
        taskId: TASK_ID,
        party,
        uploaderId: actorId,
        index,
        version: `${party}-v1`,
        data: index === 0 ? "YWJj" : "ZGVm",
        createdAt
      }));
    }
    return proofRef;
  };

  const clientProofRef = await uploadReceipt(CLIENT_ID, "client");
  const workerProofRef = await uploadReceipt(WORKER_ID, "worker");
  await assertSucceeds(getDoc(clientProofRef));
  await assertSucceeds(getDocs(collection(workerProofRef, "chunks")));
  await assertSucceeds(getDoc(doc(dbFor(CLIENT_ID), "paymentProofFiles", TASK_ID, "uploads", "worker")));
  await assertFails(getDoc(doc(dbFor(ADMIN_ID, { admin: true }), "paymentProofFiles", TASK_ID, "uploads", "client")));
  await assertSucceeds(getDoc(doc(dbFor(SUPERADMIN_ID, { superadmin: true }), "paymentProofFiles", TASK_ID, "uploads", "client")));
  await assertFails(getDoc(doc(dbFor(OUTSIDER_ID), "paymentProofFiles", TASK_ID, "uploads", "client")));

  const workerDb = dbFor(WORKER_ID);
  let attachProof = writeBatch(workerDb);
  attachProof.update(doc(workerDb, "tasks", TASK_ID), {
    workerProofOfPaymentUrl: `firestorePaymentProofs/${TASK_ID}/worker`,
    workerProofSubmittedAt: createdAt,
    updatedAt: createdAt
  });
  attachProof.update(doc(workerDb, "payments", TASK_ID), {
    workerProofOfPaymentUrl: `firestorePaymentProofs/${TASK_ID}/worker`,
    workerProofSubmittedAt: createdAt,
    updatedAt: createdAt
  });
  await assertSucceeds(attachProof.commit());

  const clientDb = dbFor(CLIENT_ID);
  attachProof = writeBatch(clientDb);
  attachProof.update(doc(clientDb, "tasks", TASK_ID), {
    paymentStatus: "Submitted",
    proofOfPaymentUrl: `firestorePaymentProofs/${TASK_ID}/client`,
    clientConfirmedAt: createdAt,
    updatedAt: createdAt
  });
  attachProof.update(doc(clientDb, "payments", TASK_ID), {
    paymentStatus: "Submitted",
    proofOfPaymentUrl: `firestorePaymentProofs/${TASK_ID}/client`,
    clientConfirmedAt: createdAt,
    updatedAt: createdAt
  });
  // Cash payment state changes are now trusted-server-only. Uploaded evidence
  // remains private above, but it cannot be used to bypass the PIN workflow.
  await assertFails(attachProof.commit());

  const outsiderDb = dbFor(OUTSIDER_ID);
  await assertFails(setDoc(doc(outsiderDb, "paymentProofFiles", TASK_ID, "uploads", "worker"), {
    taskId: TASK_ID,
    party: "worker",
    uploaderId: OUTSIDER_ID,
    fileName: "forged.jpg",
    mimeType: "image/jpeg",
    byteSize: 3,
    encodedSize: 4,
    chunkCount: 1,
    version: "forged-v1",
    status: "ready",
    createdAt
  }));
});

test("employers can upload platform-fee receipt chunks before worker acceptance", async () => {
  const createdAt = "2026-01-01T01:00:00.000Z";
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "tasks", TASK_ID), taskData({
      status: "Applied",
      workerId: WORKER_ID,
      applicantIds: [WORKER_ID],
      paymentStatus: "Pending",
      updatedAt: createdAt
    }));
  });

  const clientDb = dbFor(CLIENT_ID);
  const proofRef = doc(clientDb, "paymentProofFiles", TASK_ID, "uploads", "platform-fee");
  await assertSucceeds(setDoc(proofRef, {
    taskId: TASK_ID,
    party: "platform-fee",
    uploaderId: CLIENT_ID,
    fileName: "tasklink-fee-receipt.jpg",
    mimeType: "image/jpeg",
    byteSize: 3,
    encodedSize: 4,
    chunkCount: 1,
    version: "platform-fee-v1",
    status: "ready",
    createdAt
  }));
  await assertSucceeds(setDoc(doc(proofRef, "chunks", "000"), {
    id: "000",
    taskId: TASK_ID,
    party: "platform-fee",
    uploaderId: CLIENT_ID,
    index: 0,
    version: "platform-fee-v1",
    data: "YWJj",
    createdAt
  }));
});

test("client and worker accounts can complete the full canonical task lifecycle", async () => {
  const clientDb = dbFor(CLIENT_ID);
  const workerDb = dbFor(WORKER_ID);
  const taskRef = doc(clientDb, "tasks", TASK_ID);
  const paymentRef = doc(clientDb, "payments", TASK_ID);
  const matchId = `${TASK_ID}_${WORKER_ID}`;

  let now = "2026-01-01T00:00:00.000Z";
  let batch = writeBatch(clientDb);
  batch.set(taskRef, taskData({ paymentStatus: "Pending", updatedAt: now }));
  batch.set(paymentRef, {
    id: TASK_ID,
    taskId: TASK_ID,
    clientId: CLIENT_ID,
    paymentMethod: "Cash",
    paymentStatus: "Pending",
    createdAt: now,
    updatedAt: now
  });
  await assertSucceeds(batch.commit());

  now = "2026-01-01T00:05:00.000Z";
  batch = writeBatch(workerDb);
  batch.set(doc(workerDb, "taskMatches", matchId), {
    id: matchId,
    taskId: TASK_ID,
    clientId: CLIENT_ID,
    workerId: WORKER_ID,
    acceptanceStatus: "Applied",
    createdAt: now,
    updatedAt: now
  });
  batch.update(doc(workerDb, "tasks", TASK_ID), {
    applicantIds: [WORKER_ID],
    status: "Applied",
    lastApplicationWorkerId: WORKER_ID,
    lastApplicationMatchId: matchId,
    lastApplicationAction: "Applied",
    updatedAt: now
  });
  await assertSucceeds(batch.commit());

  now = "2026-01-01T00:10:00.000Z";
  batch = writeBatch(clientDb);
  batch.update(taskRef, {
    status: "Accepted",
    workerId: WORKER_ID,
    applicantIds: [WORKER_ID],
    selectedMatchId: matchId,
    agreedAmount: "1200",
    acceptedAt: now,
    updatedAt: now
  });
  batch.update(paymentRef, { workerId: WORKER_ID, agreedAmount: "1200", updatedAt: now });
  batch.update(doc(clientDb, "taskMatches", matchId), {
    acceptanceStatus: "Accepted",
    hiredAt: now,
    updatedAt: now
  });
  batch.update(doc(clientDb, "users", WORKER_ID), {
    availabilityStatus: "Busy",
    availability: "Busy",
    activeTaskId: TASK_ID,
    updatedAt: now
  });
  batch.update(doc(clientDb, "workerProfiles", WORKER_ID), {
    availabilityStatus: "Busy",
    availability: "Busy",
    updatedAt: now
  });
  batch.update(doc(clientDb, "publicProfiles", WORKER_ID), {
    availabilityStatus: "Busy",
    availability: "Busy",
    updatedAt: now
  });
  // Worker selection is handled by the trusted acceptance endpoint. A client
  // batch must fail; then seed the trusted result to exercise the remaining
  // client/worker lifecycle transitions below.
  await assertFails(batch.commit());
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const trustedDb = context.firestore();
    const trustedAcceptance = writeBatch(trustedDb);
    trustedAcceptance.update(doc(trustedDb, "tasks", TASK_ID), {
      status: "Accepted", workerId: WORKER_ID, applicantIds: [WORKER_ID], selectedMatchId: matchId,
      agreedAmount: "1200", acceptedAt: now, updatedAt: now
    });
    trustedAcceptance.update(doc(trustedDb, "payments", TASK_ID), { workerId: WORKER_ID, agreedAmount: "1200", updatedAt: now });
    trustedAcceptance.update(doc(trustedDb, "taskMatches", matchId), { acceptanceStatus: "Accepted", hiredAt: now, updatedAt: now });
    trustedAcceptance.update(doc(trustedDb, "users", WORKER_ID), {
      availabilityStatus: "Busy", availability: "Busy", activeTaskId: TASK_ID, updatedAt: now
    });
    trustedAcceptance.update(doc(trustedDb, "workerProfiles", WORKER_ID), {
      availabilityStatus: "Busy", availability: "Busy", updatedAt: now
    });
    trustedAcceptance.update(doc(trustedDb, "publicProfiles", WORKER_ID), {
      availabilityStatus: "Busy", availability: "Busy", updatedAt: now
    });
    await trustedAcceptance.commit();
  });

  now = "2026-01-01T00:15:00.000Z";
  await assertSucceeds(updateDoc(doc(workerDb, "tasks", TASK_ID), {
    status: "In Progress",
    startedAt: now,
    updatedAt: now
  }));
  now = "2026-01-01T01:15:00.000Z";
  await assertSucceeds(updateDoc(doc(workerDb, "tasks", TASK_ID), {
    status: "Pending Approval",
    workerFinishedAt: now,
    updatedAt: now
  }));

  now = "2026-01-01T01:18:00.000Z";
  batch = writeBatch(workerDb);
  batch.update(doc(workerDb, "tasks", TASK_ID), {
    workerProofOfPaymentUrl: `paymentProofs/${TASK_ID}/worker-receipt.png`,
    workerProofOfPaymentText: "Receipt acknowledged by tasker",
    workerProofSubmittedAt: now,
    updatedAt: now
  });
  batch.update(doc(workerDb, "payments", TASK_ID), {
    workerProofOfPaymentUrl: `paymentProofs/${TASK_ID}/worker-receipt.png`,
    workerProofOfPaymentText: "Receipt acknowledged by tasker",
    workerProofSubmittedAt: now,
    updatedAt: now
  });
  await assertSucceeds(batch.commit());

  const workerProofOutsiderDb = dbFor(OUTSIDER_ID);
  const forgedWorkerProof = writeBatch(workerProofOutsiderDb);
  forgedWorkerProof.update(doc(workerProofOutsiderDb, "tasks", TASK_ID), {
    workerProofOfPaymentUrl: `paymentProofs/${TASK_ID}/outsider.png`,
    workerProofSubmittedAt: now,
    updatedAt: now
  });
  forgedWorkerProof.update(doc(workerProofOutsiderDb, "payments", TASK_ID), {
    workerProofOfPaymentUrl: `paymentProofs/${TASK_ID}/outsider.png`,
    workerProofSubmittedAt: now,
    updatedAt: now
  });
  await assertFails(forgedWorkerProof.commit());

  now = "2026-01-01T01:20:00.000Z";
  const textOnlyConfirmation = writeBatch(clientDb);
  textOnlyConfirmation.update(taskRef, {
    paymentStatus: "Submitted",
    proofOfPaymentText: "Cash confirmed by client",
    clientConfirmedAt: now,
    updatedAt: now
  });
  textOnlyConfirmation.update(paymentRef, {
    paymentStatus: "Submitted",
    proofOfPaymentText: "Cash confirmed by client",
    clientConfirmedAt: now,
    updatedAt: now
  });
  await assertFails(textOnlyConfirmation.commit());

  // The trusted Cash PIN backend records the employer acknowledgement. Seed its
  // result so the remainder of this lifecycle can cover final task completion.
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      updateDoc(doc(db, "tasks", TASK_ID), { paymentStatus: "Awaiting Worker Confirmation", clientConfirmedAt: now, updatedAt: now }),
      updateDoc(doc(db, "payments", TASK_ID), { paymentStatus: "Awaiting Worker Confirmation", clientConfirmedAt: now, cashPaymentMarkedPaidAt: now, updatedAt: now })
    ]);
  });

  // A direct client receipt submission remains blocked after the trusted
  // acknowledgement; it cannot create a competing Cash state.
  batch = writeBatch(clientDb);
  batch.update(taskRef, {
    paymentStatus: "Submitted",
    proofOfPaymentText: "Cash confirmed by client",
    proofOfPaymentUrl: `paymentProofs/${TASK_ID}/cash-receipt.png`,
    clientConfirmedAt: now,
    updatedAt: now
  });
  batch.update(paymentRef, {
    paymentStatus: "Submitted",
    proofOfPaymentText: "Cash confirmed by client",
    proofOfPaymentUrl: `paymentProofs/${TASK_ID}/cash-receipt.png`,
    clientConfirmedAt: now,
    updatedAt: now
  });
  await assertFails(batch.commit());

  const workerConfirmedAt = "2026-01-01T01:22:00.000Z";
  const outsiderDb = dbFor(OUTSIDER_ID);
  const forgedConfirmation = writeBatch(outsiderDb);
  forgedConfirmation.update(doc(outsiderDb, "tasks", TASK_ID), {
    paymentStatus: "Verified",
    workerConfirmedAt,
    updatedAt: workerConfirmedAt
  });
  forgedConfirmation.update(doc(outsiderDb, "payments", TASK_ID), {
    paymentStatus: "Verified",
    workerConfirmedAt,
    updatedAt: workerConfirmedAt
  });
  await assertFails(forgedConfirmation.commit());

  batch = writeBatch(workerDb);
  batch.update(doc(workerDb, "tasks", TASK_ID), {
    paymentStatus: "Verified",
    workerConfirmedAt,
    updatedAt: workerConfirmedAt
  });
  batch.update(doc(workerDb, "payments", TASK_ID), {
    paymentStatus: "Verified",
    workerConfirmedAt,
    updatedAt: workerConfirmedAt
  });
  await assertFails(batch.commit());
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      updateDoc(doc(db, "tasks", TASK_ID), { paymentStatus: "Verified", workerConfirmedAt, updatedAt: workerConfirmedAt }),
      updateDoc(doc(db, "payments", TASK_ID), { paymentStatus: "Verified", workerConfirmedAt, cashPinConfirmedAt: workerConfirmedAt, cashPinUsedAt: workerConfirmedAt, updatedAt: workerConfirmedAt })
    ]);
  });

  now = "2026-01-01T01:25:00.000Z";
  batch = writeBatch(clientDb);
  batch.update(taskRef, { status: "Finished", finishedAt: now, updatedAt: now });
  batch.update(doc(clientDb, "users", WORKER_ID), {
    availabilityStatus: "Available",
    availability: "Available",
    activeTaskId: deleteField(),
    completedTasks: 1,
    updatedAt: now
  });
  batch.update(doc(clientDb, "workerProfiles", WORKER_ID), {
    availabilityStatus: "Available",
    availability: "Available",
    completedTasks: 1,
    updatedAt: now
  });
  batch.update(doc(clientDb, "publicProfiles", WORKER_ID), {
    availabilityStatus: "Available",
    availability: "Available",
    completedTasks: 1,
    updatedAt: now
  });
  await assertSucceeds(batch.commit());

  now = "2026-01-01T01:30:00.000Z";
  await assertSucceeds(updateDoc(taskRef, { status: "Archived", archivedAt: now, updatedAt: now }));
  assert.equal((await getDoc(taskRef)).data().status, "Archived");
  assert.equal((await getDoc(doc(workerDb, "users", WORKER_ID))).data().completedTasks, 1);
});

test("clients cannot bypass the trusted worker-selection transaction", async () => {
  await seedWorkflowTask();
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "users", WORKER_ID), { activeTaskId: null });
  });
  const db = dbFor(CLIENT_ID);
  const now = "2026-01-01T01:00:00.000Z";
  await assertFails(runTransaction(db, async (transaction) => {
    const taskRef = doc(db, "tasks", TASK_ID);
    const selectedMatchRef = doc(db, "taskMatches", `${TASK_ID}_${WORKER_ID}`);
    const rejectedMatchRef = doc(db, "taskMatches", `${TASK_ID}_${OUTSIDER_ID}`);
    const [taskSnapshot, selectedMatchSnapshot, publicProfileSnapshot, rejectedMatchSnapshot] = await Promise.all([
      transaction.get(taskRef),
      transaction.get(selectedMatchRef),
      transaction.get(doc(db, "publicProfiles", WORKER_ID)),
      transaction.get(rejectedMatchRef)
    ]);
    assert.equal(taskSnapshot.exists(), true);
    assert.equal(selectedMatchSnapshot.data().acceptanceStatus, "Applied");
    assert.equal(publicProfileSnapshot.exists(), true);
    assert.equal(rejectedMatchSnapshot.data().acceptanceStatus, "Applied");

    transaction.update(taskRef, {
      status: "Accepted",
      workerId: WORKER_ID,
      applicantIds: [WORKER_ID],
      selectedMatchId: `${TASK_ID}_${WORKER_ID}`,
      agreedAmount: "1200",
      acceptedAt: now,
      updatedAt: now
    });
    transaction.update(doc(db, "payments", TASK_ID), { workerId: WORKER_ID, agreedAmount: "1200", updatedAt: now });
    transaction.update(selectedMatchRef, { acceptanceStatus: "Accepted", hiredAt: now, updatedAt: now });
    transaction.update(rejectedMatchRef, { acceptanceStatus: "Rejected", rejectedAt: now, updatedAt: now });
    transaction.update(doc(db, "users", WORKER_ID), {
      availabilityStatus: "Busy",
      availability: "Busy",
      activeTaskId: TASK_ID,
      updatedAt: now
    });
    transaction.update(doc(db, "workerProfiles", WORKER_ID), {
      availabilityStatus: "Busy",
      availability: "Busy",
      updatedAt: now
    });
    transaction.update(doc(db, "publicProfiles", WORKER_ID), {
      availabilityStatus: "Busy",
      availability: "Busy",
      updatedAt: now
    });
    transaction.set(doc(db, "notifications", `${TASK_ID}_accepted_${WORKER_ID}`), {
      userId: WORKER_ID,
      taskId: TASK_ID,
      createdBy: CLIENT_ID,
      notificationType: "Application accepted",
      message: "Accepted",
      readStatus: false,
      createdAt: now
    });
    transaction.set(doc(db, "notifications", `${TASK_ID}_rejected_${OUTSIDER_ID}`), {
      userId: OUTSIDER_ID,
      taskId: TASK_ID,
      createdBy: CLIENT_ID,
      notificationType: "Application update",
      message: "Not selected",
      readStatus: false,
      createdAt: now
    });
  }));
  const [taskSnapshot, workerSnapshot, rejectedMatchSnapshot] = await Promise.all([
    getDoc(doc(db, "tasks", TASK_ID)),
    getDoc(doc(dbFor(WORKER_ID), "users", WORKER_ID)),
    getDoc(doc(db, "taskMatches", `${TASK_ID}_${OUTSIDER_ID}`))
  ]);
  assert.equal(taskSnapshot.data().status, "Applied");
  assert.notEqual(workerSnapshot.data().activeTaskId, TASK_ID);
  assert.equal(rejectedMatchSnapshot.data().acceptanceStatus, "Applied");
});

test("acceptance is denied when its required worker and payment writes are omitted", async () => {
  await seedWorkflowTask();
  const db = dbFor(CLIENT_ID);
  await assertFails(updateDoc(doc(db, "tasks", TASK_ID), {
    status: "Accepted",
    workerId: WORKER_ID,
    applicantIds: [WORKER_ID],
    selectedMatchId: `${TASK_ID}_${WORKER_ID}`,
    agreedAmount: "1200",
    acceptedAt: "2026-01-01T01:00:00.000Z",
    updatedAt: "2026-01-01T01:00:00.000Z"
  }));
});

test("a worker can withdraw only their active application and the task index follows the match", async () => {
  await seedWorkflowTask({ applicantIds: [WORKER_ID] });
  const db = dbFor(WORKER_ID);
  const now = "2026-01-01T01:00:00.000Z";
  const batch = writeBatch(db);
  batch.update(doc(db, "taskMatches", `${TASK_ID}_${WORKER_ID}`), {
    acceptanceStatus: "Withdrawn",
    withdrawnAt: now,
    updatedAt: now
  });
  batch.update(doc(db, "tasks", TASK_ID), {
    applicantIds: [],
    status: "Finding Workers",
    lastApplicationWorkerId: WORKER_ID,
    lastApplicationMatchId: `${TASK_ID}_${WORKER_ID}`,
    lastApplicationAction: "Withdrawn",
    updatedAt: now
  });
  batch.set(doc(db, "notifications", `${TASK_ID}_withdrawn_${WORKER_ID}`), {
    userId: CLIENT_ID,
    taskId: TASK_ID,
    createdBy: WORKER_ID,
    notificationType: "Application withdrawn",
    message: "Withdrawn",
    readStatus: false,
    createdAt: now
  });
  await assertSucceeds(batch.commit());
});

test("a client can reject one active application without changing the other match", async () => {
  await seedWorkflowTask();
  const db = dbFor(CLIENT_ID);
  const now = "2026-01-01T01:30:00.000Z";
  const batch = writeBatch(db);
  batch.update(doc(db, "taskMatches", `${TASK_ID}_${WORKER_ID}`), {
    acceptanceStatus: "Rejected",
    rejectedAt: now,
    updatedAt: now
  });
  batch.update(doc(db, "tasks", TASK_ID), {
    applicantIds: [OUTSIDER_ID],
    status: "Applied",
    lastApplicationWorkerId: WORKER_ID,
    lastApplicationMatchId: `${TASK_ID}_${WORKER_ID}`,
    lastApplicationAction: "Rejected",
    updatedAt: now
  });
  await assertSucceeds(batch.commit());

  const rejectedMatch = await getDoc(doc(dbFor(WORKER_ID), "taskMatches", `${TASK_ID}_${WORKER_ID}`));
  const remainingMatch = await getDoc(doc(db, "taskMatches", `${TASK_ID}_${OUTSIDER_ID}`));
  assert.equal(rejectedMatch.data().acceptanceStatus, "Rejected");
  assert.equal(remainingMatch.data().acceptanceStatus, "Applied");
});

test("the assigned worker can advance Accepted to In Progress to Pending Approval", async () => {
  await seedWorkflowTask({
    status: "Accepted",
    applicantIds: [WORKER_ID],
    workerId: WORKER_ID,
    selectedMatchId: `${TASK_ID}_${WORKER_ID}`
  });
  const db = dbFor(WORKER_ID);
  const startedAt = "2026-01-01T01:00:00.000Z";
  await assertSucceeds(updateDoc(doc(db, "tasks", TASK_ID), {
    status: "In Progress",
    startedAt,
    updatedAt: startedAt
  }));

  const workerFinishedAt = "2026-01-01T02:00:00.000Z";
  await assertSucceeds(updateDoc(doc(db, "tasks", TASK_ID), {
    status: "Pending Approval",
    workerFinishedAt,
    updatedAt: workerFinishedAt
  }));
  assert.equal((await getDoc(doc(db, "tasks", TASK_ID))).data().status, "Pending Approval");
});

test("the assigned worker can save check-in location and start with the workflow notification", async () => {
  await seedWorkflowTask({
    status: "Accepted",
    applicantIds: [WORKER_ID],
    workerId: WORKER_ID,
    selectedMatchId: `${TASK_ID}_${WORKER_ID}`
  });
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const adminDb = context.firestore();
    await Promise.all([
      deleteDoc(doc(adminDb, "workerProfiles", WORKER_ID)),
      updateDoc(doc(adminDb, "users", WORKER_ID), {
        address: deleteField(),
        rating: 5,
        ratingCount: 1,
        ratingTotal: 5
      }),
      updateDoc(doc(adminDb, "publicProfiles", WORKER_ID), {
        rating: 5,
        ratingCount: 1,
        ratingTotal: 5
      })
    ]);
  });
  const db = dbFor(WORKER_ID);
  const checkedAt = "2026-01-01T00:59:00.000Z";
  const locationBatch = writeBatch(db);
  locationBatch.update(doc(db, "users", WORKER_ID), {
    currentLatitude: 10.6765,
    currentLongitude: 122.9509,
    locationUpdatedAt: checkedAt,
    locationAccuracyMeters: 15,
    locationSource: "device",
    updatedAt: checkedAt
  });
  // Check-in coordinates belong only in the private users document. The start
  // flow must also work for a legacy tasker whose workerProfiles document is
  // missing instead of attempting a rules-rejected profile creation.
  await assertSucceeds(locationBatch.commit());

  const startedAt = "2026-01-01T01:00:00.000Z";
  await assertSucceeds(runTransaction(db, async (transaction) => {
    const taskRef = doc(db, "tasks", TASK_ID);
    await transaction.get(taskRef);
    transaction.update(taskRef, {
      status: "In Progress",
      startedAt,
      updatedAt: startedAt
    });
    transaction.set(doc(db, "notifications", `${TASK_ID}_in-progress_${CLIENT_ID}`), {
      userId: CLIENT_ID,
      taskId: TASK_ID,
      createdBy: WORKER_ID,
      notificationType: "Task status updated",
      message: "Repair a sink is now In Progress.",
      readStatus: false,
      createdAt: startedAt
    });
  }));

  const [taskSnapshot, publicProfileSnapshot] = await Promise.all([
    getDoc(doc(db, "tasks", TASK_ID)),
    getDoc(doc(db, "publicProfiles", WORKER_ID))
  ]);
  assert.equal(taskSnapshot.data().status, "In Progress");
  assert.equal(publicProfileSnapshot.data().rating, 5);
  assert.equal(publicProfileSnapshot.data().ratingCount, 1);
  assert.equal(publicProfileSnapshot.data().ratingTotal, 5);
});

test("wrong actors and skipped workflow states are denied at the data boundary", async () => {
  await seedWorkflowTask({
    status: "Accepted",
    applicantIds: [WORKER_ID],
    workerId: WORKER_ID,
    selectedMatchId: `${TASK_ID}_${WORKER_ID}`
  });
  const now = "2026-01-01T01:00:00.000Z";
  await assertFails(updateDoc(doc(dbFor(CLIENT_ID), "tasks", TASK_ID), {
    status: "In Progress",
    startedAt: now,
    updatedAt: now
  }));
  await assertFails(updateDoc(doc(dbFor(OUTSIDER_ID), "tasks", TASK_ID), {
    status: "In Progress",
    startedAt: now,
    updatedAt: now
  }));
  await assertFails(updateDoc(doc(dbFor(WORKER_ID), "tasks", TASK_ID), {
    status: "Pending Approval",
    workerFinishedAt: now,
    updatedAt: now
  }));
  await assertFails(updateDoc(doc(dbFor(CLIENT_ID), "tasks", TASK_ID), {
    status: "Expired",
    updatedAt: now
  }));
});

test("a client can archive only a finished task", async () => {
  await seedWorkflowTask({
    status: "Finished",
    applicantIds: [WORKER_ID],
    workerId: WORKER_ID,
    selectedMatchId: `${TASK_ID}_${WORKER_ID}`
  });
  const db = dbFor(CLIENT_ID);
  const now = "2026-01-01T03:00:00.000Z";
  await assertSucceeds(updateDoc(doc(db, "tasks", TASK_ID), {
    status: "Archived",
    archivedAt: now,
    updatedAt: now
  }));
  await assertFails(updateDoc(doc(dbFor(WORKER_ID), "tasks", TASK_ID), {
    status: "In Progress",
    startedAt: now,
    updatedAt: now
  }));
});

test("cancelling an open task also closes its active application matches", async () => {
  await seedWorkflowTask({ paymentStatus: "Pending" });
  const db = dbFor(CLIENT_ID);
  const now = "2026-01-01T01:00:00.000Z";
  const batch = writeBatch(db);
  batch.update(doc(db, "tasks", TASK_ID), cancellationData(now, CLIENT_ID, "client", "open"));
  batch.set(doc(db, "tasks", TASK_ID, "history", "cancellation"), cancellationHistory(now, CLIENT_ID, "client", "open"));
  await assertSucceeds(batch.commit());
  for (const workerId of [WORKER_ID, OUTSIDER_ID]) {
    await assertSucceeds(updateDoc(doc(db, "taskMatches", `${TASK_ID}_${workerId}`), {
      acceptanceStatus: "Cancelled",
      cancelledAt: now,
      updatedAt: now
    }));
  }
  assert.equal((await getDoc(doc(db, "tasks", TASK_ID))).data().status, "Cancelled");
});

test("cancellation status and its history record commit together", async () => {
  await seedWorkflowTask({ paymentStatus: "Pending" });
  const db = dbFor(CLIENT_ID);
  const now = "2026-01-01T01:00:00.000Z";
  const batch = writeBatch(db);
  batch.update(doc(db, "tasks", TASK_ID), cancellationData(now, CLIENT_ID, "client", "open"));
  batch.set(doc(db, "tasks", TASK_ID, "history", "cancellation"), cancellationHistory(now, CLIENT_ID, "client", "open"));
  await assertSucceeds(batch.commit());
  assert.equal((await getDoc(doc(db, "tasks", TASK_ID))).data().status, "Cancelled");
});

test("cancelling an assigned task releases the tasker atomically", async () => {
  await seedWorkflowTask({
    status: "Accepted",
    startedAt: "2026-01-01T01:30:00.000Z",
    applicantIds: [WORKER_ID],
    workerId: WORKER_ID,
    selectedMatchId: `${TASK_ID}_${WORKER_ID}`,
    agreedAmount: "1200",
    paymentStatus: "Pending"
  });
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      updateDoc(doc(db, "taskMatches", `${TASK_ID}_${WORKER_ID}`), { acceptanceStatus: "Accepted" }),
      updateDoc(doc(db, "users", WORKER_ID), {
        availabilityStatus: "Busy", availability: "Busy", activeTaskId: TASK_ID
      }),
      updateDoc(doc(db, "workerProfiles", WORKER_ID), {
        availabilityStatus: "Busy", availability: "Busy"
      }),
      updateDoc(doc(db, "publicProfiles", WORKER_ID), {
        availabilityStatus: "Busy", availability: "Busy"
      })
    ]);
  });
  const db = dbFor(CLIENT_ID);
  const now = "2026-01-01T02:00:00.000Z";
  const batch = writeBatch(db);
  batch.update(doc(db, "tasks", TASK_ID), cancellationData(now, CLIENT_ID, "client", "pre-check-in"));
  batch.set(doc(db, "tasks", TASK_ID, "history", "cancellation"), cancellationHistory(now, CLIENT_ID, "client", "pre-check-in"));
  await assertSucceeds(batch.commit());
  await assertSucceeds(updateDoc(doc(db, "taskMatches", `${TASK_ID}_${WORKER_ID}`), {
    acceptanceStatus: "Cancelled", cancelledAt: now, updatedAt: now
  }));
  await assertSucceeds(updateDoc(doc(db, "workerProfiles", WORKER_ID), {
    availabilityStatus: "Available", availability: "Available", updatedAt: now
  }));
  await assertSucceeds(updateDoc(doc(db, "publicProfiles", WORKER_ID), {
    availabilityStatus: "Available", availability: "Available", updatedAt: now
  }));
  await assertSucceeds(updateDoc(doc(db, "users", WORKER_ID), {
    availabilityStatus: "Available", availability: "Available", activeTaskId: deleteField(), updatedAt: now
  }));
  assert.equal((await getDoc(doc(db, "tasks", TASK_ID))).data().status, "Cancelled");
  assert.equal((await getDoc(doc(dbFor(WORKER_ID), "users", WORKER_ID))).data().activeTaskId, undefined);
});

test("an assigned worker can cancel before check-in with a reason and history", async () => {
  await seedWorkflowTask({
    status: "Accepted",
    startedAt: "2026-01-01T02:30:00.000Z",
    applicantIds: [WORKER_ID],
    workerId: WORKER_ID,
    selectedMatchId: `${TASK_ID}_${WORKER_ID}`,
    agreedAmount: "1200",
    paymentStatus: "Pending"
  });
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      updateDoc(doc(db, "taskMatches", `${TASK_ID}_${WORKER_ID}`), { acceptanceStatus: "Accepted" }),
      updateDoc(doc(db, "users", WORKER_ID), { availabilityStatus: "Busy", availability: "Busy", activeTaskId: TASK_ID }),
      updateDoc(doc(db, "workerProfiles", WORKER_ID), { availabilityStatus: "Busy", availability: "Busy" }),
      updateDoc(doc(db, "publicProfiles", WORKER_ID), { availabilityStatus: "Busy", availability: "Busy" })
    ]);
  });
  const db = dbFor(WORKER_ID);
  const now = "2026-01-01T03:00:00.000Z";
  const batch = writeBatch(db);
  batch.update(doc(db, "tasks", TASK_ID), cancellationData(now, WORKER_ID, "worker", "pre-check-in", "Unable to attend"));
  batch.set(doc(db, "tasks", TASK_ID, "history", "cancellation"), cancellationHistory(now, WORKER_ID, "worker", "pre-check-in", "Unable to attend"));
  await assertSucceeds(batch.commit());
  await assertSucceeds(updateDoc(doc(db, "taskMatches", `${TASK_ID}_${WORKER_ID}`), { acceptanceStatus: "Cancelled", cancelledAt: now, updatedAt: now }));
  await assertSucceeds(updateDoc(doc(db, "workerProfiles", WORKER_ID), { availabilityStatus: "Available", availability: "Available", updatedAt: now }));
  await assertSucceeds(updateDoc(doc(db, "publicProfiles", WORKER_ID), { availabilityStatus: "Available", availability: "Available", updatedAt: now }));
  await assertSucceeds(updateDoc(doc(db, "users", WORKER_ID), { availabilityStatus: "Available", availability: "Available", activeTaskId: deleteField(), updatedAt: now }));
});

test("a worker dispute atomically releases the tasker so another assignment can be accepted", async () => {
  await seedWorkflowTask({
    status: "In Progress",
    applicantIds: [WORKER_ID],
    workerId: WORKER_ID,
    selectedMatchId: `${TASK_ID}_${WORKER_ID}`
  });
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      updateDoc(doc(db, "users", WORKER_ID), {
        availabilityStatus: "Busy", availability: "Busy", activeTaskId: TASK_ID
      }),
      updateDoc(doc(db, "workerProfiles", WORKER_ID), {
        availabilityStatus: "Busy", availability: "Busy"
      }),
      updateDoc(doc(db, "publicProfiles", WORKER_ID), {
        availabilityStatus: "Busy", availability: "Busy"
      })
    ]);
  });
  const now = "2026-01-01T01:00:00.000Z";
  await assertFails(updateDoc(doc(dbFor(OUTSIDER_ID), "tasks", TASK_ID), {
    status: "Disputed",
    disputedAt: now,
    updatedAt: now
  }));
  await assertFails(updateDoc(doc(dbFor(WORKER_ID), "tasks", TASK_ID), {
    status: "Disputed",
    disputedAt: now,
    updatedAt: now
  }));

  const workerDb = dbFor(WORKER_ID);
  let batch = writeBatch(workerDb);
  batch.update(doc(workerDb, "tasks", TASK_ID), { status: "Disputed", disputedAt: now, updatedAt: now });
  batch.update(doc(workerDb, "users", WORKER_ID), {
    availabilityStatus: "Available", availability: "Available", activeTaskId: deleteField(), updatedAt: now
  });
  batch.update(doc(workerDb, "workerProfiles", WORKER_ID), {
    availabilityStatus: "Available", availability: "Available", updatedAt: now
  });
  batch.update(doc(workerDb, "publicProfiles", WORKER_ID), {
    availabilityStatus: "Available", availability: "Available", updatedAt: now
  });
  batch.set(doc(workerDb, "notifications", `${TASK_ID}_disputed_${CLIENT_ID}`), {
    userId: CLIENT_ID, taskId: TASK_ID, createdBy: WORKER_ID,
    notificationType: "Task disputed", message: "Repair a sink is now Disputed.",
    createdAt: now, readStatus: false
  });
  await assertSucceeds(batch.commit());

  const releasedUser = (await getDoc(doc(workerDb, "users", WORKER_ID))).data();
  assert.equal(releasedUser.activeTaskId, undefined);
  assert.equal(releasedUser.availabilityStatus, "Available");

  const nextTaskId = "task-2";
  const nextMatchId = `${nextTaskId}_${WORKER_ID}`;
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      setDoc(doc(db, "tasks", nextTaskId), taskData({
        status: "Applied", applicantIds: [WORKER_ID], paymentStatus: "Pending", updatedAt: now
      })),
      setDoc(doc(db, "payments", nextTaskId), {
        id: nextTaskId, taskId: nextTaskId, clientId: CLIENT_ID,
        paymentMethod: "Cash", paymentStatus: "Pending", createdAt: now, updatedAt: now
      }),
      setDoc(doc(db, "taskMatches", nextMatchId), {
        id: nextMatchId, taskId: nextTaskId, clientId: CLIENT_ID, workerId: WORKER_ID,
        acceptanceStatus: "Applied", createdAt: now, updatedAt: now
      })
    ]);
  });

  const clientDb = dbFor(CLIENT_ID);
  const acceptedAt = "2026-01-01T01:05:00.000Z";
  batch = writeBatch(clientDb);
  batch.update(doc(clientDb, "tasks", nextTaskId), {
    status: "Accepted", workerId: WORKER_ID, applicantIds: [WORKER_ID], selectedMatchId: nextMatchId,
    agreedAmount: "1200", acceptedAt, updatedAt: acceptedAt
  });
  batch.update(doc(clientDb, "payments", nextTaskId), {
    workerId: WORKER_ID, agreedAmount: "1200", updatedAt: acceptedAt
  });
  batch.update(doc(clientDb, "taskMatches", nextMatchId), {
    acceptanceStatus: "Accepted", hiredAt: acceptedAt, updatedAt: acceptedAt
  });
  batch.update(doc(clientDb, "users", WORKER_ID), {
    availabilityStatus: "Busy", availability: "Busy", activeTaskId: nextTaskId, updatedAt: acceptedAt
  });
  batch.update(doc(clientDb, "workerProfiles", WORKER_ID), {
    availabilityStatus: "Busy", availability: "Busy", updatedAt: acceptedAt
  });
  batch.update(doc(clientDb, "publicProfiles", WORKER_ID), {
    availabilityStatus: "Busy", availability: "Busy", updatedAt: acceptedAt
  });
  // Direct selection is blocked; model the server-side acceptance result.
  await assertFails(batch.commit());
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const trustedDb = context.firestore();
    const trustedAcceptance = writeBatch(trustedDb);
    trustedAcceptance.update(doc(trustedDb, "tasks", nextTaskId), {
      status: "Accepted", workerId: WORKER_ID, applicantIds: [WORKER_ID], selectedMatchId: nextMatchId,
      agreedAmount: "1200", acceptedAt, updatedAt: acceptedAt
    });
    trustedAcceptance.update(doc(trustedDb, "payments", nextTaskId), {
      workerId: WORKER_ID, agreedAmount: "1200", updatedAt: acceptedAt
    });
    trustedAcceptance.update(doc(trustedDb, "taskMatches", nextMatchId), {
      acceptanceStatus: "Accepted", hiredAt: acceptedAt, updatedAt: acceptedAt
    });
    trustedAcceptance.update(doc(trustedDb, "users", WORKER_ID), {
      availabilityStatus: "Busy", availability: "Busy", activeTaskId: nextTaskId, updatedAt: acceptedAt
    });
    trustedAcceptance.update(doc(trustedDb, "workerProfiles", WORKER_ID), {
      availabilityStatus: "Busy", availability: "Busy", updatedAt: acceptedAt
    });
    trustedAcceptance.update(doc(trustedDb, "publicProfiles", WORKER_ID), {
      availabilityStatus: "Busy", availability: "Busy", updatedAt: acceptedAt
    });
    await trustedAcceptance.commit();
  });
  assert.equal((await getDoc(doc(workerDb, "users", WORKER_ID))).data().activeTaskId, nextTaskId);
});

test("an employer dispute also releases the assigned tasker atomically", async () => {
  await seedWorkflowTask({
    status: "Accepted", applicantIds: [WORKER_ID], workerId: WORKER_ID,
    selectedMatchId: `${TASK_ID}_${WORKER_ID}`
  });
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      updateDoc(doc(db, "users", WORKER_ID), {
        availabilityStatus: "Busy", availability: "Busy", activeTaskId: TASK_ID
      }),
      updateDoc(doc(db, "workerProfiles", WORKER_ID), {
        availabilityStatus: "Busy", availability: "Busy"
      }),
      updateDoc(doc(db, "publicProfiles", WORKER_ID), {
        availabilityStatus: "Busy", availability: "Busy"
      })
    ]);
  });
  const db = dbFor(CLIENT_ID);
  const now = "2026-01-01T01:00:00.000Z";
  const batch = writeBatch(db);
  batch.update(doc(db, "tasks", TASK_ID), { status: "Disputed", disputedAt: now, updatedAt: now });
  batch.update(doc(db, "users", WORKER_ID), {
    availabilityStatus: "Available", availability: "Available", activeTaskId: deleteField(), updatedAt: now
  });
  batch.update(doc(db, "workerProfiles", WORKER_ID), {
    availabilityStatus: "Available", availability: "Available", updatedAt: now
  });
  batch.update(doc(db, "publicProfiles", WORKER_ID), {
    availabilityStatus: "Available", availability: "Available", updatedAt: now
  });
  batch.set(doc(db, "notifications", `${TASK_ID}_disputed_${WORKER_ID}`), {
    userId: WORKER_ID, taskId: TASK_ID, createdBy: CLIENT_ID,
    notificationType: "Task disputed", message: "Repair a sink is now Disputed.",
    createdAt: now, readStatus: false
  });
  await assertSucceeds(batch.commit());
});

test("a tasker can repair stale busy data left by an already-disputed assignment", async () => {
  await seedWorkflowTask({
    status: "Disputed", applicantIds: [WORKER_ID], workerId: WORKER_ID,
    selectedMatchId: `${TASK_ID}_${WORKER_ID}`
  });
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      updateDoc(doc(db, "users", WORKER_ID), {
        availabilityStatus: "Busy", availability: "Busy", activeTaskId: TASK_ID
      }),
      updateDoc(doc(db, "workerProfiles", WORKER_ID), {
        availabilityStatus: "Busy", availability: "Busy"
      }),
      updateDoc(doc(db, "publicProfiles", WORKER_ID), {
        availabilityStatus: "Busy", availability: "Busy"
      })
    ]);
  });

  const db = dbFor(WORKER_ID);
  const now = "2026-01-01T01:00:00.000Z";
  const batch = writeBatch(db);
  batch.update(doc(db, "users", WORKER_ID), {
    availabilityStatus: "Available", availability: "Available", activeTaskId: deleteField(), updatedAt: now
  });
  batch.update(doc(db, "workerProfiles", WORKER_ID), {
    availabilityStatus: "Available", availability: "Available", updatedAt: now
  });
  batch.update(doc(db, "publicProfiles", WORKER_ID), {
    availabilityStatus: "Available", availability: "Available", updatedAt: now
  });
  await assertSucceeds(batch.commit());
  assert.equal((await getDoc(doc(db, "users", WORKER_ID))).data().activeTaskId, undefined);
});

test("completion requires submitted payment and atomically restores availability and increments the counter once", async () => {
  await seedWorkflowTask({
    status: "Pending Approval",
    applicantIds: [WORKER_ID],
    workerId: WORKER_ID,
    paymentStatus: "Verified"
  });
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await Promise.all([
      updateDoc(doc(db, "users", WORKER_ID), {
        availabilityStatus: "Busy",
        availability: "Busy",
        activeTaskId: TASK_ID
      }),
      updateDoc(doc(db, "workerProfiles", WORKER_ID), {
        availabilityStatus: "Busy",
        availability: "Busy"
      }),
      updateDoc(doc(db, "publicProfiles", WORKER_ID), {
        availabilityStatus: "Busy",
        availability: "Busy"
      })
    ]);
  });
  const db = dbFor(CLIENT_ID);
  const now = "2026-01-01T02:00:00.000Z";
  await assertFails(getDoc(doc(db, "users", WORKER_ID)));
  await assertFails(getDoc(doc(db, "workerProfiles", WORKER_ID)));
  await assertSucceeds(runTransaction(db, async (transaction) => {
    const taskRef = doc(db, "tasks", TASK_ID);
    await transaction.get(taskRef);
    transaction.update(taskRef, { status: "Finished", finishedAt: now, updatedAt: now });
    transaction.update(doc(db, "users", WORKER_ID), {
      availabilityStatus: "Available", availability: "Available", activeTaskId: deleteField(),
      completedTasks: increment(1), updatedAt: now
    });
    transaction.update(doc(db, "workerProfiles", WORKER_ID), {
      availabilityStatus: "Available", availability: "Available",
      completedTasks: increment(1), updatedAt: now
    });
    transaction.update(doc(db, "publicProfiles", WORKER_ID), {
      availabilityStatus: "Available", availability: "Available",
      completedTasks: increment(1), updatedAt: now
    });
    transaction.set(doc(db, "notifications", `${TASK_ID}_finished_${WORKER_ID}`), {
      userId: WORKER_ID, taskId: TASK_ID, createdBy: CLIENT_ID,
      notificationType: "Task completed", message: "Finished", readStatus: false, createdAt: now
    });
  }));
  const workerSnapshot = await getDoc(doc(dbFor(WORKER_ID), "users", WORKER_ID));
  assert.equal(workerSnapshot.data().completedTasks, 1);
  assert.equal(workerSnapshot.data().activeTaskId, undefined);
  await assertFails(updateDoc(doc(db, "users", WORKER_ID), { completedTasks: 2 }));
});

test("an unrelated worker cannot read a closed assigned task", async () => {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(context.firestore(), "tasks", TASK_ID),
      taskData({
        status: "Accepted",
        applicantIds: [WORKER_ID],
        workerId: WORKER_ID
      })
    );
  });

  await assertSucceeds(getDoc(doc(dbFor(WORKER_ID), "tasks", TASK_ID)));
  await assertFails(getDoc(doc(dbFor(OUTSIDER_ID), "tasks", TASK_ID)));
});

test("task chat is writable only by a task participant", async () => {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(context.firestore(), "tasks", TASK_ID),
      taskData({
        status: "Accepted",
        applicantIds: [WORKER_ID],
        workerId: WORKER_ID
      })
    );
  });

  const conversationId = `${TASK_ID}_${WORKER_ID}`;
  const now = "2026-01-01T00:00:00.000Z";
  const message = {
    conversationId,
    taskId: TASK_ID,
    senderId: WORKER_ID,
    receiverId: CLIENT_ID,
    participantIds: [WORKER_ID, CLIENT_ID],
    message: "I am on my way.",
    timestamp: now
  };

  const workerDb = dbFor(WORKER_ID);
  const batch = writeBatch(workerDb);
  batch.set(doc(workerDb, "chats", conversationId), {
    id: conversationId,
    taskId: TASK_ID,
    workerId: WORKER_ID,
    participantIds: [WORKER_ID, CLIENT_ID],
    lastMessage: message.message,
    lastMessageAt: now,
    lastSenderId: WORKER_ID,
    updatedAt: now
  });
  batch.set(doc(workerDb, "messages", "allowed-message"), message);
  await assertSucceeds(batch.commit());

  const clientDb = dbFor(CLIENT_ID);
  const replyAt = "2026-01-01T00:01:00.000Z";
  const replyBatch = writeBatch(clientDb);
  replyBatch.set(doc(clientDb, "chats", conversationId), {
    id: conversationId,
    taskId: TASK_ID,
    workerId: WORKER_ID,
    participantIds: [CLIENT_ID, WORKER_ID],
    lastMessage: "Thanks for the update.",
    lastMessageAt: replyAt,
    lastSenderId: CLIENT_ID,
    updatedAt: replyAt
  }, { merge: true });
  replyBatch.set(doc(clientDb, "messages", "employer-reply"), {
    conversationId,
    taskId: TASK_ID,
    senderId: CLIENT_ID,
    receiverId: WORKER_ID,
    participantIds: [WORKER_ID, CLIENT_ID],
    message: "Thanks for the update.",
    timestamp: replyAt
  });
  await assertSucceeds(replyBatch.commit());

  await assertSucceeds(getDocs(query(
    collection(clientDb, "messages"),
    or(where("senderId", "==", CLIENT_ID), where("receiverId", "==", CLIENT_ID)),
    orderBy("timestamp", "desc"),
    limit(100)
  )));
  await assertFails(getDocs(query(
    collection(dbFor(OUTSIDER_ID), "messages"),
    where("senderId", "==", WORKER_ID),
    orderBy("timestamp", "desc"),
    limit(100)
  )));

  await assertSucceeds(updateDoc(doc(dbFor(CLIENT_ID), "messages", "allowed-message"), { readAt: now }));
  await assertFails(updateDoc(doc(dbFor(WORKER_ID), "messages", "allowed-message"), { readAt: now }));
  await assertFails(
    setDoc(doc(dbFor(OUTSIDER_ID), "messages", "blocked-message"), {
      ...message,
      senderId: OUTSIDER_ID,
      participantIds: [OUTSIDER_ID, CLIENT_ID]
    })
  );
});

test("users control only their own push token and notification preferences", async () => {
  const workerDb = dbFor(WORKER_ID);
  await assertSucceeds(setDoc(doc(workerDb, "pushTokens", `${WORKER_ID}_device`), {
    userId: WORKER_ID,
    token: "ExponentPushToken[test]",
    platform: "android",
    enabled: true,
    updatedAt: "2026-01-01T00:00:00.000Z"
  }));
  await assertFails(setDoc(doc(dbFor(OUTSIDER_ID), "pushTokens", `${WORKER_ID}_other`), {
    userId: WORKER_ID,
    token: "ExponentPushToken[forged]",
    platform: "android",
    enabled: true
  }));

  await assertSucceeds(setDoc(doc(workerDb, "notificationPreferences", WORKER_ID), {
    userId: WORKER_ID,
    pushEnabled: true,
    messagesEnabled: true,
    taskUpdatesEnabled: true,
    matchingEnabled: false,
    updatedAt: "2026-01-01T00:00:00.000Z"
  }));
  await assertFails(setDoc(doc(dbFor(OUTSIDER_ID), "notificationPreferences", WORKER_ID), {
    userId: WORKER_ID,
    pushEnabled: false,
    messagesEnabled: false,
    taskUpdatesEnabled: false,
    matchingEnabled: false
  }));

  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await setDoc(doc(context.firestore(), "notifications", "worker-notification"), {
      userId: WORKER_ID,
      taskId: TASK_ID,
      createdBy: CLIENT_ID,
      notificationType: "Task update",
      message: "Task updated",
      readStatus: false,
      createdAt: "2026-01-01T00:00:00.000Z"
    });
  });
  await assertSucceeds(updateDoc(doc(workerDb, "notifications", "worker-notification"), { readStatus: true }));
  await assertSucceeds(updateDoc(doc(workerDb, "notifications", "worker-notification"), {
    openedAt: "2026-01-01T00:01:00.000Z"
  }));
  await assertSucceeds(updateDoc(doc(workerDb, "notifications", "worker-notification"), {
    applicationConvertedAt: "2026-01-01T00:02:00.000Z"
  }));
  await assertFails(updateDoc(doc(workerDb, "notifications", "worker-notification"), { readStatus: false }));
  await assertFails(updateDoc(doc(workerDb, "notifications", "worker-notification"), { openedAt: 123 }));
  await assertFails(updateDoc(doc(workerDb, "notifications", "worker-notification"), { message: "Forged" }));
  await assertFails(updateDoc(doc(dbFor(OUTSIDER_ID), "notifications", "worker-notification"), { readStatus: true }));
});

test("ratings require completion, a participant, and a unique deterministic id", async () => {
  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await setDoc(
      doc(context.firestore(), "tasks", TASK_ID),
      taskData({
        status: "Pending Approval",
        applicantIds: [WORKER_ID],
        workerId: WORKER_ID
      })
    );
  });

  const clientDb = dbFor(CLIENT_ID);
  const ratingRef = doc(clientDb, "ratings", `${TASK_ID}_${CLIENT_ID}`);
  const rating = {
    taskId: TASK_ID,
    reviewerId: CLIENT_ID,
    targetUserId: WORKER_ID,
    score: 5,
    comment: "Good work",
    createdAt: "2026-01-01T00:00:00.000Z"
  };

  await assertFails(setDoc(ratingRef, rating));

  await testEnvironment.withSecurityRulesDisabled(async (context) => {
    await updateDoc(doc(context.firestore(), "tasks", TASK_ID), { status: "Finished" });
  });

  await assertSucceeds(setDoc(ratingRef, rating));
  await assertFails(setDoc(ratingRef, { ...rating, score: 4 }));
  await assertFails(
    setDoc(doc(dbFor(OUTSIDER_ID), "ratings", `${TASK_ID}_${OUTSIDER_ID}`), {
      ...rating,
      reviewerId: OUTSIDER_ID
    })
  );
});
