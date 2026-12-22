import { useRef, useState } from "react";
import { Platform, RefreshControl, type ScrollViewProps } from "react-native";
import { colors } from "../theme/tokens";

type RefreshProps = Pick<ScrollViewProps, "refreshControl" | "onScroll" | "onTouchStart" | "onTouchEnd" | "onTouchCancel">;

export function usePullRefresh(onRefresh?: () => Promise<void>, externallyRefreshing = false) {
  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);
  const offset = useRef(0);
  const origin = useRef<{ x: number; y: number } | undefined>(undefined);
  async function refresh() {
    if (!onRefresh || busy.current || externallyRefreshing) return;
    busy.current = true;
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      busy.current = false;
      setRefreshing(false);
    }
  }

  let scrollProps: RefreshProps = {};
  if (onRefresh && Platform.OS === "web") {
    scrollProps = {
      onScroll: event => { offset.current = event.nativeEvent.contentOffset.y; },
      onTouchStart: ({ nativeEvent }) => {
        const [touch] = nativeEvent.touches;
        origin.current = offset.current <= 0 && nativeEvent.touches.length === 1 && touch
          ? { x: touch.pageX, y: touch.pageY } : undefined;
      },
      onTouchCancel: () => { origin.current = undefined; },
      onTouchEnd: ({ nativeEvent }) => {
        const start = origin.current;
        origin.current = undefined;
        const [touch] = nativeEvent.changedTouches;
        if (!start || !touch || offset.current > 0) return;
        const down = touch.pageY - start.y;
        if (down >= 64 && down > Math.abs(touch.pageX - start.x)) void refresh();
      },
    };
  } else if (onRefresh) {
    scrollProps = { refreshControl: <RefreshControl refreshing={refreshing || externallyRefreshing}
      onRefresh={refresh} tintColor={colors.textSecondary} /> };
  }
  return { refresh, refreshing: refreshing || externallyRefreshing, scrollProps };
}
