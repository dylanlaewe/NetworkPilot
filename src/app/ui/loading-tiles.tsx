import styles from "./loading-tiles.module.css";

export function LoadingTiles({ label }: { label: string }) {
  return <span className={styles.status} role="status">
    <span className={styles.tiles} aria-hidden="true"><i /><i /><i /></span>
    {label}
  </span>;
}
