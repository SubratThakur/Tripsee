import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { API_CONFIG } from "../api/config";
import { tripsApi, type AccountSession } from "../api/tripsApi";
import { colors, spacing, typography } from "../theme/tokens";
import { googleLoginError } from "./googleLoginError";

type GoogleIdentity = {
  initialize: (config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
    ux_mode: "popup";
  }) => void;
  renderButton: (element: HTMLElement, config: {
    type: "standard"; theme: "outline_dark"; size: "large"; text: "signin_with"; shape: "pill"; width?: number;
    click_listener: () => void;
  }) => void;
};

const clientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
let loading: Promise<GoogleIdentity> | undefined;

function loadGoogle() {
  const identity = () => (window as Window & { google?: { accounts?: { id?: GoogleIdentity } } }).google?.accounts?.id;
  const ready = identity();
  if (ready) return Promise.resolve(ready);
  if (loading) return loading;
  loading = new Promise<GoogleIdentity>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.onload = () => {
      const sdk = identity();
      if (sdk) resolve(sdk);
      else { script.remove(); reject(new Error("Google Identity Services did not load")); }
    };
    script.onerror = () => {
      script.remove();
      reject(new Error("Google Identity Services did not load"));
    };
    document.head.append(script);
  }).catch(error => {
    loading = undefined;
    throw error;
  });
  return loading;
}

type Props = {
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onSuccess: (session: AccountSession) => Promise<void>;
  onError: (message: string) => void;
};

export function GoogleLogin(props: Props) {
  const [loadError, setLoadError] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const current = useRef(props);
  current.current = props;

  useEffect(() => {
    const element = container.current;
    if (!clientId || !API_CONFIG.enabled || !element) return;
    let active = true;
    let submitting = false;
    let googleOpened = false;
    let retryAfterReturn: ReturnType<typeof setTimeout> | undefined;
    let renderButton: (() => void) | undefined;
    function restoreButton() {
      if (!googleOpened || document.visibilityState !== "visible" || retryAfterReturn) return;
      // A credential can arrive just after the browser returns focus from Google.
      retryAfterReturn = setTimeout(() => {
        retryAfterReturn = undefined;
        if (!active || !googleOpened || submitting || document.visibilityState !== "visible") return;
        googleOpened = false;
        renderButton?.();
      }, 500);
    }
    const login = async ({ credential }: { credential?: string }) => {
      if (!active || submitting || current.current.busy) return;
      googleOpened = false;
      if (!credential) {
        renderButton?.();
        return;
      }
      submitting = true;
      current.current.setBusy(true);
      current.current.onError("");
      try {
        const session = await tripsApi.google(credential);
        if (active) await current.current.onSuccess(session);
      } catch (error) {
        if (active) current.current.onError(googleLoginError(error, "web"));
      } finally {
        submitting = false;
        if (active) current.current.setBusy(false);
      }
    };
    void loadGoogle().then(sdk => {
      if (!active) return;
      sdk.initialize({ client_id: clientId, callback: login, ux_mode: "popup" });
      renderButton = () => {
        const width = Math.min(element.clientWidth, 400);
        element.replaceChildren();
        sdk.renderButton(element, { type: "standard", theme: "outline_dark", size: "large", text: "signin_with", shape: "pill",
          click_listener: () => {
            clearTimeout(retryAfterReturn);
            retryAfterReturn = undefined;
            googleOpened = true;
            current.current.onError("");
          }, ...(width >= 200 ? { width } : {}) });
      };
      renderButton();
      window.addEventListener("focus", restoreButton);
      window.addEventListener("pageshow", restoreButton);
      document.addEventListener("visibilitychange", restoreButton);
    }).catch(() => { if (active) setLoadError(true); });
    return () => {
      active = false;
      clearTimeout(retryAfterReturn);
      window.removeEventListener("focus", restoreButton);
      window.removeEventListener("pageshow", restoreButton);
      document.removeEventListener("visibilitychange", restoreButton);
      element.replaceChildren();
    };
  }, []);

  if (!clientId || !API_CONFIG.enabled) return null;
  return <View style={styles.root} testID="auth-google-web">
    <View style={styles.divider}><View style={styles.line} /><Text style={styles.or}>or</Text><View style={styles.line} /></View>
    <div className="tripsee-google-button" ref={container} inert={props.busy}
      style={{ width: "100%", display: "flex", justifyContent: "center" }} />
    {loadError && <Text style={styles.error} accessibilityRole="alert">Google sign-in couldn’t load. You can still sign in with email.</Text>}
  </View>;
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  divider: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  line: { flex: 1, height: 1, backgroundColor: colors.border },
  or: { color: colors.textTertiary, fontSize: typography.caption },
  error: { color: colors.warning, fontSize: typography.caption },
});
