import { usePullRefresh } from "../components/usePullRefresh";
import { Alert } from "../components/Alert";
import { MemberActions, roleLabels } from "./MemberActions";
import { MoreButton } from "./ItineraryMoreButton";
import { Disclosure, PanelButton, SheetHeader } from "./PanelControls";
import { useDayDrag, useDayDragHandle } from "./dayDrag";
import { MotionModal as Modal } from "../theme/Motion";
import { Polls } from "./Polls";
import { Expenses } from "./Expenses";
import { ProgressSummary } from "./Tracking";
import { tripPlaceSuggestions, type Scope } from "../state/route";
import { activityMinutes, statusLabel, travelEstimate } from "../state/itinerary";
import { activityProgress, activitySchema, clockTime as clock, destinationsFor, itineraryLength } from "@tripsee/shared";
import { API_CONFIG } from "../api/config";
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Keyboard,
  Image,
  KeyboardAvoidingView,
  PanResponder,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import * as ImagePicker from "expo-image-picker";
import { pinText } from "./pin";
import { RoutePlanner } from "./TripMap";
import { LocationPicker, type PickedLocation } from "./LocationPicker";
import { currentDay, daysUntil, tripStatus, dateForDay, deriveEndDate, formatShortDate } from "./dateUtils";
import { DateField } from "./DateField";
import { routeLabel } from "./destinationFields";
import { usePersistedAppState } from "../state/usePersistedAppState";
import {
  ActivityCategory,
  Role,
  TransportMode,
  Trip,
  TripActivity,
} from "../state/types";
import { colors, radius, spacing, typography } from "../theme/tokens";

type Actions = ReturnType<typeof usePersistedAppState>["actions"];

type TabKey =
  | "overview"
  | "itinerary"
  | "map"
  | "access"
  | "travelers"
  | "polls"
  | "expenses"
  | "media"
  | "live"
  | "insights";

type CatKey = "overview" | "itinerary" | "map" | "group";

type IoniconName = React.ComponentProps<typeof Ionicons>["name"];

export const CATEGORIES: { key: CatKey; label: string; icon: IoniconName; sections: { key: TabKey; label: string }[] }[] = [
  {
    key: "overview",
    label: "Overview",
    icon: "compass-outline",
    sections: [{ key: "overview", label: "Summary" }],
  },
  {
    key: "itinerary",
    label: "Itinerary",
    icon: "list-outline",
    sections: [{ key: "itinerary", label: "Plan" }],
  },
  {
    key: "map",
    label: "Map",
    icon: "map-outline",
    sections: [{ key: "map", label: "Map" }],
  },
  {
    key: "group",
    label: "Group",
    icon: "people-outline",
    sections: [
      { key: "travelers", label: "Travelers" },
      ...(API_CONFIG.enabled ? [{ key: "access" as const, label: "Sharing" }] : []),
      { key: "polls", label: "Polls" },
      { key: "expenses", label: "Expenses" },
      { key: "media", label: "Media" },
    ],
  },
];

export type WorkspaceCatKey = CatKey;
export type WorkspaceTabKey = TabKey;

const ACTIVITY_CATEGORIES: ActivityCategory[] = [
  "Flight",
  "Train",
  "Hotel",
  "Restaurant",
  "Activity",
  "Shopping",
  "Beach",
  "Museum",
  "Hiking",
  "Custom",
];


export function WorkspaceNav({
  cat,
  section,
  onSelectCat,
  onSelectSection,
}: {
  cat: CatKey;
  section: TabKey;
  onSelectCat: (cat: CatKey) => void;
  onSelectSection: (section: TabKey) => void;
}) {
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 580;
  const wrapTabs = width / fontScale < 315;
  const activeCat = CATEGORIES.find((c) => c.key === cat) ?? CATEGORIES[0];
  return (
    <View style={styles.navWrap}>
      <View style={[styles.catRow, wrapTabs && styles.catRowWrapped]}>
        {CATEGORIES.map((c) => {
          const active = c.key === cat;
          return (
            <Pressable
              key={c.key}
              testID={`workspace-${c.key}`}
              accessibilityRole="tab"
              accessibilityLabel={c.label}
              accessibilityState={{ selected: active }}
              onPress={() => onSelectCat(c.key)}
              style={({ pressed }) => [
                styles.catBtn,
                stacked && styles.catBtnStacked,
                wrapTabs && styles.catBtnWrapped,
                active && styles.catBtnActive,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name={c.icon} size={18} color={active ? colors.textPrimary : colors.textSecondary} />
              <Text style={[styles.catText, active && styles.catTextActive]}>{c.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {activeCat.sections.length > 1 ? (
        <View style={styles.subTabRow}>
          {activeCat.sections.map((s) => {
            const active = s.key === section;
            return (
              <Pressable
                key={s.key}
                testID={"section-" + s.key}
                accessibilityRole="tab" accessibilityState={{ selected: active }}
                onPress={() => onSelectSection(s.key)}
                style={({ pressed }) => [styles.subTab, active && styles.subTabActive, pressed && styles.pressed]}
              >
                <Text style={[styles.subTabText, active && styles.subTabTextActive]}>{s.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

export function TripSection({
  trip,
  currentUser,
  actions,
  section,
  refreshVersion,
}: {
  trip: Trip;
  currentUser: string;
  actions: Actions;
  section: TabKey;
  refreshVersion?: number;
}) {
  const myRole: Role =
    trip.members.find((m) => m.name === currentUser)?.role ?? (trip.createdBy === currentUser ? "admin" : "follower");
  const canEdit = API_CONFIG.enabled || myRole === "admin" || myRole === "traveler";
  const isAdmin = API_CONFIG.enabled || myRole === "admin";

  return (
    <View style={styles.root}>
      {section === "overview" ? (
        <Overview trip={trip} currentUser={currentUser} actions={actions} isAdmin={isAdmin} />
      ) : null}
      {section === "travelers" ? <Travelers trip={trip} currentUser={currentUser} actions={actions} isAdmin={isAdmin} /> : null}
      {section === "polls" ? <Polls trip={trip} currentUser={currentUser} actions={actions} canEdit={canEdit} refreshVersion={refreshVersion} /> : null}
      {section === "expenses" ? <Expenses trip={trip} actions={actions} canEdit={canEdit} refreshVersion={refreshVersion} /> : null}
      {section === "media" ? <Media trip={trip} actions={actions} canEdit={canEdit} /> : null}
      {section === "live" ? <Live trip={trip} actions={actions} canEdit={canEdit && !trip.itineraryLocked} /> : null}
      {section === "insights" ? <Insights trip={trip} /> : null}
    </View>
  );
}

/* ============================ Overview ============================ */

function Overview({
  trip,
  currentUser,
  actions,
  isAdmin,
}: {
  trip: Trip;
  currentUser: string;
  actions: Actions;
  isAdmin: boolean;
}) {
  const [comment, setComment] = useState("");
  const status = tripStatus(trip);
  const route = routeLabel(trip);
  const hasStats = trip.activities.length > 0 || trip.media.length > 0;
  const canSetDate = isAdmin && !trip.itineraryLocked && !trip.startDate;
  const dates = [formatShortDate(trip.startDate), trip.endDate !== trip.startDate && formatShortDate(trip.endDate)]
    .filter(Boolean).join(" – ");
  const hasLiked = trip.likedBy.includes(currentUser);

  return (
    <View style={styles.section}>
      <View style={styles.overview}>
        <Text testID="overview-route" accessibilityRole="header" accessibilityLabel={`Route, ${route}`} style={styles.overviewRoute}>
          {route}
        </Text>
        {dates ? (
          <View style={styles.schedule}>
            <Text style={styles.scheduleDates}>{dates}</Text>
            {status !== "Planning" && (
              <View style={styles.rowWrap}>
                {status === "Live" && <View style={styles.liveDot} />}
                <Text style={[styles.scheduleStatus, status === "Live" && { color: colors.mint }]}>
                  {countdownLabel(trip, status)}
                </Text>
              </View>
            )}
          </View>
        ) : null}
        {!dates && !canSetDate && <Text style={styles.scheduleDates}>Flexible dates</Text>}
      </View>
      {canSetDate ? (
        <DateField
          label="Start date"
          placeholder="Set dates for your itinerary"
          value={trip.startDate}
          onChange={(iso) =>
            actions.updateTripMeta(trip.id, {
              startDate: iso,
              endDate: iso ? deriveEndDate(iso, trip.totalDays ?? itineraryLength(trip)) : undefined,
            })
          }
        />
      ) : null}

      <ProgressSummary trip={trip} />
      {(hasStats || !!trip.summary || !!trip.tripType) && (
        <Disclosure title="Trip insights" id="trip-insights"
          summary={hasStats ? `${trip.activities.length} ${trip.activities.length === 1 ? "activity" : "activities"} · ${trip.media.length} ${trip.media.length === 1 ? "memory" : "memories"}` : undefined}>
          {!!trip.tripType && <Text style={styles.h}>{trip.tripType === "Road Trip" ? "Road trip" : `${trip.tripType} trip`}</Text>}
          {!!trip.summary && <Text style={styles.body}>{trip.summary}</Text>}
          {hasStats && <Insights trip={trip} />}
        </Disclosure>
      )}
      <Text accessibilityRole="header" style={styles.h}>Discussion{trip.comments.length ? ` · ${trip.comments.length}` : ""}</Text>
      <View style={styles.composerRow}>
        <TextInput
          style={styles.composerInput}
          value={comment}
          onChangeText={setComment}
          accessibilityLabel="Trip comment"
          placeholder="Add a comment or tip"
          placeholderTextColor={colors.textTertiary}
        />
        <Pressable
          accessibilityRole="button" disabled={!comment.trim()}
          style={({ pressed }) => [styles.primaryMini, (pressed || !comment.trim()) && styles.pressed]}
          onPress={() => {
            if (!comment.trim()) return;
            actions.addTripComment(trip.id, comment);
            setComment("");
          }}
        >
          <Text style={styles.primaryMiniText}>Post</Text>
        </Pressable>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="Like trip" accessibilityState={{ selected: hasLiked }} style={({ pressed }) => [styles.likeRow, pressed && styles.pressed]} onPress={() => actions.toggleTripLike(trip.id)}>
        <Text style={[styles.likeGlyph, hasLiked && { color: colors.like }]}>{hasLiked ? "\u2665" : "\u2661"}</Text>
        <Text style={styles.likeText}>{trip.likedBy.length} likes</Text>
      </Pressable>
      {trip.comments.map((c) => (
        <View key={c.id} style={styles.commentRow}>
          <MiniAvatar name={c.author} />
          <View style={styles.commentBubble}>
            <Text style={styles.commentAuthor}>{c.author}</Text>
            <Text style={styles.commentMsg}>{c.message}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/* ============================ Itinerary ============================ */

export function ItineraryView({
  offline = false,
  shared = false,
  showMap,
  trip,
  actions,
  canEdit: hasEditAccess,
  onToggleLock,
  lockBusy = false,
  onRefresh,
  onEditing,
  bottomPadding = spacing.xl,
}: {
  trip: Trip;
  actions: Actions;
  canEdit: boolean;
  onToggleLock?: () => void;
  lockBusy?: boolean;
  onRefresh?: () => Promise<void>;
  onEditing?: (editing: boolean) => void;
  bottomPadding?: number;
  shared?: boolean;
  offline?: boolean;
  showMap: boolean;
}) {
  const canEdit = hasEditAccess && !trip.itineraryLocked && !lockBusy;
  const editAllowed = useRef(canEdit);
  editAllowed.current = canEdit;
  const [scope, setScope] = useState<Scope>("all");
  useEffect(() => {
    if (!showMap) setScope("all");
  }, [showMap]);
  const [editor, setEditor] = useState<{ day: number; activity?: TripActivity; pin?: PickedLocation; destinationId?: string }>();
  const [assignTarget, setAssignTarget] = useState<TripActivity | null>(null);
  const editing = !!(editor || assignTarget);
  useEffect(() => {
    onEditing?.(editing);
    return () => onEditing?.(false);
  }, [onEditing, editing]);
  const pull = usePullRefresh(onRefresh);
  const [expandedActivity, setExpandedActivity] = useState<string>();
  const [activityMenu, setActivityMenu] = useState<string>();
  const editDays = canEdit && !shared;
  const scrollToNewDay = useRef<number | undefined>(undefined);
  const drag = useDayDrag(moveDay);

  const maxDay = itineraryLength(trip);
  useEffect(() => {
    if (!canEdit && drag.source !== undefined) drag.finish(false);
  }, [canEdit, drag.source, drag.finish]);
  useEffect(() => {
    if (!canEdit) {
      setEditor(undefined);
      setAssignTarget(null);
      setActivityMenu(undefined);
    }
  }, [canEdit]);
  useEffect(() => {
    for (const day of drag.positions.current.keys()) {
      if (day > maxDay) drag.positions.current.delete(day);
    }
  }, [maxDay, drag.positions]);
  const days = Array.from({ length: maxDay }, (_, i) => i + 1);
  const byDay = Array.from({ length: maxDay + 1 }, (): TripActivity[] => []);
  for (const activity of trip.activities) byDay[activity.day]?.push(activity);
  const unscheduled = byDay[0];
  const stops = new Map(destinationsFor(trip).map(stop => [stop.id, stop.name]));

  const status = tripStatus(trip);
  const activeDay = status === "Live" ? currentDay(trip) : null;
  const [expandedDays, setExpandedDays] = useState<Set<number>>(() => new Set([activeDay ?? 1]));
  function moveDay(from: number, to: number) {
    if (!editAllowed.current) return;
    actions.moveTripDay(trip.id, from, to);
    setExpandedDays(new Set([to]));
  }

  function deleteDay(day: number) {
    Alert.alert(`Delete day ${day}?`, "Activities and media from this day will move to Unscheduled. Later days will move up.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete day", style: "destructive", onPress: () => {
        if (!editAllowed.current) return;
        actions.deleteTripDay(trip.id, day);
        const next = Math.min(day, maxDay - 1);
        setExpandedDays(new Set([next]));
      } },
    ]);
  }

  function toggleDay(d: number) {
    setExpandedDays((prev) => {
      const next = new Set(prev);
      if (next.has(d)) next.delete(d);
      else next.add(d);
      return next;
    });
  }

  function openAddFor(d: number) {
    setEditor({ day: d });
  }

  function revealDay(day: number) {
    if (day > 0) setExpandedDays(prev => new Set(prev).add(day));
  }

  function legMinutes(a: TripActivity, index: number, items: TripActivity[]) {
    return a.travelMinutes ?? (a.day > 0 && index > 0 ? travelEstimate(items[index - 1], a) : undefined);
  }

  function activityActions(a: TripActivity, index: number, items: TripActivity[]) {
    if (!canEdit || activityMenu !== a.id) return null;
    function select(action: () => void) {
      setActivityMenu(undefined);
      action();
    }
    return <View style={styles.activityActions}>
      {a.day > 0 && a.status !== "completed" && (
        <MiniBtn label="Mark visited" tone="primary" testID={`visit-day-${a.day}-item-${index + 1}`}
          accessibilityLabel={`Mark ${a.title} visited`} onPress={() => select(() => actions.setActivityStatus(trip.id, a.id, "completed"))} />
      )}
      {a.day > 0 && a.status !== "planned" && (
        <MiniBtn label="Mark pending" testID={`pending-day-${a.day}-item-${index + 1}`}
          accessibilityLabel={`Mark ${a.title} pending`} onPress={() => select(() => actions.setActivityStatus(trip.id, a.id, "planned"))} />
      )}
      {a.day > 0 && a.status === "planned" && <MiniBtn label="Skip" onPress={() => select(() => actions.setActivityStatus(trip.id, a.id, "skipped"))} />}
      <MiniBtn label="Edit" testID="edit-activity" onPress={() => select(() => setEditor({ day: a.day, activity: a }))} />
      {index > 0 && <MiniBtn label="Move up" onPress={() => select(() => actions.moveActivity(trip.id, a.id, "up"))} />}
      {index < items.length - 1 && <MiniBtn label="Move down" onPress={() => select(() => actions.moveActivity(trip.id, a.id, "down"))} />}
      <MiniBtn label={a.day < 1 ? "Schedule" : "Move to day"} onPress={() => select(() => setAssignTarget(a))} />
      <MiniBtn label="Delete" onPress={() => select(() => Alert.alert("Delete activity?", a.title, [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => {
          if (editAllowed.current) actions.deleteActivity(trip.id, a.id);
        } },
      ]))} tone="danger" />
    </View>;
  }

  function renderActivity(a: TripActivity, index: number, items: TripActivity[]) {
    const destination = a.destinationId && stops.get(a.destinationId);
    const travel = legMinutes(a, index, items);
    const duration = activityMinutes(a);
    const timing = [
      travel != null ? `${a.travelMinutes == null ? "≈ " : ""}${travel} min travel` : null,
      duration ? `${duration} min here` : null,
    ].filter(Boolean).join(" · ");
    const expanded = expandedActivity === a.id;
    const metadata = [a.category, statusLabel[a.status]].join(" · ");
    const location = [destination, a.location !== destination ? a.location : undefined].filter(Boolean).join(" · ");
    const transport = a.transport && a.transport !== "None" ? a.transport : undefined;
    const hasDetails = !!(timing || a.details || a.notes || transport || location || a.confirmation === "tentative" || (offline && a.lat != null));
    return (
      <View key={a.id} testID={`day-${a.day}-item-${index + 1}`} style={styles.activityCard}>
        <View style={styles.activityTop}>
          <Pressable testID={`activity-details-${a.day}-${index + 1}`} disabled={!hasDetails}
            accessibilityRole={hasDetails ? "button" : "text"} accessibilityState={hasDetails ? { expanded } : undefined}
            onPress={() => setExpandedActivity(expanded ? undefined : a.id)}
            style={({ pressed }) => [styles.activitySummary, pressed && styles.pressed]}>
            <Ionicons name={ACTIVITY_ICONS[a.category]} size={20} color={colors.mint} />
            <View style={{ flex: 1, gap: spacing.xs }}>
              {(a.startTime || a.endTime) && <Text style={styles.activityTime}>
                {a.startTime}{a.endTime ? `${a.startTime ? "–" : "Until "}${a.endTime}` : ""}
              </Text>}
              <Text style={styles.itemTitle}>{a.title}</Text>
              <View style={styles.rowWrap}>
                <Text style={styles.activityMeta}>{metadata}</Text>
                {a.confirmation === "confirmed" && <Text style={styles.activityTime}>Confirmed</Text>}
              </View>
              {!!location && <Text style={styles.activityMeta} numberOfLines={expanded ? undefined : 1}>{location}</Text>}
            </View>
            {hasDetails && <Ionicons name={expanded ? "chevron-up" : "chevron-down"} size={15} color={colors.textSecondary} />}
          </Pressable>
          {canEdit && <MoreButton id={`activity-actions-${a.day}-${index + 1}`}
            label={`Actions for ${a.title}`} expanded={activityMenu === a.id}
            onPress={() => setActivityMenu(activityMenu === a.id ? undefined : a.id)} />}
        </View>
        {activityActions(a, index, items)}
        {expanded && <>
          {(transport || a.confirmation === "tentative") && <Text style={styles.activityMeta}>
            {[transport, a.confirmation === "tentative" ? "Tentative" : undefined].filter(Boolean).join(" · ")}
          </Text>}
        {offline && a.lat != null && a.lng != null && <Text selectable style={styles.activityMeta}>{pinText(a.lat, a.lng)}</Text>}
        {timing ? <Text style={styles.activityMeta}>{timing}</Text> : null}
        {a.details
          ? (ACTIVITY_FIELDS[a.category] ?? [])
              .filter((f) => a.details?.[f.key])
              .map((f) => (
                <Text key={f.key} style={styles.activityDetail}>
                  <Text style={styles.activityDetailLabel}>{f.label}: </Text>
                  {a.details?.[f.key]}
                </Text>
              ))
          : null}
        {a.details?.duration && duration == null ? <Text style={styles.activityMeta}>{a.details.duration}</Text> : null}
        {a.notes ? <Text style={styles.activityNotes}>{a.notes}</Text> : null}
        </>}
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      {(trip.itineraryLocked || (!showMap && onToggleLock)) && (
        <View style={styles.itineraryLock}>
          {trip.itineraryLocked && (
            <View style={styles.itineraryLockStatus}>
              <Ionicons name="lock-closed-outline" size={18} color={colors.textSecondary} />
              <Text accessibilityLiveRegion="polite" style={styles.itineraryLockLabel}>Itinerary locked</Text>
            </View>
          )}
          {!showMap && onToggleLock && (
            <PanelButton id="toggle-itinerary-lock" disabled={lockBusy} onPress={onToggleLock}
              text={trip.itineraryLocked ? "Unlock itinerary" : "Lock itinerary"} />
          )}
        </View>
      )}
      {showMap ? (
        <RoutePlanner trip={trip} bottomPadding={bottomPadding} canEdit={canEdit} refreshProps={pull.scrollProps}
          scope={typeof scope === "number" && scope > maxDay ? "all" : scope} onScope={setScope}
          onTrack={id => actions.toggleDestinationVisit(trip.id, id)}
          onAdd={(pin, day, destinationId) => setEditor({ pin, day, destinationId })}
          activityMenu={activityMenu}
          onActivityMenu={id => setActivityMenu(activityMenu === id ? undefined : id)}
          renderActivityActions={item => activityActions(item, byDay[item.day].indexOf(item), byDay[item.day])} />
      ) : <>
        <View style={{ flex: 1 }} ref={drag.viewport} collapsable={false}
          onLayout={event => drag.setViewportHeight(event.nativeEvent.layout.height)}>
        <ScrollView
          {...pull.scrollProps}
          testID="itinerary-scroll"
          ref={drag.scroll}
          style={{ flex: 1 }}
          scrollEnabled={drag.source === undefined}
          removeClippedSubviews={false}
          onContentSizeChange={(_, contentHeight) => drag.setContentHeight(contentHeight)}
          onScroll={event => {
            drag.offset.current = Math.max(0, event.nativeEvent.contentOffset.y);
            pull.scrollProps.onScroll?.(event);
          }}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ padding: spacing.lg, paddingBottom: bottomPadding, gap: spacing.md }}
        >
          <Text accessibilityRole="header" style={styles.h}>Daily plan</Text>

          {days.map((d) => {
            const items = byDay[d];
            const progress = activityProgress(items);
            const minutes = items.reduce((sum, a, i) => sum + (legMinutes(a, i, items) ?? 0) + (activityMinutes(a) ?? 0), 0);
            const isToday = d === activeDay;
            const isOpen = expandedDays.has(d);
            return (
              <Animated.View
                key={d}
                testID={`itinerary-day-${d}`}
                onLayout={e => {
                  const { y } = e.nativeEvent.layout;
                  drag.positions.current.set(d, y);
                  if (scrollToNewDay.current === d) {
                    scrollToNewDay.current = undefined;
                    requestAnimationFrame(() => drag.scroll.current?.scrollTo({ y: Math.max(0, y - spacing.lg), animated: false }));
                  }
                }}
                style={[styles.dayBlock, isToday && styles.dayBlockToday,
                  drag.target === d && drag.source !== d && styles.dayDropTarget,
                  drag.source === d && { zIndex: 3, elevation: 8, opacity: 0.94, transform: [{ translateY: drag.translation }] }]}
              >
                <View style={styles.dayControls}>
                  <Pressable testID={`toggle-itinerary-day-${d}`} accessibilityRole="button" accessibilityState={{ expanded: isOpen }} style={({ pressed }) => [styles.dayHeader, styles.dayToggle, pressed && styles.pressed]} onPress={() => toggleDay(d)}>
                    <View style={styles.dayHeaderLeft}>
                      <Text style={styles.dayTitle}>Day {d}</Text>
                      {dateForDay(trip, d) ? (
                        <Text style={styles.dayDateText}>{formatShortDate(dateForDay(trip, d)!)}</Text>
                      ) : null}
                      {isToday ? (
                        <View style={styles.todayBadge}>
                          <Text style={styles.todayBadgeText}>Today</Text>
                        </View>
                      ) : null}
                      {(items.length > 0 || !isOpen) && <Text style={styles.dayCount}>
                        {items.length ? `${progress.visited}/${progress.total} visited · ${progress.pending} pending` : "No plans"}
                      </Text>}
                    </View>
                    <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={18} color={colors.textSecondary} />
                  </Pressable>
                  {editDays && maxDay > 1 && <>
                    <DayDragHandle day={d} maxDay={maxDay} drag={drag} onMove={moveDay} />
                    <Pressable testID={`delete-itinerary-day-${d}`} accessibilityRole="button" accessibilityLabel={`Delete day ${d}`}
                      style={({ pressed }) => [styles.iconAction, styles.deleteDay, pressed && styles.pressed]} onPress={() => deleteDay(d)}>
                      <Ionicons name="trash-outline" size={20} color={colors.danger} />
                    </Pressable>
                  </>}
                </View>
                {isOpen ? (
                  <>
                    {minutes > 0 && <Text style={styles.activityMeta}>{minutes} min estimated including travel</Text>}
                    {items.length > 0 ? (
                      items.map(renderActivity)
                    ) : (
                      <Text style={styles.dayEmpty}>
                        {canEdit && d === 1 ? "Start with a place to visit, a meal or your journey there." : "No activities scheduled."}
                      </Text>
                    )}
                    {canEdit ? (
                      <Pressable accessibilityRole="button" testID={`day-${d}-add`} style={({ pressed }) => [styles.dayAddBtn, !items.length && styles.firstActivity, pressed && styles.pressed]} onPress={() => openAddFor(d)}>
                        <Ionicons name="add-circle-outline" size={18} color={items.length ? colors.actionText : colors.textPrimary} />
                        <Text style={[styles.dayAddText, !items.length && styles.firstActivityText]}>Add activity to day {d}</Text>
                      </Pressable>
                    ) : null}
                  </>
                ) : null}
              </Animated.View>
            );
          })}

          {canEdit && maxDay < 365 && <PanelButton primary id="extend-trip" text="Add a new day" onPress={() => {
            scrollToNewDay.current = maxDay + 1;
            actions.extendTrip(trip.id);
            revealDay(maxDay + 1);
          }} />}

          {unscheduled.length > 0 || canEdit ? (
            <View style={[styles.dayBlock, styles.bucketBlock]}>
              <View style={styles.dayHeader}>
                <View style={styles.dayHeaderLeft}>
                  <Ionicons name="bookmark-outline" size={16} color={colors.accent} />
                  <Text style={styles.dayTitle}>Unscheduled</Text>
                  {unscheduled.length > 0 && <Text style={styles.dayCount}>
                    {unscheduled.length} idea{unscheduled.length === 1 ? "" : "s"}
                  </Text>}
                </View>
              </View>
              {unscheduled.length > 0 ? (
                unscheduled.map(renderActivity)
              ) : (
                <Text style={styles.dayEmpty}>Save ideas here until you choose a day.</Text>
              )}
              {canEdit ? (
                <Pressable accessibilityRole="button" style={({ pressed }) => [styles.dayAddBtn, pressed && styles.pressed]} onPress={() => openAddFor(0)}>
                  <Ionicons name="add-circle-outline" size={16} color={colors.accent} />
                  <Text style={[styles.dayAddText, { color: colors.accent }]}>Add an idea</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
        </View>

      </>}
      {canEdit && editor && (
        <ActivityModal
          shared={shared}
          trip={trip}
          initialDay={editor.day}
          existing={editor.activity}
          pin={editor.pin}
          initialStop={editor.destinationId}
          onClose={() => setEditor(undefined)}
          onSave={activity => {
            if (editor.activity) actions.updateActivity(trip.id, editor.activity.id, activity);
            else actions.addActivity(trip.id, activity);
            if (showMap && scope !== "all" && activity.day > 0 && (!editor.activity || scope !== "activities")) {
              setScope(activity.day);
            }
            revealDay(activity.day);
            setEditor(undefined);
          }}
        />
      )}

      <AssignDayModal
        activity={canEdit ? assignTarget : null}
        trip={trip}
        onClose={() => setAssignTarget(null)}
        onAssign={(d) => {
          if (assignTarget) actions.updateActivity(trip.id, assignTarget.id, { day: d });
          revealDay(d);
          setAssignTarget(null);
        }}
      />
    </View>
  );
}

/* ======================= Add Activity modal ======================= */

function DayDragHandle({ day, maxDay, drag, onMove }: {
  day: number; maxDay: number; drag: ReturnType<typeof useDayDrag>; onMove: (from: number, to: number) => void;
}) {
  const handlers = useDayDragHandle(day, drag);
  return <View {...handlers} testID={`reorder-day-${day}`} style={styles.iconAction}
    accessible accessibilityRole="adjustable" accessibilityLabel={`Reorder day ${day}`}
    accessibilityHint="Adjust to change this day’s position."
    accessibilityValue={{ text: `Day ${day} of ${maxDay}` }}
    accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
    onAccessibilityAction={event => {
      const action = event.nativeEvent.actionName;
      if (action !== "increment" && action !== "decrement") return;
      const to = day + (action === "increment" ? 1 : -1);
      if (to >= 1 && to <= maxDay) onMove(day, to);
    }}>
    <Ionicons name="reorder-two" size={23} color={colors.textSecondary} />
  </View>;
}

const ACTIVITY_ICONS: Record<ActivityCategory, IoniconName> = {
  Flight: "airplane-outline",
  Train: "train-outline",
  Hotel: "bed-outline",
  Restaurant: "restaurant-outline",
  Activity: "sparkles-outline",
  Shopping: "bag-handle-outline",
  Beach: "sunny-outline",
  Museum: "business-outline",
  Hiking: "walk-outline",
  Custom: "ellipsis-horizontal",
};

type ActivityFieldDef = { key: string; label: string; placeholder: string; numeric?: boolean };

/** Extra, type-specific fields shown for each activity category. */
const ACTIVITY_FIELDS: Record<ActivityCategory, ActivityFieldDef[]> = {
  Flight: [
    { key: "airline", label: "Airline", placeholder: "IndiGo" },
    { key: "flightNo", label: "Flight number", placeholder: "6E-234" },
    { key: "from", label: "From (airport)", placeholder: "DEL" },
    { key: "to", label: "To (airport)", placeholder: "GOI" },
    { key: "seat", label: "Seat", placeholder: "12A" },
  ],
  Train: [
    { key: "operator", label: "Operator", placeholder: "IRCTC" },
    { key: "trainNo", label: "Train number", placeholder: "12051" },
    { key: "from", label: "From station", placeholder: "Mumbai CSMT" },
    { key: "to", label: "To station", placeholder: "Madgaon" },
    { key: "coachSeat", label: "Coach / Seat", placeholder: "B3 / 45" },
  ],
  Hotel: [
    { key: "roomType", label: "Room type", placeholder: "Deluxe, sea view" },
    { key: "checkIn", label: "Check-in", placeholder: "14:00" },
    { key: "checkOut", label: "Check-out", placeholder: "11:00" },
    { key: "bookingRef", label: "Booking reference", placeholder: "ABC123" },
  ],
  Restaurant: [
    { key: "cuisine", label: "Cuisine", placeholder: "Goan, seafood" },
    { key: "reservation", label: "Reservation time", placeholder: "20:00" },
    { key: "partySize", label: "Party size", placeholder: "4", numeric: true },
  ],
  Activity: [
    { key: "bookingRef", label: "Booking reference", placeholder: "Optional" },
  ],
  Shopping: [
    { key: "items", label: "What to buy", placeholder: "Souvenirs, spices" },
    { key: "budget", label: "Budget", placeholder: "2000", numeric: true },
  ],
  Beach: [
    { key: "bestTime", label: "Best time", placeholder: "Sunset" },
    { key: "tips", label: "Tips", placeholder: "Carry sunscreen" },
  ],
  Museum: [
    { key: "ticketPrice", label: "Ticket price", placeholder: "500", numeric: true },
    { key: "hours", label: "Opening hours", placeholder: "09:00 - 17:00" },
  ],
  Hiking: [
    { key: "trail", label: "Trail", placeholder: "Dudhsagar trail" },
    { key: "difficulty", label: "Difficulty", placeholder: "Moderate" },
    { key: "distanceKm", label: "Distance (km)", placeholder: "8", numeric: true },
  ],
  Custom: [],
};

/** Whether a category shows the generic Title / map Location inputs. */
const ACTIVITY_CONFIG: Record<ActivityCategory, { title: boolean; location: boolean }> = {
  Flight: { title: false, location: false },
  Train: { title: false, location: false },
  Hotel: { title: true, location: true },
  Restaurant: { title: true, location: true },
  Activity: { title: true, location: true },
  Shopping: { title: true, location: true },
  Beach: { title: true, location: true },
  Museum: { title: true, location: true },
  Hiking: { title: true, location: true },
  Custom: { title: true, location: true },
};

/** Builds a display title for categories that don't expose a Title field. */
function deriveActivityTitle(category: ActivityCategory, details: Record<string, string>): string {
  const d = (k: string) => (details[k] ?? "").trim();
  if (category === "Flight") {
    const main = [d("airline"), d("flightNo")].filter(Boolean).join(" ");
    if (main) return main;
    if (d("from") && d("to")) return `Flight ${d("from")} → ${d("to")}`;
    return "Flight";
  }
  if (category === "Train") {
    const main = [d("operator"), d("trainNo")].filter(Boolean).join(" ");
    if (main) return main;
    if (d("from") && d("to")) return `Train ${d("from")} → ${d("to")}`;
    return "Train";
  }
  return category;
}

const transportModes: TransportMode[] = ["None", "Walking", "Road", "Train", "Flight", "Ferry", "Boat"];

function ActivityModal({
  shared,
  trip,
  initialDay,
  existing,
  pin,
  initialStop,
  onClose: close,
  onSave,
}: {
  trip: Trip;
  shared: boolean;
  initialDay: number;
  existing?: TripActivity;
  pin?: PickedLocation;
  initialStop?: string;
  onClose: () => void;
  onSave: (activity: Omit<TripActivity, "id">) => void;
}) {
  const insets = useSafeAreaInsets();
  const openedAtRevision = useRef(trip.revision);
  const maxDay = trip.totalDays ?? itineraryLength(trip);
  const days = Array.from({ length: maxDay }, (_, i) => i + 1);
  const stops = destinationsFor(trip);
  const [day, setDay] = useState(initialDay);
  const requestedStop = existing ? existing.destinationId : initialStop ?? (stops.length === 1 ? stops[0].id : undefined);
  const destinationId = stops.some(stop => stop.id === requestedStop) ? requestedStop : undefined;
  const [category, setCategory] = useState<ActivityCategory>(existing?.category ?? "Activity");
  const [title, setTitle] = useState(existing?.title ?? pin?.short ?? pin?.label.slice(0, 200) ?? "");
  const [startTime, setStartTime] = useState(existing?.startTime && clock.test(existing.startTime) ? existing.startTime : "");
  const [endTime, setEndTime] = useState(existing?.endTime && clock.test(existing.endTime) ? existing.endTime : "");
  const [duration, setDuration] = useState(existing?.durationMinutes?.toString() ?? "");
  const [travel, setTravel] = useState(existing?.travelMinutes?.toString() ?? "");
  const [transport, setTransport] = useState<TransportMode>(existing?.transport ?? "None");
  const [confirmation, setConfirmation] = useState<NonNullable<TripActivity["confirmation"]>>(existing?.confirmation ?? "tentative");
  const [status, setStatus] = useState<TripActivity["status"]>(existing?.status ?? "planned");
  // Preserve legacy free-text times in notes when adopting the new 24-hour format.
  const [notes, setNotes] = useState(() => [
    existing?.notes,
    existing?.details?.duration ? `Original duration ${existing.details.duration}` : "",
    existing?.startTime && !startTime ? `Original start time ${existing.startTime}` : "",
    existing?.endTime && !endTime ? `Original end time ${existing.endTime}` : "",
  ].filter(Boolean).join("\n"));
  const [loc, setLoc] = useState<PickedLocation | null>(
    existing?.lat != null && existing.lng != null
      ? { label: existing.location ?? "Pinned place", lat: existing.lat, lng: existing.lng }
      : pin ?? null
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [typeOpen, setTypeOpen] = useState(false);
  const [dayOpen, setDayOpen] = useState(false);
  const [details, setDetails] = useState<Record<string, string>>(existing?.details ?? {});

  const dayTriggerLabel =
    day === 0
      ? "Unscheduled"
      : `Day ${day}${dateForDay(trip, day) ? ` · ${formatShortDate(dateForDay(trip, day)!)}` : ""}`;

  const typeFields = shared || (category === "Shopping" && existing?.category !== "Shopping")
    ? [] : ACTIVITY_FIELDS[category];
  const cfg = shared ? { title: true, location: true } : ACTIVITY_CONFIG[category];
  const hasDetail = typeFields.some((f) => (details[f.key] ?? "").trim() !== "");
  const canSubmit = cfg.title ? title.trim() !== "" : hasDetail || existing?.category === category;

  function submit() {
    if (!canSubmit) return;
    if (existing && !shared && openedAtRevision.current !== trip.revision &&
        JSON.stringify(activitySchema.safeParse(existing).data) !== JSON.stringify(trip.activities.find(a => a.id === existing.id))) {
      return Alert.alert("Activity changed", "Close the editor and reopen the latest activity before making changes.");
    }
    if (existing && !trip.activities.some(a => a.id === existing.id)) {
      return Alert.alert("Activity was removed", "Close the editor and try again.");
    }
    if (!existing && trip.activities.length >= 2000) return Alert.alert("This trip already has 2,000 activities.");
    if (day > maxDay) return Alert.alert("Choose a day within the trip.");
    if ((startTime.trim() && !clock.test(startTime.trim())) || (endTime.trim() && !clock.test(endTime.trim()))) {
      return Alert.alert("Check the time", "Use 24-hour time such as 09:30 or 17:45.");
    }
    if ((duration.trim() && !/^\d+$/.test(duration.trim())) || (travel.trim() && !/^\d+$/.test(travel.trim()))) {
      return Alert.alert("Enter whole minutes.");
    }
    const sameCategory = existing?.category === category;
    const cleaned: Record<string, string> = sameCategory ? { ...existing.details } : {};
    delete cleaned.duration;
    for (const field of typeFields) {
      const value = details[field.key]?.trim();
      if (value) cleaned[field.key] = value;
      else delete cleaned[field.key];
    }
    const preserveLocation = sameCategory && (!cfg.location || existing.lat == null);
    const keepTitle = sameCategory && existing.title !== deriveActivityTitle(category, existing.details ?? {});
    const activityTitle = cfg.title || keepTitle ? title.trim() : deriveActivityTitle(category, cleaned);
    const activity = {
      day, category, destinationId, confirmation, status, transport,
      title: activityTitle,
      startTime: startTime.trim() || undefined,
      endTime: endTime.trim() || undefined,
      durationMinutes: duration.trim() ? Number(duration) : undefined,
      travelMinutes: travel.trim() ? Number(travel) : undefined,
      location: cfg.location && loc ? loc.label : preserveLocation ? existing?.location : undefined,
      lat: cfg.location && loc ? loc.lat : preserveLocation ? existing?.lat : undefined,
      lng: cfg.location && loc ? loc.lng : preserveLocation ? existing?.lng : undefined,
      notes: notes.trim() || undefined,
      details: Object.keys(cleaned).length > 0 ? cleaned : undefined,
    };
    const checked = activitySchema.safeParse({ id: existing?.id ?? "new", ...activity });
    if (!checked.success) {
      const issue = checked.error.issues[0];
      return Alert.alert("Check activity details", [issue.path.join(" "), issue.message].join(" — "));
    }
    onSave(activity);
  }

  function dismiss() {
    Keyboard.dismiss();
    close();
  }
  // The drag handle can dismiss the editor without consuming form scroll gestures.
  const closeRef = useRef(dismiss);
  closeRef.current = dismiss;
  const dragResponder = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => g.dy > 10 && Math.abs(g.dy) > Math.abs(g.dx),
      onPanResponderRelease: (_, g) => {
        if (g.dy > 70) closeRef.current();
      },
    })
  ).current;

  return (
      <Modal visible transparent animationType="slide" onRequestClose={pickerOpen ? () => setPickerOpen(false) : dismiss}>
        {pickerOpen && <LocationPicker
          initial={loc}
          nearby={tripPlaceSuggestions(trip)}
          onClose={() => setPickerOpen(false)}
          onSelect={place => {
            setLoc(place);
            if (!title.trim() && place.short) setTitle(place.short);
            setPickerOpen(false);
          }}
        />}
        <KeyboardAvoidingView
          style={[styles.kav, pickerOpen && { display: "none" }]}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <View style={styles.modalOverlay}>
            <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={dismiss} />
            <View accessibilityViewIsModal style={[styles.modalCard, styles.activitySheet, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
              <View style={styles.modalHandleZone} {...dragResponder.panHandlers}>
                <View style={styles.modalHandle} />
              </View>
              <SheetHeader title={existing ? "Edit activity" : "New activity"} action={existing ? "Save" : "Add"}
                cancelId="cancel-activity" saveId="save-activity" cancel={dismiss} save={submit} disabled={!canSubmit} />
              <ScrollView
                testID="activity-form"
                style={styles.activityForm}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
                contentContainerStyle={{ gap: spacing.md, paddingVertical: spacing.md }}
              >

                <Text style={styles.label}>Type</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={`Type, ${category}`} accessibilityState={{ expanded: typeOpen }} style={({ pressed }) => [styles.dropdown, pressed && styles.pressed]} onPress={() => { setTypeOpen(v => !v); setDayOpen(false); }}>
                  <Ionicons name={ACTIVITY_ICONS[category]} size={18} color={colors.actionText} />
                  <Text style={styles.dropdownText}>{category}</Text>
                  <Ionicons name={typeOpen ? "chevron-up" : "chevron-down"} size={18} color={colors.textTertiary} />
                </Pressable>
                {typeOpen ? (
                  <View style={styles.dropdownMenu}>
                    {ACTIVITY_CATEGORIES.map((c) => {
                      const on = c === category;
                      return (
                        <Pressable
                          key={c} testID={`activity-type-${c.toLowerCase()}`}
                          accessibilityRole="button" accessibilityLabel={c} accessibilityState={{ selected: on }}
                          onPress={() => {
                            setCategory(c);
                            setTypeOpen(false);
                          }}
                          style={({ pressed }) => [styles.dropdownItem, on && styles.dropdownItemOn, pressed && styles.pressed]}
                        >
                          <Ionicons name={ACTIVITY_ICONS[c]} size={18} color={on ? colors.actionText : colors.textSecondary} />
                          <Text style={[styles.dropdownItemText, on && styles.dropdownItemTextOn]}>{c}</Text>
                          {on ? <Ionicons name="checkmark" size={18} color={colors.actionText} /> : null}
                        </Pressable>
                      );
                    })}
                  </View>
                ) : null}

                {cfg.title ? (
                  <Field testID="activity-title" label="Title" value={title} onChange={setTitle} placeholder="e.g. Louvre Museum" />
                ) : null}

                {typeFields.length > 0 ? (
                  <Disclosure key={category} id="activity-category-details" title={category + " details"} initialOpen={!cfg.title}>
                    {!cfg.title && !hasDetail && existing?.category !== category &&
                      <Text style={styles.modalSub}>Enter at least one detail to name this activity.</Text>}
                    {typeFields.map((f) => (
                      <Field
                        key={f.key}
                        label={f.label}
                        value={details[f.key] ?? ""}
                        onChange={(v) => setDetails((d) => ({ ...d, [f.key]: v }))}
                        placeholder={f.placeholder}
                        numeric={f.numeric}
                      />
                    ))}
                  </Disclosure>
                ) : null}

                <Text style={styles.label}>When</Text>
                <Pressable
                  accessibilityRole="button" accessibilityState={{ expanded: dayOpen }}
                  style={({ pressed }) => [styles.dropdown, pressed && styles.pressed]}
                  onPress={() => {
                    setDayOpen((v) => !v);
                    setTypeOpen(false);
                  }}
                >
                  <Ionicons
                    name={day === 0 ? "bookmark-outline" : "calendar-outline"}
                    size={18}
                    color={colors.actionText}
                  />
                  <Text style={styles.dropdownText}>{dayTriggerLabel}</Text>
                  <Ionicons name={dayOpen ? "chevron-up" : "chevron-down"} size={18} color={colors.textTertiary} />
                </Pressable>
                {dayOpen ? (
                  <View style={styles.dropdownMenu}>
                    <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                      {days.map((d) => {
                        const on = d === day;
                        const iso = dateForDay(trip, d);
                        return (
                          <Pressable
                            key={d} accessibilityRole="button" accessibilityState={{ selected: on }}
                            onPress={() => {
                              setDay(d);
                              setDayOpen(false);
                            }}
                            style={({ pressed }) => [styles.dropdownItem, on && styles.dropdownItemOn, pressed && styles.pressed]}
                          >
                            <Ionicons name="calendar-outline" size={18} color={on ? colors.actionText : colors.textSecondary} />
                            <Text style={[styles.dropdownItemText, on && styles.dropdownItemTextOn]}>
                              Day {d}
                              {iso ? ` · ${formatShortDate(iso)}` : ""}
                            </Text>
                            {on ? <Ionicons name="checkmark" size={18} color={colors.actionText} /> : null}
                          </Pressable>
                        );
                      })}
                      <Pressable
                        accessibilityRole="button" accessibilityState={{ selected: day === 0 }}
                        onPress={() => {
                          setDay(0);
                          setDayOpen(false);
                        }}
                        style={({ pressed }) => [styles.dropdownItem, day === 0 && styles.dropdownItemOn, pressed && styles.pressed]}
                      >
                        <Ionicons name="bookmark-outline" size={18} color={day === 0 ? colors.actionText : colors.textSecondary} />
                        <Text style={[styles.dropdownItemText, day === 0 && styles.dropdownItemTextOn]}>Unscheduled</Text>
                        {day === 0 ? <Ionicons name="checkmark" size={18} color={colors.actionText} /> : null}
                      </Pressable>
                    </ScrollView>
                  </View>
                ) : null}

                <View style={styles.fieldPair}>
                  <Field label="Start (optional)" value={startTime} onChange={setStartTime} placeholder="10:00" />
                  <Field label="End (optional)" value={endTime} onChange={setEndTime} placeholder="11:00" />
                </View>
                {cfg.location ? (
                  <>
                    <Text style={styles.label}>Location</Text>
                    <View style={styles.composerRow}>
                      <Pressable testID="activity-pin" accessibilityRole="button"
                        style={({ pressed }) => [styles.locBtn, { flex: 1 }, pressed && styles.pressed]} onPress={() => {
                          Keyboard.dismiss();
                          setPickerOpen(true);
                        }}>
                        <Ionicons name={loc ? "location" : "map-outline"} size={18} color={colors.actionText} />
                        <Text style={[styles.locBtnText, !loc && styles.locBtnPlaceholder]} numberOfLines={2}>
                          {loc ? loc.label : "Search on map"}
                        </Text>
                        <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
                      </Pressable>
                      {loc && <MiniBtn label="Clear" accessibilityLabel="Clear activity location" onPress={() => setLoc(null)} />}
                    </View>
                  </>
                ) : null}

                <Field testID="activity-notes" label="Notes (optional)" value={notes} onChange={setNotes} placeholder="Pre-book tickets" />
                <Disclosure id="activity-travel" title="Travel and duration"
                  summary={[transport !== "None" && transport, travel && travel + " min travel", duration && duration + " min here"].filter(Boolean).join(" · ")}>
                  <Text style={styles.label}>Travel to this activity</Text>
                  <Picker options={transportModes} value={transport} onChange={setTransport} />
                  <View style={styles.fieldPair}>
                    <Field numeric label="Travel (min)" value={travel} onChange={setTravel} placeholder="Optional" />
                    <Field numeric label="Duration (min)" value={duration} onChange={setDuration} placeholder="Optional" />
                  </View>
                  <Text style={styles.modalSub}>Leave minutes blank to estimate travel and use the start and end times.</Text>
                </Disclosure>
                <Disclosure id="activity-booking" title="Booking and progress"
                  summary={`${confirmation === "confirmed" ? "Confirmed" : "Tentative"} · ${statusLabel[status]}`}>
                  <Text style={styles.label}>Booking</Text>
                  <Segmented value={confirmation} onChange={setConfirmation}
                    options={[{ key: "tentative", label: "Tentative" }, { key: "confirmed", label: "Confirmed" }]} />
                  <Text style={styles.label}>Progress</Text>
                  <Segmented value={status} onChange={setStatus}
                    options={[{ key: "planned", label: "Pending" }, { key: "completed", label: "Visited" }, { key: "skipped", label: "Skipped" }]} />
                </Disclosure>

              </ScrollView>

            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
  );
}

/* ===================== Move / assign to day ===================== */

function AssignDayModal({
  activity,
  trip,
  onClose,
  onAssign,
}: {
  activity: TripActivity | null;
  trip: Trip;
  onClose: () => void;
  onAssign: (day: number) => void;
}) {
  const insets = useSafeAreaInsets();
  const maxDay = trip.totalDays ?? itineraryLength(trip);
  const days = Array.from({ length: maxDay }, (_, i) => i + 1);
  const current = activity?.day ?? 1;

  return (
    <Modal visible={activity != null} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <Pressable accessible={false} importantForAccessibility="no" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View accessibilityViewIsModal style={[styles.modalCard, styles.assignSheet, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
          <View style={styles.modalHandleZone}>
            <View style={styles.modalHandle} />
          </View>
          <Text style={styles.modalTitle}>Move activity</Text>
          {activity ? (
            <Text style={styles.modalSub} numberOfLines={1}>
              {activity.title}
            </Text>
          ) : null}
          <ScrollView
            style={styles.activityForm}
            contentContainerStyle={{ gap: spacing.sm, paddingVertical: spacing.md }}
          >
            <Pressable
              accessibilityRole="button" accessibilityState={{ selected: current === 0 }}
              style={({ pressed }) => [styles.assignRow, current === 0 && styles.assignRowOn, pressed && styles.pressed]}
              onPress={() => onAssign(0)}
            >
              <Ionicons name="bookmark-outline" size={18} color={current === 0 ? colors.actionText : colors.textSecondary} />
              <Text style={[styles.assignText, current === 0 && styles.assignTextOn]}>Unscheduled</Text>
              {current === 0 ? <Ionicons name="checkmark" size={18} color={colors.actionText} /> : null}
            </Pressable>
            {days.map((d) => {
              const on = d === current;
              return (
                <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} key={d} testID={`move-day-${d}`} style={({ pressed }) => [styles.assignRow, on && styles.assignRowOn, pressed && styles.pressed]} onPress={() => onAssign(d)}>
                  <Ionicons name="calendar-outline" size={18} color={on ? colors.actionText : colors.textSecondary} />
                  <Text style={[styles.assignText, on && styles.assignTextOn]}>
                    Day {d}{trip.startDate ? ` · ${formatShortDate(dateForDay(trip, d)!)}` : ""}
                  </Text>
                  {on ? <Ionicons name="checkmark" size={18} color={colors.actionText} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
          <PanelButton text="Cancel" id="cancel-move-activity" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

/* ============================ Travelers ============================ */

function Travelers({
  trip,
  currentUser,
  actions,
  isAdmin,
}: {
  trip: Trip;
  currentUser: string;
  actions: Actions;
  isAdmin: boolean;
}) {
  const [method, setMethod] = useState<"email" | "username" | "link">("username");
  const [contact, setContact] = useState("");
  const [role, setRole] = useState<Role>("traveler");

  const shareLink = `tripsee.app/t/${trip.id}`;

  function invite() {
    if (method === "link") return;
    if (!contact.trim() || contact.trim().length > 200 || trip.members.length >= 1000) return;
    actions.addMember(trip.id, {
      name: contact.trim(),
      role,
      invitedVia: method,
      contact: contact.trim(),
    });
    setContact("");
  }

  return (
    <View style={styles.section}>
      <Text style={styles.h}>Group members ({trip.members.length})</Text>
      {trip.members.map((m, index) => {
        const canManage = isAdmin && m.id !== "owner" && m.name !== trip.createdBy;
        return (
          <View key={m.id} style={styles.memberRow}>
            <MiniAvatar name={m.name} />
            <View style={{ flex: 1 }}>
              <Text style={styles.memberName}>{m.name}{m.name === currentUser ? " (you)" : ""}</Text>
              {m.contact && m.contact !== m.name && <Text style={styles.memberMeta}>{m.contact}</Text>}
            </View>
            <Text style={styles.memberMeta}>{roleLabels[m.role]}</Text>
            {canManage && <MemberActions id={`traveler-actions-${index + 1}`} name={m.name} role={m.role}
              change={next => actions.updateMemberRole(trip.id, m.id, next)}
              remove={() => actions.removeMember(trip.id, m.id)} />}
          </View>
        );
      })}

      {isAdmin ? (
        <Disclosure id="add-traveler" title={API_CONFIG.enabled ? "Add traveler" : "Invite"}>
          {API_CONFIG.enabled ? (
            <Text style={styles.hint}>Add a name to plan and split costs privately. To invite someone to this trip, open Sharing.</Text>
          ) : (
            <Segmented
              options={[
                { key: "username", label: "Username" },
                { key: "email", label: "Email" },
                { key: "link", label: "Share link" },
              ]}
              value={method}
              onChange={(k) => setMethod(k as typeof method)}
            />
          )}
          {method === "link" ? (
            <View style={styles.linkBox}>
              <Text style={styles.linkText}>{shareLink}</Text>
              <Text style={styles.hint}>Anyone with this link can view the public trip.</Text>
            </View>
          ) : (
            <>
              <Field
                label={API_CONFIG.enabled ? "Traveler name" : method === "email" ? "Email" : "TripSee username"}
                value={contact}
                onChange={setContact}
                placeholder={API_CONFIG.enabled ? "Name" : method === "email" ? "friend@email.com" : "@traveler"}
              />
              {!API_CONFIG.enabled && <>
                <Label text="Role" />
                <Segmented
                  options={[
                    { key: "traveler", label: "Traveler" },
                    { key: "follower", label: "Follower" },
                    { key: "admin", label: "Admin" },
                  ]}
                  value={role}
                  onChange={(k) => setRole(k as Role)}
                />
              </>}
              <Pressable accessibilityRole="button" disabled={!contact.trim()} style={({ pressed }) => [styles.primary, (pressed || !contact.trim()) && styles.pressed]} onPress={invite}>
                <Text style={styles.primaryText}>{API_CONFIG.enabled ? "Add traveler" : "Send invite"}</Text>
              </Pressable>
            </>
          )}
        </Disclosure>
      ) : (
        <View style={styles.linkBox}>
          <Text style={styles.hint}>Only trip admins can invite members or change roles.</Text>
        </View>
      )}
    </View>
  );
}

/* ============================ Media ============================ */

function Media({ trip, actions, canEdit }: { trip: Trip; actions: Actions; canEdit: boolean }) {
  const [day, setDay] = useState("1");
  const [photo, setPhoto] = useState<string>();
  const insets = useSafeAreaInsets();
  const [caption, setCaption] = useState("");

  const maxDay = itineraryLength(trip);
  const days = Array.from({ length: maxDay }, (_, i) => i + 1);

  async function addMedia(type: "photo" | "video") {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) return Alert.alert("Allow photo access", "Choose TripSee in Settings to allow access to your library.");
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: type === "photo" ? ["images"] : ["videos"], quality: 0.8,
      });
      if (!result.canceled && result.assets.length > 0) {
        actions.addTripMedia(trip.id, {
          day: Number(day), type, uri: result.assets[0].uri,
          caption: caption.trim() || undefined,
        });
        setCaption("");
      }
    } catch {
      Alert.alert("Couldn’t open your library", "Check access to Photos in Settings and try again.");
    }
  }

  function addNote() {
    if (!caption.trim()) return;
    actions.addTripMedia(trip.id, { day: Math.max(1, Number(day || "1")), type: "note", caption: caption.trim() });
    setCaption("");
  }

  return (
    <View style={styles.section}>
      {canEdit ? (
        <View style={styles.form}>
          <Label text="Day" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Picker options={days.map(String)} value={day} onChange={setDay} />
          </ScrollView>
          <Field label="Caption / note" value={caption} onChange={setCaption} placeholder="Best sunset ever" />
          <View style={styles.rowWrap}>
            <Pressable accessibilityRole="button" style={({ pressed }) => [styles.mediaBtn, pressed && styles.pressed]} onPress={() => void addMedia("photo")}>
              <Text style={styles.mediaBtnText}>+ Photo</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={({ pressed }) => [styles.mediaBtn, pressed && styles.pressed]} onPress={() => void addMedia("video")}>
              <Text style={styles.mediaBtnText}>+ Video</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={({ pressed }) => [styles.mediaBtn, (pressed || !caption.trim()) && styles.pressed]} disabled={!caption.trim()} onPress={addNote}>
              <Text style={styles.mediaBtnText}>+ Note</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {trip.media.length === 0 ? <Text style={styles.empty}>No memories yet.</Text> : null}

      {[0, ...days].map((d) => {
        const items = trip.media.filter((m) => m.day === d);
        if (items.length === 0) return null;
        const photos = items.filter((m) => m.type === "photo").length;
        const videos = items.filter((m) => m.type === "video").length;
        const notes = items.filter((m) => m.type === "note").length;
        return (
          <View key={d} style={styles.dayBlock}>
            <View style={styles.headerRow}>
              <Text style={styles.dayTitle}>{d === 0 ? "Unscheduled" : `Day ${d}`}</Text>
              <Text style={styles.hint}>
                {[photos && `${photos} ${photos === 1 ? "photo" : "photos"}`, videos && `${videos} ${videos === 1 ? "video" : "videos"}`, notes && `${notes} ${notes === 1 ? "note" : "notes"}`].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <View style={styles.mediaGrid}>
              {items.map((m) => (
                <View key={m.id} style={[styles.mediaCard, m.type === "note" && styles.noteCard]}>
                  {m.type === "note" && m.caption ? null : m.type === "photo" && m.uri ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="View photo" onPress={() => setPhoto(m.uri)}>
                      <Image source={{ uri: m.uri }} style={styles.mediaThumb} />
                    </Pressable>
                  ) : m.type === "video" && Platform.OS === "ios" && m.uri?.startsWith("file://") ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="Share video" style={[styles.mediaThumb, styles.mediaPlaceholder]}
                      onPress={() => Share.share({ url: m.uri! }).catch(() => Alert.alert("Video unavailable on this device"))}>
                      <Ionicons name="share-outline" size={22} color={colors.mint} />
                      <Text style={styles.hint}>Share video</Text>
                    </Pressable>
                  ) : (
                    <View style={[styles.mediaThumb, styles.mediaPlaceholder]}>
                      <Ionicons name={m.type === "video" ? "videocam-outline" : m.type === "photo" ? "image-outline" : "document-text-outline"}
                        size={22} color={colors.textSecondary} />
                    </View>
                  )}
                  {m.caption ? (
                    <Text selectable style={styles.mediaCaption}>
                      {m.caption}
                    </Text>
                  ) : null}
                  {canEdit ? (
                    <Pressable accessibilityLabel={`Delete ${m.type}${m.caption ? ", " + m.caption : ""}`} accessibilityRole="button" style={({ pressed }) => [styles.mediaDelete, pressed && styles.pressed]} onPress={() =>
                      Alert.alert("Remove from trip?", m.caption || m.type, [{ text: "Cancel", style: "cancel" },
                        { text: "Remove", style: "destructive", onPress: () => actions.deleteTripMedia(trip.id, m.id) }])}>
                      <Text style={styles.mediaDeleteText}>✕</Text>
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </View>
          </View>
        );
      })}
      {photo && (
        <Modal visible animationType="fade" onRequestClose={() => setPhoto(undefined)}>
          <View accessibilityViewIsModal style={{ flex: 1, backgroundColor: colors.background, paddingTop: insets.top }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Close photo" onPress={() => setPhoto(undefined)} style={styles.iconAction}>
              <Ionicons name="close" size={24} color={colors.textPrimary} />
            </Pressable>
            <ScrollView maximumZoomScale={4} contentContainerStyle={{ flexGrow: 1 }} centerContent>
              <Image source={{ uri: photo }} resizeMode="contain" style={{ flex: 1, width: "100%" }}
                onError={() => { setPhoto(undefined); Alert.alert("Photo unavailable on this device"); }} />
            </ScrollView>
          </View>
        </Modal>
      )}
    </View>
  );
}

/* ============================ Live ============================ */

function Live({ trip, actions, canEdit }: { trip: Trip; actions: Actions; canEdit: boolean }) {
  const [gps, setGps] = useState(false);
  const [note, setNote] = useState("");
  const status = tripStatus(trip);
  const activeDay = currentDay(trip);
  const todays = trip.activities.filter((a) => a.day === activeDay);
  const firstPlanned = todays.find((a) => a.status === "planned");

  return (
    <View style={styles.section}>
      <View style={styles.rowWrap}>
        <Badge label={status === "Live" ? "Live now" : status} tone={status === "Live" ? "mint" : "muted"} />
        <Badge label={`Day ${activeDay}`} tone="accent" />
      </View>

      <Text style={styles.h}>Today's itinerary</Text>
      {todays.length === 0 ? <Text style={styles.empty}>Nothing scheduled for day {activeDay}.</Text> : null}
      {todays.map((a) => (
        <View key={a.id} style={styles.activityCard}>
          <View style={styles.activityTop}>
            <Text style={styles.activityTime}>{a.startTime || "--:--"}</Text>
            <Text style={styles.activityTitle}>{a.title}</Text>
          </View>
          <Badge label={a.status} tone={a.status === "completed" ? "mint" : a.status === "skipped" ? "muted" : "accent"} />
          {canEdit ? (
            <View style={styles.activityActions}>
              <MiniBtn label="Done" onPress={() => actions.setActivityStatus(trip.id, a.id, "completed")} />
              <MiniBtn label="Skip" onPress={() => actions.setActivityStatus(trip.id, a.id, "skipped")} />
              <MiniBtn label="Reset" onPress={() => actions.setActivityStatus(trip.id, a.id, "planned")} />
            </View>
          ) : null}
        </View>
      ))}

      {canEdit ? (
        <>
          <Text style={styles.h}>Quick note</Text>
          <View style={styles.composerRow}>
            <TextInput
              style={styles.composerInput}
              value={note}
              onChangeText={setNote}
              placeholder="Log a moment for today..."
              placeholderTextColor={colors.textTertiary}
            />
            <Pressable
              accessibilityRole="button" disabled={!note.trim()}
              style={({ pressed }) => [styles.primaryMini, (pressed || !note.trim()) && styles.pressed]}
              onPress={() => {
                if (!note.trim()) return;
                actions.addTripMedia(trip.id, { day: activeDay, type: "note", caption: note.trim() });
                setNote("");
              }}
            >
              <Text style={styles.primaryMiniText}>Save</Text>
            </Pressable>
          </View>

          <Pressable accessibilityRole="button" style={({ pressed }) => [styles.outlineBtn, pressed && styles.pressed]} onPress={() => setGps(true)}>
            <Text style={styles.outlineBtnText}>Simulate GPS arrival</Text>
          </Pressable>
          {gps && firstPlanned ? (
            <View style={styles.gpsBox}>
              <Text style={styles.body}>You reached {firstPlanned.title}. Mark as visited?</Text>
              <View style={styles.rowWrap}>
                <MiniBtn
                  label="Yes, visited"
                  onPress={() => {
                    actions.setActivityStatus(trip.id, firstPlanned.id, "completed");
                    setGps(false);
                  }}
                />
                <MiniBtn label="Later" tone="muted" onPress={() => setGps(false)} />
              </View>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

/* ============================ Insights ============================ */

function Insights({ trip }: { trip: Trip }) {
  const locations = trip.activities.filter(a => a.day > 0 && a.location)
    .sort((a, b) => a.day - b.day).map(a => a.location);
  const media = trip.media.length;

  return (
    <View style={styles.section}>
      <View style={styles.statGrid}>
        <Stat value={`${trip.activities.length}`} label="Activities" />
        <Stat value={`${locations.length}`} label="Places" />
        <Stat value={`${media}`} label="Media" />
      </View>

      <Text style={styles.h}>Activity locations</Text>
      {locations.length === 0 ? (
        <Text style={styles.empty}>Add locations to activities to see your route.</Text>
      ) : (
        locations.map((loc, i) => (
          <View key={i} style={styles.routeRow}>
            <View style={styles.routeDot}>
              <Text style={styles.routeDotText}>{i + 1}</Text>
            </View>
            <Text style={styles.routeText}>{loc}</Text>
          </View>
        ))
      )}
    </View>
  );
}

/* ============================ helpers & atoms ============================ */

function countdownLabel(trip: Trip, status: ReturnType<typeof tripStatus>): string {
  if (status === "Upcoming" && trip.startDate) {
    const days = daysUntil(trip.startDate);
    return days === 1 ? "Tomorrow" : `In ${days} days`;
  }
  if (status === "Live") return `Day ${currentDay(trip)}`;
  if (status === "Completed") return "Completed";
  return "Flexible dates";
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const palette = ["#D25A4E", "#E0895D", "#FFC24B", "#4FA9FF", "#A855F7", "#2FD6A6"];
function colorFor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = name.charCodeAt(i) + ((h << 5) - h);
  return palette[Math.abs(h) % palette.length];
}

function MiniAvatar({ name }: { name: string }) {
  return (
    <View style={[styles.miniAvatar, { backgroundColor: colorFor(name) }]}>
      <Text style={styles.miniAvatarText}>{initials(name)}</Text>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

function Badge({ label, tone }: { label: string; tone: "accent" | "mint" | "muted" }) {
  const toneStyle =
    tone === "accent"
      ? { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.textPrimary }
      : tone === "mint"
      ? { backgroundColor: colors.accentSoft, borderColor: colors.accentSoft, color: colors.mint }
      : { backgroundColor: colors.surfaceMuted, borderColor: colors.border, color: colors.textSecondary };
  return (
    <View style={[styles.badge, { backgroundColor: toneStyle.backgroundColor, borderColor: toneStyle.borderColor }]}>
      <Text style={[styles.badgeText, { color: toneStyle.color }]}>{label}</Text>
    </View>
  );
}

function Label({ text }: { text: string }) {
  return <Text style={styles.label}>{text}</Text>;
}

function Field({
  testID,
  label,
  value,
  onChange,
  placeholder,
  numeric,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  numeric?: boolean;
  testID?: string;
}) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        testID={testID}
        accessibilityLabel={label}
        style={styles.input}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        keyboardType={numeric ? "numeric" : "default"}
      />
    </View>
  );
}

function Picker<T extends string>({ options, value, onChange }: { options: T[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={styles.rowWrap}>
      {options.map((opt) => {
        const on = opt === value;
        return (
          <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} key={opt} onPress={() => onChange(opt)} style={({ pressed }) => [styles.selectChip, on && styles.selectChipOn, pressed && styles.pressed]}>
            <Text style={[styles.selectChipText, on && styles.selectChipTextOn]}>{opt}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <View style={styles.segmented}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} key={o.key} onPress={() => onChange(o.key)} style={({ pressed }) => [styles.segment, on && styles.segmentOn, pressed && styles.pressed]}>
            <Text style={[styles.segmentText, on && styles.segmentTextOn]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function MiniBtn({ label, onPress, tone, accessibilityLabel, testID }: { testID?: string; accessibilityLabel?: string; label: string; onPress: () => void; tone?: "danger" | "muted" | "primary" }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      testID={testID}
      style={({ pressed }) => [styles.miniBtn, tone === "danger" && styles.miniBtnDanger, tone === "muted" && styles.miniBtnMuted, tone === "primary" && styles.miniBtnPrimary, pressed && styles.pressed]}
    >
      <Text style={[styles.miniBtnText, tone === "primary" && styles.miniBtnPrimaryText, tone === "danger" && { color: colors.danger }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  pressed: { opacity: 0.65 },
  overview: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.sm },
  firstActivity: { backgroundColor: colors.primary, borderColor: colors.primary, borderStyle: "solid", paddingHorizontal: spacing.md },
  firstActivityText: { color: colors.textPrimary },
  navWrap: { gap: spacing.sm },
  catRow: { flexDirection: "row", gap: spacing.xs, backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.xs },
  catRowWrapped: { flexWrap: "wrap" },
  catBtnStacked: { flexDirection: "column", gap: spacing.xs, paddingHorizontal: spacing.xs },
  catBtnWrapped: { flexBasis: "46%" },
  catBtn: {
    minHeight: 48,
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xs,
    borderRadius: radius.sm,
  },
  catBtnActive: { backgroundColor: colors.primary },
  catText: { flexShrink: 1, textAlign: "center", color: colors.textSecondary, fontWeight: "800", fontSize: typography.caption },
  catTextActive: { color: colors.textPrimary },

  subTabRow: { flexDirection: "row", flexWrap: "wrap", columnGap: spacing.xs },
  subTab: {
    minHeight: 48,
    minWidth: 48,
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderBottomWidth: 2,
    borderColor: "transparent",
  },
  subTabActive: { borderColor: colors.mint },
  subTabText: { color: colors.textSecondary, fontWeight: "700", fontSize: typography.caption },
  subTabTextActive: { color: colors.mint },

  section: { gap: spacing.md },
  h: { color: colors.textPrimary, fontSize: typography.h3, fontWeight: "800", marginTop: spacing.xs },
  body: { color: colors.textSecondary, lineHeight: 21, fontSize: typography.body },
  empty: { color: colors.textSecondary, fontSize: typography.body },
  hint: { color: colors.textSecondary, fontSize: typography.caption },
  label: { color: colors.textSecondary, fontSize: typography.caption, fontWeight: "700" },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, alignItems: "center" },

  overviewRoute: { color: colors.textPrimary, fontSize: typography.h3, fontWeight: "700", lineHeight: 24 },
  schedule: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: spacing.sm },
  scheduleDates: { color: colors.textSecondary, fontSize: 14 },
  scheduleStatus: { color: colors.textSecondary, fontWeight: "600", fontSize: 14 },
  liveDot: { height: 7, width: 7, backgroundColor: colors.mint, borderRadius: 4 },
  statGrid: { flexDirection: "row", gap: spacing.sm },
  stat: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: spacing.md,
    alignItems: "center",
    gap: 2,
  },
  statValue: { color: colors.textPrimary, fontSize: typography.h3, fontWeight: "900" },
  statLabel: { color: colors.textTertiary, fontSize: typography.micro, fontWeight: "600" },

  outlineBtn: {
    minHeight: 48,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
    alignItems: "center",
    paddingVertical: spacing.sm + 2,
  },
  outlineBtnText: { color: colors.actionText, fontWeight: "800" },

  composerRow: { flexDirection: "row", gap: spacing.sm, alignItems: "center" },
  composerInput: {
    minHeight: 48,
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    backgroundColor: colors.surface,
    color: colors.textPrimary,
  },
  primaryMini: { minHeight: 48, justifyContent: "center", backgroundColor: colors.primary, borderRadius: radius.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm + 3 },
  primaryMiniText: { color: colors.textPrimary, fontWeight: "800" },
  likeRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  likeGlyph: { color: colors.textSecondary, fontSize: 20 },
  likeText: { color: colors.textSecondary, fontWeight: "700" },
  commentRow: { flexDirection: "row", gap: spacing.sm, alignItems: "flex-start" },
  commentBubble: { flex: 1, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md },
  commentAuthor: { color: colors.actionText, fontWeight: "800", fontSize: typography.caption },
  commentMsg: { color: colors.textPrimary, marginTop: 2, lineHeight: 20 },

  form: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  fieldPair: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  fieldWrap: { flexGrow: 1, flexShrink: 1, minWidth: 108, gap: spacing.xs },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 1,
    backgroundColor: colors.surfaceMuted,
    color: colors.textPrimary,
  },
  primary: { minHeight: 48, justifyContent: "center", backgroundColor: colors.primary, borderRadius: radius.md, alignItems: "center", paddingVertical: spacing.sm + 3, marginTop: spacing.xs },
  primaryText: { color: colors.textPrimary, fontWeight: "800" },

  dayControls: { flexDirection: "row", alignItems: "center" },
  dayToggle: { flex: 1 },
  iconAction: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: radius.sm },
  deleteDay: { borderRadius: 24, borderWidth: 1, borderColor: colors.borderStrong },
  itineraryLock: { flexDirection: "row", alignItems: "center", justifyContent: "flex-end",
    flexWrap: "wrap", gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.sm },
  itineraryLockStatus: { flexDirection: "row", alignItems: "center", gap: spacing.xs, flexGrow: 1, minHeight: 32 },
  itineraryLockLabel: { color: colors.textSecondary, fontSize: typography.caption, flexShrink: 1 },
  dayDropTarget: { borderColor: colors.mint, backgroundColor: colors.primarySoft },

  // Add-activity modal
  kav: { flex: 1 },
  modalOverlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  modalCard: {
    backgroundColor: colors.backgroundAlt,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    maxHeight: "88%",
  },
  activitySheet: { height: "88%" },
  assignSheet: { height: "70%" },
  activityForm: { flex: 1, minHeight: 0 },
  modalHandleZone: { alignItems: "center", paddingTop: spacing.xs, paddingBottom: spacing.sm },
  modalHandle: { width: 44, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong, marginBottom: spacing.sm },
  modalTitle: { color: colors.textPrimary, fontSize: typography.h2, fontWeight: "900" },
  modalSub: { color: colors.textSecondary, fontSize: typography.caption, marginTop: -spacing.xs },
  dropdown: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dropdownText: { flex: 1, color: colors.textPrimary, fontSize: typography.body, fontWeight: "600" },
  dropdownMenu: {
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: "hidden",
    marginTop: -spacing.xs,
  },
  dropdownItem: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 3,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  dropdownItemOn: { backgroundColor: colors.primarySoft },
  dropdownItemText: { flex: 1, color: colors.textSecondary, fontSize: typography.body, fontWeight: "600" },
  dropdownItemTextOn: { color: colors.textPrimary, fontWeight: "800" },
  dayRow: { gap: spacing.sm, paddingVertical: 2 },
  dayChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  dayChipOn: { backgroundColor: colors.accentSoft, borderColor: colors.accent },
  dayChipText: { color: colors.textSecondary, fontWeight: "700", fontSize: typography.caption },
  dayChipTextOn: { color: colors.accent },
  locBtn: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  locBtnText: { flex: 1, color: colors.textPrimary, fontSize: typography.body, fontWeight: "600" },
  locBtnPlaceholder: { color: colors.textTertiary, fontWeight: "400" },
  dayBlock: { gap: spacing.sm, padding: spacing.sm, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border },
  dayBlockToday: {
    backgroundColor: colors.primarySoft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primary,
    padding: spacing.sm,
  },
  bucketBlock: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accent,
    padding: spacing.sm,
  },
  dayHeader: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 2 },
  dayHeaderLeft: { flex: 1, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm },
  dayCount: { color: colors.textSecondary, fontSize: typography.caption, fontWeight: "600" },
  dayEmpty: { color: colors.textSecondary, fontSize: typography.caption, paddingVertical: spacing.xs },
  dayAddBtn: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    alignSelf: "flex-start",
    paddingVertical: 6,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    borderStyle: "dashed",
    backgroundColor: colors.surface,
  },
  dayAddText: { color: colors.actionText, fontWeight: "700", fontSize: typography.caption },
  assignRow: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  assignRowOn: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  assignText: { flex: 1, color: colors.textSecondary, fontWeight: "700", fontSize: typography.body },
  assignTextOn: { color: colors.textPrimary, fontWeight: "800" },
  todayBadge: { backgroundColor: colors.primary, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  todayBadgeText: { color: colors.textPrimary, fontSize: typography.micro, fontWeight: "800" },
  dayTitle: { color: colors.textPrimary, fontWeight: "800", fontSize: typography.h3 },
  dayDateText: { color: colors.accent, fontWeight: "700", fontSize: typography.caption },
  activityCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: spacing.sm,
  },
  activitySummary: { flex: 1, flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 48 },
  itemTitle: { color: colors.textPrimary, fontSize: typography.body, fontWeight: "700" },
  activityTop: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, alignItems: "center" },
  activityTime: { color: colors.accent, fontWeight: "800", fontSize: typography.caption, fontVariant: ["tabular-nums"] },
  activityTitle: { color: colors.textPrimary, fontWeight: "800", fontSize: typography.h3, flexGrow: 1, flexShrink: 1, flexBasis: 112 },
  activityMeta: { color: colors.textSecondary, fontSize: typography.caption },
  activityNotes: { color: colors.textSecondary, fontSize: typography.caption, lineHeight: 18 },
  activityDetail: { color: colors.textSecondary, fontSize: typography.caption, lineHeight: 18 },
  activityDetailLabel: { color: colors.textTertiary, fontWeight: "700" },
  activityActions: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.borderStrong, paddingTop: spacing.sm, flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, marginTop: spacing.xs },

  badge: { maxWidth: "100%", borderRadius: radius.pill, paddingHorizontal: spacing.sm + 2, paddingVertical: 3, borderWidth: 1 },
  badgeText: { fontSize: typography.caption, fontWeight: "600" },

  miniBtn: { minHeight: 48, minWidth: 48, alignItems: "center", justifyContent: "center", backgroundColor: colors.surfaceMuted, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: 6, borderWidth: 1, borderColor: colors.border },
  miniBtnDanger: { backgroundColor: "transparent", borderColor: "transparent" },
  miniBtnMuted: { opacity: 0.8 },
  miniBtnPrimary: { backgroundColor: colors.accent, borderColor: colors.accent },
  miniBtnPrimaryText: { color: colors.background },
  miniBtnText: { color: colors.textSecondary, fontWeight: "800", fontSize: typography.caption },

  miniAvatar: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  miniAvatarText: { color: colors.textPrimary, fontWeight: "800", fontSize: typography.caption },

  memberRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: spacing.sm },
  memberName: { color: colors.textPrimary, fontWeight: "700" },
  memberMeta: { color: colors.textTertiary, fontSize: typography.micro },

  segmented: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs, backgroundColor: colors.surfaceMuted, borderRadius: radius.md, padding: 3 },
  segment: { minHeight: 48, justifyContent: "center", flexGrow: 1, paddingHorizontal: spacing.xs, alignItems: "center", paddingVertical: spacing.sm, borderRadius: radius.sm },
  segmentOn: { backgroundColor: colors.primary },
  segmentText: { color: colors.textSecondary, fontWeight: "700", fontSize: typography.caption },
  segmentTextOn: { color: colors.textPrimary },

  selectChip: { minHeight: 48, justifyContent: "center", maxWidth: "100%", borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: 6, backgroundColor: colors.surfaceMuted, borderWidth: 1, borderColor: colors.border },
  selectChipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  selectChipText: { color: colors.textSecondary, fontWeight: "700", fontSize: typography.caption },
  selectChipTextOn: { color: colors.textPrimary },

  linkBox: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: spacing.xs },
  linkText: { color: colors.accent, fontWeight: "800" },




  mediaBtn: { minHeight: 48, justifyContent: "center", backgroundColor: colors.primarySoft, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderWidth: 1, borderColor: colors.primary },
  mediaBtnText: { color: colors.actionText, fontWeight: "800", fontSize: typography.caption },
  mediaGrid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  mediaCard: { width: "31%", gap: 4 },
  noteCard: { width: "100%", minHeight: 48, paddingRight: 48, paddingVertical: spacing.sm },
  mediaThumb: { width: "100%", height: 90, borderRadius: radius.sm, backgroundColor: colors.surfaceMuted },
  mediaPlaceholder: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: colors.border },
  mediaCaption: { color: colors.textSecondary, fontSize: typography.body },
  mediaDelete: { position: "absolute", top: 0, right: 0, width: 48, height: 48, alignItems: "center", justifyContent: "center" },
  mediaDeleteText: { color: colors.textPrimary, fontSize: 14, fontWeight: "800", backgroundColor: colors.background, padding: spacing.xs, borderRadius: radius.sm, overflow: "hidden" },

  gpsBox: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: spacing.sm },

  routeRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  routeDot: { width: 26, height: 26, borderRadius: 13, backgroundColor: colors.primary, alignItems: "center", justifyContent: "center" },
  routeDotText: { color: colors.textPrimary, fontWeight: "800", fontSize: typography.micro },
  routeText: { color: colors.textPrimary, fontWeight: "600" },
});
