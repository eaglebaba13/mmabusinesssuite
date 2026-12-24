import * as React from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, KeyRound, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Logo } from "@/components/brand/Logo";
import { PwaInstallBanner } from "@/components/app/PwaInstallBanner";
import { AppDownloadButtons } from "@/components/app/AppDownloadButtons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import heroBg from "@/assets/hero-bg.jpg";

export const Route = createFileRoute("/login")({
  head: () => ({
    meta: [
      { title: "Sign in — MMA Business Suite" },
      { name: "description", content: "Sign in to your MMA Business Suite workspace." },
    ],
    links: [
      { rel: "preload", as: "image", href: heroBg, fetchpriority: "high" } as unknown as Record<string, string>,
    ],
  }),
  component: LoginPage,
});

function getPostLoginTarget(): "/" | "/app/dashboard" {
  if (typeof window !== "undefined") {
    const h = window.location.hostname.toLowerCase();
    if (h === "webinar.makemeartist.com" || h.startsWith("webinar.")) {
      return "/";
    }
  }
  return "/app/dashboard";
}

function LoginPage() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [resetLoading, setResetLoading] = React.useState(false);
  const [resetSentTo, setResetSentTo] = React.useState<string | null>(null);
  const [recoveryMode, setRecoveryMode] = React.useState(false);
  const [newPassword, setNewPassword] = React.useState("");
  const [updatingPassword, setUpdatingPassword] = React.useState(false);
  const emailInputRef = React.useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash.includes("type=recovery")) {
      setRecoveryMode(true);
    }
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setRecoveryMode(true);
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  React.useEffect(() => {
    if (isAuthenticated && !recoveryMode) {
      navigate({ to: getPostLoginTarget() });
    }
  }, [isAuthenticated, recoveryMode, navigate]);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      toast.error("Please enter your email address.");
      emailInputRef.current?.focus();
      return;
    }
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });
    setLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Welcome back.");
    navigate({ to: getPostLoginTarget() });
  };

  const onForgotPassword = async () => {
    const normalizedEmail = email.trim();
    if (!normalizedEmail) {
      toast.error("Enter your email address first, then click Forgot password.");
      emailInputRef.current?.focus();
      return;
    }
    setResetLoading(true);
    const redirectTo =
      typeof window !== "undefined"
        ? `${window.location.origin}/login`
        : "https://besuite.makemeartist.com/login";
    const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
      redirectTo,
    });
    setResetLoading(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setResetSentTo(normalizedEmail);
    toast.success(`Password reset link sent to ${normalizedEmail}`);
  };

  const onUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error("New password must be at least 8 characters.");
      return;
    }
    setUpdatingPassword(true);
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    setUpdatingPassword(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    setRecoveryMode(false);
    toast.success("Password updated! Signing you in…");
    navigate({ to: getPostLoginTarget() });
  };

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-background">
      <PwaInstallBanner />
      <div
        className="absolute inset-0 -z-10 opacity-50"
        style={{ backgroundImage: `url(${heroBg})`, backgroundSize: "cover", backgroundPosition: "center" }}
      />
      <div className="absolute inset-0 -z-10 bg-gradient-to-b from-background/60 via-background/85 to-background" />

      <div className="mx-auto flex flex-1 w-full max-w-md flex-col items-center justify-center px-4 py-8">
        <div className="mb-8">
          <Logo />
        </div>
        <div className="w-full rounded-2xl glass-strong p-8 shadow-gold-lg">
          {recoveryMode ? (
            <>
              <div className="flex items-center gap-2 text-gold">
                <KeyRound className="h-5 w-5" />
                <h1 className="font-display text-2xl text-foreground">Set new password</h1>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                Choose a new password for your Make Me Artist account.
              </p>
              <form onSubmit={onUpdatePassword} className="mt-6 space-y-4">
                <div>
                  <Label htmlFor="new-password">New password</Label>
                  <div className="relative mt-1.5">
                    <Input
                      id="new-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="bg-background/60 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <Button
                  type="submit"
                  disabled={updatingPassword}
                  className="w-full bg-gradient-gold text-background hover:shadow-gold"
                >
                  {updatingPassword ? "Updating…" : "Update password & continue"}
                </Button>
              </form>
            </>
          ) : (
            <>
              <h1 className="font-display text-3xl">Welcome back</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Sign in once for Business Suite &amp; Webinar Hub.
              </p>

              {resetSentTo && (
                <div className="mt-4 flex items-start gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    Password reset email sent to <strong>{resetSentTo}</strong>. Open the link in your email to set a new password.
                  </span>
                </div>
              )}

              <form onSubmit={onSubmit} className="mt-7 space-y-4">
                <div>
                  <Label htmlFor="email">Email</Label>
                  <Input
                    ref={emailInputRef}
                    id="email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onBlur={(e) => setEmail(e.target.value.trim())}
                    className="mt-1.5 bg-background/60"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    <button
                      type="button"
                      onClick={onForgotPassword}
                      disabled={resetLoading}
                      className="text-xs font-medium text-gold hover:underline disabled:opacity-50"
                    >
                      {resetLoading ? "Sending…" : "Forgot password?"}
                    </button>
                  </div>
                  <div className="relative mt-1.5">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="bg-background/60 pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      title={showPassword ? "Hide password" : "Show password"}
                      className="absolute inset-y-0 right-0 flex items-center px-3 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <Button type="submit" disabled={loading} className="w-full bg-gradient-gold text-background hover:shadow-gold">
                  {loading ? "Signing in…" : "Sign in"}
                </Button>
              </form>

              <p className="mt-6 text-center text-sm text-muted-foreground">
                New to MMA Suite?{" "}
                <Link to="/signup" className="font-medium text-gold hover:underline">
                  Create an account
                </Link>
              </p>
            </>
          )}
        </div>
        <div className="mt-5 flex flex-col items-center gap-2">
          <span className="text-[11px] uppercase tracking-wider text-muted-foreground">
            Direct App Downloads
          </span>
          <AppDownloadButtons className="flex-wrap justify-center" />
        </div>
        <Link to="/" className="mt-5 text-xs text-muted-foreground hover:text-foreground">
          ← Back to home
        </Link>
      </div>
    </div>
  );
}
