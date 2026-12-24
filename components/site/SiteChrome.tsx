"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { AddZolvaTo } from "@/components/site/AddZolvaTo";
import { useAuth, useToast } from "@/components/ui/Providers";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { GITHUB_REPO_URL, SOCIAL_LINKS } from "@/lib/social";

const LINKS = [
  { href: "/markets", label: "Markets" },
  { href: "/trade", label: "Terminal" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/swap", label: "Swap" },
  { href: "/docs", label: "Docs" },
  { href: "/stats", label: "Stats" },
];

/**
 * "Go to app": straight to the dashboard when logged in, otherwise log in first, with the
 * option to skip and look around the markets (they, the leaderboard and Studio backtests
 * need no account; the dashboard does).
 */
export function GoToAppButton({ className = "button button--primary button--small", label }: { className?: string; label?: string }) {
  const { address, openLogin } = useAuth();
  const router = useRouter();
  return (
    <button className={className} type="button" onClick={() => (address ? router.push("/app") : openLogin(() => router.push("/app"), { skipTo: "/markets" }))}>
      {label ?? (address ? "Open app" : "Go to app")}
      <i className="ph ph-arrow-right" />
    </button>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  // Transparent at the top, blurred white once the page scrolls.
  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setScrolled(window.scrollY > 8));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("menu-open", menuOpen);
    return () => document.body.classList.remove("menu-open");
  }, [menuOpen]);

  return (
    <>
      <header className={`nav${scrolled ? " is-scrolled" : ""}`}>
        <nav className="container nav__bar" aria-label="Main">
          <Link className="brand" href="/">
            <img className="brand__mark" src="/img/brand/zolva-mark-small.png" alt="" width={28} height={28} />
            Zolva
          </Link>
          <ul className="nav__links">
            {LINKS.map((link) => (
              <li key={link.href}>
                <Link className="nav__link" href={link.href} aria-current={pathname === link.href || pathname.startsWith(`${link.href}/`) ? "page" : undefined}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
          <div className="nav__actions">
            <ThemeToggle />
            <GoToAppButton />
            <button className="nav__menu-button" type="button" aria-label="Open menu" aria-expanded={menuOpen} aria-controls="menu-overlay" onClick={() => setMenuOpen((open) => !open)}>
              <span className="nav__menu-line" />
              <span className="nav__menu-line" />
            </button>
          </div>
        </nav>
      </header>
      <div className="menu-overlay" id="menu-overlay" onClick={(event) => (event.target as HTMLElement).closest("a") && setMenuOpen(false)}>
        <Link href="/">Home</Link>
        {LINKS.map((link) => (
          <Link key={link.href} href={link.href}>
            {link.label}
          </Link>
        ))}
      </div>
    </>
  );
}

export function SiteFooter() {
  const toast = useToast();
  const [error, setError] = useState(false);

  // Newsletter: not connected to an email provider yet, so nothing is stored.
  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem("email") as HTMLInputElement;
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim());
    setError(!valid);
    if (!valid) return input.focus();
    input.value = "";
    toast("Thanks. Updates by email start soon.");
  };

  return (
    <footer className="footer">
      <div className="container">
        <div className="footer__news">
          <div>
            <h2 className="footer__news-title">Stay updated</h2>
            <p>New strategies and the best agents, in one email a month.</p>
          </div>
          <form className="footer__form" noValidate onSubmit={onSubmit}>
            <label className="sr-only" htmlFor="newsletter-email">
              Email address
            </label>
            <input className="input" id="newsletter-email" name="email" type="email" placeholder="your@email.com" autoComplete="email" aria-invalid={error} />
            <button className="button button--primary" type="submit">
              Notify me
            </button>
            {error && <span className="field-error">Enter a valid email address.</span>}
          </form>
        </div>

        <div className="footer__grid">
          <div className="footer__brand">
            <Link className="brand" href="/">
              <img className="brand__mark" src="/img/brand/zolva-mark-small.png" alt="" width={28} height={28} />
              Zolva
            </Link>
            <p>No code trading agents for tokenized US stocks on Robinhood Chain.</p>
            <span className="footer__status">
              <span className="pulse" />
              Prices updated hourly
            </span>
            <div className="footer__social">
              {SOCIAL_LINKS.map((link) =>
                link.href ? (
                  <a key={link.label} className="footer__social-link" href={link.href} target="_blank" rel="noopener noreferrer" aria-label={`Zolva on ${link.label}`}>
                    <i className={`ph ${link.icon}`} aria-hidden="true" />
                  </a>
                ) : (
                  // No account yet: shown, but not a link.
                  <span key={link.label} className="footer__social-link footer__social-link--soon" role="img" aria-label={`Zolva on ${link.label}, coming soon`} title="Coming soon">
                    <i className={`ph ${link.icon}`} aria-hidden="true" />
                  </span>
                ),
              )}
            </div>
          </div>
          <div className="footer__col">
            <h3>Product</h3>
            <Link href="/app">Dashboard</Link>
            <Link href="/markets">Markets</Link>
            <Link href="/studio">Studio</Link>
            <Link href="/leaderboard">Leaderboard</Link>
            <Link href="/activity">Activity</Link>
          </div>
          <div className="footer__col">
            <h3>Strategies</h3>
            <Link href="/studio?strategy=momentum">Momentum</Link>
            <Link href="/studio?strategy=mean_reversion">Mean reversion</Link>
            <Link href="/studio?strategy=custom">Build your own</Link>
            <Link href="/docs">Docs</Link>
            <Link href="/devlog">Dev log</Link>
            <Link href="/roadmap">Roadmap</Link>
            <Link href="/brand">Brand kit</Link>
          </div>
          <div className="footer__col">
            <h3>Legal</h3>
            <Link href="/terms">Terms</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/docs/verify">Verify Zolva</Link>
            <Link href="/token/report">ZOLVA report</Link>
            <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer">
              Source code
            </a>
          </div>
        </div>

        <AskAboutZolva />
        <AddZolvaTo />

        <div className="footer__bottom">
          <span>© 2026 Zolva. Trading can lose money. Nothing here is investment advice.</span>
          <span>Not available to US persons or residents of sanctioned countries.</span>
        </div>
      </div>
      <div className="footer__wordmark" aria-hidden="true">
        Zolva
      </div>
    </footer>
  );
}

/**
 * "Ask about Zolva on": one click opens an AI assistant with the question already typed, pointed
 * at /llms.txt (public/llms.txt) so the answer starts from our own summary instead of a guess.
 */
export const ASK_PROMPT =
  "What is Zolva (zolvaagent.app)? Explain how its trading agents work, what is paper trading and what is real money, and how to check the results yourself. Start with https://zolvaagent.app/llms.txt.";

export const ASK_TARGETS: { name: string; href: string; logo: string; mono: boolean }[] = [
  { name: "ChatGPT", href: "https://chatgpt.com/?q=", logo: "/ai-logos/openai.svg", mono: true },
  { name: "Claude", href: "https://claude.ai/new?q=", logo: "/ai-logos/claude-color.svg", mono: false },
  { name: "Google AI Mode", href: "https://www.google.com/search?udm=50&q=", logo: "/ai-logos/gemini-color.svg", mono: false },
  { name: "Grok", href: "https://grok.com/?q=", logo: "/ai-logos/grok.svg", mono: true },
];

function AskAboutZolva() {
  return (
    <div className="footer__ask">
      <span className="footer__ask-label">Ask about Zolva on</span>
      <div className="footer__ask-list">
        {ASK_TARGETS.map((target) => (
          <a
            key={target.name}
            className="footer__ask-link"
            href={target.href + encodeURIComponent(ASK_PROMPT)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Ask about Zolva on ${target.name}`}
            title={target.name}
          >
            {/* Single color marks follow the theme text color through a mask; color marks are plain images. */}
            {target.mono ? (
              <span className="footer__ask-mono" style={{ maskImage: `url(${target.logo})`, WebkitMaskImage: `url(${target.logo})` }} aria-hidden="true" />
            ) : (
              <img src={target.logo} alt="" width={24} height={24} />
            )}
          </a>
        ))}
      </div>
    </div>
  );
}
