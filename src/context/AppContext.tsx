import React, { createContext, PropsWithChildren, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  AppNotification,
  Authority,
  ChatMessage,
  DurationUnit,
  NotificationPreferences,
  PaymentMethod,
  PaymentStatus,
  PricingMode,
  PublicRole,
  Rating,
  Task,
  TaskMatch,
  TaskStatus,
  TaskTerms,
  UserProfile
} from "../types";
import {
  deleteCurrentAuthUser,
  getCurrentAuthority,
  loginWithMobileNumber,
  logoutFromFirebase,
  registerWithMobileNumber,
  subscribeToAuthState
} from "../services/authService";
import { completePhoneLogin } from "../services/phoneLoginService";
import { assertCanApply, assertTaskTransition } from "../domain/taskWorkflow";
import { getTaskTerms } from "../domain/taskTerms";
import { workerCapabilities } from "../constants/capabilities";
import { isValidMoneyAmount } from "../utils/numericInput";
import { isValidScheduleDate } from "../domain/taskMarketplace";
import { getTaskPostingErrors } from "../domain/taskPosting";
import { isTaskPastApplicationDeadline } from "../domain/taskExpiry";
import {
  markConversationMessagesRead,
  loadOlderMessages,
  sendMessageToFirestore,
  subscribeToMessages
} from "../services/chatService";
import { hasFirebaseConfig } from "../services/firebase";
import {
  defaultNotificationPreferences,
  markAllNotificationsRead,
  markNotificationOpened,
  markNotificationRead,
  recordMatchingApplication,
  saveNotificationPreferences,
  subscribeToNotificationPreferences,
  subscribeToNotifications
} from "../services/notificationService";
import { disableCurrentPushToken, registerPushToken, showDeviceAlert } from "../services/pushNotificationService";
import { addRatingToFirestore, subscribeToRatings } from "../services/ratingService";
import {
  applyToTask,
  cancelTaskInFirestore,
  confirmGcashPaymentReceived,
  confirmGcashPaymentSent,
  createTaskInFirestore,
  reportGcashPaymentNotReceived,
  reconcileDisputedTaskerAvailability,
  rejectTaskApplication,
  subscribeToTaskMatchesForUser,
  subscribeToTasksForUser,
  respondToTaskChangeRequestInFirestore,
  updateTaskTermsInFirestore,
  updateTaskPaymentVerification,
  submitGcashTaskForApproval,
  updateWorkerPaymentEvidence,
  updateTaskStatusInFirestore,
  withdrawTaskApplication
} from "../services/taskRepository";
import {
  getUserProfile,
  ensurePublicProfile,
  saveUserProfile,
  subscribeToPublicProfiles,
  subscribeToUserProfile,
  updateUserProfile
} from "../services/userService";
import { CapturedLocation, captureForegroundLocation } from "../services/locationService";
import { getGeofenceCheck, hasValidCoordinates } from "../utils/location";
import { toUserFacingError } from "../utils/userFacingError";
import { AddressDetails } from "../utils/address";
import { isMarketplaceVerified, verificationRequiredMessage } from "../domain/verificationPolicy";
import { normalizePhilippineMobileNumber, phoneVerificationErrorMessage } from "../domain/phoneVerification";
import { claimSmsRegistrationVerification } from "../services/trustedApi";
import { acceptTaskerApplication } from "../services/taskAcceptanceService";
import { checkTaskFeeProgressionEligibility } from "../services/platformRevenueService";
import {
  acknowledgeCashPaymentReceived,
  CashPinIssueResult,
  markCashPaymentPaid as markCashPaymentPaidInApi,
  verifyCashPaymentPin as verifyCashPaymentPinInApi
} from "../services/cashPaymentService";

type RegisterInput = {
  fullName: string;
  mobileNumber: string;
  role: PublicRole;
  address: string;
  addressDetails?: AddressDetails;
  password?: string;
  skills?: string[];
  capabilities?: string[];
  businessName?: string;
  mobileVerificationId?: string;
};

type LoginInput = {
  mobileNumber: string;
  password?: string;
};

type TaskInput = {
  draftId?: string;
  title: string;
  description: string;
  category: string;
  location: string;
  locationAddress?: string;
  latitude?: number;
  longitude?: number;
  geofenceRadius?: number;
  locationCapturedAt?: string;
  locationAccuracyMeters?: number;
  locationSource?: Task["locationSource"];
  requiredCapability?: string;
  requiredCapabilities?: string[];
  wage: string;
  estimatedDuration: string;
  durationValue: number;
  durationUnit: DurationUnit;
  scheduleStart?: string;
  scheduleEnd?: string;
  scheduleMode?: "fixed" | "anytime";
  scheduleDate?: string;
  pricingMode: PricingMode;
  perks: string[];
  paymentMethod: PaymentMethod;
};

type AppContextValue = {
  currentUser: UserProfile | null;
  authority: Authority;
  users: UserProfile[];
  tasks: Task[];
  taskMatches: TaskMatch[];
  messages: ChatMessage[];
  ratings: Rating[];
  notifications: AppNotification[];
  notificationPreferences: NotificationPreferences;
  usingFirebase: boolean;
  appLoading: boolean;
  actionLoading: boolean;
  error: string | null;
  actionErrorDialog: string | null;
  login: (input: LoginInput) => Promise<UserProfile>;
  loginWithVerificationCode: (code: string) => Promise<UserProfile>;
  register: (input: RegisterInput) => Promise<UserProfile>;
  setRole: (role: PublicRole) => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (updates: Partial<UserProfile>) => Promise<void>;
  getUserById: (userId?: string) => UserProfile | undefined;
  createTask: (input: TaskInput) => Promise<Task>;
  updateTaskTerms: (taskId: string, input: TaskTerms) => Promise<void>;
  respondToTaskChangeRequest: (taskId: string, accept: boolean) => Promise<void>;
  cancelTask: (taskId: string, reason: string) => Promise<void>;
  acceptTask: (taskId: string, proposedAmount?: string) => Promise<void>;
  withdrawApplication: (taskId: string) => Promise<void>;
  rejectApplication: (taskId: string, workerId: string) => Promise<void>;
  updateTaskStatus: (taskId: string, status: TaskStatus, workerId?: string, checkInLocation?: CapturedLocation) => Promise<void>;
  submitPaymentProof: (taskId: string, proofOfPaymentText: string, proofOfPaymentUrl?: string) => Promise<void>;
  submitWorkerPaymentProof: (taskId: string, proofOfPaymentText: string, proofOfPaymentUrl?: string) => Promise<void>;
  markCashPaymentPaid: (taskId: string) => Promise<void>;
  acknowledgeCashPayment: (taskId: string) => Promise<CashPinIssueResult>;
  verifyCashPaymentPin: (taskId: string, pin: string) => Promise<void>;
  submitGcashReceivingDetails: (taskId: string, mobileNumber: string, qrPath?: string, removeQr?: boolean) => Promise<void>;
  confirmGcashPaymentSent: (taskId: string, reference?: string, proofPath?: string) => Promise<void>;
  confirmGcashPaymentReceived: (taskId: string) => Promise<void>;
  reportGcashPaymentNotReceived: (taskId: string) => Promise<void>;
  sendMessage: (taskId: string, message: string, receiverId?: string) => Promise<void>;
  markMessagesRead: (taskId: string, otherParticipantId: string) => Promise<void>;
  loadOlderChatMessages: () => Promise<number>;
  markNotificationAsRead: (notificationId: string) => Promise<void>;
  markNotificationAsOpened: (notificationId: string) => Promise<void>;
  markEveryNotificationRead: () => Promise<void>;
  updateNotificationPreferences: (updates: Partial<NotificationPreferences>) => Promise<void>;
  submitRating: (taskId: string, score: number, feedback: string) => Promise<void>;
  getTaskMessages: (taskId: string, otherParticipantId?: string) => ChatMessage[];
  clearError: () => void;
  clearActionErrorDialog: () => void;
  retryDataSync: () => void;
};

const AppContext = createContext<AppContextValue | undefined>(undefined);
const usingFirebase = hasFirebaseConfig;

export function AppProvider({ children }: PropsWithChildren) {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [authority, setAuthority] = useState<Authority>("user");
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [taskSnapshots, setTaskSnapshots] = useState<Task[]>([]);
  const [taskMatches, setTaskMatches] = useState<TaskMatch[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notificationPreferences, setNotificationPreferences] = useState(defaultNotificationPreferences);
  const notificationPreferencesRef = useRef(defaultNotificationPreferences);
  const [appLoading, setAppLoading] = useState(usingFirebase);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionErrorDialog, setActionErrorDialog] = useState<string | null>(null);
  const [subscriptionRefreshKey, setSubscriptionRefreshKey] = useState(0);
  const tasks = useMemo(
    () =>
      taskSnapshots.map((task) => {
        const matches = taskMatches.filter((match) => match.taskId === task.id);
        const canonicalApplicantIds = matches
          .filter((match) => match.acceptanceStatus === "Applied" || match.acceptanceStatus === "Accepted")
          .map((match) => match.workerId);
        // Normalize expiry once at the shared state boundary. Every worker
        // discovery surface (Home, Job Board, map, and recommendations) then
        // receives a closed task and cannot accidentally render it as open.
        const normalizedTask = ["Finding Workers", "Applied"].includes(task.status)
          && isTaskPastApplicationDeadline(task)
          ? { ...task, status: "Expired" as const }
          : task;
        return matches.length ? { ...normalizedTask, applicantIds: canonicalApplicantIds } : normalizedTask;
      }),
    [taskMatches, taskSnapshots]
  );

  useEffect(() => {
    if (!usingFirebase) {
      setAppLoading(false);
      return () => undefined;
    }

    return subscribeToAuthState(
      async (authUser) => {
        if (!authUser) {
          setCurrentUser(null);
          setAuthority("user");
          setAppLoading(false);
          return;
        }

        try {
          const [profile, tokenAuthority] = await Promise.all([
            getUserProfile(authUser.uid),
            getCurrentAuthority(authUser)
          ]);
          if (profile && isBlockedAccount(profile)) {
            await logoutFromFirebase();
            setError(blockedAccountMessage(profile));
            setCurrentUser(null);
            setAuthority("user");
            return;
          }
          if (profile?.role === "admin" && tokenAuthority === "user") {
            await logoutFromFirebase();
            setError("Administrator access is not provisioned for this account.");
            setCurrentUser(null);
            setAuthority("user");
            return;
          }
          if (profile && profile.role !== "admin") {
            await ensurePublicProfile(profile);
          }
          setAuthority(profile?.role === "admin" ? tokenAuthority : "user");
          setCurrentUser(profile);
        } catch (authError) {
          handleListenerError(authError instanceof Error ? authError : new Error("Unable to restore your session."));
        } finally {
          setAppLoading(false);
        }
      },
      handleListenerError
    );
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setUsers([]);
      setTaskSnapshots([]);
      setTaskMatches([]);
      setMessages([]);
      setRatings([]);
      setNotifications([]);
      setNotificationPreferences(defaultNotificationPreferences);
      notificationPreferencesRef.current = defaultNotificationPreferences;
      return () => undefined;
    }

    const unsubscribers = [subscribeToUserProfile(
      currentUser.id,
      (user) => {
        if (!user) {
          return;
        }
        if (isBlockedAccount(user)) {
          setError(blockedAccountMessage(user));
          void logoutFromFirebase();
          setCurrentUser(null);
          setAuthority("user");
          return;
        }
        setCurrentUser(user);
      },
      handleListenerError
    )];

    if (authority === "admin" || authority === "superadmin") {
      return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
    }

    unsubscribers.push(
      subscribeToPublicProfiles(setUsers, handleListenerError),
      subscribeToTasksForUser(currentUser, setTaskSnapshots, handleListenerError),
      subscribeToTaskMatchesForUser(currentUser, setTaskMatches, handleListenerError),
      subscribeToMessages(currentUser.id, (incoming) => {
        setMessages((existing) => mergeMessages(existing, incoming));
      }, handleListenerError),
      subscribeToRatings(setRatings, handleListenerError),
      subscribeToNotifications(
        currentUser.id,
        setNotifications,
        handleListenerError,
        (incoming) => {
          incoming.forEach((notification) => {
            void showDeviceAlert(notification, notificationPreferencesRef.current).catch(() => undefined);
          });
        }
      ),
      subscribeToNotificationPreferences(currentUser.id, (preferences) => {
        notificationPreferencesRef.current = preferences;
        setNotificationPreferences(preferences);
      }, handleListenerError)
    );

    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [authority, currentUser?.id, currentUser?.role, subscriptionRefreshKey]);

  useEffect(() => {
    if (currentUser?.role !== "worker" || !currentUser.activeTaskId) return;
    const activeTask = taskSnapshots.find((task) => task.id === currentUser.activeTaskId);
    if (activeTask?.status !== "Disputed") return;
    void reconcileDisputedTaskerAvailability(currentUser, activeTask.id).catch(handleListenerError);
  }, [currentUser?.activeTaskId, currentUser?.id, currentUser?.role, taskSnapshots]);

  useEffect(() => {
    if (currentUser && notificationPreferences.pushEnabled) {
      void registerPushToken(currentUser.id).catch(() => undefined);
    }
  }, [currentUser?.id, notificationPreferences.pushEnabled]);

  function handleListenerError(listenerError: Error) {
    setError(toUserFacingError(listenerError));
  }

  async function runAction(action: () => Promise<void>) {
    setActionLoading(true);
    setError(null);
    setActionErrorDialog(null);

    try {
      await action();
    } catch (actionError) {
      const message = toUserFacingError(actionError);
      setError(message);
      setActionErrorDialog(message);
      throw new Error(message);
    } finally {
      setActionLoading(false);
    }
  }

  async function login(input: LoginInput) {
    let authenticatedUser: UserProfile | undefined;

    await runAction(async () => {
      const mobileNumber = input.mobileNumber.trim();
      if (!mobileNumber) {
        throw new Error("Please enter your mobile number.");
      }
      const authSession = await loginWithMobileNumber(mobileNumber, input.password);
      const [user, tokenAuthority] = await Promise.all([
        getUserProfile(authSession.localId),
        getCurrentAuthority(undefined, true)
      ]);

      if (!user) {
        throw new Error("Account found, but profile data is missing in Firestore.");
      }
      if (isBlockedAccount(user)) {
        await logoutFromFirebase();
        throw new Error(blockedAccountMessage(user));
      }

      if (user.role === "admin" && tokenAuthority === "user") {
        await logoutFromFirebase();
        throw new Error("Administrator access is not provisioned for this account.");
      }

      if (user.role !== "admin") await ensurePublicProfile(user);
      setAuthority(user.role === "admin" ? tokenAuthority : "user");
      setCurrentUser(user);
      authenticatedUser = user;
    });

    if (!authenticatedUser) {
      throw new Error("Unable to continue. Please try again.");
    }

    return authenticatedUser;
  }

  /**
   * The phone service has already limited this to a phone provider linked to
   * an existing UID. From here onward, use the identical profile, authority,
   * block, and role checks as the password login.
   */
  async function loginWithVerificationCode(code: string) {
    let authenticatedUser: UserProfile | undefined;

    await runAction(async () => {
      let authSession;
      try {
        authSession = await completePhoneLogin(code);
      } catch (error) {
        throw new Error(phoneVerificationErrorMessage(error));
      }
      const [user, tokenAuthority] = await Promise.all([
        getUserProfile(authSession.localId),
        getCurrentAuthority(undefined, true)
      ]);

      if (!user) {
        await logoutFromFirebase().catch(() => undefined);
        throw new Error("This verified number is not linked to a TaskLink account. Use Password Login first, then verify your number from Profile.");
      }
      if (isBlockedAccount(user)) {
        await logoutFromFirebase();
        throw new Error(blockedAccountMessage(user));
      }
      if (user.role === "admin" && tokenAuthority === "user") {
        await logoutFromFirebase();
        throw new Error("Administrator access is not provisioned for this account.");
      }

      if (user.role !== "admin") await ensurePublicProfile(user);
      setAuthority(user.role === "admin" ? tokenAuthority : "user");
      setCurrentUser(user);
      authenticatedUser = user;
    });

    if (!authenticatedUser) throw new Error("Unable to continue. Please try again.");
    return authenticatedUser;
  }

  async function register(input: RegisterInput) {
    let createdUser: UserProfile | undefined;
    await runAction(async () => {
      validateRegistration(input);
      const mobileNumber = normalizePhilippineMobileNumber(input.mobileNumber)!;
      const authSession = await registerWithMobileNumber(mobileNumber, input.password);
      try {
        const user = await saveUserProfile({
          id: authSession.localId,
          role: input.role,
          fullName: input.fullName.trim(),
          mobileNumber,
          address: input.address.trim(),
          region: input.addressDetails?.region,
          regionCode: input.addressDetails?.regionCode,
          province: input.addressDetails?.province,
          provinceCode: input.addressDetails?.provinceCode,
          cityMunicipality: input.addressDetails?.cityMunicipality,
          cityMunicipalityCode: input.addressDetails?.cityMunicipalityCode,
          barangay: input.addressDetails?.barangay,
          barangayCode: input.addressDetails?.barangayCode,
          skills: input.skills,
          capabilities: input.capabilities ?? input.skills,
          businessName: input.businessName
        });

        const phoneVerification = await claimSmsRegistrationVerification<{ phoneNumber: string }>(input.mobileVerificationId!);
        const verifiedUser = {
          ...user,
          mobileNumber: phoneVerification.phoneNumber,
          phoneVerified: true,
          verifiedPhoneNumber: phoneVerification.phoneNumber,
          phoneVerifiedAt: new Date().toISOString()
        };
        setCurrentUser(verifiedUser);
        createdUser = verifiedUser;
      } catch (profileError) {
        await deleteCurrentAuthUser().catch(() => undefined);
        throw profileError;
      }
    });
    if (!createdUser) throw new Error("Unable to create this account.");
    return createdUser;
  }

  async function setRole(role: PublicRole) {
    await runAction(async () => {
      if (!currentUser) {
        throw new Error("Please log in before selecting a role.");
      }
      if (currentUser.activeTaskId) {
        throw new Error("Finish your active task before switching account mode.");
      }

      const updates: Partial<UserProfile> = {
        role,
        availabilityStatus: role === "worker" ? "Available" : undefined,
        availability: role === "worker" ? "Available" : undefined,
        verificationStatus: role === "worker" ? currentUser.verificationStatus ?? "Pending Verification" : undefined,
        preferredRadiusKm: role === "worker" ? currentUser.preferredRadiusKm ?? 5 : undefined,
        serviceAreaLatitude: role === "worker" ? currentUser.serviceAreaLatitude : undefined,
        serviceAreaLongitude: role === "worker" ? currentUser.serviceAreaLongitude : undefined,
        serviceAreaUpdatedAt: role === "worker" ? currentUser.serviceAreaUpdatedAt : undefined,
        currentLatitude: role === "worker" ? currentUser.currentLatitude : undefined,
        currentLongitude: role === "worker" ? currentUser.currentLongitude : undefined
      };
      await updateUserProfile(currentUser.id, updates);
      setCurrentUser({
        ...currentUser,
        ...updates
      });
    });
  }

  async function logout() {
    await runAction(async () => {
      if (currentUser) await disableCurrentPushToken(currentUser.id);
      await logoutFromFirebase();
      setCurrentUser(null);
      setAuthority("user");
      setNotifications([]);
    });
  }

  async function updateProfile(updates: Partial<UserProfile>) {
    await runAction(async () => {
      if (!currentUser) {
        throw new Error("Please log in before updating your profile.");
      }

      const safeUpdates: Partial<UserProfile> = {
        fullName: updates.fullName,
        address: updates.address,
        region: updates.region,
        regionCode: updates.regionCode,
        province: updates.province,
        provinceCode: updates.provinceCode,
        cityMunicipality: updates.cityMunicipality,
        cityMunicipalityCode: updates.cityMunicipalityCode,
        barangay: updates.barangay,
        barangayCode: updates.barangayCode,
        skills: updates.skills,
        capabilities: updates.capabilities,
        availabilityStatus: updates.availabilityStatus,
        availability: updates.availability,
        businessName: updates.businessName,
        profilePhotoUrl: updates.profilePhotoUrl,
        experienceDescription: updates.experienceDescription,
        yearsOfExperience: updates.yearsOfExperience,
        validIdType: updates.validIdType,
        validIdUrl: updates.validIdUrl,
        medicalCertificateUrl: updates.medicalCertificateUrl,
        policeClearanceUrl: updates.policeClearanceUrl,
        serviceAreaLatitude: updates.serviceAreaLatitude,
        serviceAreaLongitude: updates.serviceAreaLongitude,
        serviceAreaUpdatedAt: updates.serviceAreaUpdatedAt,
        currentLatitude: updates.currentLatitude,
        currentLongitude: updates.currentLongitude,
        locationUpdatedAt: updates.locationUpdatedAt,
        locationAccuracyMeters: updates.locationAccuracyMeters,
        locationSource: updates.locationSource,
        preferredRadiusKm: updates.preferredRadiusKm
      };

      const savedUpdates = await updateUserProfile(currentUser.id, safeUpdates);
      setCurrentUser({
        ...currentUser,
        ...savedUpdates
      });
    });
  }

  async function createTask(input: TaskInput) {
    let createdTask: Task | undefined;

    await runAction(async () => {
      if (!currentUser) {
        throw new Error("Please log in before posting a task.");
      }

      if (currentUser.role !== "client") {
        throw new Error("Only clients can post tasks.");
      }
      if (!isMarketplaceVerified(currentUser)) {
        throw new Error(verificationRequiredMessage(currentUser, "post tasks"));
      }

      validateTask(input);
      createdTask = await createTaskInFirestore({
        ...input,
        clientId: currentUser.id,
        title: input.title.trim(),
        description: input.description.trim(),
        location: input.location.trim(),
        wage: input.wage.trim()
      });

    });

    if (!createdTask) {
      throw new Error("Unable to create task.");
    }

    return createdTask;
  }

  async function updateTaskTerms(taskId: string, input: TaskTerms) {
    await runAction(async () => {
      if (!currentUser || currentUser.role !== "client") {
        throw new Error("Only the employer can edit a task.");
      }
      const task = tasks.find((item) => item.id === taskId);
      if (!task) throw new Error("Task not found.");
      const completeTerms = { ...getTaskTerms(task), ...input } as TaskTerms;
      validateTask({
        ...completeTerms,
        paymentMethod: task.paymentMethod,
        durationValue: completeTerms.durationValue ?? 0,
        durationUnit: completeTerms.durationUnit ?? "day",
        pricingMode: completeTerms.pricingMode ?? "fixed",
        perks: completeTerms.perks ?? []
      });
      await updateTaskTermsInFirestore(taskId, completeTerms, currentUser);
    });
  }

  async function respondToTaskChangeRequest(taskId: string, accept: boolean) {
    await runAction(async () => {
      if (!currentUser || currentUser.role !== "worker") {
        throw new Error("Only the assigned tasker can review these changes.");
      }
      await respondToTaskChangeRequestInFirestore(taskId, accept, currentUser);
    });
  }

  async function cancelTask(taskId: string, reason: string) {
    await runAction(async () => {
      if (!currentUser) throw new Error("Please log in before cancelling a task.");
      const task = tasks.find((item) => item.id === taskId);
      if (!task) throw new Error("Task not found.");
      await cancelTaskInFirestore(taskId, reason, currentUser);
    });
  }

  async function acceptTask(taskId: string, proposedAmount?: string) {
    await runAction(async () => {
      if (!currentUser) {
        throw new Error("Please log in before applying to a task.");
      }

      if (currentUser.role !== "worker") {
        throw new Error("Only workers can apply to tasks.");
      }
      if (!isMarketplaceVerified(currentUser)) {
        throw new Error(verificationRequiredMessage(currentUser, "apply to tasks"));
      }

      const task = tasks.find((item) => item.id === taskId);
      if (!task) throw new Error("Task not found.");
      assertCanApply(task, currentUser, proposedAmount?.trim());
      await applyToTask(taskId, currentUser, proposedAmount);
      await recordMatchingApplication(taskId, currentUser.id).catch(() => undefined);
    });
  }

  async function withdrawApplication(taskId: string) {
    await runAction(async () => {
      if (!currentUser || currentUser.role !== "worker") {
        throw new Error("Only workers can withdraw an application.");
      }
      await withdrawTaskApplication(taskId, currentUser);
    });
  }

  async function rejectApplication(taskId: string, workerId: string) {
    await runAction(async () => {
      if (!currentUser || currentUser.role !== "client") {
        throw new Error("Only clients can reject an application.");
      }
      await rejectTaskApplication(taskId, workerId, currentUser);
    });
  }

  async function updateTaskStatus(taskId: string, status: TaskStatus, workerId?: string, checkInLocation?: CapturedLocation) {
    await runAction(async () => {
      if (!currentUser) {
        throw new Error("Please log in before updating a task.");
      }

      const task = tasks.find((item) => item.id === taskId);

      if (!task) {
        throw new Error("Task not found.");
      }

      const nextWorkerId = workerId ?? task?.workerId ?? (currentUser?.role === "worker" ? currentUser.id : undefined);
      assertTaskTransition(task, status, currentUser, nextWorkerId);

      if (status === "In Progress" || status === "Finished") {
        // The Firestore rule remains the authority. This preflight improves the
        // message when the trusted API is available, but a temporary API outage
        // must not strand legacy/no-fee tasks that the rule can still allow.
        try {
          const eligibility = await checkTaskFeeProgressionEligibility(taskId);
          if (!eligibility.allowed) throw new Error(eligibility.message);
        } catch (eligibilityError) {
          const message = eligibilityError instanceof Error ? eligibilityError.message : "";
          if (message.includes("TASKLINK service fee")) throw eligibilityError;
        }
      }

      if (status === "Accepted") {
        if (!nextWorkerId) throw new Error("Choose an active applicant before accepting a worker.");
        await acceptTaskerApplication(taskId, nextWorkerId);
        return;
      }

      let actor = currentUser;
      if (currentUser.role === "worker" && (status === "In Progress" || status === "Pending Approval")) {
        // The active-task screen already maintains a fresh foreground reading.
        // Reuse it when available so starting/finishing does not trigger a second
        // permission request or GPS lookup. The geofence check below still
        // validates source, freshness, accuracy, and distance before the write.
        const captured = checkInLocation ?? await captureForegroundLocation();
        const locationUpdates: Partial<UserProfile> = {
          currentLatitude: captured.latitude,
          currentLongitude: captured.longitude,
          locationUpdatedAt: captured.capturedAt,
          locationAccuracyMeters: captured.accuracyMeters,
          locationSource: captured.source
        };
        await updateUserProfile(currentUser.id, locationUpdates);
        actor = { ...currentUser, ...locationUpdates };
        const check = getGeofenceCheck(actor, task);
        if (!check.allowed) throw new Error(`Location check: ${check.reason}`);
      }

      await updateTaskStatusInFirestore(taskId, status, actor, nextWorkerId);
    });
  }

  async function submitPaymentProof(taskId: string, proofOfPaymentText: string, proofOfPaymentUrl?: string) {
    await runAction(async () => {
      if (!currentUser || currentUser.role !== "client") {
        throw new Error("Only the client can submit payment proof for this task.");
      }

      const task = tasks.find((item) => item.id === taskId);

      if (!task) {
        throw new Error("Task not found.");
      }

      if (task.clientId !== currentUser.id) {
        throw new Error("Only the client who posted this task can submit payment proof.");
      }

      await updateTaskPaymentVerification(
        taskId,
        currentUser.id,
        "Submitted",
        proofOfPaymentText.trim() || undefined,
        proofOfPaymentUrl
      );
    });
  }

  async function markCashPaymentPaid(taskId: string) {
    await runAction(async () => {
      if (!currentUser || currentUser.role !== "client") throw new Error("Only the employer can confirm paying cash.");
      await markCashPaymentPaidInApi(taskId);
    });
  }

  async function acknowledgeCashPayment(taskId: string) {
    let result: CashPinIssueResult | undefined;
    await runAction(async () => {
      if (!currentUser || currentUser.role !== "worker") throw new Error("Only the assigned tasker can confirm receiving cash.");
      result = await acknowledgeCashPaymentReceived(taskId);
    });
    if (!result) throw new Error("Cash confirmation PIN was not available. Please try again.");
    return result;
  }

  async function verifyCashPaymentPin(taskId: string, pin: string) {
    await runAction(async () => {
      if (!currentUser || currentUser.role !== "client") throw new Error("Only the employer can enter the cash confirmation PIN.");
      await verifyCashPaymentPinInApi(taskId, pin);
    });
  }

  async function submitGcashReceivingDetails(taskId: string, mobileNumber: string, qrPath?: string, removeQr?: boolean) {
    await runAction(async () => {
      if (!currentUser || currentUser.role !== "worker") throw new Error("Only the assigned worker can submit GCash receiving details.");
      await submitGcashTaskForApproval(taskId, currentUser, { mobileNumber, qrPath, removeQr });
    });
  }

  async function confirmGcashPaymentSentForTask(taskId: string, reference?: string, proofPath?: string) {
    await runAction(async () => {
      if (!currentUser || currentUser.role !== "client") throw new Error("Only the employer can confirm that a GCash payment was sent.");
      await confirmGcashPaymentSent(taskId, currentUser, reference, proofPath);
    });
  }

  async function confirmGcashPaymentReceivedForTask(taskId: string) {
    await runAction(async () => {
      if (!currentUser || currentUser.role !== "worker") throw new Error("Only the assigned worker can confirm payment receipt.");
      await confirmGcashPaymentReceived(taskId, currentUser);
    });
  }

  async function reportGcashPaymentNotReceivedForTask(taskId: string) {
    await runAction(async () => {
      if (!currentUser || currentUser.role !== "worker") throw new Error("Only the assigned worker can report a missing payment.");
      await reportGcashPaymentNotReceived(taskId, currentUser);
    });
  }

  async function submitWorkerPaymentProof(taskId: string, proofOfPaymentText: string, proofOfPaymentUrl?: string) {
    await runAction(async () => {
      if (!currentUser || currentUser.role !== "worker") {
        throw new Error("Only the assigned tasker can upload a tasker receipt.");
      }
      if (!proofOfPaymentUrl) {
        throw new Error("Upload an image or PDF receipt before submitting.");
      }
      await updateWorkerPaymentEvidence(taskId, currentUser, proofOfPaymentUrl, proofOfPaymentText);
    });
  }

  async function sendMessage(taskId: string, message: string, receiverId?: string) {
    await runAction(async () => {
      if (!currentUser) {
        throw new Error("Please log in before sending a message.");
      }

      const task = tasks.find((item) => item.id === taskId);

      if (!task) {
        throw new Error("Task not found.");
      }

      const trimmedMessage = message.trim();
      if (!trimmedMessage) throw new Error("Enter a message before sending.");
      if (trimmedMessage.length > 2000) throw new Error("Messages can contain up to 2,000 characters.");

      const participantIds = [task.clientId, task.workerId, ...(task.applicantIds ?? [])].filter(Boolean);

      if (!participantIds.includes(currentUser.id)) {
        throw new Error("Only task participants can use this chat.");
      }

      const nextReceiverId =
        currentUser.role === "worker"
          ? task.clientId
          : getClientMessageReceiverId(task, receiverId);

      if (!nextReceiverId) {
        throw new Error("This chat will be available after a worker applies.");
      }

      await sendMessageToFirestore({
        taskId,
        senderId: currentUser.id,
        receiverId: nextReceiverId,
        message: trimmedMessage,
        timestamp: new Date().toISOString()
      }, currentUser.role === "worker" ? currentUser.id : nextReceiverId);
    });
  }

  async function markMessagesRead(taskId: string, otherParticipantId: string) {
    if (!currentUser) return;
    await markConversationMessagesRead(taskId, currentUser.id, otherParticipantId, messages);
  }

  async function loadOlderChatMessages() {
    if (!currentUser || !messages.length) return 0;
    const oldestTimestamp = messages.reduce((oldest, message) =>
      message.timestamp < oldest ? message.timestamp : oldest, messages[0].timestamp);
    const older = await loadOlderMessages(currentUser.id, oldestTimestamp);
    setMessages((existing) => mergeMessages(existing, older));
    return older.length;
  }

  async function markNotificationAsRead(notificationId: string) {
    await markNotificationRead(notificationId);
  }

  async function markNotificationAsOpened(notificationId: string) {
    await markNotificationOpened(notificationId);
  }

  async function markEveryNotificationRead() {
    await markAllNotificationsRead(notifications);
  }

  async function updateNotificationPreferences(updates: Partial<NotificationPreferences>) {
    if (!currentUser) throw new Error("Please log in before changing notification settings.");
    const next = { ...notificationPreferences, ...updates };
    if (updates.pushEnabled === true) await registerPushToken(currentUser.id);
    if (updates.pushEnabled === false) await disableCurrentPushToken(currentUser.id);
    await saveNotificationPreferences(currentUser.id, next);
    setNotificationPreferences(next);
  }

  function getClientMessageReceiverId(task: Task, requestedReceiverId?: string) {
    const applicantIds = task.applicantIds ?? [];
    const validWorkerIds = [task.workerId, ...applicantIds].filter(Boolean);

    if (requestedReceiverId && validWorkerIds.includes(requestedReceiverId)) {
      return requestedReceiverId;
    }

    if (task.workerId) {
      return task.workerId;
    }

    return applicantIds.length === 1 ? applicantIds[0] : undefined;
  }

  async function submitRating(taskId: string, score: number, feedback: string) {
    await runAction(async () => {
      if (!currentUser) {
        throw new Error("Please log in before submitting a rating.");
      }

      const task = tasks.find((item) => item.id === taskId);

      if (!task) {
        throw new Error("Task not found.");
      }

      if (task.status !== "Finished" && task.status !== "Archived") {
        throw new Error("Ratings are available after the task is finished.");
      }

      if (score < 1 || score > 5 || !Number.isInteger(score)) {
        throw new Error("Choose a rating from 1 to 5.");
      }

      if (currentUser.id !== task.clientId && currentUser.id !== task.workerId) {
        throw new Error("Only task participants can submit a rating.");
      }

      const targetUserId = currentUser.role === "worker" ? task.clientId : task.workerId;

      if (!targetUserId) {
        throw new Error("There is no user to rate yet.");
      }

      await addRatingToFirestore({
        reviewerId: currentUser.id,
        targetUserId,
        taskId,
        score,
        feedback
      });
    });
  }

  function getTaskMessages(taskId: string, otherParticipantId?: string) {
    return messages.filter((message) =>
      message.taskId === taskId
      && (!otherParticipantId
        || message.senderId === otherParticipantId
        || message.receiverId === otherParticipantId)
    );
  }

  function getUserById(userId?: string) {
    return users.find((user) => user.id === userId);
  }

  function clearError() {
    setError(null);
  }

  function clearActionErrorDialog() {
    setActionErrorDialog(null);
    setError(null);
  }

  function retryDataSync() {
    setError(null);
    setSubscriptionRefreshKey((value) => value + 1);
  }

  const value = useMemo<AppContextValue>(
    () => ({
      currentUser,
      authority,
      users,
      tasks,
      taskMatches,
      messages,
      ratings,
      notifications,
      notificationPreferences,
      usingFirebase,
      appLoading,
      actionLoading,
      error,
      actionErrorDialog,
      login,
      loginWithVerificationCode,
      register,
      setRole,
      logout,
      updateProfile,
      getUserById,
      createTask,
      updateTaskTerms,
      respondToTaskChangeRequest,
      cancelTask,
      acceptTask,
      withdrawApplication,
      rejectApplication,
      updateTaskStatus,
      submitPaymentProof,
      submitWorkerPaymentProof,
      markCashPaymentPaid,
      acknowledgeCashPayment,
      verifyCashPaymentPin,
      submitGcashReceivingDetails,
      confirmGcashPaymentSent: confirmGcashPaymentSentForTask,
      confirmGcashPaymentReceived: confirmGcashPaymentReceivedForTask,
      reportGcashPaymentNotReceived: reportGcashPaymentNotReceivedForTask,
      sendMessage,
      markMessagesRead,
      loadOlderChatMessages,
      markNotificationAsRead,
      markNotificationAsOpened,
      markEveryNotificationRead,
      updateNotificationPreferences,
      submitRating,
      getTaskMessages,
      clearError,
      clearActionErrorDialog,
      retryDataSync
    }),
    [currentUser, authority, users, tasks, taskMatches, messages, ratings, notifications, notificationPreferences, appLoading, actionLoading, error, actionErrorDialog]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

function isBlockedAccount(user: UserProfile) {
  return user.accountStatus === "suspended" || user.accountStatus === "deleted";
}

function blockedAccountMessage(user: UserProfile) {
  if (user.accountStatus === "suspended") {
    const reason = user.restrictionReason ? ` Reason: ${user.restrictionReason}` : "";
    return `This account is restricted.${reason} Contact TASKLINK support to request a review.`;
  }
  return "This account is unavailable. Contact TASKLINK support if you believe this is an error.";
}

function mergeMessages(existing: ChatMessage[], incoming: ChatMessage[]) {
  const merged = new Map(existing.map((message) => [message.id, message]));
  incoming.forEach((message) => merged.set(message.id, message));
  return [...merged.values()].sort((left, right) =>
    new Date(left.timestamp).getTime() - new Date(right.timestamp).getTime());
}

function validateRegistration(input: RegisterInput) {
  if (!input.fullName.trim()) {
    throw new Error("Full name is required.");
  }

  if (!normalizePhilippineMobileNumber(input.mobileNumber)) {
    throw new Error("Enter a Philippine mobile number as 09XXXXXXXXX or +639XXXXXXXXX.");
  }

  if (!input.mobileVerificationId) {
    throw new Error("Verify your mobile number before creating an account.");
  }

  if (!input.address.trim()) {
    throw new Error("Address or barangay is required.");
  }

  if (!input.password || input.password.length < 6) {
    throw new Error("Password must be at least 6 characters.");
  }
}

function validateTask(input: TaskInput) {
  const errors = getTaskPostingErrors({
    ...input,
    durationValue: input.durationValue,
    scheduleMode: input.scheduleMode ?? "fixed",
    paymentMethod: input.paymentMethod
  });
  const firstError = Object.values(errors)[0];
  if (firstError) throw new Error(firstError);

  if (!input.title.trim()) {
    throw new Error("Task title is required.");
  }

  if (!input.category.trim()) {
    throw new Error("Choose a task category.");
  }

  if (!input.location.trim()) {
    throw new Error("A recognizable task landmark is required.");
  }

  if (!hasValidCoordinates({ latitude: input.latitude, longitude: input.longitude }) || !input.locationSource) {
    throw new Error("Set a valid task pin using device location or the map.");
  }

  if (!input.geofenceRadius || input.geofenceRadius < 100 || input.geofenceRadius > 5000) {
    throw new Error("Choose a task service radius from 100 to 5,000 meters.");
  }

  if (input.pricingMode === "fixed" && (!isValidMoneyAmount(input.wage) || Number(input.wage) < 150)) {
    throw new Error("Minimum budget is ₱150.");
  }
  if (!Number.isInteger(input.durationValue) || input.durationValue < 1 || input.durationValue > 365) {
    throw new Error("Enter a duration from 1 to 365.");
  }
  const requiredCapabilities = input.requiredCapabilities?.filter(Boolean) ?? (input.requiredCapability ? [input.requiredCapability] : []);
  if (!requiredCapabilities.length || requiredCapabilities.length > 3 ||
      new Set(requiredCapabilities).size !== requiredCapabilities.length ||
      requiredCapabilities.some((capability) => !workerCapabilities.includes(capability))) {
    throw new Error("Select from one to three required capabilities.");
  }
  if (input.scheduleMode === "anytime") {
    if (!isValidScheduleDate(input.scheduleDate)) {
      throw new Error("Choose a valid date for an anytime task.");
    }
  } else {
    const scheduleStart = Date.parse(input.scheduleStart ?? "");
    const scheduleEnd = Date.parse(input.scheduleEnd ?? "");
    if (!Number.isFinite(scheduleStart) || !Number.isFinite(scheduleEnd) || scheduleEnd <= scheduleStart) {
      throw new Error("Enter a valid schedule with an end after the start.");
    }
  }
  if (input.perks.some((perk) => perk.length > 80) || input.perks.length > 10) {
    throw new Error("Add up to 10 perks, with 80 characters per perk.");
  }
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error("useApp must be used inside AppProvider");
  }

  return context;
}
