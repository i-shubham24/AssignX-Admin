import {
  Activity,
  BarChart3,
  BookOpen,
  FileDown,
  LayoutDashboard,
  ScrollText,
  Settings2,
  ShieldBan,
  ShieldCheck,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  id: string;
  label: string;
  to: string;
  icon: LucideIcon;
  group: "Operations" | "Finance" | "Governance";
  keywords: string;
}

export const ADMIN_NAV: readonly NavItem[] = [
  {
    id: "overview",
    label: "Overview",
    to: "/",
    icon: LayoutDashboard,
    group: "Operations",
    keywords: "overview queue health sla breaches alerts revenue",
  },
  {
    id: "pnl",
    label: "Profit and loss",
    to: "/pnl",
    icon: TrendingUp,
    group: "Finance",
    keywords: "pnl revenue margin doer cost supervisor share opex salaries",
  },
  {
    id: "ledger",
    label: "Projects",
    to: "/ledger",
    icon: BookOpen,
    group: "Operations",
    keywords: "projects ledger quotes transactions invoices payouts reserve",
  },
  {
    id: "people",
    label: "People",
    to: "/people",
    icon: Users,
    group: "Operations",
    keywords: "directory clients doers staff pii pan bank",
  },
  {
    id: "roles",
    label: "Roles",
    to: "/roles",
    icon: ShieldCheck,
    group: "Governance",
    keywords: "staff appoint revoke qqd admin founder supervisor support",
  },
  {
    id: "bans",
    label: "Bans and blacklist",
    to: "/bans",
    icon: ShieldBan,
    group: "Governance",
    keywords: "suspend remove reinstate doer payout blacklist pan hash",
  },
  {
    id: "config",
    label: "Configuration",
    to: "/config",
    icon: Settings2,
    group: "Governance",
    keywords: "rates levels split referral credits urgency sla categories tds reserve",
  },
  {
    id: "analytics",
    label: "Analytics",
    to: "/analytics",
    icon: BarChart3,
    group: "Operations",
    keywords: "funnel conversion retention assignx dolancer",
  },
  {
    id: "audit",
    label: "Audit log",
    to: "/audit",
    icon: ScrollText,
    group: "Governance",
    keywords: "immutable log diff actor ip history",
  },
  {
    id: "exports",
    label: "Financial exports",
    to: "/exports",
    icon: FileDown,
    group: "Finance",
    keywords: "csv xlsx 26q tds gst reconciliation invoices payouts",
  },
] as const;

export const OVERVIEW_ICON = Activity;
