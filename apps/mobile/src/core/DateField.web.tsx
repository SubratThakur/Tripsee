import { colors } from "../theme/tokens";
import { toISODate } from "./dateUtils";

export function DateField({ label, value, onChange, minimumDate, clearable = true }: {
  label: string;
  value?: string;
  onChange: (iso: string | undefined) => void;
  placeholder?: string;
  minimumDate?: Date;
  clearable?: boolean;
}) {
  return <div style={{ display: "grid", gap: 6, width: "100%" }}>
    <label style={{ display: "grid", gap: 6, color: colors.textSecondary, fontWeight: 700 }}>
      {label}
      <input data-testid="date-field" type="date" value={value ?? ""} min={minimumDate && toISODate(minimumDate)}
        onChange={event => onChange(event.currentTarget.value || undefined)}
        style={{ boxSizing: "border-box", width: "100%", minWidth: 0, minHeight: 48, padding: "4px 12px",
          border: `1px solid ${colors.border}`, borderRadius: 10, background: colors.surfaceMuted,
          color: colors.textPrimary, font: "inherit", colorScheme: "dark" }} />
    </label>
    {clearable && value && <button type="button" onClick={() => onChange(undefined)} aria-label={`Clear ${label}`}
      style={{ justifySelf: "end", minHeight: 44, font: "inherit" }}>Clear</button>}
  </div>;
}
