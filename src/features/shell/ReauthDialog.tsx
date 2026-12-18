import { useState } from "react";
import { KeyRound } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { Field, Input } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { env } from "@/lib/env";
import { useSession } from "@/providers/session";

export function ReauthDialog({
  open,
  onOpenChange,
  actionLabel,
  onVerified,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  actionLabel: string;
  onVerified: () => void;
}) {
  const { verifyStepUp } = useSession();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      // The server checks the code. Nothing proceeds on a format check alone.
      const result = await verifyStepUp(code.trim());
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setCode("");
      onOpenChange(false);
      onVerified();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setCode("");
          setError(null);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent
        title="Confirm your identity"
        description={`Enter the code from your authenticator app to ${actionLabel}.`}
        footer={
          <>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" form="reauth-form" variant="primary" loading={busy}>
              <KeyRound className="h-4 w-4" /> Verify and continue
            </Button>
          </>
        }
      >
        <form id="reauth-form" onSubmit={(e) => void handleConfirm(e)} className="space-y-4">
          <Field
            label="Authenticator code"
            hint={env.demoMode ? "Demo mode: enter any 6 digits." : "6-digit TOTP from your authenticator app."}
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
                className="text-center font-mono text-[18px] tracking-[0.4em] sm:text-[18px]"
              />
            )}
          </Field>
        </form>
      </DialogContent>
    </Dialog>
  );
}
