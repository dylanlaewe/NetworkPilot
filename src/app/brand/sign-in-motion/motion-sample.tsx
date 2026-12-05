"use client";

import { type ReactNode, useState } from "react";
import styles from "./preview.module.css";

export function MotionSample({ children }: { children: ReactNode }) {
  const [playback, setPlayback] = useState(0);

  return (
    <figure>
      <figcaption className={styles.caption}>
        Animated entrance
        <form className={styles.replay} onSubmit={(event) => {
          event.preventDefault();
          setPlayback((previous) => previous + 1);
        }}>
          <button type="submit">Replay animation</button>
        </form>
        <span className={styles.preference}>Reduced motion is on</span>
      </figcaption>
      <div className={styles.stage}>
        <div key={playback} className={styles.sample}>{children}</div>
      </div>
    </figure>
  );
}
