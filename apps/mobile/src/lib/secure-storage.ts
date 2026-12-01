import * as SecureStore from 'expo-secure-store';

/** The session token in the phone's Keychain / Keystore. */
export const secureGet = (key: string) => SecureStore.getItemAsync(key);
export const secureSet = (key: string, value: string) => SecureStore.setItemAsync(key, value);
export const secureDelete = (key: string) => SecureStore.deleteItemAsync(key);
