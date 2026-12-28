export const TEXT_MAX = 16_000;
export const MESSAGE_PART_MAX = 4_000;
export const PREVIEW_MAX = 8_000;
export const TITLE_MAX = 500;
export const SUMMARY_MAX = 2_000;
export const PATH_MAX = 300;
export const ID_MAX = 200;
export const MODEL_MAX = 100;

/** `n`, or one less when cutting at `n` would split a surrogate pair. */
export const codePointCut = (s: string, n: number) => {
  const high = s.charCodeAt(n - 1);
  return high >= 0xd800 && high <= 0xdbff ? n - 1 : n;
};

/** Los `.max()` de zod cuentan las mismas unidades UTF-16. */
export const clip = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, codePointCut(s, max - 1))}…`);
