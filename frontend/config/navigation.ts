import {
  ArrowLeftRight,
  BarChart3,
  Bot,
  CreditCard,
  LayoutDashboard,
  LifeBuoy,
  Receipt,
  ScrollText,
  Settings,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  description: string;
}

export const navItems: NavItem[] = [
  {
    label: "Overview",
    href: "/overview",
    icon: LayoutDashboard,
    description: "A high-level snapshot of recovered revenue and recovery health.",
  },
  {
    label: "Transactions",
    href: "/transactions",
    icon: ArrowLeftRight,
    description: "Every payment event across your connected merchants.",
  },
  {
    label: "Recovery Center",
    href: "/recovery-center",
    icon: LifeBuoy,
    description: "Triage and run failed-payment recovery workflows.",
  },
  {
    label: "Subscriptions",
    href: "/subscriptions",
    icon: CreditCard,
    description: "Recurring billing plans and subscription status.",
  },
  {
    label: "Receivables",
    href: "/receivables",
    icon: Receipt,
    description: "Outstanding balances and aged receivables.",
  },
  {
    label: "AI Agents",
    href: "/ai-agents",
    icon: Bot,
    description: "Automated recovery agents and their run history.",
  },
  {
    label: "Analytics",
    href: "/analytics",
    icon: BarChart3,
    description: "Recovery performance trends and cohort analysis.",
  },
  {
    label: "Audit Logs",
    href: "/audit-logs",
    icon: ScrollText,
    description: "A record of every action taken in RecoverIQ.",
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
    description: "Workspace, billing and integration preferences.",
  },
];

export function getNavItem(href: string): NavItem | undefined {
  return navItems.find((item) => item.href === href);
}
