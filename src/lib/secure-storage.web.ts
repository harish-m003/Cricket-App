import AsyncStorage from '@react-native-async-storage/async-storage';

/** Browsers have no keychain; the web build is for previewing only. */
export const secureStorage = AsyncStorage;
