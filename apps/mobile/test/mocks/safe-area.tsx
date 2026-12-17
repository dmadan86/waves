import { createElement, type ReactNode } from 'react';

const Box = (p: { children?: ReactNode }) => createElement('div', null, p.children);

export const SafeAreaProvider = Box;
export const SafeAreaView = Box;
export const useSafeAreaInsets = () => ({ top: 0, bottom: 0, left: 0, right: 0 });
export const useSafeAreaFrame = () => ({ x: 0, y: 0, width: 390, height: 844 });
export const initialWindowMetrics = null;
export type Edge = 'top' | 'bottom' | 'left' | 'right';
