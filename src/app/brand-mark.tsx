import type { CSSProperties } from "react";
import styles from "./brand-mark.module.css";

type BrandMarkProps = {
  className?: string;
  size?: number;
  appearance?: "thread" | "tile";
  loading?: boolean;
  label?: string;
};

export function BrandMark({ className, size = 28, appearance = "tile", loading = false, label }: BrandMarkProps) {
  const classes = [styles.mark, styles[appearance], loading ? styles.loading : "", className ?? ""].filter(Boolean).join(" ");
  const style = { "--brand-mark-size": `${size}px` } as CSSProperties;

  return <svg className={classes} style={style} viewBox="0 0 64 64" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
    {appearance === "tile" ? <rect width="64" height="64" rx="15" fill="#2f7568" /> : null}
    <path d="M34 10H24C15.2 10 8 17.2 8 26s7.2 16 16 16h6" fill="none" stroke="currentColor" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" pathLength="1" />
    <path d="M30 22h10c8.8 0 16 7.2 16 16s-7.2 16-16 16h-6" fill="none" stroke="currentColor" strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round" pathLength="1" />
  </svg>;
}
