"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";

import { useAuth } from "@/components/ui/Providers";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { shortAddress } from "@/lib/format";
import { X_HANDLE, X_URL } from "@/lib/social";

const NAV = [
  { href: "/app", label: "Dashboard", icon: "squares-four" },
  // Sidebar only: on phones the avatar in the top bar opens Settings.
  { href: "/settings", label: "Settings", icon: "gear-six", tabbar: false },
  { href: "/markets", label: "Markets", icon: "chart-line-up" },
  // Sidebar only: Zolva Terminal v0, read-only perps charts with the agent layer (docs/trading-terminal-plan.md).
  { href: "/trade", label: "Terminal", icon: "chart-line", tabbar: false, badge: "New" },
  { href: "/agents", label: "Agents", icon: "robot" },
  { href: "/studio", label: "Studio", icon: "sliders-horizontal" },
  // Sidebar only: the phone tab bar holds six; on phones Swap is in Settings.
  { href: "/swap", label: "Swap", icon: "arrows-left-right", tabbar: false },
  { href: "/leaderboard", label: "Leaderboard", icon: "trophy" },
  { href: "/activity", label: "Activity", icon: "pulse" },
  // Sidebar only: stop loss alerts on the user's own wallet (lib/guardian). Shows unread alerts.
  { href: "/guardian", label: "Guardian", icon: "shield-check", tabbar: false, badge: "New" },
  // Sidebar only, like Swap.
  { href: "/stats", label: "Stats", icon: "chart-bar", tabbar: false },
  // Sidebar only: memecoin agents on Rushr (docs/rushr-integration-plan.md).
  { href: "/trenches", label: "Trenches", icon: "flame", tabbar: false, badge: "Beta" },
];

function isCurrent(pathname: string, href: string) {
  return pathname === href || (href === "/agents" && pathname.startsWith("/agents/")) || (href === "/markets" && pathname.startsWith("/markets/")) || (href === "/trade" && pathname.startsWith("/trade/"));
}

/** How this browser logged in, from the display-only zolva_login cookie (older sessions have none). */
function readLoginLabel(): string {
  const method = document.cookie.match(/(?:^|;\s*)zolva_login=([^;]+)/)?.[1];
  return method === "privy" ? "Email or Google login" : method === "wallet" ? "Wallet login" : "Signed in";
}
const noSubscription = () => () => {};

function Avatar({ address }: { address: string | null }) {
  return address ? (
    <span className="avatar" aria-hidden="true">
      {address.slice(2, 3).toUpperCase()}
    </span>
  ) : (
    <span className="avatar avatar--empty" aria-hidden="true">
      <i className="ph ph-user" />
    </span>
  );
}

/** Unread Wallet Guardian alerts of the logged-in account; 0 logged out. Refreshes on navigation. */
function useGuardianUnread(address: string | null, pathname: string): number {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!address) return;
    let cancelled = false;
    fetch("/api/guardian/alerts")
      .then((response) => (response.ok ? (response.json() as Promise<{ unread?: number }>) : null))
      .then((body) => {
        if (!cancelled) setUnread(Number(body?.unread ?? 0));
      })
      .catch(() => {});
    // The Guardian page marks alerts read and says so.
    const onRead = () => setUnread(0);
    window.addEventListener("zolva:guardian-read", onRead);
    return () => {
      cancelled = true;
      window.removeEventListener("zolva:guardian-read", onRead);
    };
  }, [address, pathname]);
  return address ? unread : 0;
}

export function AppSidebar() {
  const pathname = usePathname();
  const router = useRouter();
  const { address, openLogin, logout } = useAuth();
  const guardianUnread = useGuardianUnread(address, pathname);
  const loginLabel = useSyncExternalStore(noSubscription, readLoginLabel, () => "Signed in");
  return (
    <aside className="app-side" aria-label="App">
      <Link className="brand" href="/">
        <img className="brand__mark" src="/img/brand/zolva-mark-small.png" alt="" width={28} height={28} />
        Zolva
      </Link>
      <nav className="app-side__nav">
        {NAV.map((item, i) => (
          <span key={item.href} style={{ display: "contents" }}>
            {i === 2 && <span className="app-side__group">Explore</span>}
            <Link className="app-link" href={item.href} aria-current={isCurrent(pathname, item.href) ? "page" : undefined}>
              <i className={`ph ph-${item.icon}`} />
              {item.label}
              {/* Unread Guardian alerts take the place of its "New" label. */}
              {item.href === "/guardian" && guardianUnread > 0 ? (
                <span className="app-link__badge app-link__badge--alert" aria-label={`${guardianUnread} new alerts`}>
                  {guardianUnread}
                </span>
              ) : "badge" in item && item.badge ? (
                <span className="app-link__badge">{item.badge}</span>
              ) : null}
            </Link>
          </span>
        ))}
        <span className="app-side__group">Zolva</span>
        <Link className="app-link" href="/">
          <i className="ph ph-house" />
          Home
        </Link>
        <Link className="app-link" href="/docs" aria-current={pathname.startsWith("/docs") ? "page" : undefined}>
          <i className="ph ph-book-open" />
          Docs
        </Link>
        <Link className="app-link" href="/devlog" aria-current={pathname.startsWith("/devlog") ? "page" : undefined}>
          <i className="ph ph-notebook" />
          Dev log
        </Link>
        <Link className="app-link" href="/token/report" aria-current={pathname.startsWith("/token/report") ? "page" : undefined}>
          <i className="ph ph-fire" />
          ZOLVA report
        </Link>
        <Link className="app-link" href="/terms">
          <i className="ph ph-file-text" />
          Terms
        </Link>
        <a className="app-link" href={X_URL} target="_blank" rel="noopener noreferrer" title={`Follow @${X_HANDLE} on X`}>
          <i className="ph ph-x-logo" />
          @{X_HANDLE}
        </a>
      </nav>
      <div className="app-side__account">
        <ThemeToggle variant="switch" />
        {address ? (
          <div className="account">
            <Link className="account__link" href="/settings" title="Settings">
              <Avatar address={address} />
              <span className="account__text">
                <strong className="mono">{shortAddress(address)}</strong>
                <span>{loginLabel}</span>
              </span>
            </Link>
            <button className="privy__icon-button" type="button" aria-label="Log out" title="Log out" onClick={logout}>
              <i className="ph ph-sign-out" />
            </button>
          </div>
        ) : (
          <>
            <p className="app-side__pitch">
              <strong>Free to start, no deposit.</strong> Save your drafts and launch a paper trading agent.
            </p>
            <button className="button button--primary" type="button" style={{ width: "100%" }} onClick={() => openLogin(() => router.refresh())}>
              Log in
            </button>
          </>
        )}
      </div>
    </aside>
  );
}

export function AppTopbar() {
  const router = useRouter();
  const { address, openLogin } = useAuth();
  return (
    <header className="app-topbar">
      <Link className="brand" href="/app">
        <img className="brand__mark" src="/img/brand/zolva-mark-small.png" alt="" width={28} height={28} />
        Zolva
      </Link>
      <span className="app-topbar__actions">
        <ThemeToggle />
        {address ? (
          <Link className="avatar-button" href="/settings" aria-label="Open your settings">
            <Avatar address={address} />
          </Link>
        ) : (
          <button className="button button--primary button--small" type="button" onClick={() => openLogin(() => router.refresh())}>
            Log in
          </button>
        )}
      </span>
    </header>
  );
}

export function AppTabbar() {
  const pathname = usePathname();
  return (
    <nav className="app-tabbar" aria-label="App">
      {NAV.filter((item) => item.tabbar !== false).map((item) => (
        <Link key={item.href} href={item.href} aria-current={isCurrent(pathname, item.href) ? "page" : undefined}>
          <i className={`ph ph-${item.icon}`} />
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
