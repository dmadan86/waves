import { Fragment, type ReactNode } from 'react';

/**
 * Fills `{name}` slots in a sentence, each value isolated in `<bdi>`.
 *
 * A Latin name or family label inside an Arabic sentence (or the reverse)
 * otherwise lets the bidi algorithm pull neighbouring words and brackets into
 * the wrong order.
 */
export function FillBdi({
  template,
  values,
}: {
  template: string;
  values: Record<string, string>;
}): ReactNode {
  return template.split(/(\{\w+\})/).map((part, index) => {
    const key = /^\{(\w+)\}$/.exec(part)?.[1];
    return key && key in values ? (
      <bdi key={index}>{values[key]}</bdi>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    );
  });
}
