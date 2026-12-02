import type { TaskDraftFormData } from "../types/taskDraft";

export function getTaskDraftCompletion(data: TaskDraftFormData) {
  const checks = [
    data.category.trim().length > 0,
    data.title.trim().length > 0,
    data.description.trim().length > 0,
    data.requiredCapabilities.length > 0,
    data.location.trim().length > 0,
    data.locationAddress.trim().length > 0,
    data.latitude.trim().length > 0 && data.longitude.trim().length > 0,
    data.pricingMode === "bidding" || Number(data.wage) >= 150,
    Number(data.durationValue) >= 1,
    data.scheduleMode === "anytime" ? data.scheduleDate.trim().length > 0 : data.scheduleStart.trim().length > 0,
    data.paymentMethod.trim().length > 0
  ];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}

export function hasTaskDraftContent(data: TaskDraftFormData) {
  return Boolean(
    data.title.trim()
    || data.description.trim()
    || data.category.trim()
    || data.location.trim()
    || data.locationAddress.trim()
    || data.requiredCapabilities.length
    || data.wage.trim()
    || data.perksText.trim()
    || data.latitude.trim()
    || data.longitude.trim()
    || data.scheduleStart.trim()
    || data.scheduleDate.trim()
  );
}
