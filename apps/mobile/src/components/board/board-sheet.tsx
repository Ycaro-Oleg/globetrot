/**
 * The sheet over the map, with the route as its list: a peek, half the screen, or full (under the header). It is
 * dragged by its header, by the list pulled down from its top, or by a list too short to scroll; a list that can
 * scroll keeps every other drag to itself. The two arrows go through the same positions without dragging.
 */
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  type ComponentProps,
  type ReactNode,
  type Ref,
} from 'react';
import { FlatList, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useTranslations } from 'use-intl';
import type { Stop } from '../../lib/route';
import { useTheme } from '../../lib/theme';
import { IconButton } from '../icon-button';
import { landing, step, type Snap, type Tops } from './sheet-math';

const AnimatedList = Animated.createAnimatedComponent(FlatList<Stop>);
/** Settles in about 300 ms without a bounce; with reduced motion it jumps (Reanimated follows the system). */
const SPRING = { mass: 1, stiffness: 320, damping: 36, overshootClamping: true };
/** Room above the card for the map's floating buttons: a view only gets touches inside its own box. */
const STRIP = 64;

export interface ListHandle {
  reveal: (index: number) => void;
}

export function BoardSheet({
  tops,
  height,
  bottomInset,
  snap,
  onSnap,
  header,
  onHeaderHeight,
  floating,
  handle,
  ...list
}: {
  tops: Tops;
  /** The screen's height. */
  height: number;
  bottomInset: number;
  snap: Snap;
  onSnap: (snap: Snap) => void;
  header: ReactNode;
  onHeaderHeight: (height: number) => void;
  /** Buttons that ride on the sheet's top edge. */
  floating?: ReactNode;
  handle: Ref<ListHandle>;
} & Pick<
  ComponentProps<typeof FlatList<Stop>>,
  | 'data'
  | 'renderItem'
  | 'keyExtractor'
  | 'ListEmptyComponent'
  | 'ListHeaderComponent'
  | 'ListFooterComponent'
  | 'extraData'
>) {
  const theme = useTheme();
  const t = useTranslations('mobile.board');
  const listRef = useAnimatedRef<FlatList<Stop>>();
  const top = useSharedValue(tops[snap]);
  const scrolled = useSharedValue(0);
  const content = useSharedValue(0);
  const viewport = useSharedValue(0);
  const headerHeight = useSharedValue(0);
  // The drag under way: where it began, and whether it moves the sheet (undecided until it moves).
  const began = useSharedValue(0);
  const grabbed = useSharedValue(0);
  const from = useSharedValue(0);
  const owner = useSharedValue<'none' | 'sheet' | 'list'>('none');
  const holdList = useSharedValue(false);
  const { full, half, peek } = tops;

  // After a flick this asks for the spring already running, which then goes on with its speed.
  useEffect(() => {
    top.set(withSpring({ full, half, peek }[snap], SPRING));
  }, [full, half, peek, snap, top]);

  // One object for good: the drag names it as the gesture it may run beside.
  const native = useMemo(() => Gesture.Native(), []);
  const pan = Gesture.Pan()
    .activeOffsetY([-8, 8])
    .failOffsetX([-24, 24])
    .simultaneousWithExternalGesture(native)
    .onBegin((event) => {
      grabbed.set(event.y);
      owner.set('none');
    })
    .onStart((event) => {
      began.set(event.translationY);
      from.set(top.get());
      const onHeader = grabbed.get() <= headerHeight.get();
      const short = content.get() <= viewport.get() + 1;
      const pulled = scrolled.get() <= 0 && event.translationY > 0;
      const moves = onHeader || snap === 'peek' || short || pulled;
      owner.set(moves ? 'sheet' : 'list');
      holdList.set(moves && !onHeader);
    })
    .onUpdate((event) => {
      if (owner.get() !== 'sheet') return;
      const next = from.get() + event.translationY - began.get();
      top.set(Math.min(peek, Math.max(full, next)));
    })
    .onEnd((event) => {
      if (owner.get() !== 'sheet') return;
      const next = landing(top.get(), event.velocityY, { full, half, peek });
      const target = { full, half, peek }[next];
      top.set(withSpring(target, { ...SPRING, velocity: event.velocityY }));
      scheduleOnRN(onSnap, next);
    })
    .onFinalize((_event, success) => {
      holdList.set(false);
      // Cancelled halfway (a call, another gesture): back to where it rests.
      if (!success && owner.get() === 'sheet')
        top.set(withSpring({ full, half, peek }[snap], SPRING));
      owner.set('none');
    });

  const onScroll = useAnimatedScrollHandler((event) => {
    // While the finger moves the sheet, the list under it stays at its top.
    if (holdList.get() && event.contentOffset.y > 0) {
      scrollTo(listRef, 0, 0, false);
      return;
    }
    scrolled.set(event.contentOffset.y);
  });

  const moved = useAnimatedStyle(() => ({ transform: [{ translateY: top.get() - STRIP }] }));

  useImperativeHandle(
    handle,
    () => ({
      reveal: (index) => {
        if (index >= 0)
          listRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.1 });
      },
    }),
    [listRef],
  );

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        { position: 'absolute', top: 0, left: 0, right: 0, height: height - full + STRIP },
        moved,
      ]}
    >
      <View
        pointerEvents="box-none"
        style={{
          height: STRIP,
          flexDirection: 'row',
          justifyContent: 'flex-end',
          alignItems: 'flex-start',
          gap: 8,
          paddingHorizontal: 12,
        }}
      >
        {/* At full height the strip is under the header, where these would be in the way. */}
        {snap === 'full' ? null : floating}
      </View>
      <GestureDetector gesture={pan}>
        <View
          collapsable={false}
          style={{
            flex: 1,
            backgroundColor: theme.color.card,
            borderTopLeftRadius: theme.radius.sheet,
            borderTopRightRadius: theme.radius.sheet,
            borderTopWidth: 1,
            borderColor: theme.color.hairline,
            boxShadow: theme.dark ? undefined : '0 -6px 24px rgba(17, 17, 17, 0.12)',
          }}
        >
          <View
            onLayout={(event) => {
              headerHeight.set(event.nativeEvent.layout.height);
              onHeaderHeight(event.nativeEvent.layout.height);
            }}
          >
            <View
              style={{
                alignSelf: 'center',
                width: 40,
                height: 4,
                borderRadius: 2,
                marginTop: 10,
                backgroundColor: theme.color.outline,
              }}
            />
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'flex-start',
                paddingLeft: 20,
                paddingRight: 8,
                paddingTop: 4,
                paddingBottom: 8,
              }}
            >
              <View style={{ flex: 1, paddingTop: 6 }}>{header}</View>
              <IconButton
                icon="down"
                variant="plain"
                label={t('sheetDown')}
                disabled={snap === 'peek'}
                onPress={() => onSnap(step(snap, -1))}
              />
              <IconButton
                icon="up"
                variant="plain"
                label={t('sheetUp')}
                disabled={snap === 'full'}
                onPress={() => onSnap(step(snap, 1))}
              />
            </View>
          </View>
          <GestureDetector gesture={native}>
            <AnimatedList
              {...list}
              ref={listRef}
              onScroll={onScroll}
              scrollEventThrottle={16}
              scrollEnabled={snap !== 'peek'}
              bounces={false}
              overScrollMode="never"
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              initialNumToRender={20}
              onLayout={(event) => viewport.set(event.nativeEvent.layout.height)}
              onContentSizeChange={(_width, size) => content.set(size)}
              onScrollToIndexFailed={({ index, averageItemLength }) =>
                listRef.current?.scrollToOffset({
                  offset: index * averageItemLength,
                  animated: true,
                })
              }
              style={{ flex: 1 }}
              // The part of the list below the edge of the screen still has to be reachable.
              contentContainerStyle={{
                paddingHorizontal: 12,
                paddingBottom: tops[snap] - full + bottomInset + 16,
              }}
            />
          </GestureDetector>
        </View>
      </GestureDetector>
    </Animated.View>
  );
}
