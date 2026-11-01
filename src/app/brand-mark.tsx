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
    <g className={styles.object}>
      <path className={styles.face} fillRule="evenodd" d="M10 8h31l13 13v31l-4 4H22L8 42V12l2-4Zm15 15v21h10l10-10V23H25Z" />
      <path className={styles.topFacet} d="M41 8l13 13h-9L33 8Z" />
      <path className={styles.sideFacet} d="M45 21h9v31l-4 4h-9l4-4V34Z" />
    </g>
  </svg>;
}
