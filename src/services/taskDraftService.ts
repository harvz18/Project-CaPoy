import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  query,
  setDoc,
  where
} from "firebase/firestore";
import type { SaveTaskDraftInput, TaskDraft } from "../types/taskDraft";
import { auth, db } from "./firebase";

function requireDraftSession(clientId: string) {
  if (!db) throw new Error("Firebase is not configured. Please check the EXPO_PUBLIC_FIREBASE_* values.");
  if (!auth?.currentUser || auth.currentUser.uid !== clientId) {
    throw new Error("Your authentication session does not match this draft.");
  }
  return db;
}

function serializable<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function subscribeToTaskDrafts(
  clientId: string,
  onChange: (drafts: TaskDraft[]) => void,
  onError: (error: Error) => void
) {
  if (!db || !auth?.currentUser || auth.currentUser.uid !== clientId) {
    onChange([]);
    return () => undefined;
  }
  return onSnapshot(
    query(collection(db, "taskDrafts"), where("clientId", "==", clientId)),
    (snapshot) => {
      const drafts = snapshot.docs
        .map((draftDoc) => ({ id: draftDoc.id, ...draftDoc.data() }) as TaskDraft)
        .sort((left, right) => Date.parse(right.updatedAt) - Date.parse(left.updatedAt));
      onChange(drafts);
    },
    onError
  );
}

export async function loadTaskDraft(draftId: string, clientId: string) {
  const firestore = requireDraftSession(clientId);
  const snapshot = await getDoc(doc(firestore, "taskDrafts", draftId));
  if (!snapshot.exists()) throw new Error("This draft no longer exists.");
  const draft = { id: snapshot.id, ...snapshot.data() } as TaskDraft;
  if (draft.clientId !== clientId) throw new Error("You do not have access to this draft.");
  return draft;
}

export async function saveTaskDraft(input: SaveTaskDraftInput) {
  const firestore = requireDraftSession(input.clientId);
  const draftRef = input.draftId
    ? doc(firestore, "taskDrafts", input.draftId)
    : doc(collection(firestore, "taskDrafts"));
  const existing = input.draftId ? await getDoc(draftRef) : undefined;
  if (existing?.exists() && existing.data().clientId !== input.clientId) {
    throw new Error("You do not have access to this draft.");
  }
  const now = new Date().toISOString();
  const draft: Omit<TaskDraft, "id"> = {
    clientId: input.clientId,
    formData: serializable(input.formData),
    currentStep: Math.max(0, Math.min(3, Math.round(input.currentStep))),
    completionPercent: Math.max(0, Math.min(100, Math.round(input.completionPercent))),
    createdAt: existing?.exists() ? String(existing.data().createdAt) : now,
    updatedAt: now
  };
  await setDoc(draftRef, draft);
  return { id: draftRef.id, ...draft } as TaskDraft;
}

export async function deleteTaskDraft(draftId: string, clientId: string) {
  const firestore = requireDraftSession(clientId);
  const draftRef = doc(firestore, "taskDrafts", draftId);
  const snapshot = await getDoc(draftRef);
  if (!snapshot.exists()) return;
  if (snapshot.data().clientId !== clientId) throw new Error("You do not have access to this draft.");
  await deleteDoc(draftRef);
}
