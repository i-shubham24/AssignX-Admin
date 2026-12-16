import { useState } from "react";
import { Lock, LogOut, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { env } from "@/lib/env";
import { useSession } from "@/providers/session";

export function LockOverlay() {
  const { operator, locked, unlockSession, signOut } = useSession();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!operator || !locked) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const result = await unlockSession(code.trim());
      if (!result.ok) {
        setError(`${result.message} You can also sign out and sign in again.`);
      } else {
        setCode("");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Session locked"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-canvas/85 p-4 backdrop-blur-md"
    >
      <div className="pos-card w-full max-w-md p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-pos-ink text-pos-surface">
            <Lock className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-pos-ink/55">Session locked</p>
            <h2 className="text-[18px] font-semibold text-pos-ink">{operator.fullName}</h2>
          </div>
        </div>
        <p className="mt-3 text-[13px] text-pos-ink/65">
          AdminX locks automatically after 15 minutes of inactivity. Enter your authenticator code to resume.
        </p>
        <form onSubmit={submit} className="mt-5 space-y-4">
          <Field
            label="Authenticator code"
            hint={env.demoMode ? "Demo mode: enter any 6 digits." : "6-digit TOTP code"}
            error={error}
            required
          >
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                inputMode="numeric"
                autoComplete="off"
                maxLength={6}
                autoFocus
                placeholder="123456"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                aria-describedby={describedBy}
                aria-invalid={invalid}
                className="h-11 text-center font-mono text-[18px] tracking-[0.45em]"
              />
            )}
          </Field>
          <div className="flex items-center gap-2">
            <Button type="submit" variant="primary" size="lg" className="flex-1" loading={busy}>
              <ShieldCheck className="h-4 w-4" /> Unlock
            </Button>
            <Button type="button" variant="outline" size="lg" onClick={signOut}>
              <LogOut className="h-4 w-4" /> Sign out
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
