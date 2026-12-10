import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  AppState,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Camera,
  type CameraRef,
  useCameraDevice,
  useCameraPermission,
  usePhotoOutput,
} from 'react-native-vision-camera';
import { countPhotosOn } from '../../lib/db';
import { toDateKey } from '../../lib/date';
import { persistCapturedPhoto } from '../../lib/photoStorage';
import { captureSilently } from './silentCapture';

export function CameraScreen() {
  const db = useSQLiteContext();
  const insets = useSafeAreaInsets();
  const { hasPermission, canRequestPermission, requestPermission } = useCameraPermission();
  const device = useCameraDevice('back');
  const camera = useRef<CameraRef>(null);
  // iOS の暫定撮影経路でのみ使う（Android は takeSnapshot）
  const photoOutput = usePhotoOutput({ qualityPrioritization: 'speed' });
  const outputs = useMemo(() => (Platform.OS === 'ios' ? [photoOutput] : []), [photoOutput]);

  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  const [focused, setFocused] = useState(true);
  const [busy, setBusy] = useState(false);
  const [todayCount, setTodayCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const flash = useRef(new Animated.Value(0)).current;

  // 起動直後に権限を要求（カメラ即起動の要件）
  useEffect(() => {
    if (!hasPermission && canRequestPermission) void requestPermission();
  }, [hasPermission, canRequestPermission, requestPermission]);

  // バックグラウンド中・他画面表示中はカメラを止める
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setAppActive(s === 'active'));
    return () => sub.remove();
  }, []);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      void countPhotosOn(db, toDateKey()).then(setTodayCount);
      return () => setFocused(false);
    }, [db]),
  );

  const onShutter = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    // 無音なので視覚フィードバックで撮影を知らせる
    flash.setValue(1);
    Animated.timing(flash, { toValue: 0, duration: 250, useNativeDriver: true }).start();
    try {
      const shot = await captureSilently(camera, photoOutput);
      const row = await persistCapturedPhoto(db, shot.tempPath, shot);
      if (row.date_key === toDateKey()) setTodayCount((n) => n + 1);
    } catch (e) {
      console.warn('capture failed', e);
      setError(e instanceof Error ? e.message : '撮影に失敗しました');
    } finally {
      setBusy(false);
    }
  }, [busy, db, flash, photoOutput]);

  if (!hasPermission) {
    return (
      <View style={styles.center}>
        <Text style={styles.message}>写真を撮るにはカメラへのアクセスを許可してください。</Text>
        {canRequestPermission ? (
          <Pressable style={styles.textButton} onPress={() => void requestPermission()}>
            <Text style={styles.textButtonLabel}>許可する</Text>
          </Pressable>
        ) : (
          <Text style={styles.sub}>設定アプリからカメラを許可してください。</Text>
        )}
      </View>
    );
  }

  if (device == null) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color="#fff" />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Camera
        ref={camera}
        style={StyleSheet.absoluteFill}
        device={device}
        isActive={appActive && focused}
        outputs={outputs}
        // takeSnapshot を確実に効かせるため TextureView を使う（Android のみ有効）
        implementationMode="compatible"
        onError={(e) => setError(e.message)}
      />
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, styles.flash, { opacity: flash }]}
      />

      <View style={[styles.top, { paddingTop: insets.top + 12 }]}>
        <Text style={styles.badge}>今日 {todayCount} 枚</Text>
      </View>

      {error != null && <Text style={styles.error}>{error}</Text>}

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 32 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="撮影"
          disabled={busy}
          onPress={onShutter}
          style={({ pressed }) => [styles.shutterOuter, (pressed || busy) && styles.shutterPressed]}
        >
          <View style={styles.shutterInner} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  center: {
    flex: 1,
    backgroundColor: '#000',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
    gap: 16,
  },
  message: { color: '#fff', fontSize: 16, textAlign: 'center' },
  sub: { color: '#aaa', fontSize: 14, textAlign: 'center' },
  textButton: { paddingHorizontal: 20, paddingVertical: 10, borderRadius: 20, backgroundColor: '#fff' },
  textButtonLabel: { color: '#000', fontWeight: '600' },
  flash: { backgroundColor: '#fff' },
  top: { position: 'absolute', top: 0, left: 0, right: 0, alignItems: 'center' },
  badge: {
    color: '#fff',
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  error: {
    position: 'absolute',
    bottom: 160,
    alignSelf: 'center',
    color: '#ffb4b4',
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  bottom: { position: 'absolute', bottom: 0, left: 0, right: 0, alignItems: 'center' },
  shutterOuter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterPressed: { opacity: 0.5 },
  shutterInner: { width: 62, height: 62, borderRadius: 31, backgroundColor: '#fff' },
});
