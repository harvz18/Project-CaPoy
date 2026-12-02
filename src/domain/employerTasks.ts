import type { Task } from "../types";

export type EmployerTaskFilter = "All" | "Open" | "Ongoing" | "Completed" | "Archived";

export function matchesEmployerTaskFilter(task: Task, filter: EmployerTaskFilter) {
  if (filter === "All") return true;
  if (filter === "Open") return task.status === "Finding Workers" || task.status === "Applied";
  if (filter === "Ongoing") return ["Accepted", "In Progress", "Pending Approval", "Disputed"].includes(task.status);
  if (filter === "Completed") return task.status === "Finished";
  return ["Archived", "Expired", "Cancelled"].includes(task.status);
}

export function matchesEmployerTaskSearch(task: Task, search: string) {
  const normalized = search.trim().toLocaleLowerCase();
  if (!normalized) return true;
  return [task.title, task.category, task.location, task.locationAddress, task.status]
    .some((value) => value?.toLocaleLowerCase().includes(normalized));
}
