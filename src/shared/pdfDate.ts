/** A PDF date such as D:20261030032006+05'30' (the form a signature's /M entry has), or null. */
export function parsePdfDate(text: string): Date | null {
  const match = /^D:(\d{4})(\d{2})?(\d{2})?(\d{2})?(\d{2})?(\d{2})?(?:(Z)|([+-])(\d{2})'?(\d{2})?'?)?/.exec(text.trim())
  if (!match) return null
  const [, year, month = '01', day = '01', hour = '00', minute = '00', second = '00', zulu, sign, offsetHours = '00', offsetMinutes = '00'] = match
  const utc = Date.UTC(+year, +month - 1, +day, +hour, +minute, +second)
  const offset = zulu || !sign ? 0 : (sign === '-' ? -1 : 1) * (+offsetHours * 60 + +offsetMinutes) * 60_000
  const date = new Date(utc - offset)
  return Number.isNaN(date.getTime()) ? null : date
}
