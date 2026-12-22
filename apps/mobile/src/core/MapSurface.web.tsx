import React, { createContext, useContext } from "react";
import type { LatLng, Region } from "react-native-maps";
import { colors } from "../theme/tokens";

export const PROVIDER_DEFAULT = undefined;
export type { Region };

type MapProps = React.PropsWithChildren<{
  initialRegion: Region;
  testID?: string;
  onMapReady?: () => void;
}>;

const Viewport = createContext<Region | undefined>(undefined);
const wrap = (longitude: number) => ((longitude + 180) % 360 + 360) % 360 - 180;

function position(point: LatLng, region: Region) {
  const x = 50 + 100 * wrap(point.longitude - region.longitude) / region.longitudeDelta;
  const y = 50 - 100 * (point.latitude - region.latitude) / region.latitudeDelta;
  return { x, y };
}

export default class MapSurface extends React.Component<MapProps, { region: Region }> {
  state = { region: this.props.initialRegion };

  componentDidMount() { this.props.onMapReady?.(); }

  animateToRegion(region: Region) { this.setState({ region }); }

  fitToCoordinates(points: LatLng[]) {
    if (!points.length) return;
    const south = Math.min(...points.map(point => point.latitude));
    const north = Math.max(...points.map(point => point.latitude));
    const west = Math.min(...points.map(point => point.longitude));
    const east = Math.max(...points.map(point => point.longitude));
    this.animateToRegion({
      latitude: (north + south) / 2,
      longitude: (east + west) / 2,
      latitudeDelta: Math.max(0.05, (north - south) * 1.5),
      longitudeDelta: Math.max(0.05, (east - west) * 1.5),
    });
  }

  render() {
    const { region } = this.state;
    return <Viewport.Provider value={region}>
      <div data-testid={this.props.testID} aria-label="Route preview"
        style={{ position: "absolute", inset: 0, overflow: "hidden",
          backgroundColor: colors.surfaceMuted,
          backgroundImage: "linear-gradient(#ffffff16 1px, transparent 1px), linear-gradient(90deg, #ffffff16 1px, transparent 1px)",
          backgroundSize: "32px 32px" }}>
        {this.props.children}
        <span style={{ position: "absolute", bottom: 8, left: 10, padding: "3px 6px", borderRadius: 4,
          pointerEvents: "none", background: colors.background, color: colors.textSecondary, fontSize: 12 }}>
          Route preview
        </span>
      </div>
    </Viewport.Provider>;
  }
}

export function Marker({ coordinate, title, children, testID }: React.PropsWithChildren<{
  coordinate: LatLng;
  title?: string;
  testID?: string;
}>) {
  const region = useContext(Viewport);
  if (!region) return null;
  const { x, y } = position(coordinate, region);
  return <div data-testid={testID} title={title} aria-label={title}
    style={{ position: "absolute", left: `${x}%`, top: `${y}%`, transform: "translate(-50%, -50%)", pointerEvents: "none" }}>
    {children ?? <span aria-hidden="true" style={{ display: "block", width: 18, height: 18,
      borderRadius: "50%", background: colors.mint, border: `2px solid ${colors.background}` }} />}
  </div>;
}

export function Polyline({ coordinates, strokeColor, strokeWidth, lineDashPattern }: {
  coordinates: LatLng[];
  strokeColor?: string;
  strokeWidth?: number;
  lineDashPattern?: number[];
}) {
  const region = useContext(Viewport);
  if (!region) return null;
  const points = coordinates.map(point => {
    const { x, y } = position(point, region);
    return `${x},${y}`;
  }).join(" ");
  return <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none"
    style={{ position: "absolute", width: "100%", height: "100%", pointerEvents: "none" }}>
    <polyline points={points} fill="none" stroke={strokeColor} strokeWidth={strokeWidth}
      strokeDasharray={lineDashPattern?.join(" ")} vectorEffect="non-scaling-stroke" />
  </svg>;
}
