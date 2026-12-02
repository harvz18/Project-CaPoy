import type { AddressDetails } from "../utils/address";
import type { DurationUnit, LocationSource, PaymentMethod, PricingMode, ScheduleMode } from "../types";

export type TaskDraftFormData = {
  title: string;
  description: string;
  category: string;
  location: string;
  locationAddress: string;
  addressDetails: AddressDetails;
  latitude: string;
  longitude: string;
  locationSource?: LocationSource;
  locationCapturedAt?: string;
  locationAccuracyMeters?: number;
  geofenceRadius: string;
  requiredCapabilities: string[];
  wage: string;
  pricingMode: PricingMode;
  durationValue: string;
  durationUnit: DurationUnit;
  scheduleMode: ScheduleMode;
  scheduleStart: string;
  scheduleDate: string;
  perksText: string;
  paymentMethod: PaymentMethod;
};

export type TaskDraft = {
  id: string;
  clientId: string;
  formData: TaskDraftFormData;
  currentStep: number;
  completionPercent: number;
  createdAt: string;
  updatedAt: string;
};

export type SaveTaskDraftInput = {
  draftId?: string;
  clientId: string;
  formData: TaskDraftFormData;
  currentStep: number;
  completionPercent: number;
};
