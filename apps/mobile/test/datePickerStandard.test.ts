import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { darkTheme, lightTheme } from '../../../packages/ui/src/themes';
import { pickerThemeProps } from '../src/components/standard/pickerTheme';
import { sourcePath } from './support/sourcePaths';

const SRC = join(process.cwd(), 'src');
const SHARED = 'components/standard/DatePicker.tsx';

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

describe('one date picker', () => {
  it('nothing imports the native picker except the shared component', () => {
    const offenders = sources(SRC)
      .map((p) => sourcePath(SRC, p))
      .filter((p) => p !== SHARED)
      .filter((p) =>
        /from\s+'@react-native-community\/datetimepicker'/.test(readFileSync(join(SRC, p), 'utf8')),
      );
    expect(offenders).toEqual([]);
  });

  it('iOS follows the app theme, not the phone (light app on a dark phone gives light)', () => {
    expect(pickerThemeProps(lightTheme)).toMatchObject({
      themeVariant: 'light',
      textColor: lightTheme.color.text,
    });
    expect(pickerThemeProps(darkTheme).themeVariant).toBe('dark');
  });

  it('the shared component themes iOS only, from useTheme, and closes the keyboard', () => {
    const src = readFileSync(join(SRC, SHARED), 'utf8');
    expect(src).toContain('useTheme()');
    expect(src).not.toContain('useColorScheme');
    expect(src).toContain("Platform.OS === 'ios'");
    expect(src).toContain('Keyboard.dismiss()');
  });
});
