import type { Config } from "tailwindcss";

/**
 * Дизайн-токены «Креайтивики»: светлая дружелюбная тема для детей 8–15 лет.
 * Никаких градиентов и свечений — только плоскости, тонкие линии и один сочный акцент.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#F4F6FB",
        surface: "#FFFFFF",
        line: "#E2E8F0",
        ink: {
          DEFAULT: "#1E293B",
          soft: "#334155",
          muted: "#64748B",
          faint: "#94A3B8",
        },
        brand: {
          DEFAULT: "#3B5BDB",
          hover: "#2B4ACB",
          soft: "#EEF2FF",
          line: "#C7D2FE",
        },
        lime: {
          DEFAULT: "#94EB3B",
          deep: "#7BD12C",
        },
        run: {
          DEFAULT: "#16A34A",
          hover: "#15803D",
        },
        stop: {
          DEFAULT: "#EF4444",
          hover: "#DC2626",
        },
        hint: {
          bg: "#FEF9C3",
          line: "#FDE047",
          ink: "#713F12",
        },
        console: {
          DEFAULT: "#0F172A",
          soft: "#1E293B",
        },
        seg: "#EEF2F6",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      boxShadow: {
        // Одна мягкая тень на карточку — без «плавающих» слоёв и размытых свечений
        card: "0 1px 2px 0 rgba(15, 23, 42, 0.05)",
        seg: "0 1px 2px 0 rgba(15, 23, 42, 0.10)",
      },
      keyframes: {
        pulseSoft: {
          "0%, 100%": { opacity: "1" },
          "50%": { opacity: "0.35" },
        },
      },
      animation: {
        pulseSoft: "pulseSoft 1.6s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};

export default config;
