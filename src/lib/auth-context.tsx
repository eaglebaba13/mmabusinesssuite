import * as React from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type AppRole =
  | "super_admin"
  | "founder"
  | "franchisee"
  | "sales"
  | "accounts"
  | "inventory"
  | "academy_admin"
  | "webinar"
  | "hr"
  | "white_label"
  | "trainer"
  | "support"
  | "package_sales"
  | "nail_emporium"
  | "state_franchisee";

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  roles: AppRole[];
  loading: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  hasRole: (role: AppRole) => boolean;
  hasAnyRole: (roles: AppRole[]) => boolean;
  signOut: () => Promise<void>;
  refreshRoles: () => Promise<void>;
}

const AuthContext = React.createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<User | null>(null);
  const [session, setSession] = React.useState<Session | null>(null);
  const [roles, setRoles] = React.useState<AppRole[]>([]);
  const [loading, setLoading] = React.useState(true);

  const loadedUserIdRef = React.useRef<string | null>(null);

  const loadRoles = React.useCallback(async (userId: string) => {
    const { data } = await supabase.from("user_roles").select("role").eq("user_id", userId);
    setRoles((data ?? []).map((r) => r.role as AppRole));
  }, []);

  React.useEffect(() => {
    let cancelled = false;

    // Auth state listener FIRST
    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      setSession(newSession);
      const nextUser = newSession?.user ?? null;

      if (nextUser) {
        const isSameUser = loadedUserIdRef.current === nextUser.id;
        // Avoid unmounting active pages/modals on tab-switch TOKEN_REFRESHED / SIGNED_IN for the same user
        if (isSameUser) {
          setUser((prev) => (prev?.id === nextUser.id ? prev : nextUser));
          if (event === "USER_UPDATED") {
            setTimeout(() => {
              if (!cancelled) loadRoles(nextUser.id);
            }, 0);
          }
          return;
        }

        loadedUserIdRef.current = nextUser.id;
        setUser(nextUser);
        setLoading(true);
        // defer to avoid deadlock
        setTimeout(async () => {
          await loadRoles(nextUser.id);
          if (!cancelled) setLoading(false);
        }, 0);
      } else {
        loadedUserIdRef.current = null;
        setUser(null);
        setRoles([]);
        setLoading(false);
      }
    });

    // THEN initial check
    supabase.auth.getSession().then(async ({ data: { session: existing } }) => {
      setSession(existing);
      const existingUser = existing?.user ?? null;
      loadedUserIdRef.current = existingUser?.id ?? null;
      setUser(existingUser);
      if (existingUser) {
        await loadRoles(existingUser.id);
      }
      if (!cancelled) setLoading(false);
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [loadRoles]);

  const value: AuthContextValue = {
    user,
    session,
    roles,
    loading,
    isAuthenticated: !!user,
    isAdmin: roles.includes("super_admin") || roles.includes("founder"),
    hasRole: (r) => roles.includes(r),
    hasAnyRole: (rs) => rs.some((r) => roles.includes(r)),
    signOut: async () => {
      await supabase.auth.signOut();
    },
    refreshRoles: async () => {
      if (user) await loadRoles(user.id);
    },
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = React.useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
