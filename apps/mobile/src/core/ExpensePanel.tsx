import { Alert } from "../components/Alert";
import { Disclosure, PanelButton as Button } from "./PanelControls";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from "react-native";
import {
  currency as tripCurrency, entryInput, expenseCategory, formatMoney, parseMoney, splitAmounts,
  type EntryInput, type Ledger, type LedgerChange, type LedgerEntry,
} from "@tripsee/shared";
import { colors, radius, spacing, typography } from "../theme/tokens";

type Props = {
  ledger: Ledger;
  busy: boolean;
  shared: boolean;
  readOnly?: boolean;
  onEditing?: (active: boolean) => void;
  onChange: (change: LedgerChange) => Promise<boolean>;
};
type EditorProps = Props & { close: () => void };
type Names = (id: string) => string;


function participantNames(ledger: Ledger): Names {
  const names = new Map<string, string>();
  const counts = new Map<string, number>();
  for (const person of ledger.participants) counts.set(person.name, (counts.get(person.name) ?? 0) + 1);
  const seen = new Map<string, number>();
  for (const person of ledger.participants) {
    const order = (seen.get(person.name) ?? 0) + 1;
    seen.set(person.name, order);
    const suffix = counts.get(person.name) === 1 ? "" : " #" + order;
    const tag = !person.active ? " (former)" : person.id === ledger.actorId ? " (you)" : "";
    names.set(person.id, person.name + suffix + tag);
  }
  return id => names.get(id) ?? "Former member";
}

function decimal(minor?: number | null) {
  return minor == null ? "" : (minor / 100).toFixed(2);
}

function Field({ label, value, set, id, money, busy, maxLength }: {
  label: string;
  value: string;
  set: (value: string) => void;
  id: string;
  money?: boolean;
  busy: boolean;
  maxLength?: number;
}) {
  return (
    <View style={s.tight}>
      <Text style={s.hint}>{label}</Text>
      <TextInput testID={id} accessibilityLabel={label} value={value} editable={!busy} accessibilityState={{ disabled: busy }} style={s.input}
        keyboardType={money ? "decimal-pad" : "default"} maxLength={maxLength}
        placeholder={money ? "0.00" : undefined} placeholderTextColor={colors.textSecondary}
        onChangeText={text => set(money ? text.replace(",", ".") : text)} />
    </View>
  );
}

function Settings({ ledger, busy, close, onChange }: EditorProps) {
  const [currency, setCurrency] = useState(ledger.currency);
  const [budget, setBudget] = useState(decimal(ledger.budgetMinor));
  const [error, setError] = useState("");
  async function save() {
    const budgetMinor = budget.trim() ? parseMoney(budget.trim()) : null;
    if (budgetMinor !== null && (!budgetMinor || budgetMinor < 0)) {
      setError("Enter a positive budget with up to two decimal places or leave it blank.");
      return;
    }
    setError("");
    if (await onChange({ op: "settings", budgetMinor, currency })) close();
  }
  return (
    <View style={s.card}>
      <Text accessibilityRole="header" style={s.heading}>Budget and currency</Text>
      {!ledger.entries.length ? (
        <View style={s.row}>
          {tripCurrency.options.map(option => (
            <Button key={option} text={option} id={`expense-currency-${option}`} selected={currency === option}
              disabled={busy} onPress={() => setCurrency(option)} />
          ))}
        </View>
      ) : <Text style={s.hint}>Currency is fixed while there are expenses.</Text>}
      <Field id="expense-budget" label={`Budget (${currency}) · leave blank to remove`} money busy={busy} value={budget} set={setBudget} />
      {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={s.warning}>{error}</Text>}
      <View style={s.row}>
        <Button text="Cancel" onPress={close} disabled={busy} />
        <Button primary text="Save budget" id="expense-settings-save" onPress={save} disabled={busy} />
      </View>
    </View>
  );
}

function ExpenseEditor({ ledger, busy, onChange, close, entry, name }: EditorProps & { entry?: LedgerEntry; name: Names }) {
  const participants = ledger.participants.filter(p => p.active || entry?.paidBy === p.id || entry?.sharedWith.includes(p.id));
  const [title, setTitle] = useState(entry?.title ?? "");
  const [amount, setAmount] = useState(decimal(entry?.amountMinor));
  const [category, setCategory] = useState<EntryInput["category"]>(entry?.category ?? "Food");
  const initialPayer = participants.find(p => p.id === ledger.actorId && p.active) ?? participants.find(p => p.active);
  const [paidBy, setPaidBy] = useState(entry?.paidBy ?? initialPayer?.id ?? "");
  const [sharedWith, setSharedWith] = useState(entry?.sharedWith ?? participants.map(p => p.id));
  const [custom, setCustom] = useState(entry?.splitType === "custom");
  const [splits, setSplits] = useState<Record<string, string>>(() => Object.fromEntries(
    Object.entries(entry?.customSplits ?? {}).map(([id, minor]) => [id, decimal(minor)]),
  ));
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [error, setError] = useState("");
  const amountMinor = parseMoney(amount.trim());
  const remainder = custom && amountMinor && sharedWith.length
    ? amountMinor - sharedWith.reduce((sum, id) => sum + (parseMoney(splits[id] ?? "") ?? 0), 0)
    : undefined;

  function toggle(id: string) {
    setSharedWith(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]);
  }

  async function save() {
    if (!title.trim()) return setError("Enter a title.");
    if (!amountMinor || amountMinor < 0) return setError("Enter a positive amount with up to two decimal places.");
    if (!participants.some(person => person.id === paidBy)) return setError("Choose who paid.");
    if (!sharedWith.length) return setError("Choose at least one person to split the expense.");
    if (sharedWith.some(id => !participants.some(p => p.id === id))) {
      return setError("Participants changed. Cancel and reopen this form to refresh the split.");
    }
    const customSplits = custom
      ? Object.fromEntries(sharedWith.map(id => [id, parseMoney((splits[id] ?? "").trim())]))
      : undefined;
    const parsed = entryInput.safeParse({
      kind: "expense", title: title.trim(), amountMinor, category, paidBy, sharedWith,
      splitType: custom ? "custom" : "equal", customSplits, notes: notes.trim() || undefined,
    });
    if (!parsed.success) {
      setError(custom ? "Enter a positive share for each person. The shares must add up to the total." : parsed.error.issues[0].message);
      return;
    }
    setError("");
    const change: LedgerChange = entry
      ? { op: "edit", id: entry.id, entry: parsed.data }
      : { op: "add", entry: parsed.data };
    if (await onChange(change)) close();
  }

  return (
    <View style={s.card}>
      <Text accessibilityRole="header" style={s.heading}>{entry ? "Edit expense" : "New expense"}</Text>
      <Field label="Title" id="expense-title" busy={busy} value={title} set={setTitle} maxLength={200} />
      <Field label={`Amount (${ledger.currency})`} id="expense-amount" money busy={busy} value={amount} set={setAmount} />
      <Disclosure id="expense-category" title="Category" summary={category}>
        <View style={s.row}>
        {expenseCategory.options.map(item => (
          <Button key={item} text={item} disabled={busy} selected={item === category} onPress={() => setCategory(item)} />
        ))}
      </View>
      </Disclosure>
      <Text style={s.hint}>Paid by</Text>
      <View style={s.row}>
        {participants.filter(p => p.active || p.id === entry?.paidBy).map((p, index) => (
          <Button key={p.id} text={name(p.id)} label={`Paid by ${name(p.id)}`} id={`expense-payer-${index + 1}`}
            disabled={busy} selected={paidBy === p.id} onPress={() => setPaidBy(p.id)} />
        ))}
      </View>
      <Text style={s.hint}>Split between · {sharedWith.length} selected</Text>
      <View style={s.row}>
        {participants.filter(p => p.active || entry?.sharedWith.includes(p.id)).map((p, index) => (
          <Button key={p.id} text={name(p.id)} label={`Include ${name(p.id)}`} id={`expense-person-${index + 1}`}
            disabled={busy} selected={sharedWith.includes(p.id)} onPress={() => toggle(p.id)} />
        ))}
      </View>
      <View style={s.row}>
        <Button text="Equal" id="expense-equal" selected={!custom} disabled={busy} onPress={() => setCustom(false)} />
        <Button text="Custom" id="expense-custom" selected={custom} disabled={busy} onPress={() => setCustom(true)} />
      </View>
      {custom && sharedWith.map((id, index) => (
        <Field key={id} label={`${name(id)}’s share (${ledger.currency})`} id={`expense-share-${index + 1}`}
          busy={busy} money value={splits[id] ?? ""} set={value => setSplits(prev => ({ ...prev, [id]: value }))} />
      ))}
      {remainder !== undefined && (
        <Text accessibilityLiveRegion="polite" style={remainder < 0 ? s.warning : remainder > 0 ? s.hint : s.credit}>
          {remainder === 0 ? "Shares match the total"
            : formatMoney(Math.abs(remainder), ledger.currency) + (remainder > 0 ? " left to split" : " over the total")}
        </Text>
      )}
      <Field label="Notes (optional)" id="expense-notes" busy={busy} value={notes} set={setNotes} maxLength={4096} />
      {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={s.warning}>{error}</Text>}
      <View style={s.row}>
        <Button text="Cancel" disabled={busy} onPress={close} />
        <Button primary text="Save expense" id="expense-save" disabled={busy} onPress={save} />
      </View>
    </View>
  );
}

export function ExpensePanel(props: Props) {
  const { ledger, shared, busy, onChange } = props;
  const { totalMinor, balances, settlements } = ledger.summary;
  const [editor, setEditor] = useState<"settings" | "add" | { id: string }>();
  const [shown, setShown] = useState(20);
  const { onEditing } = props;
  useEffect(() => {
    onEditing?.(editor !== undefined);
    return () => onEditing?.(false);
  }, [editor, onEditing]);
  // A collaborator may remove the entry while this panel is open.
  useEffect(() => {
    if (typeof editor !== "object") return;
    const index = ledger.entries.findIndex(item => item.id === editor.id);
    if (index < 0) setEditor(undefined);
    else if (index >= shown) setShown(index + 1);
  }, [editor, ledger.entries, shown]);
  const close = () => setEditor(undefined);
  const name = participantNames(ledger);
  const money = (amount: number) => formatMoney(amount, ledger.currency);
  const canWrite = !props.readOnly && ledger.role !== "follower";
  const manager = canWrite && (ledger.role === "owner" || ledger.role === "admin");
  const locked = busy || editor !== undefined;
  const remaining = ledger.budgetMinor == null ? null : ledger.budgetMinor - totalMinor;

  function remove(entry: LedgerEntry) {
    Alert.alert("Delete entry?", `${entry.title} · ${money(entry.amountMinor)}. This changes the balances.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void onChange({ op: "delete", id: entry.id }) },
    ]);
  }

  function record({ from, to, amountMinor }: Ledger["summary"]["settlements"][number]) {
    Alert.alert("Record repayment?", `Confirm that ${name(from)} paid ${name(to)} ${money(amountMinor)}. TripSee only records the payment. No money moves.`, [
      { text: "Cancel", style: "cancel" },
      { text: "Record", onPress: () => void onChange({ op: "add", entry: {
        kind: "repayment", title: "Repayment", amountMinor, category: "Misc",
        paidBy: from, sharedWith: [to], splitType: "equal",
      } }) },
    ]);
  }

  return (
    <View style={s.stack}>
      <View style={s.card}>
        <Text style={s.hint}>{shared ? "Shared" : "Private"} spending · {ledger.currency}</Text>
        <Text accessibilityLiveRegion="polite" testID="expense-total" style={s.total}>{money(totalMinor)}</Text>
        {remaining !== null && (
          <View style={s.tight}>
            <View style={s.bar}>
              <View style={[s.fill, { width: `${Math.min(100, Math.round(100 * totalMinor / (ledger.budgetMinor || 1)))}%` },
                remaining < 0 && s.over]} />
            </View>
            <Text style={remaining < 0 ? s.warning : s.hint}>
              {money(Math.abs(remaining))} {remaining < 0 ? "over budget" : "left"} · Budget {money(ledger.budgetMinor ?? 0)}
            </Text>
          </View>
        )}
        {busy && <ActivityIndicator accessibilityLabel="Updating expenses" color={colors.mint} />}
        {canWrite && !editor && (
          <View style={s.row}>
            <Button primary text="Add expense" id="expense-add" disabled={busy} onPress={() => setEditor("add")} />
            {ledger.role === "owner" && (
              <Button text="Budget" id="expense-settings" disabled={busy} onPress={() => setEditor("settings")} />
            )}
          </View>
        )}
      </View>
      {editor === "add" && canWrite && <ExpenseEditor {...props} close={close} name={name} />}
      {editor === "settings" && canWrite && ledger.role === "owner" && <Settings {...props} close={close} />}
      {editor === "add" || editor === "settings" ? null : ledger.entries.length === 0 ? (
        <Text style={s.hint}>No expenses yet.{canWrite ? " Add a cost and choose who paid to see balances." : " Balances will appear after the first expense."}</Text>
      ) : (
        <>
          <Text accessibilityRole="header" style={s.heading}>Balances</Text>
          <View style={s.card}>
            {balances.map(({ userId, paidMinor, shareMinor, netMinor }) => (
              <View key={userId} style={s.tight}>
                <View style={s.line}>
                  <Text style={s.title}>{name(userId)}</Text>
                  <Text style={netMinor < 0 ? s.warning : s.credit}>
                    {netMinor === 0 ? "Settled" : `${netMinor < 0 ? "Owes" : "Gets back"} ${money(Math.abs(netMinor))}`}
                  </Text>
                </View>
                <Text style={s.hint}>Paid {money(paidMinor)} · Share {money(shareMinor)}</Text>
              </View>
            ))}
          </View>
          {settlements.length > 0 && <Text accessibilityRole="header" style={s.heading}>Suggested repayments</Text>}
          {settlements.map((item, index) => (
            <View key={index} style={s.line}>
              <Text style={s.title}>{name(item.from)} owes {name(item.to)} {money(item.amountMinor)}</Text>
              {shared && canWrite && (manager || ledger.actorId === item.from || ledger.actorId === item.to) && (
                <Button text="Record payment" label={`Record payment of ${money(item.amountMinor)} from ${name(item.from)} to ${name(item.to)}`}
                  id={`expense-repay-${index + 1}`} disabled={locked} onPress={() => record(item)} />
              )}
            </View>
          ))}
          <Text accessibilityRole="header" style={s.heading}>Entries · {ledger.entries.length}</Text>
          {ledger.entries.slice(0, shown).map((entry, index) => {
            const canManage = manager || (canWrite && entry.createdBy === ledger.actorId);
            if (typeof editor === "object" && editor.id === entry.id && canManage) {
              return <ExpenseEditor key={entry.id} {...props} close={close} entry={entry} name={name} />;
            }
            return (
              <View key={entry.id} testID={`expense-entry-${index + 1}`} style={s.card}>
                <View style={s.line}>
                  <Text style={s.title}>{entry.title}</Text>
                  <Text style={s.amount}>{money(entry.amountMinor)}</Text>
                </View>
                <Disclosure id={`expense-details-${index + 1}`} title={entry.kind === "repayment" ? "Payment details" : "Expense details"}
                  summary={entry.kind === "repayment" ? `${name(entry.paidBy)} repaid ${name(entry.sharedWith[0])}` :
                    `${entry.category} · Paid by ${name(entry.paidBy)}`}>
                  {entry.kind === "repayment" ? (
                    <Text style={s.hint}>{name(entry.paidBy)} repaid {name(entry.sharedWith[0])}</Text>
                  ) : (
                    <View style={s.tight}>
                      <Text style={s.hint}>{entry.category} · Paid by {name(entry.paidBy)} · {entry.splitType === "equal" ? "Equal" : "Custom"} split</Text>
                      {Array.from(splitAmounts(entry), ([id, amount]) => (
                        <Text key={id} style={s.hint}>{name(id)} · {money(amount)}</Text>
                      ))}
                    </View>
                  )}
                  {!!entry.notes && <Text style={s.hint}>{entry.notes}</Text>}
                  <Text style={s.hint}>{new Date(entry.createdAt).toLocaleDateString()}{shared ? ` · Added by ${name(entry.createdBy)}` : ""}</Text>
                  {canManage && (
                    <View style={s.row}>
                      {entry.kind === "expense" && (
                        <Button id={`expense-edit-${index + 1}`} text="Edit" label={`Edit ${entry.title}`} disabled={locked}
                          onPress={() => setEditor({ id: entry.id })} />
                      )}
                      <Button id={`expense-delete-${index + 1}`} text="Delete" label={`Delete ${entry.title}`} danger disabled={locked}
                        onPress={() => remove(entry)} />
                    </View>
                  )}
                </Disclosure>
              </View>
            );
          })}
          {ledger.entries.length > shown && (
            <Button text="Show more entries" disabled={locked} onPress={() => setShown(shown + 20)} />
          )}
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  stack: { gap: spacing.md },
  tight: { gap: spacing.xs },
  row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm },
  line: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, gap: spacing.md },
  heading: { color: colors.textPrimary, fontSize: typography.h3, fontWeight: "700" },
  title: { color: colors.textPrimary, fontSize: typography.body, fontWeight: "700", flexGrow: 1, flexShrink: 1 },
  hint: { color: colors.textSecondary, fontSize: typography.caption },
  warning: { color: colors.warning, fontSize: typography.body },
  credit: { color: colors.mint, fontSize: typography.body, fontWeight: "600" },
  amount: { color: colors.textPrimary, fontWeight: "700", fontSize: typography.body, fontVariant: ["tabular-nums"] },
  total: { color: colors.textPrimary, fontSize: typography.h1, fontWeight: "800", fontVariant: ["tabular-nums"] },
  bar: { height: 6, borderRadius: radius.pill, backgroundColor: colors.borderStrong, overflow: "hidden" },
  fill: { height: "100%", backgroundColor: colors.mint },
  over: { backgroundColor: colors.warning },
  input: { color: colors.textPrimary, backgroundColor: colors.background, borderRadius: radius.sm, minHeight: 48, padding: spacing.md, fontSize: typography.body },
});
