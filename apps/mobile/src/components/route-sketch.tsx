/**
 * A small drawing of a route (numbered stops joined by airmail arcs) for a trip that is read, not edited: no map
 * engine and no tiles, so it opens at once on a slow connection. The numbered list beside it names every stop.
 */
import { toMercator } from '@globetrot/client-core';
import { Circle, Path, Svg, Text as SvgText } from 'react-native-svg';
import { View } from 'react-native';
import { useTheme } from '../lib/theme';

const WIDTH = 328;
const HEIGHT = 168;
const MARGIN = 32;

export interface SketchStop {
  readonly latitude: number;
  readonly longitude: number;
}

/** The stops as points in the box, as large as they fit; a single place sits in the middle. */
export function sketchPoints(stops: readonly SketchStop[]): { x: number; y: number }[] {
  const at = stops.map((stop) => toMercator(stop.longitude, stop.latitude));
  if (at.length === 0) return [];
  const xs = at.map(([x]) => x);
  const ys = at.map(([, y]) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  const [spanX, spanY] = [Math.max(...xs) - left, Math.max(...ys) - top];
  // 1e-6 of the world is about 40 m: closer than that is one place, and must not divide by zero.
  const scale = Math.min(
    (WIDTH - 2 * MARGIN) / Math.max(spanX, 1e-6),
    (HEIGHT - 2 * MARGIN) / Math.max(spanY, 1e-6),
  );
  return at.map(([x, y]) => ({
    x: Math.round((x - left) * scale + (WIDTH - spanX * scale) / 2),
    y: Math.round((y - top) * scale + (HEIGHT - spanY * scale) / 2),
  }));
}

export function RouteSketch({ stops, label }: { stops: readonly SketchStop[]; label: string }) {
  const theme = useTheme();
  const points = sketchPoints(stops);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{
        aspectRatio: WIDTH / HEIGHT,
        borderRadius: 16,
        overflow: 'hidden',
        backgroundColor: theme.color.sea,
      }}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${WIDTH} ${HEIGHT}`}>
        {points.slice(1).map((to, i) => {
          const from = points[i]!;
          const lift = Math.max(12, Math.hypot(to.x - from.x, to.y - from.y) * 0.18);
          const midX = (from.x + to.x) / 2;
          const midY = Math.max(6, (from.y + to.y) / 2 - lift);
          return (
            <Path
              key={i}
              d={`M${from.x} ${from.y} Q${midX} ${midY} ${to.x} ${to.y}`}
              stroke={theme.color.airmailDeep}
              strokeWidth={2.5}
              strokeDasharray="7 5"
              strokeLinecap="round"
              fill="none"
            />
          );
        })}
        {points.map((point, i) => (
          <Circle
            key={i}
            cx={point.x}
            cy={point.y}
            r={12}
            fill={theme.color.primary}
            stroke={theme.color.card}
            strokeWidth={2}
          />
        ))}
        {points.map((point, i) => (
          <SvgText
            key={i}
            x={point.x}
            y={point.y + 4}
            textAnchor="middle"
            fontFamily={theme.font.bodySemi}
            fontSize={12}
            fill={theme.color.onPrimary}
          >
            {i + 1}
          </SvgText>
        ))}
      </Svg>
    </View>
  );
}
