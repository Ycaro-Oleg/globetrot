import AsyncStorage from '@react-native-async-storage/async-storage';

/** Small JSON values kept on the device (never secrets: the session token lives in `expo-secure-store`). */
export async function readJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

export async function writeJson(key: string, value: unknown): Promise<void> {
  await AsyncStorage.setItem(key, JSON.stringify(value));
}

export const removeKey = (key: string) => AsyncStorage.removeItem(key);
