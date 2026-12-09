import { Alert } from 'react-native';

export function showHttpError(message: string) {
  Alert.alert('HTTP error', message);
}
