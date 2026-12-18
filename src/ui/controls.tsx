/* The Command Center's controls, shared by every product screen. */
import { useId, type ButtonHTMLAttributes, type ReactNode } from "react";
import { motion } from "framer-motion";
import type { Status } from "../data";
import { useStatusColor, type CCMode } from "../components/panels";

export const inputClass = "w-full border hair-dark bg-coal px-3 py-2 text-[14px] text-ivory placeholder:text-ivory/40 focus:border-amber focus:outline-none disabled:opacity-50";

/* A small diamond tick, the same shape as the buyer nodes in the Network
   panel, shown on hover and focus of a call to action. */
export function CtaMark() {
  return (
    <span aria-hidden className="inline-block h-[7px] w-[7px] shrink-0 rotate-45 scale-75 border border-current opacity-0 transition-all duration-300 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100" />
  );
}

const LOOKS = {
  primary: "bg-ivory text-ink hover:bg-amber",
  accent: "bg-amber text-ink hover:bg-ember",
  outline: "border border-amber text-amber hover:bg-amber hover:text-ink",
  quiet: "border hair-dark text-ivory/80 hover:bg-ivory hover:text-ink",
};
export function Button({ look = "primary", className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof LOOKS }) {
  return (
    <button type="button" {...rest} className={`group mono flex items-center justify-between gap-3 px-4 py-3 !text-[11px] transition-colors disabled:pointer-events-none disabled:opacity-40 ${LOOKS[look]} ${className}`}>
      <span>{children}</span> <CtaMark />
    </button>
  );
}

export function Field({ label, children, hint, error }: { label: string; children: (id: string) => ReactNode; hint?: string; error?: string | null }) {
  const id = useId();
  const color = useStatusColor();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mono mb-1.5 block !text-[11px] text-ivory/60">
        {label}
      </label>
      {children(id)}
      {error && (
        <p role="alert" className="mt-1 text-[12px]" style={{ color: color("risk") }}>
          {error}
        </p>
      )}
      {hint && <p className="mt-1 text-[12px] text-ivory/55">{hint}</p>}
    </div>
  );
}

/* Every number opens to show where it came from (invariant 3). */
export function Source({ label = "Source", children }: { label?: string; children: ReactNode }) {
  return (
    <details className="mt-1">
      <summary className="mono cursor-pointer !text-[10.5px] text-ivory/55 hover:text-amber">{label}</summary>
      <div className="mt-1 border-l hair-dark pl-3 text-[12px] leading-snug text-ivory/70">{children}</div>
    </details>
  );
}

export function Problem({ children }: { children: ReactNode }) {
  const color = useStatusColor();
  return (
    <p role="alert" className="border-l-2 pl-3 text-[13px] leading-snug" style={{ borderColor: color("risk"), color: color("risk") }}>
      {children}
    </p>
  );
}

export function Kpi({ label, value, sub, tone, i }: { label: string; value: string; sub: string; tone?: Status; i: number }) {
  const color = useStatusColor();
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 + i * 0.07 }} className="cc-edge border hair-dark bg-coal p-4">
      <p className="mono text-ivory/60">{label}</p>
      <p className="display mt-2 text-[2.6rem] leading-none" style={{ color: tone ? color(tone) : undefined }}>
        {value}
      </p>
      <p className="mt-1.5 text-[13px] text-ivory/60">{sub}</p>
    </motion.div>
  );
}

export function ThemeToggle({ theme, onChange }: { theme: CCMode; onChange: (t: CCMode) => void }) {
  return (
    <div className="mono flex border hair-dark" role="group" aria-label="Theme">
      {(["dark", "light"] as CCMode[]).map((t) => (
        <button key={t} type="button" onClick={() => onChange(t)} aria-pressed={theme === t} aria-label={t === "dark" ? "Dark theme" : "Light theme"} className={`flex items-center justify-center px-2.5 py-2 transition-colors ${theme === t ? "bg-ivory text-ink" : "text-ivory/60 hover:text-ivory"}`}>
          <svg aria-hidden width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            {t === "dark" ? (
              <path d="M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z" />
            ) : (
              <>
                <circle cx="12" cy="12" r="4.2" />
                <path d="M12 2.5v2.4M12 19.1v2.4M4.6 4.6l1.7 1.7M17.7 17.7l1.7 1.7M2.5 12h2.4M19.1 12h2.4M4.6 19.4l1.7-1.7M17.7 6.3l1.7-1.7" />
              </>
            )}
          </svg>
        </button>
      ))}
    </div>
  );
}
