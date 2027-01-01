// One place that turns a count into text. The page copy is English only, so every
// number is shown with English separators whatever the browser's language is.
// Pure, no DOM.

const numberFormat = new Intl.NumberFormat('en-US');

export const formatNumber = (n) => numberFormat.format(n);
