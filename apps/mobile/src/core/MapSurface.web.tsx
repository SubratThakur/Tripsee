import React, { createContext, useContext, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import type { LatLng, Region } from "react-native-maps";
import { colors } from "../theme/tokens";

export const PROVIDER_DEFAULT = undefined;
export type { Region };

type PinHandler = (event: { nativeEvent: { coordinate: LatLng } }) => void;
type MapProps = React.PropsWithChildren<{
  initialRegion: Region;
  testID?: string;
  onMapReady?: () => void;
  onPress?: PinHandler;
  onLongPress?: PinHandler;
}>;

const MapContext = createContext<Leaflet.Map | null>(null);
const tileUrl = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const maxLatitude = 85.05112878;

function pinEvent(handler: PinHandler | undefined, point: Leaflet.LatLng) {
  handler?.({ nativeEvent: { coordinate: { latitude: point.lat, longitude: point.wrap().lng } } });
}

function mapPoint(point: LatLng, longitude: number): Leaflet.LatLngTuple {
  return [point.latitude, longitude + Leaflet.Util.wrapNum(point.longitude - longitude, [-180, 180])];
}

export default class MapSurface extends React.Component<MapProps, { map: Leaflet.Map | null; tilesUnavailable: boolean }> {
  state = { map: null as Leaflet.Map | null, tilesUnavailable: false };
  private container = React.createRef<HTMLDivElement>();
  private map: Leaflet.Map | null = null;
  private resize?: ResizeObserver;

  componentDidMount() {
    const container = this.container.current;
    if (!container) return;
    const map = Leaflet.map(container, {
      attributionControl: false,
      scrollWheelZoom: false,
      touchZoom: true,
      maxZoom: 19,
    });
    this.map = map;
    const attribution = Leaflet.control.attribution({ prefix: false }).addTo(map);
    attribution.addAttribution('© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>');
    const tiles = Leaflet.tileLayer(tileUrl, { maxZoom: 19 });
    let tileLoaded = false;
    let tileFailed = false;
    tiles.on({
      loading: () => { tileLoaded = false; tileFailed = false; },
      tileload: () => { tileLoaded = true; },
      tileerror: () => { tileFailed = true; },
      load: () => this.setState({ tilesUnavailable: tileFailed && !tileLoaded }),
    }).addTo(map);
    map.on("click", (event: Leaflet.LeafletMouseEvent) => pinEvent(this.props.onPress, event.latlng));
    map.on("contextmenu", (event: Leaflet.LeafletMouseEvent) => pinEvent(this.props.onLongPress, event.latlng));
    this.animateToRegion(this.props.initialRegion, 0);
    this.resize = new ResizeObserver(() => map.invalidateSize({ pan: false, debounceMoveend: true }));
    this.resize.observe(container);
    this.setState({ map }, this.props.onMapReady);
  }

  componentWillUnmount() {
    this.resize?.disconnect();
    this.map?.remove();
    this.map = null;
  }

  animateToRegion(region: Region, duration = 0) {
    const lat = Math.max(-maxLatitude, Math.min(maxLatitude, region.latitude));
    const half = region.latitudeDelta / 2;
    this.map?.fitBounds([
      [Math.max(-maxLatitude, lat - half), region.longitude - region.longitudeDelta / 2],
      [Math.min(maxLatitude, lat + half), region.longitude + region.longitudeDelta / 2],
    ], { animate: duration > 0, duration: duration / 1000 });
  }

  fitToCoordinates(points: LatLng[], options?: {
    edgePadding?: { top: number; right: number; bottom: number; left: number };
    animated?: boolean;
  }) {
    if (!points.length || !this.map) return;
    const bounds = Leaflet.latLngBounds(points.map(point => mapPoint(point, points[0].longitude)));
    const padding = options?.edgePadding;
    this.map.fitBounds(bounds, {
      animate: options?.animated ?? false,
      maxZoom: 15,
      paddingTopLeft: padding && [padding.left, padding.top],
      paddingBottomRight: padding && [padding.right, padding.bottom],
    });
  }

  render() {
    return <div style={{ position: "absolute", inset: 0, isolation: "isolate", background: colors.surfaceMuted }}>
      <div ref={this.container} data-testid={this.props.testID} role="region" aria-label="Interactive map"
        style={{ position: "absolute", inset: 0, background: colors.surfaceMuted, touchAction: "none" }} />
      <MapContext.Provider value={this.state.map}>{this.props.children}</MapContext.Provider>
      {this.state.tilesUnavailable && <span role="status" style={{
        position: "absolute", bottom: 22, left: 8, zIndex: 1000, padding: "3px 6px", borderRadius: 4,
        pointerEvents: "none", background: colors.background, color: colors.textSecondary, fontSize: 12,
      }}>Map background unavailable</span>}
    </div>;
  }
}

export function Marker({ coordinate, title, accessibilityLabel, children, testID, draggable, onDragEnd, zIndex }: React.PropsWithChildren<{
  coordinate: LatLng;
  title?: string;
  accessibilityLabel?: string;
  testID?: string;
  draggable?: boolean;
  onDragEnd?: PinHandler;
  zIndex?: number;
}>) {
  const map = useContext(MapContext);
  const [host, setHost] = useState<HTMLDivElement>();
  const { latitude, longitude } = coordinate;
  const onDrag = useRef(onDragEnd);
  onDrag.current = onDragEnd;
  useEffect(() => {
    if (!map) return;
    const element = document.createElement("div");
    const icon = Leaflet.divIcon({ html: element, className: "", iconSize: [0, 0] });
    const marker = Leaflet.marker(mapPoint({ latitude, longitude }, map.getCenter().lng), {
      icon, title, keyboard: false, draggable, zIndexOffset: zIndex ? 1000 + zIndex : 0,
    }).on("dragend", () => pinEvent(onDrag.current, marker.getLatLng())).addTo(map);
    setHost(element);
    return () => { marker.remove(); };
  }, [map, latitude, longitude, title, draggable, zIndex]);
  if (!map || !host) return null;
  return createPortal(<div data-testid={testID} aria-label={accessibilityLabel ?? title}
    style={{ position: "absolute", width: "max-content", transform: "translate(-50%, -50%)" }}>
    {children ?? <span aria-hidden="true" style={{ display: "block", width: 24, height: 24,
      borderRadius: "50%", background: colors.mint, border: `2px solid ${colors.background}` }} />}
  </div>, host);
}

export function Polyline({ coordinates, strokeColor, strokeWidth, lineDashPattern }: {
  coordinates: LatLng[];
  strokeColor?: string;
  strokeWidth?: number;
  lineDashPattern?: number[];
}) {
  const map = useContext(MapContext);
  const dashArray = lineDashPattern?.join(" ");
  useEffect(() => {
    if (!map) return;
    const line = Leaflet.polyline(coordinates.map(point => mapPoint(point, map.getCenter().lng)), {
      color: strokeColor, opacity: 1, weight: strokeWidth, dashArray, interactive: false,
    }).addTo(map);
    return () => { line.remove(); };
  }, [map, coordinates, strokeColor, strokeWidth, dashArray]);
  return null;
}
