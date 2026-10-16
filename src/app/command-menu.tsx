"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useDismissibleLayer } from "./use-transactional-surface";
import styles from "./command-menu.module.css";
import { Icon } from "./ui/glyph";

const destinations = [
  {
    label: "Today",
    href: "/today",
    detail: "Continue the most useful next step",
    keywords: "home next daily",
  },
  {
    label: "Drafts",
    href: "/drafts",
    detail: "Review, edit, and send messages",
    keywords: "writing queue messages",
  },
  {
    label: "Candidates",
    href: "/candidates",
    detail: "Find and qualify people",
    keywords: "people sourcing contacts",
  },
  {
    label: "Sent",
    href: "/sent",
    detail: "Review relationship history",
    keywords: "history outcomes relationships",
  },
  {
    label: "Resumes",
    href: "/resumes",
    detail: "Manage private PDF versions",
    keywords: "attachments documents",
  },
  {
    label: "Settings",
    href: "/",
    detail: "Check health, limits, and safety",
    keywords: "system gmail apollo diagnostics",
  },
] as const;

export function CommandMenu() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);
  const openMenu = useCallback(() => {
    setQuery("");
    setActiveIndex(0);
    setOpen(true);
  }, []);
  const dialogRef = useDismissibleLayer<HTMLDivElement>(
    open,
    close,
    triggerRef,
  );
  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return destinations;
    return destinations.filter((destination) =>
      `${destination.label} ${destination.detail} ${destination.keywords}`
        .toLowerCase()
        .includes(needle),
    );
  }, [query]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (open) close();
        else openMenu();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [close, open, openMenu]);

  const safeActiveIndex = Math.min(
    activeIndex,
    Math.max(0, results.length - 1),
  );

  const navigate = useCallback((href: string) => {
    document
      .querySelector<HTMLAnchorElement>(
        `a[data-command-href="${CSS.escape(href)}"]`,
      )
      ?.click();
  }, []);

  return (
    <>
      <button
        ref={triggerRef}
        className={styles.desktopTrigger}
        type="button"
        onClick={openMenu}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Icon name="search" />
        <span>Jump to…</span>
        <kbd>⌘ K</kbd>
      </button>
      <button
        className={styles.mobileTrigger}
        type="button"
        onClick={openMenu}
        aria-label="Jump to a workspace"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <Icon name="search" />
      </button>
      {open ? (
        <div
          className={styles.backdrop}
          role="presentation"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) close();
          }}
        >
          <div
            ref={dialogRef}
            className={styles.dialog}
            role="dialog"
            aria-modal="true"
            aria-label="Jump to a workspace"
          >
            <label className={styles.search}>
              <Icon name="search" />
              <span className={styles.srOnly}>Search workspaces</span>
              <input
                value={query}
                onChange={(event) => {
                  setQuery(event.currentTarget.value);
                  setActiveIndex(0);
                }}
                onKeyDown={(event) => {
                  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                    event.preventDefault();
                    const step = event.key === "ArrowDown" ? 1 : -1;
                    setActiveIndex((current) =>
                      Math.max(
                        0,
                        Math.min(results.length - 1, current + step),
                      ),
                    );
                  }
                  if (event.key === "Enter" && results[safeActiveIndex]) {
                    event.preventDefault();
                    navigate(results[safeActiveIndex].href);
                  }
                }}
                placeholder="Where do you want to go?"
                autoComplete="off"
              />
              <kbd>Esc</kbd>
            </label>
            <div className={styles.results} role="listbox" aria-label="Workspaces">
              {results.map((destination, index) => (
                <Link
                  key={destination.href}
                  href={destination.href}
                  data-command-href={destination.href}
                  role="option"
                  aria-selected={index === safeActiveIndex}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={close}
                >
                  <span>
                    <strong>{destination.label}</strong>
                    <small>{destination.detail}</small>
                  </span>
                </Link>
              ))}
              {!results.length ? (
                <p>No workspace matches “{query}”.</p>
              ) : null}
            </div>
            <footer>
              <span>↑ ↓ to choose</span>
              <span>Enter to open</span>
            </footer>
          </div>
        </div>
      ) : null}
    </>
  );
}
