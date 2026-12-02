import assert from "node:assert/strict";
import test from "node:test";
import { getTaskDraftCompletion, hasTaskDraftContent } from "../src/domain/taskDraft";
import type { TaskDraftFormData } from "../src/types/taskDraft";

const emptyDraft: TaskDraftFormData = {
  title: "",
  description: "",
  category: "",
  location: "",
  locationAddress: "",
  addressDetails: { city: "Bacolod City" },
  latitude: "",
  longitude: "",
  geofenceRadius: "500",
  requiredCapabilities: [],
  wage: "",
  pricingMode: "fixed",
  durationValue: "1",
  durationUnit: "day",
  scheduleMode: "fixed",
  scheduleStart: "",
  scheduleDate: "",
  perksText: "",
  paymentMethod: "Cash"
};

test("empty task drafts are not treated as unsaved employer work", () => {
  assert.equal(hasTaskDraftContent(emptyDraft), false);
  assert.equal(getTaskDraftCompletion(emptyDraft), 18);
});

test("task draft completion reflects all posting sections", () => {
  const complete: TaskDraftFormData = {
    ...emptyDraft,
    title: "Move a cabinet",
    description: "Move one cabinet from the first floor to the second floor.",
    category: "Moving",
    location: "Near the barangay hall",
    locationAddress: "Villamonte, Bacolod City",
    latitude: "10.6765",
    longitude: "122.9509",
    requiredCapabilities: ["Heavy lifting"],
    wage: "500",
    scheduleStart: "2026-12-05 09:00"
  };
  assert.equal(hasTaskDraftContent(complete), true);
  assert.equal(getTaskDraftCompletion(complete), 100);
});

test("open-to-offers drafts do not require a fixed budget for completion", () => {
  const bidding = { ...emptyDraft, pricingMode: "bidding" as const };
  assert.ok(getTaskDraftCompletion(bidding) > getTaskDraftCompletion(emptyDraft));
});
