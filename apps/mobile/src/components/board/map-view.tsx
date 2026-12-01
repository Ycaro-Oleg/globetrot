/**
 * The native map (MapLibre, ADR-0003): the board's own style recoloured like the web (Atlas), the airmail arcs as a
 * line layer, and each stop as a pin you can tap. In pin mode a crosshair marks the centre. The web preview has no
 * native map: `map-view.web.tsx` shows the list instead.
 */
import { restyleSpec } from '@globetrot/client-core';
import { Camera, GeoJSONSource, Layer, Map, Marker } from '@maplibre/maplibre-react-native';
import { useQuery } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { useLocale } from '../../lib/i18n';
import { boundsOf, routeLines, type Stop } from '../../lib/route';
import { useTheme } from '../../lib/theme';
import { Text } from '../text';

const key = (Constants.expoConfig?.extra as { geoapifyKey?: string } | undefined)?.geoapifyKey;
const STYLE_URL = key
  ? `https://maps.geoapify.com/v1/styles/osm-bright/style.json?apiKey=${key}`
  : null;

export const mapAvailable = true;

export function MapView({
  stops,
  selected,
  onSelect,
  onCenter,
  pinMode,
}: {
  stops: readonly Stop[];
  selected: number | null;
  onSelect: (index: number) => void;
  onCenter: (center: { latitude: number; longitude: number }) => void;
  pinMode: boolean;
}) {
  const theme = useTheme();
  const { locale } = useLocale();
  const style = useQuery({
    queryKey: ['map-style', locale],
    enabled: Boolean(STYLE_URL),
    staleTime: Infinity,
    queryFn: async () =>
      restyleSpec((await (await fetch(STYLE_URL!)).json()) as { layers: never[] }, 'atlas', locale),
  });
  const lines = useMemo(() => routeLines(stops), [stops]);
  const bounds = boundsOf(stops);

  return (
    <View style={{ flex: 1 }}>
      <Map
        style={{ flex: 1 }}
        mapStyle={(style.data as never) ?? 'https://demotiles.maplibre.org/style.json'}
        attribution
        logo={false}
        onRegionDidChange={(event) => {
          const center = (event.nativeEvent as { center?: [number, number] }).center;
          if (center) onCenter({ longitude: center[0], latitude: center[1] });
        }}
      >
        <Camera
          {...(bounds
            ? {
                bounds: bounds as [number, number, number, number],
                padding: { top: 120, bottom: 320, left: 48, right: 48 },
              }
            : { center: [0, 20] as [number, number], zoom: 1 })}
        />
        <GeoJSONSource id="gt-route" data={lines}>
          <Layer
            id="gt-route-line"
            type="line"
            layout={{ 'line-cap': 'round', 'line-join': 'round' }}
            paint={{
              'line-color': theme.color.airmailDeep,
              'line-width': 3,
              'line-dasharray': [2, 1.5],
            }}
          />
        </GeoJSONSource>
        {stops.map((stop, index) => (
          <Marker
            key={stop.placeKey}
            id={stop.placeKey}
            lngLat={[stop.longitude, stop.latitude]}
            anchor="bottom"
          >
            <Pressable
              onPress={() => onSelect(index)}
              accessibilityRole="button"
              accessibilityLabel={`${index + 1}. ${stop.name}`}
              hitSlop={10}
              style={{
                minWidth: 34,
                height: 34,
                borderRadius: 17,
                paddingHorizontal: 6,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: stop.visited
                  ? theme.color.savings
                  : selected === index
                    ? theme.color.cta
                    : theme.color.card,
                borderWidth: 2.5,
                borderColor: theme.color.text,
              }}
            >
              <Text
                variant="label"
                style={{ color: selected === index || stop.visited ? '#FFFFFF' : theme.color.text }}
              >
                {index + 1}
              </Text>
            </Pressable>
          </Marker>
        ))}
      </Map>
      {pinMode ? (
        <View
          pointerEvents="none"
          style={{ position: 'absolute', top: '50%', left: '50%', marginLeft: -14, marginTop: -28 }}
        >
          <Text
            style={{ fontSize: 28, lineHeight: 30 }}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            📍
          </Text>
        </View>
      ) : null}
    </View>
  );
}
