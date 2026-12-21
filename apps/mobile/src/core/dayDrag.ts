import { useEffect, useRef, useState } from "react";
import { Animated, PanResponder, ScrollView, View } from "react-native";

type Drag = {
  from: number;
  pointer: number;
  origin: number;
  offset: number;
  frame?: number;
  viewport?: { top: number; bottom: number };
};

export function useDayDrag(onDrop: (from: number, to: number) => void) {
  const scroll = useRef<ScrollView>(null);
  const viewport = useRef<View>(null);
  const positions = useRef(new Map<number, number>());
  const offset = useRef(0);
  const maxOffset = useRef(0);
  const contentHeight = useRef(0);
  const viewportHeight = useRef(0);
  const drag = useRef<Drag | null>(null);
  const translation = useRef(new Animated.Value(0)).current;
  const [source, setSource] = useState<number>();
  const [target, setTarget] = useState<number>();

  function setViewportHeight(height: number) {
    viewportHeight.current = height;
    maxOffset.current = Math.max(0, contentHeight.current - height);
  }
  function setContentHeight(height: number) {
    contentHeight.current = height;
    maxOffset.current = Math.max(0, height - viewportHeight.current);
  }
  function update(state: Drag) {
    const delta = state.pointer - state.origin + offset.current - state.offset;
    translation.setValue(delta);
    const start = positions.current.get(state.from);
    if (start === undefined) return state.from;
    const y = start + delta;
    let closest = state.from;
    let distance = Math.abs(delta);
    for (const [day, top] of positions.current) {
      const next = Math.abs(top - y);
      if (next < distance) {
        distance = next;
        closest = day;
      }
    }
    return closest;
  }
  function start(from: number, pageY: number) {
    const state: Drag = { from, pointer: pageY, origin: pageY, offset: offset.current };
    drag.current = state;
    setSource(from);
    setTarget(from);
    viewport.current?.measureInWindow((_, top, width, height) => {
      if (drag.current === state && width > 0) state.viewport = { top, bottom: top + height };
    });
    function follow() {
      if (drag.current !== state) return;
      if (state.viewport && Math.abs(state.pointer - state.origin) > 8) {
        const { top, bottom } = state.viewport;
        const edge = 60;
        const speed = Math.min(14, Math.max(0, (state.pointer - bottom + edge) / 4))
          - Math.min(14, Math.max(0, (top + edge - state.pointer) / 4));
        const next = Math.max(0, Math.min(maxOffset.current, offset.current + speed));
        if (next !== offset.current) {
          offset.current = next;
          scroll.current?.scrollTo({ y: next, animated: false });
          setTarget(update(state));
        }
      }
      state.frame = requestAnimationFrame(follow);
    }
    state.frame = requestAnimationFrame(follow);
  }
  function move(pageY: number) {
    if (!drag.current) return;
    drag.current.pointer = pageY;
    setTarget(update(drag.current));
  }
  function finish(commit: boolean) {
    const state = drag.current;
    if (!state) return;
    const to = update(state);
    if (state.frame !== undefined) cancelAnimationFrame(state.frame);
    drag.current = null;
    translation.setValue(0);
    setSource(undefined);
    setTarget(undefined);
    if (commit && state.from !== to) onDrop(state.from, to);
  }
  useEffect(() => () => {
    if (drag.current?.frame !== undefined) cancelAnimationFrame(drag.current.frame);
  }, []);

  return { start, move, finish, source, target, translation, scroll, viewport, positions, offset, setViewportHeight, setContentHeight };
}

export function useDayDragHandle(day: number, drag: ReturnType<typeof useDayDrag>) {
  const latest = useRef({ day, drag });
  latest.current = { day, drag };
  const responder = useRef<ReturnType<typeof PanResponder.create> | null>(null);
  if (!responder.current) {
    responder.current = PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderGrant: (_, gesture) => latest.current.drag.start(latest.current.day, gesture.y0),
      onPanResponderMove: (_, gesture) => latest.current.drag.move(gesture.moveY),
      onPanResponderRelease: () => latest.current.drag.finish(true),
      onPanResponderTerminate: () => latest.current.drag.finish(false),
      onPanResponderTerminationRequest: () => false,
    });
  }
  return responder.current.panHandlers;
}
