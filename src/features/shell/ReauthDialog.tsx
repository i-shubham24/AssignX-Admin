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
  const { markReauthenticated } = useSession();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code.trim())) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setError(null);
    setCode("");
    markReauthenticated();
    onOpenChange(false);
    onVerified();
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
        description={`Step-up authentication is required before: ${actionLabel}`}
        footer={
          <>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" form="reauth-form" variant="primary">
              <KeyRound className="h-4 w-4" /> Verify and continue
            </Button>
          </>
        }
      >
        <form id="reauth-form" onSubmit={handleConfirm} className="space-y-4">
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
                className="text-center font-mono text-[18px] tracking-[0.4em]"
              />
            )}
          </Field>
        </form>
      </DialogContent>
    </Dialog>
  );
}
