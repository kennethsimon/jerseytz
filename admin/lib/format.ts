const currency = new Intl.NumberFormat('en-TZ', { style: 'currency', currency: 'TZS', currencyDisplay: 'code', maximumFractionDigits: 0 });
const number = new Intl.NumberFormat('en-TZ', { maximumFractionDigits: 0 });
const percent = new Intl.NumberFormat('en-TZ', { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const date = new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const year = new Intl.DateTimeFormat('en-GB', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
const month = new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });

export const formatMoney = (value: number) => currency.format(value);
export const formatNumber = (value: number) => number.format(value);
export const formatPercent = (value: number) => percent.format(value);
export const formatDate = (value: string) => date.format(new Date(value));
export const formatFullDate = (value: string) => year.format(new Date(value));
export const formatMonth = (value: string) => month.format(new Date(value));
export const formatPeriod = (start: string, end: string) => start === end ? formatFullDate(end) : year.formatRange(new Date(start), new Date(end));
