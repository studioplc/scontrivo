import { Fragment, type ReactNode } from "react";

/** "Impekko" in running copy is always shown like the logo: lowercase "impekko" in the wordmark font. */
export function brand(text: string): ReactNode {
  if (!/impekko/i.test(text)) return text;
  return text.split(/(impekko)/i).map((part, i) =>
    part.toLowerCase() === "impekko" ? (
      <span key={i} className="font-[family-name:var(--font-wordmark)] font-semibold tracking-[-0.005em]">impekko</span>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}
