import { Alert } from "../components/Alert";
import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Network from "expo-network";
import { API_CONFIG, setAuthToken } from "../api/config";
import { tripsApi, type AccountSession } from "../api/tripsApi";
import { parseInviteToken } from "../api/sharing";
import { useOfflineSync } from "../offline/useOfflineSync";
import { checkStartup, type StartupResult } from "./checkStartup";
import { forgetSession, rememberSession } from "./sessionStore";

const STARTUP_TIMEOUT_MS = Platform.OS === "web" ? 20000 : 6000;
const welcomeKey = "tripsee:welcome-seen";
const reachable = (state: Network.NetworkState) => state.isInternetReachable ?? state.isConnected;

export function useStartup() {
  const [route, setRoute] = useState<StartupResult | { kind: "checking" | "logout" | "logoutFailed" }>({ kind: "checking" });
  const [invite, setInvite] = useState<string>();
  const [register, setRegister] = useState(false);
  const disconnect = useCallback((reason: "offline" | "unavailable" | "expired") => {
    if (reason !== "expired") return setRoute({ kind: reason });
    setRoute({ kind: "logout" });
    void forgetSession().then(() => setRoute({ kind: "login", expired: true }),
      () => setRoute({ kind: "logoutFailed" }));
  }, []);
  const offlineNotice = useOfflineSync(route.kind === "ready" ? route.session : undefined, disconnect);

  useEffect(() => {
    if (!API_CONFIG.enabled) return;
    let pending = true;
    const receive = (url: string | null) => {
      const token = url && parseInviteToken(url);
      if (token) setInvite(token);
    };
    if (Platform.OS === "web") {
      const readInvite = () => receive(window.location.href);
      readInvite();
      window.addEventListener("hashchange", readInvite);
      return () => window.removeEventListener("hashchange", readInvite);
    }
    const listener = Linking.addEventListener("url", ({ url }) => {
      pending = false;
      receive(url);
    });
    void Linking.getInitialURL().then(url => { if (pending) receive(url); }).catch(() => {});
    return () => { pending = false; listener.remove(); };
  }, []);

  useEffect(() => {
    if (route.kind !== "checking") return;
    const controller = new AbortController();
    let online: boolean | undefined;
    const network = !API_CONFIG.enabled ? Promise.resolve(undefined) : Network.getNetworkStateAsync().then(state => {
      online = reachable(state);
      return online;
    }).catch(() => undefined);
    const timer = setTimeout(() => {
      controller.abort();
      setRoute({ kind: online === false ? "offline" : "unavailable" });
    }, STARTUP_TIMEOUT_MS);
    async function start() {
      const seen = API_CONFIG.enabled && await AsyncStorage.getItem(welcomeKey).catch(() => null);
      const result = await checkStartup(!!seen, controller.signal, network);
      if (controller.signal.aborted) return;
      clearTimeout(timer);
      setAuthToken(result.kind === "ready" ? result.session.token : null);
      setRoute(result);
    }
    void start();
    return () => { clearTimeout(timer); controller.abort(); };
  }, [route.kind]);

  function retry() { setRoute({ kind: "checking" }); }
  useEffect(() => {
    if (route.kind !== "offline" && route.kind !== "unavailable") return;
    let watching = true;
    let disconnected = route.kind === "offline";
    const connection = Network.addNetworkStateListener(state => {
      if (reachable(state) === false) disconnected = true;
      if (disconnected && reachable(state)) retry();
    });
    const foreground = AppState.addEventListener("change", state => {
      if (state !== "active") return;
      void Network.getNetworkStateAsync().then(current => {
        if (watching && reachable(current) !== false) retry();
      }).catch(() => { if (watching) retry(); });
    });
    return () => { watching = false; connection.remove(); foreground.remove(); };
  }, [route.kind]);

  function choose(creating: boolean) {
    setRegister(creating);
    setRoute({ kind: "login" });
    void AsyncStorage.setItem(welcomeKey, "1").catch(() => {});
  }

  async function signIn(session: AccountSession) {
    try {
      await rememberSession(session);
    } catch {
      Alert.alert("Signed in for now", "Secure storage is unavailable. Sign in again next time you open TripSee.");
    }
    void AsyncStorage.setItem(welcomeKey, "1").catch(() => {});
    setRegister(false);
    setAuthToken(session.token);
    setRoute({ kind: "ready", session });
  }

  async function logout() {
    // Capture the current token for revocation before detaching the account.
    const revoked = tripsApi.logout().then(() => true, () => false);
    await clearSaved();
    if (!await revoked) {
      Alert.alert("Couldn’t revoke the server session", "It will expire automatically.");
    }
  }

  async function clearSaved() {
    setAuthToken(null);
    setInvite(undefined);
    setRoute({ kind: "logout" });
    try {
      await forgetSession();
      setRoute({ kind: "login" });
    } catch {
      setRoute({ kind: "logoutFailed" });
    }
  }

  function consumeInvite() {
    if (Platform.OS === "web" && parseInviteToken(window.location.href)) {
      window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
    }
    setInvite(undefined);
  }

  return { route, offlineNotice, register, invite, consumeInvite, choose, signIn, logout, retry, clearSaved };
}
