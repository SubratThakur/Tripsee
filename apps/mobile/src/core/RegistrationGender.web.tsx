import { genderSchema, type Gender } from "@tripsee/shared";
import { colors, radius, spacing, typography } from "../theme/tokens";

export function RegistrationGender({ value, choose, disabled }: {
  value?: Gender; choose: (gender: Gender) => void; disabled: boolean;
}) {
  return <label style={{ display: "grid", gap: spacing.xs, color: colors.textSecondary, fontSize: typography.caption, fontWeight: 700 }}>
    Gender (optional)
    <select data-testid="auth-gender" disabled={disabled} value={value ?? ""} onChange={event => {
      const result = genderSchema.safeParse(event.currentTarget.value);
      if (result.success) choose(result.data);
    }} style={{ minHeight: 48, padding: `0 ${spacing.md}px`, color: value ? colors.textPrimary : colors.textTertiary,
      backgroundColor: colors.surface, border: `1px solid ${colors.border}`, borderRadius: radius.md, fontSize: typography.body }}>
      <option value="" disabled>Choose gender</option>
      {genderSchema.options.map(gender => <option key={gender} value={gender}>{gender}</option>)}
    </select>
  </label>;
}
