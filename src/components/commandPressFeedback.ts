import { StyleSheet } from 'react-native';

export const commandRipple = { color: '#22544138', foreground: true };

export const commandPressStyles = StyleSheet.create({
  clip: { overflow: 'hidden' },
  pressed: { backgroundColor: '#d7e8df', borderColor: '#225441' }
});
