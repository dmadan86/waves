/**
 * The ONE date/time picker. iOS draws the picker's text in the phone's appearance, so a dark
 * phone running the light app showed white-on-white. This pins it to the app's own theme and
 * dismisses the keyboard when it opens. Nothing else may import the native package
 * (test/datePickerStandard.test.ts).
 */

import NativeDateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { type ComponentProps, useEffect } from 'react';
import { Keyboard, Platform } from 'react-native';

import { useTheme } from '@waves/ui';

import { pickerThemeProps } from './pickerTheme';

export { DateTimePickerAndroid };
export type { DateTimePickerEvent };

export default function DatePicker(
  props: ComponentProps<typeof NativeDateTimePicker>,
): React.JSX.Element {
  const theme = useTheme();
  // An expanded picker would otherwise sit squeezed behind the open number keyboard.
  useEffect(() => Keyboard.dismiss(), []);
  const themed = Platform.OS === 'ios' ? pickerThemeProps(theme) : {};
  return <NativeDateTimePicker {...themed} {...props} />;
}
