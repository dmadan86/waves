/** What the native iOS picker gets from the app theme, never from the phone's setting. */
export function pickerThemeProps(theme: {
  scheme: 'light' | 'dark';
  color: { text: string; brand: string };
}): { themeVariant: 'light' | 'dark'; textColor: string; accentColor: string } {
  return {
    themeVariant: theme.scheme,
    textColor: theme.color.text,
    accentColor: theme.color.brand,
  };
}
