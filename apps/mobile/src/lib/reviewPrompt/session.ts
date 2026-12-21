/** One flag for "something went wrong this run": a review ask never follows an error. */
let hadError = false;

export const markSessionError = (): void => {
  hadError = true;
};
export const sessionHadError = (): boolean => hadError;
/** Test seam. */
export const resetSessionError = (): void => {
  hadError = false;
};
