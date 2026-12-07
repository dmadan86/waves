type Connection = { saveData?: boolean; effectiveType?: string };

/** True on Save-Data or a slow link (2G/3G): films must not autoplay there. Client-only. */
export const dataSaver = () => {
  const c = (navigator as Navigator & { connection?: Connection }).connection;
  return !!c && (!!c.saveData || ['slow-2g', '2g', '3g'].includes(c.effectiveType ?? ''));
};
