import assert from "node:assert/strict";
import test from "node:test";
import { matchesEmployerTaskFilter, matchesEmployerTaskSearch } from "../src/domain/employerTasks";
import type { Task, TaskStatus } from "../src/types";

function task(status: TaskStatus, overrides: Partial<Task> = {}): Task {
  return {
    id: status,
    clientId: "client-1",
    title: "House cleaning",
    description: "Clean the kitchen",
    category: "Cleaning",
    location: "Near the barangay hall",
    locationAddress: "Villamonte, Bacolod City",
    wage: "500",
    estimatedDuration: "2 hours",
    status,
    paymentMethod: "Cash",
    createdAt: "2026-12-01T00:00:00.000Z",
    ...overrides
  };
}

test("employer task filters preserve canonical lifecycle meanings", () => {
  assert.equal(matchesEmployerTaskFilter(task("Finding Workers"), "Open"), true);
  assert.equal(matchesEmployerTaskFilter(task("Applied"), "Open"), true);
  assert.equal(matchesEmployerTaskFilter(task("Accepted"), "Ongoing"), true);
  assert.equal(matchesEmployerTaskFilter(task("Pending Approval"), "Ongoing"), true);
  assert.equal(matchesEmployerTaskFilter(task("Finished"), "Completed"), true);
  assert.equal(matchesEmployerTaskFilter(task("Archived"), "Archived"), true);
  assert.equal(matchesEmployerTaskFilter(task("Expired"), "Archived"), true);
  assert.equal(matchesEmployerTaskFilter(task("Cancelled"), "Archived"), true);
  assert.equal(matchesEmployerTaskFilter(task("Finished"), "Open"), false);
});

test("employer task search covers actual task metadata", () => {
  const item = task("Applied");
  assert.equal(matchesEmployerTaskSearch(item, "house"), true);
  assert.equal(matchesEmployerTaskSearch(item, "villamonte"), true);
  assert.equal(matchesEmployerTaskSearch(item, "cleaning"), true);
  assert.equal(matchesEmployerTaskSearch(item, "in progress"), false);
});
