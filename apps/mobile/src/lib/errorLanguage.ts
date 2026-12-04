/** The reader's language, for `friendlyError` (a plain function with no hook). Set by the language provider. */
let language = 'en';
export const setErrorLanguage = (next: string): void => {
  language = next;
};
export const errorLanguage = (): string => language;
