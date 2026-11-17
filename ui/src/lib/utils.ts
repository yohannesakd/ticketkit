import { createCn } from "cn/config"

// Register the type roles from index.css, so text-label merges as a size, not a colour.
export const cn = createCn({
  extend: {
    classGroups: {
      "font-size": [{ text: ["title", "heading", "body", "small", "label"] }],
    },
  },
})

// Two initials from letters and digits only, so "🦊 Fox" gives "F".
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((word) => Array.from(word).find((c) => /[\p{L}\p{N}]/u.test(c)))
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase()
