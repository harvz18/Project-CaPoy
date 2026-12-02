import { PropsWithChildren, createContext, useCallback, useContext, useMemo, useState } from "react";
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

type RegistrationContextValue = {
  draft: RegistrationDraft;
  reset: () => void;
  setMobileDigits: (mobileDigits: string) => void;
  update: (updates: Partial<RegistrationDraft>) => void;
};

const RegistrationContext = createContext<RegistrationContextValue | undefined>(undefined);

export function RegistrationProvider({ children }: PropsWithChildren) {
  const [draft, setDraft] = useState<RegistrationDraft>(initialDraft);

  const update = useCallback((updates: Partial<RegistrationDraft>) => {
    setDraft((current) => ({ ...current, ...updates }));
  }, []);

  const setMobileDigits = useCallback((mobileDigits: string) => {
    setDraft((current) => current.mobileDigits === mobileDigits
      ? current
      : {
          ...current,
          mobileDigits,
          phoneVerificationId: undefined,
          phoneVerified: false,
          otpRequestedAt: undefined
        });
  }, []);

  const reset = useCallback(() => setDraft(initialDraft), []);
  const value = useMemo(() => ({ draft, reset, setMobileDigits, update }), [draft, reset, setMobileDigits, update]);

  return <RegistrationContext.Provider value={value}>{children}</RegistrationContext.Provider>;
}

export function useRegistration() {
  const value = useContext(RegistrationContext);
  if (!value) throw new Error("useRegistration must be used inside RegistrationProvider.");
  return value;
}
