/**
 * The native map (MapLibre, ADR-0003): the board's own style recoloured like the web (Atlas), the airmail arcs as a
 * line layer, and each stop as a pin you can tap. Until that style is here, and when it cannot be had, the same pins
 * and arcs sit on the outlines of the countries, which ship with the app. The web preview has no native map: `map-view.web.tsx` shows the list instead.
 *
 * The camera is moved by hand, through `handle`: with the padding of what covers the map, so the route stays in view.
 */
import { PALETTES, restyleSpec } from '@globetrot/client-core';
import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  Marker,
  type CameraRef,
  type CameraStop,
  type MapRef,
} from '@maplibre/maplibre-react-native';
import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { Pressable, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useTranslations } from 'use-intl';
import countries from '../../../assets/countries.json';
import { useLocale } from '../../lib/i18n';
import { frameOf, routeLines, type Stop } from '../../lib/route';
import { THEMES, useTheme } from '../../lib/theme';
import { Button } from '../button';
import { Icon } from '../icon';
import { Text } from '../text';
import type { MapHandle, MapPadding } from './map-handle';

const key = (Constants.expoConfig?.extra as { geoapifyKey?: string } | undefined)?.geoapifyKey;
const STYLE_URL = key
  ? `https://maps.geoapify.com/v1/styles/osm-bright/style.json?apiKey=${key}`
  : null;

export const mapAvailable = true;

/** Sea, land and borders from the app itself: nothing to download, so it is there at once and without a connection. */
const NIGHT = { ...PALETTES.slate, land: '#3A4A61', stateBorder: '#64748B' };
const calmStyle = ({ sea, land, stateBorder }: (typeof PALETTES)['atlas' | 'slate']) => ({
  version: 8 as const,
  sources: { land: { type: 'geojson' as const, data: countries as unknown as GeoJSON.GeoJSON } },
  layers: [
    { id: 'sea', type: 'background' as const, paint: { 'background-color': sea } },
    { id: 'land', type: 'fill' as const, source: 'land', paint: { 'fill-color': land } },
    {
      id: 'borders',
      type: 'line' as const,
      source: 'land',
      paint: { 'line-color': stateBorder, 'line-width': 1 },
    },
  ],
});

export function MapView({
  stops,
  selected,
  onSelect,
  padding,
  chromeTop,
  handle,
}: {
  stops: readonly Stop[];
  selected: string | null;
  onSelect: (key: string) => void;
  /** What covers the map when it opens. Later moves bring their own. */
  padding: MapPadding;
  /** Where the header ends: the credits, the compass and the note go below it. */
  chromeTop: number;
  handle: Ref<MapHandle>;
}) {
  const theme = useTheme();
  const t = useTranslations('mobile');
  const { locale } = useLocale();
  const reduced = useReducedMotion();
  const camera = useRef<CameraRef>(null);
  const map = useRef<MapRef>(null);
  const ready = useRef(false);
  const zoom = useRef(1);
  const [refused, setRefused] = useState(false);
  const [drawn, setDrawn] = useState(false);
  // Never hide a map for want of an event.
  useEffect(() => {
    const timer = setTimeout(() => setDrawn(true), 8000);
    return () => clearTimeout(timer);
  }, []);
  const style = useQuery({
    queryKey: ['map-style', locale],
    enabled: Boolean(STYLE_URL),
    staleTime: Infinity,
    queryFn: async () => {
      const response = await fetch(STYLE_URL!);
      if (!response.ok) throw new Error('map-style');
      return restyleSpec((await response.json()) as { layers: never[] }, 'atlas', locale);
    },
  });
  const detailed = !refused && style.data !== undefined;
  const palette = theme.dark ? NIGHT : PALETTES.atlas;
  const sea = palette.sea;
  const mapStyle = useMemo(
    () => (detailed ? style.data : calmStyle(palette)) as ReturnType<typeof calmStyle>,
    [detailed, palette, style.data],
  );
  const lines = useMemo(() => routeLines(stops), [stops]);
  // The detailed map is light in both themes, so its lines always use the day's ink.
  const line = detailed || !theme.dark ? THEMES.day.color.airmailDeep : theme.color.airmail;
  const casing = detailed || !theme.dark ? '#FFFFFF' : sea;
  const [initialViewState] = useState(() => ({ ...frameOf(stops), padding }));

  useImperativeHandle(handle, () => {
    const move = (stop: CameraStop) => {
      // Before the map is ready there is no camera to move; it opens on the route anyway.
      try {
        void camera.current?.setStop(stop).catch(() => undefined);
      } catch {
        // The native view is not there yet.
      }
    };
    const motion = reduced
      ? ({ duration: 0 } as const)
      : ({ duration: 600, easing: 'ease' } as const);
    return {
      fit: (route, around) => move({ ...frameOf(route), padding: around, ...motion }),
      focus: (stop, around) =>
        move({
          center: [stop.longitude, stop.latitude],
          zoom: Math.max(zoom.current, 5),
          padding: around,
          ...motion,
        }),
      coordinateAt: async (x, y) => {
        if (!ready.current || !map.current) return null;
        const [longitude, latitude] = await map.current.unproject([x, y]);
        // The world repeats sideways: a second copy of Tokyo is still Tokyo.
        return { latitude, longitude: longitude - 360 * Math.floor((longitude + 180) / 360) };
      },
    };
  }, [reduced]);

  return (
    <View style={{ flex: 1, backgroundColor: sea }}>
      <Map
        ref={map}
        style={{ flex: 1 }}
        mapStyle={mapStyle}
        attribution={detailed}
        attributionPosition={{ top: chromeTop, left: 12 }}
        compassPosition={{ top: chromeTop, right: 12 }}
        logo={false}
        touchPitch={false}
        onDidFinishLoadingStyle={() => {
          ready.current = true;
        }}
        onDidFailLoadingMap={() => setRefused(true)}
        onDidFinishRenderingMap={() => setDrawn(true)}
        onDidFinishRenderingMapFully={() => setDrawn(true)}
        onRegionDidChange={(event) => {
          if (typeof event.nativeEvent.zoom === 'number') zoom.current = event.nativeEvent.zoom;
        }}
      >
        <Camera ref={camera} initialViewState={initialViewState} />
        <GeoJSONSource id="gt-route" data={lines}>
          <Layer
            id="gt-route-casing"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color': casing,
              'line-width': 7,
              'line-opacity': 0.85,
            }}
          />
          <Layer
            id="gt-route-line"
            type="line"
            afterId="gt-route-casing"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{ 'line-color': line, 'line-width': 3.5 }}
          />
          {/* The airmail gaps sit on a whole line: a phone that cannot draw dashes still shows the route. */}
          <Layer
            id="gt-route-gaps"
            type="line"
            afterId="gt-route-line"
            paint={{ 'line-color': casing, 'line-width': 3.5, 'line-dasharray': [1.2, 2.4] }}
          />
        </GeoJSONSource>
        {stops.map((stop, index) => (
          <Marker
            key={stop.placeKey}
            id={stop.placeKey}
            lngLat={[stop.longitude, stop.latitude]}
            style={{ zIndex: selected === stop.placeKey ? 2 : 1 }}
            onPress={() => onSelect(stop.placeKey)}
          >
            <Pin
              label={`${index + 1}. ${stop.name}${stop.visited ? `, ${t('board.visited')}` : ''}`}
              number={index + 1}
              visited={stop.visited}
              selected={selected === stop.placeKey}
              onPress={() => onSelect(stop.placeKey)}
            />
          </Marker>
        ))}
      </Map>
      {/* The native view is a pale blank until its first drawing: at night it would flash. */}
      {drawn ? null : (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', inset: 0, backgroundColor: sea }}
        />
      )}
      {!detailed && !style.isLoading ? (
        <View
          accessibilityLiveRegion="polite"
          style={{
            position: 'absolute',
            top: chromeTop,
            left: 12,
            right: 12,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            paddingLeft: 14,
            paddingRight: STYLE_URL ? 4 : 14,
            borderRadius: 14,
            backgroundColor: theme.color.card,
          }}
        >
          <Text variant="label" style={{ flex: 1, paddingVertical: 10 }}>
            {t('board.mapCalm')}
          </Text>
          {STYLE_URL ? (
            <Button
              label={t('common.retry')}
              variant="ghost"
              onPress={() => {
                setRefused(false);
                void style.refetch();
              }}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** A stop on the map: coral, green with a tick once visited, near-black and larger when chosen. 48 dp to tap. */
function Pin({
  number,
  label,
  visited,
  selected,
  onPress,
}: {
  number: number;
  label: string;
  visited: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const [fill, ink] = selected
    ? ([theme.color.primary, theme.color.onPrimary] as const)
    : visited
      ? ([theme.color.savings, theme.color.onSavings] as const)
      : ([theme.color.cta, theme.color.onCta] as const);
  const size = selected ? 42 : 34;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      style={{ minWidth: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
    >
      <View
        style={{
          minWidth: size,
          height: size,
          borderRadius: size / 2,
          paddingHorizontal: 6,
          flexDirection: 'row',
          gap: 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: fill,
          borderWidth: 2.5,
          borderColor: theme.color.card,
        }}
      >
        {visited ? <Icon name="check" size={14} strokeWidth={3} color={ink} /> : null}
        {/* The pin does not grow with the text: the list has the same number at any size. */}
        <Text variant="label" allowFontScaling={false} style={{ color: ink }}>
          {number}
        </Text>
      </View>
    </Pressable>
  );
}
