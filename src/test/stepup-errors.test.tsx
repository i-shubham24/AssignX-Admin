/**
 * AD-02: a server error that arrives after the step-up code check must stay visible.
 * The form dialog has to remain open under the code prompt, so the 409 has somewhere to show.
 */
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import * as db from "@/demo/db";
import RolesPage from "@/features/roles/RolesPage";
import { SessionContext, type SessionContextValue } from "@/providers/session";

function stepUpSession(verifyStepUp: SessionContextValue["verifyStepUp"]): SessionContextValue {
  const operator = db.findDemoOperatorByRole("FOUNDER");
  return {
    operator,
    loading: false,
    locked: false,
    lastReauthAt: 0,
    signInDemo: async () => {},
    hydrateRestSession: async () => operator,
    lockSession: () => {},
    unlockSession: async () => ({ ok: true }),
    verifyStepUp,
    markReauthenticated: () => {},
    // Force the code prompt before every role change.
    needsStepUpReauth: () => true,
    signOut: () => {},
  };
}

function renderRoles(session: SessionContextValue) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <SessionContext.Provider value={session}>
        <MemoryRouter>
          <RolesPage />
        </MemoryRouter>
      </SessionContext.Provider>
    </QueryClientProvider>,
  );
}

describe("AD-02 errors after step-up stay visible", () => {
  it("keeps the appoint dialog open and shows the cross-surface 409 after the code is accepted", async () => {
    const client = db.listPeople({ role: "CLIENT", pageSize: 10 }).items[0];
    expect(client, "seed must contain a client").toBeTruthy();
    const verifyStepUp = vi.fn(async () => ({ ok: true as const }));
    const user = userEvent.setup();
    renderRoles(stepUpSession(verifyStepUp));

    await user.click(await screen.findByRole("button", { name: /appoint staff/i }));
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "Test Person" } });
    fireEvent.change(screen.getByLabelText(/work email/i), { target: { value: client!.email } });
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: "+919811112222" } });
    fireEvent.change(screen.getByLabelText(/^reason/i), { target: { value: "Testing the cross-surface block" } });
    await user.click(screen.getByRole("button", { name: /confirm appointment/i }));

    // The code prompt opens on top of the still-open form.
    expect(await screen.findByText(/confirm your identity/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/authenticator code/i), { target: { value: "123456" } });
    await user.click(screen.getByRole("button", { name: /verify and continue/i }));

    expect(verifyStepUp).toHaveBeenCalledWith("123456");
    expect(await screen.findByText(/already belongs to a client/i)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/confirm your identity/i)).not.toBeInTheDocument());
    expect(screen.getByText(/appoint staff member/i)).toBeInTheDocument();
  }, 60_000);

  it("does not run the action when the code is rejected", async () => {
    const verifyStepUp = vi.fn(async () => ({ ok: false as const, message: "That code didn't work. Try again." }));
    const before = db.listAuditLogs({}).items.length;
    const user = userEvent.setup();
    renderRoles(stepUpSession(verifyStepUp));

    await user.click(await screen.findByRole("button", { name: /appoint staff/i }));
    fireEvent.change(screen.getByLabelText(/full name/i), { target: { value: "Another Person" } });
    fireEvent.change(screen.getByLabelText(/work email/i), { target: { value: "new.staff@assignx.internal" } });
    fireEvent.change(screen.getByLabelText(/phone/i), { target: { value: "+919811113333" } });
    fireEvent.change(screen.getByLabelText(/^reason/i), { target: { value: "Testing a rejected code" } });
    await user.click(screen.getByRole("button", { name: /confirm appointment/i }));
    fireEvent.change(await screen.findByLabelText(/authenticator code/i), { target: { value: "000000" } });
    await user.click(screen.getByRole("button", { name: /verify and continue/i }));

    expect(await screen.findByText(/that code didn't work/i)).toBeInTheDocument();
    expect(db.listAuditLogs({}).items.length).toBe(before);
    expect(db.listPeople({ q: "new.staff@assignx.internal" }).total).toBe(0);
  }, 60_000);
});
