import { useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Check, Lock, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { AdminXMark, PixelField, StepMark } from "@/components/admin/primitives";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { env } from "@/lib/env";
import { setRestTokens } from "@/lib/rest-auth";
import { buildAdminHeaders, requestTimeoutSignal, resolveAdminUrl } from "@/api/client";
import { toUserError } from "@/lib/user-error";
import { useSession } from "@/providers/session";
import type { AdminConsoleRole } from "@/types/domain";

export default function SignInPage() {
  const { operator, signInDemo, hydrateRestSession } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const rawFrom = (location.state as { from?: unknown } | null)?.from;
  const redirectTo =
    typeof rawFrom === "string" && rawFrom.startsWith("/") && !rawFrom.startsWith("//") && !rawFrom.startsWith("/sign-in")
      ? rawFrom
      : "/";

  const [step, setStep] = useState<"email" | "code" | "mfa">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [totp, setTotp] = useState("");
  const [demoRole, setDemoRole] = useState<AdminConsoleRole>("FOUNDER");
  const [tempToken, setTempToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (operator) return <Navigate to={redirectTo} replace />;

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError("Enter your Assign Experts work email.");
      return;
    }
    setError(null);
    if (env.demoMode) {
      if (trimmed.includes("admin")) setDemoRole("ADMIN");
      else if (trimmed.includes("founder")) setDemoRole("FOUNDER");
      setStep("code");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(resolveAdminUrl("/api/v1/auth/request-code"), {
        method: "POST",
        headers: buildAdminHeaders(undefined, "POST"),
        credentials: "include",
        signal: requestTimeoutSignal(15_000),
        body: JSON.stringify({ email: trimmed, purpose: "LOGIN" }),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) throw new Error(data.message || "Could not send code.");
      toast.success(`Verification code sent to ${trimmed}.`);
      setStep("code");
    } catch (err) {
      setError(toUserError(err, "Could not send verification code."));
    } finally {
      setBusy(false);
    }
  };

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit email verification code.");
      return;
    }
    setError(null);
    if (env.demoMode) {
      setStep("mfa");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch(resolveAdminUrl("/api/v1/auth/verify-code"), {
        method: "POST",
        headers: buildAdminHeaders(undefined, "POST"),
        credentials: "include",
        signal: requestTimeoutSignal(15_000),
        body: JSON.stringify({ email: email.trim().toLowerCase(), code: code.trim(), purpose: "LOGIN" }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        message?: string;
        userExists?: boolean;
        user?: { role?: string };
        accessToken?: string;
        refreshToken?: string;
        requires2FA?: boolean;
        tempToken?: string;
      };
      if (!res.ok) throw new Error(data.message || "That code is invalid or expired.");
      if (!data.userExists || !data.user) {
        setError("No AdminX account exists for this email. Contact the founder.");
        return;
      }
      const role = String(data.user.role ?? "").toUpperCase();
      if (role !== "FOUNDER" && role !== "ADMIN") {
        setError("This console is restricted to Founder and Admin accounts. Use Supervisor Portal for operations.");
        return;
      }
      if (data.requires2FA && data.tempToken) {
        setTempToken(data.tempToken);
        setStep("mfa");
        return;
      }
      if (data.accessToken) {
        // Note: backend AUTH-005 tracks adding 2FA enforcement directly inside verify-code
        setRestTokens(data.accessToken, data.refreshToken);
        setStep("mfa");
        return;
      }
      throw new Error("Sign-in response did not include session credentials.");
    } catch (err) {
      setError(toUserError(err, "That email code was invalid or expired."));
    } finally {
      setBusy(false);
    }
  };

  const handleMfaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^[A-Za-z0-9]{6,8}$/.test(totp.trim())) {
      setError("Enter the 6-digit authenticator code.");
      return;
    }
    setError(null);

    if (env.demoMode) {
      signInDemo(demoRole, email);
      navigate(redirectTo, { replace: true });
      return;
    }

    setBusy(true);
    try {
      if (tempToken) {
        const res = await fetch(resolveAdminUrl("/api/v1/auth/2fa/validate"), {
          method: "POST",
          headers: buildAdminHeaders(undefined, "POST"),
          credentials: "include",
          signal: requestTimeoutSignal(15_000),
          body: JSON.stringify({ email: email.trim().toLowerCase(), code: totp.trim(), tempToken }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          message?: string;
          accessToken?: string;
          refreshToken?: string;
        };
        if (!res.ok || !data.accessToken) throw new Error(data.message || "Authenticator code rejected.");
        setRestTokens(data.accessToken, data.refreshToken);
      }
      const hydrated = await hydrateRestSession();
      if (!hydrated) {
        setError("Account is not authorized for AdminX.");
        return;
      }
      navigate(redirectTo, { replace: true });
    } catch (err) {
      setTotp("");
      setError(toUserError(err, "Authenticator verification failed."));
    } finally {
      setBusy(false);
    }
  };

  const steps = [
    { key: "email", label: "Email" },
    { key: "code", label: "Email OTP" },
    { key: "mfa", label: "Authenticator" },
  ] as const;
  const stepIndex = steps.findIndex((s) => s.key === step);

  return (
    <div className="pos-root flex min-h-screen items-center justify-center bg-canvas p-6">
      <div className="pos-card grid w-full max-w-[1040px] grid-cols-1 overflow-hidden lg:min-h-[600px] lg:grid-cols-[1.05fr_0.95fr]">
        {/* Left: 3-step Auth Form */}
        <section className="flex flex-col justify-between p-8 sm:p-10">
          <div className="flex items-center gap-2.5">
            <AdminXMark size={32} />
            <div>
              <span className="font-display text-[17px] font-bold tracking-[-0.03em] text-pos-ink">AdminX</span>
              <span className="ml-2 rounded-full bg-pos-tint px-2 py-0.5 text-[11px] font-semibold text-pos-accent">
                Founder console
              </span>
            </div>
          </div>

          <div className="mx-auto my-8 w-full max-w-[380px]">
            <p className="mb-1 flex items-center gap-2 text-[12.5px] text-pos-ink/55">
              <StepMark tone="sky" /> Restricted access
            </p>
            <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.03em] text-pos-ink">
              Sign in to AdminX
            </h1>
            <p className="mt-1.5 text-[13.5px] text-pos-ink/60">
              {step === "email"
                ? "Enter your appointed Founder or Admin work email."
                : step === "code"
                  ? `Enter the 6-digit verification code sent to ${email}.`
                  : "Enter the 6-digit code from your authenticator app."}
            </p>

            <ol className="mt-6 grid grid-cols-3 gap-1 rounded-full bg-pos-muted p-1 text-[12px] font-medium" aria-label="Sign-in progress">
              {steps.map((s, i) => (
                <li
                  key={s.key}
                  aria-current={i === stepIndex ? "step" : undefined}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-full py-1.5 transition-colors",
                    i === stepIndex
                      ? "bg-pos-ink text-pos-surface"
                      : i < stepIndex
                        ? "text-pos-green"
                        : "text-pos-ink/50",
                  )}
                >
                  {i < stepIndex ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : null}
                  {s.label}
                </li>
              ))}
            </ol>

            {step === "email" ? (
              <form onSubmit={handleEmailSubmit} className="mt-6 space-y-4" noValidate>
                <Field label="Work email" error={error} required>
                  {({ id, describedBy, invalid }) => (
                    <Input
                      id={id}
                      type="email"
                      autoComplete="email"
                      placeholder="founder@assignexperts.in"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      autoFocus
                      className="h-11"
                    />
                  )}
                </Field>
                <Button type="submit" variant="primary" size="lg" className="h-11 w-full" loading={busy}>
                  Continue <ArrowRight />
                </Button>

                {env.demoMode ? (
                  <div className="rounded-[12px] bg-pos-muted p-3 text-xs text-pos-ink/70">
                    <p className="font-semibold text-pos-ink">Demo credentials</p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEmail("founder@assignexperts.in");
                          setDemoRole("FOUNDER");
                        }}
                        className="cursor-pointer rounded-full bg-pos-surface px-2.5 py-1 font-medium text-pos-ink ring-1 ring-pos-line transition-colors hover:bg-pos-tint"
                      >
                        founder@assignexperts.in
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEmail("admin@assignexperts.in");
                          setDemoRole("ADMIN");
                        }}
                        className="cursor-pointer rounded-full bg-pos-surface px-2.5 py-1 font-medium text-pos-ink ring-1 ring-pos-line transition-colors hover:bg-pos-tint"
                      >
                        admin@assignexperts.in
                      </button>
                    </div>
                  </div>
                ) : null}
              </form>
            ) : step === "code" ? (
              <form onSubmit={handleCodeSubmit} className="mt-6 space-y-4" noValidate>
                <Field
                  label="6-digit email code"
                  hint={env.demoMode ? "Demo mode: any 6 digits work." : "Code expires in 10 minutes."}
                  error={error}
                  required
                >
                  {({ id, describedBy, invalid }) => (
                    <Input
                      id={id}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      autoFocus
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      className="h-11 text-center font-mono text-[18px] tracking-[0.45em]"
                    />
                  )}
                </Field>
                <Button type="submit" variant="primary" size="lg" className="h-11 w-full" loading={busy}>
                  Verify code <ArrowRight />
                </Button>
                <button
                  type="button"
                  onClick={() => {
                    setStep("email");
                    setError(null);
                  }}
                  className="w-full cursor-pointer text-center text-xs font-medium text-pos-ink/60 hover:text-pos-ink hover:underline"
                >
                  Use a different email
                </button>
              </form>
            ) : (
              <form onSubmit={handleMfaSubmit} className="mt-6 space-y-4" noValidate>
                {env.demoMode ? (
                  <div className="flex items-center gap-2 rounded-[10px] bg-pos-muted p-1 text-xs">
                    {(["FOUNDER", "ADMIN"] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => setDemoRole(r)}
                        className={cn(
                          "flex-1 cursor-pointer rounded-[8px] py-1.5 font-semibold transition-colors",
                          demoRole === r ? "bg-pos-surface text-pos-ink shadow-soft-sm" : "text-pos-ink/60 hover:text-pos-ink",
                        )}
                      >
                        {r === "FOUNDER" ? "Founder" : "Admin"}
                      </button>
                    ))}
                  </div>
                ) : null}

                <Field
                  label="Authenticator code"
                  hint={env.demoMode ? "Demo mode: enter any 6 digits." : "Required for every AdminX sign-in."}
                  error={error}
                  required
                >
                  {({ id, describedBy, invalid }) => (
                    <Input
                      id={id}
                      inputMode="numeric"
                      autoComplete="off"
                      maxLength={8}
                      autoFocus
                      value={totp}
                      onChange={(e) => setTotp(e.target.value.replace(/[^A-Za-z0-9]/g, ""))}
                      aria-describedby={describedBy}
                      aria-invalid={invalid}
                      className="h-11 text-center font-mono text-[18px] tracking-[0.45em]"
                    />
                  )}
                </Field>
                <Button type="submit" variant="primary" size="lg" className="h-11 w-full" loading={busy}>
                  <ShieldCheck className="h-4 w-4" /> Enter console
                </Button>
              </form>
            )}
          </div>

          <p className="text-[12px] text-pos-ink/50">
            No public signup. Staff access is appointed from Roles only.
          </p>
        </section>

        {/* Right: SynTax Hero Security Panel */}
        <aside className="pixel-host relative hidden flex-col justify-between overflow-hidden bg-[#141416] p-10 text-white lg:flex">
          <PixelField seed={42} count={40} cell={16} cols={22} rows={14} color="#52B0F8" maxOpacity={0.28} anchor="full" />
          <div className="relative flex items-center gap-2 text-xs font-medium text-white/70">
            <Lock className="h-4 w-4 text-mint" />
            <span>Protected console boundary</span>
          </div>

          <div className="relative space-y-5">
            <div className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-mint">
              33% Supervisor / 33% Doer / 34% AssignX
            </div>
            <h2 className="text-[28px] font-semibold leading-snug tracking-[-0.03em]">
              Observe the business, configure rules, and intervene safely.
            </h2>
            <ul className="space-y-2.5 text-[13.5px] text-white/75">
              <li>Append-only audit trail across every privileged action</li>
              <li>Founder-gated QQD and Admin role appointment</li>
              <li>Live queue SLA breach detection and stalled project alerts</li>
              <li>Full INR P&L, project ledger, and statutory TDS/GST exports</li>
            </ul>
          </div>

          <div className="relative rounded-[14px] border border-white/12 bg-white/5 p-4 text-xs text-white/70">
            15-minute idle lock and step-up verification active on role, ban, split, and PII unmask actions.
          </div>
        </aside>
      </div>
    </div>
  );
}
