/**
 * The map board on the phone (#238): the trip's route on a full-screen native map, under a floating header (back,
 * search, undo) and a sheet with the same route as a list. The list is the whole non-map path: a stop opens on its
 * own view with everything there is to change. Add a stop by search or with the crosshair ("Pin here"). Every change
 * can be undone and saves itself; someone invited to look can look.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  BackHandler,
  FlatList,
  Keyboard,
  Modal,
  ScrollView,
  useWindowDimensions,
  View,
  type TextInput,
} from 'react-native';
import Animated, { FadeIn, SlideInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslations } from 'use-intl';
import { BoardSheet, type ListHandle } from '../components/board/board-sheet';
import type { MapHandle, MapPadding } from '../components/board/map-handle';
import { mapAvailable, MapView } from '../components/board/map-view';
import { SearchField, SearchResults } from '../components/board/place-search';
import { SaveStatus } from '../components/board/save-status';
import { sheetTops, type Snap } from '../components/board/sheet-math';
import { StopDetails } from '../components/board/stop-details';
import { StopRow } from '../components/board/stop-row';
import { Button } from '../components/button';
import { Icon } from '../components/icon';
import { IconButton } from '../components/icon-button';
import { ListRow } from '../components/list-row';
import { Screen } from '../components/screen';
import { useSnackbar } from '../components/snackbar';
import { Failed, OfflineNote, Skeleton } from '../components/states';
import { Text } from '../components/text';
import { flagEmoji } from '../lib/flags';
import { useLocale } from '../lib/i18n';
import { useCurrentTrip } from '../lib/queries';
import { addStop, indexOfStop, insertStop, MAX_STOPS, removeStop, type Stop } from '../lib/route';
import { useSession } from '../lib/session';
import { useTheme } from '../lib/theme';
import { useAction } from '../lib/use-action';
import type { FoundPlace } from '../lib/use-places';
import { useRoute } from '../lib/use-route';

const HEADER = 64;
/** Room for a pin around the edges of what the map shows. */
const PIN = 36;

const leave = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)' as const));

export default function Board() {
  const t = useTranslations('mobile');
  const current = useCurrentTrip();
  const { trip } = current;
  const route = useRoute(trip?.id ?? null);
  if (!trip && current.error)
    return (
      <Screen title={t('board.title')}>
        <Failed onRetry={() => void current.refetch()} />
      </Screen>
    );
  if (current.loading || (trip && route.loading))
    return (
      <Screen title={t('board.title')}>
        <Skeleton height={280} />
        <Skeleton height={64} />
        <Skeleton height={64} />
      </Screen>
    );
  if (!trip)
    return (
      <Screen title={t('board.title')}>
        <Text variant="body" tone="secondary">
          {t('board.noTrip')}
        </Text>
        <Button label={t('board.openTrips')} onPress={() => router.push('/trips')} />
      </Screen>
    );
  if (route.failed)
    return (
      <Screen title={t('board.title')}>
        <Failed onRetry={() => void route.refetch()} />
      </Screen>
    );
  return <Route route={route} canEdit={trip.role !== 'viewer'} />;
}

function Route({ route, canEdit }: { route: ReturnType<typeof useRoute>; canEdit: boolean }) {
  const t = useTranslations('mobile.board');
  const tc = useTranslations('mobile.common');
  const board = useTranslations('mapBoard');
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { locale } = useLocale();
  const { api } = useSession();
  const { show } = useSnackbar();
  const { busy, run } = useAction();
  const window = useWindowDimensions();
  const [measured, setMeasured] = useState<{ width: number; height: number } | null>(null);
  const { width, height } = measured ?? window;

  const [query, setQuery] = useState('');
  const [snap, setSnap] = useState<Snap>('half');
  const [headerHeight, setHeaderHeight] = useState(76);
  // Stops are chosen and opened by their key, so moving one never opens its neighbour.
  const [selected, setSelected] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [pinning, setPinning] = useState(false);
  const [pinPanel, setPinPanel] = useState(190);
  const map = useRef<MapHandle>(null);
  const list = useRef<ListHandle>(null);
  const search = useRef<ComponentRef<typeof TextInput>>(null);

  const { stops } = route;
  const openIndex = indexOfStop(stops, openKey);
  const open = stops[openIndex];
  const headerBottom = insets.top + HEADER;
  const tops = sheetTops(height, headerBottom, headerHeight + insets.bottom);
  const paddingFor = (at: Snap): MapPadding => ({
    top: headerBottom + PIN,
    // Full height leaves no map to see: aim at the part that shows once the sheet comes down.
    bottom: height - tops[at === 'full' ? 'half' : at] + PIN,
    left: PIN,
    right: PIN,
  });

  const select = (stop: Stop) => {
    const at = snap === 'peek' ? 'half' : snap;
    setSelected(stop.placeKey);
    map.current?.focus(stop, paddingFor(at));
  };
  const selectPin = (key: string) => {
    const index = indexOfStop(stops, key);
    const stop = stops[index];
    if (!stop) return;
    if (snap === 'peek') setSnap('half');
    select(stop);
    list.current?.reveal(index);
  };
  const add = (place: FoundPlace) => {
    const there = stops.find((stop) => stop.placeKey === place.key);
    if (there) {
      selectPin(place.key);
      show({ message: t('already', { place: there.name }) });
      return true;
    }
    if (stops.length >= MAX_STOPS) {
      show({ message: t('full', { max: MAX_STOPS }) });
      return false;
    }
    const next = route.change((now) => addStop(now, place));
    setSelected(place.key);
    map.current?.fit(next, paddingFor(snap));
    show({ message: t('added', { place: place.name }) });
    return true;
  };
  const undo = () => {
    const next = route.undo();
    if (indexOfStop(next, openKey) < 0) setOpenKey(null);
  };
  const closeStop = () => {
    setOpenKey(null);
    route.seal();
    void route.flush();
  };
  const remove = (stop: Stop) => {
    let index = 0;
    route.change((now) => {
      index = indexOfStop(now, stop.placeKey);
      return index < 0 ? now : removeStop(now, index);
    });
    setOpenKey(null);
    setSelected(null);
    show({
      message: board('removed', { place: stop.name }),
      action: {
        label: t('undo'),
        onPress: () => route.change((now) => insertStop(now, stop, index)),
      },
    });
  };
  const closeSearch = () => {
    setQuery('');
    Keyboard.dismiss();
  };

  // Phone's back button: out of what is open first, then off the board.
  const inside = open ? closeStop : pinning ? () => setPinning(false) : query ? closeSearch : null;
  useEffect(() => {
    if (!inside) return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      inside();
      return true;
    });
    return () => subscription.remove();
  });

  // The middle of the map that shows between the header and the panel: there is the crosshair, there falls the pin.
  const cross = { x: width / 2, y: (headerBottom + height - pinPanel) / 2 };
  const pinHere = async () => {
    const at = await map.current?.coordinateAt(cross.x, cross.y).catch(() => null);
    if (!at) return show({ message: tc('error') });
    const result = await run('pin', () =>
      api.GET('/v1/places/reverse', { params: { query: { ...at, language: locale } } }),
    );
    if (!result.ok) return;
    const place = result.data?.place;
    if (!place) return show({ message: t('pinUnnamed') });
    // The pin stays where the person put it; the place gives it a name.
    if (add({ ...place, ...at })) setPinning(false);
  };

  const nights = stops.reduce((sum, stop) => sum + stop.nights, 0);
  const summary = (
    <View style={{ gap: 2 }}>
      <Text variant="heading" accessibilityRole="header">
        {t('stops')}
      </Text>
      {stops.length > 0 ? (
        <Text variant="caption" tone="secondary">
          {t('summary', { stops: stops.length, nights })}
        </Text>
      ) : null}
      {canEdit ? (
        <SaveStatus save={route.save} onRetry={() => void route.flush()} />
      ) : (
        <Text variant="caption" tone="secondary">
          {t('viewOnly')}
        </Text>
      )}
    </View>
  );
  const rows = {
    data: stops,
    extraData: selected,
    keyExtractor: (stop: Stop) => stop.placeKey,
    renderItem: ({ item, index }: { item: Stop; index: number }) => (
      <StopRow
        stop={item}
        index={index}
        selected={mapAvailable && selected === item.placeKey}
        onSelect={() =>
          mapAvailable && selected !== item.placeKey ? select(item) : setOpenKey(item.placeKey)
        }
        onOpen={() => {
          setSelected(item.placeKey);
          setOpenKey(item.placeKey);
        }}
      />
    ),
    ListHeaderComponent: route.stale ? (
      <OfflineNote onRetry={() => void route.refetch()} />
    ) : undefined,
    ListEmptyComponent: (
      <View style={{ gap: 12, padding: 8 }}>
        <Text variant="body" tone="secondary">
          {canEdit ? t('empty') : t('emptyViewer')}
        </Text>
        {canEdit ? (
          <Button label={t('addStop')} icon="search" onPress={() => search.current?.focus()} />
        ) : null}
      </View>
    ),
    ListFooterComponent:
      canEdit && stops.length > 0 ? (
        <ListRow icon="add" title={t('addStop')} onPress={() => search.current?.focus()} />
      ) : undefined,
  };

  const header = (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        height: HEADER,
        paddingHorizontal: 12,
      }}
    >
      <IconButton icon="back" variant="floating" label={tc('back')} onPress={leave} />
      {canEdit && !pinning ? (
        <>
          <SearchField ref={search} value={query} onChange={setQuery} />
          <IconButton
            icon="undo"
            variant="floating"
            label={t('undo')}
            disabled={!route.canUndo}
            onPress={undo}
          />
        </>
      ) : null}
    </View>
  );
  const results =
    canEdit && !pinning ? (
      <View style={{ paddingHorizontal: 12 }}>
        <SearchResults
          query={query}
          maxHeight={Math.round(height * 0.42)}
          onRoute={(key) => indexOfStop(stops, key) >= 0}
          onPick={(place) => {
            if (add(place)) closeSearch();
          }}
        />
      </View>
    ) : null;

  return (
    <View
      style={{ flex: 1, backgroundColor: theme.color.page }}
      onLayout={(event) => setMeasured(event.nativeEvent.layout)}
    >
      {/* Behind an open stop nothing can be reached, by touch or by a screen reader. */}
      <View
        style={{ flex: 1 }}
        accessibilityElementsHidden={Boolean(open)}
        importantForAccessibility={open ? 'no-hide-descendants' : 'auto'}
      >
        {mapAvailable ? (
          <>
            <View style={{ position: 'absolute', inset: 0 }}>
              <MapView
                handle={map}
                stops={stops}
                selected={selected}
                onSelect={selectPin}
                padding={paddingFor('half')}
                chromeTop={headerBottom + 4}
              />
            </View>
            {pinning ? <Crosshair x={cross.x} y={cross.y} /> : null}
            {pinning ? (
              <PinPanel
                bottomInset={insets.bottom}
                busy={busy === 'pin'}
                onHeight={setPinPanel}
                onPin={() => void pinHere()}
                onCancel={() => setPinning(false)}
              />
            ) : (
              <BoardSheet
                {...rows}
                handle={list}
                tops={tops}
                height={height}
                bottomInset={insets.bottom}
                snap={snap}
                onSnap={setSnap}
                header={summary}
                onHeaderHeight={setHeaderHeight}
                floating={
                  <>
                    {stops.length > 1 ? (
                      <IconButton
                        icon="route"
                        variant="floating"
                        label={t('fit')}
                        onPress={() => map.current?.fit(stops, paddingFor(snap))}
                      />
                    ) : null}
                    {canEdit ? (
                      <IconButton
                        icon="pin"
                        variant="floating"
                        label={t('pinOnMap')}
                        onPress={() => {
                          closeSearch();
                          setPinning(true);
                        }}
                      />
                    ) : null}
                  </>
                }
              />
            )}
            <LinearGradient
              pointerEvents="none"
              colors={[`${theme.color.page}D9`, `${theme.color.page}00`]}
              style={{ position: 'absolute', top: 0, left: 0, right: 0, height: insets.top + 12 }}
            />
            <View
              pointerEvents="box-none"
              style={{ position: 'absolute', top: insets.top, left: 0, right: 0 }}
            >
              {header}
              {results}
            </View>
          </>
        ) : (
          <View style={{ flex: 1, paddingTop: insets.top }}>
            {header}
            {results}
            <FlatList
              {...rows}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 12, paddingBottom: insets.bottom + 24 }}
              ListHeaderComponent={
                <View style={{ gap: 8, paddingHorizontal: 8, paddingBottom: 8 }}>
                  {summary}
                  <Text variant="caption" tone="secondary">
                    {t('listOnly')}
                  </Text>
                  {rows.ListHeaderComponent}
                </View>
              }
            />
          </View>
        )}
      </View>

      {open ? (
        <Animated.View
          key={open.placeKey}
          entering={reduced ? FadeIn.duration(150) : SlideInDown.duration(240)}
          accessibilityViewIsModal
          style={{ position: 'absolute', inset: 0 }}
        >
          <StopDetails
            stop={open}
            index={openIndex}
            count={stops.length}
            route={route}
            canEdit={canEdit}
            onBack={closeStop}
            onUndo={undo}
            onRemove={() => remove(open)}
          />
        </Animated.View>
      ) : null}

      <Stamped countries={route.stamped} onClose={route.clearStamped} />
    </View>
  );
}

function Crosshair({ x, y }: { x: number; y: number }) {
  const theme = useTheme();
  const SIZE = 48;
  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        position: 'absolute',
        left: x - SIZE / 2,
        top: y - SIZE / 2,
        width: SIZE,
        height: SIZE,
        borderRadius: SIZE / 2,
        borderWidth: 3,
        borderColor: theme.color.cta,
        backgroundColor: 'rgba(255, 255, 255, 0.35)',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon name="add" size={26} strokeWidth={2.5} color="#111111" />
    </View>
  );
}

function PinPanel({
  bottomInset,
  busy,
  onHeight,
  onPin,
  onCancel,
}: {
  bottomInset: number;
  busy: boolean;
  onHeight: (height: number) => void;
  onPin: () => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const t = useTranslations('mobile');
  return (
    <View
      onLayout={(event) => onHeight(event.nativeEvent.layout.height)}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        gap: 12,
        paddingHorizontal: 20,
        paddingTop: 18,
        paddingBottom: bottomInset + 12,
        borderTopLeftRadius: theme.radius.sheet,
        borderTopRightRadius: theme.radius.sheet,
        backgroundColor: theme.color.card,
      }}
    >
      <Text variant="body" accessibilityLiveRegion="polite" style={{ textAlign: 'center' }}>
        {t('board.pinMode')}
      </Text>
      <Button label={t('board.pinHere')} icon="pin" busy={busy} onPress={onPin} />
      <Button label={t('common.cancel')} variant="ghost" onPress={onCancel} />
    </View>
  );
}

/** A visa stamped by a first visit: a keepsake, said as one. */
function Stamped({ countries, onClose }: { countries: readonly string[]; onClose: () => void }) {
  const theme = useTheme();
  const t = useTranslations('mobile.board');
  const { locale } = useLocale();
  return (
    <Modal
      visible={countries.length > 0}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <ScrollView
        style={{ backgroundColor: 'rgba(17, 17, 17, 0.5)' }}
        contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }}
      >
        <View
          accessibilityViewIsModal
          style={{
            gap: 12,
            padding: 24,
            borderRadius: theme.radius.sheet,
            backgroundColor: theme.color.card,
          }}
        >
          <Text
            style={{ fontSize: 48, lineHeight: 60, textAlign: 'center' }}
            accessibilityElementsHidden
            importantForAccessibility="no"
          >
            {countries.map(flagEmoji).join(' ')}
          </Text>
          <Text variant="title" style={{ textAlign: 'center' }}>
            {t('stamp', { country: countries.map((code) => countryName(code, locale)).join(', ') })}
          </Text>
          <Text variant="body" tone="secondary" style={{ textAlign: 'center' }}>
            {t('stampBody')}
          </Text>
          <Button label={t('close')} onPress={onClose} />
        </View>
      </ScrollView>
    </Modal>
  );
}

/** Hermes may lack Intl.DisplayNames: the country code stands in. */
function countryName(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}
