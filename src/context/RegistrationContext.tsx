import AsyncStorage from "@react-native-async-storage/async-storage";
import { PropsWithChildren, createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { PublicRole } from "../types";
import type { AddressDetails } from "../utils/address";

export type RegistrationDraft = {
  role: PublicRole;
  fullName: string;
  mobileDigits: string;
  phoneVerificationId?: string;
  phoneVerified: boolean;
  otpRequestedAt?: number;
  addressDetails: AddressDetails;
  password: string;
  confirmPassword: string;
};

const initialDraft: RegistrationDraft = {
  role: "worker",
  fullName: "",
  mobileDigits: "",
  phoneVerified: false,
  addressDetails: {},
  password: "",
  confirmPassword: ""
};

const registrationResumeKey = "tasklink.registration.resume.v1";
const otpResumeLifetimeMs = 10 * 60 * 1000;

type RegistrationResume = Pick<RegistrationDraft, "role" | "fullName" | "mobileDigits" | "phoneVerificationId" | "otpRequestedAt">;

function resumeFromDraft(draft: RegistrationDraft): RegistrationResume | undefined {
  if (!draft.phoneVerificationId || !draft.fullName.trim() || !draft.mobileDigits || !draft.otpRequestedAt || draft.phoneVerified) return undefined;
  if (Date.now() - draft.otpRequestedAt > otpResumeLifetimeMs) return undefined;
  return { role: draft.role, fullName: draft.fullName, mobileDigits: draft.mobileDigits, phoneVerificationId: draft.phoneVerificationId, otpRequestedAt: draft.otpRequestedAt };
}

async function persistResume(draft: RegistrationDraft) {
  const resume = resumeFromDraft(draft);
  if (resume) await AsyncStorage.setItem(registrationResumeKey, JSON.stringify(resume));
  else await AsyncStorage.removeItem(registrationResumeKey);
}

function parseResume(value: string | null): RegistrationResume | undefined {
  if (!value) return undefined;
  try {
    const resume = JSON.parse(value) as Partial<RegistrationResume>;
    if ((resume.role !== "worker" && resume.role !== "client")
      || typeof resume.fullName !== "string" || !resume.fullName.trim()
      || typeof resume.mobileDigits !== "string" || !resume.mobileDigits
      || typeof resume.phoneVerificationId !== "string" || !resume.phoneVerificationId
      || typeof resume.otpRequestedAt !== "number" || Date.now() - resume.otpRequestedAt > otpResumeLifetimeMs) return undefined;
    return resume as RegistrationResume;
  } catch {
    return undefined;
  }
}

type RegistrationContextValue = {
  draft: RegistrationDraft;
  reset: () => void;
  setMobileDigits: (mobileDigits: string) => void;
  update: (updates: Partial<RegistrationDraft>) => void;
};

const RegistrationContext = createContext<RegistrationContextValue | undefined>(undefined);

export function RegistrationProvider({ children }: PropsWithChildren) {
  const [draft, setDraft] = useState<RegistrationDraft>(initialDraft);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    void AsyncStorage.getItem(registrationResumeKey)
      .then((value) => {
        const resume = parseResume(value);
        if (resume) setDraft((current) => ({ ...current, ...resume }));
        else if (value) void AsyncStorage.removeItem(registrationResumeKey);
      })
      .catch(() => undefined)
      .finally(() => setHydrated(true));
  }, []);

  const update = useCallback((updates: Partial<RegistrationDraft>) => {
    setDraft((current) => {
      const next = { ...current, ...updates };
      void persistResume(next).catch(() => undefined);
      return next;
    });
  }, []);

  const setMobileDigits = useCallback((mobileDigits: string) => {
    setDraft((current) => {
      if (current.mobileDigits === mobileDigits) return current;
      const next = {
        ...current,
        mobileDigits,
        phoneVerificationId: undefined,
        phoneVerified: false,
        otpRequestedAt: undefined
      };
      void persistResume(next).catch(() => undefined);
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    setDraft(initialDraft);
    void AsyncStorage.removeItem(registrationResumeKey).catch(() => undefined);
  }, []);
  const value = useMemo(() => ({ draft, reset, setMobileDigits, update }), [draft, reset, setMobileDigits, update]);

  return <RegistrationContext.Provider value={value}>{hydrated ? children : null}</RegistrationContext.Provider>;
}

export function useRegistration() {
  const value = useContext(RegistrationContext);
  if (!value) throw new Error("useRegistration must be used inside RegistrationProvider.");
  return value;
}
