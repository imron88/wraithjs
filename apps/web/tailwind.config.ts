import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        background: "#080c14",
        surface: {
          DEFAULT: "#0f1624",
          subtle: "#141c2e",
          hover: "#1a243a",
          border: "#1e293b",
        },
        accent: {
          DEFAULT: "#38bdf8",
          hover: "#0284c7",
          muted: "rgba(56, 189, 248, 0.15)",
        },
        severity: {
          critical: "#ef4444",
          high: "#f87171",
          medium: "#f59e0b",
          low: "#38bdf8",
          info: "#94a3b8",
        },
      },
      fontFamily: {
        mono: [
          "JetBrains Mono",
          "Fira Code",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "Monaco",
          "Consolas",
          "monospace",
        ],
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
