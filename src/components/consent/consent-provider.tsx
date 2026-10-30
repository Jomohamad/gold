"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  ACCEPT_ALL,
  CONSENT_CHANGE_EVENT,
  DENY_OPTIONAL,
  OPEN_CONSENT_SETTINGS_EVENT,
  getConsentSnapshot,
  subscribeConsent,
  writeConsent,
  type ConsentCategory,
  type ConsentChoice,
  type ConsentState,
} from "@/lib/consent";

interface ConsentContextValue {
  consent: ConsentState | null;
  ready: boolean;
  settingsOpen: boolean;
  openSettings: () => void;
  closeSettings: () => void;
  acceptAll: () => ConsentState;
  rejectOptional: () => ConsentState;
  saveChoice: (choice: ConsentChoice) => ConsentState;
  allows: (category: Exclude<ConsentCategory, "necessary">) => boolean;
}

const ConsentContext = createContext<ConsentContextValue | null>(null);

/** Never changes, but lets React distinguish the server render from hydration. */
const subscribeHydration = () => () => {};
const getHydrated = () => true;
const getServerHydrated = () => false;

/**
 * Provides the visitor's cookie choice to every client component.
 *
 * The stored choice is an external store (`useSyncExternalStore`), not an
 * effect that calls setState: the server snapshot is `null`/not-ready and the
 * browser snapshot is the persisted record, so hydration stays deterministic
 * and no optional script can start before the choice has been read.
 */
export function ConsentProvider({ children }: { children: ReactNode }) {
  const consent = useSyncExternalStore(subscribeConsent, getConsentSnapshot, () => null);
  const ready = useSyncExternalStore(subscribeHydration, getHydrated, getServerHydrated);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    const onOpenSettings = () => setSettingsOpen(true);
    const onConsentChange = () => setSettingsOpen(false);
    window.addEventListener(OPEN_CONSENT_SETTINGS_EVENT, onOpenSettings);
    window.addEventListener(CONSENT_CHANGE_EVENT, onConsentChange);
    return () => {
      window.removeEventListener(OPEN_CONSENT_SETTINGS_EVENT, onOpenSettings);
      window.removeEventListener(CONSENT_CHANGE_EVENT, onConsentChange);
    };
  }, []);

  const acceptAll = useCallback(() => {
    const next = writeConsent(ACCEPT_ALL);
    setSettingsOpen(false);
    return next;
  }, []);

  const rejectOptional = useCallback(() => {
    const next = writeConsent(DENY_OPTIONAL);
    setSettingsOpen(false);
    return next;
  }, []);

  const saveChoice = useCallback((choice: ConsentChoice) => {
    const next = writeConsent(choice);
    setSettingsOpen(false);
    return next;
  }, []);

  const allows = useCallback(
    (category: Exclude<ConsentCategory, "necessary">) => consent?.[category] === true,
    [consent]
  );

  const value = useMemo<ConsentContextValue>(
    () => ({
      consent,
      ready,
      settingsOpen,
      openSettings: () => setSettingsOpen(true),
      closeSettings: () => setSettingsOpen(false),
      acceptAll,
      rejectOptional,
      saveChoice,
      allows,
    }),
    [consent, ready, settingsOpen, acceptAll, rejectOptional, saveChoice, allows]
  );

  return <ConsentContext.Provider value={value}>{children}</ConsentContext.Provider>;
}

export function useConsent(): ConsentContextValue {
  const value = useContext(ConsentContext);
  if (!value) {
    throw new Error("useConsent must be used inside ConsentProvider");
  }
  return value;
}
