import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { adaptLedgerRow, adaptOverview } from "@/api/adapters";
import { buildAdminHeaders } from "@/api/client";
import { StatusPill } from "@/components/admin/pills";
import { ReauthDialog } from "@/features/shell/ReauthDialog";
import * as db from "@/demo/db";
import { normalizeCategorySlug, normalizeProjectStatus } from "@/lib/config";
import { createRateLimiter } from "@/lib/rate-limit";
import { clearRestTokens, setStepUpToken } from "@/lib/rest-auth";
import { SessionContext, type SessionContextValue, type StepUpResult } from "@/providers/session";
import type { OverviewSnapshot, ProjectLedgerRow } from "@/types/domain";

describe("backend data is translated before screens see it", () => {
  it("maps backend status spellings and keeps unknown statuses visible", () => {
    expect(normalizeProjectStatus("IN_PROGRESS")).toBe("in_progress");
    expect(normalizeProjectStatus("UNDER_REVIEW")).toBe("awaiting_quote");
    expect(normalizeProjectStatus("REVISION_REQUESTED")).toBe("in_progress");
    // Never guessed into a real status: a draft or an unknown value stays what it is.
    expect(normalizeProjectStatus("DRAFT")).toBe("draft");
    expect(normalizeProjectStatus("ON_HOLD")).toBe("on_hold");
  });

  it("maps category spellings from the backend and the other surfaces", () => {
    expect(normalizeCategorySlug("CONTENT_WRITING")).toBe("writing-content");
    expect(normalizeCategorySlug("content_writing")).toBe("writing-content");
    expect(normalizeCategorySlug("writing")).toBe("writing-content");
    expect(normalizeCategorySlug("it")).toBe("it-software");
    expect(normalizeCategorySlug("other")).toBe("something-else");
  });

  it("adapts ledger rows and overview counts from uppercase backend data", () => {
    const row = db.listLedgerProjects({}).items[0]!;
    const raw = { ...row, status: "IN_REVIEW", category: "UI_UX_DESIGN" } as unknown as ProjectLedgerRow;
    expect(adaptLedgerRow(raw)).toMatchObject({ status: "in_review", category: "design" });

    const overview = db.getOverview();
    const upper = {
      ...overview,
      projectsByStatus: { IN_PROGRESS: 5, REVISION_REQUESTED: 2, COMPLETED: 9 },
    } as unknown as OverviewSnapshot;
    const adapted = adaptOverview(upper);
    expect(adapted.projectsByStatus.in_progress).toBe(7);
    expect(adapted.projectsByStatus.completed).toBe(9);
    expect(adapted.projectsByStatus.awaiting_quote).toBe(0);
  });

  it("renders an unknown status as text instead of crashing", () => {
    render(<StatusPill status={normalizeProjectStatus("ON_HOLD")} />);
    expect(screen.getByText("On hold")).toBeInTheDocument();
  });
});

describe("step-up check fails closed", () => {
  function renderDialog(result: StepUpResult) {
    const onVerified = vi.fn();
    const verifyStepUp = vi.fn(async () => result);
    const session = { verifyStepUp } as unknown as SessionContextValue;
    render(
      <SessionContext.Provider value={session}>
        <ReauthDialog open onOpenChange={() => {}} actionLabel="Remove doer" onVerified={onVerified} />
      </SessionContext.Provider>,
    );
    return { onVerified, verifyStepUp };
  }

  it("does not run the action when the server rejects or can't check the code", async () => {
    const { onVerified, verifyStepUp } = renderDialog({
      ok: false,
      message: "The server can't check authenticator codes for this step yet, so this action is blocked.",
    });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/authenticator code/i), "123456");
    await user.click(screen.getByRole("button", { name: /verify and continue/i }));
    expect(verifyStepUp).toHaveBeenCalledWith("123456");
    expect(onVerified).not.toHaveBeenCalled();
    expect(await screen.findByText(/this action is blocked/i)).toBeInTheDocument();
  });

  it("runs the action only after the server accepts the code", async () => {
    const { onVerified } = renderDialog({ ok: true });
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/authenticator code/i), "654321");
    await user.click(screen.getByRole("button", { name: /verify and continue/i }));
    expect(onVerified).toHaveBeenCalledTimes(1);
  });
});

describe("request hardening", () => {
  afterEach(() => {
    clearRestTokens();
    document.cookie = "XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT";
  });

  it("sends CSRF and step-up tokens on writes only", () => {
    document.cookie = "XSRF-TOKEN=csrf-abc";
    setStepUpToken("step-xyz", 300);
    const post = buildAdminHeaders(undefined, "POST");
    expect(post["X-CSRF-Token"]).toBe("csrf-abc");
    expect(post["X-Step-Up-Token"]).toBe("step-xyz");
    const get = buildAdminHeaders(undefined, "GET");
    expect(get["X-CSRF-Token"]).toBeUndefined();
    expect(get["X-Step-Up-Token"]).toBeUndefined();
  });

  it("limits bursts of code attempts", () => {
    const limiter = createRateLimiter(5, 60_000);
    for (let i = 0; i < 5; i += 1) expect(limiter.take(1_000)).toBe(0);
    expect(limiter.take(2_000)).toBe(59_000);
    expect(limiter.take(61_001)).toBe(0);
  });
});
