const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Splits an exchange symbol into a readable name and its expiry:
 *   GOLDM26DECFUT -> GOLDM, Dec    NIFTY26DEC24500CE -> NIFTY 24500 CE, Dec
 *   NIFTY26D2424500CE (weekly) -> NIFTY 24500 CE, 24 Dec    BTCUSD -> BTC
 * Anything else is returned unchanged.
 */
export function readableSymbol(symbol: string, exchange: "Zerodha" | "Delta"): { name: string; expiry: string } {
  if (exchange === "Delta") return { name: symbol.replace(/(.)USDT?$/, "$1"), expiry: "" };

  const monthly = /^(.+?)\d{2}([A-Z]{3})(?:FUT|(\d+(?:\.\d+)?)(CE|PE))$/.exec(symbol);
  const month = MONTHS.find((m) => m.toUpperCase() === monthly?.[2]);
  if (monthly && month) {
    return { name: monthly[3] ? `${monthly[1]} ${monthly[3]} ${monthly[4]}` : monthly[1], expiry: month };
  }

  // Weekly options: year, month as 1-9 / O / N / D, then the day.
  const weekly = /^([A-Z&-]+)\d{2}([1-9OND])([0-3]\d)(\d+(?:\.\d+)?)(CE|PE)$/.exec(symbol);
  if (weekly) {
    const index = "123456789OND".indexOf(weekly[2]);
    return { name: `${weekly[1]} ${weekly[4]} ${weekly[5]}`, expiry: `${Number(weekly[3])} ${MONTHS[index]}` };
  }
  return { name: symbol, expiry: "" };
}
