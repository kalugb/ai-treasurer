// The one place amounts are formatted. The currency is only a symbol: amounts are stored as plain numbers and never converted.
export const CURRENCIES = [['MYR', 'Malaysian Ringgit', 'RM'], ['USD', 'US Dollar', '$'], ['CAD', 'Canadian Dollar', 'CA$'], ['GBP', 'Pound Sterling', '\u00a3']]

let symbol = 'RM'
// called when the signed-in user loads and when they change the setting; pages read it as they render
export const setCurrency = (code) => { symbol = CURRENCIES.find(([c]) => c === code)?.[2] ?? 'RM' }
export const currencySymbol = () => symbol

export const formatMoney = (amount) => {
	const n = Number(amount ?? 0)
	return `${n < 0 ? '-' : ''}${symbol}${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}