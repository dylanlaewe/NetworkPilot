import { BrandMark } from "../brand-mark";
import styles from "./sign-in-lockup.module.css";

// Follow the mass up the left edge, across the bevel, then around the chamber.
const squares = [
  [5, 41], [5, 23], [5, 5], [23, 5], [41, 5],
  [41, 23], [41, 41], [23, 41], [23, 23],
];

export function SignInLockup({ still = false }: { still?: boolean }) {
  return (
    <span className={`${styles.lockup} ${still ? "" : styles.motion}`} role="img" aria-label="NetworkPilot">
      <span className={styles.mark} aria-hidden="true">
        <BrandMark size={27} className={styles.reversed} />
        {!still && <svg className={styles.tiles} viewBox="0 0 64 64" focusable="false">
          {squares.map(([x, y], index) => (
            <rect key={index} x={x} y={y} width="20" height="20"
              style={{ animationDelay: `${54 * index}ms` }} />
          ))}
        </svg>}
      </span>
      <span className={styles.lettering} aria-hidden="true">
        <strong className={styles.original}>NetworkPilot</strong>
        {!still && <span className={styles.build}>
          N<span className={styles.middle}>
            <span className={styles.bridge}>etwork</span>
            <span className={styles.pilot}>P<span className={styles.tail}>ilot</span></span>
          </span>
        </span>}
      </span>
      <svg className={styles.frame} aria-hidden="true" focusable="false">
        <rect width="100%" height="100%" pathLength="1" />
      </svg>
    </span>
  );
}
